//! A notice has one wall-clock deadline and one Host input floor. A resize
//! changes the frame used for a send while preserving both of those facts.
//!
//! A turn that works ends a notice, and so does another limit in its place. An empty composer under
//! something else does not, as after `/new` or over a scrolled transcript: nothing is typed until
//! the notice shows again.
//!
//! While nobody has acted since the floor, the prompt and its Enter go in as one input. Someone who
//! only looked, clicked or scrolled has not gone on, so after that the rows from the notice to the
//! composer decide: the prompt goes in alone while they stand, and its Enter follows once the
//! composer shows it. The prompt is typed at most once.
//!
//! A person's word about a limit goes before the setting. It can also have a notice answered that
//! nothing else tells to be new, or one whose delivery has ended.
use std::{
    num::NonZeroU32,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use orchbee_capability_node_protocol::SendScreenGate;
use orchbee_local_runtime::LocalTime;
use orchbee_terminal_protocol::{SCREEN_GATE_QUIET_MILLISECONDS, TerminalFrameRoute};
use orchbee_workbench_protocol::{QuotaResumeChoice, QuotaResumeState, QuotaResumeView};

use crate::session_coordinator::HostAgentRun;

use super::codex::{Input, RetryTime, Rows, Unread};

const RETRY_WINDOW_MILLISECONDS: u64 = 5 * 60_000;
const RETRY_INTERVAL: Duration = Duration::from_millis(SCREEN_GATE_QUIET_MILLISECONDS);
/// How long a notice cannot be used before that is recorded, so a person at the composer is not.
const UNREAD_HOLD: Duration = Duration::from_secs(60);
/// The least time between the prompt and its Enter. Codex on Windows takes an Enter that comes soon
/// after pasted text for a line break in it.
const ENTER_DELAY: Duration = Duration::from_millis(500);
/// How much longer than [`SCREEN_GATE_QUIET_MILLISECONDS`] nobody may have acted before a draft a
/// person wrote is submitted or a transcript they scrolled is taken back to its end, 30 seconds in
/// all: they may be writing or reading, with a pause to think.
const LEFT_ALONE: Duration = Duration::from_millis(30_000 - SCREEN_GATE_QUIET_MILLISECONDS);
/// How long no look may find the notice before Clients stop showing it: a redraw can hide it from
/// one.
const OUT_OF_SIGHT: Duration = Duration::from_secs(1);
/// How long a notice may outlast what was sent before a person is told that it changed nothing.
const TAKEN_WITHIN: Duration = Duration::from_secs(5);
/// How far apart two notices of one limit can put its end, which Codex rounds to a minute each time.
const SAME_LIMIT_MILLISECONDS: u64 = 2 * 60_000;

#[derive(Clone, Copy)]
pub(super) enum Screen {
    Clear,
    Working,
    Quota {
        retry: RetryTime,
        input: Input,
        /// The rows from the notice down to the cursor's.
        rows: Rows,
    },
    /// The transcript is scrolled away from its end, over these rows of the composer.
    Away(Rows),
    /// A notice that this screen cannot use.
    Unread(Unread),
}

/// What one observation decided, for the sampler to carry out and record.
#[derive(Debug, Eq, PartialEq)]
pub(super) enum Step {
    /// Nothing to carry out or record.
    Quiet,
    /// The first sight of a notice.
    Notice(Arming),
    /// A notice has stood unusable for a while, for this reason.
    Unread(Unread),
    /// Type this, and tell [`Run::answered`] what came of it.
    Send(Attempt),
    /// The notice will not be answered any more, after this many attempts.
    End(End, u32),
}

/// One input at a due notice.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) struct Attempt {
    pub(super) keys: Keys,
    pub(super) gate: Gate,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Keys {
    /// The prompt and its Enter.
    Prompt,
    /// The prompt, whose Enter follows on a later screen.
    PromptAlone,
    /// An Enter that submits what the composer holds.
    Submit,
    /// Ctrl+End, which takes a scrolled transcript back to its end and leaves the composer alone.
    GoBack,
}

/// What the Host checks before it types an attempt.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Gate {
    /// The frame is still the screen, and nobody has acted since the gate's first revision.
    Frame(SendScreenGate),
    /// These rows of the frame still stand, and nobody has acted for `age` and the Host's quiet
    /// time before that.
    Rows { rows: Rows, age: Duration },
}

/// What came of one attempt.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Delivery {
    Queued,
    /// Nothing was typed, and a later screen may be tried.
    Retry(Reason),
    /// Nothing was typed, and nothing will be under that gate.
    Refused(Reason),
    /// The terminal's Host or Worker is an older one that gates no input on rows.
    TooOld,
    /// It may have been typed.
    Unknown,
}

/// Why a due notice was not answered.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Reason {
    /// The switch is off.
    Off,
    /// The Session, its Worker or the Host could not take the input then.
    Unavailable,
    /// The terminal's Host cannot type a screen-gated key.
    Unsupported,
    /// Any other refusal of the request.
    Rejected,
    AgentGone,
    ScreenChanged,
    InputPending,
    AlreadyTyped,
    /// A person acted in the last moments.
    PersonRecent,
    /// A person has acted since the floor, and only their not having done so would do.
    PersonInput,
    /// The transcript is scrolled away from its end.
    ScrolledAway,
    /// A person took the prompt out of the composer.
    PromptRemoved,
}

impl Reason {
    /// A person at the terminal went first.
    const fn in_use(self) -> bool {
        matches!(
            self,
            Self::InputPending | Self::PersonRecent | Self::PersonInput | Self::ScrolledAway
        )
    }
}

/// How a notice's delivery ended.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum End {
    /// The Host took the prompt with its Enter, or the Enter that submits what the composer holds.
    Queued,
    Refused(Reason),
    /// The Enter may have been typed.
    Unknown,
    /// The delivery window closed first, with the reason the last look or attempt gave.
    Expired(Option<Reason>),
    /// The prompt is, or may be, in the composer, and its Enter was never typed.
    Unsubmitted(Option<Reason>),
}

impl End {
    /// What a person is told while the notice still stands; nothing of what they decided.
    const fn told(self) -> Option<QuotaResumeState> {
        match self {
            Self::Refused(reason)
            | Self::Expired(Some(reason))
            | Self::Unsubmitted(Some(reason)) => match reason {
                Reason::Off | Reason::PromptRemoved => None,
                reason if reason.in_use() => Some(QuotaResumeState::InUse),
                _ => Some(QuotaResumeState::Failed),
            },
            Self::Queued | Self::Unknown | Self::Expired(None) | Self::Unsubmitted(None) => {
                Some(QuotaResumeState::Failed)
            }
        }
    }
}

/// Whether a notice waits for a deadline.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Arming {
    /// Due this many milliseconds after it was seen.
    Armed(u64),
    /// No observed turn, clear composer or birth came before it, as after a Session restart.
    NoOrigin,
    /// On the clock of the machine it was printed on, its time has passed, lies too far ahead or
    /// names no unique instant, or it gives only a time and its evidence came from another day.
    NoDeadline,
}

pub(super) struct Run {
    pub(super) agent: HostAgentRun,
    last_revision: Option<u64>,
    phase: Phase,
    word: Option<Word>,
    /// The terminal's Host gates input on rows, as far as is known.
    gates_rows: bool,
    /// Since when the screens have shown a notice they cannot use, and whether that is recorded.
    unread: Option<(Instant, bool)>,
}

enum Phase {
    BeforeNotice(Option<Origin>),
    Notice(Notice),
}

struct Notice {
    retry: RetryTime,
    /// When the Agent goes on, past the minute the notice prints; none where that cannot be told.
    at: Option<u64>,
    /// The clear composer seen since, which another notice can have followed.
    since: Option<Origin>,
    wait: Option<Wait>,
    /// How its delivery ended, and when.
    ended: Option<(End, Instant)>,
    /// The last look that found it.
    seen: Instant,
    /// What the composer held then.
    input: Input,
}

/// What a person said about the limit that is over at `at`.
struct Word {
    at: u64,
    /// Whether to go on then, whatever the setting says.
    resume: Option<bool>,
    hidden: bool,
}

/// Where the current notice can have originated. A birth after the observer
/// started also works for Codex launched with an initial prompt, but in that
/// case the Host must be able to prove there has been no human terminal input.
#[derive(Clone, Copy)]
enum Origin {
    Born(u64),
    Clear(u64),
    /// The latest screen of an observed turn that was still working. A person
    /// may type into a working turn, as Codex takes a follow-up mid-turn; only
    /// input after this screen can answer the notice the turn ends with.
    Working {
        at: u64,
        revision: u64,
    },
}

struct Wait {
    first_revision: u64,
    /// The notice ended a turn that was seen, or a person asked to go on after it. Any other may be
    /// an old one that a resumed conversation shows, whose time of day reads as today's: input since
    /// the floor spends it.
    fresh: bool,
    /// The first look at the due notice. A sleeping machine takes none, so the delivery window
    /// opens when it wakes.
    due_since: Option<u64>,
    retry_after: Option<Instant>,
    attempts: u32,
    /// Why the last look or attempt typed nothing.
    reason: Option<Reason>,
    /// From when on whoever acts may be changing what is sent, where that is known: since the Host
    /// was asked to type the prompt, or since a person asked to go on.
    settled: Option<Instant>,
    prompt: Prompt,
    /// The transcript was taken back to its end, or may have been. That is not tried again.
    went_back: bool,
}

/// How far the prompt is on its way into an empty composer.
enum Prompt {
    /// It goes in with its Enter.
    Whole,
    /// Someone has acted since the floor, so it goes in alone.
    Alone,
    /// It was typed, or may have been, and is never typed again.
    Typed {
        /// The composer has shown text since.
        shown: bool,
    },
}

impl Origin {
    fn arm(self, retry: RetryTime, there: LocalTime, now: u64, revision: u64) -> Option<Wait> {
        let (observed_at, first_revision) = match self {
            Self::Born(at) => (at, 0),
            Self::Clear(at) => (at, revision),
            Self::Working { at, revision } => (at, revision),
        };
        retry
            .dated(there, now, observed_at)
            .then(|| Wait::new(first_revision, matches!(self, Self::Working { .. })))
    }
}

impl Wait {
    const fn new(first_revision: u64, fresh: bool) -> Self {
        Self {
            first_revision,
            fresh,
            due_since: None,
            retry_after: None,
            attempts: 0,
            reason: None,
            settled: None,
            prompt: Prompt::Whole,
            went_back: false,
        }
    }

    /// `end`, unless the prompt was typed and stays behind without its Enter.
    const fn without_enter(&self, end: End, reason: Option<Reason>) -> End {
        match self.prompt {
            Prompt::Typed { .. } => End::Unsubmitted(reason),
            Prompt::Whole | Prompt::Alone => end,
        }
    }
}

impl Run {
    pub(super) fn new(agent: HostAgentRun, born_while_observed: Option<u64>) -> Self {
        Self {
            agent,
            last_revision: None,
            phase: Phase::BeforeNotice(born_while_observed.map(Origin::Born)),
            word: None,
            gates_rows: true,
            unread: None,
        }
    }

    /// What the person said about the limit that the notice names.
    fn word(&self) -> Option<&Word> {
        let Phase::Notice(Notice { at: Some(at), .. }) = self.phase else {
            return None;
        };
        (self.word.as_ref()).filter(|word| word.at.abs_diff(at) <= SAME_LIMIT_MILLISECONDS)
    }

    /// Whether the notice is to be answered. `switch` is the setting, none without a prompt to send.
    pub(super) fn wanted(&self, switch: Option<bool>) -> bool {
        switch.is_some_and(|switch| self.word().and_then(|word| word.resume).unwrap_or(switch))
    }

    /// What Clients show about the notice, while it stands. `prompt` is the setting's.
    pub(super) fn view(
        &self,
        switch: bool,
        prompt: &str,
        now: u64,
        tick: Instant,
    ) -> Option<QuotaResumeView> {
        let Phase::Notice(notice) = &self.phase else {
            return None;
        };
        let at = notice.at?;
        if notice.since.is_some() || tick.duration_since(notice.seen) > OUT_OF_SIGHT {
            return None;
        }
        let wait = notice.wait.as_ref();
        let state = if let Some(wait) = wait.filter(|_| self.wanted(Some(switch))) {
            let first = self.unread.is_some() || wait.reason.is_some_and(Reason::in_use);
            if now >= at && first {
                QuotaResumeState::Held
            } else {
                QuotaResumeState::Waiting
            }
        } else if self.word().is_some_and(|word| word.hidden) {
            return None;
        } else if let Some((end, since)) = notice.ended {
            let sent = matches!(end, End::Queued | End::Unknown);
            if sent && tick.duration_since(since) < TAKEN_WITHIN {
                return None;
            }
            end.told()?
        } else if now < at {
            QuotaResumeState::Offered
        } else {
            return None;
        };
        let typed = wait.is_some_and(|wait| matches!(wait.prompt, Prompt::Typed { .. }));
        Some(QuotaResumeView {
            state,
            resumes_at: at,
            sends: (typed || notice.input == Input::Empty).then(|| prompt.to_owned()),
        })
    }

    /// Takes the word of a person who looks at the notice.
    pub(super) fn choose(&mut self, choice: QuotaResumeChoice, tick: Instant) {
        let word = self.word().map(|word| (word.resume, word.hidden));
        let (mut resume, mut hidden) = word.unwrap_or_default();
        let (Phase::Notice(notice), Some(revision)) = (&mut self.phase, self.last_revision) else {
            return;
        };
        let Some(at) = notice.at else {
            return;
        };
        match choice {
            QuotaResumeChoice::Resume => {
                (resume, hidden) = (Some(true), false);
                notice.ended = None;
                // One that waits may have an attempt on its way, so it stays what it is.
                let wait = notice.wait.get_or_insert_with(|| Wait::new(revision, true));
                if !wait.fresh {
                    (wait.fresh, wait.first_revision) = (true, revision);
                }
                // The gate asks for its quiet time before this moment too, and what the person did
                // there until they asked does not count.
                wait.settled = Some(tick + RETRY_INTERVAL);
            }
            QuotaResumeChoice::Decline => resume = Some(false),
            QuotaResumeChoice::Hide => hidden = true,
        }
        self.word = Some(Word { at, resume, hidden });
    }

    /// `there` reads the clock of the machine the Agent runs on, and `switch` is the setting, none
    /// without a prompt to send.
    pub(super) fn observe(
        &mut self,
        frame: TerminalFrameRoute,
        screen: Screen,
        now: u64,
        tick: Instant,
        there: impl FnOnce() -> Option<LocalTime>,
        switch: Option<bool>,
    ) -> Step {
        let revision = frame.revision;
        if self.last_revision.is_some_and(|seen| revision < seen) {
            return Step::Quiet;
        }
        self.last_revision = Some(revision);
        let unread = self.unread.take();

        match screen {
            Screen::Clear => {
                // A clear composer ends an observed turn, so the key that submits the next turn
                // cannot fall under this turn's floor.
                let (Phase::BeforeNotice(origin) | Phase::Notice(Notice { since: origin, .. })) =
                    &mut self.phase;
                *origin = Some(Origin::Clear(now));
                Step::Quiet
            }
            Screen::Working => {
                // Each working screen follows every key a person typed before
                // it, the one that submitted the turn included.
                self.phase = Phase::BeforeNotice(Some(Origin::Working { at: now, revision }));
                Step::Quiet
            }
            Screen::Quota { retry, input, rows } => {
                let origin = match &mut self.phase {
                    Phase::Notice(notice) if notice.retry == retry => {
                        (notice.since, notice.seen, notice.input) = (None, tick, input);
                        return self.deliver(frame, Some(input), rows, now, tick, switch);
                    }
                    Phase::BeforeNotice(origin) | Phase::Notice(Notice { since: origin, .. }) => {
                        *origin
                    }
                };
                let Some(there) = there() else {
                    return self.unread(Unread::TimeZone, unread, tick);
                };
                let at = retry.deadline(there, now);
                let wait = at
                    .and(origin)
                    .and_then(|origin| origin.arm(retry, there, now, revision));
                let arming = match (origin, at, &wait) {
                    (None, ..) => Arming::NoOrigin,
                    (_, Some(at), Some(_)) => Arming::Armed(at.saturating_sub(now)),
                    _ => Arming::NoDeadline,
                };
                self.phase = Phase::Notice(Notice {
                    retry,
                    at,
                    since: None,
                    wait,
                    ended: None,
                    seen: tick,
                    input,
                });
                Step::Notice(arming)
            }
            Screen::Away(rows) => match &mut self.phase {
                // The notice was the end of the transcript before a person scrolled it.
                Phase::Notice(notice) if notice.since.is_none() => {
                    notice.seen = tick;
                    self.deliver(frame, None, rows, now, tick, switch)
                }
                Phase::Notice(_) | Phase::BeforeNotice(_) => Step::Quiet,
            },
            Screen::Unread(reason) => {
                if let Phase::Notice(notice) = &mut self.phase {
                    notice.seen = tick;
                }
                self.unread(reason, unread, tick)
            }
        }
    }

    /// A notice that cannot be used now keeps its deadline, or the evidence for one: a later
    /// screen may be usable. `since` is what the last screen left of [`Self::unread`].
    fn unread(&mut self, reason: Unread, since: Option<(Instant, bool)>, tick: Instant) -> Step {
        let (since, recorded) = since.unwrap_or((tick, false));
        let due = !recorded && tick.duration_since(since) >= UNREAD_HOLD;
        self.unread = Some((since, recorded || due));
        if due {
            Step::Unread(reason)
        } else {
            Step::Quiet
        }
    }

    /// Decides what a due notice takes on this frame, whose composer holds `input`; none where the
    /// transcript is scrolled away from its end instead. `rows` are the ones a gate names.
    fn deliver(
        &mut self,
        frame: TerminalFrameRoute,
        input: Option<Input>,
        rows: Rows,
        now: u64,
        tick: Instant,
        switch: Option<bool>,
    ) -> Step {
        let wanted = self.wanted(switch);
        let Phase::Notice(Notice {
            at: Some(at),
            wait: Some(wait),
            ..
        }) = &mut self.phase
        else {
            return Step::Quiet;
        };
        if now < *at {
            return Step::Quiet;
        }
        if let Prompt::Typed { shown } = &mut wait.prompt {
            if input == Some(Input::Empty) && *shown {
                return self.end(End::Refused(Reason::PromptRemoved), tick);
            }
            *shown |= input == Some(Input::Draft);
        }
        let due_since = *wait.due_since.get_or_insert(now);
        if now >= due_since.saturating_add(RETRY_WINDOW_MILLISECONDS) {
            let end = wait.without_enter(End::Expired(wait.reason), wait.reason);
            return self.end(end, tick);
        }
        if wait.retry_after.is_some_and(|after| tick < after) {
            return Step::Quiet;
        }
        if !wanted {
            wait.reason = Some(Reason::Off);
            return Step::Quiet;
        }
        // Whoever acted since the floor may have answered a notice that is not known to be new.
        let after_input = self.gates_rows && wait.fresh;
        let left_alone = (wait.settled).map_or(LEFT_ALONE, |settled| {
            LEFT_ALONE.min(tick.duration_since(settled))
        });
        let (keys, age) = match (input, &wait.prompt) {
            (None, _) if after_input && !wait.went_back => (Keys::GoBack, Some(left_alone)),
            (None, _) => {
                wait.reason = Some(Reason::ScrolledAway);
                return Step::Quiet;
            }
            // The composer has yet to show the prompt.
            (Some(Input::Empty), Prompt::Typed { .. }) => return Step::Quiet,
            (Some(Input::Empty), Prompt::Alone) if after_input => {
                (Keys::PromptAlone, Some(Duration::ZERO))
            }
            (Some(Input::Empty), _) => (Keys::Prompt, None),
            (Some(Input::Draft), _) => (Keys::Submit, self.gates_rows.then_some(left_alone)),
        };
        let gate = match age {
            Some(age) => Gate::Rows { rows, age },
            None => {
                let Some(pid) = NonZeroU32::new(self.agent.pid()) else {
                    return Step::Quiet;
                };
                Gate::Frame(SendScreenGate {
                    pid,
                    creation_time: self.agent.created(),
                    generation: frame.generation,
                    revision: frame.revision,
                    // A draft is submitted as the frame shows it, so the input that wrote it is
                    // part of what is sent. Input after this frame still refuses the key.
                    first_revision: match keys {
                        Keys::Submit => frame.revision,
                        _ => wait.first_revision,
                    },
                })
            }
        };
        wait.retry_after = Some(tick + RETRY_INTERVAL);
        wait.attempts += 1;
        Step::Send(Attempt { keys, gate })
    }

    /// Takes what came of the attempt that the observation at `asked` decided on, and returns the
    /// end of the delivery when this is it. The answer came at `tick`.
    pub(super) fn answered(
        &mut self,
        keys: Keys,
        delivery: Delivery,
        asked: Instant,
        tick: Instant,
    ) -> Step {
        let Phase::Notice(Notice {
            wait: Some(wait), ..
        }) = &mut self.phase
        else {
            return Step::Quiet;
        };
        let end = match (delivery, keys) {
            (Delivery::Retry(reason), _) => {
                wait.reason = Some(reason);
                return Step::Quiet;
            }
            (Delivery::TooOld, _) => {
                self.gates_rows = false;
                wait.retry_after = None;
                return Step::Quiet;
            }
            (Delivery::Refused(Reason::PersonInput), Keys::Prompt)
                if self.gates_rows && wait.fresh =>
            {
                wait.prompt = Prompt::Alone;
                wait.reason = Some(Reason::PersonInput);
                wait.retry_after = None;
                return Step::Quiet;
            }
            (Delivery::Queued | Delivery::Unknown, Keys::PromptAlone) => {
                wait.prompt = Prompt::Typed { shown: false };
                wait.settled = Some(asked);
                // The Enter has a delivery window of its own, and the Host typed the prompt at some
                // time before it answered.
                wait.due_since = None;
                wait.reason = None;
                wait.retry_after = Some(tick + ENTER_DELAY);
                return Step::Quiet;
            }
            (Delivery::Queued | Delivery::Unknown, Keys::GoBack) => {
                wait.went_back = true;
                wait.retry_after = None;
                return Step::Quiet;
            }
            (Delivery::Queued, Keys::Prompt | Keys::Submit) => End::Queued,
            (Delivery::Unknown, Keys::Prompt | Keys::Submit) => End::Unknown,
            (Delivery::Refused(reason), _) => {
                wait.without_enter(End::Refused(reason), Some(reason))
            }
        };
        self.end(end, tick)
    }

    /// Ends the notice's wait.
    fn end(&mut self, end: End, tick: Instant) -> Step {
        match &mut self.phase {
            Phase::Notice(notice) => notice.wait.take().map_or(Step::Quiet, |wait| {
                notice.ended = Some((end, tick));
                Step::End(end, wait.attempts)
            }),
            Phase::BeforeNotice(_) => Step::Quiet,
        }
    }
}

pub(super) fn unix_now() -> Option<u64> {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .ok()
        .and_then(|duration| u64::try_from(duration.as_millis()).ok())
}

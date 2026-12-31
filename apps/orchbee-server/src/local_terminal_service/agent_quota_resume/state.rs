//! A notice has one wall-clock deadline and one Host input floor. A resize
//! changes the frame used for a send while preserving both of those facts.
//!
//! While nobody has acted since the floor, the prompt and its Enter go in as one input. Someone
//! who only looked, clicked or scrolled has not gone on, so after that the rows from the notice to
//! the composer decide: the prompt goes in alone while they stand, and its Enter follows once the
//! composer shows it. The prompt is typed at most once.
use std::{
    num::{NonZeroU32, NonZeroU64},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use orchbee_capability_node_protocol::{HostTerminalIdentity, SendScreenGate};
use orchbee_local_runtime::LocalTime;
use orchbee_terminal_protocol::{SCREEN_GATE_QUIET_MILLISECONDS, TerminalFrameRoute};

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
    /// The transcript is scrolled away from its end. Esc takes it back while these rows stand; none
    /// where Esc would do more than that, or may.
    Away(Option<Rows>),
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
    /// Submits what the composer holds.
    Enter,
    /// Takes a scrolled transcript back to its end.
    Escape,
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
    /// The transcript is scrolled away, and Esc took it back once already or would do more than that.
    ScrolledAway,
    /// A person took the prompt out of the composer.
    PromptRemoved,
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
    /// The time zone of the machine it was printed on could not be read. A later sample may.
    NoTimeZone,
}

pub(super) struct Run {
    pub(super) identity: HostTerminalIdentity,
    pub(super) agent: HostAgentRun,
    last_revision: Option<u64>,
    /// When the terminal was last sampled, whatever it showed.
    sampled: Option<u64>,
    phase: Phase,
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
    generation: NonZeroU64,
    wait: Option<Wait>,
    /// Its origin and the revision that first showed it, until the time zone of its machine can be
    /// read.
    unzoned: Option<(Origin, u64)>,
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
    deadline: u64,
    first_revision: u64,
    /// The notice ended a turn that was seen. Any other may be an old one that a resumed
    /// conversation shows, whose time of day reads as today's: input since the floor spends it.
    fresh: bool,
    /// When the delivery window opened, once due.
    window: Option<u64>,
    retry_after: Option<Instant>,
    attempts: u32,
    /// Why the last look or attempt typed nothing.
    reason: Option<Reason>,
    prompt: Prompt,
    /// Esc was typed to take the transcript back to its end.
    returned: bool,
}

/// How far the prompt is on its way into an empty composer.
enum Prompt {
    /// It goes in with its Enter.
    Whole,
    /// Someone has acted since the floor, so it goes in alone.
    Alone,
    /// It was typed, or may have been, and is never typed again.
    Typed {
        /// When the Host was asked to type it, so whoever acts while it does counts.
        asked: Instant,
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
        Some(Wait {
            deadline: retry.deadline(there, now, observed_at)?,
            first_revision,
            fresh: matches!(self, Self::Working { .. }),
            window: None,
            retry_after: None,
            attempts: 0,
            reason: None,
            prompt: Prompt::Whole,
            returned: false,
        })
    }
}

impl Wait {
    /// Whether the delivery window has closed. It opens at the first screen after the deadline that
    /// shows the notice or a scrolled transcript.
    fn closed(&mut self, now: u64) -> bool {
        let opened = *self.window.get_or_insert(now);
        now.saturating_sub(opened) >= RETRY_WINDOW_MILLISECONDS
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
    pub(super) fn new(
        identity: HostTerminalIdentity,
        agent: HostAgentRun,
        born_while_observed: Option<u64>,
    ) -> Self {
        Self {
            identity,
            agent,
            last_revision: None,
            sampled: None,
            phase: Phase::BeforeNotice(born_while_observed.map(Origin::Born)),
            gates_rows: true,
            unread: None,
        }
    }

    /// Takes note of a sample of the terminal, whatever it showed. After a gap as long as the
    /// delivery window an open one starts again: a machine that sleeps takes no samples, while a
    /// screen that hides the notice is still sampled.
    pub(super) fn sampled(&mut self, now: u64) {
        let last = self.sampled.replace(now).unwrap_or(now);
        if now.saturating_sub(last) >= RETRY_WINDOW_MILLISECONDS
            && let Phase::Notice(Notice {
                wait: Some(wait), ..
            }) = &mut self.phase
            && let Some(opened) = &mut wait.window
        {
            *opened = now;
        }
    }

    pub(super) fn observe(
        &mut self,
        frame: TerminalFrameRoute,
        screen: Screen,
        now: u64,
        tick: Instant,
        local_time: impl FnOnce() -> Option<LocalTime>,
        enabled: impl FnOnce() -> bool,
    ) -> Step {
        let TerminalFrameRoute {
            generation,
            revision,
            ..
        } = frame;
        if self.last_revision.is_some_and(|seen| revision < seen) {
            return Step::Quiet;
        }
        let changed = self.last_revision != Some(revision);
        self.last_revision = Some(revision);
        let unread = self.unread.take();

        match screen {
            Screen::Clear => {
                // A different viewport may omit the notice. A visible working
                // turn or a positive replacement in the same view can retire it.
                let replaces = match &self.phase {
                    Phase::Notice(notice) => changed && notice.generation == generation,
                    // A clear composer ends an observed turn, so the key that
                    // submits the next turn cannot fall under this turn's floor.
                    Phase::BeforeNotice(_) => true,
                };
                if replaces {
                    self.phase = Phase::BeforeNotice(Some(Origin::Clear(now)));
                }
                Step::Quiet
            }
            Screen::Working => {
                // Each working screen follows every key a person typed before
                // it, the one that submitted the turn included.
                self.phase = Phase::BeforeNotice(Some(Origin::Working { at: now, revision }));
                Step::Quiet
            }
            Screen::Quota { retry, input, rows } => {
                let (origin, first_shown, again) = match self.phase {
                    Phase::Notice(ref notice) if notice.retry == retry => match notice.unzoned {
                        Some((origin, first_shown)) => (Some(origin), first_shown, true),
                        None => {
                            return self.deliver(frame, Some(input), Some(rows), now, tick, enabled);
                        }
                    },
                    Phase::Notice(_) => (None, revision, false),
                    Phase::BeforeNotice(origin) => (origin, revision, false),
                };
                let mut unzoned = None;
                let (wait, arming) = match origin.map(|origin| (origin, local_time())) {
                    None => (None, Arming::NoOrigin),
                    Some((origin, None)) => {
                        unzoned = Some((origin, first_shown));
                        (None, Arming::NoTimeZone)
                    }
                    Some((origin, Some(there))) => origin
                        .arm(retry, there, now, first_shown)
                        .map_or((None, Arming::NoDeadline), |wait| {
                            let delay = wait.deadline.saturating_sub(now);
                            (Some(wait), Arming::Armed(delay))
                        }),
                };
                self.phase = Phase::Notice(Notice {
                    retry,
                    generation,
                    wait,
                    unzoned,
                });
                if again && arming == Arming::NoTimeZone {
                    Step::Quiet
                } else {
                    Step::Notice(arming)
                }
            }
            // The notice was the end of the transcript before a person scrolled it.
            Screen::Away(rows) => self.deliver(frame, None, rows, now, tick, enabled),
            Screen::Unread(reason) => {
                if let Phase::Notice(Notice {
                    wait: Some(wait), ..
                }) = &mut self.phase
                    && wait.window.is_some()
                    && wait.closed(now)
                {
                    let end = wait.without_enter(End::Expired(wait.reason), wait.reason);
                    return self.end(end);
                }
                // The notice keeps its deadline; a later screen may be usable again.
                let (since, recorded) = unread.unwrap_or((tick, false));
                let due = !recorded && tick.duration_since(since) >= UNREAD_HOLD;
                self.unread = Some((since, recorded || due));
                if due {
                    Step::Unread(reason)
                } else {
                    Step::Quiet
                }
            }
        }
    }

    /// Decides what a due notice takes on this frame, whose composer holds `input`; none where the
    /// transcript is scrolled away from its end instead. `rows` are the ones a gate can name.
    fn deliver(
        &mut self,
        frame: TerminalFrameRoute,
        input: Option<Input>,
        rows: Option<Rows>,
        now: u64,
        tick: Instant,
        enabled: impl FnOnce() -> bool,
    ) -> Step {
        let Phase::Notice(Notice {
            wait: Some(wait), ..
        }) = &mut self.phase
        else {
            return Step::Quiet;
        };
        let by_rows = self.gates_rows && wait.fresh;
        if now < wait.deadline || (input.is_none() && !by_rows) {
            return Step::Quiet;
        }
        if let Prompt::Typed { shown, .. } = &mut wait.prompt {
            if input == Some(Input::Empty) && *shown {
                return self.end(End::Refused(Reason::PromptRemoved));
            }
            *shown |= input == Some(Input::Draft);
        }
        if wait.closed(now) {
            let end = wait.without_enter(End::Expired(wait.reason), wait.reason);
            return self.end(end);
        }
        if wait.retry_after.is_some_and(|after| tick < after) {
            return Step::Quiet;
        }
        if !enabled() {
            wait.reason = Some(Reason::Off);
            return Step::Quiet;
        }
        let (keys, age) = match (input, &wait.prompt) {
            (None, _) if wait.returned || rows.is_none() => {
                wait.reason = Some(Reason::ScrolledAway);
                return Step::Quiet;
            }
            (None, _) => (Keys::Escape, Some(LEFT_ALONE)),
            // The composer has yet to show the prompt.
            (Some(Input::Empty), Prompt::Typed { .. }) => return Step::Quiet,
            (Some(Input::Empty), Prompt::Alone) if by_rows => {
                (Keys::PromptAlone, Some(Duration::ZERO))
            }
            (Some(Input::Empty), _) => (Keys::Prompt, None),
            // Nobody had acted shortly before the prompt went in. Whoever has since then may be
            // changing it.
            (Some(Input::Draft), Prompt::Typed { asked, .. }) if by_rows => (
                Keys::Enter,
                Some(LEFT_ALONE.min(tick.duration_since(*asked))),
            ),
            (Some(Input::Draft), _) => (Keys::Enter, by_rows.then_some(LEFT_ALONE)),
        };
        let gate = match rows.zip(age) {
            Some((rows, age)) => Gate::Rows { rows, age },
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
                        Keys::Enter => frame.revision,
                        _ => wait.first_revision,
                    },
                })
            }
        };
        wait.retry_after = Some(tick + RETRY_INTERVAL);
        wait.attempts += 1;
        Step::Send(Attempt { keys, gate })
    }

    /// Takes what came of the attempt that the last observation asked for, at that observation's
    /// time `now` and `asked`, and returns the end of the delivery when this is it. The answer came
    /// at `tick`.
    pub(super) fn answered(
        &mut self,
        keys: Keys,
        delivery: Delivery,
        now: u64,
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
                wait.prompt = Prompt::Typed {
                    asked,
                    shown: false,
                };
                // The Enter has a delivery window of its own.
                wait.window = Some(now);
                wait.reason = None;
                // The Host typed the prompt at some time before it answered.
                wait.retry_after = Some(tick + ENTER_DELAY);
                return Step::Quiet;
            }
            (Delivery::Queued | Delivery::Unknown, Keys::Escape) => {
                wait.returned = true;
                wait.retry_after = None;
                return Step::Quiet;
            }
            (Delivery::Queued, Keys::Prompt | Keys::Enter) => End::Queued,
            (Delivery::Unknown, Keys::Prompt | Keys::Enter) => End::Unknown,
            (Delivery::Refused(reason), _) => {
                wait.without_enter(End::Refused(reason), Some(reason))
            }
        };
        self.end(end)
    }

    /// Ends the notice's wait.
    fn end(&mut self, end: End) -> Step {
        match &mut self.phase {
            Phase::Notice(notice) => notice
                .wait
                .take()
                .map_or(Step::Quiet, |wait| Step::End(end, wait.attempts)),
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

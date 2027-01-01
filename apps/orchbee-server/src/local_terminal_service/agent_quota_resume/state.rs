//! A notice has one wall-clock deadline and one Host input floor. A resize
//! changes the frame used for a send while preserving both of those facts.
//!
//! A turn that works ends a notice, and so does another limit in its place or another Codex.
//! Nothing else does, above all no empty composer under something else: `/new`, `/resume`, `/model`
//! and a resize all show one, and the same notice can stand there again after each. One that ended
//! by mistake would come back as a new one that nobody called off; one that is kept too long is
//! only hidden, and nothing is typed or told of it until it is back. A scrolled transcript does not
//! say whose it is, so it is the notice's only where the last screen before it showed the notice.
//!
//! A person's no outlasts the notice: it counts for that reset in this terminal, whichever
//! conversation, turn or Codex there stops at a limit that ends then, until they ask again. Two
//! conversations that stand at one limit look alike here, so they share one notice: what was called
//! off in one is off in both, and what is due goes into the one on the screen, whose line says so.
//!
//! While nobody has acted since the floor, the prompt and its Enter go in as one input. Someone
//! who only looked, clicked or scrolled has not gone on, so after that the rows from the notice to
//! the composer decide: the prompt goes in alone while they stand, and its Enter follows once the
//! composer shows it. The prompt is typed at most once.
use std::{
    num::NonZeroU32,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use orchbee_capability_node_protocol::{HostTerminalIdentity, SendScreenGate};
use orchbee_local_runtime::LocalTime;
use orchbee_terminal_protocol::{SCREEN_GATE_QUIET_MILLISECONDS, TerminalFrameRoute};
use orchbee_workbench_protocol::{
    MAXIMUM_QUOTA_RESUME_SHOWN_PROMPT_BYTES, QuotaResumePhase, QuotaResumeStop, QuotaResumeView,
};

use crate::session_coordinator::HostAgentRun;

use super::codex::{Input, Reset, RetryTime, Rows, Unread};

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

/// How long the screens have to agree before Clients are told that a notice names no time, or are
/// told nothing more of one that is not shown, so that a screen still being drawn or a list that
/// opens while a person types changes nothing.
const SETTLED: Duration = Duration::from_secs(3);

/// How far apart two notices of one reset can be. Codex prints the minute, and the service can name
/// another second each time.
const SAME_RESET_MILLISECONDS: u64 = 2 * 60_000;
/// The most ended notices that are remembered in one terminal.
const MAXIMUM_PAST: usize = 64;

/// The person's saved settings.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) struct Saved {
    pub(super) enabled: bool,
    pub(super) prompt: String,
}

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
    /// A person called off the resume after that reset before.
    CalledOff,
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
    /// Names the notice that has stood for a while without a time that can be read.
    timeless: Option<u64>,
    /// The notices that ended in this terminal, the latest last.
    past: Vec<Past>,
    /// The last screen that was no scrolled transcript showed the notice, with or without a time.
    here: bool,
    /// Clients are told nothing: the Agent is not in the terminal now, or its screens have hidden
    /// the notice for a while.
    away: bool,
    /// Since when no sample has shown what Clients are told of.
    hidden: Option<Instant>,
    /// The last name given to a notice.
    named: u64,
}

enum Phase {
    BeforeNotice(Option<Origin>),
    Notice(Notice),
}

/// What is remembered of a notice that ended.
struct Past {
    id: u64,
    /// None for one that named no time.
    retry: Option<RetryTime>,
    at: Option<u64>,
    choice: Option<bool>,
}

struct Notice {
    /// Names the notice to Clients.
    id: u64,
    retry: RetryTime,
    /// The clear composer seen since, which another notice can have followed.
    since: Option<Origin>,
    due: Due,
    /// Whether a person asked for the resume or called it off, for this notice alone.
    choice: Option<bool>,
    /// The composer last held text other than the typed prompt.
    draft: bool,
    wait: Option<Wait>,
    /// How the last wait ended.
    end: Option<End>,
    /// Its origin and the revision that first showed it, until the time zone of its machine can be
    /// read.
    unzoned: Option<(Option<Origin>, u64)>,
}

/// When a notice comes due, as Clients show it.
#[derive(Clone, Copy)]
enum Due {
    /// Its origin was seen, so it is answered by itself while the switch is on.
    At(u64),
    /// It may be an old one, so only a person's word has it answered.
    Unseen(u64),
    /// Its time had passed when a person's own step showed it, as `codex resume` does, so there is
    /// nothing to wait for.
    Passed,
    Unknown(QuotaResumeStop),
}

impl Due {
    /// When it can be answered, by itself or at a person's word.
    const fn at(self) -> Option<u64> {
        match self {
            Self::At(at) | Self::Unseen(at) => Some(at),
            Self::Passed | Self::Unknown(_) => None,
        }
    }

    /// Of a notice that came with `origin` and got `wait`, on the clock `there` of its machine.
    fn of(
        retry: RetryTime,
        origin: Option<Origin>,
        wait: Option<&Wait>,
        there: Option<LocalTime>,
        now: u64,
    ) -> Self {
        if let Some(wait) = wait {
            return Self::At(wait.deadline);
        }
        let Some(there) = there else {
            return Self::Unknown(QuotaResumeStop::NoTimeZone);
        };
        match retry.reset(there, now) {
            Reset::At(at) => Self::Unseen(at),
            // As after a Session restart, whose person may still count on the resume.
            Reset::Passed if origin.is_none() => Self::Unseen(now),
            Reset::Passed => Self::Passed,
            Reset::TooFar => Self::Unknown(QuotaResumeStop::TooFar),
            Reset::ClockChange => Self::Unknown(QuotaResumeStop::ClockChange),
        }
    }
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
        Some(Wait::new(
            retry.deadline(there, now, observed_at)?,
            first_revision,
            matches!(self, Self::Working { .. }),
        ))
    }
}

impl Notice {
    /// The prompt was typed, or may have been, and waits for its Enter.
    fn typed(&self) -> bool {
        (self.wait.as_ref()).is_some_and(|wait| matches!(wait.prompt, Prompt::Typed { .. }))
    }

    /// Whether the notice is answered, given whether the switch is on.
    fn wanted(&self, enabled: impl FnOnce() -> bool) -> bool {
        self.choice.unwrap_or_else(enabled)
    }

    fn phase(&self, enabled: bool) -> Option<(QuotaResumePhase, Option<QuotaResumeStop>)> {
        let stopped = |stop| Some((QuotaResumePhase::Stopped, Some(stop)));
        match self.end {
            // Codex goes on, and its next screen retires the notice.
            Some(End::Queued) => return None,
            // Whoever called it off may have done so while the keys were on their way.
            Some(End::Unknown) => return stopped(QuotaResumeStop::Unconfirmed),
            _ if self.choice == Some(false) => return Some((QuotaResumePhase::CalledOff, None)),
            _ => {}
        }
        match (self.due, &self.wait, self.end) {
            (Due::Unknown(stop), ..) if enabled => stopped(stop),
            // Without the switch nothing was to come of it, so there is nothing to say.
            (Due::Passed | Due::Unknown(_), ..) => None,
            (Due::At(_) | Due::Unseen(_), Some(wait), _) if self.wanted(|| enabled) => {
                let held = wait.window.is_some() && wait.reason == Some(Reason::PersonRecent);
                let phase = if held {
                    QuotaResumePhase::Held
                } else {
                    QuotaResumePhase::Waiting
                };
                Some((phase, None))
            }
            (Due::Unseen(_), None, None) => {
                let phase = if enabled {
                    QuotaResumePhase::Stopped
                } else {
                    QuotaResumePhase::Offered
                };
                Some((phase, Some(QuotaResumeStop::MayBeOld)))
            }
            (Due::At(_) | Due::Unseen(_), None, Some(end)) if !end.switched_off() => {
                stopped(end.stop())
            }
            (Due::At(_) | Due::Unseen(_), ..) => Some((QuotaResumePhase::Offered, None)),
        }
    }
}

impl End {
    /// The delivery window closed while the switch was off.
    fn switched_off(self) -> bool {
        self == Self::Expired(Some(Reason::Off))
    }

    /// What Clients say about a notice that was not answered.
    const fn stop(self) -> QuotaResumeStop {
        match self {
            Self::Queued | Self::Unknown => QuotaResumeStop::Unconfirmed,
            Self::Unsubmitted(_) => QuotaResumeStop::NotSent,
            Self::Refused(reason) | Self::Expired(Some(reason)) => match reason {
                Reason::Unsupported => QuotaResumeStop::HostTooOld,
                Reason::PersonRecent => QuotaResumeStop::PersonBusy,
                Reason::PersonInput => QuotaResumeStop::PersonInput,
                Reason::PromptRemoved => QuotaResumeStop::PromptRemoved,
                Reason::ScrolledAway => QuotaResumeStop::ScrolledAway,
                Reason::Off
                | Reason::Unavailable
                | Reason::Rejected
                | Reason::AgentGone
                | Reason::ScreenChanged
                | Reason::InputPending
                | Reason::AlreadyTyped => QuotaResumeStop::NotReady,
            },
            Self::Expired(None) => QuotaResumeStop::NotReady,
        }
    }
}

impl Wait {
    const fn new(deadline: u64, first_revision: u64, fresh: bool) -> Self {
        Self {
            deadline,
            first_revision,
            fresh,
            window: None,
            retry_after: None,
            attempts: 0,
            reason: None,
            prompt: Prompt::Whole,
            returned: false,
        }
    }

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
            timeless: None,
            past: Vec::new(),
            here: false,
            away: false,
            hidden: None,
            named: 0,
        }
    }

    /// Another Codex is in the terminal, as after `codex resume`, or another Host has it. It starts
    /// anew, but for what is remembered of the notices here.
    pub(super) fn follow(
        &mut self,
        identity: HostTerminalIdentity,
        agent: HostAgentRun,
        born_while_observed: Option<u64>,
    ) {
        self.replace(Phase::BeforeNotice(None));
        *self = Self {
            past: std::mem::take(&mut self.past),
            named: self.named,
            ..Self::new(identity, agent, born_while_observed)
        };
    }

    /// Ends the notice there is, and remembers it.
    fn replace(&mut self, next: Phase) {
        let past = match std::mem::replace(&mut self.phase, next) {
            Phase::Notice(notice) => Some(Past {
                id: notice.id,
                retry: Some(notice.retry),
                at: notice.due.at(),
                choice: notice.choice,
            }),
            Phase::BeforeNotice(_) => self.timeless.take().map(|id| Past {
                id,
                retry: None,
                at: None,
                choice: None,
            }),
        };
        let Some(mut past) = past else {
            return;
        };
        // It can have been here before, and have come back when its time could not be told.
        if let Some(earlier) = self.past.iter().position(|earlier| earlier.id == past.id) {
            let earlier = self.past.remove(earlier);
            past.at = past.at.or(earlier.at);
            past.choice = past.choice.or(earlier.choice);
        } else if self.past.len() == MAXIMUM_PAST {
            self.past.remove(0);
        }
        self.past.push(past);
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

    /// A sample saw no Agent in the terminal, or another one.
    pub(super) const fn leave(&mut self) {
        self.away = true;
    }

    /// What a person asked of the notice `id`: to have it answered, at once where its time has
    /// come, or not. False when that notice is gone or cannot be answered.
    pub(super) fn choose(&mut self, id: u64, resume: bool) -> bool {
        let Phase::Notice(notice) = &mut self.phase else {
            return false;
        };
        let Some(at) = notice.due.at() else {
            return false;
        };
        if self.away || notice.id != id || notice.end == Some(End::Queued) {
            return false;
        }
        if resume && !(notice.choice == Some(true) && notice.wait.is_some()) {
            // They see the notice and vouch for it, and what they did before that is no answer.
            let floor = self.last_revision.unwrap_or_default();
            notice.wait = Some(Wait::new(at, floor, true));
            notice.end = None;
        }
        notice.choice = Some(resume);
        true
    }

    /// Whether the notice that an attempt was made for is still to be answered.
    pub(super) fn admits(&self, id: u64, enabled: bool) -> bool {
        matches!(&self.phase, Phase::Notice(notice)
            if notice.id == id && notice.wait.is_some() && notice.wanted(|| enabled))
    }

    /// Whether `screen` shows a notice that has yet to be read on the clock of its machine.
    pub(super) fn wants_local_time(&self, screen: Screen) -> bool {
        matches!(screen, Screen::Quota { retry, .. }
            if !matches!(&self.phase, Phase::Notice(notice)
                if notice.retry == retry && notice.unzoned.is_none()))
    }

    /// The name of the notice on the screen.
    pub(super) const fn notice(&self) -> Option<u64> {
        match &self.phase {
            Phase::Notice(notice) => Some(notice.id),
            Phase::BeforeNotice(_) => None,
        }
    }

    /// What Clients show about the notice on the screen.
    pub(super) fn view(&self, saved: &Saved, now: u64) -> Option<QuotaResumeView> {
        if self.away {
            return None;
        }
        let (id, phase, stop, at, draft) = match &self.phase {
            Phase::Notice(notice) => {
                let (phase, stop) = notice.phase(saved.enabled)?;
                (notice.id, phase, stop, notice.due.at(), notice.draft)
            }
            Phase::BeforeNotice(_) => {
                let id = self.timeless.filter(|_| saved.enabled)?;
                let stop = Some(QuotaResumeStop::NoTime);
                (id, QuotaResumePhase::Stopped, stop, None, false)
            }
        };
        Some(QuotaResumeView {
            notice: id,
            phase,
            stop,
            // Asking again would meet the same Host.
            at: at.filter(|_| stop != Some(QuotaResumeStop::HostTooOld)),
            due: at.is_some_and(|at| at <= now),
            draft,
            prompt: shown_prompt(&saved.prompt),
        })
    }

    /// Takes note of whether a sample shows what Clients are told of: a notice that can be answered
    /// there, or a transcript scrolled away from it. Nothing is typed while a picker, a shell or
    /// another conversation hides it, so nothing is promised either until it shows again.
    fn look(&mut self, screen: Option<Screen>, tick: Instant) {
        self.here = match screen {
            Some(Screen::Quota { .. }) => true,
            // Whichever conversation was there is the one that was scrolled.
            Some(Screen::Away(_)) => self.here,
            Some(Screen::Unread(Unread::Time)) => matches!(self.phase, Phase::BeforeNotice(_)),
            Some(Screen::Clear | Screen::Working | Screen::Unread(_)) | None => false,
        };
        if self.here {
            self.hidden = None;
            self.away = false;
        } else {
            let since = *self.hidden.get_or_insert(tick);
            self.away |= tick.duration_since(since) >= SETTLED;
        }
    }

    /// The name of the notice that has just come up with this time: the one it had before, where no
    /// turn ended with it now, so that a line somebody closed stays closed. Else one that no earlier
    /// notice of this terminal has, also none before a Session restart.
    fn name(&mut self, retry: Option<RetryTime>, turn: bool, now: u64) -> u64 {
        let known = (self.past.iter().rev()).find(|past| !turn && past.retry == retry);
        if let Some(past) = known {
            return past.id;
        }
        self.named = now.max(self.named + 1);
        self.named
    }

    /// Whether the last that a person said of the reset `at`, or of this very notice where no turn
    /// ended with it now, was no.
    fn called_off(&self, retry: RetryTime, turn: bool, at: u64) -> bool {
        let said = self.past.iter().rev().find_map(|past| {
            let same = (past.at).is_some_and(|past| past.abs_diff(at) <= SAME_RESET_MILLISECONDS);
            past.choice
                .filter(|_| same || (!turn && past.retry == Some(retry)))
        });
        said == Some(false)
    }

    /// Decides what one sample asks for; no screen where it shows nothing that is known.
    pub(super) fn observe(
        &mut self,
        frame: TerminalFrameRoute,
        screen: Option<Screen>,
        now: u64,
        tick: Instant,
        local_time: impl FnOnce() -> Option<LocalTime>,
        enabled: impl FnOnce() -> bool,
    ) -> Step {
        let TerminalFrameRoute { revision, .. } = frame;
        if self.last_revision.is_some_and(|seen| revision < seen) {
            return Step::Quiet;
        }
        self.look(screen, tick);
        let Some(screen) = screen else {
            return Step::Quiet;
        };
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
                self.replace(Phase::BeforeNotice(Some(Origin::Working {
                    at: now,
                    revision,
                })));
                Step::Quiet
            }
            Screen::Quota { retry, input, rows } => {
                let (known, origin, first_shown) = match &mut self.phase {
                    Phase::Notice(notice) if notice.retry == retry => {
                        notice.since = None;
                        notice.draft = input == Input::Draft && !notice.typed();
                        let Some((origin, first_shown)) = notice.unzoned else {
                            return self.deliver(
                                frame,
                                Some(input),
                                Some(rows),
                                now,
                                tick,
                                enabled,
                            );
                        };
                        (true, origin, first_shown)
                    }
                    Phase::Notice(notice) => {
                        let since = notice.since;
                        self.replace(Phase::BeforeNotice(since));
                        (false, since, revision)
                    }
                    Phase::BeforeNotice(origin) => (false, *origin, revision),
                };
                let there = local_time();
                let wait = origin
                    .zip(there)
                    .and_then(|(origin, there)| origin.arm(retry, there, now, first_shown));
                let due = Due::of(retry, origin, wait.as_ref(), there, now);
                let turn = matches!(origin, Some(Origin::Working { .. }));
                let off = (due.at()).is_some_and(|at| self.called_off(retry, turn, at));
                let choice = off.then_some(false);
                let wait = wait.filter(|_| !off);
                let arming = match (&wait, origin, there) {
                    _ if off => Arming::CalledOff,
                    (Some(wait), ..) => Arming::Armed(wait.deadline.saturating_sub(now)),
                    (None, None, _) => Arming::NoOrigin,
                    (None, Some(_), None) => Arming::NoTimeZone,
                    (None, Some(_), Some(_)) => Arming::NoDeadline,
                };
                let unzoned = there.is_none().then_some((origin, first_shown));
                if known && let Phase::Notice(notice) = &mut self.phase {
                    // It is the notice that Clients know, whose time can be told now or still not.
                    notice.due = due;
                    notice.choice = choice;
                    notice.wait = wait;
                    notice.unzoned = unzoned;
                    return match arming {
                        Arming::Armed(_) | Arming::NoDeadline | Arming::CalledOff => {
                            Step::Notice(arming)
                        }
                        Arming::NoOrigin | Arming::NoTimeZone => Step::Quiet,
                    };
                }
                let id = self.name(Some(retry), turn, now);
                self.replace(Phase::Notice(Notice {
                    id,
                    retry,
                    since: None,
                    due,
                    choice,
                    draft: input == Input::Draft,
                    wait,
                    end: None,
                    unzoned,
                }));
                Step::Notice(arming)
            }
            // The notice was the end of the transcript before a person scrolled it.
            Screen::Away(rows) if self.here => self.deliver(frame, None, rows, now, tick, enabled),
            Screen::Away(_) => Step::Quiet,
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
                let stood = tick.duration_since(since);
                if reason == Unread::Time
                    && stood >= SETTLED
                    && self.timeless.is_none()
                    && let Phase::BeforeNotice(origin) = &self.phase
                {
                    let turn = matches!(origin, Some(Origin::Working { .. }));
                    self.timeless = Some(self.name(None, turn, now));
                }
                let due = !recorded && stood >= UNREAD_HOLD;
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
            wait: Some(wait),
            choice,
            ..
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
        if !choice.unwrap_or_else(enabled) {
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
            Phase::Notice(notice) => notice.wait.take().map_or(Step::Quiet, |wait| {
                notice.end = Some(end);
                Step::End(end, wait.attempts)
            }),
            Phase::BeforeNotice(_) => Step::Quiet,
        }
    }
}

/// The prompt as Clients show it, cut at its end where it is long.
fn shown_prompt(prompt: &str) -> String {
    const ELLIPSIS: &str = "…";
    if prompt.len() <= MAXIMUM_QUOTA_RESUME_SHOWN_PROMPT_BYTES {
        return prompt.to_owned();
    }
    let kept = prompt.floor_char_boundary(MAXIMUM_QUOTA_RESUME_SHOWN_PROMPT_BYTES - ELLIPSIS.len());
    format!("{}{ELLIPSIS}", &prompt[..kept])
}

pub(super) fn unix_now() -> Option<u64> {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .ok()
        .and_then(|duration| u64::try_from(duration.as_millis()).ok())
}

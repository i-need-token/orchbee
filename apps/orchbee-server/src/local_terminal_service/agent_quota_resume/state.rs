//! A notice has one wall-clock deadline and one Host input floor. A resize
//! changes the frame used for a send while preserving both of those facts.
use std::{
    num::{NonZeroU32, NonZeroU64},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use orchbee_capability_node_protocol::{HostTerminalIdentity, SendScreenGate};
use orchbee_local_runtime::LocalTime;
use orchbee_terminal_protocol::{SCREEN_GATE_QUIET_MILLISECONDS, TerminalFrameRoute};

use crate::session_coordinator::HostAgentRun;

use super::codex::{Input, RetryTime, Unread};

const RETRY_WINDOW_MILLISECONDS: u64 = 5 * 60_000;
const RETRY_INTERVAL: Duration = Duration::from_millis(SCREEN_GATE_QUIET_MILLISECONDS);
/// How long a notice cannot be used before that is recorded, so a person at the composer is not.
const UNREAD_HOLD: Duration = Duration::from_secs(60);

#[derive(Clone, Copy)]
pub(super) enum Screen {
    Clear,
    Working,
    Quota {
        retry: RetryTime,
        input: Input,
    },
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
    /// Type the prompt under this gate, or submit a draft as it stands.
    Send(SendScreenGate, Input),
    /// The delivery window closed before an attempt had a final outcome.
    Expired(Expiry),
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

/// How a delivery window closed without a final outcome.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) struct Expiry {
    pub(super) attempts: u32,
    /// The last transient refusal; none when no attempt was refused.
    pub(super) refused: Option<&'static str>,
    /// The switch was off at the last due sample.
    pub(super) off: bool,
}

pub(super) struct Run {
    pub(super) identity: HostTerminalIdentity,
    pub(super) agent: HostAgentRun,
    last_revision: Option<u64>,
    phase: Phase,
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
    /// The first sample at or after the deadline. A sleeping machine takes no
    /// samples, so its delivery window opens when it wakes.
    due_since: Option<u64>,
    retry_after: Option<Instant>,
    attempts: u32,
    refused: Option<&'static str>,
    off: bool,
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
            due_since: None,
            retry_after: None,
            attempts: 0,
            refused: None,
            off: false,
        })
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
            phase: Phase::BeforeNotice(born_while_observed.map(Origin::Born)),
            unread: None,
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
            Screen::Quota { retry, input } => {
                let (origin, first_shown, again) = match self.phase {
                    Phase::Notice(ref notice) if notice.retry == retry => match notice.unzoned {
                        Some((origin, first_shown)) => (Some(origin), first_shown, true),
                        None => return self.try_send(frame, now, tick, enabled, input),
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
            Screen::Unread(reason) => {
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

    fn try_send(
        &mut self,
        frame: TerminalFrameRoute,
        now: u64,
        tick: Instant,
        enabled: impl FnOnce() -> bool,
        input: Input,
    ) -> Step {
        let Phase::Notice(notice) = &mut self.phase else {
            return Step::Quiet;
        };
        let Some(wait) = notice.wait.as_mut() else {
            return Step::Quiet;
        };
        if now < wait.deadline {
            return Step::Quiet;
        }
        let due_since = *wait.due_since.get_or_insert(now);
        if now >= due_since.saturating_add(RETRY_WINDOW_MILLISECONDS) {
            let expiry = Expiry {
                attempts: wait.attempts,
                refused: wait.refused,
                off: wait.off,
            };
            notice.wait = None;
            return Step::Expired(expiry);
        }
        if wait.retry_after.is_some_and(|after| tick < after) {
            return Step::Quiet;
        }
        wait.off = !enabled();
        if wait.off {
            return Step::Quiet;
        }
        let Some(pid) = NonZeroU32::new(self.agent.pid()) else {
            return Step::Quiet;
        };
        wait.retry_after = Some(tick + RETRY_INTERVAL);
        wait.attempts += 1;
        // A draft is submitted as the frame shows it, so the input that wrote it is part of what
        // is sent. Input after this frame still refuses the key.
        let first_revision = match input {
            Input::Empty => wait.first_revision,
            Input::Draft => frame.revision,
        };
        Step::Send(
            SendScreenGate {
                pid,
                creation_time: self.agent.created(),
                generation: frame.generation,
                revision: frame.revision,
                first_revision,
            },
            input,
        )
    }

    /// Records a transient refusal; the next due sample may try again.
    pub(super) fn refused(&mut self, reason: &'static str) {
        if let Phase::Notice(Notice {
            wait: Some(wait), ..
        }) = &mut self.phase
        {
            wait.refused = Some(reason);
        }
    }

    /// Ends the notice's wait after an attempt with a final outcome, and returns how many
    /// attempts it made.
    pub(super) fn finish(&mut self) -> u32 {
        match &mut self.phase {
            Phase::Notice(notice) => notice.wait.take().map_or(0, |wait| wait.attempts),
            Phase::BeforeNotice(_) => 0,
        }
    }
}

pub(super) fn unix_now() -> Option<u64> {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .ok()
        .and_then(|duration| u64::try_from(duration.as_millis()).ok())
}

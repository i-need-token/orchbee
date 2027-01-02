//! The identity state of one Terminal generation: settle window, runs, hand-off, and bounded
//! staleness. Pure: callers supply complete samples, failures, and their sampling instants.
//!
//! Invariants:
//! - Exactly one current result; `unknown` always carries one reason.
//! - A run starts only after the same anchor (identifier and creation time) appears in two
//!   successful samples at least [`SETTLE`] apart, and its sequence number is never reused.
//! - A run continues only while a successful sample contains its exact anchor, or hands off to
//!   a same-provider descendant whose nearest departed ancestor is that anchor; a reused
//!   identifier never continues or transfers a run.
//! - Failed samples never end a run; after [`STALE`] without success the result is
//!   `unknown` with `sample-failed`.
//! - Ambiguity is timed from the first sample of an unbroken ambiguous stretch, so a published run
//!   whose screen no sample can attribute stops standing for its last state after [`STALE`].
//! - Arguments that no grammar lists, and a command line that cannot be read, leave open whether
//!   the Agent runs with its interface or without one. Such a run is an `agent` once its interface
//!   showed in the terminal, and from then on until it ends.
//! - A run is published to Panel reports once it is an `agent`, and stays published until it ends.
//! - A run is `confirmed` only while the shell-echoed command it started in is still open, and
//!   only when its anchor descends from the shell through processes all created after the Host
//!   read that command's start marker. Samples cannot place a start between two of them, and an
//!   older process can start an Agent on its own, so without that evidence the run stays
//!   `recognized`.

use orchbee_agent_observation_protocol::{
    AgentAnchor, AgentAnchorEvidence, AgentIdentityGrade, AgentIdentityUnknownReason as Reason,
    AgentIdentityUnsupportedReason, AgentProcessIdentity as Identity, AgentProcessRow,
    AgentReportProvider, AgentSampleVerdict,
};
use std::time::{Duration, Instant};

#[cfg(test)]
mod tests;

/// Two successful samples at least this far apart settle a new anchor.
pub(crate) const SETTLE: Duration = Duration::from_millis(500);
/// Failed samples keep the last result for at most this long.
pub(crate) const STALE: Duration = Duration::from_secs(2);

/// One Server-minted run bound to this Terminal generation.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct Run {
    pub(crate) sequence: u32,
    pub(crate) pid: u32,
    pub(crate) created: u64,
    pub(crate) provider: AgentReportProvider,
    pub(crate) published: bool,
    /// The open shell-echoed command that started the anchor's chain below the shell.
    pub(crate) command: Option<[u8; 16]>,
}

/// The Terminal's open shell-echoed command, read after a sample's rows.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct Open {
    pub(crate) command: [u8; 16],
    /// No earlier than the Host reading the command's start marker, in row creation-time units;
    /// `None` when the Host reported no time.
    pub(crate) started: Option<u64>,
    /// The sample's Job root: the shell that echoed the command.
    pub(crate) shell: u32,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
struct Pending {
    anchor: AgentAnchor,
    since: Instant,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct IdentityState {
    result: Identity,
    run: Option<Run>,
    pending: Option<Pending>,
    last_success: Option<Instant>,
    /// The first sample of the current unbroken stretch of `ambiguous-candidates` results.
    ambiguous_since: Option<Instant>,
    minted: u32,
}

impl Default for IdentityState {
    fn default() -> Self {
        Self {
            result: Identity::Unknown(Reason::Settling),
            run: None,
            pending: None,
            last_success: None,
            ambiguous_since: None,
            minted: 0,
        }
    }
}

impl IdentityState {
    /// The current result that diagnostics expose; Panel reports read [Self::published].
    pub(crate) const fn result(&self) -> Identity {
        self.result
    }

    /// The settled run, published or not.
    pub(crate) const fn run(&self) -> Option<Run> {
        self.run
    }

    /// How long the result has been `ambiguous-candidates` without a break, at `at`.
    pub(crate) fn ambiguous_for(&self, at: Instant) -> Option<Duration> {
        self.ambiguous_since
            .map(|since| at.saturating_duration_since(since))
    }

    /// The run Panel reports and screen fallback attribute to this Terminal.
    pub(crate) fn published(&self) -> Option<Run> {
        self.run.filter(|run| run.published)
    }

    /// Whether a run or a settling anchor needs frequent samples.
    pub(crate) const fn tracking(&self) -> bool {
        self.run.is_some() || self.pending.is_some()
    }

    /// Applies one successful sample and returns the run it ended, if any. `interface` is whether
    /// the Agent this sample names showed its interface in the terminal.
    pub(crate) fn observe(
        &mut self,
        at: Instant,
        rows: &[AgentProcessRow],
        verdict: AgentSampleVerdict,
        open: Option<Open>,
        interface: bool,
    ) -> Option<Run> {
        let ended = self.apply(at, rows, verdict, open, interface);
        self.ambiguous_since = (self.result == Identity::Unknown(Reason::AmbiguousCandidates))
            .then(|| self.ambiguous_since.unwrap_or(at));
        ended
    }

    fn apply(
        &mut self,
        at: Instant,
        rows: &[AgentProcessRow],
        verdict: AgentSampleVerdict,
        open: Option<Open>,
        interface: bool,
    ) -> Option<Run> {
        self.last_success = Some(at);
        let command = open.map(|open| open.command);
        let mut ended = None;
        if let Some(mut run) = self.run {
            if rows
                .iter()
                .any(|row| row.pid == run.pid && row.creation_time == run.created)
            {
                self.result = match verdict {
                    AgentSampleVerdict::Anchor(anchor) if anchor_of(anchor, run) => {
                        proven(anchor, run, interface, command)
                    }
                    AgentSampleVerdict::Unresolved { reason, .. } => Identity::Unknown(reason),
                    _ => Identity::Unknown(Reason::AmbiguousCandidates),
                };
                self.publish();
                return None;
            }
            if let Some(anchor) = hand_off(rows, run, verdict) {
                run.pid = anchor.pid;
                run.created = anchor.creation_time;
                self.run = Some(run);
                self.result = proven(anchor, run, interface, command);
                self.publish();
                return None;
            }
            self.run = None;
            ended = Some(run);
        }
        self.result = match verdict {
            AgentSampleVerdict::Anchor(anchor) => match self.pending {
                Some(pending)
                    if same_anchor(pending.anchor, anchor)
                        && at.saturating_duration_since(pending.since) >= SETTLE =>
                {
                    self.pending = None;
                    self.minted = self.minted.saturating_add(1);
                    let run = Run {
                        sequence: self.minted,
                        pid: anchor.pid,
                        created: anchor.creation_time,
                        provider: anchor.provider,
                        published: false,
                        command: open
                            .filter(|open| {
                                open.started.is_some_and(|started| {
                                    started_within(rows, anchor, open.shell, started)
                                })
                            })
                            .map(|open| open.command),
                    };
                    self.run = Some(run);
                    proven(anchor, run, interface, command)
                }
                Some(pending) if same_anchor(pending.anchor, anchor) => {
                    Identity::Unknown(Reason::Settling)
                }
                _ => {
                    self.pending = Some(Pending { anchor, since: at });
                    Identity::Unknown(Reason::Settling)
                }
            },
            AgentSampleVerdict::Unresolved { reason, .. } => {
                self.pending = None;
                Identity::Unknown(reason)
            }
            AgentSampleVerdict::None => {
                self.pending = None;
                Identity::None
            }
            AgentSampleVerdict::Remote => {
                self.pending = None;
                Identity::Unsupported(AgentIdentityUnsupportedReason::RemoteExecution)
            }
        };
        self.publish();
        ended
    }

    /// Applies one failed sample; it proves nothing about the anchor, so the run stays. Returns
    /// whether this failure turned the result stale.
    pub(crate) fn fail(&mut self, at: Instant) -> bool {
        let stale = Identity::Unknown(Reason::SampleFailed);
        if self.result == stale
            || self
                .last_success
                .is_some_and(|last| at.saturating_duration_since(last) < STALE)
        {
            return false;
        }
        self.result = stale;
        self.ambiguous_since = None;
        true
    }

    /// Panel reports show a run from when it is an `agent`.
    fn publish(&mut self) {
        if let Some(run) = self.run.as_mut()
            && matches!(self.result, Identity::Agent { .. })
        {
            run.published = true;
        }
    }
}

/// The result of the settled `run`, whose row in this sample `anchor` is. What its arguments leave
/// open, its `interface` decides once it showed, and a published run is known to have one. An
/// `agent` is `confirmed` while the command its run appeared in is still `open`.
fn proven(anchor: AgentAnchor, run: Run, interface: bool, open: Option<[u8; 16]>) -> Identity {
    let interactive = match anchor.evidence {
        AgentAnchorEvidence::Interactive => true,
        AgentAnchorEvidence::UnclassifiedArguments | AgentAnchorEvidence::CommandLineUnreadable => {
            interface || run.published
        }
        AgentAnchorEvidence::DetachedConsole => false,
    };
    if !interactive {
        return anchor.result();
    }
    Identity::Agent {
        provider: anchor.provider,
        grade: if run.command.is_some() && run.command == open {
            AgentIdentityGrade::Confirmed
        } else {
            AgentIdentityGrade::Recognized
        },
    }
}

/// Whether the anchor descends from the shell only through processes created after the Host
/// read the start marker; an older process, such as one an earlier command left running, could
/// have started the anchor without the open command.
fn started_within(rows: &[AgentProcessRow], anchor: AgentAnchor, shell: u32, started: u64) -> bool {
    let Some(mut row) = rows.iter().find(|row| row.pid == anchor.pid) else {
        return false;
    };
    for _ in 0..rows.len() {
        match row
            .parent_pid
            .and_then(|pid| rows.iter().find(|parent| parent.pid == pid))
        {
            Some(parent)
                if row.creation_time > started && parent.creation_time <= row.creation_time =>
            {
                if parent.pid == shell {
                    return true;
                }
                row = parent;
            }
            _ => return false,
        }
    }
    false
}

fn same_anchor(a: AgentAnchor, b: AgentAnchor) -> bool {
    a.pid == b.pid && a.creation_time == b.creation_time && a.provider == b.provider
}

fn anchor_of(anchor: AgentAnchor, run: Run) -> bool {
    anchor.pid == run.pid && anchor.creation_time == run.created && anchor.provider == run.provider
}

/// A same-provider anchor whose nearest departed ancestor is the run's departed anchor.
fn hand_off(
    rows: &[AgentProcessRow],
    run: Run,
    verdict: AgentSampleVerdict,
) -> Option<AgentAnchor> {
    let (AgentSampleVerdict::Anchor(anchor)
    | AgentSampleVerdict::Unresolved {
        anchor: Some(anchor),
        ..
    }) = verdict
    else {
        return None;
    };
    if anchor.provider != run.provider {
        return None;
    }
    let mut row = rows.iter().find(|row| row.pid == anchor.pid)?;
    for _ in 0..rows.len() {
        match row
            .parent_pid
            .and_then(|pid| rows.iter().find(|parent| parent.pid == pid))
        {
            Some(parent) if parent.creation_time <= row.creation_time => row = parent,
            Some(_) => return None,
            None => {
                return (row.parent_pid == Some(run.pid) && row.creation_time >= run.created)
                    .then_some(anchor);
            }
        }
    }
    None
}

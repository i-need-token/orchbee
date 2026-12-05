//! The port through which the UI's Agent observers read the Session's Agent and Panel facts: the
//! bounded reads they queue one at a time, the rounds and failures that answer them, and the lane
//! that carries them. The native lane runs them over the Client Connection; another host can supply
//! its own.

// module-layer: workflow

pub(super) mod attention;
pub(super) mod pane_graphics;
pub(super) mod panel_reports;
pub(super) mod physical_attention;

pub(super) use attention::AttentionRound;

use std::{
    io,
    time::{Duration, Instant},
};

pub(super) enum LaneCommand {
    Graphics {
        epoch: u64,
        job: pane_graphics::Job,
        deadline: Instant,
    },
    PhysicalAttention {
        epoch: u64,
        deadline: Instant,
    },
    PanelReports {
        epoch: u64,
        scope: panel_reports::Scope,
        deadline: Instant,
    },
    Attention {
        epoch: u64,
        cursor: Option<orchbee_agent_observation_protocol::AgentChangesCursor>,
        revision: Option<u64>,
        deadline: Instant,
    },
}

pub(super) enum LaneOutcome {
    Graphics {
        epoch: u64,
        result: Result<pane_graphics::Round, LaneFailure>,
    },
    PhysicalAttention {
        epoch: u64,
        result: Result<physical_attention::PhysicalRound, LaneFailure>,
    },
    PanelReports {
        epoch: u64,
        result: Result<panel_reports::Round, LaneFailure>,
    },
    Attention {
        epoch: u64,
        result: Result<AttentionRound, LaneFailure>,
    },
}

/// A round is an optimistic multi-request read, so a commit landing inside it fails it and says
/// nothing about the facts. Its owner keeps presenting the last complete round this long; only
/// sustained loss is an observation gap.
pub(super) const ROUND_FRESH_FOR: Duration = Duration::from_secs(10);

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum LaneFailure {
    /// The runtime answered `unavailable` for the operation.
    Unavailable,
    Denied,
    /// Connect, transport, or post-submission ambiguity — the session
    /// logical lane is already dropped; the connection actor owns any reconnect.
    Transport,
}

/// The lane that carries one Agent read at a time to the Session's Server and answers each with an
/// outcome. An observer runs at most one: it opens the next only once the last has finished.
pub(super) trait AgentReadLane {
    /// Queues the next read; `false` once the lane ended, when the caller drops this handle and the
    /// next read opens another lane.
    fn send(&self, command: LaneCommand) -> bool;
    /// Whether the lane ended, so the next one may open without two running at once.
    fn finished(&self) -> bool;
    /// The next outcome, once one is ready.
    fn take_outcome(&mut self) -> Option<LaneOutcome>;
    /// Asks the lane to end without waiting; a read in flight is abandoned.
    fn interrupt(&mut self);
    /// Process exit: ends the lane and waits for it until `deadline`.
    fn stop_before(&mut self, deadline: Instant) -> io::Result<()>;
    /// Ends the lane, interrupting a read in flight, and returns once it has stopped.
    fn close(self: Box<Self>);
}

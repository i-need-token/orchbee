//! The page's Agent read lane: the Panel report and physical attention reads of the Session the
//! page plays, the reads the native lane runs, read when the observer sends them since the page
//! answers before each request returns. The page plays no Agent runtime and its terminals show no
//! graphics, so the attention and graphics reads find them unavailable, as on a Server without them.

use super::observation::PageObservation;
use super::page::Page;
use crate::time::Clock;
use crate::workbench_client::agent_read_port::{
    AgentReadLane, LaneCommand, LaneFailure, LaneOutcome, panel_reports, physical_attention,
};
use orchbee_client_exchange::time::Instant;
use std::{
    cell::{Cell, RefCell},
    collections::VecDeque,
    io,
    rc::Rc,
};

/// One observer's Agent read lane over the page.
pub(super) struct PageAgentReads {
    page: Rc<dyn Page>,
    clock: Clock,
    /// The lanes' count, which numbers the reads' requests.
    minted: Rc<Cell<u128>>,
    /// The outcomes the observer has not taken yet.
    outcomes: RefCell<VecDeque<LaneOutcome>>,
    ended: bool,
}

impl PageAgentReads {
    pub(super) fn new(page: Rc<dyn Page>, clock: Clock, minted: Rc<Cell<u128>>) -> Self {
        Self {
            page,
            clock,
            minted,
            outcomes: RefCell::new(VecDeque::new()),
            ended: false,
        }
    }
}

impl AgentReadLane for PageAgentReads {
    fn send(&self, command: LaneCommand) -> bool {
        if self.ended {
            return false;
        }
        let mut port = PageObservation {
            page: &*self.page,
            clock: &self.clock,
            minted: &self.minted,
        };
        let outcome = match command {
            LaneCommand::PanelReports {
                epoch,
                scope,
                deadline,
            } => LaneOutcome::PanelReports {
                epoch,
                result: panel_reports::read(&mut port, scope, deadline),
            },
            LaneCommand::PhysicalAttention { epoch, deadline } => LaneOutcome::PhysicalAttention {
                epoch,
                result: physical_attention::read(&mut port, deadline),
            },
            LaneCommand::Attention { epoch, .. } => LaneOutcome::Attention {
                epoch,
                result: Err(LaneFailure::Unavailable),
            },
            LaneCommand::Graphics { epoch, .. } => LaneOutcome::Graphics {
                epoch,
                result: Err(LaneFailure::Unavailable),
            },
        };
        self.outcomes.borrow_mut().push_back(outcome);
        true
    }

    fn finished(&self) -> bool {
        self.ended
    }

    fn take_outcome(&mut self) -> Option<LaneOutcome> {
        self.outcomes.get_mut().pop_front()
    }

    fn interrupt(&mut self) {
        // No read is ever in flight between turns, so the lane ends at once.
        self.ended = true;
    }

    fn stop_before(&mut self, _deadline: Instant) -> io::Result<()> {
        self.interrupt();
        Ok(())
    }

    fn close(mut self: Box<Self>) {
        self.interrupt();
    }
}

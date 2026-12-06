//! The Client connection that its host turns: the connection worker runs on the caller each time the
//! Client ticks, until it waits on its mailbox again. A host without threads runs the worker this
//! way, over a carrier whose exchanges are answered before they return, so a turn never waits for
//! time.

use super::{ClientConnection, ClientConnectionExit};
use crate::workbench_client::mailbox::{CommandMailbox, poll_once};
use crate::workbench_state::CarrierFailure;
use orchbee_client_exchange::time::Instant;
use std::{future::Future, io, pin::Pin, sync::Arc, task::Poll};

/// A connection whose worker runs on its Client's turns.
pub struct PolledConnection {
    /// The mailbox that the worker serves, which a stop closes.
    mailbox: Arc<CommandMailbox>,
    /// The worker, until it returns.
    worker: Option<Pin<Box<dyn Future<Output = ClientConnectionExit>>>>,
    /// What the worker returned, until a join takes it.
    exit: Option<ClientConnectionExit>,
}

impl PolledConnection {
    /// The connection that runs `worker`, which serves `mailbox`, from the first turn its Client
    /// gives it.
    pub fn new(
        mailbox: Arc<CommandMailbox>,
        worker: impl Future<Output = ClientConnectionExit> + 'static,
    ) -> Self {
        Self {
            mailbox,
            worker: Some(Box::pin(worker)),
            exit: None,
        }
    }

    /// Stops the worker and turns it until it returns. Every mailbox wait ends once the mailbox
    /// is closed, and every exchange is answered before it returns, so no time has to pass.
    fn finish(&mut self) {
        self.request_stop();
        while self.worker.is_some() {
            self.turn();
        }
    }
}

impl ClientConnection for PolledConnection {
    fn request_stop(&mut self) {
        // Between turns the worker waits only on its mailbox, so closing it ends the worker.
        let _closed = self.mailbox.close(CarrierFailure::Closed);
    }

    fn join(&mut self) -> Option<ClientConnectionExit> {
        self.finish();
        self.exit.take()
    }

    fn join_before(&mut self, _deadline: Instant) -> io::Result<()> {
        self.finish();
        Ok(())
    }

    fn turn(&mut self) {
        if let Some(worker) = &mut self.worker
            && let Poll::Ready(exit) = poll_once(worker.as_mut())
        {
            self.worker = None;
            self.exit = Some(exit);
        }
    }
}

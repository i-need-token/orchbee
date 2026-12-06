//! Owns interruptible connection setup for retained-close observation and transfers it to the
//! serialized recovery executor with the exact origin and mailbox. It does not resubmit a
//! close or infer physical disposal when observation fails.

use super::{ClientConnectionExit, NativeCarrier, WorkerExit, block_on, process_host, worker};
use crate::local_client::{LocalClientOrigin, LocalClientShutdown, LocalOperationClock};
use crate::workbench_state::CarrierFailure;
use orchbee_tui::workbench_client::mailbox::CommandMailbox;
use std::{
    io,
    sync::{Arc, Mutex},
    time::Instant,
};

enum ShutdownState {
    Waiting,
    Connected(LocalClientShutdown),
    Closed,
}

#[derive(Clone)]
pub(super) struct RecoveryShutdown(Arc<Mutex<ShutdownState>>);

impl RecoveryShutdown {
    pub(super) fn new() -> Self {
        Self(Arc::new(Mutex::new(ShutdownState::Waiting)))
    }
    fn install(&self, handle: LocalClientShutdown) -> io::Result<()> {
        let mut state = self.0.lock().unwrap_or_else(|poison| poison.into_inner());
        if matches!(*state, ShutdownState::Waiting) {
            *state = ShutdownState::Connected(handle);
            Ok(())
        } else {
            handle.close()?;
            Err(io::Error::new(
                io::ErrorKind::ConnectionAborted,
                "status recovery was retired",
            ))
        }
    }
    pub(super) fn close(&self) {
        let mut state = self.0.lock().unwrap_or_else(|poison| poison.into_inner());
        if let ShutdownState::Connected(handle) =
            std::mem::replace(&mut *state, ShutdownState::Closed)
        {
            let _closed = handle.close();
        }
    }
}

pub(super) fn run_status_recovery(
    origin: LocalClientOrigin,
    clock: LocalOperationClock,
    mailbox: Arc<CommandMailbox>,
    shutdown: RecoveryShutdown,
    deadline: Instant,
    membership: bool,
) -> ClientConnectionExit {
    let mut exit = WorkerExit::new(Arc::clone(&mailbox));
    let client = match origin.lane_before(deadline, clock) {
        Ok(client) => client,
        Err(_) => {
            exit.failure = CarrierFailure::Transport;
            return ClientConnectionExit::new(None, None, None, None);
        }
    };
    if client
        .shutdown_handle()
        .and_then(|handle| shutdown.install(handle))
        .is_err()
    {
        exit.failure = CarrierFailure::Transport;
        return ClientConnectionExit::new(None, None, None, None);
    }
    let host = process_host(&client);
    let carrier = NativeCarrier::new(client, &mailbox);
    block_on(worker::recover_status_over(
        carrier, host, mailbox, membership, &mut exit,
    ))
}

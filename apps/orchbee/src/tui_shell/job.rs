//! One background step of a manager of the TUI and the value it ends with.

use crate::{background_thread::BackgroundThread, workbench_client::UiWakeup};
use std::{io, sync::mpsc};

pub(super) struct Job<T> {
    pub(super) task: BackgroundThread,
    pub(super) result: mpsc::Receiver<T>,
}

impl<T: Send + 'static> Job<T> {
    /// Delivers the value before waking the loop, which has no other reason to look soon.
    pub(super) fn spawn(
        name: &str,
        wakeup: UiWakeup,
        body: impl FnOnce() -> T + Send + 'static,
    ) -> io::Result<Self> {
        let (sender, result) = mpsc::sync_channel(1);
        let task = BackgroundThread::spawn(name, move || {
            // An abandoned step's owner may already have dropped the receiver.
            let _delivered = sender.send(body());
            wakeup.signal();
        })?;
        Ok(Self { task, result })
    }
}

impl<T> Job<T> {
    /// The value once the step ended, or `Some(None)` when it ended without one.
    pub(super) fn settled(&self) -> Option<Option<T>> {
        match self.result.try_recv() {
            Ok(value) => Some(Some(value)),
            Err(mpsc::TryRecvError::Empty) => None,
            Err(mpsc::TryRecvError::Disconnected) => Some(None),
        }
    }
}

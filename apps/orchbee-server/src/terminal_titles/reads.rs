//! The read pump: one thread that asks the Worker each title change read names, this computer's or a
//! remote node's. Each read is admitted to the carrier's idle lane, so it waits behind every queued
//! input, viewer or Agent request. The pump waits for no answer: the registry has at most one read
//! outstanding for each Worker and takes its answer as it comes, so a machine that does not answer
//! holds up no other machine's titles.
use super::{NextRead, TerminalTitles};
use crate::{
    worker_obcn_carrier::{CompletionEffect, WorkerOperationResult, WorkerRequestError},
    worker_registry::WorkerRegistry,
};
use orchbee_capability_node_protocol::TerminalTitleChangesRequest;
use std::{
    io,
    sync::{Arc, Mutex, Weak},
    thread,
    time::{Duration, Instant},
};

impl TerminalTitles {
    /// Starts the read pump. Only Session composition starts it, once.
    pub(crate) fn start_reads(
        self: &Arc<Self>,
        workers: Weak<Mutex<WorkerRegistry>>,
    ) -> io::Result<()> {
        let mut slot = self
            .reader
            .lock()
            .map_err(|_| io::Error::other("Title reader poisoned"))?;
        if slot.is_some() {
            return Err(io::Error::new(
                io::ErrorKind::AlreadyExists,
                "Title reader already started",
            ));
        }
        let titles = Arc::clone(self);
        *slot = Some(
            thread::Builder::new()
                .name("orchbee-terminal-titles".into())
                .spawn(move || titles.run(&workers))?,
        );
        Ok(())
    }

    /// Stops the read pump and joins it within the Session owner's deadline.
    pub(crate) fn stop_reads_before(&self, deadline: Instant) -> io::Result<()> {
        self.stop();
        loop {
            {
                let mut slot = self
                    .reader
                    .lock()
                    .map_err(|_| io::Error::other("Title reader poisoned"))?;
                if slot.as_ref().is_none_or(thread::JoinHandle::is_finished) {
                    if let Some(reader) = slot.take() {
                        reader
                            .join()
                            .map_err(|_| io::Error::other("Title reader panicked"))?;
                    }
                    return Ok(());
                }
            }
            if Instant::now() >= deadline {
                return Err(io::ErrorKind::TimedOut.into());
            }
            thread::sleep(Duration::from_millis(10));
        }
    }

    fn run(self: &Arc<Self>, workers: &Weak<Mutex<WorkerRegistry>>) {
        loop {
            match self.next_read(Instant::now()) {
                NextRead::Stopped => return,
                NextRead::Wait(deadline) => self.wait(deadline),
                NextRead::Read(request) => {
                    if self.ask(workers, request).is_none() {
                        self.apply(&request, None, Instant::now());
                    }
                }
            }
        }
    }

    /// Admits `request`, whose answer or failure the registry then takes on the wire owner's
    /// thread; a carrier that ends fails every read it still holds. `None` when it was not
    /// admitted.
    fn ask(
        self: &Arc<Self>,
        workers: &Weak<Mutex<WorkerRegistry>>,
        request: TerminalTitleChangesRequest,
    ) -> Option<()> {
        let handle = {
            let workers = workers.upgrade()?;
            let workers = workers.lock().ok()?;
            workers.handle_at(request.worker_id, request.worker_generation)?
        };
        let titles = Arc::clone(self);
        let answered = CompletionEffect::new(move |result| {
            let result = std::mem::replace(result, Err(WorkerRequestError::Unavailable));
            let outcome = match result {
                Ok(WorkerOperationResult::TitleChanges(result)) => Some(result.outcome),
                Ok(_) | Err(_) => None,
            };
            titles.apply(&request, outcome, Instant::now());
        });
        handle.admit_title_changes(request, answered).ok()?;
        Some(())
    }
}

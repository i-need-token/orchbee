//! What a replacement Worker takes over from the terminal service: the lost generation's settled
//! bindings to adopt, once it adopted their Host their move into its generation together with the
//! moment the Session's jobs start using it, and the rebinding of each terminal it moves to another
//! Host. It sends nothing to a Worker.

use std::{io, num::NonZeroU64};

use orchbee_capability_node_protocol::{AdoptBinding, HostTerminalIdentity, TerminalId};

use super::LocalTerminalService;
use crate::terminal_coordinator::{AdoptionImport, WorkerPlacement};

impl LocalTerminalService {
    /// The bindings a replacement of `lost` is asked to adopt.
    pub(crate) fn adoption_bindings(&self, lost: WorkerPlacement) -> io::Result<Vec<AdoptBinding>> {
        let coordinator = self
            .coordinator
            .lock()
            .map_err(|_| io::Error::other("Session coordinator poisoned"))?;
        Ok(coordinator.adoption_bindings(lost))
    }

    /// Moves the bindings of `lost` that `sent` names into the generation of the replacement that
    /// adopted them, the local Worker's or a remote node's next Worker, then lets the Session's
    /// jobs use that replacement, both under the registry and coordinator guards every operation
    /// takes, so no operation sees the replacement before its bindings. Returns `None`, changing
    /// nothing, once `generation` is no longer a registered replacement awaiting adoption.
    pub(crate) fn serve_replacement(
        &self,
        lost: WorkerPlacement,
        generation: NonZeroU64,
        sent: &[TerminalId],
        missing: &[TerminalId],
    ) -> io::Result<Option<AdoptionImport>> {
        let mut workers = self
            .workers
            .lock()
            .map_err(|_| io::Error::other("Worker registry poisoned"))?;
        let Some(replacement) = workers
            .adopting_handle_at(generation)
            .as_ref()
            .and_then(WorkerPlacement::of)
        else {
            return Ok(None);
        };
        let mut coordinator = self
            .coordinator
            .lock()
            .map_err(|_| io::Error::other("Session coordinator poisoned"))?;
        let import = coordinator.import_adopted(lost, replacement, sent, missing);
        if !workers.serve_adopted(generation) {
            return Ok(None);
        }
        // What waits for a Worker of these terminals goes on.
        self.close_maintenance.notify();
        Ok(Some(import))
    }

    /// Makes each binding of `lost` that `gone` names unavailable, as an adoption that found its
    /// terminal missing does: the Host that ran them is gone, so no Worker can adopt them.
    pub(crate) fn lose_unadopted(
        &self,
        lost: WorkerPlacement,
        gone: &[TerminalId],
    ) -> io::Result<AdoptionImport> {
        let mut coordinator = self
            .coordinator
            .lock()
            .map_err(|_| io::Error::other("Session coordinator poisoned"))?;
        // Every binding sent is missing, so none moves into the placement passed.
        Ok(coordinator.import_adopted(lost, lost, gone, gone))
    }

    /// Rebinds the binding of `terminal` that `worker` holds from `from` to `to`, the Host terminal
    /// that Worker moved it to; whether one still named `from`. Its title follows it first, so no
    /// read finds the terminal without one.
    pub(crate) fn rebind_moved(
        &self,
        worker: WorkerPlacement,
        terminal: TerminalId,
        from: HostTerminalIdentity,
        to: HostTerminalIdentity,
    ) -> io::Result<bool> {
        let titles = self
            .workers
            .lock()
            .map_err(|_| io::Error::other("Worker registry poisoned"))?
            .terminal_titles();
        titles.follow(worker.generation, from, to);
        Ok(self
            .coordinator
            .lock()
            .map_err(|_| io::Error::other("Session coordinator poisoned"))?
            .rebind_moved(worker, terminal, from, to))
    }
}

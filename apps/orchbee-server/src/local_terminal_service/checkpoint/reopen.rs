//! Starts again on a remote node each terminal the Session no longer runs there, once a Worker of
//! that node serves: every Presentation whose terminal runs on that machine left unbound, whose
//! terminal a stop of the Session ended, and every one that still shows a terminal the node's Host
//! no longer runs, which a fresh Presentation replaces. Each starts the program its terminal was
//! created with, else the default one, in the folder its terminal was last in, else in its
//! Workspace's folder when its Workspace is on that machine, and in that machine's home when it has
//! neither or that machine says that the folder is gone or cannot be opened. Where that machine
//! cannot tell, as while a disk does not answer, the terminal starts in its Workspace's folder only
//! if the machine finds that one, else in the home, since a Host that starts a program in a folder
//! that does not answer waits for it and serves no terminal meanwhile; saves go on naming the
//! folder the terminal was last in until it is taken elsewhere. It replays the output kept for it.
//! The Agent that was in it comes back in its own conversation instead, as on this computer, which
//! that machine's files tell once more before any of its terminals is replaced. It opens in the
//! folder it was in alone: where the machine does not find that one, as before a disk is mounted,
//! or cannot tell, the terminal awaits the folder, and the Agent with it. One whose terminal had
//! ended or ran a command without such an Agent starts nothing: it is held ended for the person to
//! reopen, with that output. Launches go one at a time, outside every gate, so a Worker whose
//! channel ends leaves the rest for the node's next Worker. A launch that fails stays failed on its
//! Presentation, and it never decides when a node serves.

use super::{
    super::{
        LocalTerminalService, create_reference, current_placement, lease_expiry,
        other_machine::folder_found, placement,
    },
    Riders, riders,
};
use crate::{
    session_coordinator::PendingNodeReopen,
    terminal_coordinator::{CreateInputs, LaunchCapture, WorkerPlacement},
    worker_obcn_carrier::WorkerRequestHandle,
};
use orchbee_client_server_protocol::WorkingDirectory;
use orchbee_server::{RetainedAgentSession, WorkbenchRestoreTarget};
use orchbee_workbench_protocol::{WorkbenchDirectoryPath, WorkbenchMachineId};
use std::{sync::Arc, time::Instant};

impl LocalTerminalService {
    /// Notes that the channel of `lost`, the Worker that served a remote node, ended just now: what
    /// ended there only just before went with that machine.
    pub(crate) fn note_node_loss(&self, lost: WorkerPlacement) {
        if let Ok(mut coordinator) = self.coordinator.lock() {
            coordinator.note_node_loss(lost, Instant::now());
        }
    }

    /// Whether `machine`, whose node's Worker connects as `worker`, keeps Presentations of the
    /// Session to start terminals for there.
    pub(crate) fn reopens_on(
        &self,
        machine: &WorkbenchMachineId,
        worker: orchbee_capability_node_protocol::WorkerId,
    ) -> bool {
        self.coordinator
            .lock()
            .ok()
            .and_then(|coordinator| coordinator.node_reopen_targets(machine, worker).ok())
            .is_some_and(|targets| !targets.is_empty())
    }

    /// Starts again through `handle`, the carrier of the Worker that serves `machine`'s node now,
    /// each terminal the Session no longer runs on that machine; how many started.
    pub(crate) fn reopen_node_terminals(
        self: &Arc<Self>,
        machine: &WorkbenchMachineId,
        handle: &WorkerRequestHandle,
    ) -> usize {
        let Some(worker) = placement(Some(handle)) else {
            return 0;
        };
        if !self.reopens_on(machine, worker.worker_id) {
            return 0;
        }
        let riders = Riders::current(self);
        let entries = riders.entries_back(self, machine);
        let Ok(targets) = self
            .coordinator
            .lock()
            .map_err(drop)
            .and_then(|coordinator| {
                coordinator
                    .node_reopen_targets(machine, worker.worker_id)
                    .map_err(drop)
            })
        else {
            return 0;
        };
        let capture = self.launch_capture().placed_on(Some(machine));
        let mut folders = Folders {
            handle,
            worker,
            untold: Vec::new(),
        };
        let mut started = 0;
        for target in targets {
            // A Worker whose channel ended starts nothing more; the node's next one does.
            if !handle.is_active() {
                break;
            }
            let agent = riders.reopened_agent(self, &target, &entries);
            if let Some(end) = target.held_end().filter(|_| agent.is_none()) {
                riders.hold_node_terminal(self, &target, end);
                continue;
            }
            let mut start = folders.reopened(&target);
            if agent.is_some() && start.folder.is_none() {
                start.awaited = target.working_directory();
            }
            let resumes_in =
                (start.folder.cloned()).filter(|_| agent.is_some() && start.awaited.is_none());
            let seed = riders.reopened_seed(self, &target);
            let Some(mut pending) = self.prepare_reopen(handle, &target, start, agent, &capture)
            else {
                continue;
            };
            // A terminal whose Agent resumes shows its conversation, not the earlier output.
            if resumes_in.is_none() {
                riders::attach_read_seed(pending.terminal_mut(), seed);
            }
            let completion = self.submit(handle, pending.command());
            let Ok(workers) = self.workers.lock() else {
                break;
            };
            let current = current_placement(&workers, Some(worker));
            let Ok(mut coordinator) = self.coordinator.lock() else {
                break;
            };
            if let Ok(Some(presentation)) =
                coordinator.complete_node_reopen(pending, completion, current)
            {
                started += 1;
                let resumes = resumes_in.map(|directory| (presentation, directory));
                riders.resume_held_agent(self, &coordinator, current, resumes);
            }
        }
        started
    }

    /// Reserves `target`'s terminal, started as `start` says, on the Worker `handle` serves the node
    /// with and binds its Presentation to it, which keeps the reference `agent`, while that Worker
    /// still serves and the Presentation is still unbound.
    fn prepare_reopen(
        &self,
        handle: &WorkerRequestHandle,
        target: &WorkbenchRestoreTarget,
        start: ReopenedIn<'_>,
        agent: Option<RetainedAgentSession>,
        capture: &LaunchCapture,
    ) -> Option<PendingNodeReopen> {
        let cwd = start
            .folder
            .map(|path| WorkingDirectory::parse(path.as_str()))
            .transpose()
            .ok()?;
        let workers = self.workers.lock().ok()?;
        if !workers.is_current(handle) {
            return None;
        }
        let inputs = CreateInputs::admitted_by(
            create_reference(),
            lease_expiry(),
            Some(handle),
            capture.clone(),
        );
        let mut coordinator = self.coordinator.lock().ok()?;
        coordinator
            .prepare_node_reopen(target, inputs, cwd, start.awaited, agent)
            .ok()
    }
}

/// Where a terminal starts again on its machine.
#[derive(Default)]
struct ReopenedIn<'target> {
    /// The folder it starts in; none for that machine's home.
    folder: Option<&'target WorkbenchDirectoryPath>,
    /// The folder it was last in, where another one stands in for it for now.
    awaited: Option<&'target WorkbenchDirectoryPath>,
}

/// The folders a Worker may be unable to tell about before it is asked about no other. Each such look
/// takes it two seconds, in which it serves nothing else, and may keep one of its few helper threads
/// until the disk answers.
const MOST_UNTOLD: usize = 8;

/// What the Worker of the machine that `handle` serves as `worker`, the only one that can say, tells
/// of the folders terminals start again in there.
struct Folders<'handle> {
    handle: &'handle WorkerRequestHandle,
    worker: WorkerPlacement,
    /// The folders it could not tell about. It is asked about none of them again, nor about one below
    /// them, which cannot be reached without them. One it found is asked about before every launch,
    /// since its disk may have stopped answering meanwhile.
    untold: Vec<String>,
}

impl Folders<'_> {
    /// Where `target`'s terminal starts: in the folder it was last in, or in the home where that is
    /// gone or cannot be opened. Where the Worker does not answer or cannot tell, the terminal
    /// starts in its Workspace's folder there if the Worker finds that one, else in the home, and
    /// still awaits its own.
    fn reopened<'target>(
        &mut self,
        target: &'target WorkbenchRestoreTarget,
    ) -> ReopenedIn<'target> {
        let Some(last) = target.working_directory() else {
            return ReopenedIn::default();
        };
        let workspace = target.workspace_directory();
        // Asked first, so that a Workspace on a disk that does not answer costs one look, however
        // many of its terminals were in a folder of their own there.
        if let Some(workspace) = workspace
            .filter(|workspace| *workspace != last && lies_in(last.as_str(), workspace.as_str()))
        {
            self.found(workspace);
        }
        match self.found(last) {
            Some(found) => ReopenedIn {
                folder: found.then_some(last),
                awaited: None,
            },
            None => ReopenedIn {
                folder: workspace.filter(|workspace| self.found(workspace) == Some(true)),
                awaited: Some(last),
            },
        }
    }

    /// Whether `folder` is there and can be opened; none where the Worker cannot tell.
    fn found(&mut self, folder: &WorkbenchDirectoryPath) -> Option<bool> {
        let folder = folder.as_str();
        if self.untold.len() >= MOST_UNTOLD
            || self.untold.iter().any(|untold| lies_in(folder, untold))
        {
            return None;
        }
        let found = folder_found(self.handle, self.worker, folder);
        if found.is_none() {
            self.untold.push(folder.to_owned());
        }
        found
    }
}

/// Whether `folder` is `above` or lies below it, whichever separator its machine uses.
fn lies_in(folder: &str, above: &str) -> bool {
    folder
        .strip_prefix(above)
        .is_some_and(|below| below.is_empty() || below.starts_with(['/', '\\']))
}

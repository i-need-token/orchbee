//! The Session's File Bars: what each reads of its machine's Worker and of each Workspace's scope.
//! This computer's bar serves the Workspaces whose primary Directory is on the serving Worker; the
//! bar of a machine runs its process on that machine's remote node and serves the Workspaces
//! there. A Workspace has a root only on its own machine's bar, and the root is where the
//! Workspace stands, as Navigation states it.

use super::LocalTerminalService;
use crate::{
    file_bar::{FileBar, FileBars, Host, Placement},
    worker_obcn_carrier::WorkerRequestHandle,
};
use orchbee_files_protocol::{MAXIMUM_ROOT_BYTES, WorkspaceId, WorkspaceScope};
use orchbee_machine_protocol::MachineId;
use orchbee_workbench_protocol::{WorkbenchMachineId, WorkbenchWorkspaceId, WorkerId};
use std::{
    io,
    path::PathBuf,
    sync::{Arc, Weak},
    time::Instant,
};

impl LocalTerminalService {
    /// Starts the Session's File Bars, whose process endpoints live in `runtime_directory`.
    pub(crate) fn start_file_bar(self: &Arc<Self>, runtime_directory: PathBuf) -> io::Result<()> {
        let worker: Weak<Self> = Arc::downgrade(self);
        let scopes: Weak<Self> = Arc::downgrade(self);
        let host = Host {
            worker: Box::new(move || worker.upgrade()?.file_bar_worker()),
            scopes: Box::new(move |workspaces| match scopes.upgrade() {
                Some(service) => service.file_bar_scopes(workspaces, None),
                None => vec![None; workspaces.len()],
            }),
            placement: Placement::Local,
        };
        let local = FileBar::start(
            runtime_directory.clone(),
            host,
            self.event_journal().as_ref(),
        )?;
        let placing: Weak<Self> = Arc::downgrade(self);
        let making: Weak<Self> = Arc::downgrade(self);
        let bars = FileBars::new(
            local,
            Box::new(move |workspace| placing.upgrade()?.file_bar_machine(workspace)),
            Box::new(move |machine| match making.upgrade() {
                Some(service) => service.node_file_bar(machine, runtime_directory.clone()),
                None => Err(io::ErrorKind::NotConnected.into()),
            }),
        );
        self.file_bar
            .set(bars)
            .map_err(|_| io::Error::other("the File Bar already started"))
    }

    /// The Session's File Bars, once they started.
    pub(crate) fn file_bar(&self) -> Option<&Arc<FileBars>> {
        self.file_bar.get()
    }

    /// Stops the File Bars, draining their processes within `deadline`.
    pub(crate) fn stop_file_bar_before(&self, deadline: Instant) {
        if let Some(bars) = self.file_bar.get() {
            bars.stop_before(deadline);
        }
    }

    /// Starts the bar of `machine`'s remote node, whose endpoints on this computer live in
    /// `runtime_directory`; refused where this Server runs no nodes.
    fn node_file_bar(
        self: &Arc<Self>,
        machine: &WorkbenchMachineId,
        runtime_directory: PathBuf,
    ) -> io::Result<Arc<FileBar>> {
        let nodes = self
            .remote_nodes
            .get()
            .cloned()
            .ok_or_else(|| io::Error::from(io::ErrorKind::Unsupported))?;
        let id = MachineId::new(machine.as_str())
            .map_err(|_| io::Error::from(io::ErrorKind::InvalidInput))?;
        let serving: Weak<Self> = Arc::downgrade(self);
        let reaching: Weak<Self> = Arc::downgrade(self);
        let scopes: Weak<Self> = Arc::downgrade(self);
        let (reached, scoped, tunneled) = (machine.clone(), machine.clone(), machine.clone());
        let host = Host {
            worker: Box::new(move || {
                serving
                    .upgrade()?
                    .workers
                    .lock()
                    .ok()?
                    .node_handle(&id)
                    .filter(WorkerRequestHandle::is_active)
            }),
            scopes: Box::new(move |workspaces| match scopes.upgrade() {
                Some(service) => service.file_bar_scopes(workspaces, Some(&scoped)),
                None => vec![None; workspaces.len()],
            }),
            placement: Placement::Node {
                reach: Box::new(move || reaching.upgrade()?.reach_node(&reached).ok()),
                tunnel: Box::new(move |endpoint, deadline| {
                    nodes.files(&tunneled, endpoint, deadline)
                }),
            },
        };
        FileBar::start(runtime_directory, host, self.event_journal().as_ref())
    }

    fn file_bar_worker(&self) -> Option<WorkerRequestHandle> {
        self.workers
            .lock()
            .ok()?
            .request_handle()
            .filter(WorkerRequestHandle::is_active)
    }

    /// The machine of `workspace`'s primary Directory; none for this computer, or for a Workspace
    /// the Session does not have.
    fn file_bar_machine(&self, workspace: WorkspaceId) -> Option<WorkbenchMachineId> {
        let workspace = WorkbenchWorkspaceId::parse(&workspace.to_string()).ok()?;
        let mut coordinator = self.coordinator.lock().ok()?;
        let navigation = &coordinator.worktree_authority()?.snapshot().navigation;
        navigation.workspace_directory(&workspace)?.machine.clone()
    }

    /// The scopes of `workspaces` on the bar of `machine`, or of this computer without one.
    fn file_bar_scopes(
        &self,
        workspaces: &[WorkspaceId],
        machine: Option<&WorkbenchMachineId>,
    ) -> Vec<Option<WorkspaceScope>> {
        let unknown = || vec![None; workspaces.len()];
        let Ok(workers) = self.workers.lock() else {
            return unknown();
        };
        let serving = workers
            .request_handle()
            .filter(WorkerRequestHandle::is_active)
            .and_then(|handle| {
                WorkerId::parse(&format!(
                    "{:032x}",
                    u128::from_be_bytes(handle.worker_id().as_bytes())
                ))
                .ok()
            });
        drop(workers);
        let Ok(mut coordinator) = self.coordinator.lock() else {
            return unknown();
        };
        let Some(authority) = coordinator.worktree_authority() else {
            return unknown();
        };
        let navigation = &authority.snapshot().navigation;
        workspaces
            .iter()
            .map(|workspace| {
                let workspace = WorkbenchWorkspaceId::parse(&workspace.to_string()).ok()?;
                navigation.workspace(&workspace)?;
                let root = navigation
                    .workspace_directory(&workspace)
                    .filter(|directory| match machine {
                        None => Some(&directory.worker_id) == serving.as_ref(),
                        Some(machine) => directory.machine.as_ref() == Some(machine),
                    })
                    .and_then(|_| navigation.workspace_current_path(&workspace))
                    .map(|path| path.as_str())
                    .filter(|path| path.len() <= MAXIMUM_ROOT_BYTES);
                Some(root.map_or(WorkspaceScope::NoRoot, |root| {
                    WorkspaceScope::Root(root.to_owned())
                }))
            })
            .collect()
    }
}

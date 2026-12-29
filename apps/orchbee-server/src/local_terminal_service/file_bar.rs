//! The Session's File Bars: what each reads of its machine's Worker and of each scope. A scope is a
//! Workspace, or one of its terminals by its Presentation. This computer's bar serves the
//! Workspaces whose primary Directory is on the serving Worker and the terminals that run on this
//! computer; the bar of a machine runs its process on that machine's remote node and serves the
//! Workspaces and terminals there. A scope has a root only on its own machine's bar: a Workspace's
//! is where it stands, as Navigation states it, and a terminal's where that terminal stands.

use super::LocalTerminalService;
use crate::{
    file_bar::{FileBar, FileBars, Host, Placement},
    worker_obcn_carrier::WorkerRequestHandle,
};
use orchbee_files_protocol::{MAXIMUM_ROOT_BYTES, WorkspaceId, WorkspaceScope};
use orchbee_machine_protocol::MachineId;
use orchbee_server::without_trailing_separator;
use orchbee_workbench_protocol::{WorkbenchMachineId, WorkbenchPlacement, WorkerId};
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
        let owners: Weak<Self> = Arc::downgrade(self);
        let host = Host {
            worker: Box::new(move || worker.upgrade()?.file_bar_worker()),
            scopes: Box::new(move |workspaces| match scopes.upgrade() {
                Some(service) => service.file_bar_scopes(workspaces, None),
                None => vec![None; workspaces.len()],
            }),
            owners: Box::new(move |scopes| match owners.upgrade() {
                Some(service) => service.file_bar_owners(scopes),
                None => vec![None; scopes.len()],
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
            Box::new(move |scope| placing.upgrade()?.file_bar_place(scope)),
            Box::new(move |machine| match making.upgrade() {
                Some(service) => service.node_file_bar(machine, runtime_directory.clone()),
                None => Err(io::ErrorKind::NotConnected.into()),
            }),
        );
        self.agent_files.connect(Box::new(Arc::clone(&bars)));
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
        let owners: Weak<Self> = Arc::downgrade(self);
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
            owners: Box::new(move |scopes| match owners.upgrade() {
                Some(service) => service.file_bar_owners(scopes),
                None => vec![None; scopes.len()],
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

    /// Where the files the scope `scope` shows are: on its Workspace's primary Directory's machine,
    /// or on the machine that runs its terminal; `None` for a scope the Session does not have.
    fn file_bar_place(&self, scope: WorkspaceId) -> Option<WorkbenchPlacement> {
        self.coordinator
            .lock()
            .ok()?
            .file_bar_placement(&scope.to_string())
    }

    /// The Workspace each of `scopes` belongs to, in order: a Workspace's own, a terminal's its
    /// Workspace's; `None` for a scope the Session does not have.
    fn file_bar_owners(&self, scopes: &[WorkspaceId]) -> Vec<Option<WorkspaceId>> {
        let Ok(coordinator) = self.coordinator.lock() else {
            return vec![None; scopes.len()];
        };
        scopes
            .iter()
            .map(|scope| {
                let owner = coordinator.file_bar_owner(&scope.to_string())?;
                WorkspaceId::parse(owner.as_str()).ok()
            })
            .collect()
    }

    /// The scopes of `scopes` on the bar of `machine`, or of this computer without one.
    fn file_bar_scopes(
        &self,
        scopes: &[WorkspaceId],
        machine: Option<&WorkbenchMachineId>,
    ) -> Vec<Option<WorkspaceScope>> {
        let unknown = || vec![None; scopes.len()];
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
        let Ok(coordinator) = self.coordinator.lock() else {
            return unknown();
        };
        scopes
            .iter()
            .map(|scope| {
                let root =
                    coordinator.file_bar_root(&scope.to_string(), machine, serving.as_ref())?;
                // A process reports its directory with a trailing separator, and the bar admits
                // no empty segment.
                let root = root
                    .as_ref()
                    .map(|root| without_trailing_separator(root.as_str()))
                    .filter(|root| root.len() <= MAXIMUM_ROOT_BYTES);
                Some(root.map_or(WorkspaceScope::NoRoot, |root| {
                    WorkspaceScope::Root(root.to_owned())
                }))
            })
            .collect()
    }
}

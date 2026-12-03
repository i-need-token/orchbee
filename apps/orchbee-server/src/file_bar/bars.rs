//! The Session's File Bars, one for each machine whose Workspaces the File Bar serves: this
//! computer's, made as the Session starts, and one for each remote node, made on the first call
//! for a Workspace there. A call goes to the bar of its Workspace's machine; a Workspace the
//! Session does not have, or one whose machine's bar cannot start, goes to this computer's, which
//! answers it as before.

use super::FileBar;
use orchbee_files_protocol::WorkspaceId;
use orchbee_workbench_protocol::WorkbenchMachineId;
use std::{
    collections::BTreeMap,
    io,
    sync::{Arc, Mutex, MutexGuard, PoisonError},
    time::Instant,
};

/// The machine of a Workspace, `None` for this computer or a Workspace the Session does not have.
pub(crate) type Place = dyn Fn(WorkspaceId) -> Option<WorkbenchMachineId> + Send + Sync;
/// Starts the File Bar of a machine's remote node.
pub(crate) type Make = dyn Fn(&WorkbenchMachineId) -> io::Result<Arc<FileBar>> + Send + Sync;

/// The bars made for machines, until the Session stops.
#[derive(Default)]
struct Machines {
    bars: BTreeMap<WorkbenchMachineId, Arc<FileBar>>,
    stopped: bool,
}

/// The Session's File Bars.
pub(crate) struct FileBars {
    local: Arc<FileBar>,
    machines: Mutex<Machines>,
    place: Box<Place>,
    make: Box<Make>,
}

impl FileBars {
    /// The bars of a Session whose own is `local`.
    pub(crate) fn new(local: Arc<FileBar>, place: Box<Place>, make: Box<Make>) -> Arc<Self> {
        Arc::new(Self {
            local,
            machines: Mutex::default(),
            place,
            make,
        })
    }

    /// This computer's bar.
    pub(super) const fn local(&self) -> &Arc<FileBar> {
        &self.local
    }

    /// The bar of `workspace`'s machine, made when that machine has none yet.
    pub(super) fn of(&self, workspace: WorkspaceId) -> Arc<FileBar> {
        let Some(machine) = (self.place)(workspace) else {
            return Arc::clone(&self.local);
        };
        let mut machines = self.lock();
        if machines.stopped {
            // This computer's bar refuses it as the Session's end.
            return Arc::clone(&self.local);
        }
        if let Some(bar) = machines.bars.get(&machine) {
            return Arc::clone(bar);
        }
        match (self.make)(&machine) {
            Ok(bar) => {
                machines.bars.insert(machine, Arc::clone(&bar));
                bar
            }
            Err(_) => Arc::clone(&self.local),
        }
    }

    /// Stops every bar for the Session's end, each draining its process within `deadline`.
    pub(crate) fn stop_before(&self, deadline: Instant) {
        let bars: Vec<_> = {
            let mut machines = self.lock();
            machines.stopped = true;
            machines.bars.values().cloned().collect()
        };
        for bar in bars {
            bar.stop_before(deadline);
        }
        self.local.stop_before(deadline);
    }

    fn lock(&self) -> MutexGuard<'_, Machines> {
        self.machines.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

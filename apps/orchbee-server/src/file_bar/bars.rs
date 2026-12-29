//! The Session's File Bars, one for each machine whose files the File Bar serves: this computer's,
//! made as the Session starts, and one for each remote node, made on the first call for a scope
//! there. A call goes to the bar of its scope's machine. A scope the Session no longer has goes to
//! the machine it was last placed on, where the files its connections were granted stay readable
//! after it closes, as they do on this computer; one never placed elsewhere, or one whose machine's
//! bar cannot start, goes to this computer's, which answers it as before.

use super::FileBar;
use orchbee_files_protocol::WorkspaceId;
use orchbee_workbench_protocol::{WorkbenchMachineId, WorkbenchPlacement};
use std::{
    collections::{BTreeMap, VecDeque},
    io,
    sync::{Arc, Mutex, MutexGuard, PoisonError},
    time::Instant,
};

/// How many scopes placed on another machine the bars remember. A scope that a Client still shows
/// is placed again on its next call, so the bound only forgets the oldest of those that closed.
const REMEMBERED_PLACEMENTS: usize = 256;

/// Where a scope's files are now; `None` for a scope the Session does not have.
pub(crate) type Place = dyn Fn(WorkspaceId) -> Option<WorkbenchPlacement> + Send + Sync;
/// Starts the File Bar of a machine's remote node.
pub(crate) type Make = dyn Fn(&WorkbenchMachineId) -> io::Result<Arc<FileBar>> + Send + Sync;

/// The bars made for machines, until the Session stops.
#[derive(Default)]
struct Machines {
    bars: BTreeMap<WorkbenchMachineId, Arc<FileBar>>,
    /// The machine each scope last placed on another machine was placed on, the oldest first.
    placed: VecDeque<(WorkspaceId, WorkbenchMachineId)>,
    stopped: bool,
}

impl Machines {
    /// The machine where `scope`'s files are, by `placement`, or by where it was last placed once
    /// the Session no longer has it; `None` for this computer.
    fn machine_of(
        &mut self,
        scope: WorkspaceId,
        placement: Option<WorkbenchPlacement>,
    ) -> Option<WorkbenchMachineId> {
        let remembered = self.placed.iter().position(|(placed, _)| *placed == scope);
        match placement {
            Some(WorkbenchPlacement::Local) => {
                if let Some(index) = remembered {
                    self.placed.remove(index);
                }
                None
            }
            Some(WorkbenchPlacement::Machine(machine)) => {
                if let Some(index) = remembered {
                    self.placed.remove(index);
                }
                if self.placed.len() == REMEMBERED_PLACEMENTS {
                    self.placed.pop_front();
                }
                self.placed.push_back((scope, machine.clone()));
                Some(machine)
            }
            None => remembered
                .and_then(|index| self.placed.get(index))
                .map(|(_, machine)| machine.clone()),
        }
    }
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

    /// The bar of `scope`'s machine, made when that machine has none yet.
    pub(super) fn of(&self, scope: WorkspaceId) -> Arc<FileBar> {
        // Once the Session stops, this computer's bar refuses the call as its end.
        self.of_machine(scope)
            .unwrap_or_else(|| Arc::clone(&self.local))
    }

    /// The bar of the machine where `scope`'s files are, and no other: `None` where that machine's
    /// cannot start, or the Session stops.
    pub(super) fn of_machine(&self, scope: WorkspaceId) -> Option<Arc<FileBar>> {
        let placement = (self.place)(scope);
        let mut machines = self.lock();
        let machine = machines.machine_of(scope, placement);
        self.made(machines, machine)
    }

    /// The bar of `machine`, and no other, as [`Self::of_machine`] names one.
    pub(super) fn on(&self, machine: &WorkbenchPlacement) -> Option<Arc<FileBar>> {
        let machine = match machine {
            WorkbenchPlacement::Local => None,
            WorkbenchPlacement::Machine(machine) => Some(machine.clone()),
        };
        self.made(self.lock(), machine)
    }

    /// The bar of `machine`, made when that machine has none yet; this computer's without one.
    fn made(
        &self,
        mut machines: MutexGuard<'_, Machines>,
        machine: Option<WorkbenchMachineId>,
    ) -> Option<Arc<FileBar>> {
        let Some(machine) = machine else {
            return Some(Arc::clone(&self.local));
        };
        if machines.stopped {
            return None;
        }
        if let Some(bar) = machines.bars.get(&machine) {
            return Some(Arc::clone(bar));
        }
        let bar = (self.make)(&machine).ok()?;
        machines.bars.insert(machine, Arc::clone(&bar));
        Some(bar)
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

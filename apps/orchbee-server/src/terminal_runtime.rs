//! The Session's terminal-runtime state: whether a Worker serves its terminals, the Server is
//! replacing a lost one, or that keeps failing, and each machine whose remote node serves none of its
//! terminals there now. The Worker replacement sets the state and the remote nodes the machines;
//! the `workbench.terminal-runtime` read answers from both, and from the Presentations the
//! Workbench keeps whose terminal a machine stopped for good, and its State streams follow them.
//!
//! The state starts `Serving` at revision 1, and the revision advances by one on each change of the
//! state, so a reader that saw a revision knows whether the state changed since. A change of the
//! machines or the stops alone keeps the revision: a Client takes a later serving revision to mean
//! that its Worker was replaced. Setting what is already held changes nothing. Watchers are woken
//! after the lock is released and are held weakly, so a closed Client connection leaves nothing
//! behind and a change never waits on one.
use orchbee_server::{SessionChangeSignal, SessionChangeSource};
use orchbee_workbench_protocol::{
    TERMINAL_RUNTIME_MACHINES_MAX, TerminalRuntimeHolder, WorkbenchMachineId,
};
use std::{
    collections::BTreeMap,
    num::NonZeroU64,
    sync::{Arc, Mutex},
};

/// What the Session's terminals can do now.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum TerminalRuntimeState {
    /// A Worker serves the terminals.
    Serving,
    /// The Worker was lost and the Server is replacing it; the programs keep running in the Host.
    Reconnecting,
    /// The attempts to replace the Worker failed, and later ones follow further apart; the programs
    /// keep running but no Client can reach them until one succeeds.
    GivenUp,
}

/// Why a machine's remote node serves none of the Session's terminals there; their programs keep
/// running on the machine.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum MachineRuntimeState {
    /// The node's channel ended, and the Server reaches the node again.
    Reconnecting,
    /// A person disconnected the machine; nothing reaches the node until someone connects it.
    Disconnected,
    /// The Server stopped reaching the node; a terminal created there next tries again.
    GivenUp,
    /// The node's channel ended while Orchbee is installed on the machine, and the Server reaches
    /// the node again.
    Updating,
    /// The node's channel ended, and the machine's Orchbee is older than this computer's with
    /// nothing installing it there by itself; the Server reaches the node again.
    NeedsUpdate,
    /// The node's channel ended, and the machine's Orchbee is newer than this computer's; the
    /// Server reaches the node again.
    LocalNeedsUpdate,
    /// The node's channel ended, and the machine hub this computer runs is older than this Server
    /// and kept by the remote nodes of the Session `holder` names, whose update replaces it; the
    /// Server reaches the node again.
    HeldBySession(TerminalRuntimeHolder),
    /// The node's channel ended, and the machine hub this computer runs was started by an Orchbee
    /// running as administrator, whose label refuses this standard Server until that Orchbee ends
    /// and the hub closes after it; the Server reaches the node again.
    HubElevated,
}

/// The state, the revision that names it, and the machines whose node serves no terminal.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct TerminalRuntimeSnapshot {
    pub(crate) state: TerminalRuntimeState,
    pub(crate) revision: NonZeroU64,
    /// Each machine whose remote node serves none of the terminals there, and why.
    pub(crate) machines: BTreeMap<WorkbenchMachineId, MachineRuntimeState>,
}

/// Lock order: a leaf; no other lock is taken while it is held, and watchers are woken after it is
/// released.
#[derive(Debug)]
pub(crate) struct TerminalRuntime {
    current: Mutex<TerminalRuntimeSnapshot>,
    watchers: SessionChangeSource,
}

impl Default for TerminalRuntime {
    fn default() -> Self {
        Self {
            current: Mutex::new(TerminalRuntimeSnapshot {
                state: TerminalRuntimeState::Serving,
                revision: NonZeroU64::MIN,
                machines: BTreeMap::new(),
            }),
            watchers: SessionChangeSource::default(),
        }
    }
}

impl TerminalRuntime {
    /// Records `state`; when it differs from the current one, the revision advances and every
    /// watcher wakes.
    pub(crate) fn set(&self, state: TerminalRuntimeState) {
        let mut current = self.lock();
        if current.state == state {
            return;
        }
        current.state = state;
        current.revision = current.revision.saturating_add(1);
        drop(current);
        self.watchers.notify_terminal_runtime();
    }

    /// Records why `machine`'s remote node serves none of the terminals there, or, with `None`,
    /// that it serves them or keeps none there; a change wakes every watcher and keeps the
    /// revision. A machine past the contract's bound, which a Session's catalog never reaches, is
    /// left out.
    pub(crate) fn set_machine(
        &self,
        machine: &WorkbenchMachineId,
        state: Option<MachineRuntimeState>,
    ) {
        let mut current = self.lock();
        let changed = match state {
            Some(state) if current.machines.get(machine) == Some(&state) => false,
            Some(_)
                if !current.machines.contains_key(machine)
                    && current.machines.len() >= TERMINAL_RUNTIME_MACHINES_MAX =>
            {
                false
            }
            Some(state) => {
                current.machines.insert(machine.clone(), state);
                true
            }
            None => current.machines.remove(machine).is_some(),
        };
        drop(current);
        if changed {
            self.watchers.notify_terminal_runtime();
        }
    }

    /// Why `machine`'s remote node serves none of the terminals there, while it does not.
    pub(crate) fn machine(&self, machine: &WorkbenchMachineId) -> Option<MachineRuntimeState> {
        self.lock().machines.get(machine).cloned()
    }

    /// Wakes every watcher after the Workbench's stopped Presentations changed, which keeps the
    /// revision.
    pub(crate) fn machine_stops_changed(&self) {
        self.watchers.notify_terminal_runtime();
    }

    /// The state as it stands.
    pub(crate) fn current(&self) -> TerminalRuntimeSnapshot {
        self.lock().clone()
    }

    /// Wakes `signal` after every later revision, so a State stream rereads the state then.
    pub(crate) fn watch(&self, signal: &Arc<SessionChangeSignal>) {
        self.watchers.watch(signal);
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, TerminalRuntimeSnapshot> {
        self.current
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
    }
}

#[cfg(test)]
mod tests;

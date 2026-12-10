//! How the hub's notices name a machine's node while it serves none of the Session's terminals
//! there: disconnected while a person disconnected the machine, updating while Orchbee is installed
//! there or the hub's follow queues an install, needs-update while the machine's Orchbee is older
//! than this computer's and nothing installs it there by itself, local-needs-update while it is
//! newer or the helper there refused this Session's older release, and reconnecting otherwise.
//! While an older Session keeps the hub, a lost node that is not disconnected is held by that
//! Session instead. A node given up on stays so until a terminal created there reaches it, and a
//! node that serves is not named.

use crate::terminal_runtime::MachineRuntimeState;
use orchbee_machine_protocol::hub::{FollowPhase, MachineEvent, MachineState, NeedsUpdateCause};
use orchbee_workbench_protocol::TerminalRuntimeHolder;

/// What the hub last said of one machine.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub(super) struct Reading {
    disconnected: bool,
    update: Option<Update>,
}

/// Why a machine's lost node waits on an update.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Update {
    /// Orchbee is being installed on the machine.
    Installing,
    /// The machine's Orchbee is older than this computer's, and a person installs it there.
    Remote,
    /// The machine's Orchbee is newer than this computer's.
    Local,
}

impl Reading {
    /// A machine a person disconnected, as a start the hub refused said.
    pub(super) const DISCONNECTED: Self = Self {
        disconnected: true,
        update: None,
    };

    /// What `event` says of its machine. A managed Machine the hub follows a version for carries
    /// the follow's phase: queued or installing reads as updating, a failure the hub does not try
    /// again for that version as needing an update, and any other phase as reconnecting, since the
    /// hub installs it there by itself once it reaches the Machine. A Machine without that member,
    /// a manual one or one whose hub follows nothing, installs only when a person asks, so one
    /// whose Orchbee is too old waits for that person.
    pub(super) fn of(event: &MachineEvent) -> Self {
        let follow = event.follow.as_deref().map(|follow| follow.phase);
        let update = match (&event.state, follow) {
            (MachineState::Installing { .. }, _)
            | (_, Some(FollowPhase::Queued | FollowPhase::Installing)) => Some(Update::Installing),
            (_, Some(FollowPhase::Failed(failure))) if !failure.retried() => Some(Update::Remote),
            (MachineState::LocalNeedsUpdate, _) => Some(Update::Local),
            (
                MachineState::NeedsUpdate {
                    cause: Some(NeedsUpdateCause::RemoteTooOld),
                },
                None,
            ) => Some(Update::Remote),
            _ => None,
        };
        Self {
            disconnected: event.state == MachineState::Disabled,
            update,
        }
    }

    /// This reading once the machine's helper refused this Session's release, which is older than
    /// the release the hub runs there: a lost node reads local-needs-update unless a person
    /// disconnected the machine.
    pub(super) const fn refusing(self) -> Self {
        Self {
            disconnected: self.disconnected,
            update: Some(Update::Local),
        }
    }

    /// How the machine's node is named once its channel ended.
    pub(super) const fn lost(self) -> MachineRuntimeState {
        match (self.disconnected, self.update) {
            (true, _) => MachineRuntimeState::Disconnected,
            (false, Some(Update::Installing)) => MachineRuntimeState::Updating,
            (false, Some(Update::Remote)) => MachineRuntimeState::NeedsUpdate,
            (false, Some(Update::Local)) => MachineRuntimeState::LocalNeedsUpdate,
            (false, None) => MachineRuntimeState::Reconnecting,
        }
    }

    /// How a node named `named` is named after this reading: a lost node follows it, one given up
    /// on stays so, and one that serves stays unnamed.
    pub(super) fn follows(self, named: Option<MachineRuntimeState>) -> Option<MachineRuntimeState> {
        match named {
            Some(MachineRuntimeState::GivenUp) | None => named,
            Some(
                MachineRuntimeState::Reconnecting
                | MachineRuntimeState::Disconnected
                | MachineRuntimeState::Updating
                | MachineRuntimeState::NeedsUpdate
                | MachineRuntimeState::LocalNeedsUpdate
                | MachineRuntimeState::HeldBySession(_),
            ) => Some(self.lost()),
        }
    }
}

/// How a node named `named` is named while the Session `holder` names keeps the hub: a lost node
/// the Server reaches again by itself waits for that Session, while one a person disconnected, one
/// given up on and one that serves keep their names, since its update alone reaches none of them.
pub(super) fn held(
    named: Option<MachineRuntimeState>,
    holder: Option<&TerminalRuntimeHolder>,
) -> Option<MachineRuntimeState> {
    match (named, holder) {
        (
            Some(
                MachineRuntimeState::Reconnecting
                | MachineRuntimeState::Updating
                | MachineRuntimeState::NeedsUpdate
                | MachineRuntimeState::LocalNeedsUpdate
                | MachineRuntimeState::HeldBySession(_),
            ),
            Some(holder),
        ) => Some(MachineRuntimeState::HeldBySession(holder.clone())),
        (named, _) => named,
    }
}

#[cfg(test)]
mod tests;

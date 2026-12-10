use super::Reading;
use crate::terminal_runtime::MachineRuntimeState as Named;
use orchbee_machine_protocol::{
    MachineId,
    hub::{MachineEvent, MachineState, NeedsUpdateCause, ReconnectCause, Stage},
};

/// A lost node follows the hub's events about its machine: updating while Orchbee is installed
/// there, needs-update while its Orchbee is too old and only a person's install updates it,
/// local-needs-update while this computer's is too old, and reconnecting for every other state,
/// including a remote Session that is too old; a node given up on, or one that serves, keeps its
/// name.
#[test]
fn a_lost_node_is_named_from_the_hub_events_about_its_machine() {
    let event = |state| MachineEvent {
        machine: MachineId::new(format!("{:032x}", 1)).unwrap(),
        state,
        last_attempt: None,
        remote: None,
        draft: false,
        offer: None,
    };
    let reconnecting = MachineState::Reconnecting {
        cause: Some(ReconnectCause::LinkLost),
        stage: None,
        next_attempt: None,
    };
    let lost = Some(Named::Reconnecting);
    let mut named = lost;
    for (state, expected) in [
        (reconnecting.clone(), Named::Reconnecting),
        (
            MachineState::Installing {
                stage: Some(Stage::Copying),
                transfer: None,
            },
            Named::Updating,
        ),
        (
            MachineState::NeedsUpdate {
                cause: Some(NeedsUpdateCause::RemoteTooOld),
            },
            Named::NeedsUpdate,
        ),
        (
            MachineState::NeedsUpdate {
                cause: Some(NeedsUpdateCause::SessionTooOld),
            },
            Named::Reconnecting,
        ),
        (
            MachineState::NeedsUpdate { cause: None },
            Named::Reconnecting,
        ),
        (MachineState::LocalNeedsUpdate, Named::LocalNeedsUpdate),
        (MachineState::Disabled, Named::Disconnected),
        (MachineState::Online, Named::Reconnecting),
    ] {
        let reading = Reading::of(&event(state));
        named = reading.follows(named);
        assert_eq!(named, Some(expected));
        assert_eq!(reading.lost(), expected);
    }
    let installing = Reading::of(&event(MachineState::Installing {
        stage: None,
        transfer: None,
    }));
    assert_eq!(
        installing.follows(Some(Named::GivenUp)),
        Some(Named::GivenUp)
    );
    assert_eq!(installing.follows(None), None);
    assert_eq!(Reading::DISCONNECTED.lost(), Named::Disconnected);
    assert_eq!(Reading::default().lost(), Named::Reconnecting);
}

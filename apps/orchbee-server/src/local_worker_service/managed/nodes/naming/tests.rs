use super::Reading;
use crate::terminal_runtime::MachineRuntimeState as Named;
use orchbee_connection_handshake::ProductVersion;
use orchbee_machine_protocol::{
    MachineId,
    hub::{
        FollowPhase, InstallFailure, MachineEvent, MachineFollow, MachineState, NeedsUpdateCause,
        ReconnectCause, Stage,
    },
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
        follow: None,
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

/// A managed Machine the hub follows a version for reads as updating while the follow queues or
/// runs its install, even while the hub reads its Orchbee as too old; it needs an update only once
/// the hub stops trying that version, and reads reconnecting while the hub tries again by itself
/// when it next reaches the Machine. This computer's own update still reads as such.
#[test]
fn a_followed_machine_reads_as_its_follow_installs_it() {
    let too_old = MachineState::NeedsUpdate {
        cause: Some(NeedsUpdateCause::RemoteTooOld),
    };
    let event = |state: MachineState, phase| MachineEvent {
        machine: MachineId::new(format!("{:032x}", 2)).unwrap(),
        state,
        last_attempt: None,
        remote: None,
        draft: false,
        offer: None,
        follow: Some(Box::new(MachineFollow {
            version: ProductVersion::new("0.1.0-beta.31").unwrap(),
            phase,
        })),
    };
    let reconnecting = MachineState::Reconnecting {
        cause: Some(ReconnectCause::LinkLost),
        stage: None,
        next_attempt: None,
    };
    for (state, phase, expected) in [
        (too_old.clone(), FollowPhase::Queued, Named::Updating),
        (too_old.clone(), FollowPhase::Installing, Named::Updating),
        (reconnecting.clone(), FollowPhase::Queued, Named::Updating),
        (
            too_old.clone(),
            FollowPhase::Failed(InstallFailure::VerificationFailed),
            Named::NeedsUpdate,
        ),
        (
            too_old.clone(),
            FollowPhase::Failed(InstallFailure::Offline),
            Named::Reconnecting,
        ),
        (
            too_old.clone(),
            FollowPhase::Unreachable,
            Named::Reconnecting,
        ),
        (too_old, FollowPhase::Installed, Named::Reconnecting),
        (
            reconnecting,
            FollowPhase::Failed(InstallFailure::Busy),
            Named::Reconnecting,
        ),
        (
            MachineState::LocalNeedsUpdate,
            FollowPhase::Unreachable,
            Named::LocalNeedsUpdate,
        ),
    ] {
        assert_eq!(
            Reading::of(&event(state, phase)).follows(Some(Named::Reconnecting)),
            Some(expected),
            "{phase:?}"
        );
    }
}

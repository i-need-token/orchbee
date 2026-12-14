use super::{Kept, Reading, held};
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
        assert_eq!(named, Some(expected.clone()));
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

/// While an older Session, or an Orchbee running as administrator, keeps the hub, a lost node the
/// Server reaches again by itself waits for it; one a person disconnected or one given up on keeps
/// its name, since that alone reaches neither, and a node that serves stays unnamed. Once nothing
/// keeps the hub, a held node reads as its machine's reading names it.
#[test]
fn a_kept_hub_holds_only_the_nodes_the_server_reaches_again() {
    let holder = orchbee_workbench_protocol::TerminalRuntimeHolder::new("0.0.1", Some("work"))
        .expect("a valid holder");
    let holding = Named::HeldBySession(holder.clone());
    for (kept, waiting) in [
        (Kept::Session(holder), holding.clone()),
        (Kept::Elevated, Named::HubElevated),
    ] {
        for named in [
            Named::Reconnecting,
            Named::Updating,
            Named::NeedsUpdate,
            Named::LocalNeedsUpdate,
            holding.clone(),
            Named::HubElevated,
        ] {
            assert_eq!(held(Some(named), Some(&kept)), Some(waiting.clone()));
        }
        for named in [Some(Named::Disconnected), Some(Named::GivenUp), None] {
            assert_eq!(held(named.clone(), Some(&kept)), named);
        }
        assert_eq!(
            held(Reading::default().follows(Some(waiting)), None),
            Some(Named::Reconnecting)
        );
    }
}

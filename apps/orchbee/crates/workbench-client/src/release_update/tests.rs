use super::{
    Build, Launcher, SessionMove, UpdateControl, Updater, control, depart, joins, restart,
};
use crate::localization::Locale;
use crate::update_status::{LeftTerminals, UpdateSwitch};
use orchbee_connection_handshake::{Generation, GenerationRange};
use orchbee_local_runtime::EnvironmentKind;

const RELEASE: Build = Build {
    live: true,
    kind: EnvironmentKind::Release,
};

fn ready(version: &str) -> UpdateControl {
    UpdateControl::Ready {
        version: version.to_owned(),
    }
}

/// Ready exactly when the store names a version newer than this Client's own, by SemVer
/// precedence, in a build that can offer updates.
#[test]
fn the_control_is_ready_only_for_a_newer_active_version() {
    assert_eq!(control(RELEASE, "0.2.0", Some("0.3.0")), ready("0.3.0"));
    assert_eq!(control(RELEASE, "0.2.0", Some("0.10.0")), ready("0.10.0"));
    assert_eq!(
        control(RELEASE, "0.2.0-beta.4", Some("0.2.0")),
        ready("0.2.0")
    );
    for active in [Some("0.2.0"), Some("0.1.9"), Some("0.2.0-beta.9"), None] {
        assert_eq!(
            control(RELEASE, "0.2.0", active),
            UpdateControl::Absent,
            "{active:?}"
        );
    }
}

/// With the automatic-update switch off and in a development build the control never shows,
/// whatever the store says; a test build shows it as a release build does.
#[test]
fn the_control_is_absent_where_the_build_offers_no_update() {
    for build in [
        Build {
            live: false,
            ..RELEASE
        },
        Build {
            kind: EnvironmentKind::Development,
            ..RELEASE
        },
    ] {
        assert_eq!(
            control(build, "0.2.0", Some("0.3.0")),
            UpdateControl::Absent,
            "{build:?}"
        );
    }
    let test = Build {
        kind: EnvironmentKind::Test,
        ..RELEASE
    };
    assert_eq!(control(test, "0.2.0", Some("0.3.0")), ready("0.3.0"));
}

fn generation(value: u16) -> Generation {
    Generation::new(value).unwrap()
}

fn range(lowest: u16, highest: u16) -> GenerationRange {
    GenerationRange::new(generation(lowest), generation(highest)).unwrap()
}

/// The new Client joins only a Session that carries the marker and whose negotiated generation
/// the active manifest's `client` component lists.
#[test]
fn the_join_check_needs_the_marker_and_a_listed_generation() {
    assert!(joins(true, Some(generation(2)), Some(range(1, 3))));
    assert!(joins(true, Some(generation(1)), Some(range(1, 1))));
    // A Session before the first automatic-update release.
    assert!(!joins(false, Some(generation(2)), Some(range(1, 3))));
    // The new Client dropped the negotiated generation, or does not reach it yet.
    assert!(!joins(true, Some(generation(1)), Some(range(2, 3))));
    assert!(!joins(true, Some(generation(4)), Some(range(2, 3))));
    // An unreadable manifest, or no promoted connection, never joins.
    assert!(!joins(true, Some(generation(2)), None));
    assert!(!joins(true, None, Some(range(1, 3))));
}

/// A Session the new version joins makes the switch leave for that version: status 75 under an
/// announcing launcher, and without one a normal exit with one line naming the command. A Session
/// before slice 1 keeps the TUI waiting, and nothing leaves.
#[test]
fn update_leaves_with_status_75_or_the_hint() {
    let listing_generation_one = || -> super::ClientGenerations { Box::new(|_| Some(range(1, 1))) };
    let mut before = Updater::ready("9.0.0", listing_generation_one());
    assert_eq!(
        before.switch(false, Some(generation(1)), None),
        UpdateSwitch::Waiting
    );
    assert_eq!(before.departure().take(), None);

    let mut joined = Updater::ready("9.0.0", listing_generation_one());
    assert_eq!(
        joined.switch(true, Some(generation(1)), None),
        UpdateSwitch::Leave
    );
    let version = joined.departure().take().unwrap();
    assert_eq!(version, "9.0.0");

    let announced = depart(&version, Launcher::Announcing, Locale::EnUs);
    assert_eq!((announced.status, announced.line), (75, None));

    let alone = depart(&version, Launcher::Absent, Locale::EnUs);
    assert_eq!(alone.status, 0);
    assert_eq!(
        alone.line.as_deref(),
        Some("Run orchbee to open version 9.0.0.\n")
    );
}

/// Moves that ended with terminals left on an older Host while the Session runs the store's active
/// version hand those terminals over once: Update offers nothing for them, and a click starts no
/// `server restart`, so pressing it cannot repeat a move that failed the same way.
#[test]
fn terminals_left_by_ended_moves_offer_no_update_and_no_restart() {
    let mut updater = Updater::ready(crate::client_version::CLIENT_VERSION, Box::new(|_| None));
    let left = LeftTerminals {
        terminals: vec![orchbee_workbench_protocol::TerminalId::parse(&"ab".repeat(16)).unwrap()],
        version: "0.1.0-beta.29".to_owned(),
    };
    updater.session_move = SessionMove::Watching(
        restart::Job::reporting(restart::Progress::Left(left.clone())).unwrap(),
    );
    let deadline = std::time::Instant::now() + std::time::Duration::from_secs(10);
    while matches!(updater.session_move, SessionMove::Watching(_)) {
        assert_eq!(updater.take_restart(), None);
        assert!(
            std::time::Instant::now() < deadline,
            "the watch never reported"
        );
        std::thread::sleep(std::time::Duration::from_millis(1));
    }
    assert_eq!(updater.offered(), None);
    assert_eq!(
        updater.switch(true, None, Some("session")),
        UpdateSwitch::Unavailable
    );
    assert!(updater.restart.is_none());
    assert!(matches!(updater.session_move, SessionMove::Done));
    assert_eq!(updater.take_left_terminals(), Some(left));
    assert_eq!(updater.take_left_terminals(), None);
}

/// A move of an older Session that waits ends once the connection reads the Session on this
/// Client's version or a newer one, as another Client's update leaves it: Update offers it no more,
/// and a click starts no restart that would move that Session back. While no connection reads a
/// version, the move keeps waiting.
#[test]
fn a_waiting_move_ends_once_the_session_runs_this_version_or_a_newer_one() {
    let mut updater = Updater::ready(crate::client_version::CLIENT_VERSION, Box::new(|_| None));
    updater.session_move = SessionMove::Waiting(crate::update_status::SessionWait::Other);
    updater.move_older_session(None, None);
    assert_eq!(
        updater.offered(),
        Some(crate::client_version::CLIENT_VERSION)
    );
    updater.move_older_session(Some(false), None);
    assert_eq!(updater.offered(), None);
    assert_eq!(updater.take_restart(), Some(UpdateSwitch::SessionUpdated));
    assert_eq!(updater.take_restart(), None);
    assert_eq!(
        updater.switch(true, None, Some("session")),
        UpdateSwitch::Unavailable
    );
    assert!(updater.restart.is_none());

    // A question still shown for the move closes, and nothing restarts.
    updater.session_move = SessionMove::Asking;
    updater.move_older_session(Some(false), None);
    assert_eq!(
        updater.take_restart(),
        Some(UpdateSwitch::HostReplacementWithdrawn)
    );
    assert!(updater.restart.is_none());
}

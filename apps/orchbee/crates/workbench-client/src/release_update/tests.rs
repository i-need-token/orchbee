use super::{
    Build, Launcher, SessionFacts, SessionMove, StoreReading, Update, Updater, depart,
    install_offer, joins, restart, switch_target,
};
use crate::client_version::CLIENT_VERSION;
use crate::localization::Locale;
use crate::update_status::{LeftTerminals, SessionWait, UpdateSwitch};
use orchbee_connection_handshake::{Generation, GenerationRange};
use orchbee_local_runtime::{ActiveRelease, EnvironmentKind};

const RELEASE: Build = Build {
    live: true,
    kind: EnvironmentKind::Release,
};

/// Builds where the store offers nothing and switches nothing, whatever it says.
const NO_UPDATES: [Build; 2] = [
    Build {
        live: false,
        kind: EnvironmentKind::Release,
    },
    Build {
        live: true,
        kind: EnvironmentKind::Development,
    },
];

fn release(version: &str) -> ActiveRelease {
    ActiveRelease {
        version: version.to_owned(),
        directory: std::path::PathBuf::new(),
    }
}

fn store(active: &str, ready: Option<&str>) -> StoreReading {
    StoreReading {
        active: Some(release(active)),
        ready: ready.map(str::to_owned),
        ..StoreReading::default()
    }
}

/// Update offers the staged version only while it is newer, by SemVer precedence, than both the
/// active version and this Client's own, and the store does not hold it back.
#[test]
fn update_offers_a_ready_version_newer_than_the_active_and_this_client() {
    let offered =
        |own: &str, reading: &StoreReading| install_offer(RELEASE, own, reading).map(str::to_owned);
    assert_eq!(
        offered("0.2.0", &store("0.2.0", Some("0.3.0"))).as_deref(),
        Some("0.3.0")
    );
    assert_eq!(
        offered("0.2.0", &store("0.2.0", Some("0.10.0"))).as_deref(),
        Some("0.10.0")
    );
    // Nothing staged, or nothing newer than the active version or this Client.
    assert_eq!(offered("0.2.0", &store("0.2.0", None)), None);
    assert_eq!(offered("0.2.0", &store("0.3.0", Some("0.3.0"))), None);
    assert_eq!(
        offered("0.2.0", &store("0.2.0", Some("0.2.0-beta.9"))),
        None
    );
    assert_eq!(offered("0.4.0", &store("0.2.0", Some("0.3.0"))), None);
    let held = StoreReading {
        held: vec!["0.3.0".to_owned()],
        ..store("0.2.0", Some("0.3.0"))
    };
    assert_eq!(offered("0.2.0", &held), None);
    for build in NO_UPDATES {
        assert_eq!(
            install_offer(build, "0.2.0", &store("0.2.0", Some("0.3.0"))),
            None,
            "{build:?}"
        );
    }
}

/// The Client switches to the store's active version by itself when that version is newer, or
/// when the store moved off the Client's own version, which it holds or holds back; a newer Client
/// the store never held stays.
#[test]
fn the_client_switches_to_the_active_version_the_store_moved_to() {
    let target = |own: &str, reading: &StoreReading| {
        switch_target(RELEASE, own, reading).map(|active| active.version.clone())
    };
    assert_eq!(
        target("0.2.0", &store("0.3.0", None)).as_deref(),
        Some("0.3.0")
    );
    assert_eq!(target("0.2.0", &store("0.2.0", Some("0.3.0"))), None);
    // A downgrade, or a fallback that holds this Client's version back.
    assert_eq!(target("0.3.0", &store("0.2.0", None)), None);
    let holds_own = StoreReading {
        holds_own: true,
        ..store("0.2.0", None)
    };
    assert_eq!(target("0.3.0", &holds_own).as_deref(), Some("0.2.0"));
    let held_back = StoreReading {
        held: vec!["0.3.0".to_owned()],
        ..store("0.2.0", None)
    };
    assert_eq!(target("0.3.0", &held_back).as_deref(), Some("0.2.0"));
    for build in NO_UPDATES {
        assert!(
            switch_target(build, "0.2.0", &store("0.3.0", None)).is_none(),
            "{build:?}"
        );
    }
}

fn generation(value: u16) -> Generation {
    Generation::new(value).unwrap()
}

fn range(lowest: u16, highest: u16) -> GenerationRange {
    GenerationRange::new(generation(lowest), generation(highest)).unwrap()
}

fn listing_generation_one() -> super::ClientGenerations {
    Box::new(|_| Some(range(1, 1)))
}

fn joining() -> SessionFacts {
    SessionFacts {
        marker: true,
        negotiated: Some(generation(1)),
        ..SessionFacts::default()
    }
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

/// A version made active that joins the Session switches the TUI with no click: it leaves with
/// status 75 under an announcing launcher, and without one exits normally with one line naming the
/// command. A version that cannot join a Session this TUI cannot restart keeps the TUI, which says
/// why, and nothing leaves.
#[test]
fn an_active_version_switches_the_tui_by_itself() {
    let newer = store("999.0.0", None);
    let mut before = Updater::with_store(newer.clone(), listing_generation_one());
    before.follow(&SessionFacts {
        marker: false,
        ..joining()
    });
    assert_eq!(
        before.take_restart(),
        Some(UpdateSwitch::SessionWaiting {
            wait: SessionWait::Other,
            moves_itself: false,
        })
    );
    assert_eq!(before.departure().take(), None);

    let mut joined = Updater::with_store(newer, listing_generation_one());
    joined.follow(&joining());
    assert_eq!(joined.take_restart(), Some(UpdateSwitch::Leave));
    let version = joined.departure().take().unwrap();
    assert_eq!(version, "999.0.0");

    let announced = depart(&version, Launcher::Announcing, Locale::EnUs);
    assert_eq!((announced.status, announced.line), (75, None));

    let alone = depart(&version, Launcher::Absent, Locale::EnUs);
    assert_eq!(alone.status, 0);
    assert_eq!(
        alone.line.as_deref(),
        Some("Run orchbee to open version 999.0.0.\n")
    );
}

/// A click's question whether every terminal restarts closes once the Session reads the version it
/// asked about or a newer one, as the Session's own move leaves it: nothing restarts, the TUI leaves
/// for that version, and an answer that arrives afterwards stops nothing.
#[test]
fn the_switch_question_closes_once_the_session_runs_its_version() {
    let mut updater = Updater::with_store(store("999.0.0", None), listing_generation_one());
    updater.update = Update::Asking {
        version: "999.0.0".to_owned(),
    };
    updater.follow(&SessionFacts {
        version: Some("998.0.0".to_owned()),
        ..joining()
    });
    assert_eq!(updater.take_restart(), None);
    assert!(matches!(updater.update, Update::Asking { .. }));

    let reached = SessionFacts {
        version: Some("999.0.0".to_owned()),
        ..joining()
    };
    updater.follow(&reached);
    assert_eq!(
        updater.take_restart(),
        Some(UpdateSwitch::HostReplacementWithdrawn)
    );
    assert_eq!(updater.take_restart(), Some(UpdateSwitch::Leave));
    assert_eq!(
        updater.replace_host(true, Some(std::path::Path::new("session")), &reached),
        UpdateSwitch::Started
    );
    assert!(matches!(updater.update, Update::Idle));
}

/// A Client whose version the store holds back never moves an older Session onto itself; it
/// switches to the active version instead.
#[test]
fn a_held_client_never_moves_a_session_onto_itself() {
    let held = StoreReading {
        held: vec![CLIENT_VERSION.to_owned()],
        ..store("0.0.1", None)
    };
    let mut updater = Updater::with_store(held, Box::new(|_| None));
    updater.follow(&SessionFacts {
        session: Some("session".to_owned()),
        version: Some("0.0.0".to_owned()),
        ..SessionFacts::default()
    });
    assert!(matches!(updater.session_move, SessionMove::Untried));
    assert_eq!(updater.offered(), Some("0.0.1"));
}

/// Terminals that moves left on an older Host while nothing newer is offered are handed over once:
/// Update offers nothing for them, and a click starts no `server restart`, so pressing it cannot
/// repeat a move that failed the same way. Once none is left, that is handed over too, so the notice
/// goes.
#[test]
fn terminals_moves_left_offer_no_update_and_no_restart() {
    let mut updater = Updater::with_store(store(CLIENT_VERSION, None), Box::new(|_| None));
    let left = LeftTerminals {
        terminals: vec![orchbee_workbench_protocol::TerminalId::parse(&"ab".repeat(16)).unwrap()],
    };
    let watched = |updater: &mut Updater, progress| {
        updater.session_move = SessionMove::Watching(restart::Job::reporting(progress).unwrap());
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(10);
        while matches!(updater.session_move, SessionMove::Watching(_)) {
            updater.follow(&SessionFacts::default());
            assert_eq!(updater.take_restart(), None);
            assert!(
                std::time::Instant::now() < deadline,
                "the watch never reported"
            );
            std::thread::sleep(std::time::Duration::from_millis(1));
        }
    };
    watched(&mut updater, restart::Progress::Left(left.clone()));
    assert_eq!(updater.offered(), None);
    assert_eq!(
        updater.switch(&SessionFacts {
            session: Some("session".to_owned()),
            ..joining()
        }),
        UpdateSwitch::Unavailable
    );
    assert!(matches!(updater.update, Update::Idle));
    assert_eq!(updater.take_left_terminals(), Some(left.clone()));
    assert_eq!(updater.take_left_terminals(), None);
    watched(&mut updater, restart::Progress::Left(left));
    assert_eq!(updater.take_left_terminals(), None);
    watched(&mut updater, restart::Progress::Waiting);
    assert_eq!(
        updater.take_left_terminals(),
        Some(LeftTerminals::default())
    );
}

/// A move of an older Session that waits ends once the connection reads the Session on this
/// Client's version or a newer one, as another update leaves it: Update offers it no more, and a
/// click starts no restart that would move that Session back. While no connection reads a version,
/// the move keeps waiting.
#[test]
fn a_waiting_move_ends_once_the_session_runs_this_version_or_a_newer_one() {
    let mut updater = Updater::with_store(StoreReading::default(), Box::new(|_| None));
    updater.session_move = SessionMove::Waiting(SessionWait::Other);
    updater.follow(&SessionFacts::default());
    assert_eq!(updater.offered(), Some(CLIENT_VERSION));
    let current = SessionFacts {
        version: Some(CLIENT_VERSION.to_owned()),
        ..SessionFacts::default()
    };
    updater.follow(&current);
    assert_eq!(updater.offered(), None);
    assert_eq!(updater.take_restart(), Some(UpdateSwitch::SessionUpdated));
    assert_eq!(updater.take_restart(), None);
    assert_eq!(
        updater.switch(&SessionFacts {
            session: Some("session".to_owned()),
            ..current.clone()
        }),
        UpdateSwitch::Unavailable
    );
    assert!(matches!(updater.session_move, SessionMove::Rewatch));

    // A question still shown for the move closes, and nothing restarts.
    updater.session_move = SessionMove::Asking;
    updater.follow(&current);
    assert_eq!(
        updater.take_restart(),
        Some(UpdateSwitch::HostReplacementWithdrawn)
    );
    assert!(matches!(updater.session_move, SessionMove::Rewatch));
}

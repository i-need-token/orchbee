use super::{super::restart_tier::HostRestart, *};
use std::num::NonZeroU32;

/// An opening asks nobody, so it installs only a version that nobody keeps back and that no earlier
/// opening tried; one that failed would otherwise hold up every start.
#[test]
fn an_opening_installs_only_what_nothing_keeps_back() {
    let waiting = Facts {
        own: "1.0.0",
        ready: "1.1.0",
        automatic: true,
        downgraded: false,
        tried: Some("1.0.0"),
    };
    let admitted = |facts: &Facts<'_>| admit(facts).map_err(Stay::code);
    assert_eq!(admitted(&waiting), Ok(()));
    for (facts, stay) in [
        (
            Facts {
                own: "1.1.0",
                ..waiting
            },
            Stay::Nothing,
        ),
        (
            Facts {
                automatic: false,
                ..waiting
            },
            Stay::AutomaticOff,
        ),
        (
            Facts {
                downgraded: true,
                ..waiting
            },
            Stay::Downgraded,
        ),
        (
            Facts {
                tried: Some("1.1.0"),
                ..waiting
            },
            Stay::Tried,
        ),
    ] {
        assert_eq!(admitted(&facts), Err(stay.code()));
    }
}

/// Terminals that cannot be kept end only after the person agreed, and an opening asks nothing.
#[test]
fn an_opening_leaves_a_session_it_would_have_to_ask_about() {
    let host = |tier, moves| HostRestart {
        pid: NonZeroU32::new(7).unwrap(),
        tier,
        terminals: 3,
        moves,
    };
    let session = |tier, hosts| Restart { tier, hosts };
    assert!(goes_on(&session(
        Tier::Recommended,
        vec![host(Tier::None, false), host(Tier::Required, true)]
    )));
    assert!(!goes_on(&session(
        Tier::Recommended,
        vec![host(Tier::None, true), host(Tier::Required, false)]
    )));
    assert!(!goes_on(&session(
        Tier::Required,
        vec![host(Tier::None, true)]
    )));
}

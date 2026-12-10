//! A Session moves after an activation, whichever way it goes, and off a held version of its own. A
//! Server an activation started also moves on its first read when it is older than the active
//! version, or, outside the store, not newer than it; a restart's successor does not, so a Session
//! a person moved to another version by hand stays there until the next activation. A Server that
//! runs the active version from the store never moves.
use super::{Found, owes};

/// A read that found no activation, on a later read or a successor's first.
fn found<'a>(own: &'a str, in_store: bool, active: &'a str, held: &'a [String]) -> Found<'a> {
    Found {
        own,
        in_store,
        active,
        held,
        activated: false,
        first_start: false,
    }
}

#[test]
fn a_session_moves_after_an_activation_off_a_held_version_and_once_superseded_at_start() {
    let (old, new) = ("0.1.0-beta.30", "0.1.0-beta.31");
    let none = Vec::new();
    for (own, in_store, active, expected) in [
        (old, true, new, true),
        (new, true, old, true),
        (new, true, new, false),
        (new, false, old, true),
        (new, false, new, true),
    ] {
        let activated = Found {
            activated: true,
            ..found(own, in_store, active, &none)
        };
        assert_eq!(
            owes(&activated),
            expected,
            "an activation {own} to {active}, in the store {in_store}"
        );
    }
    assert!(owes(&found(new, true, old, &[new.to_owned()])));
    assert!(!owes(&found(new, true, old, &[old.to_owned()])));
    for (own, in_store, active, expected) in [
        (old, true, new, true),
        (new, true, old, false),
        (old, false, old, true),
        (old, false, new, true),
        (new, false, old, false),
    ] {
        let first = Found {
            first_start: true,
            ..found(own, in_store, active, &none)
        };
        assert_eq!(
            owes(&first),
            expected,
            "a first read {own} to {active}, in the store {in_store}"
        );
        assert!(
            !owes(&found(own, in_store, active, &none)),
            "a read without an activation {own} to {active}, in the store {in_store}"
        );
    }
}

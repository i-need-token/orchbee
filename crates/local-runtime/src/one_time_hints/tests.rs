use super::{OneTimeHint, claim_on, count_on};
use crate::{PrivateCache, StateRecord, tests::Fixture};

/// Any day; only the distance between days counts.
const FIRST: i64 = 20_000;

#[test]
fn each_hint_waits_for_its_day_of_use_and_the_star_for_a_week_after_the_other() {
    let fixture = Fixture::new();
    let root = fixture.root();
    let on = |day: i64| count_on(FIRST + day, &root, true);
    // A day counts once however often a Client asks, and days without use do not count.
    assert_eq!([0, 0, 1, 1, 5].map(on)[..4], [None; 4]);
    assert_eq!(on(5), Some(OneTimeHint::DesktopApp));
    assert!(claim_on(FIRST + 5, &root, OneTimeHint::DesktopApp));
    // The seventh day of use is the ninth, still within the week.
    assert_eq!((6..=11).filter_map(on).count(), 0);
    assert_eq!(on(12), Some(OneTimeHint::Star));
}

#[test]
fn one_claim_wins_a_hint_for_every_client_of_the_root() {
    let fixture = Fixture::new();
    let root = fixture.root();
    // With the desktop app here only the star is left.
    let due: Vec<_> = (0..7)
        .map(|day| count_on(FIRST + day, &root, false))
        .collect();
    assert_eq!(due.iter().position(Option::is_some), Some(6));
    let claims = std::thread::scope(|scope| {
        let claim = || claim_on(FIRST + 6, &root, OneTimeHint::Star);
        let clients = [scope.spawn(claim), scope.spawn(claim)];
        clients.map(|client| client.join().unwrap())
    });
    assert_eq!(claims.iter().filter(|won| **won).count(), 1);
    assert_eq!(count_on(FIRST + 40, &root, false), None);
}

#[test]
fn a_record_of_a_later_release_shows_nothing_and_stays_as_it_is() {
    let fixture = Fixture::new();
    let root = fixture.root();
    let record = StateRecord::OneTimeHints;
    let later = br#"{"version":2,"daysOfUse":40,"lastDay":"2026-12-01","shown":{}}"#;
    PrivateCache::acquire(&root.state(), record.name())
        .and_then(|mut writer| writer.replace(record.file_name(), later))
        .unwrap();
    assert_eq!(count_on(FIRST, &root, true), None);
    assert!(!claim_on(FIRST, &root, OneTimeHint::Star));
    let kept = PrivateCache::read_existing(&root.state(), record.file_name(), 1024).unwrap();
    assert_eq!(kept.as_deref(), Some(&later[..]));
}

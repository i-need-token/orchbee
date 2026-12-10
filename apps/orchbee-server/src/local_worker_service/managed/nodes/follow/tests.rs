use super::*;
use MachineUpdateState::{Installed, Installing, Queued, Unreachable};

fn id(digit: char) -> MachineId {
    MachineId::new(digit.to_string().repeat(32)).unwrap()
}

/// The hub's `follow` members gather into the `machine-updates` the query extension reports: it
/// counts queued and installing machines, keeps an installed one listed while another has not
/// installed, forgets one whose member went away otherwise or that the catalog dropped, and is
/// absent once every listed machine installed. The last pending machine settling is what
/// `machine-follow` records.
#[test]
fn follow_members_gather_into_machine_updates_until_every_machine_installed() {
    let mut machines = Machines::default();
    assert!(machines.updates("2.0.0").is_none());
    for (machine, state) in [('a', Queued), ('b', Installing), ('c', Unreachable)] {
        assert!(!machines.observe(&id(machine), Observed::State(state)));
    }
    assert_eq!(
        machines.updates("2.0.0"),
        Some(MachineUpdates {
            version: "2.0.0".to_owned(),
            pending: 2,
            machines: vec![
                (id('a'), Queued),
                (id('b'), Installing),
                (id('c'), Unreachable)
            ],
        })
    );

    // A phase this build does not know changes nothing.
    assert!(!machines.observe(&id('a'), Observed::Unknown));
    assert_eq!(machines.pending(), 2);

    // `a` installs and then runs the version, so its member goes away; it stays listed as
    // installed. `b` stops following, so its member goes away and it is forgotten: nothing is
    // pending any more, which settles the follow.
    assert!(!machines.observe(&id('a'), Observed::State(Installed)));
    assert!(!machines.observe(&id('a'), Observed::Absent));
    assert!(machines.observe(&id('b'), Observed::Absent));
    let updates = machines.updates("2.0.0").unwrap();
    assert_eq!(updates.pending, 0);
    assert_eq!(
        updates.machines,
        vec![(id('a'), Installed), (id('c'), Unreachable)]
    );
    assert_eq!(
        machines.tally(),
        Tally {
            machines: 2,
            installed: 1,
            failed: 0,
            unreachable: 1,
        }
    );

    // The catalog drops `c`: every listed machine installed, so no update is reported.
    assert!(!machines.retain(&[id('a'), id('b')]));
    assert!(machines.updates("2.0.0").is_none());
}

/// The follow of a version newer than this Server holds a move while the hub has not answered it,
/// and then while a machine is queued or installing, never past five minutes from its start; this
/// Server's own version never holds one.
#[test]
fn a_newer_follow_holds_a_move_until_answered_and_installed_or_five_minutes() {
    let follow = Follow::new("1.0.0");
    let start = Instant::now();
    assert!(!follow.holds(start));
    follow.follow("1.1.0", start);
    let began = follow.lock().began.unwrap();
    let at = |seconds| began + Duration::from_secs(seconds);
    assert!(follow.holds(at(1)), "an unanswered follow holds the move");

    follow.lock().settled = true;
    assert!(!follow.holds(at(1)), "no machine follows");

    follow
        .lock()
        .machines
        .observe(&id('a'), Observed::State(Queued));
    assert!(follow.holds(at(299)));
    assert!(!follow.holds(at(300)));

    // An older version than the one followed changes nothing.
    follow.follow("1.0.5", start);
    assert_eq!(follow.lock().version, "1.1.0");
    assert!(follow.holds(at(299)));
}

/// Only a catalog known to list no machine, absent or with no profile, lets the follow of a newer
/// version settle without a hub; one that cannot be read or parsed counts as listing a machine, so
/// a Session's machines never miss a version because its catalog could not be told.
#[test]
fn only_a_catalog_known_to_list_no_machine_settles_a_newer_follow_without_a_hub() {
    let readable = |bytes: &[u8]| Ok(OpenedRecord::Readable(bytes.to_vec()));
    assert!(!lists_machine(Ok(OpenedRecord::Absent)));
    assert!(!lists_machine(readable(
        br#"{"version":1,"revision":2,"profiles":[]}"#
    )));
    assert!(lists_machine(readable(
        br#"{"version":1,"revision":3,"profiles":[{"id":"0123456789abcdef0123456789abcdef"}]}"#
    )));
    assert!(lists_machine(readable(b"{\"version\":1")));
    assert!(lists_machine(Err(io::Error::from(
        io::ErrorKind::PermissionDenied
    ))));
}

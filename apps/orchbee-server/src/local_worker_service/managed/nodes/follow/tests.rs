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
    let follow = Follow::new("1.0.0", false);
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

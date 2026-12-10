//! A managed Machine following the version the hub follows: staged over the link that is up, which
//! stays, or installed through the copy line where an attempt finds the remote too old, or moved
//! past it, beside its active version, while the request that found it reads `installing` and one
//! sent meanwhile waits for it; a manual Machine left alone; and a failed install of the version
//! tried again only when transient, once.

use super::*;
use orchbee_machine_protocol::{
    hub::{FollowPhase, InstallFailure, MachineStateName},
    link::{InstallFact, Outcome},
};
use std::collections::BTreeMap;

/// A version newer than this build's, which the hub follows.
fn followed() -> ProductVersion {
    ProductVersion::new("999.0.0").unwrap()
}

fn linux() -> (Token, Token) {
    (Token::new("linux").unwrap(), Token::new("x86_64").unwrap())
}

/// A Machine of a record that is `managed` or not, told that the hub follows [`followed`], which
/// this computer can download for every system.
fn following(hub: &mut Hub, managed: bool) -> Machine {
    hub.follow = Some(Offers::new(followed(), BTreeMap::new(), false, true));
    let mut machine = machine().following(managed);
    machine.retarget(Some(&followed()));
    machine
}

/// Reaches the Machine through a new carrier whose helper answers `version` on a Linux remote that
/// can install a release; the effects of its facts, and the carrier.
fn reach(machine: &mut Machine, hub: &mut Hub, version: ProductVersion) -> (Vec<Effect>, u64) {
    let carrier = match machine.state() {
        MachineState::Reconnecting { .. } => {
            let at = machine.next_wake().unwrap() - hub.start;
            started(&machine.tick(&mut hub.at(at).cx())).unwrap()
        }
        _ => started(&machine.connect(waiter(1), &mut hub.cx())).unwrap(),
    };
    machine.answered(carrier, version, None);
    let (platform, architecture) = linux();
    let effects = machine.facts(
        carrier,
        platform,
        architecture,
        Some(InstallFact::Available),
        &mut hub.cx(),
    );
    (effects, carrier)
}

/// The phase of the Machine's `follow` member, which names the followed version.
fn phase(machine: &Machine) -> Option<FollowPhase> {
    let Event::Machine(event) = machine.event() else {
        return None;
    };
    event.follow.map(|follow| {
        assert_eq!(follow.version, followed());
        follow.phase
    })
}

/// The replies `effects` give, each with its request, its outcome and the state it reads.
fn answers(effects: &[Effect]) -> Vec<(u32, &'static str, Option<MachineStateName>)> {
    effects
        .iter()
        .filter_map(|effect| match effect {
            Effect::Reply { waiters, result } => Some((waiters, result)),
            _ => None,
        })
        .flat_map(|(waiters, result)| {
            let outcome = match &result.outcome {
                ConnectOutcome::Online { .. } => "online",
                ConnectOutcome::NotOnline(failure) => failure.as_str(),
            };
            waiters
                .iter()
                .map(move |waiter| (waiter.request.get(), outcome, result.state))
        })
        .collect()
}

fn staged(effects: &[Effect]) -> Option<u64> {
    effects.iter().find_map(|effect| match effect {
        Effect::Stage {
            carrier,
            version,
            remote,
        } => {
            assert_eq!((version, remote), (&followed(), &linux()));
            Some(*carrier)
        }
        _ => None,
    })
}

#[test]
fn an_online_managed_machine_is_staged_the_followed_version_and_stays_online() {
    let mut hub = Hub::new(false);
    let mut machine = machine().following(true);
    let (_, carrier) = reach(&mut machine, &mut hub, own());
    assert_eq!(machine.state(), &MachineState::Online);
    assert_eq!(phase(&machine), None);

    // The hub comes to follow a newer version: the release goes over the link that is up.
    hub.follow = Some(Offers::new(followed(), BTreeMap::new(), false, true));
    machine.retarget(Some(&followed()));
    let effects = machine.follow(&mut hub.cx());
    assert_eq!(staged(&effects), Some(carrier));
    assert_eq!(phase(&machine), Some(FollowPhase::Installing));
    assert!(machine.transferred(carrier, 1024, &hub.cx()).is_empty());
    assert!(machine.sent(carrier, &hub.cx()).is_empty());

    let effects = machine.installed(carrier, Outcome::Installed, &mut hub.cx());
    assert_eq!(effects, vec![Effect::Unstage { carrier }]);
    assert_eq!(machine.state(), &MachineState::Online);
    assert_eq!(machine.carrier(), Some(carrier));
    assert_eq!(phase(&machine), Some(FollowPhase::Installed));
    assert!(machine.follow(&mut hub.cx()).is_empty());
}

#[test]
fn a_manual_machine_follows_nothing() {
    let mut hub = Hub::new(false);
    let mut machine = following(&mut hub, false);
    let (effects, _) = reach(&mut machine, &mut hub, own());
    assert_eq!(staged(&effects), None);
    assert!(machine.follow(&mut hub.cx()).is_empty());
    assert_eq!(phase(&machine), None);
}

#[test]
fn a_followed_version_is_tried_again_only_after_a_transient_failure_and_only_once() {
    for (outcome, failure, again) in [
        (
            Outcome::VerificationFailed,
            InstallFailure::VerificationFailed,
            false,
        ),
        (Outcome::Downgrade, InstallFailure::Downgrade, false),
        (Outcome::InUse, InstallFailure::InUse, false),
        (Outcome::Busy, InstallFailure::Busy, true),
    ] {
        let mut hub = Hub::new(false);
        let mut machine = following(&mut hub, true);
        let mut tries = 0;
        loop {
            let (effects, carrier) = reach(&mut machine, &mut hub, own());
            let Some(staging) = staged(&effects) else {
                break;
            };
            assert_eq!(staging, carrier);
            tries += 1;
            let effects = machine.installed(carrier, outcome, &mut hub.cx());
            assert_eq!(effects, vec![Effect::Unstage { carrier }], "{outcome:?}");
            assert_eq!(phase(&machine), Some(FollowPhase::Failed(failure)));
            // The link is lost, and the Machine is reached again by itself.
            machine.ended(
                carrier,
                &refused(),
                &mut hub.at(Duration::from_secs(5)).cx(),
            );
        }
        assert_eq!(tries, if again { 2 } else { 1 }, "{outcome:?}");
        assert_eq!(phase(&machine), Some(FollowPhase::Failed(failure)));
    }
}

#[test]
fn an_attempt_that_finds_the_remote_too_old_installs_the_followed_version_through_the_copy_line() {
    let mut hub = Hub::new(false);
    let mut machine = following(&mut hub, true);
    let (effects, launch) = reach(
        &mut machine,
        &mut hub,
        ProductVersion::new("0.1.0-beta.1").unwrap(),
    );
    assert!(ends(&effects, launch));
    assert!(effects.iter().any(|effect| matches!(
        effect,
        Effect::Start {
            program: Program::Copy {
                version,
                itself: true
            },
            ..
        } if *version == followed()
    )));
    assert!(matches!(machine.state(), MachineState::Installing { .. }));
    assert_eq!(phase(&machine), Some(FollowPhase::Installing));
}

/// A managed Machine whose attempt, which request 1 asked for without consent, found the remote
/// too old while the hub follows this computer's own version, which the remote can install
/// itself; the effects of its facts and the launch carrier.
fn behind(hub: &mut Hub) -> (Machine, Vec<Effect>, u64) {
    hub.follow = Some(Offers::new(own(), BTreeMap::new(), true, false));
    let mut machine = machine().following(true);
    machine.retarget(Some(&own()));
    let (effects, launch) = reach(
        &mut machine,
        hub,
        ProductVersion::new("0.1.0-beta.1").unwrap(),
    );
    (machine, effects, launch)
}

/// The follow installs this computer's own version on a remote found too old: the request that
/// found it, which did not consent, ends with that outcome but reads `installing`, since the
/// install brings the Machine online by itself, not `needs-update`, which asks a person for one.
#[test]
fn a_request_without_consent_reads_installing_while_the_follow_installs() {
    let mut hub = Hub::new(false);
    let (machine, effects, launch) = behind(&mut hub);
    assert!(ends(&effects, launch));
    assert!(started(&effects).is_some(), "{effects:?}");
    assert_eq!(
        answers(&effects),
        vec![(
            1,
            "version-incompatible",
            Some(MachineStateName::Installing)
        )]
    );
    assert_eq!(machine.state().name(), MachineStateName::Installing);
}

/// A request sent while the follow installs, as a node start sends one more on reading
/// `installing`, waits for that install and reads `online` once the installed release answers.
#[test]
fn a_request_sent_while_the_follow_installs_waits_for_it() {
    let mut hub = Hub::new(false);
    let (mut machine, effects, _) = behind(&mut hub);
    let copy = started(&effects).unwrap();
    assert!(answers(&machine.connect(waiter(2), &mut hub.cx())).is_empty());
    let (platform, architecture) = linux();
    let effects =
        machine.installing_itself(copy, platform.clone(), architecture.clone(), &hub.cx());
    assert!(answers(&effects).is_empty());
    assert!(answers(&machine.installed_itself(copy, &hub.cx())).is_empty());
    machine.answered(copy, own(), None);
    let effects = machine.facts(copy, platform, architecture, None, &mut hub.cx());
    assert_eq!(
        answers(&effects),
        vec![(2, "online", Some(MachineStateName::Online))]
    );
}

#[test]
fn an_attempt_that_finds_the_remote_moved_past_the_followed_version_installs_it_beside() {
    let mut hub = Hub::new(false);
    let mut machine = following(&mut hub, true);
    let (effects, launch) = reach(
        &mut machine,
        &mut hub,
        ProductVersion::new("9999.0.0").unwrap(),
    );
    assert!(ends(&effects, launch));
    // The remote's own installer refuses a version below its active one, so the copy comes first.
    assert!(
        effects.iter().any(|effect| matches!(
            effect,
            Effect::Start {
                program: Program::Copy {
                    version,
                    itself: false
                },
                ..
            } if *version == followed()
        )),
        "{effects:?}"
    );
    assert_eq!(phase(&machine), Some(FollowPhase::Installing));
}

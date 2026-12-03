//! An install whose remote installs the release itself: each answer of its copy line, and the
//! reasons a failed install gives for every way it tried.

use super::*;
use orchbee_machine_protocol::hub::{InstallMethod, Tried};
use std::collections::BTreeMap;

/// How the remote's own install ends.
#[derive(Clone, Copy, Debug)]
enum Answer {
    /// It could not download the release, and the copy finds none to send.
    Offline,
    /// The installer exited with this status.
    Failed(i32),
    /// Nothing answers before the attempt's deadline.
    Silent,
}

fn token(text: &str) -> Token {
    Token::new(text).unwrap()
}

/// The copy carrier of a request that consents to an install, once the launch line found no
/// release on a Linux remote and the copy line reported it: the hub offers this computer's
/// version, which the remote installs itself.
fn installing(hub: &mut Hub, machine: &mut Machine) -> u64 {
    hub.offers = Offers::new(BTreeMap::new(), Some(own()));
    let launch = started(&machine.connect(waiter(1).with_install(true), &mut hub.cx())).unwrap();
    let missing = End::Exited {
        code: Some(machine_ssh::PROGRAM_NOT_FOUND),
        stderr: b"OBLR1 linux x86_64\n".to_vec(),
    };
    let copy = started(&machine.ended(launch, &missing, &mut hub.cx())).unwrap();
    machine.installing_itself(copy, token("linux"), token("x86_64"), &hub.cx());
    copy
}

/// The ways the install the reply in `effects` ends tried, each with why it did not install.
fn tried(effects: &[Effect]) -> Option<&[Tried]> {
    effects.iter().find_map(|effect| match effect {
        Effect::Reply { result, .. } => Some(&result.tried[..]),
        _ => None,
    })
}

/// A remote that installs the release itself reads `installing` at `remote-download`. Once it
/// installed, the same login starts the release and the Machine comes online. A remote that could
/// not download goes on with a copy, so a failed install names both ways; an installer that leaves
/// the release's activation unsettled, or no answer in time, reads `unknown`, and any other status
/// `failed`.
#[test]
fn a_remote_that_installs_itself_says_why_each_way_did_not_install() {
    let (mut hub, mut online) = (Hub::new(false), machine());
    let copy = installing(&mut hub, &mut online);
    assert_eq!(
        online.state(),
        &MachineState::Installing {
            stage: Some(Stage::RemoteDownload),
            transfer: None,
        }
    );
    online.installed_itself(copy, &hub.cx());
    assert_eq!(
        online.state(),
        &MachineState::Installing {
            stage: Some(Stage::Starting),
            transfer: None,
        }
    );
    online.answered(copy, own(), None);
    let effects = online.facts(copy, token("linux"), token("x86_64"), None, &mut hub.cx());
    assert!(
        matches!(replies(&effects)[..], [ConnectOutcome::Online { .. }]),
        "{effects:?}"
    );

    let remote = |failure| Tried {
        method: InstallMethod::Remote,
        failure,
    };
    for (answer, expected) in [
        (
            Answer::Offline,
            vec![
                remote(InstallFailure::Offline),
                Tried {
                    method: InstallMethod::Copy,
                    failure: InstallFailure::NoRelease,
                },
            ],
        ),
        (Answer::Failed(8), vec![remote(InstallFailure::Unknown)]),
        (Answer::Failed(3), vec![remote(InstallFailure::Failed)]),
        (Answer::Silent, vec![remote(InstallFailure::Unknown)]),
    ] {
        let (mut hub, mut machine) = (Hub::new(false), machine());
        let copy = installing(&mut hub, &mut machine);
        let effects = match answer {
            Answer::Offline => {
                machine.offline_itself(copy);
                machine.install_failed(copy, InstallFailure::NoRelease, &hub.cx())
            }
            Answer::Failed(status) => machine.failed_itself(copy, status, &hub.cx()),
            Answer::Silent => {
                let deadline = machine.next_wake().unwrap() - hub.start;
                machine.tick(&mut hub.at(deadline).cx())
            }
        };
        assert!(ends(&effects, copy), "{answer:?}: {effects:?}");
        assert_eq!(tried(&effects), Some(&expected[..]), "{answer:?}");
        assert_eq!(
            replies(&effects),
            [ConnectOutcome::NotOnline(
                ConnectFailure::RemoteInstallFailed
            )],
            "{answer:?}"
        );
        assert_eq!(machine.state(), &MachineState::NotInstalled, "{answer:?}");
    }
}

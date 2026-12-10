//! An install whose remote installs the release itself, or whose release this computer downloads
//! first: each answer of its copy line or end of the download, and the reasons a failed install
//! gives for every way it tried.

use super::*;
use orchbee_machine_protocol::{
    hub::{InstallMethod, Transfer, Tried},
    link::Outcome,
};
use std::collections::BTreeMap;

/// How the remote's own install ends.
#[derive(Clone, Copy, Debug)]
enum Answer {
    /// It could not download the release, and the copy finds none to send.
    Offline,
    /// The installer exited with this status while the remote store made this version active.
    Failed(i32, Option<&'static str>),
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
    hub.offers = Offers::new(sources::own(), BTreeMap::new(), true, false);
    let copy = copying(hub, machine);
    machine.installing_itself(copy, token("linux"), token("x86_64"), &hub.cx());
    copy
}

/// The copy carrier of a request that consents to an install, once the launch line found no
/// release on a Linux remote.
fn copying(hub: &mut Hub, machine: &mut Machine) -> u64 {
    let launch = started(&machine.connect(waiter(1).with_install(true), &mut hub.cx())).unwrap();
    let missing = End::Exited {
        code: Some(machine_ssh::PROGRAM_NOT_FOUND),
        stderr: b"OBLR1 linux x86_64\n".to_vec(),
    };
    started(&machine.ended(launch, &missing, &mut hub.cx())).unwrap()
}

/// The copy carrier of such a request once its copy line reported the remote, for which this
/// computer holds no release and downloads one, after the remote could not download it `itself`
/// where it tried first.
fn downloading(hub: &mut Hub, machine: &mut Machine, itself: bool) -> u64 {
    hub.offers = Offers::new(sources::own(), BTreeMap::new(), itself, true);
    let copy = copying(hub, machine);
    if itself {
        machine.installing_itself(copy, token("linux"), token("x86_64"), &hub.cx());
        machine.offline_itself(copy);
    }
    machine.downloading(copy, token("linux"), token("x86_64"), &hub.cx());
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
/// `failed`, except a refusal while a higher version is active there, which installs again without
/// the remote's own installer, the copy's helper publishing the release beside that version.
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
        (
            Answer::Failed(8, None),
            vec![remote(InstallFailure::Unknown)],
        ),
        (
            Answer::Failed(3, None),
            vec![remote(InstallFailure::Failed)],
        ),
        (
            Answer::Failed(3, Some("0.0.1")),
            vec![remote(InstallFailure::Failed)],
        ),
        (Answer::Silent, vec![remote(InstallFailure::Unknown)]),
    ] {
        let (mut hub, mut machine) = (Hub::new(false), machine());
        let copy = installing(&mut hub, &mut machine);
        let effects = match answer {
            Answer::Offline => {
                machine.offline_itself(copy);
                machine.install_failed(copy, InstallFailure::NoRelease, &hub.cx())
            }
            Answer::Failed(status, active) => {
                machine.failed_itself(copy, status, active, &mut hub.cx())
            }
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

    let (mut hub, mut machine) = (Hub::new(false), machine());
    let copy = installing(&mut hub, &mut machine);
    let effects = machine.failed_itself(copy, 3, Some("999.0.0"), &mut hub.cx());
    assert!(ends(&effects, copy), "{effects:?}");
    assert!(replies(&effects).is_empty(), "{effects:?}");
    let again = effects
        .iter()
        .find_map(|effect| match effect {
            Effect::Start {
                carrier,
                program:
                    Program::Copy {
                        version,
                        itself: false,
                    },
                ..
            } if *version == own() => Some(*carrier),
            _ => None,
        })
        .unwrap();
    machine.copying(again, token("linux"), token("x86_64"), 20, &hub.cx());
    let effects = machine.installed(again, Outcome::Beside, &mut hub.cx());
    assert_eq!(effects, vec![Effect::StartInstalled { carrier: again }]);
    machine.answered(again, own(), None);
    let effects = machine.facts(again, token("linux"), token("x86_64"), None, &mut hub.cx());
    assert!(
        matches!(replies(&effects)[..], [ConnectOutcome::Online { .. }]),
        "{effects:?}"
    );
}

/// How an install whose release this computer downloads ends.
#[derive(Clone, Copy, Debug)]
enum Downloaded {
    /// The download failed so.
    Failed(InstallFailure),
    /// No byte arrives before the attempt's deadline.
    Silent,
    /// The download brought the release, and the remote's helper refused it so.
    Refused(Outcome),
}

/// A copy whose release this computer downloads first reads `installing` at `local-download`, with
/// the archive's transfer once it started, then copies what the download brought. A download that
/// fails or stalls, and a copy of a downloaded release that fails, end the install naming the
/// download as the way that failed, after the remote's own way where it tried that first.
#[test]
fn a_failed_install_names_the_download_here_as_its_way() {
    let (mut hub, mut downloads) = (Hub::new(false), machine());
    let copy = downloading(&mut hub, &mut downloads, false);
    assert_eq!(
        downloads.state(),
        &MachineState::Installing {
            stage: Some(Stage::LocalDownload),
            transfer: None,
        }
    );
    downloads.downloaded(copy, 4, 10, &hub.cx());
    assert_eq!(
        downloads.state(),
        &MachineState::Installing {
            stage: Some(Stage::LocalDownload),
            transfer: Transfer::new(Count::new(4).unwrap(), Count::new(10).unwrap()).ok(),
        }
    );
    downloads.copying(copy, token("linux"), token("x86_64"), 20, &hub.cx());
    assert_eq!(
        downloads.state(),
        &MachineState::Installing {
            stage: Some(Stage::Copying),
            transfer: Transfer::new(Count::new(0).unwrap(), Count::new(20).unwrap()).ok(),
        }
    );

    let download = |failure| Tried {
        method: InstallMethod::Download,
        failure,
    };
    for (itself, end, expected) in [
        (
            false,
            Downloaded::Failed(InstallFailure::NoRelease),
            vec![download(InstallFailure::NoRelease)],
        ),
        (
            true,
            Downloaded::Failed(InstallFailure::Offline),
            vec![
                Tried {
                    method: InstallMethod::Remote,
                    failure: InstallFailure::Offline,
                },
                download(InstallFailure::Offline),
            ],
        ),
        (
            false,
            Downloaded::Silent,
            vec![download(InstallFailure::Offline)],
        ),
        (
            false,
            Downloaded::Refused(Outcome::DiskFull),
            vec![download(InstallFailure::DiskFull)],
        ),
    ] {
        let (mut hub, mut machine) = (Hub::new(false), machine());
        let copy = downloading(&mut hub, &mut machine, itself);
        let effects = match end {
            Downloaded::Failed(failure) => machine.install_failed(copy, failure, &hub.cx()),
            Downloaded::Silent => {
                let deadline = machine.next_wake().unwrap() - hub.start;
                machine.tick(&mut hub.at(deadline).cx())
            }
            Downloaded::Refused(outcome) => {
                machine.copying(copy, token("linux"), token("x86_64"), 20, &hub.cx());
                machine.installed(copy, outcome, &mut hub.cx())
            }
        };
        assert!(ends(&effects, copy), "{end:?}: {effects:?}");
        assert_eq!(tried(&effects), Some(&expected[..]), "{end:?}");
        assert_eq!(machine.state(), &MachineState::NotInstalled, "{end:?}");
    }
}

//! The store start rule over explicit facts. No real run enumerates these inputs, and a wrong
//! branch silently brings back the setup program's in-use refusal, crosses environments, starts a
//! held version again, undoes a person's downgrade or starts a Session from a mount that goes away.
use super::{Decision, Own, OwnStart, decide};
use orchbee_local_runtime::{ActiveRelease, CohortArtifact, EnvironmentKind, StoreStanding};
use std::{
    io,
    path::{Path, PathBuf},
};

const OWN_VERSION: &str = "0.1.0-beta.3";

#[cfg(windows)]
fn root() -> PathBuf {
    PathBuf::from(r"C:\Users\person\AppData\Local\Programs\store")
}

#[cfg(target_os = "macos")]
fn root() -> PathBuf {
    PathBuf::from("/Users/person/.local/share/store")
}

#[cfg(target_os = "linux")]
fn root() -> PathBuf {
    PathBuf::from("/home/person/.local/share/store")
}

#[cfg(windows)]
fn elsewhere() -> PathBuf {
    PathBuf::from(r"D:\elsewhere")
}

#[cfg(target_os = "macos")]
fn elsewhere() -> PathBuf {
    PathBuf::from("/Volumes/elsewhere")
}

#[cfg(target_os = "linux")]
fn elsewhere() -> PathBuf {
    PathBuf::from("/media/elsewhere")
}

/// An outside Client's folder, such as the one setup keeps for the window.
#[cfg(windows)]
fn outside() -> PathBuf {
    root().join("desktop").join("resources").join("cohort")
}

/// An outside Client's folder, such as the window application's.
#[cfg(target_os = "macos")]
fn outside() -> PathBuf {
    PathBuf::from("/Applications/Orchbee.app/Contents/Resources/cohort")
}

/// An outside Client's folder, such as an unpacked window application's.
#[cfg(target_os = "linux")]
fn outside() -> PathBuf {
    PathBuf::from("/opt/Orchbee/resources/cohort")
}

fn standing(
    version: &str,
    held: &[&str],
    left: Option<&str>,
) -> impl FnOnce(&Path) -> io::Result<Option<StoreStanding>> {
    let version = version.to_owned();
    let held = held.iter().map(|held| (*held).to_owned()).collect();
    let left = left.map(str::to_owned);
    move |root| {
        Ok(Some(StoreStanding {
            active: ActiveRelease {
                directory: root.join("versions").join(&version),
                version,
            },
            held,
            left,
        }))
    }
}

fn active(version: &str) -> impl FnOnce(&Path) -> io::Result<Option<StoreStanding>> {
    standing(version, &[], None)
}

fn store_client(version: &str) -> PathBuf {
    root()
        .join("versions")
        .join(version)
        .join(CohortArtifact::Client.file_name())
}

fn decide_with(
    kind: EnvironmentKind,
    own_directory: &Path,
    standing: impl FnOnce(&Path) -> io::Result<Option<StoreStanding>>,
) -> Decision {
    decide_as(kind, own_directory, false, false, standing)
}

fn decide_installing(
    kind: EnvironmentKind,
    own_directory: &Path,
    installs: bool,
    standing: impl FnOnce(&Path) -> io::Result<Option<StoreStanding>>,
) -> Decision {
    decide_as(kind, own_directory, installs, false, standing)
}

fn decide_as(
    kind: EnvironmentKind,
    own_directory: &Path,
    installs: bool,
    disappears: bool,
    standing: impl FnOnce(&Path) -> io::Result<Option<StoreStanding>>,
) -> Decision {
    decide(
        kind,
        Own {
            directory: own_directory,
            version: OWN_VERSION,
            installs,
            disappears,
        },
        || Ok(root()),
        standing,
        |_| true,
    )
}

#[test]
fn a_development_build_never_hands_a_start_to_the_store() {
    assert_eq!(
        decide_with(EnvironmentKind::Development, &outside(), active("9.0.0")),
        Decision::Own(OwnStart::Development)
    );
}

/// A store Client older than the store's active version hands the start to that version's Client,
/// so a Session never starts on a version an update already replaced; one of the active version or
/// later keeps the start, so a Client the store starts cannot start another.
#[test]
fn a_client_inside_a_store_hands_a_start_on_only_to_a_higher_active_version() {
    for kind in [EnvironmentKind::Release, EnvironmentKind::Test] {
        for own in [
            root().join("versions").join(OWN_VERSION),
            elsewhere().join("Versions").join("0.1.0"),
        ] {
            assert_eq!(
                decide_with(kind, &own, active("9.0.0")),
                Decision::Store(store_client("9.0.0")),
                "{}",
                own.display()
            );
            for version in [OWN_VERSION, "0.1.0-beta.2"] {
                assert_eq!(
                    decide_with(kind, &own, active(version)),
                    Decision::Own(OwnStart::StoreClient),
                    "{} {version}",
                    own.display()
                );
            }
        }
    }
}

#[test]
fn without_a_pointer_the_client_starts_its_own_cohort() {
    assert_eq!(
        decide_with(EnvironmentKind::Test, &outside(), |_| Ok(None)),
        Decision::Own(OwnStart::NoPointer)
    );
}

/// A store without an active version installs with the PATH step, and a store whose active version
/// is lower than this Client upgrades without repeating the profile step; an equal or higher store,
/// an unreadable pointer, and any build or folder that never hands a start on keep their decision.
#[test]
fn an_empty_or_lower_store_is_installed_into_when_allowed() {
    for kind in [EnvironmentKind::Release, EnvironmentKind::Test] {
        assert_eq!(
            decide_installing(kind, &outside(), true, |_| Ok(None)),
            Decision::Install { no_path: false }
        );
        assert_eq!(
            decide_installing(kind, &outside(), true, active("0.1.0-beta.2")),
            Decision::Install { no_path: true }
        );
        assert_eq!(
            decide_installing(kind, &outside(), true, |_| Err(
                io::ErrorKind::InvalidData.into()
            )),
            Decision::Own(OwnStart::PointerUnreadable)
        );
        assert!(matches!(
            decide_installing(kind, &outside(), true, active(OWN_VERSION)),
            Decision::Store(_)
        ));
        assert!(matches!(
            decide_installing(kind, &outside(), true, active("0.1.0-beta.4")),
            Decision::Store(_)
        ));
        assert_eq!(
            decide_installing(
                kind,
                &root().join("versions").join(OWN_VERSION),
                true,
                |_| Ok(None)
            ),
            Decision::Own(OwnStart::StoreClient)
        );
    }
    assert_eq!(
        decide_installing(EnvironmentKind::Development, &outside(), true, |_| Ok(None)),
        Decision::Own(OwnStart::Development)
    );
}

#[test]
fn a_store_lower_than_the_client_is_not_used() {
    for lower in ["0.1.0-beta.2", "0.0.9"] {
        assert_eq!(
            decide_with(EnvironmentKind::Release, &outside(), active(lower)),
            Decision::Own(OwnStart::StoreLower),
            "{lower}"
        );
    }
}

#[test]
fn an_equal_or_higher_store_starts_with_its_own_client() {
    for version in [OWN_VERSION, "0.1.0-beta.4", "0.2.0"] {
        for kind in [EnvironmentKind::Release, EnvironmentKind::Test] {
            assert_eq!(
                decide_with(kind, &outside(), active(version)),
                Decision::Store(store_client(version)),
                "{version}"
            );
        }
    }
}

/// A version a fallback holds hands every start to the lower active version, in the store or
/// outside it, and never installs itself again.
#[test]
fn a_held_version_hands_every_start_to_the_active_version() {
    let held = || standing("0.1.0-beta.2", &[OWN_VERSION], None);
    for own in [root().join("versions").join(OWN_VERSION), outside()] {
        for installs in [false, true] {
            assert_eq!(
                decide_installing(EnvironmentKind::Release, &own, installs, held()),
                Decision::Store(store_client("0.1.0-beta.2")),
                "{} {installs}",
                own.display()
            );
        }
    }
}

/// A store a person moved down keeps its version against a Client not above the version it left,
/// and a Client above that version installs as into any lower store.
#[test]
fn a_downgrade_holds_against_versions_up_to_the_one_it_left() {
    for left in [OWN_VERSION, "0.1.0-beta.4"] {
        let kept = || standing("0.1.0-beta.2", &[], Some(left));
        for (own, installs) in [
            (outside(), true),
            (outside(), false),
            (root().join("versions").join(OWN_VERSION), false),
        ] {
            assert_eq!(
                decide_installing(EnvironmentKind::Release, &own, installs, kept()),
                Decision::Store(store_client("0.1.0-beta.2")),
                "{left} {}",
                own.display()
            );
        }
    }
    assert_eq!(
        decide_installing(
            EnvironmentKind::Release,
            &outside(),
            true,
            standing("0.1.0-beta.1", &[], Some("0.1.0-beta.2"))
        ),
        Decision::Install { no_path: true }
    );
}

/// A Client whose folder disappears never keeps a start for a lower store: the active version
/// starts the Session instead.
#[test]
fn a_disappearing_client_starts_the_active_version_of_a_lower_store() {
    assert_eq!(
        decide_as(
            EnvironmentKind::Release,
            &outside(),
            false,
            true,
            active("0.1.0-beta.2")
        ),
        Decision::Store(store_client("0.1.0-beta.2"))
    );
}

//! Whether something holds an incompatible hub, which this client cannot use and so cannot ask.
//! A hub older than this client is held while a sign-in question `ssh` asked waits there for its
//! answer, and while it carries the remote nodes of a local Session of a version older than this
//! client: a hub of this version reads each remote helper of the older version as `needs-update`,
//! and a helper of this version starts no Worker of the older one, so that Session's remote
//! terminals would stay unreachable until it updates, and its update replaces the hub instead.
//! Its `query` reports both; a hub of an earlier release that cannot report the question has none
//! open, and one that cannot name the Sessions it carries nodes for is held by any live Session
//! whose Server answers `query` with an older version, or does not answer, or a Session read that
//! cannot finish. A client that is its Session's Server skips that Session, which it has just
//! become, so a successor replaces the hub its predecessor used; every other client counts its
//! own Session like any other. No client process holds an older hub: a client of the older
//! version re-attaches to the newer hub. For any other hub no record shows
//! such a client the hub's `presence` attachments, so the check errs toward holding: a live
//! Session holds it, and so does a Session read that cannot finish; among the processes, a holder
//! is a live client that could be attached to that hub, and a process that cannot be classified
//! counts as one. `apps/orchbee/docs/machines.md#incompatible-hubs` owns the rule.

use super::{
    control::{self, NodeSession},
    sessions::{self, SessionRead},
};
use orchbee_local_runtime::{PRODUCT_VERSION, SessionScope, compare_product_versions};
use std::{path::Path, time::Instant};

#[cfg(unix)]
#[path = "holders/unix.rs"]
mod platform;
#[cfg(windows)]
#[path = "holders/windows.rs"]
mod platform;
/// The probes are release-store paths of Windows.
#[cfg(all(test, windows))]
mod tests;

use platform::scan;

/// The most parent links the walk from this process follows, so a cycle of reused ids ends.
#[cfg(any(windows, target_os = "macos", target_os = "linux"))]
const ANCESTORS: usize = 64;

/// The incompatible hub the check is about, as its version and its `query` found it.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Hub<'a> {
    /// Older than this client, which is the Server of the local Session `server_of` when it names
    /// one: whether a sign-in question waits for its answer there, and the Sessions it carries
    /// remote nodes for, `None` when it cannot say.
    Older {
        server_of: Option<&'a str>,
        login_question: bool,
        node_sessions: Option<&'a [NodeSession]>,
    },
    /// Of this version's other build or of a later version, with its process id.
    NotOlder(u32),
}

/// What holds an incompatible hub.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) enum Holder {
    /// A sign-in question waits for its answer in a hub older than this client.
    LoginQuestion,
    /// A hub older than this client carries the remote nodes of a local Session of an older
    /// version, or cannot say and a live Session's Server is older or does not answer: the first
    /// Session of an older version the check finds, `None` where it names none.
    Session(Option<Carrier>),
    /// A live Session or a client of the hub's version may use a hub that is not older, or that
    /// cannot be told.
    Client,
}

/// A local Session that keeps an older hub: its name and the version its Server runs.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) struct Carrier {
    pub(super) session: String,
    pub(super) version: String,
}

/// What holds `hub`, if anything.
pub(super) fn held(hub: Hub<'_>, deadline: Instant) -> Option<Holder> {
    let base = || sessions::runtime_base(|name| std::env::var_os(name));
    decide(
        hub,
        |server_of| {
            let endpoints = sessions::live_sessions(&base()?, server_of, deadline)?;
            Some(
                endpoints
                    .into_iter()
                    .map(|(session, endpoint)| {
                        (session, control::server_version(&endpoint, deadline))
                    })
                    .collect(),
            )
        },
        |process_id| {
            let sessions = base().map_or(SessionRead::Unknown, |base| {
                sessions::read_sessions(&base, deadline)
            });
            (sessions, scan(process_id))
        },
    )
}

/// The decision over `hub`. An older hub is held by its sign-in question, then by the Sessions it
/// carries remote nodes for, or, when it cannot say, by the name and version of each live Session
/// but `server_of` that `others` reads, `None` for a Session read that cannot finish and for a
/// Server that does not answer. A Session that holds it is named only with the older version it
/// was found to run. Any other hub is held by what `read` finds for its process: the Sessions and
/// the processes the check measures, `None` standing for processes that could not be listed.
pub(super) fn decide<'a>(
    hub: Hub<'a>,
    others: impl FnOnce(Option<&'a str>) -> Option<Vec<(String, Option<String>)>>,
    read: impl FnOnce(u32) -> (SessionRead, Option<Scan>),
) -> Option<Holder> {
    let older = |version: &str| compare_product_versions(version, PRODUCT_VERSION).is_lt();
    // A name the hub reports that no Session folder could have names none.
    let carrier = |session: &str, version: &str| {
        SessionScope::parse(session).is_ok().then(|| Carrier {
            session: session.to_owned(),
            version: version.to_owned(),
        })
    };
    match hub {
        Hub::Older {
            login_question: true,
            ..
        } => Some(Holder::LoginQuestion),
        Hub::Older {
            server_of,
            node_sessions: Some(node_sessions),
            ..
        } => node_sessions
            .iter()
            .find(|node| Some(node.session.as_str()) != server_of && older(&node.version))
            .map(|node| Holder::Session(carrier(&node.session, &node.version))),
        Hub::Older {
            server_of,
            node_sessions: None,
            ..
        } => match others(server_of) {
            None => Some(Holder::Session(None)),
            Some(sessions) => sessions
                .iter()
                .any(|(_, version)| version.as_deref().is_none_or(older))
                .then(|| {
                    Holder::Session(sessions.iter().find_map(|(session, version)| {
                        version
                            .as_deref()
                            .filter(|version| older(version))
                            .and_then(|version| carrier(session, version))
                    }))
                }),
        },
        Hub::NotOlder(process_id) => {
            let (sessions, scan) = read(process_id);
            clients(sessions, scan.as_ref()).then_some(Holder::Client)
        }
    }
}

/// The processes the check measures, against the hub and this process.
#[derive(Debug)]
pub(super) struct Scan {
    /// The hub's process id.
    pub(super) hub: u32,
    /// The hub's program path.
    pub(super) hub_image: String,
    /// This process's id.
    pub(super) caller: u32,
    /// This process's program path; `None` when it cannot be read.
    pub(super) caller_image: Option<String>,
    /// This process's parent, its parent, and so on, each started before its child.
    pub(super) ancestors: Vec<u32>,
    /// Every process whose program file name is the hub's, with its program path, `None` when it
    /// cannot be read.
    pub(super) named: Vec<(u32, Option<String>)>,
}

/// Whether a hub that is not older than this client is held: unless the Session read found no live
/// Session, and no process named like the hub's program may be a client attached to it. `None`
/// stands for processes that could not be listed.
pub(super) fn clients(sessions: SessionRead, scan: Option<&Scan>) -> bool {
    if sessions != SessionRead::NoneLive {
        return true;
    }
    let Some(scan) = scan else {
        return true;
    };
    scan.named
        .iter()
        .any(|(process_id, image)| may_hold(scan, *process_id, image.as_deref()))
}

/// Whether one process named like the hub's program may be a client attached to it. The hub and
/// this process are not; nor is this process's ancestor, which started it, nor a launcher, which
/// only waits for the client it started, nor a run of this process's own program, which is this
/// version and so cannot attach to a hub this version finds incompatible. Any other run, and one
/// whose program cannot be read, may be.
fn may_hold(scan: &Scan, process_id: u32, image: Option<&str>) -> bool {
    if process_id == scan.hub || process_id == scan.caller || scan.ancestors.contains(&process_id) {
        return false;
    }
    let Some(image) = image else {
        return true;
    };
    let caller = scan.caller_image.as_deref();
    let same = |other: &str| image.eq_ignore_ascii_case(other);
    let own_program = caller.is_some_and(same);
    let launcher = [Some(scan.hub_image.as_str()), caller]
        .into_iter()
        .flatten()
        .filter_map(launcher)
        .any(|launcher| same(&launcher));
    !(own_program || launcher)
}

/// The launcher of the release store a Client program `<store>\versions\<version>\<name>` belongs
/// to, `<store>\bin\<name>`, as the store layout in `apps/orchbee/docs/windows-cli-configuration.md`
/// places it; `None` for a program outside such a store.
fn launcher(image: &str) -> Option<String> {
    let image = Path::new(image);
    let name = image.file_name()?;
    let versions = image.parent()?.parent()?;
    if !versions
        .file_name()?
        .to_str()?
        .eq_ignore_ascii_case("versions")
    {
        return None;
    }
    versions
        .parent()?
        .join("bin")
        .join(name)
        .into_os_string()
        .into_string()
        .ok()
}

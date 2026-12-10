//! Whether a local Session of the hub's data root lives, read by the hub for its lifetime and by a
//! client before it replaces an incompatible hub. The read opens no Session record and nothing a
//! starting, stopping or deleting Session writes or replaces: it takes the Session names from the
//! folder names in the runtime base, then probes each folder's existing activation lock and, under
//! it, the lifetime lock, so that it never takes a free lifetime lock at the instant a Server takes
//! it. A read that cannot finish says so, and each caller decides what that means: the hub finds no
//! live Session, and the replacement check counts the hub held. The hub counts a live Session only
//! while its Server, asked through `query`, is not newer than the hub, so a hub an update left
//! behind learns that every live Session moved past it; a Server that does not answer counts. The
//! replacement check of an older hub that cannot name the Sessions it carries nodes for reads the
//! Sessions other than the client's own.

use super::control;
use orchbee_local_runtime::{
    ModeCheckedLocalSessionRendezvous, PRODUCT_VERSION, SessionHolderObservation,
    SessionLifetimeObservation, SessionScope, compare_product_versions,
};
use std::{
    ffi::OsString,
    path::{Path, PathBuf},
    time::Instant,
};

/// The most Session folders one read probes, as many Sessions as the catalog admits; a base that
/// holds more cannot be read.
const SESSIONS: usize = 256;

/// What one read of the Sessions found.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum SessionRead {
    /// A Session lives.
    Live,
    /// No Session lives; a base that does not exist yet holds none.
    NoneLive,
    /// The read could not tell: the base could not be listed, it holds more than 256 Session
    /// folders, a probe failed with no live Session found, or the deadline passed.
    Unknown,
}

/// What one read found of the Sessions that hold the hub of this build.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Holding {
    /// A live Session holds the hub: its Server is not newer than this build, did not answer, or
    /// was left unasked.
    Held,
    /// The read covered every Session, at least one lives, and each live Session's Server answered
    /// a version newer than this build's: an update left the hub behind.
    MovedPast,
    /// No Session lives, or the read could not tell.
    Unheld,
}

/// The runtime base Sessions run in under `environment`: `ORCHBEE_RUNTIME_BASE` when it applies to
/// this build, otherwise the data root's default. The hub keeps that variable under the same rule,
/// so a client and the hub it starts read the same base.
pub fn runtime_base(environment: impl Fn(&str) -> Option<OsString>) -> Option<PathBuf> {
    let routed = orchbee_local_runtime::session_route_environment(|name| environment(name));
    routed("ORCHBEE_RUNTIME_BASE")
        .map(PathBuf::from)
        .or_else(|| orchbee_local_runtime::default_runtime_base(|name| environment(name)))
}

/// Reads whether any Session in `base` lives, within `deadline`.
pub(crate) fn read_sessions(base: &Path, deadline: Instant) -> SessionRead {
    probe(base, None, deadline, |_, _| true)
}

/// Reads whether a Session in `base` holds the hub of this build, within `deadline`: `Held` when a
/// Session lives whose Server is not newer than this build. Each live Session's Server is asked its
/// version through `query` on its client endpoint, within two seconds and `deadline`, until one
/// holds the hub; a Server that does not answer holds it, and so does one the deadline leaves
/// unasked. Only a Session whose Server moved past this build's version does not, and `MovedPast`
/// says that every live Session did.
pub fn read_holding_sessions(base: &Path, deadline: Instant) -> Holding {
    holding(base, deadline, |endpoint| {
        control::server_version(endpoint, deadline)
            .is_none_or(|version| compare_product_versions(&version, PRODUCT_VERSION).is_le())
    })
}

/// The holding read, with `holds` telling whether the Server behind a live Session's client
/// endpoint holds the hub.
fn holding(base: &Path, deadline: Instant, holds: impl Fn(&Path) -> bool) -> Holding {
    let mut endpoints = Vec::new();
    let read = probe(base, None, deadline, |_, session| {
        endpoints.push(session.client_socket_path().to_owned());
        false
    });
    if endpoints.iter().any(|endpoint| holds(endpoint)) {
        Holding::Held
    } else if read == SessionRead::Live {
        // The probe read every Session and found one live, and no live one holds the hub.
        Holding::MovedPast
    } else {
        Holding::Unheld
    }
}

/// The name and client endpoint of each Session in `base` but `skip` that lives, within
/// `deadline`; `None` when the read could not tell.
pub(crate) fn live_sessions(
    base: &Path,
    skip: Option<&str>,
    deadline: Instant,
) -> Option<Vec<(String, PathBuf)>> {
    let mut endpoints = Vec::new();
    let read = probe(base, skip, deadline, |name, session| {
        endpoints.push((name.to_owned(), session.client_socket_path().to_owned()));
        false
    });
    (read != SessionRead::Unknown).then_some(endpoints)
}

/// Probes each Session in `base` but `skip`, handing each live one to `live` with its name, which
/// says whether the read may stop there.
fn probe(
    base: &Path,
    skip: Option<&str>,
    deadline: Instant,
    mut live: impl FnMut(&str, &ModeCheckedLocalSessionRendezvous) -> bool,
) -> SessionRead {
    let names = match folder_names(base, deadline) {
        Listing::Absent => return SessionRead::NoneLive,
        Listing::Unreadable => return SessionRead::Unknown,
        Listing::Names(names) => names,
    };
    let (mut unknown, mut found) = (false, false);
    for name in names.iter().filter(|name| Some(name.as_str()) != skip) {
        if Instant::now() >= deadline {
            return SessionRead::Unknown;
        }
        // The probe pins the folder only while it lives; a folder that is gone, not private, or
        // not a directory holds no Server.
        let Ok(session) =
            ModeCheckedLocalSessionRendezvous::from_runtime_directory(&base.join(name))
        else {
            continue;
        };
        match session.observe_session_holder() {
            Ok(
                SessionHolderObservation::ActivationHeld
                | SessionHolderObservation::Lifetime(SessionLifetimeObservation::Held),
            ) => {
                found = true;
                if live(name, &session) {
                    return SessionRead::Live;
                }
            }
            Ok(_) => {}
            Err(_) => unknown = true,
        }
    }
    if unknown {
        SessionRead::Unknown
    } else if found {
        SessionRead::Live
    } else {
        SessionRead::NoneLive
    }
}

/// What listing the runtime base found.
enum Listing {
    /// The base does not exist yet.
    Absent,
    /// The base could not be listed, the listing reached its deadline, or it holds more than
    /// [`SESSIONS`] Session folders.
    Unreadable,
    /// The names of its folders that spell a Session name, read whole before any folder is opened.
    Names(Vec<String>),
}

fn folder_names(base: &Path, deadline: Instant) -> Listing {
    let entries = match std::fs::read_dir(base) {
        Ok(entries) => entries,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Listing::Absent,
        Err(_) => return Listing::Unreadable,
    };
    let mut names = Vec::new();
    for entry in entries {
        if Instant::now() >= deadline {
            return Listing::Unreadable;
        }
        let Ok(entry) = entry else {
            return Listing::Unreadable;
        };
        if !entry.file_type().is_ok_and(|kind| kind.is_dir()) {
            continue;
        }
        let Some(name) = entry
            .file_name()
            .to_str()
            .filter(|name| SessionScope::parse(name).is_ok())
            .map(str::to_owned)
        else {
            continue;
        };
        if names.len() == SESSIONS {
            return Listing::Unreadable;
        }
        names.push(name);
    }
    Listing::Names(names)
}

#[cfg(test)]
mod tests;

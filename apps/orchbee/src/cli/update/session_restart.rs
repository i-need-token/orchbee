//! The restart each running Session of this environment needs after an update, read by one
//! `query` per Session against the store's active release. Best effort: a Session that does not
//! answer in time, or a catalog that cannot be read, is left out and fails nothing.
use super::restart_tier::{self, Restart, Tier};
use crate::{cli_text::CliText, localization::Locale};
use orchbee_connection_handshake::{ProcessRole, QueryResult};
use orchbee_local_runtime::{
    ModeCheckedLocalSessionRendezvous as Rendezvous, PRODUCT_VERSION, SessionCatalog,
    compare_product_versions,
};
use serde_json::{Value, json};
use std::{
    cmp::Ordering,
    time::{Duration, Instant},
};

/// How long the reading of every Session may take together.
const BUDGET: Duration = Duration::from_secs(5);

pub(super) struct SessionRestart {
    name: String,
    restart: Restart,
    /// Whether the Session's Server moves it onto the active release by itself.
    moves: bool,
    /// Whether a `server restart` typed where this command runs would be refused: its Server does
    /// not run a person's restart itself, so the command would, from a Job that keeps its new
    /// Server.
    outside: bool,
}

impl SessionRestart {
    pub(super) fn json(&self) -> Value {
        json!({"name": self.name, "restart": self.restart.json()})
    }

    /// One line for a Session that needs a restart: that its Server moves it by itself, or how to
    /// start the restart.
    pub(super) fn line(&self, locale: Locale) -> Option<String> {
        (self.restart.tier != Tier::None).then(|| {
            CliText::new(locale).cli_update_session_restart(
                &self.name,
                self.restart.tier == Tier::Required,
                self.moves,
                self.outside,
            )
        })
    }
}

/// Every running Session of this environment that answers within [`BUDGET`], with its restart.
pub(super) fn observe(wake: Option<orchbee_local_ipc::LocalIo<'_>>) -> Vec<SessionRestart> {
    let deadline = Instant::now() + BUDGET;
    let Ok((base, _)) = crate::local_activation::runtime_location() else {
        return Vec::new();
    };
    if crate::local_activation::runtime_base_unstarted().unwrap_or(true) {
        return Vec::new();
    }
    let Ok(root) = orchbee_local_runtime::DataRoot::resolve(|name| std::env::var_os(name)) else {
        return Vec::new();
    };
    let Ok(entries) = SessionCatalog::list(&base, &root, deadline) else {
        return Vec::new();
    };
    let kept = in_kept_job();
    entries
        .into_iter()
        .filter(|entry| !entry.deleting && !entry.unreadable && !entry.conflicted)
        .filter_map(|entry| {
            let session = Rendezvous::from_runtime_directory(&entry.runtime).ok()?;
            let result =
                super::super::server_query::read(session.client_socket_path(), deadline, wake)
                    .ok()?;
            let restart = restart_tier::active(&result)?;
            Some(SessionRestart {
                name: entry.name.as_str().to_owned(),
                moves: moves_itself(&result, &restart),
                outside: kept && !super::super::server_query::relays(&result),
                restart,
            })
        })
        .collect()
}

/// Whether this command runs in a Job that keeps its processes, so that a `server restart` typed
/// here and run by itself would be refused: an Orchbee terminal on Windows.
fn in_kept_job() -> bool {
    cfg!(windows) && std::env::var_os("ORCHBEE_TERMINAL_ID").is_some_and(|id| !id.is_empty())
}

/// Whether the Server the answer `result` names moves its Session onto the active release by
/// itself: a Server of this build or a newer one follows its store as this build's does, and that
/// move refuses where a Terminal Host needs replacing. A Server of an older build may predate that
/// move, so it is left to a restart.
fn moves_itself(result: &QueryResult, restart: &Restart) -> bool {
    let current = result.processes().iter().any(|entry| {
        entry.role == ProcessRole::Server
            && compare_product_versions(entry.product_version.as_str(), PRODUCT_VERSION)
                != Ordering::Less
    });
    current && !restart.hosts.iter().any(|host| host.tier == Tier::Required)
}

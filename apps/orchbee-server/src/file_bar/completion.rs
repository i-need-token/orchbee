//! Agent completions the File Bar passes on, so the serving process refreshes the Git state of a
//! Workspace whose Agent finished a turn at once, and of each of its terminals a Client's File Bar
//! follows. Each completion reaches the process once, and only a process that serves and heard of
//! the scope; one that finishes while no process serves goes nowhere, since a process reads every
//! repository afresh when it starts.

use super::{Owners, link::Link};
use orchbee_files_protocol::{LinkMessage, WorkspaceId};
use orchbee_server::SessionEventJournal;

/// Tells `link`, when a process serves, of each Agent completion `journal` recorded after
/// position `after`, for each open scope the link heard of that `owners` gives the completion's
/// Workspace, and returns the position to read after next.
pub(super) fn settle(
    journal: &SessionEventJournal,
    link: Option<&Link>,
    after: u64,
    owners: &Owners,
) -> u64 {
    let (latest, workspaces) = journal.agent_completions(after);
    if let Some(link) = link
        && !workspaces.is_empty()
    {
        let scopes = link.scopes();
        let held = scopes.workspaces();
        let owned = owners(&held);
        for workspace in workspaces {
            let Ok(workspace) = WorkspaceId::parse(workspace.as_str()) else {
                continue;
            };
            for (scope, owner) in held.iter().zip(&owned) {
                if *owner == Some(workspace) {
                    link.send(&LinkMessage::AgentSettled { workspace: *scope });
                }
            }
        }
    }
    latest
}

#[cfg(test)]
mod tests;

//! Client-owned last displayed position; canonical membership remains authoritative.

// module-layer: state

use crate::workbench_projection::{
    ClientContextLocation, ClientContextTabs, ClientMemberTarget, ClientProjectionError,
    preferred_workspace_location, project_native_context_tabs,
};
use orchbee_workbench_protocol::Snapshot;

#[derive(Clone, Debug, Eq, PartialEq, serde::Serialize, serde::Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Position {
    pub location: ClientContextLocation,
    #[serde(deserialize_with = "serde::Deserialize::deserialize")]
    pub member: Option<ClientMemberTarget>,
}

/// Startup advice and the resolver's result retained until the initial view settles.
pub struct Startup {
    /// The first record this Session's stores cannot use, shown once the initial view settles.
    pub record: Option<(
        crate::versioned_records::VersionedRecord,
        crate::versioned_records::RecordProblem,
    )>,
    pub fallback: std::sync::Arc<std::sync::atomic::AtomicBool>,
    pub failed: bool,
    /// The saved record could not be read; startup proceeded as if none was saved.
    pub unreadable: bool,
    pub saved: Option<Position>,
}

/// Where a Client starts at `position`: its location while the Session holds it, which for a
/// reconnect is any Area of Tabs it showed while its Workspace still holds that Area, docked or
/// floating, else that Workspace's first Area, else the first Workspace; and its member there
/// while it remains, else the first Tab's first terminal. The flag tells whether the start differs
/// from `position`.
pub fn resolve(
    snapshot: &Snapshot,
    position: &Position,
) -> Result<(ClientContextTabs, Option<ClientMemberTarget>, bool), ClientProjectionError> {
    let mut locations = Vec::new();
    for (_, workspace) in snapshot
        .navigation
        .ordered_workspaces()
        .map_err(|_| ClientProjectionError)?
    {
        locations.push(ClientContextLocation::Workspace {
            workspace_id: workspace.workspace_id.clone(),
            terminal_context_id: workspace.terminal_context_id.clone(),
        });
    }
    let workspace = match &position.location {
        ClientContextLocation::Workspace { workspace_id, .. } => {
            snapshot.navigation.workspace(workspace_id)
        }
        ClientContextLocation::NoWorkspace => None,
    };
    let held = workspace
        .zip(position.location.terminal_context_id())
        .is_some_and(|(workspace, area)| workspace.holds_terminal_context(area));
    let location_exists = locations.contains(&position.location) || held;
    let fallback_location = match workspace {
        Some(workspace) => ClientContextLocation::Workspace {
            workspace_id: workspace.workspace_id.clone(),
            terminal_context_id: workspace.terminal_context_id.clone(),
        },
        None => preferred_workspace_location(snapshot)?,
    };
    let location = if location_exists {
        &position.location
    } else {
        &fallback_location
    };
    let cache = project_native_context_tabs(snapshot, location)?;
    if location_exists
        && position
            .member
            .as_ref()
            .is_some_and(|member| member_exists(&cache, member))
    {
        return Ok((cache, position.member.clone(), false));
    }
    let first = cache.tabs().first().and_then(|tab| {
        let panel = tab.panel(0)?;
        Some(ClientMemberTarget {
            tab: tab.tab_id().clone(),
            panel: panel.panel_id().clone(),
            presentation: panel.first_primary()?.presentation_id().clone(),
        })
    });
    let fallback = !location_exists || position.member != first;
    Ok((cache, first, fallback))
}

fn member_exists(cache: &ClientContextTabs, member: &ClientMemberTarget) -> bool {
    cache
        .tabs()
        .iter()
        .find(|tab| tab.tab_id() == &member.tab)
        .is_some_and(|tab| {
            (0..tab.panel_count())
                .filter_map(|index| tab.panel(index))
                .find(|panel| panel.panel_id() == &member.panel)
                .is_some_and(|panel| {
                    panel
                        .presentations()
                        .any(|p| p.presentation_id() == &member.presentation)
                })
        })
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Draw {
    pub position: Position,
    pub(crate) focus: Option<crate::workbench_state::PaneRef>,
}

#[derive(serde::Serialize, serde::Deserialize)]
pub enum Schema {
    #[serde(rename = "orchbee.tui.position")]
    Position,
}

#[derive(serde::Serialize, serde::Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Record<P> {
    pub schema: Schema,
    pub version: u32,
    /// Fields a later release added, kept unread and written back unchanged.
    #[serde(default, skip_serializing_if = "serde_json::Map::is_empty")]
    pub extensions: serde_json::Map<String, serde_json::Value>,
    pub position: P,
}

pub const MAXIMUM_BYTES: usize = 4096;

pub fn decode_record(bytes: &[u8]) -> std::io::Result<Record<Position>> {
    if bytes.len() > MAXIMUM_BYTES {
        return Err(std::io::ErrorKind::FileTooLarge.into());
    }
    let record: Record<Position> =
        serde_json::from_slice(bytes).map_err(|_| std::io::ErrorKind::InvalidData)?;
    if record.version != 1 {
        return Err(std::io::ErrorKind::InvalidData.into());
    }
    Ok(record)
}

pub fn decode(bytes: &[u8]) -> std::io::Result<Position> {
    decode_record(bytes).map(|record| record.position)
}

#[cfg(any(test, feature = "test-support"))]
pub mod test_support;
#[cfg(test)]
mod tests;

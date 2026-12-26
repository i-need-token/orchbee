//! The Session's record of the icons chosen for its Projects and Workspaces, as the Session
//! folder's `navigation-icons.json` holds it: `version` 1, every choice in the shape the Workbench
//! protocol carries it, and `extensions`, the members a later release added, which this build
//! writes back unread. The store's holder is its only writer.
//!
//! A record of a later version is left as it is, so the release that wrote it finds its choices
//! again; anything else this build cannot read counts as no record and is replaced by the next
//! change. Reading checks the record's shape only: the Workbench authority takes each choice as
//! far as it keeps such a choice now.

use orchbee_local_runtime::MAXIMUM_NAVIGATION_ICON_RECORD_BYTES;
use orchbee_workbench_protocol::{
    ProjectNavigationIcon, WorkbenchNavigationIcons, WorkspaceNavigationIcon,
};
use serde::{Deserialize, Serialize};

const VERSION: u32 = 1;

type Extensions = serde_json::Map<String, serde_json::Value>;

/// What a record of this build's version keeps.
#[derive(Debug, PartialEq)]
pub(crate) struct NavigationIconRecord {
    pub(crate) extensions: Extensions,
    pub(crate) projects: Vec<ProjectNavigationIcon>,
    pub(crate) workspaces: Vec<WorkspaceNavigationIcon>,
}

/// What reading a record found.
#[derive(Debug, PartialEq)]
pub(crate) enum Read {
    Kept(NavigationIconRecord),
    /// A later release wrote it; this build neither uses nor replaces it.
    Newer,
    /// Not a record this build reads: it counts as none.
    Unusable,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Written<'a> {
    version: u32,
    #[serde(skip_serializing_if = "serde_json::Map::is_empty")]
    extensions: &'a Extensions,
    projects: &'a [ProjectNavigationIcon],
    workspaces: &'a [WorkspaceNavigationIcon],
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Stored {
    version: u32,
    #[serde(default)]
    extensions: Extensions,
    projects: Vec<ProjectNavigationIcon>,
    workspaces: Vec<WorkspaceNavigationIcon>,
}

/// The record of `icons` with `extensions` written back; `None` past the record's bound.
pub(crate) fn encode(icons: &WorkbenchNavigationIcons, extensions: &Extensions) -> Option<Vec<u8>> {
    let bytes = serde_json::to_vec(&Written {
        version: VERSION,
        extensions,
        projects: &icons.projects,
        workspaces: &icons.workspaces,
    })
    .ok()?;
    (bytes.len() <= MAXIMUM_NAVIGATION_ICON_RECORD_BYTES).then_some(bytes)
}

pub(crate) fn decode(bytes: &[u8]) -> Read {
    // Every other member belongs to the version that wrote the record.
    #[derive(Deserialize)]
    struct Header {
        version: u32,
    }
    if bytes.len() > MAXIMUM_NAVIGATION_ICON_RECORD_BYTES {
        return Read::Unusable;
    }
    match serde_json::from_slice::<Header>(bytes) {
        Ok(header) if header.version > VERSION => Read::Newer,
        Ok(_) => match serde_json::from_slice::<Stored>(bytes) {
            Ok(stored) if stored.version == VERSION => Read::Kept(NavigationIconRecord {
                extensions: stored.extensions,
                projects: stored.projects,
                workspaces: stored.workspaces,
            }),
            _ => Read::Unusable,
        },
        Err(_) => Read::Unusable,
    }
}

#[cfg(test)]
mod tests;

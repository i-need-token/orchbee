//! Defines the page of ports and processes as a Panel content: which of its two categories it
//! shows. What it lists is read live and never lives here.

use serde::{Deserialize, Serialize};

use crate::identity::WorkbenchContentId;

/// The page that lists the services the Session's terminals serve and the processes they run.
/// Opening it in a Workspace that has one shows that one; a layout or a move may still bring
/// another.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ProcessesContent {
    pub content_id: WorkbenchContentId,
    /// The category it shows, in every window.
    pub view: ProcessesView,
}

/// A category of the page of ports and processes.
#[derive(Clone, Copy, Debug, Default, Eq, Ord, PartialEq, PartialOrd, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum ProcessesView {
    /// The services that listen on a port.
    #[default]
    Ports,
    /// The processes of each terminal.
    Processes,
}

//! Defines the usage page as a Panel content. What it shows is read live and never lives here.

use serde::{Deserialize, Serialize};

use crate::identity::WorkbenchContentId;

/// The page that adds up what the Agents on every machine used. Opening it in a Workspace that has
/// one shows that one; a layout or a move may still bring another.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct UsageContent {
    pub content_id: WorkbenchContentId,
}

//! Where the programs in terminals run, as the Server's own samples say: a list of Agents names each
//! one's folder without asking the machine it runs on.
use super::nullable;
use crate::{TerminalPresentationId, WorkbenchDirectoryPath};
use serde::{Deserialize, Serialize};

/// The folder of a requested Presentation's terminal, on that terminal's machine; null while the
/// Server knows none.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PresentationDirectoryRow {
    pub presentation_id: TerminalPresentationId,
    #[serde(deserialize_with = "nullable")]
    pub directory: Option<WorkbenchDirectoryPath>,
}

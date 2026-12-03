//! An admitted Client asks the Session to release one of its saved machines before the Client
//! removes it: the Server ends every terminal of the Session that the machine's remote node runs
//! while that node serves, records each Presentation that ran there or would start there again as
//! stopped by the removal, and never reaches that node again. A node that does not serve keeps
//! those terminals running until the machine's person reclaims them there or the machine
//! restarts. A Client sends it only to a Session whose handshake answer lists `machine-release`.
use crate::{ProtocolVersion, WorkbenchMachineId, WorkbenchRequestId};
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WorkbenchMachineReleaseRequest {
    pub protocol_version: ProtocolVersion,
    pub request_id: WorkbenchRequestId,
    /// The saved machine the Client removes next.
    pub machine: WorkbenchMachineId,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum MachineReleaseOutcome {
    /// The Session released the machine: `terminals` of its terminals ran there, and `ended` says
    /// whether none of them runs there any more, because the node ended them or none ran. Those of
    /// a node that did not serve, or that did not end them all, keep running there.
    Released { terminals: u32, ended: bool },
    /// This Server runs no remote nodes; nothing changed.
    Unavailable {},
    /// This Client connection carries no authority to release a machine.
    Denied {},
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WorkbenchMachineReleaseResult {
    pub protocol_version: ProtocolVersion,
    pub request_id: WorkbenchRequestId,
    pub outcome: MachineReleaseOutcome,
}

impl WorkbenchMachineReleaseResult {
    /// Whether this result correlates with `request`.
    #[must_use]
    pub fn answers(&self, request: &WorkbenchMachineReleaseRequest) -> bool {
        self.protocol_version == request.protocol_version && self.request_id == request.request_id
    }
}

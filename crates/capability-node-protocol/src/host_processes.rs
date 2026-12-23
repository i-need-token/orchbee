//! One exchange with the process table of a Terminal Host the Worker serves: a page of what its
//! terminals' programs are and which ports they listen on, or the end of some of those processes.
//! The Worker carries the Host's own control JSON both ways without reading it; the Server and the
//! Host own its meaning. Every result also names the Hosts the Worker serves, so the Server reads
//! each one while terminals move between them.

use crate::{HostEpoch, OperationId, ProtocolError, WorkerGeneration, WorkerId};

/// The most bytes of the Host's control JSON a request or a result carries.
pub const MAXIMUM_HOST_PROCESSES_BYTES: usize = 33 * 1024;
/// The most Hosts one result names.
pub const MAXIMUM_PROCESS_HOSTS: usize = 256;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum HostProcessesOperation {
    /// The Host's `ReadProcesses`.
    Read,
    /// The Host's `EndProcesses`.
    End,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct HostProcessesRequest {
    pub request_id: OperationId,
    pub worker_id: WorkerId,
    pub worker_generation: WorkerGeneration,
    /// The Host to ask, or the one that takes new terminals.
    pub host_epoch: Option<HostEpoch>,
    pub operation: HostProcessesOperation,
    /// The operation's control JSON.
    pub payload: Vec<u8>,
}

/// A Host the Worker serves, and whether it reads process tables.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct ProcessHost {
    pub epoch: HostEpoch,
    pub reads: bool,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum HostProcessesOutcome {
    /// The Host's successful answer, as it wrote it.
    Answered {
        host_epoch: HostEpoch,
        payload: Vec<u8>,
    },
    /// The Worker serves no such Host, which a move or its end explains.
    NoHost,
    /// The Host reads no process tables: an older release.
    Unsupported,
    /// The Host holds no terminal an end names.
    Missing,
    /// The Host refused the request or did not answer it in time.
    Failed,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct HostProcessesResult {
    pub request_id: OperationId,
    pub worker_id: WorkerId,
    pub worker_generation: WorkerGeneration,
    pub hosts: Vec<ProcessHost>,
    pub outcome: HostProcessesOutcome,
}

impl HostProcessesRequest {
    pub(crate) fn validate(&self) -> Result<(), ProtocolError> {
        bounded(&self.payload)
    }
}

impl HostProcessesResult {
    pub(crate) fn validate(&self) -> Result<(), ProtocolError> {
        if self.hosts.len() > MAXIMUM_PROCESS_HOSTS {
            return Err(ProtocolError::InvalidPayload);
        }
        match &self.outcome {
            HostProcessesOutcome::Answered { payload, .. } => bounded(payload),
            HostProcessesOutcome::NoHost
            | HostProcessesOutcome::Unsupported
            | HostProcessesOutcome::Missing
            | HostProcessesOutcome::Failed => Ok(()),
        }
    }
}

const fn bounded(payload: &[u8]) -> Result<(), ProtocolError> {
    if payload.is_empty() || payload.len() > MAXIMUM_HOST_PROCESSES_BYTES {
        return Err(ProtocolError::InvalidPayload);
    }
    Ok(())
}

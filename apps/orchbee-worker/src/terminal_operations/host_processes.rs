//! Carries the Server's process table exchange to one Host the Worker serves and its answer back,
//! as each wrote it. The Host decides what a terminal's processes are and which one an end may
//! reach; the Worker only finds the Host, and names every Host it serves so the Server reads each
//! one while terminals move between them.

use std::num::NonZeroU64;

use orchbee_capability_node_protocol::{
    HostEpoch, HostProcessesOperation, HostProcessesOutcome, HostProcessesRequest,
    HostProcessesResult, ProcessHost,
};
use orchbee_local_worker_protocol::WorkerId;
use orchbee_terminal_protocol::{
    CURRENT_PROTOCOL_VERSION, ConnectionControl, CorrelationId, END_PROCESSES_KIND, Envelope,
    MAXIMUM_CONTROL_JSON_BYTES, MessageRole, PayloadEncoding, READ_PROCESSES_KIND,
    decode_connection_control, decode_transport_envelope, encode_transport_envelope,
};

use super::{Error, HostBrokerConnection, Site, UnixStream, host_set::HostSet};
use crate::{
    diagnostic_events::{Anomaly, host_unexpected},
    host_connection::{HostExchange, record_kind},
};

/// Answers `request`, or fails when the exchange lost the Host or the Server.
pub(super) fn execute(
    hosts: &HostSet<'_>,
    server: &UnixStream,
    request: HostProcessesRequest,
    worker: WorkerId,
    generation: NonZeroU64,
) -> Result<HostProcessesResult, Box<dyn Error>> {
    let mut result = none(&request);
    if request.worker_id.as_bytes() != worker.as_bytes()
        || request.worker_generation.get() != generation.get()
    {
        return Ok(result);
    }
    for host in hosts.serving() {
        result.hosts.push(ProcessHost {
            epoch: HostEpoch::from_bytes(*host.host_epoch().as_bytes())?,
            reads: host.terminal_processes(),
        });
    }
    let index = match request.host_epoch {
        Some(epoch) => hosts.serving_epoch(epoch),
        None => Some(hosts.primary_index()),
    };
    let Some(index) = index else {
        return Ok(result);
    };
    let host = hosts.connection(index);
    result.outcome = if host.terminal_processes() {
        relay(host, server, request)?
    } else {
        HostProcessesOutcome::Unsupported
    };
    Ok(result)
}

/// The answer of a Worker that serves no Host the request could reach.
pub(super) fn none(request: &HostProcessesRequest) -> HostProcessesResult {
    HostProcessesResult {
        request_id: request.request_id,
        worker_id: request.worker_id,
        worker_generation: request.worker_generation,
        hosts: Vec::new(),
        outcome: HostProcessesOutcome::NoHost,
    }
}

fn relay(
    host: &HostBrokerConnection,
    server: &UnixStream,
    request: HostProcessesRequest,
) -> Result<HostProcessesOutcome, Box<dyn Error>> {
    let kind = match request.operation {
        HostProcessesOperation::Read => READ_PROCESSES_KIND,
        HostProcessesOperation::End => END_PROCESSES_KIND,
    };
    let correlation = CorrelationId::from_bytes(request.request_id.as_bytes())?;
    let record = encode_transport_envelope(&Envelope {
        correlation_id: Some(correlation),
        host_epoch: Some(host.host_epoch()),
        kind,
        optional_message: false,
        payload: &request.payload,
        payload_encoding: PayloadEncoding::ControlJson,
        protocol: CURRENT_PROTOCOL_VERSION,
        role: MessageRole::Request,
    })?;
    host.pacing.set_site(Site::ProcessRead);
    // With no room left in the request nothing reaches the Host.
    let Ok(mut exchange) = HostExchange::open(host, server) else {
        return Ok(HostProcessesOutcome::Failed);
    };
    exchange.prepare().map_err(|class| exchange.error(class))?;
    let answer = exchange
        .round_trip_bounded(&record, MAXIMUM_CONTROL_JSON_BYTES)
        .map_err(|class| exchange.error(class))?;
    Ok(outcome(host, kind, correlation, &answer))
}

/// What the Host's whole answer means. One that breaks its contract fails only this request: it
/// arrived in step, so the connection serves on.
fn outcome(
    host: &HostBrokerConnection,
    kind: u16,
    correlation: CorrelationId,
    answer: &[u8],
) -> HostProcessesOutcome {
    if let Ok(envelope) = decode_transport_envelope(answer)
        && envelope.role == MessageRole::Response
        && envelope.correlation_id == Some(correlation)
        && envelope.host_epoch == Some(host.host_epoch())
        && envelope.payload_encoding == PayloadEncoding::ControlJson
    {
        if envelope.kind == kind {
            if let Ok(host_epoch) = HostEpoch::from_bytes(*host.host_epoch().as_bytes())
                && envelope.payload.len()
                    <= orchbee_capability_node_protocol::MAXIMUM_HOST_PROCESSES_BYTES
            {
                return HostProcessesOutcome::Answered {
                    host_epoch,
                    payload: envelope.payload.to_vec(),
                };
            }
        } else if let Ok(ConnectionControl::TypedFailure(failure)) =
            decode_connection_control(envelope.kind, envelope.role, envelope.payload)
        {
            return if failure.code == "missing-resource" {
                HostProcessesOutcome::Missing
            } else {
                HostProcessesOutcome::Failed
            };
        }
    }
    host_unexpected(host.pacing.site(), record_kind(answer), Anomaly::Answer);
    HostProcessesOutcome::Failed
}

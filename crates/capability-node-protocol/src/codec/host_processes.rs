//! Carries a process table exchange as kinds 48 and 49. A payload fills the rest of its frame.

use std::num::NonZeroU64;

use super::PayloadReader;
use crate::{
    HostEpoch, HostProcessesOperation, HostProcessesOutcome, HostProcessesRequest,
    HostProcessesResult, MAXIMUM_PROCESS_HOSTS, OperationId, ProcessHost, ProtocolError,
    WorkerGeneration, WorkerId,
};

pub(super) const REQUEST_KIND: u8 = 48;
pub(super) const RESULT_KIND: u8 = 49;

pub(super) fn encode_request(value: &HostProcessesRequest) -> Vec<u8> {
    let mut bytes = vec![REQUEST_KIND];
    encode_identity(
        &mut bytes,
        value.request_id,
        value.worker_id,
        value.worker_generation,
    );
    match value.host_epoch {
        None => bytes.push(0),
        Some(epoch) => {
            bytes.push(1);
            bytes.extend(epoch.as_bytes());
        }
    }
    bytes.push(match value.operation {
        HostProcessesOperation::Read => 0,
        HostProcessesOperation::End => 1,
    });
    bytes.extend(&value.payload);
    bytes
}

pub(super) fn decode_request(payload: &[u8]) -> Result<HostProcessesRequest, ProtocolError> {
    let mut reader = PayloadReader::after_kind(payload, REQUEST_KIND)?;
    let (request_id, worker_id, worker_generation) = decode_identity(&mut reader)?;
    let host_epoch = match reader.read_u8()? {
        0 => None,
        1 => Some(HostEpoch::from_bytes(reader.read_array()?)?),
        _ => return Err(ProtocolError::InvalidPayload),
    };
    let operation = match reader.read_u8()? {
        0 => HostProcessesOperation::Read,
        1 => HostProcessesOperation::End,
        _ => return Err(ProtocolError::InvalidPayload),
    };
    let value = HostProcessesRequest {
        request_id,
        worker_id,
        worker_generation,
        host_epoch,
        operation,
        payload: reader.rest().to_vec(),
    };
    value.validate()?;
    Ok(value)
}

pub(super) fn encode_result(value: &HostProcessesResult) -> Vec<u8> {
    let mut bytes = vec![RESULT_KIND];
    encode_identity(
        &mut bytes,
        value.request_id,
        value.worker_id,
        value.worker_generation,
    );
    // Validation bounds the Hosts to 256.
    bytes.extend((value.hosts.len() as u16).to_be_bytes());
    for host in &value.hosts {
        bytes.extend(host.epoch.as_bytes());
        bytes.push(u8::from(host.reads));
    }
    match &value.outcome {
        HostProcessesOutcome::Answered {
            host_epoch,
            payload,
        } => {
            bytes.push(0);
            bytes.extend(host_epoch.as_bytes());
            bytes.extend(payload);
        }
        HostProcessesOutcome::NoHost => bytes.push(1),
        HostProcessesOutcome::Unsupported => bytes.push(2),
        HostProcessesOutcome::Missing => bytes.push(3),
        HostProcessesOutcome::Failed => bytes.push(4),
    }
    bytes
}

pub(super) fn decode_result(payload: &[u8]) -> Result<HostProcessesResult, ProtocolError> {
    let mut reader = PayloadReader::after_kind(payload, RESULT_KIND)?;
    let (request_id, worker_id, worker_generation) = decode_identity(&mut reader)?;
    let count = usize::from(reader.read_u16()?);
    if count > MAXIMUM_PROCESS_HOSTS {
        return Err(ProtocolError::InvalidPayload);
    }
    let mut hosts = Vec::with_capacity(count);
    for _ in 0..count {
        hosts.push(ProcessHost {
            epoch: HostEpoch::from_bytes(reader.read_array()?)?,
            reads: match reader.read_u8()? {
                0 => false,
                1 => true,
                _ => return Err(ProtocolError::InvalidPayload),
            },
        });
    }
    let outcome = match reader.read_u8()? {
        0 => HostProcessesOutcome::Answered {
            host_epoch: HostEpoch::from_bytes(reader.read_array()?)?,
            payload: reader.rest().to_vec(),
        },
        1 => HostProcessesOutcome::NoHost,
        2 => HostProcessesOutcome::Unsupported,
        3 => HostProcessesOutcome::Missing,
        4 => HostProcessesOutcome::Failed,
        _ => return Err(ProtocolError::InvalidPayload),
    };
    reader.finish()?;
    let value = HostProcessesResult {
        request_id,
        worker_id,
        worker_generation,
        hosts,
        outcome,
    };
    value.validate()?;
    Ok(value)
}

fn encode_identity(
    bytes: &mut Vec<u8>,
    request_id: OperationId,
    worker_id: WorkerId,
    worker_generation: WorkerGeneration,
) {
    bytes.extend(request_id.as_bytes());
    bytes.extend(worker_id.as_bytes());
    bytes.extend(worker_generation.get().to_be_bytes());
}

fn decode_identity(
    reader: &mut PayloadReader<'_>,
) -> Result<(OperationId, WorkerId, WorkerGeneration), ProtocolError> {
    Ok((
        OperationId::from_bytes(reader.read_array()?)?,
        WorkerId::from_bytes(reader.read_array()?)?,
        WorkerGeneration::new(
            NonZeroU64::new(reader.read_u64()?).ok_or(ProtocolError::InvalidPayload)?,
        ),
    ))
}

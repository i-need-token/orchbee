//! Frames bounded Capability Node messages and dispatches their binary payload codecs,
//! preserving exact record boundaries and checked domain construction. It opens no transport
//! and does not validate live Worker generations, leases, or operation authorization.

use std::{
    io::{Read, Write},
    num::{NonZeroU16, NonZeroU64},
};

use crate::{
    error::{ProtocolError, ReadMessageError, WriteMessageError},
    identity::{
        HostCreationId, HostEpoch, HostTerminalId, LeaseId, OperationId, TerminalId, WorkerId,
    },
    terminal_launch::{
        AbsoluteCwd, AuthorizedTerminalLaunch, AuthorizedTerminalStart, HostLaunchAccepted,
        HostLaunchState, HostStartAccepted, HostTerminalIdentity, LeaseExpiresAtUnixMilliseconds,
        StartTransition, TerminalFence, TerminalLaunchCapabilityVersion, TerminalLaunchFailure,
        TerminalLaunchFailureCause, TerminalLaunchMode, TerminalLaunchOutcome,
        TerminalLaunchRejection, TerminalLaunchResult, TerminalOperationAuthorization,
        TerminalOperationLease, TerminalPixelGeometry, TerminalStartFailure, TerminalStartOutcome,
        TerminalStartRejection, TerminalStartResult, WorkerGeneration,
    },
};

mod adopt_host;
mod agent_drain;
mod agent_integration_job;
mod agent_probe_job;
mod control;
mod cwd_validation;
mod file_stage;
mod files_process;
mod graphics_decode;
mod host_processes;
mod host_query;
mod lifecycle;
mod move_turn;
mod plugin_job;
mod request_declined;
mod seeded_launch;
mod send;
mod shutdown;
mod terminal_titles;
mod viewer;
mod worker_handoff;
mod worktree_job;
mod worktree_mutation;
mod worktree_survey;

pub const FRAME_MAGIC: [u8; 4] = *b"OBCN";
const FRAME_HEADER_BYTES: usize = 8;
const IMMEDIATE_LAUNCH_KIND: u8 = 1;
const DEFERRED_LAUNCH_KIND: u8 = 2;
const HOST_ACCEPTED_OUTCOME: u8 = 1;
const REJECTED_OUTCOME: u8 = 2;
const FAILED_OUTCOME: u8 = 3;
const OUTCOME_UNKNOWN: u8 = 4;
const AWAITING_START_STATE: u8 = 1;
const STARTED_STATE: u8 = 2;
const AUTHORIZED_TERMINAL_LAUNCH_KIND: u8 = 1;
const TERMINAL_LAUNCH_RESULT_KIND: u8 = 2;
const AUTHORIZED_TERMINAL_START_KIND: u8 = 3;
const TERMINAL_START_RESULT_KIND: u8 = 4;

pub const PROTOCOL_VERSION: u16 = 1;
pub const MAXIMUM_FRAME_PAYLOAD_BYTES: usize = 40 * 1024;

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum CapabilityNodeMessage {
    AdoptHostRequest(crate::AdoptHostRequest),
    AdoptHostResult(crate::AdoptHostResult),
    WorkerHandoffRequest(crate::WorkerHandoffRequest),
    WorkerHandoffResult(crate::WorkerHandoffResult),
    WorkerHandoffHello(crate::WorkerHandoffPeer),
    WorkerHandoffReady(crate::WorkerHandoffPeer),
    WorkerHandoffOwned(crate::WorkerHandoffPeer),
    TerminalGraphicsDecodeRequest(crate::TerminalGraphicsDecodeRequest),
    TerminalTitlesRequest(crate::TerminalTitlesRequest),
    TerminalTitlesResult(crate::TerminalTitlesResult),
    TerminalTitlesChanged(crate::TerminalTitlesChanged),
    TerminalTitleChangesRequest(crate::TerminalTitleChangesRequest),
    TerminalTitleChangesResult(crate::TerminalTitleChangesResult),
    PluginJobRequest(crate::PluginJobRequest),
    PluginJobResult(crate::PluginJobResult),
    WorktreeMutationRequest(crate::WorktreeMutationRequest),
    WorktreeMutationResult(crate::WorktreeMutationResult),
    WorkerShutdownRequest(crate::WorkerShutdownRequest),
    WorkerShutdownResult(crate::WorkerShutdownResult),
    TerminalMoveTurnRequest(crate::TerminalMoveTurnRequest),
    TerminalMoveTurnResult(crate::TerminalMoveTurnResult),
    TerminalLifecycleRequest(crate::TerminalLifecycleRequest),
    TerminalLifecycleResult(crate::TerminalLifecycleResult),
    TerminalControlRequest(crate::TerminalControlRequest),
    TerminalControlResult(crate::TerminalControlResult),
    TerminalCwdValidationRequest(crate::TerminalCwdValidationRequest),
    TerminalCwdValidationResult(crate::TerminalCwdValidationResult),
    AuthorizedTerminalLaunch(AuthorizedTerminalLaunch),
    TerminalLaunchResult(TerminalLaunchResult),
    AuthorizedTerminalStart(AuthorizedTerminalStart),
    TerminalStartResult(TerminalStartResult),
    TerminalViewerRequest(crate::TerminalViewerRequest),
    TerminalViewerResult(crate::TerminalViewerResult),
    TerminalViewerRecordReady(crate::TerminalViewerRecordReady),
    TerminalViewerRecordPushed(crate::TerminalViewerRecordPushed),
    TerminalSendRequest(crate::TerminalSendRequest),
    TerminalSendResult(crate::TerminalSendResult),
    WorktreeJobRequest(crate::WorktreeJobRequest),
    WorktreeJobResult(crate::WorktreeJobResult),
    AgentDrainRequest(crate::AgentDrainRequest),
    AgentDrainReply(crate::AgentDrainReply),
    AgentIntegrationJobRequest(crate::AgentIntegrationJobRequest),
    AgentIntegrationJobResult(crate::AgentIntegrationJobResult),
    AgentProbeJobRequest(crate::AgentProbeJobRequest),
    AgentProbeJobResult(crate::AgentProbeJobResult),
    HostQueryRequest(crate::HostQueryRequest),
    HostQueryResult(crate::HostQueryResult),
    HostProcessesRequest(crate::HostProcessesRequest),
    HostProcessesResult(crate::HostProcessesResult),
    FilesProcessRequest(crate::FilesProcessRequest),
    FilesProcessResult(crate::FilesProcessResult),
    TerminalFileStageRequest(crate::TerminalFileStageRequest),
    TerminalFileStageResult(crate::TerminalFileStageResult),
    WorkerRequestDeclined(crate::WorkerRequestDeclined),
    /// The Worker's answer to a whole request frame it could not decode, which answers the one
    /// request the Server has outstanding.
    WorkerRequestUnreadable,
}

pub fn encode_message(message: &CapabilityNodeMessage) -> Result<Vec<u8>, ProtocolError> {
    if let CapabilityNodeMessage::TerminalGraphicsDecodeRequest(request) = message {
        return graphics_decode::encode(request);
    }
    if let CapabilityNodeMessage::AuthorizedTerminalLaunch(launch) = message
        && launch.output_seed().is_some()
    {
        return seeded_launch::encode(launch);
    }
    if matches!(
        message,
        CapabilityNodeMessage::PluginJobRequest(_) | CapabilityNodeMessage::PluginJobResult(_)
    ) {
        return plugin_job::encode(message);
    }
    if let CapabilityNodeMessage::TerminalViewerResult(crate::TerminalViewerResult {
        outcome: crate::TerminalViewerOutcome::Record(_),
        ..
    }) = message
    {
        return viewer::encode_record(message);
    }
    if let CapabilityNodeMessage::TerminalViewerResult(crate::TerminalViewerResult {
        outcome: crate::TerminalViewerOutcome::Sampled(_),
        ..
    }) = message
    {
        return viewer::encode_sample(message);
    }
    // Only a sample's step leaves its frame with the Worker.
    if let CapabilityNodeMessage::TerminalViewerResult(crate::TerminalViewerResult {
        outcome:
            crate::TerminalViewerOutcome::FrameSuperseded | crate::TerminalViewerOutcome::FrameUnchanged,
        ..
    }) = message
    {
        return Err(ProtocolError::InvalidPayload);
    }
    if let CapabilityNodeMessage::TerminalViewerRecordPushed(value) = message {
        return viewer::encode_push(value);
    }
    if let CapabilityNodeMessage::TerminalControlRequest(request) = message
        && let crate::TerminalControlAction::Paste { .. } = request.action
    {
        return control::encode_paste_record(request);
    }
    if let CapabilityNodeMessage::TerminalSendRequest(request) = message {
        return send::encode_request_record(request);
    }
    if let CapabilityNodeMessage::TerminalFileStageRequest(request) = message {
        return file_stage::encode_request(request);
    }
    if let CapabilityNodeMessage::TerminalTitlesResult(value) = message {
        return terminal_titles::encode_result(value);
    }
    if let CapabilityNodeMessage::TerminalTitleChangesResult(value) = message {
        return terminal_titles::encode_changes_result(value);
    }
    if let CapabilityNodeMessage::HostQueryResult(value) = message {
        return host_query::encode_result(value);
    }
    if let CapabilityNodeMessage::TerminalTitlesRequest(value) = message {
        value.validate()?;
    }
    if let CapabilityNodeMessage::HostProcessesRequest(value) = message {
        value.validate()?;
    }
    if let CapabilityNodeMessage::HostProcessesResult(value) = message {
        value.validate()?;
    }
    let payload = encode_payload(message);
    if payload.len() > MAXIMUM_FRAME_PAYLOAD_BYTES {
        return Err(ProtocolError::PayloadTooLarge {
            actual: payload.len(),
            maximum: MAXIMUM_FRAME_PAYLOAD_BYTES,
        });
    }
    let payload_length =
        u16::try_from(payload.len()).map_err(|_error| ProtocolError::PayloadTooLarge {
            actual: payload.len(),
            maximum: MAXIMUM_FRAME_PAYLOAD_BYTES,
        })?;
    let mut frame = Vec::with_capacity(FRAME_HEADER_BYTES + payload.len());
    frame.extend_from_slice(&FRAME_MAGIC);
    frame.extend_from_slice(&PROTOCOL_VERSION.to_be_bytes());
    frame.extend_from_slice(&payload_length.to_be_bytes());
    frame.extend_from_slice(&payload);
    Ok(frame)
}

pub fn decode_message(frame: &[u8]) -> Result<CapabilityNodeMessage, ProtocolError> {
    if frame.starts_with(b"OBNG") {
        return graphics_decode::decode(frame);
    }
    if frame.starts_with(b"OBNL") {
        return seeded_launch::decode(frame);
    }
    if frame.starts_with(b"OBNT") {
        return terminal_titles::decode_result(frame);
    }
    if frame.starts_with(b"OBNC") {
        return terminal_titles::decode_changes_result(frame);
    }
    if frame.starts_with(b"OBNH") {
        return host_query::decode_result(frame);
    }
    if frame.starts_with(b"OBPJ") {
        return plugin_job::decode(frame);
    }
    if frame.starts_with(b"OBNR") {
        return viewer::decode_record(frame);
    }
    if frame.starts_with(b"OBNV") {
        return viewer::decode_sample(frame);
    }
    if frame.starts_with(b"OBNP") {
        return viewer::decode_push(frame);
    }
    if frame.starts_with(b"OBNQ") {
        return control::decode_paste_record(frame);
    }
    if frame.starts_with(b"OBNS") {
        return send::decode_request_record(frame).map(CapabilityNodeMessage::TerminalSendRequest);
    }
    if frame.starts_with(b"OBNF") {
        return file_stage::decode_request(frame);
    }
    let header: &[u8; FRAME_HEADER_BYTES] = frame
        .get(..FRAME_HEADER_BYTES)
        .ok_or(ProtocolError::InvalidPayload)?
        .try_into()
        .map_err(|_error| ProtocolError::InvalidPayload)?;
    let payload_length = decode_header(header)?;
    let expected_frame_length = FRAME_HEADER_BYTES
        .checked_add(payload_length)
        .ok_or(ProtocolError::InvalidPayload)?;
    if frame.len() != expected_frame_length {
        return Err(ProtocolError::InvalidPayload);
    }
    decode_payload(&frame[FRAME_HEADER_BYTES..])
}

pub fn read_message(reader: &mut impl Read) -> Result<CapabilityNodeMessage, ReadMessageError> {
    read_framed_message(reader)?.map_err(Into::into)
}

/// Reads one frame and keeps the two kinds of invalid input apart. The outer error means the
/// frame boundary is lost: an I/O failure, or a header whose magic, version, or length cannot
/// locate the next frame. The inner error means one whole frame was read and its content is
/// invalid, so the stream stays positioned at the next frame.
pub fn read_framed_message(
    reader: &mut impl Read,
) -> Result<Result<CapabilityNodeMessage, ProtocolError>, ReadMessageError> {
    let mut header = [0_u8; FRAME_HEADER_BYTES];
    reader.read_exact(&mut header)?;
    if header.starts_with(b"OBNG") {
        return graphics_decode::read(reader, header);
    }
    if header.starts_with(b"OBNL") {
        return seeded_launch::read(reader, header);
    }
    if header.starts_with(b"OBNT") {
        return terminal_titles::read_result(reader, header);
    }
    if header.starts_with(b"OBNC") {
        return terminal_titles::read_changes_result(reader, header);
    }
    if header.starts_with(b"OBNH") {
        return host_query::read_result(reader, header);
    }
    if header.starts_with(b"OBPJ") {
        return plugin_job::read(reader, header);
    }
    if header.starts_with(b"OBNR") {
        return viewer::read_record(reader, header);
    }
    if header.starts_with(b"OBNV") {
        return viewer::read_sample(reader, header);
    }
    if header.starts_with(b"OBNP") {
        return viewer::read_push(reader, header);
    }
    if header.starts_with(b"OBNQ") {
        return control::read_paste_record(reader, header);
    }
    if header.starts_with(b"OBNS") {
        return send::read_request_record(reader, header)
            .map(|record| record.map(CapabilityNodeMessage::TerminalSendRequest));
    }
    if header.starts_with(b"OBNF") {
        return file_stage::read_request(reader, header);
    }
    let payload_length = decode_header(&header)?;
    let mut payload = vec![0_u8; payload_length];
    reader.read_exact(&mut payload)?;
    Ok(decode_payload(&payload))
}

pub fn write_message(
    writer: &mut impl Write,
    message: &CapabilityNodeMessage,
) -> Result<(), WriteMessageError> {
    let frame = encode_message(message)?;
    writer.write_all(&frame).map_err(Into::into)
}

fn encode_payload(message: &CapabilityNodeMessage) -> Vec<u8> {
    match message {
        CapabilityNodeMessage::AdoptHostRequest(value) => adopt_host::encode_request(value),
        CapabilityNodeMessage::AdoptHostResult(value) => adopt_host::encode_result(value),
        CapabilityNodeMessage::WorkerHandoffRequest(value) => worker_handoff::request(*value),
        CapabilityNodeMessage::WorkerHandoffResult(value) => worker_handoff::result(*value),
        CapabilityNodeMessage::WorkerHandoffHello(value) => worker_handoff::peer(28, *value),
        CapabilityNodeMessage::WorkerHandoffReady(value) => worker_handoff::peer(29, *value),
        CapabilityNodeMessage::WorkerHandoffOwned(value) => worker_handoff::peer(30, *value),
        CapabilityNodeMessage::PluginJobRequest(_) | CapabilityNodeMessage::PluginJobResult(_) => {
            unreachable!("plugin jobs use OBPJ records")
        }
        CapabilityNodeMessage::WorktreeMutationRequest(value) => {
            worktree_mutation::encode_request(value)
        }
        CapabilityNodeMessage::WorktreeMutationResult(value) => {
            worktree_mutation::encode_result(value)
        }
        CapabilityNodeMessage::WorkerShutdownRequest(value) => shutdown::encode_request(*value),
        CapabilityNodeMessage::WorkerShutdownResult(value) => shutdown::encode_result(*value),
        CapabilityNodeMessage::TerminalMoveTurnRequest(value) => move_turn::encode_request(*value),
        CapabilityNodeMessage::TerminalMoveTurnResult(value) => move_turn::encode_result(*value),
        CapabilityNodeMessage::TerminalLifecycleRequest(value) => lifecycle::encode_request(*value),
        CapabilityNodeMessage::TerminalLifecycleResult(value) => lifecycle::encode_result(*value),
        CapabilityNodeMessage::TerminalControlRequest(value) => control::encode_request(value),
        CapabilityNodeMessage::TerminalControlResult(value) => control::encode_result(*value),
        CapabilityNodeMessage::TerminalCwdValidationRequest(value) => {
            cwd_validation::encode_request(value)
        }
        CapabilityNodeMessage::TerminalCwdValidationResult(value) => {
            cwd_validation::encode_result(value)
        }
        CapabilityNodeMessage::AuthorizedTerminalLaunch(value) => {
            encode_authorized_terminal_launch(value)
        }
        CapabilityNodeMessage::TerminalLaunchResult(value) => encode_terminal_launch_result(*value),
        CapabilityNodeMessage::AuthorizedTerminalStart(value) => {
            encode_authorized_terminal_start(*value)
        }
        CapabilityNodeMessage::TerminalStartResult(value) => encode_terminal_start_result(*value),
        CapabilityNodeMessage::TerminalGraphicsDecodeRequest(value) => {
            graphics_decode::encode(value).expect("validated graphics request")
        }
        CapabilityNodeMessage::TerminalViewerRequest(value) => viewer::encode_request(*value),
        CapabilityNodeMessage::TerminalViewerResult(value) => viewer::encode_result(value),
        CapabilityNodeMessage::TerminalViewerRecordReady(value) => {
            viewer::encode_record_ready(*value)
        }
        CapabilityNodeMessage::TerminalViewerRecordPushed(_) => {
            unreachable!("pushed records ride the dedicated OBNP record frame")
        }
        CapabilityNodeMessage::TerminalSendRequest(_) => {
            unreachable!("send requests ride the dedicated OBNS record frame")
        }
        CapabilityNodeMessage::TerminalSendResult(value) => {
            send::encode_result(value).expect("validated send result")
        }
        CapabilityNodeMessage::WorktreeJobRequest(value) => worktree_job::encode_request(value),
        CapabilityNodeMessage::WorktreeJobResult(value) => worktree_job::encode_result(value),
        CapabilityNodeMessage::TerminalTitlesRequest(value) => {
            terminal_titles::encode_request(value).expect("validated title request")
        }
        CapabilityNodeMessage::TerminalTitlesResult(_) => unreachable!("title results use OBNT"),
        CapabilityNodeMessage::TerminalTitlesChanged(value) => {
            terminal_titles::encode_changed(*value)
        }
        CapabilityNodeMessage::TerminalTitleChangesRequest(value) => {
            terminal_titles::encode_changes_request(*value)
        }
        CapabilityNodeMessage::TerminalTitleChangesResult(_) => {
            unreachable!("title change results use OBNC")
        }
        CapabilityNodeMessage::AgentDrainRequest(value) => agent_drain::encode_request(value),
        CapabilityNodeMessage::AgentDrainReply(value) => {
            agent_drain::encode_reply(value).expect("validated agent drain reply")
        }
        CapabilityNodeMessage::AgentIntegrationJobRequest(value) => {
            agent_integration_job::encode_request(value)
        }
        CapabilityNodeMessage::AgentIntegrationJobResult(value) => {
            agent_integration_job::encode_result(value)
        }
        CapabilityNodeMessage::AgentProbeJobRequest(value) => {
            agent_probe_job::encode_request(value)
        }
        CapabilityNodeMessage::AgentProbeJobResult(value) => agent_probe_job::encode_result(value),
        CapabilityNodeMessage::HostQueryRequest(value) => host_query::encode_request(*value),
        CapabilityNodeMessage::HostQueryResult(_) => unreachable!("Host query results use OBNH"),
        CapabilityNodeMessage::HostProcessesRequest(value) => host_processes::encode_request(value),
        CapabilityNodeMessage::HostProcessesResult(value) => host_processes::encode_result(value),
        CapabilityNodeMessage::FilesProcessRequest(value) => files_process::encode_request(value),
        CapabilityNodeMessage::FilesProcessResult(value) => files_process::encode_result(value),
        CapabilityNodeMessage::TerminalFileStageRequest(_) => {
            unreachable!("file chunks ride the dedicated OBNF record")
        }
        CapabilityNodeMessage::TerminalFileStageResult(value) => file_stage::encode_result(value),
        CapabilityNodeMessage::WorkerRequestDeclined(value) => request_declined::encode(*value),
        CapabilityNodeMessage::WorkerRequestUnreadable => request_declined::encode_unreadable(),
    }
}

fn decode_header(header: &[u8; FRAME_HEADER_BYTES]) -> Result<usize, ProtocolError> {
    if header.get(..FRAME_MAGIC.len()) != Some(FRAME_MAGIC.as_slice()) {
        return Err(ProtocolError::InvalidMagic);
    }
    let version = u16::from_be_bytes([header[4], header[5]]);
    if version != PROTOCOL_VERSION {
        return Err(ProtocolError::IncompatibleVersion { received: version });
    }
    let payload_length = usize::from(u16::from_be_bytes([header[6], header[7]]));
    if payload_length > MAXIMUM_FRAME_PAYLOAD_BYTES {
        return Err(ProtocolError::PayloadTooLarge {
            actual: payload_length,
            maximum: MAXIMUM_FRAME_PAYLOAD_BYTES,
        });
    }
    Ok(payload_length)
}

fn decode_payload(payload: &[u8]) -> Result<CapabilityNodeMessage, ProtocolError> {
    match payload.first().copied() {
        Some(26) => {
            worker_handoff::read_request(payload).map(CapabilityNodeMessage::WorkerHandoffRequest)
        }
        Some(27) => {
            worker_handoff::read_result(payload).map(CapabilityNodeMessage::WorkerHandoffResult)
        }
        Some(28) => {
            worker_handoff::read_peer(28, payload).map(CapabilityNodeMessage::WorkerHandoffHello)
        }
        Some(29) => {
            worker_handoff::read_peer(29, payload).map(CapabilityNodeMessage::WorkerHandoffReady)
        }
        Some(30) => {
            worker_handoff::read_peer(30, payload).map(CapabilityNodeMessage::WorkerHandoffOwned)
        }
        Some(23) => terminal_titles::decode_request(payload)
            .map(CapabilityNodeMessage::TerminalTitlesRequest),
        Some(terminal_titles::CHANGED_KIND) => terminal_titles::decode_changed(payload)
            .map(CapabilityNodeMessage::TerminalTitlesChanged),
        Some(terminal_titles::CHANGES_REQUEST_KIND) => {
            terminal_titles::decode_changes_request(payload)
                .map(CapabilityNodeMessage::TerminalTitleChangesRequest)
        }
        Some(21) => worktree_mutation::decode_request(payload)
            .map(CapabilityNodeMessage::WorktreeMutationRequest),
        Some(22) => worktree_mutation::decode_result(payload)
            .map(CapabilityNodeMessage::WorktreeMutationResult),
        Some(19) => {
            shutdown::decode_request(payload).map(CapabilityNodeMessage::WorkerShutdownRequest)
        }
        Some(20) => {
            shutdown::decode_result(payload).map(CapabilityNodeMessage::WorkerShutdownResult)
        }
        Some(9) => {
            lifecycle::decode_request(payload).map(CapabilityNodeMessage::TerminalLifecycleRequest)
        }
        Some(10) => {
            lifecycle::decode_result(payload).map(CapabilityNodeMessage::TerminalLifecycleResult)
        }
        Some(11) => cwd_validation::decode_request(payload)
            .map(CapabilityNodeMessage::TerminalCwdValidationRequest),
        Some(12) => cwd_validation::decode_result(payload)
            .map(CapabilityNodeMessage::TerminalCwdValidationResult),
        Some(7) => {
            control::decode_request(payload).map(CapabilityNodeMessage::TerminalControlRequest)
        }
        Some(8) => {
            control::decode_result(payload).map(CapabilityNodeMessage::TerminalControlResult)
        }
        Some(5) => {
            viewer::decode_request(payload).map(CapabilityNodeMessage::TerminalViewerRequest)
        }
        Some(6) => viewer::decode_result(payload).map(CapabilityNodeMessage::TerminalViewerResult),
        Some(viewer::RECORD_READY_KIND) => viewer::decode_record_ready(payload)
            .map(CapabilityNodeMessage::TerminalViewerRecordReady),
        Some(14) => send::decode_result(payload).map(CapabilityNodeMessage::TerminalSendResult),
        Some(15) => {
            worktree_job::decode_request(payload).map(CapabilityNodeMessage::WorktreeJobRequest)
        }
        Some(16) => {
            worktree_job::decode_result(payload).map(CapabilityNodeMessage::WorktreeJobResult)
        }
        Some(17) => {
            agent_drain::decode_request(payload).map(CapabilityNodeMessage::AgentDrainRequest)
        }
        Some(18) => agent_drain::decode_reply(payload).map(CapabilityNodeMessage::AgentDrainReply),
        Some(agent_integration_job::REQUEST_KIND) => agent_integration_job::decode_request(payload)
            .map(CapabilityNodeMessage::AgentIntegrationJobRequest),
        Some(agent_integration_job::RESULT_KIND) => agent_integration_job::decode_result(payload)
            .map(CapabilityNodeMessage::AgentIntegrationJobResult),
        Some(agent_probe_job::REQUEST_KIND) => agent_probe_job::decode_request(payload)
            .map(CapabilityNodeMessage::AgentProbeJobRequest),
        Some(agent_probe_job::RESULT_KIND) => {
            agent_probe_job::decode_result(payload).map(CapabilityNodeMessage::AgentProbeJobResult)
        }
        Some(host_query::REQUEST_KIND) => {
            host_query::decode_request(payload).map(CapabilityNodeMessage::HostQueryRequest)
        }
        Some(host_processes::REQUEST_KIND) => {
            host_processes::decode_request(payload).map(CapabilityNodeMessage::HostProcessesRequest)
        }
        Some(host_processes::RESULT_KIND) => {
            host_processes::decode_result(payload).map(CapabilityNodeMessage::HostProcessesResult)
        }
        Some(move_turn::REQUEST_KIND) => {
            move_turn::decode_request(payload).map(CapabilityNodeMessage::TerminalMoveTurnRequest)
        }
        Some(move_turn::RESULT_KIND) => {
            move_turn::decode_result(payload).map(CapabilityNodeMessage::TerminalMoveTurnResult)
        }
        Some(adopt_host::REQUEST_KIND) => {
            adopt_host::decode_request(payload).map(CapabilityNodeMessage::AdoptHostRequest)
        }
        Some(adopt_host::RESULT_KIND) => {
            adopt_host::decode_result(payload).map(CapabilityNodeMessage::AdoptHostResult)
        }
        Some(files_process::REQUEST_KIND) => {
            files_process::decode_request(payload).map(CapabilityNodeMessage::FilesProcessRequest)
        }
        Some(files_process::RESULT_KIND) => {
            files_process::decode_result(payload).map(CapabilityNodeMessage::FilesProcessResult)
        }
        Some(file_stage::RESULT_KIND) => {
            file_stage::decode_result(payload).map(CapabilityNodeMessage::TerminalFileStageResult)
        }
        Some(request_declined::KIND) => {
            request_declined::decode(payload).map(CapabilityNodeMessage::WorkerRequestDeclined)
        }
        Some(request_declined::UNREADABLE_KIND) => request_declined::decode_unreadable(payload)
            .map(|()| CapabilityNodeMessage::WorkerRequestUnreadable),
        Some(AUTHORIZED_TERMINAL_LAUNCH_KIND) => decode_authorized_terminal_launch(payload)
            .map(CapabilityNodeMessage::AuthorizedTerminalLaunch),
        Some(TERMINAL_LAUNCH_RESULT_KIND) => {
            decode_terminal_launch_result(payload).map(CapabilityNodeMessage::TerminalLaunchResult)
        }
        Some(AUTHORIZED_TERMINAL_START_KIND) => decode_authorized_terminal_start(payload)
            .map(CapabilityNodeMessage::AuthorizedTerminalStart),
        Some(TERMINAL_START_RESULT_KIND) => {
            decode_terminal_start_result(payload).map(CapabilityNodeMessage::TerminalStartResult)
        }
        Some(_) | None => Err(ProtocolError::InvalidPayload),
    }
}

fn encode_authorized_terminal_launch(value: &AuthorizedTerminalLaunch) -> Vec<u8> {
    let mut payload = Vec::with_capacity(128);
    payload.push(AUTHORIZED_TERMINAL_LAUNCH_KIND);
    encode_authorization(&mut payload, value.authorization());
    encode_cwd(&mut payload, value.cwd());
    encode_launch_preferences(&mut payload, value.preferences());
    encode_launch_mode(&mut payload, value.mode());
    if let Some(plugin) = value.plugin_environment() {
        payload.push(3);
        encode_launch_selection(
            &mut payload,
            value
                .launch()
                .expect("plugin environment requires explicit launch"),
        );
        encode_launch_environment(&mut payload, value.environment());
        encode_environment_entries(&mut payload, plugin.entries());
    } else if let Some(launch) = value.launch() {
        // Tag 6 is tag 1 followed by the Agent start command.
        payload.push(if value.agent_start().is_some() { 6 } else { 1 });
        encode_launch_selection(&mut payload, launch);
        encode_launch_environment(&mut payload, value.environment());
    } else {
        // Tag 5 is tag 0 followed by the Agent start command.
        payload.push(if value.agent_start().is_some() { 5 } else { 0 });
        encode_launch_environment(&mut payload, value.environment());
    }
    if let Some(start) = value.agent_start() {
        encode_program(&mut payload, start.program(), start.arguments());
    }
    payload
}

fn decode_authorized_terminal_launch(
    payload: &[u8],
) -> Result<AuthorizedTerminalLaunch, ProtocolError> {
    let mut reader = PayloadReader::after_kind(payload, AUTHORIZED_TERMINAL_LAUNCH_KIND)?;
    let authorization = decode_authorization(&mut reader)?;
    let cwd = decode_cwd(&mut reader)?;
    let preferences = decode_launch_preferences(&mut reader)?;
    let mode = decode_launch_mode(&mut reader)?;
    let mut plugin_environment = None;
    let tag = reader.read_u8()?;
    let (launch, environment) = match tag {
        3 => {
            let launch = decode_launch_selection(&mut reader)?;
            let environment = decode_launch_environment(&mut reader)?;
            plugin_environment = Some(crate::PluginTerminalEnvironment::new(
                decode_environment_entries(
                    &mut reader,
                    crate::PLUGIN_TERMINAL_ENVIRONMENT_NAMES.len(),
                    crate::MAXIMUM_PLUGIN_TERMINAL_ENVIRONMENT_BYTES,
                )?,
            )?);
            (Some(launch), environment)
        }
        // Tag 2 carried the retired default-shell override.
        1 | 6 => {
            let launch = decode_launch_selection(&mut reader)?;
            (Some(launch), decode_launch_environment(&mut reader)?)
        }
        0 | 5 => (None, decode_launch_environment(&mut reader)?),
        _ => return Err(ProtocolError::InvalidPayload),
    };
    let agent_start = if matches!(tag, 5 | 6) {
        let (program, arguments) = decode_program(&mut reader)?;
        Some(crate::AgentStartCommand::new(program, arguments)?)
    } else {
        None
    };
    reader.finish()?;
    AuthorizedTerminalLaunch::new(authorization, cwd, mode, launch)
        .with_environment(environment)
        .with_plugin_environment(plugin_environment)?
        .with_agent_start(agent_start)?
        .with_preferences(preferences)
}

fn encode_launch_preferences(payload: &mut Vec<u8>, preferences: &crate::LaunchPreferences) {
    let available = match preferences {
        crate::LaunchPreferences::Absent => return payload.push(0),
        crate::LaunchPreferences::Unavailable => return payload.push(1),
        crate::LaunchPreferences::Available(available) => available,
    };
    payload.push(2);
    payload.extend_from_slice(&available.scrollback_bytes().to_be_bytes());
    match available.colors() {
        None => payload.push(0),
        Some(colors) => {
            payload.push(if colors.dark { 2 } else { 1 });
            payload.extend_from_slice(&colors.foreground.to_be_bytes());
            payload.extend_from_slice(&colors.background.to_be_bytes());
        }
    }
    for id in [available.themes().light(), available.themes().dark()] {
        payload.push(u8::try_from(id.len()).expect("bounded theme id"));
        payload.extend_from_slice(id.as_bytes());
    }
    match available.program() {
        None => payload.push(0),
        Some(crate::DefaultLaunchProgram::SystemShell { login }) => {
            payload.push(1);
            payload.push(u8::from(*login));
        }
        Some(crate::DefaultLaunchProgram::Custom(program)) => {
            payload.push(2);
            encode_program(payload, program.executable(), program.arguments());
        }
    }
    payload.push(u8::from(available.plan_limits()));
}

fn decode_launch_preferences(
    reader: &mut PayloadReader<'_>,
) -> Result<crate::LaunchPreferences, ProtocolError> {
    match reader.read_u8()? {
        0 => return Ok(crate::LaunchPreferences::Absent),
        1 => return Ok(crate::LaunchPreferences::Unavailable),
        2 => {}
        _ => return Err(ProtocolError::InvalidPayload),
    }
    let scrollback_bytes = reader.read_u32()?;
    let colors = match reader.read_u8()? {
        0 => None,
        scheme @ (1 | 2) => Some(crate::TerminalLaunchColors {
            foreground: reader.read_u32()?,
            background: reader.read_u32()?,
            dark: scheme == 2,
        }),
        _ => return Err(ProtocolError::InvalidPayload),
    };
    let mut theme_id = || {
        let length = usize::from(reader.read_u8()?);
        String::from_utf8(reader.read_slice(length)?.to_vec())
            .map_err(|_error| ProtocolError::InvalidPayload)
    };
    let light = theme_id()?;
    let themes = crate::TerminalLaunchThemes::new(light, theme_id()?)?;
    let flag = |reader: &mut PayloadReader<'_>| match reader.read_u8()? {
        0 => Ok(false),
        1 => Ok(true),
        _ => Err(ProtocolError::InvalidPayload),
    };
    let program = match reader.read_u8()? {
        0 => None,
        1 => Some(crate::DefaultLaunchProgram::SystemShell {
            login: flag(reader)?,
        }),
        2 => {
            let (executable, arguments) = decode_program(reader)?;
            Some(crate::DefaultLaunchProgram::Custom(
                crate::DefaultCustomProgram::new(executable, arguments)?,
            ))
        }
        _ => return Err(ProtocolError::InvalidPayload),
    };
    let plan_limits = flag(reader)?;
    crate::TerminalLaunchPreferences::new(scrollback_bytes, colors, themes, program)
        .map(|available| available.with_plan_limits(plan_limits))
        .map(crate::LaunchPreferences::Available)
}

fn encode_terminal_launch_result(value: TerminalLaunchResult) -> Vec<u8> {
    let mut payload = Vec::with_capacity(128);
    payload.push(TERMINAL_LAUNCH_RESULT_KIND);
    encode_authorization(&mut payload, value.authorization());
    match value.outcome() {
        TerminalLaunchOutcome::HostAccepted(accepted) => {
            payload.push(HOST_ACCEPTED_OUTCOME);
            encode_host_identity(&mut payload, accepted.identity());
            match accepted.state() {
                HostLaunchState::AwaitingStart => payload.push(AWAITING_START_STATE),
                HostLaunchState::Started(geometry) => {
                    payload.push(STARTED_STATE);
                    encode_geometry(&mut payload, geometry);
                }
            }
        }
        TerminalLaunchOutcome::Rejected(reason) => {
            payload.push(REJECTED_OUTCOME);
            encode_launch_rejection(&mut payload, reason);
        }
        TerminalLaunchOutcome::Failed(reason) => {
            payload.push(FAILED_OUTCOME);
            encode_launch_failure(&mut payload, reason);
        }
        TerminalLaunchOutcome::OutcomeUnknown { host_epoch } => {
            payload.push(OUTCOME_UNKNOWN);
            payload.extend_from_slice(&host_epoch.as_bytes());
        }
    }
    payload
}

fn decode_terminal_launch_result(payload: &[u8]) -> Result<TerminalLaunchResult, ProtocolError> {
    let mut reader = PayloadReader::after_kind(payload, TERMINAL_LAUNCH_RESULT_KIND)?;
    let authorization = decode_authorization(&mut reader)?;
    let outcome = match reader.read_u8()? {
        HOST_ACCEPTED_OUTCOME => {
            let identity = decode_host_identity(&mut reader)?;
            let state = match reader.read_u8()? {
                AWAITING_START_STATE => HostLaunchState::AwaitingStart,
                STARTED_STATE => HostLaunchState::Started(decode_geometry(&mut reader)?),
                _ => return Err(ProtocolError::InvalidPayload),
            };
            TerminalLaunchOutcome::HostAccepted(HostLaunchAccepted::new(identity, state))
        }
        REJECTED_OUTCOME => TerminalLaunchOutcome::Rejected(decode_launch_rejection(&mut reader)?),
        FAILED_OUTCOME => TerminalLaunchOutcome::Failed(decode_launch_failure(&mut reader)?),
        OUTCOME_UNKNOWN => TerminalLaunchOutcome::OutcomeUnknown {
            host_epoch: HostEpoch::from_bytes(reader.read_array()?)?,
        },
        _ => return Err(ProtocolError::InvalidPayload),
    };
    reader.finish()?;
    TerminalLaunchResult::new(authorization, outcome)
}

fn encode_authorized_terminal_start(value: AuthorizedTerminalStart) -> Vec<u8> {
    let mut payload = Vec::with_capacity(160);
    payload.push(AUTHORIZED_TERMINAL_START_KIND);
    encode_authorization(&mut payload, value.authorization());
    encode_host_identity(&mut payload, value.identity());
    encode_geometry(&mut payload, value.geometry());
    payload
}

fn decode_authorized_terminal_start(
    payload: &[u8],
) -> Result<AuthorizedTerminalStart, ProtocolError> {
    let mut reader = PayloadReader::after_kind(payload, AUTHORIZED_TERMINAL_START_KIND)?;
    let authorization = decode_authorization(&mut reader)?;
    let identity = decode_host_identity(&mut reader)?;
    let geometry = decode_geometry(&mut reader)?;
    reader.finish()?;
    Ok(AuthorizedTerminalStart::new(
        authorization,
        identity,
        geometry,
    ))
}

fn encode_terminal_start_result(value: TerminalStartResult) -> Vec<u8> {
    let mut payload = Vec::with_capacity(160);
    payload.push(TERMINAL_START_RESULT_KIND);
    encode_authorization(&mut payload, value.authorization());
    encode_host_identity(&mut payload, value.target());
    match value.outcome() {
        TerminalStartOutcome::HostAccepted(accepted) => {
            payload.push(HOST_ACCEPTED_OUTCOME);
            encode_host_identity(&mut payload, accepted.identity());
            encode_geometry(&mut payload, accepted.geometry());
            payload.push(match accepted.transition() {
                StartTransition::Started => 1,
                StartTransition::AlreadyStarted => 2,
            });
        }
        TerminalStartOutcome::Rejected(reason) => {
            payload.push(REJECTED_OUTCOME);
            encode_start_rejection(&mut payload, reason);
        }
        TerminalStartOutcome::Failed(reason) => {
            payload.push(FAILED_OUTCOME);
            encode_start_failure(&mut payload, reason);
        }
        TerminalStartOutcome::OutcomeUnknown => payload.push(OUTCOME_UNKNOWN),
    }
    payload
}

fn decode_terminal_start_result(payload: &[u8]) -> Result<TerminalStartResult, ProtocolError> {
    let mut reader = PayloadReader::after_kind(payload, TERMINAL_START_RESULT_KIND)?;
    let authorization = decode_authorization(&mut reader)?;
    let target = decode_host_identity(&mut reader)?;
    let outcome = match reader.read_u8()? {
        HOST_ACCEPTED_OUTCOME => {
            let identity = decode_host_identity(&mut reader)?;
            let geometry = decode_geometry(&mut reader)?;
            let transition = match reader.read_u8()? {
                1 => StartTransition::Started,
                2 => StartTransition::AlreadyStarted,
                _ => return Err(ProtocolError::InvalidPayload),
            };
            TerminalStartOutcome::HostAccepted(HostStartAccepted::new(
                identity, geometry, transition,
            ))
        }
        REJECTED_OUTCOME => TerminalStartOutcome::Rejected(decode_start_rejection(&mut reader)?),
        FAILED_OUTCOME => TerminalStartOutcome::Failed(decode_start_failure(&mut reader)?),
        OUTCOME_UNKNOWN => TerminalStartOutcome::OutcomeUnknown,
        _ => return Err(ProtocolError::InvalidPayload),
    };
    reader.finish()?;
    TerminalStartResult::new(authorization, target, outcome)
}

fn encode_authorization(payload: &mut Vec<u8>, value: TerminalOperationAuthorization) {
    let lease = value.lease();
    payload.extend_from_slice(&value.terminal_id().as_bytes());
    payload.extend_from_slice(&value.operation_id().as_bytes());
    payload.extend_from_slice(&value.worker_id().as_bytes());
    payload.extend_from_slice(&value.worker_generation().get().to_be_bytes());
    payload.extend_from_slice(&value.fence().get().to_be_bytes());
    payload.extend_from_slice(&lease.id().as_bytes());
    payload.extend_from_slice(&lease.expires_at().get().to_be_bytes());
    payload.extend_from_slice(&value.capability_version().get().to_be_bytes());
}

fn decode_authorization(
    reader: &mut PayloadReader<'_>,
) -> Result<TerminalOperationAuthorization, ProtocolError> {
    let terminal_id = TerminalId::from_bytes(reader.read_array()?)?;
    let operation_id = OperationId::from_bytes(reader.read_array()?)?;
    let worker_id = WorkerId::from_bytes(reader.read_array()?)?;
    let worker_generation = WorkerGeneration::new(
        NonZeroU64::new(reader.read_u64()?).ok_or(ProtocolError::InvalidPayload)?,
    );
    let fence = NonZeroU64::new(reader.read_u64()?).ok_or(ProtocolError::InvalidPayload)?;
    let lease_id = LeaseId::from_bytes(reader.read_array()?)?;
    let expires_at = NonZeroU64::new(reader.read_u64()?).ok_or(ProtocolError::InvalidPayload)?;
    let capability_version =
        NonZeroU16::new(reader.read_u16()?).ok_or(ProtocolError::InvalidPayload)?;
    Ok(TerminalOperationAuthorization::new(
        terminal_id,
        operation_id,
        worker_id,
        worker_generation,
        TerminalFence::new(fence),
        TerminalOperationLease::new(lease_id, LeaseExpiresAtUnixMilliseconds::new(expires_at)),
        TerminalLaunchCapabilityVersion::new(capability_version),
    ))
}

fn encode_cwd(payload: &mut Vec<u8>, cwd: Option<&AbsoluteCwd>) {
    match cwd {
        None => payload.extend_from_slice(&0_u16.to_be_bytes()),
        Some(cwd) => {
            payload.extend_from_slice(&cwd.encoded_length().to_be_bytes());
            payload.extend_from_slice(cwd.as_str().as_bytes());
        }
    }
}

fn decode_cwd(reader: &mut PayloadReader<'_>) -> Result<Option<AbsoluteCwd>, ProtocolError> {
    let length = usize::from(reader.read_u16()?);
    if length == 0 {
        return Ok(None);
    }
    let bytes = reader.read_slice(length)?;
    let value = std::str::from_utf8(bytes).map_err(|_error| ProtocolError::InvalidCwd)?;
    AbsoluteCwd::new(value).map(Some)
}

fn encode_launch_mode(payload: &mut Vec<u8>, mode: TerminalLaunchMode) {
    match mode {
        TerminalLaunchMode::Immediate(geometry) => {
            payload.push(IMMEDIATE_LAUNCH_KIND);
            encode_geometry(payload, geometry);
        }
        TerminalLaunchMode::Deferred => payload.push(DEFERRED_LAUNCH_KIND),
    }
}

fn decode_launch_mode(reader: &mut PayloadReader<'_>) -> Result<TerminalLaunchMode, ProtocolError> {
    match reader.read_u8()? {
        IMMEDIATE_LAUNCH_KIND => decode_geometry(reader).map(TerminalLaunchMode::Immediate),
        DEFERRED_LAUNCH_KIND => Ok(TerminalLaunchMode::Deferred),
        _ => Err(ProtocolError::InvalidPayload),
    }
}

fn encode_launch_selection(payload: &mut Vec<u8>, selection: &crate::LaunchSelection) {
    encode_program(payload, selection.executable(), selection.arguments());
}

fn encode_program(payload: &mut Vec<u8>, executable: &str, arguments: &[String]) {
    let executable = executable.as_bytes();
    payload.extend_from_slice(
        &u16::try_from(executable.len())
            .expect("bounded launch selection")
            .to_be_bytes(),
    );
    payload.extend_from_slice(executable);
    payload.extend_from_slice(
        &u16::try_from(arguments.len())
            .expect("bounded launch selection")
            .to_be_bytes(),
    );
    for argument in arguments {
        let bytes = argument.as_bytes();
        payload.extend_from_slice(
            &u16::try_from(bytes.len())
                .expect("bounded launch selection")
                .to_be_bytes(),
        );
        payload.extend_from_slice(bytes);
    }
}

fn decode_launch_selection(
    reader: &mut PayloadReader<'_>,
) -> Result<crate::LaunchSelection, ProtocolError> {
    let executable_length = usize::from(reader.read_u16()?);
    decode_launch_selection_body(reader, executable_length)
}
fn decode_launch_selection_body(
    reader: &mut PayloadReader<'_>,
    executable_length: usize,
) -> Result<crate::LaunchSelection, ProtocolError> {
    let (executable, arguments) = decode_program_body(reader, executable_length)?;
    crate::LaunchSelection::new(executable, arguments)
}

fn decode_program(reader: &mut PayloadReader<'_>) -> Result<(String, Vec<String>), ProtocolError> {
    let executable_length = usize::from(reader.read_u16()?);
    decode_program_body(reader, executable_length)
}

fn decode_program_body(
    reader: &mut PayloadReader<'_>,
    executable_length: usize,
) -> Result<(String, Vec<String>), ProtocolError> {
    let executable = String::from_utf8(reader.read_slice(executable_length)?.to_vec())
        .map_err(|_error| ProtocolError::InvalidPayload)?;
    let argument_count = usize::from(reader.read_u16()?);
    let mut arguments = Vec::with_capacity(argument_count.min(1024));
    for _ in 0..argument_count {
        let length = usize::from(reader.read_u16()?);
        arguments.push(
            String::from_utf8(reader.read_slice(length)?.to_vec())
                .map_err(|_error| ProtocolError::InvalidPayload)?,
        );
    }
    Ok((executable, arguments))
}

fn encode_launch_environment(payload: &mut Vec<u8>, environment: &crate::LaunchEnvironment) {
    encode_environment_entries(payload, environment.entries());
}
fn encode_environment_entries(payload: &mut Vec<u8>, entries: &[(String, String)]) {
    payload.extend_from_slice(
        &u16::try_from(entries.len())
            .expect("bounded environment")
            .to_be_bytes(),
    );
    for (name, value) in entries {
        for field in [name, value] {
            payload.extend_from_slice(
                &u16::try_from(field.len())
                    .expect("bounded environment")
                    .to_be_bytes(),
            );
            payload.extend_from_slice(field.as_bytes());
        }
    }
}
fn decode_launch_environment(
    reader: &mut PayloadReader<'_>,
) -> Result<crate::LaunchEnvironment, ProtocolError> {
    crate::LaunchEnvironment::new(decode_environment_entries(
        reader,
        crate::MAXIMUM_LAUNCH_ENVIRONMENT_ENTRIES,
        crate::MAXIMUM_LAUNCH_ENVIRONMENT_BYTES,
    )?)
}
fn decode_environment_entries(
    reader: &mut PayloadReader<'_>,
    maximum_entries: usize,
    maximum_bytes: usize,
) -> Result<Vec<(String, String)>, ProtocolError> {
    let count = usize::from(reader.read_u16()?);
    if count > maximum_entries {
        return Err(ProtocolError::InvalidPayload);
    }
    let mut entries = Vec::with_capacity(count);
    let mut bytes = 0usize;
    for _ in 0..count {
        let mut pair = Vec::with_capacity(2);
        for _ in 0..2 {
            let length = usize::from(reader.read_u16()?);
            bytes = bytes
                .checked_add(length)
                .ok_or(ProtocolError::InvalidPayload)?;
            if bytes > maximum_bytes {
                return Err(ProtocolError::InvalidPayload);
            }
            pair.push(
                String::from_utf8(reader.read_slice(length)?.to_vec())
                    .map_err(|_| ProtocolError::InvalidPayload)?,
            );
        }
        let value = pair.pop().expect("two fields");
        let name = pair.pop().expect("two fields");
        entries.push((name, value));
    }
    Ok(entries)
}

fn encode_geometry(payload: &mut Vec<u8>, geometry: TerminalPixelGeometry) {
    payload.extend_from_slice(&geometry.columns().to_be_bytes());
    payload.extend_from_slice(&geometry.rows().to_be_bytes());
    payload.extend_from_slice(&geometry.cell_pixel_width().to_be_bytes());
    payload.extend_from_slice(&geometry.cell_pixel_height().to_be_bytes());
}

fn decode_geometry(reader: &mut PayloadReader<'_>) -> Result<TerminalPixelGeometry, ProtocolError> {
    TerminalPixelGeometry::new(
        reader.read_u16()?,
        reader.read_u16()?,
        reader.read_u16()?,
        reader.read_u16()?,
    )
}

fn encode_host_identity(payload: &mut Vec<u8>, identity: HostTerminalIdentity) {
    payload.extend_from_slice(&identity.creation_id().as_bytes());
    payload.extend_from_slice(&identity.host_epoch().as_bytes());
    payload.extend_from_slice(&identity.terminal_id().as_bytes());
}

fn decode_host_identity(
    reader: &mut PayloadReader<'_>,
) -> Result<HostTerminalIdentity, ProtocolError> {
    Ok(HostTerminalIdentity::new(
        HostCreationId::from_bytes(reader.read_array()?)?,
        HostEpoch::from_bytes(reader.read_array()?)?,
        HostTerminalId::from_bytes(reader.read_array()?)?,
    ))
}

fn encode_launch_rejection(payload: &mut Vec<u8>, reason: TerminalLaunchRejection) {
    match reason {
        TerminalLaunchRejection::LifecycleActive => payload.push(9),
        TerminalLaunchRejection::WrongWorker => payload.push(1),
        TerminalLaunchRejection::StaleWorkerGeneration => payload.push(2),
        TerminalLaunchRejection::LeaseExpired => payload.push(3),
        TerminalLaunchRejection::StaleFence => payload.push(4),
        TerminalLaunchRejection::ConflictingReplay => payload.push(5),
        TerminalLaunchRejection::UnsupportedCapability => payload.push(6),
        TerminalLaunchRejection::HostRejected { host_epoch } => {
            payload.push(7);
            payload.extend_from_slice(&host_epoch.as_bytes());
        }
        TerminalLaunchRejection::CapacityExceeded => payload.push(8),
    }
}

fn decode_launch_rejection(
    reader: &mut PayloadReader<'_>,
) -> Result<TerminalLaunchRejection, ProtocolError> {
    match reader.read_u8()? {
        1 => Ok(TerminalLaunchRejection::WrongWorker),
        2 => Ok(TerminalLaunchRejection::StaleWorkerGeneration),
        3 => Ok(TerminalLaunchRejection::LeaseExpired),
        4 => Ok(TerminalLaunchRejection::StaleFence),
        5 => Ok(TerminalLaunchRejection::ConflictingReplay),
        6 => Ok(TerminalLaunchRejection::UnsupportedCapability),
        7 => Ok(TerminalLaunchRejection::HostRejected {
            host_epoch: HostEpoch::from_bytes(reader.read_array()?)?,
        }),
        8 => Ok(TerminalLaunchRejection::CapacityExceeded),
        9 => Ok(TerminalLaunchRejection::LifecycleActive),
        _ => Err(ProtocolError::InvalidPayload),
    }
}

fn encode_start_rejection(payload: &mut Vec<u8>, reason: TerminalStartRejection) {
    match reason {
        TerminalStartRejection::LifecycleActive => payload.push(10),
        TerminalStartRejection::WrongWorker => payload.push(1),
        TerminalStartRejection::StaleWorkerGeneration => payload.push(2),
        TerminalStartRejection::LeaseExpired => payload.push(3),
        TerminalStartRejection::StaleFence => payload.push(4),
        TerminalStartRejection::ConflictingReplay => payload.push(5),
        TerminalStartRejection::UnsupportedCapability => payload.push(6),
        TerminalStartRejection::HostRejected { host_epoch } => {
            payload.push(7);
            payload.extend_from_slice(&host_epoch.as_bytes());
        }
        TerminalStartRejection::HostIdentityChanged {
            observed_host_epoch,
        } => {
            payload.push(8);
            payload.extend_from_slice(&observed_host_epoch.as_bytes());
        }
        TerminalStartRejection::CapacityExceeded => payload.push(9),
    }
}

fn decode_start_rejection(
    reader: &mut PayloadReader<'_>,
) -> Result<TerminalStartRejection, ProtocolError> {
    match reader.read_u8()? {
        1 => Ok(TerminalStartRejection::WrongWorker),
        2 => Ok(TerminalStartRejection::StaleWorkerGeneration),
        3 => Ok(TerminalStartRejection::LeaseExpired),
        4 => Ok(TerminalStartRejection::StaleFence),
        5 => Ok(TerminalStartRejection::ConflictingReplay),
        6 => Ok(TerminalStartRejection::UnsupportedCapability),
        7 => Ok(TerminalStartRejection::HostRejected {
            host_epoch: HostEpoch::from_bytes(reader.read_array()?)?,
        }),
        8 => Ok(TerminalStartRejection::HostIdentityChanged {
            observed_host_epoch: HostEpoch::from_bytes(reader.read_array()?)?,
        }),
        9 => Ok(TerminalStartRejection::CapacityExceeded),
        10 => Ok(TerminalStartRejection::LifecycleActive),
        _ => Err(ProtocolError::InvalidPayload),
    }
}

fn encode_launch_failure(payload: &mut Vec<u8>, reason: TerminalLaunchFailure) {
    match reason {
        TerminalLaunchFailure::HostUnavailableBeforeHandoff => payload.push(1),
        TerminalLaunchFailure::HostReportedFailure { host_epoch, cause } => {
            payload.push(2);
            payload.extend_from_slice(&host_epoch.as_bytes());
            payload.push(match cause {
                None => 0,
                Some(TerminalLaunchFailureCause::DirectoryMissing) => 1,
                Some(TerminalLaunchFailureCause::NotADirectory) => 2,
                Some(TerminalLaunchFailureCause::DirectoryInaccessible) => 3,
            });
        }
    }
}

fn decode_launch_failure(
    reader: &mut PayloadReader<'_>,
) -> Result<TerminalLaunchFailure, ProtocolError> {
    match reader.read_u8()? {
        1 => Ok(TerminalLaunchFailure::HostUnavailableBeforeHandoff),
        2 => Ok(TerminalLaunchFailure::HostReportedFailure {
            host_epoch: HostEpoch::from_bytes(reader.read_array()?)?,
            cause: match reader.read_u8()? {
                0 => None,
                1 => Some(TerminalLaunchFailureCause::DirectoryMissing),
                2 => Some(TerminalLaunchFailureCause::NotADirectory),
                3 => Some(TerminalLaunchFailureCause::DirectoryInaccessible),
                _ => return Err(ProtocolError::InvalidPayload),
            },
        }),
        _ => Err(ProtocolError::InvalidPayload),
    }
}

fn encode_start_failure(payload: &mut Vec<u8>, reason: TerminalStartFailure) {
    match reason {
        TerminalStartFailure::HostUnavailableBeforeHandoff => payload.push(1),
        TerminalStartFailure::HostReportedFailure { host_epoch } => {
            payload.push(2);
            payload.extend_from_slice(&host_epoch.as_bytes());
        }
    }
}

fn decode_start_failure(
    reader: &mut PayloadReader<'_>,
) -> Result<TerminalStartFailure, ProtocolError> {
    match reader.read_u8()? {
        1 => Ok(TerminalStartFailure::HostUnavailableBeforeHandoff),
        2 => Ok(TerminalStartFailure::HostReportedFailure {
            host_epoch: HostEpoch::from_bytes(reader.read_array()?)?,
        }),
        _ => Err(ProtocolError::InvalidPayload),
    }
}

struct PayloadReader<'a> {
    bytes: &'a [u8],
    offset: usize,
}

impl<'a> PayloadReader<'a> {
    /// A reader over a whole record body that carries no leading kind byte —
    /// the dedicated record frames (send request) dispatch on magic instead.
    fn whole(bytes: &'a [u8]) -> Self {
        Self { bytes, offset: 0 }
    }

    fn after_kind(bytes: &'a [u8], expected_kind: u8) -> Result<Self, ProtocolError> {
        if bytes.first().copied() != Some(expected_kind) {
            return Err(ProtocolError::InvalidPayload);
        }
        Ok(Self { bytes, offset: 1 })
    }

    fn read_array<const LENGTH: usize>(&mut self) -> Result<[u8; LENGTH], ProtocolError> {
        self.read_slice(LENGTH)?
            .try_into()
            .map_err(|_error| ProtocolError::InvalidPayload)
    }

    fn read_slice(&mut self, length: usize) -> Result<&'a [u8], ProtocolError> {
        let end = self
            .offset
            .checked_add(length)
            .ok_or(ProtocolError::InvalidPayload)?;
        let value = self
            .bytes
            .get(self.offset..end)
            .ok_or(ProtocolError::InvalidPayload)?;
        self.offset = end;
        Ok(value)
    }

    fn read_u8(&mut self) -> Result<u8, ProtocolError> {
        let [value] = self.read_array()?;
        Ok(value)
    }

    fn read_u16(&mut self) -> Result<u16, ProtocolError> {
        self.read_array().map(u16::from_be_bytes)
    }

    fn read_u32(&mut self) -> Result<u32, ProtocolError> {
        self.read_array().map(u32::from_be_bytes)
    }

    fn read_i32(&mut self) -> Result<i32, ProtocolError> {
        self.read_array().map(i32::from_be_bytes)
    }

    fn read_u64(&mut self) -> Result<u64, ProtocolError> {
        self.read_array().map(u64::from_be_bytes)
    }

    /// Everything not yet read, which ends the payload.
    fn rest(&mut self) -> &'a [u8] {
        let rest = &self.bytes[self.offset..];
        self.offset = self.bytes.len();
        rest
    }

    fn finish(self) -> Result<(), ProtocolError> {
        if self.offset == self.bytes.len() {
            Ok(())
        } else {
            Err(ProtocolError::InvalidPayload)
        }
    }
}

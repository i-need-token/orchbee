//! Reads and writes one bounded OBWP request or response, enforcing exact version, kind,
//! direction, and per-message size limits. It owns no connection, subscription lifetime,
//! deadline, or operation authorization.

use std::{
    fmt,
    io::{self, Read, Write},
};

use crate::{
    command::{
        MAXIMUM_ENCODED_SNAPSHOT_RESULT_BYTES, WorkbenchRequest, WorkbenchResponse,
        parse_workbench_request, parse_workbench_response, serialize_workbench_request,
        serialize_workbench_response,
    },
    contract_error::ContractError,
    validation::MAXIMUM_ENCODED_INTENT_BYTES,
};

pub const WORKBENCH_MAGIC: [u8; 4] = *b"OBWP";
const HEADER_BYTES: usize = 12;
const VERSION: u16 = 1;

#[derive(Debug)]
pub enum WorkbenchWireError {
    Io(io::Error),
    InvalidHeader,
    Contract(ContractError),
}

impl fmt::Display for WorkbenchWireError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Io(error) => error.fmt(formatter),
            Self::InvalidHeader => {
                formatter.write_str("invalid Workbench frame header or direction")
            }
            Self::Contract(error) => error.fmt(formatter),
        }
    }
}

impl std::error::Error for WorkbenchWireError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::Io(error) => Some(error),
            Self::Contract(error) => Some(error),
            Self::InvalidHeader => None,
        }
    }
}

pub fn read_workbench_request(
    reader: &mut impl Read,
) -> Result<WorkbenchRequest, WorkbenchWireError> {
    let (kind, payload) = read_frame(reader, true)?;
    let request = parse_workbench_request(&payload).map_err(WorkbenchWireError::Contract)?;
    if request_kind(&request) != kind {
        return Err(WorkbenchWireError::InvalidHeader);
    }
    Ok(request)
}

pub fn read_workbench_response(
    reader: &mut impl Read,
) -> Result<WorkbenchResponse, WorkbenchWireError> {
    let (kind, payload) = read_frame(reader, false)?;
    let response = parse_workbench_response(&payload).map_err(WorkbenchWireError::Contract)?;
    if response_kind(&response) != kind {
        return Err(WorkbenchWireError::InvalidHeader);
    }
    Ok(response)
}

pub fn write_workbench_request(
    writer: &mut impl Write,
    request: &WorkbenchRequest,
) -> Result<(), WorkbenchWireError> {
    let payload = serialize_workbench_request(request).map_err(WorkbenchWireError::Contract)?;
    write_frame(writer, request_kind(request), &payload)
}

pub fn write_workbench_response(
    writer: &mut impl Write,
    response: &WorkbenchResponse,
) -> Result<(), WorkbenchWireError> {
    let payload = serialize_workbench_response(response).map_err(WorkbenchWireError::Contract)?;
    write_frame(writer, response_kind(response), &payload)
}

fn request_kind(request: &WorkbenchRequest) -> u16 {
    match request {
        WorkbenchRequest::Repositories(_) => 101,
        WorkbenchRequest::Usage(_) => 99,
        WorkbenchRequest::NavigationIcons(_) => 97,
        WorkbenchRequest::Processes(_) => 95,
        WorkbenchRequest::AgentLookup(_) => 93,
        WorkbenchRequest::PageHost(_) => 91,
        WorkbenchRequest::PageOperation(_) => 89,
        WorkbenchRequest::Pages(_) => 87,
        WorkbenchRequest::WorktreeRemovalFacts(_) => 85,
        WorkbenchRequest::MachineRelease(_) => 83,
        WorkbenchRequest::WorkspaceIdle(_) => 81,
        WorkbenchRequest::TerminalRuntime(_) => 77,
        WorkbenchRequest::AgentCatalog(_) => 75,
        WorkbenchRequest::SessionStop(_) => 73,
        WorkbenchRequest::UpdateCheck(_) => 79,
        WorkbenchRequest::TabDuplicate(_) => 69,
        WorkbenchRequest::TabSetClose(_) => 67,
        WorkbenchRequest::CurrentDirectory(_) => 65,
        WorkbenchRequest::AgentIntegration(_) => 63,
        WorkbenchRequest::CloseOperationRead(_) => 61,
        WorkbenchRequest::Settings(_) => 59,
        WorkbenchRequest::PaneGraphics(_) => 57,
        WorkbenchRequest::ConfiguredCommand(_) => 53,
        WorkbenchRequest::Events(_) => 55,
        WorkbenchRequest::WorkspaceGit(_) => 49,
        WorkbenchRequest::AgentView(_) => 47,
        WorkbenchRequest::Plugin(_) => 45,
        WorkbenchRequest::WindowTitle(_) => 43,
        WorkbenchRequest::Notification(_) => 41,
        WorkbenchRequest::Configuration(_) => 39,
        WorkbenchRequest::AgentManifests(_) => 37,
        WorkbenchRequest::PanelAgent(_) => 35,
        WorkbenchRequest::PanelMetadata(_) => 33,
        WorkbenchRequest::WorkspaceMetadata(_) => 31,
        WorkbenchRequest::ClientView(request) if request.carries_attention() => 29,
        WorkbenchRequest::ClientView(request)
            if matches!(
                request.action,
                crate::ClientViewAction::Synchronize {
                    completion: Some(crate::ClientViewCompletion {
                        outcome: crate::ClientViewCompletionOutcome::LayoutRead { .. }
                            | crate::ClientViewCompletionOutcome::WorkspaceViewRead { .. },
                        ..
                    }),
                    ..
                }
            ) =>
        {
            27
        }
        WorkbenchRequest::ClientView(_) => 25,
        WorkbenchRequest::WorkspaceGroupClose(_) => 23,
        WorkbenchRequest::WorktreeQuery(_) => 21,
        WorkbenchRequest::WorktreeOperation(_) => 19,
        WorkbenchRequest::SnapshotRead(_) => 1,
        WorkbenchRequest::Command(_) => 2,
        WorkbenchRequest::TabCloseRead(_) => 5,
        WorkbenchRequest::TabCloseResume(_) => 7,
        WorkbenchRequest::PublicationRead(_) => 9,
        WorkbenchRequest::WorktreeListRead(_) => 11,
        WorkbenchRequest::LaunchProfileCatalogRead(_) => 13,
        WorkbenchRequest::WorkspaceCloseRead(_) => 15,
        WorkbenchRequest::WorkspaceCloseResume(_) => 17,
    }
}

fn response_kind(response: &WorkbenchResponse) -> u16 {
    match response {
        WorkbenchResponse::Repositories(_) => 102,
        WorkbenchResponse::Usage(_) => 100,
        WorkbenchResponse::NavigationIcons(_) => 98,
        WorkbenchResponse::Processes(_) => 96,
        WorkbenchResponse::AgentLookup(_) => 94,
        WorkbenchResponse::PageHost(_) => 92,
        WorkbenchResponse::PageOperation(_) => 90,
        WorkbenchResponse::Pages(_) => 88,
        WorkbenchResponse::WorktreeRemovalFacts(_) => 86,
        WorkbenchResponse::MachineRelease(_) => 84,
        WorkbenchResponse::WorkspaceIdle(_) => 82,
        WorkbenchResponse::TerminalRuntime(_) => 78,
        WorkbenchResponse::AgentCatalog(_) => 76,
        WorkbenchResponse::SessionStop(_) => 74,
        WorkbenchResponse::UpdateCheck(_) => 80,
        WorkbenchResponse::TabDuplicate(_) => 70,
        WorkbenchResponse::TabSetClose(_) => 68,
        WorkbenchResponse::CurrentDirectory(_) => 66,
        WorkbenchResponse::AgentIntegration(_) => 64,
        WorkbenchResponse::CloseOperation(_) => 62,
        WorkbenchResponse::Settings(_) => 60,
        WorkbenchResponse::PaneGraphics(_) => 58,
        WorkbenchResponse::ConfiguredCommand(_) => 54,
        WorkbenchResponse::Events(_) => 56,
        WorkbenchResponse::WorkspaceGit(_) => 50,
        WorkbenchResponse::AgentView(_) => 48,
        WorkbenchResponse::Plugin(_) => 46,
        WorkbenchResponse::WindowTitle(_) => 44,
        WorkbenchResponse::Notification(_) => 42,
        WorkbenchResponse::Configuration(_) => 40,
        WorkbenchResponse::AgentManifests(_) => 38,
        WorkbenchResponse::PanelAgent(_) => 36,
        WorkbenchResponse::PanelMetadata(_) => 34,
        WorkbenchResponse::WorkspaceMetadata(_) => 32,
        WorkbenchResponse::ClientView(result)
            if matches!(&result.outcome,
            crate::ClientViewOutcome::Operation { operation } if matches!(operation.status,
                crate::ClientViewControlStatus::LayoutRead { .. }
                    | crate::ClientViewControlStatus::WorkspaceViewRead { .. })) =>
        {
            28
        }
        WorkbenchResponse::ClientView(_) => 26,
        WorkbenchResponse::WorkspaceGroupClose(_) => 24,
        WorkbenchResponse::WorktreeQuery(_) => 22,
        WorkbenchResponse::WorktreeOperation(_) => 20,
        WorkbenchResponse::Snapshot(_) => 3,
        WorkbenchResponse::Command(_) => 4,
        WorkbenchResponse::TabCloseRead(_) => 6,
        WorkbenchResponse::TabCloseResume(_) => 8,
        WorkbenchResponse::Publication(_) => 10,
        WorkbenchResponse::WorktreeList(_) => 12,
        WorkbenchResponse::LaunchProfileCatalog(_) => 14,
        WorkbenchResponse::WorkspaceCloseRead(_) => 16,
        WorkbenchResponse::WorkspaceCloseResume(_) => 18,
    }
}

fn read_frame(reader: &mut impl Read, request: bool) -> Result<(u16, Vec<u8>), WorkbenchWireError> {
    let mut header = [0; HEADER_BYTES];
    reader
        .read_exact(&mut header)
        .map_err(WorkbenchWireError::Io)?;
    let kind = u16::from_be_bytes([header[6], header[7]]);
    if header[..4] != WORKBENCH_MAGIC
        || u16::from_be_bytes([header[4], header[5]]) != VERSION
        || (request
            && !matches!(
                kind,
                1 | 2
                    | 5
                    | 7
                    | 9
                    | 11
                    | 13
                    | 15
                    | 17
                    | 19
                    | 21
                    | 23
                    | 25
                    | 27
                    | 29
                    | 31
                    | 33
                    | 35
                    | 37
                    | 39
                    | 41
                    | 43
                    | 45
                    | 47
                    | 49
                    | 53
                    | 55
                    | 57
                    | 59
                    | 61
                    | 63
                    | 65
                    | 67
                    | 69
                    | 73
                    | 75
                    | 77
                    | 79
                    | 81
                    | 83
                    | 85
                    | 87
                    | 89
                    | 91
                    | 93
                    | 95
                    | 97
                    | 99
                    | 101
            ))
        || (!request
            && !matches!(
                kind,
                3 | 4
                    | 6
                    | 8
                    | 10
                    | 12
                    | 14
                    | 16
                    | 18
                    | 20
                    | 22
                    | 24
                    | 26
                    | 28
                    | 32
                    | 34
                    | 36
                    | 38
                    | 40
                    | 42
                    | 44
                    | 46
                    | 48
                    | 50
                    | 54
                    | 56
                    | 58
                    | 60
                    | 62
                    | 64
                    | 66
                    | 68
                    | 70
                    | 74
                    | 76
                    | 78
                    | 80
                    | 82
                    | 84
                    | 86
                    | 88
                    | 90
                    | 92
                    | 94
                    | 96
                    | 98
                    | 100
                    | 102
            ))
    {
        return Err(WorkbenchWireError::InvalidHeader);
    }
    let length = u32::from_be_bytes([header[8], header[9], header[10], header[11]]);
    let actual = usize::try_from(length).map_err(|_error| WorkbenchWireError::InvalidHeader)?;
    let maximum = if kind == 59 {
        crate::MAXIMUM_SETTINGS_REQUEST_BYTES
    } else if kind == 60 {
        crate::MAXIMUM_SETTINGS_BYTES
    } else if kind == 57 {
        crate::MAXIMUM_GRAPHICS_REQUEST_BYTES
    } else if kind == 58 {
        crate::MAXIMUM_GRAPHICS_RESULT_BYTES
    } else if matches!(kind, 55 | 56) {
        crate::MAXIMUM_EVENTS_BYTES
    } else if matches!(kind, 53 | 54) {
        crate::MAXIMUM_CONFIGURED_COMMAND_BYTES
    } else if matches!(kind, 49 | 50) {
        crate::MAXIMUM_WORKSPACE_GIT_BYTES
    } else if matches!(kind, 65 | 66) {
        crate::MAXIMUM_CURRENT_DIRECTORY_BYTES
    } else if matches!(kind, 47 | 48) {
        crate::MAXIMUM_AGENT_VIEW_BYTES
    } else if kind == 63 {
        crate::MAXIMUM_ENCODED_AGENT_INTEGRATION_REQUEST_BYTES
    } else if kind == 64 {
        crate::MAXIMUM_ENCODED_AGENT_INTEGRATION_RESULT_BYTES
    } else if kind == 45 {
        crate::MAXIMUM_ENCODED_PLUGIN_REQUEST_BYTES
    } else if kind == 46 {
        crate::MAXIMUM_ENCODED_PLUGIN_RESULT_BYTES
    } else if matches!(kind, 39 | 40) {
        crate::MAXIMUM_CONFIGURATION_BYTES
    } else if kind == 38 {
        crate::MAXIMUM_ENCODED_AGENT_MANIFESTS_BYTES
    } else if kind == 35 {
        crate::MAXIMUM_ENCODED_PANEL_AGENT_REQUEST_BYTES
    } else if kind == 36 {
        crate::MAXIMUM_ENCODED_PANEL_AGENT_RESULT_BYTES
    } else if kind == 34 {
        crate::MAXIMUM_ENCODED_PANEL_METADATA_RESULT_BYTES
    } else if kind == 32 {
        crate::MAXIMUM_ENCODED_WORKSPACE_METADATA_RESULT_BYTES
    } else if matches!(kind, 19 | 20) {
        crate::MAXIMUM_ENCODED_WORKTREE_OPERATION_BYTES
    } else if matches!(kind, 3 | 10) {
        MAXIMUM_ENCODED_SNAPSHOT_RESULT_BYTES
    } else if request && kind == 2 {
        crate::MAXIMUM_ENCODED_LAUNCH_COMMAND_BYTES.max(crate::MAXIMUM_ENCODED_LAYOUT_COMMAND_BYTES)
    } else if matches!(kind, 27 | 28) {
        crate::MAXIMUM_ENCODED_CLIENT_LAYOUT_BYTES
    } else if kind == 29 {
        crate::MAXIMUM_ENCODED_CLIENT_ATTENTION_BYTES
    } else if kind == 26 {
        crate::MAXIMUM_ENCODED_CLIENT_VIEW_RESULT_BYTES
    } else if kind == 24 {
        crate::MAXIMUM_ENCODED_WORKSPACE_GROUP_CLOSE_RESULT_BYTES
    } else if kind == 68 {
        crate::MAXIMUM_ENCODED_TAB_SET_CLOSE_RESULT_BYTES
    } else if kind == 70 {
        crate::MAXIMUM_ENCODED_TAB_DUPLICATE_RESULT_BYTES
    } else if kind == 76 {
        crate::MAXIMUM_ENCODED_AGENT_CATALOG_BYTES
    } else if kind == 22 {
        crate::MAXIMUM_ENCODED_WORKTREE_QUERY_RESULT_BYTES
    } else if kind == 12 {
        crate::MAXIMUM_ENCODED_WORKTREE_LIST_RESULT_BYTES
    } else if kind == 16 {
        crate::MAXIMUM_ENCODED_WORKSPACE_CLOSE_READ_RESULT_BYTES
    } else if kind == 82 {
        crate::MAXIMUM_ENCODED_WORKSPACE_IDLE_RESULT_BYTES
    } else if kind == 78 {
        crate::MAXIMUM_ENCODED_TERMINAL_RUNTIME_RESULT_BYTES
    } else if matches!(kind, 25 | 89) {
        crate::MAXIMUM_ENCODED_WEB_PAGE_REQUEST_BYTES
    } else if kind == 88 {
        crate::MAXIMUM_ENCODED_PAGES_RESULT_BYTES
    } else if kind == 90 {
        crate::MAXIMUM_ENCODED_PAGE_OPERATION_RESULT_BYTES
    } else if kind == 91 {
        crate::MAXIMUM_ENCODED_PAGE_HOST_REQUEST_BYTES
    } else if kind == 92 {
        crate::MAXIMUM_ENCODED_PAGE_HOST_RESULT_BYTES
    } else if kind == 94 {
        crate::MAXIMUM_ENCODED_AGENT_LOOKUP_RESULT_BYTES
    } else if kind == 96 {
        crate::MAXIMUM_ENCODED_PROCESSES_RESULT_BYTES
    } else if kind == 97 {
        crate::MAXIMUM_ENCODED_NAVIGATION_ICONS_REQUEST_BYTES
    } else if kind == 98 {
        crate::MAXIMUM_ENCODED_NAVIGATION_ICONS_RESULT_BYTES
    } else if kind == 99 {
        crate::MAXIMUM_ENCODED_USAGE_REQUEST_BYTES
    } else if kind == 100 {
        crate::MAXIMUM_ENCODED_USAGE_RESULT_BYTES
    } else if kind == 102 {
        crate::MAXIMUM_ENCODED_REPOSITORIES_RESULT_BYTES
    } else {
        MAXIMUM_ENCODED_INTENT_BYTES
    };
    if actual > maximum {
        return Err(WorkbenchWireError::Contract(
            ContractError::EncodedValueTooLarge { actual, maximum },
        ));
    }
    let mut payload = vec![0; actual];
    reader
        .read_exact(&mut payload)
        .map_err(WorkbenchWireError::Io)?;
    Ok((kind, payload))
}

fn write_frame(
    writer: &mut impl Write,
    kind: u16,
    payload: &[u8],
) -> Result<(), WorkbenchWireError> {
    let length =
        u32::try_from(payload.len()).map_err(|_error| WorkbenchWireError::InvalidHeader)?;
    let mut header = [0; HEADER_BYTES];
    header[..4].copy_from_slice(&WORKBENCH_MAGIC);
    header[4..6].copy_from_slice(&VERSION.to_be_bytes());
    header[6..8].copy_from_slice(&kind.to_be_bytes());
    header[8..].copy_from_slice(&length.to_be_bytes());
    writer
        .write_all(&header)
        .and_then(|()| writer.write_all(payload))
        .map_err(WorkbenchWireError::Io)
}

#[cfg(test)]
mod tests;

//! Hands one chunk of a file a Client sends for the terminal one of its viewers shows to the Worker
//! that runs that terminal, which stores it on its own machine. The viewer admits it: the chunk
//! reaches only the Worker incarnation that viewer's binding names, the Worker chooses the folder
//! and the name, and the Server keeps nothing of the file.

use orchbee_capability_node_protocol::{
    FilePathStyle as WorkerPathStyle, FileStageChunk, FileTransferId, OperationId,
    TerminalFileStageOutcome as WorkerOutcome, TerminalFileStageRequest, TerminalViewerRequest,
};
use orchbee_client_server_protocol::{
    FilePathStyle, RequestId, ServerMessage, StoredFilePath, TerminalFileFailedReason as Failed,
    TerminalFileOutcome as Outcome, TerminalFileRejectedReason as Rejected, TerminalFileRequest,
    TerminalFileResult, TerminalFileUnavailableReason as Unavailable,
};

use super::{LocalTerminalService, placement};
use crate::session_coordinator::TargetLifecycle;
use crate::terminal_coordinator::BindingViewerTarget;
use crate::worker_obcn_carrier::{
    WorkerOperationRequest, WorkerOperationResult, WorkerRequestError, WorkerRequestHandle,
};

/// What of the viewer a chunk's attachment names admits it.
pub(super) struct ChunkViewer<'viewer> {
    pub(super) handle: &'viewer WorkerRequestHandle,
    pub(super) target: BindingViewerTarget,
    /// The viewer's request to its Worker, which names that Worker's incarnation.
    pub(super) cleanup: Option<TerminalViewerRequest>,
}

/// Stores `request`'s chunk through `viewer`, the one the request's attachment names among the
/// connection's viewers. Like a paste, it runs on the connection's own dispatcher, and the Client
/// sends a file's next chunk only after this one's answer.
pub(super) fn execute(
    service: &LocalTerminalService,
    viewer: Option<ChunkViewer<'_>>,
    request: TerminalFileRequest,
) -> Outcome {
    let Some((viewer, template)) =
        viewer.and_then(|viewer| viewer.cleanup.map(|template| (viewer, template)))
    else {
        return rejected(Rejected::ViewerUnavailable);
    };
    let Some(chunk) = worker_chunk(request) else {
        return unavailable(Unavailable::TerminalRuntimeUnavailable);
    };
    let command = {
        let Ok(workers) = service.workers.lock() else {
            return unavailable(Unavailable::ServerBusy);
        };
        let current = placement(workers.current_for(viewer.handle).as_ref());
        if !viewer.handle.is_active() || current != placement(Some(viewer.handle)) {
            return unavailable(Unavailable::TerminalRuntimeUnavailable);
        }
        let Ok(mut coordinator) = service.coordinator.lock() else {
            return unavailable(Unavailable::ServerBusy);
        };
        if coordinator.target_lifecycle(viewer.target) != TargetLifecycle::Unfenced
            || !coordinator.binding_viewer_is_current(viewer.target, current)
        {
            return rejected(Rejected::ViewerUnavailable);
        }
        let Some(request_id) = coordinator
            .allocate_identity()
            .and_then(|bytes| OperationId::from_bytes(bytes).ok())
        else {
            return unavailable(Unavailable::ServerBusy);
        };
        TerminalFileStageRequest {
            request_id,
            worker_id: template.worker_id,
            worker_generation: template.worker_generation,
            chunk,
        }
    };
    // Admission above fixes the Worker incarnation; a later binding change never redirects it.
    match viewer
        .handle
        .request(WorkerOperationRequest::FileStage(command))
    {
        Ok(WorkerOperationResult::FileStage(result)) => match result.outcome {
            WorkerOutcome::Accepted => Outcome::Accepted {},
            WorkerOutcome::Stored { path, style } => StoredFilePath::new(path.as_str().to_owned())
                .map_or(Outcome::OutcomeUnknown {}, |path| Outcome::Stored {
                    path,
                    path_style: match style {
                        WorkerPathStyle::Posix => FilePathStyle::Posix,
                        WorkerPathStyle::Windows => FilePathStyle::Windows,
                    },
                }),
            WorkerOutcome::OutOfOrder => rejected(Rejected::OutOfOrder),
            WorkerOutcome::NoSpace => Outcome::Failed {
                reason: Failed::NoSpace,
            },
            WorkerOutcome::NotWritten => Outcome::Failed {
                reason: Failed::NotWritten,
            },
            WorkerOutcome::WorkerUnavailable => {
                unavailable(Unavailable::TerminalRuntimeUnavailable)
            }
        },
        Ok(_) => Outcome::OutcomeUnknown {},
        Err(WorkerRequestError::Backpressure) => unavailable(Unavailable::ServerBusy),
        Err(WorkerRequestError::PostDeliveryOutcomeUnknown(_)) => Outcome::OutcomeUnknown {},
        // The carrier checks the result kind; other transport failures mean no receipt.
        Err(_) => unavailable(Unavailable::TerminalRuntimeUnavailable),
    }
}

/// The chunk as the Worker reads it. Both protocols bound it alike, so it always converts.
fn worker_chunk(request: TerminalFileRequest) -> Option<FileStageChunk> {
    let transfer = u128::from_str_radix(request.transfer_id().as_str(), 16).ok()?;
    let transfer_id = FileTransferId::from_bytes(transfer.to_be_bytes()).ok()?;
    let (offset, size) = (request.offset(), request.size());
    let (name, media_type, content) = request.into_file_parts();
    FileStageChunk::new(transfer_id, offset, size, name, media_type, content).ok()
}

/// The Server's answer to one chunk.
pub(super) fn result(request_id: &RequestId, outcome: Outcome) -> ServerMessage {
    ServerMessage::TerminalFileResult(TerminalFileResult::new(request_id.clone(), outcome))
}

pub(super) const fn rejected(reason: Rejected) -> Outcome {
    Outcome::Rejected { reason }
}

pub(super) const fn unavailable(reason: Unavailable) -> Outcome {
    Outcome::Unavailable { reason }
}

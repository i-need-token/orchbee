//! Hands one chunk of a file a Client sends for the terminal one of its viewers shows to the Worker
//! that runs that terminal, which stores it on its own machine. The viewer admits it: the chunk
//! reaches only the Worker incarnation that viewer's binding names, the Worker chooses the folder
//! and the name, and the Server keeps nothing of the file. A file for the first message of an Agent
//! that has no terminal yet goes the same way to the Worker of the machine its draft starts on. The
//! chunk goes in pieces, behind everything else on that Worker's wire, and the connection serves on
//! meanwhile, so a file on a slow link holds back no terminal.

use std::sync::{Arc, Mutex, PoisonError};

use orchbee_capability_node_protocol::{
    FilePathStyle as WorkerPathStyle, FileStageChunk, FileTransferId, OperationId,
    TerminalFileStageOutcome as WorkerOutcome, TerminalFileStageRequest, TerminalViewerRequest,
};
use orchbee_client_server_protocol::{
    FilePathStyle, RequestId, ServerMessage, StoredFilePath, TerminalFileFailedReason as Failed,
    TerminalFileOutcome as Outcome, TerminalFileRejectedReason as Rejected, TerminalFileRequest,
    TerminalFileResult, TerminalFileUnavailableReason as Unavailable,
};

use orchbee_workbench_protocol::{TerminalPresentationId, WorkbenchCommandUnavailableReason};

use super::{LocalTerminalService, placement};
use crate::session_coordinator::{SessionCoordinator, TargetLifecycle};
use crate::terminal_coordinator::{BindingViewerTarget, WorkerPlacement};
use crate::worker_obcn_carrier::{
    CompletionEffect, FILE_PIECE_BYTES, WorkerOperationResult, WorkerRequestError,
    WorkerRequestHandle,
};

/// What of the viewer a chunk's attachment names admits it.
pub(super) struct ChunkViewer<'viewer> {
    pub(super) handle: &'viewer WorkerRequestHandle,
    pub(super) target: BindingViewerTarget,
    /// The viewer's request to its Worker, which names that Worker's incarnation.
    pub(super) cleanup: Option<TerminalViewerRequest>,
}

/// Stores `request`'s chunk through `viewer`, the one the request's attachment names among the
/// connection's viewers, or without one on the machine of the draft it names, and gives the outcome
/// to `answer`, once: before this returns when nothing was sent, else on the thread that reads the
/// Worker's answers, which `answer` must not hold up. The Client sends a file's next chunk only
/// after this one's answer.
pub(super) fn store(
    service: &LocalTerminalService,
    viewer: Option<ChunkViewer<'_>>,
    request: TerminalFileRequest,
    answer: impl FnOnce(Outcome) + Send + 'static,
) {
    let answer = Arc::new(ChunkAnswer(Mutex::new(Some(Box::new(answer)))));
    let sent = match viewer {
        Some(viewer) => send(service, &viewer, request, &answer),
        None => send_for_draft(service, request, &answer),
    };
    if let Err(outcome) = sent {
        answer.give(outcome);
    }
}

/// The one answer to a chunk whose pieces the Worker answers one by one: its answer to the first
/// piece that it did not simply take, else to the last piece.
struct ChunkAnswer(Mutex<Option<Answer>>);
type Answer = Box<dyn FnOnce(Outcome) + Send>;

impl ChunkAnswer {
    /// Gives `outcome`, unless the chunk was answered before.
    fn give(&self, outcome: Outcome) {
        let answer = self.0.lock().unwrap_or_else(PoisonError::into_inner).take();
        if let Some(answer) = answer {
            answer(outcome);
        }
    }
}

/// Sends the pieces of `request`'s chunk through `viewer`, whose answers go to `answer`, or states
/// why none was.
fn send(
    service: &LocalTerminalService,
    viewer: &ChunkViewer<'_>,
    request: TerminalFileRequest,
    answer: &Arc<ChunkAnswer>,
) -> Result<(), Outcome> {
    let template = viewer
        .cleanup
        .ok_or(rejected(Rejected::ViewerUnavailable))?;
    let pieces =
        worker_pieces(request).ok_or(unavailable(Unavailable::TerminalRuntimeUnavailable))?;
    let pieces = {
        let Ok(workers) = service.workers.lock() else {
            return Err(unavailable(Unavailable::ServerBusy));
        };
        let current = placement(workers.current_for(viewer.handle).as_ref());
        if !viewer.handle.is_active() || current != placement(Some(viewer.handle)) {
            return Err(unavailable(Unavailable::TerminalRuntimeUnavailable));
        }
        let Ok(mut coordinator) = service.coordinator.lock() else {
            return Err(unavailable(Unavailable::ServerBusy));
        };
        if coordinator.target_lifecycle(viewer.target) != TargetLifecycle::Unfenced
            || !coordinator.binding_viewer_is_current(viewer.target, current)
        {
            return Err(rejected(Rejected::ViewerUnavailable));
        }
        named(&mut coordinator, pieces)?
    };
    // Admission above fixes the Worker incarnation; a later binding change never redirects it.
    let worker = WorkerPlacement {
        worker_id: template.worker_id,
        generation: template.worker_generation,
    };
    carry(viewer.handle, worker, pieces, answer)
}

/// Sends the pieces of `request`'s chunk to the machine the draft of an Agent's start begins on,
/// whose Presentation the request's attachment names in a viewer's place. Each chunk finds the draft
/// again, so a file ends with the draft, or with its start, whose terminal then takes files.
fn send_for_draft(
    service: &LocalTerminalService,
    request: TerminalFileRequest,
    answer: &Arc<ChunkAnswer>,
) -> Result<(), Outcome> {
    let presentation = TerminalPresentationId::parse(request.attachment_id().as_str())
        .map_err(|_| rejected(Rejected::ViewerUnavailable))?;
    let pieces =
        worker_pieces(request).ok_or(unavailable(Unavailable::TerminalRuntimeUnavailable))?;
    let (machine, pieces) = {
        let Ok(mut coordinator) = service.coordinator.lock() else {
            return Err(unavailable(Unavailable::ServerBusy));
        };
        let machine = coordinator
            .agent_draft_machine(&presentation)
            .ok_or(rejected(Rejected::ViewerUnavailable))?;
        (machine, named(&mut coordinator, pieces)?)
    };
    let reached = Arc::clone(answer);
    service
        .when_reached(&machine, move |handle| {
            let sent = handle
                .map_err(|reason| match reason {
                    WorkbenchCommandUnavailableReason::ServerBusy => {
                        unavailable(Unavailable::ServerBusy)
                    }
                    _ => unavailable(Unavailable::TerminalRuntimeUnavailable),
                })
                .and_then(|handle| {
                    let worker = placement(Some(&handle))
                        .ok_or(unavailable(Unavailable::TerminalRuntimeUnavailable))?;
                    carry(&handle, worker, pieces, &reached)
                });
            if let Err(outcome) = sent {
                reached.give(outcome);
            }
        })
        .map_err(|_| unavailable(Unavailable::ServerBusy))
}

/// Each of `pieces` with the id of the request that carries it.
fn named(
    coordinator: &mut SessionCoordinator,
    pieces: Vec<FileStageChunk>,
) -> Result<Vec<(OperationId, FileStageChunk)>, Outcome> {
    pieces
        .into_iter()
        .map(|piece| {
            let id = OperationId::from_bytes(coordinator.allocate_identity()?).ok()?;
            Some((id, piece))
        })
        .collect::<Option<_>>()
        .ok_or(unavailable(Unavailable::ServerBusy))
}

/// Has `handle`'s Worker, which is `worker`, store `pieces`, the whole of one chunk, whose answers
/// go to `answer`.
fn carry(
    handle: &WorkerRequestHandle,
    worker: WorkerPlacement,
    pieces: Vec<(OperationId, FileStageChunk)>,
    answer: &Arc<ChunkAnswer>,
) -> Result<(), Outcome> {
    let last = pieces.len() - 1;
    let pieces = pieces.into_iter().enumerate().map(|(index, piece)| {
        let (request_id, chunk) = piece;
        let piece = TerminalFileStageRequest {
            request_id,
            worker_id: worker.worker_id,
            worker_generation: worker.generation,
            chunk,
        };
        let answer = Arc::clone(answer);
        let effect = CompletionEffect::new(move |result| {
            let outcome = outcome(result);
            if index == last || outcome != (Outcome::Accepted {}) {
                answer.give(outcome);
            }
        });
        (piece, effect)
    });
    handle
        .file_in_background(pieces)
        .map_err(|error| failure(&error))
}

/// What the Worker's answer to one piece says of the chunk.
fn outcome(result: &Result<WorkerOperationResult, WorkerRequestError>) -> Outcome {
    let result = match result {
        Ok(WorkerOperationResult::FileStage(result)) => result,
        Ok(_) => return Outcome::OutcomeUnknown {},
        Err(error) => return failure(error),
    };
    match &result.outcome {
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
        WorkerOutcome::WorkerUnavailable => unavailable(Unavailable::TerminalRuntimeUnavailable),
    }
}

/// What a request the wire could not carry out says of the chunk.
fn failure(error: &WorkerRequestError) -> Outcome {
    match error {
        WorkerRequestError::Backpressure => unavailable(Unavailable::ServerBusy),
        WorkerRequestError::PostDeliveryOutcomeUnknown(_) => Outcome::OutcomeUnknown {},
        // The carrier checks the result kind; other transport failures mean no receipt.
        _ => unavailable(Unavailable::TerminalRuntimeUnavailable),
    }
}

/// The chunk in the pieces its Worker's wire takes. Both protocols bound a chunk alike, so it
/// always converts.
fn worker_pieces(request: TerminalFileRequest) -> Option<Vec<FileStageChunk>> {
    let transfer = u128::from_str_radix(request.transfer_id().as_str(), 16).ok()?;
    let transfer_id = FileTransferId::from_bytes(transfer.to_be_bytes()).ok()?;
    let (mut offset, size) = (request.offset(), request.size());
    let (name, media_type, content) = request.into_file_parts();
    let mut pieces = Vec::with_capacity(content.len().div_ceil(FILE_PIECE_BYTES).max(1));
    let mut left = content.as_slice();
    // An empty file has one empty piece.
    loop {
        let (piece, rest) = left.split_at(left.len().min(FILE_PIECE_BYTES));
        pieces.push(
            FileStageChunk::new(
                transfer_id,
                offset,
                size,
                name.clone(),
                media_type.clone(),
                piece.to_vec(),
            )
            .ok()?,
        );
        if rest.is_empty() {
            return Some(pieces);
        }
        offset += u64::try_from(piece.len()).ok()?;
        left = rest;
    }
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

//! Routes existing-viewer controls to the pinned Worker and validates correlated record
//! targets, feedback, and row detail before returning them. It neither renders the opaque
//! records nor rebinds a viewer to a replacement terminal.

use super::{
    Action, LocalTerminalConnection, Outcome, Rejected, TargetLifecycle, TerminalViewerRequest,
    Unavailable, ViewerAttachment, ViewerRejection, WorkerAction, WorkerOperationRequest,
    WorkerOperationResult, WorkerOutcome, WorkerRequest, WorkerRequestError, rejected,
    snapshot_reason, unavailable,
};
use crate::session_coordinator::resolve_unverified_rows;
use crate::viewer_ready::{PushedFailure, PushedPoll, PushedViewer};
use crate::worker_obcn_carrier::CompletionEffect;
use orchbee_capability_node_protocol::{
    OperationId, ViewerHistoryDemand as WorkerHistoryDemand,
    ViewerProjectionDemand as WorkerProjectionDemand, ViewerRowDetail as WorkerRowDetail,
    ViewerRowsRejectedReason as WorkerRowsRejectedReason,
    ViewerSelectionCommand as WorkerSelectionCommand,
    ViewerSelectionExportCancelReason as WorkerSelectionExportCancelReason,
    ViewerSelectionExportFormat as WorkerSelectionExportFormat,
    ViewerSelectionGestureAction as WorkerSelectionGestureAction,
    ViewerSelectionGestureGeometry as WorkerSelectionGestureGeometry,
    ViewerSelectionGesturePosition as WorkerSelectionGesturePosition,
    ViewerSelectionPoint as WorkerSelectionPoint,
    ViewerSelectionViewportPoint as WorkerSelectionViewportPoint,
    ViewportRowOrigin as WorkerViewportRowOrigin,
};
use orchbee_client_server_protocol::{
    HistoryDemand, ProjectionDemand, ViewerRowDetail, ViewerRowsRejectedReason,
    ViewerSelectionCommand, ViewerSelectionExportCancelReason, ViewerSelectionExportFormat,
    ViewerSelectionGestureAction, ViewerSelectionPoint, ViewportRowOrigin,
};
use orchbee_terminal_protocol::{
    CURRENT_PROTOCOL_VERSION, ConnectionControl, CorrelationId, DecodedEnvelope, HistoryControl,
    MAXIMUM_CONTROL_JSON_BYTES, MessageRole, PayloadEncoding, RowWindowDetail, SelectionControl,
    SelectionExportControl, SelectionExportFormat, SelectionExportStatus,
    TRANSPORT_ENVELOPE_HEADER_BYTES, TerminalEffectEvent, TerminalLaunchKind, TerminalProcessInfo,
    decode_connection_control, decode_history_control, decode_selection_control,
    decode_selection_export_chunk_route, decode_selection_export_control,
    decode_terminal_effect_event, decode_transport_envelope, inspect_terminal_row_window_route,
};
use std::sync::Arc;

/// The largest process record accepted from a Worker or relayed to a Client.
const MAXIMUM_PROCESS_RECORD_BYTES: usize =
    TRANSPORT_ENVELOPE_HEADER_BYTES + MAXIMUM_CONTROL_JSON_BYTES;

impl LocalTerminalConnection<'_> {
    pub(super) fn execute_viewer(&mut self, request: &TerminalViewerRequest) -> Outcome {
        match request.action() {
            Action::Attach {
                terminal_create_request_id,
            } => {
                if !self.admit_viewer_slot() {
                    return unavailable(Unavailable::ServerBusy);
                }
                let issued = self.service.issue_viewer(terminal_create_request_id);
                return self.attach(issued);
            }
            Action::AttachBinding {
                session_id,
                worker_id,
                terminal_id,
            } => {
                if !self.admit_viewer_slot() {
                    return unavailable(Unavailable::ServerBusy);
                }
                let issued =
                    self.service
                        .issue_binding_viewer(session_id, worker_id, terminal_id, None);
                return self.attach(issued);
            }
            Action::Poll { .. }
            | Action::ReadProcessInfo { .. }
            | Action::FrameApplied { .. }
            | Action::NeedSnapshot { .. }
            | Action::ReadRows { .. }
            | Action::SetProjectionDemand { .. }
            | Action::SetHistoryDemand { .. }
            | Action::ReadViewportRows { .. }
            | Action::RowsApplied { .. }
            | Action::HistoryObserved { .. }
            | Action::SelectionGesture { .. }
            | Action::SelectionCommand { .. }
            | Action::SelectionExport { .. }
            | Action::SelectionExportChunkApplied { .. }
            | Action::SelectionExportCancel { .. }
            | Action::Detach { .. } => {}
        }
        let index = request.action().attachment_id().and_then(|attachment_id| {
            self.viewers.iter().position(|entry| {
                entry
                    .as_ref()
                    .is_some_and(|viewer| &viewer.attachment_id == attachment_id)
            })
        });
        let Some(index) = index else {
            return if matches!(request.action(), Action::Detach { .. }) {
                Outcome::Detached {}
            } else {
                rejected(Rejected::TerminalUnavailable)
            };
        };
        let Some(viewer) = self.viewers[index].as_mut() else {
            unreachable!("selected occupied viewer slot")
        };
        if self.service.target_lifecycle(viewer.target) == Some(TargetLifecycle::Disposed)
            || !self.service.viewer_worker_is_current(&viewer.handle)
        {
            return self.release_viewer(index, request.action());
        }
        let pushed = viewer.pushed().cloned();
        // A pushed viewer's Poll that only the Worker can answer.
        let mut forwarded = None;
        if let Some(pushed) = &pushed {
            // A request the Server sent for this viewer on its own failed; this request settles it.
            if !matches!(request.action(), Action::Detach { .. })
                && let Some(failure) = pushed.take_failure()
            {
                return self.settle_pushed(index, request.action(), failure);
            }
            if matches!(request.action(), Action::Poll { .. }) {
                match pushed.poll(viewer.projection.client()) {
                    PushedPoll::Failed(failure) => {
                        return self.settle_pushed(index, request.action(), failure);
                    }
                    PushedPoll::Record(record) => {
                        if !valid_poll_record(viewer, &record) {
                            return self.release_viewer(index, request.action());
                        }
                        follow_pushed_record(self.service, viewer, pushed, &record);
                        return Outcome::Record(record);
                    }
                    PushedPoll::Empty => return Outcome::Empty {},
                    // Only the Worker can answer this Poll, which also shows it the viewer's
                    // record taken.
                    PushedPoll::Forward => forwarded = Some(Arc::clone(pushed)),
                }
            }
        }
        // A pending frame flight no longer short-circuits Poll: the Worker
        // still holds the frame record until its feedback, while queued
        // HistoryChanged events stay deliverable through the same action.
        let feedback = matches!(
            request.action(),
            Action::FrameApplied { .. } | Action::NeedSnapshot { .. }
        );
        if feedback && !viewer.projection.accepts_feedback(request.action()) {
            return rejected(Rejected::FeedbackMismatch);
        }
        let Some(request_id) = self.service.next_viewer_operation() else {
            return busy(forwarded.as_deref());
        };
        let Some(template) = viewer.cleanup else {
            return unavailable(Unavailable::TerminalRuntimeUnavailable);
        };
        let action = match request.action() {
            Action::Poll { .. } => WorkerAction::Poll,
            Action::Detach { .. } => WorkerAction::Detach,
            Action::FrameApplied {
                sequence,
                generation,
                revision,
                ..
            } => WorkerAction::FrameApplied {
                sequence: *sequence,
                generation: *generation,
                revision: *revision,
            },
            Action::NeedSnapshot {
                sequence, reason, ..
            } => WorkerAction::NeedSnapshot {
                sequence: *sequence,
                reason: snapshot_reason(*reason),
            },
            Action::ReadProcessInfo { .. } => WorkerAction::ReadProcessInfo,
            Action::ReadRows {
                detail,
                start_row,
                row_count,
                revision,
                generation,
                request_sequence,
                maximum_bytes,
                ..
            } => WorkerAction::ReadRows {
                detail: match detail {
                    ViewerRowDetail::Text => WorkerRowDetail::Text,
                    ViewerRowDetail::Render => WorkerRowDetail::Render,
                },
                start_row: *start_row,
                row_count: *row_count,
                revision: *revision,
                generation: *generation,
                request_sequence: *request_sequence,
                maximum_bytes: *maximum_bytes,
            },
            Action::SetProjectionDemand { demand, .. } => WorkerAction::SetProjectionDemand {
                demand: match demand {
                    ProjectionDemand::Active => WorkerProjectionDemand::Active,
                    ProjectionDemand::Paused => WorkerProjectionDemand::Paused,
                },
            },
            Action::SetHistoryDemand { demand, .. } => WorkerAction::SetHistoryDemand {
                demand: match demand {
                    HistoryDemand::FollowingBottom => WorkerHistoryDemand::FollowingBottom,
                    HistoryDemand::ViewingHistory => WorkerHistoryDemand::ViewingHistory,
                },
            },
            Action::ReadViewportRows {
                detail,
                origin,
                row_count,
                revision,
                generation,
                request_sequence,
                maximum_bytes,
                ..
            } => WorkerAction::ReadViewportRows {
                detail: match detail {
                    ViewerRowDetail::Text => WorkerRowDetail::Text,
                    ViewerRowDetail::Render => WorkerRowDetail::Render,
                },
                origin: match origin {
                    ViewportRowOrigin::Tail { rows_before } => WorkerViewportRowOrigin::Tail {
                        rows_before: *rows_before,
                    },
                    ViewportRowOrigin::Committed { delta } => {
                        WorkerViewportRowOrigin::Committed { delta: *delta }
                    }
                    ViewportRowOrigin::Absolute { row } => {
                        WorkerViewportRowOrigin::Absolute { row: *row }
                    }
                },
                row_count: *row_count,
                revision: *revision,
                generation: *generation,
                request_sequence: *request_sequence,
                maximum_bytes: *maximum_bytes,
            },
            Action::RowsApplied {
                request_sequence,
                generation,
                revision,
                ..
            } => WorkerAction::RowsApplied {
                request_sequence: *request_sequence,
                generation: *generation,
                revision: *revision,
            },
            Action::HistoryObserved {
                sequence,
                generation,
                revision,
                ..
            } => WorkerAction::HistoryObserved {
                sequence: *sequence,
                generation: *generation,
                revision: *revision,
            },
            Action::SelectionGesture {
                generation,
                gesture,
                ..
            } => WorkerAction::SelectionGesture {
                generation: *generation,
                gesture: worker_selection_gesture(*gesture),
            },
            Action::SelectionCommand {
                generation,
                revision,
                command,
                ..
            } => WorkerAction::SelectionCommand {
                generation: *generation,
                revision: *revision,
                command: worker_selection_command(*command),
            },
            Action::SelectionExport {
                export_sequence,
                format,
                ..
            } => WorkerAction::SelectionExport {
                export_sequence: *export_sequence,
                format: worker_selection_export_format(*format),
            },
            Action::SelectionExportChunkApplied {
                export_sequence,
                chunk_sequence,
                ..
            } => WorkerAction::SelectionExportChunkApplied {
                export_sequence: *export_sequence,
                chunk_sequence: *chunk_sequence,
            },
            Action::SelectionExportCancel {
                export_sequence,
                reason,
                ..
            } => WorkerAction::SelectionExportCancel {
                export_sequence: *export_sequence,
                reason: worker_selection_export_cancel_reason(*reason),
            },
            Action::Attach { .. } | Action::AttachBinding { .. } => {
                unreachable!("attach is handled before existing-viewer operations")
            }
        };
        let process_started = std::time::Instant::now();
        let worker_request = WorkerOperationRequest::Viewer(WorkerRequest {
            request_id,
            action,
            ..template
        });
        // A pushed viewer's feedback, which its projection has already judged, is answered at
        // once. The Worker hears it in wire order, and a refusal reaches the Client's next request.
        // A record that waited for it is the Client's to poll now.
        if feedback && let Some(pushed) = &pushed {
            let mailbox = Arc::clone(pushed);
            let sent = viewer.handle.feedback_in_background(
                worker_request,
                CompletionEffect::new(move |result| match result {
                    Ok(WorkerOperationResult::Viewer(result))
                        if matches!(result.outcome, WorkerOutcome::FeedbackAccepted) => {}
                    Ok(WorkerOperationResult::Viewer(result))
                        if matches!(
                            result.outcome,
                            WorkerOutcome::Rejected(ViewerRejection::HostRejected)
                        ) =>
                    {
                        mailbox.fail(PushedFailure::HostRejected);
                    }
                    _ => mailbox.fail(PushedFailure::Lost),
                }),
            );
            return match sent {
                Ok(()) => {
                    viewer.projection.complete_feedback(request.action());
                    pushed.feedback_taken();
                    Outcome::FeedbackAccepted {}
                }
                Err(WorkerRequestError::Backpressure) => unavailable(Unavailable::ServerBusy),
                Err(_) => self.release_viewer(index, request.action()),
            };
        }
        let completion = match &pushed {
            // The Worker abandons its frame slot with a pause, so the slot's record still waiting
            // here goes with it before anything the Worker pushes after the pause arrives.
            Some(pushed)
                if matches!(
                    request.action(),
                    Action::SetProjectionDemand {
                        demand: ProjectionDemand::Paused,
                        ..
                    }
                ) =>
            {
                let mailbox = Arc::clone(pushed);
                viewer.handle.request_with_effect(
                    worker_request,
                    CompletionEffect::new(move |result| {
                        if matches!(
                            result,
                            Ok(WorkerOperationResult::Viewer(result))
                                if matches!(result.outcome, WorkerOutcome::FeedbackAccepted)
                        ) {
                            mailbox.drop_slot_records();
                        }
                    }),
                )
            }
            _ => viewer.handle.request(worker_request),
        };
        if !self.service.viewer_worker_is_current(&viewer.handle) {
            return self.release_viewer(index, request.action());
        }
        match completion {
            Ok(WorkerOperationResult::Viewer(result)) => match result.outcome {
                WorkerOutcome::Empty => Outcome::Empty {},
                WorkerOutcome::Record(mut record) => {
                    // Row-read and correlated selection responses validate
                    // against their issued request and pinned attachment rather
                    // than the frame projection. Poll may carry history and
                    // selection and pane-effect events through their dedicated routes; every
                    // other record remains projection-owned. A record on the
                    // wrong action is therefore still a strict route violation.
                    let accepted = match request.action() {
                        Action::ReadProcessInfo { .. } => valid_process_record(
                            viewer,
                            request_id,
                            &mut record,
                            self.managed_fish,
                            process_started,
                        ),
                        Action::ReadRows { .. } => {
                            valid_rows_record(request.action(), viewer, request_id, &record)
                        }
                        Action::ReadViewportRows { .. } => valid_viewport_rows_record(
                            request.action(),
                            viewer,
                            request_id,
                            &record,
                        ),
                        Action::SelectionGesture { .. }
                        | Action::SelectionCommand { .. }
                        | Action::SelectionExport { .. }
                        | Action::SelectionExportChunkApplied { .. }
                        | Action::SelectionExportCancel { .. } => valid_selection_action_record(
                            request.action(),
                            viewer,
                            request_id,
                            &record,
                        ),
                        Action::Poll { .. } => valid_poll_record(viewer, &record),
                        // Only the selected viewer actions produce the specialized record or feedback checked here.
                        _ => viewer.projection.receive(&record).is_ok(),
                    };
                    if accepted {
                        if let Some(pushed) = &pushed
                            && matches!(request.action(), Action::Poll { .. })
                        {
                            follow_pushed_record(self.service, viewer, pushed, &record);
                        }
                        Outcome::Record(record)
                    } else {
                        self.release_viewer(index, request.action())
                    }
                }
                WorkerOutcome::RowsRejected(reason) => {
                    // A typed row rejection answers the read without disturbing
                    // the healthy viewer; the carrier already proved the pairing,
                    // and any other action turns it into a viewer violation.
                    if matches!(
                        request.action(),
                        Action::ReadRows { .. } | Action::ReadViewportRows { .. }
                    ) {
                        Outcome::RowsRejected {
                            reason: rows_rejected_reason(reason),
                        }
                    } else {
                        self.release_viewer(index, request.action())
                    }
                }
                WorkerOutcome::FeedbackAccepted => {
                    if matches!(
                        request.action(),
                        Action::SetProjectionDemand {
                            demand: ProjectionDemand::Paused,
                            ..
                        }
                    ) {
                        viewer.projection.paused();
                    }
                    if matches!(
                        request.action(),
                        Action::FrameApplied { .. } | Action::NeedSnapshot { .. }
                    ) {
                        viewer.projection.complete_feedback(request.action());
                    }
                    if matches!(
                        request.action(),
                        Action::FrameApplied { .. }
                            | Action::NeedSnapshot { .. }
                            | Action::SetProjectionDemand { .. }
                            | Action::SetHistoryDemand { .. }
                            | Action::RowsApplied { .. }
                            | Action::HistoryObserved { .. }
                            | Action::SelectionExportChunkApplied { .. }
                    ) {
                        Outcome::FeedbackAccepted {}
                    } else {
                        self.release_viewer(index, request.action())
                    }
                }
                WorkerOutcome::Detached => {
                    viewer.cleanup = None;
                    self.viewers[index].take();
                    Outcome::Detached {}
                }
                WorkerOutcome::Rejected(ViewerRejection::FeedbackMismatch) => {
                    rejected(Rejected::FeedbackMismatch)
                }
                // Nothing reached the Host and the viewer stays as it was, so the Client may send
                // the request again; a Detach still releases its slot.
                WorkerOutcome::Rejected(ViewerRejection::HostBusy)
                    if !matches!(request.action(), Action::Detach { .. }) =>
                {
                    busy(forwarded.as_deref())
                }
                WorkerOutcome::Rejected(ViewerRejection::HostRejected)
                    if matches!(
                        request.action(),
                        Action::SetProjectionDemand { .. }
                            | Action::SetHistoryDemand { .. }
                            | Action::RowsApplied { .. }
                            | Action::HistoryObserved { .. }
                            | Action::SelectionGesture { .. }
                            | Action::SelectionCommand { .. }
                            | Action::SelectionExport { .. }
                            | Action::SelectionExportChunkApplied { .. }
                            | Action::SelectionExportCancel { .. }
                    ) =>
                {
                    rejected(Rejected::HostRejected)
                }
                // The Worker may have closed this viewer while containing the Host's answer, so the
                // slot goes with it; the Client hears the Host's refusal and attaches again.
                WorkerOutcome::Rejected(ViewerRejection::HostRejected)
                    if !matches!(request.action(), Action::Detach { .. }) =>
                {
                    self.viewers[index].take();
                    rejected(Rejected::HostRejected)
                }
                WorkerOutcome::Rejected(_)
                | WorkerOutcome::Attached
                | WorkerOutcome::LifecycleObserved { .. }
                | WorkerOutcome::LocalTime(..)
                | WorkerOutcome::Sampled(..)
                | WorkerOutcome::FrameSuperseded
                | WorkerOutcome::FrameUnchanged => self.release_viewer(index, request.action()),
            },
            Err(WorkerRequestError::Backpressure) => busy(forwarded.as_deref()),
            _ => self.release_viewer(index, request.action()),
        }
    }

    /// Settles a failed request the Server sent for a pushed viewer as that request's own failure
    /// would have been settled.
    fn settle_pushed(&mut self, index: usize, action: &Action, failure: PushedFailure) -> Outcome {
        match failure {
            PushedFailure::HostRejected => {
                self.viewers[index].take();
                rejected(Rejected::HostRejected)
            }
            PushedFailure::Lost => self.release_viewer(index, action),
        }
    }

    /// The released slot settles a Detach, since a retry would find it absent; any other
    /// action finds the runtime gone. The slot's Drop owns the remaining Worker cleanup.
    fn release_viewer(&mut self, index: usize, action: &Action) -> Outcome {
        self.viewers[index].take();
        if matches!(action, Action::Detach { .. }) {
            Outcome::Detached {}
        } else {
            unavailable(Unavailable::TerminalRuntimeUnavailable)
        }
    }
}

const fn worker_selection_gesture(
    gesture: ViewerSelectionGestureAction,
) -> WorkerSelectionGestureAction {
    match gesture {
        ViewerSelectionGestureAction::Start {
            click_count,
            point,
            position,
            select_output,
        } => WorkerSelectionGestureAction::Start {
            click_count,
            point: WorkerSelectionViewportPoint {
                column: point.column,
                row: point.row,
            },
            position: WorkerSelectionGesturePosition {
                x: position.x,
                y: position.y,
            },
            select_output,
        },
        ViewerSelectionGestureAction::Update {
            geometry,
            point,
            position,
            rectangle,
        } => WorkerSelectionGestureAction::Update {
            geometry: WorkerSelectionGestureGeometry {
                cell_width: geometry.cell_width,
                columns: geometry.columns,
                padding_left: geometry.padding_left,
                screen_height: geometry.screen_height,
            },
            point: WorkerSelectionViewportPoint {
                column: point.column,
                row: point.row,
            },
            position: WorkerSelectionGesturePosition {
                x: position.x,
                y: position.y,
            },
            rectangle,
        },
        ViewerSelectionGestureAction::End { point } => WorkerSelectionGestureAction::End {
            point: WorkerSelectionViewportPoint {
                column: point.column,
                row: point.row,
            },
        },
        ViewerSelectionGestureAction::Cancel => WorkerSelectionGestureAction::Cancel,
    }
}

const fn worker_selection_point(point: ViewerSelectionPoint) -> WorkerSelectionPoint {
    WorkerSelectionPoint {
        column: point.column,
        row: point.row,
    }
}

const fn worker_selection_command(command: ViewerSelectionCommand) -> WorkerSelectionCommand {
    match command {
        ViewerSelectionCommand::Clear => WorkerSelectionCommand::Clear,
        ViewerSelectionCommand::SelectAll => WorkerSelectionCommand::SelectAll,
        ViewerSelectionCommand::SetRange {
            end,
            rectangle,
            start,
        } => WorkerSelectionCommand::SetRange {
            end: worker_selection_point(end),
            rectangle,
            start: worker_selection_point(start),
        },
        ViewerSelectionCommand::SelectOutput { point } => WorkerSelectionCommand::SelectOutput {
            point: worker_selection_point(point),
        },
    }
}

const fn worker_selection_export_format(
    format: ViewerSelectionExportFormat,
) -> WorkerSelectionExportFormat {
    match format {
        ViewerSelectionExportFormat::Plain => WorkerSelectionExportFormat::Plain,
    }
}

const fn worker_selection_export_cancel_reason(
    reason: ViewerSelectionExportCancelReason,
) -> WorkerSelectionExportCancelReason {
    match reason {
        ViewerSelectionExportCancelReason::ClipboardFailed => {
            WorkerSelectionExportCancelReason::ClipboardFailed
        }
        ViewerSelectionExportCancelReason::Disposed => WorkerSelectionExportCancelReason::Disposed,
        ViewerSelectionExportCancelReason::Replaced => WorkerSelectionExportCancelReason::Replaced,
        ViewerSelectionExportCancelReason::User => WorkerSelectionExportCancelReason::User,
    }
}

/// Selection acknowledgements are data-bearing Host records. Server repeats
/// the complete envelope and route validation before forwarding opaque bytes
/// to the exact Client attachment.
fn valid_selection_action_record(
    action: &Action,
    viewer: &ViewerAttachment,
    operation: OperationId,
    record: &[u8],
) -> bool {
    let Ok(envelope) = decode_transport_envelope(record) else {
        return false;
    };
    let Ok(correlation) = CorrelationId::from_bytes(operation.as_bytes()) else {
        return false;
    };
    if envelope.protocol != CURRENT_PROTOCOL_VERSION
        || envelope.role != MessageRole::Response
        || envelope.correlation_id != Some(correlation)
        || envelope.host_epoch != Some(viewer.projection.host_epoch)
        || envelope.optional_message
        || envelope.payload_encoding != PayloadEncoding::ControlJson
    {
        return false;
    }
    // The Host refuses a selection control that its own state overtook: a gesture for a
    // superseded generation, or the cancellation of an export that already finished. That
    // correlated failure is the request's answer, which the Client settles; the viewer stays.
    if matches!(
        decode_connection_control(envelope.kind, envelope.role, envelope.payload),
        Ok(ConnectionControl::TypedFailure(_))
    ) {
        return true;
    }
    match action {
        Action::SelectionGesture { .. } | Action::SelectionCommand { .. } => matches!(
            decode_selection_control(envelope.kind, envelope.role, envelope.payload),
            Ok(SelectionControl::ChangedResponse(changed))
                if changed.attachment_id == viewer.projection.attachment_id
        ),
        Action::SelectionExport {
            export_sequence,
            format,
            ..
        } => matches!(
            decode_selection_export_control(envelope.kind, envelope.role, envelope.payload),
            Ok(SelectionExportControl::StartedResponse(started))
                if started.attachment_id == viewer.projection.attachment_id
                    && started.export_sequence == *export_sequence
                    && started.format == match format {
                        ViewerSelectionExportFormat::Plain => SelectionExportFormat::Plain,
                    }
        ),
        Action::SelectionExportCancel {
            export_sequence, ..
        } => matches!(
            decode_selection_export_control(envelope.kind, envelope.role, envelope.payload),
            Ok(SelectionExportControl::FinishedResponse(finished))
                if finished.attachment_id == viewer.projection.attachment_id
                    && finished.export_sequence == *export_sequence
                    && finished.status == SelectionExportStatus::Cancelled
        ),
        // An applied chunk succeeds with feedback, never with a record; other actions are
        // validated elsewhere.
        _ => false,
    }
}

/// Validates and observes a relayed process record. When an unverified row resolves, `record`
/// becomes the record that carries the resolved sample, so the Client reads the rows this Server
/// observed. A Client that did not negotiate `managed_fish` reads that launch kind as `other`.
pub(super) fn valid_process_record(
    viewer: &ViewerAttachment<'_>,
    operation: OperationId,
    record: &mut Vec<u8>,
    managed_fish: bool,
    started: std::time::Instant,
) -> bool {
    let Ok(evidence) = process_evidence(viewer, operation, record) else {
        return false;
    };
    let Some(ProcessEvidence {
        mut sample,
        record: carried,
    }) = evidence
    else {
        return true;
    };
    if let Some(carried) = carried {
        *record = carried;
    }
    viewer.service.observe_host_process(
        &viewer.handle,
        viewer.target,
        &sample,
        crate::agent_screen::ScreenEvidence::default(),
        None,
        started,
    );
    if !managed_fish && sample.launch_kind == Some(TerminalLaunchKind::ManagedFish) {
        sample.launch_kind = Some(TerminalLaunchKind::Other);
        sample.resume_evidence = Default::default();
        let Some(named) = decode_transport_envelope(record)
            .ok()
            .and_then(|envelope| carried_record(&envelope, &sample))
        else {
            return false;
        };
        *record = named;
    }
    true
}
/// Validates complete correlated process evidence without publishing it, with every unverified row
/// this Server resolves already in its place.
pub(super) fn process_record(
    viewer: &ViewerAttachment<'_>,
    operation: OperationId,
    record: &[u8],
) -> Result<Option<TerminalProcessInfo>, ()> {
    process_evidence(viewer, operation, record).map(|evidence| evidence.map(|e| e.sample))
}

/// One validated process sample with the unverified rows this Server resolves.
struct ProcessEvidence {
    sample: TerminalProcessInfo,
    /// The record a Client reads for `sample`, present only where it is not the Host's own: a row
    /// resolved, or the Host told how the processes come back.
    record: Option<Vec<u8>>,
}

/// A resolved sample that no record can carry is dropped for the Host's own, so the Server and a
/// relayed Client never read different rows.
fn process_evidence(
    viewer: &ViewerAttachment<'_>,
    operation: OperationId,
    record: &[u8],
) -> Result<Option<ProcessEvidence>, ()> {
    use orchbee_terminal_protocol::{ProcessInfoControl, decode_process_info_control};
    if record.len() > MAXIMUM_PROCESS_RECORD_BYTES {
        return Err(());
    }
    let envelope = decode_transport_envelope(record).map_err(|_| ())?;
    let correlation = CorrelationId::from_bytes(operation.as_bytes()).map_err(|_| ())?;
    if envelope.protocol != CURRENT_PROTOCOL_VERSION
        || envelope.role != MessageRole::Response
        || envelope.correlation_id != Some(correlation)
        || envelope.host_epoch != Some(viewer.projection.host_epoch)
        || envelope.optional_message
        || envelope.payload_encoding != PayloadEncoding::ControlJson
    {
        return Err(());
    }
    if let Ok(ProcessInfoControl::ProcessInfo(mut info)) =
        decode_process_info_control(envelope.kind, envelope.role, envelope.payload)
    {
        if info.attachment_id != viewer.projection.attachment_id
            || info.terminal_id.as_bytes() != &viewer.target.identity.terminal_id().as_bytes()
        {
            return Err(());
        }
        // How the processes come back stays here: a Client asks for none of it, and one of an earlier
        // release refuses a sample that carries any.
        let evidence = std::mem::take(&mut info.resume_evidence);
        let resolved = resolve_unverified_rows(&info)
            .and_then(|sample| Some((carried_record(&envelope, &sample)?, sample)));
        let mut read = match resolved {
            Some((carried, sample)) => ProcessEvidence {
                sample,
                record: Some(carried),
            },
            None => ProcessEvidence {
                record: if evidence == Default::default() {
                    None
                } else {
                    Some(carried_record(&envelope, &info).ok_or(())?)
                },
                sample: info,
            },
        };
        read.sample.resume_evidence = evidence;
        return Ok(Some(read));
    }
    if matches!(
        decode_connection_control(envelope.kind, envelope.role, envelope.payload),
        Ok(ConnectionControl::TypedFailure(_))
    ) {
        Ok(None)
    } else {
        Err(())
    }
}

/// The Host's record re-encoded around `sample`, with its own correlation, epoch and protocol, or
/// `None` when the sample no longer fits a process record.
fn carried_record(envelope: &DecodedEnvelope<'_>, sample: &TerminalProcessInfo) -> Option<Vec<u8>> {
    use orchbee_terminal_protocol::{
        Envelope, ProcessInfoControl, encode_process_info_control, encode_transport_envelope,
    };
    let control =
        encode_process_info_control(&ProcessInfoControl::ProcessInfo(sample.clone())).ok()?;
    encode_transport_envelope(&Envelope {
        correlation_id: envelope.correlation_id,
        host_epoch: envelope.host_epoch,
        kind: control.kind,
        optional_message: envelope.optional_message,
        payload: &control.payload,
        payload_encoding: envelope.payload_encoding,
        protocol: envelope.protocol,
        role: control.role,
    })
    .ok()
    .filter(|carried| carried.len() <= MAXIMUM_PROCESS_RECORD_BYTES)
}

/// A busy answer changed nothing, so a pushed viewer's Poll it answers is still the Worker's to
/// answer when the Client sends it again.
fn busy(forwarded: Option<&PushedViewer>) -> Outcome {
    if let Some(pushed) = forwarded {
        pushed.restore_forward();
    }
    unavailable(Unavailable::ServerBusy)
}

/// After a pushed viewer's Client polled `record`, shows its Worker the record taken. A frame's
/// feedback does that; any other record is followed by the Server's own Poll, which takes the
/// viewer's next record into the mailbox as well. A Poll the carrier cannot take leaves the
/// Client's next Poll to ask the Worker.
fn follow_pushed_record(
    service: &super::LocalTerminalService,
    viewer: &ViewerAttachment<'_>,
    pushed: &Arc<PushedViewer>,
    record: &[u8],
) {
    if decode_transport_envelope(record).is_ok_and(|envelope| matches!(envelope.kind, 41 | 42)) {
        return;
    }
    let request =
        service
            .next_viewer_operation()
            .zip(viewer.cleanup)
            .map(|(request_id, template)| WorkerRequest {
                request_id,
                action: WorkerAction::Poll,
                ..template
            });
    let mailbox = Arc::clone(pushed);
    let sent = request.is_some_and(|request| {
        viewer
            .handle
            .request_in_background(
                WorkerOperationRequest::Viewer(request),
                CompletionEffect::new(move |result| match result {
                    Ok(WorkerOperationResult::Viewer(result)) => match &mut result.outcome {
                        WorkerOutcome::Record(record) => mailbox.receive(std::mem::take(record)),
                        WorkerOutcome::Empty => {}
                        WorkerOutcome::Rejected(ViewerRejection::HostRejected) => {
                            mailbox.fail(PushedFailure::HostRejected);
                        }
                        _ => mailbox.fail(PushedFailure::Lost),
                    },
                    _ => mailbox.fail(PushedFailure::Lost),
                }),
            )
            .is_ok()
    });
    if !sent {
        pushed.forward();
    }
}

/// A Poll record is either an ordinary projection record or a dedicated
/// non-frame event routed here. Every routed event validates its complete
/// envelope and exact attachment before its bytes leave Server.
pub(super) fn valid_poll_record(viewer: &mut ViewerAttachment, record: &[u8]) -> bool {
    let Ok(envelope) = decode_transport_envelope(record) else {
        return false;
    };
    if !matches!(envelope.kind, 15 | 19 | 53 | 55 | 56 | 62 | 65 | 67) {
        return viewer.projection.receive(record).is_ok();
    }
    if envelope.protocol != CURRENT_PROTOCOL_VERSION
        || envelope.role != MessageRole::Event
        || envelope.correlation_id.is_some()
        || envelope.host_epoch != Some(viewer.projection.host_epoch)
        || envelope.optional_message
    {
        return false;
    }
    match envelope.kind {
        15 | 19 => {
            if envelope.payload_encoding != PayloadEncoding::ControlJson {
                return false;
            }
            use orchbee_terminal_protocol::{ExitResult, LifecycleControl};
            use orchbee_workbench_protocol::PresentationTerminalEnd as End;
            let (identity, end) = match orchbee_terminal_protocol::decode_lifecycle_control(
                envelope.kind,
                envelope.role,
                envelope.payload,
            ) {
                Ok(LifecycleControl::TerminalExited(event)) => (
                    event.identity,
                    match event.exit {
                        ExitResult::ExitCode(code) => End::Exited { code },
                        ExitResult::Signal(signal) => End::Signaled { signal },
                        ExitResult::Unknown(_) => End::Unknown,
                    },
                ),
                Ok(LifecycleControl::TerminalFailed(event)) => (event.identity, End::Failed),
                // This lifecycle exchange requires its exact target-bearing acknowledgment; other control records cannot confirm it.
                _ => return false,
            };
            let exact = identity.terminal_id.as_bytes()
                == &viewer.target.identity.terminal_id().as_bytes()
                && identity.creation_id.as_bytes()
                    == &viewer.target.identity.creation_id().as_bytes();
            // Every viewer of this exact terminal, including Server sampling viewers, reaches
            // this check. The Session keeps how the terminal ended for its checkpoint, and alone
            // decides whether the exited Shell's Panel closes.
            if exact {
                viewer.service.note_terminal_end(viewer.target, end);
                if end == (End::Exited { code: 0 }) {
                    viewer
                        .service
                        .close_after_normal_exit(&viewer.handle, viewer.target);
                }
            }
            exact
        }
        55 | 56 => {
            envelope.payload_encoding == PayloadEncoding::ControlJson
                && match decode_terminal_effect_event(
                    envelope.kind,
                    envelope.role,
                    envelope.payload,
                ) {
                    Ok(TerminalEffectEvent::Bell(event)) => {
                        event.attachment_id == viewer.projection.attachment_id
                    }
                    Ok(TerminalEffectEvent::ClipboardWriteRequest(event)) => {
                        event.attachment_id == viewer.projection.attachment_id
                    }
                    // This event stream observes only its declared lifecycle/effect records; unrelated records cannot advance it.
                    _ => false,
                }
        }
        53 => {
            envelope.payload_encoding == PayloadEncoding::ControlJson
                && matches!(
                decode_history_control(envelope.kind, envelope.role, envelope.payload),
                Ok(HistoryControl::HistoryChanged(event))
                    if event.attachment_id == viewer.projection.attachment_id
                    )
        }
        62 => {
            envelope.payload_encoding == PayloadEncoding::ControlJson
                && matches!(
                    decode_selection_control(envelope.kind, envelope.role, envelope.payload),
                    Ok(SelectionControl::ChangedEvent(changed))
                        if changed.attachment_id == viewer.projection.attachment_id
                )
        }
        65 => {
            envelope.payload_encoding == PayloadEncoding::RawBytes
                && matches!(
                    decode_selection_export_chunk_route(
                        envelope.kind,
                        envelope.role,
                        envelope.payload,
                    ),
                    Ok(route) if route.attachment_id == viewer.projection.attachment_id
                )
        }
        67 => {
            envelope.payload_encoding == PayloadEncoding::ControlJson
                && matches!(
                    decode_selection_export_control(
                        envelope.kind,
                        envelope.role,
                        envelope.payload,
                    ),
                    Ok(SelectionExportControl::FinishedEvent(finished))
                        if finished.attachment_id == viewer.projection.attachment_id
                )
        }
        _ => false,
    }
}

/// A ReadRows record is accepted only when the complete OBTP envelope and the
/// OBRW header both name this exact request: the Server-issued operation is the
/// Host correlation, and every pinned window field echoes the request.
pub(super) fn valid_rows_record(
    action: &Action,
    viewer: &ViewerAttachment,
    operation: OperationId,
    record: &[u8],
) -> bool {
    let Action::ReadRows {
        detail,
        start_row,
        row_count,
        revision,
        generation,
        request_sequence,
        maximum_bytes,
        ..
    } = action
    else {
        return false;
    };
    let Ok(envelope) = decode_transport_envelope(record) else {
        return false;
    };
    let Ok(correlation) = CorrelationId::from_bytes(operation.as_bytes()) else {
        return false;
    };
    // `decode_transport_envelope` already proved kind 46 is the only
    // RowWindow-encoded response; the requested detail must match exactly.
    if envelope.protocol != CURRENT_PROTOCOL_VERSION
        || envelope.role != MessageRole::Response
        || envelope.correlation_id != Some(correlation)
        || envelope.host_epoch != Some(viewer.projection.host_epoch)
        || envelope.optional_message
        || envelope.payload_encoding != PayloadEncoding::RowWindow
        || envelope.payload.len() > usize::try_from(*maximum_bytes).unwrap_or(usize::MAX)
    {
        return false;
    }
    let Ok(route) = inspect_terminal_row_window_route(envelope.payload) else {
        return false;
    };
    route.attachment_id == viewer.projection.attachment_id
        && route.host_epoch == viewer.projection.host_epoch
        && route.sequence == *request_sequence
        && route.revision == *revision
        && route.generation == *generation
        && route.start_row == *start_row
        && route.row_count == *row_count
        && route.detail
            == match detail {
                ViewerRowDetail::Text => RowWindowDetail::Text,
                ViewerRowDetail::Render => RowWindowDetail::Render,
            }
}

/// A viewport-read record is accepted on the same envelope, correlation, and
/// pinned-window checks as a buffer read, except start row and revision: the
/// Host serves the current view and captures the window identity it resolved,
/// so the binding never requires request equality for those fields.
fn valid_viewport_rows_record(
    action: &Action,
    viewer: &ViewerAttachment,
    operation: OperationId,
    record: &[u8],
) -> bool {
    let Action::ReadViewportRows {
        detail,
        row_count,
        generation,
        request_sequence,
        maximum_bytes,
        ..
    } = action
    else {
        return false;
    };
    let Ok(envelope) = decode_transport_envelope(record) else {
        return false;
    };
    let Ok(correlation) = CorrelationId::from_bytes(operation.as_bytes()) else {
        return false;
    };
    if envelope.protocol != CURRENT_PROTOCOL_VERSION
        || envelope.role != MessageRole::Response
        || envelope.correlation_id != Some(correlation)
        || envelope.host_epoch != Some(viewer.projection.host_epoch)
        || envelope.optional_message
        || envelope.payload_encoding != PayloadEncoding::RowWindow
        || envelope.payload.len() > usize::try_from(*maximum_bytes).unwrap_or(usize::MAX)
    {
        return false;
    }
    let Ok(route) = inspect_terminal_row_window_route(envelope.payload) else {
        return false;
    };
    route.attachment_id == viewer.projection.attachment_id
        && route.host_epoch == viewer.projection.host_epoch
        && route.sequence == *request_sequence
        && route.generation == *generation
        && route.row_count == *row_count
        && route.detail
            == match detail {
                ViewerRowDetail::Text => RowWindowDetail::Text,
                ViewerRowDetail::Render => RowWindowDetail::Render,
            }
}

const fn rows_rejected_reason(reason: WorkerRowsRejectedReason) -> ViewerRowsRejectedReason {
    match reason {
        WorkerRowsRejectedReason::StaleRevision => ViewerRowsRejectedReason::StaleRevision,
        WorkerRowsRejectedReason::StaleGeneration => ViewerRowsRejectedReason::StaleGeneration,
        WorkerRowsRejectedReason::HistoryEvicted => ViewerRowsRejectedReason::HistoryEvicted,
        WorkerRowsRejectedReason::MissingResource => ViewerRowsRejectedReason::MissingResource,
        WorkerRowsRejectedReason::InvalidField => ViewerRowsRejectedReason::InvalidField,
        WorkerRowsRejectedReason::InvalidAcknowledgement => {
            ViewerRowsRejectedReason::InvalidAcknowledgement
        }
        WorkerRowsRejectedReason::LimitExceeded => ViewerRowsRejectedReason::LimitExceeded,
        WorkerRowsRejectedReason::ResourceExhausted => ViewerRowsRejectedReason::ResourceExhausted,
        WorkerRowsRejectedReason::InvalidPhase => ViewerRowsRejectedReason::InvalidPhase,
    }
}

#[cfg(test)]
mod tests;

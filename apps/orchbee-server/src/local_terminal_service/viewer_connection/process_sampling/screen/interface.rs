//! One read of an Agent's screen for acting on its interface: the visible rows exactly as the
//! Terminal Host hashes them for a region gate, between two process samples that name the same
//! Agent run.
use super::{ViewerAttachment, WorkerRequest, fresh_frame, process, visible_rows};
use crate::agent_interface::{Capture, looks};
use crate::session_coordinator::HostAgentRun;
use orchbee_capability_node_protocol::ViewerRowDetail;
use orchbee_terminal_protocol::{decode_terminal_text_row_window, decode_transport_envelope};
use std::sync::atomic::AtomicBool;

/// The screen and the Agent run both process samples name; none when either names no run, they
/// differ, or the rows do not read whole.
pub(in crate::local_terminal_service) fn interface_screen(
    viewer: &mut ViewerAttachment<'_>,
    template: WorkerRequest,
    stop: &AtomicBool,
) -> Option<(Capture, HostAgentRun)> {
    let identify = viewer.service.agent_run_identifier(viewer.target);
    let before = identify(&process(viewer, template, stop)?)?;
    let frame = fresh_frame(viewer, template, stop)?;
    let record = visible_rows(
        viewer,
        template,
        stop,
        &frame,
        ViewerRowDetail::Text,
        frame.route.sequence,
    )?;
    let envelope = decode_transport_envelope(&record).ok()?;
    let window = decode_terminal_text_row_window(envelope.payload).ok()?;
    if window.columns != frame.geometry.columns
        || window.total_rows
            != frame
                .scrollback_rows
                .checked_add(u64::from(frame.geometry.rows))?
        || window.rows.len() != usize::from(frame.geometry.rows)
    {
        return None;
    }
    let after = identify(&process(viewer, template, stop)?)?;
    (before == after).then(|| {
        let cursor = frame.cursor;
        (
            Capture {
                generation: frame.route.generation.get(),
                revision: frame.route.revision,
                columns: frame.geometry.columns,
                rows: window.rows.into_iter().map(|row| row.text.into()).collect(),
                looks: looks(&frame),
                cursor: cursor.visible.then_some((cursor.column, cursor.row)),
            },
            before,
        )
    })
}

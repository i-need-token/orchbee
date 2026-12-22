//! One read of an Agent's screen for acting on its interface: the visible rows exactly as the
//! Terminal Host hashes them for a region gate, between two process samples that name the same
//! Agent run.
use super::{ViewerAttachment, WorkerRequest, fresh_frame, process, visible_rows};
use crate::agent_interface::{Capture, Stop, looks};
use crate::session_coordinator::HostAgentRun;
use orchbee_capability_node_protocol::ViewerRowDetail;
use orchbee_terminal_protocol::{
    MAXIMUM_PROCESS_SAMPLE_ROWS, TerminalProcessInfo, decode_terminal_text_row_window,
    decode_transport_envelope,
};
use std::sync::atomic::AtomicBool;

/// What one read of an Agent's screen found: the screen and the Agent run it shows, or why there is
/// none any more.
pub(in crate::local_terminal_service) type InterfaceRead = Result<(Capture, HostAgentRun), Stop>;

/// The screen of the Agent in `viewer`'s terminal and the run both process samples name, or that the
/// Agent is gone where a whole sample holds the process of `run`, whose screen was read there before,
/// no more; none when a sample names no run, the two differ, or the rows do not read whole.
pub(in crate::local_terminal_service) fn interface_screen(
    viewer: &mut ViewerAttachment<'_>,
    template: WorkerRequest,
    stop: &AtomicBool,
    run: Option<HostAgentRun>,
) -> Option<InterfaceRead> {
    let identify = viewer.service.agent_run_identifier(viewer.target);
    let sample = process(viewer, template, stop)?;
    if run.is_some_and(|run| ended(run, &sample)) {
        return Some(Err(Stop::AgentGone));
    }
    let before = identify(&sample)?;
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
        Ok((
            Capture {
                generation: frame.route.generation.get(),
                revision: frame.route.revision,
                columns: frame.geometry.columns,
                rows: window.rows.into_iter().map(|row| row.text.into()).collect(),
                looks: looks(&frame),
                cursor: cursor.visible.then_some((cursor.column, cursor.row)),
            },
            before,
        ))
    })
}

/// Whether `sample` proves that the process of `run` is over; one at its row limit may leave out a
/// process that still runs.
fn ended(run: HostAgentRun, sample: &TerminalProcessInfo) -> bool {
    sample.processes.len() < MAXIMUM_PROCESS_SAMPLE_ROWS
        && !sample
            .processes
            .iter()
            .any(|process| process.pid == run.pid() && process.creation_time == run.created())
}

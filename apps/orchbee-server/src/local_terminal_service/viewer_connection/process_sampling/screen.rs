//! Correlated process/frame/tail/process capture on the sampler's own temporary viewer.
use super::super::{
    Action, ViewerAttachment, WorkerAction, WorkerOperationRequest, WorkerOperationResult,
    WorkerOutcome, WorkerRequest, routing,
};
use crate::{
    agent_confirmation::StyledRow,
    agent_screen::{Detection, ScreenDetector, ScreenEvidence, ScreenInput},
    local_terminal_service::agent_confirmation::ConfirmationScreen,
    local_terminal_service::tab_close::evidence::{CloseFacts, CloseSample, ShellReport},
    session_coordinator::host_time_as_creation,
};
use orchbee_agent_observation_protocol::AgentReportProvider;
use orchbee_capability_node_protocol::{
    HostTerminalIdentity, MAXIMUM_READ_ROWS_BYTES, OperationId,
    VIEWER_FRAME_POLL_WAITS_MILLISECONDS, ViewerFrameVersion, ViewerRowDetail, ViewerSampleRows,
    ViewerSnapshotReason,
};
use orchbee_local_runtime::LocalTime;
use orchbee_terminal_protocol::{
    TerminalProcessInfo, TerminalProgramStatus, TerminalProgress, TerminalTextFrame,
    TerminalTextStyle, decode_terminal_render_row_window, decode_terminal_text_frame,
    decode_terminal_text_row_window, decode_transport_envelope,
};
use std::{
    sync::atomic::{AtomicBool, Ordering},
    time::{Duration, Instant},
};
mod events;
mod graphics;
mod interface;
pub(in crate::local_terminal_service) use events::event_capture;
pub(in crate::local_terminal_service) use events::{ReplayCapture, replay_capture};
pub(in crate::local_terminal_service) use graphics::graphics_png;
pub(in crate::local_terminal_service) use interface::{InterfaceRead, interface_screen};

fn request(
    viewer: &ViewerAttachment<'_>,
    template: WorkerRequest,
    stop: &AtomicBool,
    action: WorkerAction,
) -> Option<(OperationId, WorkerOutcome)> {
    if stop.load(Ordering::Acquire)
        || !viewer.service.viewer_worker_is_current(&viewer.handle)
        || viewer.service.target_lifecycle(viewer.target) != Some(super::TargetLifecycle::Unfenced)
    {
        return None;
    }
    if let Some(sample) = &viewer.sample {
        return sample.answer(&action);
    }
    let request_id = viewer.service.next_viewer_operation()?;
    let result = viewer.ask(WorkerRequest {
        request_id,
        action,
        ..template
    });
    // Always consume Required completion, including cancellation that arrives during I/O.
    if stop.load(Ordering::Acquire) {
        return None;
    }
    match result.ok()? {
        WorkerOperationResult::Viewer(result)
            if result.request_id == request_id
                && result.attachment_id == template.attachment_id =>
        {
            Some((request_id, result.outcome))
        }
        _ => None,
    }
}
fn process(
    viewer: &ViewerAttachment<'_>,
    template: WorkerRequest,
    stop: &AtomicBool,
) -> Option<TerminalProcessInfo> {
    let (id, WorkerOutcome::Record(record)) =
        request(viewer, template, stop, WorkerAction::ReadProcessInfo)?
    else {
        return None;
    };
    routing::process_record(viewer, id, &record).ok().flatten()
}
/// Which frames a read admits: only a running terminal's, or also the screen an ended terminal
/// ended with, which it answers after its validated lifecycle record.
#[derive(Clone, Copy)]
enum Reading {
    Running,
    PastEnd,
}
/// What one frame read took: a frame, or the word of a sample's Worker that kept the frame.
enum Read {
    Frame(Box<TerminalTextFrame>),
    /// A sample's first frame, which the snapshot the sample asked for replaced.
    Superseded,
    /// A sample's fresh frame, which shows the screen the sample named as seen.
    Unchanged,
}
fn read_frame(
    viewer: &mut ViewerAttachment<'_>,
    template: WorkerRequest,
    stop: &AtomicBool,
    reading: Reading,
) -> Option<Read> {
    for backoff in VIEWER_FRAME_POLL_WAITS_MILLISECONDS {
        let (_, outcome) = request(viewer, template, stop, WorkerAction::Poll)?;
        match outcome {
            // A sample's Worker waited already.
            WorkerOutcome::Empty if viewer.sample.is_some() => {}
            WorkerOutcome::Empty => std::thread::sleep(Duration::from_millis(backoff)),
            WorkerOutcome::Record(record) => {
                if !routing::valid_poll_record(viewer, &record) {
                    return None;
                }
                let envelope = decode_transport_envelope(&record).ok()?;
                if envelope.kind == 53
                    || matches!((reading, envelope.kind), (Reading::PastEnd, 15 | 19))
                {
                    continue;
                }
                if envelope.kind != 41 {
                    return None;
                }
                return decode_terminal_text_frame(envelope.payload)
                    .ok()
                    .map(|frame| Read::Frame(Box::new(frame)));
            }
            WorkerOutcome::FrameSuperseded => return Some(Read::Superseded),
            WorkerOutcome::FrameUnchanged => return Some(Read::Unchanged),
            WorkerOutcome::Attached
            | WorkerOutcome::FeedbackAccepted
            | WorkerOutcome::LifecycleObserved { .. }
            | WorkerOutcome::LocalTime(..)
            | WorkerOutcome::Detached
            | WorkerOutcome::Rejected(..)
            | WorkerOutcome::RowsRejected(..)
            | WorkerOutcome::Sampled(..) => return None,
        }
    }
    None
}
fn fresh_frame(
    viewer: &mut ViewerAttachment<'_>,
    template: WorkerRequest,
    stop: &AtomicBool,
) -> Option<TerminalTextFrame> {
    read_fresh_frame(viewer, template, stop, Reading::Running)
}
/// A fresh frame of the screen a terminal shows, or ended with: the kept output of a terminal that
/// ended is what a shell reopened in its place shows above it.
fn fresh_frame_past_end(
    viewer: &mut ViewerAttachment<'_>,
    template: WorkerRequest,
    stop: &AtomicBool,
) -> Option<TerminalTextFrame> {
    read_fresh_frame(viewer, template, stop, Reading::PastEnd)
}
fn read_fresh_frame(
    viewer: &mut ViewerAttachment<'_>,
    template: WorkerRequest,
    stop: &AtomicBool,
    reading: Reading,
) -> Option<TerminalTextFrame> {
    // A sample's Worker asked for no snapshot where its first frame was fresh, which only the
    // revision it read before that tells.
    let current = (viewer.sample.is_some())
        .then(|| lifecycle(viewer, template, stop))
        .flatten()
        .map(|(revision, _)| revision);
    match read_fresh(viewer, template, stop, reading, current)? {
        Read::Frame(frame) => Some(*frame),
        Read::Superseded | Read::Unchanged => None,
    }
}
/// The terminal's revision in the Host's inventory and whether it has ended; none where the answer is
/// another terminal's or none.
fn lifecycle(
    viewer: &ViewerAttachment<'_>,
    template: WorkerRequest,
    stop: &AtomicBool,
) -> Option<(u64, bool)> {
    let target = viewer.target.identity;
    match request(
        viewer,
        template,
        stop,
        WorkerAction::ReadLifecycle { target },
    )? {
        (
            _,
            WorkerOutcome::LifecycleObserved {
                target: observed,
                revision,
                settled,
            },
        ) if observed == target => Some((revision, settled)),
        _ => None,
    }
}
/// A fresh frame, or a sample's word that it shows the screen the sample named as seen. `current`
/// is the revision a lifecycle read named after the process sample: a first frame at or past it
/// shows a screen no older than that sample, so it is the fresh one.
fn read_fresh(
    viewer: &mut ViewerAttachment<'_>,
    template: WorkerRequest,
    stop: &AtomicBool,
    reading: Reading,
    current: Option<u64>,
) -> Option<Read> {
    match read_frame(viewer, template, stop, reading)? {
        Read::Frame(initial)
            if current.is_some_and(|revision| initial.route.revision >= revision) =>
        {
            Some(Read::Frame(initial))
        }
        Read::Frame(initial) => {
            refresh_after_sequence(viewer, template, stop, initial.route.sequence, reading)
        }
        // The sample asked for the snapshot that replaced its first frame, so its next frame is
        // the fresh one; this viewer's projection never held the first.
        Read::Superseded => match read_frame(viewer, template, stop, reading)? {
            Read::Superseded => None,
            read => Some(read),
        },
        // The sample's first frame was fresh and showed the screen it named as seen.
        Read::Unchanged if current.is_some() => Some(Read::Unchanged),
        Read::Unchanged => None,
    }
}
fn refresh_after_sequence(
    viewer: &mut ViewerAttachment<'_>,
    template: WorkerRequest,
    stop: &AtomicBool,
    sequence: std::num::NonZeroU64,
    reading: Reading,
) -> Option<Read> {
    // Initial projection can predate process-before. Reset only our attachment to force a later capture.
    let feedback = Action::NeedSnapshot {
        attachment_id: viewer.attachment_id.clone(),
        sequence,
        reason: orchbee_client_server_protocol::ViewerSnapshotReason::StoreReset,
    };
    if !viewer.projection.accepts_feedback(&feedback) {
        return None;
    }
    let (_, WorkerOutcome::FeedbackAccepted) = request(
        viewer,
        template,
        stop,
        WorkerAction::NeedSnapshot {
            sequence,
            reason: ViewerSnapshotReason::StoreReset,
        },
    )?
    else {
        return None;
    };
    viewer.projection.complete_feedback(&feedback);
    read_frame(viewer, template, stop, reading)
}
/// The shell's report in a fresh frame, then, unless that already asks, one process sample. The
/// frame comes first so that the sample cannot predate the report it is weighed with.
pub(super) fn close_facts(
    viewer: &mut ViewerAttachment<'_>,
    template: WorkerRequest,
    stop: &AtomicBool,
    publish: &mut dyn FnMut(CloseFacts),
) {
    let mut facts = CloseFacts::default();
    if let Some(frame) = fresh_frame(viewer, template, stop) {
        facts.report = Some(ShellReport::of(&frame));
        publish(facts);
    }
    if facts.report == Some(ShellReport::Running) {
        return;
    }
    if let Some(sample) = process(viewer, template, stop) {
        facts.sample = Some(CloseSample::of(&sample));
        publish(facts);
    }
}
/// The directory `viewer`'s terminal reported, else its root process's, read by the rules of the
/// machine the terminal runs on; none while those are not known.
pub(super) fn directory(
    viewer: &mut ViewerAttachment<'_>,
    template: WorkerRequest,
    stop: &AtomicBool,
) -> Option<orchbee_workbench_protocol::WorkbenchDirectoryPath> {
    let rules = viewer.service.worker_path_rules(&viewer.handle)?;
    let reported = fresh_frame(viewer, template, stop).and_then(|f| {
        f.current_directory
            .as_deref()
            .and_then(|value| rules.directory(value))
    });
    reported.or_else(|| {
        let sample = process(viewer, template, stop)?;
        let path = sample
            .processes
            .iter()
            .find(|p| p.pid == sample.root_pid)?
            .current_directory
            .as_deref()?;
        rules.directory(path)
    })
}

/// A terminal's shell report and reported directory from one fresh frame, then one process sample,
/// whose root directory stands in when the shell reports none. The frame comes first so that the
/// sample cannot predate the report it is weighed with.
pub(super) fn resume_facts(
    viewer: &mut ViewerAttachment<'_>,
    template: WorkerRequest,
    stop: &AtomicBool,
) -> crate::local_terminal_service::prompt_readiness::ResumeFacts {
    let rules = viewer.service.worker_path_rules(&viewer.handle);
    let frame = fresh_frame(viewer, template, stop);
    let reported = frame
        .as_ref()
        .and_then(|f| f.current_directory.as_deref())
        .and_then(|value| rules?.directory(value));
    let sample = process(viewer, template, stop);
    crate::local_terminal_service::prompt_readiness::ResumeFacts {
        report: frame.as_ref().map(ShellReport::of),
        directory: match &sample {
            Some(sample) => checkpoint_directory(rules, reported, sample),
            None => reported,
        },
        rules: rules.unwrap_or_default(),
        sample,
        marks: frame.as_ref().and_then(|frame| frame.command_observation),
        rows: frame
            .as_ref()
            .and_then(crate::local_terminal_service::agent_interface::exit_rows),
        screen: frame
            .as_ref()
            .and_then(crate::local_terminal_service::agent_interface::screen_rows),
        waits: frame
            .as_ref()
            .and_then(crate::local_terminal_service::prompt_readiness::WaitingCursor::of),
    }
}

/// Whether the Host's inventory says the viewer's terminal has ended, exited or failed. A refused,
/// unrelated or missing answer is not that word.
fn ended(viewer: &ViewerAttachment<'_>, template: WorkerRequest, stop: &AtomicBool) -> bool {
    lifecycle(viewer, template, stop).is_some_and(|(_, settled)| settled)
}

pub(in crate::local_terminal_service) fn configured_capture(
    viewer: &mut ViewerAttachment<'_>,
    template: WorkerRequest,
    stop: &AtomicBool,
    selection: Option<&orchbee_workbench_protocol::ConfiguredCommandSelection>,
) -> Result<
    crate::local_terminal_service::configured_commands::Captured,
    orchbee_workbench_protocol::ConfiguredCommandFailure,
> {
    use orchbee_workbench_protocol::ConfiguredCommandFailure as F;
    let Some(frame) = fresh_frame(viewer, template, stop) else {
        // An ended terminal answers its lifecycle record, not a frame. Only the Host's word that
        // it ended names that cause; a source whose state is unknown stays unavailable.
        return Err(if ended(viewer, template, stop) {
            F::SourceExited
        } else {
            F::Unavailable
        });
    };
    let rules = viewer.service.worker_path_rules(&viewer.handle);
    let mut directory = frame
        .current_directory
        .as_deref()
        .and_then(|value| rules?.directory(value));
    let selected_text = if let Some(selection) = selection {
        selection.validate().map_err(|_| F::InvalidIntent)?;
        if frame.route.revision != selection.revision.value() {
            return Err(F::StaleSource);
        }
        let start = selection
            .anchor
            .row
            .value()
            .min(selection.cursor.row.value());
        let count = selection
            .anchor
            .row
            .value()
            .abs_diff(selection.cursor.row.value())
            + 1;
        let action = Action::ReadRows {
            attachment_id: viewer.attachment_id.clone(),
            detail: orchbee_client_server_protocol::ViewerRowDetail::Text,
            start_row: start,
            row_count: count as u16,
            revision: frame.route.revision,
            generation: frame.route.generation,
            request_sequence: frame.route.sequence,
            maximum_bytes: 8 * 1024 * 1024,
        };
        let (operation, WorkerOutcome::Record(record)) = request(
            viewer,
            template,
            stop,
            WorkerAction::ReadRows {
                detail: ViewerRowDetail::Text,
                start_row: start,
                row_count: count as u16,
                revision: frame.route.revision,
                generation: frame.route.generation,
                request_sequence: frame.route.sequence,
                maximum_bytes: 8 * 1024 * 1024,
            },
        )
        .ok_or(F::StaleSource)?
        else {
            return Err(F::StaleSource);
        };
        if !routing::valid_rows_record(&action, viewer, operation, &record) {
            return Err(F::StaleSource);
        }
        let envelope = decode_transport_envelope(&record).map_err(|_| F::StaleSource)?;
        let window =
            decode_terminal_text_row_window(envelope.payload).map_err(|_| F::StaleSource)?;
        if window.columns != frame.geometry.columns
            || window.total_rows
                != frame
                    .scrollback_rows
                    .checked_add(u64::from(frame.geometry.rows))
                    .ok_or(F::StaleSource)?
        {
            return Err(F::StaleSource);
        }
        let point = |p: orchbee_workbench_protocol::ConfiguredCommandTextPoint| {
            orchbee_terminal_protocol::SelectionPoint {
                row: p.row.value(),
                column: p.col,
            }
        };
        Some(
            orchbee_terminal_protocol::extract_terminal_text_selection(
                &window,
                point(selection.anchor),
                point(selection.cursor),
                8192,
            )
            .map_err(|_| F::InvalidIntent)?,
        )
    } else {
        None
    };
    if directory.is_none() {
        directory = process(viewer, template, stop)
            .and_then(|sample| {
                sample
                    .processes
                    .into_iter()
                    .find(|p| p.pid == sample.root_pid)
            })
            .and_then(|p| p.current_directory)
            .and_then(|path| rules?.directory(&path));
    }
    Ok(
        crate::local_terminal_service::configured_commands::Captured {
            directory,
            selected_text,
        },
    )
}

fn progress(value: Option<TerminalProgress>) -> String {
    use TerminalProgress::{Error, Indeterminate, Pause, Remove, Set};
    let (tag, value) = match value {
        None => return String::new(),
        Some(Remove) => return "4;0;0".into(),
        Some(Indeterminate) => return "4;3;0".into(),
        Some(Set(v)) => (1, v),
        Some(Error(v)) => (2, v),
        Some(Pause(v)) => (4, v),
    };
    format!("4;{tag};{}", value.map_or(-1, |v| i32::from(v.percent())))
}
struct CapturedScreen {
    text: String,
    title: String,
    progress: String,
    taken_over: bool,
    sequence: u64,
    generation: u64,
    revision: u64,
    /// The visible rows with their styles, read only when a confirmation layout needs them.
    styles: Option<Vec<StyledRow>>,
    /// A confirmation layout needed the styles of this frame and they could not be read.
    styles_refused: bool,
}
impl CapturedScreen {
    fn new(frame: &TerminalTextFrame, text: String) -> Self {
        Self {
            text,
            title: frame.title.as_deref().unwrap_or("").to_owned(),
            progress: progress(frame.progress),
            taken_over: taken_over(frame),
            sequence: frame.route.sequence.get(),
            generation: frame.route.generation.get(),
            revision: frame.route.revision,
            styles: None,
            styles_refused: false,
        }
    }
    fn input(&self) -> ScreenInput<'_> {
        ScreenInput {
            screen: &self.text,
            title: &self.title,
            progress: &self.progress,
            taken_over: self.taken_over,
        }
    }
}
/// Whether the program in front has taken the terminal over: a shell leaves both modes off while it
/// runs a command.
fn taken_over(frame: &TerminalTextFrame) -> bool {
    frame.alternate_screen || frame.interaction.bracketed_paste()
}
fn capture(
    viewer: &mut ViewerAttachment<'_>,
    template: WorkerRequest,
    stop: &AtomicBool,
) -> Option<CapturedScreen> {
    let frame = fresh_frame(viewer, template, stop)?;
    capture_frame(viewer, template, stop, &frame)
}
/// The record of the frame's visible rows in `detail`, read at the frame's own revision under
/// `request_sequence`.
fn visible_rows(
    viewer: &mut ViewerAttachment<'_>,
    template: WorkerRequest,
    stop: &AtomicBool,
    frame: &TerminalTextFrame,
    detail: ViewerRowDetail,
    request_sequence: std::num::NonZeroU64,
) -> Option<Vec<u8>> {
    let action = Action::ReadRows {
        attachment_id: viewer.attachment_id.clone(),
        detail: match detail {
            ViewerRowDetail::Text => orchbee_client_server_protocol::ViewerRowDetail::Text,
            ViewerRowDetail::Render => orchbee_client_server_protocol::ViewerRowDetail::Render,
        },
        start_row: frame.scrollback_rows,
        row_count: frame.geometry.rows,
        revision: frame.route.revision,
        generation: frame.route.generation,
        request_sequence,
        maximum_bytes: MAXIMUM_READ_ROWS_BYTES,
    };
    let (operation, WorkerOutcome::Record(record)) = request(
        viewer,
        template,
        stop,
        WorkerAction::ReadRows {
            detail,
            start_row: frame.scrollback_rows,
            row_count: frame.geometry.rows,
            revision: frame.route.revision,
            generation: frame.route.generation,
            request_sequence,
            maximum_bytes: MAXIMUM_READ_ROWS_BYTES,
        },
    )?
    else {
        return None;
    };
    routing::valid_rows_record(&action, viewer, operation, &record).then_some(record)
}
fn capture_frame(
    viewer: &mut ViewerAttachment<'_>,
    template: WorkerRequest,
    stop: &AtomicBool,
    frame: &TerminalTextFrame,
) -> Option<CapturedScreen> {
    let text = visible_text(viewer, template, stop, frame)?;
    Some(CapturedScreen::new(frame, text))
}
/// The text of the frame's visible rows, read at the frame's own sequence.
fn visible_text(
    viewer: &mut ViewerAttachment<'_>,
    template: WorkerRequest,
    stop: &AtomicBool,
    frame: &TerminalTextFrame,
) -> Option<String> {
    let record = visible_rows(
        viewer,
        template,
        stop,
        frame,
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
    {
        return None;
    }
    bounded_text(window.rows.iter().map(|r| r.text.as_ref()))
}
/// The fresh screen one observer sample shows. A remote node's sample took the frame's visible
/// rows with it, as many as it asked for, or kept the frame and its rows from the screen the last
/// sample read when the Worker found the terminal showing that one still; a local sampler reads
/// the rows only if it needs them.
pub(in crate::local_terminal_service) struct SampledScreen {
    identity: HostTerminalIdentity,
    frame: TerminalTextFrame,
    rows: Option<SampledRows>,
}
/// The visible rows a remote node's sample took with its frame: their text, and with it their
/// styles, when the sample read them.
struct SampledRows {
    text: Option<String>,
    styles: Option<Vec<StyledRow>>,
}
impl SampledScreen {
    /// The version a sample of `identity` that reads `rows` names as seen: this screen's, when it
    /// shows that terminal and holds every row that sample reads.
    pub(in crate::local_terminal_service) fn seen(
        &self,
        identity: HostTerminalIdentity,
        rows: ViewerSampleRows,
    ) -> Option<ViewerFrameVersion> {
        let held = self.rows.as_ref()?;
        let holds = match rows {
            ViewerSampleRows::Skip => true,
            ViewerSampleRows::Text => held.text.is_some(),
            ViewerSampleRows::Styled => held.text.is_some() && held.styles.is_some(),
        };
        (self.identity == identity && holds).then_some(ViewerFrameVersion {
            generation: self.frame.route.generation,
            revision: self.frame.route.revision,
        })
    }
}
/// The fresh screen a sample shows, with the rows `rows` names when a remote node's sample took
/// them; `last` when the Worker found the terminal showing it still. `current` is the revision the
/// sample's lifecycle read named.
fn sampled_screen(
    viewer: &mut ViewerAttachment<'_>,
    template: WorkerRequest,
    stop: &AtomicBool,
    rows: ViewerSampleRows,
    last: Option<SampledScreen>,
    current: Option<u64>,
) -> Option<SampledScreen> {
    let mut frame = match read_fresh(viewer, template, stop, Reading::Running, current)? {
        Read::Frame(frame) => *frame,
        Read::Unchanged => return last.filter(|last| last.identity == viewer.target.identity),
        Read::Superseded => return None,
    };
    let rows = viewer.sample.is_some().then(|| {
        // The next sample keeps this screen, and no observation reads the frame's graphics.
        frame.graphics = None;
        let text = (rows != ViewerSampleRows::Skip)
            .then(|| visible_text(viewer, template, stop, &frame))
            .flatten();
        let styles = (rows == ViewerSampleRows::Styled && text.is_some())
            .then(|| capture_styles(viewer, template, stop, &frame))
            .flatten();
        SampledRows { text, styles }
    });
    Some(SampledScreen {
        identity: viewer.target.identity,
        frame,
        rows,
    })
}
/// The screen as an Agent's detection and confirmation read it, with the styles of its rows when
/// its text holds a dialog told apart by style, which `styles` then records.
fn captured_screen(
    viewer: &mut ViewerAttachment<'_>,
    template: WorkerRequest,
    stop: &AtomicBool,
    screen: &SampledScreen,
    provider: AgentReportProvider,
    styles: &mut bool,
) -> Option<CapturedScreen> {
    let frame = &screen.frame;
    let text = match &screen.rows {
        Some(rows) => rows.text.clone()?,
        None => visible_text(viewer, template, stop, frame)?,
    };
    let mut captured = CapturedScreen::new(frame, text);
    // Only a screen that holds a dialog told apart by style costs the styled read.
    *styles = viewer
        .service
        .confirmation_needs_styles(provider, &captured.text);
    if *styles {
        captured.styles = match &screen.rows {
            Some(rows) => rows.styles.clone(),
            None => capture_styles(viewer, template, stop, frame),
        };
        captured.styles_refused = captured.styles.is_none();
    }
    Some(captured)
}
/// The frame's visible rows with each cell's style, for a confirmation layout that tells the
/// chosen option by style. Read at the revision the text was read at, so both show one frame.
fn capture_styles(
    viewer: &mut ViewerAttachment<'_>,
    template: WorkerRequest,
    stop: &AtomicBool,
    frame: &TerminalTextFrame,
) -> Option<Vec<StyledRow>> {
    // The Host takes a row read only with a request sequence above the attachment's last one,
    // and the text of this frame was read at the frame's own sequence.
    let record = visible_rows(
        viewer,
        template,
        stop,
        frame,
        ViewerRowDetail::Render,
        frame.route.sequence.checked_add(1)?,
    )?;
    let envelope = decode_transport_envelope(&record).ok()?;
    let window = decode_terminal_render_row_window(envelope.payload).ok()?;
    let projection = window.projection();
    if projection.geometry().columns != frame.geometry.columns
        || projection.rows().len() != usize::from(frame.geometry.rows)
        || window.route().total_rows
            != frame
                .scrollback_rows
                .checked_add(u64::from(frame.geometry.rows))?
    {
        return None;
    }
    let style = |style: TerminalTextStyle| {
        u128::from(style.foreground)
            | u128::from(style.background) << 32
            | u128::from(style.underline_color) << 64
            | u128::from(style.flags) << 96
            | u128::from(style.underline) << 112
    };
    let rows = projection
        .rows()
        .map(|row| {
            let mut styled = StyledRow::default();
            // The second cell of a wide character holds no text of its own; an empty cell is a
            // space, as a text read gives it.
            for cell in row.cells().filter(|cell| cell.width != 2) {
                styled.cells.push((styled.text.len(), style(cell.style)));
                styled
                    .text
                    .push_str(if cell.text.is_empty() { " " } else { cell.text });
            }
            styled
        })
        .collect();
    Some(rows)
}
/// A query predicts against the selected report provider; screen text never infers provider identity.
pub(super) fn explain(
    viewer: &mut ViewerAttachment<'_>,
    template: WorkerRequest,
    stop: &AtomicBool,
    detector: &ScreenDetector,
    provider: orchbee_agent_observation_protocol::AgentReportProvider,
) -> Option<super::CapturedAgentExplanation> {
    let identify = viewer.service.agent_run_identifier(viewer.target);
    let before = process(viewer, template, stop)?;
    let screen = capture(viewer, template, stop)?;
    let after = process(viewer, template, stop)?;
    let selected = identify(&before);
    let root = |p: &TerminalProcessInfo| {
        p.processes
            .iter()
            .find(|p0| p0.pid == p.root_pid)
            .map(|p0| (p0.pid, p0.creation_time))
            .filter(|(_, created)| *created != 0)
    };
    if root(&before).is_none() || root(&before) != root(&after) || selected != identify(&after) {
        return None;
    }
    if selected.is_none() {
        let identities = |p: &TerminalProcessInfo| {
            p.processes
                .iter()
                .map(|p0| (p0.pid, p0.creation_time))
                .collect::<std::collections::BTreeSet<_>>()
        };
        if identities(&before) != identities(&after) {
            return None;
        }
    }
    Some(super::CapturedAgentExplanation {
        explanation: detector.explain(provider, screen.input()).ok()?,
        input_row: detector.input_row(provider, screen.input()),
        sample: orchbee_workbench_protocol::AgentDetectionSample {
            frame_sequence: orchbee_workbench_protocol::WorkbenchRevision::new(screen.sequence),
            frame_generation: orchbee_workbench_protocol::WorkbenchRevision::new(screen.generation),
            frame_revision: orchbee_workbench_protocol::WorkbenchRevision::new(screen.revision),
            root_pid: before.root_pid,
            agent_pid: selected.map(|p| p.pid()),
        },
    })
}
fn bounded_text<'a>(rows: impl Iterator<Item = &'a str>) -> Option<String> {
    let mut text = String::new();
    for row in rows {
        let row = row.trim_end();
        if text.len().checked_add(row.len())?.checked_add(1)? > 64 * 1024 {
            return None;
        }
        text.push_str(row);
        text.push('\n');
    }
    text.truncate(text.trim_end().len());
    Some(text)
}
/// `needs` says what this sample reads of the screen, and holds the screen the last remote sample
/// read; the screen this sample read comes back, and its version in `needs`. Nothing it read is
/// older than `started`.
pub(super) fn observe(
    viewer: &mut ViewerAttachment<'_>,
    template: WorkerRequest,
    stop: &AtomicBool,
    detector: &ScreenDetector,
    needs: &mut super::ScreenNeeds,
    started: Instant,
) -> Option<SampledScreen> {
    // Bracket the same fresh projection used for lifecycle/directory observation. Sampling
    // it again after process-before adds latency and can miss a short Working footer entirely.
    let before = process(viewer, template, stop);
    let lifecycle = lifecycle(viewer, template, stop);
    let screen = sampled_screen(
        viewer,
        template,
        stop,
        needs.rows(),
        needs.last.take(),
        lifecycle.map(|(revision, _)| revision),
    );
    let projection = screen.as_ref().map(|screen| &screen.frame);
    let version = projection.map(|frame| (frame.route.generation.get(), frame.route.revision));
    needs.version = version;
    let rules = viewer.service.worker_path_rules(&viewer.handle);
    let reported = projection
        .and_then(|frame| frame.current_directory.as_deref())
        .and_then(|value| rules?.directory(value));
    if !stop.load(Ordering::Acquire) {
        viewer.service.observe_terminal_projection(
            &viewer.handle,
            viewer.target,
            version,
            projection
                .and_then(|frame| frame.command_observation)
                .and_then(|observation| observation.command),
            lifecycle,
            started,
        );
    }
    let Some(before) = before else {
        if !stop.load(Ordering::Acquire) {
            viewer
                .service
                .observe_host_process_failure(&viewer.handle, viewer.target, started);
        }
        return screen;
    };
    let identify = viewer.service.agent_run_identifier(viewer.target);
    let selected = identify(&before);
    // The run both samples name, for the Agent's interface, and the screen captured between them, for
    // a confirmation decision.
    let mut bracketed = None;
    let (sample, evidence) = if let Some(selected) = selected {
        let status = reported_detection(
            projection.and_then(|frame| frame.program_status),
            selected.created(),
        );
        // A confirmation decision reads the text even when a status report decides the state.
        let captured = (status.is_none()
            || viewer.service.reads_agent_confirmation(selected.provider))
        .then(|| {
            screen.as_ref().and_then(|screen| {
                captured_screen(
                    viewer,
                    template,
                    stop,
                    screen,
                    selected.provider,
                    &mut needs.styles,
                )
            })
        })
        .flatten();
        let detection = status.or_else(|| {
            captured.as_ref().and_then(|captured| {
                detector
                    .detect(Some(selected.provider), captured.input())
                    .ok()
            })
        });
        match process(viewer, template, stop) {
            Some(after) => {
                let same = identify(&after) == Some(selected);
                bracketed = same.then_some((selected, captured));
                let evidence = ScreenEvidence::new(detection, projection.is_some_and(taken_over));
                (after, same.then_some(evidence))
            }
            None => (before, None),
        }
    } else {
        (before, None)
    };
    let evidence = evidence.unwrap_or_default();
    let detection = evidence.detection;
    let directory = checkpoint_directory(rules, reported, &sample);
    if stop.load(Ordering::Acquire) {
        return screen;
    }
    viewer.service.observe_host_process(
        &viewer.handle,
        viewer.target,
        &sample,
        evidence,
        directory,
        started,
    );
    // After the Session has taken this sample, so that the run it publishes is the one read here.
    let (agent, captured) = bracketed.unzip();
    let captured: Option<CapturedScreen> = captured.flatten();
    viewer.service.observe_agent_confirmation(
        &viewer.handle,
        viewer.target,
        agent,
        &sample,
        // Without the styles it needs, a dialog is neither known to be there nor known to be gone.
        captured
            .as_ref()
            .filter(|captured| !captured.styles_refused)
            .map(|captured| ConfirmationScreen {
                text: &captured.text,
                generation: captured.generation,
                revision: captured.revision,
                styles: captured.styles.as_deref(),
            }),
        detection.map(|detection| detection.state),
    );
    if viewer.service.reads_agent_interface(viewer.target) && !stop.load(Ordering::Acquire) {
        viewer.service.observe_agent_interface(
            viewer.target,
            selected,
            crate::session_coordinator::named_providers(&sample),
            agent.zip(projection),
        );
    }
    if !stop.load(Ordering::Acquire) {
        viewer.service.observe_quota_resume(
            &viewer.handle,
            viewer.target,
            agent,
            projection,
            detection,
            || local_time(viewer, template, stop),
        );
    }
    screen
}

/// The clock and time zone of the machine the terminal is on, by which a program there prints a
/// time: a remote node's as its Worker read them with the sample, else this computer's. None when
/// that machine's zone is not known.
fn local_time(
    viewer: &ViewerAttachment<'_>,
    template: WorkerRequest,
    stop: &AtomicBool,
) -> Option<LocalTime> {
    if viewer.sample.is_none() {
        return LocalTime::here();
    }
    match request(viewer, template, stop, WorkerAction::ReadLocalTime)? {
        (_, WorkerOutcome::LocalTime(time)) => Some(LocalTime {
            now: time.now,
            offset: time.offset,
            change: time.change,
        }),
        _ => None,
    }
}

/// The program status report decides when the Host received it after the Agent process was
/// created; an absent report, or one an earlier program left behind, leaves it to screen rules.
fn reported_detection(
    status: Option<TerminalProgramStatus>,
    agent_created: u64,
) -> Option<Detection> {
    let status = status?;
    (host_time_as_creation(status.reported_at_nanoseconds)? >= agent_created)
        .then(|| Detection::reported(status.state))
}

/// The directory the terminal reported, else `sample`'s root process directory read by `rules`,
/// those of the machine the terminal runs on; none while they are not known.
fn checkpoint_directory(
    rules: Option<crate::local_terminal_service::TerminalPathRules>,
    reported: Option<orchbee_workbench_protocol::WorkbenchDirectoryPath>,
    sample: &TerminalProcessInfo,
) -> Option<orchbee_workbench_protocol::WorkbenchDirectoryPath> {
    reported.or_else(|| {
        sample
            .processes
            .iter()
            .find(|process| process.pid == sample.root_pid)
            .and_then(|process| process.current_directory.as_deref())
            .and_then(|path| rules?.directory(path))
    })
}

#[cfg(all(test, windows))]
mod tests;

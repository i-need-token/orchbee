//! Runs a `Sample`: one observation of a terminal in a single request. The steps are those a
//! Server sampling step by step requests, in its order and under its rules, each run as its own
//! request would run and recorded with the request ID it ran under, so the Server reads them as
//! its own answers. Two frames stay with the Worker: a first frame that a fresh snapshot replaces,
//! and the fresh one when it is the screen the Server read last, whose rows are then not read.

use std::{
    error::Error,
    num::NonZeroU64,
    time::{Duration, Instant},
};

use orchbee_capability_node_protocol::{
    HostTerminalIdentity, MAXIMUM_READ_ROWS_BYTES, MAXIMUM_VIEWER_SAMPLE_BYTES,
    MAXIMUM_VIEWER_SAMPLE_STEPS, OperationId, TerminalViewerAction, TerminalViewerOutcome,
    TerminalViewerRequest, VIEWER_FRAME_POLL_WAITS_MILLISECONDS, ViewerDelivery,
    ViewerFrameVersion, ViewerRowDetail, ViewerSampleRows, ViewerSampleStep, ViewerSnapshotReason,
};
use orchbee_local_ipc::LocalStream as UnixStream;
use orchbee_terminal_protocol::{
    TerminalTextFrame, decode_terminal_text_frame, decode_transport_envelope,
};

use crate::host_connection::{HostBrokerConnection, HostExchange};
use crate::worker_identity::fresh_identity;

/// Host event kinds a frame read meets: a text frame, and a history change it reads past.
const TEXT_FRAME_KIND: u16 = 41;
const HISTORY_CHANGED_KIND: u16 = 53;
/// More than any step takes beside its record: its request ID, action and outcome.
const STEP_BYTES: usize = 256;
/// The events read after each wait for a frame, as a wake of the Worker reads them.
const EVENTS_PER_WAIT: usize = 64;

pub(super) fn run(
    request: TerminalViewerRequest,
    target: HostTerminalIdentity,
    rows: ViewerSampleRows,
    seen: Option<ViewerFrameVersion>,
    host: &HostBrokerConnection,
    server: &UnixStream,
) -> Result<TerminalViewerOutcome, Box<dyn Error>> {
    let mut sample = Sample {
        request,
        host,
        server,
        steps: Vec::new(),
        // The IDs and count, and the Detach that always ends a sample that attached.
        room: MAXIMUM_VIEWER_SAMPLE_BYTES - 33 - STEP_BYTES,
        full: false,
    };
    // The sample takes its own records within this request, so nothing is pushed for it.
    let attach = TerminalViewerAction::Attach {
        host_epoch: target.host_epoch(),
        terminal_id: target.terminal_id(),
        delivery: ViewerDelivery::Hinted,
    };
    if matches!(sample.run(attach)?, Some(TerminalViewerOutcome::Attached)) {
        sample.observe(target, rows, seen)?;
        sample.run(TerminalViewerAction::Detach)?;
    }
    Ok(TerminalViewerOutcome::Sampled(sample.steps))
}

struct Sample<'a> {
    request: TerminalViewerRequest,
    host: &'a HostBrokerConnection,
    server: &'a UnixStream,
    steps: Vec<ViewerSampleStep>,
    room: usize,
    /// A step did not fit, so the sample takes no other before its Detach.
    full: bool,
}

impl Sample<'_> {
    /// The process sample, the terminal's lifecycle, and a fresh frame; with rows, the frame's
    /// visible rows unless it is the one `seen`, a second process sample, which bracket them, and
    /// this computer's local time, in which an Agent there prints one.
    fn observe(
        &mut self,
        target: HostTerminalIdentity,
        rows: ViewerSampleRows,
        seen: Option<ViewerFrameVersion>,
    ) -> Result<(), Box<dyn Error>> {
        self.run(TerminalViewerAction::ReadProcessInfo)?;
        let current = match self.run(TerminalViewerAction::ReadLifecycle { target })? {
            Some(TerminalViewerOutcome::LifecycleObserved {
                target: observed,
                revision,
                ..
            }) if *observed == target => Some(*revision),
            _ => None,
        };
        let frame = self.fresh_frame(seen, current)?;
        if rows == ViewerSampleRows::Skip {
            return Ok(());
        }
        if let Some(frame) = frame {
            // The text is read at the frame's own sequence; the Host takes a later read of the
            // same attachment only at a higher one.
            if self.rows(&frame, ViewerRowDetail::Text, frame.route.sequence)?
                && rows == ViewerSampleRows::Styled
                && let Some(next) = frame.route.sequence.checked_add(1)
            {
                self.rows(&frame, ViewerRowDetail::Render, next)?;
            }
        }
        self.run(TerminalViewerAction::ReadProcessInfo)?;
        self.run(TerminalViewerAction::ReadLocalTime)?;
        Ok(())
    }

    /// A frame no older than the process sample; none when it is the one `seen`, which then stays
    /// with the Worker. The first frame read is that frame when it is at or past `current`, the
    /// revision the lifecycle read named after the sample; one before it can predate the sample,
    /// so it stays with the Worker, and the frame that follows a snapshot asked for after it is.
    fn fresh_frame(
        &mut self,
        seen: Option<ViewerFrameVersion>,
        current: Option<u64>,
    ) -> Result<Option<TerminalTextFrame>, Box<dyn Error>> {
        let Some((initial, step)) = self.read_frame()? else {
            return Ok(None);
        };
        if current.is_some_and(|revision| initial.route.revision >= revision) {
            return Ok(self.unless_seen(initial, step, seen));
        }
        let snapshot = TerminalViewerAction::NeedSnapshot {
            sequence: initial.route.sequence,
            reason: ViewerSnapshotReason::StoreReset,
        };
        if !matches!(
            self.run(snapshot)?,
            Some(TerminalViewerOutcome::FeedbackAccepted)
        ) {
            return Ok(None);
        }
        self.omit(step, TerminalViewerOutcome::FrameSuperseded);
        let Some((fresh, step)) = self.read_frame()? else {
            return Ok(None);
        };
        Ok(self.unless_seen(fresh, step, seen))
    }

    /// `frame`, unless it is the one `seen`, when the record step `step` took stays with the
    /// Worker.
    fn unless_seen(
        &mut self,
        frame: TerminalTextFrame,
        step: usize,
        seen: Option<ViewerFrameVersion>,
    ) -> Option<TerminalTextFrame> {
        let version = ViewerFrameVersion {
            generation: frame.route.generation,
            revision: frame.route.revision,
        };
        if seen == Some(version) {
            self.omit(step, TerminalViewerOutcome::FrameUnchanged);
            return None;
        }
        Some(frame)
    }

    /// The next frame, with the index of the step that took it.
    fn read_frame(&mut self) -> Result<Option<(TerminalTextFrame, usize)>, Box<dyn Error>> {
        for wait in VIEWER_FRAME_POLL_WAITS_MILLISECONDS {
            match self.run(TerminalViewerAction::Poll)? {
                Some(TerminalViewerOutcome::Empty) => self.wait(wait)?,
                Some(TerminalViewerOutcome::Record(record)) => {
                    let Ok(envelope) = decode_transport_envelope(record) else {
                        return Ok(None);
                    };
                    match envelope.kind {
                        HISTORY_CHANGED_KIND => {}
                        TEXT_FRAME_KIND => {
                            let frame = decode_terminal_text_frame(envelope.payload).ok();
                            return Ok(frame.map(|frame| (frame, self.steps.len() - 1)));
                        }
                        _ => return Ok(None),
                    }
                }
                _ => return Ok(None),
            }
        }
        Ok(None)
    }

    /// Keeps the record step `index` took with the Worker, answering `outcome` in its place, and
    /// gives its bytes back to the sample.
    fn omit(&mut self, index: usize, outcome: TerminalViewerOutcome) {
        let Some(step) = self.steps.get_mut(index) else {
            return;
        };
        if let TerminalViewerOutcome::Record(record) = std::mem::replace(&mut step.outcome, outcome)
        {
            self.room += record.len();
        }
    }

    /// Waits at most as long as a Server sampling step by step waits after an empty Poll, taking
    /// the Host events as they arrive, and ends once the sample's viewer holds something to Poll.
    fn wait(&self, milliseconds: u64) -> Result<(), Box<dyn Error>> {
        let deadline = Instant::now() + Duration::from_millis(milliseconds);
        let observation = HostExchange::observer(self.host, self.server);
        loop {
            observation
                .observe_until(EVENTS_PER_WAIT, deadline)
                .map_err(|class| observation.error(class))?;
            if Instant::now() >= deadline
                || self.host.viewers.borrow().holds(self.request.attachment_id)
            {
                return Ok(());
            }
        }
    }

    /// Whether the visible rows of `frame` came back as a record.
    fn rows(
        &mut self,
        frame: &TerminalTextFrame,
        detail: ViewerRowDetail,
        request_sequence: NonZeroU64,
    ) -> Result<bool, Box<dyn Error>> {
        let read = TerminalViewerAction::ReadRows {
            detail,
            start_row: frame.scrollback_rows,
            row_count: frame.geometry.rows,
            revision: frame.route.revision,
            generation: frame.route.generation,
            request_sequence,
            maximum_bytes: MAXIMUM_READ_ROWS_BYTES,
        };
        Ok(matches!(
            self.run(read)?,
            Some(TerminalViewerOutcome::Record(_))
        ))
    }

    /// Takes `action` under a request ID of its own and records it; none once the sample is full,
    /// and none of a step that does not fit, which fills it. The Detach that ends a sample takes
    /// the step and the room kept for it.
    fn run(
        &mut self,
        action: TerminalViewerAction,
    ) -> Result<Option<&TerminalViewerOutcome>, Box<dyn Error>> {
        let detach = action == TerminalViewerAction::Detach;
        if !detach && (self.full || self.steps.len() + 1 >= MAXIMUM_VIEWER_SAMPLE_STEPS) {
            return Ok(None);
        }
        let request_id = OperationId::from_bytes(fresh_identity()?)?;
        let outcome = super::step(
            TerminalViewerRequest {
                request_id,
                action,
                ..self.request
            },
            self.host,
            self.server,
        )?;
        let bytes = STEP_BYTES
            + match &outcome {
                TerminalViewerOutcome::Record(record) => record.len(),
                _ => 0,
            };
        let room = if detach {
            self.room + STEP_BYTES
        } else {
            self.room
        };
        let Some(room) = room.checked_sub(bytes) else {
            self.full = true;
            return Ok(None);
        };
        self.room = room;
        self.steps.push(ViewerSampleStep {
            request_id,
            action,
            outcome,
        });
        Ok(self.steps.last().map(|step| &step.outcome))
    }
}

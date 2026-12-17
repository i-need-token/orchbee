//! The native popup run behind the popup port: one thread that opens, projects, controls and
//! closes a popup over its own logical lane on the Client Connection.

use super::{Geometry, Input, InputQueue, Latest, Phase, PopupLaunch, PopupRun, PopupSpec, Reason};
use crate::background_thread::BackgroundThread;
use crate::local_client::{LocalClient, LocalClientOrigin, LocalOperationClock};
use crate::terminal_projection::TerminalProjection;
use orchbee_client_server_protocol::{
    RequestId, TerminalControlAction, TerminalControlOutcome, TerminalControlRequest,
    TerminalViewerAction, TerminalViewerOutcome, TerminalViewerRequest,
};
use orchbee_local_ipc::{AsLocalIo, LocalStream};
use orchbee_terminal_protocol::{AttachmentId, HostEpoch};
use orchbee_workbench_protocol::{
    PluginAction, PluginOutcome, PluginRequest, ProtocolVersion, SessionId, WorkbenchRequestId,
    WorkbenchTerminalGeometry,
};
use std::{
    io,
    num::NonZeroU64,
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
    thread,
    time::{Duration, Instant},
};

mod protocol;
use protocol::{PopupKind, PopupOutcome};

/// One popup's run on its own thread.
pub(crate) struct Run {
    stopping: Arc<AtomicBool>,
    wake: LocalStream,
    task: BackgroundThread,
}
impl Run {
    /// Starts the run `launch` describes over a lane that `origin` opens.
    pub(crate) fn spawn(
        origin: LocalClientOrigin,
        clock: LocalOperationClock,
        launch: PopupLaunch,
    ) -> io::Result<Self> {
        let PopupLaunch {
            session,
            id,
            spec,
            geometry,
            output,
            desired,
            close,
            input,
        } = launch;
        let stopping = Arc::new(AtomicBool::new(false));
        let (reader, wake) = LocalStream::pair()?;
        let stop = Arc::clone(&stopping);
        let task = BackgroundThread::spawn("orchbee-independent-popup", move || {
            let mut workbench_client = PopupRunner {
                session,
                id,
                clock,
                wake: reader,
                output,
                desired,
                close,
                stop,
                input,
            };
            if let Err(reason) = workbench_client.run(origin, spec, geometry) {
                workbench_client.publish(Phase::Failed(reason), None, None);
            }
        })?;
        Ok(Self {
            stopping,
            wake,
            task,
        })
    }
}
impl PopupRun for Run {
    fn interrupt(&mut self) {
        self.stopping.store(true, Ordering::Release);
        let _ = self.wake.shutdown(std::net::Shutdown::Both);
    }
    fn join(&mut self) {
        let _ = self.task.join();
    }
    fn join_before(&mut self, deadline: Instant) -> io::Result<()> {
        self.task.join_before(deadline)
    }
}
impl Drop for Run {
    fn drop(&mut self) {
        // Only join and the exit deadline wait; an unfinished thread is detached here.
        self.interrupt();
    }
}

struct PopupRunner {
    session: SessionId,
    id: WorkbenchRequestId,
    clock: LocalOperationClock,
    wake: LocalStream,
    output: Arc<Mutex<Latest>>,
    desired: Arc<Mutex<Geometry>>,
    close: Arc<AtomicBool>,
    stop: Arc<AtomicBool>,
    input: InputQueue,
}
impl PopupRunner {
    fn deadline(&self) -> Instant {
        self.clock.now() + Duration::from_secs(2)
    }
    fn publish(
        &self,
        phase: Phase,
        title: Option<String>,
        projection: Option<(TerminalProjection, Geometry)>,
    ) {
        if let Ok(mut latest) = self.output.lock() {
            latest.serial = latest.serial.saturating_add(1);
            latest.phase = phase;
            if let Some(title) = title {
                latest.title = title;
            }
            if let Some((projection, geometry)) = projection {
                latest.projection = Some(Arc::new(projection));
                latest.geometry = geometry;
            }
            if matches!(phase, Phase::Closed | Phase::Refused(_) | Phase::Failed(_)) {
                latest.projection = None;
            }
        }
    }
    fn plugin(
        &self,
        client: &mut LocalClient,
        action: PluginAction,
    ) -> Result<PluginOutcome, Reason> {
        let deadline = self.clock.now()
            + if matches!(action, PluginAction::PopupOpen { .. }) {
                Duration::from_secs(20)
            } else {
                Duration::from_secs(2)
            };
        client
            .plugin(
                PluginRequest {
                    protocol_version: ProtocolVersion,
                    session_id: self.session.clone(),
                    request_id: request_id()?,
                    action,
                },
                deadline,
                Some(self.wake.as_local_io()),
            )
            .map(|result| result.outcome)
            .map_err(|_| Reason::ProjectionUnavailable)
    }
    fn viewer(
        &self,
        client: &mut LocalClient,
        action: TerminalViewerAction,
    ) -> Result<TerminalViewerOutcome, Reason> {
        client
            .submit_terminal_viewer_cancellable(
                TerminalViewerRequest::new(client_id()?, action),
                Some(self.deadline()),
                Some(self.wake.as_local_io()),
            )
            .map(|result| result.outcome().clone())
            .map_err(|_| Reason::ProjectionUnavailable)
    }
    fn control(
        &self,
        client: &mut LocalClient,
        action: TerminalControlAction,
    ) -> Result<TerminalControlOutcome, Reason> {
        client
            .submit_terminal_control_cancellable(
                TerminalControlRequest::new(client_id()?, action),
                Some(self.deadline()),
                Some(self.wake.as_local_io()),
            )
            .map(|result| result.outcome().clone())
            .map_err(|_| Reason::Interrupted)
    }
    fn run(
        &mut self,
        origin: LocalClientOrigin,
        spec: PopupSpec,
        mut geometry: Geometry,
    ) -> Result<(), Reason> {
        let mut client = origin
            .lane_before_cancellable(
                self.deadline(),
                self.clock.clone(),
                Some(self.wake.as_local_io()),
            )
            .map_err(|_| Reason::ProjectionUnavailable)?;
        if self.stop.load(Ordering::Acquire) {
            return Err(Reason::Interrupted);
        }
        let launch_geometry = WorkbenchTerminalGeometry::new(
            geometry.columns(),
            geometry.rows(),
            geometry.cell_pixel_width(),
            geometry.cell_pixel_height(),
        )
        .map_err(|_| Reason::Busy)?;
        let kind = PopupKind::of(&spec);
        let opened = match spec {
            PopupSpec::Configured(spec) => self
                .configured(
                    &mut client,
                    orchbee_workbench_protocol::ConfiguredCommandAction::PopupOpen {
                        popup_id: self.id.clone(),
                        spec,
                        geometry: launch_geometry,
                    },
                )
                .and_then(PopupOutcome::configured),
            PopupSpec::Plugin(spec) => self
                .plugin(
                    &mut client,
                    PluginAction::PopupOpen {
                        popup_id: self.id.clone(),
                        spec,
                        geometry: launch_geometry,
                    },
                )
                .and_then(PopupOutcome::plugin),
        }?;
        let title = match opened {
            PopupOutcome::Opened(title) => title,
            PopupOutcome::Refused(reason) => {
                self.publish(Phase::Refused(reason), None, None);
                return Ok(());
            }
            PopupOutcome::Closed => {
                self.publish(Phase::Closed, None, None);
                return Ok(());
            }
            _ => return Err(Reason::Interrupted),
        };
        let TerminalViewerOutcome::Attached {
            attachment_id,
            host_epoch,
            host_terminal_id,
            ..
        } = self.viewer(
            &mut client,
            TerminalViewerAction::Attach {
                terminal_create_request_id: RequestId::parse(self.id.as_str())
                    .map_err(|_| Reason::TargetUnavailable)?,
            },
        )?
        else {
            return Err(Reason::ProjectionUnavailable);
        };
        let mut projection = TerminalProjection::new(
            AttachmentId::parse(attachment_id.as_str())
                .map_err(|_| Reason::ProjectionUnavailable)?,
            HostEpoch::parse(host_epoch.as_str()).map_err(|_| Reason::ProjectionUnavailable)?,
        )
        .with_host_terminal(host_terminal_id);
        let TerminalControlOutcome::Acquired { controller_id } = self.control(
            &mut client,
            TerminalControlAction::Acquire {
                attachment_id: attachment_id.clone(),
            },
        )?
        else {
            return Err(Reason::TargetUnavailable);
        };
        self.publish(Phase::Opening, Some(title), None);
        let mut sequence = 1u64;
        // Child process completion is currently exposed only by the Host status read.
        let mut observe_at = self.clock.now() + Duration::from_secs(1);
        while !self.close.load(Ordering::Acquire) {
            if self.stop.load(Ordering::Acquire) {
                return Err(Reason::Interrupted);
            }
            let desired = *self.desired.lock().map_err(|_| Reason::Busy)?;
            let next_sequence = |sequence: &mut u64| {
                let current = NonZeroU64::new(*sequence).ok_or(Reason::Interrupted)?;
                *sequence = sequence.checked_add(1).ok_or(Reason::Interrupted)?;
                Ok::<_, Reason>(current)
            };
            if desired != geometry {
                let action = TerminalControlAction::Resize {
                    attachment_id: attachment_id.clone(),
                    controller_id: controller_id.clone(),
                    sequence: next_sequence(&mut sequence)?,
                    geometry: desired,
                };
                if !matches!(self.control(&mut client, action)?, TerminalControlOutcome::Resized { geometry: accepted } if accepted == desired)
                {
                    return Err(Reason::Interrupted);
                }
                geometry = desired;
                projection.clear_frame();
                self.publish(Phase::Opening, None, Some((projection.clone(), geometry)));
            }
            // One queued input per turn, so projection and close are never starved.
            if let Some(input) = self.input.take() {
                let action = match input {
                    Input::Bytes(bytes) => TerminalControlAction::Input {
                        attachment_id: attachment_id.clone(),
                        controller_id: controller_id.clone(),
                        sequence: next_sequence(&mut sequence)?,
                        bytes,
                    },
                    Input::Paste(content) => TerminalControlAction::Paste {
                        attachment_id: attachment_id.clone(),
                        controller_id: controller_id.clone(),
                        sequence: next_sequence(&mut sequence)?,
                        content,
                    },
                };
                if !matches!(
                    self.control(&mut client, action)?,
                    TerminalControlOutcome::InputAccepted {}
                        | TerminalControlOutcome::Pasted { .. }
                ) {
                    return Err(Reason::Interrupted);
                }
            }
            match self.viewer(
                &mut client,
                TerminalViewerAction::Poll {
                    attachment_id: attachment_id.clone(),
                },
            )? {
                TerminalViewerOutcome::Record(record) => {
                    let feedback = projection
                        .receive_for_geometry(&record, Some(geometry))
                        .map_err(|_| Reason::ProjectionUnavailable)?;
                    if let Some(feedback) = feedback
                        && !matches!(
                            self.viewer(&mut client, feedback)?,
                            TerminalViewerOutcome::FeedbackAccepted {}
                        )
                    {
                        return Err(Reason::ProjectionUnavailable);
                    }
                    self.publish(
                        if projection.frame().is_some() {
                            Phase::Active
                        } else {
                            Phase::Opening
                        },
                        None,
                        Some((projection.clone(), geometry)),
                    );
                }
                TerminalViewerOutcome::Empty {} => {}
                TerminalViewerOutcome::Attached { .. }
                | TerminalViewerOutcome::FeedbackAccepted { .. }
                | TerminalViewerOutcome::Detached { .. }
                | TerminalViewerOutcome::Rejected { .. }
                | TerminalViewerOutcome::RowsRejected { .. }
                | TerminalViewerOutcome::Unavailable { .. } => {
                    return Err(Reason::ProjectionUnavailable);
                }
            }
            if self.clock.now() >= observe_at {
                match self.read_popup(&mut client, kind)? {
                    PopupOutcome::State(true) | PopupOutcome::Closed => {
                        self.close.store(true, Ordering::Release)
                    }
                    PopupOutcome::State(false) | PopupOutcome::Unread => {}
                    _ => return Err(Reason::Interrupted),
                }
                observe_at = self.clock.now() + Duration::from_secs(1);
            }
            // The Host viewer protocol supplies pull frames and has no output-ready event.
            thread::sleep(Duration::from_millis(20));
        }
        self.publish(Phase::Closing, None, None);
        // Only a known Detach lets the same connection continue toward an acknowledged Close.
        if !matches!(
            self.viewer(&mut client, TerminalViewerAction::Detach { attachment_id })?,
            TerminalViewerOutcome::Detached {}
        ) {
            return Err(Reason::Interrupted);
        }
        match self.close_popup(&mut client, kind)? {
            PopupOutcome::Closed => {}
            PopupOutcome::Closing => {
                let deadline = self.clock.now() + Duration::from_secs(30);
                loop {
                    if self.stop.load(Ordering::Acquire) || self.clock.now() >= deadline {
                        return Err(Reason::Expired);
                    }
                    match self.read_popup(&mut client, kind)? {
                        PopupOutcome::Closed => break,
                        // Host termination completion has no event source in this protocol.
                        PopupOutcome::State(_) | PopupOutcome::Unread => {
                            thread::sleep(Duration::from_millis(100));
                        }
                        _ => return Err(Reason::Interrupted),
                    }
                }
            }
            _ => return Err(Reason::Interrupted),
        }
        self.publish(Phase::Closed, None, None);
        Ok(())
    }
}
fn request_id() -> Result<WorkbenchRequestId, Reason> {
    let mut bytes = [0u8; 16];
    getrandom::fill(&mut bytes).map_err(|_| Reason::Busy)?;
    WorkbenchRequestId::parse(&format!("{:032x}", u128::from_be_bytes(bytes)))
        .map_err(|_| Reason::Busy)
}
fn client_id() -> Result<RequestId, Reason> {
    RequestId::parse(request_id()?.as_str()).map_err(|_| Reason::Busy)
}

#[cfg(test)]
mod tests;

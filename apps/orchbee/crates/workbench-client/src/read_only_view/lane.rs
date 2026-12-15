//! One read-only view's run: a thread that attaches a viewer over its own logical lane on the
//! Client Connection without acquiring control, takes frames while the viewer holds them, and
//! detaches when asked to stop. Once the viewer holds nothing, only the Server's hint that it holds
//! something again wakes the run: a quiet terminal costs no request, and a lost hint waits for the
//! terminal's next change. A view shows a summary, so a busy terminal yields at most ten frames a
//! second to it.

use super::{ReadOnlyLatest, ReadOnlyLaunch, ReadOnlyRun, ReadOnlyTarget};
use crate::background_thread::BackgroundThread;
use crate::local_client::{LocalClient, LocalClientOrigin, LocalOperationClock};
use crate::terminal_projection::TerminalProjection;
use orchbee_client_server_protocol::{
    RequestId, SessionId, TerminalId, TerminalViewerAction, TerminalViewerOutcome,
    TerminalViewerRequest, ViewerId, WorkerId,
};
use orchbee_local_ipc::{AsLocalIo, LocalStream};
use orchbee_terminal_protocol::{AttachmentId, HostEpoch};
use std::{
    io,
    sync::{
        Arc, Mutex, PoisonError,
        atomic::{AtomicBool, Ordering},
        mpsc::{self, Receiver, SyncSender},
    },
    time::{Duration, Instant},
};

/// The least time between two frames a view takes.
const FRAME_INTERVAL: Duration = Duration::from_millis(100);

/// One view's run on its own thread.
pub(crate) struct Run {
    stopping: Arc<AtomicBool>,
    signal: SyncSender<()>,
    wake: LocalStream,
    task: BackgroundThread,
}

impl Run {
    /// Starts the run `launch` describes over a lane that `origin` opens.
    pub(crate) fn spawn(
        origin: LocalClientOrigin,
        clock: LocalOperationClock,
        launch: ReadOnlyLaunch,
    ) -> io::Result<Self> {
        let stopping = Arc::new(AtomicBool::new(false));
        let (reader, wake) = LocalStream::pair()?;
        // One pending signal stands for any number of hints since the last wait.
        let (signal, signals) = mpsc::sync_channel(1);
        let stop = Arc::clone(&stopping);
        let hinted = signal.clone();
        let task = BackgroundThread::spawn("orchbee-read-only-view", move || {
            let mut runner = Runner {
                clock,
                wake: reader,
                stop,
                output: launch.output,
                window: launch.wake,
                signals,
                hinted,
            };
            let _ = runner.run(&origin, &launch.target);
            runner.publish(None, true);
        })?;
        Ok(Self {
            stopping,
            signal,
            wake,
            task,
        })
    }
}

impl ReadOnlyRun for Run {
    fn interrupt(&mut self) {
        self.stopping.store(true, Ordering::Release);
        let _ = self.signal.try_send(());
    }
    fn join_before(&mut self, deadline: Instant) -> io::Result<()> {
        // Process exit cancels the request under way instead of waiting for its deadline.
        let _ = self.wake.shutdown(std::net::Shutdown::Both);
        self.task.join_before(deadline)
    }
}

impl Drop for Run {
    fn drop(&mut self) {
        // Only the exit deadline waits; an unfinished thread detaches on its own.
        self.interrupt();
    }
}

struct Runner {
    clock: LocalOperationClock,
    wake: LocalStream,
    stop: Arc<AtomicBool>,
    output: Arc<Mutex<ReadOnlyLatest>>,
    window: Arc<dyn Fn() + Send + Sync>,
    signals: Receiver<()>,
    hinted: SyncSender<()>,
}

/// Why a run ends before its window asks it to.
struct Ended;

impl Runner {
    fn deadline(&self) -> Instant {
        self.clock.now() + Duration::from_secs(2)
    }

    fn stopping(&self) -> bool {
        self.stop.load(Ordering::Acquire)
    }

    fn publish(&self, projection: Option<&TerminalProjection>, ended: bool) {
        {
            let mut latest = self.output.lock().unwrap_or_else(PoisonError::into_inner);
            latest.serial = latest.serial.saturating_add(1);
            if let Some(projection) = projection {
                latest.projection = Some(Arc::new(projection.clone()));
            }
            latest.ended |= ended;
        }
        (self.window)();
    }

    fn viewer(
        &self,
        client: &mut LocalClient,
        action: TerminalViewerAction,
    ) -> Result<TerminalViewerOutcome, Ended> {
        client
            .submit_terminal_viewer_cancellable(
                TerminalViewerRequest::new(request_id()?, action),
                Some(self.deadline()),
                Some(self.wake.as_local_io()),
            )
            .map(|result| result.outcome().clone())
            .map_err(|_| Ended)
    }

    fn run(&mut self, origin: &LocalClientOrigin, target: &ReadOnlyTarget) -> Result<(), Ended> {
        let mut client = origin
            .lane_before_cancellable(
                self.deadline(),
                self.clock.clone(),
                Some(self.wake.as_local_io()),
            )
            .map_err(|_| Ended)?;
        // Known once the viewer attaches; until then every hint wakes the run, which polls once.
        let viewer = Arc::new(Mutex::new(None::<u128>));
        let watched = Arc::clone(&viewer);
        let hinted = self.hinted.clone();
        // Without hints the view would never see a change, so it holds no viewer at all.
        let Some(_watch) = client.origin().watch_viewer_ready(move |hint| {
            let ours = *watched.lock().unwrap_or_else(PoisonError::into_inner);
            if ours.is_none_or(|ours| ours == hint.value()) {
                let _ = hinted.try_send(());
            }
        }) else {
            return Err(Ended);
        };
        if self.stopping() {
            return Ok(());
        }
        let TerminalViewerOutcome::Attached {
            attachment_id,
            host_epoch,
            host_terminal_id,
            ..
        } = self.viewer(
            &mut client,
            TerminalViewerAction::AttachBinding {
                session_id: SessionId::parse(target.session.as_str()).map_err(|_| Ended)?,
                worker_id: WorkerId::parse(target.worker.as_str()).map_err(|_| Ended)?,
                terminal_id: TerminalId::parse(target.terminal.as_str()).map_err(|_| Ended)?,
            },
        )?
        else {
            return Err(Ended);
        };
        let attachment = AttachmentId::parse(attachment_id.as_str()).map_err(|_| Ended)?;
        *viewer.lock().unwrap_or_else(PoisonError::into_inner) =
            Some(u128::from_be_bytes(*attachment.as_bytes()));
        let mut projection = TerminalProjection::new(
            attachment,
            HostEpoch::parse(host_epoch.as_str()).map_err(|_| Ended)?,
        )
        .with_host_terminal(host_terminal_id);
        let result = self.follow(&mut client, &attachment_id, &mut projection);
        // Only a known Detach frees the viewer at once; otherwise the Server releases it with the
        // lane.
        let _ = self.viewer(
            &mut client,
            TerminalViewerAction::Detach {
                attachment_id: attachment_id.clone(),
            },
        );
        result
    }

    /// Takes what the viewer holds now, which covers a first frame hinted before the viewer was
    /// known, and each frame behind it, then waits for a hint, until the window asks the run to
    /// stop.
    fn follow(
        &self,
        client: &mut LocalClient,
        attachment_id: &ViewerId,
        projection: &mut TerminalProjection,
    ) -> Result<(), Ended> {
        loop {
            if self.stopping() {
                return Ok(());
            }
            let polled = self.clock.now();
            match self.viewer(
                client,
                TerminalViewerAction::Poll {
                    attachment_id: attachment_id.clone(),
                },
            )? {
                TerminalViewerOutcome::Record(record) => {
                    let feedback = projection
                        .receive_for_geometry(&record, None)
                        .map_err(|_| Ended)?;
                    if let Some(feedback) = feedback
                        && !matches!(
                            self.viewer(client, feedback)?,
                            TerminalViewerOutcome::FeedbackAccepted {}
                        )
                    {
                        return Err(Ended);
                    }
                    if projection.frame().is_some() {
                        self.publish(Some(projection), false);
                    }
                    // Another frame may wait behind this one, its hint taken with this one's.
                    self.pause_until(polled + FRAME_INTERVAL);
                }
                TerminalViewerOutcome::Empty {} => {
                    // The Worker hints again when the viewer holds more; the stop signal shares
                    // the wait.
                    if self.signals.recv().is_err() {
                        return Ok(());
                    }
                }
                TerminalViewerOutcome::Attached { .. }
                | TerminalViewerOutcome::FeedbackAccepted { .. }
                | TerminalViewerOutcome::Detached { .. }
                | TerminalViewerOutcome::Rejected { .. }
                | TerminalViewerOutcome::RowsRejected { .. }
                | TerminalViewerOutcome::Unavailable { .. } => return Err(Ended),
            }
        }
    }

    /// Waits until `until` or a stop; a hint meanwhile is answered by the Poll that follows.
    fn pause_until(&self, until: Instant) {
        while !self.stopping() {
            let left = until.saturating_duration_since(self.clock.now());
            if left.is_zero() {
                return;
            }
            let _ = self.signals.recv_timeout(left);
        }
    }
}

fn request_id() -> Result<RequestId, Ended> {
    let mut bytes = [0u8; 16];
    getrandom::fill(&mut bytes).map_err(|_| Ended)?;
    RequestId::parse(&format!("{:032x}", u128::from_be_bytes(bytes))).map_err(|_| Ended)
}

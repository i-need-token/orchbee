//! The native lane behind the Agent read port: bounded Agent/Panel domain jobs share one
//! multiplexed Client carrier.
//! The worker owns only its logical lane, sequential read state and cancellation wake.
//! Physical admission and reconnect belong to the connection actor.

// module-layer: workflow

use orchbee_local_ipc::AsLocalIo;

use crate::background_thread::BackgroundThread;
#[cfg(windows)]
use orchbee_local_ipc::LocalStream as OwnedFd;
#[cfg(unix)]
use std::os::fd::OwnedFd;
use std::{
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
        mpsc::{self, Receiver, SyncSender},
    },
    time::Instant,
};

use orchbee_agent_observation_protocol::{
    AgentListCursor, AgentListOutcome, AgentListRejectionReason, AgentReadRequest, AgentReadResult,
    AgentSafeInteger, AgentSessionSummary, MAXIMUM_LIST_LIMIT, ObapRequestId,
};
use orchbee_client_exchange::{Exchange, Exchanges};
use orchbee_tui::machine_observation::port::ObservationPort;
use orchbee_workbench_protocol::WorkbenchRequestId;

use crate::local_client::{
    LocalClient, LocalClientOrigin, LocalOperationClock, agent::AgentExchangeError,
};

/// 512 sessions at 100 items per page, rounded up — the walk's page bound.
/// A cursor that outlives the bound yields `complete: false`, never a
/// silently truncated listing presented as whole.
const MAXIMUM_LIST_PAGES: usize = 6;
mod attention;
mod pane_graphics;
mod panel_reports;
mod physical_attention;

use orchbee_tui::workbench_client::agent_read_port::{
    AgentReadLane, LaneCommand, LaneFailure, LaneOutcome,
};

/// One completed list walk — `complete` is false when the page bound or
/// the restart budget was hit; the accumulated pages are still canonical
/// and may be shown with the incomplete marker.
pub(super) struct ListRound {
    pub(super) items: Vec<AgentSessionSummary>,
    pub(super) complete: bool,
    pub(super) revision: Option<u64>,
}

/// The lane's connection as a bounded read reaches it: the shutdown flag and the deadline end the
/// read, and the wake interrupts its exchanges.
struct LaneObservation<'a> {
    client: &'a mut LocalClient,
    clock: &'a LocalOperationClock,
    wake: orchbee_local_ipc::LocalIo<'a>,
    shutdown: &'a AtomicBool,
}

impl ObservationPort for LaneObservation<'_> {
    fn exchanges(&mut self) -> Exchanges<impl Exchange + '_> {
        self.client.exchanges(Some(self.wake))
    }

    fn request_id(&mut self) -> Result<WorkbenchRequestId, ()> {
        mint_request_id()
            .ok()
            .and_then(|id| WorkbenchRequestId::parse(id.as_str()).ok())
            .ok_or(())
    }

    fn check(&self, deadline: Instant) -> Result<(), ()> {
        if self.shutdown.load(Ordering::SeqCst) || self.clock.now() >= deadline {
            Err(())
        } else {
            Ok(())
        }
    }
}

/// One lane handle: command channel, outcome drain, the wake
/// pipe's write end, and the thread join for bounded shutdown. The
/// sender is optional so `close` can drop it (waking `recv`) before
/// joining — a `Drop` type cannot move fields out otherwise.
pub(super) struct Lane {
    commands: Option<SyncSender<LaneCommand>>,
    outcomes: Receiver<LaneOutcome>,
    wake: OwnedFd,
    shutdown: Arc<AtomicBool>,
    thread: BackgroundThread,
}

impl Lane {
    pub(super) fn spawn(
        origin: LocalClientOrigin,
        clock: LocalOperationClock,
    ) -> std::io::Result<Self> {
        let (commands, command_rx) = mpsc::sync_channel(1);
        let (outcome_tx, outcomes) = mpsc::sync_channel(1);
        let (wake_read, wake_write) = wake_pair()?;
        let shutdown = Arc::new(AtomicBool::new(false));
        let thread = BackgroundThread::spawn("orchbee-agent-lane", {
            let shutdown = Arc::clone(&shutdown);
            move || run(origin, clock, command_rx, outcome_tx, wake_read, shutdown)
        })?;
        Ok(Self {
            commands: Some(commands),
            outcomes,
            wake: wake_write,
            shutdown,
            thread,
        })
    }
}

impl AgentReadLane for Lane {
    /// Queue the next lane operation; `false` means the lane thread is
    /// gone and the caller should drop this handle (the next intent
    /// respawns the lane from the origin).
    fn send(&self, command: LaneCommand) -> bool {
        self.commands
            .as_ref()
            .is_some_and(|commands| commands.try_send(command).is_ok())
    }

    /// Non-blocking liveness probe: the spawn path defers while a
    /// predecessor thread is still exiting so at most one lane thread is
    /// alive at a time — the UI never blocks on a join outside `close`.
    fn finished(&self) -> bool {
        self.thread.is_finished()
    }

    fn take_outcome(&mut self) -> Option<LaneOutcome> {
        self.outcomes.try_recv().ok()
    }

    /// Ask the thread to exit: the shutdown flag ends the loop at its
    /// next boundary, the wake byte interrupts any in-flight exchange,
    /// and the dropped sender ends `recv` even when the thread is idle.
    /// An owner that retires a lane without joining keeps the handle until
    /// the thread has actually exited.
    fn interrupt(&mut self) {
        self.shutdown.store(true, Ordering::SeqCst);
        let _ = signal_wake(&self.wake);
        drop(self.commands.take());
    }

    /// Process exit: observes the thread's end against the shared deadline.
    fn stop_before(&mut self, deadline: Instant) -> std::io::Result<()> {
        self.interrupt();
        self.thread.join_before(deadline)
    }

    /// Bounded close: the wake byte interrupts any in-flight exchange and
    /// the dropped command channel ends the loop after the current
    /// operation — `join` returns without waiting out a full deadline.
    fn close(mut self: Box<Self>) {
        self.interrupt();
        let _ = self.thread.join();
    }
}

impl Drop for Lane {
    fn drop(&mut self) {
        // Only close and stop_before wait; an unfinished thread is detached here.
        self.interrupt();
    }
}

fn run(
    origin: LocalClientOrigin,
    clock: LocalOperationClock,
    commands: Receiver<LaneCommand>,
    outcomes: SyncSender<LaneOutcome>,
    wake_read: OwnedFd,
    shutdown: Arc<AtomicBool>,
) {
    let mut client: Option<LocalClient> = None;
    while let Ok(command) = commands.recv() {
        if shutdown.load(Ordering::SeqCst) {
            break;
        }
        let outcome = match command {
            LaneCommand::Graphics {
                epoch,
                job,
                deadline,
            } => LaneOutcome::Graphics {
                epoch,
                result: pane_graphics::read_round(
                    &origin,
                    &clock,
                    &mut client,
                    job,
                    deadline,
                    wake_read.as_local_io(),
                    &shutdown,
                ),
            },
            LaneCommand::PhysicalAttention { epoch, deadline } => LaneOutcome::PhysicalAttention {
                epoch,
                result: physical_attention::read_round(
                    &origin,
                    &clock,
                    &mut client,
                    deadline,
                    wake_read.as_local_io(),
                    &shutdown,
                ),
            },
            LaneCommand::PanelReports {
                epoch,
                scope,
                deadline,
            } => LaneOutcome::PanelReports {
                epoch,
                result: panel_reports::read_round(
                    &origin,
                    &clock,
                    &mut client,
                    scope,
                    deadline,
                    wake_read.as_local_io(),
                    &shutdown,
                ),
            },
            LaneCommand::Attention {
                epoch,
                cursor,
                revision,
                deadline,
            } => LaneOutcome::Attention {
                epoch,
                result: attention::read_round(
                    &origin,
                    &clock,
                    &mut client,
                    cursor,
                    revision,
                    deadline,
                    wake_read.as_local_io(),
                    &shutdown,
                ),
            },
        };
        if outcomes.try_send(outcome).is_err() {
            break;
        }
    }
}

/// Walk the full list within the caller's deadline: bounded pages, all
/// pages on one revision, cursor rejections and revision splices restart
/// the walk once — a second failure yields `complete: false` rather than
/// a spliced or truncated listing passed off as whole.
fn list_round(
    origin: &LocalClientOrigin,
    clock: &LocalOperationClock,
    client: &mut Option<LocalClient>,
    deadline: Instant,
    wake: orchbee_local_ipc::LocalIo<'_>,
    shutdown: &Arc<AtomicBool>,
) -> Result<ListRound, LaneFailure> {
    let mut restarted = false;
    'round: loop {
        let mut items = Vec::new();
        let mut cursor: Option<AgentListCursor> = None;
        let mut revision: Option<u64> = None;
        for _page in 0..MAXIMUM_LIST_PAGES {
            if shutdown.load(Ordering::SeqCst) {
                return Err(LaneFailure::Transport);
            }
            let request = AgentReadRequest::List {
                request_id: mint_request_id()?,
                include_ended: true,
                limit: AgentSafeInteger::new(MAXIMUM_LIST_LIMIT),
                cursor,
            };
            let AgentReadResult::List { result, .. } =
                submit(origin, clock, client, request, deadline, wake)?
            else {
                // The submit path already enforces operation correlation;
                // a different result kind means the transport lied.
                return Err(LaneFailure::Transport);
            };
            match result.outcome {
                AgentListOutcome::Listed {
                    items: page,
                    next_cursor,
                    revision: page_revision,
                } => {
                    match revision {
                        None => revision = Some(page_revision.value()),
                        Some(held) if held == page_revision.value() => {}
                        Some(_) => {
                            // The runtime moved under the walk: never
                            // splice two revisions into one sequence.
                            if restarted {
                                return Ok(ListRound {
                                    items,
                                    complete: false,
                                    revision,
                                });
                            }
                            restarted = true;
                            continue 'round;
                        }
                    }
                    items.extend(page);
                    match next_cursor {
                        Some(next) => cursor = Some(next),
                        None => {
                            return Ok(ListRound {
                                items,
                                complete: true,
                                revision,
                            });
                        }
                    }
                }
                AgentListOutcome::Rejected {
                    reason:
                        AgentListRejectionReason::CursorInvalid | AgentListRejectionReason::CursorStale,
                } => {
                    if restarted {
                        return Ok(ListRound {
                            items,
                            complete: false,
                            revision,
                        });
                    }
                    restarted = true;
                    continue 'round;
                }
                AgentListOutcome::Rejected {
                    reason: AgentListRejectionReason::ReadDenied,
                } => return Err(LaneFailure::Denied),
                AgentListOutcome::Unavailable { .. } => {
                    return Err(LaneFailure::Unavailable);
                }
            }
        }
        // Page bound reached with a live cursor — honest truncation.
        return Ok(ListRound {
            items,
            complete: false,
            revision,
        });
    }
}

/// One exchange on the shared carrier, acquiring a logical scope when its handle
/// is empty (startup) or its connection has gone. A submit error drops the handle
/// only once that connection is gone (see `drop_disconnected_lane`). A stream-scoped
/// unknown on a live connection keeps the handle, and the next request reuses it.
pub(super) fn ensure_live_lane<'a>(
    origin: &LocalClientOrigin,
    clock: &LocalOperationClock,
    client_slot: &'a mut Option<LocalClient>,
    deadline: Instant,
    wake: orchbee_local_ipc::LocalIo<'_>,
) -> Result<&'a mut LocalClient, LaneFailure> {
    if client_slot
        .as_ref()
        .is_none_or(|client| client.generation().is_none())
    {
        *client_slot = Some(
            origin
                .lane_before_cancellable(deadline, clock.clone(), Some(wake))
                .map_err(|_| LaneFailure::Transport)?,
        );
    }
    client_slot.as_mut().ok_or(LaneFailure::Transport)
}

pub(super) fn drop_disconnected_lane(client_slot: &mut Option<LocalClient>) {
    if client_slot
        .as_ref()
        .is_some_and(|client| client.generation().is_none())
    {
        *client_slot = None;
    }
}

fn submit(
    origin: &LocalClientOrigin,
    clock: &LocalOperationClock,
    client_slot: &mut Option<LocalClient>,
    request: AgentReadRequest,
    deadline: Instant,
    wake: orchbee_local_ipc::LocalIo<'_>,
) -> Result<AgentReadResult, LaneFailure> {
    let client = ensure_live_lane(origin, clock, client_slot, deadline, wake)?;
    match client.submit_agent_read_before_cancellable(request, deadline, Some(wake)) {
        Ok(result) => Ok(result),
        Err(
            AgentExchangeError::ConnectionUnavailable
            | AgentExchangeError::RequestEncoding(_)
            | AgentExchangeError::RequestNotSubmitted(_)
            | AgentExchangeError::Failed { .. },
        ) => {
            drop_disconnected_lane(client_slot);
            Err(LaneFailure::Transport)
        }
    }
}

/// 16 bytes of operating-system entropy rendered as 32 lowercase hex characters —
/// the same request-id discipline the CLI uses.
fn mint_request_id() -> Result<ObapRequestId, LaneFailure> {
    let mut bytes = [0_u8; 16];
    getrandom::fill(&mut bytes).map_err(|_| LaneFailure::Transport)?;
    ObapRequestId::parse(&format!("{:032x}", u128::from_be_bytes(bytes)))
        .map_err(|_| LaneFailure::Transport)
}

#[cfg(unix)]
fn wake_pair() -> std::io::Result<(OwnedFd, OwnedFd)> {
    nix::unistd::pipe().map_err(Into::into)
}
#[cfg(windows)]
fn wake_pair() -> std::io::Result<(OwnedFd, OwnedFd)> {
    OwnedFd::pair()
}
#[cfg(unix)]
fn signal_wake(wake: &OwnedFd) -> std::io::Result<usize> {
    nix::unistd::write(wake, &[1]).map_err(Into::into)
}
#[cfg(windows)]
fn signal_wake(mut wake: &OwnedFd) -> std::io::Result<usize> {
    std::io::Write::write(&mut wake, &[1])
}

//! The native client control run behind the client control port: one thread with bounded
//! observations and owned cancellation over its own logical lane on the Client Connection.
use super::{
    ClientControlRun, CommandCompletion, CommandFailure, ControlHandoff, Delivery,
    LayoutCompletion, Sample, Shared,
};
use crate::background_thread::BackgroundThread;
use crate::local_client::{LocalClientOrigin, LocalOperationClock};
use orchbee_local_ipc::{AsLocalIo, LocalStream};
use orchbee_workbench_protocol::{
    ClientViewAction, ClientViewControl, ClientViewIntent, ClientViewOutcome, ProtocolVersion,
    SessionId, SnapshotReadIntent, WorkbenchClientViewRequest, WorkbenchRequestId,
    WorkbenchSnapshotOutcome,
};
use std::thread::{self, JoinHandle};
use std::{
    io,
    sync::Arc,
    time::{Duration, Instant},
};
mod configured_command;
mod desktop;
mod split_ratio;

const STARTUP_ADMISSION_TOTAL_TIMEOUT: Duration = Duration::from_secs(2);

/// One lane's run on its own thread.
pub(in crate::workbench_client) struct Run {
    wake: LocalStream,
    changed: LocalStream,
    task: BackgroundThread,
}
impl Run {
    /// Starts the run for `session_id` over `handoff`, on a lane that `origin` opens.
    pub(in crate::workbench_client) fn spawn(
        origin: LocalClientOrigin,
        handoff: ControlHandoff,
        clock: LocalOperationClock,
        session_id: SessionId,
    ) -> io::Result<Self> {
        let ControlHandoff(shared) = handoff;
        let (wake_read, wake) = LocalStream::pair()?;
        let (changes, changed) = LocalStream::pair()?;
        changes.set_nonblocking(true)?;
        changed.set_nonblocking(true)?;
        let task = BackgroundThread::spawn("orchbee-client-control", move || {
            run(&shared, origin, clock, session_id, &wake_read, &changes);
            let (lock, signal) = &*shared;
            if let Ok(mut handoff) = lock.lock() {
                handoff.failed = true;
            }
            signal.notify_all();
        })?;
        Ok(Self {
            wake,
            changed,
            task,
        })
    }
}
impl ClientControlRun for Run {
    fn notify(&self) -> bool {
        crate::local_client::subscription::notify(&self.changed).is_ok()
    }
    fn interrupt(&mut self) {
        // Closing our wake endpoint interrupts admission and exchange without waiting for a peer.
        let _ = self.wake.shutdown(std::net::Shutdown::Both);
        let _ = self.changed.shutdown(std::net::Shutdown::Both);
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

fn run(
    shared: &Shared,
    origin: LocalClientOrigin,
    clock: LocalOperationClock,
    session_id: SessionId,
    wake: &LocalStream,
    changes: &LocalStream,
) {
    let Ok(mut client) = origin.lane_before_cancellable(
        clock.now() + STARTUP_ADMISSION_TOTAL_TIMEOUT,
        clock.clone(),
        Some(wake.as_local_io()),
    ) else {
        return;
    };
    let mut invocation_task: Option<configured_command::Invocation> = None;
    let mut layout_task: Option<split_ratio::Mutation> = None;
    let mut exchange_id = 0_u64;
    let mut last_sample: Option<Sample> = None;
    let mut delivered_operation = None;
    // Register once before publishing any view. This stream only invalidates; a
    // replaceable stream must never own a control already marked Delivered by Server.
    let Ok(subscription) = origin.watch_changes() else {
        return;
    };
    loop {
        let (lock, signal) = &**shared;
        let Ok(mut handoff) = lock.lock() else {
            return;
        };
        while !handoff.stopped && handoff.sample.is_none() {
            let Ok(next) = signal.wait(handoff) else {
                return;
            };
            handoff = next;
        }
        if handoff.stopped {
            return;
        }
        if handoff.desktop.due() {
            drop(handoff);
            desktop::step(&mut client, &clock, &session_id, wake, shared);
            continue;
        }
        let (sample, completion) = if let Some((sample, completion)) = &handoff.completion {
            (sample.clone(), Some(completion.clone()))
        } else if let Some(sample) = &handoff.sample {
            (sample.clone(), None)
        } else {
            continue;
        };
        let changed = last_sample.as_ref().is_none_or(|previous| {
            previous.revision != sample.revision || previous.graphics != sample.graphics
        }) || completion.is_some()
            || handoff.invocation.is_some()
            || handoff.layout.is_some();
        drop(handoff);
        if !changed {
            match subscription.wait(changes) {
                Ok(true) => {}
                Ok(false) => continue,
                Err(_) => return,
            }
        }

        let Some(next) = exchange_id.checked_add(1) else {
            return;
        };
        exchange_id = next;
        let Ok(request_id) = WorkbenchRequestId::parse(&format!("{exchange_id:032x}")) else {
            return;
        };
        let request = WorkbenchClientViewRequest {
            protocol_version: ProtocolVersion,
            request_id,
            session_id: session_id.clone(),
            action: ClientViewAction::Synchronize {
                heartbeat: sample.heartbeat,
                view_revision: sample.revision,
                view: Box::new(sample.view.clone()),
                completion: completion.clone(),
                // A Session without `client-kind`, such as 0.1.0-beta.27, refuses the member.
                client_kind: client
                    .server_serves(orchbee_connection_handshake::CLIENT_KIND)
                    .then_some(orchbee_workbench_protocol::ClientKind::Tui),
                unsaved_contents: None,
            },
        };
        // Every response is consumed before another sample or invocation can advance this
        // owner. Completion and control delivery are never rebuilt or replayed on reconnect.
        let Ok(result) = client.exchange_client_view(
            request,
            clock.now() + Duration::from_secs(2),
            Some(wake.as_local_io()),
        ) else {
            return;
        };
        last_sample = Some(sample.clone());
        let ClientViewOutcome::Synchronized {
            client: registered,
            control,
        } = result.outcome
        else {
            return;
        };
        if changed && let Some(observation) = sample.graphics {
            let Some(next) = exchange_id.checked_add(1) else {
                return;
            };
            exchange_id = next;
            let Ok(request_id) = WorkbenchRequestId::parse(&format!("{exchange_id:032x}")) else {
                return;
            };
            let request = orchbee_workbench_protocol::PaneGraphicsRequest {
                protocol_version: ProtocolVersion,
                request_id,
                session_id: session_id.clone(),
                action: orchbee_workbench_protocol::PaneGraphicsAction::Observe {
                    client_id: registered.client_id.clone(),
                    heartbeat: registered.heartbeat,
                    observation: Box::new(observation),
                },
            };
            if client
                .pane_graphics(
                    &request,
                    clock.now() + Duration::from_secs(2),
                    Some(wake.as_local_io()),
                )
                .is_err()
            {
                return;
            }
        }
        let invocation = {
            let Ok(mut handoff) = lock.lock() else {
                return;
            };
            handoff.take_ready_invocation(&registered)
        };
        if layout_task
            .as_ref()
            .is_some_and(split_ratio::Mutation::finished)
        {
            layout_task.take();
        }
        let layout = {
            let Ok(mut handoff) = lock.lock() else {
                return;
            };
            handoff.layout.take()
        };
        if let Some(command) = layout {
            let operation_id = command.request_id.clone();
            // Admission required the previous mutation's delivered completion, so that thread is
            // only exiting; joining it lets an immediate resubmission start instead of failing.
            drop(layout_task.take());
            let started = split_ratio::Mutation::start(
                Arc::clone(shared),
                origin.clone(),
                clock.clone(),
                command,
            );
            match started {
                Ok(task) => layout_task = Some(task),
                Err(_) => {
                    let Ok(mut handoff) = lock.lock() else {
                        return;
                    };
                    handoff.layout_pending = false;
                    handoff.layout_result = Some(LayoutCompletion {
                        operation_id,
                        reply: Err(
                            crate::local_client::workbench::split_ratio::SplitRatioFailure {
                                may_have_committed: false,
                                reason: orchbee_workbench_protocol::ClientViewControlReason::Busy,
                            },
                        ),
                    });
                }
            }
        }
        if invocation_task
            .as_ref()
            .is_some_and(configured_command::Invocation::finished)
        {
            invocation_task.take();
        }
        let invocation = match invocation.map(|queued| {
            let command_id = queued.command_id.clone();
            (command_id, queued.bind(&registered))
        }) {
            Some((_, Ok(invocation))) => Some(invocation),
            Some((command_id, Err(reason))) => {
                let Ok(mut handoff) = lock.lock() else {
                    return;
                };
                handoff.invocation_pending = false;
                handoff.invocation_result = Some(CommandCompletion::refused(command_id, reason));
                None
            }
            None => None,
        };
        if let Some(invocation) = invocation {
            let command_id = invocation.command_id.clone();
            let started = if invocation_task.is_none() {
                configured_command::Invocation::start(
                    Arc::clone(shared),
                    origin.clone(),
                    clock.clone(),
                    session_id.clone(),
                    (*registered).clone(),
                    invocation,
                )
            } else {
                Err(io::ErrorKind::WouldBlock.into())
            };
            match started {
                Ok(task) => invocation_task = Some(task),
                Err(_) => {
                    let Ok(mut handoff) = lock.lock() else {
                        return;
                    };
                    handoff.invocation_pending = false;
                    handoff.invocation_result = Some(CommandCompletion::refused(
                        command_id,
                        orchbee_workbench_protocol::ConfiguredCommandFailure::Unavailable,
                    ));
                }
            }
        }
        let control =
            control.filter(|control| delivered_operation.as_ref() != Some(&control.operation_id));
        let delivery = if let Some(control) = control {
            delivered_operation = Some(control.operation_id.clone());
            // Every control whose preparation checks its target against the Workbench, as a Panel,
            // terminal or content focus does, reads it here once.
            let workbench_snapshot = if matches!(
                control.intent,
                ClientViewIntent::CommandPopupOpen { .. }
                    | ClientViewIntent::PopupOpen { .. }
                    | ClientViewIntent::Overlay { .. }
                    | ClientViewIntent::Panel { .. }
                    | ClientViewIntent::TerminalFocus { .. }
                    | ClientViewIntent::ContentFocus { .. }
                    | ClientViewIntent::Selections { .. }
                    | ClientViewIntent::WorkspaceView { .. }
                    | ClientViewIntent::Presentation { .. }
                    | ClientViewIntent::Viewports { .. }
                    | ClientViewIntent::Layout { .. }
                    | ClientViewIntent::FocusDirection { .. }
                    | ClientViewIntent::Resize { .. }
                    | ClientViewIntent::SetSplitRatio { .. }
            ) {
                let Some(next) = exchange_id.checked_add(1) else {
                    return;
                };
                exchange_id = next;
                let Ok(request_id) = WorkbenchRequestId::parse(&format!("{exchange_id:032x}"))
                else {
                    return;
                };
                let Ok(result) = client.submit_workbench_snapshot_read_before_cancellable(
                    SnapshotReadIntent {
                        protocol_version: ProtocolVersion,
                        request_id,
                    },
                    clock.now() + Duration::from_secs(2),
                    Some(wake.as_local_io()),
                ) else {
                    return;
                };
                match result.outcome {
                    WorkbenchSnapshotOutcome::Available { snapshot } => Some(snapshot),
                    WorkbenchSnapshotOutcome::Unavailable { .. }
                    | WorkbenchSnapshotOutcome::Denied {} => None,
                }
            } else {
                None
            };
            Some(Delivery {
                command: *control,
                workbench_snapshot,
            })
        } else {
            None
        };
        let Ok(mut handoff) = lock.lock() else {
            return;
        };
        if let Some(completion) = completion {
            if handoff
                .completion
                .as_ref()
                .is_none_or(|(_, queued)| *queued != completion)
            {
                return;
            }
            handoff.completion = None;
        }
        if let Some(delivery) = delivery {
            if handoff.control.is_some() {
                return;
            }
            handoff.control = Some(delivery);
        }
    }
}

fn random_request_id() -> Option<WorkbenchRequestId> {
    let mut bytes = [0; 16];
    getrandom::fill(&mut bytes).ok()?;
    WorkbenchRequestId::parse(&format!("{:032x}", u128::from_be_bytes(bytes))).ok()
}

#[cfg(test)]
mod tests;

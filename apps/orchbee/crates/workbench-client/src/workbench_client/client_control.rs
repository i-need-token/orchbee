//! Remote navigation lane: a shared-connection control subscription whose steps the UI owner
//! advances. The lane is a handoff the UI shares with a run that a host starts through
//! `ClientControlOrigin`; the native run is in `lane`.

// module-layer: workflow

use crate::local_client::{LocalOperationClock, workbench::split_ratio::SplitRatioFailure};
use orchbee_workbench_protocol::{
    ClientViewCompletion, ClientViewControl, ClientViewControlReason as Reason,
    ClientViewObservation, ClientViewSequence, SessionId, Snapshot, WorkbenchRequestId,
    WorkbenchRevision,
};
use std::{
    io,
    sync::{Arc, Condvar, Mutex},
    time::Instant,
};

pub(super) mod lane;

#[derive(Clone)]
pub(in crate::workbench_client) struct Sample {
    pub(in crate::workbench_client) heartbeat: ClientViewSequence,
    pub(in crate::workbench_client) revision: ClientViewSequence,
    pub(in crate::workbench_client) view: ClientViewObservation,
    pub(in crate::workbench_client) graphics:
        Option<orchbee_workbench_protocol::PaneGraphicsClientObservation>,
}
pub(in crate::workbench_client) struct Delivery {
    pub(in crate::workbench_client) command: ClientViewControl,
    pub(in crate::workbench_client) workbench_snapshot: Option<Snapshot>,
}
/// Delivery certainty and definite local refusal are separate command failure outcomes.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(in crate::workbench_client) enum CommandFailure {
    Refused(orchbee_workbench_protocol::ConfiguredCommandFailure),
    NotSubmitted,
    OutcomeUnknown,
}

pub(in crate::workbench_client) struct CommandCompletion {
    /// Exact installed identity, retained even when the command was refused before transport.
    pub(crate) command_id: String,
    pub(crate) reply: Result<orchbee_workbench_protocol::ConfiguredCommandResult, CommandFailure>,
    pub(crate) focus: Option<Result<orchbee_workbench_protocol::WorkbenchClientViewResult, bool>>,
}
impl CommandCompletion {
    /// Reports a definite local refusal without inventing a Server result.
    pub(in crate::workbench_client) fn refused(
        command_id: String,
        reason: orchbee_workbench_protocol::ConfiguredCommandFailure,
    ) -> Self {
        Self {
            command_id,
            reply: Err(CommandFailure::Refused(reason)),
            focus: None,
        }
    }
}

pub(in crate::workbench_client) struct LayoutCompletion {
    pub(in crate::workbench_client) operation_id: WorkbenchRequestId,
    pub(in crate::workbench_client) reply: Result<WorkbenchRevision, SplitRatioFailure>,
}

struct QueuedInvocation {
    command_id: String,
    source: Option<orchbee_workbench_protocol::ClientPopupSource>,
    revision: ClientViewSequence,
    view: ClientViewObservation,
}

impl QueuedInvocation {
    fn bind(
        self,
        record: &orchbee_workbench_protocol::ClientViewRecord,
    ) -> Result<
        orchbee_workbench_protocol::ConfiguredCommandInvocation,
        orchbee_workbench_protocol::ConfiguredCommandFailure,
    > {
        if record.view != self.view
            || record.view_revision != self.revision
            || record.availability != orchbee_workbench_protocol::ClientViewAvailability::Current
        {
            return Err(orchbee_workbench_protocol::ConfiguredCommandFailure::StaleSource);
        }
        Ok(orchbee_workbench_protocol::ConfiguredCommandInvocation {
            command_id: self.command_id,
            selection: None,
            expected_revision: self.view.workbench_revision,
            context: Box::new(orchbee_workbench_protocol::PluginInvocationContext {
                tab_id: self
                    .source
                    .as_ref()
                    .map(|source| source.tab_id.as_str().into()),
                focused_panel_id: self
                    .source
                    .as_ref()
                    .map(|source| source.panel_id.as_str().into()),
                invocation_source: Some("tui".into()),
                ..Default::default()
            }),
            source: self.source.map(|presentation| {
                orchbee_workbench_protocol::ConfiguredCommandSource {
                    client_id: record.client_id.clone(),
                    view_revision: record.view_revision,
                    presentation,
                }
            }),
        })
    }
}
#[derive(Default)]
struct Handoff {
    #[cfg(test)]
    registered: Option<orchbee_workbench_protocol::ClientViewRecord>,
    invocation: Option<QueuedInvocation>,
    invocation_pending: bool,
    invocation_result: Option<CommandCompletion>,
    layout: Option<orchbee_workbench_protocol::WorkbenchCommand>,
    layout_pending: bool,
    layout_result: Option<LayoutCompletion>,
    sample: Option<Sample>,
    completion: Option<(Sample, ClientViewCompletion)>,
    control: Option<Delivery>,
    stopped: bool,
    failed: bool,
}
type Shared = Arc<(Mutex<Handoff>, Condvar)>;

impl Handoff {
    fn take_ready_invocation(
        &mut self,
        record: &orchbee_workbench_protocol::ClientViewRecord,
    ) -> Option<QueuedInvocation> {
        // A synchronization already in flight may still describe the armed prefix. Wait for
        // the requested Ready observation; never bind to that earlier Busy registration.
        if self.invocation.as_ref()?.revision > record.view_revision {
            return None;
        }
        self.invocation.take()
    }
    fn layout_admission(&self) -> Result<(), Reason> {
        if self.stopped || self.failed {
            Err(Reason::ProjectionUnavailable)
        } else if self.layout_pending || self.layout_result.is_some() {
            Err(Reason::Busy)
        } else {
            Ok(())
        }
    }
}

/// Starts the runs that carry client control lanes to the Session's Server.
pub(in crate::workbench_client) trait ClientControlOrigin {
    /// Starts the run for `session_id` over `handoff`, whose deadlines `clock` measures.
    fn client_control_run(
        &self,
        handoff: ControlHandoff,
        clock: &LocalOperationClock,
        session_id: SessionId,
    ) -> io::Result<Box<dyn ClientControlRun>>;
}

/// The run that carries one lane: it registers this Client's view, publishes each sample, and
/// leaves deliveries and results in the handoff it shares with the lane.
pub(in crate::workbench_client) trait ClientControlRun {
    /// Wakes the run to read the handoff again; false when it can no longer be woken.
    fn notify(&self) -> bool;
    /// Interrupts the run's exchanges without waiting; the handoff already says it stopped.
    fn interrupt(&mut self);
    /// Waits for the run to end.
    fn join(&mut self);
    /// Process exit: observes the run's end against the shared deadline.
    fn join_before(&mut self, deadline: Instant) -> io::Result<()>;
}

/// The handoff one lane shares with its run.
pub(in crate::workbench_client) struct ControlHandoff(Shared);

pub(in crate::workbench_client) struct ClientControlLane {
    shared: Shared,
    run: Box<dyn ClientControlRun>,
}
impl ClientControlLane {
    pub(in crate::workbench_client) fn layout_admission(&self) -> Result<(), Reason> {
        self.shared
            .0
            .lock()
            .map_err(|_| Reason::ProjectionUnavailable)?
            .layout_admission()
    }
    pub(in crate::workbench_client) fn submit_layout(
        &self,
        command: orchbee_workbench_protocol::WorkbenchCommand,
    ) -> Result<(), Reason> {
        let (lock, signal) = &*self.shared;
        let mut handoff = lock.lock().map_err(|_| Reason::ProjectionUnavailable)?;
        handoff.layout_admission()?;
        handoff.layout_pending = true;
        handoff.layout = Some(command);
        signal.notify_one();
        drop(handoff);
        let _notified = self.run.notify();
        Ok(())
    }
    pub(in crate::workbench_client) fn take_layout_result(&self) -> Option<LayoutCompletion> {
        self.shared.0.lock().ok()?.layout_result.take()
    }
    pub(in crate::workbench_client) fn invoke_configured(
        &self,
        id: String,
        source: Option<orchbee_workbench_protocol::ClientPopupSource>,
        sample: Sample,
    ) -> Result<(), orchbee_workbench_protocol::ConfiguredCommandFailure> {
        use orchbee_workbench_protocol::ConfiguredCommandFailure as F;
        let (lock, signal) = &*self.shared;
        let Ok(mut handoff) = lock.lock() else {
            return Err(F::Unavailable);
        };
        if handoff.stopped || handoff.failed {
            return Err(F::Unavailable);
        }
        if handoff.invocation_pending || handoff.invocation_result.is_some() {
            return Err(F::Busy);
        }
        let invocation = QueuedInvocation {
            command_id: id,
            source,
            revision: sample.revision,
            view: sample.view.clone(),
        };
        handoff.sample = Some(sample);
        handoff.invocation_pending = true;
        handoff.invocation = Some(invocation);
        signal.notify_one();
        drop(handoff);
        let _notified = self.run.notify();
        Ok(())
    }
    pub(in crate::workbench_client) fn take_invocation_result(&self) -> Option<CommandCompletion> {
        self.shared.0.lock().ok()?.invocation_result.take()
    }
    /// Opens the lane over a run that `origin` starts for `session_id`, whose deadlines `clock`
    /// measures.
    pub(in crate::workbench_client) fn open(
        origin: &dyn ClientControlOrigin,
        clock: &LocalOperationClock,
        session_id: SessionId,
    ) -> io::Result<Self> {
        let shared = Arc::new((Mutex::new(Handoff::default()), Condvar::new()));
        let run =
            origin.client_control_run(ControlHandoff(Arc::clone(&shared)), clock, session_id)?;
        Ok(Self { shared, run })
    }
    pub(in crate::workbench_client) fn publish(&self, sample: Sample) -> bool {
        let (lock, signal) = &*self.shared;
        let Ok(mut handoff) = lock.lock() else {
            return false;
        };
        if handoff.failed || handoff.stopped {
            return false;
        }
        if handoff.sample.as_ref().is_some_and(|previous| {
            previous.revision == sample.revision
                && previous.view == sample.view
                && previous.graphics == sample.graphics
        }) {
            return true;
        }
        handoff.sample = Some(sample);
        signal.notify_one();
        drop(handoff);
        self.run.notify()
    }
    pub(in crate::workbench_client) fn complete(
        &self,
        sample: Sample,
        completion: ClientViewCompletion,
    ) -> bool {
        let (lock, signal) = &*self.shared;
        let Ok(mut handoff) = lock.lock() else {
            return false;
        };
        if handoff.failed || handoff.stopped || handoff.completion.is_some() {
            return false;
        }
        // Completion pins the successful draw's observation. Later UI samples cannot replace it.
        handoff.sample = Some(sample.clone());
        handoff.completion = Some((sample, completion));
        signal.notify_one();
        drop(handoff);
        self.run.notify()
    }
    pub(in crate::workbench_client) fn take_control(&self) -> Option<Delivery> {
        self.shared.0.lock().ok()?.control.take()
    }
    pub(in crate::workbench_client) fn failed(&self) -> bool {
        self.shared.0.lock().map_or(true, |handoff| handoff.failed)
    }
    pub(in crate::workbench_client) fn close(&mut self) {
        self.request_stop();
        self.run.join();
    }
    /// Stops the lane without waiting. The run ends its own command and split-ratio exchanges
    /// before it ends.
    pub(in crate::workbench_client) fn request_stop(&mut self) {
        let (lock, signal) = &*self.shared;
        if let Ok(mut handoff) = lock.lock() {
            handoff.stopped = true;
        }
        signal.notify_all();
        self.run.interrupt();
    }
    /// Process exit: observes the run against the shared deadline.
    pub(in crate::workbench_client) fn stop_before(
        &mut self,
        deadline: std::time::Instant,
    ) -> std::io::Result<()> {
        self.request_stop();
        self.run.join_before(deadline)
    }
}
impl Drop for ClientControlLane {
    fn drop(&mut self) {
        // Only close and stop_before wait; an unfinished run is detached here.
        self.request_stop();
    }
}

#[cfg(test)]
impl ClientControlLane {
    pub(in crate::workbench_client) fn for_test() -> Self {
        Self {
            shared: Arc::new((Mutex::new(Handoff::default()), Condvar::new())),
            run: Box::new(Unstarted),
        }
    }
    pub(in crate::workbench_client) fn inject_delivery_for_test(&self, delivery: Delivery) {
        assert!(
            self.shared
                .0
                .lock()
                .unwrap()
                .control
                .replace(delivery)
                .is_none()
        );
    }
    pub(in crate::workbench_client) fn completion_for_test(
        &self,
    ) -> Option<(Sample, ClientViewCompletion)> {
        self.shared.0.lock().unwrap().completion.clone()
    }
    pub(in crate::workbench_client) fn take_layout_for_test(
        &self,
    ) -> Option<orchbee_workbench_protocol::WorkbenchCommand> {
        self.shared.0.lock().unwrap().layout.take()
    }
    pub(in crate::workbench_client) fn finish_layout_for_test(&self, result: LayoutCompletion) {
        let mut handoff = self.shared.0.lock().unwrap();
        assert!(handoff.layout_pending);
        handoff.layout_pending = false;
        assert!(handoff.layout_result.replace(result).is_none());
    }
}

/// A run that never started: every notification lands, and stopping it waits for nothing.
#[cfg(test)]
struct Unstarted;
#[cfg(test)]
impl ClientControlRun for Unstarted {
    fn notify(&self) -> bool {
        true
    }
    fn interrupt(&mut self) {}
    fn join(&mut self) {}
    fn join_before(&mut self, _deadline: Instant) -> io::Result<()> {
        Ok(())
    }
}

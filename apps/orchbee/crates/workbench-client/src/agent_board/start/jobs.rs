//! The Agent start's private background jobs: one Agent startup workflow per
//! started Panel, which the Session's origin runs through the start port.
//!
//! The composition owns these jobs beside the picker and drives them against
//! the start state. Each job settles its own outcome into that state, and the
//! state never holds a thread or transport handle. Session teardown cancels and
//! joins every job within the workflow's existing bounded I/O and release
//! contract.

// module-layer: workflow

use std::{
    io,
    rc::Rc,
    sync::{
        Arc, Mutex,
        mpsc::{self, Receiver, SyncSender, TryRecvError},
    },
    time::{Duration, Instant},
};

use orchbee_agent_observation_protocol::AgentProviderId;
use orchbee_workbench_protocol::WorkbenchPanelId;

use super::{Drain, Phase, State};
use crate::workbench_port::WorkbenchPort;

/// Bounds a start in an existing Panel: admission, the one send and the early check. Nothing
/// waits for the Agent to become ready.
const START_DEADLINE: Duration = Duration::from_secs(20);

#[cfg(test)]
mod tests;

/// Starts Agents in one Session's Panels.
pub(crate) trait StartOrigin: WorkbenchPort {
    /// Starts the workflow `run` describes, which runs on its own until it reports.
    fn start_run(&self, run: RunRequest) -> io::Result<Box<dyn StartRun>>;
}

/// One start workflow to run: where, what, and by when, and where it reports.
pub(crate) struct RunRequest {
    pub(crate) panel: WorkbenchPanelId,
    pub(crate) provider: AgentProviderId,
    /// The workflow ends by this deadline.
    pub(crate) deadline: Instant,
    /// The latest progress phase, which the next drain takes.
    pub(crate) progress: Arc<Mutex<Option<Phase>>>,
    /// Takes the phase the workflow ends in; dropped without one, the workflow counts as lost.
    pub(crate) reports: SyncSender<Phase>,
}

/// A start workflow running on its own.
pub(crate) trait StartRun {
    /// Wakes the workflow so it cancels, without waiting. An in-flight start still cancels and
    /// releases its reservation on its own.
    fn cancel(&mut self);
    /// Waits for the workflow to end.
    fn join(&mut self);
    /// Process exit: observes the workflow's end against the shared deadline.
    fn join_before(&mut self, deadline: Instant) -> io::Result<()>;
}

#[derive(Default)]
pub(crate) struct Jobs {
    origin: Option<Rc<dyn StartOrigin>>,
    /// At most one workflow per Panel.
    start: Vec<StartTask>,
}

impl Jobs {
    pub(crate) fn set_origin(&mut self, origin: Rc<dyn StartOrigin>) {
        self.origin = Some(origin);
    }

    /// The handshake answer of the Session a start here would type into, if known.
    pub(crate) fn session_capabilities(
        &self,
    ) -> Option<orchbee_connection_handshake::CapabilitySet> {
        self.origin
            .as_ref()
            .and_then(|origin| origin.session_capabilities())
    }

    /// One drain: settle each workflow's progress and its completion.
    pub(crate) fn drain(&mut self, state: &mut State) -> Drain {
        let mut drained = Drain::default();
        self.start.retain(|task| {
            if let Some(progress) = task
                .progress
                .try_lock()
                .ok()
                .and_then(|mut progress| progress.take())
            {
                drained.changed |= state.settle_start_progress(task.generation, progress);
            }
            match task.take() {
                Ok(phase) => {
                    let applied = state.apply_completion(task.generation, &task.panel, phase);
                    drained.changed |= applied;
                    false
                }
                Err(TryRecvError::Disconnected) => {
                    drained.changed |= state.settle_start_lost(task.generation);
                    false
                }
                Err(TryRecvError::Empty) => true,
            }
        });
        drained
    }

    /// Accepts one start of `provider` in `panel` and runs its workflow on the current origin.
    /// Only a workflow still running in the same Panel refuses it. With `fallback`, a start moves
    /// to a new Tab when its prompt refuses it. Its deadline counts from `now`.
    pub(crate) fn start(
        &mut self,
        state: &mut State,
        provider: &'static str,
        place: Place,
        fallback: bool,
        now: Instant,
    ) -> bool {
        let Place::Panel(panel) = place;
        if self.start.iter().any(|task| task.panel == panel) {
            return false;
        }
        let Some(origin) = self.origin.clone() else {
            return false;
        };
        let Some(deadline) = now.checked_add(START_DEADLINE) else {
            return false;
        };
        let Some(operation) = state.begin_start(provider, panel, fallback, deadline) else {
            return false;
        };
        #[cfg(test)]
        if operation.without_task {
            return true;
        }
        match StartTask::spawn(
            operation.generation,
            operation.panel,
            &*origin,
            operation.provider,
            deadline,
        ) {
            Ok(task) => self.start.push(task),
            Err(_) => state.settle_start_spawn_failed(operation.generation),
        }
        true
    }

    /// Session teardown: wake and join every workflow.
    pub(crate) fn close(&mut self) {
        for task in &mut self.start {
            task.cancel();
        }
        for mut task in self.start.drain(..) {
            task.run.join();
        }
    }

    /// Process exit: wakes every workflow without waiting. An in-flight start still cancels and
    /// releases its reservation on its own thread.
    pub(crate) fn request_stop(&mut self) {
        for task in &mut self.start {
            task.cancel();
        }
    }

    /// Process exit: observes every workflow against the shared deadline.
    pub(crate) fn stop_before(&mut self, deadline: Instant) -> std::io::Result<()> {
        self.request_stop();
        self.start
            .iter_mut()
            .map(|task| task.run.join_before(deadline))
            .fold(Ok(()), std::io::Result::and)
    }
}

impl Drop for Jobs {
    fn drop(&mut self) {
        // Only close and stop_before wait; unfinished jobs are detached here.
        self.request_stop();
    }
}

/// Where one accepted start runs: an existing Panel, where the command is typed. A start in a new
/// Panel runs no job here: the Server delivers and watches it.
pub(crate) enum Place {
    Panel(WorkbenchPanelId),
}

struct StartTask {
    generation: u64,
    panel: WorkbenchPanelId,
    progress: Arc<Mutex<Option<Phase>>>,
    outcomes: Receiver<Phase>,
    run: Box<dyn StartRun>,
}

impl StartTask {
    fn spawn(
        generation: u64,
        panel: WorkbenchPanelId,
        origin: &dyn StartOrigin,
        provider: AgentProviderId,
        deadline: Instant,
    ) -> std::io::Result<Self> {
        let (reports, outcomes) = mpsc::sync_channel(1);
        let progress = Arc::new(Mutex::new(None));
        let run = origin.start_run(RunRequest {
            panel: panel.clone(),
            provider,
            deadline,
            progress: Arc::clone(&progress),
            reports,
        })?;
        Ok(Self {
            generation,
            panel,
            progress,
            outcomes,
            run,
        })
    }

    fn take(&self) -> Result<Phase, TryRecvError> {
        self.outcomes.try_recv()
    }

    fn cancel(&mut self) {
        self.run.cancel();
    }
}

impl Drop for StartTask {
    fn drop(&mut self) {
        self.cancel();
    }
}

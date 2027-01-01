//! The one thread that carries every Agent start candidate of a Session: it reads each terminal
//! through the process observer's on-demand lane, types the line of a creation's marked cmd or of
//! a typed start through the Host's prompt gate, and publishes the failure fact the decision
//! names. Candidates are offered under the registry and coordinator locks their creation settled
//! under or their request was checked under, and Client input is noted under the coordinator lock,
//! so input either precedes a send's admission or follows its send. The state lock is a leaf:
//! nothing is acquired while it is held. Every wait runs on this thread, which holds no lock while
//! it waits. The first messages held beside the candidates go in on it, and so does the key that
//! leaves a survey of agy's.
use super::model::{Command, Delivery, Event, Observation, Prompt, Refusal, StartCommand};
use crate::local_terminal_service::{
    LocalTerminalService,
    controller_connection::ControlTarget,
    prompt_line::{self, Answer},
    prompt_readiness::{MarkedShell, Readiness, Refusal as Unready, ResumeFacts, readiness},
    serving_placement,
    tab_close::evidence::ShellReport,
};
use crate::{
    session_coordinator::{
        AgentStartLaunch, ProcessObservationTarget, ResumeTarget, SessionCoordinator,
        names_provider,
    },
    terminal_coordinator::{BindingViewerTarget, WorkerPlacement},
};
use orchbee_agent_observation_protocol::{ShellRoot, idle_shell_only};
use orchbee_capability_node_protocol::WorkerId;
use orchbee_client_server_protocol::SendPromptState;
use orchbee_terminal_protocol::{MAXIMUM_PROCESS_SAMPLE_ROWS, TerminalLaunchKind};
use orchbee_workbench_protocol::{
    AgentStartFailureReason, AgentStartSelector, AgentStartStop, PanelAgentFailure,
    PresentationBinding, TerminalPresentationId,
};
use std::{
    collections::BTreeMap,
    io,
    sync::{Arc, Condvar, Mutex, MutexGuard, PoisonError, Weak},
    thread::{self, JoinHandle},
    time::{Duration, Instant},
};

/// A wait with nothing due still wakes now and then; offers and stops wake it at once.
const IDLE_WAIT: Duration = Duration::from_secs(3600);

/// Where a candidate's start came from.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Source {
    /// A creation's launch. Any command its new shell echoes refutes the line, and the creation's
    /// first message, draft and catalog row follow how the start ends.
    Creation,
    /// A person's typed start in a terminal that already ran. Only Client input after the request
    /// refutes the line: the shell has echoed commands before, and the Host's gate alone confirms
    /// its prompt. Its end touches nothing the terminal's creation left.
    Running,
}

/// One start: what it starts, the terminal and generation it starts in, where it came from, its
/// decision, its command, and when it is next due.
struct Candidate {
    launch: AgentStartLaunch,
    target: ProcessObservationTarget,
    source: Source,
    delivery: Delivery,
    /// A creation's own command as its shell marked it, the first it marks.
    command: Option<[u8; 16]>,
    due: Instant,
}

#[derive(Default)]
struct State {
    /// The thread runs and takes offers.
    running: bool,
    stop: bool,
    /// Something besides the candidates waits for the thread.
    called: bool,
    /// Candidates offered since the thread last took them.
    offered: Vec<Candidate>,
    /// Each live candidate's terminal, and when Client input last reached it since the candidate was
    /// offered.
    inputs: BTreeMap<ControlTarget, Option<Instant>>,
}

#[derive(Default)]
struct Signals {
    state: Mutex<State>,
    changed: Condvar,
}

impl Signals {
    /// Every update is one assignment, insertion or removal, so a poisoned state is still
    /// consistent.
    fn state(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Hands a candidate to the running thread; false when none runs or the Server is stopping,
    /// and for a typed start whose terminal already has a live candidate, which keeps the terminal:
    /// two starts never share one prompt.
    fn offer(&self, candidate: Candidate) -> bool {
        let mut state = self.state();
        if !state.running || state.stop {
            return false;
        }
        let target = ControlTarget::from(candidate.target.target);
        if candidate.source == Source::Running && state.inputs.contains_key(&target) {
            return false;
        }
        state.inputs.insert(target, None);
        state.offered.push(candidate);
        self.changed.notify_all();
        true
    }

    fn call(&self) {
        self.state().called = true;
        self.changed.notify_all();
    }

    fn take_offered(&self) -> Vec<Candidate> {
        std::mem::take(&mut self.state().offered)
    }

    fn note_input(&self, target: BindingViewerTarget) {
        if let Some(input) = self.state().inputs.get_mut(&ControlTarget::from(target)) {
            *input = Some(Instant::now());
        }
    }

    /// When Client input last reached the terminal of a live candidate; none where none did.
    fn input(&self, target: BindingViewerTarget) -> Option<Instant> {
        self.state()
            .inputs
            .get(&ControlTarget::from(target))
            .copied()
            .flatten()
    }

    fn release(&self, target: BindingViewerTarget) {
        self.state().inputs.remove(&ControlTarget::from(target));
    }

    fn stop(&self) {
        self.state().stop = true;
        self.changed.notify_all();
    }

    fn stopping(&self) -> bool {
        self.state().stop
    }

    /// Waits until `until`, or without end when `None`, unless an offer, a call or a stop arrives
    /// first. False when stopping.
    fn wait(&self, until: Option<Instant>) -> bool {
        let mut state = self.state();
        loop {
            if state.stop {
                return false;
            }
            if std::mem::take(&mut state.called) || !state.offered.is_empty() {
                return true;
            }
            let wait = match until {
                None => IDLE_WAIT,
                Some(until) => match until.checked_duration_since(Instant::now()) {
                    Some(wait) if !wait.is_zero() => wait,
                    _ => return true,
                },
            };
            state = self
                .changed
                .wait_timeout(state, wait)
                .unwrap_or_else(PoisonError::into_inner)
                .0;
        }
    }

    /// The thread ended: offers stop, and the candidates it carried end without typing.
    fn finish(&self) -> usize {
        let mut state = self.state();
        state.running = false;
        state.inputs.clear();
        std::mem::take(&mut state.offered).len()
    }
}

#[derive(Default)]
pub(in crate::local_terminal_service) struct AgentStartDelivery {
    signals: Arc<Signals>,
    handle: Mutex<Option<JoinHandle<()>>>,
}

impl Drop for AgentStartDelivery {
    fn drop(&mut self) {
        // Session ownership is process-lifetime; dropping signals the thread and never joins.
        self.signals.stop();
    }
}

/// How a guard found the candidate's terminal before a read.
enum Guard {
    /// The Presentation keeps the start's binding and generation; `input` is when Client input
    /// last reached the terminal, and `touched` whether it or a shell command did.
    Kept {
        target: ProcessObservationTarget,
        input: Option<Instant>,
        touched: bool,
    },
    /// It left, rebound, or its terminal stopped answering.
    Refuted,
}

impl LocalTerminalService {
    /// Starts the start delivery thread. Session composition starts it before any Client can
    /// create a terminal; until then, and once it stops, a creation's start is dropped with nothing
    /// typed.
    pub(crate) fn start_agent_start_delivery(self: &Arc<Self>) -> io::Result<()> {
        let delivery = &self.agent_start_delivery;
        let mut slot = delivery
            .handle
            .lock()
            .map_err(|_| io::Error::other("Agent start delivery owner poisoned"))?;
        if slot.is_some() {
            return Err(io::ErrorKind::AlreadyExists.into());
        }
        {
            let mut state = delivery.signals.state();
            if state.stop {
                return Err(io::ErrorKind::NotConnected.into());
            }
            state.running = true;
        }
        let service = Arc::downgrade(self);
        let signals = Arc::clone(&delivery.signals);
        let spawned = thread::Builder::new()
            .name("orchbee-agent-start".into())
            .spawn(move || run(&service, &signals));
        match spawned {
            Ok(handle) => *slot = Some(handle),
            Err(error) => {
                delivery.signals.finish();
                return Err(error);
            }
        }
        Ok(())
    }

    /// Has the thread look at what waits for it besides its candidates.
    pub(in crate::local_terminal_service) fn call_agent_start_delivery(&self) {
        self.agent_start_delivery.signals.call();
    }

    /// Stops the thread and joins it within the Session owner's deadline. A candidate it carried
    /// ends with nothing typed and no fact. Idempotent, and the process observer's stop calls it
    /// first.
    pub(crate) fn stop_agent_start_delivery_before(&self, deadline: Instant) -> io::Result<()> {
        self.agent_start_delivery.signals.stop();
        loop {
            {
                let mut handle = self
                    .agent_start_delivery
                    .handle
                    .lock()
                    .map_err(|_| io::Error::other("Agent start delivery handle poisoned"))?;
                if handle.as_ref().is_none_or(JoinHandle::is_finished) {
                    if let Some(handle) = handle.take() {
                        handle
                            .join()
                            .map_err(|_| io::Error::other("Agent start delivery panicked"))?;
                    }
                    return Ok(());
                }
            }
            if Instant::now() >= deadline {
                return Err(io::ErrorKind::TimedOut.into());
            }
            thread::sleep(Duration::from_millis(10));
        }
    }

    /// Hands a settled creation's Agent start to the thread as one candidate for the terminal it
    /// started, and its first message to the holder, which this thread steps too; an earlier
    /// conversation it opens shows from then on, as one its Agent comes back to. The caller holds
    /// the registry and coordinator locks the creation settled under, so notes about that terminal
    /// start before any Client input can reach it.
    pub(in crate::local_terminal_service) fn deliver_agent_start(
        &self,
        coordinator: &mut SessionCoordinator,
        current: Option<WorkerPlacement>,
        launch: &mut AgentStartLaunch,
    ) {
        let message = launch.message.take().zip(coordinator.workbench_session());
        let target = match coordinator.agent_resume_target(&launch.presentation, |_| current) {
            ResumeTarget::Started(target) if target.binding == launch.binding => target,
            ResumeTarget::Started(_) | ResumeTarget::Unavailable(_) | ResumeTarget::Gone => {
                if let Some((message, session)) = message {
                    self.hold_first_message(session, launch, message, false);
                }
                return report("dropped:unavailable");
            }
        };
        if let Some((message, session)) = message {
            self.hold_first_message(session, launch, message, true);
        }
        if let Some(conversation) = launch.conversation() {
            coordinator.expect_agent_return(&target, conversation);
        }
        let now = Instant::now();
        let candidate = Candidate {
            launch: launch.clone(),
            target,
            source: Source::Creation,
            delivery: Delivery::new(now),
            command: None,
            due: now,
        };
        if !self.agent_start_delivery.signals.offer(candidate) {
            self.fail_first_message(&launch.binding, AgentStartStop::Exited);
            report("dropped:not-running");
        }
    }

    /// Takes a person's typed start of `provider` in the terminal the Presentation shows, which
    /// already runs, as one candidate: the line a creation would give a new shell there, with the
    /// person's launch settings, typed once at an idle prompt the Host confirms and never into a
    /// running program. Nothing is typed here; the candidate's failure fact says why nothing was,
    /// or that the Agent did not start. Refused with nothing taken when the Presentation shows no
    /// terminal or another than `expected`, no started terminal answers for it, the launch
    /// settings hold arguments that cannot be read, a start is already under way in that terminal,
    /// or the thread does not run.
    pub(in crate::local_terminal_service) fn take_typed_agent_start(
        &self,
        presentation: &TerminalPresentationId,
        expected: &PresentationBinding,
        provider: AgentStartSelector,
    ) -> Result<(), PanelAgentFailure> {
        // Read before any lock, as a creation reads it.
        let capture = self.launch_capture();
        let (Ok(workers), Ok(coordinator)) = (self.workers.lock(), self.coordinator.lock()) else {
            return Err(PanelAgentFailure::Unavailable);
        };
        // The generation serving the terminal's own Worker now, on whichever node it runs.
        let current = |worker| serving_placement(&workers, worker);
        let target = match coordinator.agent_resume_target(presentation, current) {
            ResumeTarget::Started(target) if target.binding == *expected => target,
            ResumeTarget::Started(_) => return Err(PanelAgentFailure::BindingChanged),
            ResumeTarget::Unavailable(binding) if binding != *expected => {
                return Err(PanelAgentFailure::BindingChanged);
            }
            ResumeTarget::Unavailable(_) => return Err(PanelAgentFailure::Unavailable),
            ResumeTarget::Gone => return Err(PanelAgentFailure::Unbound),
        };
        let command = coordinator
            .typed_agent_start_command(&provider, &capture, target.target.worker.worker_id)
            .map_err(|_| PanelAgentFailure::Unavailable)?;
        let now = Instant::now();
        let candidate = Candidate {
            launch: AgentStartLaunch {
                presentation: presentation.clone(),
                binding: expected.clone(),
                provider,
                command,
                message: None,
                draft: None,
            },
            target,
            source: Source::Running,
            delivery: Delivery::in_running_terminal(now),
            command: None,
            due: now,
        };
        if self.agent_start_delivery.signals.offer(candidate) {
            Ok(())
        } else {
            report("dropped:not-taken");
            Err(PanelAgentFailure::Unavailable)
        }
    }

    /// A Client's typed input, paste or send was admitted for `target`. The caller holds the
    /// coordinator lock. A typed start's own line is no Client's input and is never noted here.
    pub(in crate::local_terminal_service) fn note_agent_start_input(
        &self,
        target: BindingViewerTarget,
    ) {
        self.agent_start_delivery.signals.note_input(target);
    }

    /// One due step of `candidate`: its guards and a read, whose news go to a creation's first
    /// message, then the send its decision asks for. True when the candidate ended.
    fn advance_agent_start(&self, signals: &Signals, candidate: &mut Candidate) -> bool {
        let created = candidate.source == Source::Creation;
        let mut screen = None;
        // The marked shell this step's read names, which the line of a send in this step is for.
        let mut shell = None;
        let event = match self.guard_agent_start(signals, candidate) {
            Guard::Refuted => Event::Refuted,
            Guard::Kept {
                target,
                input,
                touched,
            } => {
                let facts = self.request_resume_facts(target).unwrap_or_default();
                // A shell that already ran marked other commands before, so its marks tell nothing of
                // a typed start's own.
                let command = if created {
                    let marked = facts.marks.and_then(|marks| marks.command);
                    if candidate.command.is_none()
                        && let Some(marked) = marked
                    {
                        candidate.command = Some(marked.id);
                        // Before any input of a Client, the first command is the creation's own.
                        if signals.input(candidate.target.target).is_none() {
                            self.carry_start(candidate, marked.id);
                        }
                    }
                    start_command(&facts, candidate.command)
                } else {
                    StartCommand::Untold
                };
                let (observation, marked) =
                    observe(&facts, candidate.launch.provider.agent().id(), command);
                shell = marked;
                screen = facts.screen;
                Event::Read {
                    observation,
                    touched,
                    input,
                    awaited: created && self.first_message_waits(&candidate.launch.binding),
                }
            }
        };
        let mut command = candidate.delivery.step(event, Instant::now());
        // A read without a sample tells nothing new, and what the last one told stays in sight
        // until a start that ended went back to its draft.
        if created
            && let Event::Read {
                observation: Some(observation),
                ..
            } = event
            && !matches!(command, Command::End(_) | Command::Leave(_))
        {
            let preparing = !observation.provider && observation.command == StartCommand::Runs;
            let overdue = !observation.provider && candidate.delivery.overdue();
            self.note_start_command(
                &candidate.launch.binding,
                preparing,
                screen.filter(|_| preparing || overdue),
                overdue,
            );
        }
        loop {
            match command {
                Command::ReadAt(due) => {
                    candidate.due = due;
                    return false;
                }
                Command::Send => {
                    let event = self.send_agent_start(signals, candidate, shell);
                    command = candidate.delivery.step(event, Instant::now());
                }
                Command::End(reason) => {
                    self.end_agent_start(candidate, reason);
                    return true;
                }
                Command::Leave(reason) => {
                    // The message fails for the person's typing first, which keeps their terminal.
                    self.fail_first_message(&candidate.launch.binding, AgentStartStop::PersonTyped);
                    self.end_agent_start(candidate, reason);
                    return true;
                }
            }
        }
    }

    /// Checks under the registry and coordinator locks that the Presentation keeps the start's
    /// binding and generation, and whether Client input, or for a creation a shell command, reached
    /// its terminal.
    fn guard_agent_start(&self, signals: &Signals, candidate: &Candidate) -> Guard {
        let (Ok(workers), Ok(coordinator)) = (self.workers.lock(), self.coordinator.lock()) else {
            return Guard::Refuted;
        };
        // The generation serving the terminal's own Worker now, on whichever node it runs.
        let current = |worker| serving_placement(&workers, worker);
        match coordinator.agent_resume_target(&candidate.launch.presentation, current) {
            ResumeTarget::Started(target)
                if target.binding == candidate.target.binding
                    && target.target == candidate.target.target =>
            {
                let input = signals.input(target.target);
                let touched = input.is_some()
                    || (candidate.source == Source::Creation
                        && coordinator.agent_resume_command_observed(&target));
                Guard::Kept {
                    target,
                    input,
                    touched,
                }
            }
            ResumeTarget::Started(_) | ResumeTarget::Unavailable(_) | ResumeTarget::Gone => {
                Guard::Refuted
            }
        }
    }

    /// Sends the start's line once through the Host's prompt gate, as `shell` takes it: the line
    /// every typed start composes, with a fresh run mark where the shell strips one, which keeps
    /// the line out of the person's history. A creation's marked cmd takes it bare. The guards are
    /// checked again under the send's own locks, so Client input admitted before the send refutes
    /// it; a typed start's admitted line then counts as that person's own input to the terminal.
    fn send_agent_start(
        &self,
        signals: &Signals,
        candidate: &Candidate,
        shell: Option<MarkedShell>,
    ) -> Event {
        let Some(shell) = shell else {
            return Event::Failed;
        };
        let family = shell.family();
        let command = &candidate.launch.command;
        let Some(line) = orchbee_local_runtime::typed_agent_start_line(
            family,
            command.program(),
            command.arguments(),
        ) else {
            return Event::CommandUnsupported;
        };
        // Without entropy the line goes bare, as a Client types it then.
        let token = family
            .takes_run_mark()
            .then(prompt_line::run_token)
            .flatten();
        let line = orchbee_local_runtime::run_marked_line(&line, family, token.as_deref());
        let powershell = shell == MarkedShell::ManagedPowerShell;
        let Some(request) = prompt_line::request(&candidate.target, &line, powershell) else {
            return Event::Failed;
        };
        let mut admission = Admission::Gone;
        let message = self.deliver_send(&request, |coordinator, sent| {
            admission = match coordinator
                .agent_resume_target(&candidate.launch.presentation, |_| Some(sent.worker))
            {
                ResumeTarget::Started(target)
                    if target.binding == candidate.target.binding
                        && target.target == candidate.target.target
                        && target.target == *sent =>
                {
                    if signals.input(target.target).is_some()
                        || (candidate.source == Source::Creation
                            && coordinator.agent_resume_command_observed(&target))
                    {
                        Admission::Touched
                    } else {
                        Admission::Admitted
                    }
                }
                ResumeTarget::Started(_) | ResumeTarget::Unavailable(_) | ResumeTarget::Gone => {
                    Admission::Gone
                }
            };
            if admission == Admission::Admitted && candidate.source == Source::Running {
                // As a Client's send does, it refutes a resume line or an interface intent still
                // pending for this terminal.
                self.note_client_input(*sent);
                self.note_interface_input(*sent);
            }
            admission == Admission::Admitted
        });
        match admission {
            Admission::Gone => return Event::Refuted,
            Admission::Touched => return Event::Touched,
            Admission::Admitted => {}
        }
        let event = match prompt_line::answer(&message) {
            Answer::Refused(state) => {
                return Event::Refused(match state {
                    SendPromptState::Settling => Refusal::Settling,
                    SendPromptState::Unmarked => Refusal::Unmarked,
                    SendPromptState::NotShell
                    | SendPromptState::Busy
                    | SendPromptState::FullScreen
                    | SendPromptState::NotAtPrompt
                    | SendPromptState::InputPending
                    | SendPromptState::Changed => Refusal::Unconfirmed,
                });
            }
            Answer::GateUnsupported => return Event::GateUnsupported,
            Answer::Accepted => {
                if let Some(line) = token.as_deref().and_then(prompt_line::marked_command) {
                    self.carry_start(candidate, line);
                }
                Event::Accepted
            }
            // Part of the line may have gone in.
            Answer::Failed => Event::Failed,
        };
        if candidate.source == Source::Creation {
            self.note_start_line(&candidate.launch.binding);
        }
        event
    }

    /// Has the Session know the conversation the start's own arguments open, if any, once its shell
    /// runs them as the command `line`.
    fn carry_start(&self, candidate: &Candidate, line: [u8; 16]) {
        if let Ok(mut coordinator) = self.coordinator.lock() {
            let provider = candidate.launch.provider.agent().id();
            let arguments = candidate.launch.command.arguments();
            coordinator.carry_agent_start(&candidate.target, provider, arguments, line);
        }
    }

    /// Ends the candidate: publishes its fact on the Presentation still bound as the start found
    /// it, unless a draft's start went back to its draft for it, and lets a creation's `not-found`
    /// mark its catalog row. A typed start only publishes its fact: the first message, the draft
    /// and the new conversation of that terminal belong to its creation, and a command missing in a
    /// shell that already ran says nothing about a new one.
    fn end_agent_start(&self, candidate: &Candidate, reason: Option<AgentStartFailureReason>) {
        report(match (reason, candidate.delivery.typed()) {
            (None, false) => "ended",
            (None, true) => "ended:typed",
            (Some(AgentStartFailureReason::NotFound), _) => "failed:not-found",
            (Some(AgentStartFailureReason::Exited), _) => "failed:exited",
            (Some(AgentStartFailureReason::UnsupportedShell), _) => "failed:unsupported-shell",
            (Some(AgentStartFailureReason::PromptUnconfirmed), _) => "failed:prompt-unconfirmed",
            (Some(AgentStartFailureReason::TerminalTooOld), _) => "failed:terminal-too-old",
        });
        let Some(reason) = reason else {
            return;
        };
        if candidate.source == Source::Running {
            if let Ok(mut coordinator) = self.coordinator.lock() {
                coordinator.publish_typed_start_failure(&candidate.launch, reason);
            }
            return;
        }
        self.fail_first_message(
            &candidate.launch.binding,
            match reason {
                AgentStartFailureReason::NotFound => AgentStartStop::NotFound,
                AgentStartFailureReason::Exited => AgentStartStop::Exited,
                AgentStartFailureReason::UnsupportedShell => AgentStartStop::UnsupportedShell,
                AgentStartFailureReason::PromptUnconfirmed => AgentStartStop::PromptUnconfirmed,
                AgentStartFailureReason::TerminalTooOld => AgentStartStop::TerminalTooOld,
            },
        );
        let returned = crate::local_terminal_service::agent_confirmation::terminal_key(
            &candidate.launch.binding,
        )
        .is_some_and(|terminal| self.return_to_draft(terminal));
        if !returned && let Ok(mut coordinator) = self.coordinator.lock() {
            coordinator.publish_agent_start_failure(&candidate.launch, reason);
        }
        let worker = u128::from_str_radix(candidate.launch.binding.worker_id.as_str(), 16)
            .ok()
            .and_then(|id| WorkerId::from_bytes(id.to_be_bytes()).ok());
        if reason == AgentStartFailureReason::NotFound
            && let Some(worker) = worker
            && let Ok(workers) = self.workers.lock()
        {
            (workers.agent_catalogs()).mark_not_found(candidate.launch.provider.agent(), worker);
        }
    }
}

/// How a send's admission found the candidate's terminal under the send's own locks.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Admission {
    /// The Presentation keeps the start's terminal, and nothing reached it: the line goes.
    Admitted,
    /// Client input, or for a creation a shell command, reached the terminal first.
    Touched,
    /// The Presentation left or rebound, or its terminal is not the one the send reaches.
    Gone,
}

/// What one read showed, or nothing when it held no process sample, and the marked shell the
/// readiness rule names as worth the Host's gate; `command` is what the same read tells of the
/// start's command.
fn observe(
    facts: &ResumeFacts,
    provider: &str,
    command: StartCommand,
) -> (Option<Observation>, Option<MarkedShell>) {
    let (prompt, shell) = match readiness(facts, None) {
        Readiness::Try(shell) => (Prompt::Marked, Some(shell)),
        Readiness::Silent(shell) => (Prompt::Silent, Some(shell)),
        Readiness::Refuse(Unready::NotIdle) => (Prompt::Busy, None),
        Readiness::Wait
        | Readiness::Refuse(
            Unready::UnsupportedShell | Unready::TerminalTooOld | Unready::DirectoryMismatch,
        ) => (Prompt::Unknown, None),
    };
    (observation(facts, provider, prompt, command), shell)
}

/// The process sample of one read, with what the readiness rule and the shell's marks made of it.
fn observation(
    facts: &ResumeFacts,
    provider: &str,
    prompt: Prompt,
    command: StartCommand,
) -> Option<Observation> {
    let sample = facts.sample.as_ref()?;
    let others = sample
        .processes
        .iter()
        .filter(|process| process.pid != sample.root_pid);
    let idle = sample
        .processes
        .iter()
        .any(|process| process.pid == sample.root_pid)
        && idle_shell_only(
            ShellRoot::Interactive,
            sample.processes.len() < MAXIMUM_PROCESS_SAMPLE_ROWS,
            others.map(|process| process.image.as_deref()),
        );
    Some(Observation {
        kind: sample.launch_kind,
        idle,
        provider: names_provider(sample, provider),
        prompt,
        command,
    })
}

/// What one read's shell marks tell of a creation's command; `own` is that command as its shell
/// marked it, once it did.
fn start_command(facts: &ResumeFacts, own: Option<[u8; 16]>) -> StartCommand {
    let kind = facts.sample.as_ref().and_then(|sample| sample.launch_kind);
    let marked = facts.marks.and_then(|marks| marks.command);
    match (kind, marked, facts.report) {
        // Without a frame nothing is told, and the next read has one.
        (_, _, None) => StartCommand::Runs,
        (_, Some(marked), _) if Some(marked.id) != own => StartCommand::Followed,
        (_, Some(marked), _) if marked.completed => StartCommand::Ended,
        (_, Some(_), Some(ShellReport::AtPrompt)) => StartCommand::Ended,
        (_, Some(_), _) => StartCommand::Runs,
        // cmd marks only its prompt, which it showed before it took the line, and the others mark
        // nothing at all before their first command.
        (Some(TerminalLaunchKind::Cmd), None, Some(ShellReport::Running)) => StartCommand::Runs,
        (Some(TerminalLaunchKind::Cmd), None, _) => StartCommand::Untold,
        (_, None, Some(ShellReport::Silent)) => StartCommand::Runs,
        (_, None, _) => StartCommand::Untold,
    }
}

/// The closed diagnostic kind; it carries no id.
fn report(outcome: &str) {
    eprintln!("orchbee-server diagnostic component=agent-start outcome={outcome}");
}

/// Ends offers however the thread returns.
struct Finish<'a>(&'a Signals);
impl Drop for Finish<'_> {
    fn drop(&mut self) {
        for _ in 0..self.0.finish() {
            report("dropped:stopping");
        }
    }
}

fn run(service: &Weak<LocalTerminalService>, signals: &Signals) {
    let _finish = Finish(signals);
    let mut candidates: Vec<Candidate> = Vec::new();
    loop {
        candidates.append(&mut signals.take_offered());
        // First messages are held beside their candidates, which wake this thread when offered.
        let Some(messages) = service.upgrade().map(|service| {
            service.leave_surveys();
            service.advance_first_messages()
        }) else {
            break;
        };
        let next = candidates
            .iter()
            .enumerate()
            .min_by_key(|(_, candidate)| candidate.due)
            .map(|(index, candidate)| (index, candidate.due));
        let index = match next {
            Some((index, due)) if due <= Instant::now() => index,
            _ => {
                let until = next.map(|(_, due)| due).into_iter().chain(messages).min();
                if signals.wait(until) {
                    continue;
                }
                break;
            }
        };
        let Some(service) = service.upgrade() else {
            break;
        };
        let ended = service.advance_agent_start(signals, &mut candidates[index]);
        drop(service);
        if ended {
            let candidate = candidates.swap_remove(index);
            signals.release(candidate.target.target);
        }
        if signals.stopping() {
            break;
        }
    }
    for _ in &candidates {
        report("dropped:stopping");
    }
}

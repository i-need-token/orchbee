//! Owns the one thread that types each retained Agent session reference's resume command into its
//! restored shell after a managed restart. It waits for the first Client view of this
//! Server lifetime, then looks at each pending reference in turn, viewed terminals first, until its
//! line went in, so a shell that is slow to start, or whose startup asks the person something,
//! neither holds up another nor loses its Agent. A look sends into a shell of the restored Terminal
//! generation that no command and no Client input at its prompt has touched: through the Host's
//! prompt gate where the Host marks the shell, else once the shell has seemed to stand at its
//! prompt for a moment. One that stands elsewhere goes to the
//! retained directory first. A Host refusal typed nothing, so it puts the reference
//! back for the next look; every wait runs on this thread. A held Panel's reference joins when a
//! Retry starts its shell: the running driver, or a new run once the last one ended. A reference is
//! consumed by a refutation, an accepted or otherwise failed send, or when its time is over, and
//! stays pending while its terminal is unavailable or once the Server stops. One whose time is over
//! because the prompt could not be confirmed publishes one not-resumed fact on its Presentation,
//! the only thing Clients are shown; no session id is ever logged or published.
use super::{
    LocalTerminalService, agent_line,
    prompt_line::{self, Answer},
    prompt_readiness::WaitingCursor,
    tab_close::evidence::ShellReport,
};
use crate::{
    session_coordinator::{
        ProcessObservationTarget, ResumeTarget, Resuming, SessionCoordinator, opens,
    },
    terminal_coordinator::{BindingViewerTarget, WorkerPlacement},
};
use orchbee_client_server_protocol::{SendPromptState, ServerMessage};
use orchbee_local_runtime::TypedLineShell;
use orchbee_server::RetainedAgentSession;
use orchbee_workbench_protocol::{
    AgentNotResumedReason, PresentationBinding, TerminalPresentationId, WorkbenchDirectoryPath,
};
use std::{
    io,
    sync::{Arc, Mutex, Weak},
    thread::{self, JoinHandle},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

mod admission;
mod signals;
#[cfg(test)]
mod tests;

use admission::{Readiness, readiness};

/// Clients size what they show before the first delivery, and a retried shell's Client sizes it.
const SETTLE: Duration = Duration::from_secs(1);
/// The least time between two deliveries.
const SPACING: Duration = Duration::from_millis(250);
/// How long a shell that was at its prompt may take to let the line in, and how long a conversation
/// shown in its terminal's place is said to come back while the shell still starts.
const READINESS: Duration = Duration::from_secs(60);
/// How long a shell may take to come to its first prompt, as one whose startup asks the person
/// something that they answer later.
const STARTING: Duration = Duration::from_secs(30 * 60);
/// How long a shell the Host does not mark has to seem to stand at its prompt. Git Bash loses what
/// is typed before it stands there.
const STANDING: Duration = Duration::from_secs(1);
/// The wait before sending again after the Host found the prompt younger than its quiet period.
const SETTLING: Duration =
    Duration::from_millis(orchbee_terminal_protocol::PROMPT_LINE_QUIET_MILLISECONDS);
/// The largest Unix millisecond time the Workbench protocol carries.
const MAXIMUM_UNIX_MILLISECONDS: u64 = 9_007_199_254_740_991;

/// Why a pending reference was consumed without a delivery.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Reason {
    ClientInput,
    CommandObserved,
    BindingChanged,
    UnsupportedShell,
    /// The shell never came to a prompt.
    NotReady,
    /// The shell was at its prompt, but the Host could not confirm it in time and typed nothing.
    PromptUnconfirmed,
    /// The terminal's Host predates the prompt gate.
    TerminalTooOld,
    TokenUnavailable,
    /// The Agent's own files hold the session no longer, and it would hang on it.
    SessionLost,
    Gone,
    SendFailed,
}

impl Reason {
    /// The fact a give-up publishes: only where the prompt could not be confirmed, so the person
    /// expected the conversation back and nothing came. Client input, an observed command and a
    /// changed or gone Presentation say the person or the layout already moved on, and an
    /// unavailable token, a lost session or a failed send stays a diagnostic.
    const fn notice(self) -> Option<AgentNotResumedReason> {
        match self {
            Self::UnsupportedShell | Self::NotReady | Self::PromptUnconfirmed => {
                Some(AgentNotResumedReason::PromptUnconfirmed)
            }
            Self::TerminalTooOld => Some(AgentNotResumedReason::TerminalTooOld),
            Self::ClientInput
            | Self::CommandObserved
            | Self::BindingChanged
            | Self::TokenUnavailable
            | Self::SessionLost
            | Self::Gone
            | Self::SendFailed => None,
        }
    }
}

/// Why a pending reference stays pending for the next checkpoint.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Kept {
    Unavailable,
    Stopping,
    /// Its Presentation has a newer terminal, whose own candidate takes it.
    Replaced,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Outcome {
    Sent,
    Skipped(Reason),
    Kept(Kept),
}

impl Outcome {
    /// The closed diagnostic kind; it carries no id.
    const fn kind(self) -> &'static str {
        match self {
            Self::Sent => "sent",
            Self::Skipped(Reason::ClientInput) => "skipped:client-input",
            Self::Skipped(Reason::CommandObserved) => "skipped:command-observed",
            Self::Skipped(Reason::BindingChanged) => "skipped:binding-changed",
            Self::Skipped(Reason::UnsupportedShell) => "skipped:unsupported-shell",
            Self::Skipped(Reason::NotReady) => "skipped:not-ready",
            Self::Skipped(Reason::PromptUnconfirmed) => "skipped:prompt-unconfirmed",
            Self::Skipped(Reason::TerminalTooOld) => "skipped:terminal-too-old",
            Self::Skipped(Reason::TokenUnavailable) => "skipped:token-unavailable",
            Self::Skipped(Reason::SessionLost) => "skipped:session-lost",
            Self::Skipped(Reason::Gone) => "skipped:gone",
            Self::Skipped(Reason::SendFailed) => "skipped:send-failed",
            Self::Kept(Kept::Unavailable) => "kept:unavailable",
            Self::Kept(Kept::Stopping) => "kept:stopping",
            Self::Kept(Kept::Replaced) => "kept:replaced",
        }
    }

    /// Whether the line reached the Worker, which spaces the next one.
    const fn sent(self) -> bool {
        matches!(self, Self::Sent | Self::Skipped(Reason::SendFailed))
    }
}

/// What one gated send came to.
enum Delivery {
    /// The candidate is done with.
    Done(Outcome),
    /// The Host typed nothing and the reference is pending again.
    Refused(SendPromptState),
}

/// What one look at a candidate came to.
enum Look {
    Ended(Outcome),
    /// It is looked at again after this time.
    Later(Duration),
}

struct Candidate {
    presentation: TerminalPresentationId,
    directory: WorkbenchDirectoryPath,
}

/// A candidate with the binding its Presentation had when the driver took it, which every guard
/// compares against.
pub(super) struct Admitted {
    candidate: Candidate,
    committed: Option<PresentationBinding>,
    /// When a Retry started its shell; its first look waits `SETTLE` from then.
    retried: Option<Instant>,
}

/// What the looks at one candidate have shown so far.
#[derive(Clone, Copy, Default)]
struct Progress {
    /// When it was looked at first.
    since: Option<Instant>,
    /// The Terminal generation found first, the only one its line may reach.
    restored: Option<BindingViewerTarget>,
    /// When its shell was first seen to have shown its prompt. What a Client sent before answered
    /// the shell's startup; what it sends from then on uses the shell.
    prompted: Option<Instant>,
    /// Where the cursor of a shell the Host does not mark waits, and since when.
    stands: Option<(WaitingCursor, Instant)>,
}

/// The shell one look found worth a send of the line.
#[derive(Clone, Copy)]
enum Place {
    /// The Host confirms its prompt.
    Gated {
        shell: TypedLineShell,
        /// Whether the line goes to the retained directory first.
        elsewhere: bool,
    },
    /// The Host marks nothing of it, so nothing tells for certain where it stands either: the line
    /// always goes to the retained directory first.
    Open(TypedLineShell),
}

/// A candidate the driver still looks at.
struct Waiting {
    admitted: Admitted,
    progress: Progress,
    /// When it is looked at next.
    due: Instant,
}

impl Waiting {
    fn new(admitted: Admitted, now: Instant) -> Self {
        Self {
            due: admitted.retried.map_or(now, |retried| retried + SETTLE),
            admitted,
            progress: Progress::default(),
        }
    }
}

/// The time between two looks at a candidate first looked at `waited` ago. Most shells come to
/// their prompt within seconds; one that does not may wait for the person, whose answer should
/// bring the Agent back at once.
const fn pace(waited: Duration) -> Duration {
    if waited.as_secs() < 10 {
        Duration::from_millis(250)
    } else {
        Duration::from_secs(1)
    }
}

/// The restored Presentations whose reference survived startup, in restoration order, each with
/// the retained directory its resume must find.
#[derive(Default)]
pub(crate) struct AgentResumeCandidates(Vec<Candidate>);

impl AgentResumeCandidates {
    pub(super) fn push(
        &mut self,
        presentation: TerminalPresentationId,
        directory: WorkbenchDirectoryPath,
    ) {
        self.0.push(Candidate {
            presentation,
            directory,
        });
    }
}

#[derive(Default)]
pub(super) struct AgentResume {
    signals: Arc<signals::Signals>,
    handle: Mutex<Option<JoinHandle<()>>>,
}

impl AgentResume {
    /// The references a restart left that are still to be typed.
    pub(super) fn resuming(&self) -> Resuming {
        self.signals.resuming()
    }
}

impl Drop for AgentResume {
    fn drop(&mut self) {
        // Session ownership is process-lifetime; dropping signals the thread and never joins.
        self.signals.stop();
    }
}

impl LocalTerminalService {
    /// Starts the resume driver for the startup `candidates`; an empty list starts nothing. The
    /// driver keeps Client notes from now until it ends, so it starts before any Client can
    /// connect. The caller holds no registry or coordinator lock.
    pub(crate) fn start_agent_resume(
        self: &Arc<Self>,
        candidates: AgentResumeCandidates,
    ) -> io::Result<()> {
        if candidates.0.is_empty() {
            return Ok(());
        }
        if self
            .agent_resume
            .handle
            .lock()
            .map_err(|_| io::Error::other("Agent resume owner poisoned"))?
            .is_some()
        {
            return Err(io::ErrorKind::AlreadyExists.into());
        }
        let initial = candidates
            .0
            .into_iter()
            .map(|candidate| Admitted {
                committed: self.committed_binding(&candidate.presentation),
                candidate,
                retried: None,
            })
            .collect();
        if !self.agent_resume.signals.activate() {
            return Err(io::ErrorKind::NotConnected.into());
        }
        self.spawn_agent_resume(initial)
    }

    /// Hands the pending reference of a Presentation a Retry just started in `directory` to the
    /// driver: the running one, or a new run when none runs. The caller holds the registry and
    /// coordinator locks it committed the new binding under, so notes about the new terminal start
    /// before any Client can reach it, and a candidate of the terminal it replaces is known to be
    /// replaced. A refusal leaves the reference pending.
    pub(super) fn resume_retried_agent(
        self: &Arc<Self>,
        coordinator: &SessionCoordinator,
        current: Option<WorkerPlacement>,
        presentation: TerminalPresentationId,
        directory: WorkbenchDirectoryPath,
    ) -> io::Result<()> {
        let admitted = Admitted {
            committed: binding(coordinator.agent_resume_target(&presentation, |_| current)),
            candidate: Candidate {
                presentation,
                directory,
            },
            retried: Some(Instant::now()),
        };
        match self.agent_resume.signals.offer(admitted) {
            signals::Offer::Queued => Ok(()),
            signals::Offer::Refused => Err(io::ErrorKind::NotConnected.into()),
            signals::Offer::Start(admitted) => self.spawn_agent_resume(vec![admitted]),
        }
    }

    /// Spawns a run whose note keeping the caller already started. A previous run already ended
    /// its note keeping and takes no lock after that, so joining it returns at once.
    fn spawn_agent_resume(self: &Arc<Self>, initial: Vec<Admitted>) -> io::Result<()> {
        let signals = Arc::clone(&self.agent_resume.signals);
        let Ok(mut slot) = self.agent_resume.handle.lock() else {
            signals.finish();
            return Err(io::Error::other("Agent resume owner poisoned"));
        };
        if let Some(previous) = slot.take()
            && previous.join().is_err()
        {
            eprintln!("orchbee-server diagnostic component=agent-resume outcome=driver-panicked");
        }
        let service = Arc::downgrade(self);
        let thread_signals = Arc::clone(&signals);
        let spawned = thread::Builder::new()
            .name("orchbee-agent-resume".into())
            .spawn(move || run(&service, &thread_signals, initial));
        match spawned {
            Ok(handle) => *slot = Some(handle),
            Err(error) => {
                signals.finish();
                return Err(error);
            }
        }
        Ok(())
    }

    /// Stops the driver and joins it within the Session owner's deadline. A reference not yet
    /// attempted stays pending, so the final checkpoint carries it. Idempotent.
    pub(crate) fn stop_agent_resume_before(&self, deadline: Instant) -> io::Result<()> {
        self.agent_resume.signals.stop();
        loop {
            {
                let mut handle = self
                    .agent_resume
                    .handle
                    .lock()
                    .map_err(|_| io::Error::other("Agent resume handle poisoned"))?;
                if handle.as_ref().is_none_or(JoinHandle::is_finished) {
                    if let Some(handle) = handle.take() {
                        handle
                            .join()
                            .map_err(|_| io::Error::other("Agent resume driver panicked"))?;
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

    /// A Client viewer attached to `target`. The caller holds the coordinator lock.
    pub(super) fn note_client_view(&self, target: BindingViewerTarget) {
        self.agent_resume.signals.note_view(target);
    }

    /// A Client shows the conversation of `presentation` in its terminal's place, which counts as
    /// viewing that terminal: its resume starts, before those nobody looks at. The caller holds no
    /// registry or coordinator lock.
    pub(super) fn note_conversation_view(&self, presentation: &TerminalPresentationId) {
        let (Ok(workers), Ok(coordinator)) = (self.workers.lock(), self.coordinator.lock()) else {
            return;
        };
        let current = |worker| super::serving_placement(&workers, worker);
        if coordinator.has_pending_agent_session(presentation)
            && let ResumeTarget::Started(target) =
                coordinator.agent_resume_target(presentation, current)
        {
            self.note_client_view(target.target);
        }
    }

    /// A Client's typed input, paste or send was admitted for `target`. The caller holds the
    /// coordinator lock.
    pub(super) fn note_client_input(&self, target: BindingViewerTarget) {
        self.agent_resume.signals.note_input(target);
    }

    /// Consumes the candidate's reference for `reason`.
    fn consume(&self, candidate: &Candidate, reason: Reason) -> Outcome {
        if let Ok(mut coordinator) = self.coordinator.lock() {
            coordinator.take_pending_agent_session(&candidate.presentation);
        }
        Outcome::Skipped(reason)
    }

    /// Gives the candidate up for `reason`: consumes the reference and, when the prompt could not
    /// be confirmed, publishes that nothing was typed on the Presentation still bound as
    /// `committed`, in one Workbench revision.
    fn give_up(
        &self,
        candidate: &Candidate,
        committed: Option<&PresentationBinding>,
        reason: Reason,
    ) -> Outcome {
        let Some(notice) = reason.notice() else {
            return self.consume(candidate, reason);
        };
        if let Ok(mut coordinator) = self.coordinator.lock() {
            coordinator.give_up_agent_resume(
                &candidate.presentation,
                committed,
                notice,
                unix_milliseconds(),
            );
        }
        Outcome::Skipped(reason)
    }

    /// The Presentation's current binding, if it is still a bound member.
    fn committed_binding(
        &self,
        presentation: &TerminalPresentationId,
    ) -> Option<PresentationBinding> {
        let workers = self.workers.lock().ok()?;
        let coordinator = self.coordinator.lock().ok()?;
        binding(coordinator.agent_resume_target(presentation, |worker| {
            super::serving_placement(&workers, worker)
        }))
    }

    /// Whether a Client viewed the candidate's current terminal.
    fn viewed(&self, candidate: &Candidate) -> bool {
        let (Ok(workers), Ok(coordinator)) = (self.workers.lock(), self.coordinator.lock()) else {
            return false;
        };
        let current = |worker| super::serving_placement(&workers, worker);
        match coordinator.agent_resume_target(&candidate.presentation, current) {
            ResumeTarget::Started(target) => self.agent_resume.signals.viewed(target.target),
            ResumeTarget::Gone | ResumeTarget::Unavailable(_) => false,
        }
    }

    /// Checks every guard that does not need a fresh read and returns the terminal a delivery may
    /// reach. A failed guard consumes the reference, except an unavailable terminal.
    fn guard(
        &self,
        candidate: &Candidate,
        committed: Option<&PresentationBinding>,
        progress: Progress,
    ) -> Result<ProcessObservationTarget, Outcome> {
        let (Ok(workers), Ok(mut coordinator)) = (self.workers.lock(), self.coordinator.lock())
        else {
            return Err(Outcome::Kept(Kept::Unavailable));
        };
        let current = |worker| super::serving_placement(&workers, worker);
        let refuted = self.refutation(&coordinator, candidate, committed, progress, current);
        if let Err(Outcome::Skipped(_)) = refuted {
            coordinator.take_pending_agent_session(&candidate.presentation);
        }
        refuted
    }

    /// The guards themselves, read under the coordinator lock the caller holds: the reference is
    /// still pending, the Presentation keeps its committed binding and restored generation, no
    /// shell command has reached that terminal, and no Client input since its shell was at its
    /// prompt. `current` names the generation serving the binding's own Worker now.
    fn refutation(
        &self,
        coordinator: &SessionCoordinator,
        candidate: &Candidate,
        committed: Option<&PresentationBinding>,
        progress: Progress,
        current: impl FnOnce(orchbee_capability_node_protocol::WorkerId) -> Option<WorkerPlacement>,
    ) -> Result<ProcessObservationTarget, Outcome> {
        if !coordinator.has_pending_agent_session(&candidate.presentation) {
            return Err(Outcome::Skipped(Reason::Gone));
        }
        let signals = &self.agent_resume.signals;
        let changed = || {
            Err(if signals.rejoins(&candidate.presentation) {
                Outcome::Kept(Kept::Replaced)
            } else {
                Outcome::Skipped(Reason::BindingChanged)
            })
        };
        let target = match coordinator.agent_resume_target(&candidate.presentation, current) {
            ResumeTarget::Gone => return Err(Outcome::Skipped(Reason::Gone)),
            ResumeTarget::Unavailable(binding) if Some(&binding) == committed => {
                return Err(Outcome::Kept(Kept::Unavailable));
            }
            ResumeTarget::Unavailable(_) => return changed(),
            ResumeTarget::Started(target) => target,
        };
        if Some(&target.binding) != committed
            || (progress.restored).is_some_and(|restored| restored != target.target)
        {
            return changed();
        }
        let used = (progress.prompted)
            .zip(signals.input(target.target))
            .is_some_and(|(prompted, input)| input >= prompted);
        if used {
            return Err(Outcome::Skipped(Reason::ClientInput));
        }
        if coordinator.agent_resume_command_observed(&target) {
            return Err(Outcome::Skipped(Reason::CommandObserved));
        }
        Ok(target)
    }

    /// One look at a candidate: the guards and a read, then a gated send when the read is worth
    /// it. It is the last one when the Host accepts, a guard or the read refutes, or the
    /// candidate's time is over.
    fn look(&self, waiting: &mut Waiting) -> Look {
        let signals = &self.agent_resume.signals;
        let (candidate, progress) = (&waiting.admitted.candidate, &mut waiting.progress);
        let committed = waiting.admitted.committed.as_ref();
        let now = Instant::now();
        let waited = now.saturating_duration_since(*progress.since.get_or_insert(now));
        let mut pause = pace(waited);
        // A terminal out of reach may come back.
        let ended = |outcome| match outcome {
            Outcome::Kept(Kept::Unavailable) if waited < STARTING => Look::Later(pace(waited)),
            outcome => Look::Ended(outcome),
        };
        let target = match self.guard(candidate, committed, *progress) {
            Ok(target) => target,
            Err(outcome) => return ended(outcome),
        };
        progress.restored = Some(target.target);
        let facts = self
            .request_resume_facts(target.clone())
            .unwrap_or_default();
        // Its marks on the screen say that it came to its prompt, or already left it.
        if matches!(
            facts.report,
            Some(ShellReport::AtPrompt | ShellReport::Running)
        ) {
            progress.prompted.get_or_insert_with(Instant::now);
        }
        let place = match readiness(&facts, &candidate.directory) {
            Readiness::Try { shell, elsewhere } => Some(Place::Gated {
                shell: shell.family(),
                elsewhere,
            }),
            Readiness::Stands { shell, waits } => {
                let now = Instant::now();
                progress.prompted.get_or_insert(now);
                let since = match progress.stands {
                    Some((stood, since)) if stood == waits => since,
                    _ => now,
                };
                progress.stands = Some((waits, since));
                (now.duration_since(since) >= STANDING).then_some(Place::Open(shell))
            }
            Readiness::Works => {
                // Whatever seemed to be its prompt was part of its startup.
                (progress.prompted, progress.stands) = (None, None);
                None
            }
            Readiness::Skip(reason) => {
                return Look::Ended(self.give_up(candidate, committed, reason));
            }
            Readiness::Wait => None,
        };
        if let Some(place) = place {
            match self.deliver(candidate, committed, *progress, &target, place) {
                Delivery::Done(outcome) => return ended(outcome),
                // A Client wrote at its prompt before this look found it there.
                Delivery::Refused(SendPromptState::InputPending)
                    if signals.input(target.target).is_some() =>
                {
                    return Look::Ended(self.consume(candidate, Reason::ClientInput));
                }
                Delivery::Refused(state) => {
                    if state == SendPromptState::Settling {
                        pause = SETTLING;
                    }
                    if prompt_shown(state) {
                        progress.prompted.get_or_insert_with(Instant::now);
                    }
                }
            }
        }
        let over = match progress.prompted {
            Some(prompted) => prompted.elapsed() >= READINESS,
            None => waited >= STARTING,
        };
        if !over {
            if waited >= READINESS {
                signals.note_late(&candidate.presentation);
            }
            return Look::Later(pause);
        }
        let reason = if signals.input(target.target).is_some() {
            Reason::ClientInput
        } else if progress.prompted.is_some() {
            Reason::PromptUnconfirmed
        } else {
            Reason::NotReady
        };
        Look::Ended(self.give_up(candidate, committed, reason))
    }

    /// Builds the line for the shell at `place`, then admits and sends it in one critical section:
    /// the guards are checked again under the send's own locks, and the reference is
    /// taken before the records leave.
    fn deliver(
        &self,
        candidate: &Candidate,
        committed: Option<&PresentationBinding>,
        progress: Progress,
        target: &ProcessObservationTarget,
        place: Place,
    ) -> Delivery {
        let pending = self.coordinator.lock().ok().and_then(|coordinator| {
            let session = coordinator.pending_agent_session(&candidate.presentation)?;
            Some((session, coordinator.runs_here(&target.binding)))
        });
        let Some((session, here)) = pending else {
            return Delivery::Done(Outcome::Skipped(Reason::Gone));
        };
        if here && !opens(&session) {
            return Delivery::Done(self.consume(candidate, Reason::SessionLost));
        }
        let (shell, marked, elsewhere) = match place {
            Place::Gated { shell, elsewhere } => (shell, shell.takes_run_mark(), elsewhere),
            Place::Open(shell) => (shell, false, true),
        };
        let token = if marked {
            match prompt_line::run_token() {
                Some(token) => Some(token),
                None => return Delivery::Done(self.consume(candidate, Reason::TokenUnavailable)),
            }
        } else {
            None
        };
        let retained = candidate.directory.as_str();
        let directory = elsewhere.then_some(retained);
        let Some(request) = agent_line::resuming(&session, directory, shell, token.as_deref())
            .and_then(|text| {
                let powershell = shell == TypedLineShell::Powershell;
                match place {
                    Place::Gated { .. } => prompt_line::request(target, &text, powershell),
                    Place::Open(_) => {
                        // What a Client sent before may stand on the line still.
                        let begun =
                            (self.agent_resume.signals.input(target.target)).and_then(|_| {
                                let windows = !retained.starts_with('/');
                                prompt_line::clearing_key(windows && shell != TypedLineShell::Plain)
                            });
                        prompt_line::open_request(target, &text, powershell, begun)
                    }
                }
            })
        else {
            return Delivery::Done(self.consume(candidate, Reason::SendFailed));
        };
        let line = token.as_deref().and_then(prompt_line::marked_command);
        let mut admission = None;
        let message = self.deliver_send(&request, |coordinator, sent| {
            let refuted = match self.refutation(coordinator, candidate, committed, progress, |_| {
                Some(sent.worker)
            }) {
                Ok(current) if current.target == *sent => None,
                Ok(_) => Some(Outcome::Skipped(Reason::BindingChanged)),
                Err(outcome) => Some(outcome),
            };
            let outcome = admit(coordinator, candidate, target, refuted, (&session, line));
            let admitted = outcome.is_none();
            admission = Some(outcome);
            admitted
        });
        match admission {
            // The send's own admission refused before the guards: the terminal is unavailable.
            None => Delivery::Done(Outcome::Kept(Kept::Unavailable)),
            Some(Some(outcome)) => Delivery::Done(outcome),
            Some(None) => self.settle(candidate, committed, target, session, &message),
        }
    }

    /// Reads an admitted send's result. Accepted input is sent. A Host refusal that typed nothing
    /// puts the reference back for the next try, and a Host without the gate gives up at once,
    /// since trying again cannot change that. Any other result consumed the reference.
    fn settle(
        &self,
        candidate: &Candidate,
        committed: Option<&PresentationBinding>,
        target: &ProcessObservationTarget,
        session: RetainedAgentSession,
        message: &ServerMessage,
    ) -> Delivery {
        let refusal = match prompt_line::answer(message) {
            Answer::Accepted => return Delivery::Done(Outcome::Sent),
            Answer::Failed => {
                if let Ok(mut coordinator) = self.coordinator.lock() {
                    coordinator.drop_agent_return(target);
                }
                return Delivery::Done(Outcome::Skipped(Reason::SendFailed));
            }
            refusal @ (Answer::Refused(_) | Answer::GateUnsupported) => refusal,
        };
        if let Ok(mut coordinator) = self.coordinator.lock() {
            coordinator.return_agent_session(&candidate.presentation, target, session);
        }
        match refusal {
            Answer::Refused(state) => Delivery::Refused(state),
            _ => Delivery::Done(self.give_up(candidate, committed, Reason::TerminalTooOld)),
        }
    }
}

/// Settles what the guards, as the send's own locks see them, `refuted`. Nothing means admitted,
/// with the reference taken and handed to the coordinator to carry forward, with the command its
/// shell marks as `line`.
fn admit(
    coordinator: &mut SessionCoordinator,
    candidate: &Candidate,
    target: &ProcessObservationTarget,
    refuted: Option<Outcome>,
    (session, line): (&RetainedAgentSession, Option<[u8; 16]>),
) -> Option<Outcome> {
    match refuted {
        Some(Outcome::Kept(kept)) => Some(Outcome::Kept(kept)),
        Some(outcome) => {
            coordinator.take_pending_agent_session(&candidate.presentation);
            Some(outcome)
        }
        None => match coordinator.take_pending_agent_session(&candidate.presentation) {
            Some(taken) if taken == *session => {
                let typed = crate::session_coordinator::resume_arguments(session);
                coordinator.expect_agent_return(target, taken.clone());
                coordinator.carry_agent_session(target, taken, typed, line);
                None
            }
            _ => Some(Outcome::Skipped(Reason::Gone)),
        },
    }
}

/// Whether the Host's refusal `state` says that the shell showed a prompt since it started: each of
/// these rules is asked only once it did. While its startup runs a program it is none of them.
const fn prompt_shown(state: SendPromptState) -> bool {
    match state {
        SendPromptState::NotAtPrompt
        | SendPromptState::InputPending
        | SendPromptState::Changed
        | SendPromptState::Settling => true,
        SendPromptState::NotShell
        | SendPromptState::Busy
        | SendPromptState::FullScreen
        | SendPromptState::Unmarked => false,
    }
}

/// The binding a resume target names, if its Presentation is still a bound member.
fn binding(target: ResumeTarget) -> Option<PresentationBinding> {
    match target {
        ResumeTarget::Gone => None,
        ResumeTarget::Unavailable(binding) => Some(binding),
        ResumeTarget::Started(target) => Some(target.binding),
    }
}

/// Ends note keeping however the driver returns early; the retried candidates it leaves stay
/// pending. Disarmed when the run ended by finding no retried candidate, so a run a later Retry
/// already started keeps its notes.
struct Finish<'a> {
    signals: &'a signals::Signals,
    armed: bool,
}
impl Drop for Finish<'_> {
    fn drop(&mut self) {
        if self.armed {
            for _ in 0..self.signals.finish() {
                report(Outcome::Kept(Kept::Stopping));
            }
        }
    }
}

/// Now in Unix milliseconds, when the clock reads within the range the Workbench protocol carries.
fn unix_milliseconds() -> Option<u64> {
    let elapsed = SystemTime::now().duration_since(UNIX_EPOCH).ok()?;
    u64::try_from(elapsed.as_millis())
        .ok()
        .filter(|milliseconds| (1..=MAXIMUM_UNIX_MILLISECONDS).contains(milliseconds))
}

fn report(outcome: Outcome) {
    eprintln!(
        "orchbee-server diagnostic component=agent-resume outcome={}",
        outcome.kind()
    );
}

fn run(service: &Weak<LocalTerminalService>, signals: &signals::Signals, initial: Vec<Admitted>) {
    let mut finish = Finish {
        signals,
        armed: true,
    };
    let keep = |rest: usize| {
        for _ in 0..rest {
            report(Outcome::Kept(Kept::Stopping));
        }
    };
    if !signals.wait_for_view(SETTLE) {
        return keep(initial.len());
    }
    let Some(viewed) = service.upgrade().map(|service| {
        initial
            .iter()
            .map(|admitted| service.viewed(&admitted.candidate))
            .collect::<Vec<_>>()
    }) else {
        return keep(initial.len());
    };
    let mut ordered: Vec<_> = viewed.into_iter().zip(initial).collect();
    ordered.sort_by_key(|(viewed, _)| !viewed);
    let now = Instant::now();
    let mut waiting: Vec<Waiting> = (ordered.into_iter())
        .map(|(_, admitted)| Waiting::new(admitted, now))
        .collect();
    let mut last_send: Option<Instant> = None;
    loop {
        // Of those due together the one that stands first goes first.
        let first = (waiting.iter().enumerate())
            .min_by_key(|(_, waiting)| waiting.due)
            .map(|(index, waiting)| (index, waiting.due));
        let due = first.map(|(_, due)| last_send.map_or(due, |last| due.max(last + SPACING)));
        match (signals.next(due), first) {
            (signals::Next::Stopped, _) => return keep(waiting.len()),
            (signals::Next::Joined(admitted), _) => {
                let presentation = &admitted.candidate.presentation;
                waiting.retain(|other| other.admitted.candidate.presentation != *presentation);
                waiting.push(Waiting::new(admitted, Instant::now()));
            }
            (signals::Next::Due, Some((index, _))) => {
                let Some(service) = service.upgrade() else {
                    return keep(waiting.len());
                };
                match service.look(&mut waiting[index]) {
                    Look::Later(pause) => waiting[index].due = Instant::now() + pause,
                    Look::Ended(outcome) => {
                        waiting.remove(index);
                        if outcome.sent() {
                            last_send = Some(Instant::now());
                        }
                        report(outcome);
                    }
                }
            }
            (signals::Next::Due | signals::Next::Ended, _) => {
                finish.armed = false;
                return;
            }
        }
    }
}

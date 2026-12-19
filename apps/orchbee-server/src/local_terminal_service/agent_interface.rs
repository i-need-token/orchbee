//! Carries out a person's intent on the interface of the Agent in one Presentation's terminal.
//! Each key is decided on a screen read just before it and goes through the Terminal Host's region
//! gate, so it is typed only while the rows it was decided on still hold, the Agent process is the
//! one the intent began with, and nobody has typed since. `../../docs/agent-interface.md` owns the
//! rules.
mod first_message;
mod surface;

pub(in crate::local_terminal_service) use first_message::exit_rows;

use std::collections::BTreeMap;
use std::num::{NonZeroU16, NonZeroU32, NonZeroU64};
use std::ops::Range;
use std::sync::{Arc, Mutex, OnceLock, PoisonError};
use std::time::{Duration, Instant};

use orchbee_agent_observation_protocol::AgentReportProvider;
use orchbee_capability_node_protocol::{
    SendPasteContent, SendPrecondition, SendRecord, SendRecords, SendRegionGate, SendRejection,
    SendScreenState, TerminalSendOutcome,
};
use orchbee_server::TerminalAgentBinding;
use orchbee_workbench_protocol::{
    AgentInterfaceDialog, AgentInterfaceIntent, AgentInterfaceMode, AgentInterfaceResult,
    AgentInterfaceStatus, AgentInterfaceStop, PanelAgentAction, PanelAgentFailure as Failure,
    PanelAgentOutcome, PanelAgentRequest, PanelAgentResult, PresentationBinding, ProtocolVersion,
    SessionId, TerminalPresentationId,
};
use sha2::{Digest, Sha256};

use super::{LocalTerminalService, agent_confirmation::terminal_key, serving_placement};
use crate::agent_interface::{
    Capture, DialogKind, Draft, Intent, Mode, Open, Outcome, Recognizers, SIDE_QUESTION_COMMAND,
    Script, StepKey, Stop, Terminal, Typed, drive,
};
use crate::session_coordinator::{
    AntigravityRun, HostAgentRun, ProcessObservationTarget, RunProbe, antigravity_open,
    antigravity_run,
};
use crate::terminal_coordinator::BindingViewerTarget;
use crate::worker_obcn_carrier::{WorkerOperationResult, WorkerRequestError, WorkerRequestHandle};
pub(crate) use surface::InterfaceStream;

/// How long one step waits for a screen it can decide on, or for the effect of its key.
const STEP_TIME: Duration = Duration::from_secs(5);
/// The wait between two reads of the same step.
const READ_PAUSE: Duration = Duration::from_millis(60);

/// The bundled recognizers, the terminals an intent is under way in, each with whether a
/// Client's input has reached it since, those whose interface a stream reads, and the first
/// messages of Agent starts.
#[derive(Default)]
pub(super) struct AgentInterfaces {
    recognizers: OnceLock<Option<Recognizers>>,
    running: Mutex<BTreeMap<[u8; 16], bool>>,
    surfaces: Arc<surface::Surfaces>,
    first_messages: first_message::FirstMessages,
}

/// One terminal's claim to an intent, released when dropped.
struct Claim<'a> {
    running: &'a Mutex<BTreeMap<[u8; 16], bool>>,
    terminal: [u8; 16],
}

impl Claim<'_> {
    /// Whether a Client's input reached the terminal since the claim.
    fn input_arrived(&self) -> bool {
        self.running
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .get(&self.terminal)
            .copied()
            .unwrap_or(false)
    }
}

impl Drop for Claim<'_> {
    fn drop(&mut self) {
        self.running
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .remove(&self.terminal);
    }
}

impl AgentInterfaces {
    fn recognizers(&self) -> Option<&Recognizers> {
        self.recognizers
            .get_or_init(|| Recognizers::bundled().ok())
            .as_ref()
    }

    /// The claim to `terminal`; none while another intent is under way there.
    fn claim(&self, terminal: [u8; 16]) -> Option<Claim<'_>> {
        let mut running = self.running.lock().ok()?;
        if running.contains_key(&terminal) {
            return None;
        }
        running.insert(terminal, false);
        Some(Claim {
            running: &self.running,
            terminal,
        })
    }
}

/// Where an intent acts: the terminal its Presentation shows, the carrier of the Worker that serves
/// it, and, while it runs on this computer, the Antigravity run the Session knows there and what
/// the run's own files say of it.
struct Place {
    target: ProcessObservationTarget,
    handle: WorkerRequestHandle,
    run: Option<HostAgentRun>,
}

impl Place {
    fn files(&self) -> Option<(HostAgentRun, AntigravityRun)> {
        let run = self
            .run
            .filter(|run| run.provider == AgentReportProvider::Antigravity)?;
        Some((run, antigravity_run(run)?))
    }
}

/// The terminal an intent acts on, read and typed into through the Server's own paths.
struct HostTerminal<'a> {
    service: &'a LocalTerminalService,
    target: ProcessObservationTarget,
    handle: WorkerRequestHandle,
    /// When the intent began: the Host types no key once a person has typed since.
    began: Instant,
    /// The Agent run whose files were read, else the one the first read showed: every later read
    /// must show it too.
    agent: Option<HostAgentRun>,
    /// The run whose files tell which conversation it has open, for an intent that leaves it.
    probe: Option<RunProbe>,
    /// When the current step has had its time.
    deadline: Instant,
}

impl Terminal for HostTerminal<'_> {
    fn read(&mut self) -> Result<Capture, Stop> {
        loop {
            match self.service.request_interface_screen(&self.target) {
                Some((capture, run)) => {
                    let agent = *self.agent.get_or_insert(run);
                    return if run == agent && run.provider == AgentReportProvider::Antigravity {
                        Ok(capture)
                    } else {
                        Err(Stop::AgentGone)
                    };
                }
                // A read fails while the Agent's process changes or the terminal goes away; one
                // that keeps failing for a whole step leaves nothing to act on.
                None if self.pause() => {}
                None => return Err(Stop::AgentGone),
            }
        }
    }

    fn press(&mut self, key: &StepKey, capture: &Capture, rows: Range<usize>) -> Typed {
        let Some((gate, records)) = self
            .agent
            .and_then(|agent| gate(agent, capture, rows, self.began.elapsed()))
            .zip(records(key))
        else {
            return Typed::NotSent;
        };
        let typed = self
            .service
            .send_at_agent_screen(
                &self.handle,
                self.target.target,
                None,
                SendPrecondition::Region(gate),
                records,
                || true,
            )
            .map_or(Typed::NotSent, typed);
        if matches!(typed, Typed::Written | Typed::Uncertain) {
            self.deadline = Instant::now() + STEP_TIME;
        }
        typed
    }

    fn open(&mut self) -> Open {
        match self.probe.as_ref().map(antigravity_open) {
            Some(Ok(Some(id))) => Open::Conversation(id),
            Some(Ok(None)) => Open::Nothing,
            Some(Err(_)) | None => Open::Untold,
        }
    }

    fn pause(&mut self) -> bool {
        if Instant::now() + READ_PAUSE >= self.deadline {
            return false;
        }
        std::thread::sleep(READ_PAUSE);
        true
    }
}

/// The region gate for typing at `rows` of `capture` for an intent of `age`, the rows hashed as
/// the Host hashes them.
fn gate(
    agent: HostAgentRun,
    capture: &Capture,
    rows: Range<usize>,
    age: Duration,
) -> Option<SendRegionGate> {
    let mut digest = Sha256::new();
    for row in capture.rows.get(rows.clone())? {
        digest.update(row.as_bytes());
        digest.update(b"\n");
    }
    let gate = SendRegionGate {
        pid: NonZeroU32::new(agent.pid())?,
        creation_time: NonZeroU64::new(agent.created())?,
        generation: NonZeroU64::new(capture.generation)?,
        revision: capture.revision,
        age_milliseconds: u64::try_from(age.as_millis()).ok()?,
        columns: NonZeroU16::new(capture.columns)?,
        rows: NonZeroU16::new(u16::try_from(capture.rows.len()).ok()?)?,
        first_row: u16::try_from(rows.start).ok()?,
        row_count: NonZeroU16::new(u16::try_from(rows.len()).ok()?)?,
        digest: digest.finalize().into(),
    };
    gate.is_consistent().then_some(gate)
}

fn records(key: &StepKey) -> Option<SendRecords> {
    let record = match key {
        StepKey::Key(key) => key.record(),
        StepKey::Paste(text) => SendRecord::Paste {
            content: SendPasteContent::new(text.as_bytes().to_vec()).ok()?,
        },
    };
    let records = SendRecords::new(vec![record]).ok()?;
    records.region_input().is_some().then_some(records)
}

/// Reads one gated key's answer. Only an answer that proves the key was written, refused or never
/// sent is read as that; anything else leaves the key's fate unknown.
fn typed(result: Result<WorkerOperationResult, WorkerRequestError>) -> Typed {
    match result {
        Ok(WorkerOperationResult::Send(result)) => match result.outcome() {
            TerminalSendOutcome::Accepted { .. } => Typed::Written,
            TerminalSendOutcome::Rejected { reason, .. } => match reason {
                SendRejection::ScreenRefused(state) => match state {
                    SendScreenState::Changed
                    | SendScreenState::AlreadyTyped
                    | SendScreenState::InputPending => Typed::Changed,
                    SendScreenState::PersonInput | SendScreenState::PersonRecent => Typed::Person,
                    SendScreenState::AgentGone => Typed::Gone,
                },
                SendRejection::HostScreenGateUnsupported => Typed::Unsupported,
                // Every other rejection proves the record did not reach the Host's queue.
                SendRejection::WrongWorker
                | SendRejection::StaleWorkerGeneration
                | SendRejection::StaleHostEpoch
                | SendRejection::TerminalUnavailable
                | SendRejection::HostRejected
                | SendRejection::HostInputInvalid
                | SendRejection::HostInputLimitExceeded
                | SendRejection::HostInputBackpressure
                | SendRejection::HostInputUnavailable
                | SendRejection::PromptUnconfirmed(_)
                | SendRejection::HostPromptGateUnsupported => Typed::NotSent,
            },
            TerminalSendOutcome::Unavailable { progress, .. }
                if progress.records_accepted() == 0 && progress.accepted_encoded_bytes() == 0 =>
            {
                Typed::NotSent
            }
            TerminalSendOutcome::Unavailable { .. }
            | TerminalSendOutcome::OutcomeUnknown { .. } => Typed::Uncertain,
        },
        Ok(_) | Err(WorkerRequestError::PostDeliveryOutcomeUnknown(_)) => Typed::Uncertain,
        // A Worker that does not read the region gate declines the request before any effect.
        Err(WorkerRequestError::Declined) => Typed::Unsupported,
        Err(
            WorkerRequestError::Unavailable
            | WorkerRequestError::Backpressure
            | WorkerRequestError::WrongWorker
            | WorkerRequestError::WrongGeneration
            | WorkerRequestError::InvalidRequest(_)
            | WorkerRequestError::NotDelivered(_),
        ) => Typed::NotSent,
    }
}

/// Whether `intent` answers what the Agent asks, which may go in while a start's first message
/// waits for it.
const fn answers(intent: &AgentInterfaceIntent) -> bool {
    matches!(
        intent,
        AgentInterfaceIntent::Trust { .. }
            | AgentInterfaceIntent::Choose { .. }
            | AgentInterfaceIntent::Answer { .. }
            | AgentInterfaceIntent::WriteIn { .. }
            | AgentInterfaceIntent::Skip { .. }
            | AgentInterfaceIntent::Approve { .. }
            | AgentInterfaceIntent::Deny { .. }
    )
}

/// The script's intent for `intent`. With `side_questions`, the Client reads the side questions
/// agy shows, and agy's own command for one asks it as a side question, which goes in beside a
/// running turn too.
fn intent(intent: &AgentInterfaceIntent, side_questions: bool) -> Intent {
    match intent.clone() {
        AgentInterfaceIntent::Send { text } => Intent::Send { text },
        AgentInterfaceIntent::SendNow { text } => Intent::SendNow { text },
        AgentInterfaceIntent::Stop {} => Intent::Stop,
        AgentInterfaceIntent::Answer {
            question,
            option,
            label,
        } => Intent::Answer {
            question,
            number: option,
            label,
        },
        AgentInterfaceIntent::WriteIn { question, text } => Intent::WriteIn { question, text },
        AgentInterfaceIntent::Skip { question } => Intent::Skip { question },
        AgentInterfaceIntent::Choose {
            dialog,
            subject,
            option,
            label,
        } => Intent::Choose {
            kind: match dialog {
                AgentInterfaceDialog::Command => DialogKind::Command,
                AgentInterfaceDialog::FileWrite => DialogKind::FileWrite,
            },
            subject,
            number: option,
            label,
        },
        AgentInterfaceIntent::Approve { name, call } => Intent::Approve { name, call },
        AgentInterfaceIntent::Deny { name, call } => Intent::Deny { name, call },
        AgentInterfaceIntent::Compact {} => Intent::Compact,
        AgentInterfaceIntent::Mode { mode } => Intent::Mode {
            mode: match mode {
                AgentInterfaceMode::Default => Mode::Default,
                AgentInterfaceMode::AcceptEdits => Mode::AcceptEdits,
                AgentInterfaceMode::Auto => Mode::Auto,
                AgentInterfaceMode::Plan => Mode::Plan,
            },
        },
        AgentInterfaceIntent::OpenModels {} => Intent::OpenModels,
        AgentInterfaceIntent::ChooseModel { label, effort } => {
            Intent::ChooseModel { label, effort }
        }
        AgentInterfaceIntent::CloseModels {} => Intent::CloseModels,
        AgentInterfaceIntent::NewConversation {} => Intent::NewConversation,
        AgentInterfaceIntent::OpenConversations {} => Intent::OpenConversations,
        AgentInterfaceIntent::Resume { conversation_id } => Intent::Resume {
            conversation: conversation_id,
        },
        AgentInterfaceIntent::Trust { subject, label } => Intent::Trust { subject, label },
        AgentInterfaceIntent::Command {
            name,
            arguments: Some(question),
        } if side_questions && name == SIDE_QUESTION_COMMAND => Intent::SideQuestion { question },
        AgentInterfaceIntent::Command { name, arguments } => Intent::Command {
            line: orchbee_workbench_protocol::agent_command_line(&name, arguments.as_deref()),
        },
        AgentInterfaceIntent::ClearInput { text } => Intent::ClearInput { text },
        AgentInterfaceIntent::ClosePage {} => Intent::ClosePage,
        AgentInterfaceIntent::CloseSideQuestion {} => Intent::CloseSideQuestion,
    }
}

fn stop(reason: Stop) -> AgentInterfaceStop {
    match reason {
        Stop::UnknownScreen => AgentInterfaceStop::UnknownScreen,
        Stop::StateChanged => AgentInterfaceStop::StateChanged,
        Stop::DraftPresent => AgentInterfaceStop::DraftPresent,
        Stop::Unsupported => AgentInterfaceStop::Unsupported,
        Stop::PersonTyped => AgentInterfaceStop::PersonTyped,
        Stop::AgentGone => AgentInterfaceStop::AgentGone,
        Stop::NotDelivered => AgentInterfaceStop::NotDelivered,
        Stop::NoEffect => AgentInterfaceStop::NoEffect,
        Stop::Busy => AgentInterfaceStop::Busy,
        Stop::TurnRunning => AgentInterfaceStop::TurnRunning,
    }
}

/// The draft as a refusal names it, its rows joined by line breaks; none where the prompt box
/// shows only its last rows.
fn drawn(draft: &Draft) -> Option<String> {
    (draft.above == 0)
        .then(|| draft.rows.join("\n"))
        .filter(|text| orchbee_workbench_protocol::agent_message_text(text))
}

fn result(outcome: Outcome, steps: usize) -> AgentInterfaceResult {
    let count = |n: usize| u8::try_from(n).unwrap_or(u8::MAX);
    let (status, step, typed, reason) = match outcome {
        Outcome::Confirmed { steps } => (AgentInterfaceStatus::Confirmed, steps, steps, None),
        Outcome::Refused {
            step,
            typed,
            reason,
        } => (
            AgentInterfaceStatus::Refused,
            step,
            typed,
            Some(stop(reason)),
        ),
        Outcome::Unknown { step, reason } => (
            AgentInterfaceStatus::Unknown,
            step,
            step,
            Some(stop(reason)),
        ),
    };
    AgentInterfaceResult {
        status,
        step: count(step),
        // A switch that stopped before its next key needs at least that one more.
        steps: count(steps.max(step)),
        typed: count(typed),
        reason,
    }
}

impl LocalTerminalService {
    /// A Client's typing, paste or send reached `target`: an intent under way there names the
    /// stop it causes `person-typed`.
    pub(super) fn note_interface_input(&self, target: BindingViewerTarget) {
        let terminal = target.terminal_id.as_bytes();
        if let Some(arrived) = self
            .agent_interfaces
            .running
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .get_mut(&terminal)
        {
            *arrived = true;
        }
        self.agent_interfaces.first_messages.note_input(terminal);
    }

    /// Where an intent on the Presentation acts, while the terminal it shows is still the one
    /// `expected` names.
    fn interface_place(
        &self,
        session: &SessionId,
        presentation_id: &TerminalPresentationId,
        expected: &PresentationBinding,
    ) -> Result<Place, Failure> {
        let workers = self.workers.lock().map_err(|_| Failure::Unavailable)?;
        let mut coordinator = self.coordinator.lock().map_err(|_| Failure::Unavailable)?;
        let shown = coordinator
            .presentation_title_targets(session, std::slice::from_ref(presentation_id))?
            .pop()
            .ok_or(Failure::Unavailable)?;
        let binding = shown.binding.ok_or(Failure::Unbound)?;
        if binding != *expected {
            return Err(Failure::BindingChanged);
        }
        let (generation, identity) = shown.physical.ok_or(Failure::Unavailable)?;
        let here = coordinator.presentation_elsewhere(presentation_id.as_str()) == Some(false);
        let run = coordinator
            .published_run(&TerminalAgentBinding {
                binding: binding.clone(),
                worker_generation: generation,
                identity,
            })
            .filter(|_| here);
        let target = coordinator
            .process_observation_targets()
            .map_err(|_| Failure::Unavailable)?
            .into_iter()
            .find(|target| {
                target.binding == binding
                    && target.target.identity == identity
                    && target.target.worker.generation == generation
            })
            .ok_or(Failure::Unavailable)?;
        let worker = target.target.worker;
        if serving_placement(&workers, worker.worker_id) != Some(worker) {
            return Err(Failure::Unavailable);
        }
        let handle = workers
            .handle_for_worker(worker.worker_id)
            .ok_or(Failure::Unavailable)?;
        Ok(Place {
            target,
            handle,
            run,
        })
    }

    fn act_on_agent_interface(
        &self,
        session: &SessionId,
        presentation_id: &TerminalPresentationId,
        expected: &PresentationBinding,
        requested: &AgentInterfaceIntent,
        side_questions: bool,
    ) -> Result<PanelAgentOutcome, Failure> {
        let began = Instant::now();
        // A start's first message goes in before anything but an answer to what the Agent asks.
        let waits = terminal_key(expected)
            .is_some_and(|terminal| self.agent_interfaces.first_messages.waits(terminal));
        let (result, draft) = if waits && !answers(requested) {
            let script = Script::new(intent(requested, side_questions));
            (result(script.stopped(Stop::Busy), script.steps()), None)
        } else {
            let intent = intent(requested, side_questions);
            self.carry_out(session, presentation_id, expected, intent, began)?
        };
        // Only this answer names the draft, which the Server keeps nowhere.
        let refused = result.status == AgentInterfaceStatus::Refused
            && result.reason == Some(AgentInterfaceStop::DraftPresent);
        Ok(PanelAgentOutcome::InterfaceActed {
            presentation_id: presentation_id.clone(),
            binding: expected.clone(),
            result,
            draft_text: refused.then(|| draft.as_ref().and_then(drawn)),
        })
    }

    /// Carries `intent` out on the Presentation's terminal while it shows `expected`, no key going
    /// in once a person typed there since `began`, with the draft it stopped for, where one stood
    /// in the way.
    fn carry_out(
        &self,
        session: &SessionId,
        presentation_id: &TerminalPresentationId,
        expected: &PresentationBinding,
        intent: Intent,
        began: Instant,
    ) -> Result<(AgentInterfaceResult, Option<Draft>), Failure> {
        match self.workbench_session_matches(session) {
            None => return Err(Failure::Unavailable),
            Some(false) => return Err(Failure::SessionMismatch),
            Some(true) => {}
        }
        let place = self.interface_place(session, presentation_id, expected)?;
        let recognizers = self
            .agent_interfaces
            .recognizers()
            .ok_or(Failure::Unavailable)?;
        let (agent, files) = place.files().unzip();
        let switches_mode = matches!(intent, Intent::Mode { .. });
        let mut script = Script::new(intent);
        let outcome = match self
            .agent_interfaces
            .claim(place.target.target.terminal_id.as_bytes())
        {
            None => script.stopped(Stop::Busy),
            // agy shows its mode but not the key that goes on to the next one.
            Some(_) if switches_mode && !files.as_ref().is_some_and(|files| files.cycles_modes) => {
                script.stopped(Stop::Unsupported)
            }
            Some(claim) => {
                let probe = || {
                    let coordinator = self.coordinator.lock().ok()?;
                    coordinator.conversation_probe(presentation_id).ok()
                };
                let mut terminal = HostTerminal {
                    service: self,
                    target: place.target,
                    handle: place.handle,
                    began,
                    agent,
                    probe: script.moves().then(probe).flatten(),
                    deadline: Instant::now() + STEP_TIME,
                };
                let version = files.as_ref().map(|files| &files.version);
                let outcome = drive(&mut script, recognizers, version, &mut terminal);
                // What a person types shows on the screen before the next key is decided, so the
                // script sees only a changed screen.
                if claim.input_arrived() {
                    outcome.after_input()
                } else {
                    outcome
                }
            }
        };
        let draft = script.draft().cloned();
        Ok((result(outcome, script.steps()), draft))
    }

    /// Carries out the intent `request` names, for a Client that reads the side questions agy
    /// shows where `side_questions` says so.
    pub(crate) fn execute_agent_interface(
        &self,
        request: &PanelAgentRequest,
        side_questions: bool,
    ) -> PanelAgentResult {
        let outcome = if let PanelAgentAction::InterfaceAct {
            presentation_id,
            expected_binding,
            intent,
        } = &request.action
        {
            self.act_on_agent_interface(
                &request.session_id,
                presentation_id,
                expected_binding,
                intent,
                side_questions,
            )
        } else {
            Err(Failure::InvalidRequest)
        };
        PanelAgentResult {
            protocol_version: ProtocolVersion,
            request_id: request.request_id.clone(),
            session_id: request.session_id.clone(),
            outcome: outcome.unwrap_or_else(|reason| PanelAgentOutcome::Failed { reason }),
        }
    }
}

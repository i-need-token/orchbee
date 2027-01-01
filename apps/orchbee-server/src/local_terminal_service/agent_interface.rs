//! Carries out a person's intent on the interface of the Agent in one Presentation's terminal.
//! Each key is decided on a screen read just before it and goes through the Terminal Host's region
//! gate, so it is typed only while the rows it was decided on still hold, the Agent process is the
//! one the intent began with, and nobody has typed since the screen was read or just before.
//! `../../docs/agent-interface.md` owns the rules.
mod control_c;
mod first_message;
mod reopen;
mod surface;
mod survey;

pub(in crate::local_terminal_service) use first_message::{exit_rows, screen_rows};

use std::collections::BTreeMap;
use std::num::{NonZeroU16, NonZeroU32, NonZeroU64};
use std::ops::Range;
use std::sync::{Arc, Condvar, Mutex, OnceLock, PoisonError};
use std::time::{Duration, Instant};

use orchbee_agent_observation_protocol::AgentReportProvider;
use orchbee_agent_records::{Agent, RunFiles, RunProbe};
use orchbee_capability_node_protocol::{
    SendPasteContent, SendPrecondition, SendRecord, SendRecords, SendRegionGate, SendRejection,
    SendScreenState, TerminalSendOutcome,
};
use orchbee_server::TerminalAgentBinding;
use orchbee_workbench_protocol::{
    AgentInterfaceDecision, AgentInterfaceDialog, AgentInterfaceIntent, AgentInterfaceResult,
    AgentInterfaceStatus, AgentInterfaceStop, MAXIMUM_AGENT_INTERFACE_ANSWER_BYTES,
    PanelAgentAction, PanelAgentFailure as Failure, PanelAgentOutcome, PanelAgentRequest,
    PanelAgentResult, PresentationBinding, ProtocolVersion, SessionId, TerminalPresentationId,
    WorkbenchPlacement,
};
use sha2::{Digest, Sha256};

use super::{LocalTerminalService, serving_placement};
use crate::agent_interface::{
    Capture, DialogKind, Exit, Intent, Open, Outcome, Pressed, Recognizers, Room,
    SIDE_QUESTION_COMMAND, Script, StepKey, Stop, Target, Terminal, Typed, drive,
};
use crate::session_coordinator::{FoundConversation, HostAgentRun, ProcessObservationTarget};
use crate::terminal_coordinator::BindingViewerTarget;
use crate::worker_obcn_carrier::{WorkerOperationResult, WorkerRequestError, WorkerRequestHandle};
pub(crate) use surface::{InterfaceStream, StreamReading};

/// How long one step waits for a screen it can decide on, or for the effect of its key.
const STEP_TIME: Duration = Duration::from_secs(5);
/// The wait between two reads of the same step.
const READ_PAUSE: Duration = Duration::from_millis(60);
/// How long an intent waits for another one under way in its terminal.
const CLAIM_TIME: Duration = Duration::from_secs(8);
/// How long an intent waits in all for a person who types or points in its terminal to pause, and
/// the wait before it looks again.
const PATIENCE: Duration = Duration::from_secs(12);
const PERSON_PAUSE: Duration = Duration::from_millis(250);
/// How long a person's intent waits each time for what another machine says of its Agent's files. One
/// that nobody waits for takes what that machine has told already.
const MACHINE_TIME: Duration = Duration::from_secs(2);

/// The bundled recognizers, the terminals an intent is under way in, each with how many inputs of
/// a Client's have reached it since, those whose interface a stream reads, and the first messages
/// of Agent starts.
#[derive(Default)]
pub(super) struct AgentInterfaces {
    recognizers: OnceLock<Option<Recognizers>>,
    running: Mutex<BTreeMap<[u8; 16], usize>>,
    /// An intent ended.
    ended: Condvar,
    surfaces: Arc<surface::Surfaces>,
    first_messages: first_message::FirstMessages,
}

/// One terminal's claim to an intent, released when dropped.
struct Claim<'a> {
    interfaces: &'a AgentInterfaces,
    terminal: [u8; 16],
}

impl Claim<'_> {
    /// How many inputs of a Client's reached the terminal since the claim.
    fn inputs(&self) -> usize {
        self.interfaces
            .running
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .get(&self.terminal)
            .copied()
            .unwrap_or(0)
    }
}

impl Drop for Claim<'_> {
    fn drop(&mut self) {
        self.interfaces
            .running
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .remove(&self.terminal);
        self.interfaces.ended.notify_all();
    }
}

impl AgentInterfaces {
    fn recognizers(&self) -> Option<&Recognizers> {
        self.recognizers
            .get_or_init(|| Recognizers::bundled().ok())
            .as_ref()
    }

    /// Whether an intent is under way in `terminal`.
    fn acts(&self, terminal: [u8; 16]) -> bool {
        self.running
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .contains_key(&terminal)
    }

    /// The claim to `terminal`, once no other intent is under way there; none where one takes
    /// longer than `time`.
    fn claim(&self, terminal: [u8; 16], time: Duration) -> Option<Claim<'_>> {
        let running = self.running.lock().ok()?;
        let (mut running, waited) = self
            .ended
            .wait_timeout_while(running, time, |running| running.contains_key(&terminal))
            .ok()?;
        if waited.timed_out() {
            return None;
        }
        running.insert(terminal, 0);
        Some(Claim {
            interfaces: self,
            terminal,
        })
    }
}

/// Where an intent acts: the terminal its Presentation shows, the carrier of the Worker that serves
/// it, and the Agent run the Session knows there.
struct Place {
    target: ProcessObservationTarget,
    /// The terminal's exact generation.
    physical: TerminalAgentBinding,
    handle: WorkerRequestHandle,
    /// The machine the terminal runs on, where its Agent's own files are.
    machine: WorkbenchPlacement,
    run: Option<HostAgentRun>,
}

/// The screen of the Agent in one terminal, read and typed at through the Server's own paths.
struct AgentScreen<'a> {
    service: &'a LocalTerminalService,
    target: ProcessObservationTarget,
    handle: WorkerRequestHandle,
    /// The Agent run whose files were read, else the one the first read showed: every later read
    /// must show it too.
    agent: Option<HostAgentRun>,
}

impl AgentScreen<'_> {
    fn read(&mut self) -> Result<Option<Capture>, Stop> {
        let Some(read) = self
            .service
            .request_interface_screen(&self.target, self.agent)
        else {
            return Ok(None);
        };
        let (capture, run) = read?;
        let agent = *self.agent.get_or_insert(run);
        if run == agent && run.provider == AgentReportProvider::Antigravity {
            Ok(Some(capture))
        } else {
            Err(Stop::AgentGone)
        }
    }

    /// Types `key` while `rows` of `capture` still hold, where no person has typed for the time the
    /// Host asks for before the last `age`, nor since.
    fn press(&self, key: &StepKey, capture: &Capture, rows: Range<usize>, age: Duration) -> Typed {
        let gated = (self.agent)
            .and_then(|agent| gate(agent, capture, rows, age))
            .zip(records(key));
        gated.map_or(Typed::NotSent, |(gate, records)| {
            self.send(SendPrecondition::Region(gate), records, || true)
        })
    }

    fn send(
        &self,
        precondition: SendPrecondition,
        records: SendRecords,
        admit: impl FnOnce() -> bool,
    ) -> Typed {
        let target = self.target.target;
        self.service
            .send_at_agent_screen(&self.handle, target, None, precondition, records, admit)
            .map_or(Typed::NotSent, typed)
    }

    /// Notes that a key of the Server's own has left the Agent at `exit`.
    fn note_exit(&self, exit: Exit) {
        let terminal = self.target.target.terminal_id.as_bytes();
        (self.service.agent_interfaces.surfaces).note_exit(terminal, exit);
    }
}

/// The terminal an intent acts on.
struct HostTerminal<'a> {
    screen: AgentScreen<'a>,
    claim: &'a Claim<'a>,
    /// Since when the Host counts a person's typing against a key: since the intent began, or
    /// since it last waited for them to pause.
    began: Instant,
    /// Until when it waits for that; none where a person's typing ends the intent.
    patience: Option<Instant>,
    /// The run whose files tell which conversation it has open, for an intent that leaves it or
    /// goes into it, and the machine they are on.
    probe: Option<(WorkbenchPlacement, RunProbe)>,
    /// How long that machine may take to say so.
    within: Duration,
    /// When the current step has had its time.
    deadline: Instant,
}

impl HostTerminal<'_> {
    /// Which conversation agy has open now, for a script that takes it to `wanted`, and whether the
    /// person deleted that one, or without it the open one.
    fn opened(&self, wanted: Option<&str>) -> (Open, bool) {
        let Some((machine, probe)) = &self.probe else {
            return (Open::Untold, false);
        };
        let files = &self.screen.service.agent_files;
        files.open(machine, probe, wanted, self.within)
    }
}

impl Terminal for HostTerminal<'_> {
    fn read(&mut self) -> Result<Option<Capture>, Stop> {
        self.screen.read()
    }

    fn press(&mut self, key: &StepKey, capture: &Capture, rows: Range<usize>) -> Typed {
        let age = self.began.elapsed();
        let typed = self.screen.press(key, capture, rows, age);
        // No script types a Ctrl+C, and any other key has agy forget that the next one ends it.
        let exit = match typed {
            Typed::Written => Exit::Far,
            Typed::Uncertain => Exit::Unsure,
            _ => return typed,
        };
        self.screen.note_exit(exit);
        self.deadline = Instant::now() + STEP_TIME;
        typed
    }

    fn inputs(&self) -> usize {
        self.claim.inputs()
    }

    fn quiet(&mut self) -> bool {
        if self.patience.is_none_or(|until| Instant::now() >= until) {
            return false;
        }
        std::thread::sleep(PERSON_PAUSE);
        self.began = Instant::now();
        self.deadline = self.began + STEP_TIME;
        true
    }

    fn open(&mut self, wanted: Option<&str>) -> Open {
        self.opened(wanted).0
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
pub(super) fn gate(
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
    let records = match key {
        StepKey::Key(key) => vec![key.record()],
        StepKey::Times(key, times) => vec![key.record(); usize::from(times.get())],
        StepKey::Paste(text) => vec![SendRecord::Paste {
            content: SendPasteContent::new(text.as_bytes().to_vec()).ok()?,
        }],
    };
    let records = SendRecords::new(records).ok()?;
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
                    SendScreenState::Changed | SendScreenState::InputPending => Typed::Changed,
                    SendScreenState::AlreadyTyped => Typed::Early,
                    SendScreenState::PersonInput | SendScreenState::PersonRecent => Typed::Person,
                    SendScreenState::AgentGone => Typed::Gone,
                },
                SendRejection::HostScreenGateUnsupported => Typed::TooOld,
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
        Err(WorkerRequestError::Declined) => Typed::TooOld,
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

/// Whether `intent` answers what the Agent asks, or acts on a page it shows in its prompt box's
/// place, which may go in while a start's first message waits for that box.
const fn answers(intent: &AgentInterfaceIntent) -> bool {
    matches!(
        intent,
        AgentInterfaceIntent::Trust { .. }
            | AgentInterfaceIntent::Choose { .. }
            | AgentInterfaceIntent::Answer { .. }
            | AgentInterfaceIntent::AnswerMany { .. }
            | AgentInterfaceIntent::WriteIn { .. }
            | AgentInterfaceIntent::Skip { .. }
            | AgentInterfaceIntent::Approve { .. }
            | AgentInterfaceIntent::Deny { .. }
            | AgentInterfaceIntent::OpenRequest { .. }
            | AgentInterfaceIntent::PressKey { .. }
            | AgentInterfaceIntent::OpenTab { .. }
            | AgentInterfaceIntent::FillField { .. }
            | AgentInterfaceIntent::ClosePage {}
    )
}

/// The script's intent for `intent`, or none for one that no script carries out. agy's own command
/// for a side question asks it as one, which goes in beside a running turn too.
fn intent(intent: &AgentInterfaceIntent) -> Option<Intent> {
    Some(match intent.clone() {
        AgentInterfaceIntent::Send { text } => Intent::Send { text },
        AgentInterfaceIntent::SendNow {} => Intent::SendNow,
        AgentInterfaceIntent::TakeBack {} => Intent::TakeBack,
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
        AgentInterfaceIntent::AnswerMany { question, chosen } => Intent::AnswerMany {
            question,
            chosen: (chosen.into_iter())
                .map(|choice| (choice.option, choice.label))
                .collect(),
        },
        AgentInterfaceIntent::WriteIn { question, text } => Intent::WriteIn { question, text },
        AgentInterfaceIntent::Skip { question } => Intent::Skip { question },
        AgentInterfaceIntent::Choose {
            dialog,
            title,
            subject,
            option,
            label,
        } => Intent::Choose {
            kind: match dialog {
                AgentInterfaceDialog::Command => DialogKind::Command,
                AgentInterfaceDialog::FileWrite => DialogKind::FileWrite,
                AgentInterfaceDialog::FileEdit => DialogKind::FileEdit,
                AgentInterfaceDialog::FileAccess => DialogKind::FileAccess,
                AgentInterfaceDialog::Tool => DialogKind::Tool,
                AgentInterfaceDialog::Other => DialogKind::Other,
            },
            title,
            subject,
            number: option,
            label,
        },
        AgentInterfaceIntent::Approve { name, call } => Intent::Approve { name, call },
        AgentInterfaceIntent::Deny { name, call } => Intent::Deny { name, call },
        AgentInterfaceIntent::OpenRequest { name, call } => Intent::OpenRequest { name, call },
        AgentInterfaceIntent::Compact {} => Intent::Compact,
        AgentInterfaceIntent::Mode { mode } => Intent::Mode { mode: mode.into() },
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
        } if name == SIDE_QUESTION_COMMAND => Intent::SideQuestion { question },
        AgentInterfaceIntent::Command { name, arguments } => Intent::Command {
            line: orchbee_workbench_protocol::agent_command_line(&name, arguments.as_deref()),
        },
        AgentInterfaceIntent::Draft { text } => Intent::Draft { text },
        AgentInterfaceIntent::ClearInput {} => Intent::ClearInput,
        AgentInterfaceIntent::ClosePage {} => Intent::ClosePage,
        AgentInterfaceIntent::PressKey { page, key, row } => Intent::PressKey {
            page,
            key,
            row: row.map(|row| (row.text, usize::from(row.above))),
        },
        AgentInterfaceIntent::OpenTab { page, tab } => Intent::OpenTab { page, tab },
        AgentInterfaceIntent::FillField { page, field, text } => Intent::FillField {
            page,
            field: field.map(|field| (field.text, usize::from(field.above))),
            text,
        },
        AgentInterfaceIntent::StopTask { command, above } => Intent::StopTask {
            command,
            above: usize::from(above),
        },
        AgentInterfaceIntent::Review { decisions } => Intent::Review {
            decisions: decisions
                .into_iter()
                .map(|AgentInterfaceDecision { name, approve }| (name, approve))
                .collect(),
        },
        AgentInterfaceIntent::GoBack {
            message,
            whole,
            later,
            same,
        } => Intent::GoBack {
            target: Target {
                text: message,
                whole,
                later: usize::from(later),
                same: usize::from(same),
            },
        },
        AgentInterfaceIntent::CloseSideQuestion {} => Intent::CloseSideQuestion,
        AgentInterfaceIntent::ControlC { .. }
        | AgentInterfaceIntent::DisarmExit {}
        | AgentInterfaceIntent::Reopen { .. } => return None,
    })
}

fn stop(reason: Stop) -> AgentInterfaceStop {
    match reason {
        Stop::UnknownScreen => AgentInterfaceStop::UnknownScreen,
        Stop::StateChanged => AgentInterfaceStop::StateChanged,
        Stop::DraftPresent => AgentInterfaceStop::DraftPresent,
        Stop::Unsupported => AgentInterfaceStop::Unsupported,
        Stop::TerminalTooOld => AgentInterfaceStop::TerminalTooOld,
        Stop::UnknownCommand => AgentInterfaceStop::UnknownCommand,
        Stop::PersonTyped => AgentInterfaceStop::PersonTyped,
        Stop::AgentGone => AgentInterfaceStop::AgentGone,
        Stop::NotDelivered => AgentInterfaceStop::NotDelivered,
        Stop::NoEffect => AgentInterfaceStop::NoEffect,
        Stop::Busy => AgentInterfaceStop::Busy,
        Stop::TurnRunning => AgentInterfaceStop::TurnRunning,
    }
}

fn result(outcome: Outcome) -> AgentInterfaceResult {
    let (status, reason) = match outcome {
        Outcome::Confirmed => (AgentInterfaceStatus::Confirmed, None),
        Outcome::Refused { reason, .. } => (AgentInterfaceStatus::Refused, Some(reason)),
        Outcome::Unknown { reason } => (AgentInterfaceStatus::Unknown, Some(reason)),
    };
    AgentInterfaceResult {
        status,
        reason: reason.map(stop),
    }
}

/// What agy printed for a command, as far as an answer carries it.
fn printed(answer: &str) -> Option<String> {
    let mut text: String = answer
        .chars()
        .filter(|c| matches!(c, '\n' | '\t') || !c.is_control())
        .collect();
    let mut cut = text.len().min(MAXIMUM_AGENT_INTERFACE_ANSWER_BYTES);
    while !text.is_char_boundary(cut) {
        cut -= 1;
    }
    text.truncate(cut);
    (!text.trim().is_empty()).then_some(text)
}

/// What came of one intent. Its texts are the person's: only the answer to them names those, and
/// the Server keeps them nowhere.
struct Acted {
    outcome: Outcome,
    /// The texts taken out of the prompt box.
    displaced: Vec<String>,
    /// What agy printed for a command.
    answer: Option<String>,
}

impl Acted {
    const fn stopped(outcome: Outcome) -> Self {
        Self {
            outcome,
            displaced: Vec::new(),
            answer: None,
        }
    }
}

impl LocalTerminalService {
    /// A Client's typing, paste or send reached `target`: an intent under way there takes no text
    /// it finds in the prompt box for its own any more, and names the stop it causes
    /// `person-typed`. What it did to the Agent's mode may show nowhere.
    pub(super) fn note_interface_input(&self, target: BindingViewerTarget) {
        let terminal = target.terminal_id.as_bytes();
        self.agent_interfaces.surfaces.note_typing(terminal);
        self.note_input_beside(terminal);
    }

    /// Notes for an intent, and for a first message that waits, that a person's input reached
    /// `terminal`.
    fn note_input_beside(&self, terminal: [u8; 16]) {
        if let Some(inputs) = self
            .agent_interfaces
            .running
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .get_mut(&terminal)
        {
            *inputs += 1;
        }
        self.agent_interfaces.first_messages.note_input(terminal);
        self.note_typed(terminal);
    }

    /// Refuses a request that names another Session than this one.
    fn require_session(&self, session: &SessionId) -> Result<(), Failure> {
        match self.workbench_session_matches(session) {
            None => Err(Failure::Unavailable),
            Some(false) => Err(Failure::SessionMismatch),
            Some(true) => Ok(()),
        }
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
        let machine = (coordinator.presentation_machine(presentation_id.as_str()))
            .ok_or(Failure::Unavailable)?;
        let physical = TerminalAgentBinding {
            binding: binding.clone(),
            worker_generation: generation,
            identity,
        };
        let run = coordinator.published_run(&physical);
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
            physical,
            handle,
            machine,
            run,
        })
    }

    /// The Antigravity run at `place` and what its own files say of it, which another machine is waited
    /// for up to `within`.
    fn interface_files(&self, place: &Place, within: Duration) -> Option<(HostAgentRun, RunFiles)> {
        let run = (place.run).filter(|run| run.provider == AgentReportProvider::Antigravity)?;
        let (agent, anchor) = (Agent::Antigravity, run.anchor());
        let files = (self.agent_files).run_within(&place.machine, agent, anchor, within)?;
        Some((run, files))
    }

    fn act_on_agent_interface(
        &self,
        session: &SessionId,
        presentation_id: &TerminalPresentationId,
        expected: &PresentationBinding,
        requested: &AgentInterfaceIntent,
        known_texts: &[String],
    ) -> Result<PanelAgentOutcome, Failure> {
        let unscripted = match requested {
            AgentInterfaceIntent::Reopen {
                provider,
                conversation_id,
            } => Some(self.reopen_agent(
                session,
                presentation_id,
                expected,
                (*provider, conversation_id.as_deref()),
            )?),
            AgentInterfaceIntent::ControlC { again } => {
                let pressed = if *again {
                    Pressed::Again
                } else {
                    Pressed::First
                };
                Some(self.press_control_c(session, presentation_id, expected, pressed)?)
            }
            AgentInterfaceIntent::DisarmExit {} => {
                Some(self.press_control_c(session, presentation_id, expected, Pressed::Other)?)
            }
            _ => None,
        };
        if let Some(result) = unscripted {
            return Ok(PanelAgentOutcome::InterfaceActed {
                presentation_id: presentation_id.clone(),
                binding: expected.clone(),
                result,
                displaced_texts: Vec::new(),
                answer: None,
            });
        }
        let intent = intent(requested).ok_or(Failure::InvalidRequest)?;
        let began = Instant::now();
        let room = Room::Make {
            known: known_texts.to_vec(),
        };
        // A start's first message goes in before anything but an answer to what the Agent asks.
        // Until it does, only the start itself can be stopped.
        self.require_session(session)?;
        let acted = loop {
            if matches!(requested, AgentInterfaceIntent::Stop {})
                && self.stop_first_message(presentation_id, expected)
            {
                break Acted::stopped(Outcome::Confirmed);
            }
            if answers(requested) || !self.first_message_waits(expected) {
                let patience = Some(began + CLAIM_TIME + PATIENCE);
                break self.carry_out(
                    session,
                    presentation_id,
                    expected,
                    (intent, room),
                    began,
                    patience,
                )?;
            }
            if began.elapsed() >= CLAIM_TIME {
                break Acted::stopped(Script::new(intent, room).stopped(Stop::Busy));
            }
            std::thread::sleep(PERSON_PAUSE);
        };
        Ok(PanelAgentOutcome::InterfaceActed {
            presentation_id: presentation_id.clone(),
            binding: expected.clone(),
            result: result(acted.outcome),
            displaced_texts: acted.displaced,
            answer: acted.answer,
        })
    }

    /// Carries out an intent on the Presentation's terminal while it shows `expected`, in the room
    /// it makes. A person's typing there since `began` holds the next key back until they pause,
    /// as long as `patience` lasts, and ends the intent where there is none.
    ///
    /// An agy whose open conversation the person deleted stays in it and takes nothing there any
    /// more, so what is for a conversation begins another one first.
    fn carry_out(
        &self,
        session: &SessionId,
        presentation_id: &TerminalPresentationId,
        expected: &PresentationBinding,
        (intent, room): (Intent, Room),
        began: Instant,
        patience: Option<Instant>,
    ) -> Result<Acted, Failure> {
        self.require_session(session)?;
        let place = self.interface_place(session, presentation_id, expected)?;
        let recognizers = self
            .agent_interfaces
            .recognizers()
            .ok_or(Failure::Unavailable)?;
        // Only a person waits for another machine: who acts for none holds up other terminals.
        let within = patience.map_or(Duration::ZERO, |_| MACHINE_TIME);
        let (agent, files) = self.interface_files(&place, within).unzip();
        let switches_to = match &intent {
            Intent::Mode { mode } => Some(*mode),
            _ => None,
        };
        // A message leaves agy in its mode and at its model, unless it runs a command.
        let message = matches!(&intent, Intent::Send { text } if !text.trim_start().starts_with('/'))
            || intent == Intent::SkipSurvey;
        let mut script = Script::new(intent, room.clone());
        let terminal_id = place.target.target.terminal_id.as_bytes();
        let Some(claim) = self.agent_interfaces.claim(terminal_id, CLAIM_TIME) else {
            return Ok(Acted::stopped(script.stopped(Stop::Busy)));
        };
        // agy shows its mode but not the key that goes on to the next one.
        if switches_to.is_some() && !files.as_ref().is_some_and(|files| files.cycles_modes) {
            return Ok(Acted::stopped(script.stopped(Stop::Unsupported)));
        }
        let probe = || {
            let coordinator = self.coordinator.lock().ok()?;
            coordinator.conversation_probe(presentation_id).ok()
        };
        let mut terminal = HostTerminal {
            screen: AgentScreen {
                service: self,
                target: place.target,
                handle: place.handle,
                agent,
            },
            claim: &claim,
            began,
            patience,
            probe: (script.moves() || script.enters()).then(probe).flatten(),
            within,
            deadline: began,
        };
        if script
            .wanted()
            .is_some_and(|wanted| terminal.opened(Some(wanted)).1)
        {
            return Ok(Acted::stopped(script.stopped(Stop::NoEffect)));
        }
        let version = files.as_ref().map(|files| &files.release);
        // What a person types shows on the screen before the next key is decided, so a script sees
        // only a changed screen.
        let surfaces = &self.agent_interfaces.surfaces;
        let run = |script: &mut Script, terminal: &mut HostTerminal<'_>| {
            terminal.deadline = Instant::now() + STEP_TIME;
            if surfaces.edits_like_vim(terminal_id) {
                script.expect_vim();
            }
            script.expect_mode(surfaces.mode(terminal_id));
            if files.as_ref().is_some_and(|files| files.rebinds_view) {
                script.rebinds_view();
            }
            let outcome = drive(script, recognizers, version, terminal);
            surfaces.note_editing(terminal_id, script.edits_like_vim());
            if claim.inputs() > 0 {
                outcome.after_input()
            } else {
                outcome
            }
        };
        let mut displaced = Vec::new();
        if script.enters() && terminal.opened(None).1 {
            let mut other = Script::new(Intent::NewConversation, room);
            let outcome = run(&mut other, &mut terminal);
            displaced.extend_from_slice(other.displaced());
            if let Outcome::Refused { reason, .. } | Outcome::Unknown { reason } = outcome {
                return Ok(Acted {
                    outcome: script.stopped(reason),
                    displaced,
                    answer: None,
                });
            }
        }
        let outcome = run(&mut script, &mut terminal);
        if outcome == Outcome::Confirmed
            && let Some(wanted) = script.wanted()
            && matches!(terminal.open(Some(wanted)), Open::Beside | Open::Nothing)
            && let Some((_, probe)) = &terminal.probe
            && let Ok(mut coordinator) = self.coordinator.lock()
        {
            // Another agy had it open first, and none of this one's files will tell that it is in it.
            coordinator.lead_conversation(probe.anchor, FoundConversation::shared(wanted));
        }
        let reached = switches_to.filter(|_| outcome == Outcome::Confirmed);
        let untouched = matches!(outcome, Outcome::Refused { typed: 0, .. });
        // The mode key may have gone in where no screen told of it: a switch that stopped on its way
        // pressed it, or a person did.
        if claim.inputs() > 0 || (switches_to.is_some() && !untouched) {
            surfaces.note_mode(terminal_id, reached);
        }
        if !message {
            surfaces.note_key(terminal_id);
        }
        displaced.extend_from_slice(script.displaced());
        Ok(Acted {
            outcome,
            displaced,
            answer: script.answer().and_then(printed),
        })
    }

    /// Carries out the intent `request` names.
    pub(crate) fn execute_agent_interface(&self, request: &PanelAgentRequest) -> PanelAgentResult {
        let outcome = if let PanelAgentAction::InterfaceAct {
            presentation_id,
            expected_binding,
            intent,
            known_texts,
        } = &request.action
        {
            self.act_on_agent_interface(
                &request.session_id,
                presentation_id,
                expected_binding,
                intent,
                known_texts,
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

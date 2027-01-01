//! The Session's periodic sampler owns pending quota resumes. Every attempt
//! needs fresh evidence from the same live Agent and the Host's input gate.
//! Each notice's arming, the end of its delivery and a screen that keeps it
//! from being used are recorded in the diagnostic log, so a resume that never
//! came names why. Clients read what is going to happen from here, and a person
//! can have it otherwise for one limit.
use std::{
    collections::{BTreeMap, BTreeSet},
    sync::{Arc, Mutex},
    time::Instant,
};

use orchbee_agent_observation_protocol::AgentReportProvider;
use orchbee_capability_node_protocol::{
    HostTerminalIdentity, SendKey, SendKeyStroke, SendPasteContent, SendPrecondition, SendProgress,
    SendRecord, SendRecords, SendRejection, SendScreenState, SendStrokeKey, SendUnavailable,
    TerminalSendOutcome, WorkerGeneration,
};
use orchbee_local_runtime::{LocalTime, LogLevel, LogValue, UserSettingsField, log_event};
use orchbee_server::{SessionChangeSignal, SessionChangeSource};
use orchbee_terminal_protocol::TerminalTextFrame;
use orchbee_workbench_protocol::{
    PanelAgentAction, PanelAgentFailure, PanelAgentOutcome, PanelAgentRequest, PanelAgentResult,
    PanelAgentState, PresentationBinding, PresentationQuotaResumeRow, ProtocolVersion,
    QuotaResumeChoice, QuotaResumeView, SessionId, TerminalPresentationId,
};

use super::{
    LocalTerminalService, agent_confirmation::terminal_key, agent_interface::gate as rows_gate,
};
use crate::{
    agent_interface::{Capture, rows as screen_rows},
    agent_screen::Detection,
    session_coordinator::HostAgentRun,
    terminal_coordinator::BindingViewerTarget,
    worker_obcn_carrier::{WorkerOperationResult, WorkerRequestError, WorkerRequestHandle},
};

mod codex;
mod state;
use codex::{Composer, Unread};
use state::{Arming, Attempt, Delivery, End, Gate, Keys, Reason, Run, Screen, Step, unix_now};

const RECORD: &str = "agent-quota-resume";
/// The modifier bit of a [`SendKeyStroke`].
const CONTROL: u8 = 1;

/// What becomes of each Codex that stopped at its usage limit, keyed by its terminal's id.
pub(super) struct QuotaResumes {
    /// An Agent born later has been observed from its start.
    observed_since: Option<u64>,
    /// A leaf lock: no other lock is taken while it is held.
    runs: Mutex<BTreeMap<[u8; 16], Entry>>,
    changes: SessionChangeSource,
}

struct Entry {
    target: BindingViewerTarget,
    run: Run,
    /// What Clients read.
    shown: Option<QuotaResumeView>,
}

/// The settings, read before the runs are locked.
struct Settings {
    enabled: bool,
    prompt: String,
}

impl Default for QuotaResumes {
    fn default() -> Self {
        Self {
            observed_since: unix_now(),
            runs: Mutex::default(),
            changes: SessionChangeSource::default(),
        }
    }
}

impl QuotaResumes {
    pub(super) fn retain(&self, retained: &BTreeSet<[u8; 16]>) {
        if let Ok(mut runs) = self.runs.lock() {
            runs.retain(|terminal, _| retained.contains(terminal));
        }
    }

    /// The entry of `target`, where `agent` runs now if it was seen.
    fn entry<'a>(
        &self,
        runs: &'a mut BTreeMap<[u8; 16], Entry>,
        target: BindingViewerTarget,
        agent: Option<HostAgentRun>,
    ) -> Option<&'a mut Entry> {
        let key = target.terminal_id.as_bytes();
        let Some(agent) = agent else {
            return runs
                .get_mut(&key)
                .filter(|entry| entry.target.identity == target.identity);
        };
        let born = agent
            .created_unix_milliseconds()
            .filter(|born| self.observed_since.is_some_and(|since| *born > since));
        let entry = runs.entry(key).or_insert_with(|| Entry {
            target,
            run: Run::new(agent, born),
            shown: None,
        });
        if entry.target.identity != target.identity {
            // A different Host epoch has a different input record. Only a
            // new observation can establish authority there.
            entry.run = Run::new(agent, None);
        } else if entry.run.agent != agent {
            entry.run = Run::new(agent, born);
        }
        entry.target = target;
        Some(entry)
    }
}

impl Entry {
    /// Whether what Clients read changed.
    fn publish(&mut self, settings: Option<&Settings>) -> bool {
        let shown = settings.zip(unix_now()).and_then(|(settings, now)| {
            let Settings { enabled, prompt } = settings;
            self.run.view(*enabled, prompt, now, Instant::now())
        });
        let changed = self.shown != shown;
        self.shown = shown;
        changed
    }

    fn is_at(&self, physical: Option<(WorkerGeneration, HostTerminalIdentity)>) -> bool {
        physical == Some((self.target.worker.generation, self.target.identity))
    }
}

fn record_notice(arming: Arming) {
    let (outcome, detail) = match arming {
        Arming::Armed(wait) => (
            "armed",
            ("waitSeconds", LogValue::Count(wait.div_ceil(1000))),
        ),
        Arming::NoOrigin => ("unarmed", ("reason", LogValue::Token("no-origin"))),
        Arming::NoDeadline => ("unarmed", ("reason", LogValue::Token("no-deadline"))),
    };
    log_event(
        LogLevel::Info,
        RECORD,
        &[("outcome", LogValue::Token(outcome)), detail],
    );
}

fn record_unread(reason: Unread) {
    let reason = match reason {
        Unread::Composer => "composer",
        Unread::Footer => "footer",
        Unread::Time => "time",
        Unread::TimeZone => "time-zone",
    };
    log_event(
        LogLevel::Warning,
        RECORD,
        &[
            ("outcome", LogValue::Token("unread")),
            ("reason", LogValue::Token(reason)),
        ],
    );
}

fn record_choice(choice: QuotaResumeChoice) {
    let choice = match choice {
        QuotaResumeChoice::Resume => "resume",
        QuotaResumeChoice::Decline => "decline",
        QuotaResumeChoice::Hide => "hide",
    };
    log_event(
        LogLevel::Info,
        RECORD,
        &[
            ("outcome", LogValue::Token("chosen")),
            ("choice", LogValue::Token(choice)),
        ],
    );
}

/// Records how a notice's delivery ended after `attempts` attempts.
fn record_end(end: End, attempts: u32) {
    let (level, outcome, reason) = match end {
        End::Queued => (LogLevel::Info, "queued", None),
        End::Refused(reason) => (LogLevel::Warning, "refused", Some(reason)),
        End::Unknown => (LogLevel::Warning, "unknown", None),
        End::Expired(reason) => (LogLevel::Warning, "expired", reason),
        End::Unsubmitted(reason) => (LogLevel::Warning, "unsubmitted", reason),
    };
    let outcome = ("outcome", LogValue::Token(outcome));
    let attempts = ("attempts", LogValue::Count(u64::from(attempts)));
    match reason.map(reason_token) {
        Some(reason) => log_event(
            level,
            RECORD,
            &[outcome, ("reason", LogValue::Token(reason)), attempts],
        ),
        None => log_event(level, RECORD, &[outcome, attempts]),
    }
}

/// The token a reason is recorded as. A screen refusal keeps the Host's own name for its rule.
const fn reason_token(reason: Reason) -> &'static str {
    match reason {
        Reason::Off => "off",
        Reason::Unavailable => "unavailable",
        Reason::Unsupported => "unsupported",
        Reason::Rejected => "rejected",
        Reason::AgentGone => "screen-agent-gone",
        Reason::ScreenChanged => "screen-changed",
        Reason::InputPending => "screen-input-pending",
        Reason::AlreadyTyped => "screen-already-typed",
        Reason::PersonRecent => "screen-person-recent",
        Reason::PersonInput => "screen-person-input",
        Reason::ScrolledAway => "scrolled-away",
        Reason::PromptRemoved => "prompt-removed",
    }
}

fn screen_evidence(frame: &TerminalTextFrame, detection: Option<Detection>) -> Option<Screen> {
    let detection = detection?;
    if detection.skip || detection.visible_blocker {
        return None;
    }
    let composer = codex::composer(frame);
    match detection.state {
        PanelAgentState::Working
            if detection.visible_working
                && !matches!(composer, Some(Composer::Quota { .. }))
                && codex::active_turn(frame) =>
        {
            Some(Screen::Working)
        }
        PanelAgentState::Idle | PanelAgentState::Done | PanelAgentState::Error
            if !detection.visible_working =>
        {
            match composer? {
                Composer::Clear => Some(Screen::Clear),
                Composer::Quota { retry, input, rows } => {
                    Some(Screen::Quota { retry, input, rows })
                }
                Composer::Away(rows) => Some(Screen::Away(rows)),
                Composer::Unread(reason) => Some(Screen::Unread(reason)),
            }
        }
        _ => None,
    }
}

/// Reads one attempt's answer; `by_rows` says that rows gated it. A transient result can be tried
/// again only with proof that no input queued.
fn delivery(result: Result<WorkerOperationResult, WorkerRequestError>, by_rows: bool) -> Delivery {
    match result {
        Ok(WorkerOperationResult::Send(result)) => match result.outcome() {
            TerminalSendOutcome::Accepted { .. } => Delivery::Queued,
            TerminalSendOutcome::OutcomeUnknown { .. } => Delivery::Unknown,
            TerminalSendOutcome::Rejected {
                reason, progress, ..
            } => match rejection(reason, by_rows) {
                Delivery::Retry(reason) if progress != SendProgress::none() => {
                    Delivery::Refused(reason)
                }
                delivery => delivery,
            },
            TerminalSendOutcome::Unavailable {
                reason: SendUnavailable::HostUnavailable | SendUnavailable::InputBudgetExhausted,
                progress,
                ..
            } if progress == SendProgress::none() => Delivery::Retry(Reason::Unavailable),
            TerminalSendOutcome::Unavailable { .. } => Delivery::Refused(Reason::Rejected),
        },
        Ok(_) | Err(WorkerRequestError::PostDeliveryOutcomeUnknown(_)) => Delivery::Unknown,
        // A Worker that does not read the gate on rows declines the request before any effect.
        Err(WorkerRequestError::Declined) if by_rows => Delivery::TooOld,
        Err(
            WorkerRequestError::Unavailable
            | WorkerRequestError::Backpressure
            | WorkerRequestError::WrongWorker
            | WorkerRequestError::WrongGeneration
            | WorkerRequestError::NotDelivered(_)
            | WorkerRequestError::Declined,
        ) => Delivery::Retry(Reason::Unavailable),
        Err(WorkerRequestError::InvalidRequest(_)) => Delivery::Refused(Reason::Rejected),
    }
}

/// What a rejection that typed nothing says. Under a gate on rows, a person's input counts by its
/// time and the last typed one grows old, so neither refuses for good.
const fn rejection(reason: SendRejection, by_rows: bool) -> Delivery {
    match reason {
        SendRejection::ScreenRefused(state) => match state {
            SendScreenState::AgentGone => Delivery::Retry(Reason::AgentGone),
            SendScreenState::Changed => Delivery::Retry(Reason::ScreenChanged),
            SendScreenState::InputPending => Delivery::Retry(Reason::InputPending),
            SendScreenState::PersonRecent => Delivery::Retry(Reason::PersonRecent),
            SendScreenState::AlreadyTyped if by_rows => Delivery::Retry(Reason::AlreadyTyped),
            SendScreenState::AlreadyTyped => Delivery::Refused(Reason::AlreadyTyped),
            SendScreenState::PersonInput if by_rows => Delivery::Retry(Reason::PersonRecent),
            SendScreenState::PersonInput => Delivery::Refused(Reason::PersonInput),
        },
        SendRejection::WrongWorker
        | SendRejection::StaleWorkerGeneration
        | SendRejection::StaleHostEpoch
        | SendRejection::TerminalUnavailable
        | SendRejection::HostInputBackpressure
        | SendRejection::HostInputUnavailable => Delivery::Retry(Reason::Unavailable),
        SendRejection::HostScreenGateUnsupported if by_rows => Delivery::TooOld,
        SendRejection::HostScreenGateUnsupported => Delivery::Refused(Reason::Unsupported),
        SendRejection::HostRejected
        | SendRejection::HostInputInvalid
        | SendRejection::HostInputLimitExceeded
        | SendRejection::PromptUnconfirmed(_)
        | SendRejection::HostPromptGateUnsupported => Delivery::Refused(Reason::Rejected),
    }
}

impl LocalTerminalService {
    /// None without a prompt to send, as while the file's is not a valid one.
    fn quota_resume_settings(&self) -> Option<Settings> {
        let key = UserSettingsField::QuotaResumePrompt.key()?;
        self.configuration
            .with_settings(|settings| {
                let valid =
                    !settings.file_keys.contains(key) || settings.file_values.contains_key(key);
                valid.then(|| Settings {
                    enabled: settings.values.quota_resume_enabled,
                    prompt: settings.values.quota_resume_prompt.clone(),
                })
            })
            .flatten()
    }

    /// Wakes `signal` when what Clients read here changes.
    pub(crate) fn watch_quota_resumes(&self, signal: &Arc<SessionChangeSignal>) {
        self.quota_resumes.changes.watch(signal);
    }

    /// One sampler turn's observation of `target`: `agent` is the run both process samples around
    /// the `frame` name, and `there` reads the clock of the machine the terminal is on. Types what
    /// a due notice takes before it returns. Only the sampler's thread calls it, so one attempt is
    /// answered before the next is decided.
    pub(in crate::local_terminal_service) fn observe_quota_resume(
        &self,
        handle: &WorkerRequestHandle,
        target: BindingViewerTarget,
        agent: Option<HostAgentRun>,
        frame: Option<&TerminalTextFrame>,
        detection: Option<Detection>,
        there: impl FnOnce() -> Option<LocalTime>,
    ) {
        let seen = agent
            .filter(|agent| agent.provider == AgentReportProvider::Codex)
            .zip(frame)
            .and_then(|(agent, frame)| Some((agent, frame, screen_evidence(frame, detection)?)));
        let settings = self.quota_resume_settings();
        let switch = settings.as_ref().map(|settings| settings.enabled);
        let resumes = &self.quota_resumes;
        let asked = Instant::now();
        let (mut step, mut changed) = {
            let (Ok(mut runs), Some(now)) = (resumes.runs.lock(), unix_now()) else {
                return;
            };
            let run = seen.map(|(agent, ..)| agent);
            let Some(entry) = resumes.entry(&mut runs, target, run) else {
                return;
            };
            let step = seen.map_or(Step::Quiet, |(_, frame, screen)| {
                (entry.run).observe(frame.route, screen, now, asked, there, switch)
            });
            (step, entry.publish(settings.as_ref()))
        };
        if let Step::Send(attempt) = step
            && let Some(((agent, frame, _), settings)) = seen.zip(settings.as_ref())
        {
            let prompt = &settings.prompt;
            let delivery = self.type_at_notice(handle, target, agent, frame, attempt, prompt);
            // A limit that still holds ends the turn this begins within a second, and the new
            // notice is answered only where that turn was seen.
            if delivery == Delivery::Queued
                && matches!(attempt.keys, Keys::Prompt | Keys::Submit)
                && let Ok(mut coordinator) = self.coordinator.lock()
            {
                coordinator.note_agent_message(&target, Instant::now());
            }
            let Ok(mut runs) = resumes.runs.lock() else {
                return;
            };
            let Some(entry) = resumes.entry(&mut runs, target, None) else {
                return;
            };
            step = (entry.run).answered(attempt.keys, delivery, asked, Instant::now());
            changed |= entry.publish(Some(settings));
        }
        match step {
            Step::Quiet | Step::Send(_) => {}
            Step::Notice(arming) => record_notice(arming),
            Step::Unread(reason) => record_unread(reason),
            Step::End(end, attempts) => record_end(end, attempts),
        }
        if changed {
            resumes.changes.notify_agent_confirmations();
        }
    }

    /// Types `attempt` at the notice that `frame` shows, unless it is not wanted any more.
    fn type_at_notice(
        &self,
        handle: &WorkerRequestHandle,
        target: BindingViewerTarget,
        agent: HostAgentRun,
        frame: &TerminalTextFrame,
        attempt: Attempt,
        prompt: &str,
    ) -> Delivery {
        let precondition = match attempt.gate {
            Gate::Frame(gate) => Some(SendPrecondition::Screen(gate)),
            Gate::Rows { rows, age } => screen_rows(frame)
                .and_then(|text| rows_gate(agent, &Capture::new(frame, text), rows.into(), age))
                .map(SendPrecondition::Region),
        };
        let Some((precondition, records)) = precondition.zip(records(attempt.keys, prompt)) else {
            return Delivery::Refused(Reason::Rejected);
        };
        self.send_at_agent_screen(handle, target, Some(agent), precondition, records, || {
            let settings = self.quota_resume_settings();
            let switch = settings
                .filter(|settings| settings.prompt == prompt)
                .map(|settings| settings.enabled);
            self.quota_resumes.runs.lock().is_ok_and(|mut runs| {
                (self.quota_resumes.entry(&mut runs, target, None))
                    .is_some_and(|entry| entry.run.wanted(switch))
            })
        })
        .map_or(Delivery::Retry(Reason::Unavailable), |result| {
            delivery(result, matches!(attempt.gate, Gate::Rows { .. }))
        })
    }

    /// One row per requested Presentation, in request order.
    fn quota_resume_rows(
        &self,
        session: &SessionId,
        presentation_ids: &[TerminalPresentationId],
    ) -> Result<Vec<PresentationQuotaResumeRow>, PanelAgentFailure> {
        let targets = self
            .coordinator
            .lock()
            .map_err(|_| PanelAgentFailure::Unavailable)?
            .presentation_title_targets(session, presentation_ids)?;
        let runs = (self.quota_resumes.runs.lock()).map_err(|_| PanelAgentFailure::Unavailable)?;
        Ok(presentation_ids
            .iter()
            .zip(targets)
            .map(|(presentation_id, target)| {
                let terminal = target.binding.as_ref().and_then(terminal_key);
                let entry = terminal.and_then(|terminal| runs.get(&terminal));
                let resume = entry
                    .filter(|entry| entry.is_at(target.physical))
                    .and_then(|entry| entry.shown.clone());
                PresentationQuotaResumeRow {
                    presentation_id: presentation_id.clone(),
                    binding: target.binding,
                    resume,
                }
            })
            .collect())
    }

    /// Takes a person's word about the limit whose row said `resumes_at`.
    fn choose_quota_resume(
        &self,
        session: &SessionId,
        presentation_id: &TerminalPresentationId,
        expected: &PresentationBinding,
        resumes_at: u64,
        choice: QuotaResumeChoice,
    ) -> Result<PanelAgentOutcome, PanelAgentFailure> {
        let presentation = std::slice::from_ref(presentation_id);
        let target = self
            .coordinator
            .lock()
            .map_err(|_| PanelAgentFailure::Unavailable)?
            .presentation_title_targets(session, presentation)?
            .pop()
            .ok_or(PanelAgentFailure::Unavailable)?;
        let binding = target.binding.as_ref().ok_or(PanelAgentFailure::Unbound)?;
        if binding != expected {
            return Err(PanelAgentFailure::BindingChanged);
        }
        let settings = self.quota_resume_settings();
        {
            let mut runs =
                (self.quota_resumes.runs.lock()).map_err(|_| PanelAgentFailure::Unavailable)?;
            let entry = terminal_key(binding)
                .and_then(|terminal| runs.get_mut(&terminal))
                .filter(|entry| {
                    entry.is_at(target.physical)
                        && (entry.shown.as_ref()).is_some_and(|view| view.resumes_at == resumes_at)
                })
                .ok_or(PanelAgentFailure::NotFound)?;
            entry.run.choose(choice, Instant::now());
            entry.publish(settings.as_ref());
        }
        record_choice(choice);
        self.quota_resumes.changes.notify_agent_confirmations();
        let row = self
            .quota_resume_rows(session, presentation)?
            .pop()
            .filter(|row| row.binding.as_ref() == Some(expected))
            .ok_or(PanelAgentFailure::BindingChanged)?;
        Ok(PanelAgentOutcome::QuotaResumeChosen {
            presentation: Box::new(row),
        })
    }

    pub(super) fn execute_quota_resume(&self, request: &PanelAgentRequest) -> PanelAgentResult {
        let session = &request.session_id;
        let outcome = match (self.workbench_session_matches(session), &request.action) {
            (None, _) => Err(PanelAgentFailure::Unavailable),
            (Some(false), _) => Err(PanelAgentFailure::SessionMismatch),
            (_, PanelAgentAction::QuotaResumes { presentation_ids }) => self
                .quota_resume_rows(session, presentation_ids)
                .map(|presentations| PanelAgentOutcome::QuotaResumes { presentations }),
            (
                _,
                PanelAgentAction::QuotaResumeChoose {
                    presentation_id,
                    expected_binding,
                    resumes_at,
                    choice,
                },
            ) => self.choose_quota_resume(
                session,
                presentation_id,
                expected_binding,
                *resumes_at,
                *choice,
            ),
            _ => Err(PanelAgentFailure::InvalidRequest),
        };
        PanelAgentResult {
            protocol_version: ProtocolVersion,
            request_id: request.request_id.clone(),
            session_id: session.clone(),
            outcome: outcome.unwrap_or_else(|reason| PanelAgentOutcome::Failed { reason }),
        }
    }
}

fn records(keys: Keys, prompt: &str) -> Option<SendRecords> {
    // Codex opens a list at a last word that starts with `@` or `$`, and Enter then picks from the
    // list. A blank ends the word, and Codex drops it from what it sends.
    let paste = || {
        orchbee_workbench_protocol::valid_quota_resume_prompt(prompt)
            .then(|| SendPasteContent::new([prompt.as_bytes(), b" "].concat()).ok())
            .flatten()
            .map(|content| SendRecord::Paste { content })
    };
    let records = match keys {
        // Codex on Windows, also on another machine, consumes Enter as part of a pending paste
        // burst. Right flushes that burst, and at the end of the draft it does nothing else.
        Keys::Prompt => vec![paste()?, key(SendKey::Right)?, key(SendKey::Enter)?],
        Keys::PromptAlone => vec![paste()?],
        Keys::Submit => vec![key(SendKey::Enter)?],
        Keys::GoBack => vec![stroke(SendKey::End, CONTROL)?],
    };
    SendRecords::new(records).ok()
}

fn key(key: SendKey) -> Option<SendRecord> {
    stroke(key, 0)
}

fn stroke(key: SendKey, modifiers: u8) -> Option<SendRecord> {
    Some(SendRecord::Stroke(
        SendKeyStroke::new(SendStrokeKey::Named(key), modifiers).ok()?,
    ))
}

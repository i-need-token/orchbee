//! Pending quota resumes, one for each terminal whose Codex stopped at a usage limit. The Session's
//! periodic sampler hands each observation to them. Every attempt needs fresh evidence from the
//! same live Agent and the Host's input gate. Clients read what stands on each terminal's screen,
//! and a person can call one off or ask for it there. Each notice's arming, a person's choice, the
//! end of its delivery and a screen that keeps it from being used are recorded in the diagnostic
//! log, so a resume that never came names why.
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
    QuotaResumeView, SessionId, TerminalPresentationId,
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
use state::{
    Arming, Attempt, Delivery, End, Gate, Keys, Reason, Run, Saved, Screen, Step, unix_now,
};

const RECORD: &str = "agent-quota-resume";

pub(super) struct QuotaResumes {
    observed_since: Option<u64>,
    /// By the terminal's id. A leaf lock: no other lock is taken while it is held.
    runs: Mutex<BTreeMap<[u8; 16], Entry>>,
    changes: SessionChangeSource,
}

struct Entry {
    target: BindingViewerTarget,
    run: Run,
    /// What the last publication showed, to tell a change from a repeat.
    shown: Option<QuotaResumeView>,
}

impl Entry {
    /// Whether this is the terminal that a Presentation's Worker generation and identity name.
    fn shows(&self, physical: (WorkerGeneration, HostTerminalIdentity)) -> bool {
        physical == (self.target.worker.generation, self.target.identity)
    }

    /// Whether what Clients show changed since the last publication.
    fn publish(&mut self, saved: Option<&Saved>, now: u64) -> bool {
        let view = saved.and_then(|saved| self.run.view(saved, now));
        let changed = self.shown != view;
        self.shown = view;
        changed
    }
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
    /// The entry of `agent` in `target`'s terminal, a new one where another was there.
    fn enter<'a>(
        &self,
        runs: &'a mut BTreeMap<[u8; 16], Entry>,
        target: BindingViewerTarget,
        agent: HostAgentRun,
    ) -> &'a mut Entry {
        let born = agent
            .created_unix_milliseconds()
            .filter(|born| self.observed_since.is_some_and(|since| *born > since));
        let entry = runs
            .entry(target.terminal_id.as_bytes())
            .or_insert_with(|| Entry {
                target,
                run: Run::new(target.identity, agent, born),
                shown: None,
            });
        if entry.run.identity != target.identity {
            // A different Host epoch has a different input record. Only a
            // new observation can establish authority there.
            entry.run.follow(target.identity, agent, None);
        } else if entry.run.agent != agent {
            entry.run.follow(target.identity, agent, born);
        }
        entry.target = target;
        entry
    }

    /// Takes note of a sample of `target`'s terminal, whatever it showed.
    pub(super) fn sampled(&self, target: BindingViewerTarget) {
        if let Ok(mut runs) = self.runs.lock()
            && let Some((entry, now)) = runs.get_mut(&target.terminal_id.as_bytes()).zip(unix_now())
        {
            entry.run.sampled(now);
        }
    }

    /// Drops the terminals that are gone.
    pub(super) fn retain(&self, retained: &BTreeSet<[u8; 16]>) {
        let Ok(mut runs) = self.runs.lock() else {
            return;
        };
        let shown = |runs: &BTreeMap<_, Entry>| runs.values().filter(|e| e.shown.is_some()).count();
        let before = shown(&runs);
        runs.retain(|terminal, _| retained.contains(terminal));
        let changed = shown(&runs) != before;
        drop(runs);
        if changed {
            self.changes.notify_quota_resumes();
        }
    }
}

impl LocalTerminalService {
    /// Wakes `signal` when what the Server shows about a quota resume changes.
    pub(crate) fn watch_quota_resumes(&self, signal: &Arc<SessionChangeSignal>) {
        self.quota_resumes.changes.watch(signal);
    }

    /// A sample saw that Codex is not in `target`'s terminal now. Its notice shows no more, and is
    /// taken up again should the same Codex come back to the front.
    pub(super) fn quota_resume_agent_left(&self, target: BindingViewerTarget) {
        let changed = self.quota_resumes.runs.lock().is_ok_and(|mut runs| {
            (runs.get_mut(&target.terminal_id.as_bytes())).is_some_and(|entry| {
                entry.run.leave();
                entry.shown.take().is_some()
            })
        });
        if changed {
            self.quota_resumes.changes.notify_quota_resumes();
        }
    }

    /// One sampler turn's observation of `agent` in `target`'s terminal. `local_time` is that of
    /// the machine the terminal is on, read only while a notice waits for it.
    pub(super) fn observe_quota_resume(
        &self,
        handle: &WorkerRequestHandle,
        target: BindingViewerTarget,
        agent: HostAgentRun,
        frame: &TerminalTextFrame,
        detection: Option<Detection>,
        local_time: impl FnOnce() -> Option<LocalTime>,
    ) {
        if agent.provider != AgentReportProvider::Codex {
            self.quota_resume_agent_left(target);
            return;
        }
        let Some(now) = unix_now() else {
            return;
        };
        let screen = screen_evidence(frame, detection);
        let resumes = &self.quota_resumes;
        let saved = self.quota_resume_saved();
        let there = {
            let Ok(mut runs) = resumes.runs.lock() else {
                return;
            };
            let entry = resumes.enter(&mut runs, target, agent);
            screen.is_some_and(|screen| entry.run.wants_local_time(screen))
        }
        .then(local_time)
        .flatten();
        let with_entry = |change: &mut dyn FnMut(&mut Entry) -> Step| {
            let mut runs = resumes.runs.lock().ok()?;
            let entry = runs.get_mut(&target.terminal_id.as_bytes())?;
            let step = change(entry);
            Some((step, entry.run.notice(), entry.publish(saved.as_ref(), now)))
        };
        let tick = Instant::now();
        let enabled = saved.as_ref().is_some_and(|saved| saved.enabled);
        let Some((mut step, notice, mut changed)) = with_entry(&mut |entry| {
            (entry.run).observe(frame.route, screen, now, tick, || there, || enabled)
        }) else {
            return;
        };
        if let (Step::Send(attempt), Some(notice)) = (&step, notice) {
            let attempt = *attempt;
            let delivery = self.type_at_notice(handle, target, agent, frame, attempt, notice);
            let answer = Instant::now();
            let Some((answered, _, again)) = with_entry(&mut |entry| {
                (entry.run).answered(attempt.keys, delivery, now, tick, answer)
            }) else {
                return;
            };
            step = answered;
            changed |= again;
        }
        if changed {
            resumes.changes.notify_quota_resumes();
        }
        match step {
            Step::Quiet | Step::Send(_) => {}
            Step::Notice(arming) => record_notice(arming),
            Step::Unread(reason) => record_unread(reason),
            Step::End(end, attempts) => record_end(end, attempts),
        }
    }

    /// Before startup installs configuration, and while the file's prompt is none that can be sent,
    /// nothing is resumed or offered.
    fn quota_resume_saved(&self) -> Option<Saved> {
        let key = UserSettingsField::QuotaResumePrompt
            .key()
            .expect("prompt key");
        self.configuration
            .with_settings(|settings| {
                (!settings.file_keys.contains(key) || settings.file_values.contains_key(key)).then(
                    || Saved {
                        enabled: settings.values.quota_resume_enabled,
                        prompt: settings.values.quota_resume_prompt.clone(),
                    },
                )
            })
            .flatten()
    }

    /// Types `attempt` at the `notice` that `frame` shows.
    fn type_at_notice(
        &self,
        handle: &WorkerRequestHandle,
        target: BindingViewerTarget,
        agent: HostAgentRun,
        frame: &TerminalTextFrame,
        attempt: Attempt,
        notice: u64,
    ) -> Delivery {
        let Some(saved) = self.quota_resume_saved() else {
            return Delivery::Retry(Reason::Off);
        };
        let precondition = match attempt.gate {
            Gate::Frame(gate) => Some(SendPrecondition::Screen(gate)),
            Gate::Rows { rows, age } => screen_rows(frame)
                .and_then(|text| rows_gate(agent, &Capture::new(frame, text), rows.into(), age))
                .map(SendPrecondition::Region),
        };
        let records = records(attempt.keys, &saved.prompt);
        let Some((precondition, records)) = precondition.zip(records) else {
            return Delivery::Refused(Reason::Rejected);
        };
        // A person can have changed the settings, or called this notice off, since it was seen.
        self.send_at_agent_screen(handle, target, Some(agent), precondition, records, || {
            self.quota_resume_saved().is_some_and(|now| {
                now.prompt == saved.prompt
                    && self.quota_resumes.runs.lock().is_ok_and(|runs| {
                        (runs.get(&target.terminal_id.as_bytes()))
                            .is_some_and(|entry| entry.run.admits(notice, now.enabled))
                    })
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
        let saved = self.quota_resume_saved();
        let now = unix_now().ok_or(PanelAgentFailure::Unavailable)?;
        let targets = self
            .coordinator
            .lock()
            .map_err(|_| PanelAgentFailure::Unavailable)?
            .presentation_title_targets(session, presentation_ids)?;
        let runs = self
            .quota_resumes
            .runs
            .lock()
            .map_err(|_| PanelAgentFailure::Unavailable)?;
        Ok(presentation_ids
            .iter()
            .zip(targets)
            .map(|(presentation_id, target)| {
                let resume = (saved.as_ref())
                    .zip(target.binding.as_ref().zip(target.physical))
                    .and_then(|(saved, (binding, physical))| {
                        let entry = runs.get(&terminal_key(binding)?)?;
                        entry
                            .shows(physical)
                            .then(|| entry.run.view(saved, now))
                            .flatten()
                    });
                PresentationQuotaResumeRow {
                    presentation_id: presentation_id.clone(),
                    binding: target.binding,
                    resume,
                }
            })
            .collect())
    }

    /// Applies what a person asked of one notice in one Presentation's terminal, and changes no
    /// setting. A key that was already on its way when they called it off is still typed; the
    /// notice then goes as Codex goes on.
    fn choose_quota_resume(
        &self,
        session: &SessionId,
        presentation_id: &TerminalPresentationId,
        expected: &PresentationBinding,
        notice: u64,
        resume: bool,
    ) -> Result<PanelAgentOutcome, PanelAgentFailure> {
        let presentation = std::slice::from_ref(presentation_id);
        let target = self
            .coordinator
            .lock()
            .map_err(|_| PanelAgentFailure::Unavailable)?
            .presentation_title_targets(session, presentation)?
            .pop()
            .ok_or(PanelAgentFailure::Unavailable)?;
        let binding = target.binding.ok_or(PanelAgentFailure::Unbound)?;
        if binding != *expected {
            return Err(PanelAgentFailure::BindingChanged);
        }
        let key = terminal_key(&binding).ok_or(PanelAgentFailure::Unavailable)?;
        let chosen = self
            .quota_resumes
            .runs
            .lock()
            .map_err(|_| PanelAgentFailure::Unavailable)?
            .get_mut(&key)
            .filter(|entry| {
                target
                    .physical
                    .is_some_and(|physical| entry.shows(physical))
            })
            .is_some_and(|entry| entry.run.choose(notice, resume));
        if !chosen {
            return Err(PanelAgentFailure::NotFound);
        }
        record_choice(resume);
        self.quota_resumes.changes.notify_quota_resumes();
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
        let outcome = match self.workbench_session_matches(session) {
            None => Err(PanelAgentFailure::Unavailable),
            Some(false) => Err(PanelAgentFailure::SessionMismatch),
            Some(true) => {
                if let PanelAgentAction::QuotaResumes { presentation_ids } = &request.action {
                    self.quota_resume_rows(session, presentation_ids)
                        .map(|presentations| PanelAgentOutcome::QuotaResumes { presentations })
                } else if let PanelAgentAction::QuotaResumeChoose {
                    presentation_id,
                    expected_binding,
                    notice,
                    resume,
                } = &request.action
                {
                    self.choose_quota_resume(
                        session,
                        presentation_id,
                        expected_binding,
                        *notice,
                        *resume,
                    )
                } else {
                    Err(PanelAgentFailure::InvalidRequest)
                }
            }
        };
        PanelAgentResult {
            protocol_version: ProtocolVersion,
            request_id: request.request_id.clone(),
            session_id: request.session_id.clone(),
            outcome: outcome.unwrap_or_else(|reason| PanelAgentOutcome::Failed { reason }),
        }
    }
}

/// Records what a person asked of a notice.
fn record_choice(resume: bool) {
    let outcome = if resume { "asked" } else { "called-off" };
    let outcome = ("outcome", LogValue::Token(outcome));
    log_event(LogLevel::Info, RECORD, &[outcome]);
}

fn record_notice(arming: Arming) {
    let (outcome, detail) = match arming {
        Arming::Armed(wait) => (
            "armed",
            ("waitSeconds", LogValue::Count(wait.div_ceil(1000))),
        ),
        Arming::NoOrigin => ("unarmed", ("reason", LogValue::Token("no-origin"))),
        Arming::NoDeadline => ("unarmed", ("reason", LogValue::Token("no-deadline"))),
        Arming::NoTimeZone => ("unarmed", ("reason", LogValue::Token("no-time-zone"))),
        Arming::CalledOff => ("unarmed", ("reason", LogValue::Token("called-off"))),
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
        // Windows Codex consumes Enter as part of a pending paste burst. Right
        // flushes that burst at the end of the draft before the queued Enter.
        Keys::Prompt if cfg!(windows) => {
            vec![paste()?, key(SendKey::Right)?, key(SendKey::Enter)?]
        }
        Keys::Prompt => vec![paste()?, key(SendKey::Enter)?],
        Keys::PromptAlone => vec![paste()?],
        Keys::Enter => vec![key(SendKey::Enter)?],
        Keys::Escape => vec![key(SendKey::Escape)?],
    };
    SendRecords::new(records).ok()
}

fn key(key: SendKey) -> Option<SendRecord> {
    Some(SendRecord::Stroke(
        SendKeyStroke::new(SendStrokeKey::Named(key), 0).ok()?,
    ))
}

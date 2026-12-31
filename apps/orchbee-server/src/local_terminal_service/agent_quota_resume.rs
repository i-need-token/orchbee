//! The Session's periodic sampler owns pending quota resumes. Every attempt
//! needs fresh evidence from the same live Agent and the Host's input gate.
//! Each notice's arming, the end of its delivery and a screen that keeps it
//! from being used are recorded in the diagnostic log, so a resume that never
//! came names why.
use std::{
    collections::{BTreeMap, BTreeSet},
    time::Instant,
};

use orchbee_agent_observation_protocol::AgentReportProvider;
use orchbee_capability_node_protocol::{
    SendKey, SendKeyStroke, SendPasteContent, SendPrecondition, SendProgress, SendRecord,
    SendRecords, SendRejection, SendScreenState, SendStrokeKey, SendUnavailable,
    TerminalSendOutcome,
};
use orchbee_local_runtime::{LocalTime, LogLevel, LogValue, UserSettingsField, log_event};
use orchbee_terminal_protocol::TerminalTextFrame;
use orchbee_workbench_protocol::PanelAgentState;

use super::{LocalTerminalService, agent_interface::gate as rows_gate};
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

pub(super) struct QuotaResumes {
    observed_since: Option<u64>,
    runs: BTreeMap<[u8; 16], Run>,
}

impl Default for QuotaResumes {
    fn default() -> Self {
        Self {
            observed_since: unix_now(),
            runs: BTreeMap::new(),
        }
    }
}

impl QuotaResumes {
    pub(super) fn retain(&mut self, retained: &BTreeSet<[u8; 16]>) {
        self.runs.retain(|terminal, _| retained.contains(terminal));
    }

    /// Takes note of a sample of `target`'s terminal, whatever it showed.
    pub(super) fn sampled(&mut self, target: BindingViewerTarget) {
        if let Some((run, now)) = self
            .runs
            .get_mut(&target.terminal_id.as_bytes())
            .zip(unix_now())
        {
            run.sampled(now);
        }
    }

    /// `local_time` is that of the machine the terminal is on, read only for a first notice.
    #[expect(clippy::too_many_arguments, reason = "the parts of one sample")]
    pub(super) fn observe(
        &mut self,
        service: &LocalTerminalService,
        handle: &WorkerRequestHandle,
        target: BindingViewerTarget,
        agent: HostAgentRun,
        frame: &TerminalTextFrame,
        detection: Option<Detection>,
        local_time: impl FnOnce() -> Option<LocalTime>,
    ) {
        if agent.provider != AgentReportProvider::Codex {
            return;
        }
        let Some(observed) = screen_evidence(frame, detection) else {
            return;
        };
        let Some(now) = unix_now() else {
            return;
        };
        let born = agent
            .created_unix_milliseconds()
            .filter(|born| self.observed_since.is_some_and(|since| *born > since));
        let run = self
            .runs
            .entry(target.terminal_id.as_bytes())
            .or_insert_with(|| Run::new(target.identity, agent, born));
        if run.identity != target.identity {
            // A different Host epoch has a different input record. Only a
            // new observation can establish authority there.
            *run = Run::new(target.identity, agent, None);
        } else if run.agent != agent {
            *run = Run::new(target.identity, agent, born);
        }
        let tick = Instant::now();
        let mut step = run.observe(frame.route, observed, now, tick, local_time, || {
            service.quota_resume_enabled()
        });
        if let Step::Send(attempt) = step {
            let delivery = service.type_at_notice(handle, target, agent, frame, attempt);
            step = run.answered(attempt.keys, delivery, now, tick, Instant::now());
        }
        match step {
            Step::Quiet | Step::Send(_) => {}
            Step::Notice(arming) => record_notice(arming),
            Step::Unread(reason) => record_unread(reason),
            Step::End(end, attempts) => record_end(end, attempts),
        }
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
        Arming::NoTimeZone => ("unarmed", ("reason", LogValue::Token("no-time-zone"))),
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

impl LocalTerminalService {
    fn quota_resume_enabled(&self) -> bool {
        self.configuration
            .with_settings(quota_enabled)
            .unwrap_or(false)
    }

    fn quota_resume_prompt(&self) -> Option<String> {
        self.configuration
            .with_settings(|settings| {
                quota_enabled(settings).then(|| settings.values.quota_resume_prompt.clone())
            })
            .flatten()
    }

    /// Types `attempt` at the notice that `frame` shows.
    fn type_at_notice(
        &self,
        handle: &WorkerRequestHandle,
        target: BindingViewerTarget,
        agent: HostAgentRun,
        frame: &TerminalTextFrame,
        attempt: Attempt,
    ) -> Delivery {
        let Some(prompt) = self.quota_resume_prompt() else {
            return Delivery::Retry(Reason::Off);
        };
        let precondition = match attempt.gate {
            Gate::Frame(gate) => Some(SendPrecondition::Screen(gate)),
            Gate::Rows { rows, age } => screen_rows(frame)
                .and_then(|text| rows_gate(agent, &Capture::new(frame, text), rows.into(), age))
                .map(SendPrecondition::Region),
        };
        let Some((precondition, records)) = precondition.zip(records(attempt.keys, &prompt)) else {
            return Delivery::Refused(Reason::Rejected);
        };
        self.send_at_agent_screen(handle, target, Some(agent), precondition, records, || {
            self.configuration
                .with_settings(|settings| {
                    quota_enabled(settings) && settings.values.quota_resume_prompt == prompt
                })
                .unwrap_or(false)
        })
        .map_or(Delivery::Retry(Reason::Unavailable), |result| {
            delivery(result, matches!(attempt.gate, Gate::Rows { .. }))
        })
    }
}

fn quota_enabled(settings: &orchbee_local_runtime::UserSettings) -> bool {
    let key = UserSettingsField::QuotaResumePrompt
        .key()
        .expect("prompt key");
    settings.values.quota_resume_enabled
        && (!settings.file_keys.contains(key) || settings.file_values.contains_key(key))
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

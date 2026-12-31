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
    SendRecords, SendRejection, SendScreenGate, SendScreenState, SendStrokeKey, SendUnavailable,
    TerminalSendOutcome,
};
use orchbee_local_runtime::{LocalTime, LogLevel, LogValue, UserSettingsField, log_event};
use orchbee_terminal_protocol::TerminalTextFrame;
use orchbee_workbench_protocol::PanelAgentState;

use super::LocalTerminalService;
use crate::{
    agent_screen::Detection,
    session_coordinator::HostAgentRun,
    terminal_coordinator::BindingViewerTarget,
    worker_obcn_carrier::{WorkerOperationResult, WorkerRequestError, WorkerRequestHandle},
};

mod codex;
mod state;
use codex::{Composer, Input, Unread};
use state::{Arming, Run, Screen, Step, unix_now};

const RECORD: &str = "agent-quota-resume";
/// The switch was off, so nothing was sent.
const OFF: &str = "off";
/// The Session, its Worker or the Host could not take the prompt then; nothing was typed.
const UNAVAILABLE: &str = "unavailable";
/// The terminal's Host cannot type a screen-gated key.
const UNSUPPORTED: &str = "unsupported";
/// Any other refusal of the request.
const REJECTED: &str = "rejected";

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
        let step = run.observe(
            frame.route,
            observed,
            now,
            Instant::now(),
            local_time,
            || service.quota_resume_enabled(),
        );
        match step {
            Step::Quiet => {}
            Step::Notice(arming) => record_notice(arming),
            Step::Unread(reason) => record_unread(reason),
            Step::Send(gate, input) => match service
                .resume_quota_prompt(handle, target, agent, gate, input)
            {
                Delivery::Retry(reason) => run.refused(reason),
                Delivery::Queued => record_end(LogLevel::Info, "queued", None, run.finish()),
                Delivery::Refused(reason) => {
                    record_end(LogLevel::Warning, "refused", Some(reason), run.finish());
                }
                Delivery::Unknown => record_end(LogLevel::Warning, "unknown", None, run.finish()),
            },
            Step::Expired(expiry) => record_end(
                LogLevel::Warning,
                "expired",
                if expiry.off {
                    Some(OFF)
                } else {
                    expiry.refused
                },
                expiry.attempts,
            ),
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
fn record_end(level: LogLevel, outcome: &'static str, reason: Option<&'static str>, attempts: u32) {
    let outcome = ("outcome", LogValue::Token(outcome));
    let attempts = ("attempts", LogValue::Count(u64::from(attempts)));
    match reason {
        Some(reason) => log_event(
            level,
            RECORD,
            &[outcome, ("reason", LogValue::Token(reason)), attempts],
        ),
        None => log_event(level, RECORD, &[outcome, attempts]),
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
                Composer::Quota { retry, input } => Some(Screen::Quota { retry, input }),
                Composer::Unread(reason) => Some(Screen::Unread(reason)),
            }
        }
        _ => None,
    }
}

/// A transient result can be tried again only with proof that no input queued.
/// Each refusal carries the token its record names.
#[derive(Debug, Eq, PartialEq)]
enum Delivery {
    Queued,
    Retry(&'static str),
    Refused(&'static str),
    Unknown,
}

fn delivery(result: Result<WorkerOperationResult, WorkerRequestError>) -> Delivery {
    match result {
        Ok(WorkerOperationResult::Send(result)) => match result.outcome() {
            TerminalSendOutcome::Accepted { .. } => Delivery::Queued,
            TerminalSendOutcome::OutcomeUnknown { .. } => Delivery::Unknown,
            TerminalSendOutcome::Rejected {
                reason, progress, ..
            } => match rejection(reason) {
                (true, token) if progress == SendProgress::none() => Delivery::Retry(token),
                (_, token) => Delivery::Refused(token),
            },
            TerminalSendOutcome::Unavailable {
                reason: SendUnavailable::HostUnavailable | SendUnavailable::InputBudgetExhausted,
                progress,
                ..
            } if progress == SendProgress::none() => Delivery::Retry(UNAVAILABLE),
            TerminalSendOutcome::Unavailable { .. } => Delivery::Refused(REJECTED),
        },
        Ok(_) | Err(WorkerRequestError::PostDeliveryOutcomeUnknown(_)) => Delivery::Unknown,
        Err(
            WorkerRequestError::Unavailable
            | WorkerRequestError::Backpressure
            | WorkerRequestError::WrongWorker
            | WorkerRequestError::WrongGeneration
            | WorkerRequestError::NotDelivered(_)
            | WorkerRequestError::Declined,
        ) => Delivery::Retry(UNAVAILABLE),
        Err(WorkerRequestError::InvalidRequest(_)) => Delivery::Refused(REJECTED),
    }
}

/// Whether a rejection that typed nothing may be tried again, and the token it is recorded as.
/// A screen refusal keeps the Host's own name for its rule.
fn rejection(reason: SendRejection) -> (bool, &'static str) {
    match reason {
        SendRejection::ScreenRefused(state) => match state {
            SendScreenState::AgentGone => (true, "screen-agent-gone"),
            SendScreenState::Changed => (true, "screen-changed"),
            SendScreenState::InputPending => (true, "screen-input-pending"),
            SendScreenState::PersonRecent => (true, "screen-person-recent"),
            SendScreenState::AlreadyTyped => (false, "screen-already-typed"),
            SendScreenState::PersonInput => (false, "screen-person-input"),
        },
        SendRejection::WrongWorker
        | SendRejection::StaleWorkerGeneration
        | SendRejection::StaleHostEpoch
        | SendRejection::TerminalUnavailable
        | SendRejection::HostInputBackpressure
        | SendRejection::HostInputUnavailable => (true, UNAVAILABLE),
        SendRejection::HostScreenGateUnsupported => (false, UNSUPPORTED),
        SendRejection::HostRejected
        | SendRejection::HostInputInvalid
        | SendRejection::HostInputLimitExceeded
        | SendRejection::PromptUnconfirmed(_)
        | SendRejection::HostPromptGateUnsupported => (false, REJECTED),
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

    fn resume_quota_prompt(
        &self,
        handle: &WorkerRequestHandle,
        target: BindingViewerTarget,
        agent: HostAgentRun,
        gate: SendScreenGate,
        input: Input,
    ) -> Delivery {
        let Some(prompt) = self.quota_resume_prompt() else {
            return Delivery::Retry(OFF);
        };
        let records = match input {
            Input::Empty => prompt_records(&prompt),
            Input::Draft => draft_records(),
        };
        let Some(records) = records else {
            return Delivery::Refused(REJECTED);
        };
        self.send_at_agent_screen(
            handle,
            target,
            Some(agent),
            SendPrecondition::Screen(gate),
            records,
            || {
                self.configuration
                    .with_settings(|settings| {
                        quota_enabled(settings) && settings.values.quota_resume_prompt == prompt
                    })
                    .unwrap_or(false)
            },
        )
        .map_or(Delivery::Retry(UNAVAILABLE), delivery)
    }
}

fn quota_enabled(settings: &orchbee_local_runtime::UserSettings) -> bool {
    let key = UserSettingsField::QuotaResumePrompt
        .key()
        .expect("prompt key");
    settings.values.quota_resume_enabled
        && (!settings.file_keys.contains(key) || settings.file_values.contains_key(key))
}

fn prompt_records(prompt: &str) -> Option<SendRecords> {
    if !orchbee_workbench_protocol::valid_quota_resume_prompt(prompt) {
        return None;
    }
    let mut records = vec![SendRecord::Paste {
        content: SendPasteContent::new(prompt.as_bytes().to_vec()).ok()?,
    }];
    // Windows Codex consumes Enter as part of a pending paste burst. Right
    // flushes that burst at the end of the draft before the queued Enter.
    if cfg!(windows) {
        records.push(SendRecord::Stroke(
            SendKeyStroke::new(SendStrokeKey::Named(SendKey::Right), 0).ok()?,
        ));
    }
    records.push(enter_record()?);
    SendRecords::new(records).ok()
}

/// A draft is submitted as it stands: a lone Enter, with no prompt typed before it.
fn draft_records() -> Option<SendRecords> {
    SendRecords::new(vec![enter_record()?]).ok()
}

fn enter_record() -> Option<SendRecord> {
    Some(SendRecord::Stroke(
        SendKeyStroke::new(SendStrokeKey::Named(SendKey::Enter), 0).ok()?,
    ))
}

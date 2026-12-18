//! Defines generation-fenced start, poll, and cancellation actions and outcomes for the one
//! Worker-owned Agent probe job, which reports whether each named command is found on the search
//! path a newly started shell would use, or lists the models one Agent offers as a person's new
//! terminal would run it. Requests carry bare command names and the Agent's own `--settings`
//! values only; the Server chooses them and the Worker runs them.

use crate::{OperationId, ProtocolError, WorkerGeneration, WorkerId};

/// Commands one probe may name, and results one completed probe carries.
pub const MAXIMUM_AGENT_PROBE_COMMANDS: usize = 64;
/// Bytes of one command name.
pub const MAXIMUM_AGENT_PROBE_COMMAND_BYTES: usize = 64;
/// `--settings` values one models lookup may carry, and the bytes of one.
pub const MAXIMUM_AGENT_MODELS_SETTINGS: usize = 4;
pub const MAXIMUM_AGENT_MODELS_SETTING_BYTES: usize = 2048;
/// Lines one completed models lookup carries, and the bytes of one.
pub const MAXIMUM_AGENT_MODEL_LINES: usize = 128;
pub const MAXIMUM_AGENT_MODEL_LINE_BYTES: usize = 255;

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum AgentProbeJobAction {
    Start {
        commands: Vec<String>,
    },
    /// Lists the models of the Agent whose command is `command`, run through the shell a new
    /// terminal starts, where the person's own alias or function of that name applies, with each
    /// of `settings` as a `--settings` value before the subcommand.
    StartModels {
        command: String,
        settings: Vec<String>,
    },
    Poll {
        job_id: OperationId,
    },
    Cancel {
        job_id: OperationId,
    },
}

impl AgentProbeJobAction {
    /// One to 64 command names, each one to 64 bytes of visible ASCII without a quote, so a name
    /// never carries whitespace or quoting that could add an argument.
    pub fn start(commands: Vec<String>) -> Result<Self, ProtocolError> {
        if commands.is_empty()
            || commands.len() > MAXIMUM_AGENT_PROBE_COMMANDS
            || !commands.iter().all(|command| valid_command(command))
        {
            return Err(ProtocolError::InvalidPayload);
        }
        Ok(Self::Start { commands })
    }

    /// A command as [`start`](Self::start) admits one, and up to four settings values of 1 to
    /// 2,048 bytes without a control character.
    pub fn start_models(command: String, settings: Vec<String>) -> Result<Self, ProtocolError> {
        if !valid_command(&command)
            || settings.len() > MAXIMUM_AGENT_MODELS_SETTINGS
            || !settings.iter().all(|value| {
                (1..=MAXIMUM_AGENT_MODELS_SETTING_BYTES).contains(&value.len())
                    && !value.chars().any(char::is_control)
            })
        {
            return Err(ProtocolError::InvalidPayload);
        }
        Ok(Self::StartModels { command, settings })
    }

    #[must_use]
    pub fn admits(&self, outcome: &AgentProbeJobOutcome) -> bool {
        match self {
            Self::Start { .. } | Self::StartModels { .. } => {
                matches!(outcome, AgentProbeJobOutcome::Start(_))
            }
            Self::Poll { .. } => matches!(outcome, AgentProbeJobOutcome::Poll(_)),
            Self::Cancel { .. } => matches!(outcome, AgentProbeJobOutcome::Cancel(_)),
        }
    }
}

fn valid_command(command: &str) -> bool {
    (1..=MAXIMUM_AGENT_PROBE_COMMAND_BYTES).contains(&command.len())
        && command
            .bytes()
            .all(|byte| byte.is_ascii_graphic() && byte != b'"' && byte != b'\'')
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AgentProbeJobRequest {
    pub operation_id: OperationId,
    pub worker_id: WorkerId,
    pub worker_generation: WorkerGeneration,
    pub action: AgentProbeJobAction,
}

/// `Busy` is a definite pre-effect refusal: another probe still runs on this Worker.
/// `Unsupported` means this Worker's platform has no probe, so none ever runs there.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum AgentProbeJobStartOutcome {
    Accepted,
    Busy,
    Unsupported,
    SpawnThreadFailed,
    Dead,
    RejectedFencing,
}

/// The answer for one command, in request order.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum AgentProbeResult {
    Found,
    Missing,
    /// The query for this command did not finish with an answer: its deadline passed, the probe
    /// was cancelled, or the lookup itself failed.
    Unavailable,
}

/// `Completed` carries one result per requested command, in request order. `Abandoned` means the
/// job ended without results; `Unknown` names a job the owner no longer retains.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum AgentProbeJobPollOutcome {
    Pending,
    Completed {
        results: Vec<AgentProbeResult>,
    },
    /// What a models lookup's run printed to its standard output, a line each, blank lines left
    /// out. It is empty when the run printed nothing or did not end well.
    Listed {
        lines: Vec<String>,
    },
    Abandoned,
    Unknown,
    RejectedFencing,
}

impl AgentProbeJobPollOutcome {
    pub fn completed(results: Vec<AgentProbeResult>) -> Result<Self, ProtocolError> {
        if results.is_empty() || results.len() > MAXIMUM_AGENT_PROBE_COMMANDS {
            return Err(ProtocolError::InvalidPayload);
        }
        Ok(Self::Completed { results })
    }

    /// At most 128 lines of 1 to 255 bytes without a control character other than a tab, which
    /// agy prints between a model's id and its label.
    pub fn listed(lines: Vec<String>) -> Result<Self, ProtocolError> {
        if lines.len() > MAXIMUM_AGENT_MODEL_LINES
            || !lines.iter().all(|line| {
                (1..=MAXIMUM_AGENT_MODEL_LINE_BYTES).contains(&line.len())
                    && !line.chars().any(|c| c.is_control() && c != '\t')
            })
        {
            return Err(ProtocolError::InvalidPayload);
        }
        Ok(Self::Listed { lines })
    }
}

/// `Registered` records cooperative cancellation; the job's results stay observable through
/// `Poll`, with every query the cancellation stopped answered `Unavailable`.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum AgentProbeJobCancelOutcome {
    Registered,
    AlreadyTerminal,
    Unknown,
    RejectedFencing,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum AgentProbeJobOutcome {
    Start(AgentProbeJobStartOutcome),
    Poll(AgentProbeJobPollOutcome),
    Cancel(AgentProbeJobCancelOutcome),
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AgentProbeJobResult {
    pub operation_id: OperationId,
    pub job_id: OperationId,
    pub outcome: AgentProbeJobOutcome,
}

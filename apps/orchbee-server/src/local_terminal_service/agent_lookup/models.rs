//! agy's models for its start options. The Worker of the machine asked about runs `agy models` through
//! the shell a new terminal starts there, so the person's own `agy` alias or function applies, with
//! the `--settings` values of the configured launch arguments; the Server reads each printed line as
//! an id, a tab and a label. A list is kept a minute for the same machine and settings.
use std::thread;
use std::time::{Duration, Instant};

use orchbee_agent_records::Agent;
use orchbee_capability_node_protocol::{
    AgentProbeJobAction as Action, AgentProbeJobOutcome as Outcome,
    AgentProbeJobPollOutcome as Poll, AgentProbeJobRequest, AgentProbeJobStartOutcome as Start,
    OperationId, WorkerGeneration, WorkerId,
};
use orchbee_workbench_protocol::{
    AgentEffort, AgentLookupModel, AgentModelId, AgentStartSelector, WorkbenchPlacement,
    parse_agent_arguments,
};

use super::{super::LocalTerminalService, READS_WITHIN};
use crate::worker_obcn_carrier::{ExchangeWait, WorkerOperationResult};

/// How long one lookup waits for the Worker, a busy probe included.
const WAIT: Duration = Duration::from_secs(15);
/// The pause between two polls of a running lookup, or two starts of a busy one.
const POLL: Duration = Duration::from_millis(250);
/// The first line the Worker's run prints, before the kind of command the name resolved to.
const MARKER: &str = "orchbee-agent-models ";

/// What agy printed.
#[derive(Clone)]
pub(super) struct Listed {
    /// The name resolved to the person's own alias or function, which may choose a model itself.
    wrapped: bool,
    /// Each printed id and label, in agy's order.
    models: Vec<(String, String)>,
}

impl LocalTerminalService {
    /// agy's models on `machine` in its own order, the default one marked where the Server can tell;
    /// none when the list could not be read, or agy must not be started for one.
    pub(super) fn agy_models(
        &self,
        machine: &WorkbenchPlacement,
        provider: AgentStartSelector,
    ) -> Option<Vec<AgentLookupModel>> {
        let configured = self
            .launch_capture()
            .agent_launch(provider)
            .and_then(|launch| parse_agent_arguments(&launch.arguments).ok())
            .unwrap_or_default();
        let settings = values(&configured, "settings");
        // Of several `--settings` only the last one counts for the run.
        let last = settings.last().map(String::as_str);
        let files = &self.agent_files;
        let (named, lists) = files.model(machine, Agent::Antigravity, last, READS_WITHIN)?;
        if !lists {
            return None;
        }
        let key = (machine.clone(), settings.clone());
        let listed = self.agent_lookups.models.read(key, || {
            self.run_agy_models(machine, provider.agent().executable(), &settings)
        })?;
        // A wrapper of the person's may name its own model, which no file tells.
        let default = if listed.wrapped {
            None
        } else {
            values(&configured, "model").pop().or(named)
        };
        // A model printed twice keeps its first line.
        let mut ids = std::collections::BTreeSet::new();
        let mut models: Vec<AgentLookupModel> = listed
            .models
            .iter()
            .filter_map(|(id, label)| model(id, label))
            .filter(|model| ids.insert(model.id.clone()))
            .take(orchbee_workbench_protocol::MAXIMUM_AGENT_LOOKUP_MODELS)
            .collect();
        if let Some(default) = default
            && let Some(found) = models
                .iter_mut()
                .find(|model| model.id.as_str() == default || model.label == default)
        {
            found.default = true;
        }
        Some(models)
    }

    /// One run on the Worker that serves `machine`.
    fn run_agy_models(
        &self,
        machine: &WorkbenchPlacement,
        command: &str,
        settings: &[String],
    ) -> Option<Listed> {
        let action = Action::start_models(command.to_owned(), settings.to_vec()).ok()?;
        let deadline = Instant::now() + WAIT;
        let started = loop {
            match self.probe_exchange(machine, action.clone(), deadline)? {
                (job, Outcome::Start(Start::Accepted)) => break job,
                // The catalog's own probe holds the one slot for a moment.
                (_, Outcome::Start(Start::Busy)) if Instant::now() + POLL < deadline => {
                    thread::sleep(POLL);
                }
                _ => return None,
            }
        };
        loop {
            thread::sleep(POLL);
            let poll = Action::Poll { job_id: started };
            match self.probe_exchange(machine, poll, deadline) {
                Some((_, Outcome::Poll(Poll::Pending))) if Instant::now() < deadline => {}
                Some((_, Outcome::Poll(Poll::Listed { lines }))) => return listed(&lines),
                Some((_, Outcome::Poll(Poll::Pending))) | None => {
                    let cancel = Action::Cancel { job_id: started };
                    let _ = self.probe_exchange(machine, cancel, deadline + POLL);
                    return None;
                }
                Some(_) => return None,
            }
        }
    }

    /// One exchange of `action` with the Worker that serves `machine`, answered before `deadline`.
    fn probe_exchange(
        &self,
        machine: &WorkbenchPlacement,
        action: Action,
        deadline: Instant,
    ) -> Option<(OperationId, Outcome)> {
        let handle = self.serving_carrier(machine)?;
        let operation_id = operation_id()?;
        let pending = handle
            .admit_agent_probe(AgentProbeJobRequest {
                operation_id,
                worker_id: WorkerId::from_bytes(handle.worker_id().as_bytes()).ok()?,
                worker_generation: WorkerGeneration::new(handle.generation()),
                action,
            })
            .ok()?;
        drop(handle);
        match pending.recv_deadline(deadline) {
            ExchangeWait::Ready(result) => match *result {
                Ok(WorkerOperationResult::AgentProbeJob(result)) => {
                    Some((result.job_id, result.outcome))
                }
                Ok(_) | Err(_) => None,
            },
            ExchangeWait::Lost(_) | ExchangeWait::Elapsed => None,
        }
    }
}

/// The run's printed lines as a list, when its first line is the marker.
fn listed(lines: &[String]) -> Option<Listed> {
    let (first, rest) = lines.split_first()?;
    let kind = first.strip_prefix(MARKER)?;
    let models = rest
        .iter()
        .filter_map(|line| {
            let (id, label) = line.split_once('\t')?;
            Some((id.trim().to_owned(), label.trim().to_owned()))
        })
        .collect();
    Some(Listed {
        wrapped: matches!(kind, "Alias" | "Function" | "Filter"),
        models,
    })
}

/// A model as the contract carries it: the effort is the label's last word in parentheses, such
/// as ` (High)`, or the end of a custom model's id after `:`; the family is the label without it.
fn model(id: &str, label: &str) -> Option<AgentLookupModel> {
    let id = AgentModelId::parse(id)?;
    let bounded = |text: &str| {
        (!text.trim().is_empty()
            && text.len() <= orchbee_workbench_protocol::MAXIMUM_AGENT_MODEL_LABEL_BYTES
            && !text.chars().any(char::is_control))
        .then(|| text.to_owned())
    };
    let label = bounded(label)?;
    let worded = label
        .strip_suffix(')')
        .and_then(|rest| rest.rsplit_once(" ("))
        .and_then(|(family, word)| Some((family, effort(word)?)));
    let suffixed = || {
        label
            .rsplit_once(':')
            .and_then(|(family, word)| Some((family, effort(word)?)))
    };
    let (family, effort) = worded
        .or_else(suffixed)
        .map_or((label.as_str(), None), |(family, effort)| {
            (family, Some(effort))
        });
    Some(AgentLookupModel {
        family: bounded(family)?,
        effort,
        default: false,
        id,
        label,
    })
}

fn effort(word: &str) -> Option<AgentEffort> {
    Some(match word.to_ascii_lowercase().as_str() {
        "none" => AgentEffort::None,
        "minimal" => AgentEffort::Minimal,
        "low" => AgentEffort::Low,
        "medium" => AgentEffort::Medium,
        "high" => AgentEffort::High,
        "xhigh" => AgentEffort::Xhigh,
        "max" => AgentEffort::Max,
        _ => return None,
    })
}

/// The values the option `name` takes in `arguments`, spelled with one or two dashes, before or
/// after `=`; nothing after `--` is an option.
fn values(arguments: &[String], name: &str) -> Vec<String> {
    let mut found = Vec::new();
    let mut arguments = arguments.iter().take_while(|argument| *argument != "--");
    while let Some(argument) = arguments.next() {
        let Some(option) = argument
            .strip_prefix("--")
            .or_else(|| argument.strip_prefix('-'))
        else {
            continue;
        };
        match option.split_once('=') {
            Some((option, value)) if option == name => found.push(value.to_owned()),
            None if option == name => found.extend(arguments.next().cloned()),
            _ => {}
        }
    }
    found
}

/// A fresh random operation identity.
fn operation_id() -> Option<OperationId> {
    let mut bytes = [0; 16];
    getrandom::fill(&mut bytes).ok()?;
    OperationId::from_bytes(bytes).ok()
}

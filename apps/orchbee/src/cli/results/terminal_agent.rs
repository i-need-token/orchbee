//! Physical Agent terminal result documents: exact semantic reads, matched waits, and one
//! Client's attention view corroborated against the physical report owner.

use orchbee_agent_observation_protocol::AgentSafeInteger;
use orchbee_workbench_protocol::{
    ClientViewObservation, TerminalAgentChange, TerminalAgentObservation, WorkbenchClientId,
    WorkbenchPlacement, WorkbenchRequestId, WorkbenchRevision,
};
use serde_json::{Value, json};

use crate::cli_outcome::{LastAnswer, WaitedAgent};
use crate::invocation::AgentWaitCondition;

/// One exact semantic read of a physical Agent terminal at the report revision it came from.
#[derive(Debug)]
pub(crate) struct TerminalAgentRead {
    pub source: Value,
    pub report_revision: WorkbenchRevision,
    pub observation: Box<TerminalAgentObservation>,
}
impl TerminalAgentRead {
    pub(in crate::cli) fn document(&self) -> Value {
        json!({"source":self.source,"observation":self.observation})
    }
}

/// What an Agent answered last as a document holds it, null where the wait has no answer.
pub(in crate::cli) fn answer_document(answer: Option<&LastAnswer>) -> Value {
    answer.map_or(
        Value::Null,
        |answer| json!({"text": answer.text, "omittedBytes": answer.omitted_bytes}),
    )
}

/// A physical match retains the latest read separately from a transient matched change.
#[derive(Debug)]
pub(crate) struct Matched {
    pub(in crate::cli) client_view: Option<ClientAttention>,
    /// The Agent as a text shows it, resolved from the snapshot of the
    /// matching read; absent when that read came from a caller without one.
    /// JSON takes only its answer from here and keeps the binding.
    pub(in crate::cli) shown: Option<Shown>,
    pub(in crate::cli) read: TerminalAgentRead,
    pub(in crate::cli) conditions: Vec<AgentWaitCondition>,
    pub(in crate::cli) change: Option<TerminalAgentChange>,
    pub(in crate::cli) until: Vec<AgentWaitCondition>,
    pub(in crate::cli) after_revision: Option<AgentSafeInteger>,
    pub(in crate::cli) timeout_ms: Option<u32>,
    pub(in crate::cli) observations: u64,
    pub(in crate::cli) elapsed_ms: u64,
}
/// The Agent a wait followed and the terminal it runs in.
#[derive(Clone, Debug)]
pub(crate) struct Shown {
    pub(in crate::cli) agent: WaitedAgent,
    pub(in crate::cli) terminal: String,
    pub(in crate::cli) machine: WorkbenchPlacement,
}
impl Matched {
    pub(in crate::cli) fn document(&self) -> Value {
        let wait = json!({"until":self.until.iter().map(|c| c.as_str()).collect::<Vec<_>>(),
            "afterRevision":self.after_revision,"timeoutMs":self.timeout_ms,"observations":self.observations,"elapsedMs":self.elapsed_ms});
        let mut result = json!({"kind":"terminal-matched","target":{"kind":"terminal","binding":self.read.observation.binding},
            "semantic":self.read.document(),"matchedConditions":self.conditions.iter().map(|c| c.as_str()).collect::<Vec<_>>(),
            "matchedChange":self.change,"wait":wait});
        result["clientView"] = self
            .client_view
            .as_ref()
            .map_or(Value::Null, |view| view.document());
        result
    }

    /// The match as `agent wait` gives it, with what its Agent answered last.
    pub(in crate::cli) fn waited_document(&self) -> Value {
        let mut result = self.document();
        let answer = self
            .shown
            .as_ref()
            .and_then(|shown| shown.agent.answer.as_ref());
        result["answer"] = answer_document(answer);
        result
    }
}

/// One selected Client's view of an Agent terminal, corroborated against the physical report.
#[derive(Clone, Debug)]
pub(crate) struct ClientAttention {
    pub(in crate::cli) client_id: WorkbenchClientId,
    pub(in crate::cli) operation_id: WorkbenchRequestId,
    pub(in crate::cli) view: ClientViewObservation,
    pub(in crate::cli) report_revision: WorkbenchRevision,
    pub(in crate::cli) sequence: Option<WorkbenchRevision>,
    pub(in crate::cli) seen: Option<bool>,
    pub(in crate::cli) status: Option<&'static str>,
    pub(in crate::cli) outer_focused: Option<bool>,
}
impl ClientAttention {
    pub(in crate::cli) fn document(&self) -> Value {
        json!({"clientId":self.client_id,"operationId":self.operation_id,"view":self.view,
            "reportRevision":self.report_revision,"sequence":self.sequence,"seen":self.seen,
            "status":self.status,"outerFocused":self.outer_focused})
    }
}

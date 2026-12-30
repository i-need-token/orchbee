//! Resolves a Workbench Agent start request into the first command of a new shell or the command a
//! typed start types into a running one, names the start a settled creation leaves for the Server
//! to deliver, publishes a start's failure fact or returns a draft's start to its draft, and
//! records the Session's Agent starts in its catalog's Recent list. Whether and when anything is
//! typed belongs to the start delivery.
use super::{LaunchCapture, SessionCoordinator};
use crate::agent_catalog::AgentCatalog;
use orchbee_capability_node_protocol::{
    AgentStartCommand, CapabilityNodeMessage, ProtocolError, WorkerId,
};
use orchbee_server::{AgentResumeProvider, RetainedAgentSession};
use orchbee_workbench_protocol::{
    AgentChoices, AgentDraft, AgentMessage, AgentStartFailureReason, AgentStartSelector,
    PresentationBinding, TerminalPresentationId, WorkbenchPlacement,
};
use std::time::{SystemTime, UNIX_EPOCH};

/// The largest Unix millisecond time the Workbench protocol carries.
const MAXIMUM_UNIX_MILLISECONDS: u64 = 9_007_199_254_740_991;

/// The Agent start of a creation whose terminal started: the Presentation and the binding the
/// creation committed, the provider it named, the command its new shell received, and the person's
/// first message for the Agent until the start delivery takes it. A typed start in a running
/// terminal is named the same way, by the Presentation and binding its request named and the
/// command its line carries, with no message and no draft.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct AgentStartLaunch {
    pub(crate) presentation: TerminalPresentationId,
    pub(crate) binding: PresentationBinding,
    pub(crate) provider: AgentStartSelector,
    pub(crate) command: AgentStartCommand,
    pub(crate) message: Option<AgentMessage>,
    /// The draft the start began from, which a start of one goes back to when its Agent does not
    /// start.
    pub(crate) draft: Option<Box<AgentDraft>>,
}

impl AgentStartLaunch {
    /// The earlier conversation of the Agent's that its line opens, where the draft it began from
    /// names one.
    pub(crate) fn conversation(&self) -> Option<RetainedAgentSession> {
        let choices = self.draft.as_ref()?.choices.as_ref()?;
        RetainedAgentSession::new(
            AgentResumeProvider::from_provider_id(self.provider.agent().id())?,
            choices.conversation_id.as_deref()?,
        )
    }

    /// The conversation its command opens, new or earlier, where the arguments name one: once an
    /// Agent writes its title over them, nothing else names it.
    pub(crate) fn opens(&self) -> Option<RetainedAgentSession> {
        super::agent_resume::opened_by(self.provider.agent().id(), self.command.arguments())
    }
}

/// The start `selector` named, as the launch `command` attached it; nothing when the creation
/// named none or its launch carries no start.
pub(super) fn launch_of(
    selector: Option<AgentStartSelector>,
    message: Option<AgentMessage>,
    command: &CapabilityNodeMessage,
    presentation: &TerminalPresentationId,
    binding: &PresentationBinding,
    draft: Option<Box<AgentDraft>>,
) -> Option<AgentStartLaunch> {
    let CapabilityNodeMessage::AuthorizedTerminalLaunch(launch) = command else {
        return None;
    };
    Some(AgentStartLaunch {
        presentation: presentation.clone(),
        binding: binding.clone(),
        provider: selector?,
        command: launch.agent_start()?.clone(),
        message,
        draft,
    })
}

impl SessionCoordinator {
    /// The machine the draft of an Agent's start that `presentation` holds begins on; none where it
    /// holds no draft.
    pub(crate) fn agent_draft_machine(
        &self,
        presentation: &TerminalPresentationId,
    ) -> Option<WorkbenchPlacement> {
        self.workbench
            .as_ref()?
            .snapshot()
            .terminal_contexts
            .iter()
            .flat_map(|context| &context.tabs)
            .flat_map(|tab| tab.root.panels())
            .flat_map(|panel| panel.presentations())
            .find(|held| &held.presentation_id == presentation)?
            .agent_draft
            .as_ref()
            .map(|draft| draft.machine.clone())
    }

    /// Returns the start of a draft whose Agent did not start to `draft`: the Presentation
    /// `presentation`, still bound as `binding`, holds the draft again in one Workbench revision,
    /// and the terminal it started either stops through its Worker or no longer needs to. Returns
    /// whether it did, and whether a stop was recorded for the maintenance turn to carry out; a
    /// terminal that an open Close ends, or whose stop cannot be recorded, keeps everything as it
    /// is.
    pub(crate) fn return_to_agent_draft(
        &mut self,
        presentation: &TerminalPresentationId,
        binding: &PresentationBinding,
        draft: AgentDraft,
    ) -> Option<bool> {
        if self.binding_has_close(binding) {
            return None;
        }
        let (terminal, worker) = super::terminal_retirement::physical_ids(binding)?;
        let ended = self.terminals.is_definitively_uncreated(terminal, worker)
            || self.terminals.terminal_gone(terminal, worker);
        if !ended && !self.terminals.stop_recordable(terminal, worker) {
            return None;
        }
        if !self
            .workbench
            .as_mut()?
            .return_to_agent_draft(presentation, binding, draft)
        {
            return None;
        }
        // No committed Presentation shows the terminal any more.
        if ended {
            let _retired = self.terminals.retire_gone(terminal, worker)
                || self.terminals.retire_closed(terminal, worker, None);
            Some(false)
        } else {
            Some(self.terminals.record_stop(terminal, worker))
        }
    }

    /// Publishes, in one Workbench revision on the launch's Presentation while it is still bound as
    /// the creation committed it, that its Agent start did not happen for `reason`, stamped now.
    /// Returns whether a fact was published.
    pub(crate) fn publish_agent_start_failure(
        &mut self,
        launch: &AgentStartLaunch,
        reason: AgentStartFailureReason,
    ) -> bool {
        let (Some(workbench), Some(at)) = (self.workbench.as_mut(), unix_milliseconds()) else {
            return false;
        };
        workbench.record_agent_start_failure(
            &launch.presentation,
            &launch.binding,
            launch.provider,
            reason,
            at,
        )
    }

    /// Publishes the same fact for a typed start in a running terminal, on the Presentation still
    /// bound as its request named it. A new conversation there is not that start's and stays.
    /// Returns whether a fact was published.
    pub(crate) fn publish_typed_start_failure(
        &mut self,
        launch: &AgentStartLaunch,
        reason: AgentStartFailureReason,
    ) -> bool {
        let (Some(workbench), Some(at)) = (self.workbench.as_mut(), unix_milliseconds()) else {
            return false;
        };
        workbench.record_typed_start_failure(
            &launch.presentation,
            &launch.binding,
            launch.provider,
            reason,
            at,
        )
    }

    /// The command a typed start of `selector` types into a terminal of `worker` that already
    /// runs: the one a creation gives a new shell there, with the person's launch settings as
    /// `capture` read them. An error when those settings hold arguments that cannot be read.
    pub(crate) fn typed_agent_start_command(
        &self,
        selector: &AgentStartSelector,
        capture: &LaunchCapture,
        worker: WorkerId,
    ) -> Result<AgentStartCommand, ProtocolError> {
        agent_start_command(
            selector,
            None,
            capture,
            self.agent_catalog.as_deref(),
            worker,
        )
    }
}

/// Now in Unix milliseconds, when the clock reads within the range the Workbench protocol carries.
pub(super) fn unix_milliseconds() -> Option<u64> {
    let elapsed = SystemTime::now().duration_since(UNIX_EPOCH).ok()?;
    u64::try_from(elapsed.as_millis())
        .ok()
        .filter(|milliseconds| (1..=MAXIMUM_UNIX_MILLISECONDS).contains(milliseconds))
}

/// The command for `selector` on `worker`, as `catalog` names it, with a fresh conversation id for a
/// provider that takes one at launch, so a later resume can name the conversation. Entropy failure starts without an
/// id rather than with a predictable one. The person's `choices` for this run override the
/// configured arguments they replace.
pub(super) fn agent_start_command(
    selector: &AgentStartSelector,
    choices: Option<&AgentChoices>,
    capture: &LaunchCapture,
    catalog: Option<&AgentCatalog>,
    worker: WorkerId,
) -> Result<AgentStartCommand, ProtocolError> {
    let agent = selector.agent();
    let mut extra = capture
        .agent_launch(*selector)
        .map(|settings| settings.extra_arguments(*selector))
        .transpose()
        .map_err(|_| ProtocolError::InvalidPayload)?
        .unwrap_or_default();
    if let Some(choices) = choices {
        extra = selector.with_choices(extra, choices);
    }
    let session = agent
        .session_option()
        .filter(|_| !agent.chooses_session(&extra))
        .and_then(|_| conversation_id());
    let mut arguments = agent.start_arguments(session.as_deref());
    arguments.extend(extra);
    let program = catalog.map_or(agent.executable(), |catalog| catalog.program(agent, worker));
    AgentStartCommand::new(program.to_owned(), arguments)
}

impl SessionCoordinator {
    /// Moves `agent` to the front of Recent: a creation starting it was accepted. A Session without
    /// a catalog records nothing.
    pub(super) fn record_agent_start(&self, agent: AgentStartSelector) {
        if let Some(catalog) = &self.agent_catalog {
            catalog.started(agent);
        }
    }

    /// A run of `agent` was first published, typed by hand or not: it moves to the front of Recent
    /// and its catalog row reads found, since the run proves its command starts.
    pub(super) fn record_agent_run(&self, agent: AgentStartSelector) {
        if let Some(catalog) = &self.agent_catalog {
            catalog.started(agent);
            catalog.mark_found(agent.agent());
        }
    }
}

/// A random version-4 UUID in lowercase hyphenated form.
fn conversation_id() -> Option<String> {
    let mut bytes = [0_u8; 16];
    getrandom::fill(&mut bytes).ok()?;
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    let hex = format!("{:032x}", u128::from_be_bytes(bytes));
    Some(format!(
        "{}-{}-{}-{}-{}",
        &hex[..8],
        &hex[8..12],
        &hex[12..16],
        &hex[16..20],
        &hex[20..]
    ))
}

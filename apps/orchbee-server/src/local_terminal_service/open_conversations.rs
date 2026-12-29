//! Where the conversations of Agents are open now, for a Client that lists them or shows one two runs
//! have open: in the terminals of this Session, as their runs' own files and what the Session found
//! of them tell, else elsewhere on their machine, as the locks tell that Antigravity holds. A
//! conversation is its machine's, so only the terminals there count. Read for each question and kept
//! by nothing.

use super::LocalTerminalService;
use crate::session_coordinator::{
    ConversationAgent, ConversationHolder, antigravity_open, antigravity_taken, conversation_name,
};
use orchbee_workbench_protocol::{
    AgentConversationName, AgentConversationPlace, AgentConversationProvider,
    TerminalPresentationId, WorkbenchPlacement,
};

/// The conversations the Agents in the Session's terminals on one machine have open or come back to,
/// those that opened theirs first before those that share one.
pub(super) struct OpenConversations(Vec<(TerminalPresentationId, AgentConversationName)>);

impl OpenConversations {
    /// The terminal `conversation` is open in, but for the terminal of `besides`.
    pub(super) fn terminal_of(
        &self,
        conversation: &AgentConversationName,
        besides: Option<&TerminalPresentationId>,
    ) -> Option<TerminalPresentationId> {
        (self.0.iter())
            .find(|(presentation, open)| open == conversation && Some(presentation) != besides)
            .map(|(presentation, _)| presentation.clone())
    }

    /// Where `conversation` is open on this computer.
    pub(super) fn place(
        &self,
        conversation: &AgentConversationName,
    ) -> Option<AgentConversationPlace> {
        if let Some(presentation_id) = self.terminal_of(conversation, None) {
            return Some(AgentConversationPlace::Presentation { presentation_id });
        }
        (conversation.provider == AgentConversationProvider::Antigravity
            && antigravity_taken(&conversation.conversation_id, &[]))
        .then_some(AgentConversationPlace::Outside {})
    }
}

impl LocalTerminalService {
    /// Reads which conversations are open in the Session's terminals on `machine`: its lock is held
    /// only to name the Agents' runs, whose files are read outside it. On another machine what was
    /// found of a run tells, which each look at its conversation keeps up to date.
    pub(super) fn open_conversations(&self, machine: &WorkbenchPlacement) -> OpenConversations {
        let resuming = self.agent_resume.waits();
        let holders = (self.coordinator.lock().ok())
            .and_then(|coordinator| coordinator.conversation_agents(resuming))
            .unwrap_or_default();
        let here = *machine == WorkbenchPlacement::Local;
        let mut open: Vec<_> = holders
            .into_iter()
            .filter(|holder| holder.machine == *machine)
            .filter_map(|holder| {
                let ConversationHolder {
                    presentation,
                    agent,
                    ..
                } = holder;
                let (conversation, shared) = match agent {
                    ConversationAgent::Runs(probe) => {
                        // Of the other Agents only what was found of them tells.
                        let found = if here {
                            antigravity_open(&probe).unwrap_or(probe.found)
                        } else {
                            probe.found
                        };
                        match (found, probe.returns) {
                            (Some(found), _) => (found.conversation, found.shared),
                            (None, Some(back)) => (back, false),
                            (None, None) => return None,
                        }
                    }
                    ConversationAgent::Returns(back) => (conversation_name(&back)?, false),
                    ConversationAgent::Left | ConversationAgent::Unsettled => return None,
                };
                Some((shared, presentation, conversation))
            })
            .collect();
        open.sort_by_key(|(shared, ..)| *shared);
        OpenConversations(
            open.into_iter()
                .map(|(_, presentation, conversation)| (presentation, conversation))
                .collect(),
        )
    }
}

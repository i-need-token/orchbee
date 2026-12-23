//! Where the conversations of Agents are open now, for a Client that lists them or shows one two runs
//! have open: in the terminals of this Session, as their runs' own files and what the Session found
//! of them tell, else elsewhere on this machine, as the locks tell that Antigravity holds. Read for
//! each question and kept by nothing.

use super::LocalTerminalService;
use crate::session_coordinator::{
    ConversationAgent, antigravity_open, antigravity_taken, conversation_name,
};
use orchbee_workbench_protocol::{
    AgentConversationName, AgentConversationPlace, AgentConversationProvider,
    TerminalPresentationId,
};

/// The conversations the Agents in the Session's terminals have open or come back to, those that
/// opened theirs first before those that share one.
pub(super) struct OpenConversations(Vec<(TerminalPresentationId, AgentConversationName)>);

impl OpenConversations {
    /// Where `conversation` is open, but for the terminal of `besides`.
    pub(super) fn place(
        &self,
        conversation: &AgentConversationName,
        besides: Option<&TerminalPresentationId>,
    ) -> Option<AgentConversationPlace> {
        let here = (self.0.iter())
            .find(|(presentation, open)| open == conversation && Some(presentation) != besides);
        if let Some((presentation, _)) = here {
            return Some(AgentConversationPlace::Presentation {
                presentation_id: presentation.clone(),
            });
        }
        (conversation.provider == AgentConversationProvider::Antigravity
            && antigravity_taken(&conversation.conversation_id, &[]))
        .then_some(AgentConversationPlace::Outside {})
    }
}

impl LocalTerminalService {
    /// Reads which conversations are open in the Session's terminals: its lock is held only to name
    /// the Agents' runs, whose files are read outside it.
    pub(super) fn open_conversations(&self) -> OpenConversations {
        let resuming = self.agent_resume.waits();
        let agents = (self.coordinator.lock().ok())
            .and_then(|coordinator| coordinator.conversation_agents(resuming))
            .unwrap_or_default();
        let mut open: Vec<_> = agents
            .into_iter()
            .filter_map(|(presentation, _, agent)| {
                let (conversation, shared) = match agent {
                    ConversationAgent::Runs(probe) => {
                        // Of the other Agents only what was found of them tells.
                        let found = antigravity_open(&probe).unwrap_or(probe.found);
                        match (found, probe.returns) {
                            (Some(found), _) => (found.conversation, found.shared),
                            (None, Some(back)) => (conversation_name(&back)?, false),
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

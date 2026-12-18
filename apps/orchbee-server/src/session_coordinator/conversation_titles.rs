//! Names each Presentation by the title of the conversation the Agent in its terminal holds, as
//! the process observer's title reads find it: one Workbench revision per change.

use super::SessionCoordinator;
use orchbee_workbench_protocol::{
    PresentationBinding, PresentationConversationTitle, TerminalPresentationId,
};

impl SessionCoordinator {
    /// Names the Presentation still bound as `binding` by `title`, or by none. Returns whether the
    /// Workbench changed.
    pub(crate) fn name_agent_conversation(
        &mut self,
        presentation: &TerminalPresentationId,
        binding: &PresentationBinding,
        title: Option<PresentationConversationTitle>,
    ) -> bool {
        self.workbench.as_mut().is_some_and(|workbench| {
            workbench.name_agent_conversation(presentation, binding, title)
        })
    }

    /// Each Presentation that the title of its Agent's conversation names, with its binding.
    pub(crate) fn agent_conversation_titles(
        &self,
    ) -> Vec<(TerminalPresentationId, PresentationBinding)> {
        self.workbench
            .as_ref()
            .map(orchbee_server::WorkbenchAuthority::agent_conversation_titles)
            .unwrap_or_default()
    }
}

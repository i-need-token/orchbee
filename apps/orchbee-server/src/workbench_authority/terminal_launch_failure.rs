//! Publishes a known terminal launch failure, or another one-shot Server fact, on the Presentation
//! still bound to that terminal, names the conversation its Agent holds there and ends that name
//! once the Agent left, and returns a draft's start that did not happen to its draft.
use super::WorkbenchAuthority;
use orchbee_workbench_protocol::{
    AgentDraft, AgentStartFailureReason, AgentStartSelector, PanelNode, Presentation,
    PresentationAgentStartFailure, PresentationBinding, PresentationConversationTitle,
    PresentationLaunchFailure, TerminalPresentationId, WorkbenchRevision,
};

impl WorkbenchAuthority {
    /// Advances the projection with one failure fact after the creating request has settled. The
    /// caller holds the Session gate across both steps, so no reader observes the settled failure
    /// without it. A rebinding, removal or exhausted projection budget leaves the request receipt
    /// as the only failure fact; nothing here retries or repeats a launch.
    pub fn record_terminal_launch_failure(
        &mut self,
        presentation_id: &TerminalPresentationId,
        binding: &PresentationBinding,
        failure: PresentationLaunchFailure,
    ) -> bool {
        self.commit_presentation_fact(presentation_id, binding, |presentation| {
            if presentation.launch_failure.is_some() {
                return false;
            }
            presentation.launch_failure = Some(Box::new(failure));
            presentation.new_conversation = None;
            presentation.conversation_title = None;
            true
        })
    }

    /// Publishes, in exactly one revision on the Presentation still bound as `binding`, that the
    /// Agent start its creation carried did not happen for `reason`, found at `at` Unix
    /// milliseconds, which ends a draft's new conversation there. Returns whether a fact was
    /// published; nothing later clears it except a rebinding, a removal or the end of this Server
    /// lifetime.
    pub fn record_agent_start_failure(
        &mut self,
        presentation_id: &TerminalPresentationId,
        binding: &PresentationBinding,
        provider_id: AgentStartSelector,
        reason: AgentStartFailureReason,
        at: u64,
    ) -> bool {
        let fact = PresentationAgentStartFailure {
            at,
            provider_id,
            reason,
        };
        self.commit_presentation_fact(presentation_id, binding, |presentation| {
            presentation.agent_start_failure = Some(Box::new(fact));
            presentation.new_conversation = None;
            true
        })
    }

    /// Publishes, in exactly one revision on the Presentation still bound as `binding`, that a
    /// typed start in its terminal, which already ran, did not happen for `reason`, found at `at`
    /// Unix milliseconds. A new conversation there is another start's: its Agent still runs or
    /// leaves by itself, so it stays. Returns whether a fact was published; nothing later clears
    /// it except a rebinding, a removal or the end of this Server's lifetime.
    pub fn record_typed_start_failure(
        &mut self,
        presentation_id: &TerminalPresentationId,
        binding: &PresentationBinding,
        provider_id: AgentStartSelector,
        reason: AgentStartFailureReason,
        at: u64,
    ) -> bool {
        let fact = PresentationAgentStartFailure {
            at,
            provider_id,
            reason,
        };
        self.commit_presentation_fact(presentation_id, binding, |presentation| {
            presentation.agent_start_failure = Some(Box::new(fact));
            true
        })
    }

    /// Ends, in exactly one revision, what names the conversation of the Agent that left the
    /// terminal bound as `binding`: a draft's new conversation and the conversation's title.
    /// Returns whether anything ended; nothing advances when no Presentation bound so names one.
    pub fn end_agent_conversation(&mut self, binding: &PresentationBinding) -> bool {
        let Some(presentation_id) = self
            .bound_members()
            .find(|presentation| {
                presentation.binding.as_ref() == Some(binding)
                    && (presentation.new_conversation.is_some()
                        || presentation.conversation_title.is_some())
            })
            .map(|presentation| presentation.presentation_id.clone())
        else {
            return false;
        };
        self.commit_presentation_fact(&presentation_id, binding, |presentation| {
            let new = presentation.new_conversation.take().is_some();
            presentation.conversation_title.take().is_some() || new
        })
    }

    /// Publishes, in exactly one revision on the Presentation still bound as `binding`, `title` as
    /// the title of the conversation the Agent in its terminal holds, or that it holds none.
    /// Returns whether it changed; nothing advances when the Presentation already names it so.
    pub fn name_agent_conversation(
        &mut self,
        presentation_id: &TerminalPresentationId,
        binding: &PresentationBinding,
        title: Option<PresentationConversationTitle>,
    ) -> bool {
        let named = self.bound_members().any(|presentation| {
            &presentation.presentation_id == presentation_id
                && presentation.binding.as_ref() == Some(binding)
                && presentation.conversation_title == title
        });
        !named
            && self.commit_presentation_fact(presentation_id, binding, |presentation| {
                presentation.conversation_title = title;
                true
            })
    }

    /// Each Presentation that names the title of its Agent's conversation, with its binding.
    pub fn agent_conversation_titles(&self) -> Vec<(TerminalPresentationId, PresentationBinding)> {
        self.bound_members()
            .filter(|presentation| presentation.conversation_title.is_some())
            .filter_map(|presentation| {
                Some((
                    presentation.presentation_id.clone(),
                    presentation.binding.clone()?,
                ))
            })
            .collect()
    }

    /// Every bound Presentation of every Panel, main and child terminals alike.
    fn bound_members(&self) -> impl Iterator<Item = &Presentation> {
        self.projection
            .snapshot()
            .terminal_contexts
            .iter()
            .flat_map(|context| &context.tabs)
            .flat_map(|tab| tab.root.panels())
            .flat_map(|panel| panel.presentations())
            .filter(|presentation| presentation.binding.is_some())
    }

    /// Makes `draft` the draft the unbound Presentation `presentation_id` holds, as an update of
    /// it would, before a start of it; whether the Presentation holds that draft now. Nothing
    /// advances when it holds it already.
    pub(super) fn hold_agent_draft(
        &mut self,
        presentation_id: &TerminalPresentationId,
        draft: &AgentDraft,
    ) -> bool {
        if self.retired {
            return false;
        }
        let mut candidate = self.projection.snapshot().clone();
        let Some(held) = candidate
            .terminal_contexts
            .iter_mut()
            .flat_map(|context| context.tabs.iter_mut())
            .find_map(|tab| presentation_mut(&mut tab.root, presentation_id))
            .filter(|presentation| presentation.binding.is_none())
            .and_then(|presentation| presentation.agent_draft.as_mut())
        else {
            return false;
        };
        if **held == *draft {
            return true;
        }
        **held = draft.clone();
        let Some(revision) = candidate.revision.value().checked_add(1) else {
            return false;
        };
        candidate.revision = WorkbenchRevision::new(revision);
        let Ok(prepared) = self.projection.prepare_candidate(candidate) else {
            return false;
        };
        self.projection.commit_prepared(prepared);
        true
    }

    /// Returns the start of a draft whose terminal, the one `binding` names, did not start its
    /// Agent: in exactly one revision the Presentation still bound as `binding` leaves it and holds
    /// `draft` again, as the draft it was. Only the main terminal of a Panel without child
    /// terminals goes back. Returns whether it did; the caller ends the terminal.
    pub fn return_to_agent_draft(
        &mut self,
        presentation_id: &TerminalPresentationId,
        binding: &PresentationBinding,
        draft: AgentDraft,
    ) -> bool {
        let alone = self
            .projection
            .snapshot()
            .terminal_contexts
            .iter()
            .flat_map(|context| &context.tabs)
            .flat_map(|tab| tab.root.panels())
            .filter_map(|panel| panel.sole_terminal())
            .any(|terminal| {
                &terminal.primary_presentation.presentation_id == presentation_id
                    && terminal.child_presentations.is_empty()
            });
        alone
            && self.commit_presentation_fact(presentation_id, binding, |presentation| {
                presentation.binding = None;
                presentation.launch_failure = None;
                presentation.launch_program = None;
                presentation.agent_not_resumed = None;
                presentation.agent_start_failure = None;
                presentation.new_conversation = None;
                presentation.conversation_title = None;
                // The draft names its machine itself.
                presentation.machine = None;
                presentation.agent_draft = Some(Box::new(draft));
                true
            })
    }

    /// Advances the projection by exactly one revision with `apply`'s change to the Presentation
    /// still bound as `binding`. Nothing advances when the authority is retired, the Presentation
    /// is gone or rebound, `apply` declines, or the projection budget refuses the candidate.
    pub(super) fn commit_presentation_fact(
        &mut self,
        presentation_id: &TerminalPresentationId,
        binding: &PresentationBinding,
        apply: impl FnOnce(&mut Presentation) -> bool,
    ) -> bool {
        if self.retired {
            return false;
        }
        let mut candidate = self.projection.snapshot().clone();
        let Some(presentation) = candidate
            .terminal_contexts
            .iter_mut()
            .flat_map(|context| context.tabs.iter_mut())
            .find_map(|tab| presentation_mut(&mut tab.root, presentation_id))
        else {
            return false;
        };
        if presentation.binding.as_ref() != Some(binding) || !apply(presentation) {
            return false;
        }
        let Some(revision) = candidate.revision.value().checked_add(1) else {
            return false;
        };
        candidate.revision = WorkbenchRevision::new(revision);
        let Ok(prepared) = self.projection.prepare_candidate(candidate) else {
            return false;
        };
        self.projection.commit_prepared(prepared);
        true
    }
}

fn presentation_mut<'node>(
    node: &'node mut PanelNode,
    presentation_id: &TerminalPresentationId,
) -> Option<&'node mut Presentation> {
    match node {
        PanelNode::Panel(panel) => panel
            .presentations_mut()
            .find(|presentation| &presentation.presentation_id == presentation_id),
        PanelNode::Split { children, .. } => children
            .iter_mut()
            .find_map(|child| presentation_mut(&mut child.node, presentation_id)),
    }
}

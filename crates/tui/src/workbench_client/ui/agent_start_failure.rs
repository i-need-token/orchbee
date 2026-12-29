//! Shows the Server's one-shot fact that the Agent start a new Tab, split or Worktree carried did
//! not happen, as the start notice its reason names, whichever Panel has focus; an Agent that
//! exited in a Panel of the active Tab is not said, since the person saw it exit. Each fact shows
//! once and only while fresh, as a resume fact does; a fact found before this Client attached is
//! old, so attaching or reconnecting never repeats one. The Server marks a not-found provider's
//! catalog row itself, which lists it under not found in the Start Agent picker.

use super::{WorkbenchClientUi, agent_confirmations, presentation_facts};
use crate::localization::{AgentStartRefusal, AgentStartStatus};
use orchbee_workbench_protocol::{AgentStartFailureReason, Presentation, Snapshot};

/// The start facts this Client already decided on.
#[derive(Default)]
pub(super) struct AgentStartFailureNotices {
    facts: presentation_facts::FactNotices,
}

impl AgentStartFailureNotices {
    /// This Client attached at `now` Unix milliseconds: every fact found before then is old.
    pub(super) const fn attached(&mut self, now: u64) {
        self.facts.hold_back_before(now);
    }

    /// Records every fact in `snapshot` and returns the Presentation, provider and reason of the
    /// newest one that is new to this Client, found since it attached and fresh at `now` Unix
    /// milliseconds.
    fn observe<'a>(
        &mut self,
        snapshot: &'a Snapshot,
        now: u64,
    ) -> Option<(&'a Presentation, &'static str, AgentStartFailureReason)> {
        let presentation = self.facts.observe(snapshot, now, |presentation| {
            let fact = presentation.agent_start_failure.as_deref()?;
            Some((presentation, fact.at))
        })?;
        let fact = presentation.agent_start_failure.as_deref()?;
        Some((presentation, fact.provider_id.agent().id(), fact.reason))
    }
}

/// The start notice a fact's reason names for `product`. A shell whose prompt was never confirmed
/// or whose Host predates the prompt gate reads like the typed start's own refusals.
const fn notice(reason: AgentStartFailureReason, product: &'static str) -> AgentStartStatus {
    match reason {
        AgentStartFailureReason::NotFound => AgentStartStatus::NotFound(product),
        AgentStartFailureReason::Exited => AgentStartStatus::Exited(product),
        AgentStartFailureReason::UnsupportedShell => AgentStartStatus::UnsupportedShell(product),
        AgentStartFailureReason::PromptUnconfirmed => {
            AgentStartStatus::Refused(AgentStartRefusal::NotAtPrompt)
        }
        AgentStartFailureReason::TerminalTooOld => {
            AgentStartStatus::Refused(AgentStartRefusal::TerminalTooOld)
        }
    }
}

impl WorkbenchClientUi {
    /// Notes this Client's attachment: the start facts already present are old.
    pub(super) fn attach_agent_start_failures(&mut self) {
        if let Some(now) = self.clock.unix_millis() {
            self.agent_start_failure.attached(now);
        }
    }

    /// Shows the newest new start fact `snapshot` brings as the start notice.
    pub(super) fn observe_agent_start_failure(&mut self, snapshot: &Snapshot) {
        let Some(now) = self.clock.unix_millis() else {
            return;
        };
        let Some((presentation, provider, reason)) =
            self.agent_start_failure.observe(snapshot, now)
        else {
            return;
        };
        let in_sight = self.state.as_ref().is_some_and(|state| {
            agent_confirmations::shown(state).any(|(_, id)| id == &presentation.presentation_id)
        });
        if reason == AgentStartFailureReason::Exited && in_sight {
            return;
        }
        let product =
            crate::agent_provider::choice(provider).map_or("Agent", |choice| choice.product);
        self.board.start_state().set_notice(notice(reason, product));
    }
}

#[cfg(test)]
mod tests;

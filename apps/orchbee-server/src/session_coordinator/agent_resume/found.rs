//! The conversation each published Agent run was last found in, kept while the run is published. An
//! Agent's own files mostly tell it at any time. Of an Antigravity that opened a conversation which
//! another one had open, no file does: the line that started it or the person's intent that led it
//! there tells it once, and it stands here until the run is seen in another.

use super::super::SessionCoordinator;
use super::{FoundConversation, RunAnchor};
use std::collections::BTreeMap;

/// Each run's conversation, by the run's process ID and creation time.
pub(in crate::session_coordinator) type FoundConversations =
    BTreeMap<(u32, u64), FoundConversation>;

impl SessionCoordinator {
    pub(super) fn found_conversation(&self, run: RunAnchor) -> Option<&FoundConversation> {
        self.found_conversations.get(&(run.pid, run.created))
    }

    /// Notes that `run` was found in `found` by a probe that knew it in `known`. Where the run was
    /// noted in another conversation since the probe was taken, that stands.
    pub(crate) fn find_conversation(
        &mut self,
        run: RunAnchor,
        known: Option<&FoundConversation>,
        found: FoundConversation,
    ) {
        if self.found_conversation(run) == known {
            self.lead_conversation(run, found);
        }
    }

    /// Notes that `run` went to `found`.
    pub(crate) fn lead_conversation(&mut self, run: RunAnchor, found: FoundConversation) {
        let runs: Vec<_> = self
            .published_run_processes()
            .map(|sampled| (sampled.run.pid(), sampled.run.created()))
            .collect();
        self.found_conversations.retain(|run, _| runs.contains(run));
        self.found_conversations
            .insert((run.pid, run.created), found);
    }
}

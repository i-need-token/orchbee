//! What is known of a run's conversation beside its Agent's own files. A session store names a
//! session by its folder and the time alone, so what another run of that Agent wrote there before it
//! ended would pass for a run's own: this keeps when such a run last left a folder, and the
//! conversation a run was known in before. That one is what its store named while no other could
//! have written it, or the reference the checkpoint left for the very process a takeover found
//! running. It reads no file, and the capture rule decides what it is worth.

use super::super::{
    SessionCoordinator,
    process_observation::{Selected, key, now_as_creation, runs_in},
};
use super::{ProcessSourceEntry, ProcessSourceKind, RunAnchor, process_sources};
use orchbee_agent_observation_protocol::{
    AgentIdentityUnknownReason, AgentProcessIdentity, AgentReportProvider,
};
use orchbee_agent_records::{same_directory, unix_milliseconds};
use orchbee_server::{AgentResumeProvider, RetainedAgentSession, TerminalAgentBinding};
use orchbee_terminal_protocol::TerminalProcessInfo;
use orchbee_workbench_protocol::PresentationBinding;
use std::collections::{BTreeMap, BTreeSet};

pub(in crate::session_coordinator) struct KnownConversations {
    /// The terminals a takeover bound here whose checkpoint reference no sample has settled yet,
    /// keyed like process samples.
    adopted: BTreeSet<(String, String)>,
    /// When the takeover bound them, in sample row creation-time units.
    took_over: Option<u64>,
    /// The run last known in a conversation in each terminal, keyed like process samples.
    runs: BTreeMap<(String, String), (RunAnchor, RetainedAgentSession)>,
    /// When a run of an Agent was last seen gone from a folder, in the same units.
    left: BTreeMap<(AgentResumeProvider, String), u64>,
    /// When a program outside this Session's terminals was last seen to run an Agent, in the same
    /// units, and whether it was there at the last look.
    beside: BTreeMap<AgentResumeProvider, (u64, bool)>,
}

impl KnownConversations {
    pub(in crate::session_coordinator) const fn new() -> Self {
        Self {
            adopted: BTreeSet::new(),
            took_over: None,
            runs: BTreeMap::new(),
            left: BTreeMap::new(),
            beside: BTreeMap::new(),
        }
    }

    pub(in crate::session_coordinator) fn clear(&mut self) {
        *self = Self::new();
    }

    /// Whether a takeover bound `terminal` here and no sample has settled its reference yet.
    pub(super) fn took_over(&self, terminal: &(String, String)) -> bool {
        self.adopted.contains(terminal)
    }

    /// Notes that a run of `provider` was just seen gone from `directory`, where that was read.
    pub(in crate::session_coordinator) fn leave(
        &mut self,
        provider: AgentReportProvider,
        directory: Option<&str>,
    ) {
        let provider = AgentResumeProvider::from_provider_id(provider.native_provider_id())
            .filter(|provider| process_sources::stores(*provider));
        if let (Some(provider), Some(directory), Some(now)) =
            (provider, directory, now_as_creation())
        {
            self.left.insert((provider, directory.to_owned()), now);
        }
    }

    /// Forgets each terminal that `retained` does not name.
    pub(in crate::session_coordinator) fn retain(
        &mut self,
        retained: impl Fn(&(String, String)) -> bool,
    ) {
        self.adopted.retain(&retained);
        self.runs.retain(|terminal, _| retained(terminal));
    }
}

impl SessionCoordinator {
    /// Notes that a takeover bound the terminal `binding` names here with whatever runs in it. Its
    /// checkpoint reference, which no resume delivers there, stands until a sample settles it.
    pub(in crate::session_coordinator) fn adopt_agent_reference(
        &mut self,
        binding: &PresentationBinding,
    ) {
        let known = &mut self.known_conversations;
        known.adopted.insert(key(binding));
        known.took_over = now_as_creation();
    }

    /// Settles the reference the checkpoint left for `physical`'s terminal by one committed sample,
    /// where a takeover bound that terminal: `recognised` is the run the replaced Server recognised
    /// there, `run` the one published now and `identity` the terminal's. It stands only until the
    /// recognised run, or a first one, is published. Once that is, or as soon as nothing shows the
    /// recognised one, no later capture carries the reference, which would name a conversation that
    /// ended or another Agent's. For the recognised run itself it stays known.
    pub(in crate::session_coordinator) fn settle_adopted_reference(
        &mut self,
        physical: &TerminalAgentBinding,
        recognised: Option<Selected>,
        run: Option<Selected>,
        identity: AgentProcessIdentity,
        sample: &TerminalProcessInfo,
    ) {
        let terminal = key(&physical.binding);
        let here = recognised.map(|run| runs_in(run.anchor(), sample));
        let waits = match identity {
            AgentProcessIdentity::Unknown(AgentIdentityUnknownReason::Settling) => {
                here != Some(false)
            }
            AgentProcessIdentity::Unknown(_) => here == Some(true),
            _ => false,
        };
        if run.is_none() && waits || !self.known_conversations.adopted.remove(&terminal) {
            return;
        }
        let reference = self.take_shown_agent_session(physical, |_| true);
        if let (Some(run), Some(session)) = (run.filter(|_| run == recognised), reference)
            && run.provider.native_provider_id() == session.provider().provider_id()
        {
            let known = (run.anchor(), session);
            self.known_conversations.runs.insert(terminal, known);
        }
    }

    /// Takes the reference still pending for the Presentation that shows `physical`, where `admits`
    /// admits it, so that no later capture carries it.
    pub(super) fn take_shown_agent_session(
        &mut self,
        physical: &TerminalAgentBinding,
        admits: impl FnOnce(&RetainedAgentSession) -> bool,
    ) -> Option<RetainedAgentSession> {
        let workbench = self.workbench.as_mut()?;
        let (_, presentation, _) = workbench
            .bound_presentations()
            .into_iter()
            .find(|(binding, ..)| *binding == physical.binding)?;
        workbench
            .pending_agent_session(&presentation)
            .filter(|session| admits(session))?;
        workbench.take_pending_agent_session(&presentation)
    }

    /// Notes that programs outside this Session's terminals run the Agents of `beside` now. One that
    /// was there at the last look and is no more counts until now, since it may have written until
    /// it ended.
    pub(crate) fn note_programs_beside(&mut self, beside: &[AgentResumeProvider]) {
        let Some(now) = now_as_creation() else {
            return;
        };
        let known = &mut self.known_conversations.beside;
        for (provider, (at, there)) in known.iter_mut() {
            if *there {
                *at = now;
            }
            *there = beside.contains(provider);
        }
        for provider in beside {
            known.insert(*provider, (now, true));
        }
    }

    /// Notes the conversation the session store named for the run published in `physical`'s terminal,
    /// where `entries`, read just before this capture, hold one.
    pub(super) fn know_stored_conversation(
        &mut self,
        physical: &TerminalAgentBinding,
        run: RunAnchor,
        entries: &[ProcessSourceEntry],
    ) {
        let stored = entries
            .iter()
            .find(|entry| entry.anchor == run && entry.kind == ProcessSourceKind::SessionStore);
        if let Some(entry) = stored {
            let known = (run, entry.session.clone());
            let runs = &mut self.known_conversations.runs;
            runs.insert(key(&physical.binding), known);
        }
    }

    /// Forgets the conversation known in `physical`'s terminal: from now on a hook tells it.
    pub(super) fn forget_conversation(&mut self, physical: &TerminalAgentBinding) {
        self.known_conversations
            .runs
            .remove(&key(&physical.binding));
    }

    /// The conversation `run` was last known in, if any.
    pub(super) fn known_conversation(&self, run: RunAnchor) -> Option<&RetainedAgentSession> {
        let mut runs = self.known_conversations.runs.values();
        runs.find(|(known, _)| *known == run)
            .map(|(_, session)| session)
    }

    /// When, in Unix milliseconds, another run of `provider` than `run` was last seen to leave
    /// `directory`, a program that may write there was last seen to run, or a run may have left it
    /// unseen: before this Server began to watch, for one that a takeover found there.
    pub(super) fn neighbour_left(
        &self,
        run: RunAnchor,
        provider: AgentResumeProvider,
        directory: &str,
    ) -> Option<u64> {
        let known = &self.known_conversations;
        let left = (known.left.iter())
            .filter(|((left, folder), _)| *left == provider && same_directory(folder, directory))
            .map(|(_, at)| *at)
            .max();
        let watched = (known.took_over)
            .filter(|at| run.created <= *at)
            .and(self.watch_started);
        // While such a program runs, whatever is written there may be its own.
        let beside =
            (known.beside.get(&provider)).map(|(at, there)| if *there { u64::MAX } else { *at });
        left.max(watched).max(beside).and_then(unix_milliseconds)
    }
}

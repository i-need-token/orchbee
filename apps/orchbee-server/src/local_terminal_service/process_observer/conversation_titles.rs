//! The titles of the conversations the Agents in the Session's terminals hold, asked for on a thread
//! of the process observer's own so that a large or slow record never holds back a sample.
//!
//! Every two seconds, and at once where a Client that shows a conversation finds its Agent in another
//! one, the thread asks what the files on each Agent's machine say of the title: for each published
//! run whose records this build locates, Claude Code's, Codex's and Antigravity's, and for each such
//! Agent that comes back to its conversation and does not run yet. This computer's files are read
//! then, and another machine has told by itself what changed there, so nothing here waits for one.
//! `orchbee-agent-records` owns how a run's record is found and what of it is read: the title the
//! Agent gave the conversation, else the first line of the person's first message, as each provider's
//! reader says. A Claude Code transcript is read once to its end and then only as it grows, at most
//! 64 MiB a read, and its title stands only once the read reached the end; the other records are read
//! only up to that first message.
//!
//! A change is published on the Presentation still bound to the run's terminal in one Workbench
//! revision. A run with no record yet, a conversation without a title yet, and one whose title no
//! read has given yet name none; a record that cannot be read or located for a moment, and a machine
//! that is out of reach, keep the title the conversation had. A Presentation whose terminal no longer
//! runs a run read here loses its title, as does one whose Agent the Session saw leave, at once.
//! Which conversation each run was found in is noted with the run. Only the titles are kept here, in
//! memory, by Presentation; nothing here logs, persists or notifies them.

use super::{LocalTerminalService, Wake};
use crate::session_coordinator::{ConversationAgent, ConversationHolder, conversation_name};
use orchbee_agent_records::{RunAnchor, Titled};
use orchbee_workbench_protocol::{
    PresentationBinding, PresentationConversationTitle, TerminalPresentationId,
};
use std::{
    collections::HashMap,
    sync::{Weak, atomic::Ordering},
    time::{Duration, Instant},
};

/// How often the titles are asked for.
const INTERVAL: Duration = Duration::from_secs(2);
/// How long the Session may take to see an Agent again, as after its machine came back, before what
/// was told of it no longer stands.
const SEEN_WITHIN: Duration = Duration::from_secs(10);

impl LocalTerminalService {
    /// Asks for the titles at once, now that a Client that shows a conversation found its Agent in
    /// another one.
    pub(crate) fn name_moved_conversation(&self) {
        let wake = &self.process_observer.wake;
        wake.moved.store(true, Ordering::Release);
        // Taken so that the thread, which looks for a move under it, cannot miss the wake-up.
        if let Ok(_guard) = wake.wait.lock() {
            wake.changed.notify_all();
        }
    }
}

/// What was told of each Agent by the last pass, by the Presentation whose terminal it runs in.
#[derive(Default)]
struct Titles {
    runs: HashMap<TerminalPresentationId, Run>,
}

/// What was told of one Agent run.
struct Run {
    binding: PresentationBinding,
    /// The run's process, or none while the Agent comes back.
    anchor: Option<RunAnchor>,
    /// The conversation it was told to be in last, and that one's title.
    conversation: Option<String>,
    title: Option<PresentationConversationTitle>,
    /// Since when the Session cannot tell whether the Agent runs.
    unseen: Option<Instant>,
}

impl Run {
    const fn new(binding: PresentationBinding) -> Self {
        Self {
            binding,
            anchor: None,
            conversation: None,
            title: None,
            unseen: None,
        }
    }

    /// Whether what was told still stands at `now`, where the Agent is `agent`. The run of an Agent
    /// that came back goes on with what was told of its conversation.
    fn goes_on(&mut self, agent: &ConversationAgent, now: Instant) -> bool {
        if matches!(agent, ConversationAgent::Unsettled) {
            let since = *self.unseen.get_or_insert(now);
            return now.saturating_duration_since(since) < SEEN_WITHIN;
        }
        self.unseen = None;
        self.anchor.is_none() || self.anchor == anchor(agent)
    }

    /// Takes what is told now. A title stands until another can be told, but never for another
    /// conversation than its own.
    fn take(&mut self, told: Titled) {
        let moved = told.conversation.is_some() && told.conversation != self.conversation;
        if told.known || moved {
            self.conversation = told.conversation;
            self.title = told.title;
        }
    }
}

/// The process of the run `agent` is.
const fn anchor(agent: &ConversationAgent) -> Option<RunAnchor> {
    match agent {
        ConversationAgent::Runs(probe) => Some(probe.anchor),
        ConversationAgent::Returns(_) | ConversationAgent::Left | ConversationAgent::Unsettled => {
            None
        }
    }
}

impl Titles {
    /// One pass: asks for every Agent's title and publishes each Presentation's.
    fn pass(&mut self, service: &LocalTerminalService, wake: &Wake) {
        let resuming = service.agent_resume.resuming();
        let agents = match service.coordinator.lock() {
            Ok(coordinator) => coordinator.conversation_agents(&resuming),
            Err(_) => None,
        };
        let Some(agents) = agents else {
            return;
        };
        let now = Instant::now();
        self.runs.retain(|presentation, run| {
            agents.iter().any(|holder| {
                holder.presentation == *presentation
                    && holder.binding == run.binding
                    && run.goes_on(&holder.agent, now)
            })
        });
        let files = &service.agent_files;
        let mut returned = Vec::new();
        let mut found = Vec::new();
        for holder in &agents {
            if wake.stop.load(Ordering::Acquire) {
                return;
            }
            let ConversationHolder {
                presentation,
                binding,
                machine,
                agent,
            } = holder;
            let told = match agent {
                ConversationAgent::Runs(probe) => {
                    let told = files.title(machine, probe.clone()).ok();
                    told.map(|(asked, told)| {
                        // What was told of the run before it was known to come back says nothing of it.
                        let returns = probe.returns.is_some() && asked.returns == probe.returns;
                        if returns && !told.returning {
                            returned.push(presentation);
                        }
                        if told.found.is_some() && told.found != asked.found {
                            found.push((asked.anchor, asked.found, told.found.clone()));
                        }
                        told
                    })
                }
                ConversationAgent::Returns(session) => conversation_name(session)
                    .and_then(|conversation| files.known_title(machine, conversation).ok()),
                ConversationAgent::Left | ConversationAgent::Unsettled => continue,
            };
            let run = (self.runs)
                .entry(presentation.clone())
                .or_insert_with(|| Run::new(binding.clone()));
            run.anchor = anchor(agent);
            if let Some(told) = told {
                run.take(told);
            }
        }
        let Ok(mut coordinator) = service.coordinator.lock() else {
            return;
        };
        for presentation in returned {
            coordinator.agent_returned(presentation);
        }
        for (run, known, conversation) in found {
            if let Some(conversation) = conversation {
                coordinator.find_conversation(run, known.as_ref(), conversation);
            }
        }
        for (presentation, binding) in coordinator.agent_conversation_titles() {
            if !self.runs.contains_key(&presentation) {
                coordinator.name_agent_conversation(&presentation, &binding, None);
            }
        }
        for (presentation, run) in &self.runs {
            coordinator.name_agent_conversation(presentation, &run.binding, run.title.clone());
        }
    }
}

/// Asks for the titles every [`INTERVAL`] until the observer stops, and lets go of what nobody asks of
/// the Agents' files any more.
pub(super) fn run(service: Weak<LocalTerminalService>, wake: &Wake) {
    let mut titles = Titles::default();
    loop {
        if wake.stop.load(Ordering::Acquire) {
            return;
        }
        let Some(service) = service.upgrade() else {
            return;
        };
        wake.moved.store(false, Ordering::Release);
        titles.pass(&service, wake);
        service.agent_files.settle(Instant::now());
        drop(service);
        let until = Instant::now() + INTERVAL;
        let Ok(mut guard) = wake.wait.lock() else {
            return;
        };
        // Other reads wake the same wait, so it waits on until the pass is due.
        while !wake.moved.load(Ordering::Acquire) {
            if wake.stop.load(Ordering::Acquire) {
                return;
            }
            let Some(left) = until
                .checked_duration_since(Instant::now())
                .filter(|left| !left.is_zero())
            else {
                break;
            };
            guard = match wake.changed.wait_timeout(guard, left) {
                Ok((guard, _)) => guard,
                Err(_) => return,
            };
        }
    }
}

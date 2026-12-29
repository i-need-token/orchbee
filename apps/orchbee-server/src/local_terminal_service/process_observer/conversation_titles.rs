//! The titles of the conversations the Agents in the Session's terminals hold, read on a thread of
//! the process observer's own so that a large or slow record never holds back a sample.
//!
//! Every two seconds the thread takes each published Agent run on this machine whose records this
//! build locates, Claude Code, Codex and Antigravity, and each such Agent that comes back to its
//! conversation and does not run yet, and locates the record the run writes now, or that of the
//! conversation the Agent comes back to:
//! again every two seconds until there is one, then every ten, since a person can start another
//! conversation in the same run, and at once where a Client that shows the conversation finds the
//! run in another one. From the record and the Agent's own title file it reads only what
//! the title needs: the title the Agent gave the conversation, else the first line of the person's
//! first message, as each provider's reader says. A Claude Code transcript is read once to its
//! end and then only as it grows, at most 64 MiB a read, and its title stands only once the read
//! reached the end; the other records are read only up to that first message.
//!
//! A change is published on the Presentation still bound to the run's terminal in one Workbench
//! revision. A run with no record yet, a conversation without a title yet, and one whose title no
//! read has given yet name none; a record that cannot be read or located for a moment keeps the
//! title its conversation had. A Presentation whose terminal no longer runs a run read here loses
//! its title, as does one whose Agent the Session saw leave, at once. Which conversation each run
//! was found in is noted with the run. Only the titles are kept here, in memory, by Presentation;
//! nothing here logs, persists or notifies them.

use super::{LocalTerminalService, Wake};
use crate::{
    agent_files::AgentFiles,
    session_coordinator::{
        ConversationAgent, ConversationTitleReader, FoundConversation, comes_back,
        conversation_name,
    },
};
use orchbee_workbench_protocol::{
    AgentConversation, AgentConversationAbsence as Absence, AgentConversationPresence,
    PresentationBinding, PresentationConversationTitle, TerminalPresentationId, WorkbenchPlacement,
};
use std::{
    collections::{HashMap, HashSet},
    io,
    path::{Path, PathBuf},
    sync::{Arc, Mutex, PoisonError, Weak, atomic::Ordering},
    time::{Duration, Instant},
};

/// How often the titles are read.
const INTERVAL: Duration = Duration::from_secs(2);
/// How long a located record stands before the run's record is located again.
const RELOCATE_AFTER: Duration = Duration::from_secs(10);

/// The Presentations whose Agents were found in another conversation since the last pass.
#[derive(Default)]
pub(super) struct Moves(Mutex<HashSet<TerminalPresentationId>>);

impl Moves {
    fn add(&self, presentation: &TerminalPresentationId) {
        self.0
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .insert(presentation.clone());
    }

    fn waiting(&self) -> bool {
        !self
            .0
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .is_empty()
    }

    fn take(&self) -> HashSet<TerminalPresentationId> {
        std::mem::take(&mut *self.0.lock().unwrap_or_else(PoisonError::into_inner))
    }
}

impl LocalTerminalService {
    /// Reads the title of the conversation the Agent in `presentation`'s terminal is in anew, now
    /// that a Client that shows it found the Agent in another one.
    pub(crate) fn name_moved_conversation(&self, presentation: &TerminalPresentationId) {
        let wake = &self.process_observer.wake;
        wake.moves.add(presentation);
        // Taken so that the reads, which look for moves under it, cannot miss the wake-up.
        if let Ok(_guard) = wake.wait.lock() {
            wake.changed.notify_all();
        }
    }
}

/// What the title reads keep between two passes: each Agent run read, by the Presentation whose
/// terminal it runs in.
#[derive(Default)]
struct Titles {
    runs: HashMap<TerminalPresentationId, Run>,
}

/// One Agent run's reads.
struct Run {
    binding: PresentationBinding,
    /// The run's process and its creation time, or none while the Agent comes back.
    anchor: Option<(u32, u64)>,
    located: Option<Instant>,
    conversation: Option<Conversation>,
    /// The title the run's conversation was last read to have, once a read could tell.
    title: Option<PresentationConversationTitle>,
}

/// The record a run's conversation is located in, and what was read of it.
struct Conversation {
    id: String,
    record: PathBuf,
    reader: ConversationTitleReader,
}

impl Conversation {
    /// The conversation's title once its reader can tell it.
    fn read(&mut self, home: &Path) -> io::Result<Option<Option<PresentationConversationTitle>>> {
        self.reader.read(home, &self.id, &self.record)
    }
}

/// What one read tells of the run besides its title.
#[derive(Default)]
struct Seen {
    /// The Agent was found in a conversation it came back to.
    returned: bool,
    /// The conversation the run was found in, where it was looked for.
    found: Option<FoundConversation>,
}

impl Run {
    fn new(binding: PresentationBinding) -> Self {
        Self {
            binding,
            anchor: None,
            located: None,
            conversation: None,
            title: None,
        }
    }

    /// Locates the record of the conversation `agent` is in or comes back to when that is due, and
    /// reads its title.
    fn read(
        &mut self,
        agent: &ConversationAgent,
        files: &Arc<AgentFiles>,
        home: &Path,
        now: Instant,
    ) -> Seen {
        let anchor = anchor(agent);
        if self.anchor != anchor {
            self.anchor = anchor;
            self.located = None;
        }
        let returns = match agent {
            ConversationAgent::Runs(probe) => probe.returns.is_some(),
            ConversationAgent::Returns(_) => true,
            ConversationAgent::Left | ConversationAgent::Unsettled => return Seen::default(),
        };
        let wait = if self.conversation.is_some() && !returns {
            RELOCATE_AFTER
        } else {
            INTERVAL
        };
        let mut seen = Seen::default();
        if self
            .located
            .is_none_or(|at| now.saturating_duration_since(at) >= wait)
        {
            self.located = Some(now);
            let conversation = match agent {
                ConversationAgent::Runs(probe) => {
                    match files.record(&WorkbenchPlacement::Local, probe.clone(), None) {
                        Ok((_, location)) => {
                            seen.found = location.found;
                            location.conversation
                        }
                        Err(unsaid) => AgentConversation::Absent {
                            reason: unsaid.into(),
                        },
                    }
                }
                ConversationAgent::Returns(session) => conversation_name(session)
                    .and_then(|known| {
                        let presence = AgentConversationPresence::Returning;
                        files
                            .known(&WorkbenchPlacement::Local, known, presence, None)
                            .ok()
                            .flatten()
                    })
                    .unwrap_or(AgentConversation::Absent {
                        reason: Absence::Returning,
                    }),
                ConversationAgent::Left | ConversationAgent::Unsettled => return seen,
            };
            seen.returned = returns && anchor.is_some() && !comes_back(&conversation);
            match conversation {
                AgentConversation::Located {
                    provider,
                    conversation_id,
                    record,
                    earlier,
                    ..
                } => {
                    // A forked conversation goes by the first message of the one it starts in.
                    let first = earlier.into_iter().next().map(|part| part.record);
                    let Some(record) = first.or(record).map(PathBuf::from) else {
                        return seen;
                    };
                    let same = self
                        .conversation
                        .as_ref()
                        .is_some_and(|it| it.id == conversation_id && it.record == record);
                    if !same {
                        self.conversation = Some(Conversation {
                            id: conversation_id,
                            record,
                            reader: ConversationTitleReader::new(provider),
                        });
                        // Another conversation's title never names this one.
                        self.title = None;
                    }
                }
                // Before its first message, a conversation has no record and no title, and none is left
                // of one that was deleted.
                AgentConversation::Absent {
                    reason: Absence::NotStarted | Absence::Returning | Absence::Deleted,
                } => {
                    self.conversation = None;
                    self.title = None;
                }
                AgentConversation::Absent { .. } => {}
            }
        }
        if let Some(conversation) = &mut self.conversation
            && let Ok(Some(title)) = conversation.read(home)
        {
            self.title = title;
        }
        seen
    }
}

/// The process of the run `agent` is and its creation time.
fn anchor(agent: &ConversationAgent) -> Option<(u32, u64)> {
    match agent {
        ConversationAgent::Runs(probe) => Some((probe.anchor.pid, probe.anchor.created)),
        ConversationAgent::Returns(_) | ConversationAgent::Left | ConversationAgent::Unsettled => {
            None
        }
    }
}

impl Titles {
    /// One pass: reads every Agent run's title and publishes each Presentation's.
    fn pass(&mut self, service: &LocalTerminalService, wake: &Wake) {
        let moved = wake.moves.take();
        let resuming = service.agent_resume.waits();
        let agents = match service.coordinator.lock() {
            Ok(coordinator) => coordinator.conversation_agents(resuming),
            Err(_) => None,
        };
        let Some(mut agents) = agents else {
            return;
        };
        agents.retain(|holder| holder.machine == WorkbenchPlacement::Local);
        let Some(home) = std::env::home_dir() else {
            return;
        };
        // The run of an Agent that came back goes on with what was read of its conversation.
        self.runs.retain(|presentation, run| {
            agents.iter().any(|holder| {
                holder.presentation == *presentation
                    && holder.binding == run.binding
                    && (run.anchor.is_none() || run.anchor == anchor(&holder.agent))
            })
        });
        let now = Instant::now();
        let mut returned = Vec::new();
        let mut found = Vec::new();
        for holder in &agents {
            if wake.stop.load(Ordering::Acquire) {
                return;
            }
            let presentation = &holder.presentation;
            let run = self
                .runs
                .entry(presentation.clone())
                .or_insert_with(|| Run::new(holder.binding.clone()));
            if moved.contains(presentation) {
                run.located = None;
            }
            let seen = run.read(&holder.agent, &service.agent_files, &home, now);
            if seen.returned {
                returned.push(presentation);
            }
            if let (ConversationAgent::Runs(probe), Some(conversation)) =
                (&holder.agent, seen.found)
                && probe.found.as_ref() != Some(&conversation)
            {
                found.push((probe, conversation));
            }
        }
        let Ok(mut coordinator) = service.coordinator.lock() else {
            return;
        };
        for presentation in returned {
            coordinator.agent_returned(presentation);
        }
        for (probe, conversation) in found {
            coordinator.find_conversation(probe.anchor, probe.found.as_ref(), conversation);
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

/// Reads the titles every [`INTERVAL`] until the observer stops, and lets go of what nobody asks of
/// the Agents on other machines any more.
pub(super) fn run(service: Weak<LocalTerminalService>, wake: &Wake) {
    let mut titles = Titles::default();
    loop {
        if wake.stop.load(Ordering::Acquire) {
            return;
        }
        let Some(service) = service.upgrade() else {
            return;
        };
        titles.pass(&service, wake);
        service.agent_files.settle(Instant::now());
        drop(service);
        let until = Instant::now() + INTERVAL;
        let Ok(mut guard) = wake.wait.lock() else {
            return;
        };
        // Other reads wake the same wait, so it waits on until the pass is due.
        while !wake.moves.waiting() {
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

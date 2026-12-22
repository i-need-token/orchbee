//! The titles of the conversations the Agents in the Session's terminals hold, read on a thread of
//! the process observer's own so that a large or slow record never holds back a sample.
//!
//! Every two seconds the thread takes each published Agent run on this machine whose records this
//! build locates, Claude Code, Codex and Antigravity, and locates the record the run writes now:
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
//! its title, as does one whose Agent the Session saw leave, at once. Only the titles are kept, in
//! memory, by Presentation; nothing here logs, persists or notifies them.

use super::{LocalTerminalService, Wake};
use crate::session_coordinator::{
    ConversationTitleReader, RecordMemory, RunProbe, locate_conversation,
};
use orchbee_workbench_protocol::{
    AgentConversation, AgentConversationAbsence, PresentationBinding,
    PresentationConversationTitle, TerminalPresentationId,
};
use std::{
    collections::{HashMap, HashSet},
    io,
    path::{Path, PathBuf},
    sync::{Mutex, PoisonError, Weak, atomic::Ordering},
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
    /// The run's process and its creation time.
    anchor: (u32, u64),
    memory: RecordMemory,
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

impl Run {
    fn new(binding: PresentationBinding, anchor: (u32, u64)) -> Self {
        Self {
            binding,
            anchor,
            memory: RecordMemory::default(),
            located: None,
            conversation: None,
            title: None,
        }
    }

    /// Locates the run's record when that is due and reads its title.
    fn read(&mut self, probe: &RunProbe, home: &Path, now: Instant) {
        let wait = if self.conversation.is_some() {
            RELOCATE_AFTER
        } else {
            INTERVAL
        };
        if self
            .located
            .is_none_or(|at| now.saturating_duration_since(at) >= wait)
        {
            self.located = Some(now);
            match locate_conversation(probe, None, &mut self.memory) {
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
                        return;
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
                    reason: AgentConversationAbsence::NotStarted | AgentConversationAbsence::Deleted,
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
    }
}

impl Titles {
    /// One pass: reads every Agent run's title and publishes each Presentation's.
    fn pass(&mut self, service: &LocalTerminalService, wake: &Wake) {
        let moved = wake.moves.take();
        let probes = match service.coordinator.lock() {
            Ok(coordinator) => coordinator.conversation_probes(),
            Err(_) => None,
        };
        let Some(probes) = probes else {
            return;
        };
        let Some(home) = std::env::home_dir() else {
            return;
        };
        self.runs.retain(|presentation, run| {
            probes.iter().any(|(id, binding, probe)| {
                id == presentation
                    && *binding == run.binding
                    && (probe.anchor.pid, probe.anchor.created) == run.anchor
            })
        });
        let now = Instant::now();
        for (presentation, binding, probe) in &probes {
            if wake.stop.load(Ordering::Acquire) {
                return;
            }
            let run = self.runs.entry(presentation.clone()).or_insert_with(|| {
                Run::new(binding.clone(), (probe.anchor.pid, probe.anchor.created))
            });
            if moved.contains(presentation) {
                run.located = None;
            }
            run.read(probe, &home, now);
        }
        let Ok(mut coordinator) = service.coordinator.lock() else {
            return;
        };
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

/// Reads the titles every [`INTERVAL`] until the observer stops.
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

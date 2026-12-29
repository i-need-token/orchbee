//! Answers questions about the files the Agents keep in one home folder, on the thread that asks.
//! Between two answers about the same subject it keeps what spares it reading the same again, and
//! nothing once nobody has asked about it for a while.

use crate::{
    Answer, Location, Question, antigravity_taken, locate, locate_known, records::RecordMemory,
};
use orchbee_workbench_protocol::{
    AgentConversation, AgentConversationAbsence as Absence, AgentConversationPlace,
    AgentConversationPresence as Presence,
};
use std::{
    collections::HashMap,
    path::{Path, PathBuf},
    sync::{Arc, Mutex, PoisonError},
    time::{Duration, Instant},
};

/// How long what is kept of a subject outlasts the last question about it.
const KEPT: Duration = Duration::from_secs(60);

/// Reads the files of the Agents of one home folder.
#[derive(Debug, Default)]
pub struct Reader {
    /// None where the account has none, whose Agents keep nothing.
    home: Option<PathBuf>,
    kept: Mutex<HashMap<String, Kept>>,
}

/// What is kept of one subject, for whoever asks about it.
#[derive(Debug)]
struct Kept {
    asked: Instant,
    memory: Arc<Mutex<Memory>>,
}

/// What spares reading the same again.
#[derive(Debug, Default)]
struct Memory {
    records: RecordMemory,
}

impl Reader {
    #[must_use]
    pub fn new(home: Option<PathBuf>) -> Self {
        Self {
            home,
            kept: Mutex::default(),
        }
    }

    /// What the files say to `question` now. Call it with no lock held: it lists folders, reads files
    /// and may ask the system about the processes the question names.
    #[must_use]
    pub fn answer(&self, question: &Question) -> Answer {
        let Some(home) = &self.home else {
            return nothing(question);
        };
        let memory = self.memory(question.subject());
        let mut memory = memory.lock().unwrap_or_else(PoisonError::into_inner);
        answer(home, question, &mut memory)
    }

    /// Forgets everything, as once nobody asks any more.
    pub fn forget(&self) {
        self.kept
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .clear();
    }

    fn memory(&self, subject: String) -> Arc<Mutex<Memory>> {
        let now = Instant::now();
        let mut kept = self.kept.lock().unwrap_or_else(PoisonError::into_inner);
        kept.retain(|_, kept| now.saturating_duration_since(kept.asked) < KEPT);
        let kept = kept.entry(subject).or_insert_with(|| Kept {
            asked: now,
            memory: Arc::default(),
        });
        kept.asked = now;
        Arc::clone(&kept.memory)
    }
}

fn answer(home: &Path, question: &Question, memory: &mut Memory) -> Answer {
    match question {
        Question::Record { probe, subagent } => {
            let subagent = subagent.as_deref();
            let mut location = locate(home, probe, subagent, &mut memory.records);
            let shared = location.found.as_ref().filter(|found| found.shared);
            if let (None, Some(found), AgentConversation::Located { also_open_in, .. }) =
                (subagent, shared, &mut location.conversation)
            {
                let taken = antigravity_taken(home, &found.conversation.conversation_id, &[]);
                *also_open_in = taken.then_some(AgentConversationPlace::Outside {});
            }
            Answer::Record { location }
        }
        Question::Known {
            conversation,
            subagent,
        } => Answer::Known {
            conversation: locate_known(
                home,
                conversation,
                Presence::Left,
                subagent.as_deref(),
                &mut memory.records,
            ),
        },
    }
}

/// The answer to `question` where there is no file.
const fn nothing(question: &Question) -> Answer {
    match question {
        Question::Record { .. } => Answer::Record {
            location: Location {
                conversation: AgentConversation::Absent {
                    reason: Absence::NotFound,
                },
                found: None,
                recorded: false,
            },
        },
        Question::Known { .. } => Answer::Known { conversation: None },
    }
}

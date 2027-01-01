//! Answers questions about the files the Agents keep in one home folder, on the thread that asks.
//! Between two answers about the same subject it keeps what spares it reading the same again, and
//! nothing once nobody has asked about it for a while.

use crate::{
    Agent, Answer, Location, OpenConversation, Question, RunProbe, SideExchange, Titled,
    antigravity::{
        commands,
        run_files::{RunReader, run_starting, starts_apart},
        settings,
        written::AnswerReader,
    },
    antigravity_open, antigravity_opened, antigravity_taken,
    conversations::{SideReader, earlier},
    locate, locate_known,
    records::RecordMemory,
    sessions::{sessions_as_of, unix_now},
    titles::TitleMemory,
};
use orchbee_workbench_protocol::{
    AgentCommandList, AgentConversation, AgentConversationAbsence as Absence,
    AgentConversationList, AgentConversationPlace, AgentConversationPresence as Presence,
    AgentConversationProvider,
};
use std::{
    collections::HashMap,
    path::{Path, PathBuf},
    sync::{Arc, Mutex, PoisonError},
    time::{Duration, Instant},
};

/// How long the conversation a run has open is taken for the open one, while its record does not hold
/// the side question looked for.
const RELOCATE_AFTER: Duration = Duration::from_secs(1);
/// How long where a record was read last is kept, which spares reading the whole again who asks after
/// a pause.
const PLACES_KEPT: Duration = Duration::from_secs(60);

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
    /// How long it stays after that.
    stays: Duration,
    memory: Arc<Mutex<Memory>>,
}

/// What spares reading the same again. Each subject uses the one part that its question is about.
#[derive(Debug, Default)]
struct Memory {
    records: RecordMemory,
    title: TitleMemory,
    run: RunReader,
    written: AnswerReader,
    side: Side,
}

/// The side question beside the conversation a run has open.
#[derive(Debug, Default)]
struct Side {
    /// When that conversation was looked for last, and which it was, if any. A side question asked
    /// before the first message opens one that has no record of its own.
    open: Option<(Instant, Option<String>)>,
    reader: SideReader,
}

impl Side {
    /// The question the screen of the run `probe` shows as `shown`, as the record holds it.
    fn read(&mut self, home: &Path, probe: &RunProbe, shown: &str) -> Option<SideExchange> {
        let known = self.asked(home, shown);
        let stands = |(looked, _): &(Instant, Option<String>)| looked.elapsed() < RELOCATE_AFTER;
        if known.is_some() || self.open.as_ref().is_some_and(stands) {
            return known;
        }
        let open = antigravity_open(home, probe).ok().flatten();
        let open = open.map(|open| open.conversation.conversation_id);
        self.open = Some((Instant::now(), open));
        self.asked(home, shown)
    }

    fn asked(&mut self, home: &Path, shown: &str) -> Option<SideExchange> {
        let open = self.open.as_ref()?.1.as_deref()?;
        (self.reader.read(home, open)).filter(|exchange| exchange.asks(shown))
    }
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
        let memory = self.memory(question);
        let mut memory = memory.lock().unwrap_or_else(PoisonError::into_inner);
        answer(home, question, &mut memory)
    }

    /// Forgets what nobody has asked about for a while, as each answer does too.
    pub fn settle(&self) {
        settle(&mut self.kept.lock().unwrap_or_else(PoisonError::into_inner));
    }

    /// Forgets everything, as once nobody asks any more.
    pub fn forget(&self) {
        self.kept
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .clear();
    }

    fn memory(&self, question: &Question) -> Arc<Mutex<Memory>> {
        let mut kept = self.kept.lock().unwrap_or_else(PoisonError::into_inner);
        settle(&mut kept);
        let kept = kept.entry(question.subject()).or_insert_with(|| Kept {
            asked: Instant::now(),
            // What was read of a side question holds its words.
            stays: match question {
                Question::Side { .. } => question.outlasts(),
                _ => PLACES_KEPT,
            },
            memory: Arc::default(),
        });
        kept.asked = Instant::now();
        Arc::clone(&kept.memory)
    }
}

fn settle(kept: &mut HashMap<String, Kept>) {
    kept.retain(|_, kept| kept.asked.elapsed() < kept.stays);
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
        Question::Title { probe } => Answer::Title {
            title: (memory.title).of_run(home, probe, &mut memory.records),
        },
        Question::KnownTitle { conversation } => Answer::Title {
            title: (memory.title).of_known(home, conversation, &mut memory.records),
        },
        Question::Run {
            agent,
            anchor,
            patient,
        } => Answer::Run {
            starting: run_starting(*anchor),
            files: memory.run.read(home, *agent, *anchor, *patient),
        },
        Question::Open { probe, wanted } => {
            let (open, deleted) = antigravity_opened(home, probe, wanted.as_deref());
            Answer::Open { open, deleted }
        }
        // What cannot be read this time is read the next.
        Question::Written { conversation } => Answer::Written {
            answer: (conversation.provider == AgentConversationProvider::Antigravity)
                .then(|| memory.written.read(home, &conversation.conversation_id))
                .and_then(|read| read.ok().flatten()),
        },
        Question::Side { probe, shown } => Answer::Side {
            exchange: memory.side.read(home, probe, shown),
        },
        Question::Earlier { provider, folder } => {
            let conversations = earlier(home, *provider, folder);
            // Only Antigravity's locks tell which are open.
            let open = if *provider == AgentConversationProvider::Antigravity {
                (conversations.conversations.iter())
                    .filter(|row| antigravity_taken(home, &row.id, &[]))
                    .map(|row| row.id.clone())
                    .collect()
            } else {
                Vec::new()
            };
            Answer::Earlier {
                conversations,
                open,
            }
        }
        Question::Commands { agent, folder } => Answer::Commands {
            commands: match agent {
                Agent::Antigravity => commands::own(home, Path::new(folder)),
                _ => no_commands(),
            },
        },
        Question::Model { agent, settings } => match agent {
            Agent::Antigravity => Answer::Model {
                model: settings::model(home, settings.as_deref()),
                lists: starts_apart(home),
            },
            _ => Answer::Model {
                model: None,
                lists: false,
            },
        },
        Question::Sessions { asked, runs } => {
            let sessions = sessions_as_of(home, *asked, runs);
            Answer::Sessions {
                read: unix_now(),
                sessions,
            }
        }
    }
}

/// The list of an Agent whose commands nothing here reads.
const fn no_commands() -> AgentCommandList {
    AgentCommandList {
        commands: Vec::new(),
        partial: true,
    }
}

/// The answer to `question` where there is no file.
fn nothing(question: &Question) -> Answer {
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
        Question::Title { .. } | Question::KnownTitle { .. } => Answer::Title {
            title: Titled::default(),
        },
        Question::Run { anchor, .. } => Answer::Run {
            starting: run_starting(*anchor),
            files: None,
        },
        Question::Open { .. } => Answer::Open {
            open: OpenConversation::Untold,
            deleted: false,
        },
        Question::Written { .. } => Answer::Written { answer: None },
        Question::Side { .. } => Answer::Side { exchange: None },
        Question::Earlier { .. } => Answer::Earlier {
            conversations: AgentConversationList {
                conversations: Vec::new(),
                more: false,
            },
            open: Vec::new(),
        },
        Question::Commands { .. } => Answer::Commands {
            commands: no_commands(),
        },
        Question::Model { .. } => Answer::Model {
            model: None,
            lists: false,
        },
        Question::Sessions { runs, .. } => Answer::Sessions {
            read: unix_now(),
            sessions: vec![None; runs.len()],
        },
    }
}

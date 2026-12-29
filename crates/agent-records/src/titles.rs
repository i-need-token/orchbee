//! The title of the conversation a run is in, for who names the run's terminal by it. Of the record
//! the run writes and the Agent's own title file it reads only what the title needs. The record is
//! looked for at every read until there is one and every ten seconds then, since a person can start
//! another conversation in the same run, and at once where its asker knows something else of the run
//! than before. A title stands until another can be told: a record that cannot be found or read for a
//! moment takes none away.

use crate::{
    Found, RunProbe, comes_back, conversations::TitleReader, locate, locate_known,
    records::RecordMemory, run::identity,
};
use orchbee_workbench_protocol::{
    AgentConversation, AgentConversationAbsence as Absence, AgentConversationName,
    AgentConversationPresence, PresentationConversationTitle,
};
use serde::{Deserialize, Serialize};
use std::{
    path::{Path, PathBuf},
    time::{Duration, Instant},
};

/// How long a located record stands before the run's record is looked for again.
const RELOCATE_AFTER: Duration = Duration::from_secs(10);

/// What is told of the title of a run's conversation, or of one that an Agent comes back to.
#[derive(Clone, Debug, Default, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Titled {
    /// The conversation it is about; none where the run is in none, or nothing tells in which.
    pub conversation: Option<String>,
    /// Whether that conversation has `title`, or none without it. Where not, no read could tell it yet.
    pub known: bool,
    pub title: Option<PresentationConversationTitle>,
    /// The conversation the run was found in.
    pub found: Option<Found>,
    /// Whether the run still comes back to a conversation.
    pub returning: bool,
}

/// What is kept between two reads of the title of one run or conversation.
#[derive(Debug, Default)]
pub(crate) struct TitleMemory {
    located: Option<Located>,
    reading: Option<Reading>,
    told: Titled,
}

/// When a run's record was looked for last, and what its asker knew by then of where the run is.
#[derive(Debug)]
struct Located {
    at: Instant,
    found: Option<Found>,
    returns: Option<AgentConversationName>,
}

/// The record a title is read from.
#[derive(Debug)]
struct Reading {
    record: PathBuf,
    reader: TitleReader,
}

impl TitleMemory {
    /// The title of the conversation the run of `probe` is in or comes back to, as far as the files of
    /// the home folder `home` tell it now.
    pub(crate) fn of_run(
        &mut self,
        home: &Path,
        probe: &RunProbe,
        records: &mut RecordMemory,
    ) -> Titled {
        let stands = self.located.as_ref().is_some_and(|located| {
            self.reading.is_some()
                && probe.returns.is_none()
                && located.returns.is_none()
                && located.found == probe.found
                && located.at.elapsed() < RELOCATE_AFTER
        });
        if !stands {
            let location = locate(home, probe, None, records);
            self.located = Some(Located {
                at: Instant::now(),
                found: location.found.clone().or_else(|| probe.found.clone()),
                returns: probe.returns.clone(),
            });
            self.told.found = location.found;
            self.told.returning = comes_back(&location.conversation);
            self.go_to(location.conversation);
        }
        self.read(home)
    }

    /// The title of `conversation`, whose Agent is not in it.
    pub(crate) fn of_known(
        &mut self,
        home: &Path,
        conversation: &AgentConversationName,
        records: &mut RecordMemory,
    ) -> Titled {
        let presence = AgentConversationPresence::Returning;
        let known = locate_known(home, conversation, presence, None, records);
        self.go_to(known.unwrap_or(AgentConversation::Absent {
            reason: Absence::Returning,
        }));
        self.read(home)
    }

    /// Takes `conversation` for the one whose title is told.
    fn go_to(&mut self, conversation: AgentConversation) {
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
                    return;
                };
                let same = self.told.conversation.as_ref() == Some(&conversation_id)
                    && (self.reading.as_ref()).is_some_and(|reading| reading.record == record);
                if !same {
                    self.reading = Some(Reading {
                        record,
                        reader: TitleReader::new(provider),
                    });
                    // Another conversation's title never names this one.
                    self.tell(Some(conversation_id), false);
                }
            }
            // Before its first message, a conversation has no record and no title, and none is left
            // of one that was deleted.
            AgentConversation::Absent {
                reason: Absence::NotStarted | Absence::Returning | Absence::Deleted,
            } => {
                self.reading = None;
                self.tell(None, true);
            }
            AgentConversation::Absent { .. } => {}
        }
    }

    /// Tells no title of `conversation`, which is `known` or has yet to be read.
    fn tell(&mut self, conversation: Option<String>, known: bool) {
        self.told.conversation = conversation;
        self.told.known = known;
        self.told.title = None;
    }

    fn read(&mut self, home: &Path) -> Titled {
        let Self { reading, told, .. } = self;
        if let (Some(reading), Some(id)) = (reading, &told.conversation)
            && let Ok(Some(title)) = reading.reader.read(home, id, &reading.record)
        {
            told.title = title;
            told.known = true;
        }
        told.clone()
    }
}

impl Titled {
    /// Whether it names nothing but what this contract carries.
    pub(crate) fn valid(&self) -> bool {
        self.conversation.as_deref().is_none_or(identity)
            && (self.title.is_none() || self.known && self.conversation.is_some())
    }
}

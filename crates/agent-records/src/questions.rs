//! What a program on another machine asks about the files the Agents keep on this one, and what it is
//! told, as the JSON that both ends of one build exchange: `orchbee-server` asks for the Agents
//! whose terminals run on another machine, and the `orchbee-files` process there answers. The
//! Server puts the same questions to a [`Reader`](crate::Reader) of its own for the Agents of its
//! computer. A question is about one run, one conversation or one folder, or about all runs of one
//! Agent, and what is told of a conversation's content goes only to who asked.

use crate::{
    Agent, Found, Location, OpenConversation, RunAnchor, RunFiles, RunProbe, Seen, SessionSource,
    SideExchange, Titled, WrittenAnswer, run::identity, sessions::unix_now,
};
use orchbee_workbench_protocol::{
    AgentCommandList, AgentConversation, AgentConversationList, AgentConversationName,
    AgentConversationPlace, AgentConversationProvider, MAXIMUM_AGENT_CONVERSATION_ID_BYTES,
    agent_written_answer,
};
use serde::{Deserialize, Serialize};
use std::{collections::HashSet, time::Duration};

#[cfg(test)]
mod tests;

/// The most bytes the JSON of an answer has, which no answer comes near: what each kind holds is
/// bounded where it is read.
pub const MAXIMUM_ANSWER_BYTES: usize = 2 * 1024 * 1024;

/// A question, and how long its asker wants to hear of each change of its answer.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Ask {
    pub question: Question,
    /// In milliseconds; zero for the answer as it is now and no other.
    pub lasts: u32,
}

/// What can be asked.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum Question {
    /// Which conversation the run of `probe` is in, and the record it writes there, or that of the
    /// conversation's subagent `subagent`.
    Record {
        probe: Box<RunProbe>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        subagent: Option<String>,
    },
    /// The record of `conversation`, or that of its subagent `subagent`, while its Agent is not in it;
    /// the asker says where that one is instead.
    Known {
        conversation: AgentConversationName,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        subagent: Option<String>,
    },
    /// The title of the conversation the run of `probe` is in or comes back to.
    Title { probe: Box<RunProbe> },
    /// The title of `conversation`, which its Agent comes back to and does not run yet.
    KnownTitle { conversation: AgentConversationName },
    /// What the own files of the run `anchor` of `agent` say of it. Which log is the run's can take a
    /// while to find, which an asker who is not `patient` puts off while the run only starts.
    Run {
        agent: Agent,
        anchor: RunAnchor,
        patient: bool,
    },
    /// Which conversation the run of `probe` has open this moment, for who takes it to `wanted`.
    Open {
        probe: Box<RunProbe>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        wanted: Option<String>,
    },
    /// The answer that is being written in `conversation`.
    Written { conversation: AgentConversationName },
    /// The question asked beside the conversation that the run of `probe` has open, where that is the
    /// one its screen shows as `shown`.
    Side { probe: Box<RunProbe>, shown: String },
    /// The conversations `provider` held in `folder`.
    Earlier {
        provider: AgentConversationProvider,
        folder: String,
    },
    /// The commands of the person's own that `agent` takes in `folder`.
    Commands { agent: Agent, folder: String },
    /// The model a run of `agent` starts with by its settings, or by `settings`, the value the
    /// person has it started with in their place.
    Model {
        agent: Agent,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        settings: Option<String>,
    },
    /// Which session each of `runs` holds, which are all there are of one Agent on that machine,
    /// for who opens it again later. [`Question::sessions`] makes it.
    Sessions {
        /// The asker's clock, by which it tells what it saw, in Unix milliseconds.
        asked: u64,
        runs: Vec<(RunProbe, Seen)>,
    },
}

/// What is told.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum Answer {
    Record {
        location: Location,
    },
    /// None for a conversation without a record.
    Known {
        conversation: Option<AgentConversation>,
    },
    /// Of both questions about a title.
    Title {
        title: Titled,
    },
    Run {
        /// Whether the run started so lately that its files may not say anything of it yet.
        starting: bool,
        files: Option<RunFiles>,
    },
    Open {
        open: OpenConversation,
        /// Whether the person deleted the conversation wanted, or without one the open one.
        deleted: bool,
    },
    /// None while none is being written.
    Written {
        answer: Option<WrittenAnswer>,
    },
    /// The answer told last goes on after its first `from` bytes, which are all it had, with `text`.
    /// Only the way between two machines has this one: see [`Answer::since`].
    Gained {
        from: usize,
        text: String,
    },
    /// None while no record holds the question.
    Side {
        exchange: Option<SideExchange>,
    },
    Earlier {
        /// Without where each is open.
        conversations: AgentConversationList,
        /// Those of them that a run on that machine has open, as far as its locks tell.
        open: Vec<String>,
    },
    Commands {
        /// Without those built into the Agent.
        commands: AgentCommandList,
    },
    Model {
        /// None where the settings name none.
        model: Option<String>,
        /// Whether the Agent may be started for a list of its models, which must not touch what others
        /// of its runs work in.
        lists: bool,
    },
    Sessions {
        /// The clock of the Agents' machine once their files were read, in Unix milliseconds.
        read: u64,
        /// One for each run asked about, in their order; none where the files tell none.
        sessions: Vec<Option<(SessionSource, String)>>,
    },
}

impl Question {
    /// Which session each of `runs` holds, which are all there are of one Agent on a machine. What
    /// they say of each other is left out, as the answering end finds it again.
    #[must_use]
    pub fn sessions(mut runs: Vec<(RunProbe, Seen)>) -> Self {
        let asked_about: HashSet<(u32, u64)> = (runs.iter())
            .flat_map(|(probe, _)| &probe.processes)
            .map(|process| (process.pid, process.created))
            .collect();
        for (probe, _) in &mut runs {
            let others = &mut probe.others;
            others.retain(|other| !asked_about.contains(&(other.pid, other.created)));
        }
        Self::Sessions {
            asked: unix_now(),
            runs,
        }
    }

    /// What it is about. Two questions about the same differ only in what their asker knew by then, so
    /// the later one stands for both.
    #[must_use]
    pub fn subject(&self) -> String {
        let of = |subagent: &Option<String>| subagent.clone().unwrap_or_default();
        let run =
            |agent: Agent, RunAnchor { pid, created }| format!("{} {pid} {created}", agent.id());
        match self {
            Self::Record { probe, subagent } => {
                format!("record {} {}", run(probe.agent, probe.anchor), of(subagent))
            }
            Self::Known {
                conversation,
                subagent,
            } => format!("known {} {}", named(conversation), of(subagent)),
            Self::Title { probe } => format!("title {}", run(probe.agent, probe.anchor)),
            Self::KnownTitle { conversation } => format!("known title {}", named(conversation)),
            Self::Run { agent, anchor, .. } => format!("run {}", run(*agent, *anchor)),
            Self::Open { probe, .. } => format!("open {}", run(probe.agent, probe.anchor)),
            Self::Written { conversation } => format!("written {}", named(conversation)),
            Self::Side { probe, .. } => format!("side {}", run(probe.agent, probe.anchor)),
            Self::Earlier { provider, folder } => {
                format!("earlier {} {folder}", Agent::of(*provider).id())
            }
            Self::Commands { agent, folder } => format!("commands {} {folder}", agent.id()),
            Self::Model { agent, settings } => {
                format!("model {} {}", agent.id(), of(settings))
            }
            Self::Sessions { runs, .. } => {
                let agent = runs.first().map_or("", |(probe, _)| probe.agent.id());
                format!("sessions {agent}")
            }
        }
    }

    /// Whether its answer can change while the question is the same. Which sessions runs hold is
    /// told by what their asker saw of them, so a later answer takes a later question.
    #[must_use]
    pub const fn goes_on(&self) -> bool {
        !matches!(self, Self::Sessions { .. })
    }

    /// How long to wait before the files are looked at again for who goes on asking.
    #[must_use]
    pub const fn pause(&self) -> Duration {
        Duration::from_millis(match self {
            Self::Title { .. } | Self::KnownTitle { .. } => 2000,
            Self::Record { .. }
            | Self::Known { .. }
            | Self::Open { .. }
            | Self::Earlier { .. }
            | Self::Commands { .. }
            | Self::Model { .. }
            | Self::Sessions { .. } => 1000,
            Self::Run { .. } | Self::Side { .. } => 250,
            Self::Written { .. } => 100,
        })
    }

    /// How long what was read for it is kept once nobody asks any more: words of a conversation for no
    /// longer than two who ask in turn may be apart.
    #[must_use]
    pub const fn outlasts(&self) -> Duration {
        match self {
            Self::Written { .. } | Self::Side { .. } => Duration::from_secs(1),
            // Who names terminals asks for one run after another, some of which take a while to read.
            Self::Title { .. } | Self::KnownTitle { .. } => Duration::from_secs(20),
            // Who saves them asks every half a minute at the latest.
            Self::Sessions { .. } => Duration::from_secs(90),
            _ => Duration::from_secs(5),
        }
    }
}

/// `conversation` as a subject names it.
fn named(conversation: &AgentConversationName) -> String {
    let AgentConversationName {
        provider,
        conversation_id,
    } = conversation;
    format!("{} {conversation_id}", Agent::of(*provider).id())
}

impl Answer {
    /// Whether it is one to `question` that holds nothing but what this contract carries. The asker
    /// takes no other from another machine.
    #[must_use]
    pub fn answers(&self, question: &Question) -> bool {
        let own = |probe: &RunProbe, found: &Option<Found>| {
            (found.as_ref()).is_none_or(|found| {
                Some(found.conversation.provider) == probe.agent.recorded()
                    && identity(&found.conversation.conversation_id)
            })
        };
        match (question, self) {
            (Question::Record { probe, subagent }, Self::Record { location }) => {
                carried(&location.conversation, subagent.as_deref()) && own(probe, &location.found)
            }
            (Question::Title { probe }, Self::Title { title }) => {
                title.valid() && own(probe, &title.found)
            }
            (Question::KnownTitle { conversation }, Self::Title { title }) => {
                let id = title.conversation.as_ref();
                title.valid() && id.is_none_or(|id| *id == conversation.conversation_id)
            }
            (
                Question::Known {
                    conversation: asked,
                    subagent,
                },
                Self::Known { conversation },
            ) => {
                let whose = subagent.as_deref().unwrap_or(&asked.conversation_id);
                (conversation.as_ref()).is_none_or(|known| carried(known, Some(whose)))
            }
            (Question::Open { .. }, Self::Open { open, .. }) => match open {
                OpenConversation::Conversation(id) => identity(id),
                _ => true,
            },
            (Question::Written { .. }, Self::Written { answer }) => {
                (answer.as_ref()).is_none_or(|answer| agent_written_answer(&answer.text))
            }
            (
                Question::Earlier { .. },
                Self::Earlier {
                    conversations: list,
                    open,
                },
            ) => {
                list.valid()
                    && list.conversations.iter().all(|row| row.open_in.is_none())
                    && (open.iter()).all(|id| list.conversations.iter().any(|row| row.id == *id))
            }
            (Question::Commands { .. }, Self::Commands { commands }) => commands.valid(),
            // Whether an id is one its Agent takes, who opens the session again knows.
            (Question::Sessions { runs, .. }, Self::Sessions { sessions, .. }) => {
                let bounded = 1..=MAXIMUM_AGENT_CONVERSATION_ID_BYTES;
                sessions.len() == runs.len()
                    && (sessions.iter().flatten()).all(|(_, id)| bounded.contains(&id.len()))
            }
            (Question::Run { .. }, Self::Run { .. })
            | (Question::Side { .. }, Self::Side { .. })
            | (Question::Model { .. }, Self::Model { .. }) => true,
            _ => false,
        }
    }

    /// What tells it to who was told `last` of the same before, shorter than it is itself: what an
    /// answer under way gained since. None where it is told whole.
    #[must_use]
    pub fn since(&self, last: Option<&Self>) -> Option<Self> {
        let (Self::Written { answer: Some(now) }, Some(Self::Written { answer: Some(last) })) =
            (self, last)
        else {
            return None;
        };
        let gained = now.text.strip_prefix(last.text.as_str());
        (gained.filter(|_| now.step == last.step)).map(|gained| Self::Gained {
            from: last.text.len(),
            text: gained.to_owned(),
        })
    }

    /// The answer it tells to who was told `last` before; none where it goes on from another one.
    #[must_use]
    pub fn onto(self, last: Option<&Self>) -> Option<Self> {
        let Self::Gained { from, text } = self else {
            return Some(self);
        };
        let Some(Self::Written { answer: Some(last) }) = last else {
            return None;
        };
        (last.text.len() == from).then(|| Self::Written {
            answer: Some(WrittenAnswer {
                step: last.step,
                text: format!("{}{text}", last.text),
            }),
        })
    }
}

/// Whether `conversation` can be told as it is: the one `whose` names, where one is asked for by
/// name, and open in no terminal of the asker's, which only the asker knows.
fn carried(conversation: &AgentConversation, whose: Option<&str>) -> bool {
    let named = match conversation {
        AgentConversation::Located {
            conversation_id,
            also_open_in,
            ..
        } => {
            whose.is_none_or(|whose| whose == conversation_id)
                && !matches!(
                    also_open_in,
                    Some(AgentConversationPlace::Presentation { .. })
                )
        }
        AgentConversation::Absent { .. } => true,
    };
    named && conversation.valid()
}

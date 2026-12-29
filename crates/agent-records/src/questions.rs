//! What a program on another machine asks about the files the Agents keep on this one, and what it is
//! told, as the JSON that both ends of one build exchange: `orchbee-server` asks for the Agents
//! whose terminals run on another machine, and the `orchbee-files` process there answers. The
//! Server puts the same questions to a [`Reader`](crate::Reader) of its own for the Agents of its
//! computer. A question is about one run or one conversation, and what is told of a conversation's
//! content goes only to who asked.

use crate::{Agent, Location, RunProbe, run::identity};
use orchbee_workbench_protocol::{
    AgentConversation, AgentConversationName, AgentConversationPlace,
};
use serde::{Deserialize, Serialize};
use std::time::Duration;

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
}

impl Question {
    /// What it is about. Two questions about the same differ only in what their asker knew by then, so
    /// the later one stands for both.
    #[must_use]
    pub fn subject(&self) -> String {
        let of = |subagent: &Option<String>| subagent.clone().unwrap_or_default();
        match self {
            Self::Record { probe, subagent } => {
                let RunProbe { agent, anchor, .. } = &**probe;
                let run = (agent.id(), anchor.pid, anchor.created);
                format!("record {} {} {} {}", run.0, run.1, run.2, of(subagent))
            }
            Self::Known {
                conversation,
                subagent,
            } => format!("known {} {}", named(conversation), of(subagent)),
        }
    }

    /// How long to wait before the files are looked at again for who goes on asking.
    #[must_use]
    pub const fn pause(&self) -> Duration {
        match self {
            Self::Record { .. } | Self::Known { .. } => Duration::from_secs(1),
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
        match (question, self) {
            (Question::Record { probe, subagent }, Self::Record { location }) => {
                let own = probe.agent.recorded();
                carried(&location.conversation, subagent.as_deref())
                    && location.found.as_ref().is_none_or(|found| {
                        Some(found.conversation.provider) == own
                            && identity(&found.conversation.conversation_id)
                    })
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
            (Question::Record { .. } | Question::Known { .. }, _) => false,
        }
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

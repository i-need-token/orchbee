//! The titles of the conversations a page shows. They are asked for once a conversation is shown,
//! live no longer than the page does, and are never written down.

// module-layer: state

use std::collections::{HashMap, HashSet};

use orchbee_files_protocol::{MAXIMUM_USAGE_TITLES, UsageQuestion};
use orchbee_workbench_protocol::WorkbenchPlacement;

use super::count::Member;

/// By the key of the conversation's member.
#[derive(Clone, Debug, Default)]
pub(crate) struct Titles {
    titles: HashMap<String, String>,
    asked: HashSet<String>,
    /// Those without a title and those whose machine did not answer: they are asked for again the
    /// next time it tells its use. It finds the titles of records that it has read.
    missed: Vec<String>,
}

impl Titles {
    pub(crate) fn of(&self, conversation: &str) -> Option<&str> {
        self.titles.get(conversation).map(String::as_str)
    }

    /// The next question to `machine` about those of `shown` that nobody asked for yet, with their
    /// keys in the order of the question.
    pub(crate) fn question<'a>(
        &mut self,
        machine: &WorkbenchPlacement,
        shown: impl Iterator<Item = &'a Member>,
    ) -> Option<(UsageQuestion, Vec<String>)> {
        let mut asks: Option<(&'a String, Vec<String>)> = None;
        let mut keys = Vec::new();
        for member in shown {
            if member.name.is_empty()
                || member.machine.as_ref() != Some(machine)
                || self.asked.contains(&member.key)
            {
                continue;
            }
            let Some(agent) = &member.agent else {
                continue;
            };
            let (of, ids) = asks.get_or_insert_with(|| (agent, Vec::new()));
            // One question is about one Agent; the next one asks for the others.
            if *of != agent || ids.len() == MAXIMUM_USAGE_TITLES {
                continue;
            }
            ids.push(member.name.clone());
            keys.push(member.key.clone());
        }
        let (agent, ids) = asks?;
        self.asked.extend(keys.iter().cloned());
        let agent = agent.clone();
        Some((UsageQuestion::Titles { agent, ids }, keys))
    }

    /// Takes the titles of the conversations `keys`; none when the machine did not answer.
    pub(crate) fn settle(&mut self, keys: Vec<String>, titles: Option<Vec<Option<String>>>) {
        let Some(titles) = titles else {
            self.missed.extend(keys);
            return;
        };
        for (key, title) in keys.into_iter().zip(titles) {
            match title {
                Some(title) => {
                    self.titles.insert(key, title);
                }
                None => {
                    self.titles.remove(&key);
                    self.missed.push(key);
                }
            }
        }
    }

    /// Asks again for those that no title came for.
    pub(crate) fn retry(&mut self) {
        for key in self.missed.drain(..) {
            self.asked.remove(&key);
        }
    }

    /// Asks for every title again once its conversation is shown again: a conversation may have got
    /// one meanwhile. Until then the known ones stay.
    pub(crate) fn rest(&mut self) {
        self.asked.clear();
        self.missed.clear();
    }
}

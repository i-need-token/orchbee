//! The titles of conversations, which the Agents' own files hold. They are read when a Client shows
//! a list of conversations and stay in memory only.

use std::{collections::BTreeSet, path::Path};

use orchbee_agent_records::usage::{self, UsageAgent};
use orchbee_files_protocol::MAXIMUM_USAGE_TITLE_BYTES;

/// Where a conversation's title is to be found.
pub(super) struct Kept {
    pub(super) id: String,
    /// The Agent's folder and the record the conversation lies in.
    pub(super) home: String,
    pub(super) record: String,
}

/// The titles of the conversations `kept` of `agent`, in their order; `None` for one that is not
/// kept or has none.
pub(super) fn titles(agent: Option<UsageAgent>, kept: &[Option<Kept>]) -> Vec<Option<String>> {
    let mut titles = vec![None; kept.len()];
    let Some(agent) = agent else {
        return titles;
    };
    let homes: BTreeSet<&str> = kept.iter().flatten().map(|kept| &*kept.home).collect();
    for home in homes {
        let kept = kept.iter().enumerate();
        let of: Vec<(usize, &Kept)> = kept
            .filter_map(|(index, kept)| Some((index, kept.as_ref()?)))
            .filter(|(_, kept)| kept.home == home)
            .collect();
        let asked: Vec<(&str, &Path)> = of
            .iter()
            .map(|(_, kept)| (&*kept.id, Path::new(&kept.record)))
            .collect();
        let found = usage::titles(agent, Path::new(home), &asked);
        for ((index, _), title) in of.into_iter().zip(found) {
            titles[index] = title.as_deref().and_then(shown);
        }
    }
    titles
}

/// `title` on one line and within its bound; `None` for an empty one.
fn shown(title: &str) -> Option<String> {
    let words: Vec<&str> = title
        .split(|letter: char| letter.is_whitespace() || letter.is_control())
        .filter(|word| !word.is_empty())
        .collect();
    let mut title = words.join(" ");
    title.truncate(title.floor_char_boundary(MAXIMUM_USAGE_TITLE_BYTES));
    (!title.is_empty()).then_some(title)
}

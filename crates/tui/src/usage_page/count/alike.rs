//! What tells folders of one name apart: the folders they lie in.

use std::collections::{HashMap, HashSet};

use super::table::{Member, folders};

/// The names that several members in sight have, each with how many of the folders above them tell
/// those apart.
pub(super) struct Alike<'a>(HashMap<&'a str, usize>);

impl<'a> Alike<'a> {
    pub(super) fn of(members: impl Iterator<Item = &'a Member>) -> Self {
        let mut paths = HashMap::<&str, Vec<&str>>::new();
        for member in members {
            if let Some(path) = &member.path {
                paths.entry(&member.name).or_default().push(path);
            }
        }
        let alike = paths.into_iter().filter(|(_, paths)| paths.len() > 1);
        Self(alike.map(|(name, paths)| (name, telling(&paths))).collect())
    }

    /// Where `member` lies, if another one in sight has its name.
    pub(super) fn place(&self, member: &Member) -> Option<String> {
        let count = self.0.get(member.name.as_str())?;
        Some(above(member.path.as_deref()?, *count)).filter(|place| !place.is_empty())
    }
}

/// The nearest `count` folders above `path`.
fn above(path: &str, count: usize) -> String {
    let folders = folders(path);
    let end = folders.len().saturating_sub(1);
    folders[end.saturating_sub(count)..end].join("/")
}

/// How many folders above them tell `paths` of one name apart, two at least. Some are one folder
/// that the records write in two ways, which no folder above tells apart.
fn telling(paths: &[&str]) -> usize {
    let told = |count: usize| {
        let labels = paths.iter().map(|path| above(path, count).to_lowercase());
        labels.collect::<HashSet<String>>().len()
    };
    let deepest = paths.iter().map(|path| folders(path).len()).max();
    let deepest = deepest.unwrap_or_default().max(2);
    let all = told(deepest);
    (2..deepest)
        .find(|count| told(*count) == all)
        .unwrap_or(deepest)
}

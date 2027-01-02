//! The remotes a repository knows, and which of them a branch is taken from that only remotes have.
//! It reads what Git says of the configuration; whoever asks runs Git.

/// What Git is asked. It exits 1 where the repository knows no remote.
pub(crate) const ASK: [&str; 4] = [
    "config",
    "--null",
    "--get-regexp",
    r"^(remote\..*\.url|checkout\.defaultremote)$",
];

/// The remote that Git itself names a clone's origin.
const USUAL: &str = "origin";

/// Remotes by name, the one to prefer first.
#[derive(Debug, Default, Eq, PartialEq)]
pub(crate) struct Remotes(Vec<String>);

impl Remotes {
    /// Reads the answer to [`ASK`].
    pub(crate) fn parse(answer: &[u8]) -> Self {
        let answer = String::from_utf8_lossy(answer);
        let (mut names, mut preferred) = (Vec::<String>::new(), None);
        for entry in answer.split('\0') {
            let (key, value) = entry.split_once('\n').unwrap_or((entry, ""));
            if let Some(name) = key
                .strip_prefix("remote.")
                .and_then(|key| key.strip_suffix(".url"))
            {
                if !names.iter().any(|known| known == name) {
                    names.push(name.to_owned());
                }
            } else if key == "checkout.defaultremote" {
                preferred = Some(value.to_owned());
            }
        }
        let rank = |name: &String| {
            if Some(name) == preferred.as_ref() {
                0
            } else if name == USUAL {
                1
            } else {
                2
            }
        };
        names.sort_by_key(rank);
        Self(names)
    }

    pub(crate) fn names(&self) -> &[String] {
        &self.0
    }

    /// Splits what follows `refs/remotes/` into the place of its remote among [`Self::names`] and
    /// the branch's name there. A remote's name may itself hold a slash.
    pub(crate) fn split<'r>(&self, reference: &'r str) -> Option<(usize, &'r str)> {
        self.0
            .iter()
            .enumerate()
            .filter_map(|(index, name)| {
                let branch = reference.strip_prefix(name.as_str())?.strip_prefix('/')?;
                Some((index, branch))
            })
            .min_by_key(|(_, branch)| branch.len())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_branch_is_taken_from_the_remote_the_person_prefers_then_from_origin() {
        let remotes = Remotes::parse(
            b"remote.fork.url\nhttps://a\0remote.origin.url\nhttps://b\0remote.fork/old.url\nc\0",
        );
        assert_eq!(remotes.names(), ["origin", "fork", "fork/old"]);
        assert_eq!(remotes.split("fork/old/topic/a"), Some((2, "topic/a")));
        assert_eq!(remotes.split("fork/topic/a"), Some((1, "topic/a")));
        assert_eq!(remotes.split("gone/topic/a"), None);
        let preferring = Remotes::parse(
            b"remote.origin.url\nb\0remote.fork.url\na\0checkout.defaultremote\nfork\0",
        );
        assert_eq!(preferring.names(), ["fork", "origin"]);
        assert_eq!(Remotes::parse(b""), Remotes::default());
    }
}

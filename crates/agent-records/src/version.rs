//! Dotted numeric versions, as an Agent's files name its release and screen rules name theirs.

use serde::{Deserialize, Serialize};
use std::cmp::Ordering;

/// A version of numbers with dots between them, in which zeros at the end mean nothing.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(try_from = "String", into = "String")]
pub struct Version(Vec<u64>);

impl Version {
    /// The version `value` spells, if it holds nothing but numbers and dots.
    #[must_use]
    pub fn parse(value: &str) -> Option<Self> {
        let value = value.trim();
        if value.is_empty() || value.len() > 128 {
            return None;
        }
        let mut parts = value
            .split('.')
            .map(|part| {
                (!part.is_empty() && part.bytes().all(|c| c.is_ascii_digit()))
                    .then(|| part.parse::<u64>().ok())
                    .flatten()
            })
            .collect::<Option<Vec<_>>>()?;
        while parts.last() == Some(&0) {
            parts.pop();
        }
        Some(Self(parts))
    }

    /// The release of a program that has this version, whose three numbers stand also where the last
    /// ones are zero.
    #[must_use]
    pub fn release(&self) -> String {
        let named = self.0.iter().copied();
        let zeros = std::iter::repeat_n(0, 3_usize.saturating_sub(self.0.len()));
        let numbers: Vec<_> = named.chain(zeros).map(|part| part.to_string()).collect();
        numbers.join(".")
    }
}

impl TryFrom<String> for Version {
    type Error = &'static str;

    fn try_from(spelled: String) -> Result<Self, Self::Error> {
        Self::parse(&spelled).ok_or("not a dotted numeric version")
    }
}

impl From<Version> for String {
    fn from(version: Version) -> Self {
        version.release()
    }
}

impl Ord for Version {
    fn cmp(&self, other: &Self) -> Ordering {
        self.0.cmp(&other.0)
    }
}

impl PartialOrd for Version {
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        Some(self.cmp(other))
    }
}

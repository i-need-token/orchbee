//! Defines the Session's catalog of named browser profiles: sets of logins that web pages use,
//! beside the implicit Default profile and the Temporary instances, which the catalog never lists.

use std::fmt;

use serde::{Deserialize, Deserializer, Serialize, Serializer, de};

use super::web_content::breaks_line_or_controls;
use crate::identity::WorkbenchBrowserProfileId;

/// The most named profiles a Session's catalog holds.
pub const MAXIMUM_BROWSER_PROFILES: usize = 64;
/// The most bytes a named profile's name holds.
pub const MAXIMUM_BROWSER_PROFILE_NAME_BYTES: usize = 128;
/// The Default and Temporary profiles' names in every locale Orchbee ships, which no named profile
/// takes in any case.
pub const RESERVED_BROWSER_PROFILE_NAMES: [&str; 4] = ["Default", "Temporary", "默认", "临时"];

/// A named profile of the Session's catalog.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct BrowserProfile {
    /// Whether it is being deleted: no new page takes it while Desktop clears its logins on every
    /// machine, and it leaves the catalog once they are cleared.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub deleting: bool,
    pub name: BrowserProfileName,
    pub profile_id: WorkbenchBrowserProfileId,
}

/// A named profile's name: 1 to [`MAXIMUM_BROWSER_PROFILE_NAME_BYTES`] bytes without control
/// characters or line breaks, neither starting nor ending with whitespace, and never one of
/// [`RESERVED_BROWSER_PROFILE_NAMES`] in any case. A catalog's names differ in more than case.
#[derive(Clone, Debug, Eq, Hash, PartialEq)]
pub struct BrowserProfileName(String);

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct BrowserProfileNameError;

impl fmt::Display for BrowserProfileNameError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(
            formatter,
            "a browser profile's name holds 1 through {MAXIMUM_BROWSER_PROFILE_NAME_BYTES} bytes \
             without control characters, line breaks or surrounding whitespace, and is never \
             Default or Temporary"
        )
    }
}

impl std::error::Error for BrowserProfileNameError {}

impl BrowserProfileName {
    pub fn parse(value: &str) -> Result<Self, BrowserProfileNameError> {
        let surrounded = |character: Option<char>| {
            character.is_some_and(|character| character.is_whitespace() || character == '\u{feff}')
        };
        if value.is_empty()
            || value.len() > MAXIMUM_BROWSER_PROFILE_NAME_BYTES
            || value.chars().any(breaks_line_or_controls)
            || surrounded(value.chars().next())
            || surrounded(value.chars().next_back())
            || RESERVED_BROWSER_PROFILE_NAMES
                .iter()
                .any(|reserved| same_name(reserved, value))
        {
            return Err(BrowserProfileNameError);
        }
        Ok(Self(value.to_owned()))
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }

    /// Whether `other` names this profile: names compare without regard to case.
    #[must_use]
    pub fn names(&self, other: &str) -> bool {
        same_name(&self.0, other)
    }
}

fn same_name(left: &str, right: &str) -> bool {
    left.to_lowercase() == right.to_lowercase()
}

impl Serialize for BrowserProfileName {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.0)
    }
}

impl<'de> Deserialize<'de> for BrowserProfileName {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let value = String::deserialize(deserializer)?;
        Self::parse(&value).map_err(de::Error::custom)
    }
}

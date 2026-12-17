//! Defines a web page as a Panel content: the address it shows, its title, the machine its requests
//! leave from, the browser profile whose logins it uses and what opened it. Its load state, marks
//! and debug connection are volatile and never live here.

use std::fmt;

use serde::{Deserialize, Deserializer, Serialize, Serializer, de};

use super::present;
use crate::identity::{
    TerminalPresentationId, WorkbenchBrowserProfileId, WorkbenchContentId, WorkbenchPlacement,
    WorkbenchTemporaryProfileId,
};

/// The most bytes a web content's address holds.
pub const MAXIMUM_WEB_CONTENT_URL_BYTES: usize = 8 * 1024;
/// The most characters a web content's title holds.
pub const MAXIMUM_WEB_CONTENT_TITLE_LENGTH: usize = 512;

/// A web page, which runs in Desktop on its machine.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WebContent {
    /// Its identity, which a change of machine or profile and a Peek page entering the layout keep.
    pub content_id: WorkbenchContentId,
    /// The machine `localhost` and LAN names resolve on, and every request of the page leaves from.
    pub machine: WorkbenchPlacement,
    /// What opened it, when a terminal or another page did. It may have closed since.
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "present"
    )]
    pub opener: Option<WebContentOpener>,
    /// Whose logins it uses.
    pub profile: WebContentProfile,
    /// The title the page last named, empty while it names none.
    pub title: WebContentTitle,
    /// The address it shows, absent for a new blank page.
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "present"
    )]
    pub url: Option<WebContentUrl>,
}

/// The browser profile a web page uses.
#[derive(Clone, Debug, Eq, Hash, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "lowercase",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum WebContentProfile {
    /// The Session's Default profile, which every page starts in and the catalog never lists.
    Default {},
    /// A named profile of the Session's catalog.
    Named {
        profile_id: WorkbenchBrowserProfileId,
    },
    /// A Temporary profile instance: blank when it starts, shared with the pages opened from it,
    /// and erased once they have all closed.
    Temporary {
        temporary_id: WorkbenchTemporaryProfileId,
    },
}

/// What opened a web page.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "lowercase",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum WebContentOpener {
    /// A terminal, by the Presentation it runs in: a main terminal or a child terminal.
    Terminal {
        presentation_id: TerminalPresentationId,
    },
    /// Another web page.
    Page { content_id: WorkbenchContentId },
}

/// An absolute `http` or `https` address as a browser serializes it: printable ASCII without
/// spaces, a lowercase scheme and a host, at most [`MAXIMUM_WEB_CONTENT_URL_BYTES`] bytes.
#[derive(Clone, Debug, Eq, Hash, PartialEq)]
pub struct WebContentUrl(String);

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct WebContentUrlError;

impl fmt::Display for WebContentUrlError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(
            formatter,
            "a web content's address is an absolute http or https URL of printable ASCII, at most \
             {MAXIMUM_WEB_CONTENT_URL_BYTES} bytes"
        )
    }
}

impl std::error::Error for WebContentUrlError {}

impl WebContentUrl {
    pub fn parse(value: &str) -> Result<Self, WebContentUrlError> {
        let authority = value
            .strip_prefix("https://")
            .or_else(|| value.strip_prefix("http://"));
        let names_host = authority
            .and_then(|rest| rest.bytes().next())
            .is_some_and(|first| !matches!(first, b'/' | b'?' | b'#'));
        if value.len() > MAXIMUM_WEB_CONTENT_URL_BYTES
            || !value.bytes().all(|byte| byte.is_ascii_graphic())
            || !names_host
        {
            return Err(WebContentUrlError);
        }
        Ok(Self(value.to_owned()))
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }

    /// The owned backing capacity of its buffer, an accounting surface for retained-ledger
    /// budgets.
    #[must_use]
    pub fn owned_capacity(&self) -> usize {
        self.0.capacity()
    }

    /// The address without its query and fragment, as layouts, status lines, cards, diagnostics
    /// and exports show it.
    #[must_use]
    pub fn without_query(&self) -> &str {
        self.0
            .find(['?', '#'])
            .map_or(self.0.as_str(), |end| &self.0[..end])
    }
}

impl Serialize for WebContentUrl {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.0)
    }
}

impl<'de> Deserialize<'de> for WebContentUrl {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let value = String::deserialize(deserializer)?;
        Self::parse(&value).map_err(de::Error::custom)
    }
}

/// A web page's title: at most [`MAXIMUM_WEB_CONTENT_TITLE_LENGTH`] characters without control
/// characters or line breaks, which the page host replaces before reporting it. It may be empty.
#[derive(Clone, Debug, Default, Eq, Hash, PartialEq)]
pub struct WebContentTitle(String);

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct WebContentTitleError;

impl fmt::Display for WebContentTitleError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(
            formatter,
            "a web content's title holds at most {MAXIMUM_WEB_CONTENT_TITLE_LENGTH} characters \
             without control characters or line breaks"
        )
    }
}

impl std::error::Error for WebContentTitleError {}

impl WebContentTitle {
    pub fn parse(value: &str) -> Result<Self, WebContentTitleError> {
        if value.chars().count() > MAXIMUM_WEB_CONTENT_TITLE_LENGTH
            || value.chars().any(breaks_line_or_controls)
        {
            return Err(WebContentTitleError);
        }
        Ok(Self(value.to_owned()))
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

impl Serialize for WebContentTitle {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.0)
    }
}

impl<'de> Deserialize<'de> for WebContentTitle {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let value = String::deserialize(deserializer)?;
        Self::parse(&value).map_err(de::Error::custom)
    }
}

/// A C0 or C1 control character, DEL, or the line and paragraph separators.
pub(super) fn breaks_line_or_controls(character: char) -> bool {
    character.is_control() || matches!(character, '\u{2028}' | '\u{2029}')
}

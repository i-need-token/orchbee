//! Defines a web page as a Panel content: the address it shows, its title, the machine its requests
//! leave from, the browser profile whose logins it uses and what opened it. Its load state, marks
//! and debug connection are volatile and never live here.

use std::fmt;

use serde::{Deserialize, Deserializer, Serialize, Serializer, de, ser::SerializeMap};

mod file_address;
pub use file_address::{WebContentAddress, WebContentFileUrl, WebContentFileUrlError};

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
#[derive(Clone, Debug, Eq, PartialEq, Deserialize)]
#[serde(try_from = "WebContentWire")]
pub struct WebContent {
    /// The address it shows, absent for a new blank page. A Server sends a page that shows a file
    /// only to a Client that reads `workbench-local-pages`.
    pub address: Option<WebContentAddress>,
    /// Its identity, which a change of machine or profile and a Peek page entering the layout keep.
    pub content_id: WorkbenchContentId,
    /// The machine `localhost` and LAN names resolve on, every request of the page leaves from and
    /// whose files it shows.
    pub machine: WorkbenchPlacement,
    /// What opened it, when a terminal or another page did. It may have closed since.
    pub opener: Option<WebContentOpener>,
    /// Whose logins it uses.
    pub profile: WebContentProfile,
    /// The title the page last named, empty while it names none.
    pub title: WebContentTitle,
}

impl Serialize for WebContent {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        let mut map = serializer.serialize_map(None)?;
        map.serialize_entry("contentId", &self.content_id)?;
        if let Some(WebContentAddress::File(file_url)) = &self.address {
            map.serialize_entry("fileUrl", file_url)?;
        }
        map.serialize_entry("machine", &self.machine)?;
        if let Some(opener) = &self.opener {
            map.serialize_entry("opener", opener)?;
        }
        map.serialize_entry("profile", &self.profile)?;
        map.serialize_entry("title", &self.title)?;
        if let Some(WebContentAddress::Web(url)) = &self.address {
            map.serialize_entry("url", url)?;
        }
        map.end()
    }
}

/// The members as they travel, at most one of `url` and `fileUrl` among them.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct WebContentWire {
    content_id: WorkbenchContentId,
    #[serde(default, deserialize_with = "present")]
    file_url: Option<WebContentFileUrl>,
    machine: WorkbenchPlacement,
    #[serde(default, deserialize_with = "present")]
    opener: Option<WebContentOpener>,
    profile: WebContentProfile,
    title: WebContentTitle,
    #[serde(default, deserialize_with = "present")]
    url: Option<WebContentUrl>,
}

impl TryFrom<WebContentWire> for WebContent {
    type Error = &'static str;

    fn try_from(wire: WebContentWire) -> Result<Self, Self::Error> {
        if wire.url.is_some() && wire.file_url.is_some() {
            return Err("both url and fileUrl");
        }
        Ok(Self {
            address: WebContentAddress::named(wire.url, wire.file_url),
            content_id: wire.content_id,
            machine: wire.machine,
            opener: wire.opener,
            profile: wire.profile,
            title: wire.title,
        })
    }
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
        file_address::without_query(&self.0)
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

//! One operation a Client runs on a page: the Server hands it to the Session's page host, which
//! runs it in Desktop, and answers with its result. A Client sends each in a Request stream of its
//! own; the Server runs one at a time per page, and a later one waits within its timeout.

use std::num::NonZeroU32;

use serde::{Deserialize, Deserializer, Serialize, Serializer, de};

use super::super::graphics_base64_bytes;
use super::super::json_fields::deserialize_present;
use crate::{
    ContractError, ProtocolVersion, SessionId, TerminalPresentationId, WebContentFileUrl,
    WebContentUrl, WorkbenchContentId, WorkbenchRequestId,
};

use super::PageLoadId;

/// The longest an operation waits, for the page host, the page or its condition.
pub const MAXIMUM_PAGE_TIMEOUT_MS: u32 = 600_000;
/// The most UTF-8 bytes of text an input or a wait condition carries, and of all the values one
/// `select` picks together.
pub const MAXIMUM_PAGE_INPUT_TEXT_BYTES: usize = 8 * 1024;
/// The most values one `select` picks.
pub const MAXIMUM_PAGE_SELECT_VALUES: usize = 64;
/// The most UTF-8 bytes of a page's snapshot or text.
pub const MAXIMUM_PAGE_READ_BYTES: usize = 1024 * 1024;
/// The most console entries a read returns, the latest ones.
pub const MAXIMUM_PAGE_CONSOLE_ENTRIES: usize = 500;
/// The most UTF-8 bytes of one console entry's text.
pub const MAXIMUM_PAGE_CONSOLE_TEXT_BYTES: usize = 2 * 1024;
/// The most bytes of a screenshot's image.
pub const MAXIMUM_PAGE_SCREENSHOT_BYTES: usize = 16 * 1024 * 1024;
/// The most things a page raised that an operation's answer lists: the first ones.
pub const MAXIMUM_PAGE_RAISED: usize = 16;
/// The most UTF-8 bytes of a dialog's message an answer carries.
pub const MAXIMUM_PAGE_DIALOG_MESSAGE_BYTES: usize = 2 * 1024;
/// A bound above the longest `workbench.page-operation.result`: a screenshot at its largest, in
/// base64, with what the page raised meanwhile and its envelope.
pub const MAXIMUM_ENCODED_PAGE_OPERATION_RESULT_BYTES: usize =
    MAXIMUM_PAGE_SCREENSHOT_BYTES.div_ceil(3) * 4 + 64 * 1024;
const MAXIMUM_PAGE_KEY_BYTES: usize = 64;
const MAXIMUM_PAGE_DEBUG_ENDPOINT_BYTES: usize = 2 * 1024;
const MAXIMUM_PAGE_SCREENSHOT_EXTENT: u32 = 16_384;

/// The terminal an operation comes from, which names its operator; absent for a program outside
/// Orchbee's terminals.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PageCaller {
    pub presentation_id: TerminalPresentationId,
}

/// An element reference `@eN` of a read, by its number: it holds within the load it was read in,
/// and only for the operator it was read by.
#[derive(Clone, Copy, Debug, Eq, Hash, Ord, PartialEq, PartialOrd, Serialize, Deserialize)]
#[serde(transparent)]
pub struct PageElement(NonZeroU32);

impl PageElement {
    #[must_use]
    pub const fn new(value: NonZeroU32) -> Self {
        Self(value)
    }

    #[must_use]
    pub const fn value(self) -> u32 {
        self.0.get()
    }
}

/// Text an input sends or a wait looks for: at most [`MAXIMUM_PAGE_INPUT_TEXT_BYTES`] bytes
/// without control characters other than tab, line feed and carriage return.
#[derive(Clone, Debug, Eq, Hash, PartialEq)]
pub struct PageInputText(String);

impl PageInputText {
    pub fn parse(value: &str) -> Result<Self, ContractError> {
        if value.len() > MAXIMUM_PAGE_INPUT_TEXT_BYTES
            || value
                .chars()
                .any(|character| character.is_control() && !matches!(character, '\t' | '\n' | '\r'))
        {
            return Err(ContractError::InvalidDocument);
        }
        Ok(Self(value.to_owned()))
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

/// A key or key combination as the page host names it, such as `Enter` or `Control+a`: 1 to 64
/// printable ASCII characters without spaces.
#[derive(Clone, Debug, Eq, Hash, PartialEq)]
pub struct PageKey(String);

impl PageKey {
    pub fn parse(value: &str) -> Result<Self, ContractError> {
        if value.is_empty()
            || value.len() > MAXIMUM_PAGE_KEY_BYTES
            || !value.bytes().all(|byte| byte.is_ascii_graphic())
        {
            return Err(ContractError::InvalidDocument);
        }
        Ok(Self(value.to_owned()))
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

/// What a read returns: the page's interactive elements with their references, its visible text,
/// or the errors and warnings its console logged since it loaded.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum PageReadSource {
    Snapshot,
    Text,
    Console,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum PageScrollDirection {
    Up,
    Down,
    Left,
    Right,
}

/// One input action, as a person would make it.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum PageInput {
    Click {
        element: PageElement,
    },
    /// Replace a field's value.
    Fill {
        element: PageElement,
        text: PageInputText,
    },
    /// Type into an element, or into what holds the keyboard without one.
    Type {
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        element: Option<PageElement>,
        text: PageInputText,
    },
    Key {
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        element: Option<PageElement>,
        key: PageKey,
    },
    Hover {
        element: PageElement,
    },
    /// Pick options of a list by value or label: 1 to [`MAXIMUM_PAGE_SELECT_VALUES`] of them, of
    /// at most [`MAXIMUM_PAGE_INPUT_TEXT_BYTES`] together.
    Select {
        element: PageElement,
        values: Vec<PageInputText>,
    },
    /// Scroll an element, or the page without one.
    Scroll {
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        element: Option<PageElement>,
        direction: PageScrollDirection,
    },
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum PageNavigation {
    Url {
        url: WebContentUrl,
    },
    /// To a file of the page's machine. Sent only to a Server, and by one only to a page host, that
    /// lists `workbench-local-pages`.
    File {
        file_url: WebContentFileUrl,
    },
    Back {},
    Forward {},
    Reload {},
}

/// What a wait waits for: the page's load, text on it, or an address it reaches, by a pattern
/// where `*` stands for any characters but `/` and `**` for any.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum PageWaitCondition {
    Load {},
    Text { text: PageInputText },
    Url { pattern: PageInputText },
}

/// One operation.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum PageOperation {
    Read {
        source: PageReadSource,
    },
    /// The page's visible area as an image.
    Screenshot {},
    Send {
        input: PageInput,
    },
    Navigate {
        to: PageNavigation,
    },
    Wait {
        until: PageWaitCondition,
    },
    /// Open a debug connection to the page alone.
    CdpStart {},
    /// Close the page's debug connection.
    CdpClose {},
}

impl PageOperation {
    pub fn validate(&self) -> Result<(), ContractError> {
        match self {
            Self::Send {
                input: PageInput::Select { values, .. },
            } if values.is_empty()
                || values.len() > MAXIMUM_PAGE_SELECT_VALUES
                || values
                    .iter()
                    .map(|value| value.as_str().len())
                    .sum::<usize>()
                    > MAXIMUM_PAGE_INPUT_TEXT_BYTES =>
            {
                Err(ContractError::InvalidDocument)
            }
            _ => Ok(()),
        }
    }

    /// Whether the operation only reads the page and changes nothing: a read, a screenshot or a
    /// wait.
    #[must_use]
    pub const fn reads(&self) -> bool {
        matches!(
            self,
            Self::Read { .. } | Self::Screenshot {} | Self::Wait { .. }
        )
    }

    /// Whether the operation navigates to a file, which only a Server and a page host that list
    /// `workbench-local-pages` read.
    #[must_use]
    pub const fn names_local_pages(&self) -> bool {
        matches!(
            self,
            Self::Navigate {
                to: PageNavigation::File { .. }
            }
        )
    }

    /// Whether `outcome` is one this operation can end with.
    #[must_use]
    pub fn admits(&self, outcome: &PageOperationOutcome) -> bool {
        matches!(outcome, PageOperationOutcome::Failed { .. })
            || match self {
                Self::Read {
                    source: PageReadSource::Snapshot,
                } => matches!(outcome, PageOperationOutcome::Snapshot { .. }),
                Self::Read {
                    source: PageReadSource::Text,
                } => matches!(outcome, PageOperationOutcome::Text { .. }),
                Self::Read {
                    source: PageReadSource::Console,
                } => matches!(outcome, PageOperationOutcome::Console { .. }),
                Self::Screenshot {} => matches!(outcome, PageOperationOutcome::Screenshot { .. }),
                Self::CdpStart {} => {
                    matches!(outcome, PageOperationOutcome::DebugConnection { .. })
                }
                Self::Send { .. }
                | Self::Navigate { .. }
                | Self::Wait { .. }
                | Self::CdpClose {} => {
                    matches!(outcome, PageOperationOutcome::Done {})
                }
            }
    }
}

/// Runs `operation` on the page `content_id` within `timeout_ms`.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PageOperationRequest {
    pub protocol_version: ProtocolVersion,
    pub request_id: WorkbenchRequestId,
    pub session_id: SessionId,
    pub content_id: WorkbenchContentId,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "deserialize_present"
    )]
    pub caller: Option<PageCaller>,
    /// 1 to [`MAXIMUM_PAGE_TIMEOUT_MS`] milliseconds.
    pub timeout_ms: u32,
    pub operation: PageOperation,
}

impl PageOperationRequest {
    pub fn validate(&self) -> Result<(), ContractError> {
        if !(1..=MAXIMUM_PAGE_TIMEOUT_MS).contains(&self.timeout_ms) {
            return Err(ContractError::InvalidDocument);
        }
        self.operation.validate()
    }
}

/// A snapshot's or a text read's text: at most [`MAXIMUM_PAGE_READ_BYTES`] bytes.
#[derive(Clone, Debug, Eq, Hash, PartialEq)]
pub struct PageReadText(String);

impl PageReadText {
    pub fn parse(value: &str) -> Result<Self, ContractError> {
        if value.len() > MAXIMUM_PAGE_READ_BYTES {
            return Err(ContractError::InvalidDocument);
        }
        Ok(Self(value.to_owned()))
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum PageConsoleLevel {
    Error,
    Warning,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PageConsoleEntry {
    pub level: PageConsoleLevel,
    /// At most [`MAXIMUM_PAGE_CONSOLE_TEXT_BYTES`] bytes.
    pub text: String,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub enum PageImageType {
    #[serde(rename = "image/png")]
    Png,
}

/// A debug connection's WebSocket address on this computer's loopback, its token in the first
/// path segment: printable ASCII starting with `ws://127.0.0.1:`, at most 2 KiB.
#[derive(Clone, Debug, Eq, Hash, PartialEq)]
pub struct PageDebugEndpoint(String);

impl PageDebugEndpoint {
    pub fn parse(value: &str) -> Result<Self, ContractError> {
        if value.len() > MAXIMUM_PAGE_DEBUG_ENDPOINT_BYTES
            || !value.starts_with("ws://127.0.0.1:")
            || !value.bytes().all(|byte| byte.is_ascii_graphic())
        {
            return Err(ContractError::InvalidDocument);
        }
        Ok(Self(value.to_owned()))
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

/// A debug connection's token, also sent as `Authorization: Bearer`: 16 to 256 characters of
/// `A–Z`, `a–z`, `0–9`, `-` and `_`.
#[derive(Clone, Debug, Eq, Hash, PartialEq)]
pub struct PageDebugToken(String);

impl PageDebugToken {
    pub fn parse(value: &str) -> Result<Self, ContractError> {
        if !(16..=256).contains(&value.len())
            || !value
                .bytes()
                .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_')
        {
            return Err(ContractError::InvalidDocument);
        }
        Ok(Self(value.to_owned()))
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

macro_rules! text_serde {
    ($($name:ident: $message:literal),+ $(,)?) => {$(
        impl Serialize for $name {
            fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
                serializer.serialize_str(&self.0)
            }
        }
        impl<'de> Deserialize<'de> for $name {
            fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
                let value = String::deserialize(deserializer)?;
                Self::parse(&value).map_err(|_| de::Error::custom($message))
            }
        }
    )+};
}
text_serde!(
    PageInputText: "invalid page input text",
    PageKey: "invalid page key",
    PageReadText: "invalid page read text",
    PageDebugEndpoint: "invalid debug connection address",
    PageDebugToken: "invalid debug connection token",
);

/// Why an operation ended without its result.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum PageOperationFailure {
    /// No page of the Session has that identity.
    ContentUnavailable,
    /// The element reference no longer holds: the page loaded again, rebuilt the element, or the
    /// reference was read by another operator. Read again.
    ElementStale,
    /// The site asks for a login that only a person enters.
    AuthRequired,
    /// The page asks before it is left, and only a person decides.
    PageUnsaved,
    /// The page shows a failure in place of the site.
    PageFailed,
    /// The element is there but could not be acted on before the timeout; the outcome's `cause`
    /// says why it last could not.
    ElementNotActionable,
    /// The input cannot apply to the page: an unknown key, a target that is no select or lacks the
    /// option, several values for a select of one, or a step back or forward with no history.
    InputInvalid,
    /// A dialog the page opened waits for the person, and the page runs nothing until it closes.
    DialogOpen,
    /// No Desktop shows the Session.
    DesktopNotRunning,
    /// The Desktop that showed the Session switched to another one.
    DesktopElsewhere,
    /// The timeout passed before the operation reached the page, or before its condition held;
    /// nothing changed.
    TimedOut,
    /// The page host went away after the operation reached it, or the page did not answer within
    /// the timeout: it may have run. It is never run again on its own.
    OutcomeUnknown,
    /// The setting that lets Agents use web pages is off.
    AgentPagesDisabled,
    Denied,
    Unavailable,
}

/// Why an element last could not be acted on.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum PageElementCause {
    /// It is not shown, or has no size.
    Hidden,
    Disabled,
    /// Another element lies over the point the input would reach.
    Covered,
}

/// How an operation ended.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum PageOperationOutcome {
    /// The interactive elements with their `@eN` references, which hold for `load_id`.
    Snapshot {
        load_id: PageLoadId,
        text: PageReadText,
    },
    Text {
        load_id: PageLoadId,
        text: PageReadText,
    },
    /// The latest errors and warnings since `load_id` began, oldest first.
    Console {
        load_id: PageLoadId,
        entries: Vec<PageConsoleEntry>,
    },
    Screenshot {
        load_id: PageLoadId,
        media_type: PageImageType,
        width: u32,
        height: u32,
        data_base64: String,
    },
    /// The input, navigation or wait ran, or the debug connection closed.
    Done {},
    DebugConnection {
        endpoint: PageDebugEndpoint,
        token: PageDebugToken,
    },
    Failed {
        reason: PageOperationFailure,
        /// Why the element last could not be acted on, with `element-not-actionable` alone.
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        cause: Option<PageElementCause>,
    },
}

impl PageOperationOutcome {
    /// The outcome of an operation that ended without its result for `reason`, which carries no
    /// cause.
    #[must_use]
    pub const fn failed(reason: PageOperationFailure) -> Self {
        Self::Failed {
            reason,
            cause: None,
        }
    }

    pub fn validate(&self) -> Result<(), ContractError> {
        match self {
            Self::Failed { reason, cause }
                if cause.is_some()
                    != matches!(reason, PageOperationFailure::ElementNotActionable) =>
            {
                Err(ContractError::InvalidDocument)
            }
            Self::Console { entries, .. }
                if entries.len() > MAXIMUM_PAGE_CONSOLE_ENTRIES
                    || entries
                        .iter()
                        .any(|entry| entry.text.len() > MAXIMUM_PAGE_CONSOLE_TEXT_BYTES) =>
            {
                Err(ContractError::InvalidDocument)
            }
            Self::Screenshot {
                width,
                height,
                data_base64,
                ..
            } => {
                let extent = 1..=MAXIMUM_PAGE_SCREENSHOT_EXTENT;
                if !extent.contains(width)
                    || !extent.contains(height)
                    || !(1..=MAXIMUM_PAGE_SCREENSHOT_BYTES)
                        .contains(&graphics_base64_bytes(data_base64)?)
                {
                    return Err(ContractError::InvalidDocument);
                }
                Ok(())
            }
            _ => Ok(()),
        }
    }
}

/// A JavaScript dialog's kind.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum PageDialogKind {
    Alert,
    Confirm,
    Prompt,
}

/// How the page host answered a dialog.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum PageDialogAnswer {
    Accepted,
    Dismissed,
}

/// Something a page raised while an operation ran, which only a person would otherwise have seen.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum PageRaised {
    /// A JavaScript dialog with its message, at most [`MAXIMUM_PAGE_DIALOG_MESSAGE_BYTES`], and
    /// how the page host answered it: it accepts an alert and dismisses a confirm or a prompt.
    Dialog {
        dialog: PageDialogKind,
        message: String,
        answer: PageDialogAnswer,
    },
    /// A file chooser the operation's input opened, which the page host cancelled: Agents upload
    /// no files.
    FileChooser {},
}

/// Refuses more than [`MAXIMUM_PAGE_RAISED`] raised things or a dialog message over its bound.
pub(super) fn validate_raised(raised: &[PageRaised]) -> Result<(), ContractError> {
    if raised.len() > MAXIMUM_PAGE_RAISED
        || raised.iter().any(|raised| {
            matches!(raised, PageRaised::Dialog { message, .. }
                if message.len() > MAXIMUM_PAGE_DIALOG_MESSAGE_BYTES)
        })
    {
        return Err(ContractError::InvalidDocument);
    }
    Ok(())
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PageOperationResult {
    pub protocol_version: ProtocolVersion,
    pub request_id: WorkbenchRequestId,
    pub session_id: SessionId,
    pub outcome: PageOperationOutcome,
    /// What the page raised while the operation ran, in order, the first
    /// [`MAXIMUM_PAGE_RAISED`] of them; absent when it raised nothing.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub raised: Vec<PageRaised>,
}

impl PageOperationResult {
    #[must_use]
    pub fn answers(&self, request: &PageOperationRequest) -> bool {
        self.request_id == request.request_id
            && self.session_id == request.session_id
            && request.operation.admits(&self.outcome)
    }

    pub fn validate(&self) -> Result<(), ContractError> {
        validate_raised(&self.raised)?;
        self.outcome.validate()
    }
}

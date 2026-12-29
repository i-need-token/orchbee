//! Defines the address of a page that shows a file of its machine, and the one address a page has:
//! on the web, or such a file's.

use std::{
    borrow::Cow,
    fmt::{self, Write as _},
};

use serde::{Deserialize, Deserializer, Serialize, Serializer, de};

use super::{MAXIMUM_WEB_CONTENT_URL_BYTES, WebContentUrl, breaks_line_or_controls};

/// What the address of a file begins with, its path without the first slash following.
const SCHEME: &str = "file:///";

/// The address of a file on a page's machine as a browser serializes it: `file:///` and the file's
/// path from the root, printable ASCII without spaces and `%` escapes for everything else, then a
/// query and a fragment, at most [`MAXIMUM_WEB_CONTENT_URL_BYTES`] bytes together.
///
/// It never names a computer, since Windows hands the person's login to one it is asked for a file
/// of, and it reads one way only: the path holds no backslash, no escaped separator or control
/// character and no `.` or `..` segment, escaped or not.
#[derive(Clone, Debug, Eq, Hash, PartialEq)]
pub struct WebContentFileUrl(String);

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct WebContentFileUrlError;

impl fmt::Display for WebContentFileUrlError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(
            formatter,
            "the address of a file is a file URL without a host, of printable ASCII and valid \
             escapes, without . or .. segments, at most {MAXIMUM_WEB_CONTENT_URL_BYTES} bytes"
        )
    }
}

impl std::error::Error for WebContentFileUrlError {}

impl WebContentFileUrl {
    pub fn parse(value: &str) -> Result<Self, WebContentFileUrlError> {
        let admitted = value.len() <= MAXIMUM_WEB_CONTENT_URL_BYTES
            && value.bytes().all(|byte| byte.is_ascii_graphic())
            && value
                .strip_prefix(SCHEME)
                .is_some_and(|rest| reads_one_way(without_query(rest)));
        admitted
            .then(|| Self(value.to_owned()))
            .ok_or(WebContentFileUrlError)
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

    /// The file's path as its machine writes it, without the query and fragment:
    /// `/home/me/index.html`, or `C:\site\index.html` where the path begins with a drive. An escape
    /// stays one where it stands for bytes that are no text, a control character, a line break or a
    /// character that turns the direction of the text around it.
    #[must_use]
    pub fn path(&self) -> String {
        // Parsing admitted every escape.
        let bytes = unescaped(without_query(&self.0[SCHEME.len()..])).unwrap_or_default();
        let drive = matches!(bytes.as_slice(), [letter, b':', rest @ ..]
            if letter.is_ascii_alphabetic() && matches!(rest.first(), None | Some(b'/')));
        let mut path = String::with_capacity(bytes.len() + 1);
        if !drive {
            path.push('/');
        }
        for chunk in bytes.utf8_chunks() {
            for character in chunk.valid().chars() {
                if drive && character == '/' {
                    path.push('\\');
                } else if unshowable(character) {
                    escape(&mut path, character.encode_utf8(&mut [0; 4]).as_bytes());
                } else {
                    path.push(character);
                }
            }
            escape(&mut path, chunk.invalid());
        }
        path
    }
}

impl Serialize for WebContentFileUrl {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.0)
    }
}

impl<'de> Deserialize<'de> for WebContentFileUrl {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let value = String::deserialize(deserializer)?;
        Self::parse(&value).map_err(de::Error::custom)
    }
}

/// The address a page shows: one on the web, or a file of its machine. A document spells the first
/// as `url` and the second as `fileUrl`, never both, since a peer without `workbench-local-pages`
/// reads `http` and `https` alone as an address.
#[derive(Clone, Debug, Eq, Hash, PartialEq)]
pub enum WebContentAddress {
    Web(WebContentUrl),
    File(WebContentFileUrl),
}

impl WebContentAddress {
    /// The address `value` spells, of whichever of the two kinds.
    #[must_use]
    pub fn parse(value: &str) -> Option<Self> {
        WebContentUrl::parse(value)
            .map(Self::Web)
            .or_else(|_| WebContentFileUrl::parse(value).map(Self::File))
            .ok()
    }

    /// The address a document names by `url` or `fileUrl`, none where it names neither.
    #[must_use]
    pub fn named(url: Option<WebContentUrl>, file_url: Option<WebContentFileUrl>) -> Option<Self> {
        url.map(Self::Web).or_else(|| file_url.map(Self::File))
    }

    /// The `url` and `fileUrl` a document names it by, of which one is there.
    #[must_use]
    pub fn members(self) -> (Option<WebContentUrl>, Option<WebContentFileUrl>) {
        match self {
            Self::Web(url) => (Some(url), None),
            Self::File(file_url) => (None, Some(file_url)),
        }
    }

    /// Whether it is a file of the page's machine.
    #[must_use]
    pub const fn is_file(&self) -> bool {
        matches!(self, Self::File(_))
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        match self {
            Self::Web(url) => url.as_str(),
            Self::File(file_url) => file_url.as_str(),
        }
    }

    /// The address without its query and fragment, as exports write it.
    #[must_use]
    pub fn without_query(&self) -> &str {
        without_query(self.as_str())
    }

    /// What a person reads, as status lines, cards and lists show it: a web address without its
    /// query and fragment, or the path of the file.
    #[must_use]
    pub fn shown(&self) -> Cow<'_, str> {
        match self {
            Self::Web(url) => Cow::Borrowed(url.without_query()),
            Self::File(file_url) => Cow::Owned(file_url.path()),
        }
    }
}

/// `address` up to its query or fragment.
pub(super) fn without_query(address: &str) -> &str {
    address
        .find(['?', '#'])
        .map_or(address, |end| &address[..end])
}

/// Whether `path`, what follows `file:///` in an address, names one file whoever reads it. A slash
/// at its start would begin the name of a computer.
fn reads_one_way(path: &str) -> bool {
    !path.starts_with('/')
        && path.split('/').all(|segment| {
            unescaped(segment).is_some_and(|name| {
                name != b"."
                    && name != b".."
                    && !name
                        .iter()
                        .any(|byte| byte.is_ascii_control() || matches!(byte, b'/' | b'\\'))
            })
        })
}

/// The bytes `segment` stands for, none where a `%` begins no escape.
fn unescaped(segment: &str) -> Option<Vec<u8>> {
    let digit = |byte: Option<u8>| {
        byte.and_then(|byte| char::from(byte).to_digit(16))
            .and_then(|digit| u8::try_from(digit).ok())
    };
    let mut bytes = Vec::with_capacity(segment.len());
    let mut input = segment.bytes();
    while let Some(byte) = input.next() {
        bytes.push(if byte == b'%' {
            digit(input.next())? << 4 | digit(input.next())?
        } else {
            byte
        });
    }
    Some(bytes)
}

/// Appends an escape for each of `bytes`.
fn escape(path: &mut String, bytes: &[u8]) {
    for byte in bytes {
        // Writing to a String cannot fail.
        let _ = write!(path, "%{byte:02X}");
    }
}

/// A character that would break a line or turn the direction of the text beside it.
fn unshowable(character: char) -> bool {
    breaks_line_or_controls(character)
        || matches!(
            character,
            '\u{61c}'
                | '\u{200e}'
                | '\u{200f}'
                | '\u{202a}'..='\u{202e}'
                | '\u{2066}'..='\u{2069}'
                | '\u{feff}'
        )
}

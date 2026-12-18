//! The title of the conversation an Agent holds in a Presentation's terminal, as the Server reads
//! it from the Agent's own record. It names the terminal for display only; no other conversation
//! content enters the projection.

use std::fmt;

use serde::{Deserialize, Deserializer, Serialize, de};

/// The most UTF-8 bytes of a conversation's title, in a Presentation or a list of conversations.
pub const MAXIMUM_AGENT_CONVERSATION_TITLE_BYTES: usize = 512;
/// The most characters of a person's first message that a title keeps.
pub const MAXIMUM_FIRST_MESSAGE_TITLE_CHARACTERS: usize = 120;

/// A nonblank title of at most 512 UTF-8 bytes that shows as one line: it holds no control
/// character, line or paragraph separator, bidirectional control or byte-order mark.
#[derive(Clone, Debug, Eq, PartialEq, Serialize)]
#[serde(transparent)]
pub struct PresentationConversationTitle(String);

impl PresentationConversationTitle {
    /// # Errors
    /// Rejects a blank or oversized title and any character a title may not hold.
    pub fn parse(value: &str) -> Result<Self, InvalidConversationTitle> {
        if value.trim().is_empty()
            || value.len() > MAXIMUM_AGENT_CONVERSATION_TITLE_BYTES
            || value.chars().any(forbidden)
        {
            return Err(InvalidConversationTitle);
        }
        Ok(Self(value.to_owned()))
    }

    /// The title `text` gives: its first line that holds anything, its spaces kept as spaces and
    /// any other character a title may not hold left out, trimmed and cut at `characters`
    /// characters when given, and at 512 bytes. `None` when nothing is left.
    #[must_use]
    pub fn from_text(text: &str, characters: Option<usize>) -> Option<Self> {
        let text = text.trim_start();
        let line = text.split(line_break).next().unwrap_or(text);
        let kept: String = line
            .chars()
            .filter_map(|character| match character {
                character if !forbidden(character) => Some(character),
                character if character.is_whitespace() => Some(' '),
                _ => None,
            })
            .collect();
        let kept = kept.trim();
        let mut end = 0;
        for (count, (index, character)) in kept.char_indices().enumerate() {
            let next = index + character.len_utf8();
            if characters.is_some_and(|most| count >= most)
                || next > MAXIMUM_AGENT_CONVERSATION_TITLE_BYTES
            {
                break;
            }
            end = next;
        }
        kept.get(..end)
            .and_then(|title| Self::parse(title.trim_end()).ok())
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

/// A character that ends a line.
const fn line_break(character: char) -> bool {
    matches!(
        character,
        '\n' | '\u{b}' | '\u{c}' | '\r' | '\u{85}' | '\u{2028}' | '\u{2029}'
    )
}

/// A character a title may not hold: a control character, a line or paragraph separator, a
/// bidirectional control, or a byte-order mark.
fn forbidden(character: char) -> bool {
    character.is_control()
        || matches!(
            character,
            '\u{61c}'
                | '\u{200e}'
                | '\u{200f}'
                | '\u{2028}'..='\u{202e}'
                | '\u{2066}'..='\u{2069}'
                | '\u{feff}'
        )
}

/// A value that is not a conversation title.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct InvalidConversationTitle;

impl fmt::Display for InvalidConversationTitle {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(
            formatter,
            "a conversation title is a nonblank line of at most \
             {MAXIMUM_AGENT_CONVERSATION_TITLE_BYTES} bytes without a control, separator, \
             bidirectional control or byte-order mark"
        )
    }
}

impl std::error::Error for InvalidConversationTitle {}

impl<'de> Deserialize<'de> for PresentationConversationTitle {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        Self::parse(&String::deserialize(deserializer)?).map_err(de::Error::custom)
    }
}

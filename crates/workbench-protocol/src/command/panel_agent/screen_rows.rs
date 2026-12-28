//! Rows of an Agent's screen as its terminal draws them, for a Client that shows them as text: those
//! of a status line of the person's, and those of a screen the Server does not read. They go only
//! where the handshake answer lists `agent-screen-rows`.
use super::super::json_fields::deserialize_present;
use super::super::navigation_icons::rgb_color;
use serde::{Deserialize, Serialize};
use std::ops::Not;

/// The most rows of a person's status line a reading carries.
pub const MAXIMUM_AGENT_STATUS_LINE_ROWS: usize = 24;
/// The most rows of a screen a reading carries.
pub const MAXIMUM_AGENT_SCREEN_ROWS: usize = 200;
/// The most UTF-8 bytes of text one reading's rows hold together: 200 rows of 320 ASCII characters.
pub const MAXIMUM_AGENT_SCREEN_TEXT_BYTES: usize = 64 * 1024;
/// The most stretches they hold together. With every color and weight set on each, and every character
/// of the text escaped, the rows then take at most half of the 512 KiB a result may.
pub const MAXIMUM_AGENT_SCREEN_STRETCHES: usize = 1024;

/// The colors of the terminal's own theme that a stretch names by index.
const PALETTE: u8 = 16;

/// One row, left to right; empty where the row is blank.
pub type AgentScreenRow = Vec<AgentScreenStretch>;

/// Characters of a row that are drawn alike.
#[derive(Clone, Debug, Default, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AgentScreenStretch {
    pub text: String,
    /// The color of the text; the terminal's own where absent.
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "deserialize_present"
    )]
    pub foreground: Option<AgentScreenColor>,
    /// The color of its ground, likewise.
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "deserialize_present"
    )]
    pub background: Option<AgentScreenColor>,
    #[serde(default, skip_serializing_if = "Not::not")]
    pub bold: bool,
    #[serde(default, skip_serializing_if = "Not::not")]
    pub dim: bool,
    #[serde(default, skip_serializing_if = "Not::not")]
    pub italic: bool,
    #[serde(default, skip_serializing_if = "Not::not")]
    pub underline: bool,
    /// The text has the color of the ground, and the ground that of the text.
    #[serde(default, skip_serializing_if = "Not::not")]
    pub inverse: bool,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum AgentScreenColor {
    /// One of the sixteen colors that the terminal's theme gives, 0 to 15.
    Palette(u8),
    /// `#` and six lowercase hexadecimal digits.
    Rgb(String),
}

impl AgentScreenStretch {
    fn valid(&self) -> bool {
        !self.text.is_empty()
            && !self.text.chars().any(char::is_control)
            && [&self.foreground, &self.background]
                .into_iter()
                .flatten()
                .all(|color| match color {
                    AgentScreenColor::Palette(index) => *index < PALETTE,
                    AgentScreenColor::Rgb(text) => rgb_color(text),
                })
    }
}

/// Whether the contract carries `rows`, of which there are at most `most`.
pub(super) fn screen_rows(rows: &[AgentScreenRow], most: usize) -> bool {
    let stretches = || rows.iter().flatten();
    rows.len() <= most
        && stretches().count() <= MAXIMUM_AGENT_SCREEN_STRETCHES
        && stretches().map(|stretch| stretch.text.len()).sum::<usize>()
            <= MAXIMUM_AGENT_SCREEN_TEXT_BYTES
        && stretches().all(AgentScreenStretch::valid)
}

/// Whether `text` is a release as a program names it, such as `1.6.4`.
pub(super) fn release(text: &str) -> bool {
    (1..=64).contains(&text.len())
        && text
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || b".+-".contains(&byte))
}

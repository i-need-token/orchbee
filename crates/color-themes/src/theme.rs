//! Validated theme data: identity, declared polarity, provenance, the grounds around the terminal, the
//! canvas colors, and ANSI 0-15, where every correctable slot keeps the value its gated correction
//! replaced. Parsing rejects a malformed file; whether a theme meets the legibility gates is the gate
//! test's question.

use std::fmt;

use serde::Deserialize;

use crate::Rgb;

#[cfg(test)]
mod tests;

/// The background polarity a theme is designed for.
#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq)]
pub enum Polarity {
    /// Dark text on a light canvas.
    Light,
    /// Light text on a dark canvas.
    Dark,
}

/// A theme color that a gated lightness correction may have replaced.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct PaletteColor {
    value: Rgb,
    original: Option<Rgb>,
}

impl PaletteColor {
    /// The color the theme ships.
    #[must_use]
    pub const fn value(self) -> Rgb {
        self.value
    }

    /// The value a correction replaced, otherwise `None`: the source's value, or Orchbee's
    /// previous value for a slot the source does not publish. It always differs from
    /// [`Self::value`].
    #[must_use]
    pub const fn original(self) -> Option<Rgb> {
        self.original
    }
}

/// The terminal canvas colors a theme specifies.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct Canvas {
    /// The default background.
    pub background: Rgb,
    /// The default text color.
    pub foreground: Rgb,
    /// The block cursor fill.
    pub cursor: PaletteColor,
    /// The glyph color under a block cursor.
    pub cursor_text: Rgb,
    /// Absent when the source publishes none; the resolver then derives one.
    pub selection_background: Option<PaletteColor>,
    /// Absent when the source publishes none; selected text then keeps the foreground.
    pub selection_foreground: Option<PaletteColor>,
}

/// The colors of what stands around the terminal, for a theme that names its own. A theme without
/// them has its shell derived from the canvas and its accent from ANSI 4.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Shell {
    /// The ground the panels lie on.
    pub ground: Rgb,
    /// The narrow bar at the window's edge; absent, it lies on the ground.
    pub rail: Option<Rgb>,
    /// The list beside the narrow bar; absent, it lies on the ground.
    pub sidebar: Option<Rgb>,
    /// The raised place: the current row of a list, menus, and dialogs.
    pub raised: Rgb,
    /// What acts or is chosen, until a person chooses a theme color of their own.
    pub accent: Rgb,
    /// The id of the shipped theme of the other polarity that the narrow bar and the list beside it
    /// wear, in place of this one. It then names neither `rail` nor `sidebar`.
    pub side: Option<String>,
}

/// The grounds of a conversation that a theme names; each absent one follows the shell and the canvas.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub struct Conversation {
    /// The sheet the conversation lies on.
    pub background: Option<Rgb>,
    /// The bubble of what the person wrote.
    pub message: Option<Rgb>,
    /// The box the person writes in.
    pub composer: Option<Rgb>,
    /// Blocks of code, output and changed files inside an answer.
    pub code: Option<Rgb>,
}

/// Where a ported theme's values come from, pinned for re-verification.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Source {
    /// The `https` URL of the source repository.
    pub url: String,
    /// The file within the repository that publishes the values.
    pub path: String,
    /// The immutable revision the values were read at.
    pub revision: String,
    /// The license identifier, as the source's license file states it.
    pub license: String,
    /// The copyright notice the license requires to be retained.
    pub copyright: String,
}

/// One complete, structurally valid theme.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Theme {
    id: String,
    name: String,
    family: String,
    polarity: Polarity,
    shell: Option<Shell>,
    conversation: Conversation,
    canvas: Canvas,
    ansi: [PaletteColor; 16],
    source: Option<Source>,
}

impl Theme {
    /// The stable kebab-case identifier, unique among shipped themes.
    #[must_use]
    pub fn id(&self) -> &str {
        &self.id
    }

    /// The theme's own name. Clients show a localized name keyed by [`Self::id`].
    #[must_use]
    pub fn name(&self) -> &str {
        &self.name
    }

    /// The kebab-case family that pairs a light and a dark sibling.
    #[must_use]
    pub fn family(&self) -> &str {
        &self.family
    }

    /// The declared polarity; the gate test confirms it against the canvas lightness.
    #[must_use]
    pub const fn polarity(&self) -> Polarity {
        self.polarity
    }

    /// The theme's own shell colors; `None` when the resolver derives them.
    #[must_use]
    pub const fn shell(&self) -> Option<&Shell> {
        self.shell.as_ref()
    }

    /// The grounds the theme names for a conversation.
    #[must_use]
    pub const fn conversation(&self) -> &Conversation {
        &self.conversation
    }

    /// The colors `[shell]` and `[conversation]` give to single parts of the window, beyond the ground,
    /// the raised place and the canvas that every theme has.
    pub fn part_grounds(&self) -> impl Iterator<Item = Rgb> {
        let Conversation {
            background,
            message,
            composer,
            code,
        } = self.conversation;
        let (rail, sidebar) = self
            .shell
            .as_ref()
            .map_or((None, None), |shell| (shell.rail, shell.sidebar));
        [rail, sidebar, background, message, composer, code]
            .into_iter()
            .flatten()
    }

    /// The terminal canvas colors.
    #[must_use]
    pub const fn canvas(&self) -> &Canvas {
        &self.canvas
    }

    /// ANSI colors 0-15 in index order: the normal set, then the bright set.
    #[must_use]
    pub const fn ansi(&self) -> &[PaletteColor; 16] {
        &self.ansi
    }

    /// The provenance the notice entry and re-verification use; `None` when every value is Orchbee's.
    #[must_use]
    pub const fn source(&self) -> Option<&Source> {
        self.source.as_ref()
    }

    /// Admits one theme file in the README's theme file schema. Admission checks structure only;
    /// whether the theme meets the legibility gates is the gate test's question.
    ///
    /// # Errors
    ///
    /// Returns [`ThemeFileError`] for text that is not a well-formed theme file.
    pub fn parse(text: &str) -> Result<Self, ThemeFileError> {
        let file: ThemeFile =
            toml::from_str(text).map_err(|error| ThemeFileError::Syntax(error.to_string()))?;
        let identifier = |field: &'static str, value: String| {
            if is_kebab_case(&value) {
                Ok(value)
            } else {
                Err(ThemeFileError::Invalid(field))
            }
        };
        let text = |field: &'static str, value: String| {
            if value.trim().is_empty() || value.chars().any(char::is_control) {
                Err(ThemeFileError::Invalid(field))
            } else {
                Ok(value)
            }
        };
        let source = file
            .source
            .map(|source| {
                if !source.url.starts_with("https://") {
                    return Err(ThemeFileError::Invalid("source.url"));
                }
                Ok(Source {
                    url: source.url,
                    path: text("source.path", source.path)?,
                    revision: text("source.revision", source.revision)?,
                    license: text("source.license", source.license)?,
                    copyright: text("source.copyright", source.copyright)?,
                })
            })
            .transpose()?;
        let ansi = file.ansi;
        Ok(Self {
            id: identifier("id", file.id)?,
            name: text("name", file.name)?,
            family: identifier("family", file.family)?,
            polarity: match file.polarity {
                PolarityFile::Light => Polarity::Light,
                PolarityFile::Dark => Polarity::Dark,
            },
            shell: file.shell.map(ShellFile::admit).transpose()?,
            conversation: file
                .conversation
                .map(ConversationFile::admit)
                .transpose()?
                .unwrap_or_default(),
            canvas: Canvas {
                background: color("canvas.background", &file.canvas.background)?,
                foreground: color("canvas.foreground", &file.canvas.foreground)?,
                cursor: file.canvas.cursor.admit("canvas.cursor")?,
                cursor_text: color("canvas.cursor_text", &file.canvas.cursor_text)?,
                selection_background: file
                    .canvas
                    .selection_background
                    .map(|value| value.admit("canvas.selection_background"))
                    .transpose()?,
                selection_foreground: file
                    .canvas
                    .selection_foreground
                    .map(|value| value.admit("canvas.selection_foreground"))
                    .transpose()?,
            },
            ansi: [
                ansi.black.admit("ansi.black")?,
                ansi.red.admit("ansi.red")?,
                ansi.green.admit("ansi.green")?,
                ansi.yellow.admit("ansi.yellow")?,
                ansi.blue.admit("ansi.blue")?,
                ansi.magenta.admit("ansi.magenta")?,
                ansi.cyan.admit("ansi.cyan")?,
                ansi.white.admit("ansi.white")?,
                ansi.bright_black.admit("ansi.bright_black")?,
                ansi.bright_red.admit("ansi.bright_red")?,
                ansi.bright_green.admit("ansi.bright_green")?,
                ansi.bright_yellow.admit("ansi.bright_yellow")?,
                ansi.bright_blue.admit("ansi.bright_blue")?,
                ansi.bright_magenta.admit("ansi.bright_magenta")?,
                ansi.bright_cyan.admit("ansi.bright_cyan")?,
                ansi.bright_white.admit("ansi.bright_white")?,
            ],
            source,
        })
    }
}

/// Why a theme file was not admitted.
#[derive(Debug)]
pub enum ThemeFileError {
    /// Not TOML, a missing or unknown key, or a value of the wrong shape, with the parser's message.
    Syntax(String),
    /// The named field holds a malformed color, identifier, text, or URL, a correction that changes
    /// nothing, or a side beside colors that it leaves without a use.
    Invalid(&'static str),
}

impl fmt::Display for ThemeFileError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Syntax(error) => write!(formatter, "{error}"),
            Self::Invalid(field) => write!(formatter, "invalid value for `{field}`"),
        }
    }
}

impl std::error::Error for ThemeFileError {}

fn color(field: &'static str, text: &str) -> Result<Rgb, ThemeFileError> {
    Rgb::parse_hex(text).ok_or(ThemeFileError::Invalid(field))
}

fn optional_color(field: &'static str, text: Option<&str>) -> Result<Option<Rgb>, ThemeFileError> {
    text.map(|text| color(field, text)).transpose()
}

fn is_kebab_case(value: &str) -> bool {
    !value.is_empty()
        && value.split('-').all(|part| {
            !part.is_empty()
                && part
                    .bytes()
                    .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit())
        })
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ThemeFile {
    id: String,
    name: String,
    family: String,
    polarity: PolarityFile,
    source: Option<SourceFile>,
    shell: Option<ShellFile>,
    conversation: Option<ConversationFile>,
    canvas: CanvasFile,
    ansi: AnsiFile,
}

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
enum PolarityFile {
    Light,
    Dark,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct SourceFile {
    url: String,
    path: String,
    revision: String,
    license: String,
    copyright: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ShellFile {
    ground: String,
    rail: Option<String>,
    sidebar: Option<String>,
    raised: String,
    accent: String,
    side: Option<String>,
}

impl ShellFile {
    fn admit(self) -> Result<Shell, ThemeFileError> {
        let shell = Shell {
            ground: color("shell.ground", &self.ground)?,
            rail: optional_color("shell.rail", self.rail.as_deref())?,
            sidebar: optional_color("shell.sidebar", self.sidebar.as_deref())?,
            raised: color("shell.raised", &self.raised)?,
            accent: color("shell.accent", &self.accent)?,
            side: self.side,
        };
        // Both places wear the side's own colors, so a color for either would never be seen.
        let unseen = shell.rail.is_some() || shell.sidebar.is_some();
        match &shell.side {
            Some(side) if unseen || !is_kebab_case(side) => {
                Err(ThemeFileError::Invalid("shell.side"))
            }
            _ => Ok(shell),
        }
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ConversationFile {
    background: Option<String>,
    message: Option<String>,
    composer: Option<String>,
    code: Option<String>,
}

impl ConversationFile {
    fn admit(self) -> Result<Conversation, ThemeFileError> {
        Ok(Conversation {
            background: optional_color("conversation.background", self.background.as_deref())?,
            message: optional_color("conversation.message", self.message.as_deref())?,
            composer: optional_color("conversation.composer", self.composer.as_deref())?,
            code: optional_color("conversation.code", self.code.as_deref())?,
        })
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct CanvasFile {
    background: String,
    foreground: String,
    cursor: PaletteColorFile,
    cursor_text: String,
    selection_background: Option<PaletteColorFile>,
    selection_foreground: Option<PaletteColorFile>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct AnsiFile {
    black: PaletteColorFile,
    red: PaletteColorFile,
    green: PaletteColorFile,
    yellow: PaletteColorFile,
    blue: PaletteColorFile,
    magenta: PaletteColorFile,
    cyan: PaletteColorFile,
    white: PaletteColorFile,
    bright_black: PaletteColorFile,
    bright_red: PaletteColorFile,
    bright_green: PaletteColorFile,
    bright_yellow: PaletteColorFile,
    bright_blue: PaletteColorFile,
    bright_magenta: PaletteColorFile,
    bright_cyan: PaletteColorFile,
    bright_white: PaletteColorFile,
}

/// A plain `"#rrggbb"`, or `{ value, original }` when a gated correction replaced the source value.
#[derive(Deserialize)]
#[serde(untagged)]
enum PaletteColorFile {
    Plain(String),
    Corrected(CorrectedFile),
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct CorrectedFile {
    value: String,
    original: String,
}

impl PaletteColorFile {
    fn admit(self, field: &'static str) -> Result<PaletteColor, ThemeFileError> {
        match self {
            Self::Plain(value) => Ok(PaletteColor {
                value: color(field, &value)?,
                original: None,
            }),
            Self::Corrected(corrected) => {
                let value = color(field, &corrected.value)?;
                let original = color(field, &corrected.original)?;
                if value == original {
                    return Err(ThemeFileError::Invalid(field));
                }
                Ok(PaletteColor {
                    value,
                    original: Some(original),
                })
            }
        }
    }
}

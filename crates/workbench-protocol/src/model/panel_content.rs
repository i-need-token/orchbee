//! Defines a Panel and the contents it stacks: terminals, each a main terminal with its child
//! terminals, and files. A Panel whose only content is one terminal keeps the spelling every
//! earlier binding reads; any other Panel spells its contents.

use std::fmt;

use serde::{Deserialize, Deserializer, Serialize, Serializer, de, ser::SerializeMap};

use super::Presentation;
use crate::{
    directory::WorkbenchDirectoryPath,
    identity::{TerminalPresentationId, WorkbenchContentId, WorkbenchPanelId, WorkbenchPlacement},
};

/// The most bytes a file content's editor text holds.
pub const MAXIMUM_FILE_EDITOR_BYTES: usize = 8 * 1024;

/// A Panel: the contents it stacks, in tab order, of which each window shows one. It holds at
/// least one content.
#[derive(Clone, Debug, Eq, PartialEq, Deserialize)]
#[serde(try_from = "PanelWire")]
pub struct Panel {
    pub contents: Vec<PanelContent>,
    pub panel_id: WorkbenchPanelId,
}

impl Panel {
    /// A Panel holding one terminal: `primary` with its child terminals.
    #[must_use]
    pub fn terminal(
        panel_id: WorkbenchPanelId,
        primary: Presentation,
        children: Vec<Presentation>,
    ) -> Self {
        Self {
            contents: vec![PanelContent::Terminal(TerminalContent {
                child_presentations: children,
                primary_presentation: primary,
            })],
            panel_id,
        }
    }

    /// Its terminals, in tab order.
    pub fn terminals(&self) -> impl Iterator<Item = &TerminalContent> {
        self.contents.iter().filter_map(PanelContent::terminal)
    }

    /// Its terminals, in tab order, to change.
    pub fn terminals_mut(&mut self) -> impl Iterator<Item = &mut TerminalContent> {
        self.contents
            .iter_mut()
            .filter_map(PanelContent::terminal_mut)
    }

    /// Its only terminal, whatever else it holds; `None` with none or several.
    #[must_use]
    pub fn sole_terminal(&self) -> Option<&TerminalContent> {
        let mut terminals = self.terminals();
        let terminal = terminals.next()?;
        terminals.next().is_none().then_some(terminal)
    }

    /// Its only terminal, whatever else it holds, to change; `None` with none or several.
    pub fn sole_terminal_mut(&mut self) -> Option<&mut TerminalContent> {
        if self.terminals().nth(1).is_some() {
            return None;
        }
        self.terminals_mut().next()
    }

    /// Its first terminal in tab order.
    #[must_use]
    pub fn first_terminal(&self) -> Option<&TerminalContent> {
        self.terminals().next()
    }

    /// Its first terminal in tab order, to change.
    pub fn first_terminal_mut(&mut self) -> Option<&mut TerminalContent> {
        self.terminals_mut().next()
    }

    /// Every Presentation it holds: each terminal's main terminal before its children.
    pub fn presentations(&self) -> impl Iterator<Item = &Presentation> {
        self.terminals().flat_map(TerminalContent::presentations)
    }

    /// Every Presentation it holds, to change.
    pub fn presentations_mut(&mut self) -> impl Iterator<Item = &mut Presentation> {
        self.terminals_mut()
            .flat_map(TerminalContent::presentations_mut)
    }

    /// The terminal whose main terminal or one of whose child terminals `presentation_id` names.
    #[must_use]
    pub fn terminal_holding(
        &self,
        presentation_id: &TerminalPresentationId,
    ) -> Option<&TerminalContent> {
        self.terminals().find(|terminal| {
            terminal
                .presentations()
                .any(|presentation| &presentation.presentation_id == presentation_id)
        })
    }

    /// The position of the content `identity` names: a file's own identity or a terminal's main
    /// Presentation's.
    #[must_use]
    pub fn content_position(&self, identity: &str) -> Option<usize> {
        self.contents
            .iter()
            .position(|content| content.identity() == identity)
    }

    /// Whether the earlier spelling, a main Presentation and its children, names it.
    #[must_use]
    pub fn is_sole_terminal(&self) -> bool {
        matches!(self.contents.as_slice(), [PanelContent::Terminal(_)])
    }
}

/// One content of a Panel.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum PanelContent {
    Terminal(TerminalContent),
    File(FileContent),
}

impl PanelContent {
    #[must_use]
    pub const fn terminal(&self) -> Option<&TerminalContent> {
        match self {
            Self::Terminal(terminal) => Some(terminal),
            Self::File(_) => None,
        }
    }

    pub const fn terminal_mut(&mut self) -> Option<&mut TerminalContent> {
        match self {
            Self::Terminal(terminal) => Some(terminal),
            Self::File(_) => None,
        }
    }

    #[must_use]
    pub const fn file(&self) -> Option<&FileContent> {
        match self {
            Self::File(file) => Some(file),
            Self::Terminal(_) => None,
        }
    }

    /// The identity that names it: a file's own, or a terminal's main Presentation's. The two
    /// never meet, since a Server allocates both from one counter.
    #[must_use]
    pub fn identity(&self) -> &str {
        match self {
            Self::Terminal(terminal) => terminal.primary_presentation.presentation_id.as_str(),
            Self::File(file) => file.content_id.as_str(),
        }
    }
}

/// A main terminal with its ordered child terminals, which never leave it.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TerminalContent {
    pub child_presentations: Vec<Presentation>,
    pub primary_presentation: Presentation,
}

impl TerminalContent {
    /// Its main terminal, then its children in order.
    pub fn presentations(&self) -> impl Iterator<Item = &Presentation> {
        std::iter::once(&self.primary_presentation).chain(&self.child_presentations)
    }

    /// Its main terminal, then its children in order, to change.
    pub fn presentations_mut(&mut self) -> impl Iterator<Item = &mut Presentation> {
        std::iter::once(&mut self.primary_presentation).chain(&mut self.child_presentations)
    }
}

/// A file on a machine, previewed or edited, or another view the File Bar's editors open, such as
/// a change or a search editor.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct FileContent {
    pub content_id: WorkbenchContentId,
    pub editor: FileContentEditor,
    /// Its title, for readers that cannot read `editor`.
    pub label: String,
    /// The machine whose files it reads, which a move never changes.
    pub machine: WorkbenchPlacement,
    /// The file it shows, present when it shows one file.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub path: Option<WorkbenchDirectoryPath>,
}

/// What the File Bar's editors need to open a file content again, which only they read. Equal text
/// names the same view, so opening it again shows the open one.
#[derive(Clone, Debug, Eq, Hash, PartialEq)]
pub struct FileContentEditor(String);

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct FileContentEditorError;

impl fmt::Display for FileContentEditorError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(
            formatter,
            "a file content's editor text holds 1 through {MAXIMUM_FILE_EDITOR_BYTES} bytes"
        )
    }
}

impl std::error::Error for FileContentEditorError {}

impl FileContentEditor {
    pub fn parse(value: &str) -> Result<Self, FileContentEditorError> {
        if value.is_empty() || value.len() > MAXIMUM_FILE_EDITOR_BYTES {
            return Err(FileContentEditorError);
        }
        Ok(Self(value.to_owned()))
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

impl Serialize for FileContentEditor {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.0)
    }
}

impl<'de> Deserialize<'de> for FileContentEditor {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let value = String::deserialize(deserializer)?;
        Self::parse(&value).map_err(de::Error::custom)
    }
}

impl Serialize for Panel {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        if let [PanelContent::Terminal(terminal)] = self.contents.as_slice() {
            let mut map = serializer.serialize_map(Some(3))?;
            map.serialize_entry("childPresentations", &terminal.child_presentations)?;
            map.serialize_entry("panelId", &self.panel_id)?;
            map.serialize_entry("primaryPresentation", &terminal.primary_presentation)?;
            return map.end();
        }
        let mut map = serializer.serialize_map(Some(2))?;
        map.serialize_entry("contents", &self.contents)?;
        map.serialize_entry("panelId", &self.panel_id)?;
        map.end()
    }
}

/// Both spellings of a Panel, of which exactly one must be present.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct PanelWire {
    #[serde(default, deserialize_with = "present")]
    child_presentations: Option<Vec<Presentation>>,
    #[serde(default, deserialize_with = "present")]
    contents: Option<Vec<PanelContent>>,
    panel_id: WorkbenchPanelId,
    #[serde(default, deserialize_with = "present")]
    primary_presentation: Option<Presentation>,
}

impl TryFrom<PanelWire> for Panel {
    type Error = &'static str;

    fn try_from(wire: PanelWire) -> Result<Self, Self::Error> {
        match (
            wire.primary_presentation,
            wire.child_presentations,
            wire.contents,
        ) {
            (Some(primary), Some(children), None) => {
                Ok(Self::terminal(wire.panel_id, primary, children))
            }
            (None, None, Some(contents)) => {
                if contents.is_empty() {
                    return Err("a Panel holds at least one content");
                }
                if matches!(contents.as_slice(), [PanelContent::Terminal(_)]) {
                    return Err(
                        "a Panel whose only content is a terminal spells its Presentations",
                    );
                }
                Ok(Self {
                    contents,
                    panel_id: wire.panel_id,
                })
            }
            _ => Err("a Panel spells its Presentations or its contents, never both"),
        }
    }
}

/// Reads a field that may be absent but is never null.
fn present<'de, D, Value>(deserializer: D) -> Result<Option<Value>, D::Error>
where
    D: Deserializer<'de>,
    Value: Deserialize<'de>,
{
    Value::deserialize(deserializer).map(Some)
}

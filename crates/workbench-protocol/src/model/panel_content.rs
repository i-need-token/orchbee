//! Defines a Panel and the one content it holds: a terminal, a main terminal with its child
//! terminals, a file, a web page, the page of ports and processes or the usage page. A Panel holding
//! a terminal keeps the spelling every earlier binding reads; any other Panel spells its content.

use std::fmt;

use serde::{Deserialize, Deserializer, Serialize, Serializer, de, ser::SerializeMap};

use super::{Presentation, ProcessesContent, UsageContent, WebContent, present};
use crate::{
    directory::WorkbenchDirectoryPath,
    identity::{TerminalPresentationId, WorkbenchContentId, WorkbenchPanelId, WorkbenchPlacement},
};

/// The most bytes a file content's editor text holds.
pub const MAXIMUM_FILE_EDITOR_BYTES: usize = 8 * 1024;

/// A Panel: one cell of a Tab's split, holding exactly one content. Files open as Tabs of their
/// own, so no Panel stacks contents.
#[derive(Clone, Debug, Eq, PartialEq, Deserialize)]
#[serde(try_from = "PanelWire")]
pub struct Panel {
    pub content: PanelContent,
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
            content: PanelContent::Terminal(TerminalContent {
                child_presentations: children,
                primary_presentation: primary,
            }),
            panel_id,
        }
    }

    /// Its terminal, when it holds one: at most one.
    pub fn terminals(&self) -> impl Iterator<Item = &TerminalContent> {
        self.content.terminal().into_iter()
    }

    /// Its terminal, when it holds one, to change.
    pub fn terminals_mut(&mut self) -> impl Iterator<Item = &mut TerminalContent> {
        self.content.terminal_mut().into_iter()
    }

    /// Its terminal, when it holds one.
    #[must_use]
    pub const fn sole_terminal(&self) -> Option<&TerminalContent> {
        self.content.terminal()
    }

    /// Its terminal, when it holds one, to change.
    pub const fn sole_terminal_mut(&mut self) -> Option<&mut TerminalContent> {
        self.content.terminal_mut()
    }

    /// Every Presentation it holds: its terminal's main terminal before its children.
    pub fn presentations(&self) -> impl Iterator<Item = &Presentation> {
        self.terminals().flat_map(TerminalContent::presentations)
    }

    /// Every Presentation it holds, to change.
    pub fn presentations_mut(&mut self) -> impl Iterator<Item = &mut Presentation> {
        self.terminals_mut()
            .flat_map(TerminalContent::presentations_mut)
    }

    /// Its terminal, when `presentation_id` names its main terminal or one of its child terminals.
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

    /// Whether `identity` names its content: a file's or page's own identity, or a terminal's main
    /// Presentation's.
    #[must_use]
    pub fn holds_content(&self, identity: &str) -> bool {
        self.content.identity() == identity
    }

    /// Whether it holds a terminal, which the earlier spelling, a main Presentation and its
    /// children, names.
    #[must_use]
    pub const fn is_sole_terminal(&self) -> bool {
        matches!(self.content, PanelContent::Terminal(_))
    }
}

/// The content of a Panel.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum PanelContent {
    Terminal(TerminalContent),
    File(FileContent),
    /// A web page, which a Server sends only to a Client that reads `workbench-web-pages`.
    Web(WebContent),
    /// The page of ports and processes, which a Server sends only to a Client that reads
    /// `workbench-processes`.
    Processes(ProcessesContent),
    /// The usage page, which a Server sends only to a Client that reads `workbench-usage`.
    Usage(UsageContent),
}

impl PanelContent {
    #[must_use]
    pub const fn terminal(&self) -> Option<&TerminalContent> {
        if let Self::Terminal(terminal) = self {
            Some(terminal)
        } else {
            None
        }
    }

    pub const fn terminal_mut(&mut self) -> Option<&mut TerminalContent> {
        if let Self::Terminal(terminal) = self {
            Some(terminal)
        } else {
            None
        }
    }

    #[must_use]
    pub const fn file(&self) -> Option<&FileContent> {
        if let Self::File(file) = self {
            Some(file)
        } else {
            None
        }
    }

    #[must_use]
    pub const fn web(&self) -> Option<&WebContent> {
        if let Self::Web(web) = self {
            Some(web)
        } else {
            None
        }
    }

    #[must_use]
    pub const fn processes(&self) -> Option<&ProcessesContent> {
        if let Self::Processes(processes) = self {
            Some(processes)
        } else {
            None
        }
    }

    /// Its own identity. A terminal has none: its Presentations name it.
    #[must_use]
    pub const fn content_id(&self) -> Option<&WorkbenchContentId> {
        match self {
            Self::Terminal(_) => None,
            Self::File(FileContent { content_id, .. })
            | Self::Web(WebContent { content_id, .. })
            | Self::Processes(ProcessesContent { content_id, .. })
            | Self::Usage(UsageContent { content_id }) => Some(content_id),
        }
    }

    /// The identity that names it: a file's or page's own, or a terminal's main Presentation's.
    /// They never meet, since a Server allocates all of them from one counter.
    #[must_use]
    pub fn identity(&self) -> &str {
        match self {
            Self::Terminal(terminal) => terminal.primary_presentation.presentation_id.as_str(),
            Self::File(FileContent { content_id, .. })
            | Self::Web(WebContent { content_id, .. })
            | Self::Processes(ProcessesContent { content_id, .. })
            | Self::Usage(UsageContent { content_id }) => content_id.as_str(),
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
/// a change or a search editor. It holds its editor text, its path, or both.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct FileContent {
    pub content_id: WorkbenchContentId,
    /// The view the File Bar's editors show, absent while none has named one for a content a
    /// layout placed by its path: they then show that file as opening it from the File Bar does.
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "present"
    )]
    pub editor: Option<FileContentEditor>,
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

    /// The owned backing capacity of its buffer, an accounting surface for retained-ledger
    /// budgets.
    #[must_use]
    pub fn owned_capacity(&self) -> usize {
        self.0.capacity()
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
        if let PanelContent::Terminal(terminal) = &self.content {
            let mut map = serializer.serialize_map(Some(3))?;
            map.serialize_entry("childPresentations", &terminal.child_presentations)?;
            map.serialize_entry("panelId", &self.panel_id)?;
            map.serialize_entry("primaryPresentation", &terminal.primary_presentation)?;
            return map.end();
        }
        let mut map = serializer.serialize_map(Some(2))?;
        map.serialize_entry("content", &self.content)?;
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
    content: Option<PanelContent>,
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
            wire.content,
        ) {
            (Some(primary), Some(children), None) => {
                Ok(Self::terminal(wire.panel_id, primary, children))
            }
            (None, None, Some(PanelContent::Terminal(_))) => {
                Err("a Panel holding a terminal spells its Presentations")
            }
            (None, None, Some(content)) => Ok(Self {
                content,
                panel_id: wire.panel_id,
            }),
            _ => Err("a Panel spells its Presentations or its content, never both"),
        }
    }
}

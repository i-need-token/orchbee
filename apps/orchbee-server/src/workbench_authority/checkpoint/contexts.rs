//! Retained graph fields are explicit even when the live wire representation omits defaults.

use orchbee_workbench_protocol::{
    FileContent, FileContentEditor, Panel, PanelContent, PanelCustomLabel, PanelNode,
    PanelOrientation, PanelSlot, Presentation, PresentationBinding, Tab, TabGroup, TerminalContent,
    TerminalContext, TerminalPresentationId, WorkbenchContentId, WorkbenchDirectoryPath,
    WorkbenchPanelId, WorkbenchPanelSlotId, WorkbenchPlacement, WorkbenchSplitId,
    WorkbenchSplitRatio, WorkbenchTabGroupId, WorkbenchTabId, WorkbenchTerminalContextId,
};
use serde::{Deserialize, Deserializer, Serialize};

use super::WorkbenchCheckpointError;

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct StoredContext {
    groups: Vec<TabGroup>,
    tabs: Vec<StoredTab>,
    terminal_context_id: WorkbenchTerminalContextId,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct StoredTab {
    automatic_label: bool,
    #[serde(deserialize_with = "Option::deserialize")]
    group_id: Option<WorkbenchTabGroupId>,
    label: String,
    /// Where the Tab places new terminals while that differs from its Workspace's machine; absent
    /// otherwise, as every checkpoint written before Tabs had machines reads.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    machine: Option<WorkbenchPlacement>,
    pinned: bool,
    root: StoredPanel,
    tab_id: WorkbenchTabId,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct StoredSlot {
    node: StoredPanel,
    slot_id: WorkbenchPanelSlotId,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "lowercase",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
enum StoredPanel {
    Panel {
        /// Earlier builds wrote a right-click owner on every Panel. Every Panel
        /// now behaves as their default did, so a stored value is read and dropped.
        #[serde(
            rename = "rightClick",
            default,
            skip_serializing,
            deserialize_with = "retired_right_click"
        )]
        retired_right_click: (),
        /// A Panel whose only content is one terminal spells it as every Panel was spelled before
        /// Panels held several contents: its main terminal and child terminals. Any other Panel
        /// spells `contents` instead.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        child_presentations: Option<Vec<StoredPresentation>>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        contents: Option<Vec<StoredContent>>,
        panel_id: WorkbenchPanelId,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        primary_presentation: Option<StoredPresentation>,
    },
    Split {
        children: Box<[StoredSlot; 2]>,
        orientation: PanelOrientation,
        split_id: WorkbenchSplitId,
        ratio: WorkbenchSplitRatio,
    },
}

/// One content of a Panel that spells its contents.
#[derive(Clone, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "lowercase",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
enum StoredContent {
    Terminal {
        child_presentations: Vec<StoredPresentation>,
        primary_presentation: StoredPresentation,
    },
    File {
        content_id: WorkbenchContentId,
        editor: FileContentEditor,
        label: String,
        machine: WorkbenchPlacement,
        #[serde(deserialize_with = "Option::deserialize")]
        path: Option<WorkbenchDirectoryPath>,
    },
}

/// The two values earlier builds wrote; anything else still rejects the document.
#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
enum RetiredRightClick {
    Orchbee,
    Panel,
}

fn retired_right_click<'de, D: Deserializer<'de>>(deserializer: D) -> Result<(), D::Error> {
    RetiredRightClick::deserialize(deserializer).map(|_| ())
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct StoredPresentation {
    #[serde(deserialize_with = "Option::deserialize")]
    binding: Option<PresentationBinding>,
    #[serde(deserialize_with = "Option::deserialize")]
    custom_label: Option<PanelCustomLabel>,
    label: String,
    /// Where its terminal runs while that differs from its Workspace's machine; absent otherwise,
    /// as every checkpoint written before terminals had machines reads.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    machine: Option<WorkbenchPlacement>,
    presentation_id: TerminalPresentationId,
}

impl StoredContext {
    /// Whether a Panel spells its contents, which only version 3 does.
    pub(super) fn spells_contents(&self) -> bool {
        fn spells(node: &StoredPanel) -> bool {
            match node {
                StoredPanel::Panel { contents, .. } => contents.is_some(),
                StoredPanel::Split { children, .. } => {
                    children.iter().any(|child| spells(&child.node))
                }
            }
        }
        self.tabs.iter().any(|tab| spells(&tab.root))
    }
}

impl From<TerminalContext> for StoredContext {
    fn from(context: TerminalContext) -> Self {
        Self {
            groups: context.groups,
            tabs: context.tabs.into_iter().map(StoredTab::from).collect(),
            terminal_context_id: context.terminal_context_id,
        }
    }
}

impl TryFrom<StoredContext> for TerminalContext {
    type Error = WorkbenchCheckpointError;

    fn try_from(context: StoredContext) -> Result<Self, Self::Error> {
        Ok(Self {
            groups: context.groups,
            tabs: context
                .tabs
                .into_iter()
                .map(Tab::try_from)
                .collect::<Result<_, _>>()?,
            terminal_context_id: context.terminal_context_id,
        })
    }
}

impl From<Tab> for StoredTab {
    fn from(tab: Tab) -> Self {
        Self {
            automatic_label: tab.automatic_label,
            group_id: tab.group_id,
            label: tab.label,
            machine: tab.machine,
            pinned: tab.pinned,
            root: tab.root.into(),
            tab_id: tab.tab_id,
        }
    }
}

impl TryFrom<StoredTab> for Tab {
    type Error = WorkbenchCheckpointError;

    fn try_from(tab: StoredTab) -> Result<Self, Self::Error> {
        Ok(Self {
            machine: tab.machine,
            automatic_label: tab.automatic_label,
            group_id: tab.group_id,
            label: tab.label,
            pinned: tab.pinned,
            root: tab.root.try_into()?,
            tab_id: tab.tab_id,
        })
    }
}

impl From<PanelSlot> for StoredSlot {
    fn from(slot: PanelSlot) -> Self {
        Self {
            node: slot.node.into(),
            slot_id: slot.slot_id,
        }
    }
}

impl TryFrom<StoredSlot> for PanelSlot {
    type Error = WorkbenchCheckpointError;

    fn try_from(slot: StoredSlot) -> Result<Self, Self::Error> {
        Ok(Self {
            node: slot.node.try_into()?,
            slot_id: slot.slot_id,
        })
    }
}

impl From<PanelNode> for StoredPanel {
    fn from(node: PanelNode) -> Self {
        match node {
            PanelNode::Panel(Panel {
                mut contents,
                panel_id,
            }) => {
                if let [PanelContent::Terminal(_)] = contents.as_slice()
                    && let Some(PanelContent::Terminal(terminal)) = contents.pop()
                {
                    let (primary, children) = StoredContent::terminal(terminal);
                    return Self::Panel {
                        retired_right_click: (),
                        child_presentations: Some(children),
                        contents: None,
                        panel_id,
                        primary_presentation: Some(primary),
                    };
                }
                Self::Panel {
                    retired_right_click: (),
                    child_presentations: None,
                    contents: Some(contents.into_iter().map(StoredContent::from).collect()),
                    panel_id,
                    primary_presentation: None,
                }
            }
            PanelNode::Split {
                children,
                orientation,
                split_id,
                ratio,
            } => Self::Split {
                children: Box::new((*children).map(StoredSlot::from)),
                orientation,
                split_id,
                ratio,
            },
        }
    }
}

impl TryFrom<StoredPanel> for PanelNode {
    type Error = WorkbenchCheckpointError;

    fn try_from(node: StoredPanel) -> Result<Self, Self::Error> {
        Ok(match node {
            StoredPanel::Panel {
                retired_right_click: (),
                child_presentations,
                contents,
                panel_id,
                primary_presentation,
            } => {
                let contents = match (primary_presentation, child_presentations, contents) {
                    (Some(primary), Some(children), None) => {
                        vec![StoredContent::Terminal {
                            child_presentations: children,
                            primary_presentation: primary,
                        }]
                    }
                    // One terminal keeps the earlier spelling, so spelling it as contents is no
                    // document this or an earlier build wrote.
                    (None, None, Some(contents))
                        if !contents.is_empty()
                            && !matches!(contents.as_slice(), [StoredContent::Terminal { .. }]) =>
                    {
                        contents
                    }
                    _ => return Err(WorkbenchCheckpointError::InvalidDocument),
                };
                Self::Panel(Panel {
                    contents: contents.into_iter().map(PanelContent::from).collect(),
                    panel_id,
                })
            }
            StoredPanel::Split {
                children,
                orientation,
                split_id,
                ratio,
            } => {
                let [first, second] = *children;
                Self::Split {
                    children: Box::new([first.try_into()?, second.try_into()?]),
                    orientation,
                    split_id,
                    ratio,
                }
            }
        })
    }
}

impl StoredContent {
    fn terminal(terminal: TerminalContent) -> (StoredPresentation, Vec<StoredPresentation>) {
        (
            terminal.primary_presentation.into(),
            terminal
                .child_presentations
                .into_iter()
                .map(StoredPresentation::from)
                .collect(),
        )
    }
}

impl From<PanelContent> for StoredContent {
    fn from(content: PanelContent) -> Self {
        match content {
            PanelContent::Terminal(terminal) => {
                let (primary, children) = Self::terminal(terminal);
                Self::Terminal {
                    child_presentations: children,
                    primary_presentation: primary,
                }
            }
            PanelContent::File(file) => Self::File {
                content_id: file.content_id,
                editor: file.editor,
                label: file.label,
                machine: file.machine,
                path: file.path,
            },
        }
    }
}

impl From<StoredContent> for PanelContent {
    fn from(content: StoredContent) -> Self {
        match content {
            StoredContent::Terminal {
                child_presentations,
                primary_presentation,
            } => Self::Terminal(TerminalContent {
                child_presentations: child_presentations
                    .into_iter()
                    .map(Presentation::from)
                    .collect(),
                primary_presentation: primary_presentation.into(),
            }),
            StoredContent::File {
                content_id,
                editor,
                label,
                machine,
                path,
            } => Self::File(FileContent {
                content_id,
                editor,
                label,
                machine,
                path,
            }),
        }
    }
}

impl From<Presentation> for StoredPresentation {
    fn from(presentation: Presentation) -> Self {
        Self {
            binding: presentation.binding,
            custom_label: presentation.custom_label,
            label: presentation.label,
            machine: presentation.machine,
            presentation_id: presentation.presentation_id,
        }
    }
}

impl From<StoredPresentation> for Presentation {
    fn from(presentation: StoredPresentation) -> Self {
        Self {
            machine: presentation.machine,
            binding: presentation.binding,
            custom_label: presentation.custom_label,
            label: presentation.label,
            presentation_id: presentation.presentation_id,
            launch_failure: None,
            agent_not_resumed: None,
            agent_start_failure: None,
            launch_program: None,
        }
    }
}

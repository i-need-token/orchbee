//! Retained graph fields are explicit even when the live wire representation omits defaults.

use orchbee_workbench_protocol::{
    FileContent, FileContentEditor, Panel, PanelContent, PanelCustomLabel, PanelNode,
    PanelOrientation, PanelSlot, Presentation, PresentationBinding, ProcessesContent,
    ProcessesView, Tab, TabGroup, TerminalContent, TerminalContext, TerminalPresentationId,
    UsageContent, WebContent, WebContentAddress, WebContentFileUrl, WebContentOpener,
    WebContentProfile, WebContentTitle, WebContentUrl, WorkbenchContentId, WorkbenchDirectoryPath,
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
        /// A Panel holding a terminal spells it as every Panel was spelled before Panels held
        /// files: its main terminal and child terminals. A Panel holding a file or a web page
        /// spells `content`.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        child_presentations: Option<Vec<StoredPresentation>>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        content: Option<Box<StoredContent>>,
        /// Development builds of version 3 stacked several contents in a Panel, which reading
        /// splits into Tabs of their own; nothing writes it.
        #[serde(default, skip_serializing)]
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

/// The content of a Panel that spells it: a file or a web page, or a terminal among a development
/// build's stacked contents.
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
        /// Null for a file a layout placed by its path that no window has named a view for yet.
        #[serde(deserialize_with = "Option::deserialize")]
        editor: Option<FileContentEditor>,
        label: String,
        machine: WorkbenchPlacement,
        #[serde(deserialize_with = "Option::deserialize")]
        path: Option<WorkbenchDirectoryPath>,
    },
    /// A web page of a named profile or the Default one, which version 4 and later spell; a page of
    /// a Temporary profile is never written.
    Web {
        content_id: WorkbenchContentId,
        /// The address of the file it shows, in place of `url`, which only version 7 spells.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        file_url: Option<WebContentFileUrl>,
        machine: WorkbenchPlacement,
        #[serde(deserialize_with = "Option::deserialize")]
        opener: Option<WebContentOpener>,
        profile: WebContentProfile,
        title: WebContentTitle,
        #[serde(deserialize_with = "Option::deserialize")]
        url: Option<WebContentUrl>,
    },
    /// The page of ports and processes, which version 6 and later spell.
    Processes {
        content_id: WorkbenchContentId,
        view: ProcessesView,
    },
    /// The usage page, which only version 7 spells.
    Usage { content_id: WorkbenchContentId },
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
    /// The draft of an Agent's start it holds in place of a terminal, which only version 5
    /// spells.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    agent_draft: Option<Box<orchbee_workbench_protocol::AgentDraft>>,
}

impl StoredContext {
    /// Whether a Panel holds a web page, which only version 4 spells.
    pub(super) fn holds_pages(&self) -> bool {
        self.holds(|content| matches!(content, StoredContent::Web { .. }))
    }

    /// Whether a Panel holds a file, which version 3 and later spell.
    pub(super) fn holds_files(&self) -> bool {
        self.holds(|content| matches!(content, StoredContent::File { .. }))
    }

    /// Whether some Panel spells a content `kind` accepts.
    fn holds(&self, kind: fn(&StoredContent) -> bool) -> bool {
        fn holds(node: &StoredPanel, kind: fn(&StoredContent) -> bool) -> bool {
            match node {
                StoredPanel::Panel { content, .. } => content.as_deref().is_some_and(kind),
                StoredPanel::Split { children, .. } => {
                    children.iter().any(|child| holds(&child.node, kind))
                }
            }
        }
        self.tabs.iter().any(|tab| holds(&tab.root, kind))
    }

    /// Splits each Panel in which a development build stacked several contents: its first content
    /// stays, since no window's shown content is stored, and each other becomes a Tab of its own
    /// right after its Tab, in their order, as the Tab it left places terminals, pinned and grouped
    /// as it is. Each new Tab and its Panel take the next two identities after `last_identity`.
    pub(super) fn split_stacked_panels(
        &mut self,
        last_identity: &mut u128,
    ) -> Result<(), WorkbenchCheckpointError> {
        let mut index = 0;
        while index < self.tabs.len() {
            let mut stacked = Vec::new();
            unstack(&mut self.tabs[index].root, &mut stacked)?;
            let source = &self.tabs[index];
            let (group_id, machine, pinned) = (
                source.group_id.clone(),
                source.machine.clone(),
                source.pinned,
            );
            for content in stacked {
                let panel_id = next_identity(last_identity, WorkbenchPanelId::parse)?;
                let tab_id = next_identity(last_identity, WorkbenchTabId::parse)?;
                index += 1;
                self.tabs.insert(
                    index,
                    StoredTab {
                        automatic_label: true,
                        group_id: group_id.clone(),
                        label: (index + 1).to_string(),
                        machine: machine.clone(),
                        pinned,
                        root: StoredPanel::holding(content, panel_id),
                        tab_id,
                    },
                );
            }
            index += 1;
        }
        Ok(())
    }
}

/// Leaves each Panel of `node` its first stacked content, in the spelling it takes alone, and
/// collects the others in the Panels' reading order.
fn unstack(
    node: &mut StoredPanel,
    stacked: &mut Vec<StoredContent>,
) -> Result<(), WorkbenchCheckpointError> {
    match node {
        StoredPanel::Panel {
            contents, panel_id, ..
        } => {
            let Some(contents) = contents.take() else {
                return Ok(());
            };
            // One terminal kept the earlier spelling, so no build wrote it as contents.
            if matches!(contents.as_slice(), [] | [StoredContent::Terminal { .. }]) {
                return Err(WorkbenchCheckpointError::InvalidDocument);
            }
            let mut contents = contents.into_iter();
            let first = contents
                .next()
                .ok_or(WorkbenchCheckpointError::InvalidDocument)?;
            *node = StoredPanel::holding(first, panel_id.clone());
            stacked.extend(contents);
            Ok(())
        }
        StoredPanel::Split { children, .. } => children
            .iter_mut()
            .try_for_each(|child| unstack(&mut child.node, stacked)),
    }
}

/// The identity after `last_identity`, which it then names.
fn next_identity<T, E>(
    last_identity: &mut u128,
    parse: impl FnOnce(&str) -> Result<T, E>,
) -> Result<T, WorkbenchCheckpointError> {
    *last_identity = last_identity
        .checked_add(1)
        .ok_or(WorkbenchCheckpointError::InvalidIdentity)?;
    parse(&super::super::identity(*last_identity))
        .map_err(|_error| WorkbenchCheckpointError::InvalidIdentity)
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

impl StoredPanel {
    /// A Panel holding `content` alone, in the spelling it takes.
    fn holding(content: StoredContent, panel_id: WorkbenchPanelId) -> Self {
        match content {
            StoredContent::Terminal {
                child_presentations,
                primary_presentation,
            } => Self::Panel {
                retired_right_click: (),
                child_presentations: Some(child_presentations),
                content: None,
                contents: None,
                panel_id,
                primary_presentation: Some(primary_presentation),
            },
            content => Self::Panel {
                retired_right_click: (),
                child_presentations: None,
                content: Some(Box::new(content)),
                contents: None,
                panel_id,
                primary_presentation: None,
            },
        }
    }
}

impl From<PanelNode> for StoredPanel {
    fn from(node: PanelNode) -> Self {
        match node {
            PanelNode::Panel(Panel { content, panel_id }) => {
                Self::holding(StoredContent::from(content), panel_id)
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
                content,
                contents: None,
                panel_id,
                primary_presentation,
            } => {
                let content = match (
                    primary_presentation,
                    child_presentations,
                    content.map(|content| *content),
                ) {
                    (Some(primary), Some(children), None) => StoredContent::Terminal {
                        child_presentations: children,
                        primary_presentation: primary,
                    },
                    // A terminal keeps the earlier spelling, so spelling it as content is no
                    // document this or an earlier build wrote.
                    (None, None, Some(content))
                        if !matches!(content, StoredContent::Terminal { .. }) =>
                    {
                        content
                    }
                    _ => return Err(WorkbenchCheckpointError::InvalidDocument),
                };
                Self::Panel(Panel {
                    content: PanelContent::from(content),
                    panel_id,
                })
            }
            // Reading splits stacked contents before it converts any Panel.
            StoredPanel::Panel {
                contents: Some(_), ..
            } => return Err(WorkbenchCheckpointError::InvalidDocument),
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

impl From<PanelContent> for StoredContent {
    fn from(content: PanelContent) -> Self {
        match content {
            PanelContent::Terminal(terminal) => Self::Terminal {
                child_presentations: terminal
                    .child_presentations
                    .into_iter()
                    .map(StoredPresentation::from)
                    .collect(),
                primary_presentation: terminal.primary_presentation.into(),
            },
            PanelContent::File(file) => Self::File {
                content_id: file.content_id,
                editor: file.editor,
                label: file.label,
                machine: file.machine,
                path: file.path,
            },
            PanelContent::Web(web) => {
                let (url, file_url) = web.address.map_or((None, None), WebContentAddress::members);
                Self::Web {
                    content_id: web.content_id,
                    file_url,
                    machine: web.machine,
                    opener: web.opener,
                    profile: web.profile,
                    title: web.title,
                    url,
                }
            }
            PanelContent::Processes(processes) => Self::Processes {
                content_id: processes.content_id,
                view: processes.view,
            },
            PanelContent::Usage(usage) => Self::Usage {
                content_id: usage.content_id,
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
            StoredContent::Web {
                content_id,
                file_url,
                machine,
                opener,
                profile,
                title,
                url,
            } => Self::Web(WebContent {
                address: WebContentAddress::named(url, file_url),
                content_id,
                machine,
                opener,
                profile,
                title,
            }),
            StoredContent::Processes { content_id, view } => {
                Self::Processes(ProcessesContent { content_id, view })
            }
            StoredContent::Usage { content_id } => Self::Usage(UsageContent { content_id }),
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
            agent_draft: presentation.agent_draft,
        }
    }
}

impl From<StoredPresentation> for Presentation {
    fn from(presentation: StoredPresentation) -> Self {
        Self {
            conversation_title: None,
            new_conversation: None,
            machine: presentation.machine,
            binding: presentation.binding,
            custom_label: presentation.custom_label,
            label: presentation.label,
            presentation_id: presentation.presentation_id,
            launch_failure: None,
            agent_draft: presentation.agent_draft,
            agent_not_resumed: None,
            agent_start_failure: None,
            launch_program: None,
        }
    }
}

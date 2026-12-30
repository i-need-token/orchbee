//! Opens a file content as a new Tab of an Area of Tabs of its Workspace or of its floating window,
//! or in a new Panel beside another, and changes what one shows. A file content of the Workspace on
//! the same machine with equal editor text is the same view, so opening it again names the Tab
//! holding it and opens nothing.

use orchbee_workbench_protocol::{
    FileContent, FileContentEditor, Panel, PanelContent, PanelNode, Snapshot, Tab,
    WorkbenchCommandOutcome, WorkbenchContentId, WorkbenchDirectoryPath,
    WorkbenchFileOpenDestination, WorkbenchLabel, WorkbenchPanelId, WorkbenchPanelSlotId,
    WorkbenchPlacement, WorkbenchRejectionReason, WorkbenchRevision, WorkbenchSplitId,
    WorkbenchTabId, WorkbenchTerminalContextId, WorkbenchWorkspaceId, Workspace,
};

use super::new_tab::NewTabPlace;
use super::terminal_panel_relocate::{Minted, insert_at_root};
use super::web_content::{area_of, tab_holding};
use super::{PlanFailure, WorkbenchAuthority, allocate, floating_area, identity, panel_mut};

/// A `content.file.open` request.
pub(super) struct FileOpen {
    pub(super) workspace_id: WorkbenchWorkspaceId,
    pub(super) machine: WorkbenchPlacement,
    pub(super) label: WorkbenchLabel,
    pub(super) editor: FileContentEditor,
    pub(super) path: Option<WorkbenchDirectoryPath>,
    pub(super) destination: WorkbenchFileOpenDestination,
}

pub(super) enum FileOpenPlan {
    /// The candidate holds the new file content here.
    Opened(ContentPlace),
    /// The Workspace already shows the same view here, so nothing opens.
    Existing(ContentPlace),
    /// An open Close covers the destination.
    Busy,
}

/// Where a file content sits.
pub(super) struct ContentPlace {
    content_id: WorkbenchContentId,
    terminal_context_id: WorkbenchTerminalContextId,
    tab_id: WorkbenchTabId,
    panel_id: WorkbenchPanelId,
}

impl ContentPlace {
    pub(super) fn opened(
        self,
        revision: WorkbenchRevision,
        existing: bool,
    ) -> WorkbenchCommandOutcome {
        WorkbenchCommandOutcome::FileContentOpened {
            revision,
            content_id: self.content_id,
            terminal_context_id: self.terminal_context_id,
            tab_id: self.tab_id,
            panel_id: self.panel_id,
            existing,
        }
    }
}

impl WorkbenchAuthority {
    /// Plans `content.file.open` into `candidate`, advancing `last_identity` past the identities
    /// it mints. Typed refusals come before `Busy`.
    pub(super) fn plan_file_open(
        &self,
        candidate: &mut Snapshot,
        last_identity: &mut u128,
        open: &FileOpen,
    ) -> Result<FileOpenPlan, PlanFailure> {
        let snapshot = self.projection.snapshot();
        let workspace = snapshot
            .navigation
            .workspaces
            .iter()
            .find(|workspace| workspace.workspace_id == open.workspace_id)
            .ok_or(PlanFailure::Rejected(
                WorkbenchRejectionReason::WorkspaceUnavailable,
            ))?;
        if let Some(place) = same_view(snapshot, workspace, &open.machine, &open.editor) {
            return Ok(FileOpenPlan::Existing(place));
        }
        // A file that floats joins the floating window the Workspace has, as a Tab at its end.
        let joined = match (&open.destination, floating_area::held(workspace)) {
            (WorkbenchFileOpenDestination::Float {}, Some(window)) => {
                Some(WorkbenchFileOpenDestination::NewTab {
                    terminal_context_id: window.clone(),
                    index: None,
                })
            }
            _ => None,
        };
        let destination = joined.as_ref().unwrap_or(&open.destination);
        // The content takes the top identity, its Panel the one below, and its Tab, or the two slots
        // and the split its Panel stands in, those below that; a floating window that opens mints
        // its own below its Tab's.
        let (count, place, busy) = match destination {
            WorkbenchFileOpenDestination::NewTab {
                terminal_context_id,
                index,
            } => {
                let context = area_of(snapshot, workspace, terminal_context_id)?;
                let place = NewTabPlace::resolve(context, *index, None)?;
                // A Close over the Area would no longer find the Tabs it captured.
                (
                    3,
                    place,
                    self.open_close_fences_context(terminal_context_id),
                )
            }
            WorkbenchFileOpenDestination::Split {
                terminal_context_id,
                tab_id,
                panel_id,
                ..
            } => {
                let context = area_of(snapshot, workspace, terminal_context_id)?;
                tab_holding(context, tab_id, panel_id)?;
                // Nor would a Close or a terminal still settling over the Tab the content splits.
                (
                    5,
                    NewTabPlace::default(),
                    self.open_close_fences_context(terminal_context_id)
                        || self.aggregate_close_fences_tab(terminal_context_id, tab_id)
                        || self.pending_terminal_covers_tab(terminal_context_id, tab_id),
                )
            }
            WorkbenchFileOpenDestination::Float {} => (
                floating_area::identity_count(workspace)? + 2,
                NewTabPlace::default(),
                self.open_close_fences_context(&workspace.terminal_context_id),
            ),
        };
        if busy {
            return Ok(FileOpenPlan::Busy);
        }
        let top = allocate(*last_identity, count)?;
        let content_id = parse(WorkbenchContentId::parse, top)?;
        let panel_id = parse(WorkbenchPanelId::parse, top - 1)?;
        let root = PanelNode::Panel(Panel {
            content: PanelContent::File(FileContent {
                content_id: content_id.clone(),
                editor: Some(open.editor.clone()),
                label: open.label.as_str().to_owned(),
                machine: open.machine.clone(),
                path: open.path.clone(),
            }),
            panel_id: panel_id.clone(),
        });
        let (terminal_context_id, tab_id) = match destination {
            WorkbenchFileOpenDestination::NewTab {
                terminal_context_id,
                ..
            } => {
                let context = candidate
                    .terminal_contexts
                    .iter_mut()
                    .find(|context| &context.terminal_context_id == terminal_context_id)
                    .ok_or(PlanFailure::Internal)?;
                let tab_id = parse(WorkbenchTabId::parse, top - 2)?;
                place.open(context, tab_id.clone(), None, root)?;
                (terminal_context_id.clone(), tab_id)
            }
            WorkbenchFileOpenDestination::Split {
                terminal_context_id,
                tab_id,
                panel_id: beside,
                direction,
            } => {
                let minted = Minted::Split {
                    split_id: parse(WorkbenchSplitId::parse, top - 4)?,
                    first_slot_id: parse(WorkbenchPanelSlotId::parse, top - 3)?,
                    second_slot_id: parse(WorkbenchPanelSlotId::parse, top - 2)?,
                };
                let leaf = candidate
                    .terminal_contexts
                    .iter_mut()
                    .find(|context| &context.terminal_context_id == terminal_context_id)
                    .and_then(|context| context.tabs.iter_mut().find(|tab| &tab.tab_id == tab_id))
                    .and_then(|tab| panel_mut(&mut tab.root, beside))
                    .ok_or(PlanFailure::Internal)?;
                insert_at_root(leaf, root, *direction, &minted);
                (terminal_context_id.clone(), tab_id.clone())
            }
            WorkbenchFileOpenDestination::Float {} => {
                let tab_id = parse(WorkbenchTabId::parse, top - 2)?;
                let terminal_context_id =
                    floating_area::open(candidate, &workspace.terminal_context_id, top - 2, false)?;
                let context = candidate
                    .terminal_contexts
                    .iter_mut()
                    .find(|context| context.terminal_context_id == terminal_context_id)
                    .ok_or(PlanFailure::Internal)?;
                context.tabs.push(Tab {
                    machine: None,
                    automatic_label: true,
                    label: (context.tabs.len() + 1).to_string(),
                    tab_id: tab_id.clone(),
                    group_id: None,
                    pinned: false,
                    root,
                });
                (terminal_context_id, tab_id)
            }
        };
        *last_identity = top;
        Ok(FileOpenPlan::Opened(ContentPlace {
            content_id,
            terminal_context_id,
            tab_id,
            panel_id,
        }))
    }
}

/// Changes what the file content `content_id` shows in `candidate`; `false` when it already shows
/// exactly that. A terminal content, or an identity no content holds, is `content-unavailable`.
pub(super) fn update(
    candidate: &mut Snapshot,
    content_id: &WorkbenchContentId,
    label: Option<&WorkbenchLabel>,
    path: Option<&WorkbenchDirectoryPath>,
    editor: Option<&FileContentEditor>,
) -> Result<bool, PlanFailure> {
    let holds = |panel: &Panel| {
        panel
            .content
            .file()
            .is_some_and(|file| &file.content_id == content_id)
    };
    let (context_index, tab_index, panel_id) = candidate
        .terminal_contexts
        .iter()
        .enumerate()
        .find_map(|(context_index, context)| {
            context
                .tabs
                .iter()
                .enumerate()
                .find_map(|(tab_index, tab)| {
                    tab.root
                        .panels()
                        .into_iter()
                        .find(|panel| holds(panel))
                        .map(|panel| (context_index, tab_index, panel.panel_id.clone()))
                })
        })
        .ok_or(PlanFailure::Rejected(
            WorkbenchRejectionReason::ContentUnavailable,
        ))?;
    let file = candidate.terminal_contexts[context_index].tabs[tab_index]
        .root
        .panel_mut(&panel_id)
        .and_then(|panel| match &mut panel.content {
            PanelContent::File(file) if &file.content_id == content_id => Some(file),
            PanelContent::File(_)
            | PanelContent::Terminal(_)
            | PanelContent::Web(_)
            | PanelContent::Processes(_) => None,
        })
        .ok_or(PlanFailure::Internal)?;
    let mut changed = false;
    if let Some(label) = label
        && file.label != label.as_str()
    {
        file.label = label.as_str().to_owned();
        changed = true;
    }
    if let Some(path) = path
        && file.path.as_ref() != Some(path)
    {
        file.path = Some(path.clone());
        changed = true;
    }
    if let Some(editor) = editor
        && file.editor.as_ref() != Some(editor)
    {
        file.editor = Some(editor.clone());
        changed = true;
    }
    Ok(changed)
}

/// The first file content of `workspace`, in its Areas' order, on `machine` with `editor` text.
fn same_view(
    snapshot: &Snapshot,
    workspace: &Workspace,
    machine: &WorkbenchPlacement,
    editor: &FileContentEditor,
) -> Option<ContentPlace> {
    workspace
        .terminal_contexts()
        .into_iter()
        .filter_map(|terminal_context_id| {
            snapshot
                .terminal_contexts
                .iter()
                .find(|context| &context.terminal_context_id == terminal_context_id)
        })
        .find_map(|context| {
            context.tabs.iter().find_map(|tab| {
                tab.root.panels().into_iter().find_map(|panel| {
                    panel
                        .content
                        .file()
                        .filter(|file| {
                            &file.machine == machine && file.editor.as_ref() == Some(editor)
                        })
                        .map(|file| ContentPlace {
                            content_id: file.content_id.clone(),
                            terminal_context_id: context.terminal_context_id.clone(),
                            tab_id: tab.tab_id.clone(),
                            panel_id: panel.panel_id.clone(),
                        })
                })
            })
        })
}

fn parse<T, E>(parse: impl FnOnce(&str) -> Result<T, E>, value: u128) -> Result<T, PlanFailure> {
    parse(&identity(value)).map_err(|_| PlanFailure::Internal)
}

#[cfg(test)]
mod tests;

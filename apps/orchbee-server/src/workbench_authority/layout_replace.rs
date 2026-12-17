//! Replaces a Workspace's Areas with a template's in the commit that ends the Close of its old
//! ones: every Area of Tabs of the Workspace leaves with its Terminal Context, and the template's
//! Areas take new identities, each Tab built as `tab.create-layout` builds one. The File Bar keeps
//! its identity, and a Workspace without a layout gives its File Bar one.

use orchbee_workbench_protocol::{
    AreaNode, AreaSlot, FloatingArea, MAXIMUM_TERMINAL_CONTEXTS, Snapshot, TerminalContext,
    WorkbenchAreaId, WorkbenchAreaSlotId, WorkbenchAreaSplitId, WorkbenchAreaTemplate,
    WorkbenchFloatingAreaTemplate, WorkbenchRejectionReason, WorkbenchTemplateTab,
    WorkbenchTerminalContextId, WorkbenchWorkspaceId, WorkbenchWorkspaceLayoutTemplate,
    WorkspaceLayout,
};

use super::{PlanFailure, WorkbenchAuthority, allocate, browser_profiles, identity, layout_create};

impl WorkbenchAuthority {
    /// Refuses a replacement of the Areas of `workspace_id` by `layout` that the Session could not
    /// commit now: its pages as [`admit_pages`] refuses them, and Areas the Session cannot hold,
    /// `resource-limit`. It builds the replaced projection as the publication does and keeps
    /// nothing; the publication builds it again from the identities free then.
    pub(super) fn admit_layout_replacement(
        &self,
        workspace_id: &WorkbenchWorkspaceId,
        layout: &WorkbenchWorkspaceLayoutTemplate,
    ) -> Result<(), PlanFailure> {
        let snapshot = self.projection.snapshot();
        admit_pages(snapshot, workspace_id, layout, self.peek_pages().count())?;
        let mut candidate = snapshot.clone();
        let mut cursor = self.last_identity;
        install(&mut candidate, workspace_id, layout, &mut cursor)?;
        candidate.revision = self.next_revision()?;
        self.projection
            .prepare_candidate(candidate)
            .map(drop)
            .map_err(|_| PlanFailure::Rejected(WorkbenchRejectionReason::ResourceLimit))
    }
}

/// Refuses a template the Session cannot hold in place of the Areas of `workspace_id`: one holding
/// a page whose address no page can load, `url-invalid`, or more pages than the registry lists
/// beside the `registered` ones outside that Workspace, `resource-limit`. Peek pages count among
/// those, so `peeks` names how many there are.
pub(super) fn admit_pages(
    snapshot: &Snapshot,
    workspace_id: &WorkbenchWorkspaceId,
    layout: &WorkbenchWorkspaceLayoutTemplate,
    peeks: usize,
) -> Result<(), PlanFailure> {
    let workspace = snapshot
        .navigation
        .workspace(workspace_id)
        .ok_or(PlanFailure::Internal)?;
    let contexts = workspace.terminal_contexts();
    let leaving = snapshot
        .terminal_contexts
        .iter()
        .filter(|context| contexts.contains(&&context.terminal_context_id))
        .flat_map(|context| &context.tabs)
        .flat_map(|tab| tab.root.panels())
        .filter(|panel| panel.content.web().is_some())
        .count();
    let registered = browser_profiles::pages(snapshot).count() - leaving + peeks;
    let mut pages = 0;
    for tab in layout.tabs() {
        pages += layout_create::pages(&tab.layout)?;
    }
    layout_create::admit_page_count(pages, registered)
}

/// Installs `layout` as the Areas of the Workspace `workspace_id` in `candidate`, from the
/// identities after `cursor`. An Area past the Panel nodes a Terminal Context holds, or Terminal
/// Contexts past the Session's bound, is `resource-limit`.
pub(super) fn install(
    candidate: &mut Snapshot,
    workspace_id: &WorkbenchWorkspaceId,
    layout: &WorkbenchWorkspaceLayoutTemplate,
    cursor: &mut u128,
) -> Result<(), PlanFailure> {
    let workspace = candidate
        .navigation
        .workspace(workspace_id)
        .ok_or(PlanFailure::Internal)?;
    let leaving: Vec<WorkbenchTerminalContextId> =
        workspace.terminal_contexts().into_iter().cloned().collect();
    let file_bar = workspace.layout.as_ref().and_then(file_bar_id);
    let before = candidate.terminal_contexts.len();
    candidate
        .terminal_contexts
        .retain(|context| !leaving.contains(&context.terminal_context_id));
    if candidate.terminal_contexts.len() + leaving.len() != before {
        return Err(PlanFailure::Internal);
    }
    let file_bar = match file_bar {
        Some(file_bar) => file_bar,
        None => parse(WorkbenchAreaId::parse, take(cursor)?)?,
    };
    let mut built = Built {
        file_bar,
        contexts: Vec::new(),
        cursor,
    };
    let root = built.area(layout.root())?;
    let floating = layout
        .floating()
        .iter()
        .map(|area| built.floating(area))
        .collect::<Result<Vec<_>, _>>()?;
    if candidate.terminal_contexts.len() + built.contexts.len() > MAXIMUM_TERMINAL_CONTEXTS {
        return Err(PlanFailure::Rejected(
            WorkbenchRejectionReason::ResourceLimit,
        ));
    }
    candidate.terminal_contexts.extend(built.contexts);
    let layout = WorkspaceLayout { floating, root };
    let first = layout
        .first_terminal_context()
        .cloned()
        .ok_or(PlanFailure::Internal)?;
    let workspace = candidate
        .navigation
        .workspaces
        .iter_mut()
        .find(|workspace| &workspace.workspace_id == workspace_id)
        .ok_or(PlanFailure::Internal)?;
    workspace.terminal_context_id = first;
    workspace.layout = Some(layout);
    Ok(())
}

/// The identity of the File Bar of a layout, docked or floating.
fn file_bar_id(layout: &WorkspaceLayout) -> Option<WorkbenchAreaId> {
    layout.docked_file_bar().cloned().or_else(|| {
        layout.floating.iter().find_map(|area| match area {
            FloatingArea::FileBar { area_id, .. } => Some(area_id.clone()),
            FloatingArea::Tabs { .. } => None,
        })
    })
}

/// The Areas built so far: the File Bar's identity, the Terminal Context of each Area of Tabs,
/// and the identity cursor they advance.
struct Built<'a> {
    file_bar: WorkbenchAreaId,
    contexts: Vec<TerminalContext>,
    cursor: &'a mut u128,
}

impl Built<'_> {
    fn area(&mut self, area: &WorkbenchAreaTemplate) -> Result<AreaNode, PlanFailure> {
        Ok(match area {
            WorkbenchAreaTemplate::Tabs { tabs } => AreaNode::Tabs {
                terminal_context_id: self.tabs(tabs)?,
            },
            WorkbenchAreaTemplate::FileBar {} => AreaNode::FileBar {
                area_id: self.file_bar.clone(),
            },
            WorkbenchAreaTemplate::Split {
                orientation,
                ratio,
                children,
            } => {
                let split_id = parse(WorkbenchAreaSplitId::parse, take(self.cursor)?)?;
                let first = parse(WorkbenchAreaSlotId::parse, take(self.cursor)?)?;
                let second = parse(WorkbenchAreaSlotId::parse, take(self.cursor)?)?;
                AreaNode::Split {
                    children: Box::new([
                        AreaSlot {
                            node: self.area(&children[0])?,
                            slot_id: first,
                        },
                        AreaSlot {
                            node: self.area(&children[1])?,
                            slot_id: second,
                        },
                    ]),
                    orientation: *orientation,
                    split_id,
                    ratio: *ratio,
                }
            }
        })
    }

    fn floating(
        &mut self,
        area: &WorkbenchFloatingAreaTemplate,
    ) -> Result<FloatingArea, PlanFailure> {
        Ok(match area {
            WorkbenchFloatingAreaTemplate::Tabs { tabs } => FloatingArea::Tabs {
                terminal_context_id: self.tabs(tabs)?,
                raised: false,
            },
            WorkbenchFloatingAreaTemplate::FileBar { side } => FloatingArea::FileBar {
                area_id: self.file_bar.clone(),
                side: *side,
            },
        })
    }

    /// A new Area of Tabs holding `tabs` in order.
    fn tabs(
        &mut self,
        tabs: &[WorkbenchTemplateTab],
    ) -> Result<WorkbenchTerminalContextId, PlanFailure> {
        let terminal_context_id = parse(WorkbenchTerminalContextId::parse, take(self.cursor)?)?;
        let mut context = TerminalContext {
            groups: Vec::new(),
            tabs: Vec::new(),
            terminal_context_id: terminal_context_id.clone(),
        };
        for tab in tabs {
            layout_create::materialize(
                &mut context,
                &tab.layout,
                &tab.label,
                tab.automatic_label,
                self.cursor,
            )?;
        }
        self.contexts.push(context);
        Ok(terminal_context_id)
    }
}

/// The next identity after `cursor`, which it advances.
fn take(cursor: &mut u128) -> Result<u128, PlanFailure> {
    *cursor = allocate(*cursor, 1)?;
    Ok(*cursor)
}

fn parse<T, E>(parse: impl FnOnce(&str) -> Result<T, E>, value: u128) -> Result<T, PlanFailure> {
    parse(&identity(value)).map_err(|_| PlanFailure::Internal)
}

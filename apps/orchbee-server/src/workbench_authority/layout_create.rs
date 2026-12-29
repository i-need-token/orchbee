//! Build an entirely unbound tree inside the existing atomic navigation transaction: its terminals
//! unstarted, its files as the template names them, and its pages in the Default profile.
use super::{PlanFailure, allocate, identity, page_address::names_host};
use orchbee_workbench_protocol::{
    FileContent, MAXIMUM_PANEL_NODES_PER_CONTEXT, MAXIMUM_REGISTERED_PAGES,
    MAXIMUM_TABS_PER_CONTEXT, Panel, PanelContent, PanelNode, PanelSlot, Presentation,
    ProcessesContent, Tab, TerminalContext, TerminalPresentationId, UsageContent, WebContent,
    WebContentAddress, WebContentProfile, WebContentTitle, WorkbenchContentId, WorkbenchLabel,
    WorkbenchLayoutNode, WorkbenchLayoutPresentation, WorkbenchLayoutTemplate, WorkbenchPanelId,
    WorkbenchPanelSlotId, WorkbenchRejectionReason, WorkbenchSplitId, WorkbenchTabId,
};

/// Refuses a template holding a page whose address no page can load, `url-invalid`, or more pages
/// than the Session's registry lists beside the `registered` ones it holds, `resource-limit`.
pub(super) fn admit_pages(
    layout: &WorkbenchLayoutTemplate,
    registered: usize,
) -> Result<(), PlanFailure> {
    admit_page_count(pages(layout)?, registered)
}

/// Refuses `pages` new pages past what the Session's registry lists beside the `registered` ones
/// it holds, `resource-limit`.
pub(super) fn admit_page_count(pages: usize, registered: usize) -> Result<(), PlanFailure> {
    if pages > 0 && registered + pages > MAXIMUM_REGISTERED_PAGES {
        return Err(PlanFailure::Rejected(
            WorkbenchRejectionReason::ResourceLimit,
        ));
    }
    Ok(())
}

/// The pages a template opens, refusing one whose address no page can load, `url-invalid`.
pub(super) fn pages(layout: &WorkbenchLayoutTemplate) -> Result<usize, PlanFailure> {
    fn visit(node: &WorkbenchLayoutNode, pages: &mut usize) -> Result<(), PlanFailure> {
        match node {
            WorkbenchLayoutNode::Panel { .. }
            | WorkbenchLayoutNode::File { .. }
            | WorkbenchLayoutNode::Processes { .. }
            | WorkbenchLayoutNode::Usage {} => Ok(()),
            WorkbenchLayoutNode::Web { url, .. } => {
                if url.as_ref().is_some_and(|url| !names_host(url)) {
                    return Err(PlanFailure::Rejected(WorkbenchRejectionReason::UrlInvalid));
                }
                *pages += 1;
                Ok(())
            }
            WorkbenchLayoutNode::Split { children, .. } => {
                children.iter().try_for_each(|child| visit(child, pages))
            }
        }
    }
    let mut pages = 0;
    visit(layout.root(), &mut pages)?;
    Ok(pages)
}

pub(super) fn materialize(
    context: &mut TerminalContext,
    layout: &WorkbenchLayoutTemplate,
    label: &WorkbenchLabel,
    automatic_label: bool,
    cursor: &mut u128,
) -> Result<WorkbenchTabId, PlanFailure> {
    fn required(node: &WorkbenchLayoutNode) -> (usize, u128) {
        match node {
            WorkbenchLayoutNode::Panel { children, .. } => (1, 2 + children.len() as u128),
            // The Panel and its content.
            WorkbenchLayoutNode::File { .. }
            | WorkbenchLayoutNode::Web { .. }
            | WorkbenchLayoutNode::Processes { .. }
            | WorkbenchLayoutNode::Usage {} => (1, 2),
            WorkbenchLayoutNode::Split { children, .. } => {
                let (an, ai) = required(&children[0]);
                let (bn, bi) = required(&children[1]);
                (1 + an + bn, 3 + ai + bi)
            }
        }
    }
    let (count, ids) = required(layout.root());
    if context.tabs.len() >= MAXIMUM_TABS_PER_CONTEXT
        || context
            .tabs
            .iter()
            .map(|tab| tab.root.node_count())
            .sum::<usize>()
            + count
            > MAXIMUM_PANEL_NODES_PER_CONTEXT
    {
        return Err(PlanFailure::Rejected(
            WorkbenchRejectionReason::ResourceLimit,
        ));
    }
    // Check the entire identity budget before constructing any candidate identity.
    let end = allocate(*cursor, ids + 1)?;
    let tab_id = WorkbenchTabId::parse(&take(cursor)).map_err(|_| PlanFailure::Internal)?;
    let root = tree(layout.root(), cursor)?;
    if *cursor != end {
        return Err(PlanFailure::Internal);
    }
    context.tabs.push(Tab {
        machine: None,
        automatic_label,
        group_id: None,
        pinned: false,
        label: label.as_str().to_owned(),
        root,
        tab_id: tab_id.clone(),
    });
    Ok(tab_id)
}

fn take(cursor: &mut u128) -> String {
    *cursor += 1;
    identity(*cursor)
}
fn member(
    template: &WorkbenchLayoutPresentation,
    cursor: &mut u128,
) -> Result<Presentation, PlanFailure> {
    Ok(Presentation {
        conversation_title: None,
        new_conversation: None,
        machine: None,
        binding: None,
        label: template.label.as_str().to_owned(),
        custom_label: template.custom_label.clone(),
        presentation_id: TerminalPresentationId::parse(&take(cursor))
            .map_err(|_| PlanFailure::Internal)?,
        launch_failure: None,
        agent_draft: None,
        agent_not_resumed: None,
        agent_start_failure: None,
        launch_program: None,
    })
}
/// A Panel holding `content`, made from its own new identity and its content's.
fn content_panel(
    cursor: &mut u128,
    content: impl FnOnce(WorkbenchContentId) -> PanelContent,
) -> Result<PanelNode, PlanFailure> {
    let panel_id = WorkbenchPanelId::parse(&take(cursor)).map_err(|_| PlanFailure::Internal)?;
    let content_id = WorkbenchContentId::parse(&take(cursor)).map_err(|_| PlanFailure::Internal)?;
    Ok(PanelNode::Panel(Panel {
        content: content(content_id),
        panel_id,
    }))
}
fn tree(node: &WorkbenchLayoutNode, cursor: &mut u128) -> Result<PanelNode, PlanFailure> {
    Ok(match node {
        WorkbenchLayoutNode::Panel { primary, children } => PanelNode::terminal_panel(
            WorkbenchPanelId::parse(&take(cursor)).map_err(|_| PlanFailure::Internal)?,
            member(primary, cursor)?,
            children
                .iter()
                .map(|child| member(child, cursor))
                .collect::<Result<_, _>>()?,
        ),
        WorkbenchLayoutNode::File {
            path,
            machine,
            label,
            editor,
        } => content_panel(cursor, |content_id| {
            PanelContent::File(FileContent {
                content_id,
                editor: editor.clone(),
                label: label.as_str().to_owned(),
                machine: machine.clone(),
                path: Some(path.clone()),
            })
        })?,
        WorkbenchLayoutNode::Web {
            url,
            file_url,
            machine,
        } => content_panel(cursor, |content_id| {
            PanelContent::Web(WebContent {
                address: WebContentAddress::named(url.clone(), file_url.clone()),
                content_id,
                machine: machine.clone(),
                opener: None,
                profile: WebContentProfile::Default {},
                title: WebContentTitle::default(),
            })
        })?,
        WorkbenchLayoutNode::Processes { view } => content_panel(cursor, |content_id| {
            PanelContent::Processes(ProcessesContent {
                content_id,
                view: *view,
            })
        })?,
        WorkbenchLayoutNode::Usage {} => content_panel(cursor, |content_id| {
            PanelContent::Usage(UsageContent { content_id })
        })?,
        WorkbenchLayoutNode::Split {
            orientation,
            children,
        } => {
            let split_id =
                WorkbenchSplitId::parse(&take(cursor)).map_err(|_| PlanFailure::Internal)?;
            let first =
                WorkbenchPanelSlotId::parse(&take(cursor)).map_err(|_| PlanFailure::Internal)?;
            let second =
                WorkbenchPanelSlotId::parse(&take(cursor)).map_err(|_| PlanFailure::Internal)?;
            PanelNode::Split {
                orientation: *orientation,
                split_id,
                ratio: Default::default(),
                children: Box::new([
                    PanelSlot {
                        slot_id: first,
                        node: tree(&children[0], cursor)?,
                    },
                    PanelSlot {
                        slot_id: second,
                        node: tree(&children[1], cursor)?,
                    },
                ]),
            }
        }
    })
}

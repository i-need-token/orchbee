//! Exact-tree fences for workflow-owned resources; never absorb a concurrent edit.
use super::error;
use crate::cli::{Failure, FailureKind};
use orchbee_workbench_protocol::{
    AreaNode, ClientLayoutAdjustment, ClientLayoutChange, ClientSplitIdentity, FloatingArea,
    PanelContent, PanelNode, PanelOrientation, Presentation, Snapshot, Tab, TerminalPresentationId,
    WorkbenchAreaTemplate, WorkbenchFloatingAreaTemplate, WorkbenchLabel, WorkbenchLayoutNode,
    WorkbenchLayoutPresentation, WorkbenchPanelId, WorkbenchPanelSplitDirection, WorkbenchTabId,
    WorkbenchTemplateTab, WorkbenchTerminalContextId, WorkbenchWorkspaceId,
    WorkbenchWorkspaceLayoutTemplate,
};

pub(super) fn tab<'a>(
    snapshot: &'a Snapshot,
    context: &WorkbenchTerminalContextId,
    id: &WorkbenchTabId,
) -> Result<&'a Tab, Failure> {
    snapshot
        .terminal_contexts
        .iter()
        .find(|entry| &entry.terminal_context_id == context)
        .and_then(|entry| entry.tabs.iter().find(|tab| &tab.tab_id == id))
        .ok_or_else(changed)
}
/// The Tab `expected` names as `snapshot` holds it, when it differs from `expected` only by what its
/// files and pages reported since; that Tab is returned as the new copy.
pub(super) fn unchanged(
    snapshot: &Snapshot,
    context: &WorkbenchTerminalContextId,
    expected: &Tab,
) -> Result<Tab, Failure> {
    let fresh = tab(snapshot, context, &expected.tab_id)?;
    let candidate = with_content_reports(expected, fresh);
    if &candidate == fresh {
        Ok(candidate)
    } else {
        Err(changed())
    }
}

/// [`unchanged`] for the workflow-owned Tab, which also takes the launch failure the Server records
/// on a binding this workflow launched: the Server settles a failed launch with that one fact in
/// its own revision, and the Tab with it is returned as the owned copy.
pub(super) fn unchanged_owned(
    snapshot: &Snapshot,
    context: &WorkbenchTerminalContextId,
    expected: &Tab,
) -> Result<Tab, Failure> {
    let fresh = tab(snapshot, context, &expected.tab_id)?;
    let candidate = with_content_reports(&with_launch_failures(expected, fresh), fresh);
    if &candidate == fresh {
        Ok(candidate)
    } else {
        Err(changed())
    }
}

/// `expected` with what each of its files and pages reported in `fresh` since, which the Session
/// records without anyone editing the layout: the view a window names for a file placed by its
/// path, and the address and title a page shows as it loads. Nothing else is taken.
pub(super) fn with_content_reports(expected: &Tab, fresh: &Tab) -> Tab {
    fn fold(node: &mut PanelNode, fresh: &PanelNode) {
        match node {
            PanelNode::Panel(panel) => {
                let Some(PanelNode::Panel(after)) = leaf(fresh, &panel.panel_id) else {
                    return;
                };
                match (&mut panel.content, &after.content) {
                    (PanelContent::File(file), PanelContent::File(after))
                        if file.content_id == after.content_id && file.editor.is_none() =>
                    {
                        file.editor.clone_from(&after.editor);
                    }
                    (PanelContent::Web(page), PanelContent::Web(after))
                        if page.content_id == after.content_id =>
                    {
                        if after.address.is_some() {
                            page.address.clone_from(&after.address);
                        }
                        page.title.clone_from(&after.title);
                    }
                    _ => {}
                }
            }
            PanelNode::Split { children, .. } => {
                for slot in children.iter_mut() {
                    fold(&mut slot.node, fresh);
                }
            }
        }
    }
    let mut candidate = expected.clone();
    fold(&mut candidate.root, &fresh.root);
    candidate
}

/// `expected` with each launch failure `fresh` holds on a still-bound Presentation that `expected`
/// holds bound and without one; nothing else is taken.
fn with_launch_failures(expected: &Tab, fresh: &Tab) -> Tab {
    fn fold(node: &mut PanelNode, fresh: &PanelNode) {
        match node {
            PanelNode::Panel(panel) => {
                let Some(PanelNode::Panel(fresh_panel)) = leaf(fresh, &panel.panel_id) else {
                    return;
                };
                for presentation in panel.presentations_mut() {
                    if presentation.binding.is_none() || presentation.launch_failure.is_some() {
                        continue;
                    }
                    if let Some(after) = fresh_panel.presentations().find(|after| {
                        after.presentation_id == presentation.presentation_id
                            && after.binding == presentation.binding
                    }) {
                        presentation.launch_failure = after.launch_failure.clone();
                    }
                }
            }
            PanelNode::Split { children, .. } => {
                for slot in children.iter_mut() {
                    fold(&mut slot.node, fresh);
                }
            }
        }
    }
    let mut candidate = expected.clone();
    fold(&mut candidate.root, &fresh.root);
    candidate
}
pub(super) fn changed() -> Failure {
    error(FailureKind::Denied, "layout-changed")
}

/// Fold only a known identified ratio receipt; subsequent full-tree fences stay exact.
pub(super) fn with_ratio(
    expected: &Tab,
    context: &WorkbenchTerminalContextId,
    adjustment: &ClientLayoutAdjustment,
) -> Result<Tab, Failure> {
    if adjustment.terminal_context_id != *context || adjustment.tab_id != expected.tab_id {
        return Err(changed());
    }
    let ClientLayoutChange::Split { split } = &adjustment.change else {
        return Err(changed());
    };
    with_shared_ratio(
        expected,
        &ClientSplitIdentity {
            split_id: split.split_id.clone(),
            first_slot_id: split.first_slot_id.clone(),
            second_slot_id: split.second_slot_id.clone(),
        },
        split.previous_ratio,
        split.ratio,
    )
}

pub(super) fn with_shared_ratio(
    expected: &Tab,
    split: &ClientSplitIdentity,
    previous: orchbee_workbench_protocol::WorkbenchSplitRatio,
    requested: orchbee_workbench_protocol::WorkbenchSplitRatio,
) -> Result<Tab, Failure> {
    fn find<'a>(
        node: &'a mut PanelNode,
        id: &orchbee_workbench_protocol::WorkbenchSplitId,
    ) -> Option<&'a mut PanelNode> {
        if matches!(node, PanelNode::Split { split_id, .. } if split_id==id) {
            return Some(node);
        }
        let PanelNode::Split { children, .. } = node else {
            return None;
        };
        children
            .iter_mut()
            .find_map(|slot| find(&mut slot.node, id))
    }
    let mut candidate = expected.clone();
    let PanelNode::Split {
        children, ratio, ..
    } = find(&mut candidate.root, &split.split_id).ok_or_else(changed)?
    else {
        return Err(changed());
    };
    if children[0].slot_id != split.first_slot_id
        || children[1].slot_id != split.second_slot_id
        || *ratio != previous
    {
        return Err(changed());
    }
    *ratio = requested;
    Ok(candidate)
}
pub(super) fn leaf<'a>(node: &'a PanelNode, id: &WorkbenchPanelId) -> Option<&'a PanelNode> {
    match node {
        PanelNode::Panel(panel) => (&panel.panel_id == id).then_some(node),
        PanelNode::Split { children, .. } => children.iter().find_map(|slot| leaf(&slot.node, id)),
    }
}
pub(super) fn member<'a>(
    node: &'a PanelNode,
    panel: &WorkbenchPanelId,
    index: usize,
) -> Option<&'a Presentation> {
    let PanelNode::Panel(found) = leaf(node, panel)? else {
        return None;
    };
    found.sole_terminal()?.presentations().nth(index)
}

/// Whether `tab` is as it was created: labelled so, and neither pinned nor in a group.
pub(super) fn plain(tab: &Tab, label: &WorkbenchLabel, automatic: bool) -> bool {
    tab.label == label.as_str()
        && tab.automatic_label == automatic
        && !tab.pinned
        && tab.group_id.is_none()
}

/// Every Tab of the Workspace `workspace_id` with its Area, in the order `template.tabs()` gives
/// them, while the Workspace's whole layout is `template`: its Areas, their shares and sides, and in
/// each Area of Tabs the Tabs it places there.
pub(super) fn placed<'a>(
    snapshot: &'a Snapshot,
    workspace_id: &WorkbenchWorkspaceId,
    template: &WorkbenchWorkspaceLayoutTemplate,
) -> Result<Vec<(&'a WorkbenchTerminalContextId, &'a Tab)>, Failure> {
    struct Placed<'a> {
        snapshot: &'a Snapshot,
        tabs: Vec<(&'a WorkbenchTerminalContextId, &'a Tab)>,
    }
    impl<'a> Placed<'a> {
        fn docked(&mut self, expected: &WorkbenchAreaTemplate, actual: &'a AreaNode) -> bool {
            match (expected, actual) {
                (
                    WorkbenchAreaTemplate::Tabs { tabs },
                    AreaNode::Tabs {
                        terminal_context_id,
                    },
                ) => self.area(tabs, terminal_context_id),
                (WorkbenchAreaTemplate::FileBar {}, AreaNode::FileBar { .. }) => true,
                (
                    WorkbenchAreaTemplate::Split {
                        children,
                        orientation,
                        ratio,
                    },
                    AreaNode::Split {
                        children: actual,
                        orientation: actual_orientation,
                        ratio: actual_ratio,
                        ..
                    },
                ) => {
                    orientation == actual_orientation
                        && ratio == actual_ratio
                        && self.docked(&children[0], &actual[0].node)
                        && self.docked(&children[1], &actual[1].node)
                }
                _ => false,
            }
        }

        fn floating(
            &mut self,
            expected: &WorkbenchFloatingAreaTemplate,
            actual: &'a FloatingArea,
        ) -> bool {
            match (expected, actual) {
                (
                    WorkbenchFloatingAreaTemplate::Tabs { tabs },
                    FloatingArea::Tabs {
                        terminal_context_id,
                        ..
                    },
                ) => self.area(tabs, terminal_context_id),
                (
                    WorkbenchFloatingAreaTemplate::FileBar { side },
                    FloatingArea::FileBar { side: actual, .. },
                ) => side == actual,
                _ => false,
            }
        }

        fn area(
            &mut self,
            expected: &[WorkbenchTemplateTab],
            terminal_context_id: &'a WorkbenchTerminalContextId,
        ) -> bool {
            let Some(context) = self
                .snapshot
                .terminal_contexts
                .iter()
                .find(|context| &context.terminal_context_id == terminal_context_id)
            else {
                return false;
            };
            self.tabs
                .extend(context.tabs.iter().map(|tab| (terminal_context_id, tab)));
            context.tabs.len() == expected.len()
                && context
                    .tabs
                    .iter()
                    .zip(expected)
                    .all(|(tab, expected)| plain(tab, &expected.label, expected.automatic_label))
        }
    }
    let workspace = snapshot
        .navigation
        .workspace(workspace_id)
        .ok_or_else(changed)?;
    let mut placed = Placed {
        snapshot,
        tabs: Vec::new(),
    };
    let same = match &workspace.layout {
        Some(layout) => {
            placed.docked(template.root(), &layout.root)
                && layout.floating.len() == template.floating().len()
                && template
                    .floating()
                    .iter()
                    .zip(&layout.floating)
                    .all(|(expected, actual)| placed.floating(expected, actual))
        }
        // The Server leaves out a layout equal to the implicit one: one Area of Tabs with the File
        // Bar on its right at even shares, and nothing floating.
        None => match template.root() {
            WorkbenchAreaTemplate::Split {
                children,
                orientation: PanelOrientation::Horizontal,
                ratio,
            } if ratio.is_half() && template.floating().is_empty() => match children.as_ref() {
                [
                    WorkbenchAreaTemplate::Tabs { tabs },
                    WorkbenchAreaTemplate::FileBar {},
                ] => placed.area(tabs, &workspace.terminal_context_id),
                _ => false,
            },
            _ => false,
        },
    };
    if same {
        Ok(placed.tabs)
    } else {
        Err(changed())
    }
}

/// The Panel tree of every Tab a Workspace export writes, in the order `placed` gives the Tabs.
pub(super) fn exported_tabs(workspace: &serde_json::Value) -> Vec<&serde_json::Value> {
    fn walk<'a>(area: &'a serde_json::Value, roots: &mut Vec<&'a serde_json::Value>) {
        if area["type"] == "split" {
            walk(&area["first"], roots);
            walk(&area["second"], roots);
        } else {
            roots.extend(
                area["tabs"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .map(|tab| &tab["root"]),
            );
        }
    }
    let mut roots = Vec::new();
    walk(&workspace["root"], &mut roots);
    for area in workspace["floating"].as_array().into_iter().flatten() {
        walk(area, &mut roots);
    }
    roots
}

/// Prove the complete identity-free skeleton before claiming ownership of any allocated IDs.
pub(super) fn materialized(
    plan: &super::super::template::Plan,
    root: &PanelNode,
) -> Result<(Vec<WorkbenchPanelId>, Vec<ClientSplitIdentity>), Failure> {
    fn presentation(expected: &WorkbenchLayoutPresentation, actual: &Presentation) -> bool {
        actual.binding.is_none()
            && actual.label == expected.label.as_str()
            && actual.custom_label == expected.custom_label
    }
    fn matches(expected: &WorkbenchLayoutNode, actual: &PanelNode) -> bool {
        match expected {
            WorkbenchLayoutNode::Panel { primary, children } => {
                let PanelNode::Panel(panel) = actual else {
                    return false;
                };
                panel.is_sole_terminal()
                    && panel.sole_terminal().is_some_and(|terminal| {
                        presentation(primary, &terminal.primary_presentation)
                            && children.len() == terminal.child_presentations.len()
                            && children
                                .iter()
                                .zip(&terminal.child_presentations)
                                .all(|(e, a)| presentation(e, a))
                    })
            }
            // A window names the view of a file placed by its path as soon as it shows it.
            WorkbenchLayoutNode::File {
                path,
                machine,
                label,
                editor,
            } => {
                matches!(actual, PanelNode::Panel(panel) if panel.content.file().is_some_and(|file| {
                    file.path.as_ref() == Some(path)
                        && &file.machine == machine
                        && file.label == label.as_str()
                        && (editor.is_none() || &file.editor == editor)
                }))
            }
            // A page reports the address it lands on and its title as it loads.
            WorkbenchLayoutNode::Web { machine, .. } => {
                matches!(actual, PanelNode::Panel(panel) if panel.content.web().is_some_and(|web| {
                    &web.machine == machine
                        && web.profile == orchbee_workbench_protocol::WebContentProfile::Default {}
                        && web.opener.is_none()
                }))
            }
            // Whoever looks may have turned it to its other category since.
            WorkbenchLayoutNode::Processes { .. } => {
                matches!(actual, PanelNode::Panel(panel) if panel.content.processes().is_some())
            }
            WorkbenchLayoutNode::Usage {} => {
                matches!(actual, PanelNode::Panel(panel) if matches!(panel.content, PanelContent::Usage(_)))
            }
            WorkbenchLayoutNode::Split {
                orientation,
                children,
            } => matches!(actual, PanelNode::Split {
                    orientation: actual_orientation,
                    children: actual_children,
                    ..
                } if orientation == actual_orientation
                    && children
                        .iter()
                        .zip(actual_children.iter())
                        .all(|(e, a)| matches(e, &a.node))),
        }
    }
    fn first(node: &PanelNode) -> &WorkbenchPanelId {
        match node {
            PanelNode::Panel(panel) => &panel.panel_id,
            PanelNode::Split { children, .. } => first(&children[0].node),
        }
    }
    if !matches(plan.layout.root(), root) {
        return Err(changed());
    }
    let mut panels = vec![first(root).clone()];
    let mut splits = Vec::new();
    for split in &plan.splits {
        let mut node = root;
        for index in split.path.indices() {
            let PanelNode::Split { children, .. } = node else {
                return Err(changed());
            };
            node = &children[usize::from(*index)].node;
        }
        let PanelNode::Split {
            split_id, children, ..
        } = node
        else {
            return Err(changed());
        };
        if split.created != panels.len() || first(&children[0].node) != &panels[split.source] {
            return Err(changed());
        }
        panels.push(first(&children[1].node).clone());
        splits.push(ClientSplitIdentity {
            split_id: split_id.clone(),
            first_slot_id: children[0].slot_id.clone(),
            second_slot_id: children[1].slot_id.clone(),
        });
    }
    Ok((panels, splits))
}

/// A launch may change only the acknowledged member's None binding into its first real binding,
/// together with the launched program that the Server commits beside that binding, and the launch
/// failure the Server may record on that binding next.
pub(super) fn bind(
    expected: &Tab,
    fresh: &Tab,
    panel: &WorkbenchPanelId,
    presentation: &TerminalPresentationId,
) -> Result<Tab, Failure> {
    fn update(
        node: &mut PanelNode,
        fresh: &PanelNode,
        panel: &WorkbenchPanelId,
        id: &TerminalPresentationId,
    ) -> Result<(), Failure> {
        match node {
            PanelNode::Panel(found) if &found.panel_id == panel => {
                let before = found
                    .presentations_mut()
                    .find(|p| &p.presentation_id == id)
                    .ok_or_else(changed)?;
                let PanelNode::Panel(fresh_panel) = leaf(fresh, panel).ok_or_else(changed)? else {
                    return Err(changed());
                };
                let after = fresh_panel
                    .presentations()
                    .find(|p| &p.presentation_id == id)
                    .ok_or_else(changed)?;
                if before.binding.is_some()
                    || before.launch_program.is_some()
                    || before.launch_failure.is_some()
                    || after.binding.is_none()
                {
                    return Err(changed());
                }
                before.binding = after.binding.clone();
                before.launch_program = after.launch_program.clone();
                before.launch_failure = after.launch_failure.clone();
                Ok(())
            }
            PanelNode::Split { children, .. } => {
                let child = children
                    .iter_mut()
                    .find(|slot| leaf(&slot.node, panel).is_some())
                    .ok_or_else(changed)?;
                update(&mut child.node, fresh, panel, id)
            }
            PanelNode::Panel(_) => Err(changed()),
        }
    }
    let mut candidate = with_content_reports(expected, fresh);
    update(&mut candidate.root, &fresh.root, panel, presentation)?;
    if &candidate != fresh {
        return Err(changed());
    }
    Ok(candidate)
}

pub(super) fn matches_template(
    plan: &super::super::template::Plan,
    panels: &[WorkbenchPanelId],
    root: &serde_json::Value,
) -> bool {
    for split in &plan.splits {
        let mut node = root;
        for index in split.path.indices() {
            node = &node[if *index == 0 { "first" } else { "second" }];
        }
        if node["type"] != "split"
            || node["ratio"].as_f64() != Some(split.ratio.value())
            || node["direction"]
                != match split.direction {
                    WorkbenchPanelSplitDirection::Right => "right",
                    WorkbenchPanelSplitDirection::Below => "down",
                    WorkbenchPanelSplitDirection::Above | WorkbenchPanelSplitDirection::Left => {
                        return false;
                    }
                }
        {
            return false;
        }
    }
    fn leaves<'a>(node: &'a serde_json::Value, result: &mut Vec<&'a serde_json::Value>) {
        if node["type"] == "split" {
            leaves(&node["first"], result);
            leaves(&node["second"], result);
        } else {
            result.push(node);
        }
    }
    fn member(expected: &super::super::template::Member, actual: &serde_json::Value) -> bool {
        actual["name"].as_str() == Some(expected.name.as_str())
            && actual["start"].as_bool() == Some(expected.start)
            && actual["label"].as_str() == expected.label.custom_label().map(|label| label.as_str())
    }
    /// A file keeps what the layout named; a page keeps its machine, while its address is where
    /// it landed.
    fn content(expected: &super::super::template::Content, actual: &serde_json::Value) -> bool {
        use super::super::template::Content;
        match expected {
            Content::File {
                path,
                machine,
                label,
            } => {
                actual["kind"] == "file"
                    && actual["path"] == serde_json::json!(path)
                    && actual["machine"] == serde_json::json!(machine)
                    && actual["label"].as_str() == Some(label.as_str())
            }
            Content::Web { machine, .. } => {
                actual["kind"] == "web" && actual["machine"] == serde_json::json!(machine)
            }
            // Whoever looks may have turned it to its other category since.
            Content::Processes { .. } => actual["kind"] == "processes",
            Content::Usage => actual["kind"] == "usage",
        }
    }
    let mut observed = Vec::new();
    leaves(root, &mut observed);
    observed.len() == panels.len()
        && panels.len() == plan.leaves.len()
        && panels.iter().zip(&plan.leaves).all(|(panel, expected)| {
            let nodes: Vec<_> = observed
                .iter()
                .filter(|node| node["panelId"] == panel.as_str())
                .collect();
            let [actual] = nodes.as_slice() else {
                return false;
            };
            match expected {
                super::super::template::Leaf::Terminal { primary, children } => {
                    member(primary, &actual["primary"])
                        && actual["children"].as_array().is_some_and(|actual| {
                            actual.len() == children.len()
                                && actual.iter().zip(children).all(|(a, e)| member(e, a))
                        })
                }
                super::super::template::Leaf::Content(expected) => {
                    content(expected, &actual["content"])
                }
            }
        })
}
#[cfg(test)]
mod tests;

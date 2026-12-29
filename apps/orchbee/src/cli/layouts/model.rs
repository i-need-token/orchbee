//! Pure portable tree projection; canonical identities fence all leaf facts.
use orchbee_client_server_protocol::LaunchSelection;
use orchbee_workbench_protocol::{
    AreaNode, FloatingArea, Panel, PanelContent, PanelNode, PanelOrientation, Presentation,
    TerminalPresentationId, WebContentProfile, WorkbenchPanelId, WorkbenchTerminalContextId,
};
use serde_json::{Value, json};
use std::collections::{BTreeMap, BTreeSet};

pub(super) const MAX_PANELS: usize = 24;
pub(super) const MAX_DEPTH: usize = 16;
/// The refusal of a Panel a layout cannot hold, or of files and pages a Session cannot open.
pub(super) const CONTENT_UNSUPPORTED: &str = "content-unsupported";

/// Whether an export can hold every Panel of `root`: each holds a terminal, a web page, the page of
/// ports and processes, the usage page, or a file it shows by its path. A view without one, such as a
/// change or a search editor, lives only in the editor state an export never writes.
pub(super) fn portable(root: &PanelNode) -> bool {
    root.panels().into_iter().all(|panel| match &panel.content {
        PanelContent::Terminal(_)
        | PanelContent::Web(_)
        | PanelContent::Processes(_)
        | PanelContent::Usage(_) => true,
        PanelContent::File(file) => file.path.is_some(),
    })
}

pub(super) struct Leaf {
    pub(super) cwd: Option<String>,
    pub(super) launch: Option<LaunchSelection>,
}

pub(super) fn leaves(
    root: &PanelNode,
) -> Result<Vec<(&WorkbenchPanelId, &Presentation)>, &'static str> {
    fn walk<'a>(
        node: &'a PanelNode,
        depth: usize,
        panels: &mut usize,
        out: &mut Vec<(&'a WorkbenchPanelId, &'a Presentation)>,
    ) -> Result<(), &'static str> {
        if depth > MAX_DEPTH {
            return Err("layout-too-large");
        }
        match node {
            PanelNode::Panel(panel) => {
                let panel_id = &panel.panel_id;
                let terminal = panel.sole_terminal();
                if terminal.is_some_and(|terminal| {
                    terminal.child_presentations.len()
                        > orchbee_workbench_protocol::MAXIMUM_LAYOUT_CHILDREN
                }) {
                    return Err("layout-too-large");
                }
                if *panels == MAX_PANELS {
                    return Err("layout-too-large");
                }
                *panels += 1;
                // Only a terminal has members whose launch facts an export reads.
                if let Some(terminal) = terminal {
                    out.push((panel_id, &terminal.primary_presentation));
                    out.extend(
                        terminal
                            .child_presentations
                            .iter()
                            .map(|member| (panel_id, member)),
                    );
                }
            }
            PanelNode::Split { children, .. } => {
                for child in children.iter() {
                    walk(&child.node, depth + 1, panels, out)?;
                }
            }
        }
        Ok(())
    }
    let mut out = Vec::new();
    walk(root, 1, &mut 0, &mut out)?;
    Ok(out)
}

/// The portable tree of `root`, with the shared ratios and each bound member's `facts`.
pub(super) fn shared_tree(
    root: &PanelNode,
    facts: &BTreeMap<TerminalPresentationId, Leaf>,
) -> Result<Value, &'static str> {
    let panels = leaves(root)?;
    let bound: Vec<_> = panels
        .iter()
        .filter(|(_, member)| member.binding.is_some())
        .collect();
    if bound.len() != facts.len()
        || bound
            .iter()
            .any(|(_, member)| !facts.contains_key(&member.presentation_id))
    {
        return Err("layout-changed");
    }
    let mut used = BTreeSet::new();
    fn walk(
        node: &PanelNode,
        facts: &BTreeMap<TerminalPresentationId, Leaf>,
        used: &mut BTreeSet<String>,
    ) -> Result<Value, &'static str> {
        match node {
            PanelNode::Panel(panel) => {
                let panel_id = &panel.panel_id;
                let Some(terminal) = panel.sole_terminal() else {
                    return content(panel);
                };
                let primary_presentation = &terminal.primary_presentation;
                let child_presentations = &terminal.child_presentations;
                fn member(
                    presentation: &Presentation,
                    facts: &BTreeMap<TerminalPresentationId, Leaf>,
                ) -> Result<Value, &'static str> {
                    let mut value = json!({"presentationId":presentation.presentation_id,"name":presentation.label,
                        "start":presentation.binding.is_some(),"env":{},"label":presentation.custom_label,"cwd":null,"command":null});
                    if presentation.binding.is_some() {
                        let leaf = facts
                            .get(&presentation.presentation_id)
                            .ok_or("layout-changed")?;
                        if let Some(cwd) = &leaf.cwd {
                            value["cwd"] = json!(cwd);
                        }
                        if let Some(launch) = &leaf.launch {
                            value["command"] = json!(
                                std::iter::once(launch.executable())
                                    .chain(launch.arguments().iter().map(String::as_str))
                                    .collect::<Vec<_>>()
                            );
                        }
                    }
                    Ok(value)
                }
                Ok(json!({"type":"panel","panelId":panel_id,
                    "primary":member(primary_presentation,facts)?,
                    "children":child_presentations.iter().map(|p| member(p,facts)).collect::<Result<Vec<_>,_>>()?}))
            }
            PanelNode::Split {
                split_id,
                orientation,
                children,
                ratio,
            } => {
                if !used.insert(split_id.to_string()) {
                    return Err("layout-changed");
                }
                Ok(json!({"type":"split","direction":direction(*orientation),
                    "ratio":ratio,"first":walk(&children[0].node,facts,used)?,
                    "second":walk(&children[1].node,facts,used)?}))
            }
        }
    }
    walk(root, facts, &mut used)
}

/// A Panel holding no terminal, which names its content. A file keeps its path, machine and label,
/// the page of ports and processes its category; a web page keeps its address without query and
/// fragment and its machine. A Temporary page
/// exports as a blank page, since its address belongs to logins that end with it; no profile,
/// opener, title or editor state is written.
fn content(panel: &Panel) -> Result<Value, &'static str> {
    let content = match &panel.content {
        PanelContent::Terminal(_) => return Err(CONTENT_UNSUPPORTED),
        PanelContent::File(file) => json!({"kind":"file",
            "path":file.path.as_ref().ok_or(CONTENT_UNSUPPORTED)?,
            "machine":file.machine,"label":file.label}),
        PanelContent::Web(web) => {
            let url = match web.profile {
                WebContentProfile::Temporary { .. } => None,
                WebContentProfile::Default {} | WebContentProfile::Named { .. } => {
                    web.address.as_ref().map(|address| address.without_query())
                }
            };
            json!({"kind":"web","url":url,"machine":web.machine})
        }
        PanelContent::Processes(processes) => json!({"kind":"processes","view":processes.view}),
        PanelContent::Usage(_) => json!({"kind":"usage"}),
    };
    Ok(json!({"type":"panel","panelId":panel.panel_id,"content":content}))
}

const fn direction(orientation: PanelOrientation) -> &'static str {
    match orientation {
        PanelOrientation::Horizontal => "right",
        PanelOrientation::Vertical => "down",
    }
}

/// The portable tree of a Workspace's docked Areas, with each Area of Tabs as `tabs` writes it.
pub(super) fn area_tree(
    node: &AreaNode,
    tabs: &dyn Fn(&WorkbenchTerminalContextId) -> Value,
) -> Value {
    match node {
        AreaNode::Tabs {
            terminal_context_id,
        } => tabs(terminal_context_id),
        AreaNode::FileBar { area_id } => json!({"type":"file-bar","areaId":area_id}),
        AreaNode::Split {
            children,
            orientation,
            ratio,
            ..
        } => json!({"type":"split","direction":direction(*orientation),"ratio":ratio,
            "first":area_tree(&children[0].node,tabs),"second":area_tree(&children[1].node,tabs)}),
    }
}

/// A floating Area of a Workspace; a floating File Bar names the layout edge it goes back to.
pub(super) fn floating_area(
    area: &FloatingArea,
    tabs: &dyn Fn(&WorkbenchTerminalContextId) -> Value,
) -> Value {
    match area {
        FloatingArea::Tabs {
            terminal_context_id,
            ..
        } => tabs(terminal_context_id),
        FloatingArea::FileBar { area_id, side } => {
            json!({"type":"file-bar","areaId":area_id,"side":side})
        }
    }
}

#[cfg(test)]
mod tests;

//! The shared part: the Workspace's Areas, Tabs, splits, Panels and contents as the snapshot holds
//! them, the same for every window and read with no window running.
use crate::{
    agent_projection as model,
    cli::{results, workbench_agents},
};
use orchbee_workbench_protocol::{
    AreaNode, FloatingArea, PanelContent, PanelNode, Snapshot, Tab, TerminalContent,
    WorkbenchPlacement, WorkbenchSplitRatio, WorkbenchTerminalContextId, Workspace,
};
use serde_json::{Value, json};
use std::collections::{BTreeMap, BTreeSet};

pub(super) struct Shared<'a> {
    pub(super) snapshot: &'a Snapshot,
    pub(super) workspace: &'a Workspace,
    /// The live Agents, whose most urgent state each terminal content reports.
    pub(super) agents: &'a [model::Row],
    /// The caller's terminal, when it stands in this Workspace.
    pub(super) caller: Option<&'a results::TerminalRow>,
}

impl Shared<'_> {
    /// The shared member, naming each other machine it places something on by the label this
    /// computer saved for it, which `machine_labels` reads only when there is one.
    pub(super) fn document(
        &self,
        machine_labels: impl FnOnce() -> BTreeMap<String, String>,
    ) -> Value {
        let placement = self.placement();
        let (root, floating) = match &self.workspace.layout {
            Some(layout) => (
                self.area(&layout.root),
                layout
                    .floating
                    .iter()
                    .map(|area| self.floating(area))
                    .collect(),
            ),
            // The Server leaves out a layout equal to the implicit one: the Workspace's one Area
            // of Tabs with the File Bar on its right at even shares and nothing floating. The
            // snapshot then names no Area for that File Bar.
            None => (
                json!({
                    "kind": "split",
                    "orientation": "horizontal",
                    "ratio": WorkbenchSplitRatio::HALF,
                    "children": [
                        self.tabs(&self.workspace.terminal_context_id),
                        {"kind": "file-bar", "areaId": null},
                    ],
                }),
                Vec::new(),
            ),
        };
        let machines = self.machines(&placement);
        let labels = if machines.is_empty() {
            BTreeMap::new()
        } else {
            machine_labels()
        };
        let machines = machines
            .into_iter()
            .map(|machine| json!({"machine": machine, "label": labels.get(&machine)}))
            .collect::<Vec<_>>();
        json!({
            "workspaceId": self.workspace.workspace_id,
            "label": self.workspace.label,
            "machine": placement,
            "machines": machines,
            "root": root,
            "floating": floating,
            "caller": self.caller.map(|row| json!({
                "terminalContextId": row.terminal_context_id,
                "tabId": row.tab_id,
                "panelId": row.panel_id,
                "presentationId": row.presentation_id,
            })),
        })
    }

    fn placement(&self) -> WorkbenchPlacement {
        self.snapshot
            .navigation
            .context_placement(&self.workspace.terminal_context_id)
    }

    fn area(&self, node: &AreaNode) -> Value {
        match node {
            AreaNode::Tabs {
                terminal_context_id,
            } => self.tabs(terminal_context_id),
            AreaNode::FileBar { area_id } => json!({"kind": "file-bar", "areaId": area_id}),
            AreaNode::Split {
                children,
                orientation,
                ratio,
                ..
            } => json!({
                "kind": "split",
                "orientation": orientation,
                "ratio": ratio,
                "children": children.iter().map(|slot| self.area(&slot.node)).collect::<Vec<_>>(),
            }),
        }
    }

    fn floating(&self, area: &FloatingArea) -> Value {
        match area {
            FloatingArea::Tabs {
                terminal_context_id,
                ..
            } => self.tabs(terminal_context_id),
            FloatingArea::FileBar { area_id, side } => {
                json!({"kind": "file-bar", "areaId": area_id, "side": side})
            }
        }
    }

    fn tabs(&self, terminal_context_id: &WorkbenchTerminalContextId) -> Value {
        // Validation keeps every Area of Tabs a layout names among the snapshot's contexts.
        let context = self
            .snapshot
            .terminal_contexts
            .iter()
            .find(|context| &context.terminal_context_id == terminal_context_id);
        let groups = context.map_or_else(Vec::new, |context| {
            context
                .groups
                .iter()
                .map(|group| {
                    json!({"groupId": group.group_id, "label": group.label, "color": group.color})
                })
                .collect()
        });
        let tabs = context.map_or_else(Vec::new, |context| {
            context
                .tabs
                .iter()
                .enumerate()
                .map(|(position, tab)| self.tab(tab, position))
                .collect()
        });
        json!({
            "kind": "tabs",
            "terminalContextId": terminal_context_id,
            "groups": groups,
            "tabs": tabs,
        })
    }

    fn tab(&self, tab: &Tab, position: usize) -> Value {
        json!({
            "tabId": tab.tab_id,
            "label": tab.display_label(position),
            "groupId": tab.group_id,
            "pinned": tab.pinned,
            "root": self.panel(&tab.root),
        })
    }

    fn panel(&self, node: &PanelNode) -> Value {
        match node {
            PanelNode::Panel(panel) => json!({
                "kind": "panel",
                "panelId": panel.panel_id,
                "content": self.content(&panel.content),
            }),
            PanelNode::Split {
                children,
                orientation,
                ratio,
                ..
            } => json!({
                "kind": "split",
                "orientation": orientation,
                "ratio": ratio,
                "children": children.iter().map(|slot| self.panel(&slot.node)).collect::<Vec<_>>(),
            }),
        }
    }

    /// The content as `panel get` spells it; a terminal also names the machine it runs on and the
    /// most urgent state of the Agents in it, null for none.
    fn content(&self, content: &PanelContent) -> Value {
        let mut value = results::content_json(&results::content_row(content), true);
        if let PanelContent::Terminal(terminal) = content {
            value["machine"] = json!(terminal.primary_presentation.placement(&self.placement()));
            value["agentStatus"] = self.agent_status(terminal);
        }
        value
    }

    fn agent_status(&self, terminal: &TerminalContent) -> Value {
        let statuses = self
            .agents
            .iter()
            .filter(|agent| {
                terminal.presentations().any(|presentation| {
                    agent.in_presentation(presentation.presentation_id.as_str())
                })
            })
            .map(model::Row::status)
            .collect::<Vec<_>>();
        if statuses.is_empty() {
            Value::Null
        } else {
            json!(workbench_agents::aggregate(&statuses))
        }
    }

    /// The other machines the Workspace places something on: its own and those of its terminals,
    /// files and pages.
    fn machines(&self, placement: &WorkbenchPlacement) -> BTreeSet<String> {
        let mut machines = BTreeSet::new();
        let mut name = |placement: &WorkbenchPlacement| {
            if let Some(machine) = placement.machine() {
                machines.insert(machine.as_str().to_owned());
            }
        };
        name(placement);
        for context in self.snapshot.terminal_contexts.iter().filter(|context| {
            self.workspace
                .holds_terminal_context(&context.terminal_context_id)
        }) {
            for tab in &context.tabs {
                for panel in tab.root.panels() {
                    match &panel.content {
                        PanelContent::Terminal(terminal) => {
                            name(&terminal.primary_presentation.placement(placement));
                        }
                        PanelContent::File(file) => name(&file.machine),
                        PanelContent::Web(web) => name(&web.machine),
                        // They show every machine, so they stand on none.
                        PanelContent::Processes(_) | PanelContent::Usage(_) => {}
                    }
                }
            }
        }
        machines
    }
}

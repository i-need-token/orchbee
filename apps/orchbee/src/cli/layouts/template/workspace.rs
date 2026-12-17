//! A whole Workspace as a version 2 export writes it: the docked Area tree with every Tab of each
//! Area, and what floats. Every Tab keeps the bounds of a Tab layout.
use super::{Grammar, Object, Plan, node};
use orchbee_workbench_protocol::{
    FileBarSide, MAXIMUM_AREA_NODE_DEPTH, MAXIMUM_AREAS_PER_WORKSPACE, MAXIMUM_TABS_PER_CONTEXT,
    PanelOrientation, WorkbenchAreaId, WorkbenchAreaTemplate, WorkbenchFloatingAreaTemplate,
    WorkbenchLabel, WorkbenchSplitRatio, WorkbenchTabId, WorkbenchTemplateTab,
    WorkbenchTerminalContextId, WorkbenchWorkspaceId, WorkbenchWorkspaceLayoutTemplate,
};
use serde_json::value::RawValue;

/// A Workspace's whole layout: the structure the Session puts in place, and the creation order of
/// each of its Tabs, in the order `layout.tabs()` gives them.
#[derive(Debug, Eq, PartialEq)]
pub(in crate::cli::layouts) struct Workspace {
    pub(in crate::cli::layouts) layout: WorkbenchWorkspaceLayoutTemplate,
    pub(in crate::cli::layouts) plans: Vec<Plan>,
}

pub(super) fn parse(mut fields: Object) -> Result<Workspace, &'static str> {
    fields.decode::<WorkbenchWorkspaceId>("workspaceId")?;
    let root = fields.take("root")?;
    let floating: Vec<Box<RawValue>> = fields.decode("floating")?;
    fields.finish()?;
    let mut areas = Areas {
        count: 0,
        plans: Vec::new(),
    };
    let root = areas.docked(Object::parse(&root)?, 1)?;
    let floating = floating
        .iter()
        .map(|area| areas.floating(Object::parse(area)?))
        .collect::<Result<Vec<_>, _>>()?;
    Ok(Workspace {
        // What the bounds above leave is the shape: one File Bar, and no Area without its Tabs.
        layout: WorkbenchWorkspaceLayoutTemplate::new(root, floating)
            .map_err(|_| "invalid-layout")?,
        plans: areas.plans,
    })
}

/// The Areas read so far, and the creation order of every Tab in them.
struct Areas {
    count: usize,
    plans: Vec<Plan>,
}

impl Areas {
    fn docked(
        &mut self,
        mut fields: Object,
        depth: usize,
    ) -> Result<WorkbenchAreaTemplate, &'static str> {
        if depth > MAXIMUM_AREA_NODE_DEPTH {
            return Err("layout-too-large");
        }
        match fields.string("type")?.as_str() {
            "tabs" => Ok(WorkbenchAreaTemplate::Tabs {
                tabs: self.tabs(fields)?,
            }),
            "file-bar" => {
                self.admit()?;
                // The File Bar of a Workspace on the implicit layout names no Area.
                fields.decode::<Option<WorkbenchAreaId>>("areaId")?;
                fields.finish()?;
                Ok(WorkbenchAreaTemplate::FileBar {})
            }
            "split" => {
                let orientation = match fields.string("direction")?.as_str() {
                    "right" => PanelOrientation::Horizontal,
                    "down" => PanelOrientation::Vertical,
                    _ => return Err("invalid-layout"),
                };
                let ratio = fields.decode::<WorkbenchSplitRatio>("ratio")?;
                let first = fields.take("first")?;
                let second = fields.take("second")?;
                fields.finish()?;
                let first = self.docked(Object::parse(&first)?, depth + 1)?;
                let second = self.docked(Object::parse(&second)?, depth + 1)?;
                Ok(WorkbenchAreaTemplate::Split {
                    children: Box::new([first, second]),
                    orientation,
                    ratio,
                })
            }
            _ => Err("invalid-layout"),
        }
    }

    fn floating(
        &mut self,
        mut fields: Object,
    ) -> Result<WorkbenchFloatingAreaTemplate, &'static str> {
        match fields.string("type")?.as_str() {
            "tabs" => Ok(WorkbenchFloatingAreaTemplate::Tabs {
                tabs: self.tabs(fields)?,
            }),
            "file-bar" => {
                self.admit()?;
                fields.decode::<WorkbenchAreaId>("areaId")?;
                let side = fields.decode::<FileBarSide>("side")?;
                fields.finish()?;
                Ok(WorkbenchFloatingAreaTemplate::FileBar { side })
            }
            _ => Err("invalid-layout"),
        }
    }

    fn tabs(&mut self, mut fields: Object) -> Result<Vec<WorkbenchTemplateTab>, &'static str> {
        self.admit()?;
        fields.decode::<WorkbenchTerminalContextId>("terminalContextId")?;
        let tabs: Vec<Box<RawValue>> = fields.decode("tabs")?;
        fields.finish()?;
        if tabs.len() > MAXIMUM_TABS_PER_CONTEXT {
            return Err("layout-too-large");
        }
        tabs.iter()
            .enumerate()
            .map(|(index, tab)| self.tab(Object::parse(tab)?, index))
            .collect()
    }

    fn tab(
        &mut self,
        mut fields: Object,
        index: usize,
    ) -> Result<WorkbenchTemplateTab, &'static str> {
        fields.decode::<WorkbenchTabId>("tabId")?;
        let label = fields.decode::<Option<WorkbenchLabel>>("label")?;
        let root = fields.take("root")?;
        fields.finish()?;
        let plan = node(
            Object::parse(&root)?,
            1,
            &mut 0,
            Grammar::Export { version: 2 },
        )?
        .plan();
        // A Tab without a manual label is numbered by its place in its Area.
        let automatic_label = label.is_none();
        let label = match label {
            Some(label) => label,
            None => {
                WorkbenchLabel::parse(&(index + 1).to_string()).map_err(|_| "invalid-layout")?
            }
        };
        let layout = plan.layout.clone();
        self.plans.push(plan);
        Ok(WorkbenchTemplateTab {
            label,
            automatic_label,
            layout,
        })
    }

    /// Takes one more Area within what a Workspace holds.
    fn admit(&mut self) -> Result<(), &'static str> {
        self.count += 1;
        if self.count > MAXIMUM_AREAS_PER_WORKSPACE {
            return Err("layout-too-large");
        }
        Ok(())
    }
}

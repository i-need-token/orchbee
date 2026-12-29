//! Complete portable input admission and deterministic creation order, before capabilities.
mod member;
mod object;
mod workspace;
pub(super) use member::Member;
use object::Object;
use orchbee_connection_handshake::{
    WORKBENCH_AREAS, WORKBENCH_LOCAL_PAGES, WORKBENCH_PROCESSES, WORKBENCH_USAGE,
    WORKBENCH_WEB_PAGES,
};
use orchbee_workbench_protocol::{
    ClientSplitPath, ClientSplitRatio, PanelOrientation, ProcessesView, WebContentAddress,
    WorkbenchDirectoryPath, WorkbenchLabel, WorkbenchLayoutNode, WorkbenchLayoutTemplate,
    WorkbenchPanelSplitDirection, WorkbenchPlacement,
};
use serde_json::value::RawValue;
pub(super) use workspace::Workspace;

pub(super) const MAX_BYTES: usize = 1024 * 1024;

/// What an input describes: one Tab's Panels, or a whole Workspace.
#[derive(Debug, Eq, PartialEq)]
pub(super) enum Layout {
    Tab(Node),
    Workspace(Workspace),
}

#[cfg(test)]
impl Layout {
    /// The creation order of an input known to describe one Tab.
    pub(super) fn plan(&self) -> Plan {
        match self {
            Self::Tab(root) => root.plan(),
            Self::Workspace(_) => panic!("a Workspace layout"),
        }
    }
}

/// What a Panel of the layout holds: terminals to create, or a file or page to open.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) enum Leaf {
    Terminal {
        primary: Member,
        children: Vec<Member>,
    },
    Content(Content),
}
impl Leaf {
    /// The terminals the Panel holds, its primary first; none for a file or page.
    pub(super) fn members(&self) -> impl Iterator<Item = &Member> {
        let (primary, children) = match self {
            Self::Terminal { primary, children } => (Some(primary), children.as_slice()),
            Self::Content(_) => (None, [].as_slice()),
        };
        primary.into_iter().chain(children)
    }
}

/// A file or page a version 2 export names: a file by its path, machine and label; a page by its
/// address without query and fragment, or none for a blank page, and its machine.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) enum Content {
    File {
        path: WorkbenchDirectoryPath,
        machine: WorkbenchPlacement,
        label: WorkbenchLabel,
    },
    Web {
        address: Option<WebContentAddress>,
        machine: WorkbenchPlacement,
    },
    /// The page of ports and processes.
    Processes { view: ProcessesView },
    /// The usage page.
    Usage,
}

impl Content {
    /// The capability a Session lists that can open it.
    const fn capability(&self) -> &'static str {
        match self {
            Self::File { .. } => WORKBENCH_AREAS,
            Self::Web {
                address: Some(WebContentAddress::File(_)),
                ..
            } => WORKBENCH_LOCAL_PAGES,
            Self::Web { .. } => WORKBENCH_WEB_PAGES,
            Self::Processes { .. } => WORKBENCH_PROCESSES,
            Self::Usage => WORKBENCH_USAGE,
        }
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) enum Node {
    Panel(Leaf),
    Split {
        direction: WorkbenchPanelSplitDirection,
        ratio: ClientSplitRatio,
        first: Box<Self>,
        second: Box<Self>,
    },
}

#[derive(Debug, Eq, PartialEq)]
pub(super) struct Split {
    pub(super) source: usize,
    pub(super) created: usize,
    pub(super) direction: WorkbenchPanelSplitDirection,
    pub(super) ratio: ClientSplitRatio,
    pub(super) path: ClientSplitPath,
}

#[derive(Debug, Eq, PartialEq)]
pub(super) struct Plan {
    pub(super) layout: WorkbenchLayoutTemplate,
    pub(super) leaves: Vec<Leaf>,
    pub(super) splits: Vec<Split>,
}

impl Plan {
    /// The capabilities a Session lists that can open the files and pages of the layout.
    pub(super) fn needs(&self) -> impl Iterator<Item = &'static str> {
        self.leaves.iter().filter_map(|leaf| match leaf {
            Leaf::Terminal { .. } => None,
            Leaf::Content(content) => Some(content.capability()),
        })
    }
}

impl Node {
    fn structural(&self) -> WorkbenchLayoutNode {
        match self {
            Self::Panel(Leaf::Terminal { primary, children }) => WorkbenchLayoutNode::Panel {
                primary: primary.structural(),
                children: children.iter().map(Member::structural).collect(),
            },
            // A window names the view of a file placed by its path, as opening it from its File
            // Bar would.
            Self::Panel(Leaf::Content(Content::File {
                path,
                machine,
                label,
            })) => WorkbenchLayoutNode::File {
                path: path.clone(),
                machine: machine.clone(),
                label: label.clone(),
                editor: None,
            },
            Self::Panel(Leaf::Content(Content::Web { address, machine })) => {
                let (url, file_url) = address
                    .clone()
                    .map_or((None, None), WebContentAddress::members);
                WorkbenchLayoutNode::Web {
                    url,
                    file_url,
                    machine: machine.clone(),
                }
            }
            Self::Panel(Leaf::Content(Content::Processes { view })) => {
                WorkbenchLayoutNode::Processes { view: *view }
            }
            Self::Panel(Leaf::Content(Content::Usage)) => WorkbenchLayoutNode::Usage {},
            Self::Split {
                direction,
                first,
                second,
                ..
            } => WorkbenchLayoutNode::Split {
                orientation: match direction {
                    WorkbenchPanelSplitDirection::Right => PanelOrientation::Horizontal,
                    WorkbenchPanelSplitDirection::Below => PanelOrientation::Vertical,
                    WorkbenchPanelSplitDirection::Above | WorkbenchPanelSplitDirection::Left => {
                        unreachable!("admitted portable direction")
                    }
                },
                children: Box::new([first.structural(), second.structural()]),
            },
        }
    }

    fn first_leaf(&self) -> &Leaf {
        match self {
            Self::Panel(leaf) => leaf,
            Self::Split { first, .. } => first.first_leaf(),
        }
    }

    pub(super) fn plan(&self) -> Plan {
        fn walk(node: &Node, source: usize, path: &mut Vec<u8>, plan: &mut Plan) {
            if let Node::Split {
                direction,
                ratio,
                first,
                second,
            } = node
            {
                let created = plan.leaves.len();
                plan.leaves.push(second.first_leaf().clone());
                plan.splits.push(Split {
                    source,
                    created,
                    direction: *direction,
                    ratio: *ratio,
                    path: ClientSplitPath::new(path.clone()).expect("admitted layout depth"),
                });
                path.push(0);
                walk(first, source, path, plan);
                path.pop();
                path.push(1);
                walk(second, created, path, plan);
                path.pop();
            }
        }
        fn number(node: &mut Node, next: &mut usize) {
            match node {
                Node::Panel(leaf) => {
                    *next += 1;
                    if let Leaf::Terminal { primary, .. } = leaf
                        && primary.automatic_name
                    {
                        primary.name = WorkbenchLabel::parse(&next.to_string())
                            .expect("bounded numeric label");
                    }
                }
                Node::Split { first, second, .. } => {
                    number(first, next);
                    number(second, next);
                }
            }
        }
        let mut normalized = self.clone();
        number(&mut normalized, &mut 0);
        let mut plan = Plan {
            layout: WorkbenchLayoutTemplate::new(normalized.structural())
                .expect("admitted portable bounds"),
            leaves: vec![normalized.first_leaf().clone()],
            splits: Vec::new(),
        };
        walk(&normalized, 0, &mut vec![], &mut plan);
        plan
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum InputError {
    InvalidLayout,
    TooLarge,
    UnsupportedVersion(u32),
}
impl InputError {
    pub(super) const fn reason(self) -> &'static str {
        match self {
            Self::InvalidLayout => "invalid-layout",
            Self::TooLarge => "layout-too-large",
            Self::UnsupportedVersion(_) => "layout-version-unsupported",
        }
    }
}
impl From<&'static str> for InputError {
    fn from(reason: &'static str) -> Self {
        match reason {
            "layout-too-large" => Self::TooLarge,
            _ => Self::InvalidLayout,
        }
    }
}

/// Which grammar a node follows: a hand-written description, or a native export of a version.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Grammar {
    Description,
    Export { version: u32 },
}

pub(super) fn parse(bytes: &[u8]) -> Result<Layout, InputError> {
    if bytes.len() > MAX_BYTES {
        return Err(InputError::TooLarge);
    }
    let bytes = bytes.strip_prefix(&[0xef, 0xbb, 0xbf]).unwrap_or(bytes);
    let mut fields: Object = serde_json::from_slice(bytes).map_err(|_| "invalid-layout")?;
    let (root, grammar) = if fields.contains("schema") {
        let version = fields.decode::<u32>("version")?;
        if fields.string("schema")? != "orchbee.layout.export" {
            return Err(InputError::InvalidLayout);
        }
        if !matches!(version, 1 | 2) {
            return Err(InputError::UnsupportedVersion(version));
        }
        let mut source = Object::parse(&fields.take("source")?)?;
        if source.string("kind")? != "layout-observation" {
            return Err(InputError::InvalidLayout);
        }
        source.decode::<orchbee_workbench_protocol::SessionId>("sessionId")?;
        source.decode::<orchbee_workbench_protocol::WorkbenchRevision>("revision")?;
        let client =
            source.decode::<Option<orchbee_workbench_protocol::WorkbenchClientId>>("clientId")?;
        let view = source
            .decode::<Option<orchbee_workbench_protocol::WorkbenchRevision>>("viewRevision")?;
        let shared = match source.string("scope")?.as_str() {
            "shared" if client.is_none() && view.is_none() => true,
            "client" if client.is_some() && view.is_some() => false,
            _ => return Err(InputError::InvalidLayout),
        };
        source.finish()?;
        let mut result = Object::parse(&fields.take("result")?)?;
        if version == 2 && result.contains("workspace") {
            let workspace = result.take("workspace")?;
            result.finish()?;
            fields.finish()?;
            // A Workspace layout holds no Client's view.
            if !shared {
                return Err(InputError::InvalidLayout);
            }
            return Ok(Layout::Workspace(workspace::parse(Object::parse(
                &workspace,
            )?)?));
        }
        let layout = result.take("layout")?;
        result.finish()?;
        fields.finish()?;
        (
            export_description(Object::parse(&layout)?, shared)?,
            Grammar::Export { version },
        )
    } else if fields.contains("root") {
        (description(fields)?, Grammar::Description)
    } else {
        return Ok(Layout::Tab(node(fields, 1, &mut 0, Grammar::Description)?));
    };
    Ok(Layout::Tab(node(
        Object::parse(&root)?,
        1,
        &mut 0,
        grammar,
    )?))
}

fn export_description(mut fields: Object, shared: bool) -> Result<Box<RawValue>, &'static str> {
    use orchbee_workbench_protocol::{
        WorkbenchPanelId, WorkbenchTabId, WorkbenchTerminalContextId, WorkbenchWorkspaceId,
    };
    fields.decode::<WorkbenchWorkspaceId>("workspaceId")?;
    fields.decode::<WorkbenchTerminalContextId>("terminalContextId")?;
    fields.decode::<WorkbenchTabId>("tabId")?;
    let focus = fields.decode::<Option<WorkbenchPanelId>>("focusedPanelId")?;
    let maximized = fields.decode::<Option<bool>>("maximized")?;
    if (shared && (focus.is_some() || maximized.is_some())) || (!shared && maximized.is_none()) {
        return Err("invalid-layout");
    }
    let root = fields.take("root")?;
    fields.finish()?;
    Ok(root)
}

fn description(mut fields: Object) -> Result<Box<RawValue>, &'static str> {
    let root = fields.take("root")?;
    for name in [
        "workspaceId",
        "terminalContextId",
        "tabId",
        "focusedPanelId",
    ] {
        fields.optional_string(name)?;
    }
    if fields.contains("maximized") {
        fields.decode::<Option<bool>>("maximized")?;
    }
    fields.finish()?;
    Ok(root)
}

fn node(
    mut fields: Object,
    depth: usize,
    count: &mut usize,
    grammar: Grammar,
) -> Result<Node, &'static str> {
    if depth > super::model::MAX_DEPTH {
        return Err("layout-too-large");
    }
    let current_export = matches!(grammar, Grammar::Export { .. });
    let kind = fields.string("type")?;
    match kind.as_str() {
        "panel" => {
            // A version 2 Panel holding a file or a page names its content.
            if grammar == (Grammar::Export { version: 2 }) && fields.contains("content") {
                *count += 1;
                if *count > super::model::MAX_PANELS {
                    return Err("layout-too-large");
                }
                fields.decode::<orchbee_workbench_protocol::WorkbenchPanelId>("panelId")?;
                let content = content(Object::parse(&fields.take("content")?)?)?;
                fields.finish()?;
                return Ok(Node::Panel(Leaf::Content(content)));
            }
            if current_export {
                fields.require(&["panelId", "primary", "children"])?;
            }
            *count += 1;
            if *count > super::model::MAX_PANELS {
                return Err("layout-too-large");
            }
            if current_export {
                fields.decode::<orchbee_workbench_protocol::WorkbenchPanelId>("panelId")?;
            } else {
                fields.optional_string("panelId")?;
            }
            // Earlier builds exported a right-click owner on every Panel; its two
            // values are read and dropped, and anything else still rejects.
            if fields.contains("rightClick")
                && !matches!(fields.string("rightClick")?.as_str(), "orchbee" | "panel")
            {
                return Err("invalid-layout");
            }
            if fields.contains("primary") {
                let primary = member::parse(
                    Object::parse(&fields.take("primary")?)?,
                    true,
                    current_export,
                )?;
                let children = if fields.contains("children") {
                    let children: Vec<Box<RawValue>> = fields.decode("children")?;
                    if children.len() > orchbee_workbench_protocol::MAXIMUM_LAYOUT_CHILDREN {
                        return Err("layout-too-large");
                    }
                    children
                        .iter()
                        .map(|raw| member::parse(Object::parse(raw)?, true, current_export))
                        .collect::<Result<Vec<_>, _>>()?
                } else {
                    Vec::new()
                };
                fields.finish()?;
                Ok(Node::Panel(Leaf::Terminal { primary, children }))
            } else {
                let primary = member::parse(fields, false, false)?;
                Ok(Node::Panel(Leaf::Terminal {
                    primary,
                    children: Vec::new(),
                }))
            }
        }
        "split" => {
            let direction = match fields.string("direction")?.as_str() {
                "right" => WorkbenchPanelSplitDirection::Right,
                "down" => WorkbenchPanelSplitDirection::Below,
                _ => return Err("invalid-layout"),
            };
            let ratio = fields.decode::<f64>("ratio")?;
            if !ratio.is_finite() || (current_export && !(0.1..=0.9).contains(&ratio)) {
                return Err("invalid-layout");
            }
            let ratio =
                ClientSplitRatio::new(ratio.clamp(0.1, 0.9)).map_err(|_| "invalid-layout")?;
            let first = fields.take("first")?;
            let second = fields.take("second")?;
            fields.finish()?;
            let first = node(Object::parse(&first)?, depth + 1, count, grammar)?;
            let second = node(Object::parse(&second)?, depth + 1, count, grammar)?;
            Ok(Node::Split {
                direction,
                ratio,
                first: Box::new(first),
                second: Box::new(second),
            })
        }
        _ => Err("invalid-layout"),
    }
}

/// A file or page content as an export writes it.
fn content(mut fields: Object) -> Result<Content, &'static str> {
    let content = match fields.string("kind")?.as_str() {
        "file" => Content::File {
            path: fields.decode("path")?,
            machine: fields.decode("machine")?,
            label: WorkbenchLabel::parse(&fields.string("label")?).map_err(|_| "invalid-layout")?,
        },
        "web" => Content::Web {
            address: fields
                .decode::<Option<String>>("url")?
                .map(|url| WebContentAddress::parse(&url).ok_or("invalid-layout"))
                .transpose()?,
            machine: fields.decode("machine")?,
        },
        "processes" => Content::Processes {
            view: fields.decode("view")?,
        },
        "usage" => Content::Usage,
        _ => return Err("invalid-layout"),
    };
    fields.finish()?;
    Ok(content)
}

#[cfg(test)]
mod tests;

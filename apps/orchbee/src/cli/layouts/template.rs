//! Complete portable input admission and deterministic creation order, before capabilities.
mod member;
mod object;
pub(super) use member::Member;
use object::Object;
use orchbee_workbench_protocol::{
    ClientSplitPath, ClientSplitRatio, PanelOrientation, WorkbenchLayoutNode,
    WorkbenchLayoutTemplate, WorkbenchPanelSplitDirection,
};
use serde_json::value::RawValue;

pub(super) const MAX_BYTES: usize = 1024 * 1024;

#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) struct Leaf {
    pub(super) primary: Member,
    pub(super) children: Vec<Member>,
}
impl Leaf {
    pub(super) fn members(&self) -> impl Iterator<Item = &Member> {
        std::iter::once(&self.primary).chain(&self.children)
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

impl Node {
    fn structural(&self) -> WorkbenchLayoutNode {
        match self {
            Self::Panel(leaf) => WorkbenchLayoutNode::Panel {
                primary: leaf.primary.structural(),
                children: leaf.children.iter().map(Member::structural).collect(),
            },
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
                    if leaf.primary.automatic_name {
                        leaf.primary.name =
                            orchbee_workbench_protocol::WorkbenchLabel::parse(&next.to_string())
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
    /// A Panel holds a file or a page, which applying a layout does not open.
    ContentUnsupported,
    /// The layout describes a whole Workspace, which apply does not take.
    WorkspaceTemplate,
}
impl InputError {
    pub(super) const fn reason(self) -> &'static str {
        match self {
            Self::InvalidLayout => "invalid-layout",
            Self::TooLarge => "layout-too-large",
            Self::UnsupportedVersion(_) => "layout-version-unsupported",
            Self::ContentUnsupported => super::model::CONTENT_UNSUPPORTED,
            Self::WorkspaceTemplate => "workspace-template-unsupported",
        }
    }

    /// A valid layout this build cannot apply is refused; anything else is invalid input.
    pub(super) const fn kind(self) -> crate::cli::FailureKind {
        match self {
            Self::ContentUnsupported | Self::WorkspaceTemplate => crate::cli::FailureKind::Denied,
            Self::InvalidLayout | Self::TooLarge | Self::UnsupportedVersion(_) => {
                crate::cli::FailureKind::InvalidUsage
            }
        }
    }
}
impl From<&'static str> for InputError {
    fn from(reason: &'static str) -> Self {
        match reason {
            "layout-too-large" => Self::TooLarge,
            super::model::CONTENT_UNSUPPORTED => Self::ContentUnsupported,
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

pub(super) fn parse(bytes: &[u8]) -> Result<Node, InputError> {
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
            let mut workspace = Object::parse(&result.take("workspace")?)?;
            workspace.decode::<orchbee_workbench_protocol::WorkbenchWorkspaceId>("workspaceId")?;
            workspace.take("root")?;
            workspace.take("floating")?;
            workspace.finish()?;
            result.finish()?;
            fields.finish()?;
            // A Workspace layout holds no Client's view.
            if !shared {
                return Err(InputError::InvalidLayout);
            }
            return Err(InputError::WorkspaceTemplate);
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
        return node(fields, 1, &mut 0, Grammar::Description).map_err(Into::into);
    };
    node(Object::parse(&root)?, 1, &mut 0, grammar).map_err(Into::into)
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
                content(Object::parse(&fields.take("content")?)?)?;
                fields.finish()?;
                return Err(super::model::CONTENT_UNSUPPORTED);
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
                Ok(Node::Panel(Leaf { primary, children }))
            } else {
                let primary = member::parse(fields, false, false)?;
                Ok(Node::Panel(Leaf {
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
            let first = node(Object::parse(&first)?, depth + 1, count, grammar);
            let second = node(Object::parse(&second)?, depth + 1, count, grammar);
            match (first, second) {
                (Ok(first), Ok(second)) => Ok(Node::Split {
                    direction,
                    ratio,
                    first: Box::new(first),
                    second: Box::new(second),
                }),
                // A refused content waits for the rest of the tree, which may still be invalid.
                (Err(super::model::CONTENT_UNSUPPORTED), Err(error)) => Err(error),
                (Err(error), _) | (Ok(_), Err(error)) => Err(error),
            }
        }
        _ => Err("invalid-layout"),
    }
}

/// A file or page content as an export writes it, read in full so that a malformed one is
/// invalid rather than refused.
fn content(mut fields: Object) -> Result<(), &'static str> {
    use orchbee_workbench_protocol::{WebContentUrl, WorkbenchDirectoryPath, WorkbenchPlacement};
    match fields.string("kind")?.as_str() {
        "file" => {
            fields.decode::<WorkbenchDirectoryPath>("path")?;
            fields.decode::<WorkbenchPlacement>("machine")?;
            fields.string("label")?;
        }
        "web" => {
            fields.decode::<Option<WebContentUrl>>("url")?;
            fields.decode::<WorkbenchPlacement>("machine")?;
        }
        _ => return Err("invalid-layout"),
    }
    fields.finish()
}

#[cfg(test)]
mod tests;

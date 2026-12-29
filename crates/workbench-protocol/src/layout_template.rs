//! Identity-free structure admission for atomic unbound Tab and Workspace materialization.
use crate::{
    ContractError, FileBarSide, FileContentEditor, MAXIMUM_AREA_NODE_DEPTH,
    MAXIMUM_AREAS_PER_WORKSPACE, MAXIMUM_TABS_PER_CONTEXT, PanelCustomLabel, PanelOrientation,
    ProcessesView, WebContentFileUrl, WebContentUrl, WorkbenchDirectoryPath, WorkbenchLabel,
    WorkbenchPlacement, WorkbenchSplitRatio, model::present,
};
use serde::{Deserialize, Deserializer, Serialize, de};

/// The most Panels a template holds, whatever their contents.
pub const MAXIMUM_LAYOUT_PANELS: usize = 24;
pub const MAXIMUM_LAYOUT_DEPTH: usize = 16;
pub const MAXIMUM_LAYOUT_CHILDREN: usize = 16;
pub const MAXIMUM_ENCODED_LAYOUT_COMMAND_BYTES: usize = 1024 * 1024;

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WorkbenchLayoutPresentation {
    pub label: WorkbenchLabel,
    #[serde(deserialize_with = "Option::deserialize")]
    pub custom_label: Option<PanelCustomLabel>,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "lowercase",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum WorkbenchLayoutNode {
    /// A Panel holding a main terminal with its child terminals, none of them started.
    Panel {
        primary: WorkbenchLayoutPresentation,
        children: Vec<WorkbenchLayoutPresentation>,
    },
    /// A Panel holding the file `path` on `machine`, shown as `editor` names it; without one, the
    /// File Bar's editors show it as opening that file from the File Bar does. Sent only to a
    /// Server that lists `workbench-areas`.
    File {
        path: WorkbenchDirectoryPath,
        machine: WorkbenchPlacement,
        label: WorkbenchLabel,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "present"
        )]
        editor: Option<FileContentEditor>,
    },
    /// A Panel holding a page at `url` or at the file `file_url` of `machine`, never both, else a
    /// blank one, that runs on `machine` in the Default profile. Sent only to a Server that lists
    /// `workbench-web-pages`, and with `file_url` to one that lists `workbench-local-pages`.
    Web {
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "present"
        )]
        url: Option<WebContentUrl>,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "present"
        )]
        file_url: Option<WebContentFileUrl>,
        machine: WorkbenchPlacement,
    },
    /// A Panel holding the page of ports and processes. Sent only to a Server that lists
    /// `workbench-processes`.
    Processes { view: ProcessesView },
    /// A Panel holding the usage page. Sent only to a Server that lists `workbench-usage`.
    Usage {},
    Split {
        orientation: PanelOrientation,
        children: Box<[Self; 2]>,
    },
}

impl WorkbenchLayoutNode {
    /// Whether it holds a web page.
    #[must_use]
    pub fn holds_page(&self) -> bool {
        self.holds(|panel| matches!(panel, Self::Web { .. }))
    }

    /// Whether it holds a web page that shows a file.
    #[must_use]
    pub fn holds_local_page(&self) -> bool {
        self.holds(|panel| {
            matches!(
                panel,
                Self::Web {
                    file_url: Some(_),
                    ..
                }
            )
        })
    }

    /// Whether it holds the page of ports and processes.
    #[must_use]
    pub fn holds_processes(&self) -> bool {
        self.holds(|panel| matches!(panel, Self::Processes { .. }))
    }

    /// Whether it holds the usage page.
    #[must_use]
    pub fn holds_usage(&self) -> bool {
        self.holds(|panel| matches!(panel, Self::Usage {}))
    }

    /// Whether `selected` picks one of its Panels.
    fn holds(&self, selected: fn(&Self) -> bool) -> bool {
        match self {
            Self::Split { children, .. } => children.iter().any(|child| child.holds(selected)),
            panel => selected(panel),
        }
    }

    /// The heap its parts own, an accounting surface for retained-ledger budgets.
    #[must_use]
    pub fn owned_capacity(&self) -> usize {
        let presentation = |presentation: &WorkbenchLayoutPresentation| {
            presentation.label.owned_capacity()
                + presentation
                    .custom_label
                    .as_ref()
                    .map_or(0, PanelCustomLabel::owned_capacity)
        };
        match self {
            Self::Panel { primary, children } => {
                presentation(primary)
                    + children.capacity() * size_of::<WorkbenchLayoutPresentation>()
                    + children.iter().map(presentation).sum::<usize>()
            }
            Self::File {
                path,
                machine,
                label,
                editor,
            } => {
                path.owned_capacity()
                    + machine.owned_capacity()
                    + label.owned_capacity()
                    + editor.as_ref().map_or(0, FileContentEditor::owned_capacity)
            }
            Self::Web {
                url,
                file_url,
                machine,
            } => {
                url.as_ref().map_or(0, WebContentUrl::owned_capacity)
                    + file_url
                        .as_ref()
                        .map_or(0, WebContentFileUrl::owned_capacity)
                    + machine.owned_capacity()
            }
            Self::Processes { .. } | Self::Usage {} => 0,
            Self::Split { children, .. } => {
                size_of::<[Self; 2]>() + children.iter().map(Self::owned_capacity).sum::<usize>()
            }
        }
    }
}

/// Only this validated wrapper crosses the command boundary. Nodes contain no authority-bearing IDs.
#[derive(Clone, Debug, Eq, PartialEq, Serialize)]
#[serde(transparent)]
pub struct WorkbenchLayoutTemplate(WorkbenchLayoutNode);

impl WorkbenchLayoutTemplate {
    pub fn new(root: WorkbenchLayoutNode) -> Result<Self, ContractError> {
        fn visit(node: &WorkbenchLayoutNode, depth: usize, leaves: &mut usize) -> bool {
            if depth > MAXIMUM_LAYOUT_DEPTH {
                return false;
            }
            match node {
                WorkbenchLayoutNode::Panel { children, .. } => {
                    *leaves += 1;
                    children.len() <= MAXIMUM_LAYOUT_CHILDREN && *leaves <= MAXIMUM_LAYOUT_PANELS
                }
                // A page has one address.
                WorkbenchLayoutNode::Web {
                    url: Some(_),
                    file_url: Some(_),
                    ..
                } => false,
                WorkbenchLayoutNode::File { .. }
                | WorkbenchLayoutNode::Web { .. }
                | WorkbenchLayoutNode::Processes { .. }
                | WorkbenchLayoutNode::Usage {} => {
                    *leaves += 1;
                    *leaves <= MAXIMUM_LAYOUT_PANELS
                }
                WorkbenchLayoutNode::Split { children, .. } => {
                    children.iter().all(|node| visit(node, depth + 1, leaves))
                }
            }
        }
        if !visit(&root, 1, &mut 0) {
            return Err(ContractError::InvalidDocument);
        }
        Ok(Self(root))
    }
    #[must_use]
    pub const fn root(&self) -> &WorkbenchLayoutNode {
        &self.0
    }
}

impl<'de> Deserialize<'de> for WorkbenchLayoutTemplate {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        Self::new(WorkbenchLayoutNode::deserialize(deserializer)?).map_err(de::Error::custom)
    }
}

/// One Tab of an Area of Tabs in a Workspace template, built as `tab.create-layout` builds one.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WorkbenchTemplateTab {
    pub label: WorkbenchLabel,
    pub automatic_label: bool,
    pub layout: WorkbenchLayoutTemplate,
}

/// The heap the Tabs of an Area own, their vector's included.
fn tabs_owned_capacity(tabs: &Vec<WorkbenchTemplateTab>) -> usize {
    tabs.capacity() * size_of::<WorkbenchTemplateTab>()
        + tabs
            .iter()
            .map(|tab| tab.label.owned_capacity() + tab.layout.root().owned_capacity())
            .sum::<usize>()
}

/// A node of a Workspace template's Area split tree.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum WorkbenchAreaTemplate {
    /// An Area of Tabs holding these Tabs in order.
    Tabs { tabs: Vec<WorkbenchTemplateTab> },
    /// The Workspace's File Bar.
    FileBar {},
    Split {
        orientation: PanelOrientation,
        /// The first child's share of the space both take.
        #[serde(default, skip_serializing_if = "WorkbenchSplitRatio::is_half")]
        ratio: WorkbenchSplitRatio,
        children: Box<[Self; 2]>,
    },
}

impl WorkbenchAreaTemplate {
    /// The heap its parts own, an accounting surface for retained-ledger budgets.
    #[must_use]
    pub fn owned_capacity(&self) -> usize {
        match self {
            Self::Tabs { tabs } => tabs_owned_capacity(tabs),
            Self::FileBar {} => 0,
            Self::Split { children, .. } => {
                size_of::<[Self; 2]>() + children.iter().map(Self::owned_capacity).sum::<usize>()
            }
        }
    }
}

/// A floating Area of a Workspace template.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum WorkbenchFloatingAreaTemplate {
    Tabs {
        tabs: Vec<WorkbenchTemplateTab>,
    },
    FileBar {
        /// The layout edge it goes back to; absent means the right.
        #[serde(default, skip_serializing_if = "FileBarSide::is_right")]
        side: FileBarSide,
    },
}

/// The Areas a Workspace template holds: the split tree and the floating Areas, oldest first. As
/// in a Workspace's layout, the File Bar appears exactly once, the tree holds at least one Area of
/// Tabs, a floating Area of Tabs or one beside another Area of Tabs in the tree holds a Tab, and
/// the Areas, the tree's levels and each Area's Tabs keep the layout's bounds.
#[derive(Clone, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkbenchWorkspaceLayoutTemplate {
    #[serde(skip_serializing_if = "Vec::is_empty")]
    floating: Vec<WorkbenchFloatingAreaTemplate>,
    root: WorkbenchAreaTemplate,
}

impl WorkbenchWorkspaceLayoutTemplate {
    pub fn new(
        root: WorkbenchAreaTemplate,
        floating: Vec<WorkbenchFloatingAreaTemplate>,
    ) -> Result<Self, ContractError> {
        /// What the tree below `node` holds, or none for a tree deeper than its bound or an Area
        /// with too many Tabs.
        #[derive(Default)]
        struct Count {
            areas: usize,
            file_bars: usize,
            tab_areas: usize,
            empty_tab_areas: usize,
        }
        fn visit(node: &WorkbenchAreaTemplate, depth: usize, count: &mut Count) -> Option<()> {
            if depth > MAXIMUM_AREA_NODE_DEPTH {
                return None;
            }
            match node {
                WorkbenchAreaTemplate::Tabs { tabs } => {
                    count.areas += 1;
                    count.tab_areas += 1;
                    count.empty_tab_areas += usize::from(tabs.is_empty());
                    (tabs.len() <= MAXIMUM_TABS_PER_CONTEXT).then_some(())
                }
                WorkbenchAreaTemplate::FileBar {} => {
                    count.areas += 1;
                    count.file_bars += 1;
                    Some(())
                }
                WorkbenchAreaTemplate::Split { children, .. } => {
                    visit(&children[0], depth + 1, count)?;
                    visit(&children[1], depth + 1, count)
                }
            }
        }
        let mut count = Count::default();
        let bounded = visit(&root, 1, &mut count).is_some();
        // Only the tree's one Area of Tabs may stand without a Tab, as in a Workspace's layout.
        let docked_held = count.tab_areas == 1 || count.empty_tab_areas == 0;
        let mut floating_held = true;
        for area in &floating {
            count.areas += 1;
            match area {
                WorkbenchFloatingAreaTemplate::Tabs { tabs } => {
                    floating_held &= !tabs.is_empty() && tabs.len() <= MAXIMUM_TABS_PER_CONTEXT;
                }
                WorkbenchFloatingAreaTemplate::FileBar { .. } => count.file_bars += 1,
            }
        }
        if !bounded
            || count.tab_areas == 0
            || !docked_held
            || !floating_held
            || count.file_bars != 1
            || count.areas > MAXIMUM_AREAS_PER_WORKSPACE
        {
            return Err(ContractError::InvalidDocument);
        }
        Ok(Self { floating, root })
    }

    #[must_use]
    pub const fn root(&self) -> &WorkbenchAreaTemplate {
        &self.root
    }

    /// The floating Areas, oldest first.
    #[must_use]
    pub fn floating(&self) -> &[WorkbenchFloatingAreaTemplate] {
        &self.floating
    }

    /// Every Tab it holds: the split tree's Areas of Tabs left to right and top to bottom, then
    /// the floating ones.
    pub fn tabs(&self) -> impl Iterator<Item = &WorkbenchTemplateTab> {
        fn docked<'a>(node: &'a WorkbenchAreaTemplate, tabs: &mut Vec<&'a WorkbenchTemplateTab>) {
            match node {
                WorkbenchAreaTemplate::Tabs { tabs: own } => tabs.extend(own),
                WorkbenchAreaTemplate::FileBar {} => {}
                WorkbenchAreaTemplate::Split { children, .. } => {
                    for child in children.iter() {
                        docked(child, tabs);
                    }
                }
            }
        }
        let mut tabs = Vec::new();
        docked(&self.root, &mut tabs);
        tabs.into_iter()
            .chain(self.floating.iter().flat_map(|area| match area {
                WorkbenchFloatingAreaTemplate::Tabs { tabs } => tabs.as_slice(),
                WorkbenchFloatingAreaTemplate::FileBar { .. } => &[],
            }))
    }

    /// Whether a Tab of it holds a web page.
    #[must_use]
    pub fn holds_page(&self) -> bool {
        self.tabs().any(|tab| tab.layout.root().holds_page())
    }

    /// Whether a Tab of it holds a web page that shows a file.
    #[must_use]
    pub fn holds_local_page(&self) -> bool {
        self.tabs().any(|tab| tab.layout.root().holds_local_page())
    }

    /// Whether a Tab holds the page of ports and processes.
    #[must_use]
    pub fn holds_processes(&self) -> bool {
        self.tabs().any(|tab| tab.layout.root().holds_processes())
    }

    /// Whether a Tab holds the usage page.
    #[must_use]
    pub fn holds_usage(&self) -> bool {
        self.tabs().any(|tab| tab.layout.root().holds_usage())
    }

    /// The heap its parts own, an accounting surface for retained-ledger budgets.
    #[must_use]
    pub fn owned_capacity(&self) -> usize {
        self.floating.capacity() * size_of::<WorkbenchFloatingAreaTemplate>()
            + self
                .floating
                .iter()
                .map(|area| match area {
                    WorkbenchFloatingAreaTemplate::Tabs { tabs } => tabs_owned_capacity(tabs),
                    WorkbenchFloatingAreaTemplate::FileBar { .. } => 0,
                })
                .sum::<usize>()
            + self.root.owned_capacity()
    }
}

impl<'de> Deserialize<'de> for WorkbenchWorkspaceLayoutTemplate {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        #[derive(Deserialize)]
        #[serde(rename_all = "camelCase", deny_unknown_fields)]
        struct Raw {
            #[serde(default)]
            floating: Vec<WorkbenchFloatingAreaTemplate>,
            root: WorkbenchAreaTemplate,
        }
        let Raw { floating, root } = Raw::deserialize(deserializer)?;
        Self::new(root, floating).map_err(de::Error::custom)
    }
}

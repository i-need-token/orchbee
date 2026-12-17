//! Where remote nodes run, which machine each level of a Workspace runs on, and which levels name
//! theirs after their title: a Tab where its machine differs from its Workspace's, a Tab that is one
//! web page by the page's rule, a Panel or a main terminal where theirs differs from their Tab's,
//! and a child terminal where its machine differs from its main terminal's. It also counts the Session's terminals on each machine, as Change
//! machine lists them, and tells whether any level runs on another machine than this computer.
//! Drawing-free: each renderer paints the mark it is handed.
//! `apps/orchbee/docs/machines.md#machine-marks` owns the rules.

// module-layer: values

use crate::machine_color::MachineColor;
use crate::terminal_text::display_width;
use orchbee_workbench_protocol::{
    PanelContent, PanelNode, Snapshot, TerminalPresentationId, WorkbenchPlacement, WorkbenchTabId,
    WorkbenchTerminalContextId,
};
use std::collections::{HashMap, HashSet};

/// The cells `" @"` takes before the machine's name.
const LEAD: usize = 2;

/// The fewest cells a shortened machine name keeps: an ellipsis and its last three cells.
const SHORTEST: usize = 4;

/// One level's mark, `@` and the machine's name one blank cell after its title, as the person
/// knows the machine: by its name and its color, or this computer's word without one.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct Mark {
    pub(crate) name: String,
    pub(crate) color: Option<MachineColor>,
}

impl Mark {
    /// The machine's name, without `@`.
    pub(crate) fn name(&self) -> &str {
        &self.name
    }

    pub(crate) const fn color(&self) -> Option<MachineColor> {
        self.color
    }

    /// The whole mark, with its leading blank cell.
    pub(crate) fn text(&self) -> String {
        format!(" @{}", self.name)
    }

    /// The cells of the whole mark.
    pub(crate) fn width(&self) -> usize {
        LEAD + display_width(&self.name)
    }

    /// The cells a title of `title` cells and this mark take of `available`: the mark gives way
    /// first, its machine name down to an ellipsis and its last three cells, and then the title.
    /// Where that would leave a title no cell, the mark is left out.
    pub(crate) fn split(&self, title: usize, available: usize) -> (usize, usize) {
        let full = display_width(&self.name);
        let least = full.min(SHORTEST);
        if available < LEAD + least + title.min(1) {
            return (available.min(title), 0);
        }
        let room = available - LEAD;
        let name = room.saturating_sub(title).clamp(least, full);
        (title.min(room - name), LEAD + name)
    }

    /// The cells of the name within `cells` cells of the whole mark; none under three cells.
    pub(crate) fn name_cells(cells: usize) -> Option<usize> {
        cells.checked_sub(LEAD).filter(|budget| *budget > 0)
    }
}

/// Where one Workspace's Tabs and terminals run.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct Placements {
    workspace: WorkbenchPlacement,
    tabs: HashMap<WorkbenchTabId, WorkbenchPlacement>,
    /// The machine of the page each Tab that is one web page shows.
    pages: HashMap<WorkbenchTabId, WorkbenchPlacement>,
    terminals: HashMap<TerminalPresentationId, Terminal>,
}

#[derive(Clone, Debug, Eq, PartialEq)]
struct Terminal {
    machine: WorkbenchPlacement,
    /// Where its Tab places new terminals.
    tab: WorkbenchPlacement,
    /// Where its Panel's main terminal runs; `None` for that main terminal.
    main: Option<WorkbenchPlacement>,
}

impl Placements {
    /// The levels of the Workspace whose terminals `context` holds; a context `snapshot` lacks
    /// places nothing but its Workspace.
    pub(crate) fn of(snapshot: &Snapshot, context: &WorkbenchTerminalContextId) -> Self {
        let workspace = snapshot.navigation.context_placement(context);
        let mut placements = Self {
            workspace,
            tabs: HashMap::new(),
            pages: HashMap::new(),
            terminals: HashMap::new(),
        };
        let Some(context) = snapshot
            .terminal_contexts
            .iter()
            .find(|candidate| &candidate.terminal_context_id == context)
        else {
            return placements;
        };
        for tab in &context.tabs {
            let machine = tab.placement(&placements.workspace);
            placements.terminals_in(&tab.root, &machine);
            placements.tabs.insert(tab.tab_id.clone(), machine);
            if let PanelNode::Panel(panel) = &tab.root
                && let PanelContent::Web(page) = &panel.content
            {
                placements
                    .pages
                    .insert(tab.tab_id.clone(), page.machine.clone());
            }
        }
        placements
    }

    fn terminals_in(&mut self, node: &PanelNode, tab: &WorkbenchPlacement) {
        match node {
            PanelNode::Panel(panel) => {
                for terminal in panel.terminals() {
                    let primary_presentation = &terminal.primary_presentation;
                    let child_presentations = &terminal.child_presentations;
                    let main = primary_presentation.placement(&self.workspace);
                    for child in child_presentations {
                        self.terminals.insert(
                            child.presentation_id.clone(),
                            Terminal {
                                machine: child.placement(&self.workspace),
                                tab: tab.clone(),
                                main: Some(main.clone()),
                            },
                        );
                    }
                    self.terminals.insert(
                        primary_presentation.presentation_id.clone(),
                        Terminal {
                            machine: main,
                            tab: tab.clone(),
                            main: None,
                        },
                    );
                }
            }
            PanelNode::Split { children, .. } => {
                for child in children.iter() {
                    self.terminals_in(&child.node, tab);
                }
            }
        }
    }

    /// Where the Workspace places new terminals.
    pub(crate) const fn workspace(&self) -> &WorkbenchPlacement {
        &self.workspace
    }

    /// Where `tab` places new terminals.
    pub(crate) fn tab(&self, tab: &WorkbenchTabId) -> Option<&WorkbenchPlacement> {
        self.tabs.get(tab)
    }

    /// Where the terminal `presentation` shows runs, and whether it is its Panel's main terminal.
    pub(crate) fn terminal(
        &self,
        presentation: &TerminalPresentationId,
    ) -> Option<(&WorkbenchPlacement, bool)> {
        self.terminals
            .get(presentation)
            .map(|terminal| (&terminal.machine, terminal.main.is_none()))
    }

    /// Whether the terminal `presentation` shows runs where its Panel's main terminal does; a
    /// main terminal always does.
    pub(crate) fn beside_main(&self, presentation: &TerminalPresentationId) -> bool {
        self.terminals.get(presentation).is_none_or(|terminal| {
            terminal
                .main
                .as_ref()
                .is_none_or(|main| *main == terminal.machine)
        })
    }

    /// The mark after a Tab's title: its machine where it differs from its Workspace's, or for a
    /// Tab that is one web page, the page's machine unless both it and the Workspace are this
    /// computer, as the page's card names it.
    pub(crate) fn tab_mark(&self, tab: &WorkbenchTabId) -> Option<&WorkbenchPlacement> {
        if let Some(page) = self.pages.get(tab) {
            let local = WorkbenchPlacement::Local;
            return (*page != local || self.workspace != local).then_some(page);
        }
        self.tab(tab).filter(|machine| **machine != self.workspace)
    }

    /// The mark of one terminal among its Panel's: a main terminal's machine where it differs from
    /// its Tab's, a child terminal's where it differs from its main terminal's.
    pub(crate) fn terminal_mark(
        &self,
        presentation: &TerminalPresentationId,
    ) -> Option<&WorkbenchPlacement> {
        let terminal = self.terminals.get(presentation)?;
        let above = terminal.main.as_ref().unwrap_or(&terminal.tab);
        (terminal.machine != *above).then_some(&terminal.machine)
    }

    /// The mark over the terminal a Panel shows: its machine where it differs from its Tab's.
    pub(crate) fn shown_mark(
        &self,
        presentation: &TerminalPresentationId,
    ) -> Option<&WorkbenchPlacement> {
        let terminal = self.terminals.get(presentation)?;
        (terminal.machine != terminal.tab).then_some(&terminal.machine)
    }
}

/// Whether a Workspace, a Tab or a terminal of the Session runs on another machine than this
/// computer: a Workspace whose primary Directory is on one, or a Tab or a terminal placed on one.
pub(crate) fn runs_elsewhere(snapshot: &Snapshot) -> bool {
    fn placed(node: &PanelNode) -> bool {
        match node {
            PanelNode::Panel(panel) => panel
                .presentations()
                .any(|presentation| elsewhere(presentation.machine.as_ref())),
            PanelNode::Split { children, .. } => children.iter().any(|child| placed(&child.node)),
        }
    }
    fn elsewhere(machine: Option<&WorkbenchPlacement>) -> bool {
        matches!(machine, Some(WorkbenchPlacement::Machine(_)))
    }
    let navigation = &snapshot.navigation;
    let remote: HashSet<_> = navigation
        .directories
        .iter()
        .filter(|directory| directory.machine.is_some())
        .map(|directory| &directory.directory_id)
        .collect();
    navigation.workspaces.iter().any(|workspace| {
        workspace
            .primary_directory_id
            .as_ref()
            .is_some_and(|directory| remote.contains(directory))
    }) || snapshot.terminal_contexts.iter().any(|context| {
        context
            .tabs
            .iter()
            .any(|tab| elsewhere(tab.machine.as_ref()) || placed(&tab.root))
    })
}

/// How many of the Session's terminals run on each machine: every terminal a Presentation shows.
pub(crate) fn terminal_counts(snapshot: &Snapshot) -> HashMap<WorkbenchPlacement, usize> {
    fn count(
        node: &PanelNode,
        workspace: &WorkbenchPlacement,
        counts: &mut HashMap<WorkbenchPlacement, usize>,
    ) {
        match node {
            PanelNode::Panel(panel) => {
                for presentation in panel
                    .presentations()
                    .filter(|presentation| presentation.binding.is_some())
                {
                    *counts.entry(presentation.placement(workspace)).or_default() += 1;
                }
            }
            PanelNode::Split { children, .. } => {
                for child in children.iter() {
                    count(&child.node, workspace, counts);
                }
            }
        }
    }
    let mut counts = HashMap::new();
    for context in &snapshot.terminal_contexts {
        let workspace = snapshot
            .navigation
            .context_placement(&context.terminal_context_id);
        for tab in &context.tabs {
            count(&tab.root, &workspace, &mut counts);
        }
    }
    counts
}

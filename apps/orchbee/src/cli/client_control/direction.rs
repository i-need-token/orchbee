//! What a direction names in the split trees every Client of a Session shares. Laid out in one
//! nominal square, a tree names the same neighbor and divider whichever Client shows it, and at
//! whatever size. A TUI answers a directional focus and a resize from its own cells; a Desktop
//! window takes exact targets alone, so for one the CLI names the Panel, or the divider and its
//! ratio, here.
use super::workspace_view;
use crate::{
    cli::{Failure, FailureKind, console_interrupt::SignalWatch, layout_topology, query, results},
    local_client::LocalClient,
};
use orchbee_workbench_protocol::{
    AreaNode, ClientAreaVisibility, ClientCellRect, ClientPanelArea, ClientPanelDirection,
    ClientPanelNeighbors, ClientSplitPath, ClientViewIntent, ClientViewRecord, ClientViewSequence,
    ClientWorkspaceView, PanelNode, PanelOrientation, Snapshot, Tab, WorkbenchPanelId,
    WorkbenchRevision, WorkbenchSplitRatio, WorkbenchTerminalContextId,
};
use std::time::Instant;

/// The nominal square's side. Every number up to 12 divides it, so Panels that share a side
/// equally come out equal, and none of them is the neighbor by a rounding alone.
const SIDE: u16 = 55_440;

/// A split tree whose leaves are the Panels a direction may land on.
enum Tree<'a> {
    Panel(&'a WorkbenchPanelId),
    Split {
        sides: Box<[Self; 2]>,
        orientation: PanelOrientation,
        ratio: WorkbenchSplitRatio,
    },
}

impl<'a> Tree<'a> {
    /// The Panels of one Tab.
    fn of_tab(node: &'a PanelNode) -> Self {
        match node {
            PanelNode::Panel(panel) => Self::Panel(&panel.panel_id),
            PanelNode::Split {
                children,
                orientation,
                ratio,
                ..
            } => Self::Split {
                sides: Box::new([
                    Self::of_tab(&children[0].node),
                    Self::of_tab(&children[1].node),
                ]),
                orientation: *orientation,
                ratio: *ratio,
            },
        }
    }

    /// The docked Areas of Tabs of a Workspace, each as the Panel a move into it lands on. The
    /// File Bar, and an Area without a landing, leave their place to the other side of their split.
    fn of_areas(
        node: &AreaNode,
        landing: &impl Fn(&WorkbenchTerminalContextId) -> Option<&'a WorkbenchPanelId>,
    ) -> Option<Self> {
        match node {
            AreaNode::Tabs {
                terminal_context_id,
            } => landing(terminal_context_id).map(Self::Panel),
            AreaNode::FileBar { .. } => None,
            AreaNode::Split {
                children,
                orientation,
                ratio,
                ..
            } => {
                let sides = [
                    Self::of_areas(&children[0].node, landing),
                    Self::of_areas(&children[1].node, landing),
                ];
                match sides {
                    [Some(first), Some(second)] => Some(Self::Split {
                        sides: Box::new([first, second]),
                        orientation: *orientation,
                        ratio: *ratio,
                    }),
                    [first, second] => first.or(second),
                }
            }
        }
    }

    /// Lays this part of the tree out in `place`.
    fn lay_out(&self, place: ClientCellRect, panels: &mut Vec<ClientPanelArea>) {
        match self {
            Self::Panel(panel) => panels.push(ClientPanelArea {
                panel_id: (*panel).clone(),
                unzoomed: Some(place),
                terminal: None,
                displayed: None,
            }),
            Self::Split {
                sides,
                orientation,
                ratio,
            } => {
                for (side, half) in sides.iter().zip(halves(place, *orientation, *ratio)) {
                    side.lay_out(half, panels);
                }
            }
        }
    }

    /// The Panel beside `source` in `direction`, chosen as a TUI chooses it among its cells.
    fn beside(
        &self,
        source: &WorkbenchPanelId,
        direction: ClientPanelDirection,
    ) -> Option<WorkbenchPanelId> {
        let mut panels = Vec::new();
        self.lay_out(
            ClientCellRect {
                x: 0,
                y: 0,
                width: SIDE,
                height: SIDE,
            },
            &mut panels,
        );
        ClientPanelNeighbors::from_panels(source, &panels)
            .get(direction)
            .cloned()
    }
}

/// The two sides of a split of `place`, without a divider between them.
fn halves(
    place: ClientCellRect,
    orientation: PanelOrientation,
    ratio: WorkbenchSplitRatio,
) -> [ClientCellRect; 2] {
    let first = |extent: u16| (f64::from(extent) * ratio.value()).round() as u16;
    match orientation {
        PanelOrientation::Horizontal => {
            let width = first(place.width);
            [
                ClientCellRect { width, ..place },
                ClientCellRect {
                    x: place.x + width,
                    width: place.width - width,
                    ..place
                },
            ]
        }
        PanelOrientation::Vertical => {
            let height = first(place.height);
            [
                ClientCellRect { height, ..place },
                ClientCellRect {
                    y: place.y + height,
                    height: place.height - height,
                    ..place
                },
            ]
        }
    }
}

fn tab_of<'a>(snapshot: &'a Snapshot, panel: &WorkbenchPanelId) -> Option<&'a Tab> {
    results::panel_entries(snapshot)
        .into_iter()
        .find(|(id, ..)| *id == panel)
        .map(|(_, _, tab)| tab)
}

/// The Panel beside `source` in `direction` within its Tab.
pub(super) fn neighbor(
    snapshot: &Snapshot,
    source: &WorkbenchPanelId,
    direction: ClientPanelDirection,
) -> Option<WorkbenchPanelId> {
    Tree::of_tab(&tab_of(snapshot, source)?.root).beside(source, direction)
}

/// The split whose divider a resize of `source` in `direction` moves: the nearest one with
/// `source` on the side it grows from, else the nearest one along that axis.
fn divider(
    root: &PanelNode,
    source: &WorkbenchPanelId,
    direction: ClientPanelDirection,
) -> Option<ClientSplitPath> {
    let mut above = Vec::new();
    if !descend(root, source, &mut above) {
        return None;
    }
    let (axis, side) = match direction {
        ClientPanelDirection::Left => (PanelOrientation::Horizontal, 1),
        ClientPanelDirection::Right => (PanelOrientation::Horizontal, 0),
        ClientPanelDirection::Up => (PanelOrientation::Vertical, 1),
        ClientPanelDirection::Down => (PanelOrientation::Vertical, 0),
    };
    let depth = above
        .iter()
        .rposition(|split| *split == (axis, side))
        .or_else(|| above.iter().rposition(|(on, _)| *on == axis))?;
    ClientSplitPath::new(above[..depth].iter().map(|(_, side)| *side).collect()).ok()
}

/// Records the splits above `panel` from the root down, each with the side `panel` is on.
fn descend(
    node: &PanelNode,
    panel: &WorkbenchPanelId,
    above: &mut Vec<(PanelOrientation, u8)>,
) -> bool {
    match node {
        PanelNode::Panel(leaf) => &leaf.panel_id == panel,
        PanelNode::Split {
            children,
            orientation,
            ..
        } => [0_u8, 1].into_iter().any(|side| {
            above.push((*orientation, side));
            let found = descend(&children[usize::from(side)].node, panel, above);
            if !found {
                above.pop();
            }
            found
        }),
    }
}

/// What a Desktop window is asked for one intent.
pub(super) enum Exact {
    /// This intent, at the window's view revision its target was read from.
    Control(ClientViewSequence, Box<ClientViewIntent>),
    /// Nothing: no Panel, or no divider, stands in that direction.
    Nothing(&'static str),
}

/// `intent` as a Desktop window takes it: a directional focus as a focus of the Panel it lands
/// on, a resize as the ratio of the split it moves, and any other intent as it is.
pub(super) fn exact(
    client: &mut LocalClient,
    snapshot: &Snapshot,
    record: &ClientViewRecord,
    intent: ClientViewIntent,
    deadline: Instant,
    signals: &mut impl SignalWatch,
) -> Result<Exact, Failure> {
    match intent {
        ClientViewIntent::FocusDirection {
            terminal_context_id,
            tab_id,
            panel_id: source,
            direction,
            across_areas,
        } => {
            drawn_from(snapshot, record.view.workbench_revision)?;
            if let Some(panel_id) = neighbor(snapshot, &source, direction) {
                return Ok(Exact::Control(
                    record.view_revision,
                    Box::new(ClientViewIntent::Panel {
                        terminal_context_id,
                        tab_id,
                        panel_id,
                    }),
                ));
            }
            let docked = snapshot
                .navigation
                .context_workspace(&terminal_context_id)
                .filter(|_| across_areas)
                .and_then(|workspace| Some((workspace, workspace.layout.as_ref()?)));
            let Some((workspace, layout)) = docked else {
                return Ok(Exact::Nothing("no-neighbor"));
            };
            let (record, view) = workspace_view::read(
                client,
                snapshot,
                record,
                &workspace.workspace_id,
                deadline,
                signals,
            )
            .map_err(super::selection::client_refused)?;
            let Some(view) = view else {
                return Ok(Exact::Nothing("no-neighbor"));
            };
            drawn_from(snapshot, view.workbench_revision)?;
            Ok(
                match beyond(
                    &layout.root,
                    &view,
                    (&terminal_context_id, &source),
                    direction,
                ) {
                    Some(intent) => Exact::Control(record.view_revision, Box::new(intent)),
                    None => Exact::Nothing("no-neighbor"),
                },
            )
        }
        ClientViewIntent::Resize {
            terminal_context_id,
            tab_id,
            panel_id: source,
            direction,
            amount,
        } => {
            drawn_from(snapshot, record.view.workbench_revision)?;
            let tab =
                tab_of(snapshot, &source).ok_or_else(|| Failure::new(FailureKind::NotFound))?;
            let Some(path) = divider(&tab.root, &source, direction) else {
                return Ok(Exact::Nothing("no-split"));
            };
            let (split, ratio) = layout_topology::split(&tab.root, &path)?;
            Ok(Exact::Control(
                record.view_revision,
                Box::new(ClientViewIntent::SetSplitRatio {
                    terminal_context_id,
                    tab_id,
                    path,
                    ratio: amount.apply(ratio, direction),
                    expected_split: Some(split),
                }),
            ))
        }
        intent => Ok(Exact::Control(record.view_revision, Box::new(intent))),
    }
}

/// Refuses to name a target in `snapshot` for a window that already drew a later Workbench, whose
/// tree may differ; the stale-view retry then reads both again.
fn drawn_from(snapshot: &Snapshot, drawn: WorkbenchRevision) -> Result<(), Failure> {
    if drawn > snapshot.revision {
        return Err(query::workbench_failure("workbench-changed").mark_stale_view());
    }
    Ok(())
}

/// The Panel a move past the edge of `source`'s Area reaches in the window `view` came from: the
/// focused Panel of the docked Area beside it, as the window's own keys find it.
fn beyond(
    root: &AreaNode,
    view: &ClientWorkspaceView,
    source: (&WorkbenchTerminalContextId, &WorkbenchPanelId),
    direction: ClientPanelDirection,
) -> Option<ClientViewIntent> {
    // Behind a maximized Area the others keep their places in the layout.
    let maximized = view.areas.iter().any(|area| area.maximized == Some(true));
    let landing = |context: &WorkbenchTerminalContextId| {
        let area = view
            .areas
            .iter()
            .find(|area| &area.terminal_context_id == context)
            .filter(|area| maximized || area.visibility != ClientAreaVisibility::Hidden)?;
        if context == source.0 {
            Some(source.1)
        } else {
            area.focused_panel_id.as_ref()
        }
    };
    let panel_id = Tree::of_areas(root, &landing)?.beside(source.1, direction)?;
    let area = view
        .areas
        .iter()
        .find(|area| area.focused_panel_id.as_ref() == Some(&panel_id))?;
    Some(ClientViewIntent::Panel {
        terminal_context_id: area.terminal_context_id.clone(),
        tab_id: area.shown_tab_id.clone()?,
        panel_id,
    })
}

#[cfg(test)]
mod tests;

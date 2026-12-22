//! Generated traces of moves between Areas: whatever `tab.relocate`, `area.relocate`,
//! `area.merge` or `area.set-split-ratio` commits or refuses, every Tab stays exactly once with its
//! Panels, every Area of Tabs but a Workspace's lone docked one holds a Tab, a Workspace names its
//! first docked Area of Tabs, one window at most floats over its docked File Bar, a refusal changes
//! nothing, and a checkpoint keeps every layout a commit leaves.

use super::*;
use orchbee_workbench_protocol::{
    AreaNode, FileBarSide, TabConfiguration, TabGroupColor, WorkbenchAreaReference,
    WorkbenchAreaRelocateDestination, WorkbenchAreaSplitId, WorkbenchPanelSplitDirection,
    WorkbenchSplitRatio, WorkbenchTabGroupLabel, WorkbenchTabInsertIndex,
    WorkbenchTabRelocateDestination,
};
use std::collections::BTreeMap;

/// One move, read against the projection it meets: each number picks among what is there.
#[derive(Clone, Copy, Debug)]
struct Step {
    kind: u8,
    source: u8,
    tab: u8,
    group: bool,
    destination: u8,
    target: u8,
    index: u8,
    direction: u8,
}

#[test]
fn generated_area_moves_keep_every_tab_and_settle_every_area() {
    let mut seen = BTreeMap::new();
    for seed in 1_u64..=64 {
        let mut random = seed;
        let steps: Vec<_> = (0..48)
            .map(|_| {
                random ^= random << 13;
                random ^= random >> 7;
                random ^= random << 17;
                let bytes = random.to_le_bytes();
                Step {
                    kind: bytes[7],
                    source: bytes[0],
                    tab: bytes[1],
                    group: bytes[2] % 3 == 0,
                    destination: bytes[3],
                    target: bytes[4],
                    index: bytes[5],
                    direction: bytes[6],
                }
            })
            .collect();
        // Every other trace gives its second Workspace the File Bar on the left.
        let file_bar = if seed % 2 == 0 {
            FileBarSide::Left
        } else {
            FileBarSide::Right
        };
        match run(&steps, file_bar) {
            Ok(outcomes) => {
                for (outcome, count) in outcomes {
                    *seen.entry(outcome).or_insert(0) += count;
                }
            }
            Err(failure) => {
                let reduced = shrink(steps, file_bar);
                panic!(
                    "seed={seed}; first={failure}; reduced={reduced:?}; failure={:?}",
                    run(&reduced, file_bar)
                );
            }
        }
    }
    // Each command and destination committed somewhere in the traces, the last docked Area was
    // refused, and a checkpoint kept several docked Areas of Tabs and a floating window.
    for outcome in [
        "tab-area",
        "tab-new-area",
        "tab-float",
        "area-edge",
        "area-split-edge",
        "area-float",
        "area-layout",
        "area-merge",
        "split-ratio",
        "last-docked-area",
        "kept-docked-areas",
        "kept-floating-window",
    ] {
        assert!(
            seen.contains_key(outcome),
            "{outcome} never happened: {seen:?}"
        );
    }
}

fn shrink(mut steps: Vec<Step>, file_bar: FileBarSide) -> Vec<Step> {
    let mut index = 0;
    while index < steps.len() {
        let mut candidate = steps.clone();
        candidate.remove(index);
        if run(&candidate, file_bar).is_err() {
            steps = candidate;
            index = 0;
        } else {
            index += 1;
        }
    }
    steps
}

/// The fixture Workspace with six Tabs, the first pinned and the third and fourth in a group, and
/// a second Workspace without a Tab, its File Bar on the `file_bar` side.
fn fixture(file_bar: FileBarSide) -> (WorkbenchAuthority, WorkbenchGrant) {
    let (mut authority, grant) = authority();
    authority.set_new_workspace_file_bar(file_bar);
    for terminal in 0..6 {
        authority
            .append_fixture_tab(PresentationBinding {
                worker_id: local_worker(),
                terminal_id: TerminalId::parse(&identity(700 + terminal)).unwrap(),
            })
            .unwrap();
    }
    let context = authority.fixture_context_id().clone();
    let tabs: Vec<_> = authority.snapshot().terminal_contexts[0]
        .tabs
        .iter()
        .map(|tab| tab.tab_id.clone())
        .collect();
    for (id, action) in [
        (
            3000,
            WorkbenchAction::TabsConfigure {
                terminal_context_id: context.clone(),
                operation: TabConfiguration::CreateGroupForTabs {
                    tab_ids: vec![tabs[2].clone(), tabs[3].clone()].try_into().unwrap(),
                    label: WorkbenchTabGroupLabel::parse("Group").unwrap(),
                    color: TabGroupColor::Blue,
                },
            },
        ),
        (
            3001,
            WorkbenchAction::TabsConfigure {
                terminal_context_id: context,
                operation: TabConfiguration::SetPinned {
                    tab_id: tabs[0].clone(),
                    pinned: true,
                },
            },
        ),
        (
            3002,
            WorkbenchAction::WorkspaceCreate {
                project_id: None,
                label: WorkbenchLabel::parse("Second").unwrap(),
            },
        ),
    ] {
        let revision = authority.snapshot().revision.value();
        let result = submit(&mut authority, &grant, command(id, revision, action));
        assert!(
            !matches!(
                result.outcome,
                WorkbenchCommandOutcome::Rejected { .. }
                    | WorkbenchCommandOutcome::Unavailable { .. }
            ),
            "fixture setup: {result:?}"
        );
    }
    (authority, grant)
}

fn require(condition: bool, message: &str) -> Result<(), String> {
    if condition {
        Ok(())
    } else {
        Err(message.to_owned())
    }
}

fn pick<T: Clone>(items: &[T], choice: u8) -> Option<T> {
    (!items.is_empty()).then(|| items[usize::from(choice) % items.len()].clone())
}

const DIRECTIONS: [WorkbenchPanelSplitDirection; 4] = [
    WorkbenchPanelSplitDirection::Above,
    WorkbenchPanelSplitDirection::Below,
    WorkbenchPanelSplitDirection::Left,
    WorkbenchPanelSplitDirection::Right,
];

/// The command `step` reads against `snapshot`; none when there is nothing it can name.
fn action(snapshot: &Snapshot, step: Step) -> Option<WorkbenchAction> {
    match step.kind % 10 {
        0..=3 => relocate_tab(snapshot, step),
        4..=6 => relocate_area(snapshot, step),
        7 | 8 => merge(snapshot, step),
        _ => set_ratio(snapshot, step),
    }
}

/// An `area.relocate` of an Area of a Workspace, now and then one of another Workspace.
fn relocate_area(snapshot: &Snapshot, step: Step) -> Option<WorkbenchAction> {
    let workspace = pick(&snapshot.navigation.workspaces, step.source)?;
    let contexts: Vec<_> = workspace.terminal_contexts().into_iter().cloned().collect();
    let anywhere: Vec<_> = snapshot
        .terminal_contexts
        .iter()
        .map(|context| context.terminal_context_id.clone())
        .collect();
    let area = match step.tab % 4 {
        0 => WorkbenchAreaReference::FileBar {},
        1 => WorkbenchAreaReference::Tabs {
            terminal_context_id: pick(&anywhere, step.tab / 4)?,
        },
        _ => WorkbenchAreaReference::Tabs {
            terminal_context_id: pick(&contexts, step.tab / 4)?,
        },
    };
    let destination = match step.destination % 4 {
        0 => WorkbenchAreaRelocateDestination::Edge {
            target: match step.target % 3 {
                0 => None,
                1 => Some(WorkbenchAreaReference::FileBar {}),
                _ => Some(WorkbenchAreaReference::Tabs {
                    terminal_context_id: pick(&contexts, step.index)?,
                }),
            },
            direction: DIRECTIONS[usize::from(step.direction % 4)],
        },
        1 => WorkbenchAreaRelocateDestination::Float {},
        2 => WorkbenchAreaRelocateDestination::Layout {},
        _ => {
            let mut found = Vec::new();
            splits(&workspace.layout.as_ref()?.root, &mut found);
            WorkbenchAreaRelocateDestination::SplitEdge {
                split_id: pick(&found, step.target)?.0,
                direction: DIRECTIONS[usize::from(step.direction % 4)],
            }
        }
    };
    Some(WorkbenchAction::AreaRelocate {
        workspace_id: workspace.workspace_id.clone(),
        area,
        destination,
    })
}

/// An `area.merge` between two Areas of Tabs of a Workspace.
fn merge(snapshot: &Snapshot, step: Step) -> Option<WorkbenchAction> {
    let workspace = pick(&snapshot.navigation.workspaces, step.source)?;
    let contexts: Vec<_> = workspace.terminal_contexts().into_iter().cloned().collect();
    Some(WorkbenchAction::AreaMerge {
        terminal_context_id: pick(&contexts, step.tab)?,
        target_terminal_context_id: pick(&contexts, step.target)?,
    })
}

/// Every split of `node` with its share.
fn splits(node: &AreaNode, found: &mut Vec<(WorkbenchAreaSplitId, WorkbenchSplitRatio)>) {
    if let AreaNode::Split {
        children,
        split_id,
        ratio,
        ..
    } = node
    {
        found.push((split_id.clone(), *ratio));
        for child in children.iter() {
            splits(&child.node, found);
        }
    }
}

/// An `area.set-split-ratio` of a split of a Workspace's layout, now and then from a stale share.
fn set_ratio(snapshot: &Snapshot, step: Step) -> Option<WorkbenchAction> {
    let workspace = pick(&snapshot.navigation.workspaces, step.source)?;
    let mut found = Vec::new();
    splits(&workspace.layout.as_ref()?.root, &mut found);
    let (split_id, current) = pick(&found, step.target)?;
    let share = |value| WorkbenchSplitRatio::new(value).unwrap();
    let ratio = share([0.1, 0.25, 0.5, 0.75, 0.9][usize::from(step.index % 5)]);
    Some(WorkbenchAction::AreaSplitRatioSet {
        workspace_id: workspace.workspace_id.clone(),
        split_id,
        previous_ratio: if step.group {
            share(if current == share(0.25) { 0.75 } else { 0.25 })
        } else {
            current
        },
        ratio,
    })
}

/// The `tab.relocate` that `step` reads against `snapshot`; none while no Area holds a Tab.
fn relocate_tab(snapshot: &Snapshot, step: Step) -> Option<WorkbenchAction> {
    let holding: Vec<_> = snapshot
        .terminal_contexts
        .iter()
        .filter(|context| !context.tabs.is_empty())
        .collect();
    let source = pick(&holding, step.source)?;
    let tab = pick(&source.tabs, step.tab)?;
    let contexts: Vec<_> = snapshot
        .terminal_contexts
        .iter()
        .map(|context| context.terminal_context_id.clone())
        .collect();
    let direction = DIRECTIONS[usize::from(step.direction % 4)];
    let destination = match step.destination % 3 {
        0 => {
            let terminal_context_id = pick(&contexts, step.target)?;
            let length = snapshot
                .terminal_contexts
                .iter()
                .find(|context| context.terminal_context_id == terminal_context_id)?
                .tabs
                .len();
            WorkbenchTabRelocateDestination::Area {
                terminal_context_id,
                // Now and then a boundary past the Area's Tabs.
                index: (!step.index.is_multiple_of(4)).then(|| {
                    WorkbenchTabInsertIndex::new(usize::from(step.index) % (length + 2)).unwrap()
                }),
            }
        }
        1 => WorkbenchTabRelocateDestination::NewArea {
            target: match step.target % 4 {
                0 => None,
                1 => Some(WorkbenchAreaReference::FileBar {}),
                _ => Some(WorkbenchAreaReference::Tabs {
                    terminal_context_id: pick(&contexts, step.index)?,
                }),
            },
            direction,
        },
        _ => WorkbenchTabRelocateDestination::Float {},
    };
    let (tab_id, group_id) = match &tab.group_id {
        Some(group_id) if step.group => (None, Some(group_id.clone())),
        _ => (Some(tab.tab_id.clone()), None),
    };
    Some(WorkbenchAction::TabRelocate {
        terminal_context_id: source.terminal_context_id.clone(),
        tab_id,
        group_id,
        destination,
    })
}

/// Every Tab with its Panels and whether it is pinned, by identity.
fn tabs(snapshot: &Snapshot) -> BTreeMap<String, (PanelNode, bool)> {
    snapshot
        .terminal_contexts
        .iter()
        .flat_map(|context| &context.tabs)
        .map(|tab| {
            (
                tab.tab_id.as_str().to_owned(),
                (tab.root.clone(), tab.pinned),
            )
        })
        .collect()
}

/// Whether the moved Tabs stand in `terminal_context_id` as a move leaves them: a single Tab out of
/// any group, a group whole with its name and color.
fn regrouped(
    before: &Snapshot,
    after: &Snapshot,
    action: &WorkbenchAction,
    terminal_context_id: &WorkbenchTerminalContextId,
) -> bool {
    let WorkbenchAction::TabRelocate {
        tab_id, group_id, ..
    } = action
    else {
        return false;
    };
    let Some(destination) = after
        .terminal_contexts
        .iter()
        .find(|context| &context.terminal_context_id == terminal_context_id)
    else {
        return false;
    };
    match (tab_id, group_id) {
        (Some(tab_id), None) => destination
            .tabs
            .iter()
            .any(|tab| &tab.tab_id == tab_id && tab.group_id.is_none()),
        (None, Some(group_id)) => {
            let record = |snapshot: &Snapshot| {
                snapshot
                    .terminal_contexts
                    .iter()
                    .flat_map(|context| &context.groups)
                    .find(|group| &group.group_id == group_id)
                    .cloned()
            };
            let members = |context: &TerminalContext| {
                context
                    .tabs
                    .iter()
                    .filter(|tab| tab.group_id.as_ref() == Some(group_id))
                    .map(|tab| tab.tab_id.clone())
                    .collect::<Vec<_>>()
            };
            let moved: Vec<_> = before.terminal_contexts.iter().flat_map(&members).collect();
            record(before) == record(after)
                && destination
                    .groups
                    .iter()
                    .any(|group| &group.group_id == group_id)
                && members(destination) == moved
        }
        _ => false,
    }
}

fn holds_tab(snapshot: &Snapshot, context: &WorkbenchTerminalContextId) -> bool {
    snapshot
        .terminal_contexts
        .iter()
        .any(|candidate| &candidate.terminal_context_id == context && !candidate.tabs.is_empty())
}

/// The Tabs of `context`, in order; none once it is gone.
fn tabs_of(
    snapshot: &Snapshot,
    context: &WorkbenchTerminalContextId,
) -> Option<Vec<WorkbenchTabId>> {
    snapshot
        .terminal_contexts
        .iter()
        .find(|candidate| &candidate.terminal_context_id == context)
        .map(|context| context.tabs.iter().map(|tab| tab.tab_id.clone()).collect())
}

/// Every Area of Tabs but a Workspace's lone docked one holds a Tab, each Workspace names its first
/// docked Area of Tabs, and one window at most floats over its docked File Bar.
fn settled(snapshot: &Snapshot) -> Result<(), String> {
    for workspace in &snapshot.navigation.workspaces {
        let Some(layout) = &workspace.layout else {
            continue;
        };
        let docked = layout.docked_terminal_contexts();
        require(
            layout.first_terminal_context() == Some(&workspace.terminal_context_id),
            "a Workspace names an Area of Tabs other than its first docked one",
        )?;
        require(
            docked.len() == 1 || docked.iter().all(|context| holds_tab(snapshot, context)),
            "an emptied docked Area of Tabs stayed beside another",
        )?;
        require(
            layout
                .floating_terminal_contexts()
                .all(|context| holds_tab(snapshot, context)),
            "an emptied floating Area of Tabs stayed",
        )?;
        require(layout.floating.len() <= 1, "a second window floats")?;
        require(
            layout.docked_file_bar().is_some(),
            "a File Bar is not docked",
        )?;
    }
    Ok(())
}

/// Whether `context` is the lone docked Area of Tabs of its Workspace in `snapshot`.
fn last_docked(snapshot: &Snapshot, context: &WorkbenchTerminalContextId) -> bool {
    snapshot
        .navigation
        .context_workspace(context)
        .is_some_and(|workspace| match &workspace.layout {
            None => &workspace.terminal_context_id == context,
            Some(layout) => layout.docked_terminal_contexts() == [context],
        })
}

/// The Areas `node` holds, in order.
fn leaves(node: &AreaNode) -> Vec<&AreaNode> {
    match node {
        AreaNode::Split { children, .. } => children
            .iter()
            .flat_map(|child| leaves(&child.node))
            .collect(),
        leaf => vec![leaf],
    }
}

/// The parts of the split `split_id` of the tree `node`.
fn split_parts<'node>(
    node: &'node AreaNode,
    split_id: &WorkbenchAreaSplitId,
) -> Option<[&'node AreaNode; 2]> {
    let AreaNode::Split {
        children,
        split_id: identity,
        ..
    } = node
    else {
        return None;
    };
    if identity == split_id {
        return Some([&children[0].node, &children[1].node]);
    }
    children
        .iter()
        .find_map(|child| split_parts(&child.node, split_id))
}

/// Whether `node` is the Area `area`.
fn is_area(node: &AreaNode, area: &WorkbenchAreaReference) -> bool {
    match (area, node) {
        (WorkbenchAreaReference::FileBar {}, AreaNode::FileBar { .. }) => true,
        (
            WorkbenchAreaReference::Tabs {
                terminal_context_id: area,
            },
            AreaNode::Tabs {
                terminal_context_id,
            },
        ) => area == terminal_context_id,
        _ => false,
    }
}

/// Whether `action` moves an Area beside a split that has it as one of its two parts, and so goes
/// with it.
fn leaves_split(before: &Snapshot, action: &WorkbenchAction) -> bool {
    let WorkbenchAction::AreaRelocate {
        workspace_id,
        area,
        destination: WorkbenchAreaRelocateDestination::SplitEdge { split_id, .. },
    } = action
    else {
        return false;
    };
    before
        .navigation
        .workspace(workspace_id)
        .and_then(|workspace| split_parts(&workspace.layout.as_ref()?.root, split_id))
        .is_some_and(|parts| parts.into_iter().any(|part| is_area(part, area)))
}

/// Whether `area` stands alone beside all else that the split `split_id` held, whatever the splits
/// among that are now.
fn beside_split(
    before: &Workspace,
    after: &Workspace,
    area: &WorkbenchAreaReference,
    split_id: &WorkbenchAreaSplitId,
) -> bool {
    let moved = |leaf: &AreaNode| is_area(leaf, area);
    let Some(stood) = &before.layout else {
        return false;
    };
    // The layout a Workspace shows without one: its Area of Tabs and the File Bar, side by side.
    let Some(stands) = &after.layout else {
        return true;
    };
    let Some(parts) = split_parts(&stood.root, split_id) else {
        return false;
    };
    let mut held: Vec<_> = parts.into_iter().flat_map(leaves).collect();
    // An Area without a Tab goes as another joins it.
    let standing = leaves(&stands.root);
    held.retain(|leaf| !moved(leaf) && standing.contains(leaf));
    let mut found = Vec::new();
    splits(&stands.root, &mut found);
    found.iter().any(|(split, _)| {
        split_parts(&stands.root, split).is_some_and(|[first, second]| {
            (moved(first) && leaves(second) == held) || (moved(second) && leaves(first) == held)
        })
    })
}

/// Whether a committed `area.relocate` left its Area where its destination says.
fn relocated(
    before: &Snapshot,
    after: &Snapshot,
    action: &WorkbenchAction,
) -> Result<&'static str, String> {
    let WorkbenchAction::AreaRelocate {
        workspace_id,
        area,
        destination,
    } = action
    else {
        return Err("not an Area move".to_owned());
    };
    let workspace = after
        .navigation
        .workspace(workspace_id)
        .ok_or("the Workspace went")?;
    if let WorkbenchAreaRelocateDestination::SplitEdge { split_id, .. } = destination {
        let stood = before
            .navigation
            .workspace(workspace_id)
            .ok_or("the Workspace came")?;
        require(
            beside_split(stood, workspace, area, split_id),
            "an Area moved beside a split does not stand beside all it held",
        )?;
        return Ok("area-split-edge");
    }
    let WorkbenchAreaReference::Tabs {
        terminal_context_id,
    } = area
    else {
        require(
            matches!(destination, WorkbenchAreaRelocateDestination::Edge { .. }),
            "a File Bar moved elsewhere than to an edge",
        )?;
        return Ok("area-edge");
    };
    let floats = workspace.floats(terminal_context_id);
    match destination {
        WorkbenchAreaRelocateDestination::Edge { .. }
        | WorkbenchAreaRelocateDestination::SplitEdge { .. } => {
            require(!floats, "an Area moved to an edge floats")?;
            Ok("area-edge")
        }
        WorkbenchAreaRelocateDestination::Float {} => {
            // The Area is the floating window now, or its Tabs joined the one there was.
            let window = workspace
                .layout
                .as_ref()
                .and_then(|layout| layout.floating_terminal_contexts().next())
                .and_then(|window| tabs_of(after, window))
                .unwrap_or_default();
            require(
                tabs_of(before, terminal_context_id)
                    .unwrap_or_default()
                    .iter()
                    .all(|tab| window.contains(tab)),
                "a floated Area's Tabs are not in the floating window",
            )?;
            Ok("area-float")
        }
        WorkbenchAreaRelocateDestination::Layout {} => {
            require(!floats, "an Area put back floats")?;
            require(
                workspace
                    .layout
                    .as_ref()
                    .map_or(&workspace.terminal_context_id, |layout| {
                        *layout.docked_terminal_contexts().last().unwrap()
                    })
                    == terminal_context_id,
                "an Area of Tabs put back is not the last docked one",
            )?;
            Ok("area-layout")
        }
    }
}

/// Runs `steps` and counts what they committed, by command and destination, and the refused moves
/// of a Workspace's last docked Area.
fn run(steps: &[Step], file_bar: FileBarSide) -> Result<BTreeMap<&'static str, usize>, String> {
    let mut seen = BTreeMap::new();
    let (mut authority, grant) = fixture(file_bar);
    let second = authority
        .snapshot()
        .navigation
        .workspaces
        .iter()
        .find(|workspace| workspace.label == "Second")
        .unwrap();
    require(
        second.layout.as_ref().map_or(FileBarSide::Right, |layout| {
            layout
                .root
                .side(&AreaNode::FileBar {
                    area_id: layout.docked_file_bar().unwrap().clone(),
                })
                .unwrap()
        }) == file_bar,
        "a new Workspace's File Bar is not on the side the settings give",
    )?;
    let expected_tabs = tabs(authority.snapshot());
    for (offset, step) in steps.iter().enumerate() {
        let before = authority.snapshot().clone();
        let Some(action) = action(&before, *step) else {
            continue;
        };
        let id = 10_000 + u128::try_from(offset).unwrap();
        let result = submit(
            &mut authority,
            &grant,
            command(id, before.revision.value(), action.clone()),
        );
        let after = authority.snapshot().clone();
        let advanced = |revision: &WorkbenchRevision| {
            require(
                revision.value() == before.revision.value() + 1 && after.revision == *revision,
                "a commit did not advance exactly one revision",
            )
        };
        let outcome = match (&result.outcome, &action) {
            (
                WorkbenchCommandOutcome::TabRelocated {
                    revision,
                    terminal_context_id,
                    tab_id,
                },
                WorkbenchAction::TabRelocate { destination, .. },
            ) => {
                advanced(revision)?;
                require(
                    after.terminal_contexts.iter().any(|context| {
                        &context.terminal_context_id == terminal_context_id
                            && context.tabs.iter().any(|tab| &tab.tab_id == tab_id)
                    }),
                    "the outcome names a place that does not hold the moved Tab",
                )?;
                require(
                    regrouped(&before, &after, &action, terminal_context_id),
                    "a single Tab kept its group, or a group did not move whole",
                )?;
                match destination {
                    WorkbenchTabRelocateDestination::Area { .. } => "tab-area",
                    WorkbenchTabRelocateDestination::NewArea { .. } => "tab-new-area",
                    WorkbenchTabRelocateDestination::Float {} => {
                        require(
                            after
                                .navigation
                                .context_workspace(terminal_context_id)
                                .is_some_and(|workspace| workspace.floats(terminal_context_id)),
                            "a floated Tab is not in the floating window",
                        )?;
                        "tab-float"
                    }
                }
            }
            (WorkbenchCommandOutcome::AreaRelocated { revision }, _) => {
                advanced(revision)?;
                relocated(&before, &after, &action)?
            }
            (
                WorkbenchCommandOutcome::AreaMerged {
                    revision,
                    target_terminal_context_id,
                },
                WorkbenchAction::AreaMerge {
                    terminal_context_id,
                    ..
                },
            ) => {
                advanced(revision)?;
                let target = tabs_of(&after, target_terminal_context_id).unwrap_or_default();
                require(
                    tabs_of(&after, terminal_context_id).is_none()
                        && tabs_of(&before, terminal_context_id)
                            .unwrap_or_default()
                            .iter()
                            .all(|tab| target.contains(tab)),
                    "a merged Area stayed, or its Tabs did not join the target",
                )?;
                "area-merge"
            }
            (
                WorkbenchCommandOutcome::SplitRatioConfigured { revision },
                WorkbenchAction::AreaSplitRatioSet {
                    workspace_id,
                    split_id,
                    ratio,
                    ..
                },
            ) => {
                advanced(revision)?;
                let mut found = Vec::new();
                if let Some(layout) = &after.navigation.workspace(workspace_id).unwrap().layout {
                    splits(&layout.root, &mut found);
                    require(
                        found.contains(&(split_id.clone(), *ratio)),
                        "a split did not take its new share",
                    )?;
                }
                "split-ratio"
            }
            (WorkbenchCommandOutcome::Unchanged { revision }, _) => {
                require(
                    *revision == before.revision && after == before,
                    "an unchanged command changed the projection",
                )?;
                "unchanged"
            }
            (WorkbenchCommandOutcome::Rejected { revision, reason }, _) => {
                require(
                    *revision == before.revision && after == before,
                    "a refused command changed the projection",
                )?;
                match reason {
                    WorkbenchRejectionReason::LastDockedArea => {
                        let source = match &action {
                            WorkbenchAction::AreaRelocate {
                                area:
                                    WorkbenchAreaReference::Tabs {
                                        terminal_context_id,
                                    },
                                ..
                            }
                            | WorkbenchAction::AreaMerge {
                                terminal_context_id,
                                ..
                            } => Some(terminal_context_id),
                            _ => None,
                        };
                        require(
                            source.is_some_and(|source| last_docked(&before, source)),
                            "an Area that is not the last docked one was refused as it",
                        )?;
                        "last-docked-area"
                    }
                    WorkbenchRejectionReason::RevisionMismatch => {
                        require(
                            matches!(action, WorkbenchAction::AreaSplitRatioSet { .. }),
                            "a current command was refused as stale",
                        )?;
                        "stale-share"
                    }
                    WorkbenchRejectionReason::SplitUnavailable => {
                        require(
                            leaves_split(&before, &action),
                            "a split that stays without the Area was refused as gone",
                        )?;
                        "split-left"
                    }
                    WorkbenchRejectionReason::AreaUnavailable
                    | WorkbenchRejectionReason::TabUnavailable
                    | WorkbenchRejectionReason::TabMoveOrderConflict
                    | WorkbenchRejectionReason::ResourceLimit => "refused",
                    reason => {
                        return Err(format!("unexpected refusal {reason:?} of {action:?}"));
                    }
                }
            }
            (outcome, _) => return Err(format!("unexpected outcome {outcome:?} of {action:?}")),
        };
        *seen.entry(outcome).or_insert(0) += 1;
        require(
            tabs(&after) == expected_tabs,
            "a Tab was lost, doubled or changed",
        )?;
        settled(&after)?;
        // A restore costs as much as a few dozen moves, so only every eighth state and the last
        // go through a checkpoint.
        if offset % 8 == 7 || offset + 1 == steps.len() {
            for shape in kept(&authority)? {
                *seen.entry(shape).or_insert(0) += 1;
            }
        }
    }
    Ok(seen)
}

/// The Worker of the fixture's Directory, which runs its terminals.
fn local_worker() -> WorkerId {
    WorkerId::parse(&"09".repeat(16)).unwrap()
}

/// Whether a checkpoint of `authority` restores every Workspace as it stands, layout included;
/// answers the shapes Areas take there that the checkpoint kept.
fn kept(authority: &WorkbenchAuthority) -> Result<Vec<&'static str>, String> {
    let worker = local_worker();
    let encoded = authority
        .checkpoint(&worker)
        .map_err(|error| format!("checkpoint failed: {error:?}"))?;
    let restored =
        WorkbenchAuthority::from_checkpoint(&encoded, authority.session_id().clone(), &worker)
            .map_err(|error| format!("restore failed: {error:?}"))?;
    let workspaces = &authority.snapshot().navigation.workspaces;
    require(
        restored.snapshot().navigation.workspaces == *workspaces,
        "a checkpoint did not keep a Workspace as it stood",
    )?;
    let layouts = || {
        workspaces
            .iter()
            .filter_map(|workspace| workspace.layout.as_ref())
    };
    let mut shapes = Vec::new();
    if layouts().any(|layout| layout.docked_terminal_contexts().len() > 1) {
        shapes.push("kept-docked-areas");
    }
    if layouts().any(|layout| !layout.floating.is_empty()) {
        shapes.push("kept-floating-window");
    }
    Ok(shapes)
}

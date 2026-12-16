//! Generated traces of Tab moves between Areas: whatever a move commits or refuses, every Tab stays
//! exactly once with its Panels, every Area of Tabs but a Workspace's lone docked one holds a Tab,
//! a Workspace names its first docked Area of Tabs, and a refusal changes nothing.

use super::*;
use orchbee_workbench_protocol::{
    TabConfiguration, TabGroupColor, WorkbenchAreaReference, WorkbenchPanelSplitDirection,
    WorkbenchTabGroupLabel, WorkbenchTabInsertIndex, WorkbenchTabRelocateDestination,
};
use std::collections::BTreeMap;

/// One move, read against the projection it meets: each number picks among what is there.
#[derive(Clone, Copy, Debug)]
struct Step {
    source: u8,
    tab: u8,
    group: bool,
    destination: u8,
    target: u8,
    index: u8,
    direction: u8,
}

#[test]
fn generated_tab_moves_keep_every_tab_and_settle_every_area() {
    let mut committed = [0_usize; 3];
    for seed in 1_u64..=64 {
        let mut random = seed;
        let steps: Vec<_> = (0..48)
            .map(|_| {
                random ^= random << 13;
                random ^= random >> 7;
                random ^= random << 17;
                let bytes = random.to_le_bytes();
                Step {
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
        match run(&steps) {
            Ok(moves) => {
                for (total, moves) in committed.iter_mut().zip(moves) {
                    *total += moves;
                }
            }
            Err(failure) => {
                let reduced = shrink(steps);
                panic!(
                    "seed={seed}; first={failure}; reduced={reduced:?}; failure={:?}",
                    run(&reduced)
                );
            }
        }
    }
    // Each destination committed somewhere in the traces.
    assert!(committed.iter().all(|moves| *moves > 0), "{committed:?}");
}

fn shrink(mut steps: Vec<Step>) -> Vec<Step> {
    let mut index = 0;
    while index < steps.len() {
        let mut candidate = steps.clone();
        candidate.remove(index);
        if run(&candidate).is_err() {
            steps = candidate;
            index = 0;
        } else {
            index += 1;
        }
    }
    steps
}

/// The fixture Workspace with six Tabs, the first pinned and the third and fourth in a group, and
/// a second Workspace without a Tab.
fn fixture() -> (WorkbenchAuthority, WorkbenchGrant) {
    let (mut authority, grant) = authority();
    for terminal in 0..6 {
        authority
            .append_fixture_tab(PresentationBinding {
                worker_id: WorkerId::parse(&identity(2000)).unwrap(),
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

/// The `tab.relocate` that `step` reads against `snapshot`; none while no Area holds a Tab.
fn relocate(snapshot: &Snapshot, step: Step) -> Option<WorkbenchAction> {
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
    let direction = [
        WorkbenchPanelSplitDirection::Above,
        WorkbenchPanelSplitDirection::Below,
        WorkbenchPanelSplitDirection::Left,
        WorkbenchPanelSplitDirection::Right,
    ][usize::from(step.direction % 4)];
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

/// Every Area of Tabs but a Workspace's lone docked one holds a Tab, and each Workspace names its
/// first docked Area of Tabs.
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
    }
    Ok(())
}

/// Runs `steps` and counts the committed moves into an Area, a new docked Area and a new floating
/// Area.
fn run(steps: &[Step]) -> Result<[usize; 3], String> {
    let mut committed = [0; 3];
    let (mut authority, grant) = fixture();
    let expected_tabs = tabs(authority.snapshot());
    for (offset, step) in steps.iter().enumerate() {
        let before = authority.snapshot().clone();
        let Some(action) = relocate(&before, *step) else {
            break;
        };
        let id = 10_000 + u128::try_from(offset).unwrap();
        let result = submit(
            &mut authority,
            &grant,
            command(id, before.revision.value(), action.clone()),
        );
        let after = authority.snapshot().clone();
        match &result.outcome {
            WorkbenchCommandOutcome::TabRelocated {
                revision,
                terminal_context_id,
                tab_id,
            } => {
                require(
                    revision.value() == before.revision.value() + 1 && after.revision == *revision,
                    "a move did not advance exactly one revision",
                )?;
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
                if let WorkbenchAction::TabRelocate { destination, .. } = &action {
                    committed[match destination {
                        WorkbenchTabRelocateDestination::Area { .. } => 0,
                        WorkbenchTabRelocateDestination::NewArea { .. } => 1,
                        WorkbenchTabRelocateDestination::Float {} => 2,
                    }] += 1;
                }
            }
            WorkbenchCommandOutcome::Rejected { revision, reason } => {
                require(
                    *revision == before.revision && after == before,
                    "a refused move changed the projection",
                )?;
                require(
                    matches!(
                        reason,
                        WorkbenchRejectionReason::AreaUnavailable
                            | WorkbenchRejectionReason::TabUnavailable
                            | WorkbenchRejectionReason::TabMoveOrderConflict
                            | WorkbenchRejectionReason::ResourceLimit
                    ),
                    &format!("unexpected refusal {reason:?} of {action:?}"),
                )?;
            }
            outcome => return Err(format!("unexpected outcome {outcome:?} of {action:?}")),
        }
        require(
            tabs(&after) == expected_tabs,
            "a Tab was lost, doubled or changed",
        )?;
        settled(&after)?;
    }
    Ok(committed)
}

//! What an Area request a person makes of a Panel sends, against the shared Area command corpus.
use super::*;
use crate::workbench_state::{AreaDestination, AreaRequest, ContentDestination, TabDestination};
use orchbee_workbench_protocol::{
    WorkbenchRequest, WorkbenchRequestId, serialize_workbench_request,
};
use serde_json::{Value, json};

const CORPUS: &str = include_str!(concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/../../schemas/workbench/v1/workbench-command-areas-conformance-v1.json"
));

/// The corpus's request, Session, Area of Tabs, Tab, Panel and content identities, and its
/// expected revision.
const REQUEST: u128 = 0x09;
const CONTENT: u128 = 0x0a;

fn case(name: &str) -> Value {
    let corpus: Value = serde_json::from_str(CORPUS).unwrap();
    corpus["valid"]
        .as_array()
        .unwrap()
        .iter()
        .find(|case| case["name"] == name)
        .unwrap_or_else(|| panic!("no corpus case {name}"))["document"]
        .clone()
}

/// The split fixture whose second Panel holds the corpus's file content.
fn ready_with_file() -> (WorkbenchClientState, WorkbenchPanelId) {
    let (baseline, panel_id) = file_baseline();
    (
        ready_with_cache(project_preferred_workspace(&baseline).unwrap()),
        panel_id,
    )
}

/// The layout of [`ready_with_file`], and its second Panel, which holds the corpus's file content
/// beside the first Panel's terminal.
fn file_baseline() -> (Snapshot, WorkbenchPanelId) {
    let mut baseline = split_panel_baseline();
    let PanelNode::Split { children, .. } = &mut baseline.terminal_contexts[0].tabs[0].root else {
        unreachable!("the split fixture's root is a split")
    };
    let PanelNode::Panel(panel) = &mut children[1].node else {
        unreachable!("the split fixture's second child is a Panel")
    };
    panel.content = serde_json::from_value(json!({
        "kind": "file",
        "contentId": id(CONTENT),
        "editor": "{\"kind\":\"text\"}",
        "label": "notes.md",
        "machine": "local",
    }))
    .unwrap();
    let panel_id = panel.panel_id.clone();
    (baseline, panel_id)
}

/// The first Panel of the fixture's Tab, which holds its terminal.
fn peer(state: &WorkbenchClientState) -> WorkbenchPanelId {
    state.tab(0).unwrap().panel(0).unwrap().panel_id().clone()
}

/// Takes the file out of `snapshot` as the Server does when it moves the file elsewhere: its Panel
/// closes and the Tab keeps the first Panel alone. Answers the file content.
fn take_file(snapshot: &mut Snapshot) -> orchbee_workbench_protocol::PanelContent {
    let PanelNode::Split { children, .. } = &snapshot.terminal_contexts[0].tabs[0].root else {
        unreachable!("the split fixture's root is a split")
    };
    let (peer, PanelNode::Panel(panel)) = (children[0].node.clone(), &children[1].node) else {
        unreachable!("the split fixture's second child is a Panel")
    };
    let file = panel.content.clone();
    snapshot.terminal_contexts[0].tabs[0].root = peer;
    file
}

/// What `request` of the fixture's first Panel sends, in the corpus's identities, the identity
/// `member` names becoming the corpus's.
fn sent(request: &AreaRequest, member: Option<(&str, u128)>) -> Value {
    let (state, panel) = ready_with_file();
    let operation = state
        .plan_area(
            WorkbenchRequestId::parse(&id(REQUEST)).unwrap(),
            &panel,
            request,
            Instant::now() + OPERATION_TOTAL,
        )
        .expect("the ready fixture admits the request");
    in_corpus(
        &state,
        &panel,
        operation
            .area_command()
            .expect("an Area request sends a command"),
        member,
    )
}

/// `command` of the fixture's Panel `panel` in the corpus's identities: the fixture's Session, Area
/// of Tabs, Tab and Panel become the corpus's, and so do its revision and the identity `member`
/// names, as the identity the corpus gives it.
fn in_corpus(
    state: &WorkbenchClientState,
    panel: &WorkbenchPanelId,
    command: orchbee_workbench_protocol::WorkbenchCommand,
    member: Option<(&str, u128)>,
) -> Value {
    let mut document: Value = serde_json::from_slice(
        &serialize_workbench_request(&WorkbenchRequest::Command(command)).unwrap(),
    )
    .unwrap();
    let renamed = [
        (state.cache().session_id().as_str().to_owned(), id(0x01)),
        (
            state
                .cache()
                .terminal_context_id()
                .unwrap()
                .as_str()
                .to_owned(),
            id(0x04),
        ),
        (state.tab(0).unwrap().tab_id().as_str().to_owned(), id(0x05)),
        (panel.as_str().to_owned(), id(0x06)),
    ];
    let renamed: Vec<_> = renamed
        .into_iter()
        .chain(member.map(|(from, to)| (from.to_owned(), id(to))))
        .collect();
    rename(&mut document, &renamed);
    document["expectedRevision"] = json!("7");
    document
}

fn rename(value: &mut Value, renamed: &[(String, String)]) {
    match value {
        Value::String(text) => {
            if let Some((_, to)) = renamed.iter().find(|(from, _)| from == text) {
                text.clone_from(to);
            }
        }
        Value::Array(items) => items.iter_mut().for_each(|item| rename(item, renamed)),
        Value::Object(fields) => fields.values_mut().for_each(|field| rename(field, renamed)),
        _ => {}
    }
}

fn content() -> String {
    id(CONTENT)
}

#[test]
fn content_moves_send_the_corpus_commands() {
    let peer = peer(&ready_with_file().0);
    assert_eq!(
        sent(
            &AreaRequest::MoveContent {
                content: content(),
                destination: ContentDestination::Split {
                    beside: peer.clone(),
                    direction: crate::client_view::PanelDirection::Right,
                },
            },
            Some((peer.as_str(), 0x08)),
        ),
        case("content-move-split"),
        "a split goes beside another Panel of the content's Tab"
    );
    assert_eq!(
        sent(
            &AreaRequest::MoveContent {
                content: content(),
                destination: ContentDestination::NewTab { index: None },
            },
            None,
        ),
        case("content-move-new-tab-bare"),
    );
    assert_eq!(
        sent(
            &AreaRequest::MoveContent {
                content: content(),
                destination: ContentDestination::Float,
            },
            None,
        ),
        case("content-move-float"),
    );
}

#[test]
fn content_closes_send_the_corpus_commands() {
    assert_eq!(
        sent(
            &AreaRequest::CloseContent {
                content: content(),
                confirmed: false,
            },
            None,
        ),
        case("content-close-if-idle"),
        "a close asks first whether anything runs"
    );
    assert_eq!(
        sent(
            &AreaRequest::CloseContent {
                content: content(),
                confirmed: true,
            },
            None,
        ),
        case("content-close"),
    );
}

#[test]
fn a_panel_float_sends_the_corpus_relocation() {
    assert_eq!(
        sent(&AreaRequest::FloatPanel, None),
        case("panel-relocate-float")
    );
}

#[test]
fn a_merge_sends_the_corpus_command_into_the_first_area() {
    let (mut baseline, _) = file_baseline();
    let docked = baseline.terminal_contexts[0].terminal_context_id.clone();
    let floating = context_id(9_100);
    super::floating_areas::float_area(&mut baseline, floating.clone(), tab(30));
    let location = crate::workbench_projection::ClientContextLocation::Workspace {
        workspace_id: baseline.navigation.workspaces[0].workspace_id.clone(),
        terminal_context_id: floating.clone(),
    };
    let state = ready_with_cache(
        crate::workbench_projection::project_native_context_tabs(&baseline, &location).unwrap(),
    );
    let panel = state.focus_panel_id().unwrap().clone();
    let operation = state
        .plan_area(
            WorkbenchRequestId::parse(&id(REQUEST)).unwrap(),
            &panel,
            &AreaRequest::MergeFloating,
            Instant::now() + OPERATION_TOTAL,
        )
        .expect("the floating Area this window shows merges");
    let mut document: Value = serde_json::from_slice(
        &serialize_workbench_request(&WorkbenchRequest::Command(
            operation.area_command().unwrap(),
        ))
        .unwrap(),
    )
    .unwrap();
    rename(
        &mut document,
        &[
            (state.cache().session_id().as_str().to_owned(), id(0x01)),
            (floating.as_str().to_owned(), id(0x0c)),
            (docked.as_str().to_owned(), id(0x04)),
        ],
    );
    document["expectedRevision"] = json!("7");
    assert_eq!(document, case("area-merge"));
}

#[test]
fn tab_and_area_moves_send_the_corpus_commands() {
    let (mut baseline, panel) = file_baseline();
    let workspace_id = baseline.navigation.workspaces[0].workspace_id.clone();
    let floating = context_id(9_100);
    super::floating_areas::float_area(&mut baseline, floating.clone(), tab(30));
    // The fixture's first Tab leads a group, which the corpus calls `0b`.
    let group = orchbee_workbench_protocol::WorkbenchTabGroupId::parse(&id(9_200)).unwrap();
    baseline.terminal_contexts[0]
        .groups
        .push(orchbee_workbench_protocol::TabGroup {
            color: orchbee_workbench_protocol::TabGroupColor::Blue,
            group_id: group.clone(),
            label: "pair".into(),
        });
    baseline.terminal_contexts[0].tabs[0].group_id = Some(group.clone());
    let docked = ready_with_cache(project_preferred_workspace(&baseline).unwrap());
    let command = |state: &WorkbenchClientState, panel: &WorkbenchPanelId, request| {
        state
            .plan_area(
                WorkbenchRequestId::parse(&id(REQUEST)).unwrap(),
                panel,
                &request,
                Instant::now() + OPERATION_TOTAL,
            )
            .expect("the fixture admits the move")
            .area_command()
            .unwrap()
    };
    let moved = docked.tab(0).unwrap().tab_id().clone();
    let tab_move = |destination| {
        command(
            &docked,
            &panel,
            AreaRequest::RelocateTab {
                tab: moved.clone(),
                destination,
            },
        )
    };
    assert_eq!(
        in_corpus(&docked, &panel, tab_move(TabDestination::Float), None),
        case("tab-relocate-float")
    );
    assert_eq!(
        in_corpus(
            &docked,
            &panel,
            tab_move(TabDestination::Area {
                area: floating.clone(),
                index: None,
            }),
            Some((floating.as_str(), 0x0c)),
        ),
        case("tab-relocate-into-area-end")
    );
    assert_eq!(
        in_corpus(
            &docked,
            &panel,
            tab_move(TabDestination::Area {
                area: floating.clone(),
                index: Some(orchbee_workbench_protocol::WorkbenchTabInsertIndex::new(0).unwrap()),
            }),
            Some((floating.as_str(), 0x0c)),
        ),
        case("tab-relocate-into-area")
    );
    assert_eq!(
        in_corpus(
            &docked,
            &panel,
            command(
                &docked,
                &panel,
                AreaRequest::RelocateGroup {
                    group: group.clone(),
                    destination: TabDestination::Float,
                },
            ),
            Some((group.as_str(), 0x0b)),
        ),
        case("tab-relocate-group-float")
    );
    // The corpus moves its Area `0c` of Workspace `02`.
    let area_move = |state: &WorkbenchClientState, destination| {
        let panel = state.focus_panel_id().unwrap().clone();
        let mut document: Value = serde_json::from_slice(
            &serialize_workbench_request(&WorkbenchRequest::Command(command(
                state,
                &panel,
                AreaRequest::RelocateArea(destination),
            )))
            .unwrap(),
        )
        .unwrap();
        // The fixture's Workspace and its first Area share one identity, so the Area goes by place.
        let area = &mut document["action"]["area"]["terminalContextId"];
        assert_eq!(
            *area,
            json!(state.cache().terminal_context_id().unwrap().as_str())
        );
        *area = json!(id(0x0c));
        rename(
            &mut document,
            &[
                (state.cache().session_id().as_str().to_owned(), id(0x01)),
                (workspace_id.as_str().to_owned(), id(0x02)),
            ],
        );
        document["expectedRevision"] = json!("7");
        document
    };
    assert_eq!(
        area_move(&docked, AreaDestination::Float),
        case("area-relocate-float")
    );
    // The corpus sets the share of its split `0d` of Workspace `02`.
    let resize = command(
        &docked,
        &panel,
        AreaRequest::SetSplitRatio {
            split: orchbee_workbench_protocol::WorkbenchAreaSplitId::parse(&id(0x0d)).unwrap(),
            previous: orchbee_workbench_protocol::WorkbenchSplitRatio::HALF,
            ratio: orchbee_workbench_protocol::WorkbenchSplitRatio::new(0.67).unwrap(),
        },
    );
    let mut document: Value = serde_json::from_slice(
        &serialize_workbench_request(&WorkbenchRequest::Command(resize)).unwrap(),
    )
    .unwrap();
    rename(
        &mut document,
        &[
            (docked.cache().session_id().as_str().to_owned(), id(0x01)),
            (workspace_id.as_str().to_owned(), id(0x02)),
        ],
    );
    document["expectedRevision"] = json!("7");
    assert_eq!(document, case("area-set-split-ratio"));
    let shown = ready_with_cache(
        crate::workbench_projection::project_native_context_tabs(
            &baseline,
            &crate::workbench_projection::ClientContextLocation::Workspace {
                workspace_id: workspace_id.clone(),
                terminal_context_id: floating,
            },
        )
        .unwrap(),
    );
    assert_eq!(
        area_move(&shown, AreaDestination::Layout),
        case("area-relocate-layout")
    );
}

#[test]
fn a_content_moved_to_a_new_floating_window_shows_there_once_the_layout_holds_it() {
    use orchbee_workbench_protocol::PanelContent;
    let (baseline, panel) = file_baseline();
    let mut state = ready_with_cache(project_preferred_workspace(&baseline).unwrap());
    let operation = state
        .plan_area(
            WorkbenchRequestId::parse(&id(REQUEST)).unwrap(),
            &panel,
            &AreaRequest::MoveContent {
                content: content(),
                destination: ContentDestination::Float,
            },
            Instant::now() + OPERATION_TOTAL,
        )
        .expect("the file content floats");
    // The Server takes the file out of its Panel into a new floating Area of one Tab.
    let mut updated = baseline.clone();
    let file = take_file(&mut updated);
    assert!(matches!(file, PanelContent::File(_)));
    let mut floated_tab = tab(20);
    let PanelNode::Panel(floated_panel) = &mut floated_tab.root else {
        unreachable!("the fixture Tab is one Panel")
    };
    floated_panel.content = file;
    let landing = crate::workbench_state::ContentLanding {
        terminal_context_id: context_id(9_100),
        tab_id: floated_tab.tab_id.clone(),
        panel_id: floated_panel.panel_id.clone(),
    };
    let target = crate::workbench_state::MovedTarget {
        tab: landing.tab_id.clone(),
        panel: landing.panel_id.clone(),
        shown: Some(crate::workbench_state::ContentChoice::File(content())),
    };
    super::floating_areas::float_area(&mut updated, context_id(9_100), floated_tab);
    updated.revision = WorkbenchRevision::new(updated.revision.value() + 1);
    assert!(state.begin_panel(operation.clone()));
    let prepared = state.prepare_panel(
        &operation,
        PanelResult::Committed {
            commit: Box::new(PanelCommit::Area {
                revision: updated.revision,
                terminal_context_id: operation.baseline().terminal_context_id().unwrap().clone(),
                tab_id: operation.target().tab_id().clone(),
                panel_id: panel.clone(),
                landing: Some(landing),
            }),
            outcome: WorkbenchSnapshotOutcome::Available { snapshot: updated },
        },
    );
    assert_eq!(
        state.apply_prepared_panel(prepared),
        PanelDecision::Continue
    );
    assert_eq!(
        state.take_moved(),
        Some((
            crate::workbench_projection::ClientContextLocation::Workspace {
                workspace_id: baseline.navigation.workspaces[0].workspace_id.clone(),
                terminal_context_id: context_id(9_100),
            },
            target
        )),
        "this window shows the floating window it made, with the file it moved there"
    );
    assert_eq!(state.take_moved(), None, "and only once");
}

#[test]
fn a_content_moved_to_a_new_tab_shows_there_unless_the_person_acted_since() {
    use orchbee_workbench_protocol::PanelContent;
    let (baseline, panel) = file_baseline();
    // The Server takes the file out of its Panel into a new Tab of the same Area.
    let mut updated = baseline.clone();
    let file = take_file(&mut updated);
    assert!(matches!(file, PanelContent::File(_)));
    let mut new_tab = tab(20);
    let PanelNode::Panel(new_panel) = &mut new_tab.root else {
        unreachable!("the fixture Tab is one Panel")
    };
    new_panel.content = file;
    let landing = crate::workbench_state::ContentLanding {
        terminal_context_id: baseline.terminal_contexts[0].terminal_context_id.clone(),
        tab_id: new_tab.tab_id.clone(),
        panel_id: new_panel.panel_id.clone(),
    };
    updated.terminal_contexts[0].tabs.push(new_tab);
    updated.revision = WorkbenchRevision::new(updated.revision.value() + 1);
    let moved = |acted: bool| {
        let mut state = ready_with_cache(project_preferred_workspace(&baseline).unwrap());
        let operation = state
            .plan_area(
                WorkbenchRequestId::parse(&id(REQUEST)).unwrap(),
                &panel,
                &AreaRequest::MoveContent {
                    content: content(),
                    destination: ContentDestination::NewTab { index: None },
                },
                Instant::now() + OPERATION_TOTAL,
            )
            .expect("the file content moves to a new Tab");
        assert!(state.begin_panel(operation.clone()));
        if acted {
            state.forget_moved();
        }
        let prepared = state.prepare_panel(
            &operation,
            PanelResult::Committed {
                commit: Box::new(PanelCommit::Area {
                    revision: updated.revision,
                    terminal_context_id: landing.terminal_context_id.clone(),
                    tab_id: operation.target().tab_id().clone(),
                    panel_id: panel.clone(),
                    landing: Some(landing.clone()),
                }),
                outcome: WorkbenchSnapshotOutcome::Available {
                    snapshot: updated.clone(),
                },
            },
        );
        prepared.membership_candidate().map(|candidate| {
            (
                candidate.selected_tab_id().cloned(),
                candidate.focus_panel_id().cloned(),
            )
        })
    };
    assert_eq!(
        moved(false),
        Some((Some(landing.tab_id.clone()), Some(landing.panel_id.clone()))),
        "the window that moved it shows the new Tab, focused on the file's Panel"
    );
    assert!(
        moved(true).is_none_or(|(tab, _)| tab.as_ref() != Some(&landing.tab_id)),
        "a person who acted since stays where they are"
    );
}

#[test]
fn moves_refuse_what_does_nothing() {
    let (state, panel) = ready_with_file();
    let plan = |destination| {
        state.plan_area(
            WorkbenchRequestId::parse(&id(REQUEST)).unwrap(),
            &panel,
            &AreaRequest::MoveContent {
                content: content(),
                destination,
            },
            Instant::now() + OPERATION_TOTAL,
        )
    };
    assert!(
        plan(ContentDestination::Panel {
            panel: panel.clone(),
            index: None,
        })
        .is_none(),
        "its own Panel is no other Panel"
    );
    assert!(
        plan(ContentDestination::Split {
            beside: panel.clone(),
            direction: crate::client_view::PanelDirection::Right,
        })
        .is_none(),
        "beside its own Panel, which holds nothing else, it would only move the Panel"
    );
    assert!(
        plan(ContentDestination::Tab(
            state.tab(0).unwrap().tab_id().clone()
        ))
        .is_none(),
        "its own Tab is no other Tab"
    );
}

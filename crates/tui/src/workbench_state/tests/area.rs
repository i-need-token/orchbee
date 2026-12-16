//! What an Area request a person makes of a Panel sends, against the shared Area command corpus.
use super::*;
use crate::workbench_state::{AreaDestination, AreaRequest, ContentDestination, TabDestination};
use orchbee_workbench_protocol::{
    WorkbenchContentMoveDestination, WorkbenchRequest, WorkbenchRequestId,
    serialize_workbench_request,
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

/// The split fixture whose first Panel also holds the corpus's file content.
fn ready_with_file() -> (WorkbenchClientState, WorkbenchPanelId) {
    let (baseline, panel_id) = file_baseline();
    (
        ready_with_cache(project_preferred_workspace(&baseline).unwrap()),
        panel_id,
    )
}

/// The first Panel of the fixture, which holds a terminal and then the corpus's file content.
fn first_panel(snapshot: &mut Snapshot) -> &mut orchbee_workbench_protocol::Panel {
    let PanelNode::Split { children, .. } = &mut snapshot.terminal_contexts[0].tabs[0].root else {
        unreachable!("the split fixture's root is a split")
    };
    let PanelNode::Panel(panel) = &mut children[0].node else {
        unreachable!("the split fixture's first child is a Panel")
    };
    panel
}

/// The layout of [`ready_with_file`], and its first Panel.
fn file_baseline() -> (Snapshot, WorkbenchPanelId) {
    let mut baseline = split_panel_baseline();
    let PanelNode::Split { children, .. } = &mut baseline.terminal_contexts[0].tabs[0].root else {
        unreachable!("the split fixture's root is a split")
    };
    let PanelNode::Panel(panel) = &mut children[0].node else {
        unreachable!("the split fixture's first child is a Panel")
    };
    panel.contents.push(
        serde_json::from_value(json!({
            "kind": "file",
            "contentId": id(CONTENT),
            "editor": "{\"kind\":\"text\"}",
            "label": "notes.md",
            "machine": "local",
        }))
        .unwrap(),
    );
    let panel_id = panel.panel_id.clone();
    (baseline, panel_id)
}

/// What `request` of the fixture's first Panel sends, in the corpus's identities.
fn sent(request: &AreaRequest) -> Value {
    let (state, panel) = ready_with_file();
    let operation = state
        .plan_area(
            WorkbenchRequestId::parse(&id(REQUEST)).unwrap(),
            &panel,
            request,
            Instant::now() + OPERATION_TOTAL,
        )
        .expect("the ready fixture admits the request");
    in_corpus_identities(&state, &panel, &operation, None)
}

/// The command `operation` of the fixture's Panel `panel` sends, in the corpus's identities, the
/// terminal content `content` names becoming the corpus's content.
fn in_corpus_identities(
    state: &WorkbenchClientState,
    panel: &WorkbenchPanelId,
    operation: &crate::workbench_state::PanelOperation,
    content: Option<&str>,
) -> Value {
    let command = operation
        .area_command()
        .expect("an Area request sends a command");
    in_corpus(
        state,
        panel,
        command,
        content.map(|content| (content, CONTENT)),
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
    let (_, panel) = ready_with_file();
    assert_eq!(
        sent(&AreaRequest::MoveContent {
            content: content(),
            destination: ContentDestination::Split {
                beside: panel,
                direction: crate::client_view::PanelDirection::Right,
            },
        }),
        case("content-move-split"),
        "a split goes beside the content's own Panel"
    );
    assert_eq!(
        sent(&AreaRequest::MoveContent {
            content: content(),
            destination: ContentDestination::NewTab { index: None },
        }),
        case("content-move-new-tab-bare"),
    );
    assert_eq!(
        sent(&AreaRequest::MoveContent {
            content: content(),
            destination: ContentDestination::Float,
        }),
        case("content-move-float"),
    );
}

#[test]
fn content_closes_send_the_corpus_commands() {
    assert_eq!(
        sent(&AreaRequest::CloseContent {
            content: content(),
            confirmed: false,
        }),
        case("content-close-if-idle"),
        "a close asks first whether anything runs"
    );
    assert_eq!(
        sent(&AreaRequest::CloseContent {
            content: content(),
            confirmed: true,
        }),
        case("content-close"),
    );
}

#[test]
fn a_terminal_content_close_asks_first_and_then_closes_the_content_confirmed() {
    let (mut state, panel) = ready_with_file();
    let terminal = state
        .tab(0)
        .unwrap()
        .panel(0)
        .unwrap()
        .primary()
        .presentation_id()
        .clone();
    state
        .open_content_close(terminal.as_str())
        .expect("the focused Panel holds the terminal beside a file");
    let token = state.view().panel_close_confirmation().unwrap().token();
    let request = || WorkbenchRequestId::parse(&id(REQUEST)).unwrap();
    let deadline = Instant::now() + OPERATION_TOTAL;
    let asked = state
        .plan_panel_close_if_idle(token, request(), deadline)
        .expect("the armed question asks the Server first");
    assert_eq!(
        in_corpus_identities(&state, &panel, &asked, Some(terminal.as_str())),
        case("content-close-if-idle"),
    );
    state.acknowledge_panel_close_draw(Some(token));
    let confirmed = state
        .plan_panel_close_confirmation(request(), deadline)
        .expect("the drawn question closes what it names");
    assert_eq!(
        in_corpus_identities(&state, &panel, &confirmed, Some(terminal.as_str())),
        case("content-close"),
        "the content alone closes, not its Panel"
    );
}

#[test]
fn a_rename_names_the_terminal_content_where_the_session_serves_the_area_commands() {
    use crate::terminal_text::line_editor::LineKey;
    use crate::workbench_state::rename_draft::RenameDraftEdit;
    use crate::workbench_state::tab_rename::RenameOperation;
    let (mut state, panel) = ready_with_file();
    assert!(
        state.open_panel_rename_draft(false).is_none(),
        "elsewhere only a Panel whose only content is a terminal takes a name"
    );
    let terminal = state
        .tab(0)
        .unwrap()
        .panel(0)
        .unwrap()
        .primary()
        .presentation_id()
        .clone();
    let token = state
        .open_panel_rename_draft(true)
        .expect("the Panel shows its terminal beside a file");
    state.acknowledge_rename_draw(Some(token));
    state.edit_rename_draft(token, RenameDraftEdit::Line(LineKey::KillToStart));
    state.edit_rename_draft(token, RenameDraftEdit::Append("build"));
    let operation = RenameOperation::from_draft(
        state.plan_rename_draft(token).unwrap(),
        WorkbenchRequestId::parse(&id(REQUEST)).unwrap(),
        Instant::now() + OPERATION_TOTAL,
    )
    .unwrap();
    assert_eq!(
        in_corpus(
            &state,
            &panel,
            operation.request().clone().into_command(),
            Some((terminal.as_str(), 0x0d)),
        ),
        case("panel-rename-terminal-content"),
    );
}

#[test]
fn a_new_terminal_content_sends_the_corpus_command_and_then_shows_it() {
    use crate::workbench_state::{PanelCommit, PanelResult};
    use orchbee_workbench_protocol::PanelContent;
    let (baseline, panel) = file_baseline();
    let mut state = ready_with_cache(project_preferred_workspace(&baseline).unwrap());
    state.observe_geometry(Geometry::new(120, 36, 9, 18).unwrap());
    let operation = state
        .plan_area(
            WorkbenchRequestId::parse(&id(REQUEST)).unwrap(),
            &panel,
            &AreaRequest::NewTerminal,
            Instant::now() + OPERATION_TOTAL,
        )
        .expect("the ready fixture admits a new terminal content");
    assert_eq!(
        in_corpus_identities(&state, &panel, &operation, None),
        case("panel-create-terminal-content-bare"),
    );
    let shown = state
        .tab(0)
        .unwrap()
        .panel(0)
        .unwrap()
        .primary()
        .presentation_id()
        .clone();
    let PanelIntent::CreateContent { source, .. } = operation.intent() else {
        panic!("a new terminal content plans panel.create-terminal");
    };
    assert_eq!(
        source.as_ref(),
        Some(&shown),
        "it starts where the terminal the Panel shows stands"
    );
    // The Server adds the terminal at the end of the Panel and starts it.
    let mut updated = baseline;
    let contents = &mut first_panel(&mut updated).contents;
    let Some(PanelContent::Terminal(mut created)) = contents.first().cloned() else {
        unreachable!("the fixture's first content is its terminal")
    };
    created.child_presentations.clear();
    created.primary_presentation.presentation_id = presentation_id(9004);
    created.primary_presentation.label = "2".into();
    created
        .primary_presentation
        .binding
        .as_mut()
        .unwrap()
        .terminal_id = terminal_id(9005);
    contents.push(PanelContent::Terminal(created));
    updated.revision = WorkbenchRevision::new(updated.revision.value() + 1);
    let target = crate::workbench_projection::ClientMemberTarget {
        tab: operation.target().tab_id().clone(),
        panel: panel.clone(),
        presentation: presentation_id(9004),
    };
    assert!(state.begin_panel(operation.clone()));
    let prepared = state.prepare_panel(
        &operation,
        PanelResult::Committed {
            commit: Box::new(PanelCommit::Child {
                revision: updated.revision,
                terminal_context_id: operation.baseline().terminal_context_id().unwrap().clone(),
                member: target.clone(),
            }),
            outcome: WorkbenchSnapshotOutcome::Available { snapshot: updated },
        },
    );
    let (_, candidate) = state
        .retain_prepared_panel_membership(prepared)
        .expect("the layout read after the commit holds the new terminal");
    let cleanup = state
        .stage_panel_membership_cleanup(
            operation.request_id(),
            candidate,
            OperationDeadlines::from_sample(Instant::now()).unwrap(),
        )
        .unwrap();
    let cleaned = state
        .prepare_cleaned_membership_candidate(&cleanup, cleanup.old())
        .unwrap();
    let fresh = AttachmentKey::new(cleanup.old().generation() + 1, target.tab.clone());
    let MembershipInstallDecision::Attach(attachment) = state
        .prepare_cleaned_membership_install(&cleanup, cleaned, Some(fresh))
        .unwrap()
        .commit()
    else {
        panic!("this window shows the new terminal")
    };
    assert_eq!(
        attachment.binding().unwrap().terminal_id(),
        &terminal_id(9005)
    );
}

#[test]
fn a_child_terminal_names_its_terminal_content_where_the_panel_holds_several() {
    use orchbee_workbench_protocol::PanelContent;
    let (mut baseline, _) = file_baseline();
    let contents = &mut first_panel(&mut baseline).contents;
    let Some(PanelContent::Terminal(mut second)) = contents.first().cloned() else {
        unreachable!("the fixture's first content is its terminal")
    };
    second.child_presentations.clear();
    second.primary_presentation.presentation_id = presentation_id(9004);
    second.primary_presentation.label = "2".into();
    second
        .primary_presentation
        .binding
        .as_mut()
        .unwrap()
        .terminal_id = terminal_id(9005);
    contents.push(PanelContent::Terminal(second));
    let state = ready_with_cache(project_preferred_workspace(&baseline).unwrap());
    let shown = state
        .tab(0)
        .unwrap()
        .panel(0)
        .unwrap()
        .primary()
        .presentation_id()
        .clone();
    let plan = |areas| {
        let operation = state
            .plan_panel(
                WorkbenchRequestId::parse(&id(REQUEST)).unwrap(),
                crate::workbench_state::PanelRequestKind::CreateChild {
                    drawer: crate::child_drawer::DrawerStart::default(),
                    areas,
                },
                Instant::now() + OPERATION_TOTAL,
            )
            .expect("the focused Panel shows a terminal");
        let PanelIntent::CreateChild { primary, .. } = operation.intent() else {
            panic!("a child terminal plans panel.create-terminal");
        };
        primary.clone()
    };
    assert_eq!(
        plan(true),
        Some(shown),
        "the child joins the terminal the Panel shows"
    );
    assert_eq!(plan(false), None, "an earlier Session names no content");
}

#[test]
fn a_panel_float_sends_the_corpus_relocation() {
    assert_eq!(sent(&AreaRequest::FloatPanel), case("panel-relocate-float"));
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
    let file = first_panel(&mut updated).contents.pop();
    assert!(matches!(file, Some(PanelContent::File(_))));
    let mut floated_tab = tab(20);
    let PanelNode::Panel(floated_panel) = &mut floated_tab.root else {
        unreachable!("the fixture Tab is one Panel")
    };
    floated_panel.contents = file.into_iter().collect();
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
    let file = first_panel(&mut updated).contents.pop();
    assert!(matches!(file, Some(PanelContent::File(_))));
    let mut new_tab = tab(20);
    let PanelNode::Panel(new_panel) = &mut new_tab.root else {
        unreachable!("the fixture Tab is one Panel")
    };
    new_panel.contents = file.into_iter().collect();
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
fn moves_name_the_place_in_the_same_area_and_refuse_what_does_nothing() {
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
    let peer = WorkbenchPanelId::parse(&id(3_010)).unwrap();
    let Some(operation) = plan(ContentDestination::Panel {
        panel: peer.clone(),
        index: None,
    }) else {
        panic!("another Panel of the Tab takes the content");
    };
    let PanelIntent::ContentMove { destination, .. } = operation.intent() else {
        panic!("a move plans content.move");
    };
    assert_eq!(
        destination,
        &WorkbenchContentMoveDestination::Panel {
            terminal_context_id: None,
            tab_id: state.tab(0).unwrap().tab_id().clone(),
            panel_id: peer,
            index: None,
        },
        "the content joins the end of a Panel of its own Area"
    );
    let own = |index| ContentDestination::Panel {
        panel: panel.clone(),
        index,
    };
    // The file is the Panel's second content.
    assert!(
        [None, Some(1), Some(2)]
            .into_iter()
            .all(|index| plan(own(index)).is_none()),
        "in its own Panel, only a boundary away from its own place moves it"
    );
    assert!(plan(own(Some(0))).is_some(), "it moves before the terminal");
    assert!(
        plan(ContentDestination::Tab(
            state.tab(0).unwrap().tab_id().clone()
        ))
        .is_none(),
        "its own Tab is no other Tab"
    );
}

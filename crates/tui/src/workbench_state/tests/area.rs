//! What an Area request a person makes of a Panel sends, against the shared Area command corpus.
use super::*;
use crate::workbench_state::{AreaRequest, ContentDestination};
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
    (
        ready_with_cache(project_preferred_workspace(&baseline).unwrap()),
        panel_id,
    )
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
    assert_eq!(
        sent(&AreaRequest::MoveContent {
            content: content(),
            destination: ContentDestination::Split(crate::client_view::PanelDirection::Right),
        }),
        case("content-move-split"),
        "a split goes beside the content's own Panel"
    );
    assert_eq!(
        sent(&AreaRequest::MoveContent {
            content: content(),
            destination: ContentDestination::NewTab,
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
fn a_panel_float_sends_the_corpus_relocation() {
    assert_eq!(sent(&AreaRequest::FloatPanel), case("panel-relocate-float"));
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
    let Some(operation) = plan(ContentDestination::Panel(peer.clone())) else {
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
    assert!(
        plan(ContentDestination::Panel(panel.clone())).is_none(),
        "its own Panel is no other Panel"
    );
    assert!(
        plan(ContentDestination::Tab(
            state.tab(0).unwrap().tab_id().clone()
        ))
        .is_none(),
        "its own Tab is no other Tab"
    );
}

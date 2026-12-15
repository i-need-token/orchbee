//! The Areas model in every read: a Panel that stacks several terminals and a file, a file-only
//! Panel, and a Workspace with a floating Area of Tabs. A Panel stands for a terminal only when it
//! holds exactly one; a child terminal is always named by its own ID.

use super::*;
use crate::{cli::OutputFormat, localization::Locale};

fn file(id: u8, label: &str) -> Value {
    json!({"kind": "file", "contentId": hex(id), "editor": "{}", "label": label,
        "machine": "local", "path": "/a/notes.md"})
}

fn terminal(primary: u8, terminal: Option<u8>, children: &[(u8, Option<u8>)]) -> Value {
    json!({"kind": "terminal", "primaryPresentation": presentation(primary, terminal),
        "childPresentations": children
            .iter()
            .map(|&(child, terminal)| presentation(child, terminal))
            .collect::<Vec<_>>()})
}

fn stacked(id: u8, contents: &[Value]) -> Value {
    json!({"kind": "panel", "panelId": hex(id), "contents": contents})
}

/// One Workspace whose docked Area of Tabs holds a one-terminal Panel beside a Panel stacking two
/// terminals (the first with a running child) and a file, and whose floating Area of Tabs holds a
/// file-only Panel and a one-terminal Panel.
pub(super) fn areas_snapshot() -> Snapshot {
    let document = json!({
        "kind": "workbench.snapshot",
        "protocolVersion": 1,
        "revision": "9",
        "sessionId": hex(0xaa),
        "navigation": {"projects": [], "directories": [], "workspaces": [{
            "workspaceId": hex(0x01), "terminalContextId": hex(0x01), "projectId": null,
            "primaryDirectoryId": null, "label": "Workspace",
            "layout": {
                "floating": [{"kind": "tabs", "terminalContextId": hex(0x02)}],
                "root": {"kind": "split", "splitId": hex(0x0a), "orientation": "horizontal",
                    "children": [
                        {"slotId": hex(0x0b), "node": {"kind": "tabs", "terminalContextId": hex(0x01)}},
                        {"slotId": hex(0x0c), "node": {"kind": "file-bar", "areaId": hex(0x0d)}},
                    ]},
            },
        }]},
        "terminalContexts": [
            {"terminalContextId": hex(0x01), "groups": [], "tabs": [tab(0x21, "main", json!({
                "kind": "split", "splitId": hex(0x22), "orientation": "horizontal",
                "children": [
                    {"slotId": hex(0x23), "node": panel(0x81, 0xa1, &[], Some(0xb1))},
                    {"slotId": hex(0x24), "node": stacked(0x82, &[
                        terminal(0xa2, Some(0xb2), &[(0xa3, Some(0xb3))]),
                        terminal(0xa4, Some(0xb4), &[]),
                        file(0xc1, "notes.md"),
                    ])},
                ],
            }))]},
            {"terminalContextId": hex(0x02), "groups": [], "tabs": [tab(0x31, "float", json!({
                "kind": "split", "splitId": hex(0x32), "orientation": "vertical",
                "children": [
                    {"slotId": hex(0x33), "node": stacked(0x83, &[file(0xc2, "plan.md")])},
                    {"slotId": hex(0x34), "node": panel(0x84, 0xa5, &[], Some(0xb5))},
                ],
            }))]},
        ],
    });
    parse_snapshot(&serde_json::to_vec(&document).expect("fixture encodes"))
        .expect("fixture snapshot validates")
}

fn failure_document(failure: Failure) -> (Value, String) {
    let output = crate::cli::failure_output(failure, Some(OutputFormat::Json), Locale::EnUs);
    let document: Value = serde_json::from_slice(&output.stdout).expect("failure document");
    let schema: Value =
        serde_json::from_str(include_str!("../../schemas/orchbee.cli.failure.json")).unwrap();
    jsonschema::validator_for(&schema)
        .unwrap()
        .validate(&document)
        .expect("valid failure envelope");
    (document, output.stderr)
}

#[test]
fn a_panel_names_a_terminal_only_when_it_holds_exactly_one() {
    let state = areas_snapshot();
    let handle = |id: u8| Target::Selector(crate::invocation::handles::panel(&hex(id)));
    for (panel, terminal) in [(0x81, 0xb1), (0x84, 0xb5)] {
        let row = terminal_select(&state, &handle(panel)).expect("one terminal");
        assert_eq!(row.terminal_id, hex(terminal));
        let row = terminal_select(&state, &Target::TerminalOrPanelId(hex(panel))).unwrap();
        assert_eq!(row.terminal_id, hex(terminal));
    }

    for target in [handle(0x82), Target::TerminalOrPanelId(hex(0x82))] {
        let failure = terminal_select(&state, &target).expect_err("never picks a terminal");
        assert_eq!(failure.kind, FailureKind::Ambiguous);
        let (document, text) = failure_document(failure);
        let details = &document["failure"]["details"];
        assert_eq!(details["resource"], "terminal");
        assert_eq!(details["candidates"], json!([hex(0xb2), hex(0xb4)]));
        assert_eq!(details["totalCount"], 2);
        assert!(text.contains(&crate::invocation::handles::terminal(&hex(0xb4))));
    }

    let failure = terminal_select(&state, &handle(0x83)).expect_err("a file holds no terminal");
    assert_eq!(failure.kind, FailureKind::NotFound);
    let (document, text) = failure_document(failure);
    assert_eq!(
        document["failure"]["details"]["reason"],
        crate::cli_outcome::PANEL_WITHOUT_TERMINAL
    );
    assert!(text.contains("holds no terminal"), "{text}");

    // A child terminal and every terminal of a stacked Panel stay addressable by their own IDs.
    for terminal in [0xb3, 0xb4] {
        let row = terminal_select(&state, &Target::TerminalOrPanelId(hex(terminal))).unwrap();
        assert_eq!(row.panel_id, hex(0x82));
    }
}

/// Every read of the Areas model completes, validates against its published schema and renders as
/// text: every Area of Tabs counts toward its Workspace, and a Panel lists each content it stacks.
#[test]
fn every_read_of_the_areas_model_validates_and_renders() {
    use crate::cli::{output::render_text, present};
    let state = areas_snapshot();
    let source = json!({"kind": "workbench-snapshot", "sessionId": hex(0xaa), "revision": "9"});
    let id = |n: u8| Target::Id(hex(n));
    let workspace = || Some(id(0x01));
    let panel_get = include_str!("../../schemas/orchbee.panel.get.json");
    let tab_get = include_str!("../../schemas/orchbee.tab.get.json");
    let mut results = Vec::new();
    for (command, definition) in [
        (
            QueryCommand::WorkspaceList {
                project: None,
                worktrees: false,
            },
            include_str!("../../schemas/orchbee.workspace.list.json"),
        ),
        (
            QueryCommand::WorkspaceGet(id(0x01)),
            include_str!("../../schemas/orchbee.workspace.get.json"),
        ),
        (
            QueryCommand::TabList {
                workspace: workspace(),
            },
            include_str!("../../schemas/orchbee.tab.list.json"),
        ),
        (QueryCommand::TabGet(id(0x21)), tab_get),
        (QueryCommand::TabGet(id(0x31)), tab_get),
        (
            QueryCommand::PanelList {
                tab: None,
                workspace: workspace(),
            },
            include_str!("../../schemas/orchbee.panel.list.json"),
        ),
        (QueryCommand::PanelGet(id(0x81)), panel_get),
        (QueryCommand::PanelGet(id(0x82)), panel_get),
        (QueryCommand::PanelGet(id(0x83)), panel_get),
        (
            QueryCommand::TerminalList { filter: None },
            include_str!("../../schemas/orchbee.terminal.list.json"),
        ),
        (
            QueryCommand::ApiSnapshot,
            include_str!("../../schemas/orchbee.api.snapshot.json"),
        ),
    ] {
        let projection = project(&command, &state).expect("the read completes");
        let result = complete(&command, projection.result());
        let document = json!({"schema": schema_id(&command), "version": 1, "source": source,
            "result": result});
        let definition: Value = serde_json::from_str(definition).unwrap();
        if let Err(error) = jsonschema::validator_for(&definition)
            .unwrap()
            .validate(&document)
        {
            panic!("{command:?}: {error} at {}", error.instance_path());
        }
        // `api snapshot` answers its document in every format.
        if !matches!(command, QueryCommand::ApiSnapshot) {
            for locale in [Locale::EnUs, Locale::ZhCn] {
                render_text(|out| present::render(out, &projection, &command, locale))
                    .expect("text fits");
            }
        }
        results.push(result);
    }
    let [
        workspaces,
        workspace,
        _,
        _,
        _,
        panels,
        _,
        stacked,
        file,
        terminals,
        _,
    ] = results.as_slice()
    else {
        panic!("one result per read");
    };
    assert_eq!(workspaces["workspaces"][0]["tabCount"], 2);
    assert_eq!(workspaces["workspaces"][0]["panelCount"], 4);
    assert_eq!(
        workspace["workspace"]["tabs"]
            .as_array()
            .unwrap()
            .iter()
            .map(|tab| (tab["tabId"].clone(), tab["terminalContextId"].clone()))
            .collect::<Vec<_>>(),
        [
            (json!(hex(0x21)), json!(hex(0x01))),
            (json!(hex(0x31)), json!(hex(0x02)))
        ]
    );
    let listed: Vec<_> = panels["panels"]
        .as_array()
        .unwrap()
        .iter()
        .map(|row| row["panelId"].clone())
        .collect();
    assert_eq!(listed, [0x81, 0x82, 0x83, 0x84].map(|n| json!(hex(n))));
    let kinds = |panel: &Value| {
        panel["contents"]
            .as_array()
            .unwrap()
            .iter()
            .map(|content| content["kind"].clone())
            .collect::<Vec<_>>()
    };
    assert_eq!(
        kinds(&panels["panels"][1]),
        ["terminal", "terminal", "file"]
    );
    assert_eq!(kinds(&stacked["panel"]), ["terminal", "terminal", "file"]);
    // The legacy members describe the first terminal content, or none for a file-only Panel.
    assert_eq!(panels["panels"][1]["primaryPresentationId"], hex(0xa2));
    assert_eq!(
        stacked["panel"]["primaryPresentation"]["presentationId"],
        hex(0xa2)
    );
    assert_eq!(panels["panels"][2]["primaryPresentationId"], Value::Null);
    assert_eq!(panels["panels"][2]["presentationCount"], 0);
    assert_eq!(kinds(&file["panel"]), ["file"]);
    assert_eq!(file["panel"]["primaryPresentation"], Value::Null);
    assert_eq!(terminals["terminals"].as_array().unwrap().len(), 5);

    let command = QueryCommand::PanelGet(id(0x82));
    let projection = project(&command, &state).unwrap();
    let text = render_text(|out| present::render(out, &projection, &command, Locale::EnUs))
        .expect("text fits");
    let text = String::from_utf8(text).unwrap();
    assert!(text.contains("notes.md"), "{text}");
    assert!(text.contains(&hex(0xb4)), "{text}");
}

/// A new Tab of a Workspace opens in its origin's own Area of Tabs when the origin sits in that
/// Workspace, docked or floating, else in the Workspace's first Area.
#[test]
fn a_new_tab_opens_in_its_origin_area_of_tabs() {
    let state = areas_snapshot();
    let workspace = &state.navigation.workspaces[0];
    let area = |origin: Option<u8>| {
        let origin = origin.map(|n| Target::Id(hex(n)));
        match workspace_area_for(&state, workspace, origin.as_ref()) {
            crate::invocation::TabContext::Area(id) => id.as_str().to_owned(),
            crate::invocation::TabContext::Workspace(_) => panic!("an Area of Tabs"),
        }
    };
    assert_eq!(area(Some(0x84)), hex(0x02));
    assert_eq!(area(Some(0x82)), hex(0x01));
    assert_eq!(area(None), hex(0x01));
    assert_eq!(area(Some(0x99)), hex(0x01));
}

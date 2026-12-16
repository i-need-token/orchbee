//! The Areas model in every read: Panels holding terminals, one with a running child, Panels
//! holding files, and a Workspace with a floating Area of Tabs. A Panel stands for a terminal only
//! when it holds one; a child terminal is always named by its own ID.

use super::*;
use crate::{cli::OutputFormat, localization::Locale};

fn file(id: u8, label: &str) -> Value {
    json!({"kind": "file", "contentId": hex(id), "editor": "{}", "label": label,
        "machine": "local", "path": "/a/notes.md"})
}

fn holding_file(id: u8, content: Value) -> Value {
    json!({"kind": "panel", "panelId": hex(id), "content": content})
}

/// A Panel holding a terminal with running children.
fn with_children(id: u8, primary: u8, terminal: u8, children: &[(u8, u8)]) -> Value {
    json!({"kind": "panel", "panelId": hex(id),
        "primaryPresentation": presentation(primary, Some(terminal)),
        "childPresentations": children
            .iter()
            .map(|&(child, terminal)| presentation(child, Some(terminal)))
            .collect::<Vec<_>>()})
}

/// One Workspace whose docked Area of Tabs holds a Tab splitting a terminal's Panel beside one
/// whose terminal runs a child, a Tab holding another terminal and a Tab holding a file, and whose
/// floating Area of Tabs holds a file's Panel beside a terminal's.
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
            {"terminalContextId": hex(0x01), "groups": [], "tabs": [
                tab(0x21, "main", json!({
                    "kind": "split", "splitId": hex(0x22), "orientation": "horizontal",
                    "children": [
                        {"slotId": hex(0x23), "node": panel(0x81, 0xa1, &[], Some(0xb1))},
                        {"slotId": hex(0x24), "node": with_children(0x82, 0xa2, 0xb2, &[(0xa3, 0xb3)])},
                    ],
                })),
                tab(0x25, "second", panel(0x85, 0xa4, &[], Some(0xb4))),
                tab(0x26, "notes", holding_file(0x86, file(0xc1, "notes.md"))),
            ]},
            {"terminalContextId": hex(0x02), "groups": [], "tabs": [tab(0x31, "float", json!({
                "kind": "split", "splitId": hex(0x32), "orientation": "vertical",
                "children": [
                    {"slotId": hex(0x33), "node": holding_file(0x83, file(0xc2, "plan.md"))},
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
fn a_panel_names_a_terminal_only_when_it_holds_one() {
    let state = areas_snapshot();
    let handle = |id: u8| Target::Selector(crate::invocation::handles::panel(&hex(id)));
    for (panel, terminal) in [(0x81, 0xb1), (0x82, 0xb2), (0x84, 0xb5), (0x85, 0xb4)] {
        let row = terminal_select(&state, &handle(panel)).expect("one terminal");
        assert_eq!(row.terminal_id, hex(terminal));
        let row = terminal_select(&state, &Target::TerminalOrPanelId(hex(panel))).unwrap();
        assert_eq!(row.terminal_id, hex(terminal));
    }

    let failure = terminal_select(&state, &handle(0x83)).expect_err("a file holds no terminal");
    assert_eq!(failure.kind, FailureKind::NotFound);
    let (document, text) = failure_document(failure);
    assert_eq!(
        document["failure"]["details"]["reason"],
        crate::cli_outcome::PANEL_WITHOUT_TERMINAL
    );
    assert!(text.contains("holds no terminal"), "{text}");

    // A child terminal stays addressable by its own ID.
    let row = terminal_select(&state, &Target::TerminalOrPanelId(hex(0xb3))).unwrap();
    assert_eq!(row.panel_id, hex(0x82));
}

/// Every read of the Areas model completes, validates against its published schema and renders as
/// text: every Area of Tabs counts toward its Workspace, and a Panel shows the content it holds.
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
        parent,
        file,
        terminals,
        _,
    ] = results.as_slice()
    else {
        panic!("one result per read");
    };
    assert_eq!(workspaces["workspaces"][0]["tabCount"], 4);
    assert_eq!(workspaces["workspaces"][0]["panelCount"], 6);
    assert_eq!(
        workspace["workspace"]["tabs"]
            .as_array()
            .unwrap()
            .iter()
            .map(|tab| (tab["tabId"].clone(), tab["terminalContextId"].clone()))
            .collect::<Vec<_>>(),
        [
            (json!(hex(0x21)), json!(hex(0x01))),
            (json!(hex(0x25)), json!(hex(0x01))),
            (json!(hex(0x26)), json!(hex(0x01))),
            (json!(hex(0x31)), json!(hex(0x02)))
        ]
    );
    let listed: Vec<_> = panels["panels"]
        .as_array()
        .unwrap()
        .iter()
        .map(|row| row["panelId"].clone())
        .collect();
    assert_eq!(
        listed,
        [0x81, 0x82, 0x85, 0x86, 0x83, 0x84].map(|n| json!(hex(n)))
    );
    assert_eq!(panels["panels"][1]["content"]["kind"], "terminal");
    assert_eq!(parent["panel"]["content"]["kind"], "terminal");
    // The terminal members describe the Panel's terminal, or none for a Panel holding a file.
    assert_eq!(panels["panels"][1]["primaryPresentationId"], hex(0xa2));
    assert_eq!(
        parent["panel"]["primaryPresentation"]["presentationId"],
        hex(0xa2)
    );
    assert_eq!(panels["panels"][3]["content"]["kind"], "file");
    assert_eq!(panels["panels"][3]["primaryPresentationId"], Value::Null);
    assert_eq!(panels["panels"][3]["presentationCount"], 0);
    assert_eq!(file["panel"]["content"]["kind"], "file");
    assert_eq!(file["panel"]["primaryPresentation"], Value::Null);
    assert_eq!(terminals["terminals"].as_array().unwrap().len(), 5);

    let command = QueryCommand::PanelGet(id(0x83));
    let projection = project(&command, &state).unwrap();
    let text = render_text(|out| present::render(out, &projection, &command, Locale::EnUs))
        .expect("text fits");
    let text = String::from_utf8(text).unwrap();
    assert!(text.contains("plan.md"), "{text}");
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

/// `tab get` gives a page in its Tab's tree as the Panel documents do: by the address it shows
/// without the query and fragment, which may hold tokens, and with no profile or opener.
#[test]
fn a_tab_gives_its_page_without_the_query_profile_or_opener() {
    let page = json!({"kind": "panel", "panelId": hex(0x87), "content": {"kind": "web",
        "contentId": hex(0xc3), "machine": "local", "title": "Preview",
        "profile": {"kind": "named", "profileId": hex(0xc4)},
        "opener": {"kind": "terminal", "presentationId": hex(0xa1)},
        "url": "http://localhost:5173/app?token=secret#top"}});
    let document = json!({
        "kind": "workbench.snapshot", "protocolVersion": 1, "revision": "9", "sessionId": hex(0xaa),
        "navigation": {"projects": [], "directories": [], "workspaces": [{
            "workspaceId": hex(0x01), "terminalContextId": hex(0x01), "projectId": null,
            "primaryDirectoryId": null, "label": "Workspace"}],
            "browserProfiles": [{"profileId": hex(0xc4), "name": "Work"}]},
        "terminalContexts": [{"terminalContextId": hex(0x01), "groups": [], "tabs": [
            tab(0x21, "main", json!({
                "kind": "split", "splitId": hex(0x22), "orientation": "horizontal",
                "children": [
                    {"slotId": hex(0x23), "node": panel(0x81, 0xa1, &[], Some(0xb1))},
                    {"slotId": hex(0x24), "node": page},
                ],
            })),
        ]}],
    });
    let state = parse_snapshot(&serde_json::to_vec(&document).expect("fixture encodes"))
        .expect("fixture snapshot validates");
    let command = QueryCommand::TabGet(Target::Id(hex(0x21)));
    let projection = project(&command, &state).expect("the read completes");
    let result = complete(&command, projection.result());
    let source = json!({"kind": "workbench-snapshot", "sessionId": hex(0xaa), "revision": "9"});
    let document = json!({"schema": schema_id(&command), "version": 1, "source": source,
        "result": result});
    let definition: Value =
        serde_json::from_str(include_str!("../../schemas/orchbee.tab.get.json")).unwrap();
    if let Err(error) = jsonschema::validator_for(&definition)
        .unwrap()
        .validate(&document)
    {
        panic!("{error} at {}: {document:#}", error.instance_path());
    }
    let content = &document["result"]["tab"]["root"]["children"][1]["node"]["content"];
    assert_eq!(content["url"], "http://localhost:5173/app");
    let text = document.to_string();
    for hidden in ["secret", "#top", "profile", "opener"] {
        assert!(!text.contains(hidden), "{hidden}: {document:#}");
    }
}

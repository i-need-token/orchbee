//! The `workspace layout` document is a public machine contract built from a snapshot and a
//! window's report. Every form it takes follows its embedded schema: no window, a window's view,
//! a view with a floating File Bar, and a window that cannot report one. The text names every
//! Panel the document names, and marks what a window shows only with that window's view. Neither
//! gives a page's query or fragment, which may hold tokens.
use super::{document, ready_client, shared::Shared, window};
use crate::{cli::results, cli_text::CliText, invocation::handles, localization::Locale};
use orchbee_workbench_protocol::{
    ClientViewControlStatus, ClientViewOutcome, ClientViewRecord, Snapshot, WorkbenchResponse,
    parse_snapshot,
};
use serde_json::{Value, json};
use std::collections::BTreeMap;

fn hex(n: u8) -> String {
    format!("{n:032x}")
}

const WORKER: &str = "6f7263686265652d6c6f63616c2d7631";

fn presentation(id: u8, terminal: Option<u8>) -> Value {
    json!({"customLabel": null, "presentationId": hex(id), "label": format!("shell {id}"),
        "binding": terminal.map(|terminal| json!({"terminalId": hex(terminal), "workerId": WORKER}))})
}

fn terminal(panel: u8, primary: Value, children: Vec<Value>) -> Value {
    json!({"kind": "panel", "panelId": hex(panel), "primaryPresentation": primary,
        "childPresentations": children})
}

fn file(panel: u8, content: u8) -> Value {
    json!({"kind": "panel", "panelId": hex(panel), "content": {"kind": "file",
        "contentId": hex(content), "editor": "{}", "label": "notes.md", "machine": "local",
        "path": "/a/notes.md"}})
}

fn page(panel: u8, content: u8) -> Value {
    json!({"kind": "panel", "panelId": hex(panel), "content": {"kind": "web",
        "contentId": hex(content), "machine": "local", "profile": {"kind": "default"},
        "title": "Preview", "url": "http://localhost:5173/?token=secret#top"}})
}

fn split(id: u8, orientation: &str, first: Value, second: Value) -> Value {
    json!({"kind": "split", "splitId": hex(id), "orientation": orientation, "children": [
        {"slotId": hex(id + 1), "node": first}, {"slotId": hex(id + 2), "node": second}]})
}

fn tab(id: u8, label: &str, root: Value) -> Value {
    json!({"tabId": hex(id), "label": label, "pinned": false, "groupId": null, "root": root})
}

fn tabs(context: u8) -> Value {
    json!({"kind": "tabs", "terminalContextId": hex(context)})
}

/// The Workspace the corpus window view reads: two docked Areas of Tabs split down beside the
/// File Bar, and a floating Area of Tabs. A pinned Tab splits a terminal running a child beside an
/// ended one, a grouped Tab holds a file, and a terminal on another machine sits above a page. A
/// second Workspace keeps the implicit layout.
fn snapshot() -> Snapshot {
    let mut docked = split(
        0x60,
        "horizontal",
        split(0x64, "vertical", tabs(0x04), tabs(0x08)),
        json!({"kind": "file-bar", "areaId": hex(0x0d)}),
    );
    docked["ratio"] = json!(0.3);
    let mut pinned = tab(
        0x05,
        "main",
        split(
            0x68,
            "horizontal",
            terminal(
                0x06,
                presentation(0x21, Some(0x71)),
                vec![presentation(0x22, Some(0x72))],
            ),
            terminal(0x0e, presentation(0x23, None), Vec::new()),
        ),
    );
    pinned["pinned"] = json!(true);
    let mut grouped = tab(0x10, "notes", file(0x11, 0x12));
    grouped["groupId"] = json!(hex(0x14));
    let mut remote = presentation(0x24, Some(0x74));
    remote["machine"] = json!(hex(0x77));
    let document = json!({
        "kind": "workbench.snapshot",
        "protocolVersion": 1,
        "revision": "12",
        "sessionId": hex(0x02),
        "navigation": {"projects": [], "directories": [], "workspaces": [
            {"workspaceId": hex(0x40), "terminalContextId": hex(0x04), "projectId": null,
                "primaryDirectoryId": null, "label": "Workspace",
                "layout": {"floating": [tabs(0x0b)], "root": docked}},
            {"workspaceId": hex(0x41), "terminalContextId": hex(0x50), "projectId": null,
                "primaryDirectoryId": null, "label": "Other"},
        ]},
        "terminalContexts": [
            {"terminalContextId": hex(0x04),
                "groups": [{"groupId": hex(0x14), "label": "build", "color": "blue"}],
                "tabs": [
                    pinned,
                    grouped,
                ]},
            {"terminalContextId": hex(0x08), "groups": [], "tabs": [
                tab(0x09, "logs", split(0x6c, "vertical", terminal(0x13, remote, Vec::new()),
                    page(0x15, 0x16)))]},
            {"terminalContextId": hex(0x0b), "groups": [], "tabs": [
                tab(0x0c, "float", terminal(0x0f, presentation(0x31, Some(0x75)), Vec::new()))]},
            {"terminalContextId": hex(0x50), "groups": [], "tabs": [
                tab(0x51, "other", terminal(0x52, presentation(0x53, Some(0x76)), Vec::new()))]},
        ],
    });
    parse_snapshot(&serde_json::to_vec(&document).expect("fixture encodes"))
        .expect("fixture snapshot validates")
}

fn sample(corpus: &str, name: &str) -> Value {
    let corpus: Value = serde_json::from_str(corpus).unwrap();
    corpus["valid"]
        .as_array()
        .unwrap()
        .iter()
        .find(|entry| entry["name"] == name)
        .unwrap()["document"]
        .clone()
}

/// The view the workspace-view corpus sample `name` reads, as the Server relays it.
fn view(name: &str) -> Value {
    let corpus = include_str!(
        "../../../../../schemas/workbench/v1/workbench-client-view-workspace-view-conformance-v1.json"
    );
    let WorkbenchResponse::ClientView(result) =
        serde_json::from_value(sample(corpus, name)).unwrap()
    else {
        panic!("result");
    };
    let ClientViewOutcome::Operation { operation } = result.outcome else {
        panic!("operation");
    };
    let ClientViewControlStatus::WorkspaceViewRead { workspace, .. } = operation.status else {
        panic!("read");
    };
    serde_json::to_value(*workspace).unwrap()
}

fn record() -> ClientViewRecord {
    let corpus = include_str!(
        "../../../../../schemas/workbench/v1/workbench-client-view-conformance-v1.json"
    );
    let WorkbenchResponse::ClientView(result) =
        serde_json::from_value(sample(corpus, "found")).unwrap()
    else {
        panic!("result");
    };
    let ClientViewOutcome::Found { client } = result.outcome else {
        panic!("client");
    };
    *client
}

fn panel_ids(value: &Value, ids: &mut Vec<String>) {
    match value {
        Value::Object(map) => {
            if map.get("kind").and_then(Value::as_str) == Some("panel") {
                ids.push(map["panelId"].as_str().unwrap().to_owned());
            }
            map.values().for_each(|value| panel_ids(value, ids));
        }
        Value::Array(items) => items.iter().for_each(|value| panel_ids(value, ids)),
        _ => {}
    }
}

#[test]
fn every_layout_document_follows_its_schema_and_its_text_names_every_panel() {
    let schema: Value =
        serde_json::from_str(include_str!("../schemas/orchbee.workspace.layout.json")).unwrap();
    let validator = jsonschema::draft202012::new(&schema).unwrap();
    let snapshot = snapshot();
    let rows = results::terminal_rows(&snapshot);
    let caller = rows.iter().find(|row| row.presentation_id == hex(0x22));
    assert!(caller.is_some(), "the child terminal calls");
    let record = record();
    for workspace in &snapshot.navigation.workspaces {
        let viewed = workspace.workspace_id.as_str() == hex(0x40);
        let shared = Shared {
            snapshot: &snapshot,
            workspace,
            agents: &[],
            caller: caller.filter(|_| viewed),
        }
        .document(|| BTreeMap::from([(hex(0x77), "build box".to_owned())]));
        let windows = [
            None,
            Some(view("workspace-view-read")),
            Some(view("workspace-view-read-with-a-floating-file-bar")),
            Some(view("workspace-view-read-with-a-peek")),
            Some(json!({"kind": "unsupported"})),
        ];
        for view in windows {
            let shows = view.as_ref().is_some_and(|view| view["shown"] == true) && viewed;
            let peek = view
                .as_ref()
                .and_then(|view| view["peek"]["contentId"].as_str())
                .map(handles::content);
            let window = view.map(|view| window::answer(&record, view));
            let document = document(
                &snapshot,
                shared.clone(),
                vec![ready_client(&record, workspace)],
                window,
            );
            if let Err(error) = validator.validate(&document) {
                panic!("{error}: {document:#}");
            }
            assert!(!document.to_string().contains("secret"), "{document:#}");
            let mut panels = Vec::new();
            panel_ids(&document["result"]["shared"], &mut panels);
            assert!(!panels.is_empty());
            for locale in [Locale::EnUs, Locale::ZhCn] {
                let text = CliText::new(locale).cli_workspace_layout(&document);
                for panel in &panels {
                    assert!(text.contains(&handles::panel(panel)), "{panel} in {text}");
                }
                assert_eq!(text.contains('▸'), shows, "{text}");
                assert!(
                    !shows || peek.as_ref().is_none_or(|peek| text.contains(peek)),
                    "{text}"
                );
                assert!(!viewed || text.contains("localhost:5173"), "{text}");
                assert!(!text.contains("secret"), "{text}");
            }
        }
    }
}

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

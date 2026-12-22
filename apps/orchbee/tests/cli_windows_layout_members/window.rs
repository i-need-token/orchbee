//! A Desktop window gives no cells and takes exact targets alone, so the CLI names those from the
//! shared trees and from how the window shows the Workspace.
use super::{
    headless::{leaf, outcome, split_snapshot},
    *,
};
use orchbee_client_server_protocol::{ClientMessage, read_client_message};
use std::sync::mpsc::{Sender, channel};

/// The Session every window here shows: one Workspace whose first Area holds Tab 5, Panels 6 and 8,
/// and whose second Area, to its right, holds Tab 11, Panels 12 and 14.
fn scene() -> Snapshot {
    let mut scene = json!(split_snapshot());
    let split = |split: u64, ratio: f64, first: Value, second: Value| {
        json!({"kind":"split","splitId":id(split),"orientation":"horizontal","ratio":ratio,
            "children":[{"slotId":id(split+1),"node":first},{"slotId":id(split+2),"node":second}]})
    };
    let tabs = |context: u64| json!({"kind":"tabs","terminalContextId":id(context)});
    scene["navigation"]["workspaces"][0]["layout"] = json!({"root":split(80, 0.8,
        split(83, 0.5, tabs(4), tabs(10)),
        json!({"kind":"file-bar","areaId":id(86)}))});
    let contexts = scene["terminalContexts"].as_array_mut().unwrap();
    contexts.push(json!({"terminalContextId":id(10),"groups":[],"tabs":[
        {"tabId":id(11),"label":"Two","pinned":false,"groupId":null,
            "root":split(60, 0.5, leaf(12, "Third"), leaf(14, "Fourth"))}]}));
    for panel in [0, 1] {
        let slot = &mut contexts[0]["tabs"][0]["root"]["children"][panel]["node"];
        slot["primaryPresentation"]["binding"] = json!({
            "terminalId":id([206, 208][panel]),"workerId":"6f7263686265652d6c6f63616c2d7631"});
    }
    serde_json::from_value(scene).unwrap()
}

/// Stands in for a Desktop window and its Session. Like the real one, the window takes a focus and
/// a ratio, says how it shows the Workspace, and refuses every other control.
struct Window {
    scene: Snapshot,
    /// The Area, Tab and Panel with the window's focus.
    focus: [u64; 3],
    /// Why it does not say how it shows the Workspace, where it does not.
    silent: Option<&'static str>,
    /// Takes every effect asked of the window or the Session.
    asked: Sender<Value>,
}

fn panel_count(node: &PanelNode) -> usize {
    match node {
        PanelNode::Panel(_) => 1,
        PanelNode::Split { children, .. } => {
            children.iter().map(|side| panel_count(&side.node)).sum()
        }
    }
}

impl Window {
    fn view(&self) -> Value {
        let [context, tab, panel] = self.focus.map(id);
        let shown = (self.scene.terminal_contexts.iter())
            .flat_map(|context| &context.tabs)
            .find(|shown| shown.tab_id.as_str() == tab)
            .unwrap();
        json!({"workbenchRevision":self.scene.revision,"phase":"ready","selection":{
            "terminalContextId":context,"tabId":tab,"panelId":panel,"zoomed":false,
            "panelCount":panel_count(&shown.root)}})
    }

    fn record(&self) -> Value {
        json!({"clientId":id(7),"heartbeat":"1","viewRevision":self.scene.revision,
            "availability":"current","clientKind":"desktop","view":self.view()})
    }

    /// Both Areas are shown; the one without the window's focus keeps its own.
    fn workspace(&self) -> Value {
        let areas = [[4, 5, 6], [10, 11, 14]].map(|kept| {
            let [context, tab, panel] = if kept[0] == self.focus[0] {
                self.focus
            } else {
                kept
            };
            json!({"terminalContextId":id(context),"shownTabId":id(tab),"visibility":"visible",
                "maximized":false,"focusedPanelId":id(panel),"maximizedPanelId":null,
                "terminals":[]})
        });
        json!({"workspaceId":id(4),"workbenchRevision":self.scene.revision,"shown":true,
            "window":null,"focus":{"kind":"area","terminalContextId":id(self.focus[0])},
            "areas":areas,
            "fileBar":{"visibility":"visible","view":"explorer","followsPresentationId":null},
            "peek":{"state":"none"}})
    }

    fn control(&mut self, intent: &ClientViewIntent) -> Value {
        match intent {
            ClientViewIntent::WorkspaceView { .. } if self.silent.is_none() => {
                json!({"kind":"workspace-view-read","workspace":self.workspace(),
                    "view":self.view()})
            }
            ClientViewIntent::WorkspaceView { .. } => {
                json!({"kind":"rejected","reason":self.silent})
            }
            ClientViewIntent::Panel {
                terminal_context_id,
                tab_id,
                panel_id,
            } => {
                self.asked.send(json!(intent)).unwrap();
                self.focus = [
                    terminal_context_id.as_str(),
                    tab_id.as_str(),
                    panel_id.as_str(),
                ]
                .map(|id| u64::from_str_radix(id, 16).unwrap());
                json!({"kind":"applied","view":self.view()})
            }
            ClientViewIntent::SetSplitRatio {
                terminal_context_id,
                tab_id,
                ratio,
                expected_split: Some(split),
                ..
            } => {
                self.asked.send(json!(intent)).unwrap();
                self.scene.revision = WorkbenchRevision::new(13);
                json!({"kind":"layout-adjusted","view":self.view(),"adjustment":{
                    "terminalContextId":terminal_context_id,"tabId":tab_id,
                    "workbenchRevision":"13","selected":true,"change":{"kind":"split","split":{
                        "splitId":split.split_id,"firstSlotId":split.first_slot_id,
                        "secondSlotId":split.second_slot_id,"previousRatio":0.3,"ratio":ratio}}}})
            }
            _ => json!({"kind":"rejected","reason":"unsupported"}),
        }
    }

    /// Answers one request; false once the CLI has none left.
    fn answer(&mut self, stream: &mut LocalStream) -> bool {
        let Ok(request) = read_workbench_request(stream) else {
            return false;
        };
        match request {
            WorkbenchRequest::SnapshotRead(request) => write_workbench_response(
                stream,
                &WorkbenchResponse::Snapshot(WorkbenchSnapshotResult {
                    protocol_version: ProtocolVersion,
                    request_id: request.request_id,
                    outcome: WorkbenchSnapshotOutcome::Available {
                        snapshot: self.scene.clone(),
                    },
                }),
            )
            .unwrap(),
            WorkbenchRequest::ClientView(request) => {
                let answer = match &request.action {
                    ClientViewAction::List {} => json!({"kind":"listed","clients":[self.record()]}),
                    ClientViewAction::Get { .. } => json!({"kind":"found","client":self.record()}),
                    ClientViewAction::Submit { command } => {
                        let status = self.control(&command.intent);
                        json!({"kind":"operation","operation":{"command":command,"status":status}})
                    }
                    other => panic!("every control settles at once: {other:?}"),
                };
                view_reply(stream, &request, answer);
            }
            WorkbenchRequest::ConfiguredCommand(request) => write_workbench_response(
                stream,
                &WorkbenchResponse::ConfiguredCommand(ConfiguredCommandResult {
                    protocol_version: ProtocolVersion,
                    request_id: request.request_id,
                    session_id: request.session_id,
                    outcome: ConfiguredCommandOutcome::Catalog {
                        revision: WorkbenchRevision::new(1),
                        entries: vec![ConfiguredCommandDescriptor {
                            id: "cmd_profile_0".into(),
                            action: ConfiguredCommandKind::Shell,
                            bindings: vec![],
                            description: None,
                            display: None,
                            width: None,
                            height: None,
                        }],
                    },
                }),
            )
            .unwrap(),
            WorkbenchRequest::Command(command) => {
                self.asked.send(json!(command.action)).unwrap();
                let moved = self.relocate(&command.action);
                outcome(stream, &command, moved);
            }
            other => panic!("no other request: {other:?}"),
        }
        true
    }

    /// Moves Panel 8 beside Panel 14.
    fn relocate(&mut self, action: &WorkbenchAction) -> WorkbenchCommandOutcome {
        assert!(matches!(action, WorkbenchAction::PanelRelocate { .. }));
        self.scene.revision = WorkbenchRevision::new(13);
        let contexts = &mut self.scene.terminal_contexts;
        contexts[0].tabs[0].root = serde_json::from_value(leaf(6, "First")).unwrap();
        contexts[1].tabs[0].root = serde_json::from_value(json!({
            "kind":"split","splitId":id(60),"orientation":"horizontal","ratio":0.5,"children":[
                {"slotId":id(61),"node":leaf(12, "Third")},
                {"slotId":id(62),"node":{"kind":"split","splitId":id(70),
                    "orientation":"horizontal","ratio":0.5,"children":[
                        {"slotId":id(71),"node":leaf(14, "Fourth")},
                        {"slotId":id(72),"node":leaf(8, "Second")}]}}]}))
        .unwrap();
        serde_json::from_value(json!({"kind":"panel-relocated","revision":"13",
            "terminalContextId":id(4),"tabId":id(5),"panelId":id(8),"targetTabId":id(11),
            "splitId":id(70),"firstSlotId":id(71),"secondSlotId":id(72),
            "transfer":{"targetTerminalContextId":id(10),"closedSourceTab":false}}))
        .unwrap()
    }
}

/// Stands for the file of a layout with one terminal among a command's arguments.
const LAYOUT: &str = "<layout>";

fn layout_file(fixture: &Fixture) -> String {
    let file = fixture.0.join("layout.json");
    std::fs::write(
        &file,
        r#"{"type":"panel","primary":{"name":"New","start":true}}"#,
    )
    .unwrap();
    file.to_str().unwrap().to_owned()
}

/// Runs one command in the Session of a window that has Panel 6 focused: its exit code, what it
/// printed, and the effects it asked for.
fn run(silent: Option<&'static str>, args: &[&str]) -> (Option<i32>, Value, Vec<Value>) {
    let fixture = Fixture::new();
    let listener = LocalListener::bind(fixture.rendezvous().client_socket_path()).unwrap();
    let (asked, effects) = channel();
    let mut window = Window {
        scene: scene(),
        focus: [4, 5, 6],
        silent,
        asked,
    };
    let handler = peer(
        &fixture,
        listener,
        move |mut stream| {
            while window.answer(&mut stream) {}
        },
    );
    let layout = layout_file(&fixture);
    let mut words = args.to_vec();
    words.push("--format=json");
    for word in &mut words {
        if *word == LAYOUT {
            *word = &layout;
        }
    }
    let output = fixture.run(&words);
    handler.join().unwrap();
    let document = serde_json::from_slice(&output.stdout).unwrap();
    (output.status.code(), document, effects.iter().collect())
}

fn focused(context: u64, tab: u64, panel: u64) -> Value {
    json!({"kind":"panel","terminalContextId":id(context),"tabId":id(tab),"panelId":id(panel)})
}

/// A move and a resize reach the window as the Panel and the ratio they name. Past its Area's edge a
/// move lands on the Panel focused beside it, which only the window's view of the Workspace names.
#[test]
fn a_direction_reaches_a_window_as_an_exact_target() {
    let ratio = json!({"kind":"set-split-ratio","terminalContextId":id(4),"tabId":id(5),"path":[],
        "ratio":0.35,"expectedSplit":{"splitId":id(50),"firstSlotId":id(51),"secondSlotId":id(52)}});
    for (verb, source, direction, silent, expected) in [
        ("focus", "@panel:0x6", "right", None, Ok(focused(4, 5, 8))),
        (
            "focus",
            "@panel:0x8",
            "right",
            None,
            Ok(focused(10, 11, 14)),
        ),
        (
            "focus",
            "@panel:0x8",
            "right",
            Some("unsupported"),
            Err("no-neighbor"),
        ),
        ("focus", "@panel:0x6", "left", None, Err("no-neighbor")),
        ("resize", "@panel:0x6", "right", None, Ok(ratio)),
        ("resize", "@panel:0x6", "up", None, Err("no-split")),
    ] {
        let args = ["panel", verb, source, "--direction", direction];
        let (code, document, effects) = run(silent, &args);
        assert_eq!(code, Some(0), "{args:?}: {document}");
        validate(
            &document,
            include_str!("../../src/cli/schemas/orchbee.client.control.json"),
        );
        match expected {
            Ok(intent) => assert_eq!(effects, [intent], "{args:?}: {document}"),
            Err(reason) => {
                assert!(effects.is_empty(), "{args:?}: {effects:?}");
                assert_eq!(
                    document["result"]["observation"],
                    json!({"kind":"unchanged","reason":reason})
                );
            }
        }
    }
}

/// The Panel a move lands beside is the one the window has focused in the target Tab.
#[test]
fn a_move_follows_the_focus_of_a_window_that_gives_no_layout() {
    let (code, document, effects) = run(None, &MOVE);
    validate(
        &document,
        include_str!("../../src/cli/schemas/orchbee.panel.move.json"),
    );
    assert_eq!(code, Some(0), "{document}");
    assert_eq!(document["result"]["outcome"], "completed", "{document}");
    assert_eq!(document["result"]["sourceLayout"], Value::Null);
    assert_eq!(effects[0]["destination"]["targetPanelId"], id(14));
    assert_eq!(effects[1..], [focused(10, 11, 8)]);
}
const MOVE: [&str; 7] = [
    "panel",
    "move",
    "@panel:0x8",
    "--into-tab",
    "@tab:0xb",
    "--direction",
    "right",
];

/// A read the window refuses stops the command, which passes on the window's own reason: how it
/// shows the Workspace, which it may put off, and its member of a terminal, which it never gives.
#[test]
fn a_command_names_why_the_window_refused_its_read() {
    let control = include_str!("../../src/cli/schemas/orchbee.cli.failure.client-control.json");
    let moved = include_str!("../../src/cli/schemas/orchbee.cli.failure.panel-move.json");
    let applied = include_str!("../../src/cli/schemas/orchbee.cli.failure.layout-apply.json");
    let busy = Some("modal-open");
    let focus = ["panel", "focus", "@panel:0x8", "--direction", "right"];
    let client = id(7);
    let apply = [
        "layout",
        "apply",
        "--file",
        LAYOUT,
        "--tab",
        "@tab:0x5",
        "--confirm",
        "--client",
        &client,
    ];
    for (args, silent, schema) in [
        (&focus[..], busy, control),
        (&["panel", "current"], busy, control),
        (&MOVE, busy, moved),
        (&apply, busy, applied),
        (&["command", "invoke", "cmd_profile_0"], None, control),
    ] {
        let (code, document, effects) = run(silent, args);
        assert_eq!(code, Some(3), "{args:?}: {document}");
        assert!(effects.is_empty(), "{args:?}: {effects:?}");
        let retained = &document["result"]["failure"];
        let failure = if retained.is_null() {
            document.clone()
        } else {
            json!({"schema":retained["schema"],"version":retained["version"],
                "failure":{"kind":retained["kind"],"details":retained["details"]}})
        };
        validate(&failure, schema);
        assert_eq!(
            failure["failure"]["details"]["clientReason"],
            silent.unwrap_or("unsupported"),
            "{args:?}: {document}"
        );
    }
}

/// A Tab that replaces another starts in the directory of the Panel the window has focused there,
/// not of the first one.
#[test]
fn a_replaced_tab_passes_on_the_directory_of_the_panel_the_window_has_focused() {
    let fixture = Fixture::new();
    let listener = LocalListener::bind(fixture.rendezvous().client_socket_path()).unwrap();
    let mut window = Window {
        scene: scene(),
        focus: [4, 5, 8],
        silent: None,
        asked: channel().0,
    };
    let handler = peer(&fixture, listener, move |mut stream| {
        // The snapshot, the listed window, its current record and how it shows the Workspace.
        for _ in 0..4 {
            assert!(window.answer(&mut stream));
        }
        let ClientMessage::TerminalViewer(request) = read_client_message(&mut stream).unwrap()
        else {
            panic!("the focused Panel's terminal")
        };
        assert_eq!(json!(request.action())["terminalId"], id(208));
    });
    let _ = fixture.run(&[
        "layout",
        "apply",
        "--file",
        &layout_file(&fixture),
        "--tab",
        "@tab:0x5",
        "--confirm",
        "--client",
        &id(7),
        "--format=json",
    ]);
    handler.join().unwrap();
}

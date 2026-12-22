//! Real Windows CLI phase-order and retained-effect witnesses over named pipes.
#![cfg(windows)]

use crate::peer_support;
use orchbee_local_ipc::{LocalListener, LocalStream};
use orchbee_workbench_protocol::*;
use peer_support::{Fixture, peer, validate};
use serde_json::{Value, json};
use std::io::Read;

fn id(n: u64) -> String {
    format!("{n:032x}")
}
fn panel(n: u64) -> Value {
    json!({"kind":"panel","panelId":id(n),"primaryPresentation":{"customLabel":null,
        "presentationId":id(n+100),"label":format!("panel {n}"),"binding":null},"childPresentations":[]})
}
fn snapshot() -> Snapshot {
    serde_json::from_value(json!({"protocolVersion":1,"sessionId":id(2),"revision":"12",
        "navigation":{"projects":[], "directories":[], "workspaces":[{"workspaceId":id(4),"terminalContextId":id(4),"projectId":null,"primaryDirectoryId":null,"label":"Workspace"}]},
        "terminalContexts":[{"terminalContextId":id(4),"groups":[],"tabs":[
            {"tabId":id(5),"label":"one","pinned":false,"groupId":null,"root":{
                "kind":"split","splitId":id(50),"orientation":"horizontal","children":[
                    {"slotId":id(51),"node":panel(6)}, {"slotId":id(52),"node":panel(8)}]}},
            {"tabId":id(9),"label":"two","pinned":false,"groupId":null,"root":panel(10)}]}]}))
    .unwrap()
}
fn client(revision: &str, selected: u64) -> Value {
    json!({"clientId":id(7),"heartbeat":"1","viewRevision":if revision=="12" {"2"} else {"3"},
        "view":{"workbenchRevision":revision,"phase":"ready","selection":{
            "terminalContextId":id(4),"tabId":id(5),"panelId":id(selected),"zoomed":false,"panelCount":2}},
        "availability":"current"})
}
fn read_view(stream: &mut LocalStream) -> WorkbenchClientViewRequest {
    let WorkbenchRequest::ClientView(request) = read_workbench_request(stream).unwrap() else {
        panic!("Client view request");
    };
    request
}
fn view_reply(stream: &mut LocalStream, request: &WorkbenchClientViewRequest, outcome: Value) {
    let result = WorkbenchClientViewResult {
        protocol_version: ProtocolVersion,
        request_id: request.request_id.clone(),
        session_id: request.session_id.clone(),
        outcome: serde_json::from_value(outcome).unwrap(),
    };
    write_workbench_response(stream, &WorkbenchResponse::ClientView(result)).unwrap();
}
fn setup(stream: &mut LocalStream) {
    let WorkbenchRequest::SnapshotRead(request) = read_workbench_request(stream).unwrap() else {
        panic!("snapshot first");
    };
    write_workbench_response(
        stream,
        &WorkbenchResponse::Snapshot(WorkbenchSnapshotResult {
            protocol_version: ProtocolVersion,
            request_id: request.request_id,
            outcome: WorkbenchSnapshotOutcome::Available {
                snapshot: snapshot(),
            },
        }),
    )
    .unwrap();
    let request = read_view(stream);
    assert!(matches!(request.action, ClientViewAction::List {}));
    view_reply(
        stream,
        &request,
        json!({"kind":"listed","clients":[client("12",8)]}),
    );
}
fn eof(stream: &mut LocalStream) {
    assert_eq!(
        stream.read(&mut [0]).unwrap(),
        0,
        "no retry, compensation, or later phase"
    );
}

#[derive(Clone, Copy, Debug)]
enum Cut {
    Complete,
    CanonicalLost,
    Refused,
    ObservationLost,
    SelectionChanged,
    FocusLost,
    FocusRejected,
    WaitLost,
    WaitTimedOut,
}

fn workflow(stream: &mut LocalStream, cut: Cut) {
    setup(stream);
    exchange_and_focus(stream, cut);
}
fn exchange_and_focus(stream: &mut LocalStream, cut: Cut) {
    let WorkbenchRequest::Command(command) = read_workbench_request(stream).unwrap() else {
        panic!("swap second");
    };
    assert_eq!(command.expected_revision, WorkbenchRevision::new(12));
    assert_eq!(
        json!(command.action),
        json!({"kind":"panel.swap","terminalContextId":id(4),"tabId":id(5),"panelId":id(6),"targetPanelId":id(8)})
    );
    if matches!(cut, Cut::CanonicalLost) {
        return;
    }
    let outcome = if matches!(cut, Cut::Refused) {
        json!({"kind":"rejected","revision":"14","reason":"revision-mismatch"})
    } else {
        json!({"kind":"panel-swapped","revision":"13","terminalContextId":id(4),"tabId":id(5),"panelId":id(6),"targetPanelId":id(8)})
    };
    write_workbench_response(
        stream,
        &WorkbenchResponse::Command(WorkbenchCommandResult {
            protocol_version: ProtocolVersion,
            request_id: command.request_id,
            outcome: serde_json::from_value(outcome).unwrap(),
        }),
    )
    .unwrap();
    if matches!(cut, Cut::Refused) {
        eof(stream);
        return;
    }
    let request = read_view(stream);
    assert!(matches!(request.action, ClientViewAction::Get { .. }));
    if matches!(cut, Cut::ObservationLost) {
        return;
    }
    view_reply(
        stream,
        &request,
        json!({"kind":"found","client":client("13", if matches!(cut,Cut::SelectionChanged) {6} else {8})}),
    );
    if matches!(cut, Cut::SelectionChanged) {
        eof(stream);
        return;
    }
    let request = read_view(stream);
    let ClientViewAction::Submit { command } = &request.action else {
        panic!("one focus");
    };
    assert_eq!(
        command.minimum_workbench_revision,
        WorkbenchRevision::new(13)
    );
    assert_eq!(json!(command.expected_view_revision), "3");
    assert_eq!(
        json!(command.intent),
        json!({"kind":"panel","terminalContextId":id(4),"tabId":id(5),"panelId":id(6)})
    );
    if matches!(cut, Cut::FocusLost) {
        return;
    }
    let status = match cut {
        Cut::FocusRejected => json!({"kind":"rejected","reason":"stale-view"}),
        Cut::WaitLost | Cut::WaitTimedOut => json!({"kind":"queued"}),
        _ => json!({"kind":"applied","view":client("13",6)["view"]}),
    };
    view_reply(
        stream,
        &request,
        json!({"kind":"operation","operation":{"command":command,"status":status}}),
    );
    if matches!(cut, Cut::WaitLost | Cut::WaitTimedOut) {
        let next = read_view(stream);
        assert!(matches!(next.action, ClientViewAction::Read { .. }));
        if matches!(cut, Cut::WaitTimedOut) {
            std::thread::sleep(std::time::Duration::from_millis(1800));
            eof(stream);
        }
        return;
    }
    eof(stream);
}

#[test]
fn every_exchange_fault_retains_prior_effects_and_never_replays() {
    for cut in [
        Cut::Complete,
        Cut::CanonicalLost,
        Cut::Refused,
        Cut::ObservationLost,
        Cut::SelectionChanged,
        Cut::FocusLost,
        Cut::FocusRejected,
        Cut::WaitLost,
        Cut::WaitTimedOut,
    ] {
        let fixture = Fixture::new();
        let rendezvous = fixture.rendezvous();
        let listener = LocalListener::bind(rendezvous.client_socket_path()).unwrap();
        let handler = peer(&fixture, listener, move |mut stream| {
            workflow(&mut stream, cut)
        });
        let output = fixture.run(&[
            "panel",
            "swap",
            "@panel:0x6",
            "--with",
            "@panel:0x8",
            "--client",
            &id(7),
            if matches!(cut, Cut::WaitTimedOut) {
                "--timeout=1500"
            } else {
                "--timeout=30000"
            },
            "--format=json",
        ]);
        assert!(
            handler.join().is_ok(),
            "{cut:?}: {}",
            String::from_utf8_lossy(&output.stdout)
        );
        let document: Value = serde_json::from_slice(&output.stdout).unwrap();
        validate(
            &document,
            include_str!("../src/cli/schemas/orchbee.panel.swap.json"),
        );
        assert!(
            output.stderr.is_empty(),
            "{cut:?}: {}",
            String::from_utf8_lossy(&output.stderr)
        );
        let (status, outcome, canonical) = match cut {
            Cut::Complete => (0, "swapped", "committed"),
            Cut::CanonicalLost => (8, "unknown", "unknown"),
            Cut::Refused => (3, "not-swapped", "refused"),
            Cut::ObservationLost | Cut::WaitLost => (5, "incomplete", "committed"),
            Cut::SelectionChanged | Cut::FocusRejected => (3, "incomplete", "committed"),
            Cut::FocusLost => (8, "incomplete", "committed"),
            Cut::WaitTimedOut => (7, "incomplete", "committed"),
        };
        assert_eq!(output.status.code(), Some(status), "{cut:?}: {document}");
        assert_eq!(document["result"]["outcome"], outcome, "{cut:?}");
        assert_eq!(
            document["result"]["canonical"]["kind"], canonical,
            "{cut:?}"
        );
        if canonical == "committed" {
            assert_eq!(document["result"]["canonical"]["revision"], "13");
        }
        if matches!(cut, Cut::WaitLost) {
            assert_eq!(
                document["result"]["focus"]["observation"]["result"]["kind"],
                "queued"
            );
            assert_eq!(document["result"]["focus"]["wait"], "transport-lost");
        }
    }
}

#[test]
fn same_panel_and_cross_tab_are_effect_free_receipts() {
    for (target, reason) in [("@panel:0x6", "same-panel"), ("@panel:0xa", "cross-tab")] {
        let fixture = Fixture::new();
        let rendezvous = fixture.rendezvous();
        let listener = LocalListener::bind(rendezvous.client_socket_path()).unwrap();
        let handler = peer(&fixture, listener, |mut stream| {
            setup(&mut stream);
            eof(&mut stream);
        });
        let output = fixture.run(&[
            "panel",
            "swap",
            "@panel:0x6",
            "--with",
            target,
            "--client",
            &id(7),
            "--format=json",
        ]);
        assert!(
            handler.join().is_ok(),
            "{}",
            String::from_utf8_lossy(&output.stdout)
        );
        assert!(output.status.success());
        let document: Value = serde_json::from_slice(&output.stdout).unwrap();
        validate(
            &document,
            include_str!("../src/cli/schemas/orchbee.panel.swap.json"),
        );
        assert_eq!(document["result"]["reason"], reason);
        assert_eq!(
            document["result"]["canonical"],
            json!({"kind":"unchanged","revision":"12"})
        );
        assert!(document["result"]["requestId"].is_null());
        assert!(document["result"]["focus"].is_null());
    }
}

/// The neighbor comes from the Tab's shared split tree, so the only requests to the Client are the
/// ones that keep the focus with the Panel.
#[test]
fn a_direction_names_the_neighbor_without_asking_the_client_for_its_layout() {
    for direction in ["right", "left"] {
        let fixture = Fixture::new();
        let rendezvous = fixture.rendezvous();
        let listener = LocalListener::bind(rendezvous.client_socket_path()).unwrap();
        let handler = peer(&fixture, listener, move |mut stream| {
            setup(&mut stream);
            if direction == "right" {
                exchange_and_focus(&mut stream, Cut::Complete);
            } else {
                eof(&mut stream);
            }
        });
        let output = fixture.run(&[
            "panel",
            "swap",
            "@panel:0x6",
            "--direction",
            direction,
            "--client",
            &id(7),
            "--format=json",
        ]);
        assert!(
            handler.join().is_ok(),
            "{direction}: {}",
            String::from_utf8_lossy(&output.stdout)
        );
        let document: Value = serde_json::from_slice(&output.stdout).unwrap();
        validate(
            &document,
            include_str!("../src/cli/schemas/orchbee.panel.swap.json"),
        );
        assert!(output.status.success(), "{direction}: {document}");
        let result = &document["result"];
        if direction == "right" {
            assert_eq!(result["canonical"]["kind"], "committed", "{document}");
            assert_eq!(result["reason"], Value::Null, "{document}");
        } else {
            assert_eq!(
                result["canonical"],
                json!({"kind":"unchanged","revision":"12"})
            );
            assert_eq!(result["reason"], "no-neighbor", "{document}");
            assert_eq!(result["requestId"], Value::Null, "{document}");
            assert_eq!(result["focus"], Value::Null, "{document}");
        }
    }
}

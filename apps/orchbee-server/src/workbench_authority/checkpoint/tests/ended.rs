use super::*;
use orchbee_workbench_protocol::{
    PresentationBinding, PresentationTerminalEnd, TerminalId, WorkbenchDirectoryPath,
};

/// A terminal that had ended stays ended across every later restart: the restore holds its
/// Presentation unbound with how it ended, its folder and its output, each save keeps that, and
/// only a shell reopened in its place lets it go.
#[test]
fn an_ended_terminal_stays_held_across_restarts_until_reopened() {
    let mut running = restore(&checkpoint()).unwrap();
    let targets = running.restoration_targets(&worker(400)).unwrap();
    let ended = PresentationBinding {
        worker_id: worker(400),
        terminal_id: TerminalId::parse(&identity(900)).unwrap(),
    };
    running
        .prepare_restored_terminal(&targets[0], ended.clone(), None)
        .unwrap()
        .commit();
    let end = PresentationTerminalEnd::Exited { code: 3 };
    let folder = WorkbenchDirectoryPath::parse("E:/ended").unwrap();
    let saved = running
        .checkpoint_with_terminal_facts(
            &worker(400),
            &[(ended.clone(), folder.clone())],
            None,
            Some(&[(ended.clone(), 7)]),
            &[],
            &TerminalFacts {
                ends: vec![(ended, end)],
                ..TerminalFacts::default()
            },
        )
        .unwrap();

    let mut restarted = restore(&saved).unwrap();
    let held = restarted.restoration_targets(&worker(400)).unwrap();
    assert_eq!(held[0].presentation_id(), targets[0].presentation_id());
    assert_eq!(held[0].restored_end(), Some(end));
    assert_eq!(held[0].working_directory(), Some(&folder));
    assert_eq!(held[0].restored_output(), Some(7));
    assert!(
        held[1..]
            .iter()
            .all(|target| target.restored_end().is_none())
    );
    restarted.hold_ended_terminal(&held[0], end, None).unwrap();
    let document: Value = serde_json::to_value(restarted.snapshot()).unwrap();
    assert_eq!(
        launch_failure(&document, &identity(11)),
        Some(json!({
            "directory": "E:/ended",
            "end": {"code": 3, "kind": "exited"},
            "executable": null,
            "reason": "ended-before-restart",
        }))
    );

    // A save of the held Presentation keeps how it ended and its output, which its directory row
    // no longer names.
    let resaved = restarted
        .checkpoint_with_terminal_output(&worker(400), &[], None, Some(&[]))
        .unwrap();
    let stored: Value = serde_json::from_slice(&resaved).unwrap();
    assert_eq!(
        stored["endedTerminals"],
        json!([{
            "end": {"code": 3, "kind": "exited"},
            "output": "0000000000000007",
            "presentationId": identity(11),
        }])
    );
    assert_eq!(
        stored["terminalDirectories"],
        json!([{"path": "E:/ended", "presentationId": identity(11)}])
    );
    let again = restore(&resaved).unwrap();
    let held = again.restoration_targets(&worker(400)).unwrap();
    assert_eq!(held[0].restored_end(), Some(end));
    assert_eq!(held[0].restored_output(), Some(7));

    // Reopening it binds a new shell, and the end leaves with that binding.
    let reopened = PresentationBinding {
        worker_id: worker(400),
        terminal_id: TerminalId::parse(&identity(901)).unwrap(),
    };
    restarted
        .prepare_restored_terminal(&held[0], reopened, None)
        .unwrap()
        .commit();
    let stored: Value =
        serde_json::from_slice(&restarted.checkpoint(&worker(400)).unwrap()).unwrap();
    assert!(stored.get("endedTerminals").is_none());
}

/// The launch failure of the Presentation `presentation` names in a serialized snapshot.
fn launch_failure(value: &Value, presentation: &str) -> Option<Value> {
    match value {
        Value::Object(members) => {
            if members.get("presentationId").and_then(Value::as_str) == Some(presentation) {
                return members.get("launchFailure").cloned();
            }
            members
                .values()
                .find_map(|member| launch_failure(member, presentation))
        }
        Value::Array(items) => items
            .iter()
            .find_map(|item| launch_failure(item, presentation)),
        _ => None,
    }
}

#[test]
fn checkpoint_requires_strict_program_rows() {
    let row = |presentation: u128| json!({"launch": {"args": [], "exec": "C:/Windows/System32/cmd.exe"}, "presentationId": identity(presentation)});
    assert!(restore(&changed(|v| v["terminalPrograms"] = json!([row(11)]))).is_ok());
    for rows in [
        json!([row(11), row(11)]),
        json!([row(999)]),
        json!([{"launch": {"args": [], "exec": "cmd.exe"}, "presentationId": identity(11)}]),
        json!([{"command": "make", "presentationId": identity(11)}]),
    ] {
        let bad = changed(|v| v["terminalPrograms"] = rows.clone());
        assert!(restore(&bad).is_err(), "{rows}");
    }
}

#[test]
fn checkpoint_requires_strict_ended_rows() {
    let row = |presentation: u128| json!({"end": {"kind": "unknown"}, "presentationId": identity(presentation)});
    assert!(restore(&changed(|v| v["endedTerminals"] = json!([row(11)]))).is_ok());
    for fault in 0..5 {
        let bad = changed(|v| {
            v["endedTerminals"] = json!([row(11)]);
            match fault {
                0 => v["endedTerminals"] = json!([row(11), row(11)]),
                1 => v["endedTerminals"] = json!([row(999)]),
                2 => v["endedTerminals"][0]["end"] = json!({"code": 1, "kind": "unknown"}),
                3 => v["endedTerminals"][0]["end"] = json!({"kind": "crashed"}),
                _ => {
                    v["terminalDirectories"] = json!([{"output": "0000000000000007", "path": "E:/ended", "presentationId": identity(11)}]);
                    v["endedTerminals"][0]["output"] = json!("0000000000000008");
                }
            }
        });
        assert!(restore(&bad).is_err(), "fault {fault}");
    }
}

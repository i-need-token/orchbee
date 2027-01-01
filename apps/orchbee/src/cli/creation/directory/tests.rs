use super::*;
use orchbee_terminal_protocol::{
    AttachmentId, TerminalId, TerminalProcess, TerminalProcessConsole,
};

#[test]
fn root_directory_never_guesses_a_child_or_relative_path() {
    let row = |pid, value: &str| TerminalProcess {
        pid,
        parent_pid: None,
        creation_time: 1,
        console: TerminalProcessConsole::Attached,
        image: None,
        command_line: None,
        current_directory: Some(value.to_owned()),
    };
    // Absolute directories in this platform's own spelling.
    let (child, root) = if cfg!(windows) {
        (r"C:\child", r"C:\项目 with spaces")
    } else {
        ("/child", "/项目 with spaces")
    };
    let mut info = TerminalProcessInfo {
        attachment_id: AttachmentId::from_bytes([1; 16]).unwrap(),
        terminal_id: TerminalId::from_bytes([2; 16]).unwrap(),
        root_pid: 20,
        processes: vec![row(30, child), row(20, root)],
        launch_kind: None,
        resume_evidence: Default::default(),
    };
    assert_eq!(root_directory(&info).unwrap().as_str(), root);
    for value in ["relative", r"C:relative", "", "bad\0path"] {
        info.processes[1].current_directory = Some(value.to_owned());
        assert!(root_directory(&info).is_none(), "{value:?}");
    }
    info.processes.pop();
    assert!(root_directory(&info).is_none());
}

/// A folder names a place on one machine only: a new terminal follows its Panel's main terminal
/// only where it runs on that terminal's machine, named or taken from its level of the Panel.
#[test]
fn a_new_terminal_follows_only_a_folder_on_its_own_machine() {
    let id = |number: u64| format!("{number:032x}");
    let presentation = |presentation: u64, runs_on: Option<&str>| {
        let mut value = serde_json::json!({"customLabel":null,"presentationId":id(presentation),
            "label":"shell","binding":null});
        if let Some(runs_on) = runs_on {
            value["machine"] = serde_json::json!(runs_on);
        }
        value
    };
    // A Workspace on a saved machine: a Tab there whose Panel's main terminal runs here, and a Tab
    // here whose Panel's main terminal runs on the machine beside a child terminal here.
    let snapshot: Snapshot = serde_json::from_value(serde_json::json!({
        "protocolVersion":1,"sessionId":id(2),"revision":"1",
        "navigation":{"projects":[],"directories":[{"directoryId":id(3),"workerId":id(4),
            "path":"/work","machine":id(50)}],"workspaces":[{"workspaceId":id(5),
            "terminalContextId":id(5),"projectId":null,"primaryDirectoryId":id(3),"label":"work"}]},
        "terminalContexts":[{"terminalContextId":id(5),"groups":[],"tabs":[
            {"tabId":id(10),"label":"shell","pinned":false,"groupId":null,"root":{"kind":"panel",
                "panelId":id(11),"childPresentations":[],
                "primaryPresentation":presentation(12, Some("local"))}},
            {"tabId":id(20),"label":"shell","pinned":false,"groupId":null,"machine":"local",
                "root":{"kind":"panel","panelId":id(21),
                "childPresentations":[presentation(23, Some("local"))],
                "primaryPresentation":presentation(22, None)}},
        ]}]
    }))
    .unwrap();
    let here = WorkbenchPlacement::Local;
    let (main, child) = (
        orchbee_workbench_protocol::TerminalPresentationId::parse(&id(22)).unwrap(),
        orchbee_workbench_protocol::TerminalPresentationId::parse(&id(23)).unwrap(),
    );
    for (panel, parent, named, follows_folder) in [
        (11, Parent::Tab, None, false),
        (11, Parent::Workspace, None, false),
        (11, Parent::MainTerminal, None, true),
        (11, Parent::Tab, Some(&here), true),
        (21, Parent::Tab, None, false),
        (21, Parent::Workspace, None, true),
        (21, Parent::MainTerminal, Some(&here), false),
        (21, Parent::Presentation(&child), None, false),
        (21, Parent::Presentation(&main), None, true),
    ] {
        let panel_target = Target::Id(id(panel));
        let new_terminal = machine(&snapshot, &panel_target, parent, named);
        assert_eq!(
            follows(&snapshot, &panel_target, &new_terminal),
            follows_folder,
            "{panel} {parent:?} {named:?}"
        );
    }
}

/// The command's current folder means nothing on another machine: there `--cwd current` and a path
/// from that folder are refused with what to give instead. A `terminal.new_cwd` of a path is the Session's computer's, so on
/// another machine it follows as an omitted `--cwd` does, as does one of `current` where the
/// command does not run. The machine the command runs on keeps every other policy.
#[test]
fn another_machine_takes_no_folder_of_the_command() {
    use CreationDirectory::{Current, Default, Explicit, Follow, Home, Workspace};
    let local = WorkbenchPlacement::Local;
    let elsewhere = WorkbenchPlacement::parse(&format!("{:032x}", 50)).unwrap();
    let from = |here: &WorkbenchPlacement, machine: &WorkbenchPlacement, configured| Place {
        machine: machine.clone(),
        here: here.clone(),
        folder: None,
        source: None,
        earlier: None,
        command: "tab create",
        configured,
    };
    let place = |machine: &WorkbenchPlacement, configured| from(&local, machine, configured);
    for directory in [Default, Follow, Home, Current, Workspace, Explicit] {
        for configured in [false, true] {
            let policy = place(&local, configured).policy(directory);
            assert_eq!(policy.ok(), Some(directory));
        }
    }
    // A command in a terminal on the machine.
    for (machine, directory, configured, policy) in [
        (&elsewhere, Current, false, Some(Current)),
        (&elsewhere, Explicit, true, Some(Follow)),
        (&local, Current, false, None),
        (&local, Current, true, Some(Follow)),
        (&local, Explicit, true, Some(Explicit)),
    ] {
        assert_eq!(
            from(&elsewhere, machine, configured).policy(directory).ok(),
            policy,
            "{machine:?} {directory:?} {configured}"
        );
    }
    for (directory, configured, policy) in [
        (Default, false, Some(Default)),
        (Follow, true, Some(Follow)),
        (Home, false, Some(Home)),
        (Home, true, Some(Home)),
        (Workspace, true, Some(Workspace)),
        (Explicit, false, Some(Explicit)),
        (Explicit, true, Some(Follow)),
        (Current, true, Some(Follow)),
        (Current, false, None),
    ] {
        assert_eq!(
            place(&elsewhere, configured).policy(directory).ok(),
            policy,
            "{directory:?} {configured}"
        );
    }
    for (folder, given) in [(None, "current"), (Some("../shop"), "../shop")] {
        let mut place = place(&elsewhere, false);
        place.folder = folder;
        let refusal = place.policy(Current).unwrap_err();
        assert_eq!(refusal.kind, FailureKind::InvalidUsage);
        assert!(
            matches!(
                refusal.usage.as_deref(),
                Some(UsageReason::InvalidValue {
                    context: UsageContext::Path("tab create"),
                    option: "--cwd",
                    value,
                    expected: ExpectedValue::MachineDirectoryPath,
                }) if value == given
            ),
            "{given}"
        );
    }
}

use super::*;

/// The local filesystem root: Terminal Host directories and the automatic label use host path
/// rules.
const ROOT: &str = if cfg!(windows) { "C:/" } else { "/" };

#[test]
fn an_absent_root_cwd_can_fall_back_but_a_missing_root_or_bad_path_cannot() {
    use orchbee_terminal_protocol::{
        AttachmentId, TerminalId, TerminalProcess, TerminalProcessConsole, TerminalProcessInfo,
    };
    let mut sample = TerminalProcessInfo {
        attachment_id: AttachmentId::parse("00000000000000000000000000000001").unwrap(),
        terminal_id: TerminalId::parse("00000000000000000000000000000002").unwrap(),
        root_pid: 10,
        processes: vec![],
        launch_kind: None,
        resume_evidence: Default::default(),
    };
    assert_eq!(
        root_directory(&sample).unwrap_err().kind,
        FailureKind::ServiceUnavailable
    );
    sample.processes.push(TerminalProcess {
        pid: 10,
        parent_pid: None,
        creation_time: 1,
        console: TerminalProcessConsole::Attached,
        image: None,
        command_line: None,
        current_directory: None,
    });
    assert!(root_directory(&sample).unwrap().is_none());
    sample.processes[0].current_directory = Some("relative".to_owned());
    assert_eq!(
        root_directory(&sample).unwrap_err().kind,
        FailureKind::ProtocolInvalid
    );
    let live = format!("{ROOT}live");
    sample.processes[0].current_directory = Some(live.clone());
    assert_eq!(root_directory(&sample).unwrap().unwrap().as_str(), live);
}
#[test]
fn automatic_label_is_unicode_bounded_and_roots_are_localized() {
    let path = WorkbenchDirectoryPath::parse(&format!("{ROOT}{}", "猫".repeat(600))).unwrap();
    assert_eq!(
        automatic_label(
            &path,
            &orchbee_workbench_client::test_support::machine_agents::fixture(),
            Locale::EnUs
        )
        .as_str()
        .chars()
        .count(),
        512
    );
    assert_eq!(
        automatic_label(
            &WorkbenchDirectoryPath::parse(ROOT).unwrap(),
            &orchbee_workbench_client::test_support::machine_agents::fixture(),
            Locale::EnUs
        )
        .as_str(),
        "Workspace (2)"
    );
    assert_eq!(
        automatic_label(
            &WorkbenchDirectoryPath::parse(ROOT).unwrap(),
            &orchbee_workbench_client::test_support::machine_agents::fixture(),
            Locale::ZhCn
        )
        .as_str(),
        "工作区"
    );
}

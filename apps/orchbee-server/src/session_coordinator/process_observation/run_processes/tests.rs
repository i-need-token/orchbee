use super::RunProcesses;
use orchbee_agent_records::RunAnchor;
use orchbee_terminal_protocol::{
    AttachmentId, TerminalId, TerminalProcess, TerminalProcessConsole, TerminalProcessInfo,
};

/// The process `pid`, started by the one before it with `line`, in `folder`.
fn row(pid: u32, image: &str, line: &str, folder: &str) -> TerminalProcess {
    TerminalProcess {
        pid,
        parent_pid: pid.checked_sub(1),
        creation_time: u64::from(pid),
        console: TerminalProcessConsole::Attached,
        image: Some(image.to_owned()),
        command_line: Some(line.to_owned()),
        current_directory: Some(folder.to_owned()),
    }
}

/// The folder of the process 2, which the shell 1 started in the same terminal.
fn folder(rows: &[TerminalProcess]) -> Option<String> {
    let sample = TerminalProcessInfo {
        attachment_id: AttachmentId::from_bytes([1; 16]).unwrap(),
        terminal_id: TerminalId::from_bytes([2; 16]).unwrap(),
        root_pid: 1,
        processes: rows.to_vec(),
        launch_kind: None,
        resume_evidence: Default::default(),
    };
    RunProcesses::of(RunAnchor { pid: 2, created: 2 }, &sample)?.directory
}

/// The regression: a program in Python starts through the launcher in its environment and that of
/// the interpreter there, and both go to the temporary folder while they wait.
#[test]
fn the_folder_of_a_run_is_that_of_the_agent_its_launchers_started() {
    const HERMES: &str = r"C:\tools\hermes-agent\venv\Scripts\hermes.exe";
    const LAUNCHER: &str = r"C:\tools\hermes-agent\venv\Scripts\python.exe";
    const PYTHON: &str = r"C:\python\python.exe";
    let (work, temporary) = (r"C:\work\", r"C:\Temp\");
    let gateway = "-m hermes_cli.main --profile default gateway run --quiet --idle-exit";
    let rows = [
        row(1, r"C:\Windows\System32\cmd.exe", "cmd.exe", r"C:\Users\"),
        row(2, HERMES, &format!("\"{HERMES}\""), temporary),
        row(
            3,
            LAUNCHER,
            &format!("\"{LAUNCHER}\" \"{HERMES}\""),
            temporary,
        ),
        row(4, PYTHON, &format!("\"{PYTHON}\"  \"{HERMES}\""), work),
        // What it leaves in the background beside itself.
        row(5, LAUNCHER, &format!("{LAUNCHER} {gateway}"), temporary),
        row(6, PYTHON, &format!("{PYTHON} {gateway}"), temporary),
    ];
    assert_eq!(folder(&rows).as_deref(), Some(work));
    assert_eq!(folder(&rows[..2]).as_deref(), Some(temporary));
}

use super::{WaitShell, completed};
use orchbee_terminal_protocol::{
    TerminalCommandObservation, TerminalLaunchKind, TerminalObservedCommand,
    decode_terminal_text_frame,
};
use std::num::NonZeroU64;

#[test]
fn only_the_exact_completed_invocation_can_finish_a_wait() {
    let mut frame = decode_terminal_text_frame(include_bytes!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../schemas/terminal/v1/fixtures/terminal-frame.bin"
    )))
    .unwrap();
    let id = "11".repeat(16);
    assert!(completed(&frame, &id).is_none());
    let mut command = TerminalObservedCommand {
        id: [0x11; 16],
        completed: false,
        exit_code: 0,
        start_row: 0,
        start_column: 0,
        end_row: 0,
        end_column: 0,
        generation: NonZeroU64::new(1).unwrap(),
        output_epoch: NonZeroU64::new(1).unwrap(),
        started_at: None,
    };
    frame.command_observation = Some(TerminalCommandObservation {
        output_epoch: NonZeroU64::new(1).unwrap(),
        ready: false,
        command: Some(command),
    });
    assert!(completed(&frame, &id).is_none());
    command.completed = true;
    command.exit_code = 1;
    frame.command_observation.as_mut().unwrap().command = Some(command);
    assert!(completed(&frame, &"22".repeat(16)).is_none());
    assert_eq!(completed(&frame, &id).unwrap().exit_code, 1);
}

// A `--wait` line takes the form of the shell its terminal runs, on whichever system the CLI runs.
#[test]
fn a_wait_line_follows_the_shell_its_terminal_runs() {
    for kind in [
        TerminalLaunchKind::ManagedZsh,
        TerminalLaunchKind::ManagedBash,
    ] {
        let posix = WaitShell::for_launch(Some(kind)).unwrap();
        assert!(posix.line("id", "ls").starts_with(": orchbee-run:id; "));
        assert_eq!(posix.status_kind(), "shell-exit-status");
    }
    // fish would keep text it cannot read yet in its editor and wait for the rest.
    let fish = WaitShell::for_launch(Some(TerminalLaunchKind::ManagedFish)).unwrap();
    assert_eq!(
        fish.line("id", r"printf 'a\n'"),
        r": orchbee-run:id; eval 'printf \'a\\n\''"
    );
    assert_eq!(fish.status_kind(), "shell-exit-status");
    let powershell = WaitShell::for_launch(Some(TerminalLaunchKind::ManagedPowershell)).unwrap();
    assert!(
        powershell
            .line("id", "ls")
            .starts_with("<#orchbee-run:id#> ")
    );
    assert_eq!(powershell.status_kind(), "powershell-success");
    for kind in [TerminalLaunchKind::Cmd, TerminalLaunchKind::Other] {
        assert!(WaitShell::for_launch(Some(kind)).is_none());
    }
}

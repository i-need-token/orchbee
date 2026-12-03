use super::*;
use crate::invocation::parse_request;

fn parsed(args: &[&str]) -> Result<Request, ParseFailure> {
    parse_request(args.iter().copied().map(Into::into))
}

// Test builds run remote nodes, so `--machine` places what a command creates and forwards nothing:
// another computer's Session is never joined, and a remote stop never reaches the hub.
#[test]
fn where_nodes_run_the_prefix_places_a_creation_and_forwards_nothing() {
    for args in [
        [
            "--machine",
            "work",
            "workspace",
            "create",
            "--cwd",
            r"~\remote",
        ]
        .as_slice(),
        ["workspace", "create", "--machine=work", "--format=json"].as_slice(),
    ] {
        let Ok(Request::WorkspaceCreation { command, .. }) = parsed(args) else {
            panic!("{args:?} creates a Workspace");
        };
        assert_eq!(command.machine.as_deref(), Some("work"), "{args:?}");
    }
    for args in [
        ["--machine=work", "workspace", "list"].as_slice(),
        ["--machine=work", "server", "stop", "--confirm"].as_slice(),
        [
            "--machine=work",
            "workspace",
            "set-machine",
            "@workspace:0x22",
            "--to=local",
        ]
        .as_slice(),
        [
            "--machine=work",
            "terminal",
            "send",
            "@terminal:0x22",
            "--file=x",
        ]
        .as_slice(),
        ["--machine", "work"].as_slice(),
    ] {
        let failure = parsed(args).unwrap_err();
        assert!(
            matches!(
                failure.usage,
                Some(UsageReason::UnexpectedOption {
                    option: "--machine",
                    ..
                })
            ),
            "{args:?}: {:?}",
            failure.usage
        );
    }
    // `local` names this computer, and help needs no machine.
    assert!(parsed(&["--machine=local", "workspace", "list"]).is_ok());
    assert!(matches!(
        parsed(&["--machine=no-such-host", "workspace", "--help"]).unwrap(),
        Request::Help(_)
    ));
    assert!(matches!(
        parsed(&["--machine=work", "--machine=x", "workspace", "create"])
            .unwrap_err()
            .usage,
        Some(UsageReason::DuplicateOption { .. })
    ));
}

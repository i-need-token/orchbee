//! A home-path operand's grammar refuses before the home is resolved; owned local fixtures, no
//! SSH configuration changes.
#![cfg(windows)]
use crate::peer_support as support;
use serde_json::Value;
use support::{Fixture, validate};

#[test]
fn home_path_worktree_grammar_precedes_execution_context_resolution() {
    for (arguments, expected) in [
        (
            vec![
                "worktree",
                "open",
                "--path",
                r"~\remote",
                "--branch",
                "main",
                "--format=json",
            ],
            "Options '--path' and '--branch' cannot be combined.",
        ),
        (
            vec![
                "worktree",
                "create",
                "--cwd",
                r"~\remote",
                "--timeout",
                "0",
                "--format=json",
            ],
            "--timeout",
        ),
    ] {
        let fixture = Fixture::new();
        let output = fixture.run_with_env(
            &arguments,
            None,
            None,
            &[("USERPROFILE", std::ffi::OsStr::new("private-invalid-home"))],
        );
        assert_eq!(output.status.code(), Some(2));
        let document: Value = serde_json::from_slice(&output.stdout).unwrap();
        validate(
            &document,
            include_str!("../src/cli/schemas/orchbee.cli.failure.json"),
        );
        assert_eq!(document["failure"]["kind"], "invalid-usage");
        let diagnostic = String::from_utf8(output.stderr).unwrap();
        assert!(diagnostic.contains(expected), "{arguments:?}: {diagnostic}");
        assert!(!diagnostic.contains("private-invalid-home"));
        assert!(!fixture.0.join("appdata").exists());
        assert!(!fixture.0.join("runtime").exists());
    }
}

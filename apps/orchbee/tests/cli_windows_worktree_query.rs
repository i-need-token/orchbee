//! Source-query grammar and offline discoverability never activate a Session.
#![cfg(windows)]
use std::process::{Output, Stdio};

fn run(words: &[&str], locale: &str) -> Output {
    crate::staged_client::command()
        .args(words)
        .env("ORCHBEE_RUNTIME_BASE", "invalid-relative-runtime")
        .env("LC_ALL", locale)
        .stdin(Stdio::null())
        .output()
        .expect("CLI process")
}

#[test]
fn user_paths_parse_before_cohort_access_and_invalid_home_is_redacted() {
    for locale in ["en_US.UTF-8", "zh_CN.UTF-8"] {
        for path in [".", "../new checkout", "~/new checkout"] {
            for mut words in [
                vec!["worktree", "list", "--cwd", path],
                vec!["worktree", "create", "--cwd", path, "--path", path],
                vec!["worktree", "open", "--cwd", path, "--path", path],
            ] {
                let activates = words[1] != "list";
                words.push("--format=json");
                let output = crate::staged_client::isolated()
                    .args(&words)
                    .env(
                        "USERPROFILE",
                        crate::staged_client::profile().join("nonexistent-caller-home"),
                    )
                    .env("ORCHBEE_RUNTIME_BASE", "invalid-relative-runtime")
                    .env("LC_ALL", locale)
                    .stdin(Stdio::null())
                    .output()
                    .unwrap();
                let document: serde_json::Value = serde_json::from_slice(&output.stdout).unwrap();
                // A creating command's start reports the cohort in the `server start` vocabulary.
                if !activates {
                    assert_eq!(
                        document["failure"]["kind"], "check-failed",
                        "{words:?}: {document}"
                    );
                }
                assert_eq!(
                    document["failure"]["details"]["stage"], "cohort",
                    "{words:?}: {document}"
                );
            }
        }
        for (verb, option) in [("list", "--cwd"), ("create", "--path"), ("open", "--path")] {
            let output = crate::staged_client::isolated()
                .args(["worktree", verb, option, "~", "--format=json"])
                .env("USERPROFILE", "private-invalid-home-value")
                .env("HOME", "C:/must-not-fall-back")
                .env("ORCHBEE_RUNTIME_BASE", "invalid-relative-runtime")
                .env("LC_ALL", locale)
                .stdin(Stdio::null())
                .output()
                .unwrap();
            // The home the data root sits in is checked before any operand would expand it.
            assert_eq!(output.status.code(), Some(1));
            let document: serde_json::Value = serde_json::from_slice(&output.stdout).unwrap();
            assert_eq!(document["failure"]["kind"], "check-failed");
            assert_eq!(document["failure"]["details"]["field"], "USERPROFILE");
            let text = format!(
                "{}{}",
                String::from_utf8(output.stdout).unwrap(),
                String::from_utf8(output.stderr).unwrap()
            );
            assert!(text.contains("USERPROFILE"));
            assert!(!text.contains("private-invalid-home-value"));
            assert!(!text.contains("must-not-fall-back"));
        }
    }
}

#[test]
fn conflicting_sources_fail_before_runtime_and_help_describes_both_contracts() {
    for locale in ["en_US.UTF-8", "zh_CN.UTF-8"] {
        for tail in [
            vec!["--workspace=w", "--cwd=C:/repo"],
            vec!["--project=p", "--cwd=C:/repo"],
            vec!["--project=p", "--trust-repository"],
            vec!["--cwd=C:relative"],
            vec!["--detach"],
        ] {
            let words = [vec!["worktree", "list", "--format=json"], tail].concat();
            let output = run(&words, locale);
            assert_eq!(output.status.code(), Some(2), "{words:?}");
            let document: serde_json::Value = serde_json::from_slice(&output.stdout).unwrap();
            assert_eq!(document["failure"]["kind"], "invalid-usage");
            assert!(document.get("source").is_none());
        }
        let output = run(&["help", "worktree", "list"], locale);
        assert!(output.status.success());
        assert!(output.stderr.is_empty());
        let text = String::from_utf8(output.stdout).unwrap();
        for token in [
            "--workspace",
            "--cwd",
            "--trust-repository",
            "--directory",
            "orchbee.worktree.query",
            "orchbee.worktree.list",
        ] {
            assert!(text.contains(token), "{token}");
        }
    }
}

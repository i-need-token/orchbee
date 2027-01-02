use super::*;
use crate::invocation::{Request, WorktreeStartCommand, parse_request};
use orchbee_workbench_protocol::*;
use serde_json::{Value, json};
use std::ffi::OsString;

fn id(value: u8) -> String {
    format!("{value:032x}")
}
fn command(words: &[&str]) -> WorktreeCommand {
    let Request::Worktree { command, .. } =
        parse_request(words.iter().map(OsString::from)).unwrap()
    else {
        panic!("worktree command")
    };
    command
        .into_resolved(
            OutputFormat::Text,
            orchbee_local_runtime::UserPathGrammar::Windows,
            |_| panic!("absolute test operand"),
            || panic!("absolute test operand"),
            |_| panic!("no repository operand"),
        )
        .unwrap()
}
fn start(words: &[&str]) -> Box<WorktreeStartCommand> {
    let WorktreeCommand::Start(command) = command(words) else {
        panic!("start")
    };
    command
}
fn snapshot() -> Snapshot {
    parse_snapshot(&serde_json::to_vec(&json!({"kind":"workbench.snapshot","protocolVersion":1,"sessionId":id(1),"revision":"2",
        "navigation":{ "projects":[{"projectId":id(3), "label":"project"}], "directories":[], "workspaces":[{"workspaceId":id(2),"terminalContextId":id(2),"projectId":null,"primaryDirectoryId":null,"label":"Workspace"},{"workspaceId":id(4), "label":"work", "primaryDirectoryId":null, "terminalContextId":id(5), "projectId":id(3)}]},
        "terminalContexts":[{"terminalContextId":id(2),"groups":[],"tabs":[]},{"terminalContextId":id(5),"groups":[],"tabs":[{
            "tabId":id(6),"label":"shell","groupId":null,"pinned":false,"root":{"kind":"panel","panelId":id(7),
                "primaryPresentation":{"customLabel":null,"presentationId":id(8),"label":"shell","binding":{"terminalId":id(9),"workerId":id(10)}},"childPresentations":[]}}]}]})).unwrap()).unwrap()
}

#[test]
fn grammar_rejects_destructive_or_conflicting_intents_before_runtime_access() {
    for words in [
        vec!["worktree", "remove", "--workspace=work"],
        vec!["worktree", "remove", "--confirm"],
        vec!["worktree", "remove", "--path=C:/trees/old"],
        vec![
            "worktree",
            "remove",
            "--workspace=work",
            "--path=C:/trees/old",
            "--confirm",
        ],
        vec!["worktree", "create", "--confirm"],
        vec!["worktree", "create", "--workspace=work", "--cwd=C:/repo"],
        vec!["worktree", "open"],
        vec!["worktree", "open", "--path=C:/repo", "--branch=main"],
        vec!["worktree", "open", "--branch=main", "--base=HEAD"],
        vec!["worktree", "create", "--branch=-bad"],
        vec!["worktree", "create", "--branch=bad\nref"],
        vec!["worktree", "create", "--force"],
        vec!["worktree", "create", "--focus", "--no-focus"],
        vec!["worktree", "create", "--focus", "--detach"],
        vec![
            "worktree",
            "remove",
            "--workspace=w",
            "--confirm",
            "--focus",
        ],
        vec![
            "worktree",
            "remove",
            "--workspace=w",
            "--confirm",
            "--client=00000000000000000000000000000001",
        ],
        vec!["project", "list", "--trust-repository"],
        vec!["worktree", "create", "extra"],
    ] {
        assert!(
            parse_request(words.iter().map(OsString::from)).is_err(),
            "{words:?}"
        );
    }
    let create = start(&[
        "worktree",
        "create",
        "--branch=feature/中文",
        "--base=HEAD~2",
        "--path=C:/trees/new",
        "--request-id=00000000000000000000000000000001",
        "--detach",
        "--timeout=7",
    ]);
    assert!(create.detach);
    assert_eq!(create.timeout_ms, 7);
    assert_eq!(create.operation_id.unwrap().as_str(), id(1));
}

/// The Project and intent of a create whose source its own options name.
fn sourced(
    command: &WorktreeStartCommand,
    snapshot: &Snapshot,
) -> (Option<WorkbenchProjectId>, WorktreeIntent) {
    let (project, source) = crate::cli::worktree_source::resolve(
        &command.project,
        &command.workspace,
        &command.cwd,
        snapshot,
        || panic!("explicit source must not read cwd"),
    )
    .unwrap();
    let intent = selection::intent(command, source, vec![]).unwrap();
    (project, intent)
}

#[test]
fn canonical_workspace_source_keeps_identity_and_directory_source_has_optional_project() {
    for grouped in [true, false] {
        let mut snapshot = snapshot();
        if !grouped {
            snapshot.navigation.workspaces[1].project_id = None;
        }
        let explicit = start(&["worktree", "create", "--workspace=work"]);
        let (project, intent) = sourced(&explicit, &snapshot);
        assert_eq!(project, None);
        assert!(
            matches!(intent, WorktreeIntent::Create { source: WorktreeSource::Workspace { workspace_id }, .. } if workspace_id.as_str() == id(4))
        );
    }
    let mut snapshot = snapshot();
    snapshot.navigation.projects.push(Project {
        project_id: WorkbenchProjectId::parse(&id(11)).unwrap(),
        label: "other".into(),
    });
    for (words, expected) in [
        (vec!["worktree", "create", "--cwd=C:/explicit"], None),
        (
            vec!["worktree", "create", "--cwd=C:/explicit", "--project=other"],
            Some(id(11)),
        ),
    ] {
        let explicit = start(&words);
        let (project, intent) = sourced(&explicit, &snapshot);
        assert_eq!(
            project.as_ref().map(|project| project.to_string()),
            expected
        );
        assert!(
            matches!(intent, WorktreeIntent::Create { source: WorktreeSource::Directory { path }, .. } if path.as_str() == "C:/explicit")
        );
    }
}

fn answer(status: WorktreeOperationStatus) -> Answer {
    Answer::new(
        WorkbenchRequestId::parse(&id(12)).unwrap(),
        Observation::Server {
            reply: WorkbenchWorktreeResult {
                protocol_version: ProtocolVersion,
                request_id: WorkbenchRequestId::parse(&id(13)).unwrap(),
                operation_id: WorkbenchRequestId::parse(&id(12)).unwrap(),
                outcome: WorkbenchWorktreeOutcome::Available {
                    project_id: None,
                    attempt: 2,
                    status: Box::new(status),
                },
            },
        },
    )
}

#[test]
fn partial_git_failure_keeps_closed_truth_escapes_diagnostics_and_matches_schema() {
    let status = WorktreeOperationStatus::Failed {
        reason: WorktreeOperationFailure::Git {
            stage: WorktreeGitStage::Mutate,
            error: WorktreeGitError::GitFailed,
            status: Some(1),
            diagnostics: b"failed\x1b[31m\n".to_vec(),
        },
        resumable: true,
        progress: WorktreeProgress {
            path: Some(WorkbenchDirectoryPath::parse("C:/trees/work").unwrap()),
            checkout: None,
            git_effect: WorktreeGitEffect::MayHaveChanged,
            files: None,
            restoration: None,
            workspace: WorktreeWorkspaceDisposition::Closed {
                workspace_id: WorkbenchWorkspaceId::parse(&id(4)).unwrap(),
                close_request_id: WorkbenchRequestId::parse(&id(15)).unwrap(),
            },
            repository: None,
        },
    };
    let output = emit(
        Some(&SessionId::parse(&id(1)).unwrap()),
        answer(status.clone()),
        OutputFormat::Json,
        Locale::EnUs,
    );
    assert_eq!(output.status, 3);
    let doc: Value = serde_json::from_slice(&output.stdout).unwrap();
    let schema: Value =
        serde_json::from_str(include_str!("../schemas/orchbee.worktree.operation.json")).unwrap();
    jsonschema::draft202012::new(&schema)
        .unwrap()
        .validate(&doc)
        .unwrap();
    assert_eq!(
        doc["result"]["observation"]["reply"]["outcome"]["status"]["progress"]["workspace"]["kind"],
        "closed"
    );
    for locale in [Locale::EnUs, Locale::ZhCn] {
        let text = String::from_utf8(
            emit(None, answer(status.clone()), OutputFormat::Text, locale).stdout,
        )
        .unwrap();
        assert!(!text.contains('\u{1b}'));
        assert!(text.contains("--generation 2 --confirm"));
        assert!(text.contains(&crate::native_path::display("C:/trees/work")));
    }
    let mut retained = answer(status);
    retained.wait = Some(Wait::TransportLost);
    assert_eq!(retained.exit_code(), 5);
    assert_eq!(
        retained.document()["observation"]["reply"]["outcome"]["status"]["kind"],
        "failed"
    );
}

/// The schema is kept by hand beside the protocol's types.
#[test]
fn counted_files_and_a_file_in_use_match_the_schema() {
    let schema: Value =
        serde_json::from_str(include_str!("../schemas/orchbee.worktree.operation.json")).unwrap();
    let schema = jsonschema::draft202012::new(&schema).unwrap();
    let progress = |files| WorktreeProgress {
        path: Some(WorkbenchDirectoryPath::parse("C:/trees/work").unwrap()),
        checkout: None,
        git_effect: WorktreeGitEffect::MayHaveChanged,
        files,
        restoration: None,
        workspace: WorktreeWorkspaceDisposition::Open {
            workspace_id: WorkbenchWorkspaceId::parse(&id(4)).unwrap(),
        },
        repository: None,
    };
    let held = |path: Option<&str>, program: Option<&str>| WorktreeOperationStatus::Failed {
        reason: WorktreeOperationFailure::FileInUse {
            path: path.map(str::to_owned),
            program: program.map(str::to_owned),
        },
        progress: progress(None),
        resumable: true,
    };
    let counting = WorktreeOperationStatus::Pending {
        phase: WorktreeOperationPhase::Removing,
        progress: progress(Some(WorktreeFileCount { done: 3, total: 9 })),
    };
    for (status, exit, words) in [
        (counting, 0, &["3 of 9"][..]),
        (
            held(Some("target/app.exe"), Some("app.exe")),
            3,
            &["target/app.exe", "app.exe is using", "workspace close"],
        ),
        (held(None, None), 3, &["workspace close"]),
    ] {
        let answer = answer(status);
        assert_eq!(answer.exit_code(), exit);
        let text = answer.text(Locale::EnUs);
        assert!(words.iter().all(|word| text.contains(word)), "{text}");
        let output = emit(None, answer, OutputFormat::Json, Locale::EnUs);
        let document = serde_json::from_slice(&output.stdout).unwrap();
        schema.validate(&document).unwrap();
    }
}

#[test]
fn opening_a_workspace_does_not_turn_a_failed_terminal_launch_into_success() {
    for (terminal_outcome, expected) in [
        (WorkbenchTerminalOutcome::OutcomeUnknown {}, 8),
        (
            WorkbenchTerminalOutcome::Started {
                geometry: WorkbenchTerminalGeometry::new(80, 24, 0, 0).unwrap(),
            },
            0,
        ),
    ] {
        let opened = answer(WorktreeOperationStatus::Opened {
            checkout: WorktreeCheckoutFacts {
                repository_root: WorkbenchDirectoryPath::parse("C:/repo").unwrap(),
                common_directory: WorkbenchDirectoryPath::parse("C:/repo/.git").unwrap(),
                path: WorkbenchDirectoryPath::parse("C:/trees/work").unwrap(),
                branch: None,
                dirty: false,
            },
            workspace_id: WorkbenchWorkspaceId::parse(&id(4)).unwrap(),
            reused: false,
            terminal_outcome: Some(terminal_outcome),
            members: vec![],
        });
        assert_eq!(opened.exit_code(), expected);
        assert_eq!(
            post_open::opened(&opened.observation).is_some(),
            expected == 0
        );
        // Only an invocation that asked to focus a TUI reports its focus stage.
        for locale in [Locale::EnUs, Locale::ZhCn] {
            let unfocused = opened.text(locale);
            let mut focused = opened.document();
            focused["postOpen"] = post_open::Receipt::new().document();
            let focused = CliText::new(locale).cli_worktree_result(&focused, None);
            assert!(
                focused.len() > unfocused.len() && focused.starts_with(&unfocused),
                "{unfocused}"
            );
        }
    }
}

#[test]
fn restoration_receipt_has_localized_counts_without_losing_git_failure() {
    let status = WorktreeOperationStatus::Failed {
        reason: WorktreeOperationFailure::Git {
            stage: WorktreeGitStage::Mutate,
            error: WorktreeGitError::GitFailed,
            status: Some(128),
            diagnostics: b"locked".to_vec(),
        },
        resumable: false,
        progress: WorktreeProgress {
            path: Some(WorkbenchDirectoryPath::parse("C:/trees/work").unwrap()),
            checkout: None,
            git_effect: WorktreeGitEffect::MayHaveChanged,
            files: None,
            workspace: WorktreeWorkspaceDisposition::Open {
                workspace_id: WorkbenchWorkspaceId::parse(&id(4)).unwrap(),
            },
            restoration: Some(orchbee_workbench_protocol::WorktreeShellRestoration {
                total: 4,
                attempted: 3,
                started: 1,
                failed: 1,
                unknown: 1,
                failure: Some(WorktreeOperationFailure::WorkerUnavailable {}),
            }),
            repository: None,
        },
    };
    let output = emit(
        None,
        answer(status.clone()),
        OutputFormat::Json,
        Locale::EnUs,
    );
    assert_eq!(output.status, 8);
    let doc: Value = serde_json::from_slice(&output.stdout).unwrap();
    assert_eq!(doc["version"], 1);
    assert_eq!(
        doc["result"]["observation"]["reply"]["outcome"]["status"]["reason"]["status"],
        128
    );
    let schema: Value =
        serde_json::from_str(include_str!("../schemas/orchbee.worktree.operation.json")).unwrap();
    let validator = jsonschema::draft202012::new(&schema).unwrap();
    validator.validate(&doc).unwrap();
    let mut missing = doc.clone();
    missing["result"]["observation"]["reply"]["outcome"]["status"]["progress"]
        .as_object_mut()
        .unwrap()
        .remove("restoration");
    assert!(validator.is_valid(&missing));
    for (locale, expected) in [
        (
            Locale::EnUs,
            "Shell restoration: 1/4 started; 1 failed; 1 unknown; 0 pending; 1 unattempted",
        ),
        (
            Locale::ZhCn,
            "shell 恢复：已启动 1/4；失败 1；未知 1；进行中 0；未尝试 1",
        ),
    ] {
        let text = String::from_utf8(
            emit(None, answer(status.clone()), OutputFormat::Text, locale).stdout,
        )
        .unwrap();
        assert!(text.contains(expected), "{text}");
        assert!(text.contains("worker-unavailable"));
        assert!(
            !text.contains("--generation"),
            "unknown launch has no Resume recommendation"
        );
    }
}

/// The schema is kept by hand beside the protocol's types.
#[test]
fn a_removal_of_several_ends_as_its_worst_branch_and_names_every_worktree() {
    use WorktreeBranchOutcome::{Deleted, Failed, Moved, Unknown};
    let schema: Value =
        serde_json::from_str(include_str!("../schemas/orchbee.worktree.operation.json")).unwrap();
    let schema = jsonschema::draft202012::new(&schema).unwrap();
    let refused = || Failed {
        diagnostics: b"error: cannot lock ref".to_vec(),
    };
    for (branches, exit) in [
        ([None, Some(Deleted {})], 0),
        ([Some(Moved {}), Some(Deleted {})], 3),
        ([Some(Deleted {}), Some(refused())], 3),
        ([Some(Unknown {}), Some(refused())], 8),
    ] {
        let mut members = vec![];
        for (path, branch) in ["C:/trees/login/shop", "C:/trees/login/api"]
            .into_iter()
            .zip(branches)
        {
            members.push(WorktreeMemberRemoval {
                path: WorkbenchDirectoryPath::parse(path).unwrap(),
                branch,
            });
        }
        let removed = answer(WorktreeOperationStatus::Removed {
            path: WorkbenchDirectoryPath::parse("C:/trees/login").unwrap(),
            workspace_id: WorkbenchWorkspaceId::parse(&id(4)).unwrap(),
            branch: None,
            members,
            folder_kept: true,
        });
        assert_eq!(removed.exit_code(), exit);
        let text = removed.text(Locale::EnUs);
        for path in ["C:/trees/login/shop", "C:/trees/login/api"] {
            assert!(text.contains(&crate::native_path::display(path)), "{text}");
        }
        let output = emit(None, removed, OutputFormat::Json, Locale::EnUs);
        assert_eq!(output.status, exit);
        let document = serde_json::from_slice(&output.stdout).unwrap();
        schema.validate(&document).unwrap();
    }
}

use super::*;
use orchbee_terminal_protocol::{AttachmentId, TerminalId};

fn process(pid: u32, parent: Option<u32>, image: &str, command: &str) -> TerminalProcess {
    TerminalProcess {
        pid,
        parent_pid: parent,
        creation_time: u64::from(pid),
        console: orchbee_terminal_protocol::TerminalProcessConsole::Attached,
        image: Some(image.into()),
        command_line: Some(command.into()),
        current_directory: None,
    }
}

fn sample(processes: Vec<TerminalProcess>) -> TerminalProcessInfo {
    TerminalProcessInfo {
        attachment_id: AttachmentId::from_bytes([1; 16]).unwrap(),
        terminal_id: TerminalId::from_bytes([2; 16]).unwrap(),
        root_pid: 10,
        processes,
        launch_kind: None,
        resume_evidence: Default::default(),
    }
}

#[test]
fn foreground_projects_the_server_run_never_the_sample() {
    use orchbee_agent_observation_protocol::AgentIdentityGrade;
    let shell = process(10, None, r"C:\Windows\cmd.exe", "cmd.exe");
    let codex = process(20, Some(10), r"C:\bin\codex.exe", "codex.exe");
    let mut facts = sample(vec![shell, codex]);
    let anchor = AgentProcessAnchor {
        pid: 20,
        provider: AgentReportProvider::Codex,
    };
    let server = |identity, anchor| ServerIdentity { identity, anchor };
    let agent = AgentProcessIdentity::Agent {
        provider: AgentReportProvider::Codex,
        grade: AgentIdentityGrade::Recognized,
    };
    let unknown = AgentProcessIdentity::Unknown;
    assert_eq!(
        foreground(&facts, server(agent, Some(anchor))),
        Foreground {
            selection: Selection::AgentChain,
            pid: Some(20),
            provider: Some("codex"),
        }
    );
    // A published run whose result is unknown is still the run Panel reports show.
    let unclassified = unknown(AgentIdentityUnknownReason::UnclassifiedArguments);
    assert_eq!(
        foreground(&facts, server(unclassified, Some(anchor))).selection,
        Selection::AgentChain
    );
    // A sample that names an Agent selects nothing while the Server is still settling.
    let settling = foreground(
        &facts,
        server(unknown(AgentIdentityUnknownReason::Settling), None),
    );
    assert_eq!(
        (settling.selection, settling.pid, settling.provider),
        (Selection::Root, Some(10), None)
    );
    let ambiguous = unknown(AgentIdentityUnknownReason::AmbiguousCandidates);
    assert_eq!(
        foreground(&facts, server(ambiguous, None)).selection,
        Selection::Ambiguous
    );
    facts.processes.remove(0);
    assert_eq!(
        foreground(&facts, server(AgentProcessIdentity::None, None)).selection,
        Selection::Unavailable
    );
}

#[cfg(windows)]
#[test]
fn input_needs_the_servers_current_agent_and_its_anchor_alone_in_this_sample() {
    use InputRefusal::{Ambiguous, NotRunning, Unidentified};
    use orchbee_agent_observation_protocol::AgentIdentityGrade;
    use orchbee_agent_observation_protocol::AgentIdentityUnknownReason as Reason;
    let shell = process(10, None, r"C:\Windows\cmd.exe", "cmd.exe");
    let claude = process(20, Some(10), r"C:\bin\claude.exe", "claude.exe");
    let inner = process(25, Some(20), r"C:\bin\claude.exe", "claude.exe");
    let codex = process(30, Some(10), r"C:\bin\codex.exe", "codex.exe");
    let notepad = process(20, Some(10), r"C:\Windows\notepad.exe", "notepad.exe");
    let mut opaque = process(40, Some(10), r"C:\bin\tool.exe", "tool.exe");
    opaque.image = None;
    let run = |pid| {
        Some(AgentProcessAnchor {
            pid,
            provider: AgentReportProvider::Claude,
        })
    };
    let agent = AgentProcessIdentity::Agent {
        provider: AgentReportProvider::Claude,
        grade: AgentIdentityGrade::Confirmed,
    };
    let unknown = AgentProcessIdentity::Unknown;
    for (case, rows, identity, anchor, expected) in [
        (
            "current",
            vec![&shell, &claude],
            agent,
            run(20),
            Ok("claude-code"),
        ),
        // The Server still publishes the run after its process left, or the identifier now
        // names another program.
        ("exited", vec![&shell], agent, run(20), Err(NotRunning)),
        (
            "reused",
            vec![&shell, &notepad],
            agent,
            run(20),
            Err(NotRunning),
        ),
        // A published run under an ambiguous or otherwise unknown result only shows.
        (
            "ambiguous result",
            vec![&shell, &claude],
            unknown(Reason::AmbiguousCandidates),
            run(20),
            Err(Ambiguous),
        ),
        (
            "unclassified",
            vec![&shell, &claude],
            unknown(Reason::UnclassifiedArguments),
            run(20),
            Err(Unidentified),
        ),
        (
            "stale",
            vec![&shell, &claude],
            unknown(Reason::SampleFailed),
            run(20),
            Err(Unidentified),
        ),
        // This sample names another chain, or cannot name the anchor alone.
        (
            "second Agent",
            vec![&shell, &claude, &codex],
            agent,
            run(20),
            Err(Ambiguous),
        ),
        (
            "outer Agent",
            vec![&shell, &claude, &inner],
            agent,
            run(25),
            Err(Ambiguous),
        ),
        (
            "opaque",
            vec![&shell, &claude, &opaque],
            agent,
            run(20),
            Err(Unidentified),
        ),
        // Without a published run nothing receives input.
        (
            "settling",
            vec![&shell, &claude],
            unknown(Reason::Settling),
            None,
            Err(NotRunning),
        ),
        (
            "no run",
            vec![&shell, &claude, &codex],
            unknown(Reason::AmbiguousCandidates),
            None,
            Err(Ambiguous),
        ),
    ] {
        let facts = sample(rows.into_iter().cloned().collect());
        let server = ServerIdentity { identity, anchor };
        assert_eq!(input_provider(&facts, server, false), expected, "{case}");
    }
    // An option no grammar lists leaves this sample open, which the Server's word or a state read
    // off the Agent's interface settles.
    let unlisted = process(
        20,
        Some(10),
        r"C:\bin\claude.exe",
        "claude.exe --unlisted-flag",
    );
    let server = ServerIdentity {
        identity: unknown(Reason::UnclassifiedArguments),
        anchor: run(20),
    };
    let named = ServerIdentity {
        identity: agent,
        ..server
    };
    let facts = sample(vec![shell.clone(), unlisted.clone()]);
    assert_eq!(input_provider(&facts, named, false), Ok("claude-code"));
    for (rows, shown, expected) in [
        (vec![&shell, &unlisted], false, Err(Unidentified)),
        (vec![&shell, &unlisted], true, Ok("claude-code")),
        (vec![&shell, &unlisted, &codex], true, Err(Ambiguous)),
        (vec![&shell, &unlisted, &opaque], true, Err(Unidentified)),
    ] {
        let facts = sample(rows.into_iter().cloned().collect());
        assert_eq!(input_provider(&facts, server, shown), expected, "{shown}");
    }
    // So does a title the Agent wrote over its command line, but not a row nobody can read.
    let login = process(10, None, "/bin/zsh", "-zsh");
    let titled = process(20, Some(10), "/opt/node/bin/node", "pi");
    let server = ServerIdentity {
        identity: unknown(Reason::CommandLineUnreadable),
        anchor: Some(AgentProcessAnchor {
            pid: 20,
            provider: AgentReportProvider::Pi,
        }),
    };
    for (rows, shown, expected) in [
        (vec![&login, &titled], false, Err(Unidentified)),
        (vec![&login, &titled], true, Ok("pi")),
        (vec![&login, &titled, &opaque], true, Err(Unidentified)),
    ] {
        let facts = sample(rows.into_iter().cloned().collect());
        assert_eq!(
            input_provider(&facts, server, shown),
            expected,
            "titled {shown}"
        );
    }
    // Display keeps the run that input refuses.
    let server = ServerIdentity {
        identity: agent,
        anchor: run(20),
    };
    assert_eq!(
        foreground(&sample(vec![shell]), server).selection,
        Selection::AgentChain
    );
}

/// A terminal can run on a machine of another system than the reader's, whose command line only
/// that system's own rules split.
#[test]
fn an_agent_on_a_machine_of_either_system_receives_input() {
    let provider = AgentReportProvider::Claude;
    let server = ServerIdentity {
        identity: AgentProcessIdentity::Agent {
            provider,
            grade: orchbee_agent_observation_protocol::AgentIdentityGrade::Confirmed,
        },
        anchor: Some(AgentProcessAnchor { pid: 20, provider }),
    };
    for (shell, shell_line, image, line) in [
        (
            r"C:\Windows\cmd.exe",
            r"C:\Windows\cmd.exe",
            r"C:\npm\claude.exe",
            r#""C:\npm\claude.exe" --settings "C:\my files\s.json""#,
        ),
        (
            "/bin/zsh",
            "-zsh",
            "/opt/bin/claude",
            r#"claude --append-system-prompt 'It'"'"'s "you": -p is not yours'"#,
        ),
    ] {
        let facts = sample(vec![
            process(10, None, shell, shell_line),
            process(20, Some(10), image, line),
        ]);
        assert_eq!(
            input_provider(&facts, server, false),
            Ok("claude-code"),
            "{image}"
        );
    }
}

#[test]
fn rows_name_unlisted_argument_providers_and_exclude_noninteractive_forms() {
    let shell = process(10, None, r"C:\Windows\cmd.exe", "cmd.exe");
    let agent = |command| process(20, Some(10), r"C:\bin\claude.exe", command);
    let facts = sample(vec![shell.clone(), agent("claude --unlisted-flag")]);
    assert_eq!(interpret(&facts)[1].provider, Some("claude-code"));
    for command in ["claude -p task", "claude --version"] {
        let facts = sample(vec![shell.clone(), agent(command)]);
        assert_eq!(interpret(&facts)[1].provider, None, "{command}");
    }
}

#[test]
fn runtime_entrypoints_exclude_eval_flags_prompt_mentions_and_forged_argv0() {
    for (image, command, expected) in [
        (
            "node.exe",
            r#"node.exe "C:\工具\codex.js" "fix it""#,
            Some("codex"),
        ),
        (
            "node.exe",
            r#"node.exe --require helper.js C:\node_modules\@anthropic-ai\claude-code\cli.js"#,
            Some("claude-code"),
        ),
        (
            "bun.exe",
            r#"bun.exe C:\node_modules\@qwen-code\qwen-code\dist\index.js"#,
            Some("qwen-code"),
        ),
        (
            "python3.12.exe",
            r#"python3.12.exe -u C:\uv\tools\hermes-agent\Scripts\hermes.py"#,
            Some("hermes"),
        ),
        (
            "pwsh.exe",
            r#"pwsh.exe -NoProfile -File C:\bin\codex.ps1"#,
            Some("codex"),
        ),
        ("node.exe", r#"node.exe -e "codex" codex.js"#, None),
        ("node.exe", r#"node.exe --eval=codex codex.js"#, None),
        (
            "node.exe",
            r#"node.exe --require codex.js unrelated.js"#,
            None,
        ),
        ("node.exe", r#"node.exe unrelated.js codex"#, None),
        ("node.exe", r#"codex.exe C:\bin\codex.js"#, None),
        ("cmd.exe", r#"cmd.exe /c echo codex.exe"#, None),
        ("pwsh.exe", r#"pwsh.exe -Command codex.exe"#, Some("codex")),
        ("pwsh.exe", r#"pwsh.exe -Command "codex.exe; rm x""#, None),
        (r"C:\bin\agent.exe", r#"agent.exe"#, None),
        ("bash.exe", r#"bash.exe -c codex"#, None),
        ("letta.exe", r#"letta.exe --print task"#, None),
    ] {
        let argv = process(20, None, image, command).arguments().unwrap();
        assert_eq!(
            classify_agent_process(Some(image), Some(&argv))
                .interactive_provider()
                .map(AgentReportProvider::native_provider_id),
            expected,
            "{command}"
        );
    }
}

#[test]
fn filetime_renders_as_utc_and_keeps_pre_epoch_values_raw() {
    assert_eq!(
        filetime_utc(116_444_736_000_000_000),
        "1970-01-01 00:00:00 UTC"
    );
    assert_eq!(
        filetime_utc(134_368_638_784_289_377),
        "2026-10-19 06:11:18 UTC"
    );
    assert_eq!(filetime_utc(5), "5");
}

#[test]
fn readable_commands_drop_the_injected_shell_initialization() {
    let script = orchbee_local_runtime::windows_interactive_powershell_initialization();
    let shell = process(
        10,
        None,
        r"C:\Program Files\PowerShell\pwsh.exe",
        "pwsh.exe",
    );
    let wrapped = Process {
        facts: &shell,
        argv: Some(vec![
            r"C:\Program Files\PowerShell\pwsh.exe".into(),
            "-NoLogo".into(),
            "-NoExit".into(),
            "-Command".into(),
            script,
        ]),
        provider: None,
    };
    assert_eq!(
        readable_command(&wrapped).unwrap(),
        "pwsh.exe -NoLogo -NoExit"
    );
    let explicit = Process {
        facts: &shell,
        argv: Some(vec![
            "pwsh.exe".into(),
            "-Command".into(),
            "Get-Date; exit".into(),
        ]),
        provider: None,
    };
    assert_eq!(
        readable_command(&explicit).unwrap(),
        "pwsh.exe -Command \"Get-Date; exit\""
    );
    assert_eq!(program_name(&shell), "pwsh.exe");
}

use super::{
    Reported, binding, carried_options, command_line_session, reported_session, resume_arguments,
};
use orchbee_agent_observation_protocol::{AgentInvocationMode, AgentReportProvider};
use orchbee_server::{AgentResumeProvider, RetainedAgentSession};
use orchbee_terminal_protocol::TerminalResumeCommand;

const UUID: &str = "0f8fad5b-d9cb-469f-a165-70867728950e";
const OTHER_UUID: &str = "c56a4180-65aa-42ec-a945-5fd21dec0538";
const OPENCODE_ID: &str = "ses_0123456789abCdEfGhIjKlMnOp";
const AMP_ID: &str = "T-0f8fad5b-d9cb-469f-a165-70867728950e";

/// One valid id of `provider`, and a second one, distinct from it.
fn ids(provider: AgentResumeProvider) -> [&'static str; 2] {
    use AgentResumeProvider as P;
    match provider {
        P::OpenCode | P::Kilo | P::Mimo | P::DevEco => {
            [OPENCODE_ID, "ses_abcdef012345ZyXwVuTsRqPoNm"]
        }
        P::Kimi => [
            "session_0f8fad5b-d9cb-469f-a165-70867728950e",
            "session_c56a4180-65aa-42ec-a945-5fd21dec0538",
        ],
        P::Letta => [
            "conv-0f8fad5b-d9cb-469f-a165-70867728950e",
            "conv-c56a4180-65aa-42ec-a945-5fd21dec0538",
        ],
        P::Devin => ["a1b2c3d4-e5f6", "devin-7788"],
        P::Hermes => ["20261111_120000_a1b2c3", "20261111_130000_d4e5f6"],
        P::Cline => ["1730000000000_a1b2c", "1730000000001_d3e4f"],
        P::MinimaxCode => [
            "mvs_0123456789abcdef0123456789abcdef",
            "mvs_123456789abcdef0123456789abcdef0",
        ],
        P::Amp => [
            "T-0f8fad5b-d9cb-469f-a165-70867728950e",
            "T-c56a4180-65aa-42ec-a945-5fd21dec0538",
        ],
        P::Maki => ["1EGKhFdhdaHqzkS3rwq7hv", "1EGKhFdhdaHqzkS3rwq7hw"],
        P::Mothx => ["336e451f0af513a1", "336e451f0af513a2"],
        P::Reasonix => ["20270101-133512.384895200-a", "20270101-133513.384895200-a"],
        P::Jcode => [
            "session_otter_1798811900000_0a1b2c",
            "session_heron_1798811900001_0a1b2d",
        ],
        P::OpenClaw => ["agent:main:main", "agent:main:second"],
        P::Doubao => ["38435614832645122", "38435614832645123"],
        _ => [UUID, OTHER_UUID],
    }
}

/// An id of another provider's format, invalid for `provider`.
fn foreign(provider: AgentResumeProvider) -> &'static str {
    [OPENCODE_ID, UUID]
        .into_iter()
        .find(|id| RetainedAgentSession::new(provider, id).is_none())
        .unwrap()
}

fn read(provider: AgentResumeProvider, line: &str) -> Option<String> {
    let [id, other] = ids(provider);
    let arguments: Vec<String> = line
        .split(' ')
        .filter(|token| !token.is_empty())
        .map(|token| {
            token
                .replace("{id}", id)
                .replace("{other}", other)
                .replace("{foreign}", foreign(provider))
        })
        .collect();
    command_line_session(provider, &arguments).map(|session| session.session_id().to_owned())
}

/// The in-step rule: the tokens a resume types start the Agent's interface, as its process is told by
/// them, and read back as exactly the id they resume.
#[test]
fn every_typed_resume_reads_back_its_own_id() {
    let letta_default = "default:agent-0f8fad5b-d9cb-469f-a165-70867728950e";
    let sessions = AgentResumeProvider::ALL
        .into_iter()
        .map(|provider| RetainedAgentSession::new(provider, ids(provider)[0]).unwrap())
        .chain(RetainedAgentSession::new(
            AgentResumeProvider::Letta,
            letta_default,
        ));
    for session in sessions {
        let typed = resume_arguments(&session);
        assert_eq!(
            command_line_session(session.provider(), &typed),
            Some(session.clone()),
            "{typed:?}"
        );
        let agent = AgentReportProvider::from_native_provider_id(session.provider().provider_id());
        assert_eq!(
            agent.unwrap().classify_invocation(&typed),
            AgentInvocationMode::Interactive,
            "{typed:?}"
        );
    }
}

/// The commands as Pi 1.12.0, Oh My Pi 19.6.1, Codex 0.179.0, Qoder CLI 1.2.9, Droid 1.23.0 and
/// Prime Agent 0.10.9 report them.
#[test]
fn a_reported_command_names_a_conversation_only_in_its_program_s_own_form() {
    use AgentResumeProvider as P;
    const FILE: &str = "2026-12-31T08-15-30-123Z_0f8fad5b-d9cb-469f-a165-70867728950e.jsonl";
    let reported = |provider, words: &[&str]| {
        let arguments = (words.iter())
            .map(|word| word.replace("{id}", UUID).replace("{file}", FILE))
            .collect();
        let directory = Some("/elsewhere".to_owned());
        reported_session(
            provider,
            Some(&TerminalResumeCommand {
                arguments,
                directory,
            }),
        )
    };
    let holds = |provider, options: &[&str]| {
        let options = options.iter().map(|word| (*word).to_owned()).collect();
        let session = RetainedAgentSession::new(provider, UUID).unwrap();
        Some(Reported::Conversation(session.with_arguments(options)))
    };
    for (provider, words, options) in [
        (
            P::Pi,
            &["pi", "--session-dir", "/srv/pi", "--session", "{id}"][..],
            &["--session-dir", "/srv/pi"][..],
        ),
        (
            P::Pi,
            &["pi", "--session", "{id}", "-t", "read,grep", "-ne"],
            &["-t", "read,grep", "-ne"],
        ),
        (
            P::Omp,
            &[
                "/opt/omp",
                "--restore",
                "/Users/u/.omp/agent/sessions/-src/{file}",
                "--tools",
                "read",
            ],
            &["--tools", "read"],
        ),
        (
            P::Omp,
            &[
                r"C:\bun.exe",
                r"C:\omp\cli.js",
                "--restore",
                r"C:\Users\u\.omp\agent\sessions\-src\{file}",
            ],
            &[],
        ),
        (
            P::Codex,
            &["/opt/codex", "resume", "{id}", "--no-daemon"],
            &["--no-daemon"],
        ),
        (P::QoderCli, &["qodercli", "--resume", "{id}"], &[]),
        (
            P::Droid,
            &[
                r"C:\droid.exe",
                "--resume",
                "{id}",
                "--settings",
                "a.json",
                "--disable-builtin-skills",
            ],
            &["--settings", "a.json", "--disable-builtin-skills"],
        ),
        (
            P::PrimeAgent,
            &["prime-agent", "--resume", "/srv/prime/sessions/{id}.jsonl"],
            &[],
        ),
    ] {
        assert_eq!(
            reported(provider, words),
            holds(provider, options),
            "{words:?}"
        );
    }
    for provider in P::ALL {
        assert_eq!(reported_session(provider, None), Some(Reported::Nothing));
    }
    for (provider, words) in [
        (P::Omp, &["omp", "--tools", "read"][..]),
        (P::QoderCli, &["qodercli"]),
    ] {
        assert_eq!(reported(provider, words), Some(Reported::Nothing));
    }
    // Not one this reader can name, so the run's other sources decide.
    for (provider, words) in [
        (P::Pi, &["pi", "--session", "/srv/shared/{file}"][..]),
        (P::Pi, &["resume-wrap", "{id}"]),
        (P::Omp, &["omp", "--restore", "/srv/current.jsonl"]),
        (P::Codex, &["codex", "resume", "--last"]),
    ] {
        assert_eq!(reported(provider, words), None, "{words:?}");
    }
}

/// Every option of every provider row in both written forms, and the look-alikes it rejects.
#[test]
fn every_binding_option_reads_one_valid_id_and_rejects_look_alikes() {
    for provider in AgentResumeProvider::ALL {
        let [id, _] = ids(provider);
        let row = binding(provider);
        let expect = |line: String, want: Option<&str>| {
            assert_eq!(
                read(provider, &line),
                want.map(str::to_owned),
                "{provider:?}: {line}"
            );
        };
        for option in row.options {
            let long = option.starts_with("--");
            expect(format!("{option} {{id}}"), Some(id));
            expect(format!("{option}={{id}}"), long.then_some(id));
            expect(format!("{option}x {{id}}"), None);
            expect(format!("{option} {{foreign}}"), None);
            expect(format!("{option} {{id}} {option} {{other}}"), None);
            expect(format!("{option} {{id}} {option}={{id}}"), None);
            expect(format!("-- {option} {{id}}"), None);
            expect(format!("{option} -x {{id}}"), None);
            for flag in row.voiding {
                expect(format!("{flag} {option} {{id}}"), None);
                expect(format!("{option} {{id}} {flag}"), None);
            }
        }
        expect(String::new(), None);
        expect("{id}".to_owned(), None);
    }
}

#[test]
fn provider_specific_forms() {
    use AgentResumeProvider as P;
    let letta_default = "default:agent-0f8fad5b-d9cb-469f-a165-70867728950e";
    let cases: &[(P, &str, Option<&str>)] = &[
        // Codex binds the positional after a first positional `resume`.
        (P::Codex, "resume {id}", Some(UUID)),
        (P::Codex, "--search -m gpt-5 resume {id}", Some(UUID)),
        (P::Codex, "resume {id} continue the work", Some(UUID)),
        (P::Codex, "-m resume {id}", None),
        (P::Codex, "resume --last", None),
        (P::Codex, "resume --last {id}", None),
        (P::Codex, "fork {id}", None),
        (P::Codex, "review resume {id}", None),
        (P::Codex, "resume -- {id}", None),
        (P::Codex, "resume {foreign}", None),
        // A value of another option is never an id.
        (P::ClaudeCode, "--append-system-prompt {id}", None),
        (P::ClaudeCode, "--model opus --resume {id}", Some(UUID)),
        (P::Grok, "-s {id} --fork-session", None),
        // MiMo's own options: a flag takes no value, a value-taking option skips its value.
        (P::Mimo, "--yolo -s {id}", Some(OPENCODE_ID)),
        (P::Mimo, "--yolo", None),
        (
            P::Mimo,
            "--port 4096 --never-ask --session={id}",
            Some(OPENCODE_ID),
        ),
        (P::Mimo, "--hostname {id}", None),
        // Letta completes a bound default conversation with exactly one agent.
        (
            P::Letta,
            "--conversation default --agent agent-0f8fad5b-d9cb-469f-a165-70867728950e",
            Some(letta_default),
        ),
        (
            P::Letta,
            "-a agent-0f8fad5b-d9cb-469f-a165-70867728950e -C default",
            Some(letta_default),
        ),
        // The words before an id bind it only all together.
        (P::Amp, "--mode smart threads continue {id}", Some(AMP_ID)),
        (P::Amp, "threads share {id}", None),
        (P::Amp, "threads {id}", None),
        (P::AtomCode, "resume {id}", Some(UUID)),
        (P::Kiro, "chat --resume", None),
        (P::Letta, "--conversation default", None),
        (
            P::Letta,
            "--conversation default --agent agent-0f8fad5b-d9cb-469f-a165-70867728950e -a agent-c56a4180-65aa-42ec-a945-5fd21dec0538",
            None,
        ),
        (
            P::Letta,
            "--agent agent-0f8fad5b-d9cb-469f-a165-70867728950e",
            None,
        ),
    ];
    for (provider, line, want) in cases {
        assert_eq!(
            read(*provider, line).as_deref(),
            *want,
            "{provider:?}: {line}"
        );
    }
}

/// What a resume carries is the run's own launch options, never a prompt, a conversation binding,
/// a continue flag, a word after `--` or a token outside the token rule.
#[test]
fn carried_options_keep_launch_options_and_drop_prompts_and_bindings() {
    use AgentResumeProvider as P;
    let carried = |provider, line: &[&str]| {
        let arguments: Vec<String> = line.iter().map(|token| (*token).to_owned()).collect();
        carried_options(provider, &arguments)
    };
    assert_eq!(
        carried(
            P::ClaudeCode,
            &[
                "--model",
                "sonnet",
                "--dangerously-skip-permissions",
                "--resume",
                UUID,
                "--effort",
                "xhigh",
                "fix the bug",
            ],
        ),
        [
            "--model",
            "sonnet",
            "--dangerously-skip-permissions",
            "--effort",
            "xhigh"
        ]
    );
    assert_eq!(
        carried(P::Codex, &["--search", "resume", UUID]),
        ["--search"]
    );
    // The person's `claude` adds its settings each time a resume runs it.
    assert_eq!(
        carried(
            P::ClaudeCode,
            &[
                "--settings=a",
                "--resume",
                UUID,
                "--model",
                "opus",
                "--settings=a"
            ],
        ),
        ["--model", "opus", "--settings=a"]
    );
    // Codex refuses to resume in a new worktree.
    assert_eq!(
        carried(P::Codex, &["--no-daemon", "--worktree", "fix the bug"]),
        ["--no-daemon"]
    );
    assert!(
        carried(
            P::ClaudeCode,
            &["--continue", "--model", "it's", "--", "--model", "opus"]
        )
        .is_empty()
    );
    // An option with several words is carried whole or not at all.
    assert_eq!(
        carried(
            P::ClaudeCode,
            &[
                "--add-dir",
                "../one",
                "../two",
                "--allowedTools",
                "Edit",
                "Bash(git *)",
                "--model",
                "opus",
            ],
        ),
        ["--add-dir", "../one", "../two", "--model", "opus"]
    );
    // An option that gives a first message or chooses a conversation is of that start alone.
    for (provider, once) in [
        (
            P::ClaudeCode,
            &["-w", "--name", "fix", "--file", "a", "b"][..],
        ),
        (P::Hermes, &["-q", "hello"]),
        (P::Gemini, &["-i", "hello"]),
        (P::GitHubCopilot, &["--interactive", "hello"]),
        (P::OpenCode, &["--prompt", "hello"]),
        (P::Omp, &["--goal", "green", "-r"]),
        (P::Omp, &["--from-codex"]),
        (P::Antigravity, &["-c", "--new-project"]),
    ] {
        let arguments = [once, &["--model", "flash"]].concat();
        assert_eq!(carried(provider, &arguments), ["--model", "flash"]);
    }
    // A secret is never saved, whichever way it was given.
    for (provider, secret) in [
        (P::Omp, &["--api-key", "key-1"][..]),
        (P::Omp, &["--api-key=key-1=="]),
        (P::Cursor, &["--auth-token", "-key-1"]),
        (P::Cursor, &["-H", "X-Key:key-1"]),
        (P::QwenCode, &["--proxy", "http://one:key-1@localhost:8080"]),
        (
            P::Codex,
            &["-c", "model_providers.own.experimental_bearer_token=key-1"],
        ),
    ] {
        let arguments = [secret, &["--model", "flash"]].concat();
        assert_eq!(carried(provider, &arguments), ["--model", "flash"]);
    }
    // A resume runs `tui`, and `chat` is the one without its Gateway.
    let chat = ["chat", "--session", "agent:main:main", "--thinking", "high"];
    assert_eq!(
        carried(P::OpenClaw, &chat),
        ["--local", "--thinking", "high"]
    );
    assert!(carried(P::OpenClaw, &["tui", "--session", "agent:main:main"]).is_empty());
    // A conversation of Letta's own store is found only with this option.
    let local = ["--backend", "local", "--new"];
    assert_eq!(carried(P::Letta, &local), ["--backend", "local"]);
    // The Worker names the settings by which a run hands over its limits at every start.
    for own in [
        r"C:\Users\one\.orchbee\internal\limits\antigravity\settings.json",
        "/home/one/.orchbee/internal/limits/antigravity/settings.json",
    ] {
        assert_eq!(
            carried(P::Antigravity, &["--settings", own, "--model", "flash"]),
            ["--model", "flash"]
        );
    }
    // A function named `agy` gives its options at every run, beside the carried ones.
    let settings = ["--settings", "C:\\agy.json"];
    let model = ["--model", "flash"];
    assert_eq!(
        carried(
            P::Antigravity,
            &[&settings[..], &["--conversation", UUID], &settings, &model].concat()
        ),
        [settings, model].concat()
    );
}

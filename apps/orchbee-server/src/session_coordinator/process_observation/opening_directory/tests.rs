use super::{RunProcesses, agent_directory};
use orchbee_agent_observation_protocol::AgentReportProvider as P;
use orchbee_agent_records::RunAnchor;

/// Where an Agent with these arguments, in `own` below a root process in `root`, has to open again,
/// if not where its terminal was seen.
fn moves((provider, line): (P, &str), seen: Option<&str>, root: &str, own: &str) -> Option<String> {
    let run = RunProcesses {
        run: RunAnchor { pid: 1, created: 1 },
        processes: Vec::new(),
        parent: None,
        directory: Some(own.to_owned()),
        root_directory: Some(root.to_owned()),
    };
    let arguments: Vec<_> = line.split_whitespace().map(str::to_owned).collect();
    agent_directory(provider, &arguments, &run, seen).map(str::to_owned)
}

#[test]
fn a_terminal_opens_again_where_its_agent_finds_its_conversation() {
    let claude = (P::Claude, "");
    let codex = (P::Codex, "--model x");
    // `cd project; claude` in PowerShell, whose process stays behind, and in a subshell.
    for (seen, own) in [
        (r"C:\one", r"C:\one\project\"),
        ("/home/one", "/srv/project"),
    ] {
        assert_eq!(moves(claude, Some(seen), seen, own).as_deref(), Some(own));
    }
    // A shell that reported its folder before the same line took it elsewhere.
    let (home, project) = ("/home/one", "/home/one/project");
    assert_eq!(
        moves(codex, Some(home), project, project).as_deref(),
        Some(project)
    );
    assert_eq!(
        moves(codex, None, project, project).as_deref(),
        Some(project)
    );
    // The same folder, spelled otherwise or named by a link.
    assert_eq!(moves(codex, Some(r"C:\One"), r"c:\one\", r"c:\one\"), None);
    assert_eq!(
        moves(
            codex,
            Some("/tmp/one"),
            "/private/tmp/one",
            "/private/tmp/one"
        ),
        None
    );
    // Claude Code goes back into a worktree it made by itself.
    let worktree = "/srv/project/.claude/worktrees/fix";
    for seen in ["/srv/project", "/srv/project/web", worktree] {
        assert_eq!(moves(claude, Some(seen), seen, worktree), None, "{seen}");
    }
    assert_eq!(
        moves(claude, Some(home), home, worktree).as_deref(),
        Some("/srv/project")
    );
    assert_eq!(
        moves(codex, Some(home), home, worktree).as_deref(),
        Some(worktree)
    );
    // A folder option is typed again, and is right where it was typed first.
    for line in ["--cwd web", "--cwd=web"] {
        assert_eq!(
            moves((P::Droid, line), Some("/srv"), "/srv", "/srv/web"),
            None
        );
    }
    assert_eq!(
        moves(
            (P::Droid, "--cwd /srv/web"),
            Some("/srv"),
            "/srv",
            "/srv/web"
        )
        .as_deref(),
        Some("/srv/web")
    );
}

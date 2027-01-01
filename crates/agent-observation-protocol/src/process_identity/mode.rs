//! Per-provider invocation mode grammar and its classifier. Every grammar is data;
//! anything the grammar does not list is unclassified, never interactive.

use crate::AgentReportProvider;

/// Whether an invocation's arguments start the provider's interactive interface.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum AgentInvocationMode {
    Interactive,
    /// Version, help, print, exec, login, update, server, and similar forms.
    Noninteractive,
    /// The grammar does not cover the arguments.
    Unclassified,
}

/// One provider's documented argument grammar. `--help`, `-h`, and `--version` are
/// noninteractive for every provider. Options match before `=`; `--` ends options.
#[derive(Debug)]
pub struct AgentModeGrammar {
    /// Options that select a noninteractive form wherever they appear.
    pub noninteractive_options: &'static [&'static str],
    /// First positional words that select a noninteractive subcommand.
    pub noninteractive_commands: &'static [&'static str],
    /// First positional words that select an interactive subcommand.
    pub interactive_commands: &'static [&'static str],
    /// Whether only an interactive subcommand starts the interactive interface; without one,
    /// a bare launch and any other invocation stay unclassified.
    pub requires_command: bool,
    /// Interactive options without a value.
    pub interactive_flags: &'static [&'static str],
    /// Interactive options written bare or as `--name=value`; they never consume the next argument.
    pub interactive_optional_options: &'static [&'static str],
    /// Interactive options that consume the next argument unless written with `=`.
    pub interactive_options: &'static [&'static str],
    /// The mode of other positional arguments, such as an initial prompt or a project path.
    pub positional: AgentInvocationMode,
}

const COMMON_NONINTERACTIVE: [&str; 3] = ["--help", "-h", "--version"];

impl AgentReportProvider {
    /// Classifies the arguments after the program name with this provider's grammar.
    pub fn classify_invocation(self, args: &[String]) -> AgentInvocationMode {
        self.registry_entry().grammar.classify(args)
    }
}

impl AgentModeGrammar {
    pub fn classify(&self, args: &[String]) -> AgentInvocationMode {
        let mut mode = AgentInvocationMode::Interactive;
        let mut first_positional = true;
        let mut command = false;
        let mut index = 0;
        while let Some(arg) = args.get(index) {
            index += 1;
            if arg == "--" {
                if index < args.len() {
                    mode = worse(mode, self.positional);
                }
                break;
            }
            if arg.len() > 1 && arg.starts_with('-') {
                let (name, inline_value) = match arg.split_once('=') {
                    Some((name, _)) => (name, true),
                    None => (arg.as_str(), false),
                };
                if COMMON_NONINTERACTIVE.contains(&name)
                    || self.noninteractive_options.contains(&name)
                {
                    return AgentInvocationMode::Noninteractive;
                }
                if self.interactive_optional_options.contains(&name) {
                    continue;
                }
                if self.interactive_flags.contains(&name) && !inline_value {
                    continue;
                }
                if self.interactive_options.contains(&name) {
                    if !inline_value {
                        if index >= args.len() {
                            mode = AgentInvocationMode::Unclassified;
                        }
                        index += 1;
                    }
                    continue;
                }
                mode = AgentInvocationMode::Unclassified;
                continue;
            }
            if std::mem::take(&mut first_positional) {
                if self.noninteractive_commands.contains(&arg.as_str()) {
                    return AgentInvocationMode::Noninteractive;
                }
                if self.interactive_commands.contains(&arg.as_str()) {
                    command = true;
                    continue;
                }
            }
            mode = worse(mode, self.positional);
        }
        if self.requires_command && !command {
            return AgentInvocationMode::Unclassified;
        }
        mode
    }
}

fn worse(current: AgentInvocationMode, next: AgentInvocationMode) -> AgentInvocationMode {
    use AgentInvocationMode as M;
    match (current, next) {
        (M::Unclassified, _) | (_, M::Unclassified) => M::Unclassified,
        (M::Noninteractive, _) | (_, M::Noninteractive) => M::Noninteractive,
        (M::Interactive, M::Interactive) => M::Interactive,
    }
}

/// Grammar data from each provider's documented command-line reference. Entries are best
/// effort until a real corpus records the verified version range.
pub(super) mod grammar {
    use super::{AgentInvocationMode as M, AgentModeGrammar};

    const fn base(positional: M) -> AgentModeGrammar {
        AgentModeGrammar {
            noninteractive_options: &[],
            noninteractive_commands: &[],
            interactive_commands: &[],
            requires_command: false,
            interactive_flags: &[],
            interactive_optional_options: &[],
            interactive_options: &[],
            positional,
        }
    }

    /// Providers without recorded grammar: only a bare launch is interactive.
    pub const DEFAULT: AgentModeGrammar = AgentModeGrammar {
        noninteractive_options: &["-v", "-V"],
        ..base(M::Unclassified)
    };

    pub const DOUBAO: AgentModeGrammar = AgentModeGrammar {
        noninteractive_options: &[
            "-v",
            "-p",
            "--acp",
            "--list",
            "--export",
            "--service-start",
            "--service-stop",
            "--service-status",
            "--service-restart",
        ],
        noninteractive_commands: &[
            "login", "logout", "auth", "acp", "model", "delete", "rename", "exit", "update",
        ],
        interactive_flags: &[
            "-c",
            "--continue",
            "--dangerously-bypass-approvals-and-sandbox",
        ],
        interactive_options: &["-C", "--model", "--effort", "--permission-mode"],
        interactive_optional_options: &["--resume"],
        // A bare --resume opens the picker, and a session id follows it as a separate argument.
        // Doubao refuses every other positional argument, so one is that id or the `resume`
        // command word that stands for --resume.
        ..base(M::Interactive)
    };

    pub const CLAUDE: AgentModeGrammar = AgentModeGrammar {
        noninteractive_options: &["-p", "--print", "-v", "--output-format", "--input-format"],
        noninteractive_commands: &[
            "config",
            "mcp",
            "migrate-installer",
            "setup-token",
            "doctor",
            "update",
            "upgrade",
            "install",
            "plugin",
        ],
        interactive_flags: &[
            "-c",
            "--continue",
            "--dangerously-skip-permissions",
            "--verbose",
            "-d",
            "--debug",
            "--ide",
            "--fork-session",
        ],
        interactive_optional_options: &["-r", "--resume"],
        interactive_options: &[
            "--model",
            "--effort",
            "--fallback-model",
            "--permission-mode",
            "--add-dir",
            "--allowedTools",
            "--allowed-tools",
            "--disallowedTools",
            "--disallowed-tools",
            "--settings",
            "--setting-sources",
            "--mcp-config",
            "--system-prompt",
            "--append-system-prompt",
            "--session-id",
            "--agent",
            "--agents",
            "--plugin-dir",
        ],
        ..base(M::Interactive)
    };

    /// `-p` selects a profile here, unlike the print option of other providers.
    pub const CODEX: AgentModeGrammar = AgentModeGrammar {
        noninteractive_options: &["-V"],
        noninteractive_commands: &[
            "exec",
            "e",
            "login",
            "logout",
            "mcp",
            "mcp-server",
            "app-server",
            "completion",
            "apply",
            "a",
            "sandbox",
            "debug",
            "help",
            "review",
            "queue",
            "archive",
            "unarchive",
            "delete",
            "plugin",
            "features",
            "app",
            "update",
            "doctor",
            "remote-control",
            "exec-server",
            "execpolicy",
            "migrate-rollouts",
            "migrate-nfs-db",
            "responses-api-proxy",
            "tcp-tunnel",
            "git-credential",
        ],
        interactive_commands: &["resume", "fork", "agents"],
        interactive_flags: &[
            "--oss",
            "--full-auto",
            "--approve-for-me",
            "--not-so-yolo",
            "--dangerously-bypass-approvals-and-sandbox",
            "--yolo",
            "--dangerously-bypass-hook-trust",
            "--search",
            "--no-alt-screen",
            "--no-daemon",
            "--strict-config",
            "--worktree",
            "--cloud",
            "--last",
            "--all",
            "--include-non-interactive",
        ],
        interactive_options: &[
            "-m",
            "--model",
            "-c",
            "--config",
            "-p",
            "--profile",
            "-s",
            "--sandbox",
            "-a",
            "--ask-for-approval",
            "-C",
            "--cd",
            "-i",
            "--image",
            "--add-dir",
            "--local-provider",
            "--enable",
            "--disable",
            "--env",
            "--remote",
            "--remote-auth-token-env",
        ],
        ..base(M::Interactive)
    };

    /// A positional query runs one-shot; `-i` starts the interactive interface with a prompt.
    pub const GEMINI: AgentModeGrammar = AgentModeGrammar {
        noninteractive_options: &["-v", "-p", "--prompt", "-l", "--list-extensions"],
        noninteractive_commands: &["mcp", "extensions"],
        interactive_flags: &["-y", "--yolo", "-d", "--debug", "-s", "--sandbox"],
        interactive_options: &[
            "-m",
            "--model",
            "-i",
            "--prompt-interactive",
            "--approval-mode",
            "--include-directories",
            "-e",
            "--extensions",
            "-r",
            "--resume",
            "--session-id",
        ],
        ..base(M::Noninteractive)
    };

    pub const CURSOR: AgentModeGrammar = AgentModeGrammar {
        noninteractive_options: &["-v", "-p", "--print", "--output-format"],
        noninteractive_commands: &[
            "login",
            "logout",
            "status",
            "whoami",
            "mcp",
            "update",
            "upgrade",
            "ls",
            "create-chat",
            "install-shell-integration",
            "uninstall-shell-integration",
            "help",
        ],
        interactive_commands: &["resume"],
        interactive_flags: &["-f", "--force"],
        interactive_options: &["-m", "--model", "--resume"],
        ..base(M::Interactive)
    };

    /// A positional argument is the project directory.
    pub const OPENCODE: AgentModeGrammar = AgentModeGrammar {
        noninteractive_options: &["-v"],
        noninteractive_commands: &[
            "run",
            "serve",
            "web",
            "acp",
            "auth",
            "models",
            "upgrade",
            "uninstall",
            "stats",
            "export",
            "import",
            "github",
            "mcp",
            "agent",
            "debug",
            "completion",
            "session",
            "pr",
        ],
        interactive_flags: &OPENCODE_FLAGS,
        interactive_options: &OPENCODE_OPTIONS,
        ..base(M::Interactive)
    };

    const OPENCODE_FLAGS: [&str; 3] = ["-c", "--continue", "--print-logs"];
    const OPENCODE_OPTIONS: [&str; 7] = [
        "-m",
        "--model",
        "-s",
        "--session",
        "--prompt",
        "--agent",
        "--log-level",
    ];

    /// MiMo Code, a shell around OpenCode 1.x: OpenCode's grammar plus the interactive options
    /// MiMo's 0.1.16 help adds. `--cors` is left out: it takes an array, which consumes every
    /// following non-option word, so a run carrying it stays unclassified.
    pub const MIMO: AgentModeGrammar = AgentModeGrammar {
        interactive_flags: &MIMO_FLAGS,
        interactive_options: &MIMO_OPTIONS,
        ..OPENCODE
    };

    const MIMO_FLAGS: [&str; 10] = joined(
        OPENCODE_FLAGS,
        [
            "--pure",
            "--mdns",
            "--no-auth",
            "--never-ask",
            "--trust",
            "--dangerously-skip-permissions",
            "--yolo",
        ],
    );
    const MIMO_OPTIONS: [&str; 10] =
        joined(OPENCODE_OPTIONS, ["--port", "--hostname", "--mdns-domain"]);

    /// `base` followed by `extra`, so a grammar that extends another lists only what it adds.
    /// `N` must be `A + B`; anything else fails to compile.
    const fn joined<const A: usize, const B: usize, const N: usize>(
        base: [&'static str; A],
        extra: [&'static str; B],
    ) -> [&'static str; N] {
        assert!(A + B == N);
        let mut all = [""; N];
        let mut index = 0;
        while index < A {
            all[index] = base[index];
            index += 1;
        }
        while index < N {
            all[index] = extra[index - A];
            index += 1;
        }
        all
    }

    pub const COPILOT: AgentModeGrammar = AgentModeGrammar {
        noninteractive_options: &["-v", "-p", "--prompt"],
        noninteractive_commands: &["help"],
        interactive_flags: &[
            "--allow-all-tools",
            "--allow-all-paths",
            "--continue",
            "--banner",
            "--screen-reader",
        ],
        interactive_optional_options: &["-r", "--resume"],
        interactive_options: &[
            "-i",
            "--interactive",
            "--model",
            "--agent",
            "--add-dir",
            "--allow-tool",
            "--deny-tool",
            "--log-level",
            "--log-dir",
            "--session-id",
        ],
        ..base(M::Unclassified)
    };

    /// With the options that Pi 1.12.0 itself asks to be kept when a conversation comes back, which
    /// would otherwise have other tools, resources or instructions, and those that say where its
    /// files lie.
    pub const PI: AgentModeGrammar = AgentModeGrammar {
        noninteractive_options: &["-v", "-p", "--print", "--mode"],
        interactive_flags: &[
            "-c",
            "--continue",
            "-r",
            "--resume",
            "--no-tools",
            "-nt",
            "--no-builtin-tools",
            "-nbt",
            "--no-extensions",
            "-ne",
            "--no-mcp",
            "--no-skills",
            "-ns",
            "--no-prompt-templates",
            "-np",
            "--no-themes",
            "--no-context-files",
            "-nc",
            "--approve",
            "-a",
            "--no-approve",
            "-na",
        ],
        interactive_options: &[
            "--model",
            "--provider",
            "--thinking",
            "--session",
            "--session-id",
            "--session-dir",
            "--agent-dir",
            "--models",
            "--tools",
            "-t",
            "--exclude-tools",
            "-xt",
            "--extension",
            "-e",
            "--skill",
            "--prompt-template",
            "--theme",
            "--system-prompt",
            "--append-system-prompt",
        ],
        ..base(M::Interactive)
    };

    /// Taken from `omp --help` 18.16.0, except `-v` and `--session`, which earlier grammars
    /// listed. A positional argument is an initial message; every listed command is a separate
    /// program, not the Agent's own interactive session.
    pub const OMP: AgentModeGrammar = AgentModeGrammar {
        noninteractive_options: &["-v", "-p", "--print", "--mode", "--export", "--alias"],
        noninteractive_commands: &[
            "acp",
            "agents",
            "anonymize",
            "auth",
            "auth-broker",
            "auth-gateway",
            "bench",
            "browser-relay",
            "cleanse",
            "clip",
            "collab",
            "commit",
            "completions",
            "compress",
            "config",
            "dry-balance",
            "find",
            "gallery",
            "gc",
            "git",
            "grep",
            "grievances",
            "if-bench",
            "images",
            "install",
            "join",
            "login",
            "models",
            "play",
            "plugin",
            "predict",
            "ps",
            "read",
            "render",
            "say",
            "search",
            "session",
            "setup",
            "share",
            "shell",
            "skill",
            "ssh",
            "stats",
            "stream",
            "tiny-models",
            "token",
            "toks",
            "ttsr",
            "update",
            "usage",
            "worktree",
        ],
        interactive_flags: &[
            "-c",
            "--continue",
            "--prewalk",
            "--no-prewalk",
            "--plan-yolo",
            "--allow-home",
            "--from-claude",
            "--from-codex",
            "--no-session",
            "--no-tools",
            "--no-lsp",
            "--no-pty",
            "--hide-thinking",
            "--advisor",
            "--external-thinking",
            "--no-extensions",
            "--no-skills",
            "--no-rules",
            "--no-context-files",
            "--no-title",
            "--auto-approve",
        ],
        interactive_optional_options: &["-r", "--resume"],
        interactive_options: &[
            "--model",
            "--smol",
            "--slow",
            "--plan",
            "--goal",
            "--prewalk-into",
            "--plan-yolo-into",
            "--provider",
            "--api-key",
            "--system-prompt",
            "--system-prompt-template",
            "--append-system-prompt",
            "--profile",
            "--cwd",
            "--config",
            "--add-dir",
            "--restore",
            "--session-dir",
            "--session",
            "--models",
            "--tools",
            "--thinking",
            "--service-tier",
            "--max-time",
            "--warn-cost",
            "--max-cost",
            "--approval-mode",
            "--hook",
            "-e",
            "--extension",
            "--skills",
            "--plugin-dir",
        ],
        ..base(M::Interactive)
    };

    /// `-r` is not listed: it is `--reasoning-effort` under `exec`.
    pub const DROID: AgentModeGrammar = AgentModeGrammar {
        noninteractive_options: &["-v"],
        noninteractive_commands: &["exec", "mcp"],
        interactive_optional_options: &["--resume"],
        ..base(M::Unclassified)
    };

    pub const HERMES: AgentModeGrammar = AgentModeGrammar {
        noninteractive_options: &["-q", "--query"],
        noninteractive_commands: &[
            "setup", "model", "config", "gateway", "update", "doctor", "version", "login", "tools",
        ],
        interactive_commands: &["chat"],
        interactive_options: &["-r", "--resume"],
        ..base(M::Unclassified)
    };

    pub const LETTA: AgentModeGrammar = AgentModeGrammar {
        noninteractive_options: &[
            "-v",
            "-p",
            "--print",
            "--prompt",
            "--json",
            "--stream-json",
            "--run",
            "--output-format",
            "--input-format",
        ],
        interactive_options: &["--conversation", "--conv", "-C", "--agent", "-a"],
        ..base(M::Unclassified)
    };

    pub const GROK: AgentModeGrammar = AgentModeGrammar {
        interactive_optional_options: &["-r", "--resume"],
        interactive_options: &["-s", "--session-id"],
        ..DEFAULT
    };

    pub const QODER: AgentModeGrammar = AgentModeGrammar {
        interactive_optional_options: &["-r", "--resume"],
        ..DEFAULT
    };

    pub const KIMI: AgentModeGrammar = AgentModeGrammar {
        interactive_optional_options: &["-S", "--session"],
        ..DEFAULT
    };

    // Flag and command lists are taken from `agy --help` and its changelog. Every entry appears
    // there except `-v` and `-V`, which neither lists, so those two stay unverified. `--hub` serves
    // a page for the browser instead of the terminal interface.
    pub const ANTIGRAVITY: AgentModeGrammar = AgentModeGrammar {
        noninteractive_options: &[
            "-v",
            "-V",
            "-p",
            "--print",
            "--prompt",
            "--disable-slash-commands",
            "--hub",
            "--input-format",
            "--json-schema",
            "--output-format",
            "--print-timeout",
        ],
        noninteractive_commands: &[
            "acp",
            "agent",
            "agents",
            "changelog",
            "conversations",
            "help",
            "install",
            "login",
            "logout",
            "mcp",
            "mic-serve",
            "models",
            "plugin",
            "plugins",
            "remote-control",
            "server",
            "update",
            "usage",
        ],
        interactive_flags: &[
            "-c",
            "--continue",
            "--dangerously-skip-permissions",
            "--new-project",
            "--remote-agent",
            "--remote-control",
            "--sandbox",
        ],
        interactive_optional_options: &["-i", "--prompt-interactive"],
        interactive_options: &[
            "--add-dir",
            "--agent",
            "--conversation",
            "--effort",
            "--log-file",
            "--mode",
            "--model",
            "--project",
            "--settings",
        ],
        ..base(M::Interactive)
    };

    pub const DEVIN: AgentModeGrammar = AgentModeGrammar {
        interactive_options: &["-r", "--resume"],
        ..DEFAULT
    };

    pub const CLINE: AgentModeGrammar = AgentModeGrammar {
        interactive_options: &["--id"],
        ..DEFAULT
    };

    pub const MINIMAX: AgentModeGrammar = AgentModeGrammar {
        interactive_optional_options: &["--session"],
        ..DEFAULT
    };

    /// `chat` is the local terminal UI (`tui --local`); `tui` attaches it to a Gateway session.
    pub const OPENCLAW: AgentModeGrammar = AgentModeGrammar {
        noninteractive_commands: &["attach", "config", "hooks", "mcp", "sessions"],
        interactive_commands: &["chat", "tui"],
        requires_command: true,
        interactive_flags: &["--local"],
        ..base(M::Unclassified)
    };
}

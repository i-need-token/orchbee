//! Each provider's program and the exact line that runs it in a conversation: the one a resume
//! types into a restored shell, and the one that opens an Agent again in the shell it exited in. It
//! builds input only; deciding whether to type it belongs to its caller, and the argument tokens come
//! from the Session's closed conversation id table.
use super::{prompt_line::run_token, prompt_readiness::MarkedShell};
use crate::session_coordinator::{qoder_program, resume_arguments};
use orchbee_server::{AgentResumeProvider, RetainedAgentSession};

/// The program of `provider`'s Agent that holds `conversation`, or that starts a new one. Each
/// resolves both in cmd and as a PowerShell application or external script, and as a command zsh,
/// bash and fish find on `PATH`; none is a cmd internal command or a generic name such as `agent`.
fn agent_program(provider: AgentResumeProvider, conversation: Option<&str>) -> &'static str {
    use AgentResumeProvider as P;
    match provider {
        P::ClaudeCode => "claude",
        P::Codex => "codex",
        P::Grok => "grok",
        P::OpenCode => "opencode",
        P::Kilo => "kilo",
        P::Mimo => "mimo",
        P::Cursor => "cursor-agent",
        P::QoderCli => conversation.map_or("qodercli", qoder_program),
        P::Antigravity => "agy",
        P::Droid => "droid",
        P::Kimi => "kimi",
        P::Letta => "letta",
        P::Devin => "devin",
        P::Hermes => "hermes",
        P::Pi => "pi",
        P::Omp => "omp",
        P::Gemini => "gemini",
        P::GitHubCopilot => "copilot",
        P::QwenCode => "qwen",
        P::Cline => "cline",
        P::MinimaxCode => "mcode",
        P::Mastracode => "mastracode",
        P::Kiro => "kiro-cli",
        P::Amp => "amp",
        P::Maki => "maki",
        P::Muse => "muse",
        P::AtomCode => "atomcode",
        P::CodeBuddy => "codebuddy",
        P::CommandCode => "command-code",
        P::DevEco => "deveco",
        P::Reasonix => "reasonix",
        P::Snow => "snow",
        P::Mothx => "mothx",
        P::Jcode => "jcode",
        P::OpenClaw => "openclaw",
        P::PrimeAgent => "prime-agent",
        P::Doubao => "doubao",
    }
}

/// Whether `shell` strips a run prefix and runs the line with its token: managed PowerShell, zsh,
/// bash and fish do; cmd takes the line bare.
pub(super) const fn takes_run_prefix(shell: MarkedShell) -> bool {
    shell.family().takes_run_mark()
}

/// The line that resumes `session`, with the argument tokens of [`resume_arguments`], which shares
/// one closed table with the reader of a running Agent's command line. A shell that stands
/// elsewhere goes to `directory` first; where it cannot be told to, the Agent starts where it
/// stands. `token` is as for [`line`].
pub(super) fn resuming(
    session: &RetainedAgentSession,
    directory: Option<&str>,
    shell: MarkedShell,
    token: Option<&str>,
) -> Option<String> {
    let program = agent_program(session.provider(), Some(session.session_id()));
    let words = words(program, &resume_arguments(session), shell)?;
    let there = directory.and_then(|directory| {
        orchbee_local_runtime::line_in_directory(shell.family(), directory, &words)
    });
    Some(orchbee_local_runtime::run_marked_line(
        there.as_deref().unwrap_or(&words),
        shell.family(),
        token,
    ))
}

/// The line that opens `provider`'s Agent again in the `shell` it exited in, with the inert
/// `options` its last run was started with: in `conversation`, or in a new one without it. Nothing
/// when the id is not one of the provider's or there is no entropy for a run token.
pub(super) fn reopening(
    provider: AgentResumeProvider,
    conversation: Option<&str>,
    options: Vec<String>,
    shell: MarkedShell,
) -> Option<String> {
    let arguments = match conversation {
        Some(id) => {
            resume_arguments(&RetainedAgentSession::new(provider, id)?.with_arguments(options))
        }
        None => options,
    };
    let token = if takes_run_prefix(shell) {
        Some(run_token()?)
    } else {
        None
    };
    let program = agent_program(provider, conversation);
    line(program, &arguments, shell, token.as_deref())
}

/// [The words](words) as typed into the shell. `token` is the run prefix's token and is given
/// exactly when the shell [takes one](takes_run_prefix): PowerShell's `<#orchbee-run:<token>#> `
/// comment, or zsh's, bash's and fish's `: orchbee-run:<token>; ` no-op, which the managed shells
/// strip: the run mark every typed line shares.
fn line(
    program: &'static str,
    arguments: &[String],
    shell: MarkedShell,
    token: Option<&str>,
) -> Option<String> {
    let words = words(program, arguments, shell)?;
    Some(orchbee_local_runtime::run_marked_line(
        &words,
        shell.family(),
        token,
    ))
}

/// The words that run an Agent's `program` with the inert tokens `arguments`. PowerShell resolves
/// the program as a typed line does, so the person's own alias or function of its name runs, and
/// single-quotes every argument token, so each reaches the program verbatim and none is read as a
/// parameter. cmd takes the tokens bare. zsh, bash and fish take the words as an Agent start types
/// them, through the shared POSIX quoting, so the person's own alias or function of the program's
/// name runs, as for a line they typed; every token is a plain word there. Nothing when a word
/// cannot be typed.
fn words(program: &'static str, arguments: &[String], shell: MarkedShell) -> Option<String> {
    Some(match shell {
        MarkedShell::ManagedPowerShell => {
            let mut words = vec![orchbee_local_runtime::windows_powershell_agent(program)];
            words.extend(arguments.iter().map(|argument| format!("'{argument}'")));
            words.join(" ")
        }
        MarkedShell::Cmd => {
            let mut words = vec![program];
            words.extend(arguments.iter().map(String::as_str));
            words.join(" ")
        }
        MarkedShell::ManagedZsh | MarkedShell::ManagedBash | MarkedShell::ManagedFish => {
            orchbee_local_runtime::posix_command_line(program, arguments)?
        }
    })
}

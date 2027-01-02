//! Where a resumable provider's command line carries a conversation id, as one closed table read in
//! both directions: the argument tokens a resume types after the program, and the options and
//! subcommands through which a running Agent's own command line binds the id it opened. Every typed
//! form is one of the read bindings, so a resumed run reads back the id it was given. The same
//! table picks the options a resume carries from the run that held the session, and reads the
//! command an Agent itself reports for coming back. It decides no capture: the capture rule admits
//! a read id only for the published run it was sampled from.

use orchbee_agent_observation_protocol::AgentReportProvider;
use orchbee_local_runtime::DataRoot;
use orchbee_server::{AgentResumeProvider, RetainedAgentSession};
use orchbee_terminal_protocol::TerminalResumeCommand;

#[cfg(test)]
mod tests;

/// The argument tokens that resume `session`, the only builder of them. The id is bound to a
/// value-taking option or a resume subcommand, so no grammar reads it as a prompt. An option whose
/// value is optional takes `--name=<id>`; a required-value option or a subcommand takes a separate
/// token, as does an option known to take one. Every token uses only `[A-Za-z0-9_=.:-]`; Letta's
/// stored `default:<agent>` key is split into its own options first. The session's carried options
/// follow, each an inert token.
pub(crate) fn resume_arguments(session: &RetainedAgentSession) -> Vec<String> {
    let mut tokens = id_arguments(session);
    tokens.extend_from_slice(session.arguments());
    tokens
}

fn id_arguments(session: &RetainedAgentSession) -> Vec<String> {
    use AgentResumeProvider as P;
    let id = session.session_id();
    let words = |words: &[&str]| words.iter().map(|word| (*word).to_owned()).collect();
    let separate = |option: &str| words(&[option, id]);
    match session.provider() {
        P::Codex | P::Mastracode | P::Muse => separate("resume"),
        P::ClaudeCode
        | P::Grok
        | P::Cursor
        | P::QoderCli
        | P::Droid
        | P::Gemini
        | P::GitHubCopilot
        | P::QwenCode => {
            vec![format!("--resume={id}")]
        }
        P::OpenCode | P::Kilo | P::Mimo | P::DevEco | P::Kimi | P::MinimaxCode => {
            vec![format!("--session={id}")]
        }
        P::Antigravity => separate("--conversation"),
        P::Letta => match id.strip_prefix("default:") {
            Some(agent) => words(&["--conversation", "default", "--agent", agent]),
            None => separate("--conversation"),
        },
        P::Devin
        | P::Hermes
        | P::Omp
        | P::AtomCode
        | P::CodeBuddy
        | P::CommandCode
        | P::Doubao
        | P::Jcode
        | P::Mothx
        | P::PrimeAgent
        | P::Reasonix => separate("--resume"),
        P::Pi => separate("--session"),
        P::Cline => separate("--id"),
        P::Maki => separate("-r"),
        P::Snow => separate("-c"),
        P::Amp => words(&["threads", "continue", id]),
        P::Kiro => words(&["chat", "--resume-id", id]),
        P::OpenClaw => words(&["tui", "--session", id]),
    }
}

/// How one provider's own command line binds a conversation id.
struct Binding {
    /// Options whose value is the id: a long one as `--name <id>` or `--name=<id>`, a short one as
    /// `-n <id>` only.
    options: &'static [&'static str],
    /// The first positional words, after which the next positional is the id; none where no word
    /// binds it.
    command: &'static [&'static str],
    /// Options that leave the process in another conversation than any bound id: continuing the
    /// latest one, opening a list of them, forking one or starting one in a place of its own.
    voiding: &'static [&'static str],
}

const fn options(options: &'static [&'static str], voiding: &'static [&'static str]) -> Binding {
    Binding {
        options,
        command: &[],
        voiding,
    }
}

const fn command(command: &'static [&'static str]) -> Binding {
    Binding {
        options: &[],
        command,
        voiding: &[],
    }
}

/// The closed table. It lists the forms each provider documents, the resume forms above, and the
/// launch-time `--session-id` an Agent start gives Grok, Gemini, Qwen Code, Copilot and Pi.
const fn binding(provider: AgentResumeProvider) -> Binding {
    use AgentResumeProvider as P;
    match provider {
        P::ClaudeCode => options(
            &["--resume", "-r", "--session-id"],
            &[
                "-c",
                "--continue",
                "--fork-session",
                "--from-pr",
                "--teleport",
                "-w",
                "--worktree",
                "--tmux",
            ],
        ),
        P::Codex => Binding {
            options: &[],
            command: &["resume"],
            voiding: &[
                "--last",
                "--all",
                "--include-non-interactive",
                "--worktree",
                "--env",
            ],
        },
        P::Grok => options(
            &["--resume", "-r", "--load", "--session-id", "-s"],
            &[
                "-c",
                "--continue",
                "--fork",
                "--fork-session",
                "-w",
                "--worktree",
            ],
        ),
        P::OpenCode | P::Kilo | P::Mimo | P::DevEco => options(
            &["--session", "-s"],
            &["-c", "--continue", "--fork", "--cloud-fork"],
        ),
        P::Cursor => options(
            &["--resume", "--new-session-id"],
            &["--continue", "-w", "--worktree"],
        ),
        P::Droid => Binding {
            options: &["--resume", "-r"],
            command: &["resume"],
            voiding: &["--last", "--fork", "-w", "--worktree"],
        },
        P::QoderCli => options(
            &["--resume", "-r", "--session-id"],
            &["-c", "--continue", "--fork-session", "--worktree"],
        ),
        P::Antigravity => options(
            &["--conversation", "--resume", "-r"],
            &["-c", "--continue", "--new-project"],
        ),
        P::Kimi => options(
            &["--session", "-S", "--resume", "-r"],
            &["-C", "--continue"],
        ),
        P::Letta => options(
            &["--conversation", "--conv", "-C"],
            &["-r", "--resume", "--new", "--new-agent", "--ephemeral"],
        ),
        P::Devin => options(&["--resume", "-r"], &["-c", "--continue"]),
        P::Hermes => options(
            &["--resume", "-r"],
            &["-c", "--continue", "-w", "--worktree"],
        ),
        P::Pi => options(
            &["--session", "--session-id"],
            &[
                "-c",
                "--continue",
                "-r",
                "--resume",
                "--fork",
                "--no-session",
            ],
        ),
        P::Omp => options(
            &["--resume", "-r", "--session"],
            &["-c", "--continue", "--from-claude", "--from-codex"],
        ),
        P::Gemini => options(
            &["--resume", "-r", "--session-id"],
            &["--session-file", "-w", "--worktree"],
        ),
        P::GitHubCopilot => options(
            &["--resume", "-r", "--session-id"],
            &["--continue", "--connect", "-w", "--worktree"],
        ),
        P::QwenCode => options(
            &["--resume", "-r", "--session-id"],
            &["-c", "--continue", "--fork-session", "--worktree"],
        ),
        P::Cline => options(&["--id"], &[]),
        P::MinimaxCode => options(&["--session"], &["-c", "--continue"]),
        P::Amp => command(&["threads", "continue"]),
        P::Mastracode | P::Muse => command(&["resume"]),
        P::AtomCode | P::Doubao => Binding {
            options: &["--resume"],
            command: &["resume"],
            voiding: &["-c", "--continue"],
        },
        P::CodeBuddy => options(
            &["--resume", "-r", "--session-id"],
            &[
                "-c",
                "--continue",
                "--fork-session",
                "--teleport",
                "-w",
                "--worktree",
                "--tmux",
                "--tmux-classic",
            ],
        ),
        P::Maki => options(
            &["--resume", "-r", "--session-id"],
            &["-c", "--continue", "--fork-session"],
        ),
        P::CommandCode => options(
            &["--resume", "-r", "--session"],
            &["-c", "--continue", "--fork-session"],
        ),
        P::PrimeAgent => options(&["--resume", "-r"], &["-c", "--continue", "--fork"]),
        P::Mothx => options(&["--resume", "-r", "--session"], &["-c", "--continue"]),
        P::Reasonix => options(&["--resume", "-r"], &["-c", "--continue"]),
        P::Kiro => options(&["--resume-id"], &["-r", "--resume", "--resume-picker"]),
        P::Jcode => options(&["--resume"], &[]),
        P::Snow => options(&["-c"], &["--c-yolo"]),
        P::OpenClaw => options(&["--session"], &[]),
    }
}

/// What an Agent itself told its terminal about coming back (OSC 7577).
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum Reported {
    /// It holds this conversation, carrying the options its command keeps.
    Conversation(RetainedAgentSession),
    /// It holds none yet.
    Nothing,
}

/// Oh My Pi's own option for coming back, whose value is the conversation's file.
const OMP_RESTORE: &str = "--restore";

/// The option by which `provider` names the file of its conversation where it reports a command.
const fn filed_by(provider: AgentResumeProvider) -> Option<&'static str> {
    match provider {
        AgentResumeProvider::Omp => Some(OMP_RESTORE),
        AgentResumeProvider::PrimeAgent => Some("--resume"),
        _ => None,
    }
}

/// What `command`, which a process of `provider` reported for coming back, says of its
/// conversation, and none where it names one in a way this table does not know. The program alone
/// names none. Only an id valid in the provider's grammar is ever taken from a command; the command
/// itself is never run.
pub(crate) fn reported_session(
    provider: AgentResumeProvider,
    command: Option<&TerminalResumeCommand>,
) -> Option<Reported> {
    let Some(command) = command else {
        return Some(Reported::Nothing);
    };
    let arguments = command.arguments.get(1..)?;
    if arguments.is_empty() {
        return Some(Reported::Nothing);
    }
    let session = if let Some(option) = filed_by(provider) {
        let mut words = arguments.iter().skip_while(|word| *word != option);
        if words.next().is_none() {
            return Some(Reported::Nothing);
        }
        RetainedAgentSession::new(provider, filed_id(words.next()?)?)?
    } else {
        command_line_session(provider, arguments)?
    };
    let options = carried_options(provider, arguments);
    Some(Reported::Conversation(session.with_arguments(options)))
}

/// The id in the name of a conversation's file, on either system: `<id>.jsonl`, or
/// `<time>_<id>.jsonl` as Oh My Pi has it.
fn filed_id(path: &str) -> Option<&str> {
    let name = path.rsplit(['/', '\\']).next()?;
    name.strip_suffix(".jsonl")?.rsplit('_').next()
}

/// Letta's agent option, which completes a bound `default` conversation into its stored
/// `default:<agent>` key.
const LETTA_AGENT: [&str; 2] = ["--agent", "-a"];

/// Options that belong to the start they were given at, which a resume never repeats: the first
/// message and what is attached to it, the name of the new conversation, and how a new checkout or
/// sandbox is made.
const START_OPTIONS: [&str; 20] = [
    "-i",
    "--interactive",
    "--prompt",
    "--prompt-interactive",
    "-q",
    "--query",
    "--query-file",
    "--prompt-file",
    "--goal",
    "--image",
    "--attachment",
    "--file",
    "--tui-initial-prompt",
    "--tui-prompt",
    "--computer-use",
    "-n",
    "--name",
    "--worktree-dir",
    "--worktree-branch",
    "--sandbox-new",
];

/// Options that send a header with every request, mostly a credential.
const HEADER_OPTIONS: [&str; 2] = ["-H", "--header"];

/// How the names of options and settings end whose value is a secret.
const SECRET_NAMES: [&str; 6] = [
    "api-key", "api_key", "apikey", "password", "secret", "token",
];

/// Whether `option`, an option with its value, holds a secret, as its value or in a setting
/// `name=value` it gives. None is ever saved or typed: an Agent that was given one on its command
/// line comes back without it.
fn holds_secret(option: &[String]) -> bool {
    let words = option.join("=");
    let Some((names, _value)) = words.rsplit_once('=') else {
        return false;
    };
    names.split('=').any(|name| {
        let named = name.to_ascii_lowercase();
        HEADER_OPTIONS.contains(&name) || SECRET_NAMES.iter().any(|end| named.ends_with(end))
    })
}

/// The commands of OpenClaw that stand for `tui` with this option, without its Gateway.
const OPENCLAW_LOCAL: (&str, [&str; 2]) = ("--local", ["chat", "terminal"]);

/// The options a resume of `provider` carries from `arguments`, the arguments after the program of
/// the interactive run that held the session: every option its mode grammar classifies as
/// interactive, with the value it takes, in order. It drops positionals, which are prompts or
/// subcommand words, everything after `--`, the options and flags through which the table above
/// binds or voids a conversation, those of that start alone, those that hold a secret, the settings
/// that Orchbee names to every run of Antigravity, and any option whose tokens are not inert
/// ([`RetainedAgentSession::valid_arguments`]), so `claude --model opus "fix it"` carries
/// `--model opus`. An option repeated with the same value is carried once, in its last place: the
/// person's alias or function adds its own again each time a resume runs it.
pub(crate) fn carried_options(provider: AgentResumeProvider, arguments: &[String]) -> Vec<String> {
    let Some(grammar) = AgentReportProvider::from_native_provider_id(provider.provider_id())
        .map(|provider| provider.registry_entry().grammar)
    else {
        return Vec::new();
    };
    let binding = binding(provider);
    let mut carried: Vec<Vec<String>> = Vec::new();
    let (local, commands) = OPENCLAW_LOCAL;
    if provider == AgentResumeProvider::OpenClaw
        && (arguments.first()).is_some_and(|first| commands.contains(&first.as_str()))
    {
        carried.push(vec![local.to_owned()]);
    }
    let mut index = 0;
    while let Some(argument) = arguments.get(index) {
        index += 1;
        if argument == "--" {
            break;
        }
        if argument.len() < 2 || !argument.starts_with('-') {
            continue;
        }
        let (name, inline) = match argument.split_once('=') {
            Some((name, value)) => (name, Some(value)),
            None => (argument.as_str(), None),
        };
        let bound = binding.options.contains(&name)
            || (provider == AgentResumeProvider::Letta && LETTA_AGENT.contains(&name))
            || (provider == AgentResumeProvider::Omp && name == OMP_RESTORE);
        let valued = grammar.takes_value(name);
        let rest = &arguments[index..];
        let value = match inline {
            Some(_) => &[],
            None if valued => grammar.value(name, rest),
            None if bound => {
                &rest[..usize::from(rest.first().is_some_and(|next| !next.starts_with('-')))]
            }
            None => &[],
        };
        index += value.len();
        let known = valued
            || grammar.interactive_optional_options.contains(&name)
            || (inline.is_none() && grammar.interactive_flags.contains(&name));
        if bound
            || !known
            || binding.voiding.contains(&name)
            || START_OPTIONS.contains(&name)
            || (valued && inline.is_none() && value.is_empty())
            || value
                .iter()
                .any(|value| DataRoot::is_antigravity_limits(value))
        {
            continue;
        }
        let option: Vec<String> = std::iter::once(argument).chain(value).cloned().collect();
        if RetainedAgentSession::valid_arguments(&option) && !holds_secret(&option) {
            carried.retain(|earlier| *earlier != option);
            carried.push(option);
        }
    }
    carried.concat()
}

/// The session `arguments`, the arguments after the program of an interactive run of `provider`,
/// bind on that command line: exactly one id bound through the table, and valid in the provider's
/// grammar. Other options skip the value their provider's mode grammar gives them, and nothing
/// after `--` is read. Zero or several bound ids, a voiding flag, a short option glued with `=`,
/// or an invalid id give none, never an error.
pub(crate) fn command_line_session(
    provider: AgentResumeProvider,
    arguments: &[String],
) -> Option<RetainedAgentSession> {
    let grammar = AgentReportProvider::from_native_provider_id(provider.provider_id())?
        .registry_entry()
        .grammar;
    let binding = binding(provider);
    let mut bound = Vec::new();
    let mut agents = Vec::new();
    let mut positionals = 0_usize;
    let mut commanded = !binding.command.is_empty();
    let mut index = 0;
    while let Some(argument) = arguments.get(index) {
        index += 1;
        if argument == "--" {
            break;
        }
        if argument.len() > 1 && argument.starts_with('-') {
            let (name, inline) = match argument.split_once('=') {
                Some((name, value)) => (name, Some(value)),
                None => (argument.as_str(), None),
            };
            if binding.voiding.contains(&name) {
                return None;
            }
            let agent = provider == AgentResumeProvider::Letta && LETTA_AGENT.contains(&name);
            if binding.options.contains(&name) || agent {
                let value = match inline {
                    Some(value) if name.starts_with("--") => Some(value.to_owned()),
                    Some(_) => return None,
                    None => match arguments.get(index) {
                        Some(next) if !next.starts_with('-') => {
                            index += 1;
                            Some(next.clone())
                        }
                        _ => None,
                    },
                };
                match value {
                    Some(value) if agent => agents.push(value),
                    Some(value) => bound.push(value),
                    None => {}
                }
            } else if inline.is_none() {
                index += grammar.value(name, &arguments[index..]).len();
            }
            continue;
        }
        match binding.command.get(positionals) {
            Some(word) => commanded &= argument == word,
            None if commanded && positionals == binding.command.len() => {
                bound.push(argument.clone());
            }
            None => {}
        }
        positionals += 1;
    }
    let [id] = bound.as_slice() else {
        return None;
    };
    let id = match (provider, agents.as_slice()) {
        (AgentResumeProvider::Letta, [agent]) if id == "default" => format!("default:{agent}"),
        _ => id.clone(),
    };
    RetainedAgentSession::new(provider, &id)
}

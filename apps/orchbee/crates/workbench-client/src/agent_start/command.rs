//! Literal launch text for the shell that types it, constructed before runtime admission.
use crate::agent_provider::{chooses_session, executable, launch_arguments, launch_session_option};
use orchbee_agent_observation_protocol::AgentRunToken;
use orchbee_workbench_protocol::{AgentStartSelector, UserAgentLaunch};

/// The shell a start's line is typed into, as the Host's launch record names it.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Shell {
    /// Managed PowerShell, which strips a run prefix and echoes its token.
    Powershell,
    /// A marked cmd.
    Cmd,
    /// Managed zsh, bash or fish, which strip a run prefix and echo its token.
    Posix,
}

impl Shell {
    /// The family of line this platform's shells read, for the budget check before any effect:
    /// a Windows Host starts PowerShell or cmd, a macOS or Linux Host zsh, bash or fish.
    const NATIVE: Self = if cfg!(windows) {
        Self::Cmd
    } else {
        Self::Posix
    };
}

/// The line that starts `provider` in `shell`: its command, or `edition`, that of its other edition
/// where the machine has only that one; its fixed launch arguments, then its launch session option
/// with `session`, when given and the provider has one, then `args`. It is the line the Server
/// composes for a new terminal's shell, so the person's own alias or function of the command's name
/// applies to both.
pub(super) fn launch(
    provider: &str,
    edition: Option<&str>,
    args: &[String],
    session: Option<&str>,
    shell: Shell,
) -> Option<String> {
    let program = edition.or_else(|| executable(provider))?;
    let arguments = arguments(provider, args, session);
    match shell {
        Shell::Powershell => {
            orchbee_local_runtime::windows_powershell_agent_start_line(program, &arguments)
        }
        Shell::Cmd => orchbee_local_runtime::windows_cmd_agent_start_line(program, &arguments),
        Shell::Posix => orchbee_local_runtime::posix_command_line(program, &arguments),
    }
    .filter(|text| text.len() <= TYPED_LIMIT)
}

/// Launch text is typed into an existing shell; every shell keeps cmd.exe's smaller limit.
const TYPED_LIMIT: usize = 8000;

fn arguments(provider: &str, args: &[String], session: Option<&str>) -> Vec<String> {
    let session = session.and_then(|id| Some([launch_session_option(provider)?, id]));
    launch_arguments(provider)
        .iter()
        .chain(session.iter().flatten())
        .map(|arg| (*arg).to_owned())
        .chain(args.iter().cloned())
        .collect()
}

/// Options that add up when given twice, so the start's own never replace the person's.
const CUMULATIVE: &[&str] = &[
    "-c",
    "--config",
    "-i",
    "--image",
    "--add-dir",
    "--allow",
    "--allow-tool",
    "--allowed-tools",
    "--allowedTools",
    "--deny",
    "--deny-tool",
    "--disable",
    "--disallowed-tools",
    "--disallowedTools",
    "--enable",
    "--mcp-config",
    "--plugin-dir",
];

/// The arguments of one start: the person's launch settings for the provider, then `own`, the
/// start's own, which win. A single-valued option `own` gives leaves the settings with its value,
/// since Codex refuses one given twice, and `own` naming a permission option turns the
/// unattended-approvals preference off, as it does within the settings. Nothing after `--` is an
/// option, so `own` goes before one the settings hold.
pub(super) fn with_settings(
    provider: AgentStartSelector,
    settings: &UserAgentLaunch,
    own: &[String],
) -> Result<Vec<String>, &'static str> {
    let configured = UserAgentLaunch {
        yolo: settings.yolo && !provider.overrides_yolo(own),
        arguments: settings.arguments.clone(),
    }
    .extra_arguments(provider)?;
    let given: Vec<&str> = own
        .iter()
        .take_while(|word| *word != "--")
        .filter_map(|word| option_name(provider, word))
        .filter(|name| !CUMULATIVE.contains(name))
        .collect();
    let mut arguments = Vec::with_capacity(configured.len() + own.len());
    let mut words = configured.into_iter().peekable();
    while let Some(word) = words.next_if(|word| word != "--") {
        if option_name(provider, &word).is_none_or(|name| !given.contains(&name)) {
            arguments.push(word);
        } else if !word.contains('=') {
            // The option's value, unless it takes none and another option follows.
            words.next_if(|value| !value.starts_with('-'));
        }
    }
    arguments.extend_from_slice(own);
    arguments.extend(words);
    Ok(arguments)
}

/// The option `word` names, without an inline value and in its long spelling where a provider
/// takes both; nothing when it is no option.
fn option_name(provider: AgentStartSelector, word: &str) -> Option<&str> {
    if !word.starts_with('-') || word == "-" {
        return None;
    }
    let name = word.split_once('=').map_or(word, |(name, _)| name);
    Some(match (provider.agent().id(), name) {
        ("codex", "-p") => "--profile",
        ("codex", "-s") => "--sandbox",
        ("codex", "-a") => "--ask-for-approval",
        ("codex", "-C") => "--cd",
        (_, "-m") => "--model",
        (_, name) => name,
    })
}

/// A fresh conversation id for one start of `provider` with `args`: a random version-4 UUID in
/// lowercase hyphenated form when the provider takes one at launch and `args` choose no
/// conversation, else none. Nothing when entropy is unavailable, which starts without one rather
/// than with a predictable id.
pub(super) fn launch_session(provider: &str, args: &[String]) -> Option<String> {
    if !takes_session(provider, args) {
        return None;
    }
    let mut bytes = [0_u8; 16];
    getrandom::fill(&mut bytes).ok()?;
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    let hex = format!("{:032x}", u128::from_be_bytes(bytes));
    Some(format!(
        "{}-{}-{}-{}-{}",
        &hex[..8],
        &hex[8..12],
        &hex[12..16],
        &hex[16..20],
        &hex[20..]
    ))
}

fn takes_session(provider: &str, args: &[String]) -> bool {
    launch_session_option(provider).is_some() && !chooses_session(provider, args)
}

/// Whether this platform's launch text fits, with room for the id a start may add. The person's
/// launch settings are read later and count then.
pub(super) fn fits(provider: &str, args: &[String]) -> bool {
    const SLOT: &str = "00000000-0000-4000-8000-000000000000";
    launch(
        provider,
        None,
        args,
        takes_session(provider, args).then_some(SLOT),
        Shell::NATIVE,
    )
    .is_some()
}

/// `text` as typed, marked with `run_token` for a shell that strips the mark: managed
/// PowerShell's `<#orchbee-run:<token>#> ` comment, or managed zsh's, bash's and fish's
/// `: orchbee-run:<token>; ` no-op (`orchbee.zsh`, `orchbee.bash`, `orchbee.fish`). Either shell
/// runs the command with that token, echoes it in the command's start and finish marks, and keeps
/// neither form in the person's history. A marked PowerShell without the managed wrapper reads its
/// prefix as a block comment, and zsh, bash or fish without it run the no-op first; both then run
/// the command unchanged. cmd gets no mark.
pub(super) fn typed_line(text: &str, shell: Shell, run_token: Option<&AgentRunToken>) -> String {
    match (run_token, shell) {
        (Some(token), Shell::Powershell) => format!("<#orchbee-run:{token}#> {text}"),
        (Some(token), Shell::Posix) => format!(": orchbee-run:{token}; {text}"),
        (_, Shell::Powershell | Shell::Cmd | Shell::Posix) => text.to_owned(),
    }
}

#[cfg(test)]
mod tests;

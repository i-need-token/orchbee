//! The environment a retained child on macOS and Linux takes from its parent. Every Server, Worker,
//! Host and Keeper starts with it, and a terminal inherits its Host's under what its launch and the
//! person's shell set, so what is left out here reaches no terminal.
use std::ffi::{OsStr, OsString};

/// The variables that mark a run of Claude Code: what it sets for the commands it runs, and what an
/// app that hosts it or an editor beside it sets for it. A `claude` that inherits them takes itself
/// for a part of that run: its requests go out under the run's entry point, so Anthropic counts them
/// as the Agent SDK's, and it can leave signing in to that run's host. A Session outlives the run
/// that started it, so nothing the Session starts receives them. None is a setting a person chooses:
/// those share the prefix, such as `CLAUDE_CODE_USE_BEDROCK` and `CLAUDE_CONFIG_DIR`, and stay.
const CLAUDE_RUN_VARIABLES: [&str; 25] = [
    "AI_AGENT",
    "CLAUDECODE",
    "CLAUDE_AGENT_SDK_CLIENT_APP",
    "CLAUDE_AGENT_SDK_VERSION",
    "CLAUDE_CODE_CHILD_NOTES_DIR",
    "CLAUDE_CODE_CHILD_SESSION",
    "CLAUDE_CODE_DESKTOP_APP_VERSION",
    "CLAUDE_CODE_ENTRYPOINT",
    "CLAUDE_CODE_EXECPATH",
    "CLAUDE_CODE_HOST_SESSION_ID",
    "CLAUDE_CODE_LAUNCHED_BY_SESSION_IDS",
    "CLAUDE_CODE_MESSAGING_SOCKET",
    "CLAUDE_CODE_MESSAGING_TOKEN",
    "CLAUDE_CODE_PERSONS_COREDUMP_FILTER",
    "CLAUDE_CODE_PROVIDER_MANAGED_BY_HOST",
    "CLAUDE_CODE_SESSION_ATTENDED",
    "CLAUDE_CODE_SESSION_ID",
    "CLAUDE_CODE_SSE_PORT",
    "CLAUDE_CODE_STARTER_HOLDS_CHAT_TEXT",
    "CLAUDE_CODE_STARTER_MAY_HOLD_CONNECTOR_FILE",
    "CLAUDE_CODE_STARTER_READS_FOLDER_SETTINGS",
    "CLAUDE_CODE_STARTER_SAVES_NOTHING",
    "CLAUDE_EFFORT",
    "CLAUDE_PID",
    "CLAUDE_PROJECT_DIR",
];

/// What a run also sets for its commands under a name of another program, with the value it sets.
/// Any other value, or the same one without `CLAUDECODE` beside it, is the person's and stays. In a
/// terminal `GIT_EDITOR=true` ends every `git commit` without a message, since no editor opens.
const CLAUDE_RUN_VALUES: [(&str, &str); 3] = [
    ("COREPACK_ENABLE_AUTO_PIN", "0"),
    ("GIT_EDITOR", "true"),
    ("NoDefaultCurrentDirectoryInExePath", "1"),
];

/// What a child receives of `inherited`, its parent's variables: neither spelling of the relaunch
/// protocol's, which only a launcher's own Client may read, and no mark of a Claude Code run. `path`
/// replaces `PATH` when given.
pub(super) fn for_child(
    inherited: impl Iterator<Item = (OsString, OsString)>,
    path: Option<&OsStr>,
) -> Vec<(OsString, OsString)> {
    let relaunch = crate::RELAUNCH_PROTOCOL_VARIABLE;
    let inherited: Vec<_> = inherited.collect();
    let in_run = inherited.iter().any(|(name, _)| name == "CLAUDECODE");
    let set_by_run = |name: &OsStr, value: &OsStr| {
        in_run
            && CLAUDE_RUN_VALUES
                .iter()
                .any(|(run, set)| name == *run && value == *set)
    };
    inherited
        .into_iter()
        .filter(|(name, value)| {
            !relaunch.is(name)
                && !CLAUDE_RUN_VARIABLES.iter().any(|mark| name == *mark)
                && !set_by_run(name, value)
                && (path.is_none() || name != "PATH")
        })
        .chain(path.map(|path| ("PATH".into(), path.to_owned())))
        .collect()
}

#[cfg(test)]
mod tests;

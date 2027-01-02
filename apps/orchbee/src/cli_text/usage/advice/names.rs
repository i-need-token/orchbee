//! What people and Agents type for the commands, options and values this grammar spells differently,
//! and the commands earlier releases had. Every entry is advice after a refusal: none is accepted.

/// A command path that a release dropped. An Agent that still types it learned an earlier one.
pub(in crate::cli_text::usage) struct Dropped {
    pub(in crate::cli_text::usage) path: &'static str,
    /// The first release without it.
    pub(in crate::cli_text::usage) release: &'static str,
    /// The command that does the same now.
    pub(in crate::cli_text::usage) now: Option<&'static str>,
}

pub(super) const DROPPED: &[Dropped] = &[
    Dropped {
        path: "agent integration",
        release: "0.1.0-beta.20",
        now: None,
    },
    Dropped {
        path: "agent rename",
        release: "0.1.0-beta.20",
        now: Some("panel rename"),
    },
    Dropped {
        path: "agent resolve",
        release: "0.1.0-beta.20",
        now: Some("agent get"),
    },
];

/// Names of commands, by the path they stand after, `""` for none: the names, then the commands they
/// most likely mean, best first. A name without a command gets no advice, not even a close spelling.
pub(super) const COMMANDS: &[(&str, &[&str], &[&str])] = &[
    (
        "",
        &["skill", "guide", "docs", "manual", "man"],
        &["--skill"],
    ),
    ("", &["version"], &["--version"]),
    (
        "",
        &["hosts", "computers", "remote", "remotes", "ssh"],
        &["machine list"],
    ),
    ("", &["repo", "repos", "repositories"], &["repository list"]),
    ("", &["whoami", "current", "self"], &["panel current"]),
    // What it would end is not told by the word alone, and may be the whole Session.
    ("", &["stop", "exit", "quit"], &[]),
    (
        "agent",
        &[
            "run", "spawn", "launch", "new", "create", "add", "open", "exec",
        ],
        &["agent start"],
    ),
    (
        "agent",
        &[
            "message", "msg", "tell", "ask", "reply", "answer", "say", "write", "notify",
        ],
        &["agent send"],
    ),
    (
        "agent",
        &["output", "logs", "log", "screen", "result", "show"],
        &["agent read"],
    ),
    ("agent", &["ps", "names", "all"], &["agent list"]),
    (
        "agent",
        &[
            "stop",
            "kill",
            "close",
            "end",
            "terminate",
            "delete",
            "remove",
            "rm",
        ],
        &["panel close"],
    ),
    ("agent", &["name", "title", "label"], &["panel rename"]),
    ("agent", &["join", "await", "watch"], &["agent wait"]),
    ("agent", &["key", "keys", "press"], &["agent send-keys"]),
    ("terminal", &["exec", "execute"], &["terminal run"]),
    (
        "terminal",
        &["write", "type", "input", "paste", "send-keys", "keys"],
        &["terminal send"],
    ),
    (
        "terminal",
        &["output", "logs", "log", "capture", "screen"],
        &["terminal read"],
    ),
    ("terminal", &["wait"], &["terminal wait-output"]),
    (
        "terminal",
        &["create", "new", "add", "open", "split"],
        &["panel split", "tab create", "panel create-terminal"],
    ),
    ("terminal", &["rename", "label"], &["panel rename"]),
    (
        "panel",
        &["create", "new", "add", "open"],
        &["panel split", "tab create"],
    ),
    ("panel", &["zoom", "fullscreen"], &["panel maximize"]),
    (
        "panel",
        &["send", "write", "input", "send-keys"],
        &["terminal send"],
    ),
    ("panel", &["run", "exec"], &["terminal run"]),
    (
        "panel",
        &["read", "output", "logs", "capture"],
        &["terminal read"],
    ),
    (
        "machine",
        &["get", "status", "show", "info"],
        &["machine list"],
    ),
    ("server", &["get", "status", "info"], &["status"]),
    ("client", &["status", "info"], &["status"]),
    (
        "session",
        &["get", "status", "show", "info"],
        &["session list"],
    ),
    ("session", &["start", "open"], &["session attach"]),
];

/// Names of the verbs most families share: the names, then the verbs, of which the first that the
/// family has is meant.
pub(super) const VERBS: &[(&[&str], &[&str])] = &[
    (
        &["close", "delete", "remove", "rm", "kill", "destroy"],
        &["close", "remove", "delete"],
    ),
    (&["new", "add", "open"], &["create"]),
    (&["ls"], &["list"]),
    (&["show", "info", "status"], &["get"]),
];

/// The families whose command a verb that names none most likely means, in this order.
pub(super) const VERB_FAMILIES: [&str; 5] = ["agent", "terminal", "panel", "workspace", "machine"];

/// Names of options, by the command they are typed on, `""` for any: the names, then the option.
pub(super) const OPTIONS: &[(&str, &[&str], &str)] = &[
    (
        "agent start",
        &["--prompt", "--message", "--text", "--instructions", "-p"],
        "--task",
    ),
    (
        "agent start",
        &["--file", "--prompt-file", "--message-file"],
        "--task-file",
    ),
    ("agent start", &["--title", "--label"], "--name"),
    ("agent start", &["--workspace", "--tab"], "--panel"),
    ("agent start", &["--wait"], "--wait-ready"),
    ("worktree create", &["--repo", "--repos"], "--repository"),
    (
        "worktree create",
        &["--into", "--add-to"],
        "--into-workspace",
    ),
    (
        "repository list",
        &["--search", "--filter", "--query", "--branch", "--branches"],
        "--match",
    ),
    ("", &["--name", "--title"], "--label"),
    (
        "",
        &[
            "--dir",
            "--directory",
            "--workdir",
            "--folder",
            "--path",
            "-C",
        ],
        "--cwd",
    ),
    ("", &["--host", "--computer", "--remote"], "--machine"),
    (
        "",
        &["--for", "--state", "--status", "--condition"],
        "--until",
    ),
    ("", &["--tail", "--last", "-n"], "--lines"),
    ("", &["--json"], "--format json"),
];

/// Names of keys: the names, then the key.
pub(super) const KEYS: &[(&[&str], &str)] = &[
    (&["return", "cr", "ret"], "enter"),
    (&["esc"], "escape"),
    (&["bs", "bspace"], "backspace"),
    (&["del"], "delete"),
    (&["ins"], "insert"),
    (&["spacebar"], "space"),
    (&["arrow-up", "arrowup", "uparrow", "up-arrow"], "up"),
    (
        &["arrow-down", "arrowdown", "downarrow", "down-arrow"],
        "down",
    ),
    (
        &["arrow-left", "arrowleft", "leftarrow", "left-arrow"],
        "left",
    ),
    (
        &["arrow-right", "arrowright", "rightarrow", "right-arrow"],
        "right",
    ),
    (&["pageup", "pgup", "ppage"], "page-up"),
    (&["pagedown", "pgdn", "pgdown", "npage"], "page-down"),
    (&["backtab", "btab", "shift-tab", "s-tab"], "shift+tab"),
];

/// Ways to write a modifier in front of a key: the ways, then the modifier.
const MODIFIERS: &[(&[&str], &str)] = &[
    (
        &["ctrl+", "ctrl-", "control+", "control-", "c-", "^"],
        "ctrl+",
    ),
    (&["alt+", "alt-", "option+", "m-"], "alt+"),
    (&["shift+", "shift-"], "shift+"),
];

/// The key name `typed` most likely means, before the grammar admits it.
pub(super) fn key(typed: &str) -> String {
    let named = |word: &str| {
        KEYS.iter()
            .find(|(names, _)| names.contains(&word))
            .map(|(_, key)| (*key).to_owned())
    };
    let mut rest = typed.to_ascii_lowercase();
    let mut key = String::new();
    loop {
        if let Some(name) = named(&rest) {
            return key + &name;
        }
        let modifier = MODIFIERS.iter().find_map(|(ways, modifier)| {
            let after = ways.iter().find_map(|way| rest.strip_prefix(way))?;
            (!after.is_empty()).then(|| (*modifier, after.to_owned()))
        });
        let Some((modifier, after)) = modifier else {
            return key + &rest;
        };
        key += modifier;
        rest = after;
    }
}

/// Names of the conditions of `agent wait --until`: the names, then the condition.
pub(super) const UNTIL: &[(&[&str], &str)] = &[
    (
        &["finished", "finish", "complete", "completed", "success"],
        "done",
    ),
    (&["ready"], "idle"),
    (&["running", "busy", "active", "started"], "working"),
    (&["waiting", "question", "input"], "blocked"),
    (&["exited", "gone", "closed", "stopped"], "ended"),
];

/// `typed` in milliseconds, where it is a number with a unit.
pub(super) fn milliseconds(typed: &str) -> Option<u64> {
    let digits = typed.len()
        - typed
            .trim_start_matches(|digit: char| digit.is_ascii_digit())
            .len();
    let (number, unit) = typed.split_at(digits);
    let unit = match unit.trim_start().to_ascii_lowercase().as_str() {
        "ms" => 1,
        "s" | "sec" | "secs" | "second" | "seconds" => 1_000,
        "m" | "min" | "mins" | "minute" | "minutes" => 60_000,
        "h" | "hour" | "hours" => 3_600_000,
        _ => return None,
    };
    number.parse::<u64>().ok()?.checked_mul(unit)
}

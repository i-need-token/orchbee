//! Recognizer and script checks against Antigravity CLI 1.5.32 screens recorded at 80, 120 and 200
//! columns in both render modes; a `usage-` recording also shows the usage row agy draws under
//! its footer in some sessions. Each recording keeps agy's live block as agy drew it, with names,
//! paths and answers replaced by made-up ones; every row above the block is made-up history.
//! `interrupted-120-full` keeps a log line agy's runtime printed into the prompt box after the
//! message agy put back; `usage-stop-line-120-full` is `usage-interrupted-120-full` with the prompt
//! row a live run showed when agy drew that message over the line, printed first.
mod screens;
mod scripts;

use super::Capture;

macro_rules! recorded {
    ($($name:literal),* $(,)?) => {
        &[$(($name, include_str!(concat!("tests/screens/antigravity-", $name, ".txt")))),*]
    };
}

/// The log line agy's runtime prints where the cursor stands when a stopped turn's request ends.
const STOP_LINE: &str = "2026/12/16 16:30:31 Error context canceled by user";

/// Every recording by its name: the surface, the width and the render mode.
const RECORDED: &[(&str, &str)] = recorded![
    "command-120-full",
    "command-120-normal",
    "command-200-full",
    "command-200-normal",
    "command-80-full",
    "command-80-normal",
    "command-strict-120-full",
    "command-strict-120-normal",
    "command-strict-200-full",
    "command-strict-200-normal",
    "command-strict-80-full",
    "command-strict-80-normal",
    "compacting-120-full",
    "compacting-120-normal",
    "compacting-200-normal",
    "compacting-80-normal",
    "create-file-120-full",
    "create-file-120-normal",
    "create-file-200-full",
    "create-file-200-normal",
    "create-file-80-full",
    "create-file-80-normal",
    "draft-120-full",
    "draft-120-normal",
    "draft-200-full",
    "draft-200-normal",
    "draft-80-full",
    "draft-80-normal",
    "error-120-normal",
    "idle-120-full",
    "idle-120-normal",
    "idle-200-full",
    "idle-200-normal",
    "idle-80-full",
    "idle-80-normal",
    "interrupted-120-full",
    "interrupted-120-normal",
    "interrupted-200-full",
    "interrupted-200-normal",
    "interrupted-80-full",
    "interrupted-80-normal",
    "question-120-full",
    "question-120-normal",
    "question-200-full",
    "question-200-normal",
    "question-80-full",
    "question-80-normal",
    "queued-120-full",
    "queued-120-normal",
    "queued-200-full",
    "queued-200-normal",
    "queued-80-full",
    "queued-80-normal",
    "rewind-armed-120-normal",
    "rewind-armed-200-normal",
    "rewind-armed-80-normal",
    "slash-menu-120-full",
    "slash-menu-120-normal",
    "slash-menu-200-full",
    "slash-menu-200-normal",
    "slash-menu-80-full",
    "slash-menu-80-normal",
    "subagent-120-full",
    "subagent-120-normal",
    "subagent-200-full",
    "subagent-200-normal",
    "subagent-80-full",
    "subagent-80-normal",
    "trust-120-full",
    "trust-120-normal",
    "trust-200-full",
    "trust-200-normal",
    "trust-80-full",
    "trust-80-normal",
    "usage-command-strict-120-full",
    "usage-command-strict-120-normal",
    "usage-command-strict-200-full",
    "usage-command-strict-200-normal",
    "usage-command-strict-80-full",
    "usage-command-strict-80-normal",
    "usage-create-file-120-full",
    "usage-create-file-120-normal",
    "usage-create-file-200-full",
    "usage-create-file-200-normal",
    "usage-create-file-80-full",
    "usage-create-file-80-normal",
    "usage-draft-120-full",
    "usage-draft-120-normal",
    "usage-draft-200-full",
    "usage-draft-200-normal",
    "usage-draft-80-full",
    "usage-draft-80-normal",
    "usage-idle-120-full",
    "usage-idle-120-normal",
    "usage-idle-200-full",
    "usage-idle-200-normal",
    "usage-idle-80-full",
    "usage-idle-80-normal",
    "usage-interrupted-120-full",
    "usage-interrupted-120-normal",
    "usage-interrupted-200-full",
    "usage-interrupted-200-normal",
    "usage-interrupted-80-normal",
    "usage-question-120-full",
    "usage-question-120-normal",
    "usage-question-200-full",
    "usage-question-200-normal",
    "usage-question-80-full",
    "usage-question-80-normal",
    "usage-queued-120-full",
    "usage-queued-120-normal",
    "usage-queued-200-full",
    "usage-queued-200-normal",
    "usage-queued-80-full",
    "usage-queued-80-normal",
    "usage-rewind-armed-120-full",
    "usage-rewind-armed-120-normal",
    "usage-rewind-armed-200-full",
    "usage-rewind-armed-200-normal",
    "usage-rewind-armed-80-full",
    "usage-rewind-armed-80-normal",
    "usage-stop-line-120-full",
    "usage-working-120-full",
    "usage-working-120-normal",
    "usage-working-200-full",
    "usage-working-200-normal",
    "usage-working-80-full",
    "usage-working-80-normal",
    "usage-write-in-120-full",
    "usage-write-in-200-full",
    "usage-write-in-80-full",
    "usage-write-in-typed-120-full",
    "usage-write-in-typed-200-full",
    "usage-write-in-typed-80-full",
    "working-120-full",
    "working-120-normal",
    "working-200-full",
    "working-200-normal",
    "working-80-full",
    "working-80-normal",
    "write-in-120-normal",
    "write-in-200-normal",
    "write-in-80-normal",
    "write-in-typed-120-normal",
];

/// A recording's screen: its first line is `size=CxR cursor=X,Y`, then one line per row.
fn capture(text: &str) -> Capture {
    let mut lines = text.lines();
    let head = lines.next().unwrap_or_default();
    let number = |key: &str, at: usize| -> u16 {
        head.split(' ')
            .find_map(|part| part.strip_prefix(key))
            .and_then(|value| value.split([',', 'x']).nth(at))
            .and_then(|value| value.parse().ok())
            .unwrap_or_else(|| panic!("recording header {head}"))
    };
    let rows: Vec<String> = lines.map(str::to_owned).collect();
    assert_eq!(
        rows.len(),
        usize::from(number("size=", 1)),
        "rows of {head}"
    );
    Capture {
        generation: 1,
        revision: 1,
        columns: number("size=", 0),
        rows,
        cursor: Some((number("cursor=", 0), number("cursor=", 1))),
    }
}

/// The recording `name`.
fn recording(name: &str) -> Capture {
    RECORDED
        .iter()
        .find(|(found, _)| *found == name)
        .map(|(_, text)| capture(text))
        .unwrap_or_else(|| panic!("no recording {name}"))
}

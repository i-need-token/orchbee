//! Recognizer and script checks against Antigravity CLI 1.5.32 screens recorded at 48, 80, 120 and
//! 200 columns in both render modes; a `usage-` recording also shows a status line of the person's
//! own under agy's footer, which tells the usage there. Each recording keeps agy's live block as agy drew it, with names,
//! paths and answers replaced by made-up ones; every row above the block is made-up history.
//! `interrupted-120-full` keeps a log line agy's runtime printed into the prompt box after the
//! message agy put back; `usage-stop-line-120-full` is `usage-interrupted-120-full` with the prompt
//! row a live run showed when agy drew that message over the line, printed first; and
//! `usage-compact-stop-line-120-full` keeps that line after a cancelled compaction. The `page-`
//! recordings show a sub-agent's own page, `page-request-left` as agy 1.6.1 draws it, and the `models` ones agy's list of models, which agy
//! draws the same in both modes. The `own-` recordings show pages of agy 1.6.0's own, each named by
//! the command that opens it, with their titles and key hints as agy draws them in both modes and
//! what each page shows made up, and the `own-setup-` ones the two pages of agy 1.6.2's first run.
//! The `side-` recordings show a side question agy 1.6.1 answers above the prompt box in full
//! mode, with made-up questions and agy's own answers to them. `retrying` and `error-wrapped` show
//! what agy 1.6.2 says of a model's service that answers with errors, and the ones at 100 and 160
//! columns how it draws long commands and windows of 16 rows. `subagent-beside`, `subagent-path`,
//! `subagent-script` and `subagent-stopped` show a sub-agent's request as agy 1.6.2 draws it. The
//! `vim-` recordings show agy 1.6.2 with its Vim editing and its usage indicators on, and the
//! `view` ones its Agent View. The `-outside` and `-reason` ones show how agy 1.6.3 says why it asks:
//! for a file outside the workspace, and what a hook of the person's says, in one line or in several.
//! `several-review` shows the key agy 1.6.4 names below a question while a file waits for a review,
//! and `survey` the survey agy 1.6.1 shows by itself. `queued-key` shows agy 1.6.7's words for a
//! message that waits, and the ones at 140 columns how it writes its key hints. The `eligibility`
//! ones show how agy 1.6.4 refuses each message before it asks its model, as it could not reach the
//! service that says whether the account may use it.
mod agent_view;
mod back;
mod control_c;
mod exit;
mod prompt;
mod screen_rows;
mod screens;
mod scripts;
mod status_line;

use orchbee_terminal_protocol::TerminalTextStyle;

use super::{Capture, Screen};

macro_rules! recorded {
    ($($name:literal),* $(,)?) => {
        &[$(($name, include_str!(concat!("tests/screens/antigravity-", $name, ".txt")))),*]
    };
}

/// The log line agy's runtime prints where the cursor stands when a stopped turn's request ends.
const STOP_LINE: &str = "2026/12/16 16:30:31 Error context canceled by user";

/// Every recording by its name: the surface, the width and the render mode.
const RECORDED: &[(&str, &str)] = recorded![
    "accept-edits-120-full",
    "accept-edits-120-normal",
    "accept-edits-200-full",
    "accept-edits-200-normal",
    "accept-edits-48-full",
    "accept-edits-48-normal",
    "accept-edits-80-full",
    "accept-edits-80-normal",
    "accept-edits-effort-80-full",
    "accept-edits-queued-48-full",
    "accept-edits-queued-80-full",
    "access-outside-120-full",
    "access-outside-long-48-full",
    "access-reason-48-full",
    "background-48-normal",
    "background-80-full",
    "clear-menu-48-normal",
    "clear-menu-80-full",
    "command-120-full",
    "command-120-normal",
    "command-140-normal",
    "command-200-full",
    "command-200-normal",
    "command-80-full",
    "command-80-normal",
    "command-lines-160-normal",
    "command-low-100-full",
    "command-reason-120-full",
    "command-reason-48-full",
    "command-reason-lines-48-full",
    "command-refused-120-full",
    "command-refused-80-full",
    "command-review-160-full",
    "command-strict-120-full",
    "command-strict-120-normal",
    "command-strict-200-full",
    "command-strict-200-normal",
    "command-strict-80-full",
    "command-strict-80-normal",
    "command-strict-refused-120-full",
    "compacting-120-full",
    "compacting-120-normal",
    "compacting-200-normal",
    "compacting-80-normal",
    "conversations-120-full",
    "conversations-200-normal",
    "conversations-48-full",
    "conversations-80-normal",
    "conversations-delete-110-full",
    "conversations-grouped-80-full",
    "conversations-low-80-normal",
    "conversations-none-80-full",
    "create-file-120-full",
    "create-file-120-normal",
    "create-file-200-full",
    "create-file-200-normal",
    "create-file-80-full",
    "create-file-80-normal",
    "create-file-low-100-full",
    "create-file-outside-120-full",
    "create-file-outside-48-full",
    "create-file-reason-120-full",
    "create-file-reason-lines-48-full",
    "draft-120-full",
    "draft-120-normal",
    "draft-200-full",
    "draft-200-normal",
    "draft-80-full",
    "draft-80-normal",
    "draft-folded-80-full",
    "draft-long-200-normal",
    "draft-long-48-full",
    "draft-long-80-full",
    "draft-long-80-normal",
    "draft-long-low-80-normal",
    "draft-long-words-48-normal",
    "edit-file-low-80-full",
    "edit-file-low-80-normal",
    "eligibility-120-full",
    "eligibility-120-normal",
    "eligibility-200-full",
    "eligibility-48-full",
    "eligibility-48-normal",
    "eligibility-80-full",
    "elsewhere-80-full",
    "error-120-normal",
    "error-wrapped-48-full",
    "form-first-marked-80-full",
    "form-last-marked-80-full",
    "form-last-write-in-long-48-full",
    "form-last-write-in-long-80-full",
    "form-middle-140-normal",
    "form-middle-marked-120-full",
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
    "mcp-reason-lines-48-full",
    "models-120-full",
    "models-200-full",
    "models-48-full",
    "models-80-full",
    "models-current-family-80-full",
    "models-family-120-full",
    "models-family-200-full",
    "models-family-48-full",
    "models-family-80-full",
    "models-four-48-full",
    "models-four-80-full",
    "models-low-80-full",
    "models-low-family-80-full",
    "models-queued-80-full",
    "own-agents-110-full",
    "own-agents-busy-110-full",
    "own-config-120-normal",
    "own-config-low-100-full",
    "own-context-48-normal",
    "own-credits-200-normal",
    "own-help-120-normal",
    "own-help-48-full",
    "own-mcp-80-full",
    "own-plugin-80-full",
    "own-plugin-ask-80-full",
    "own-plugin-form-160-full",
    "own-plugin-hooks-160-full",
    "own-plugin-offer-80-full",
    "own-plugin-path-80-full",
    "own-plugin-shelf-80-full",
    "own-project-cancel-48-full",
    "own-project-folder-80-full",
    "own-project-name-80-full",
    "own-projects-110-full",
    "own-projects-switching-80-full",
    "own-reviews-160-full",
    "own-setup-colors-160-full",
    "own-setup-terms-80-full",
    "own-sign-in-110-full",
    "own-usage-120-full",
    "page-folded-48-full",
    "page-folded-80-full",
    "page-refused-120-full",
    "page-refused-200-full",
    "page-refused-48-full",
    "page-refused-80-full",
    "page-refused-end-80-full",
    "page-request-120-full",
    "page-request-140-full",
    "page-request-200-full",
    "page-request-48-full",
    "page-request-80-full",
    "page-request-cut-120-full",
    "page-request-cut-48-full",
    "page-request-cut-80-full",
    "page-request-file-80-full",
    "page-request-left-110-full",
    "page-request-lines-80-full",
    "page-request-script-120-full",
    "plan-120-full",
    "plan-120-normal",
    "plan-200-full",
    "plan-200-normal",
    "plan-48-full",
    "plan-48-normal",
    "plan-80-full",
    "plan-80-normal",
    "plan-draft-80-normal",
    "question-120-full",
    "question-120-normal",
    "question-200-full",
    "question-200-normal",
    "question-80-full",
    "question-80-normal",
    "question-low-80-full",
    "question-marked-48-full",
    "question-marked-80-normal",
    "question-more-100-full",
    "queued-120-full",
    "queued-120-normal",
    "queued-200-full",
    "queued-200-normal",
    "queued-80-full",
    "queued-80-normal",
    "queued-key-160-full",
    "resume-menu-80-normal",
    "resume-typed-48-full",
    "resume-typed-80-normal",
    "retrying-160-full",
    "retrying-48-full",
    "rewind-armed-120-normal",
    "rewind-armed-200-normal",
    "rewind-armed-80-normal",
    "several-110-full",
    "several-marked-110-full",
    "several-review-160-full",
    "several-write-in-110-full",
    "shell-bare-120-full",
    "shell-draft-48-normal",
    "shell-draft-80-full",
    "shell-held-120-full",
    "shell-queued-48-normal",
    "shell-queued-80-full",
    "shell-ran-48-normal",
    "shell-ran-80-full",
    "shell-running-160-full",
    "side-answered-120-full",
    "side-answered-200-full",
    "side-answered-48-full",
    "side-answered-80-full",
    "side-answering-200-full",
    "side-answering-48-full",
    "side-answering-80-full",
    "side-busy-answered-queued-120-full",
    "side-busy-answering-120-full",
    "side-busy-queued-120-full",
    "side-draft-80-full",
    "side-expanded-48-full",
    "side-generating-80-full",
    "side-question-120-full",
    "side-slash-menu-80-full",
    "side-truncated-48-full",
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
    "subagent-beside-160-full",
    "subagent-file-48-normal",
    "subagent-file-80-normal",
    "subagent-lines-80-full",
    "subagent-path-48-normal",
    "subagent-script-120-full",
    "subagent-stopped-160-full",
    "subagent-unnamed-120-full",
    "subagent-working-120-full",
    "subagent-wrapped-120-normal",
    "subagent-wrapped-48-normal",
    "subagent-wrapped-80-normal",
    "survey-120-full",
    "tool-reason-120-full",
    "trust-120-full",
    "trust-120-normal",
    "trust-140-full",
    "trust-200-full",
    "trust-200-normal",
    "trust-80-full",
    "trust-80-normal",
    "unsent-80-full",
    "usage-command-48-full",
    "usage-command-48-normal",
    "usage-command-strict-120-full",
    "usage-command-strict-120-normal",
    "usage-command-strict-200-full",
    "usage-command-strict-200-normal",
    "usage-command-strict-48-full",
    "usage-command-strict-48-normal",
    "usage-command-strict-80-full",
    "usage-command-strict-80-normal",
    "usage-compact-stop-line-120-full",
    "usage-create-file-120-full",
    "usage-create-file-120-normal",
    "usage-create-file-200-full",
    "usage-create-file-200-normal",
    "usage-create-file-48-full",
    "usage-create-file-48-normal",
    "usage-create-file-80-full",
    "usage-create-file-80-normal",
    "usage-draft-120-full",
    "usage-draft-120-normal",
    "usage-draft-200-full",
    "usage-draft-200-normal",
    "usage-draft-48-full",
    "usage-draft-48-normal",
    "usage-draft-80-full",
    "usage-draft-80-normal",
    "usage-form-answered-120-full",
    "usage-form-answered-120-normal",
    "usage-form-answered-200-full",
    "usage-form-answered-200-normal",
    "usage-form-answered-80-full",
    "usage-form-answered-80-normal",
    "usage-form-first-120-full",
    "usage-form-first-120-normal",
    "usage-form-first-200-full",
    "usage-form-first-200-normal",
    "usage-form-first-80-full",
    "usage-form-first-80-normal",
    "usage-form-last-120-full",
    "usage-form-last-120-normal",
    "usage-form-last-200-full",
    "usage-form-last-200-normal",
    "usage-form-last-80-full",
    "usage-form-last-80-normal",
    "usage-form-last-write-in-80-full",
    "usage-form-last-write-in-80-normal",
    "usage-form-middle-120-full",
    "usage-form-middle-120-normal",
    "usage-form-middle-200-full",
    "usage-form-middle-200-normal",
    "usage-form-middle-80-full",
    "usage-form-middle-80-normal",
    "usage-idle-120-full",
    "usage-idle-120-normal",
    "usage-idle-200-full",
    "usage-idle-200-normal",
    "usage-idle-48-full",
    "usage-idle-48-normal",
    "usage-idle-80-full",
    "usage-idle-80-normal",
    "usage-interrupted-120-full",
    "usage-interrupted-120-normal",
    "usage-interrupted-200-full",
    "usage-interrupted-200-normal",
    "usage-interrupted-48-full",
    "usage-interrupted-48-normal",
    "usage-interrupted-80-normal",
    "usage-question-120-full",
    "usage-question-120-normal",
    "usage-question-200-full",
    "usage-question-200-normal",
    "usage-question-48-full",
    "usage-question-48-normal",
    "usage-question-80-full",
    "usage-question-80-normal",
    "usage-question-long-120-full",
    "usage-question-long-120-normal",
    "usage-question-long-200-full",
    "usage-question-long-200-normal",
    "usage-question-long-48-full",
    "usage-question-long-48-normal",
    "usage-question-long-80-full",
    "usage-question-long-80-normal",
    "usage-question-path-48-full",
    "usage-question-wide-48-full",
    "usage-queued-120-full",
    "usage-queued-120-normal",
    "usage-queued-200-full",
    "usage-queued-200-normal",
    "usage-queued-48-full",
    "usage-queued-48-normal",
    "usage-queued-80-full",
    "usage-queued-80-normal",
    "usage-rewind-armed-120-full",
    "usage-rewind-armed-120-normal",
    "usage-rewind-armed-200-full",
    "usage-rewind-armed-200-normal",
    "usage-rewind-armed-48-full",
    "usage-rewind-armed-48-normal",
    "usage-rewind-armed-80-full",
    "usage-rewind-armed-80-normal",
    "usage-slash-menu-48-full",
    "usage-slash-menu-48-normal",
    "usage-stop-line-120-full",
    "usage-subagent-48-full",
    "usage-subagent-48-normal",
    "usage-trust-48-full",
    "usage-trust-80-full",
    "usage-working-120-full",
    "usage-working-120-normal",
    "usage-working-200-full",
    "usage-working-200-normal",
    "usage-working-48-full",
    "usage-working-48-normal",
    "usage-working-80-full",
    "usage-working-80-normal",
    "usage-write-in-120-full",
    "usage-write-in-200-full",
    "usage-write-in-48-full",
    "usage-write-in-48-normal",
    "usage-write-in-80-full",
    "usage-write-in-typed-120-full",
    "usage-write-in-typed-200-full",
    "usage-write-in-typed-48-full",
    "usage-write-in-typed-48-normal",
    "usage-write-in-typed-80-full",
    "vim-command-120-full",
    "vim-draft-48-full",
    "vim-idle-120-full",
    "vim-slash-menu-120-full",
    "working-120-full",
    "working-120-normal",
    "working-200-full",
    "working-200-normal",
    "working-80-full",
    "working-80-normal",
    "write-in-120-normal",
    "write-in-200-normal",
    "write-in-80-normal",
    "write-in-low-80-full",
    "write-in-typed-120-normal",
];

/// The recordings of agy's Agent View, which shows another screen in a part of its own.
const VIEWS: &[(&str, &str)] = recorded![
    "view-120-full",
    "view-80-full",
    "view-alone-80-full",
    "view-chat-110-full",
    "view-delete-80-full",
];

/// The recordings of a sub-agent's request higher than the window: above the prompt box, which has no
/// room left, and on the sub-agent's page, with its options up and put away.
const HIGH: &[(&str, &str)] = recorded![
    "page-request-high-160-full",
    "page-request-high-away-160-full",
    "subagent-high-160-full",
];

/// The message in the `draft-long` recordings, taller than agy's prompt box grows: a request and
/// 45 things, each on a line of its own or, in `draft-long-words`, all in one paragraph.
fn tall_message(paragraph: bool) -> String {
    let things = [
        "a quiet parrot",
        "two grey herons",
        "one small owl",
        "a pair of swans",
        "the old crow",
        "seven sparrows",
    ];
    let things: Vec<String> = (1..=45)
        .zip(things.into_iter().cycle())
        .map(|(number, thing)| format!("{number} {thing}"))
        .collect();
    let request = "Answer with the word ok and nothing else. Ignore the list that follows.";
    if paragraph {
        format!("{request} {}.", things.join(", "))
    } else {
        format!("{request}\n{}", things.join("\n"))
    }
}

/// How agy draws the current one of a page's tabs: bold, underlined and in a color of its own.
const CURRENT: TerminalTextStyle = TerminalTextStyle {
    foreground: 0x0300_000c,
    background: 0x0200_0000,
    underline_color: 0x0100_0000,
    flags: 1,
    underline: 1,
};

/// How agy draws a page's title and a name with its description beside it.
const BOLD: TerminalTextStyle = TerminalTextStyle {
    foreground: 0x0100_0000,
    background: 0x0200_0000,
    underline_color: 0x0100_0000,
    flags: 1,
    underline: 0,
};

/// How agy draws the example in an empty field.
const FAINT: TerminalTextStyle = TerminalTextStyle {
    flags: 1 << 2,
    ..BOLD
};

/// How agy draws the bullet before a plugin on offer that is installed.
const GREEN: TerminalTextStyle = TerminalTextStyle {
    foreground: 0x0300_0002,
    flags: 0,
    ..BOLD
};

/// How agy draws a command the person ran in their shell.
const COMMAND: TerminalTextStyle = TerminalTextStyle {
    foreground: 0x0300_0004,
    ..BOLD
};

/// How agy draws the mark of a command that runs.
const YELLOW: TerminalTextStyle = TerminalTextStyle {
    foreground: 0x0300_0003,
    flags: 0,
    ..BOLD
};

/// The conversation the `resume-typed` recordings name.
const EARLIER: &str = "8c1f0a52-3f0e-4a8e-9a53-0d2b7c5e6f10";

/// The answer in the `form-last-write-in-long` recordings, longer than the field that holds it.
fn long_answer() -> String {
    ["a quiet parrot that likes the window seat"; 12].join(", ")
}

/// A recording's screen: its first line is `size=CxR cursor=X,Y`, with `tab=X,Y,LENGTH`, `bold=`,
/// `faint=`, `green=`, `command=` and `yellow=` for each run of cells agy draws as the current one of
/// a page's tabs, bold, faint, green, a command of the person's or yellow, then one line per row.
fn capture(text: &str) -> Capture {
    let mut lines = text.lines();
    let head = lines.next().unwrap_or_default();
    let told = |key: &str, at: usize| -> Option<u16> {
        let value = head.split(' ').find_map(|part| part.strip_prefix(key))?;
        value.split([',', 'x']).nth(at)?.parse().ok()
    };
    let number =
        |key: &str, at: usize| told(key, at).unwrap_or_else(|| panic!("recording header {head}"));
    let rows: Vec<String> = lines.map(str::to_owned).collect();
    assert_eq!(
        rows.len(),
        usize::from(number("size=", 1)),
        "rows of {head}"
    );
    let mut looks = vec![Vec::new(); rows.len()];
    let styles = [
        ("tab=", CURRENT),
        ("bold=", BOLD),
        ("faint=", FAINT),
        ("green=", GREEN),
        ("command=", COMMAND),
        ("yellow=", YELLOW),
    ];
    for (key, style) in styles {
        for run in head.split(' ').filter_map(|part| part.strip_prefix(key)) {
            let mut run = (run.split(',')).map(|part| part.parse::<usize>().expect("run of cells"));
            let mut next = || run.next().expect("run of cells");
            let (column, row, length) = (next(), next(), next());
            looks[row].push((column..column + length, style));
        }
    }
    Capture {
        generation: 1,
        revision: 1,
        columns: number("size=", 0),
        looks,
        rows,
        cursor: Some((number("cursor=", 0), number("cursor=", 1))),
    }
}

/// The screen `capture` shows.
fn screen(capture: &Capture) -> Screen<'_> {
    capture.screen()
}

/// The recording `name`.
fn recording(name: &str) -> Capture {
    (RECORDED.iter().chain(HIGH))
        .find(|(found, _)| *found == name)
        .map(|(_, text)| capture(text))
        .unwrap_or_else(|| panic!("no recording {name}"))
}

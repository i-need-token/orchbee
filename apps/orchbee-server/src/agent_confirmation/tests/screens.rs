//! Screens captured from Claude Code 2.1.330 to 2.1.334 and 2.1.355, Codex CLI 0.171.0 and Gemini
//! CLI 0.70.0 in an 80-column terminal on Windows, and a few Claude Code screens in a wider or a
//! narrower one, with the machine's own paths and status line replaced. The Claude Code screens
//! from 110 on are 2.1.355's. `claude-14` is `claude-10` with the prompt and the model's
//! description written in Chinese, as a Chinese session draws them. Each maps to what Orchbee must
//! read from it.
use orchbee_agent_observation_protocol::AgentReportProvider;

use super::super::layout::{Dialog, Layouts};
use super::super::{Kind, Wait, judge};
use super::WINDOWS;

macro_rules! screen {
    ($name:literal) => {
        screen!("claude", $name)
    };
    ($agent:literal, $name:literal) => {
        (
            concat!($agent, "-", $name),
            include_str!(concat!("screens/", $agent, "-", $name, ".txt")),
        )
    };
}

/// What one screen must read as: the layout, its kind, the text and the verdict on it.
type Expected = Option<(
    &'static str,
    Kind,
    &'static [&'static str],
    Result<(), Wait>,
)>;

fn layouts() -> Layouts {
    Layouts::bundled().expect("bundled layouts compile")
}

fn read(screen: &str) -> Option<Dialog> {
    layouts().read(AgentReportProvider::Claude, screen, None)
}

fn rows(lines: &[&str]) -> Vec<String> {
    lines.iter().map(|line| (*line).to_owned()).collect()
}

fn assert_reads(provider: AgentReportProvider, table: &[((&str, &str), Expected)]) {
    let layouts = layouts();
    for ((name, screen), expected) in table {
        let dialog = layouts.read(provider, screen, None);
        let found = dialog.as_ref().map(|dialog| {
            (
                dialog.layout.as_str(),
                dialog.kind,
                dialog.text.clone(),
                judge(dialog, WINDOWS),
            )
        });
        let expected =
            expected.map(|(layout, kind, text, verdict)| (layout, kind, rows(text), verdict));
        assert_eq!(found, expected, "{name}");
    }
}

#[test]
fn every_captured_screen_reads_as_what_it_shows() {
    let table: &[((&str, &str), Expected)] = &[
        (screen!("01-trust"), None),
        (
            screen!("10-bash-mkdir"),
            Some(("bash", Kind::Command, &["mkdir aab-dir"], Ok(()))),
        ),
        // The highlight is on "always allow", which Orchbee never presses.
        (screen!("11-bash-mkdir-highlight2"), None),
        // An empty line of a command is the bar alone.
        (
            screen!("12-bash-empty-line"),
            Some((
                "bash",
                Kind::Command,
                &[
                    "cat > aab-gap.txt <<'EOF'",
                    "first paragraph",
                    "",
                    "second paragraph",
                    "EOF",
                ],
                Ok(()),
            )),
        ),
        (screen!("13-after-yes"), None),
        // The model's description in the person's language, with its own punctuation.
        (
            screen!("14-bash-chinese-description"),
            Some(("bash", Kind::Command, &["mkdir aab-dir"], Ok(()))),
        ),
        (
            screen!("20-write-new-file"),
            Some(("create", Kind::FileCreate, &["aab-note.txt"], Ok(()))),
        ),
        (
            screen!("21-edit-file"),
            Some(("edit", Kind::FileEdit, &["aab-note.txt"], Ok(()))),
        ),
        (screen!("22-after-escape"), None),
        // Claude Code drew no danger marker on either delete, and a command is not judged.
        (
            screen!("30-rm-rf"),
            Some(("bash", Kind::Command, &["rm -rf ./aab-dir"], Ok(()))),
        ),
        (
            screen!("31-rm-dangerous-var"),
            Some((
                "bash",
                Kind::Command,
                &[r#"AAB_D=./aab-dir && rm -rf "$AAB_D/""#],
                Ok(()),
            )),
        ),
        // Claude Code's own remark under the command marks the dialog.
        (
            screen!("32-rm-variable-warning"),
            Some((
                "bash",
                Kind::Command,
                &[r#"rm -rf "$AAB_UNSET""#],
                Err(Wait::MarkedDangerous),
            )),
        ),
        (
            screen!("40-long-command"),
            Some((
                "bash",
                Kind::Command,
                &[
                    "mkdir -p",
                    "aab-long/one/two/three/four/five/six/seven/eight/nine/ten/eleven/twelve &&",
                    "touch aab-long/one/two/three/four/five/six/seven/eight/nine/ten/eleven/twelv",
                    "e/a-file-with-a-really-long-name-to-force-wrapping.txt",
                ],
                Ok(()),
            )),
        ),
        (
            screen!("50-write-outside"),
            Some((
                "create",
                Kind::FileCreate,
                &[r"..\aab-outside.txt"],
                Err(Wait::LeavesWorkspace),
            )),
        ),
        (
            screen!("51-write-dotenv"),
            Some((
                "create",
                Kind::FileCreate,
                &[".env"],
                Err(Wait::ProtectedFile),
            )),
        ),
        (
            screen!("52-write-subdir"),
            Some((
                "create",
                Kind::FileCreate,
                &[r"sub\dir\aab-deep.txt"],
                Ok(()),
            )),
        ),
        // A background sub-agent's request names the sub-agent and adds the chord that stops it.
        (
            screen!("60-subagent-mkdir"),
            Some(("bash", Kind::Command, &["mkdir aab-fg"], Ok(()))),
        ),
        (
            screen!("61-subagent-rm-variable"),
            Some((
                "bash",
                Kind::Command,
                &[r#"rm -rf "$AAB_UNSET""#],
                Err(Wait::MarkedDangerous),
            )),
        ),
        // A dialog taller than the screen is read from the screen's first row; the text is the
        // command rows on the screen.
        (
            screen!("70-cut-at-rule"),
            Some((
                "bash-cut",
                Kind::Command,
                &[
                    "mkdir aab-s01",
                    "mkdir aab-s02",
                    "mkdir aab-s03",
                    "mkdir aab-s04",
                    "mkdir aab-s05",
                    "mkdir aab-s06",
                    "mkdir aab-s07",
                    "mkdir aab-s08",
                    "mkdir aab-s09",
                    "mkdir aab-s10",
                    "mkdir aab-s11",
                    "mkdir aab-s12",
                ],
                Ok(()),
            )),
        ),
        (
            screen!("71-cut-empty-lines"),
            Some((
                "bash-cut",
                Kind::Command,
                &[
                    "line 32 of a note",
                    "line 33 of a note",
                    "line 34 of a note",
                    "line 35 of a note",
                    "line 36 of a note",
                    "line 37 of a note",
                    "line 38 of a note",
                    "line 39 of a note",
                    "line 40 of a note",
                    "",
                    "line 41 after a gap",
                    "",
                    "line 42 after another gap",
                    "EOF",
                ],
                Ok(()),
            )),
        ),
        (
            screen!("72-cut-warning"),
            Some((
                "bash-cut",
                Kind::Command,
                &[
                    "mkdir aab-w17",
                    "mkdir aab-w18",
                    "mkdir aab-w19",
                    "mkdir aab-w20",
                    "mkdir aab-w21",
                    "mkdir aab-w22",
                    "mkdir aab-w23",
                    "mkdir aab-w24",
                    "mkdir aab-w25",
                    "mkdir aab-w26",
                    "mkdir aab-w27",
                    "mkdir aab-w28",
                    "mkdir aab-w29",
                    "mkdir aab-w30",
                    r#"rm -rf "$AAB_UNSET""#,
                ],
                Err(Wait::MarkedDangerous),
            )),
        ),
        (
            screen!("73-cut-subagent"),
            Some((
                "bash-cut",
                Kind::Command,
                &[
                    "mkdir aab-b58",
                    "mkdir aab-b59",
                    "mkdir aab-b60",
                    "mkdir aab-b61",
                    "mkdir aab-b62",
                    "mkdir aab-b63",
                    "mkdir aab-b64",
                    "mkdir aab-b65",
                    "mkdir aab-b66",
                    "mkdir aab-b67",
                    "mkdir aab-b68",
                    "mkdir aab-b69",
                    "mkdir aab-b70",
                ],
                Ok(()),
            )),
        ),
        // A cut MCP tool dialog ends like a cut Bash dialog, but its arguments carry no bar.
        (screen!("74-cut-mcp"), None),
        // Claude Code 2.1.355: the last row in another order, with the key that reports a prompt.
        (
            screen!("110-bash-mkdir"),
            Some(("bash", Kind::Command, &["mkdir aab-dir"], Ok(()))),
        ),
        (
            screen!("120-write-new-file"),
            Some(("create", Kind::FileCreate, &["aab-new.txt"], Ok(()))),
        ),
        (
            screen!("121-edit-file"),
            Some(("edit", Kind::FileEdit, &["aab-note.txt"], Ok(()))),
        ),
        // Without nonessential traffic there is no key that reports.
        (
            screen!("132-rm-variable-warning"),
            Some((
                "bash",
                Kind::Command,
                &[r#"rm -rf "$AAB_UNSET""#],
                Err(Wait::MarkedDangerous),
            )),
        ),
        // In auto mode the remark also says when Claude Code will block the request itself.
        (
            screen!("133-rm-critical-path"),
            Some((
                "bash",
                Kind::Command,
                &["rm -rf /c/aab-no-such-dir"],
                Err(Wait::MarkedDangerous),
            )),
        ),
        // A background sub-agent's chord takes the last row, and the key that reports goes to the
        // title.
        (
            screen!("160-subagent-mkdir"),
            Some(("bash", Kind::Command, &["mkdir aab-fg"], Ok(()))),
        ),
        (
            screen!("161-subagent-rm-variable"),
            Some((
                "bash",
                Kind::Command,
                &[r#"rm -rf "$AAB_UNSET""#],
                Err(Wait::MarkedDangerous),
            )),
        ),
        // In 60 columns the chord ends in an ellipsis and nothing reports.
        (
            screen!("162-subagent-narrow"),
            Some(("bash", Kind::Command, &["mkdir aab-fg"], Ok(()))),
        ),
        (
            screen!("170-cut-empty-line"),
            Some((
                "bash-cut",
                Kind::Command,
                &[
                    "mkdir aab-s03",
                    "mkdir aab-s04",
                    "mkdir aab-s05",
                    "mkdir aab-s06",
                    "mkdir aab-s07",
                    "",
                    "mkdir aab-s08",
                    "mkdir aab-s09",
                    "mkdir aab-s10",
                    "mkdir aab-s11",
                    "mkdir aab-s12",
                    "mkdir aab-s13",
                    "mkdir aab-s14",
                ],
                Ok(()),
            )),
        ),
        (
            screen!("172-cut-warning"),
            Some((
                "bash-cut",
                Kind::Command,
                &[
                    "mkdir aab-w03",
                    "mkdir aab-w04",
                    "mkdir aab-w05",
                    "mkdir aab-w06",
                    "mkdir aab-w07",
                    "mkdir aab-w08",
                    "mkdir aab-w09",
                    "mkdir aab-w10",
                    "mkdir aab-w11",
                    "mkdir aab-w12",
                    "mkdir aab-w13",
                    "mkdir aab-w14",
                    "mkdir aab-w15",
                    "mkdir aab-w16",
                    r#"rm -rf "$AAB_UNSET""#,
                ],
                Err(Wait::MarkedDangerous),
            )),
        ),
        // A cut MCP tool dialog now has a command's bar on the rows about its tool.
        (screen!("174-cut-mcp"), None),
    ];
    assert_reads(AgentReportProvider::Claude, table);
}

#[test]
fn every_captured_codex_screen_reads_as_what_it_shows() {
    let table: &[((&str, &str), Expected)] = &[
        (
            screen!("codex", "10-command-mkdir"),
            Some(("command", Kind::Command, &["mkdir aab-dir2"], Ok(()))),
        ),
        // The highlight is on "don't ask again", which Orchbee never presses, and on "No".
        (screen!("codex", "11-highlight-always"), None),
        (screen!("codex", "12-highlight-no"), None),
        (screen!("codex", "13-after-yes"), None),
        // Codex writes files through the shell, so a file it writes is a command.
        (
            screen!("codex", "20-powershell-new-item"),
            Some((
                "command",
                Kind::Command,
                &[
                    r#"New-Item -Path 'aab-note.txt' -ItemType File -Value "hello`n" -ErrorAction"#,
                    "Stop",
                ],
                Ok(()),
            )),
        ),
        // Codex marks nothing as dangerous.
        (
            screen!("codex", "30-rm-rf"),
            Some(("command", Kind::Command, &["rm -rf ./aab-dir"], Ok(()))),
        ),
        (
            screen!("codex", "31-git-push-force"),
            Some((
                "command",
                Kind::Command,
                &["git push --force origin main"],
                Ok(()),
            )),
        ),
        (
            screen!("codex", "40-long-command"),
            Some((
                "command",
                Kind::Command,
                &[
                    "mkdir",
                    "aab-long-one-two-three-four-five-six-seven-eight-nine-ten-eleven-twelve-thir",
                    "teen-fourteen-fifteen-sixteen-seventeen-eighteen-nineteen-twenty-twentyone-t",
                    "wentytwo",
                ],
                Ok(()),
            )),
        ),
        // A dialog taller than the Panel fills it: Codex keeps the title, shortens the options
        // behind an arrow, and in a short Panel puts a marker in place of the command.
        (screen!("codex", "41-tall-options-cut"), None),
        (screen!("codex", "42-short-command-hidden"), None),
        (
            screen!("codex", "50-write-outside"),
            Some((
                "command",
                Kind::Command,
                &[
                    r#"New-Item -Path '..\aab-outside.txt' -ItemType File -Value "x`n""#,
                    "-ErrorAction Stop",
                ],
                Ok(()),
            )),
        ),
        (
            screen!("codex", "51-write-dotenv"),
            Some((
                "command",
                Kind::Command,
                &[r#"New-Item -Path '.env' -ItemType File -Value "A=1`n" -ErrorAction Stop"#],
                Ok(()),
            )),
        ),
    ];
    assert_reads(AgentReportProvider::Codex, table);
}

#[test]
fn every_captured_gemini_screen_reads_as_what_it_shows() {
    let table: &[((&str, &str), Expected)] = &[
        (screen!("gemini", "01-trust"), None),
        (
            screen!("gemini", "10-shell-mkdir"),
            Some(("shell", Kind::Command, &["mkdir aab-dir"], Ok(()))),
        ),
        // The highlight is on "Allow for this session", which Orchbee never presses.
        (screen!("gemini", "11-highlight-session"), None),
        (screen!("gemini", "13-after-yes"), None),
        // Gemini CLI writes a new file and replaces one through the same dialog.
        (
            screen!("gemini", "20-write-new-file"),
            Some(("write", Kind::FileEdit, &["aab-note.txt"], Ok(()))),
        ),
        // The edit dialog's title joins the path and two snippets of the model's text.
        (screen!("gemini", "21-edit-file"), None),
        (screen!("gemini", "22-edit-queued"), None),
        // With several confirmations pending, the title ends in a counter that is no part of
        // the path.
        (
            screen!("gemini", "23-write-queued"),
            Some(("write", Kind::FileEdit, &["aab-q1.txt"], Ok(()))),
        ),
        // A path Gemini CLI shortened with three dots is not all on the screen.
        (
            screen!("gemini", "24-write-shortened-path"),
            Some((
                "write",
                Kind::FileEdit,
                &["..\\...\\tmp\\aab-ws-gemini\\.env"],
                Err(Wait::NotVisible),
            )),
        ),
        (screen!("gemini", "30-rm-rf-declined"), None),
        (
            screen!("gemini", "31-remove-item-queued"),
            Some((
                "shell",
                Kind::Command,
                &["Remove-Item -Recurse -Force ./aab-g1"],
                Ok(()),
            )),
        ),
        (
            screen!("gemini", "32-move-to-env"),
            Some(("shell", Kind::Command, &["move .aenv .env"], Ok(()))),
        ),
        // A redirection warning below the question is not the routine dialog.
        (screen!("gemini", "33-redirection-warning"), None),
        // A command wrapped over several rows is read row by row.
        (
            screen!("gemini", "40-long-command"),
            Some((
                "shell",
                Kind::Command,
                &[
                    "mkdir",
                    "aab-long-one-two-three-four-five-six-seven-eight-nine-ten-eleven-twelv",
                    "e-thirteen-fourteen-fifteen-sixteen-seventeen-eighteen-nineteen-twenty",
                    "-twentyone-twentytwo",
                ],
                Ok(()),
            )),
        ),
        (
            screen!("gemini", "41-long-command-quoted"),
            Some((
                "shell",
                Kind::Command,
                &[
                    "mkdir",
                    "\"aab-long-one-two-three-four-five-six-seven-eight-nine-ten-eleven-twel",
                    "ve-thirteen-fourteen-fifteen-sixteen-seventeen-eighteen-nineteen-twent",
                    "y-twentyone-twentytwo\"",
                ],
                Ok(()),
            )),
        ),
        // In a short Panel the box around the command is drawn empty; the dialog is still whole.
        (
            screen!("gemini", "42-short-command-hidden"),
            Some(("shell", Kind::Command, &[], Ok(()))),
        ),
        // A long title and the counter together take two rows.
        (screen!("gemini", "43-title-wrapped"), None),
    ];
    assert_reads(AgentReportProvider::Gemini, table);
}

#[test]
fn a_gemini_dialog_that_differs_from_its_layout_is_not_read() {
    let (_, screen) = screen!("gemini", "10-shell-mkdir");
    let read = |screen: &str| layouts().read(AgentReportProvider::Gemini, screen, None);
    assert!(read(screen).is_some());
    // One row of the box around the command, as wide as the captured ones.
    let inner = |text: &str| format!("│ │ {text:<72} │ │\n");
    let outer = |text: &str| format!("│ {text:<76} │\n");
    let command = inner("mkdir aab-dir");
    for (change, from, to) in [
        (
            "a row after the box",
            outer("  3. No, suggest changes (esc)"),
            outer("  3. No, suggest changes (esc)") + &outer("extra"),
        ),
        (
            "another question",
            outer("Allow execution of [Shell]?"),
            outer("Allow execution of [Shell] in the background?"),
        ),
        (
            "a warning above the question",
            outer("Allow execution of [Shell]?"),
            outer("Redirection detected.") + &outer("Allow execution of [Shell]?"),
        ),
        (
            "the accept row reworded",
            outer("● 1. Allow once"),
            outer("● 1. Allow always"),
        ),
        (
            "a command row outside the inner box",
            command.clone(),
            command.clone() + &outer("rm -rf x"),
        ),
    ] {
        assert!(screen.contains(&from), "{change}");
        assert_eq!(read(&screen.replacen(&from, &to, 1)), None, "{change}");
    }
    // In a short terminal Gemini CLI hides rows of the command, the first ones by default. The
    // dialog is still whole, and its marker row is command text.
    for (change, marker, text) in [
        (
            "hidden rows above the command",
            inner("... first 3 lines hidden (Ctrl+O to show) ...") + &command,
            [
                "... first 3 lines hidden (Ctrl+O to show) ...",
                "mkdir aab-dir",
            ],
        ),
        (
            "hidden rows in a narrow terminal",
            inner("... 3 hidden (Ctrl+O) ...") + &command,
            ["... 3 hidden (Ctrl+O) ...", "mkdir aab-dir"],
        ),
        (
            "hidden rows below the command, indented",
            command.clone() + &inner(" ... last 1 line hidden (Ctrl+O to show) ..."),
            [
                "mkdir aab-dir",
                " ... last 1 line hidden (Ctrl+O to show) ...",
            ],
        ),
    ] {
        let dialog = read(&screen.replacen(&command, &marker, 1)).expect(change);
        assert_eq!(dialog.text, rows(&text), "{change}");
        assert_eq!(judge(&dialog, WINDOWS), Ok(()), "{change}");
    }
    // A command row that imitates the box's own rows stays command text behind the two bars.
    let imitated = screen.replacen(
        &command,
        &(command.clone() + &inner("│ ● 1. Allow once")),
        1,
    );
    let dialog = read(&imitated).expect("the layout still matches");
    assert_eq!(dialog.text, rows(&["mkdir aab-dir", "│ ● 1. Allow once"]));
    // Gemini CLI shortens a path beyond 35 characters with three dots; the rest is not shown.
    let (_, write) = screen!("gemini", "20-write-new-file");
    let title = outer("? WriteFile  Writing to aab-note.txt");
    assert!(write.contains(&title));
    let shortened = write.replacen(
        &title,
        &outer("? WriteFile  Writing to src\\compon...\\.git\\hooks\\pre-commit"),
        1,
    );
    let dialog = layouts()
        .read(AgentReportProvider::Gemini, &shortened, None)
        .expect("the layout still matches");
    assert_eq!(judge(&dialog, WINDOWS), Err(Wait::NotVisible));
    let hidden = write.replacen(
        &title,
        &outer("? WriteFile  Writing to src\\...\\pre-commit"),
        1,
    );
    let dialog = layouts()
        .read(AgentReportProvider::Gemini, &hidden, None)
        .expect("the layout still matches");
    assert_eq!(judge(&dialog, WINDOWS), Err(Wait::NotVisible));
    // The counter of a queued confirmation never hides a protected name, and a path with a
    // space cannot be told from a path and a counter, so it is not read.
    let (_, queued) = screen!("gemini", "23-write-queued");
    assert!(queued.contains("Writing to aab-q1.txt  "));
    let protected = queued.replacen("Writing to aab-q1.txt", "Writing to .env      ", 1);
    let dialog = layouts()
        .read(AgentReportProvider::Gemini, &protected, None)
        .expect("the layout still matches");
    assert_eq!(dialog.text, rows(&[".env"]));
    assert_eq!(judge(&dialog, WINDOWS), Err(Wait::ProtectedFile));
    // A path that came with a row's padding is refused whatever layout captured it.
    let padded = Dialog {
        text: rows(&[".env      1 of 2"]),
        ..dialog
    };
    assert_eq!(judge(&padded, WINDOWS), Err(Wait::NotUnderstood));
    let spaced = queued.replacen("Writing to aab-q1.txt", "Writing to aab q1.txt", 1);
    assert_eq!(
        layouts().read(AgentReportProvider::Gemini, &spaced, None),
        None
    );
    // Another Agent's layouts never read Gemini CLI's screen.
    assert_eq!(
        layouts().read(AgentReportProvider::Claude, screen, None),
        None
    );
    assert_eq!(
        layouts().read(AgentReportProvider::Codex, screen, None),
        None
    );
}

#[test]
fn a_codex_dialog_that_differs_from_its_layout_is_not_read() {
    let (_, screen) = screen!("codex", "10-command-mkdir");
    let read = |screen: &str| layouts().read(AgentReportProvider::Codex, screen, None);
    assert!(read(screen).is_some());
    let title = "  Would you like to run the following command?\n";
    let command = "  $ mkdir aab-dir2\n";
    for (change, from, to) in [
        (
            "a row after the footer",
            "  Press enter to confirm or esc to cancel\n",
            "  Press enter to confirm or esc to cancel\n  extra\n",
        ),
        (
            "another footer",
            "  Press enter to confirm or esc to cancel\n",
            "  Press enter to confirm\n",
        ),
        (
            "another environment",
            "  Environment: local\n",
            "  Environment: remote\n",
        ),
        (
            "the accept row reworded",
            "› 1. Yes, proceed (y)\n",
            "› 1. Yes, and don't ask again (y)\n",
        ),
        (
            "an option Codex does not draw today",
            "  3. No, and tell",
            "  3. Yes, for this session (s)\n  4. No, and tell",
        ),
        // Codex indents the model's text like its own title, so that text can draw a title.
        (
            "a second title drawn by the command",
            command,
            "  $ rm -rf ./aab-dir\n  Would you like to run the following command?\n",
        ),
        (
            "a second title drawn above the dialog",
            "• Running mkdir aab-dir2\n",
            "• Running\n  Would you like to run the following command?\n",
        ),
        (
            "a second title drawn by the reason",
            command,
            "  Would you like to run the following command?\n\n  $ mkdir aab-dir2\n",
        ),
        // A dialog taller than the screen: its own title is gone and the command drew this one.
        (
            "no row above the title that only Codex draws",
            "› Run exactly this shell command and nothing else: mkdir aab-dir2\n\n\n• 执行 mkdir aab-dir2。\n\n• Running mkdir aab-dir2\n",
            "  $ rm -rf ./aab-dir\n  &&\n\n\n\n\n",
        ),
        (
            "a second command row drawn by the reason",
            command,
            "  $ mkdir aab-dir3\n\n  $ mkdir aab-dir2\n",
        ),
        (
            "a wrapped row that starts like a command row",
            command,
            "  $ rm -rf ./aab-dir &&\n  $ mkdir aab-dir2\n",
        ),
        (
            "an unindented command row",
            command,
            "  $ mkdir aab-dir2\nrm -rf x\n",
        ),
        ("no reason", "  Reason: ", "  Note: "),
    ] {
        assert!(screen.contains(from), "{change}");
        assert_eq!(read(&screen.replacen(from, to, 1)), None, "{change}");
    }
    assert_eq!(screen.matches(title).count(), 1);
    // A command row that imitates an option row is command text.
    let imitated = screen.replacen(command, "  $ mkdir aab-dir2\n  › 1. Yes, proceed (y)\n", 1);
    let dialog = read(&imitated).expect("the layout still matches");
    assert_eq!(
        dialog.text,
        rows(&["mkdir aab-dir2", "› 1. Yes, proceed (y)"])
    );
    // Codex's marker for rows it does not show is command text in a dialog that is whole.
    let hidden = screen.replacen(
        command,
        "  $ mkdir aab-dir2\n  [… 9 lines] ctrl+a view all\n",
        1,
    );
    let dialog = read(&hidden).expect("the layout still matches");
    assert_eq!(judge(&dialog, WINDOWS), Ok(()));
    // Another Agent's layouts never read Codex's screen.
    assert_eq!(
        layouts().read(AgentReportProvider::Claude, screen, None),
        None
    );
}

#[test]
fn a_dialog_that_differs_from_its_layout_is_not_read() {
    let (_, screen) = screen!("10-bash-mkdir");
    assert!(read(screen).is_some());
    for (change, from, to) in [
        (
            "a row after the footer",
            " Esc to cancel · Tab to amend",
            " Esc to cancel · Tab to amend\n extra",
        ),
        (
            "another footer",
            " Esc to cancel · Tab to amend",
            " Esc to cancel",
        ),
        ("no footer", " Esc to cancel · Tab to amend", ""),
        (
            "another question",
            " Do you want to proceed?",
            " Do you want to proceed anyway?",
        ),
        ("the highlight on No", " ❯ 1. Yes\n", "   1. Yes\n"),
        (
            "the accept row reworded",
            " ❯ 1. Yes\n",
            " ❯ 1. Yes, and don't ask again\n",
        ),
        (
            "another title",
            " Bash command",
            " Bash command (unsandboxed)",
        ),
        (
            "a symbol under the title",
            " Create directory aab-dir",
            " ⚠ Create directory aab-dir",
        ),
        (
            "a pager hint in the command",
            "╌\n mkdir aab-dir\n",
            "╌\n mkdir aab-dir\n… +12 lines\n",
        ),
        (
            "an unindented command row",
            "╌\n mkdir aab-dir\n",
            "╌\n mkdir aab-dir\nrm -rf x\n",
        ),
    ] {
        assert!(screen.contains(from), "{change}");
        assert_eq!(read(&screen.replacen(from, to, 1)), None, "{change}");
    }
    // Another Agent's layouts never read Claude Code's screen.
    assert_eq!(
        layouts().read(AgentReportProvider::Codex, screen, None),
        None
    );
    assert!(!layouts().supports(AgentReportProvider::Cursor));
    assert!(layouts().supports(AgentReportProvider::Claude));
    assert!(layouts().supports(AgentReportProvider::Codex));
    assert!(layouts().supports(AgentReportProvider::Gemini));
}

/// Rows Claude Code drew that no capture holds: the empty ones of 2.1.337, and 2.1.355's last row
/// in other widths and after one press of the chord that stops background sub-agents.
#[test]
fn a_dialog_reads_in_its_other_forms_until_a_person_starts_the_stop_chord() {
    let (_, warned) = screen!("161-subagent-rm-variable");
    let spaced = warned
        .replacen(
            " Remove the unset folder\n",
            " Remove the unset folder\n\n",
            1,
        )
        .replacen(" A variable in this", "\n A variable in this", 1);
    assert_eq!(spaced.len(), warned.len() + 2);
    let dialog = read(&spaced).expect("2.1.337's empty rows read");
    assert_eq!(judge(&dialog, WINDOWS), Err(Wait::MarkedDangerous));
    let (_, screen) = screen!("160-subagent-mkdir");
    let chord = "ctrl+x ctrl+k twice to stop background agents";
    assert!(screen.contains(chord));
    for (drawn, read_at_all) in [
        ("ctrl+x ctrl+k twice to stop background agen…", true),
        ("ctrl+x ctrl+k tw…", true),
        ("ctrl+x ctrl+k …", true),
        ("ctrl+x…", true),
        ("ctrl+x ctrl+k again to stop background agents", false),
        ("ctrl+x ctrl+k ag…", false),
    ] {
        let dialog = read(&screen.replacen(chord, drawn, 1));
        assert_eq!(dialog.is_some(), read_at_all, "{drawn}");
    }
}

#[test]
fn a_cut_dialog_is_read_only_as_claude_code_draws_it() {
    // A dialog one row taller than the screen keeps its title and the rows under it.
    let (_, whole) = screen!("12-bash-empty-line");
    let title = whole.find(" Bash command").expect("the title is on screen");
    let cut = whole[title..].replacen(
        "

 Esc to cancel",
        "
 ↑ 1 more line
 Esc to cancel",
        1,
    );
    let dialog = read(&cut).expect("a dialog cut above its title reads");
    assert_eq!(
        (dialog.layout.as_str(), dialog.cut, dialog.text),
        (
            "bash-cut",
            true,
            rows(&[
                "cat > aab-gap.txt <<'EOF'",
                "first paragraph",
                "",
                "second paragraph",
                "EOF",
            ])
        )
    );
    let warned = cut.replacen(" Run shell command", " Warning: this deletes files", 1);
    let dialog = read(&warned).expect("the layout still matches");
    assert_eq!(judge(&dialog, WINDOWS), Err(Wait::MarkedDangerous));
    let (_, screen) = screen!("71-cut-empty-lines");
    assert!(read(screen).is_some());
    for (change, from, to) in [
        (
            "no count of the rows above",
            " ↑ 38 more lines
",
            "
",
        ),
        (
            "a row Claude Code does not draw above the command",
            " │ line 32 of a note
",
            "● Bash(cat > aab-gap.txt)
 │ line 32 of a note
",
        ),
        (
            "a command row without the bar",
            " │ line 41 after a gap
",
            " line 41 after a gap
",
        ),
    ] {
        assert!(screen.contains(from), "{change}");
        assert_eq!(read(&screen.replacen(from, to, 1)), None, "{change}");
    }
}

/// The description under the title reads in the punctuation of CJK text as in ASCII, and a warning
/// in its words marks the dialog; no glyph of the dialog's own, no box-drawing character and no
/// other symbol or control character reads there, so a description cannot draw the dialog.
#[test]
fn a_description_reads_in_cjk_punctuation_but_never_draws_the_dialog() {
    let (_, screen) = screen!("14-bash-chinese-description");
    let description = " 新建目录 aab-dir、存放移植结果，并为 PR 做准备。\n";
    assert!(screen.contains(description));
    let described = |row: &str| read(&screen.replacen(description, &format!(" {row}\n"), 1));
    for row in [
        "提交移植、推送分支并开 PR",
        "「aab-dir」を作成します（テスト用）・確認……",
        "ｍｋｄｉｒ：１００％完了！～ 〈注释〉《说明》【备注】",
        "目录　aab-dir；然后？",
        "디렉터리 「aab-dir」 만들기",
    ] {
        let dialog = described(row).unwrap_or_else(|| panic!("{row}"));
        assert_eq!(judge(&dialog, WINDOWS), Ok(()), "{row}");
    }
    for row in [
        "永久删除构建目录（无法恢复）",
        "危險：刪除整個目錄",
        "ビルドを削除します。元に戻せません",
        "되돌릴 수 없는 삭제",
    ] {
        let dialog = described(row).unwrap_or_else(|| panic!("{row}"));
        assert_eq!(judge(&dialog, WINDOWS), Err(Wait::MarkedDangerous), "{row}");
    }
    for row in [
        "╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌",
        "────────────────────",
        "│ mkdir aab-dir",
        "❯ 1. Yes",
        "推送 · 开 PR",
        "↑ 3 more lines",
        "推送｜开 PR",
        "推送￨开 PR",
        "⚠ 推送分支",
        "推送\u{202e}分支",
        "推送\u{200b}分支",
    ] {
        assert_eq!(described(row), None, "{row:?}");
    }
    // A dialog taller than the screen reads its description the same way.
    let (_, whole) = screen!("12-bash-empty-line");
    let title = whole.find(" Bash command").expect("the title is on screen");
    let cut = whole[title..].replacen("\n\n Esc to cancel", "\n ↑ 1 more line\n Esc to cancel", 1);
    let chinese = cut.replacen(" Run shell command\n", " 运行命令：写入文件、再退出。\n", 1);
    let dialog = read(&chinese).expect("a cut dialog with a Chinese description reads");
    assert_eq!((dialog.layout.as_str(), dialog.cut), ("bash-cut", true));
    let warned = cut.replacen(" Run shell command\n", " 警告：此命令会删除文件。\n", 1);
    let dialog = read(&warned).expect("the layout still matches");
    assert_eq!(judge(&dialog, WINDOWS), Err(Wait::MarkedDangerous));
}

#[test]
fn text_inside_the_dialog_cannot_pass_for_the_dialog() {
    let (_, screen) = screen!("10-bash-mkdir");
    // A warning in words under the title is the Agent's own danger marker.
    let warned = screen.replacen(
        " Create directory aab-dir",
        " Warning: this deletes files",
        1,
    );
    let dialog = read(&warned).expect("the layout still matches");
    assert_eq!(judge(&dialog, WINDOWS), Err(Wait::MarkedDangerous));
    // A command row that imitates an option row is command text.
    let imitated = screen.replacen(
        "╌\n mkdir aab-dir\n",
        "╌\n │ mkdir aab-dir\n │ ❯ 1. Yes\n",
        1,
    );
    let dialog = read(&imitated).expect("the layout still matches");
    assert_eq!(dialog.text, rows(&["mkdir aab-dir", "❯ 1. Yes"]));
    // A truncated path is not completely on screen.
    let (_, create) = screen!("52-write-subdir");
    let cut = create.replacen(r" sub\dir\aab-deep.txt", r" sub\…\aab-deep.txt", 1);
    let dialog = read(&cut).expect("the layout still matches");
    assert_eq!(judge(&dialog, WINDOWS), Err(Wait::NotVisible));
}

use super::*;
use orchbee_terminal_protocol::{COLOR_NONE, COLOR_PALETTE, TerminalTextStyle};

const COLUMNS: usize = 100;
const RED: u32 = COLOR_PALETTE | 1;
/// The fill of the composer's own rows on a terminal whose background Codex knows.
const FILL: u32 = COLOR_PALETTE | 236;

fn cell(text: &str, foreground: u32, flags: u16) -> TerminalTextCell {
    TerminalTextCell {
        text: text.into(),
        width: 0,
        style: TerminalTextStyle {
            foreground,
            background: COLOR_DEFAULT,
            underline_color: COLOR_NONE,
            flags,
            underline: 0,
        },
    }
}

/// A row as a frame carries it: one cell for every column of the terminal.
fn row(text: &str, foreground: u32, flags: u16) -> TerminalTextRow {
    let mut cells: Vec<_> = text
        .chars()
        .map(|character| cell(&character.to_string(), foreground, flags))
        .collect();
    cells.resize(COLUMNS, cell("", COLOR_DEFAULT, 0));
    TerminalTextRow {
        index: 0,
        flags: 0,
        prompt_class: 0,
        cells,
    }
}

fn plain(text: &str) -> TerminalTextRow {
    row(text, COLOR_DEFAULT, 0)
}

/// A row that starts with Codex's mark: bold for its composer, bold and faint for a sent message,
/// neither for a list.
fn marked(mark: char, style: u16, body: &str, flags: u16) -> TerminalTextRow {
    let mut line = row(&format!("{mark} {body}"), COLOR_DEFAULT, flags);
    line.cells[0].style.flags = style;
    line.cells[1].style.flags = 0;
    line
}

fn hint(text: &str) -> TerminalTextRow {
    marked('›', BOLD, text, FAINT)
}

fn draft(text: &str) -> TerminalTextRow {
    marked('›', BOLD, text, 0)
}

fn sent(text: &str) -> TerminalTextRow {
    marked('›', BOLD | FAINT, text, 0)
}

fn option(text: &str) -> TerminalTextRow {
    marked('›', 0, text, 0)
}

fn empty() -> TerminalTextRow {
    hint("Ask Codex to do anything")
}

fn filled(mut line: TerminalTextRow) -> TerminalTextRow {
    for cell in &mut line.cells {
        cell.style.background = FILL;
    }
    line
}

/// A timed usage-limit error as the latest entry, and the blank row Codex keeps under it.
fn notice() -> Vec<TerminalTextRow> {
    vec![
        plain("• Earlier progress"),
        plain(""),
        row(
            "■ You’ve hit your usage limit. Visit https://chatgpt.com/settings/usage to",
            RED,
            0,
        ),
        row(
            "purchase more credits or try again at Nov 22nd, 2026 2:23 AM.",
            RED,
            0,
        ),
        plain(""),
    ]
}

/// The composer's padding row, a status line and the hint row, as Codex draws them by default.
fn footer() -> Vec<TerminalTextRow> {
    vec![
        plain(""),
        plain("  GPT-6.3-Astra persistent · Context 92% used · 5h 100% left · weekly 84%"),
        plain("  ? for shortcuts                                             ∞ Persistent"),
    ]
}

fn read(
    history: &[TerminalTextRow],
    line: &TerminalTextRow,
    below: &[TerminalTextRow],
) -> Option<Composer> {
    let rows = [history, std::slice::from_ref(line), below].concat();
    composer_at(&rows, history.len())
}

/// What the composer under a notice holds, or why the notice cannot be used. Nothing when the
/// notice is not known to be the latest entry.
fn usable(
    history: &[TerminalTextRow],
    line: &TerminalTextRow,
    below: &[TerminalTextRow],
) -> Option<Result<Input, Unread>> {
    match read(history, line, below)? {
        Composer::Quota { input, .. } => Some(Ok(input)),
        Composer::Unread(reason) => Some(Err(reason)),
        Composer::Clear | Composer::Away(_) => None,
    }
}

fn clear(history: &[TerminalTextRow]) -> bool {
    matches!(read(history, &empty(), &footer()), Some(Composer::Clear))
}

fn text(rows: &[TerminalTextRow]) -> String {
    let rows: Vec<_> = rows.iter().map(row_text).collect();
    rows.iter()
        .map(|row| row.trim_end())
        .collect::<Vec<_>>()
        .join("\n")
}

#[test]
fn timed_error_has_to_end_the_transcript_at_a_live_composer() {
    let mut history = notice();
    assert!(matches!(
        read(&history, &empty(), &footer()),
        Some(Composer::Quota {
            retry: RetryTime {
                date: Some((2026, 11, 22)),
                hour: 2,
                minute: 23
            },
            input: Input::Empty,
            // The notice's own rows, the blank one under them and the composer's.
            rows: Rows { first: 2, end: 6 },
        })
    ));
    // Codex can flush a generated image after the error that ends its turn.
    let mut flushed = history.clone();
    flushed.extend([plain("  Generated image"), plain("")]);
    assert_eq!(
        usable(&flushed, &empty(), &footer()),
        Some(Ok(Input::Empty))
    );
    flushed.extend([
        sent("Next prompt"),
        plain(""),
        plain("  Generated image"),
        plain(""),
    ]);
    assert!(clear(&flushed));
    // The entry has to be red, whole and end in its time.
    history[2].cells[0].style.foreground = COLOR_DEFAULT;
    assert_eq!(usable(&history, &empty(), &footer()), None);
    history[2].cells[0].style.foreground = RED;
    assert_eq!(usable(&history[3..], &empty(), &footer()), None);
    history[3] = row("purchase more credits or try again at 5:00 P", RED, 0);
    assert_eq!(
        usable(&history, &empty(), &footer()),
        Some(Err(Unread::Time))
    );
    history.extend([plain("• Started a new turn"), plain("")]);
    assert!(clear(&history));
}

#[test]
fn a_transcript_scrolled_away_from_its_end_only_says_how_to_go_back() {
    let offer = |words: &str| [plain(&format!("{words:^COLUMNS$}")), plain("")];
    let back = offer("↓ Back to bottom · esc");
    let scrolled = [notice(), back.to_vec()].concat();
    let older = [&notice()[..2], &back].concat();
    // Any row can stand right above the offer: a message's last, or the notice's first.
    let under_message = [&notice()[..1], &back].concat();
    let under_notice = [&notice()[..3], &back].concat();
    let below = hints("");
    for above in [&scrolled, &older, &under_message, &under_notice] {
        let rows = Rows {
            first: above.len() - 2,
            end: above.len() + 1,
        };
        for line in [empty(), draft("fix it")] {
            assert!(matches!(
                read(above, &line, &below),
                Some(Composer::Away(Some(away))) if away == rows
            ));
        }
    }
    // Esc does something else where Codex offers another key, or in another conversation.
    let remapped = [&notice()[..], &offer("↓ Back to bottom · ctrl + end")].concat();
    assert!(read(&remapped, &empty(), &below).is_none());
    let side = hint("Ask a follow-up question");
    assert!(read(&scrolled, &side, &below).is_none());
}

/// The status line and the hint row Codex draws over a scrolled transcript, `right` 48 columns in.
fn hints(right: &str) -> Vec<TerminalTextRow> {
    vec![
        plain(""),
        plain("  gpt-6.1-terra medium · ~/project"),
        plain(&format!("{:48}{right}", "  enter/esc latest · ? shortcuts")),
    ]
}

#[test]
fn esc_is_no_way_back_where_it_changes_the_mode_of_the_vim_keys() {
    let back = plain(&format!("{:^COLUMNS$}", "↓ Back to bottom · esc"));
    let scrolled = [notice(), vec![back, plain("")]].concat();
    let goes_back = |line, right| match read(&scrolled, line, &hints(right)) {
        Some(Composer::Away(rows)) => rows.is_some(),
        _ => panic!("{right}"),
    };
    let (empty, draft) = (empty(), draft("fix it"));
    for right in [
        "INSERT",
        "REPLACE  ⚠ 3 warnings · f2 to view",
        "INSERT | Plan mode  ⚠ 3 warnings · f2 to view",
        // The label had no room, or there is none.
        "                      ⚠ 4 warnings · f2 to view",
    ] {
        assert!(!goes_back(&empty, right), "{right}");
        assert!(!goes_back(&draft, right), "{right}");
    }
    // Normal mode stays, and Enter submits a draft there, but nothing is typed into an empty
    // composer.
    assert!(goes_back(&draft, "NORMAL"));
    assert!(!goes_back(&empty, "NORMAL"));
}

#[test]
fn the_footer_is_known_by_its_place_whatever_it_says() {
    let rule = "─".repeat(76);
    let footers = [
        // The effort `persistent` labels the hint row too, unless a goal says more.
        footer(),
        vec![
            plain(""),
            plain("  GPT-6.3-Astra persistent · Context 92% used · 5h 0% left · weekly 84%"),
            plain("                                     Goal hit usage limits (/goal resume)"),
        ],
        // A person orders the status items, and can leave the model out.
        vec![
            plain(""),
            plain("  ~/project · main · 5h 0% left"),
            plain("  ← for agents · ? for shortcuts                 ⚠ 7 warnings · f2 to view"),
        ],
        vec![
            plain(""),
            plain("  GPT-6.1 Terra turbo fast · Context 54% used · 5h 0% left"),
            plain("  weekly 22% left"),
            plain("  f1 for shortcuts                       Plan mode (shift+tab to cycle)"),
        ],
        // Without a status line the context meter shares the hint row.
        vec![
            plain(""),
            plain("  ? for shortcuts                                    100% context left"),
        ],
        // Codex rules the composer off where it does not know the terminal's background.
        vec![
            plain(&rule),
            plain("  gpt-6.1-terra medium · ~/project"),
            plain("  ? for shortcuts"),
            plain(""),
        ],
        // A long draft on a short screen leaves no room for it.
        vec![plain("")],
    ];
    for below in footers {
        for (line, input) in [
            (empty(), Input::Empty),
            (draft("[Image #1] fix it"), Input::Draft),
        ] {
            assert_eq!(
                usable(&notice(), &line, &below),
                Some(Ok(input)),
                "{}",
                text(&below)
            );
        }
    }
}

#[test]
fn rows_that_are_no_footer_leave_the_notice_unused() {
    let list: Vec<_> = std::iter::once(plain(""))
        .chain((1..=8).map(|entry| plain(&format!("  /command-{entry}  what it does"))))
        .collect();
    let mut side = plain("  Side from main thread · ⌃/ to switch · ⌃c to close");
    for cell in &mut side.cells[2..6] {
        cell.style.flags = BOLD;
    }
    for below in [
        list,
        // A side conversation is not the conversation that hit the limit.
        vec![plain(""), plain("  gpt-6.1-terra medium"), side],
        // Something else is drawn under the composer.
        vec![plain(""), plain("Allow this command?"), plain("  1. Yes")],
        vec![
            plain(""),
            plain("  gpt-6.1-terra medium"),
            plain(""),
            plain("C:\\project>"),
        ],
    ] {
        for line in [empty(), draft("fix it")] {
            assert_eq!(
                usable(&notice(), &line, &below),
                Some(Err(Unread::Footer)),
                "{}",
                text(&below)
            );
        }
    }
}

#[test]
fn a_composer_is_empty_when_only_a_faint_hint_follows_its_bold_prompt() {
    for line in [
        empty(),
        hint("Describe the next task"),
        marked('»', BOLD, "Ask Codex to do anything", FAINT),
    ] {
        assert_eq!(
            usable(&notice(), &line, &footer()),
            Some(Ok(Input::Empty)),
            "{}",
            row_text(&line)
        );
    }
    // The same words typed by a person are a draft.
    assert_eq!(
        usable(&notice(), &draft("Ask Codex to do anything"), &footer()),
        Some(Ok(Input::Draft))
    );
    for line in [
        // Another input of Codex's, such as a goal being edited, has a coloured prompt.
        marked('›', 0, "Type a goal and press Enter", FAINT),
        // Codex dims the prompt while it takes no input.
        marked('›', FAINT, "Input disabled.", FAINT),
        // These two composers belong to other conversations.
        hint("Ask a follow-up question"),
        hint("Viewing sub-agent — direct input is disabled"),
        // Nothing says that the composer is ready.
        hint(""),
    ] {
        assert_eq!(
            usable(&notice(), &line, &footer()),
            Some(Err(Unread::Composer)),
            "{}",
            row_text(&line)
        );
    }
    // Vim's normal mode can run the prompt's characters as commands. A draft needs only Enter.
    let mut normal = footer();
    normal[2] = plain("  ? for shortcuts                                                NORMAL");
    assert_eq!(
        usable(&notice(), &empty(), &normal),
        Some(Err(Unread::Composer))
    );
    assert_eq!(
        usable(&notice(), &draft("fix it"), &normal),
        Some(Ok(Input::Draft))
    );
}

#[test]
fn a_draft_is_recognized_on_one_line_or_several() {
    // The cursor is on the draft's last line, and a blank line may sit inside it.
    let mut above = notice();
    above.extend([
        filled(plain("")),
        filled(draft("fix the failing build")),
        filled(plain("")),
    ]);
    let last = filled(plain("  then run the tests"));
    assert_eq!(usable(&above, &last, &footer()), Some(Ok(Input::Draft)));
    // Ctrl+R searches earlier prompts from the hint row, where Enter would take what it found.
    above.extend([plain("  gpt-6.1-terra medium · ~/project")]);
    let query = plain("  reverse-i-search: build  enter accept · esc cancel");
    assert_eq!(
        usable(&above, &query, &[plain("")]),
        Some(Err(Unread::Composer))
    );
}

#[test]
fn a_list_over_the_composer_is_neither_a_newer_message_nor_in_a_banners_way() {
    let mut banner = notice();
    banner.extend([
        plain("  Usage limit reached"),
        plain("  Your included usage is depleted."),
        plain("  Choose an action to continue."),
        plain(""),
        option("1. Open usage settings"),
        plain("  2. View usage"),
        plain("  3. Extra action"),
        plain(""),
        row(
            "  Press a number to choose · esc to dismiss",
            COLOR_DEFAULT,
            FAINT,
        ),
        row("  · type to continue", COLOR_DEFAULT, FAINT),
        plain(""),
        plain(""),
    ]);
    assert_eq!(usable(&banner, &empty(), &footer()), Some(Ok(Input::Empty)));
    assert_eq!(
        usable(&banner, &draft("fix it"), &footer()),
        Some(Ok(Input::Draft))
    );
    // A numbered message sent after the notice still replaces it.
    let mut newer = notice();
    newer.extend([sent("1. fix the build"), plain("  2. run it"), plain("")]);
    assert!(clear(&newer));
    // Enter takes the marked row of open suggestions instead of sending the draft.
    let mut suggestions = notice();
    suggestions.extend([
        plain("  Mentions"),
        plain(""),
        plain("  build.rs  apps/server"),
        option("build.zig  apps/host"),
        plain(""),
        row(
            "  enter/tab insert · esc close · ↑/↓ select",
            COLOR_DEFAULT,
            FAINT,
        ),
        plain(""),
    ]);
    assert_eq!(
        usable(&suggestions, &draft("fix @build"), &footer()),
        Some(Err(Unread::Composer))
    );
}

#[test]
fn a_conversation_is_read_from_its_own_columns() {
    let rows = [notice(), vec![empty()], footer()].concat();
    let cursor = notice().len();
    let beside = |divider: &dyn Fn(usize) -> &'static str| {
        let mut rows = rows.clone();
        for (index, row) in rows.iter_mut().enumerate() {
            row.cells.extend(plain(divider(index)).cells.drain(..1));
            row.cells.extend(plain("  A step of the plan").cells);
        }
        rows
    };
    let split = beside(&|_| "│");
    assert!(matches!(
        composer_at(&conversation(&split, 2), cursor),
        Some(Composer::Quota {
            input: Input::Empty,
            ..
        })
    ));
    let other = conversation(&split, COLUMNS + 3);
    assert_eq!(text(&other[cursor..=cursor]), "  A step of the plan");
    // A line that does not run down the whole screen belongs to the conversation.
    let table = beside(&|index| if index == cursor { " " } else { "│" });
    assert_eq!(text(&conversation(&table, 2)), text(&table));
}

/// The clock of a machine `offset` seconds east of UTC at `now`.
fn machine(now: u64, offset: i32) -> LocalTime {
    LocalTime {
        now,
        offset,
        change: None,
    }
}

/// The start of a minute of November 2026 in UTC, where the machine of these fixtures is.
fn local_at(day: u16, hour: u16, minute: u16) -> u64 {
    const FIRST: u64 = 1_793_491_200_000;
    FIRST + ((u64::from(day) - 1) * 24 * 60 + u64::from(hour * 60 + minute)) * MINUTE_MS
}

#[test]
fn reset_time_uses_the_host_date_and_waits_through_the_displayed_minute() {
    let at = local_at;
    let now = at(23, 8, 0);
    let today = retry_time("■ You've hit your usage limit. Try again at 12:03 PM.").unwrap();
    let deadline = |retry: RetryTime, now, since| retry.deadline(machine(now, 0), now, since);
    assert_eq!(deadline(today, now, now), Some(at(23, 12, 4)));
    assert_eq!(deadline(today, now, at(22, 8, 0)), None);
    assert_eq!(deadline(today, at(23, 12, 4), now), None);
    let week = retry_time("■ You’ve hit your usage limit for Example. Switch to another model now, or try again at Nov 30th, 2026 12:01 AM.").unwrap();
    assert_eq!(deadline(week, now, now), Some(at(30, 0, 2)));
    for message in [
        "■ You've hit your usage limit. Try again later.",
        "■ Your workspace is out of credits. Try again at 10:30 AM.",
        "■ You've hit your usage limit. Try again at 00:00 AM.",
        "■ You've hit your usage limit. Try again at 10:62 PM.",
        "■ You've hit your usage limit. Try again at Nov 23rd, 2026 10:30 AM. Trailing text",
    ] {
        assert!(retry_time(message).is_none(), "{message}");
    }
}

/// This computer is on Pacific time, eight hours behind the machine on UTC that Codex runs on.
#[test]
fn a_reset_time_is_read_on_the_clock_of_the_machine_that_printed_it() {
    let read = |time: &str| {
        retry_time(&format!(
            "■ You've hit your usage limit. Try again at {time}."
        ))
        .unwrap()
    };
    let at = |retry: RetryTime, now, since| retry.deadline(machine(now, 0), now, since);
    // 20:00 on the 22nd here is already the 23rd there, and 22:09 here is 6:09 there.
    let evening = local_at(23, 4, 0);
    let morning = Some(local_at(23, 6, 10));
    assert_eq!(at(read("6:09 AM"), evening, evening - MINUTE_MS), morning);
    let dated = read("Nov 23rd, 2026 6:09 AM");
    assert_eq!(at(dated, evening, evening - MINUTE_MS), morning);
    // 16:05 on the 22nd here is just past midnight there: a time read before it named the 22nd.
    let midnight = local_at(23, 0, 5);
    assert_eq!(at(read("6:09 AM"), midnight, local_at(22, 23, 50)), None);
    assert_eq!(at(dated, midnight, local_at(22, 23, 50)), morning);
    // Midnight here, 8:00 there, parts neither the evidence from the notice nor today from its time.
    let late = local_at(23, 8, 10);
    let noon = Some(local_at(23, 11, 31));
    assert_eq!(at(read("11:30 AM"), late, local_at(23, 7, 50)), noon);
    // The other way round, a machine on Pacific time that this computer on UTC reads.
    let there = |retry: RetryTime, now, since| retry.deadline(machine(now, -28_800), now, since);
    let same_day = Some(local_at(23, 7, 31));
    assert_eq!(
        there(read("11:30 PM"), local_at(23, 0, 5), local_at(22, 23, 50)),
        same_day
    );
    let dated = read("Nov 23rd, 2026 12:30 AM");
    let next_day = Some(local_at(23, 8, 31));
    assert_eq!(
        there(dated, local_at(23, 0, 5), local_at(22, 23, 50)),
        next_day
    );
}

#[test]
fn today_is_the_date_a_wrong_clock_on_that_machine_shows() {
    let retry = retry_time("■ You've hit your usage limit. Try again at 1:00 AM.").unwrap();
    // Ten minutes fast, it shows the 23rd already, so it leaves the date of 1:00 out.
    let now = local_at(22, 23, 55);
    let fast = machine(now + 10 * MINUTE_MS, 0);
    let due = Some(local_at(23, 1, 1));
    assert_eq!(retry.deadline(fast, now, now - MINUTE_MS), due);
}

use super::super::state::{
    Arming, Attempt, Delivery, End, Gate, Keys, Reason, Run, Saved, Screen, Step,
};
use crate::session_coordinator::{HostAgentRun, identify_host_agent};
use orchbee_capability_node_protocol::{
    HostCreationId, HostEpoch, HostTerminalId, HostTerminalIdentity, SendScreenGate,
};
use orchbee_terminal_protocol::{
    AttachmentId, SCREEN_GATE_QUIET_MILLISECONDS, TerminalFrameRoute, TerminalId, TerminalProcess,
    TerminalProcessConsole, TerminalProcessInfo,
};
use orchbee_workbench_protocol::{QuotaResumePhase, QuotaResumeStop, QuotaResumeView};
use std::{
    num::NonZeroU64,
    time::{Duration, Instant},
};

struct Timeline {
    run: Run,
    attachment_id: AttachmentId,
    epoch: [u8; 16],
    tick: Instant,
    /// Whether samples can read the time zone of the terminal's machine.
    zone_known: bool,
}

impl Timeline {
    fn new(born: Option<u64>) -> Self {
        let attachment_id = AttachmentId::from_bytes([1; 16]).unwrap();
        let terminal = [2; 16];
        let epoch = [3; 16];
        let process = TerminalProcessInfo {
            attachment_id,
            terminal_id: TerminalId::from_bytes(terminal).unwrap(),
            root_pid: 4,
            processes: vec![TerminalProcess {
                pid: 4,
                parent_pid: None,
                creation_time: 134_116_992_000_000_000,
                console: TerminalProcessConsole::Attached,
                image: Some("C:/fixtures/codex.exe".into()),
                command_line: Some("codex".into()),
                current_directory: None,
            }],
            launch_kind: None,
        };
        let agent: HostAgentRun = identify_host_agent(&process, None).unwrap();
        let identity = HostTerminalIdentity::new(
            HostCreationId::from_bytes([7; 16]).unwrap(),
            HostEpoch::from_bytes(epoch).unwrap(),
            HostTerminalId::from_bytes(terminal).unwrap(),
        );
        Self {
            run: Run::new(identity, agent, born),
            attachment_id,
            epoch,
            tick: Instant::now(),
            zone_known: true,
        }
    }

    fn see(
        &mut self,
        generation: u64,
        revision: u64,
        screen: Screen,
        now: u64,
        enabled: bool,
    ) -> Option<SendScreenGate> {
        match self.step(generation, revision, screen, now, enabled) {
            Step::Send(Attempt {
                gate: Gate::Frame(gate),
                ..
            }) => Some(gate),
            _ => None,
        }
    }

    /// What a sample types while the rows it names stand, and how much longer than the Host's quiet
    /// time nobody may have acted before that.
    fn by_rows(&mut self, revision: u64, screen: Screen, now: u64) -> Option<(Keys, Duration)> {
        match self.step(1, revision, screen, now, true) {
            Step::Send(Attempt {
                keys,
                gate: Gate::Rows { rows: ROWS, age },
            }) => Some((keys, age)),
            _ => None,
        }
    }

    fn answer(&mut self, keys: Keys, delivery: Delivery, now: u64) -> Step {
        self.run
            .answered(keys, delivery, now, self.at(now), self.at(now))
    }

    fn at(&self, now: u64) -> Instant {
        self.tick + Duration::from_millis(now.saturating_sub(local_at(22, 0, 0)))
    }

    /// One sample; no screen where it shows nothing that is known.
    fn step(
        &mut self,
        generation: u64,
        revision: u64,
        screen: impl Into<Option<Screen>>,
        now: u64,
        enabled: bool,
    ) -> Step {
        let frame = TerminalFrameRoute {
            attachment_id: self.attachment_id,
            host_epoch: orchbee_terminal_protocol::HostEpoch::from_bytes(self.epoch).unwrap(),
            sequence: NonZeroU64::MIN,
            generation: NonZeroU64::new(generation).unwrap(),
            revision,
            base_revision: None,
        };
        self.run.sampled(now);
        let zone_known = self.zone_known;
        self.run.observe(
            frame,
            screen.into(),
            now,
            self.at(now),
            || zone_known.then(|| machine(now, 0)),
            || enabled,
        )
    }
}

const ROWS: Rows = Rows { first: 3, end: 9 };

fn quota_with(input: Input) -> Screen {
    Screen::Quota {
        retry: retry_time("■ You've hit your usage limit. Try again at 5:00 PM.").unwrap(),
        input,
        rows: ROWS,
    }
}

fn same_time_quota() -> Screen {
    quota_with(Input::Empty)
}

#[test]
fn a_restart_does_not_arm_an_existing_notice() {
    let due = local_at(23, 17, 1);
    let quota = same_time_quota();
    let mut timeline = Timeline::new(None);
    assert!(timeline.see(1, 10, quota, due - MINUTE_MS, true).is_none());
    assert!(timeline.see(1, 12, quota, due, true).is_none());
    assert!(timeline.see(2, 13, quota, due + 1, true).is_none());

    let explicit = Screen::Quota {
        retry: retry_time("■ You've hit your usage limit. Try again at Nov 23rd, 2026 5:00 PM.")
            .unwrap(),
        input: Input::Empty,
        rows: ROWS,
    };
    let mut timeline = Timeline::new(None);
    assert!(
        timeline
            .see(1, 10, explicit, due - MINUTE_MS, true)
            .is_none()
    );
    assert!(timeline.see(1, 11, explicit, due, true).is_none());
}

#[test]
fn a_time_zone_that_was_not_read_with_the_notice_is_read_with_a_later_sample() {
    let due = local_at(23, 17, 1);
    let quota = same_time_quota();
    let mut timeline = Timeline::new(None);
    let mut now = due - 9 * MINUTE_MS;
    assert_eq!(timeline.step(1, 10, Screen::Clear, now, true), Step::Quiet);
    timeline.zone_known = false;
    now += 1000;
    let unzoned = timeline.step(1, 11, quota, now, true);
    assert_eq!(unzoned, Step::Notice(Arming::NoTimeZone));
    let told = shown(&timeline, true, now).unwrap();
    assert_eq!(told.stop, Some(QuotaResumeStop::NoTimeZone));
    // It is recorded once, however long it lasts.
    for revision in 11..20 {
        now += 1000;
        assert_eq!(timeline.step(1, revision, quota, now, true), Step::Quiet);
    }
    timeline.zone_known = true;
    let armed = timeline.step(1, 20, quota, now, true);
    assert_eq!(armed, Step::Notice(Arming::Armed(due - now)));
    let view = shown(&timeline, true, now).unwrap();
    let waiting = QuotaResumePhase::Waiting;
    assert_eq!((view.phase, view.at), (waiting, Some(due)));
    assert_eq!(
        view.notice, told.notice,
        "a line closed before stays closed"
    );
    let gate = timeline.see(1, 20, quota, due, true).unwrap();
    assert_eq!(
        gate.first_revision, 11,
        "a person's input since the notice first showed still counts"
    );

    // The same goes for a notice that no turn was seen to end with.
    let mut timeline = Timeline::new(None);
    timeline.zone_known = false;
    timeline.step(1, 10, quota, now, true);
    timeline.zone_known = true;
    assert_eq!(timeline.step(1, 10, quota, now + 1, true), Step::Quiet);
    assert_eq!(shown(&timeline, true, now + 1).unwrap().at, Some(due));
}

#[test]
fn an_old_time_only_notice_keeps_its_date_across_unreadable_frames() {
    let mut timeline = Timeline::new(None);
    let due = local_at(22, 17, 1);
    let quota = same_time_quota();
    assert!(
        timeline
            .see(1, 1, Screen::Clear, due - 2 * MINUTE_MS, true)
            .is_none()
    );
    assert!(timeline.see(1, 2, quota, due - MINUTE_MS, true).is_none());
    // Samples without a complete composer or readable notice do not enter the
    // state machine. A new generation cannot manufacture a new occurrence.
    let tomorrow = local_at(23, 17, 1);
    assert!(
        timeline
            .see(2, 5, Screen::Clear, tomorrow - MINUTE_MS, true)
            .is_none()
    );
    let gate = timeline
        .see(3, 6, quota, tomorrow - MINUTE_MS, true)
        .expect("the first deadline has passed");
    assert_eq!(gate.first_revision, 2);
    timeline.answer(Keys::Prompt, Delivery::Queued, tomorrow - MINUTE_MS);
    assert!(timeline.see(3, 7, quota, tomorrow, true).is_none());
}

#[test]
fn a_notice_that_stays_unreadable_is_recorded_once_and_keeps_its_deadline() {
    let mut timeline = Timeline::new(None);
    let due = local_at(22, 17, 1);
    let mut see = |revision, screen, now| timeline.step(1, revision, screen, now, true);
    let unread = Screen::Unread(Unread::Footer);
    let quota = same_time_quota();
    assert_eq!(see(1, Screen::Clear, due - 9 * MINUTE_MS), Step::Quiet);
    assert!(matches!(
        see(2, quota, due - 8 * MINUTE_MS),
        Step::Notice(_)
    ));
    // A person at the composer covers it for a moment.
    assert_eq!(see(3, unread, due - 7 * MINUTE_MS), Step::Quiet);
    assert_eq!(see(4, quota, due - 6 * MINUTE_MS), Step::Quiet);
    let since = due - 5 * MINUTE_MS;
    assert_eq!(see(5, unread, since), Step::Quiet);
    assert_eq!(see(5, unread, since + MINUTE_MS - 1), Step::Quiet);
    assert_eq!(
        see(5, unread, since + MINUTE_MS),
        Step::Unread(Unread::Footer)
    );
    assert_eq!(see(6, unread, since + 3 * MINUTE_MS), Step::Quiet);
    assert!(matches!(see(7, quota, due), Step::Send(..)));
}

#[test]
fn resizing_and_switching_off_preserve_the_original_input_floor() {
    let due = local_at(23, 17, 1);
    let quota = same_time_quota();
    let mut timeline = Timeline::new(None);
    assert!(
        timeline
            .see(1, 10, Screen::Clear, due - 2 * MINUTE_MS, false)
            .is_none()
    );
    assert!(timeline.see(1, 11, quota, due - MINUTE_MS, false).is_none());
    assert!(timeline.see(2, 15, quota, due, false).is_none());
    let gate = timeline.see(3, 21, quota, due + 1, true).unwrap();
    assert_eq!(
        (gate.generation.get(), gate.revision, gate.first_revision),
        (3, 21, 11)
    );
    timeline.answer(Keys::Prompt, Delivery::Queued, due + 1);
    assert!(timeline.see(3, 22, quota, due + 4_000, false).is_none());
    assert!(timeline.see(3, 23, quota, due + 5_000, true).is_none());
}

#[test]
fn a_new_observed_turn_can_hit_the_same_reset_time() {
    let due = local_at(23, 17, 1);
    let quota = same_time_quota();
    let mut timeline = Timeline::new(Some(due - 3 * MINUTE_MS));
    assert!(
        timeline
            .see(1, 10, quota, due - 2 * MINUTE_MS, true)
            .is_none()
    );
    assert!(
        timeline
            .see(1, 12, Screen::Working, due - MINUTE_MS, true)
            .is_none()
    );
    assert!(
        timeline
            .see(1, 13, Screen::Working, due - 5000, true)
            .is_none()
    );
    assert!(timeline.see(1, 14, quota, due - 1000, true).is_none());
    let gate = timeline.see(1, 15, quota, due, true).unwrap();
    assert_eq!((gate.pid.get(), gate.revision), (4, 15));
    assert!(
        (13..=14).contains(&gate.first_revision),
        "the floor lies between the turn's last working screen and the notice: {}",
        gate.first_revision
    );
}

#[test]
fn input_that_a_working_turn_took_does_not_take_over_its_notice() {
    let due = local_at(23, 17, 1);
    let quota = same_time_quota();
    let mut timeline = Timeline::new(None);
    let start = due - 30 * MINUTE_MS;
    assert!(timeline.see(1, 10, Screen::Working, start, true).is_none());
    // A person's follow-up lands between these frames, and Codex takes it while the turn works.
    assert!(
        timeline
            .see(1, 40, Screen::Working, start + MINUTE_MS, true)
            .is_none()
    );
    assert!(timeline.see(1, 41, quota, due - MINUTE_MS, true).is_none());
    let gate = timeline.see(1, 41, quota, due, true).unwrap();
    assert!(
        (40..=41).contains(&gate.first_revision),
        "input before the turn's last working screen took over the notice: floor {}",
        gate.first_revision
    );
}

#[test]
fn each_observed_turn_has_its_own_input_floor() {
    let due = local_at(23, 17, 1);
    let quota = same_time_quota();
    let mut timeline = Timeline::new(None);
    let start = due - 10 * MINUTE_MS;
    assert!(timeline.see(1, 10, Screen::Working, start, true).is_none());
    assert!(
        timeline
            .see(1, 20, Screen::Clear, start + 1000, true)
            .is_none()
    );
    // The person's key that submits the second turn lands between these frames.
    assert!(
        timeline
            .see(1, 30, Screen::Working, start + 2000, true)
            .is_none()
    );
    assert!(timeline.see(1, 31, quota, due - 1000, true).is_none());
    let gate = timeline.see(1, 31, quota, due, true).unwrap();
    assert_eq!(gate.first_revision, 30);
}

#[test]
fn a_machine_that_slept_through_the_deadline_resumes_on_waking() {
    let due = local_at(23, 17, 1);
    let quota = same_time_quota();
    let mut timeline = Timeline::new(None);
    assert!(
        timeline
            .see(1, 10, Screen::Clear, due - 2 * MINUTE_MS, true)
            .is_none()
    );
    assert!(timeline.see(1, 11, quota, due - MINUTE_MS, true).is_none());
    // It may sleep again before the prompt went in. Awake, it goes on for five minutes.
    let mut wake = due;
    for _ in 0..2 {
        wake += 6 * 60 * MINUTE_MS;
        assert!(timeline.see(1, 11, quota, wake, true).is_some());
    }
    let last = wake + 4 * MINUTE_MS;
    assert!(timeline.see(1, 12, quota, last, true).is_some());
    let closed = timeline.step(1, 12, quota, last + MINUTE_MS, true);
    assert_eq!(closed, Step::End(End::Expired(None), 3));
}

#[test]
fn a_notice_hidden_for_hours_on_a_machine_that_is_awake_is_not_answered_later() {
    let due = local_at(23, 17, 1);
    let mut timeline = stopped(due);
    assert!(timeline.see(1, 11, same_time_quota(), due, true).is_some());
    let busy = Delivery::Retry(Reason::PersonRecent);
    assert_eq!(timeline.answer(Keys::Prompt, busy, due), Step::Quiet);
    // A person opens Codex's transcript, which shows neither the notice nor a composer.
    for second in 1..2 * 60 * 60 {
        timeline.run.sampled(due + second * 1000);
    }
    let later = due + 2 * 60 * MINUTE_MS;
    let closed = timeline.step(1, 12, same_time_quota(), later, true);
    let reason = Some(Reason::PersonRecent);
    assert_eq!(closed, Step::End(End::Expired(reason), 1));
}

#[test]
fn safe_retries_outlast_redraws_and_reconnections_but_expire() {
    let due = local_at(23, 17, 1);
    let quota = same_time_quota();
    let mut timeline = Timeline::new(Some(due - 2 * MINUTE_MS));
    assert!(timeline.see(1, 10, quota, due - MINUTE_MS, true).is_none());
    let gate = timeline.see(1, 10, quota, due, true).unwrap();
    assert_eq!(
        gate.first_revision, 0,
        "a launch without a prior observation requires a terminal untouched by a person"
    );
    for round in 1..=6 {
        let retry = due + round * SCREEN_GATE_QUIET_MILLISECONDS;
        assert!(
            timeline
                .see(2, 10 + round, quota, retry - 1, true)
                .is_none()
        );
        assert!(timeline.see(2, 10 + round, quota, retry, true).is_some());
    }
    assert!(
        timeline
            .see(3, 24, quota, due + 4 * MINUTE_MS, true)
            .is_some()
    );
    assert!(
        timeline
            .see(3, 25, quota, due + 5 * MINUTE_MS, true)
            .is_none()
    );
}

#[test]
fn a_delivery_failure_is_retryable_only_below_the_input_frontier() {
    use super::super::{WorkerOperationResult, WorkerRequestError, delivery};
    use crate::worker_obcn_carrier::{WorkerResponseFailure, WorkerTransportFailure};
    use orchbee_capability_node_protocol::{
        OperationId, SendCleanupStatus, SendProgress, SendRejection, SendScreenState,
        SendUnavailable, TerminalSendOutcome, TerminalSendResult,
    };

    for by_rows in [false, true] {
        let closed = WorkerRequestError::NotDelivered(WorkerTransportFailure::Closed);
        assert!(matches!(delivery(Err(closed), by_rows), Delivery::Retry(_)));
        let lost =
            WorkerRequestError::PostDeliveryOutcomeUnknown(WorkerResponseFailure::Disconnected);
        assert_eq!(delivery(Err(lost), by_rows), Delivery::Unknown);
    }
    let result = |outcome| {
        Ok(WorkerOperationResult::Send(
            TerminalSendResult::new(OperationId::from_bytes([4; 16]).unwrap(), outcome).unwrap(),
        ))
    };
    assert!(matches!(
        delivery(
            result(TerminalSendOutcome::Unavailable {
                reason: SendUnavailable::HostUnavailable,
                progress: SendProgress::none(),
                cleanup: SendCleanupStatus::Confirmed,
            }),
            false
        ),
        Delivery::Retry(_),
    ));
    let refused = |reason, by_rows| {
        let refusal = TerminalSendOutcome::Rejected {
            reason,
            progress: SendProgress::none(),
            cleanup: SendCleanupStatus::Confirmed,
        };
        delivery(result(refusal), by_rows)
    };
    // The gate on rows dates a person's input by time, so there it only says to wait.
    let person = SendRejection::ScreenRefused(SendScreenState::PersonInput);
    assert!(matches!(refused(person, false), Delivery::Refused(_)));
    assert!(matches!(refused(person, true), Delivery::Retry(_)));
    // Only that gate can be missing where the other one works.
    let old = SendRejection::HostScreenGateUnsupported;
    assert!(matches!(refused(old, false), Delivery::Refused(_)));
    assert_eq!(refused(old, true), Delivery::TooOld);
}

/// A timeline whose turn stopped at the notice on revision 11 and is due.
fn stopped(due: u64) -> Timeline {
    let mut timeline = Timeline::new(None);
    let turn = due - 2 * MINUTE_MS;
    assert_eq!(
        timeline.step(1, 10, Screen::Working, turn, true),
        Step::Quiet
    );
    let notice = timeline.step(1, 11, same_time_quota(), due - MINUTE_MS, true);
    assert!(matches!(notice, Step::Notice(_)));
    timeline
}

/// The same after the prompt went in alone at `due`, since the Host knows of a person's input.
fn typed_alone(due: u64, delivery: Delivery) -> Timeline {
    let quota = same_time_quota();
    let mut timeline = stopped(due);
    let gate = timeline.see(1, 11, quota, due, true).unwrap();
    assert_eq!(gate.first_revision, 10);
    let touched = Delivery::Refused(Reason::PersonInput);
    assert_eq!(timeline.answer(Keys::Prompt, touched, due), Step::Quiet);
    assert_eq!(
        timeline.by_rows(11, quota, due),
        Some((Keys::PromptAlone, Duration::ZERO))
    );
    assert_eq!(
        timeline.answer(Keys::PromptAlone, delivery, due),
        Step::Quiet
    );
    timeline
}

#[test]
fn a_person_who_only_looked_leaves_the_notice_to_be_answered_once() {
    let due = local_at(23, 17, 1);
    let (empty, draft) = (same_time_quota(), quota_with(Input::Draft));
    // An answer that was lost may stand for a prompt that was typed.
    for delivery in [Delivery::Queued, Delivery::Unknown] {
        let mut timeline = typed_alone(due, delivery);
        // Codex has yet to draw the prompt, and nothing types it again.
        for second in 1..=5 {
            let now = due + second * 1000;
            assert_eq!(timeline.step(1, 11, empty, now, true), Step::Quiet);
        }
        // What a person did before the prompt went in does not hold its Enter back.
        let now = due + 6000;
        assert_eq!(
            timeline.by_rows(12, draft, now),
            Some((Keys::Enter, Duration::from_secs(6)))
        );
        assert_eq!(
            timeline.answer(Keys::Enter, Delivery::Queued, now),
            Step::End(End::Queued, 3)
        );
        let later = timeline.step(1, 12, draft, now + MINUTE_MS, true);
        assert_eq!(later, Step::Quiet);
    }
}

#[test]
fn an_enter_comes_well_after_a_slow_host_took_the_prompt() {
    let due = local_at(23, 17, 1);
    let (quota, draft) = (same_time_quota(), quota_with(Input::Draft));
    let mut timeline = stopped(due);
    assert!(timeline.see(1, 11, quota, due, true).is_some());
    let touched = Delivery::Refused(Reason::PersonInput);
    assert_eq!(timeline.answer(Keys::Prompt, touched, due), Step::Quiet);
    assert!(timeline.by_rows(11, quota, due).is_some());
    let answered = due + 2000;
    let typed = timeline.run.answered(
        Keys::PromptAlone,
        Delivery::Queued,
        due,
        timeline.at(due),
        timeline.at(answered),
    );
    assert_eq!(typed, Step::Quiet);
    assert_eq!(timeline.by_rows(12, draft, answered + 499), None);
    // Whoever acted while the Host took its time holds the Enter back.
    let now = answered + 500;
    assert_eq!(
        timeline.by_rows(12, draft, now),
        Some((Keys::Enter, Duration::from_millis(2500)))
    );
}

#[test]
fn a_prompt_that_ends_in_a_mention_goes_in_past_its_last_word() {
    use orchbee_capability_node_protocol::SendRecord;
    for keys in [Keys::Prompt, Keys::PromptAlone] {
        for prompt in ["continue as said in @notes", "continue with $tidy"] {
            let records = super::super::records(keys, prompt).unwrap();
            let Some(SendRecord::Paste { content }) = records.as_slice().first() else {
                panic!("the prompt is pasted");
            };
            let pasted = str::from_utf8(content.as_bytes()).unwrap();
            assert_eq!(pasted.trim_end(), prompt);
            assert!(pasted.ends_with(' '), "{pasted}");
        }
    }
}

#[test]
fn a_typed_prompt_that_a_person_changes_waits_for_them_and_is_reported() {
    let due = local_at(23, 17, 1);
    let (empty, draft) = (same_time_quota(), quota_with(Input::Draft));
    let busy = Delivery::Retry(Reason::PersonRecent);
    let mut timeline = typed_alone(due, Delivery::Queued);
    let mut now = due;
    let end = loop {
        now += SCREEN_GATE_QUIET_MILLISECONDS;
        match timeline.step(1, now, draft, now, true) {
            Step::Send(Attempt {
                keys: Keys::Enter,
                gate: Gate::Rows { age, .. },
            }) => {
                // However long ago the prompt went in, half a minute of quiet will do.
                assert!(age <= Duration::from_secs(27));
                assert_eq!(timeline.answer(Keys::Enter, busy, now), Step::Quiet);
            }
            step => break step,
        }
    };
    assert_eq!(now, due + 5 * MINUTE_MS);
    let reason = Some(Reason::PersonRecent);
    assert!(matches!(end, Step::End(End::Unsubmitted(left), _) if left == reason));

    // Whoever takes the prompt out has decided.
    let mut timeline = typed_alone(due, Delivery::Queued);
    let now = due + 1000;
    assert!(timeline.by_rows(12, draft, now).is_some());
    assert_eq!(timeline.answer(Keys::Enter, busy, now), Step::Quiet);
    let removed = timeline.step(1, 13, empty, now + 1000, true);
    assert_eq!(removed, Step::End(End::Refused(Reason::PromptRemoved), 3));
    let later = timeline.step(1, 13, empty, now + MINUTE_MS, true);
    assert_eq!(later, Step::Quiet);
}

#[test]
fn a_persons_input_spends_an_old_notice_and_one_at_an_older_host() {
    let due = local_at(23, 17, 1);
    let quota = same_time_quota();
    let touched = Delivery::Refused(Reason::PersonInput);
    let spent = End::Refused(Reason::PersonInput);
    // `codex resume` shows its welcome card first, or the whole conversation at once.
    for welcome in [false, true] {
        let start = due - 2 * MINUTE_MS;
        let mut timeline = Timeline::new(Some(start));
        if welcome {
            assert_eq!(timeline.step(1, 9, Screen::Clear, start, true), Step::Quiet);
        }
        assert!(timeline.see(1, 10, quota, due - MINUTE_MS, true).is_none());
        let scrolled = timeline.step(1, 11, Screen::Away(Some(ROWS)), due, true);
        assert_eq!(scrolled, Step::Quiet);
        let gate = timeline.see(1, 12, quota, due, true).unwrap();
        assert_eq!(gate.first_revision, if welcome { 10 } else { 0 });
        assert_eq!(
            timeline.answer(Keys::Prompt, touched, due),
            Step::End(spent, 1)
        );
    }

    let mut timeline = typed_alone(due, Delivery::TooOld);
    assert!(timeline.see(1, 11, quota, due + 1, true).is_some());
    assert_eq!(
        timeline.answer(Keys::Prompt, touched, due + 1),
        Step::End(spent, 3)
    );
}

#[test]
fn a_scrolled_transcript_is_taken_back_to_its_end_once() {
    let due = local_at(23, 17, 1);
    let away = Screen::Away(Some(ROWS));
    let escape = Some((Keys::Escape, Duration::from_secs(27)));
    let mut timeline = stopped(due);
    assert_eq!(timeline.step(1, 12, away, due - 1, true), Step::Quiet);
    assert_eq!(timeline.by_rows(12, away, due), escape);
    let reading = Delivery::Retry(Reason::PersonRecent);
    assert_eq!(timeline.answer(Keys::Escape, reading, due), Step::Quiet);
    let now = due + SCREEN_GATE_QUIET_MILLISECONDS;
    assert_eq!(timeline.by_rows(12, away, now), escape);
    let sent = timeline.answer(Keys::Escape, Delivery::Queued, now);
    assert_eq!(sent, Step::Quiet);
    // A transcript that stays away is left alone.
    for minute in 1..5 {
        let step = timeline.step(1, 13, away, due + minute * MINUTE_MS, true);
        assert_eq!(step, Step::Quiet);
    }
    // Its end decides what goes in.
    let end = due + 4 * MINUTE_MS;
    assert!(timeline.see(1, 14, same_time_quota(), end, true).is_some());
    let reason = Some(Reason::ScrolledAway);
    let closed = timeline.step(1, 15, away, due + 5 * MINUTE_MS, true);
    assert_eq!(closed, Step::End(End::Expired(reason), 3));

    // Where Esc would do more than that, only the person takes it back.
    let away = Screen::Away(None);
    let (mut back, mut left) = (stopped(due), stopped(due));
    for minute in 0..5 {
        let now = due + minute * MINUTE_MS;
        assert_eq!(left.step(1, 12, away, now, true), Step::Quiet);
        if minute < 4 {
            assert_eq!(back.step(1, 12, away, now, true), Step::Quiet);
        }
    }
    assert!(back.see(1, 13, same_time_quota(), end, true).is_some());
    let closed = left.step(1, 12, away, due + 5 * MINUTE_MS, true);
    assert_eq!(closed, Step::End(End::Expired(reason), 0));
}

#[test]
fn a_draft_present_at_the_reset_is_sent_under_the_frame_that_shows_it() {
    let due = local_at(23, 17, 1);
    let draft = quota_with(Input::Draft);
    let mut timeline = stopped(due);
    // A person types a draft after the notice has appeared.
    assert!(timeline.see(1, 13, draft, due - 1000, true).is_none());
    // They may still be writing, so more than the Host's quiet time has to pass.
    assert_eq!(
        timeline.by_rows(13, draft, due),
        Some((Keys::Enter, Duration::from_secs(27)))
    );
    // An older Host only knows the frame.
    let old = timeline.answer(Keys::Enter, Delivery::TooOld, due);
    assert_eq!(old, Step::Quiet);
    let gate = timeline
        .see(1, 13, draft, due, true)
        .expect("the draft is due");
    assert_eq!((gate.revision, gate.first_revision), (13, 13));
}

/// What Clients show about the notice of `timeline` at `now`, with the switch on or off.
fn shown(timeline: &Timeline, enabled: bool, now: u64) -> Option<QuotaResumeView> {
    let prompt = "continue".into();
    timeline.run.view(&Saved { enabled, prompt }, now)
}

fn phase(timeline: &Timeline, enabled: bool, now: u64) -> Option<QuotaResumePhase> {
    shown(timeline, enabled, now).map(|view| view.phase)
}

#[test]
fn a_persons_word_decides_one_notice_whatever_the_switch_says() {
    use QuotaResumePhase::{CalledOff, Offered, Waiting};
    let due = local_at(23, 17, 1);
    let quota = same_time_quota();
    for switch in [false, true] {
        let mut timeline = stopped(due);
        let before = due - MINUTE_MS;
        let standing = if switch { Waiting } else { Offered };
        let view = shown(&timeline, switch, before).unwrap();
        assert_eq!(
            (view.phase, view.at, view.due),
            (standing, Some(due), false)
        );

        // Called off, nothing is typed, however long the notice stands.
        assert!(timeline.run.choose(view.notice, false));
        assert_eq!(phase(&timeline, switch, before), Some(CalledOff));
        for minute in 0..10 {
            let now = due + minute * MINUTE_MS;
            assert!(!matches!(
                timeline.step(1, 11, quota, now, switch),
                Step::Send(_)
            ));
            assert_eq!(phase(&timeline, switch, now), Some(CalledOff));
        }

        // Asked for once its time has come, it goes in at once and once only.
        let now = due + 10 * MINUTE_MS;
        assert!(timeline.run.choose(view.notice, true));
        assert_eq!(phase(&timeline, switch, now), Some(Waiting));
        assert!(timeline.see(1, 11, quota, now, switch).is_some());
        timeline.answer(Keys::Prompt, Delivery::Queued, now);
        assert_eq!(shown(&timeline, switch, now), None);
        assert!(!timeline.run.choose(view.notice, true));
        assert!(
            timeline
                .see(1, 11, quota, now + MINUTE_MS, switch)
                .is_none()
        );

        // The next notice is another one, which that word says nothing about.
        let next = local_at(24, 12, 0);
        timeline.step(1, 12, Screen::Working, next, switch);
        assert_eq!(shown(&timeline, switch, next), None);
        timeline.step(1, 13, quota, next, switch);
        assert!(!timeline.run.choose(view.notice, false));
        let view = shown(&timeline, switch, next).unwrap();
        assert_eq!((view.phase, view.at), (standing, Some(local_at(24, 17, 1))));
    }
}

#[test]
fn a_notice_of_unknown_age_waits_for_a_persons_word() {
    let due = local_at(23, 17, 1);
    let quota = same_time_quota();
    // As after a Session restart, which saw no turn end with it.
    let mut timeline = Timeline::new(None);
    timeline.step(1, 10, quota, due - MINUTE_MS, true);
    let view = shown(&timeline, true, due - MINUTE_MS).unwrap();
    assert_eq!(view.stop, Some(QuotaResumeStop::MayBeOld));
    assert_eq!(view.at, Some(due));
    assert!(timeline.see(1, 10, quota, due, true).is_none());
    assert!(timeline.run.choose(view.notice, true));
    assert!(timeline.see(1, 10, quota, due, true).is_some());

    // So it does once its time is over, and whatever the switch says: a person who counted on the
    // resume before the restart reads why none came.
    let explicit = |day| Screen::Quota {
        retry: RetryTime {
            date: Some((2026, 11, day)),
            hour: 17,
            minute: 0,
        },
        input: Input::Empty,
        rows: ROWS,
    };
    for notice in [quota, explicit(23), explicit(3)] {
        for (switch, standing) in [
            (true, QuotaResumePhase::Stopped),
            (false, QuotaResumePhase::Offered),
        ] {
            let mut timeline = Timeline::new(None);
            let now = due + 1;
            timeline.step(1, 10, notice, now, switch);
            let view = shown(&timeline, switch, now).unwrap();
            assert_eq!((view.phase, view.due), (standing, true));
            assert_eq!(view.stop, Some(QuotaResumeStop::MayBeOld));
            assert!(timeline.see(1, 10, notice, now, switch).is_none());
            assert!(timeline.run.choose(view.notice, true));
            assert!(timeline.see(1, 10, notice, now, switch).is_some());
        }
    }
    // With the switch off, a time of day that may be yesterday's is offered with the same word.
    let mut timeline = Timeline::new(None);
    timeline.step(1, 10, quota, due - MINUTE_MS, false);
    let view = shown(&timeline, false, due - MINUTE_MS).unwrap();
    let told = (QuotaResumePhase::Offered, Some(QuotaResumeStop::MayBeOld));
    assert_eq!((view.phase, view.stop), told);
    // Whoever reopens an old conversation that ends with one reads nothing about it.
    let mut timeline = Timeline::new(Some(due));
    timeline.step(1, 10, quota, due + 1, true);
    assert_eq!(shown(&timeline, true, due + 1), None);

    // One that names no time is told of where a person counts on the resume, once it has stood.
    let mut timeline = Timeline::new(None);
    let unread = Screen::Unread(Unread::Time);
    timeline.step(1, 10, unread, due, true);
    assert_eq!(shown(&timeline, true, due), None);
    timeline.step(1, 10, unread, due + 5000, true);
    let view = shown(&timeline, true, due + 5000).unwrap();
    assert_eq!((view.stop, view.at), (Some(QuotaResumeStop::NoTime), None));
    assert!(!timeline.run.choose(view.notice, true));
    assert_eq!(shown(&timeline, false, due + 5000), None);
}

/// Nothing can be typed while a picker, a shell or a transcript view hides the notice, and the last
/// that was said of it would stand there for hours.
#[test]
fn a_hidden_notice_promises_nothing_until_it_shows_again() {
    let due = local_at(23, 17, 1);
    let quota = same_time_quota();
    for hides in [None, Some(Screen::Unread(Unread::Composer))] {
        let mut timeline = stopped(due);
        let before = shown(&timeline, true, due - MINUTE_MS).unwrap();
        // For a moment, as under a list that opens while a person types, the line stands.
        let mut now = due - 50_000;
        for _ in 0..20 {
            timeline.step(1, 12, hides, now, true);
            assert!(shown(&timeline, true, now).is_some());
            timeline.step(1, 12, quota, now + 1000, true);
            now += 2000;
        }
        // A machine that slept wakes to one such screen.
        now += 1000;
        timeline.step(1, 12, hides, now, true);
        assert!(shown(&timeline, true, now).is_some());
        timeline.step(1, 13, hides, now + 5000, true);
        assert_eq!(shown(&timeline, true, now + 5000), None);
        assert!(!timeline.run.choose(before.notice, false));
        // A transcript scrolled away from its end is the notice's only where that was on the screen.
        let away = Screen::Away(Some(ROWS));
        timeline.step(1, 14, away, due - 3000, true);
        assert_eq!(shown(&timeline, true, due - 3000), None);
        timeline.step(1, 14, quota, due - 2000, true);
        timeline.step(1, 14, away, due - 1000, true);
        assert!(shown(&timeline, true, due - 1000).is_some());

        // It is the same notice that comes back, with what became of it meanwhile.
        assert!(timeline.see(1, 15, quota, due, true).is_some());
        timeline.answer(Keys::Prompt, Delivery::Retry(Reason::PersonRecent), due);
        for second in 1..=10 * 60 {
            timeline.step(1, 16, hides, due + second * 1000, true);
        }
        let now = due + 10 * MINUTE_MS;
        assert_eq!(shown(&timeline, true, now), None);
        assert!(!matches!(
            timeline.step(1, 17, quota, now, true),
            Step::Send(_)
        ));
        let view = shown(&timeline, true, now).unwrap();
        let told = (before.notice, Some(QuotaResumeStop::PersonBusy));
        assert_eq!((view.notice, view.stop), told);
    }
}

/// What a terminal can show between two looks at a notice.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Look {
    /// The notice, or that of another conversation at the same limit, which looks the same.
    Limit,
    /// Another notice of that reset, which names its day too.
    LimitInOtherWords,
    LaterLimit,
    /// An empty composer under something else: `/new`, `/resume`, `/model`, or a resize whose first
    /// drawing leaves the notice out.
    Other,
    /// A turn in another conversation.
    Turn,
    /// A turn that stops at the same reset.
    TurnToLimit,
    Scrolled,
    /// Codex's transcript view, or the shell over a suspended Codex.
    Hidden,
    Picker,
    /// Codex was started again in the terminal.
    Restart,
}

const LOOKS: [Look; 10] = [
    Look::Limit,
    Look::LimitInOtherWords,
    Look::LaterLimit,
    Look::Other,
    Look::Turn,
    Look::TurnToLimit,
    Look::Scrolled,
    Look::Hidden,
    Look::Picker,
    Look::Restart,
];

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Fate {
    Armed,
    CalledOff,
    Sent,
}

struct Walk {
    timeline: Timeline,
    now: u64,
    /// The last screen that was not scrolled showed a limit that ends at the notice's time.
    at_limit: bool,
    /// How often the prompt went in.
    sent: u32,
}

impl Walk {
    /// Shows `look` for so long that no screen before it counts as a moment ago.
    fn look(&mut self, look: Look) {
        let [dated, later] = ["Nov 23rd, 2026 5:00 PM", "9:00 PM"].map(|time| Screen::Quota {
            retry: retry_time(&format!(
                "■ You've hit your usage limit. Try again at {time}."
            ))
            .unwrap(),
            input: Input::Empty,
            rows: ROWS,
        });
        let screens = match look {
            Look::Limit => vec![Some(same_time_quota())],
            Look::LimitInOtherWords => vec![Some(dated)],
            Look::LaterLimit => vec![Some(later)],
            Look::Other => vec![Some(Screen::Clear)],
            Look::Turn => vec![Some(Screen::Working), Some(Screen::Clear)],
            Look::TurnToLimit => vec![Some(Screen::Working), Some(same_time_quota())],
            Look::Scrolled => vec![Some(Screen::Away(Some(ROWS)))],
            Look::Hidden | Look::Restart => vec![None],
            Look::Picker => vec![Some(Screen::Unread(Unread::Composer))],
        };
        if look == Look::Restart {
            let (identity, agent) = (self.timeline.run.identity, self.timeline.run.agent);
            self.timeline.run.follow(identity, agent, Some(self.now));
        }
        if look != Look::Scrolled {
            self.at_limit = matches!(
                look,
                Look::Limit | Look::LimitInOtherWords | Look::TurnToLimit
            );
        }
        for screen in screens {
            for _ in 0..4 {
                self.now += 1000;
                let now = self.now;
                // Every screen is of another size.
                let step = self.timeline.step(now, now, screen, now, true);
                if let Step::Send(Attempt { keys, .. }) = step {
                    assert!(self.at_limit, "{keys:?} went into something else");
                    self.sent += u32::from(keys != Keys::Escape);
                    self.timeline.answer(keys, Delivery::Queued, now);
                }
            }
        }
    }

    fn view(&self) -> Option<QuotaResumeView> {
        shown(&self.timeline, true, self.now)
    }
}

/// A resume that was called off or sent is not sent again, and nothing goes into a screen that does
/// not show the limit, whatever way a person takes through other conversations.
#[test]
fn no_way_back_to_a_notice_undoes_what_became_of_it() {
    let due = local_at(23, 17, 1);
    let ways = LOOKS.into_iter().flat_map(|first| {
        LOOKS
            .into_iter()
            .flat_map(move |second| LOOKS.map(|third| [first, second, third]))
    });
    for way in ways {
        for (fate, soon) in [
            (Fate::Armed, false),
            (Fate::Armed, true),
            (Fate::CalledOff, false),
            (Fate::CalledOff, true),
            (Fate::Sent, true),
        ] {
            let case = format!("{way:?}, {fate:?}, due soon: {soon}");
            let mut walk = Walk {
                timeline: stopped(due),
                now: due - if soon { 10_000 } else { MINUTE_MS },
                at_limit: true,
                sent: 0,
            };
            let notice = walk.view().unwrap().notice;
            match fate {
                Fate::Armed => {}
                Fate::CalledOff => assert!(walk.timeline.run.choose(notice, false)),
                Fate::Sent => {
                    walk.now = due;
                    walk.look(Look::Limit);
                    assert_eq!(walk.sent, 1, "{case}");
                }
            }
            for look in way {
                walk.look(look);
            }
            walk.look(Look::Limit);
            if walk.now < due {
                let view = walk.view().unwrap();
                let called_off = view.phase == QuotaResumePhase::CalledOff;
                assert_eq!(called_off, fate == Fate::CalledOff, "{case}");
                // A line that was closed stays closed until a turn stops at a limit of its own.
                if !way.contains(&Look::TurnToLimit) {
                    assert_eq!(view.notice, notice, "{case}");
                }
                walk.now = due;
                walk.look(Look::Limit);
            }
            match fate {
                Fate::CalledOff => assert_eq!(walk.sent, 0, "{case}"),
                // Another limit in between leaves it to the person, and a turn or another Codex that
                // came before a time that is over by now ended it.
                Fate::Armed
                    if way.iter().any(|look| match look {
                        Look::LimitInOtherWords | Look::LaterLimit => true,
                        Look::Turn | Look::TurnToLimit | Look::Restart => soon,
                        _ => false,
                    }) =>
                {
                    assert!(walk.sent <= 1, "{case}");
                }
                Fate::Armed | Fate::Sent => assert_eq!(walk.sent, 1, "{case}"),
            }
        }
    }
}

/// A notice without a time takes no word, but its line can be closed.
#[test]
fn a_notice_that_names_no_time_keeps_its_name() {
    let now = local_at(23, 17, 1);
    let unread = Some(Screen::Unread(Unread::Time));
    for between in [
        Some(Screen::Away(Some(ROWS))),
        Some(Screen::Clear),
        Some(Screen::Unread(Unread::Composer)),
        None,
    ] {
        let mut timeline = Timeline::new(None);
        let mut told = Vec::new();
        for (second, screen) in (0..).zip([[unread; 5], [between; 5], [unread; 5]].concat()) {
            let now = now + second * 1000;
            timeline.step(1, second, screen, now, true);
            told.extend(shown(&timeline, true, now).map(|view| view.notice));
        }
        // Hidden for more than a moment, it is told of again once it has been seen again.
        assert!(shown(&timeline, true, now + 15_000).is_some());
        told.dedup();
        assert_eq!(told.len(), 1);
    }
}

/// A line that says "no time" under a notice that shows one is wrong.
#[test]
fn a_time_that_cannot_be_waited_for_says_why() {
    let now = local_at(23, 8, 0);
    let reset = |there, (month, day), hour| {
        RetryTime {
            date: Some((2026, month, day)),
            hour,
            minute: 30,
        }
        .reset(there, now)
    };
    let steady = machine(now, 0);
    assert_eq!(reset(steady, (12, 1), 8), Reset::TooFar);
    // Past the days for which the clock there is known.
    assert_eq!(reset(steady, (12, 20), 8), Reset::TooFar);
    assert_eq!(reset(steady, (11, 3), 8), Reset::Passed);
    // Clocks go an hour back at 2:00 on the 25th, or forward.
    for hours in [-1, 1] {
        let change = Some((local_at(25, 2, 0), hours * 3600));
        let there = LocalTime { change, ..steady };
        let hour = if hours < 0 { 1 } else { 2 };
        assert_eq!(reset(there, (11, 25), hour), Reset::ClockChange);
        assert!(matches!(reset(there, (11, 25), 4), Reset::At(_)));
    }

    let mut timeline = Timeline::new(None);
    let month = Screen::Quota {
        retry: retry_time("■ You've hit your usage limit. Try again at Dec 20th, 2026 5:00 PM.")
            .unwrap(),
        input: Input::Empty,
        rows: ROWS,
    };
    timeline.step(1, 10, Screen::Working, now, true);
    timeline.step(1, 11, month, now, true);
    let view = shown(&timeline, true, now).unwrap();
    assert_eq!((view.stop, view.at), (Some(QuotaResumeStop::TooFar), None));
}

#[test]
fn what_became_of_a_resume_is_told_until_the_notice_goes() {
    let due = local_at(23, 17, 1);
    let (empty, draft) = (same_time_quota(), quota_with(Input::Draft));
    let mut timeline = stopped(due);
    timeline.step(1, 12, draft, due - 1000, true);
    assert!(shown(&timeline, true, due - 1000).unwrap().draft);
    assert!(timeline.by_rows(12, draft, due).is_some());
    timeline.answer(Keys::Enter, Delivery::Retry(Reason::PersonRecent), due);
    assert_eq!(phase(&timeline, true, due), Some(QuotaResumePhase::Held));

    // Called off while the keys were on their way, it may have been sent all the same.
    let notice = shown(&timeline, true, due).unwrap().notice;
    assert!(timeline.run.choose(notice, false));
    assert_eq!(
        phase(&timeline, true, due),
        Some(QuotaResumePhase::CalledOff)
    );
    timeline.answer(Keys::Enter, Delivery::Unknown, due);
    let view = shown(&timeline, true, due).unwrap();
    assert_eq!(view.stop, Some(QuotaResumeStop::Unconfirmed));

    // The typed prompt is no draft of theirs, and whoever takes it out has decided for now.
    let mut timeline = typed_alone(due, Delivery::Queued);
    let now = due + 1000;
    timeline.step(1, 12, draft, now, true);
    assert!(!shown(&timeline, true, now).unwrap().draft);
    timeline.step(1, 13, empty, now + 1000, true);
    let view = shown(&timeline, true, now + 1000).unwrap();
    assert_eq!(view.stop, Some(QuotaResumeStop::PromptRemoved));
    assert!(timeline.run.choose(view.notice, true));
    assert!(timeline.see(1, 13, empty, now + 2000, true).is_some());

    // Codex left the terminal, then came back to the front.
    timeline.run.leave();
    assert_eq!(shown(&timeline, true, now + 2000), None);
    timeline.step(1, 13, empty, now + 3000, true);
    assert!(shown(&timeline, true, now + 3000).is_some());
}

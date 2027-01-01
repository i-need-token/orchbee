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
fn a_scrolled_transcript_does_not_say_what_ends_it() {
    let offer = [
        plain("                                       ↓ Back to bottom · esc"),
        plain(""),
    ];
    let below = |hint: &str| {
        vec![
            plain(""),
            plain("  gpt-6.1-terra medium · ~/project"),
            plain(&format!("  {hint} · ? shortcuts")),
        ]
    };
    let away = |above: &[TerminalTextRow], line, below: &[TerminalTextRow]| {
        let composer = Rows {
            first: above.len(),
            end: above.len() + 1,
        };
        let read = read(above, &line, below);
        assert!(
            matches!(read, Some(Composer::Away(rows)) if rows == composer),
            "{}",
            text(above)
        );
    };
    // A message or a part of the notice can stand right above the offer, and a short screen has no
    // room for the offer.
    for seen in [&notice()[..1], &notice()[..3]] {
        for above in [[seen, &offer].concat(), seen.to_vec()] {
            away(&above, empty(), &below("enter/esc latest"));
            away(&above, draft("fix it"), &below("esc latest"));
        }
        // Another hint can take the place of the keys.
        away(&[seen, &offer].concat(), empty(), &footer());
    }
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

/// The clock of a machine `offset` seconds east of UTC that shows `now`.
fn machine(now: u64, offset: i32) -> LocalTime {
    LocalTime {
        now,
        offset,
        change: None,
    }
}

/// When a notice seen at `now` arms, with evidence of its age from `since`.
fn armed(retry: RetryTime, there: LocalTime, now: u64, since: u64) -> Option<u64> {
    (retry.deadline(there, now)).filter(|_| retry.dated(there, now, since))
}

/// The start of a minute of November 2026 in UTC.
fn at(day: u16, hour: u16, minute: u16) -> u64 {
    const FIRST: u64 = 1_793_491_200_000;
    FIRST + ((u64::from(day) - 1) * 24 * 60 + u64::from(hour * 60 + minute)) * MINUTE_MS
}

/// When an Agent goes on whose notice prints this minute.
fn goes_on(day: u16, hour: u16, minute: u16) -> u64 {
    at(day, hour, minute) + RESUMES_AFTER_MS
}

#[test]
fn reset_time_uses_the_date_there_and_lets_the_displayed_minute_pass() {
    let now = at(23, 8, 0);
    let deadline = |retry, now, since| armed(retry, machine(now, 0), now, since);
    let today = retry_time("■ You've hit your usage limit. Try again at 12:03 PM.").unwrap();
    assert_eq!(deadline(today, now, now), Some(goes_on(23, 12, 3)));
    assert_eq!(deadline(today, now, at(22, 8, 0)), None);
    assert_eq!(deadline(today, goes_on(23, 12, 3), now), None);
    let week = retry_time("■ You’ve hit your usage limit for Example. Switch to another model now, or try again at Nov 30th, 2026 12:01 AM.").unwrap();
    assert_eq!(deadline(week, now, now), Some(goes_on(30, 0, 1)));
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

#[test]
fn a_reset_time_is_read_on_the_clock_of_the_machine_that_printed_it() {
    const HOURS: i32 = 3600;
    let read = |time: &str| {
        let notice = format!("■ You've hit your usage limit. Try again at {time}.");
        retry_time(&notice).unwrap()
    };
    // The evidence, the notice and its deadline in UTC, for a machine ahead of it or behind.
    for (offset, time, since, now, due) in [
        // It is four in the morning of the 23rd there.
        (
            8 * HOURS,
            "6:09 AM",
            at(22, 20, 0),
            at(22, 20, 5),
            Some(goes_on(22, 22, 9)),
        ),
        // Midnight there lies between the two, so the time may name either day.
        (8 * HOURS, "6:09 AM", at(22, 15, 50), at(22, 16, 5), None),
        // Midnight here does not count.
        (
            -8 * HOURS,
            "11:30 PM",
            at(22, 23, 50),
            at(23, 0, 5),
            Some(goes_on(23, 7, 30)),
        ),
        (
            -8 * HOURS,
            "Nov 23rd, 2026 12:30 AM",
            at(22, 23, 50),
            at(23, 0, 5),
            Some(goes_on(23, 8, 30)),
        ),
    ] {
        let there = machine(now, offset);
        assert_eq!(armed(read(time), there, now, since), due, "{offset} {time}");
    }
    // Ten minutes fast, that clock shows the 23rd already, so Codex leaves the date out.
    let now = at(22, 23, 55);
    let fast = machine(now + 10 * MINUTE_MS, 0);
    let due = armed(read("1:00 AM"), fast, now, now - MINUTE_MS);
    assert_eq!(due, Some(goes_on(23, 1, 0)));
}

use super::super::state::{Arming, Attempt, Delivery, End, Gate, Keys, Reason, Run, Screen, Step};
use crate::session_coordinator::{HostAgentRun, identify_host_agent};
use orchbee_capability_node_protocol::SendScreenGate;
use orchbee_terminal_protocol::{
    AttachmentId, SCREEN_GATE_QUIET_MILLISECONDS, TerminalFrameRoute, TerminalId, TerminalProcess,
    TerminalProcessConsole, TerminalProcessInfo,
};
use orchbee_workbench_protocol::{QuotaResumeChoice, QuotaResumeState};
use std::{
    num::NonZeroU64,
    time::{Duration, Instant},
};

struct Timeline {
    run: Run,
    attachment_id: AttachmentId,
    epoch: [u8; 16],
    start: Instant,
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
            resume_evidence: Default::default(),
        };
        let agent: HostAgentRun = identify_host_agent(&process, None).unwrap();
        Self {
            run: Run::new(agent, born),
            attachment_id,
            epoch,
            start: Instant::now(),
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
            .answered(keys, delivery, self.tick(now), self.tick(now))
    }

    fn tick(&self, now: u64) -> Instant {
        self.start + Duration::from_millis(now.saturating_sub(at(22, 0, 0)))
    }

    fn step(
        &mut self,
        generation: u64,
        revision: u64,
        screen: Screen,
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
        let there = self.zone_known.then(|| machine(now, 0));
        let tick = self.tick(now);
        (self.run).observe(frame, screen, now, tick, || there, Some(enabled))
    }

    /// What Clients show: the state, and whether the prompt is what goes in.
    fn shown(&self, now: u64, enabled: bool) -> Option<(QuotaResumeState, bool)> {
        let view = (self.run).view(enabled, "continue", now, self.tick(now))?;
        Some((view.state, view.sends.is_some()))
    }

    fn choose(&mut self, choice: QuotaResumeChoice, now: u64) {
        self.run.choose(choice, self.tick(now));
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
    let due = goes_on(23, 17, 0);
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
fn an_old_time_only_notice_keeps_its_date_across_unreadable_frames() {
    let mut timeline = Timeline::new(None);
    let due = goes_on(22, 17, 0);
    let quota = same_time_quota();
    assert!(
        timeline
            .see(1, 1, Screen::Clear, due - 2 * MINUTE_MS, true)
            .is_none()
    );
    assert!(timeline.see(1, 2, quota, due - MINUTE_MS, true).is_none());
    // Samples without a complete composer or readable notice do not enter the
    // state machine. A new generation cannot manufacture a new occurrence.
    let tomorrow = goes_on(23, 17, 0);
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
    let due = goes_on(22, 17, 0);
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
fn a_notice_waits_for_a_sample_that_knows_the_time_zone_of_its_machine() {
    let due = goes_on(23, 17, 0);
    let quota = same_time_quota();
    let mut timeline = Timeline::new(None);
    let turn = timeline.step(1, 10, Screen::Working, due - 9 * MINUTE_MS, true);
    assert_eq!(turn, Step::Quiet);
    timeline.zone_known = false;
    let since = due - 8 * MINUTE_MS;
    assert_eq!(timeline.step(1, 11, quota, since, true), Step::Quiet);
    assert_eq!(
        timeline.step(1, 11, quota, since + MINUTE_MS, true),
        Step::Unread(Unread::TimeZone)
    );
    timeline.zone_known = true;
    assert_eq!(
        timeline.step(1, 12, quota, due - MINUTE_MS, true),
        Step::Notice(Arming::Armed(MINUTE_MS))
    );
    let gate = timeline.see(1, 12, quota, due, true).unwrap();
    assert_eq!(gate.first_revision, 10);
}

#[test]
fn resizing_and_switching_off_preserve_the_original_input_floor() {
    let due = goes_on(23, 17, 0);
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
    let due = goes_on(23, 17, 0);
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
    let due = goes_on(23, 17, 0);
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
    let due = goes_on(23, 17, 0);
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
    let due = goes_on(23, 17, 0);
    let quota = same_time_quota();
    let mut timeline = Timeline::new(None);
    assert!(
        timeline
            .see(1, 10, Screen::Clear, due - 2 * MINUTE_MS, true)
            .is_none()
    );
    assert!(timeline.see(1, 11, quota, due - MINUTE_MS, true).is_none());
    let wake = due + 6 * 60 * MINUTE_MS;
    assert!(timeline.see(1, 11, quota, wake, true).is_some());
    assert!(
        timeline
            .see(1, 12, quota, wake + 5 * MINUTE_MS, true)
            .is_none()
    );
}

#[test]
fn safe_retries_outlast_redraws_and_reconnections_but_expire() {
    let due = goes_on(23, 17, 0);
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
    let due = goes_on(23, 17, 0);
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
            Some((Keys::Submit, Duration::from_secs(6)))
        );
        assert_eq!(
            timeline.answer(Keys::Submit, Delivery::Queued, now),
            Step::End(End::Queued, 3)
        );
        let later = timeline.step(1, 12, draft, now + MINUTE_MS, true);
        assert_eq!(later, Step::Quiet);
    }
}

#[test]
fn an_enter_never_follows_the_prompt_at_once() {
    let due = goes_on(23, 17, 0);
    let draft = quota_with(Input::Draft);
    let mut timeline = stopped(due);
    assert!(timeline.see(1, 11, same_time_quota(), due, true).is_some());
    let touched = Delivery::Refused(Reason::PersonInput);
    assert_eq!(timeline.answer(Keys::Prompt, touched, due), Step::Quiet);
    assert!(timeline.by_rows(11, same_time_quota(), due).is_some());
    // The Host took the prompt at some time before its late answer.
    let (asked, answered) = (timeline.tick(due), timeline.tick(due + 2000));
    let typed = (timeline.run).answered(Keys::PromptAlone, Delivery::Queued, asked, answered);
    assert_eq!(typed, Step::Quiet);
    assert_eq!(timeline.by_rows(12, draft, due + 2050), None);
    // Whoever acted while the Host took its time holds the Enter back.
    let (keys, age) = timeline.by_rows(12, draft, due + 3000).unwrap();
    assert_eq!((keys, age), (Keys::Submit, Duration::from_secs(3)));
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
    let due = goes_on(23, 17, 0);
    let (empty, draft) = (same_time_quota(), quota_with(Input::Draft));
    let busy = Delivery::Retry(Reason::PersonRecent);
    let mut timeline = typed_alone(due, Delivery::Queued);
    let mut now = due;
    let end = loop {
        now += SCREEN_GATE_QUIET_MILLISECONDS;
        match timeline.step(1, now, draft, now, true) {
            Step::Send(Attempt {
                keys: Keys::Submit,
                gate: Gate::Rows { age, .. },
            }) => {
                // However long ago the prompt went in, half a minute of quiet will do.
                assert!(age <= Duration::from_secs(27));
                assert_eq!(timeline.answer(Keys::Submit, busy, now), Step::Quiet);
            }
            step => break step,
        }
    };
    // The Enter's own five minutes began at the first look after the prompt.
    assert_eq!(now, due + SCREEN_GATE_QUIET_MILLISECONDS + 5 * MINUTE_MS);
    let reason = Some(Reason::PersonRecent);
    assert!(matches!(end, Step::End(End::Unsubmitted(left), _) if left == reason));

    // Whoever takes the prompt out has decided.
    let mut timeline = typed_alone(due, Delivery::Queued);
    let now = due + 1000;
    assert!(timeline.by_rows(12, draft, now).is_some());
    assert_eq!(timeline.answer(Keys::Submit, busy, now), Step::Quiet);
    let removed = timeline.step(1, 13, empty, now + 1000, true);
    assert_eq!(removed, Step::End(End::Refused(Reason::PromptRemoved), 3));
    let later = timeline.step(1, 13, empty, now + MINUTE_MS, true);
    assert_eq!(later, Step::Quiet);
}

#[test]
fn a_persons_input_spends_an_old_notice_and_one_at_an_older_host() {
    let due = goes_on(23, 17, 0);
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
        let scrolled = timeline.step(1, 11, Screen::Away(ROWS), due, true);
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
    let due = goes_on(23, 17, 0);
    let quota = same_time_quota();
    let away = Screen::Away(ROWS);
    let mut timeline = stopped(due);
    assert_eq!(timeline.step(1, 12, away, due - 1, true), Step::Quiet);
    assert_eq!(
        timeline.by_rows(12, away, due),
        Some((Keys::GoBack, Duration::from_secs(27)))
    );
    let went = timeline.answer(Keys::GoBack, Delivery::Queued, due);
    assert_eq!(went, Step::Quiet);
    // Its end decides what goes in. A person who scrolls again is left alone.
    let now = due + MINUTE_MS;
    assert!(timeline.see(1, 13, quota, now, true).is_some());
    let again = timeline.step(1, 14, away, now + MINUTE_MS, true);
    assert_eq!(again, Step::Quiet);
    let reason = Some(Reason::ScrolledAway);
    let closed = timeline.step(1, 14, away, due + 5 * MINUTE_MS, true);
    assert_eq!(closed, Step::End(End::Expired(reason), 2));
}

#[test]
fn an_empty_composer_under_something_else_only_hides_the_notice() {
    let due = goes_on(23, 17, 0);
    let mut timeline = stopped(due);
    let clear = timeline.step(1, 12, Screen::Clear, due - 1000, true);
    assert_eq!(clear, Step::Quiet);
    // This transcript is another conversation's.
    let away = timeline.step(1, 13, Screen::Away(ROWS), due, true);
    assert_eq!(away, Step::Quiet);
    let gate = timeline.see(1, 14, same_time_quota(), due, true).unwrap();
    assert_eq!(gate.first_revision, 10);
}

#[test]
fn a_draft_present_at_the_reset_is_sent_under_the_frame_that_shows_it() {
    let due = goes_on(23, 17, 0);
    let draft = quota_with(Input::Draft);
    let mut timeline = stopped(due);
    // A person types a draft after the notice has appeared.
    assert!(timeline.see(1, 13, draft, due - 1000, true).is_none());
    // They may still be writing, so more than the Host's quiet time has to pass.
    assert_eq!(
        timeline.by_rows(13, draft, due),
        Some((Keys::Submit, Duration::from_secs(27)))
    );
    // An older Host only knows the frame.
    let old = timeline.answer(Keys::Submit, Delivery::TooOld, due);
    assert_eq!(old, Step::Quiet);
    let gate = timeline
        .see(1, 13, draft, due, true)
        .expect("the draft is due");
    assert_eq!((gate.revision, gate.first_revision), (13, 13));
}

#[test]
fn a_persons_word_goes_before_the_setting_for_one_limit() {
    use QuotaResumeState::{Offered, Waiting};
    let due = goes_on(23, 17, 0);
    let quota = same_time_quota();
    for enabled in [false, true] {
        let mut timeline = stopped(due);
        let now = due - MINUTE_MS;
        let setting = if enabled { Waiting } else { Offered };
        assert_eq!(timeline.shown(now, enabled), Some((setting, true)));
        timeline.choose(QuotaResumeChoice::Decline, now);
        assert_eq!(timeline.shown(now, enabled), Some((Offered, true)));
        // Codex says it again when somebody tries before the time has come.
        for (revision, screen) in [(12, Screen::Working), (13, quota)] {
            timeline.step(1, revision, screen, now + 1000, enabled);
        }
        assert_eq!(timeline.shown(now + 1000, enabled), Some((Offered, true)));
        timeline.choose(QuotaResumeChoice::Hide, now + 1000);
        assert_eq!(timeline.shown(now + 1000, enabled), None);
        assert!(timeline.see(1, 13, quota, due, enabled).is_none());
        // The next limit is a new question.
        let later = Screen::Quota {
            retry: retry_time("■ You've hit your usage limit. Try again at 10:00 PM.").unwrap(),
            input: Input::Empty,
            rows: ROWS,
        };
        for (revision, screen) in [(14, Screen::Working), (15, later)] {
            timeline.step(1, revision, screen, due + MINUTE_MS, enabled);
        }
        let asked = timeline.shown(due + MINUTE_MS, enabled);
        assert_eq!(asked, Some((setting, true)));
        timeline.choose(QuotaResumeChoice::Resume, due + MINUTE_MS);
        let now = goes_on(23, 22, 0);
        assert!(timeline.see(1, 15, later, now, enabled).is_some());
    }
}

#[test]
fn a_notice_that_a_restart_found_goes_on_once_a_person_asks() {
    let due = goes_on(23, 17, 0);
    let quota = same_time_quota();
    let offered = Some((QuotaResumeState::Offered, true));
    let mut timeline = Timeline::new(None);
    timeline.step(1, 10, quota, due - MINUTE_MS, true);
    assert_eq!(timeline.shown(due - MINUTE_MS, true), offered);
    // Nobody asked, and its time passes.
    timeline.step(1, 10, quota, due, true);
    assert_eq!(timeline.shown(due, true), None);

    let mut timeline = Timeline::new(None);
    timeline.step(1, 10, quota, due - MINUTE_MS, true);
    timeline.choose(QuotaResumeChoice::Resume, due - MINUTE_MS);
    let waiting = Some((QuotaResumeState::Waiting, true));
    assert_eq!(timeline.shown(due - MINUTE_MS, true), waiting);
    let gate = timeline.see(1, 11, quota, due, true).unwrap();
    assert_eq!(gate.first_revision, 10);
}

#[test]
fn the_line_says_what_is_sent_and_who_goes_first() {
    use QuotaResumeState::{Held, InUse, Waiting};
    let due = goes_on(23, 17, 0);
    let draft = quota_with(Input::Draft);
    let busy = Delivery::Retry(Reason::PersonRecent);
    let mut timeline = stopped(due);
    timeline.step(1, 12, draft, due - 1000, true);
    assert_eq!(timeline.shown(due - 1000, true), Some((Waiting, false)));
    assert!(timeline.by_rows(12, draft, due).is_some());
    timeline.answer(Keys::Submit, busy, due);
    assert_eq!(timeline.shown(due, true), Some((Held, false)));
    let late = due + 5 * MINUTE_MS;
    assert!(matches!(
        timeline.step(1, 12, draft, late, true),
        Step::End(End::Expired(_), 1)
    ));
    assert_eq!(timeline.shown(late, true), Some((InUse, false)));
    // Whoever asks again has seen the draft, and only what they do after that holds it back.
    timeline.choose(QuotaResumeChoice::Resume, late);
    let now = late + 1000;
    assert_eq!(
        timeline.by_rows(12, draft, now),
        Some((Keys::Submit, Duration::ZERO))
    );
    timeline.answer(Keys::Submit, busy, now);
    let now = now + 2 * SCREEN_GATE_QUIET_MILLISECONDS;
    let (_, age) = timeline.by_rows(12, draft, now).unwrap();
    assert_eq!(age, Duration::from_secs(4));

    // The prompt that stands in the composer is no draft.
    let mut timeline = typed_alone(due, Delivery::Queued);
    timeline.step(1, 12, draft, due + 100, true);
    assert_eq!(timeline.shown(due + 100, true), Some((Waiting, true)));
}

#[test]
fn a_notice_that_outlasts_what_was_sent_is_told() {
    let due = goes_on(23, 17, 0);
    let quota = same_time_quota();
    let mut timeline = stopped(due);
    assert!(timeline.see(1, 11, quota, due, true).is_some());
    timeline.answer(Keys::Prompt, Delivery::Queued, due);
    assert_eq!(timeline.shown(due, true), None);
    timeline.step(1, 11, quota, due + 5000, true);
    let failed = Some((QuotaResumeState::Failed, true));
    assert_eq!(timeline.shown(due + 5000, true), failed);
    timeline.step(1, 12, Screen::Working, due + 5050, true);
    assert_eq!(timeline.shown(due + 5050, true), None);
}

#[test]
fn a_notice_out_of_sight_is_not_shown() {
    let due = goes_on(23, 17, 0);
    let quota = same_time_quota();
    let mut timeline = stopped(due);
    let now = due - 30_000;
    timeline.step(1, 12, quota, now, true);
    // A redraw hides it from a look, a picker or another program for longer.
    assert!(timeline.shown(now + 900, true).is_some());
    assert!(timeline.shown(now + 1100, true).is_none());
    timeline.step(1, 13, quota, now + 2000, true);
    timeline.step(1, 14, Screen::Clear, now + 2050, true);
    assert!(timeline.shown(now + 2050, true).is_none());
}

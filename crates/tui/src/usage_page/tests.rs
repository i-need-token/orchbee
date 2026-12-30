//! What nobody sees on the page when it is wrong: an amount that is not the sum of what is there, a
//! comparison with another stretch of time, a color that changed its meaning, and a cursor or a way
//! back that went elsewhere.

use super::count::{MINUTES_A_DAY, MINUTES_AN_HOUR, Note, Part, clock_offsets, minute_of};
use super::test_support::{
    BILLING, CODEX, NOW, NOW_MILLISECONDS, OPUS, ORCHBEE, Records, TODAY, UNPRICED, Used,
    clock_ahead, six_weeks,
};
use super::*;
use orchbee_client_exchange::time::Instant;
use orchbee_files_protocol::{UsageAnswer, UsageLimits, UsageReached, UsageReport, UsageWindow};
use orchbee_workbench_protocol::{
    UsageFailure, UsageOutcome, WorkbenchMachineId, WorkbenchPlacement,
};
use std::sync::Arc;

fn mac() -> WorkbenchPlacement {
    WorkbenchPlacement::Machine(WorkbenchMachineId::parse(&format!("{:032x}", 9)).unwrap())
}

fn sources(reports: impl IntoIterator<Item = (WorkbenchPlacement, UsageReport)>) -> Vec<Source> {
    reports
        .into_iter()
        .map(|(machine, report)| Source {
            machine,
            report: Arc::new(report),
        })
        .collect()
}

/// This computer and another one, each with six weeks of work in the same repositories.
fn two_machines() -> Vec<Source> {
    sources([
        (WorkbenchPlacement::Local, six_weeks("C:/code")),
        (mac(), six_weeks("/Users/dev/code")),
    ])
}

fn count(sources: &[Source], choice: Choice) -> Counted {
    Counter::default().count(Question {
        sources: sources.to_vec(),
        now: NOW_MILLISECONDS,
        minute: NOW,
        local: |milliseconds| clock_ahead(milliseconds, 0),
        complete: true,
        limits: true,
        choice,
    })
}

fn over(preset: Preset) -> Choice {
    let mut choice = Choice::default();
    choice.place.show(Time::of(preset));
    choice
}

const PRESETS: [[Preset; 6]; 2] = [Preset::LAST, Preset::CALENDAR];

/// Sums of the same numbers in another order differ in their last digits.
#[track_caller]
fn assert_near(left: f64, right: f64) {
    let off = (left - right).abs();
    assert!(off <= 1e-9 * right.abs().max(1.0), "{left} is not {right}");
}

/// Two days of two Agents whose amounts are easy to add up by hand, and one before them.
fn two_days() -> Records {
    let mut records = Records::in_folder("C:/code");
    let claude = records.conversation("claude-code", ORCHBEE, None, "a");
    let codex = records.conversation("codex", BILLING, None, "b");
    records.row(
        10,
        (claude, OPUS),
        false,
        Used {
            input: 1_000,
            written: 400,
            written_for_an_hour: 100,
            read: 10_000,
            output: 200,
            thinking: 50,
            cents: 2,
        },
    );
    let input = |input| Used {
        input,
        ..Used::default()
    };
    let morning = Used {
        read: 4_000,
        output: 100,
        ..input(2_000)
    };
    records.row(-15, (codex, CODEX), false, morning);
    records.row(-4, (codex, CODEX), false, input(1_000));
    records.row(-10 * 24, (claude, OPUS), false, input(400));
    records
}

#[test]
fn tokens_cost_what_their_kind_and_model_do() {
    let mut records = two_days();
    let nobody = records.conversation("opencode", BILLING, None, "c");
    let used = Used {
        input: 3_000,
        ..Used::default()
    };
    records.row(13, (nobody, UNPRICED), false, used);
    let counted = count(
        &sources([(WorkbenchPlacement::Local, records.report())]),
        over(Preset::Today),
    );
    let sums = &counted.summary.total.sums;
    // Of a million tokens each: 5 + 0.4 × 6.25 + 0.1 × 10 + 10 × 0.5 + 0.2 × 25, and two cents.
    assert_near(sums.cost, 18.52);
    assert_near(sums.tokens, 14_700_000.0);
    // 10 of the 14.5 million that the models read.
    assert_near(sums.of(Metric::CacheRate).unwrap(), 10.0 / 14.5);
    let unpriced = counted.notes.iter().find_map(|note| match note {
        Note::Unpriced { models, tokens } => Some((models.len(), *tokens)),
        _ => None,
    });
    assert_eq!(unpriced, Some((1, 3_000_000.0)));
}

/// A day that is not over is compared with the same hours of the day before, and no time with one
/// of which an Agent kept no records.
#[test]
fn a_time_is_compared_only_with_what_is_known_of_one_as_long() {
    let two_days = sources([(WorkbenchPlacement::Local, two_days().report())]);
    let before = |preset| {
        let counted = count(&two_days, over(preset));
        counted.before.map(|(_, sums)| sums.cost)
    };
    // Yesterday morning's 2 × 1.25 + 4 × 0.125 + 0.1 × 10, without the evening's.
    assert_near(before(Preset::Today).unwrap(), 4.0);
    // Claude Code's records begin in the middle of the seven days before.
    assert_eq!(before(Preset::SevenDays), None);
    assert_eq!(before(Preset::All), None);
}

/// The amount, the curve and every list tell of the same rows, whatever the page shows.
#[test]
fn everything_on_the_page_adds_up_to_its_amount() {
    let sources = two_machines();
    let whole = count(&sources, Choice::default());
    let first = |dimension: Dimension| {
        let share = &whole.summary.shares[dimension][0];
        whole.table.members[dimension][share.place].key.clone()
    };
    let filters: [&[Dimension]; 4] = [
        &[],
        &[Dimension::Agent],
        &[Dimension::Project, Dimension::Model],
        &[Dimension::Worktree, Dimension::Machine],
    ];
    let mut amounts = 0;
    for preset in PRESETS.as_flattened() {
        for metric in Metric::ALL {
            for narrowed in filters {
                let mut choice = over(*preset);
                choice.metric = metric;
                for dimension in narrowed {
                    choice.place.filters.toggle(*dimension, &first(*dimension));
                }
                let counted = count(&sources, choice);
                let total = &counted.summary.total.sums;
                assert!(total.requests > 0.0 || !narrowed.is_empty() || *preset == Preset::OneHour);
                for room in [8, 40, 500] {
                    let curve = counted.curve(room);
                    if curve.buckets.is_empty() {
                        continue;
                    }
                    let every = Stretch::between(0, curve.buckets.len() - 1);
                    let sum = |of: fn(&count::Sums) -> f64| {
                        curve.buckets.iter().map(|bucket| of(&bucket.sums)).sum()
                    };
                    assert_near(sum(|sums| sums.tokens), total.tokens);
                    assert_near(sum(|sums| sums.cost), total.cost);
                    assert_near(sum(|sums| sums.requests), total.requests);
                    // A conversation counts in each of the hours it goes on in, and a rate is no
                    // amount.
                    let adds_up = !matches!(metric, Metric::Conversations | Metric::CacheRate);
                    let Some(amount) = total.of(metric).filter(|_| adds_up) else {
                        continue;
                    };
                    let parts = 0..counted.series.parts.len();
                    let told: f64 = parts.map(|part| curve.part(part, every)).sum();
                    assert_near(told, amount);
                    assert_near(counted.series.amounts.iter().sum(), amount);
                    amounts += 1;
                }
                for list in &counted.lists {
                    let amount = match list.key {
                        // Requests are of no kind, so the list says which tokens they were.
                        ListKey::Kinds if metric != Metric::Cost => Some(total.tokens),
                        _ => total.of(metric),
                    };
                    let Some((all, amount)) = list.all.zip(amount) else {
                        continue;
                    };
                    let told = match list.key {
                        // Its other rows are what a person can go on to.
                        ListKey::Members(dimension) if narrowed.contains(&dimension) => {
                            let chosen = list.rows.iter().filter(|row| row.chosen);
                            chosen.filter_map(|row| row.amount).sum()
                        }
                        ListKey::Members(_) | ListKey::Kinds => all,
                    };
                    assert_near(told, amount);
                }
            }
        }
    }
    assert!(amounts > 200, "only {amounts} curves had an amount");
}

/// The records that a person took along to another computer, where they went on.
#[test]
fn what_two_machines_hold_counts_once() {
    let holding = |id: &str, hours: &[i64]| {
        let mut records = Records::in_folder("C:/code");
        let conversation = records.conversation("codex", BILLING, None, id);
        for hour in hours {
            let used = Used::default();
            records.row(*hour, (conversation, CODEX), false, used);
        }
        records.report()
    };
    let requests = |here, there| {
        let sources = sources([(WorkbenchPlacement::Local, here), (mac(), there)]);
        let counted = count(&sources, over(Preset::SevenDays));
        counted.summary.total.sums.requests
    };
    let before = [-15, -14];
    let after = [-15, -14, -13, 1, 2];
    assert_near(requests(holding("a", &before), holding("a", &after)), 5.0);
    assert_near(requests(holding("a", &after), holding("a", &before)), 5.0);
    // A person can go on in both, on another day.
    let there = holding("a", &[-15, 1, 2]);
    assert_near(requests(holding("a", &[-15, -14, -13, 1]), there), 5.0);
    // What each of them did itself adds up.
    assert_near(requests(holding("a", &before), holding("b", &after)), 7.0);
}

/// A subscription has one limit, whichever machine used it, and the last word on it is right.
#[test]
fn a_subscription_two_machines_use_is_told_of_once() {
    let told = |apart: u64| {
        let mut there = six_weeks("/Users/dev/code");
        there.limits.truncate(1);
        let limits = &mut there.limits[0];
        limits.at -= 3_600_000;
        for window in &mut limits.windows {
            window.used = Some(1_000);
            window.resets_at = window.resets_at.map(|at| at + apart);
        }
        let mut here = six_weeks("C:/code");
        here.limits.truncate(1);
        let sources = sources([(mac(), there), (WorkbenchPlacement::Local, here)]);
        count(&sources, Choice::default())
    };
    let same = told(1_000);
    assert_eq!(same.accounts.len(), 1);
    let account = &same.accounts[0];
    assert_eq!(account.machine, WorkbenchPlacement::Local);
    let short = account.window(Length::Short).unwrap();
    assert_near(short.used.unwrap(), 0.412);
    // What both machines used of it counts.
    let agent = |counted: &Counted| account_alone(counted, &account.key);
    assert_near(account.tokens.unwrap(), agent(&same));
    assert_eq!(told(90 * 60_000).accounts.len(), 2);
}

/// Claude Code says how much of a week is used only once all of it is. Before, what the account used on
/// all machines is compared with what it could use in the last week that was used up.
#[test]
fn a_week_is_measured_by_the_last_one_that_was_used_up() {
    const HOUR: u64 = 3_600_000;
    const WEEK: i64 = 7 * 24;
    let today = NOW_MILLISECONDS - 14 * HOUR;
    let machine = |hours: &[(i64, u64)], folder: &str, told: bool| {
        let mut records = Records::in_folder("/code");
        let conversation = records.conversation("claude-code", ORCHBEE, None, folder);
        for (hour, input) in hours {
            let used = Used {
                input: *input,
                ..Used::default()
            };
            records.row(*hour, (conversation, OPUS), false, used);
        }
        let mut report = records.report();
        report.accounts[0].id = Some("5b2f".into());
        report.accounts[0].name = folder.into();
        // The week before ended two days before today, and was used up a day earlier.
        let resets_at = today - 48 * HOUR;
        let window = UsageWindow {
            minutes: Some(7 * 24 * 60),
            models: None,
            used: None,
            resets_at: Some(resets_at + 7 * 24 * HOUR),
            reached: vec![UsageReached {
                at: resets_at - 24 * HOUR,
                resets_at,
            }],
        };
        let limits = UsageLimits {
            account: 0,
            plan: None,
            at: resets_at - 24 * HOUR,
            windows: vec![window],
        };
        report.limits.extend(told.then_some(limits));
        report
    };
    let here = || machine(&[(-48 - WEEK, 1), (-100, 5), (-20, 2)], ".claude", true);
    let there = || machine(&[(-150, 2), (-10, 2)], ".claude-work", false);
    let used = |reports: &[Source]| {
        let counted = count(reports, Choice::default());
        let [account] = counted.accounts.as_slice() else {
            panic!("{:?}", counted.accounts);
        };
        let window = account.window(Length::Long).unwrap();
        assert!(window.estimated);
        let called = (account.name.clone(), account.machine.clone());
        (called, window.used.unwrap())
    };
    let alone = used(&sources([(WorkbenchPlacement::Local, here())]));
    assert_near(alone.1, 2.0 / 6.0);
    let both = used(&sources([
        (WorkbenchPlacement::Local, here()),
        (mac(), there()),
    ]));
    assert_eq!(both.0, (".claude".into(), WorkbenchPlacement::Local));
    assert_near(both.1, 4.0 / 8.0);
    let turned = used(&sources([
        (WorkbenchPlacement::Local, there()),
        (mac(), here()),
    ]));
    // It is an account of this computer too, though only the other one was told of the week.
    assert_eq!(turned.0, (".claude-work".into(), WorkbenchPlacement::Local));
    assert_near(turned.1, 4.0 / 8.0);
}

/// The tokens on a page that shows the longer cycle of the account `key` that runs now.
fn account_alone(counted: &Counted, key: &str) -> f64 {
    let mut choice = Choice::default();
    choice.place.show(Time::Cycle {
        account: key.to_owned(),
        length: Length::Long,
        back: 0,
    });
    let alone = count(&counted.question.sources, choice);
    assert_eq!(alone.accounts[alone.account.unwrap()].key, key);
    alone.summary.total.sums.tokens
}

/// The list of accounts says how much each used since its own reset, and a press shows just that.
#[test]
fn a_cycle_counts_its_account_from_one_reset_to_the_next() {
    let counted = count(&two_machines(), Choice::default());
    let mut told = 0;
    for account in &counted.accounts {
        let Some(tokens) = account.tokens else {
            continue;
        };
        let alone = account_alone(&counted, &account.key);
        assert!(alone > 0.0, "{}", account.name);
        assert_near(tokens, alone);
        assert!(alone < counted.summary.total.sums.tokens);
        told += 1;
    }
    assert!(told > 1, "only {told} accounts have a cycle");
}

/// The list a person narrowed the page by still says what the others in it used, so that they can go
/// on to one of them.
#[test]
fn a_narrowed_list_stays_as_it_was() {
    let sources = two_machines();
    let rows = |choice, dimension| {
        let counted = count(&sources, choice);
        let list = |list: &&count::List| list.key == ListKey::Members(dimension);
        let list = counted.lists.iter().find(list).unwrap();
        let rows = list.rows.iter().map(|row| (row.subject, row.amount));
        rows.collect::<Vec<_>>()
    };
    for (dimension, key) in [
        (Dimension::Agent, "codex"),
        (Dimension::Project, "code/orchbee"),
        (Dimension::Machine, "local"),
        (Dimension::Speed, "fast"),
    ] {
        let mut choice = Choice::default();
        let whole = rows(choice.clone(), dimension);
        choice.place.filters.toggle(dimension, key);
        assert!(whole.len() > 1, "{dimension:?}");
        assert_eq!(rows(choice, dimension), whole);
    }
}

/// The largest part is another one in another time, and an Agent is still the same blue there.
#[test]
fn an_agent_keeps_its_color_whatever_is_shown() {
    let sources = two_machines();
    let colors = |choice| {
        let counted = count(&sources, choice);
        let agents = &counted.table.members[Dimension::Agent];
        let parts = counted.series.parts.iter().enumerate();
        let colors = parts.map(|(at, part)| match part {
            Part::Member(place) => (agents[*place].key.clone(), counted.series.color(at)),
            other => panic!("four Agents have a color each: {other:?}"),
        });
        colors.collect::<Vec<_>>()
    };
    let known = colors(over(Preset::ThirtyDays));
    let mut orders = HashSet::new();
    for preset in PRESETS.as_flattened() {
        for metric in [Metric::Tokens, Metric::Requests, Metric::Cost] {
            for project in [None, Some("code/billing-api")] {
                let mut choice = over(*preset);
                choice.metric = metric;
                if let Some(project) = project {
                    choice.place.filters.toggle(Dimension::Project, project);
                }
                let colors = colors(choice);
                for one in &colors {
                    assert!(known.contains(one), "{one:?} {preset:?} {metric:?}");
                }
                orders.insert(colors);
            }
        }
    }
    assert!(orders.len() > 1, "no other Agent used the most anywhere");
}

/// The machines put every answer into the minutes that this clock showed then, so it is told to them
/// with each of its changes.
#[test]
fn the_machines_learn_when_the_clock_changed() {
    // Central Europe: an hour ahead of UTC, two from March to October.
    let at = |year, month, day| minute_of(year, month, day) + MINUTES_AN_HOUR;
    let summer = |year, march, october| at(year, 3, march)..at(year, 10, october);
    let summers = [
        summer(2023, 26, 29),
        summer(2024, 31, 27),
        summer(2025, 30, 26),
        summer(2026, 29, 25),
    ];
    let clock = move |milliseconds: u64| {
        let minute = i64::try_from(milliseconds / 60_000).unwrap();
        let is_summer = summers.iter().any(|summer| summer.contains(&minute));
        clock_ahead(milliseconds, if is_summer { 120 } else { 60 })
    };
    let told = clock_offsets(&clock, NOW_MILLISECONDS);
    let changes: Vec<(i64, i16)> = told
        .iter()
        .skip(1)
        .map(|offset| (offset.from, offset.minutes))
        .collect();
    let at = |year, month, day| at(year, month, day) * 60;
    assert_eq!(told[0].minutes, 60);
    assert_eq!(
        changes,
        [
            (at(2023, 3, 26), 120),
            (at(2023, 10, 29), 60),
            (at(2024, 3, 31), 120),
            (at(2024, 10, 27), 60),
            (at(2025, 3, 30), 120),
            (at(2025, 10, 26), 60),
            (at(2026, 3, 29), 120),
            (at(2026, 10, 25), 60),
        ]
    );
}

/// How a window of 100 × 30 lays the page out.
const SHAPE: Shape = Shape {
    width: 99,
    height: 24,
    points: 89,
    figure: 21,
    quota: 2,
    short: true,
    below: 5,
};

/// A page over `sources` as a window shows it.
struct Shown {
    page: Page,
    sources: Vec<Source>,
}

impl Shown {
    fn new(sources: Vec<Source>) -> Self {
        let page = Page::default();
        let mut shown = Self { page, sources };
        shown.draw();
        shown
    }

    /// Counts what the page shows now and draws it.
    fn draw(&mut self) {
        let counted = count(&self.sources, self.page.choice().clone());
        self.page.take(counted);
        self.page.note_shown(SHAPE);
    }

    fn press(&mut self, command: Command) {
        self.page.command(command);
        self.draw();
    }

    fn toggle(&mut self, dimension: Dimension, key: &str) {
        self.page.toggle(dimension, key);
        self.draw();
    }
}

#[test]
fn going_back_undoes_the_last_choice_first() {
    let mut shown = Shown::new(two_machines());
    let whole = shown.page.choice().clone();
    shown.toggle(Dimension::Agent, "codex");
    let agent = shown.page.choice().clone();
    shown.toggle(Dimension::Machine, "local");
    let machine = shown.page.choice().clone();
    let day = Span {
        from: TODAY - 4 * MINUTES_A_DAY,
        to: TODAY - 3 * MINUTES_A_DAY,
    };
    shown.page.press_point(day);
    shown.draw();
    let picked = shown.page.choice().clone();
    assert_eq!(shown.page.counted().unwrap().span, day);
    // An account has filters of its own, and gives back the ones from before.
    let account = shown.page.counted().unwrap().accounts[0].key.clone();
    shown.page.show_cycle(&account, Length::Long);
    shown.draw();
    assert!(shown.page.choice().place.filters.is_empty());
    shown.toggle(Dimension::Project, "code/orchbee");
    shown.press(Command::Back);
    assert!(shown.page.choice().place.filters.is_empty());
    for expected in [&machine, &agent, &whole, &whole] {
        shown.press(Command::Back);
        assert_eq!(shown.page.choice(), expected);
    }
    assert_ne!(picked, machine);

    // What a person presses again is taken back wherever it stands among the others.
    shown.toggle(Dimension::Agent, "codex");
    shown.toggle(Dimension::Machine, "local");
    shown.toggle(Dimension::Agent, "codex");
    let chosen = shown.page.choice().place.filters.chosen();
    assert_eq!(chosen, [(Dimension::Machine, "local".to_owned())]);
}

/// It is on the first row until a person moves it, and then on the one they chose.
#[test]
fn the_cursor_stays_on_its_row_while_the_lists_change_their_order() {
    let mut shown = Shown::new(two_machines());
    let mut firsts = Vec::new();
    for command in [Command::NextTime, Command::Metric].repeat(4) {
        shown.press(command);
        let first = shown.page.spots().swap_remove(0).stop;
        assert_eq!(shown.page.cursor(), Some(&first));
        firsts.push(first);
    }
    firsts.dedup();
    assert!(firsts.len() > 1, "the same row was always the first one");
    let models = ListKey::Members(Dimension::Model);
    let codex = Stop::Row(models, "GPT-5.6 Codex".into());
    shown.page.select(codex.clone());
    for command in [Command::NextTime, Command::Metric].repeat(4) {
        shown.press(command);
        assert_eq!(shown.page.cursor(), Some(&codex));
    }
    // Nobody used this one in that folder: the cursor stays in the list.
    let gemini = Stop::Row(models, "Gemini 3.5 Pro".into());
    shown.page.select(gemini.clone());
    shown.draw();
    assert_eq!(shown.page.cursor(), Some(&gemini));
    shown.toggle(Dimension::Project, "code/billing-api");
    let cursor = shown.page.cursor();
    assert_eq!(cursor.and_then(Stop::section), Some(Section::List(models)));
    assert_ne!(cursor, Some(&gemini));
}

/// Every key, one after the other, on pages with much, little and nothing to stand on.
#[test]
fn no_key_leads_off_the_page() {
    let turns = [
        Command::Next,
        Command::Previous,
        Command::PageNext,
        Command::PagePrevious,
        Command::First,
        Command::Last,
    ];
    let commands = [
        Command::Next,
        Command::Press,
        Command::Right,
        Command::ExtendLeft,
        Command::PageNext,
        Command::Fold,
        Command::PageNext,
        Command::Last,
        Command::Press,
        Command::First,
        Command::Previous,
        Command::ExtendRight,
        Command::ExtendLeft,
        Command::Press,
        Command::Left,
        Command::First,
        Command::Last,
        Command::NextTime,
        Command::Split,
        Command::Earlier,
        Command::Sort,
        Command::PreviousTime,
        Command::Later,
        Command::Metric,
        Command::Reverse,
        Command::Back,
        Command::PagePrevious,
        Command::Menu,
    ];
    let mut nothing = Records::in_folder("C:/code");
    nothing.conversation("codex", BILLING, None, "a");
    for sources in [
        two_machines(),
        sources([(WorkbenchPlacement::Local, two_days().report())]),
        sources([(WorkbenchPlacement::Local, nothing.report())]),
        Vec::new(),
    ] {
        let mut shown = Shown::new(sources);
        for turn in 0..5 {
            let commands = commands.iter().cycle().skip(turn * 5).take(commands.len());
            for command in commands {
                shown.press(*command);
                let page = &shown.page;
                let Some(cursor) = page.cursor().filter(|cursor| **cursor != Stop::Curve) else {
                    continue;
                };
                let spots = page.spots();
                let spot = spots.iter().find(|spot| spot.stop == *cursor);
                let line = spot.expect("the cursor stands on something").line;
                let seen = page.offset()..page.offset() + SHAPE.height;
                if turns.contains(command) {
                    assert!(seen.contains(&line), "{command:?} {cursor:?}");
                }
            }
        }
    }
}

/// A machine that does not answer keeps what it said last, and is asked again.
#[test]
fn a_machine_that_falls_silent_keeps_its_last_report() {
    let now = Instant::now();
    let mut reports = Reports::default();
    let machines = vec![WorkbenchPlacement::Local, mac()];
    let answered = |report| UsageOutcome::Answered {
        machines: machines.clone(),
        answer: Box::new(UsageAnswer::Report {
            report: Box::new(report),
        }),
    };
    let here = answered(six_weeks("C:/code"));
    reports.settle(&WorkbenchPlacement::Local, Some(here), now);
    // Its answer named the other machine, and brought what it knew before it looked for more: both
    // are asked at once.
    let due = reports.due(now);
    assert!(due.iter().any(|(machine, _)| *machine == mac()));
    assert!(due.iter().any(|(_, known)| known.is_some()));
    let there = answered(six_weeks("/Users/dev/code"));
    reports.settle(&mac(), Some(there), now);
    let known = reports.sources();
    for silent in [
        None,
        Some(UsageOutcome::Failed {
            machines: machines.clone(),
            reason: UsageFailure::MachineUnreachable,
        }),
        Some(UsageOutcome::Answered {
            machines: machines.clone(),
            answer: Box::new(UsageAnswer::Unchanged {}),
        }),
    ] {
        let failed = !matches!(silent, Some(UsageOutcome::Answered { .. }));
        reports.settle(&mac(), silent, now);
        let still = reports.sources();
        assert_eq!(still.len(), 2);
        assert!(Arc::ptr_eq(&still[1].report, &known[1].report));
        assert_eq!(reports.readings()[1].failure.is_some(), failed);
        assert!(
            reports
                .turns()
                .any(|(machine, at)| *machine == mac() && at > now)
        );
    }
}

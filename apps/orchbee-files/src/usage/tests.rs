//! Every answer counts once: wherever it stands, over the times this process runs and also when its
//! Agent deletes it, and a report leaves nothing out of what is counted.

use std::path::PathBuf;

use orchbee_agent_records::usage::{
    Conversation, Limits, Record, Speed, Tokens, UsageAgent, Window,
};
use orchbee_files_protocol::{UsageOffset, UsageReached, UsageReport, UsageWindow};
use sha2::{Digest, Sha256};

use super::{
    accounts::Accounts,
    known::Register,
    ledger::{Batch, DAY, Given, Ledger, Sum},
    prices::Prices,
    report::Making,
    scratch::Folder,
    source::Source,
    store::{Store, packed},
};

const HOUR: u64 = 3_600_000;
/// 2026-12-01, 10:00 UTC, in Unix milliseconds.
const MORNING: u64 = 1_796_119_200_000;

fn source(name: &str) -> Source {
    Source::of(Record {
        agent: UsageAgent::Codex,
        home: PathBuf::from("/home/.codex"),
        shared: false,
        path: PathBuf::from(name),
        size: 1,
        modified: 1,
    })
}

/// What a request refused at `at` says of the window that starts again at `resets_at`.
fn refused(minutes: u32, at: u64, resets_at: u64) -> Limits {
    let window = Window {
        minutes: Some(minutes),
        used: 10_000,
        resets_at: Some(resets_at),
    };
    Limits {
        id: minutes.to_string(),
        models: None,
        plan: None,
        at,
        refused: true,
        windows: vec![window],
    }
}

/// Answers of `model`, each by its key, its time and its output beside 100 tokens read.
fn batch(model: &str, answers: &[(u64, u64, u64)]) -> Batch {
    let given = |&(key, at, output): &(u64, u64, u64)| Given {
        key,
        at,
        model: 0,
        speed: Speed::Standard,
        sum: Sum {
            answers: 1,
            tokens: Tokens {
                input: 100,
                output,
                ..Tokens::default()
            },
            ..Sum::default()
        },
        charged: false,
    };
    Batch {
        models: vec![model.to_owned()],
        answers: answers.iter().map(given).collect(),
    }
}

fn report_at(now: u64, ledger: &Ledger, offsets: &[UsageOffset], maximum: usize) -> UsageReport {
    let making = Making {
        ledger,
        known: &[],
        prices: &Prices::bundled(),
        offsets,
        now,
        unread: 0,
    };
    making.report("1".to_owned(), None, maximum)
}

fn report(ledger: &Ledger, offsets: &[UsageOffset], maximum: usize) -> UsageReport {
    report_at(MORNING, ledger, offsets, maximum)
}

/// The answers and the output a report counts.
fn counted(ledger: &Ledger) -> (u64, u64) {
    let rows = report(ledger, &[], usize::MAX).rows;
    (rows.answers.iter().sum(), rows.output.iter().sum())
}

#[test]
fn an_answer_counts_once_wherever_it_stands_and_as_large_as_it_became() {
    let mut ledger = Ledger::default();
    let (first, copy) = (source("a"), source("b"));
    ledger.count(
        &first,
        &batch("gpt-6.2-sol", &[(1, MORNING, 10), (2, MORNING, 5)]),
    );
    ledger.count(
        &copy,
        &batch("gpt-6.2-sol", &[(1, MORNING, 10), (3, MORNING, 1)]),
    );
    assert_eq!(counted(&ledger), (3, 16));
    // The line that held the answer first was written before the answer was whole.
    ledger.count(
        &first,
        &batch("gpt-6.2-sol", &[(2, MORNING, 25), (2, MORNING, 5)]),
    );
    assert_eq!(counted(&ledger), (3, 36));
}

#[test]
fn what_an_agent_deleted_still_counts_and_a_copy_of_it_does_not() {
    let mut ledger = Ledger::default();
    ledger.count(&source("a"), &batch("gpt-6.2-sol", &[(1, MORNING, 10)]));
    ledger.listed(&[], 20_000);
    ledger.count(&source("b"), &batch("gpt-6.2-sol", &[(1, MORNING, 10)]));
    assert_eq!(counted(&ledger), (1, 10));
    ledger.listed(&[source("b")], 30_000);
    assert_eq!(counted(&ledger), (1, 10));
}

#[test]
fn a_reached_limit_holds_until_a_later_answer_got_through() {
    let mut ledger = Ledger::default();
    let record = source("a");
    ledger.tell(&record, refused(300, MORNING, MORNING + 3 * HOUR));
    // Another conversation still had an answer on its way.
    ledger.count(
        &record,
        &batch("claude-opus-5-6", &[(1, MORNING + 60_000, 1)]),
    );
    assert_eq!(report(&ledger, &[], usize::MAX).limits.len(), 1);
    ledger.count(
        &record,
        &batch("claude-opus-5-6", &[(2, MORNING + HOUR, 1)]),
    );
    assert_eq!(report(&ledger, &[], usize::MAX).limits, []);
}

#[test]
fn a_week_that_was_used_up_begins_anew_at_the_same_time() {
    const WEEK: u64 = 7 * DAY;
    let mut ledger = Ledger::default();
    let own = source("a");
    let resets_at = MORNING + DAY;
    ledger.tell(&own, refused(7 * 24 * 60, MORNING, resets_at));
    ledger.tell(&own, refused(7 * 24 * 60, MORNING + HOUR, resets_at));
    let told = |now, used, resets| {
        let limits = report_at(now, &ledger, &[], usize::MAX).limits;
        let window = UsageWindow {
            minutes: Some(7 * 24 * 60),
            models: None,
            used,
            resets_at: Some(resets),
            reached: vec![UsageReached {
                at: MORNING,
                resets_at,
            }],
        };
        assert_eq!(limits.len(), 1);
        assert_eq!(limits[0].windows, [window]);
    };
    told(resets_at - HOUR, Some(10_000), resets_at);
    told(resets_at + 9 * DAY, None, resets_at + 2 * WEEK);
}

/// Two accounts in one folder, whose sub-agents' records name neither.
#[test]
fn answers_belong_to_the_account_the_conversation_was_signed_in_to_then() {
    let mut ledger = Ledger::default();
    let of = |name: &str, conversation: &str, subagent: bool| {
        let mut source = source(name);
        source.conversation = Some(Conversation {
            id: conversation.to_owned(),
            directory: None,
            subagent,
        });
        source
    };
    let (main, sub) = (of("a", "c1", false), of("b", "c1", true));
    let (other, old) = (of("c", "c2", false), of("d", "c3", false));
    let later = MORNING + HOUR;
    let answers = |ledger: &mut Ledger, source: &Source, answers: &[(u64, u64, u64)]| {
        ledger.count(source, &batch("claude-opus-5-6", answers));
    };
    // The record of a sub-agent may be read before the one that says whose it is.
    answers(&mut ledger, &sub, &[(1, MORNING, 1), (2, later, 10)]);
    let used_up = refused(7 * 24 * 60, later - 120_000, later + DAY);
    ledger.tell(&sub, used_up);
    ledger.sign_in(&main, 7);
    answers(&mut ledger, &main, &[(3, MORNING, 100)]);
    ledger.sign_in(&main, 8);
    answers(&mut ledger, &main, &[(4, later, 1_000)]);
    ledger.sign_in(&other, 8);
    answers(&mut ledger, &other, &[(5, later, 10_000)]);
    // One that names no account may be of either.
    answers(&mut ledger, &old, &[(6, later, 100_000)]);
    let report = report_at(later + HOUR, &ledger, &[], usize::MAX);
    let accounts: Vec<_> = report
        .accounts
        .iter()
        .map(|account| &*account.name)
        .collect();
    assert_eq!(accounts, [".codex", ".codex (2)"]);
    let mut sums = [0; 3];
    for (conversation, output) in report.rows.conversation.iter().zip(&report.rows.output) {
        sums[report.conversations[*conversation].account.unwrap_or(2)] += output;
    }
    assert_eq!(sums, [101, 11_010, 100_000]);
    let limits: Vec<_> = report.limits.iter().map(|limits| limits.account).collect();
    assert_eq!(limits, [0]);
}

/// What a folder was told before any record was read is not lost once two accounts are found there.
#[test]
fn a_folder_stands_for_the_account_that_is_in_use_there() {
    let mut ledger = Ledger::default();
    let used = [("a", 7, MORNING - 40 * DAY), ("b", 8, MORNING)];
    for (answer, (name, account, at)) in (1..).zip(used) {
        ledger.sign_in(&source(name), account);
        let answers = batch("claude-opus-5-6", &[(answer, at, 1)]);
        ledger.count(&source(name), &answers);
    }
    let told = refused(7 * 24 * 60, MORNING + HOUR, MORNING + DAY);
    let mut register = Register::default();
    let folder = (UsageAgent::Codex, None, "/home/.codex");
    register.hear(folder, told.at, vec![told]);
    register.name(Accounts::of(&ledger, &[]).known(&ledger));
    let accounts = register.accounts.iter();
    let told: Vec<_> = accounts
        .filter(|account| !account.told.is_empty())
        .map(|account| (account.key, &*account.name))
        .collect();
    assert_eq!(told, [(Some(8), ".codex")]);
}

#[test]
fn what_was_told_of_an_earlier_plan_holds_no_longer() {
    let mut ledger = Ledger::default();
    let told = |id: &str, plan: &str, at: u64| Limits {
        id: id.to_owned(),
        plan: Some(plan.to_owned()),
        refused: false,
        ..refused(7 * 24 * 60, at, MORNING + DAY)
    };
    ledger.tell(&source("a"), told("codex", "pro", MORNING));
    ledger.tell(&source("a"), told("spark", "pro", MORNING));
    assert_eq!(report(&ledger, &[], usize::MAX).limits.len(), 2);
    ledger.tell(&source("b"), told("codex", "free", MORNING + HOUR));
    let limits = report(&ledger, &[], usize::MAX).limits;
    let plans: Vec<_> = limits.iter().map(|limits| limits.plan.as_deref()).collect();
    assert_eq!(plans, [Some("free")]);
}

/// The numbers that Claude Code hands over name no plan, nor does Antigravity's answer to a question.
#[test]
fn an_account_keeps_its_plan_while_later_words_do_not_name_it() {
    let folder = (UsageAgent::Antigravity, None, "/home/.gemini");
    let word = |at: u64, plan: Option<&str>| Limits {
        plan: plan.map(str::to_owned),
        refused: false,
        ..refused(5 * 60, at, at + HOUR)
    };
    let mut register = Register::default();
    register.hear(folder, MORNING, vec![word(MORNING, Some("Pro"))]);
    let pressed = register.accounts[0].clone();
    register.told_all(&pressed, vec![word(MORNING + 1, None)]);
    let plan = |register: &Register| register.accounts[0].told[0].plan.clone();
    assert_eq!(plan(&register).as_deref(), Some("Pro"));
    // By then every window started again.
    let later = MORNING + DAY;
    register.let_go(later);
    register.hear(folder, later, vec![word(later, None)]);
    assert_eq!(plan(&register).as_deref(), Some("Pro"));
    register.hear(folder, later + 1, vec![word(later + 1, Some("Ultra"))]);
    assert_eq!(plan(&register).as_deref(), Some("Ultra"));
}

#[test]
fn what_an_agent_deleted_before_anybody_counted_it_may_be_missing() {
    let mut ledger = Ledger::default();
    let mut record = source("a");
    record.record.agent = UsageAgent::ClaudeCode;
    let mut look = |day: u64| {
        record.record.modified = day * DAY;
        ledger.listed(std::slice::from_ref(&record), day);
        ledger.read_whole(day);
        ledger.missing.get(&UsageAgent::ClaudeCode).copied()
    };
    assert_eq!(look(1_000), Some(970));
    assert_eq!(look(1_030), Some(970));
    // It deletes what was not changed for 30 days, and nobody looked for longer.
    assert_eq!(look(1_061), Some(1_031));
}

#[test]
fn the_last_days_are_told_by_five_minutes_and_all_before_by_the_hour() {
    let mut ledger = Ledger::default();
    let minutes = |days: u64, minutes: u64| MORNING - days * DAY + minutes * 60_000;
    let answers = [
        (1, 0, 7),
        (2, 0, 11),
        (3, 0, 13),
        (4, 5, 7),
        (5, 5, 11),
        (6, 5, 48),
    ];
    let answers = answers.map(|(key, days, after)| (key, minutes(days, after), 1));
    ledger.count(&source("a"), &batch("gpt-6.2-sol", &answers));
    let first = |at: u64| u32::try_from(at / 60_000).unwrap();
    let rows = |ledger: &Ledger| {
        let rows = report_at(minutes(0, 30), ledger, &[], usize::MAX).rows;
        rows.minute
            .into_iter()
            .zip(rows.answers)
            .collect::<Vec<_>>()
    };
    let expected = [
        (first(minutes(5, 0)), 3),
        (first(minutes(0, 5)), 1),
        (first(minutes(0, 10)), 2),
    ];
    assert_eq!(rows(&ledger), expected);
    // The ledger itself keeps the older ones by quarter of an hour from the next look on.
    ledger.listed(&[source("a")], MORNING / DAY);
    assert_eq!(rows(&ledger), expected);
    ledger.listed(&[source("a")], MORNING / DAY + 9);
    assert_eq!(counted(&ledger), (6, 6));
}

#[test]
fn a_stored_ledger_goes_on_where_it_was_and_only_a_damaged_one_starts_anew() {
    let folder = Folder::new();
    let store = Store::new(folder.path().to_owned());
    assert_eq!(counted(&store.load().unwrap()), (0, 0));
    let mut ledger = Ledger::default();
    ledger.count(&source("a"), &batch("gpt-6.2-sol", &[(1, MORNING, 10)]));
    let whole = packed(&ledger).unwrap();
    store.save(&whole).unwrap();
    let mut stored = store.load().unwrap();
    stored.count(
        &source("b"),
        &batch("gpt-6.2-sol", &[(1, MORNING, 10), (2, MORNING, 7)]),
    );
    assert_eq!(counted(&stored), (2, 17));

    let mut damaged = whole.clone();
    *damaged.last_mut().unwrap() ^= 1;
    store.save(&damaged).unwrap();
    assert_eq!(counted(&store.load().unwrap()), (0, 0));

    // One of a later build, which knows an Agent this one does not, is not to be replaced.
    let mut body = whole[32..].to_vec();
    let agent = body.windows(5).position(|word| word == b"codex").unwrap();
    body[agent..agent + 5].copy_from_slice(b"later");
    let later = [&Sha256::digest(&body)[..], &body].concat();
    store.save(&later).unwrap();
    assert!(store.load().is_err());
}

#[test]
fn a_report_follows_the_clock_of_the_client_and_the_prices_of_each_day() {
    let mut ledger = Ledger::default();
    let answers = [(1, MORNING, 1), (2, MORNING + HOUR, 1)];
    ledger.count(&source("a"), &batch("gpt-6.2-sol", &answers));
    // The clock is put forward by an hour between the two answers.
    let seconds = |milliseconds: u64| i64::try_from(milliseconds / 1_000).unwrap();
    let offsets = [(0, 330), (seconds(MORNING + HOUR), 390)];
    let offsets = offsets.map(|(from, minutes)| UsageOffset { from, minutes });
    let minutes = report(&ledger, &offsets, usize::MAX).rows.minute;
    let first = u32::try_from(MORNING / 60_000).unwrap() + 330;
    assert_eq!(minutes, [first, first + 120]);

    // Gemini 3.8 Flash costs twice as much from 2027 on.
    let new_year = MORNING + 31 * 24 * HOUR;
    let answers = [(3, MORNING, 1), (4, new_year, 1)];
    ledger.count(&source("b"), &batch("gemini-3.8-flash-high", &answers));
    let models = report(&ledger, &[], usize::MAX).models;
    let models: Vec<_> = models.iter().map(|model| &*model.id).collect();
    assert_eq!(
        models,
        ["gpt-6.2-sol", "gemini-3.8-flash", "gemini-3.8-flash"]
    );
}

#[test]
fn a_report_past_its_bound_keeps_every_token() {
    let mut ledger = Ledger::default();
    for record in 0..20_u64 {
        let answers: Vec<_> = (0..24)
            .map(|hour| {
                (
                    record * 100 + hour,
                    MORNING + (record % 4 * 24 + hour) * HOUR,
                    1,
                )
            })
            .collect();
        let mut source = source(&format!("{record}"));
        source.conversation = Some(Conversation {
            id: record.to_string(),
            directory: Some(format!("/code/{}", record % 3)),
            subagent: false,
        });
        ledger.count(&source, &batch("gpt-6.2-sol", &answers));
    }
    assert_eq!(report(&ledger, &[], usize::MAX).rows.minute.len(), 480);
    for maximum in [240, 60, 5] {
        let rows = report(&ledger, &[], maximum).rows;
        assert!(rows.minute.len() <= maximum);
        if maximum > 5 {
            assert_eq!(rows.answers.iter().sum::<u64>(), 480, "{maximum}");
        }
    }
}

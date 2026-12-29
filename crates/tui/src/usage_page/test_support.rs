//! Made-up records for tests: what a few Agents used, with the prices of their models.

use super::count::{Date, MINUTES_AN_HOUR, minute_of};
use orchbee_files_protocol::{
    UsageAccount, UsageConversation, UsageLimits, UsageModel, UsagePrice, UsageProject,
    UsageReached, UsageReport, UsageRows, UsageSpeed, UsageWindow,
};
use orchbee_user_settings::local_clock::LocalClock;

/// The first minute of the day the tests are in, Wednesday, 23 December 2026.
pub(crate) const TODAY: i64 = minute_of(2026, 12, 23);
/// The minute they are in, 14:00.
pub(crate) const NOW: i64 = TODAY + 14 * MINUTES_AN_HOUR;
/// The same as Unix milliseconds of a computer whose clock shows UTC.
pub(crate) const NOW_MILLISECONDS: u64 = NOW as u64 * 60_000;
const HOUR: u64 = 3_600_000;

/// What a clock that is `ahead` minutes ahead of UTC shows at `milliseconds`.
pub(crate) fn clock_ahead(milliseconds: u64, ahead: i64) -> Option<LocalClock> {
    let minute = i64::try_from(milliseconds / 60_000).ok()? + ahead;
    let date = Date::of(minute);
    let part = |value: i64| u16::try_from(value).ok();
    Some(LocalClock {
        year: part(date.year)?,
        month: part(date.month)?,
        day: part(date.day)?,
        hour: part(minute.div_euclid(60).rem_euclid(24))?,
        minute: part(minute.rem_euclid(60))?,
    })
}

/// The models of every report, by their places in it.
pub(crate) const OPUS: usize = 0;
pub(crate) const CODEX: usize = 1;
pub(crate) const CODEX_FAST: usize = 2;
pub(crate) const GEMINI: usize = 3;
/// Nobody knows its price.
pub(crate) const UNPRICED: usize = 4;

/// The folders of every report.
pub(crate) const ORCHBEE: usize = 0;
pub(crate) const BILLING: usize = 1;

/// What one row counts, in thousands of tokens.
#[derive(Clone, Copy, Default)]
pub(crate) struct Used {
    pub(crate) input: u64,
    pub(crate) written: u64,
    pub(crate) written_for_an_hour: u64,
    pub(crate) read: u64,
    pub(crate) output: u64,
    pub(crate) thinking: u64,
    /// What it cost beyond its tokens, in cents.
    pub(crate) cents: u64,
}

struct Row {
    minute: i64,
    conversation: usize,
    model: usize,
    subagent: bool,
    used: Used,
}

/// One machine's records while they are written.
pub(crate) struct Records {
    accounts: Vec<UsageAccount>,
    conversations: Vec<UsageConversation>,
    rows: Vec<Row>,
    limits: Vec<UsageLimits>,
    /// Its folders lie in this one.
    home: &'static str,
}

fn model(id: &str, speed: Option<(UsageSpeed, f64)>, price: UsagePrice) -> UsageModel {
    UsageModel {
        id: id.into(),
        speed: speed.map(|(speed, _)| speed),
        long: false,
        multiple: speed.map(|(_, multiple)| multiple),
        price,
    }
}

/// A model whose provider asks nothing for writing to its cache, in dollars for a million tokens.
const fn listed(input: f64, cache_read: f64, output: f64) -> UsagePrice {
    UsagePrice::Listed {
        input,
        cache_write: 0.0,
        cache_write_hour: 0.0,
        cache_read,
        output,
    }
}

impl Records {
    pub(crate) const fn in_folder(home: &'static str) -> Self {
        Self {
            accounts: Vec::new(),
            conversations: Vec::new(),
            rows: Vec::new(),
            limits: Vec::new(),
            home,
        }
    }

    /// The place of the account that `agent` has in the folder `name`.
    fn account(&mut self, agent: &str, name: &str) -> usize {
        let mut known = self.accounts.iter();
        let known = known.position(|account| account.agent == agent && account.name == name);
        known.unwrap_or_else(|| {
            self.accounts.push(UsageAccount {
                agent: agent.into(),
                id: None,
                name: name.into(),
            });
            self.accounts.len() - 1
        })
    }

    /// A conversation of `agent` in the folder `project`; `worktree` where it was in one.
    pub(crate) fn conversation(
        &mut self,
        agent: &str,
        project: usize,
        worktree: Option<&str>,
        id: &str,
    ) -> usize {
        let account = self.account(agent, &format!(".{agent}"));
        self.conversations.push(UsageConversation {
            agent: agent.into(),
            account: Some(account),
            project: Some(project),
            worktree: worktree.map(str::to_owned),
            id: Some(id.into()),
        });
        self.conversations.len() - 1
    }

    /// What `conversation` used in the hour that begins `hour` hours after the first of the day the
    /// tests are in, itself or, as `subagent`, those it started.
    pub(crate) fn row(
        &mut self,
        hour: i64,
        (conversation, model): (usize, usize),
        subagent: bool,
        used: Used,
    ) {
        self.rows.push(Row {
            minute: TODAY + hour * MINUTES_AN_HOUR,
            conversation,
            model,
            subagent,
            used,
        });
    }

    pub(crate) fn report(mut self) -> UsageReport {
        self.rows.sort_by_key(|row| row.minute);
        let mut rows = UsageRows::default();
        for Row {
            minute,
            conversation,
            model,
            subagent,
            used,
        } in self.rows
        {
            rows.minute.push(u32::try_from(minute).unwrap());
            rows.conversation.push(conversation);
            rows.model.push(model);
            rows.subagent.push(u8::from(subagent));
            rows.answers.push(1);
            for (column, thousands) in [
                (&mut rows.input, used.input),
                (&mut rows.cache_write, used.written),
                (&mut rows.cache_write_hour, used.written_for_an_hour),
                (&mut rows.cache_read, used.read),
                (&mut rows.output, used.output),
                (&mut rows.reasoning, used.thinking),
            ] {
                column.push(thousands * 1_000);
            }
            rows.cost.push(used.cents * 10_000);
        }
        let project = |name: &str| UsageProject {
            name: name.into(),
            path: format!("{}/{name}", self.home),
        };
        let report = UsageReport {
            version: format!("{} {}", self.home.len(), rows.len()),
            progress: None,
            unread: 0,
            missing: Vec::new(),
            priced: "2026-12-18".into(),
            models: vec![
                model(
                    "claude-opus-5-6",
                    None,
                    UsagePrice::Listed {
                        input: 5.0,
                        cache_write: 6.25,
                        cache_write_hour: 10.0,
                        cache_read: 0.5,
                        output: 25.0,
                    },
                ),
                model("gpt-5.6-codex", None, listed(1.25, 0.125, 10.0)),
                model(
                    "gpt-5.6-codex",
                    Some((UsageSpeed::Fast, 2.0)),
                    listed(2.5, 0.25, 20.0),
                ),
                model("gemini-3.5-pro", None, listed(2.0, 0.2, 12.0)),
                model("mimo-x2", None, UsagePrice::Unknown {}),
            ],
            projects: ["orchbee", "billing-api"].map(project).to_vec(),
            accounts: self.accounts,
            conversations: self.conversations,
            fine_from: u32::try_from(TODAY - 2 * 24 * MINUTES_AN_HOUR).unwrap(),
            rows,
            limits: self.limits,
        };
        assert!(report.valid());
        report
    }
}

/// The title of the conversation `id` of [`six_weeks`]; one has none.
pub(crate) fn title_of(id: &str) -> Option<String> {
    let title = match id.split_once(' ')?.0 {
        "c1" => "Count what each worktree used",
        "c2" => "Fix the login redirect after a session expires",
        "c3" => "导出发票时按月份分页",
        "c4" => "Upgrade the payment SDK",
        "c5" => "Why does the export take four minutes?",
        "c7" => "Draw the days as bars",
        "c8" => "把额度提醒放到状态栏",
        "c9" => "Compare two price lists",
        _ => return None,
    };
    Some(title.to_owned())
}

/// Six weeks of four Agents in two folders of `home`, one of which has worktrees: most days have
/// several of them at work, some days none. One of them has two accounts.
pub(crate) fn six_weeks(home: &'static str) -> UsageReport {
    let mut records = Records::in_folder(home);
    let mut worked = Vec::new();
    let usage = Some("feat-usage");
    let status = Some("fix-status");
    for (id, agent, account, model, project, worktree, days) in [
        ("c1", "claude-code", ".claude", OPUS, ORCHBEE, usage, 0..9),
        ("c2", "claude-code", ".claude-1", OPUS, BILLING, None, 2..16),
        ("c3", "codex", ".codex", CODEX, BILLING, None, 0..21),
        ("c4", "codex", ".codex", CODEX_FAST, BILLING, None, 12..20),
        ("c5", "claude-code", ".claude", OPUS, ORCHBEE, None, 18..34),
        (
            "c6",
            "opencode",
            ".opencode",
            UNPRICED,
            ORCHBEE,
            None,
            5..12,
        ),
        ("c7", "codex", ".codex", CODEX, ORCHBEE, usage, 1..6),
        (
            "c8",
            "antigravity",
            ".gemini",
            GEMINI,
            ORCHBEE,
            status,
            3..30,
        ),
        (
            "c9",
            "claude-code",
            ".claude-1",
            OPUS,
            BILLING,
            None,
            27..42,
        ),
    ] {
        let id = format!("{id} {home}");
        let account = records.account(agent, account);
        let conversation = records.conversation(agent, project, worktree, &id);
        records.conversations[conversation].account = Some(account);
        worked.push((conversation, model, days));
    }
    for (place, (conversation, model, days)) in (1..).zip(worked) {
        for day in days {
            let start = -day * 24;
            let spread = day * 7 + place * 3;
            if Date::of(TODAY + start * MINUTES_AN_HOUR).weekday == 6 || spread % 5 == 0 {
                continue;
            }
            let amount = u64::try_from(spread % 9 + 2).unwrap();
            let used = Used {
                input: 12 * amount,
                written: 30 * amount,
                written_for_an_hour: 0,
                read: 700 * amount,
                output: 9 * amount,
                thinking: 3 * amount,
                cents: 0,
            };
            let hour = start + 8 + spread % 6;
            records.row(hour, (conversation, model), false, used);
            records.row(hour - 2, (conversation, model), spread % 2 == 0, used);
        }
    }
    let window = |hours: u32, used: Option<u32>, resets_in: u64| UsageWindow {
        minutes: Some(hours * 60),
        models: None,
        used,
        resets_at: Some(NOW_MILLISECONDS + resets_in * HOUR),
        reached: Vec::new(),
    };
    let limits = |account: usize, plan: Option<&str>, windows| UsageLimits {
        account,
        plan: plan.map(str::to_owned),
        at: NOW_MILLISECONDS - HOUR / 4,
        windows,
    };
    // One Agent says of a week only that it is used up, and did so of an earlier one.
    let resets_at = NOW_MILLISECONDS + 98 * HOUR - 3 * 7 * 24 * HOUR;
    let used_up = UsageWindow {
        reached: vec![UsageReached {
            at: resets_at - 60 * HOUR,
            resets_at,
        }],
        ..window(7 * 24, None, 98)
    };
    let [codex, claude, other] = [
        ("codex", ".codex"),
        ("claude-code", ".claude"),
        ("claude-code", ".claude-1"),
    ]
    .map(|(agent, name)| records.account(agent, name));
    records.limits = vec![
        limits(
            codex,
            Some("pro"),
            vec![window(5, Some(4_120), 2), window(7 * 24, Some(10_000), 50)],
        ),
        limits(claude, None, vec![used_up]),
        limits(other, None, vec![window(7 * 24, None, 60)]),
    ];
    records.report()
}

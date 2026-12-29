//! The reports of several machines as one table, in the order of time: a row for each conversation,
//! model and writer in it, with the members of every dimension the page lists.

use std::collections::{HashMap, HashSet};
use std::ops::{Index, IndexMut};
use std::sync::Arc;

use orchbee_files_protocol::{UsageAccount, UsageModel, UsagePrice, UsageReport, UsageSpeed};
use orchbee_workbench_protocol::WorkbenchPlacement;

use super::copies::Copies;
use super::model_name::model_name;
use super::periods::{LocalTime, Span, minute_on_clock};

/// What the page is split and narrowed by.
#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq)]
pub enum Dimension {
    Agent,
    Model,
    Project,
    Worktree,
    Conversation,
    Machine,
    Account,
    Writer,
    Speed,
}

impl Dimension {
    pub(crate) const ALL: [Self; 9] = [
        Self::Agent,
        Self::Model,
        Self::Project,
        Self::Worktree,
        Self::Conversation,
        Self::Machine,
        Self::Account,
        Self::Writer,
        Self::Speed,
    ];

    /// Whether a conversation belongs to one of its members only, so that theirs add up.
    pub(super) const fn owns_conversations(self) -> bool {
        !matches!(self, Self::Model | Self::Writer | Self::Speed)
    }
}

/// A value for each dimension.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub(crate) struct ByDimension<T>([T; Dimension::ALL.len()]);

impl<T> ByDimension<T> {
    pub(super) fn from_fn(value: impl FnMut(Dimension) -> T) -> Self {
        Self(Dimension::ALL.map(value))
    }
}

impl<T> Index<Dimension> for ByDimension<T> {
    type Output = T;

    fn index(&self, dimension: Dimension) -> &T {
        &self.0[dimension as usize]
    }
}

impl<T> IndexMut<Dimension> for ByDimension<T> {
    fn index_mut(&mut self, dimension: Dimension) -> &mut T {
        &mut self.0[dimension as usize]
    }
}

/// The kinds of tokens, which do not overlap and differ in price, and what is not charged by kind,
/// such as a web search.
#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq)]
pub(crate) enum Kind {
    CacheRead,
    CacheWrite,
    Input,
    Output,
    Other,
}

impl Kind {
    /// What money goes to.
    pub(crate) const COST: [Self; 5] = [
        Self::CacheRead,
        Self::CacheWrite,
        Self::Input,
        Self::Output,
        Self::Other,
    ];
    pub(crate) const TOKENS: [Self; 4] =
        [Self::CacheRead, Self::CacheWrite, Self::Input, Self::Output];
}

/// One of the Agents, models, projects and so on that the rows name.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub(crate) struct Member {
    /// Names it in every report, so that a choice outlives the report it was made in.
    pub(crate) key: String,
    /// What the records call it; empty for what they do not name.
    pub(crate) name: String,
    /// The Agent an account or a conversation belongs to.
    pub(crate) agent: Option<String>,
    /// Where a project lies, which tells it from another of the same name.
    pub(crate) path: Option<String>,
    /// The machine itself, or the one that keeps a conversation.
    pub(crate) machine: Option<WorkbenchPlacement>,
    /// The machines that an account is used on.
    pub(crate) machines: Vec<WorkbenchPlacement>,
    /// The project a conversation or a worktree belongs to, and the worktree a conversation does.
    pub(crate) project: Option<String>,
    pub(crate) worktree: Option<String>,
}

/// One machine's report.
#[derive(Clone, Debug)]
pub struct Source {
    pub(crate) machine: WorkbenchPlacement,
    pub(crate) report: Arc<UsageReport>,
}

#[derive(Clone, Debug)]
pub(super) struct Row {
    /// When it begins, on the person's clock.
    pub(super) minute: i64,
    /// The place of its member in each dimension's list.
    pub(super) member: ByDimension<usize>,
    pub(super) requests: f64,
    /// By the place of the kind in [`Kind::COST`].
    pub(super) tokens: [f64; 5],
    /// The part of the output that the model wrote for itself.
    pub(super) thinking: f64,
    /// US dollars at list price, as `tokens`.
    pub(super) cost: [f64; 5],
    /// The part of the cost that a faster service took beyond the usual one.
    pub(super) extra: f64,
    /// What the tokens from the cache would have cost more as input.
    pub(super) saved: f64,
    /// Its model has no known price.
    pub(super) unpriced: bool,
}

/// An Agent whose use on a machine is not all there, both by their places.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct Missing {
    pub(crate) agent: usize,
    pub(super) machine: usize,
    /// Some of what it used before this minute may be missing.
    pub(crate) before: i64,
}

#[derive(Debug, Default)]
pub(crate) struct Table {
    /// In the order of time.
    rows: Vec<Row>,
    pub(crate) members: ByDimension<Vec<Member>>,
    /// The first minute whose rows are of five minutes; those before it are of whole hours.
    pub(super) fine_from: i64,
    pub(super) missing: Vec<Missing>,
}

const MILLION: f64 = 1_000_000.0;

/// The members of one dimension as rows name them, each once.
#[derive(Default)]
struct MemberList {
    places: HashMap<String, usize>,
    members: Vec<Member>,
}

impl MemberList {
    /// The place of `member`, which joins the list unless one of its key is there.
    fn place(&mut self, member: Member) -> usize {
        if let Some(place) = self.places.get(&member.key) {
            return *place;
        }
        let place = self.members.len();
        self.places.insert(member.key.clone(), place);
        self.members.push(member);
        place
    }
}

/// A member known by nothing but its key.
fn keyed(key: impl Into<String>) -> Member {
    Member {
        key: key.into(),
        ..Member::default()
    }
}

/// A member whose name tells it from every other.
fn named(name: impl Into<String>) -> Member {
    let name = name.into();
    Member {
        key: name.clone(),
        name,
        ..Member::default()
    }
}

/// The parts of `path`, whichever system it is of.
pub(crate) fn folders(path: &str) -> Vec<&str> {
    path.split(['/', '\\'])
        .filter(|part| !part.is_empty())
        .collect()
}

/// What names a folder on every machine: its own name and its parent's. The same repository mostly
/// lies at the same place in the home folder of each machine, whatever that folder is called.
fn folder_end(path: &str) -> String {
    let folders = folders(path);
    folders[folders.len().saturating_sub(2)..]
        .join("/")
        .to_lowercase()
}

pub(crate) fn placement_key(machine: &WorkbenchPlacement) -> &str {
    machine
        .machine()
        .map_or("local", |machine| machine.as_str())
}

/// What names `account` on every machine where that is known, and otherwise a folder of an Agent on
/// one `machine`: another may hold another account in a folder of the same name.
pub(super) fn account_key(machine: &WorkbenchPlacement, account: &UsageAccount) -> String {
    let UsageAccount { agent, id, name } = account;
    match id {
        Some(id) => format!("{agent} {id}"),
        None => format!("{} {agent} {name}", placement_key(machine)),
    }
}

/// An account as all machines know it.
pub(super) struct KnownAccount {
    /// What the first of `machines` calls it.
    pub(super) name: String,
    /// The machines it is used on, in the order of the reports.
    pub(super) machines: Vec<WorkbenchPlacement>,
}

/// The accounts of all `sources` by their keys.
pub(super) fn known_accounts(sources: &[Source]) -> HashMap<String, KnownAccount> {
    let mut accounts: HashMap<String, KnownAccount> = HashMap::new();
    for Source { machine, report } in sources {
        for account in &report.accounts {
            let known = accounts
                .entry(account_key(machine, account))
                .or_insert_with(|| KnownAccount {
                    name: account.name.clone(),
                    machines: Vec::new(),
                });
            known.machines.push(machine.clone());
        }
    }
    accounts
}

const fn speed_key(speed: Option<UsageSpeed>) -> &'static str {
    match speed {
        None => "standard",
        Some(UsageSpeed::Fast) => "fast",
        Some(UsageSpeed::Ultrafast) => "ultrafast",
        Some(UsageSpeed::Flex) => "flex",
    }
}

impl Table {
    /// One table of the reports of several machines, whose times are all on the clock `local`. An
    /// answer that several of them hold counts once.
    pub(crate) fn of(sources: &[Source], local: &LocalTime) -> Self {
        let reports: Vec<&UsageReport> = sources.iter().map(|source| &*source.report).collect();
        let copies = Copies::among(&reports);
        let mut lists = ByDimension::<MemberList>::default();
        let mut rows = Vec::with_capacity(
            sources
                .iter()
                .map(|source| source.report.rows.len())
                .sum::<usize>(),
        );
        let mut missing = Vec::new();
        let mut fine_from = 0;
        let writers = ["main", "sub-agents"].map(|key| lists[Dimension::Writer].place(keyed(key)));
        let accounts = known_accounts(sources);
        for (at, source) in sources.iter().enumerate() {
            let machine = lists[Dimension::Machine].place(Member {
                machine: Some(source.machine.clone()),
                ..keyed(placement_key(&source.machine))
            });
            let conversations = conversation_places(source, machine, &accounts, &mut lists);
            let models: Vec<(usize, usize)> = source
                .report
                .models
                .iter()
                .map(|model| {
                    (
                        lists[Dimension::Model].place(named(model_name(&model.id))),
                        lists[Dimension::Speed].place(keyed(speed_key(model.speed))),
                    )
                })
                .collect();
            fine_from = fine_from.max(i64::from(source.report.fine_from));
            for reported in &source.report.missing {
                missing.push(Missing {
                    agent: lists[Dimension::Agent].place(named(&reported.agent)),
                    machine,
                    before: minute_on_clock(local, reported.before),
                });
            }
            let columns = &source.report.rows;
            for (index, minute) in columns.minute.iter().enumerate() {
                let minute = i64::from(*minute);
                let conversation = columns.conversation[index];
                if copies.count_elsewhere(at, &source.report.conversations[conversation], minute) {
                    continue;
                }
                let model = columns.model[index];
                let mut member = conversations[conversation].clone();
                (member[Dimension::Model], member[Dimension::Speed]) = models[model];
                member[Dimension::Writer] = writers[usize::from(columns.subagent[index] == 1)];
                let input = columns.input[index] as f64;
                let cache_write = columns.cache_write[index] as f64;
                let cache_write_hour = columns.cache_write_hour[index] as f64;
                let cache_read = columns.cache_read[index] as f64;
                let output = columns.output[index] as f64;
                let UsageModel {
                    price, multiple, ..
                } = &source.report.models[model];
                let mut cost = [0.0; 5];
                let (mut extra, mut saved) = (0.0, 0.0);
                if let UsagePrice::Listed {
                    input: input_price,
                    cache_write: write_price,
                    cache_write_hour: write_hour_price,
                    cache_read: read_price,
                    output: output_price,
                } = price
                {
                    let written = cache_write * write_price + cache_write_hour * write_hour_price;
                    cost[Kind::CacheRead as usize] = (cache_read * read_price) / MILLION;
                    cost[Kind::CacheWrite as usize] = written / MILLION;
                    cost[Kind::Input as usize] = (input * input_price) / MILLION;
                    cost[Kind::Output as usize] = (output * output_price) / MILLION;
                    saved = (cache_read * input_price) / MILLION - cost[Kind::CacheRead as usize];
                    extra = cost.iter().sum::<f64>() * (1.0 - 1.0 / multiple.unwrap_or(1.0));
                }
                cost[Kind::Other as usize] = columns.cost[index] as f64 / MILLION;
                rows.push(Row {
                    minute,
                    member,
                    requests: columns.answers[index] as f64,
                    tokens: [
                        cache_read,
                        cache_write + cache_write_hour,
                        input,
                        output,
                        0.0,
                    ],
                    thinking: columns.reasoning[index] as f64,
                    cost,
                    extra,
                    saved,
                    unpriced: matches!(price, UsagePrice::Unknown {}),
                });
            }
        }
        // Each machine has its own in order already.
        rows.sort_by_key(|row: &Row| row.minute);
        let mut members = lists.0.into_iter().map(|list| list.members);
        Self {
            rows,
            members: ByDimension::from_fn(|_| members.next().unwrap_or_default()),
            fine_from,
            missing,
        }
    }

    /// The first minute that has a row, or `now` without one before it.
    pub(super) fn first(&self, now: i64) -> i64 {
        self.rows.first().map_or(now, |row| row.minute.min(now))
    }

    /// The rows that begin in `span`.
    pub(super) fn rows_in(&self, span: Span) -> &[Row] {
        let place = |minute: i64| self.rows.partition_point(|row| row.minute < minute);
        let from = place(span.from);
        &self.rows[from..place(span.to).max(from)]
    }

    /// The tokens that each member of `dimension` used in `span`, by its place.
    pub(super) fn tokens_by(&self, dimension: Dimension, span: Span) -> Vec<f64> {
        let mut amounts = vec![0.0; self.members[dimension].len()];
        for row in self.rows_in(span) {
            amounts[row.member[dimension]] += row.tokens.iter().sum::<f64>();
        }
        amounts
    }

    pub(crate) const fn is_empty(&self) -> bool {
        self.rows.is_empty()
    }

    pub(crate) fn place(&self, dimension: Dimension, key: &str) -> Option<usize> {
        self.members[dimension]
            .iter()
            .position(|member| member.key == key)
    }

    /// Whether a list of `dimension` says something of the member at `place` that it would not say
    /// of all: that of a single machine, or of an Agent with one account, does not.
    pub(super) fn told_apart(&self, dimension: Dimension, place: usize) -> bool {
        let members = &self.members[dimension];
        match dimension {
            Dimension::Agent | Dimension::Model | Dimension::Project | Dimension::Conversation => {
                true
            }
            Dimension::Machine | Dimension::Worktree | Dimension::Writer | Dimension::Speed => {
                members.len() > 1
            }
            Dimension::Account => members
                .iter()
                .enumerate()
                .any(|(at, other)| at != place && other.agent == members[place].agent),
        }
    }
}

/// The places of what each conversation of `source` belongs to; the model, speed and writer are the
/// row's to say.
fn conversation_places(
    source: &Source,
    machine: usize,
    known: &HashMap<String, KnownAccount>,
    lists: &mut ByDimension<MemberList>,
) -> Vec<ByDimension<usize>> {
    let report = &source.report;
    let mut taken = HashSet::new();
    let projects: Vec<Member> = report
        .projects
        .iter()
        .map(|project| {
            let end = folder_end(&project.path);
            Member {
                // Two folders of one machine are two projects, however they are called.
                key: if taken.insert(end.clone()) {
                    end
                } else {
                    project.path.clone()
                },
                name: project.name.clone(),
                path: Some(project.path.clone()),
                ..Member::default()
            }
        })
        .collect();
    let accounts: Vec<usize> = report
        .accounts
        .iter()
        .map(|account| {
            let key = account_key(&source.machine, account);
            let known = &known[&key];
            lists[Dimension::Account].place(Member {
                name: known.name.clone(),
                agent: Some(account.agent.clone()),
                machines: known.machines.clone(),
                ..keyed(key)
            })
        })
        .collect();
    report
        .conversations
        .iter()
        .map(|conversation| {
            let agent = &conversation.agent;
            let about = conversation
                .project
                .and_then(|project| projects.get(project).cloned())
                .unwrap_or_default();
            let id = conversation.id.as_deref().unwrap_or_default();
            let mut places = ByDimension::default();
            places[Dimension::Account] = match conversation.account {
                Some(account) => accounts[account],
                None => lists[Dimension::Account].place(Member {
                    key: format!("{} {agent}", placement_key(&source.machine)),
                    agent: Some(agent.clone()),
                    machines: vec![source.machine.clone()],
                    ..Member::default()
                }),
            };
            places[Dimension::Agent] = lists[Dimension::Agent].place(named(agent));
            places[Dimension::Conversation] = lists[Dimension::Conversation].place(Member {
                key: format!("{agent} {id}"),
                name: id.to_owned(),
                agent: Some(agent.clone()),
                machine: Some(source.machine.clone()),
                project: Some(about.name.clone()),
                worktree: conversation.worktree.clone(),
                ..Member::default()
            });
            let worktree = conversation.worktree.as_ref().map(|name| Member {
                key: format!("{} {name}", about.key),
                name: name.clone(),
                project: Some(about.name.clone()),
                ..Member::default()
            });
            places[Dimension::Worktree] =
                lists[Dimension::Worktree].place(worktree.unwrap_or_default());
            places[Dimension::Project] = lists[Dimension::Project].place(about);
            places[Dimension::Machine] = machine;
            places
        })
        .collect()
}

//! The lists of who used it and where it went: which there are, and what each row says. The painter
//! writes the names, in the person's language.

use std::collections::HashSet;

use orchbee_workbench_protocol::WorkbenchPlacement;

use super::alike::Alike;
use super::filters::Filters;
use super::series::{Series, Split};
use super::table::{Dimension, Kind, Member, Table};
use super::view::{Metric, Share, Summary, Sums};

/// So many rows of a list stand on the page at first.
const FIRST_ROWS: usize = 6;
/// A longer list is no longer read.
const MOST_ROWS: usize = 100;

/// Names a list.
#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq)]
pub enum ListKey {
    Members(Dimension),
    /// The kinds of tokens, or of what the money went to.
    Kinds,
}

impl ListKey {
    /// In the order of the page.
    const ALL: [Self; 10] = [
        Self::Members(Dimension::Agent),
        Self::Members(Dimension::Machine),
        Self::Members(Dimension::Model),
        Self::Members(Dimension::Project),
        Self::Members(Dimension::Conversation),
        Self::Members(Dimension::Worktree),
        Self::Kinds,
        Self::Members(Dimension::Writer),
        Self::Members(Dimension::Speed),
        Self::Members(Dimension::Account),
    ];

    /// What the curve is divided by to show the colors of this list.
    pub(crate) const fn split(self) -> Split {
        match self {
            Self::Members(dimension) => Split::Members(dimension),
            Self::Kinds => Split::Kinds,
        }
    }

    /// The list of what the curve is divided by.
    pub(crate) const fn of(split: Split) -> Self {
        match split {
            Split::Members(dimension) => Self::Members(dimension),
            Split::Kinds => Self::Kinds,
        }
    }

    /// Whether a single row says something.
    const fn alone(self) -> bool {
        matches!(
            self,
            Self::Kinds
                | Self::Members(
                    Dimension::Agent
                        | Dimension::Machine
                        | Dimension::Model
                        | Dimension::Project
                        | Dimension::Conversation
                )
        )
    }
}

/// What a row is about.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Subject {
    /// A member of the list's dimension, by its place.
    Member(usize),
    Kind(Kind),
    /// The part of the output that the model wrote for itself, below the output.
    Thinking,
    /// What a faster service cost beyond the usual one, below it.
    Speed,
}

/// What stands after a name: where it belongs, or what tells it from another of its name.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum Detail {
    Folder(String),
    Machines(Vec<WorkbenchPlacement>),
}

#[derive(Clone, Debug, PartialEq)]
pub(crate) struct Row {
    pub(crate) subject: Subject,
    /// Nothing where a model has no known price, or a rate would be one of nothing.
    pub(crate) amount: Option<f64>,
    /// Whether it comes to more than that, nobody knows how much.
    pub(crate) at_least: bool,
    pub(crate) detail: Option<Detail>,
    /// The color it has in the curve, where that is divided by this list.
    pub(crate) color: Option<usize>,
    /// Whether the person chose it.
    pub(crate) chosen: bool,
}

#[derive(Clone, Debug, PartialEq)]
pub(crate) struct List {
    pub(crate) key: ListKey,
    /// The most first, and no more of them than a page shows.
    pub(crate) rows: Vec<Row>,
    /// How many there are beyond those.
    pub(crate) more: usize,
    pub(crate) most: f64,
    /// What all of them add up to; nothing where they have parts in common.
    pub(crate) all: Option<f64>,
}

impl List {
    /// The rows that stand on the page: all of an `open` list, or else its first with those that a
    /// person chose.
    pub(crate) fn shown(&self, open: bool) -> impl Iterator<Item = &Row> {
        let folded = self.folds() && !open;
        let rows = self.rows.iter().enumerate();
        rows.filter(move |(at, row)| !folded || *at < FIRST_ROWS || row.chosen)
            .map(|(_, row)| row)
    }

    /// Whether a line after the rows shows all of them, or the first ones again. One more row takes
    /// no more room than the line that would stand for it.
    pub(crate) const fn folds(&self) -> bool {
        self.rows.len() > FIRST_ROWS + 1
    }

    /// Whether the person chose some of its rows.
    pub(crate) fn narrowed(&self) -> bool {
        self.rows.iter().any(|row| row.chosen)
    }
}

/// What the lists are made from.
#[derive(Clone, Copy)]
pub(super) struct Shown<'a> {
    pub(super) table: &'a Table,
    pub(super) summary: &'a Summary,
    pub(super) series: &'a Series,
    pub(super) chosen: &'a Filters,
    pub(super) metric: Metric,
    /// Whether an account is shown alone, whose list would hold nothing else.
    pub(super) of_account: bool,
}

/// Every list that says something of what is shown.
pub(super) fn lists(shown: Shown<'_>) -> Vec<List> {
    ListKey::ALL
        .into_iter()
        .filter(|key| !shown.of_account || *key != ListKey::Members(Dimension::Account))
        .map(|key| match key {
            ListKey::Members(dimension) => shown.members(dimension),
            ListKey::Kinds => shown.kinds(),
        })
        .filter(|list| {
            let least = if list.key.alone() || list.narrowed() {
                1
            } else {
                2
            };
            list.rows.len() >= least
        })
        .collect()
}

impl Shown<'_> {
    fn members(&self, dimension: Dimension) -> List {
        let shares = &self.summary.shares[dimension];
        let amount = |sums: &Sums| sums.of(self.metric).unwrap_or_default();
        let details = Details::of(self.table, dimension, shares);
        let mut rows = Vec::new();
        let mut more = 0;
        for share in shares {
            if !self.table.told_apart(dimension, share.place) {
                continue;
            }
            let row = self.row(dimension, share.place, Some(&share.sums), &details);
            if rows.len() >= MOST_ROWS && !row.chosen {
                more += 1;
                continue;
            }
            rows.push(row);
            if dimension == Dimension::Speed
                && self.metric == Metric::Cost
                && share.sums.extra > 0.0
            {
                rows.push(plain(Subject::Speed, share.sums.extra, None));
            }
        }
        // What the person chose and did not use in this time stays in the list, to be taken back.
        let unused = self.chosen.chosen().iter().filter_map(|(chosen, key)| {
            let place = (*chosen == dimension).then(|| self.table.place(dimension, key))??;
            let used = shares.iter().any(|share| share.place == place);
            (!used).then(|| self.row(dimension, place, None, &details))
        });
        rows.extend(unused);
        List {
            key: ListKey::Members(dimension),
            rows,
            more,
            most: shares
                .iter()
                .map(|share| amount(&share.sums))
                .fold(0.0, f64::max),
            all: match self.metric {
                Metric::CacheRate => None,
                Metric::Conversations if !dimension.owns_conversations() => None,
                _ => Some(shares.iter().map(|share| amount(&share.sums)).sum()),
            },
        }
    }

    /// The row of the member at `place`, which used nothing in this time without `sums`.
    fn row(
        &self,
        dimension: Dimension,
        place: usize,
        sums: Option<&Sums>,
        details: &Details<'_>,
    ) -> Row {
        let member = &self.table.members[dimension][place];
        let at_least = sums.is_some_and(|sums| sums.at_least(self.metric));
        let amount = sums.map_or(Some(0.0), |sums| {
            let amount = sums.of(self.metric)?;
            // Without a price, or without any tokens that say what it was, zero would be a claim.
            let nothing =
                amount == 0.0 && (sums.given == 0.0 || (self.metric == Metric::Cost && at_least));
            (!nothing).then_some(amount)
        });
        Row {
            subject: Subject::Member(place),
            amount,
            at_least,
            detail: details.of_member(member),
            color: self.series.color_in(Split::Members(dimension), place),
            chosen: self.chosen.holds(dimension, &member.key),
        }
    }

    fn kinds(&self) -> List {
        let total = &self.summary.total;
        let (kinds, amounts): (&[Kind], _) = match self.metric {
            Metric::Cost => (&Kind::COST, &total.cost_of),
            _ => (&Kind::TOKENS, &total.tokens_of),
        };
        let mut present: Vec<(Kind, f64)> = kinds
            .iter()
            .map(|kind| (*kind, amounts[*kind as usize]))
            .filter(|(_, amount)| *amount > 0.0)
            .collect();
        present.sort_by(|(_, left), (_, right)| right.total_cmp(left));
        let mut rows = Vec::with_capacity(present.len() + 1);
        for (kind, amount) in &present {
            let color = self.series.color_in(Split::Kinds, *kind as usize);
            rows.push(plain(Subject::Kind(*kind), *amount, color));
            if *kind == Kind::Output && self.metric != Metric::Cost && total.thinking > 0.0 {
                rows.push(plain(Subject::Thinking, total.thinking, None));
            }
        }
        List {
            key: ListKey::Kinds,
            rows,
            more: 0,
            most: present.first().map_or(0.0, |(_, amount)| *amount),
            all: Some(present.iter().map(|(_, amount)| amount).sum()),
        }
    }
}

/// A row that nobody can choose.
const fn plain(subject: Subject, amount: f64, color: Option<usize>) -> Row {
    Row {
        subject,
        amount: Some(amount),
        at_least: false,
        detail: None,
        color,
        chosen: false,
    }
}

/// What tells the members of one list more than their names.
enum Details<'a> {
    /// Where each belongs, since that is not the same in every row.
    Places(Dimension),
    /// Where those lie that share their name with another.
    Alike(Alike<'a>),
}

/// Where a member belongs: an account to a machine, a conversation or a worktree to a folder.
fn place_of(dimension: Dimension, member: &Member) -> Option<Detail> {
    if dimension == Dimension::Account {
        return Some(Detail::Machines(member.machines.clone()));
    }
    let folder = member.worktree.as_ref().or(member.project.as_ref())?;
    (!folder.is_empty()).then(|| Detail::Folder(folder.clone()))
}

impl<'a> Details<'a> {
    fn of(table: &'a Table, dimension: Dimension, shares: &[Share]) -> Self {
        let members = &table.members[dimension];
        let in_sight = || shares.iter().map(|share| &members[share.place]);
        let key = |member| match place_of(dimension, member) {
            Some(Detail::Folder(folder)) => folder,
            Some(Detail::Machines(machines)) => {
                let keys: Vec<&str> = machines.iter().map(super::table::placement_key).collect();
                keys.join(" ")
            }
            None => String::new(),
        };
        if in_sight().map(key).collect::<HashSet<String>>().len() > 1 {
            Self::Places(dimension)
        } else {
            Self::Alike(Alike::of(in_sight()))
        }
    }

    fn of_member(&self, member: &Member) -> Option<Detail> {
        match self {
            Self::Places(dimension) => place_of(*dimension, member),
            Self::Alike(alike) => alike.place(member).map(Detail::Folder),
        }
    }
}

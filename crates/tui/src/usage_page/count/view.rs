//! What the rows of a time add up to, and what each member of every dimension had of it.

use std::cmp::Ordering;

use super::filters::{Gate, Passage};
use super::periods::{MINUTES_A_DAY, Span};
use super::table::{ByDimension, Dimension, Kind, Missing, Row, Table};

/// The numbers people look for.
#[derive(Clone, Copy, Debug, Default, Eq, Hash, PartialEq)]
pub(crate) enum Metric {
    #[default]
    Tokens,
    /// The share of what the models read that came from a cache.
    CacheRate,
    Requests,
    Conversations,
    /// At list price.
    Cost,
}

impl Metric {
    /// In the order of the page.
    pub(crate) const ALL: [Self; 5] = [
        Self::Tokens,
        Self::CacheRate,
        Self::Requests,
        Self::Conversations,
        Self::Cost,
    ];

    /// What puts lists in order. A rate says nothing of how much was used, and that is what an order
    /// is for.
    const fn order(self) -> Self {
        match self {
            Self::CacheRate => Self::Tokens,
            other => other,
        }
    }
}

/// What rows add up to.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub(crate) struct Sums {
    pub(crate) tokens: f64,
    /// The tokens that models read: all but those they wrote.
    pub(crate) given: f64,
    /// Those of them that came from a cache.
    pub(crate) cached: f64,
    pub(crate) requests: f64,
    /// US dollars at list price.
    pub(crate) cost: f64,
    /// The part of the cost that faster services took beyond the usual one.
    pub(crate) extra: f64,
    /// Tokens of models without a known price, which `cost` leaves out.
    pub(crate) unpriced: f64,
    pub(crate) conversations: u32,
    /// Whether some of the conversations are several, too old to be told apart.
    pub(crate) folded: bool,
}

impl Sums {
    /// Adds what `row` says, but for its conversation.
    pub(super) fn add(&mut self, row: &Row) {
        let given = row.tokens[Kind::CacheRead as usize]
            + row.tokens[Kind::CacheWrite as usize]
            + row.tokens[Kind::Input as usize];
        let tokens = given + row.tokens[Kind::Output as usize];
        self.tokens += tokens;
        self.given += given;
        self.cached += row.tokens[Kind::CacheRead as usize];
        self.requests += row.requests;
        self.cost += row.cost.iter().sum::<f64>();
        self.extra += row.extra;
        if row.unpriced {
            self.unpriced += tokens;
        }
    }

    /// Counts a conversation, which is several where the machine `folded` them.
    pub(super) const fn meet(&mut self, folded: bool) {
        self.conversations += 1;
        self.folded |= folded;
    }

    /// What `metric` comes to; `None` for the rate of nothing.
    pub(crate) fn of(&self, metric: Metric) -> Option<f64> {
        Some(match metric {
            Metric::Tokens => self.tokens,
            Metric::CacheRate if self.given == 0.0 => return None,
            Metric::CacheRate => self.cached / self.given,
            Metric::Requests => self.requests,
            Metric::Conversations => f64::from(self.conversations),
            Metric::Cost => self.cost,
        })
    }

    /// Whether `metric` comes to more than [`Self::of`] says, nobody knows how much.
    pub(crate) fn at_least(&self, metric: Metric) -> bool {
        match metric {
            Metric::Cost => self.unpriced > 0.0,
            Metric::Conversations => self.folded,
            Metric::Tokens | Metric::CacheRate | Metric::Requests => false,
        }
    }
}

/// All that is shown together.
#[derive(Clone, Debug, Default, PartialEq)]
pub(crate) struct Total {
    pub(crate) sums: Sums,
    /// By the place of the kind in [`Kind::COST`].
    pub(crate) tokens_of: [f64; 5],
    pub(crate) cost_of: [f64; 5],
    /// The part of the output that models wrote for themselves.
    pub(crate) thinking: f64,
    /// What the tokens from the cache would have cost more as input, in US dollars.
    pub(crate) saved: f64,
}

/// What one member of a dimension had of it.
#[derive(Clone, Debug, PartialEq)]
pub(crate) struct Share {
    /// Its place among the members of its dimension.
    pub(crate) place: usize,
    pub(crate) sums: Sums,
}

#[derive(Debug, Default)]
pub(crate) struct Summary {
    pub(crate) total: Total,
    /// The members of each dimension that have any, the most first. Each list says what the other
    /// dimensions leave of it, so that a person can choose more of its members.
    pub(crate) shares: ByDimension<Vec<Share>>,
}

/// Which conversations were met already, for each of several places.
struct Met {
    conversations: usize,
    seen: Vec<u64>,
}

impl Met {
    fn new(places: usize, conversations: usize) -> Self {
        Self {
            conversations,
            seen: vec![0; (places * conversations).div_ceil(64)],
        }
    }

    /// Whether `conversation` is met at `place` for the first time.
    fn first(&mut self, place: usize, conversation: usize) -> bool {
        let at = place * self.conversations + conversation;
        let (word, bit) = (at / 64, 1 << (at % 64));
        let first = self.seen[word] & bit == 0;
        self.seen[word] |= bit;
        first
    }
}

/// The members of one dimension with what each adds up to so far.
struct Shares {
    dimension: Dimension,
    sums: Vec<Option<Sums>>,
    /// Nothing for the conversations: each is a member of its own and meets no other.
    met: Option<Met>,
}

impl Shares {
    fn new(table: &Table, dimension: Dimension) -> Self {
        let members = table.members[dimension].len();
        let conversations = table.members[Dimension::Conversation].len();
        Self {
            dimension,
            sums: vec![None; members],
            met: (dimension != Dimension::Conversation).then(|| Met::new(members, conversations)),
        }
    }

    fn add(&mut self, row: &Row, folded: bool) {
        let place = row.member[self.dimension];
        let first = match &mut self.met {
            Some(met) => met.first(place, row.member[Dimension::Conversation]),
            None => self.sums[place].is_none(),
        };
        let sums = self.sums[place].get_or_insert_default();
        sums.add(row);
        if first {
            sums.meet(folded);
        }
    }

    fn list(self, metric: Metric) -> Vec<Share> {
        let shares = self.sums.into_iter().enumerate();
        let mut shares: Vec<Share> = shares
            .filter_map(|(place, sums)| Some(Share { place, sums: sums? }))
            .collect();
        shares.sort_by(|left, right| larger(&left.sums, &right.sums, metric));
        shares
    }
}

/// Orders two members by what they come to in `metric`, the larger first.
fn larger(left: &Sums, right: &Sums, metric: Metric) -> Ordering {
    let by = metric.order();
    let amount = |sums: &Sums| sums.of(by).unwrap_or_default();
    amount(right)
        .total_cmp(&amount(left))
        .then(right.tokens.total_cmp(&left.tokens))
}

impl Table {
    /// Whether the conversation at `place` is several that a report added up.
    pub(super) fn folded(&self, place: usize) -> bool {
        self.members[Dimension::Conversation][place].name.is_empty()
    }

    /// Adds up what `gate` lets through of `span`, along every dimension, in one pass.
    pub(super) fn summary(&self, span: Span, gate: &Gate, metric: Metric) -> Summary {
        let mut total = Total::default();
        let mut met = Met::new(1, self.members[Dimension::Conversation].len());
        let mut lists = Dimension::ALL.map(|dimension| Shares::new(self, dimension));
        for row in self.rows_in(span) {
            let conversation = row.member[Dimension::Conversation];
            let folded = self.folded(conversation);
            match gate.passage(row) {
                Passage::Nowhere => {}
                Passage::ListOf(dimension) => lists[dimension as usize].add(row, folded),
                Passage::Everywhere => {
                    for list in &mut lists {
                        list.add(row, folded);
                    }
                    total.sums.add(row);
                    if met.first(0, conversation) {
                        total.sums.meet(folded);
                    }
                    total.thinking += row.thinking;
                    total.saved += row.saved;
                    for kind in 0..Kind::COST.len() {
                        total.tokens_of[kind] += row.tokens[kind];
                        total.cost_of[kind] += row.cost[kind];
                    }
                }
            }
        }
        let mut lists = lists.into_iter().map(|list| list.list(metric));
        Summary {
            total,
            shares: ByDimension::from_fn(|_| lists.next().unwrap_or_default()),
        }
    }

    /// What `gate` lets through of `span` adds up to.
    pub(super) fn sums(&self, span: Span, gate: &Gate) -> Sums {
        let mut sums = Sums::default();
        let mut met = Met::new(1, self.members[Dimension::Conversation].len());
        for row in self.rows_in(span).iter().filter(|row| gate.lets(row)) {
            let conversation = row.member[Dimension::Conversation];
            sums.add(row);
            if met.first(0, conversation) {
                sums.meet(self.folded(conversation));
            }
        }
        sums
    }

    /// Whether the records of what `gate` lets through reach back to `from`: the first of all lies
    /// no later than the day after, and no Agent had deleted any since. Without them, what came
    /// after would look like a rise.
    pub(super) fn reaches_back(&self, from: i64, gate: &Gate) -> bool {
        self.first(i64::MAX) < from + MINUTES_A_DAY
            && self
                .missing_from(gate)
                .all(|missing| missing.before <= from)
    }

    /// What is not all there of what `gate` lets through.
    pub(super) fn missing_from(&self, gate: &Gate) -> impl Iterator<Item = Missing> {
        self.missing.iter().copied().filter(|missing| {
            gate.lets_member(Dimension::Agent, missing.agent)
                && gate.lets_member(Dimension::Machine, missing.machine)
        })
    }
}

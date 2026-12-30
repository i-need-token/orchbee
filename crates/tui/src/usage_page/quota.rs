//! The accounts of the quota list: which of them stand on the page, and in which order the head that
//! a person pressed puts them.

// module-layer: values

use std::cmp::Ordering;

use super::count::{Account, Counted, Dimension, Length};
use crate::agent_provider::product_name;
use crate::machine_settings::natural_order;

/// So many accounts stand on the page at first.
const FIRST_ACCOUNTS: usize = 8;
/// The Agents that show their limits in the terminal and keep no record of them.
const UNRECORDED: [&str; 2] = ["claude-code", "antigravity"];

/// A column of the list.
#[derive(Clone, Copy, Debug, Default, Eq, Hash, PartialEq)]
pub enum Column {
    Account,
    Short,
    ShortEnd,
    /// The allowances closest to their end are what people look for.
    #[default]
    Long,
    LongEnd,
    Tokens,
    Told,
}

impl Column {
    const ALL: [Self; 7] = [
        Self::Account,
        Self::Short,
        Self::ShortEnd,
        Self::Long,
        Self::LongEnd,
        Self::Tokens,
        Self::Told,
    ];
}

/// What the list is ordered by.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub(crate) struct Order {
    pub(crate) by: Column,
    /// Whether what a person mostly looks for in the column comes last.
    pub(crate) turned: bool,
}

impl Order {
    /// The order after a press on the head of `column`.
    pub(super) fn pressed(self, column: Column) -> Self {
        Self {
            by: column,
            turned: self.by == column && !self.turned,
        }
    }

    /// The order by the next column that `counted` has.
    pub(super) fn next(self, counted: &Counted) -> Self {
        let columns = columns(counted);
        let at = columns.iter().position(|column| *column == self.by);
        let next = at.map_or(0, |at| (at + 1) % columns.len());
        Self {
            by: columns[next],
            turned: false,
        }
    }

    /// Whether the values of the column grow from the top down. First comes the nearest time, the
    /// first name or the largest amount.
    pub(crate) const fn rises(self) -> bool {
        matches!(
            self.by,
            Column::Account | Column::ShortEnd | Column::LongEnd
        ) != self.turned
    }

    /// How `left` and `right` stand. Those of which nobody knows it come last either way.
    fn compare(self, left: &Account, right: &Account) -> Ordering {
        let names = || {
            natural_order(product_name(&left.agent), product_name(&right.agent))
                .then_with(|| natural_order(&left.name, &right.name))
        };
        let way = |order: Ordering| if self.turned { order.reverse() } else { order };
        if self.by == Column::Account {
            return way(names());
        }
        let order = match (self.weight(left), self.weight(right)) {
            (Some(left), Some(right)) => way(right.total_cmp(&left)),
            (left, right) => right.is_some().cmp(&left.is_some()),
        };
        order.then_with(names)
    }

    /// What puts `account` before others, where it is more.
    fn weight(self, account: &Account) -> Option<f64> {
        let used = |length: Length| account.window(length)?.used;
        // The nearest end is the largest.
        let end = |length: Length| Some(-(account.window(length)?.span?.to as f64));
        match self.by {
            Column::Account => None,
            Column::Short => used(Length::Short),
            Column::ShortEnd => end(Length::Short),
            Column::Long => used(Length::Long),
            Column::LongEnd => end(Length::Long),
            Column::Tokens => account.tokens,
            Column::Told => account.told.map(|told| told as f64),
        }
    }
}

/// Whether an account has an allowance of a day at most.
pub(crate) fn has_short(counted: &Counted) -> bool {
    counted
        .accounts
        .iter()
        .any(|account| account.short.is_some())
}

/// The columns that the list of `counted` has.
fn columns(counted: &Counted) -> Vec<Column> {
    let short = has_short(counted);
    let columns = Column::ALL.into_iter();
    columns
        .filter(|column| short || !matches!(column, Column::Short | Column::ShortEnd))
        .collect()
}

/// Whether a line after the accounts shows all of them, or the first ones again.
pub(crate) const fn folds(counted: &Counted) -> bool {
    counted.accounts.len() > FIRST_ACCOUNTS + 1
}

/// The places of the accounts that stand on the page: all of an `open` list, or else its first with
/// the one that is shown alone.
pub(crate) fn shown(counted: &Counted, order: Order, open: bool) -> Vec<usize> {
    let accounts = &counted.accounts;
    let mut places: Vec<usize> = (0..accounts.len()).collect();
    places.sort_by(|left, right| order.compare(&accounts[*left], &accounts[*right]));
    if folds(counted) && !open {
        let rest = places.split_off(FIRST_ACCOUNTS);
        places.extend(
            rest.into_iter()
                .filter(|place| counted.account == Some(*place)),
        );
    }
    places
}

/// The Agents that were used and whose allowance no record tells, where allowances show at all.
pub(crate) fn unrecorded(counted: &Counted) -> impl Iterator<Item = &'static str> {
    UNRECORDED.into_iter().filter(|agent| {
        counted.question.limits
            && counted.table.place(Dimension::Agent, agent).is_some()
            && counted.accounts.iter().all(|known| known.agent != *agent)
    })
}

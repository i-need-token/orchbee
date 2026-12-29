//! What a person counts alone. Several members of one dimension add up, and every dimension they
//! chose from narrows the others.

use super::table::{Dimension, Row, Table};

/// The members a person chose, in the order they did. A dimension of which none is chosen counts all
/// of its members.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub(crate) struct Filters(Vec<(Dimension, String)>);

impl Filters {
    pub(crate) fn chosen(&self) -> &[(Dimension, String)] {
        &self.0
    }

    pub(crate) const fn is_empty(&self) -> bool {
        self.0.is_empty()
    }

    pub(crate) fn narrows(&self, dimension: Dimension) -> bool {
        self.0.iter().any(|(chosen, _)| *chosen == dimension)
    }

    pub(crate) fn holds(&self, dimension: Dimension, key: &str) -> bool {
        self.0
            .iter()
            .any(|(chosen, member)| (*chosen, member.as_str()) == (dimension, key))
    }

    /// Chooses the member `key` of `dimension`, or no longer does.
    pub(crate) fn toggle(&mut self, dimension: Dimension, key: &str) {
        let before = self.0.len();
        self.0
            .retain(|(chosen, member)| (*chosen, member.as_str()) != (dimension, key));
        if self.0.len() == before {
            self.0.push((dimension, key.to_owned()));
        }
    }

    /// Takes the last choice back.
    pub(super) fn take_back(&mut self) {
        self.0.pop();
    }

    /// These, with nothing but `keys` chosen of `dimension`.
    pub(super) fn with_only(&self, dimension: Dimension, keys: &[String]) -> Self {
        let others = self
            .0
            .iter()
            .filter(|(chosen, _)| *chosen != dimension)
            .cloned();
        Self(
            others
                .chain(keys.iter().map(|key| (dimension, key.clone())))
                .collect(),
        )
    }
}

/// Where a row counts.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Passage {
    Everywhere,
    /// Only in the list of this dimension, which goes on to say what those not chosen used.
    ListOf(Dimension),
    Nowhere,
}

/// The dimensions that are narrowed, each with the places it lets through.
#[derive(Clone, Debug, Default)]
pub(super) struct Gate(Vec<(Dimension, Vec<bool>)>);

impl Gate {
    pub(super) fn of(table: &Table, filters: &Filters) -> Self {
        let narrowed = Dimension::ALL
            .into_iter()
            .filter(|dimension| filters.narrows(*dimension));
        let lets = |dimension: Dimension| {
            let members = table.members[dimension].iter();
            members
                .map(|member| filters.holds(dimension, &member.key))
                .collect()
        };
        Self(
            narrowed
                .map(|dimension| (dimension, lets(dimension)))
                .collect(),
        )
    }

    pub(super) fn passage(&self, row: &Row) -> Passage {
        let mut missed = self
            .0
            .iter()
            .filter(|(dimension, open)| !open[row.member[*dimension]])
            .map(|(dimension, _)| *dimension);
        match (missed.next(), missed.next()) {
            (None, _) => Passage::Everywhere,
            (Some(only), None) => Passage::ListOf(only),
            (Some(_), Some(_)) => Passage::Nowhere,
        }
    }

    pub(super) fn lets(&self, row: &Row) -> bool {
        self.passage(row) == Passage::Everywhere
    }

    pub(super) fn lets_member(&self, dimension: Dimension, place: usize) -> bool {
        self.0
            .iter()
            .all(|(narrowed, open)| *narrowed != dimension || open[place])
    }
}

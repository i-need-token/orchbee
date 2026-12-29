//! What the numbers of a page are compared with, and what they leave out.

use super::filters::Gate;
use super::periods::{MINUTES_A_DAY, Span, step_end};
use super::table::{Dimension, Table};
use super::view::{Summary, Sums};

/// One sentence below the numbers.
#[derive(Clone, Debug, PartialEq)]
pub(crate) enum Note {
    /// The time that the changes are from. While the one shown is `running`, only as much of the one
    /// before counts.
    Compared { span: Span, running: bool },
    /// The first record of all is from this minute, later than the time shown begins.
    First(i64),
    /// No price is known for the models at these places, which used so many tokens.
    Unpriced { models: Vec<usize>, tokens: f64 },
    /// Some of what the Agent at this place used before this minute may be missing.
    Missing { agent: usize, before: i64 },
}

/// The time shown, and what is known of it.
#[derive(Clone, Copy)]
pub(super) struct Shown<'a> {
    pub(super) table: &'a Table,
    pub(super) gate: &'a Gate,
    pub(super) summary: &'a Summary,
    pub(super) before: Option<&'a (Span, Sums)>,
    pub(super) span: Span,
    /// The minute it is.
    pub(super) now: i64,
    /// Whether the time shown says itself where the records begin, as all there is does, or they are
    /// still being read.
    pub(super) begins: bool,
}

pub(super) fn notes(shown: Shown<'_>) -> Vec<Note> {
    let Shown {
        table,
        gate,
        summary,
        before,
        span,
        now,
        begins,
    } = shown;
    let mut notes = Vec::new();
    if summary.total.sums.requests == 0.0 {
        return notes;
    }
    if let Some((before, _)) = before {
        notes.push(Note::Compared {
            span: *before,
            running: span.to > step_end(now),
        });
    }
    let first = table.first(now);
    if !begins && span.from < first - MINUTES_A_DAY {
        notes.push(Note::First(first));
    }
    if summary.total.sums.unpriced > 0.0 {
        let models = summary.shares[Dimension::Model].iter();
        let unpriced = models.filter(|share| {
            share.sums.unpriced > 0.0 && gate.lets_member(Dimension::Model, share.place)
        });
        notes.push(Note::Unpriced {
            models: unpriced.map(|share| share.place).collect(),
            tokens: summary.total.sums.unpriced,
        });
    }
    // The latest day of each Agent holds for all machines that it deleted records on.
    let mut missing: Vec<(usize, i64)> = Vec::new();
    for gap in table.missing_from(gate) {
        if gap.before <= span.from.max(first) {
            continue;
        }
        match missing.iter_mut().find(|(agent, _)| *agent == gap.agent) {
            Some((_, before)) => *before = gap.before.max(*before),
            None => missing.push((gap.agent, gap.before)),
        }
    }
    notes.extend(
        missing
            .into_iter()
            .map(|(agent, before)| Note::Missing { agent, before }),
    );
    notes
}

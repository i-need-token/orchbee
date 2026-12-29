//! What the curve is divided by, and which part has which color.

use super::alike::Alike;
use super::filters::Gate;
use super::periods::Span;
use super::table::{Dimension, Kind, Table};
use super::view::{Metric, Summary};
use crate::tui_theme::DATA_PARTS;

/// How many parts have a color of their own: all that the theme has but one, which what these leave
/// takes.
pub(crate) const NAMED_PARTS: usize = DATA_PARTS - 1;

#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq)]
pub enum Split {
    Members(Dimension),
    Kinds,
}

impl Default for Split {
    fn default() -> Self {
        Self::Members(Dimension::Agent)
    }
}

impl Split {
    /// Whether what its parts come to in `metric` adds up to the whole, as layers do.
    pub(crate) const fn adds_up(self, metric: Metric) -> bool {
        match (metric, self) {
            (Metric::CacheRate, _) | (Metric::Requests | Metric::Conversations, Self::Kinds) => {
                false
            }
            (Metric::Conversations, Self::Members(dimension)) => dimension.owns_conversations(),
            (Metric::Tokens | Metric::Cost | Metric::Requests, _) => true,
        }
    }
}

/// One part of the curve.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Part {
    /// A member of the dimension that divides the curve, by its place.
    Member(usize),
    Kind(Kind),
    /// Several members that have no color of their own.
    Rest,
}

/// The parts of the curve from the bottom up, the largest first and what is left last, with their
/// colors. There are none for a number that has no parts.
#[derive(Debug)]
pub(crate) struct Series {
    pub(crate) split: Split,
    pub(crate) parts: Vec<Part>,
    /// By the place of the part, what it comes to in the time shown.
    pub(crate) amounts: Vec<f64>,
    /// By the place of the part, where its member lies, if another part has its name.
    places: Vec<Option<String>>,
    /// By the place of the part, which of the theme's colors it has.
    colors: Vec<usize>,
    /// By the place of the member, or of the kind in [`Kind::COST`], the part it is in and its color.
    members: Vec<Belongs>,
}

/// Where a member of the split is found.
#[derive(Clone, Copy, Debug)]
struct Belongs {
    /// Nothing for one that has nothing of the curve.
    part: Option<usize>,
    color: usize,
}

/// What a page shows of its table.
#[derive(Clone, Copy)]
pub(super) struct Shown<'a> {
    pub(super) summary: &'a Summary,
    pub(super) gate: &'a Gate,
    pub(super) metric: Metric,
    /// The time that decides which color is whose, whatever time is shown.
    pub(super) recent: Span,
}

impl Series {
    /// Divides what is shown: its largest members are parts of their own, the others one together.
    pub(super) fn of(table: &Table, split: Split, shown: Shown<'_>) -> Self {
        match split {
            split if !split.adds_up(shown.metric) => Self {
                split,
                parts: Vec::new(),
                amounts: Vec::new(),
                places: Vec::new(),
                colors: Vec::new(),
                members: Vec::new(),
            },
            Split::Members(dimension) => Self::of_members(table, dimension, shown),
            Split::Kinds => Self::of_kinds(shown),
        }
    }

    fn of_kinds(
        Shown {
            summary, metric, ..
        }: Shown<'_>,
    ) -> Self {
        let amounts = match metric {
            Metric::Cost => &summary.total.cost_of,
            _ => &summary.total.tokens_of,
        };
        let mut kinds = Kind::COST.to_vec();
        kinds.retain(|kind| amounts[*kind as usize] > 0.0);
        kinds.sort_by(|left, right| amounts[*right as usize].total_cmp(&amounts[*left as usize]));
        let belongs = |kind: Kind| Belongs {
            part: kinds.iter().position(|part| *part == kind),
            color: kind as usize,
        };
        Self {
            split: Split::Kinds,
            members: Kind::COST.map(belongs).to_vec(),
            amounts: kinds.iter().map(|kind| amounts[*kind as usize]).collect(),
            places: vec![None; kinds.len()],
            colors: kinds.iter().map(|kind| *kind as usize).collect(),
            parts: kinds.into_iter().map(Part::Kind).collect(),
        }
    }

    fn of_members(table: &Table, dimension: Dimension, shown: Shown<'_>) -> Self {
        let chosen = |place: usize| shown.gate.lets_member(dimension, place);
        let mut largest: Vec<(usize, f64)> = shown.summary.shares[dimension]
            .iter()
            .map(|share| {
                let amount = share.sums.of(shown.metric).unwrap_or_default();
                (share.place, if chosen(share.place) { amount } else { 0.0 })
            })
            .collect();
        // What a person chose has a color before anything they did not, which keeps its own in the
        // list while there is one left.
        largest.sort_by_key(|(place, _)| !chosen(*place));
        let (named, rest) = largest.split_at(largest.len().min(NAMED_PARTS));
        let places: Vec<usize> = named.iter().map(|(place, _)| *place).collect();
        let own = colors_of(&places, &ranked(table, dimension, shown.recent));

        let mut parts = Vec::new();
        let mut amounts = Vec::new();
        let mut colors = Vec::new();
        let left = Belongs {
            part: None,
            color: NAMED_PARTS,
        };
        let mut members = vec![left; table.members[dimension].len()];
        for ((place, amount), color) in named.iter().zip(own) {
            members[*place].color = color;
            if *amount > 0.0 {
                members[*place].part = Some(parts.len());
                parts.push(Part::Member(*place));
                amounts.push(*amount);
                colors.push(color);
            }
        }
        let rest: Vec<&(usize, f64)> = rest.iter().filter(|(_, amount)| *amount > 0.0).collect();
        if !rest.is_empty() {
            for (place, _) in &rest {
                members[*place].part = Some(parts.len());
            }
            // Where one is all the rest there is, it has its name.
            parts.push(match rest[..] {
                [(only, _)] => Part::Member(*only),
                _ => Part::Rest,
            });
            amounts.push(rest.iter().map(|(_, amount)| amount).sum());
            colors.push(NAMED_PARTS);
        }
        let member = |part: &Part| match part {
            Part::Member(place) => Some(&table.members[dimension][*place]),
            Part::Kind(_) | Part::Rest => None,
        };
        let alike = Alike::of(parts.iter().filter_map(member));
        let places = parts.iter().map(|part| alike.place(member(part)?));
        Self {
            split: Split::Members(dimension),
            places: places.collect(),
            amounts,
            parts,
            colors,
            members,
        }
    }

    /// Where the member of the part at `part` lies, if another part has its name.
    pub(crate) fn place(&self, part: usize) -> Option<&str> {
        self.places.get(part)?.as_deref()
    }

    /// Which of the theme's colors the part at `part` has.
    pub(crate) fn color(&self, part: usize) -> usize {
        self.colors[part]
    }

    /// The part of the member of the curve's dimension at `place`, or of the kind there.
    pub(super) fn part_of(&self, place: usize) -> Option<usize> {
        self.members.get(place)?.part
    }

    /// The color of the member of `split` at `place`, where the curve is divided by it.
    pub(super) fn color_in(&self, split: Split, place: usize) -> Option<usize> {
        if self.split != split || self.parts.is_empty() {
            return None;
        }
        self.members.get(place).map(|belongs| belongs.color)
    }
}

/// The places of the members of `dimension` by what they used in `recent`, the most first.
fn ranked(table: &Table, dimension: Dimension, recent: Span) -> Vec<usize> {
    let lately = table.tokens_by(dimension, recent);
    let ever = table.tokens_by(
        dimension,
        Span {
            from: i64::MIN,
            to: recent.to,
        },
    );
    let mut ranked: Vec<usize> = (0..lately.len()).collect();
    ranked.sort_by(|left, right| {
        lately[*right]
            .total_cmp(&lately[*left])
            .then_with(|| ever[*right].total_cmp(&ever[*left]))
    });
    ranked
}

/// The colors of the places `named`, no two the same. Each place has one by its rank whatever is
/// shown, which every fifth shares with it: of two in sight the lower takes one that nobody has.
fn colors_of(named: &[usize], ranked: &[usize]) -> Vec<usize> {
    let mut colors = vec![NAMED_PARTS; named.len()];
    let mut free: Vec<usize> = (0..NAMED_PARTS).collect();
    let mut without = Vec::new();
    for (rank, place) in ranked.iter().enumerate() {
        let Some(part) = named.iter().position(|named| named == place) else {
            continue;
        };
        match free.iter().position(|color| *color == rank % NAMED_PARTS) {
            Some(own) => colors[part] = free.remove(own),
            None => without.push(part),
        }
    }
    for (part, color) in without.into_iter().zip(free) {
        colors[part] = color;
    }
    colors
}

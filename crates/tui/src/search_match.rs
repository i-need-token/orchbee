//! The words a search finds an item by: the global menu, Search and Settings share them, as the GUI's
//! `search-match` does. Each term of a query must match the item's name, its name in the other
//! language, an alias or its detail; how well it matched ranks it and says what to highlight.

// module-layer: values

use std::ops::Range;

/// A matched span of a shown text, in characters.
pub(crate) type MatchRange = Range<usize>;

/// What a search finds an item by.
#[derive(Clone, Copy, Debug, Default)]
pub(crate) struct SearchItem<'a> {
    /// The item's name, as it shows.
    pub(crate) name: &'a str,
    /// The item's name in the other language, which a term matches as it does the name.
    pub(crate) alternate: Option<&'a str>,
    /// Reviewed words that find the item without showing where, in both languages.
    pub(crate) aliases: &'a [&'a str],
    /// Supporting text, such as a category or a folder, which matches last.
    pub(crate) detail: Option<&'a str>,
}

/// How well an item matched a query, and what of it to highlight.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub(crate) struct SearchMatch {
    /// Lower is better: the sum of each term's best tier, one less for an exact name.
    pub(crate) score: u32,
    pub(crate) name: Vec<MatchRange>,
    /// The matched spans of the other-language name; none when no term matched it.
    pub(crate) alternate: Option<Vec<MatchRange>>,
    pub(crate) detail: Vec<MatchRange>,
}

/// A query's terms: its words, folded as the texts they match are, each of which must match.
pub(crate) fn search_terms(query: &str) -> Vec<Vec<char>> {
    query
        .split(|character: char| fold(character).is_whitespace())
        .filter(|term| !term.is_empty())
        .map(|term| term.chars().map(fold).collect())
        .collect()
}

const ALIAS_TIER: u32 = 5;
const DETAIL_TIER: u32 = 6;

/// How an item matches a query's terms, or none when one term matches nothing. Each term takes its
/// best tier, lower first: the start of the name (1), the start of a word in it (2), the initials of
/// words in a row (3, for two or more ASCII letters and digits), anywhere in the name (4), an alias
/// (5), and the detail (6). The other-language name weighs as the name does. A query that is the
/// whole name, in either language, matches one better still.
pub(crate) fn match_search_item(item: &SearchItem<'_>, terms: &[Vec<char>]) -> Option<SearchMatch> {
    if terms.is_empty() {
        return Some(SearchMatch::default());
    }
    let name = Folded::new(item.name);
    let alternate = item.alternate.map(Folded::new);
    let detail = item.detail.map(Folded::new);
    let aliases: Vec<Vec<char>> = item
        .aliases
        .iter()
        .map(|alias| alias.chars().map(fold).collect())
        .collect();
    let mut found = SearchMatch::default();
    let mut alternate_ranges: Option<Vec<MatchRange>> = None;
    for term in terms {
        let in_name = name.find(term);
        let in_alternate = alternate.as_ref().and_then(|text| text.find(term));
        // The name wins a tie with the other-language name.
        let other = match (&in_name, &in_alternate) {
            (Some(name), Some(other)) => other.tier < name.tier,
            (None, Some(_)) => true,
            _ => false,
        };
        if let Some(hit) = if other { in_alternate } else { in_name } {
            found.score += hit.tier;
            if other {
                alternate_ranges
                    .get_or_insert_with(Vec::new)
                    .extend(hit.ranges);
            } else {
                found.name.extend(hit.ranges);
            }
            continue;
        }
        if aliases.iter().any(|alias| contains(alias, term)) {
            found.score += ALIAS_TIER;
            continue;
        }
        let hit = detail.as_ref().and_then(|text| text.find(term))?;
        found.score += DETAIL_TIER;
        found.detail.extend(hit.ranges);
    }
    let whole: Vec<char> = terms.join(&' ');
    if name.text == whole || alternate.as_ref().is_some_and(|text| text.text == whole) {
        found.score = found.score.saturating_sub(1);
    }
    found.name = merged(found.name);
    found.alternate = alternate_ranges.map(merged);
    found.detail = merged(found.detail);
    Some(found)
}

/// A text folded for matching, one character for each it shows, and where its words start.
struct Folded {
    text: Vec<char>,
    starts: Vec<usize>,
}

struct Hit {
    tier: u32,
    ranges: Vec<MatchRange>,
}

impl Folded {
    fn new(text: &str) -> Self {
        let mut folded = Vec::new();
        let mut starts = Vec::new();
        let mut previous = None;
        for (index, character) in text.chars().enumerate() {
            folded.push(fold(character));
            if starts_word(character, previous) {
                starts.push(index);
            }
            previous = Some(character);
        }
        Self {
            text: folded,
            starts,
        }
    }

    /// A term's best place in the text: its start, a word's start, initials, or anywhere.
    fn find(&self, term: &[char]) -> Option<Hit> {
        let at = |start: usize| self.text.get(start..start + term.len()) == Some(term);
        let span = |tier, start: usize| {
            let range = start..start + term.len();
            Hit {
                tier,
                ranges: vec![range],
            }
        };
        if at(0) {
            return Some(span(1, 0));
        }
        if let Some(start) = self.starts.iter().copied().find(|start| at(*start)) {
            return Some(span(2, start));
        }
        if let Some(ranges) = self.initials(term) {
            return Some(Hit { tier: 3, ranges });
        }
        (0..self.text.len())
            .find(|start| at(*start))
            .map(|start| span(4, start))
    }

    /// Where a term's letters start words in a row, as `tfb` does in Toggle File Bar.
    fn initials(&self, term: &[char]) -> Option<Vec<MatchRange>> {
        if term.len() < 2
            || !term
                .iter()
                .all(|character| character.is_ascii_lowercase() || character.is_ascii_digit())
        {
            return None;
        }
        self.starts.windows(term.len()).find_map(|run| {
            run.iter()
                .zip(term)
                .all(|(start, letter)| self.text[*start] == *letter)
                .then(|| run.iter().map(|start| *start..*start + 1).collect())
        })
    }
}

fn contains(text: &[char], term: &[char]) -> bool {
    text.windows(term.len()).any(|window| window == term)
}

/// A character in lower case, a full-width form as its ASCII one, where that keeps one character.
fn fold(character: char) -> char {
    let character = match u32::from(character) {
        0x3000 => ' ',
        code @ 0xFF01..=0xFF5E => char::from_u32(code - 0xFEE0).unwrap_or(character),
        _ => character,
    };
    let mut lower = character.to_lowercase();
    match (lower.next(), lower.next()) {
        (Some(lower), None) => lower,
        _ => character,
    }
}

/// A letter or digit after anything else, a capital after a small letter, a digit after a letter;
/// in a script written without spaces, every character.
fn starts_word(character: char, previous: Option<char>) -> bool {
    if !character.is_alphanumeric() {
        return false;
    }
    let Some(previous) = previous.filter(|previous| previous.is_alphanumeric()) else {
        return true;
    };
    unspaced(character)
        || (character.is_uppercase() && previous.is_lowercase())
        || (character.is_numeric() && !previous.is_numeric())
}

/// Han, Hiragana, Katakana and Hangul, whose words no space parts.
fn unspaced(character: char) -> bool {
    matches!(
        u32::from(character),
        0x1100..=0x11FF
            | 0x3040..=0x30FF
            | 0x3130..=0x318F
            | 0x31F0..=0x31FF
            | 0x3400..=0x4DBF
            | 0x4E00..=0x9FFF
            | 0xAC00..=0xD7AF
            | 0xF900..=0xFAFF
            | 0xFF66..=0xFF9F
            | 0x20000..=0x3134F
    )
}

/// Spans in order, those that touch or overlap joined.
fn merged(mut ranges: Vec<MatchRange>) -> Vec<MatchRange> {
    ranges.sort_by_key(|range| (range.start, range.end));
    let mut joined: Vec<MatchRange> = Vec::with_capacity(ranges.len());
    for range in ranges {
        match joined.last_mut() {
            Some(last) if range.start <= last.end => last.end = last.end.max(range.end),
            _ => joined.push(range),
        }
    }
    joined
}

#[cfg(test)]
mod tests;

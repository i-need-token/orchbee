use super::{MatchRange, SearchItem, match_search_item, search_terms};

fn score(name: &str, query: &str) -> Option<u32> {
    let item = SearchItem {
        name,
        ..SearchItem::default()
    };
    match_search_item(&item, &search_terms(query)).map(|found| found.score)
}

/// The characters of `text` that `ranges` mark.
fn marked(text: &str, ranges: &[MatchRange]) -> String {
    text.chars()
        .enumerate()
        .filter(|(index, _)| ranges.iter().any(|range| range.contains(index)))
        .map(|(_, character)| character)
        .collect()
}

#[test]
fn ranks_a_name_start_over_a_word_start_initials_and_the_middle() {
    let start = score("Split right", "spl");
    let word = score("Panel split", "spl");
    let initials = score("Toggle File Bar", "tfb");
    let middle = score("Unsplit", "spl");
    assert!(
        start < word && word < initials && initials < middle,
        "{start:?} {word:?} {initials:?} {middle:?}"
    );
    assert_eq!(score("Split right", "split right"), Some(2));
}

#[test]
fn needs_every_term_and_finds_letters_only_in_order_of_words() {
    assert!(score("Increase font size", "font size").is_some());
    assert_eq!(score("Increase font size", "font zoom"), None);
    // Letters scattered across words are no match: `font` does not find Focus next region.
    assert_eq!(score("Focus next region", "font"), None);
}

#[test]
fn finds_by_either_language_aliases_and_detail_after_the_name() {
    let aliases = ["split", "拆分 分屏"];
    let item = SearchItem {
        name: "向右拆分",
        alternate: Some("Split right"),
        aliases: &aliases,
        detail: Some("面板"),
    };
    let other = match_search_item(&item, &search_terms("split")).expect("the English name");
    assert_eq!(marked("Split right", &other.alternate.unwrap()), "Split");
    assert!(other.name.is_empty());
    // Every Chinese character starts a word.
    let word = match_search_item(&item, &search_terms("右")).expect("a word of the name");
    assert_eq!(word.score, 2);
    assert_eq!(marked("向右拆分", &word.name), "右");
    let alias = match_search_item(&item, &search_terms("分屏")).expect("an alias");
    let detail = match_search_item(&item, &search_terms("面板")).expect("the detail");
    assert!(alias.score < detail.score);
    assert_eq!(marked("面板", &detail.detail), "面板");
}

#[test]
fn folds_case_and_full_width_forms() {
    assert!(score("Settings", "ＳＥＴ").is_some());
    assert_eq!(search_terms("a\u{3000}b").len(), 2);
}

//! The guide has the pages the grammar offers, each short enough to be read whole, and names only
//! commands and options this build has.

use super::{Topic, guide, pages, start_page};
use crate::{
    invocation::{GuideTopic, UsageReason, help_paths, parse_request},
    localization::Locale,
};
use std::ffi::OsString;

/// What the shell tools of Agents hand over in one piece; they cut a longer output, and its reader
/// sees only the beginning.
const WHOLE: usize = 16 * 1024;

#[test]
fn every_page_stands_in_both_guides_and_can_be_read_whole() {
    let offered = GuideTopic::all()
        .map(GuideTopic::as_str)
        .collect::<Vec<_>>();
    for locale in [Locale::EnUs, Locale::ZhCn] {
        let guide = guide(locale);
        let (start, topics) = pages(&guide);
        let names = topics.iter().map(|topic| topic.name).collect::<Vec<_>>();
        assert_eq!(names, offered);
        let start = start_page(start, &topics, locale);
        assert!(start.starts_with(concat!("# orchbee ", env!("CARGO_PKG_VERSION"))));
        for page in topics.iter().map(|topic| topic.text).chain([&*start]) {
            assert!(!page.contains("<!--"), "{page}");
            assert!(page.len() <= WHOLE, "{} bytes: {page}", page.len());
        }
    }
}

/// The code of a page: each line of a fenced block, and each inline span.
fn code(page: &str) -> Vec<&str> {
    let mut fenced = false;
    let mut found = Vec::new();
    for line in page.lines() {
        if line.starts_with("```") {
            fenced = !fenced;
        } else if fenced {
            found.push(line);
        } else {
            found.extend(line.split('`').skip(1).step_by(2));
        }
    }
    found
}

/// Why `code` is no command line of this build; none where it is one, or something else.
fn refusal(code: &str) -> Option<String> {
    let code = code.replace(['[', ']'], "");
    let mut words = code.split_whitespace().peekable();
    let whole = words.next_if_eq(&"orchbee").is_some();
    let words = words.collect::<Vec<_>>();
    let first = words.first()?;
    // An option or a placeholder names no command.
    if !first.starts_with(|letter: char| letter.is_ascii_alphabetic())
        || !whole && !help_paths().iter().any(|path| path.words()[0] == *first)
    {
        return None;
    }
    let parse = |words: &[&str]| parse_request(words.iter().map(OsString::from));
    // Help reads past placeholders, but refuses a command or an option it does not know.
    let failure = parse(&words)
        .or_else(|_| parse(&[&["--help"], &words[..]].concat()))
        .err()?;
    (!matches!(failure.usage, Some(UsageReason::MissingValue { .. })))
        .then(|| format!("{code}: {:?}", failure.usage))
}

#[test]
fn the_guide_names_only_commands_and_options_of_this_build() {
    let mut refusals = Vec::new();
    for locale in [Locale::EnUs, Locale::ZhCn] {
        let guide = guide(locale);
        let (start, topics) = pages(&guide);
        // The list of changes names what is gone.
        let current = topics
            .iter()
            .filter(|Topic { name, .. }| *name != "changes")
            .map(|topic| topic.text);
        for page in current.chain([start]) {
            refusals.extend(code(page).into_iter().filter_map(refusal));
        }
    }
    assert!(refusals.is_empty(), "{}", refusals.join("\n"));
}

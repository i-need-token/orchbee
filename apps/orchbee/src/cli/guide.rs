//! Prints the Agent guide this build embeds: its start page, one topic, or all of it. Each language
//! has one Markdown document, which marker lines divide into the pages.

use super::{Output, fixed_text};
use crate::{
    invocation::{
        GuidePage,
        grammar::{withheld, withholds_unreleased},
    },
    localization::Locale,
};

/// The marker lines that enclose guide passages about surfaces a release withholds. A start marker
/// may name the command words its passage is about, as `<!-- unreleased browser -->` does, so the
/// passage shows once a release offers them; a bare one follows every withheld surface.
const UNRELEASED_START: &str = "<!-- unreleased";
const UNRELEASED_END: &str = "<!-- /unreleased -->";
/// Starts the page of a topic, as `<!-- topic agent: what the start page says about it -->` does.
/// What stands in front of the first one is the start page.
const TOPIC_START: &str = "\n<!-- topic ";
/// Where the start page lists the topics.
const TOPICS: &str = "<!-- topics -->";
/// Where the guide names the version of this build.
const VERSION: &str = "{{version}}";

pub(crate) fn print(page: GuidePage, locale: Locale) -> Output {
    let guide = guide(locale);
    let (start, topics) = pages(&guide);
    let text = match page {
        GuidePage::Start => start_page(start, &topics, locale),
        GuidePage::Topic(topic) => topics
            .iter()
            .find(|page| page.name == topic.as_str())
            .map(|page| page.text.to_owned())
            .unwrap_or_default(),
        GuidePage::All => std::iter::once(start_page(start, &topics, locale))
            .chain(topics.iter().map(|page| page.text.to_owned()))
            .collect::<Vec<_>>()
            .join("\n\n"),
    };
    fixed_text(&format!("{text}\n"), locale)
}

struct Topic<'a> {
    name: &'a str,
    summary: &'a str,
    text: &'a str,
}

/// This build's guide in the language of `locale`, still with its topic markers.
fn guide(locale: Locale) -> String {
    let guide = match locale {
        Locale::EnUs => include_str!("../../docs/cli-agent-skill.md"),
        Locale::ZhCn => include_str!("../../docs/cli-agent-skill.zh-CN.md"),
    };
    released(guide).replace(VERSION, env!("CARGO_PKG_VERSION"))
}

fn pages(guide: &str) -> (&str, Vec<Topic<'_>>) {
    let mut pages = guide.split(TOPIC_START);
    let start = pages.next().unwrap_or_default().trim();
    let topics = pages
        .filter_map(|page| {
            let (marker, text) = page.split_once(" -->\n")?;
            let (name, summary) = marker.split_once(": ")?;
            Some(Topic {
                name,
                summary,
                text: text.trim(),
            })
        })
        .collect();
    (start, topics)
}

fn start_page(start: &str, topics: &[Topic<'_>], locale: Locale) -> String {
    let list = topics
        .iter()
        .map(|Topic { name, summary, .. }| match locale {
            Locale::EnUs => format!("- `{name}`: {summary}"),
            Locale::ZhCn => format!("- `{name}`：{summary}"),
        })
        .collect::<Vec<_>>();
    start.replace(TOPICS, &list.join("\n"))
}

/// The guide without the marker lines and, in a release, without the passages about the surfaces it
/// withholds.
fn released(guide: &str) -> String {
    let mut dropping = false;
    let mut blank = false;
    guide
        .split_inclusive('\n')
        .filter(|line| {
            let line = line.trim_end();
            if line == UNRELEASED_END {
                dropping = false;
                return false;
            }
            if let Some(words) = line
                .strip_prefix(UNRELEASED_START)
                .and_then(|rest| rest.strip_suffix("-->"))
                .filter(|words| words.starts_with(' '))
            {
                let words = words.split_whitespace().collect::<Vec<_>>();
                dropping = if words.is_empty() {
                    withholds_unreleased()
                } else {
                    withheld(&words).is_some()
                };
                return false;
            }
            // The blank lines around a marker line close up without it.
            let repeated = blank && line.is_empty();
            blank = if dropping { blank } else { line.is_empty() };
            !dropping && !repeated
        })
        .collect()
}

#[cfg(test)]
mod tests;

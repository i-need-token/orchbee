//! Compose command help from admitted grammar and localized semantic copy.

use crate::cli_text::{CliText, HelpText};
mod examples;
mod pages;
use pages::directory;
pub(super) use pages::root;
#[cfg(test)]
mod tests;

use crate::{
    help::{Document, Row, Section, render},
    invocation::{CommandPath, HelpTopic},
    localization::Locale,
};

pub(crate) fn help(topic: HelpTopic, locale: Locale) -> String {
    let document = match topic {
        HelpTopic::Family(_) => directory(topic, locale),
        HelpTopic::Command(path) => command(path, locale),
    };
    render(&document)
}

fn command(path: CommandPath, locale: Locale) -> Document {
    let details = CliText::new(locale).cli_command_help(path);
    let mut sections = vec![Section::Syntax {
        heading: CliText::new(locale).cli_help_text(HelpText::Usage).into(),
        lines: details.usage.lines().map(str::to_owned).collect(),
    }];
    let arguments = CliText::new(locale).cli_help_arguments(path);
    if !arguments.is_empty() {
        sections.push(Section::Rows {
            heading: CliText::new(locale)
                .cli_help_text(HelpText::Arguments)
                .into(),
            rows: arguments
                .into_iter()
                .map(|(label, description)| Row {
                    label: label.into(),
                    description: description.into(),
                })
                .collect(),
        });
    }
    // In the order of the usage line, which names first what is used most; global options follow.
    let mut options = help_options(path);
    options.sort_by_key(|flag| usage_position(details.usage, flag).unwrap_or(usize::MAX));
    sections.push(Section::Rows {
        heading: CliText::new(locale).cli_help_text(HelpText::Options).into(),
        rows: options
            .into_iter()
            .map(|flag| {
                let (value, description) = if let Some(spec) =
                    crate::invocation::grammar::option(flag)
                    && let Some(copy) = spec.help
                {
                    (
                        spec.value.map_or("", |_| "<value>"),
                        CliText::new(locale).cli_grammar_option(copy),
                    )
                } else {
                    CliText::new(locale).cli_help_option(path, flag)
                };
                let (choices, closed) =
                    crate::invocation::grammar::specification(path).values(flag);
                let value = if closed && !choices.is_empty() {
                    format!("<{}>", choices.join("|"))
                } else {
                    usage_value(details.usage, flag).unwrap_or_else(|| value.to_owned())
                };
                Row {
                    label: if flag == "--help" {
                        "-h, --help".into()
                    } else if value.is_empty() {
                        flag.to_owned()
                    } else {
                        format!("{flag} {value}")
                    },
                    description: description.into(),
                }
            })
            .collect(),
    });
    let arguments = examples::arguments(path);
    let mut examples = vec![Row {
        label: example(path, arguments),
        description: String::new(),
    }];
    if crate::invocation::grammar::help_flags(path).contains(&"--format") {
        examples.push(Row {
            label: example(path, &[arguments, &["--format", "json"]].concat()),
            description: String::new(),
        });
    }
    sections.push(Section::Examples {
        heading: CliText::new(locale)
            .cli_help_text(HelpText::Examples)
            .into(),
        examples,
    });
    sections.push(Section::Paragraphs {
        heading: CliText::new(locale).cli_help_text(HelpText::Notes).into(),
        paragraphs: CliText::new(locale)
            .cli_grammar_availability(crate::invocation::grammar::specification(path).availability)
            .map(str::to_owned)
            .into_iter()
            .chain(
                details
                    .notes
                    .split("\n\n")
                    .map(crate::cli_text::fill_environment_placeholders),
            )
            .collect(),
    });
    Document {
        title: format!("orchbee {}", path.as_str()),
        summary: CliText::new(locale)
            .cli_help_summary(HelpTopic::Command(path))
            .into(),
        sections,
        footer: vec![
            CliText::new(locale)
                .cli_help_reference(path.as_str().split(' ').next().unwrap_or_default()),
        ],
    }
}

/// The option table projects the admitted grammar, including orthogonal global options.
pub(super) fn help_options(path: CommandPath) -> Vec<&'static str> {
    crate::invocation::grammar::help_flags(path)
}

/// The value placeholder the usage line spells after `flag`, so the option
/// table and the usage never disagree. Bare closed sets such as
/// `text|json` are shown as `<text|json>`; a switch followed by an
/// alternative separator (`--detach | --timeout <ms>`) takes no value.
pub(super) fn usage_value(usage: &str, flag: &str) -> Option<String> {
    let rest = usage[usage_position(usage, flag)? + flag.len()..].strip_prefix(' ')?;
    if rest.starts_with('<') {
        let value = rest.find('>')? + 1;
        // What may follow in the same word belongs to the value: `<name>[:<base>]`.
        let tail = rest[value..]
            .strip_prefix('[')
            .and_then(|tail| tail.find(']'))
            .map_or(0, |close| close + 2);
        return Some(rest[..value + tail].to_owned());
    }
    let token: String = rest
        .chars()
        .take_while(|c| !matches!(c, ' ' | ']' | ')' | '\n'))
        .collect();
    (!token.is_empty() && !token.starts_with(['-', '[', '(', '.', '|']))
        .then(|| format!("<{token}>"))
}

/// Where the usage line spells `flag`, and not a longer option that contains it.
fn usage_position(usage: &str, flag: &str) -> Option<usize> {
    let joins = |c: char| c.is_ascii_alphanumeric() || c == '-';
    usage
        .match_indices(flag)
        .map(|(start, _)| start)
        .find(|start| {
            !usage[..*start].ends_with(joins) && !usage[start + flag.len()..].starts_with(joins)
        })
}

/// The line continuation of the shell the examples are written for: PowerShell's backtick on
/// Windows, the backslash of zsh and bash elsewhere. Both shells read the single quotes alike.
const CONTINUATION: char = if cfg!(windows) { '`' } else { '\\' };

fn example(path: CommandPath, arguments: &[&str]) -> String {
    let mut words = vec![format!("orchbee {}", path.as_str())];
    for argument in arguments {
        if argument
            .chars()
            .all(|ch| ch.is_ascii_alphanumeric() || "-_=.:/".contains(ch))
        {
            words.push((*argument).to_owned());
        } else {
            words.push(format!("'{argument}'"));
        }
    }
    let continuation = CONTINUATION;
    let mut output = String::new();
    let mut line = String::new();
    // Reserve four indentation cells and two cells for the shell continuation.
    // Quoted operands stay atomic, including whitespace and JSON string values.
    for word in words {
        if !line.is_empty()
            && crate::terminal_text::display_width(&format!("{line} {word}"))
                > crate::help::WIDTH - 6
        {
            output.push_str(&format!("{line} {continuation}\n"));
            line.clear();
        }
        if !line.is_empty() {
            line.push(' ');
        }
        line.push_str(&word);
    }
    output.push_str(&line);
    output
}

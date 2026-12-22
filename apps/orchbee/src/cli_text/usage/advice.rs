//! What a refused command, option or value most likely meant, over the admitted offline grammar: the
//! names declared for it, else close spellings, and the commands earlier releases had.
//! This projection never changes parsing, resolves live resources, or executes a command.

use crate::invocation::{
    AgentWaitCondition, ExpectedValue, GuideTopic, HelpTopic, UsageContext, UsageReason, help_paths,
};

mod names;
pub(super) use names::Dropped;

/// Candidates in place of the refused word, at most three, best first and each as it is typed.
#[derive(Debug, Default)]
pub(super) struct Advice {
    pub(super) candidates: Vec<String>,
    /// The path whose help explains the only candidate, a command.
    pub(super) help: Option<String>,
}

/// Direct grammar children, in stable name order, for a missing command diagnostic.
pub(super) fn children(context: UsageContext) -> Vec<(&'static str, HelpTopic)> {
    match context {
        UsageContext::Root => children_of(""),
        UsageContext::Path(path) => children_of(path),
        UsageContext::Literal(_) => Vec::new(),
    }
}

fn children_of(scope: &str) -> Vec<(&'static str, HelpTopic)> {
    let words = scope.split_whitespace().collect::<Vec<_>>();
    let mut children = help_paths()
        .iter()
        .filter(|path| {
            path.words().len() == words.len() + 1
                && path.words().starts_with(&words)
                && crate::invocation::grammar::listed(path.words())
        })
        .map(|path| (path.words()[words.len()], path.topic()))
        .collect::<Vec<_>>();
    children.sort_by_key(|(name, _)| *name);
    children
}

/// Whether discovery names the command or family `path` in this build.
fn offered(path: &str) -> bool {
    let words = path.split_whitespace().collect::<Vec<_>>();
    help_paths().iter().any(|known| known.words() == words)
        && crate::invocation::grammar::listed(&words)
}

/// The command word a refusal does not know and the known path in front of it, empty at the root.
fn unknown(reason: &UsageReason) -> Option<(String, &str)> {
    let (scope, word) = match reason {
        UsageReason::UnknownCommand { context, word } => match context {
            UsageContext::Root => (String::new(), word.as_str()),
            UsageContext::Path(path) => ((*path).to_owned(), word.as_str()),
            UsageContext::Literal(_) => return None,
        },
        UsageReason::UnknownHelpTopic { path } => {
            let words = path.split_whitespace().collect::<Vec<_>>();
            let known = (1..words.len())
                .rev()
                .find(|count| offered(&words[..*count].join(" ")))
                .unwrap_or(0);
            (words[..known].join(" "), *words.get(known)?)
        }
        _ => return None,
    };
    (word.len() <= 64 && word.is_ascii()).then_some((scope, word))
}

/// The command an earlier release had where this one refuses it.
pub(super) fn dropped(reason: &UsageReason) -> Option<&'static Dropped> {
    let (scope, word) = unknown(reason)?;
    let path = format!("{scope} {word}");
    names::DROPPED
        .iter()
        .find(|dropped| dropped.path == path.trim_start())
}

/// The known path in front of the word a refusal does not know, for its help.
pub(super) fn known_scope(reason: &UsageReason) -> Option<String> {
    unknown(reason)
        .map(|(scope, _)| scope)
        .filter(|scope| !scope.is_empty())
}

/// Oversized and non-ASCII input produces no advice and cannot grow the work budget.
pub(super) fn advice(reason: &UsageReason) -> Advice {
    let only = |candidates| Advice {
        candidates,
        help: None,
    };
    match reason {
        UsageReason::UnknownCommand { .. } | UsageReason::UnknownHelpTopic { .. } => {
            unknown(reason).map_or_else(Advice::default, |(scope, word)| command(&scope, word))
        }
        UsageReason::UnknownOption { context, option } => only(options(*context, option)),
        UsageReason::UnexpectedArgument { context, value } => {
            let takes_label =
                crate::invocation::usage_option_candidates(*context).contains(&"--label");
            let label = takes_label && !value.starts_with('-') && value.len() <= 128;
            only(
                label
                    .then(|| format!("--label {}", crate::cli_text::escape::escape(value)))
                    .into_iter()
                    .collect(),
            )
        }
        UsageReason::InvalidValue {
            value, expected, ..
        } if value.len() <= 64 && value.is_ascii() => {
            only(self::value(value, *expected).into_iter().collect())
        }
        UsageReason::MisplacedFlag {
            context: UsageContext::Path(path),
            flag: "--skill",
        } => {
            let family = path.split(' ').next().unwrap_or(path);
            let topic = GuideTopic::about(family).map(GuideTopic::as_str);
            only(vec![
                format!("orchbee --skill {}", topic.unwrap_or_default())
                    .trim_end()
                    .to_owned(),
            ])
        }
        _ => Advice::default(),
    }
}

fn command(scope: &str, word: &str) -> Advice {
    let word = word.to_ascii_lowercase();
    let paths = named_commands(scope, &word).unwrap_or_else(|| {
        let children = children_of(scope).into_iter().map(|(name, _)| name);
        close(&word, children)
            .into_iter()
            .map(|name| format!("{scope} {name}").trim_start().to_owned())
            .collect()
    });
    let help = match paths.as_slice() {
        [path] if !path.starts_with("--") => Some(path.clone()),
        _ => None,
    };
    let candidates = paths
        .iter()
        .take(3)
        .map(|path| format!("orchbee {path}"))
        .collect();
    Advice { candidates, help }
}

/// The commands declared for `word` after `scope`, best first; none where nothing is declared, so
/// that spelling decides.
fn named_commands(scope: &str, word: &str) -> Option<Vec<String>> {
    let declared = names::COMMANDS
        .iter()
        .find(|(family, words, _)| *family == scope && words.contains(&word));
    if let Some((.., commands)) = declared {
        return Some(
            commands
                .iter()
                .filter(|command| command.starts_with("--") || offered(command))
                .map(|command| (*command).to_owned())
                .collect(),
        );
    }
    if !scope.is_empty() {
        let (_, verbs) = names::VERBS
            .iter()
            .find(|(words, _)| words.contains(&word))?;
        return verbs
            .iter()
            .map(|verb| format!("{scope} {verb}"))
            .find(|path| offered(path))
            .map(|path| vec![path]);
    }
    // A family in the plural asks for its list.
    let list = word
        .strip_suffix('s')
        .map(|family| format!("{family} list"))
        .filter(|path| offered(path));
    if let Some(list) = list {
        return Some(vec![list]);
    }
    // A verb without the family it belongs to.
    let mut found = Vec::new();
    for family in names::VERB_FAMILIES {
        let own = Some(format!("{family} {word}")).filter(|path| offered(path));
        let path = own.or_else(|| named_commands(family, word)?.into_iter().next());
        found.extend(path.filter(|path| !found.contains(path)));
    }
    (!found.is_empty()).then_some(found)
}

fn options(context: UsageContext, typed: &str) -> Vec<String> {
    let option = typed.split('=').next().unwrap_or(typed);
    if option.len() > 64 || !option.is_ascii() {
        return Vec::new();
    }
    let admitted = crate::invocation::usage_option_candidates(context);
    let path = match context {
        UsageContext::Path(path) => path,
        UsageContext::Root | UsageContext::Literal(_) => "",
    };
    let named = names::OPTIONS
        .iter()
        .filter(|(command, names, _)| {
            (command.is_empty() || *command == path) && names.contains(&option)
        })
        .map(|(.., option)| *option)
        .find(|option| {
            let flag = option.split(' ').next().unwrap_or(option);
            admitted.contains(&flag)
        });
    if let Some(named) = named {
        return vec![named.to_owned()];
    }
    if is_single_letter_short_option(option) {
        return Vec::new();
    }
    close(option, admitted.into_iter())
        .into_iter()
        .map(str::to_owned)
        .collect()
}

/// The value `typed` most likely means where `expected` tells the kind.
fn value(typed: &str, expected: ExpectedValue) -> Option<String> {
    let lower = typed.to_ascii_lowercase();
    let meant = match expected {
        ExpectedValue::SendKey => {
            Some(names::key(typed)).filter(|key| crate::invocation::names_key(key))
        }
        ExpectedValue::AgentWaitUntil => names::UNTIL
            .iter()
            .find(|(names, _)| names.contains(&lower.as_str()))
            .map(|(_, condition)| (*condition).to_owned())
            .or_else(|| {
                AgentWaitCondition::parse(&lower).map(|condition| condition.as_str().to_owned())
            }),
        ExpectedValue::StartDirectory if matches!(typed, "." | "./" | ".\\") => {
            Some("current".to_owned())
        }
        ExpectedValue::GuideTopic => {
            let singular = lower.strip_suffix('s').unwrap_or(&lower);
            GuideTopic::about(&lower)
                .or_else(|| GuideTopic::about(singular))
                .map(GuideTopic::as_str)
                .or_else(|| {
                    close(&lower, GuideTopic::all().map(GuideTopic::as_str))
                        .first()
                        .copied()
                })
                .map(str::to_owned)
        }
        ExpectedValue::AgentStartTimeout
        | ExpectedValue::AgentWaitTimeout
        | ExpectedValue::PageTimeout
        | ExpectedValue::WaitTimeout => names::milliseconds(typed).map(|time| time.to_string()),
        _ => None,
    };
    meant.filter(|meant| meant != typed)
}

/// The admitted names within one or two edits of `word`, closest first, and only `word` itself where
/// it is one of them, refused for its letter case or its value.
fn close(word: &str, admitted: impl Iterator<Item = &'static str>) -> Vec<&'static str> {
    let threshold = if word.len() <= 3 { 1 } else { 2 };
    let mut ranked = admitted
        .map(|candidate| (edit_distance(word, candidate), candidate))
        .filter(|(distance, _)| *distance <= threshold)
        .collect::<Vec<_>>();
    ranked.sort_unstable();
    ranked.dedup();
    if ranked.first().is_some_and(|(distance, _)| *distance == 0) {
        ranked.truncate(1);
    }
    ranked
        .into_iter()
        .take(3)
        .map(|(_, candidate)| candidate)
        .collect()
}

fn is_single_letter_short_option(option: &str) -> bool {
    option
        .strip_prefix('-')
        .is_some_and(|letter| letter.len() == 1 && letter.as_bytes()[0].is_ascii_alphabetic())
}

fn edit_distance(word: &str, candidate: &str) -> usize {
    let mut previous = (0..=candidate.len()).collect::<Vec<_>>();
    let mut current = vec![0; candidate.len() + 1];
    for (row, left) in word.bytes().enumerate() {
        current[0] = row + 1;
        for (column, right) in candidate.bytes().enumerate() {
            current[column + 1] = (previous[column + 1] + 1)
                .min(current[column] + 1)
                .min(previous[column] + usize::from(left != right));
        }
        std::mem::swap(&mut previous, &mut current);
    }
    previous[candidate.len()]
}

#[cfg(test)]
mod tests;

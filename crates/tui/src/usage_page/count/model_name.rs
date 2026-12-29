//! The names people know models by.

/// How makers write the names of their models, by how an id begins.
const MAKERS: [(&str, &str); 10] = [
    ("claude", "Claude"),
    ("deepseek", "DeepSeek"),
    ("gemini", "Gemini"),
    ("glm", "GLM"),
    ("gpt", "GPT"),
    ("grok", "Grok"),
    ("kimi", "Kimi"),
    ("mimo", "MiMo"),
    ("minimax", "MiniMax"),
    ("qwen", "Qwen"),
];

/// The name a person knows a model by, such as “Claude Opus 5.6” for `claude-opus-5-6`; the id
/// itself for a maker whose way of writing is not known.
pub(super) fn model_name(id: &str) -> String {
    let bare = bare_id(id);
    let mut parts = bare.split('-');
    let first = parts.next().unwrap_or_default();
    let glued_at = first
        .find(|character: char| !character.is_ascii_alphabetic())
        .unwrap_or(first.len());
    let (begin, glued) = first.split_at(glued_at);
    let is_version = glued.is_empty()
        || glued.starts_with(|character: char| character.is_ascii_digit())
            && glued
                .chars()
                .all(|character| character.is_ascii_digit() || character == '.');
    let maker = MAKERS
        .iter()
        .find(|(known, _)| is_version && known.eq_ignore_ascii_case(begin))
        .map(|(_, maker)| *maker);
    let Some(maker) = maker else {
        return bare.to_owned();
    };
    let words = Some(glued)
        .filter(|glued| !glued.is_empty())
        .into_iter()
        .chain(parts);
    if maker == "Claude" {
        // Anthropic's ids write a version as two numbers, once before the family and today behind it.
        let (numbers, names): (Vec<&str>, Vec<&str>) = words
            .partition(|word| !word.is_empty() && word.bytes().all(|byte| byte.is_ascii_digit()));
        return std::iter::once(maker.to_owned())
            .chain(names.into_iter().map(written))
            .chain(std::iter::once(numbers.join(".")))
            .filter(|word| !word.is_empty())
            .collect::<Vec<_>>()
            .join(" ");
    }
    let mut words = words.map(written);
    let version = words.next().unwrap_or_default();
    // Some join the version to the name with a hyphen.
    let hyphenated =
        matches!(maker, "GLM" | "GPT") && version.starts_with(|first: char| first.is_ascii_digit());
    let start = format!("{maker}{}{version}", if hyphenated { "-" } else { " " });
    std::iter::once(start.trim_end().to_owned())
        .chain(words)
        .collect::<Vec<_>>()
        .join(" ")
}

/// The dates that end an id, with a `0` for each digit.
const DATES: [&str; 3] = ["-00000000", "@00000000", "-0000-00-00"];

/// `id` without a gateway's or a maker's folder before it, and without a date or a size of the prompt
/// behind it.
fn bare_id(id: &str) -> &str {
    let name = id.rsplit('/').next().unwrap_or(id);
    let name = name
        .strip_suffix(']')
        .and_then(|inner| {
            let from = inner.rfind(']').map_or(0, |at| at + 1);
            Some(&name[..from + inner[from..].find('[')?])
        })
        .unwrap_or(name);
    let dated = |date: &&str| {
        let (before, end) = name.split_at_checked(name.len().checked_sub(date.len())?)?;
        end.bytes()
            .zip(date.bytes())
            .all(|(byte, shape)| byte == shape || shape == b'0' && byte.is_ascii_digit())
            .then_some(before)
    };
    DATES.iter().find_map(dated).unwrap_or(name)
}

fn written(word: &str) -> String {
    if word.bytes().any(|byte| byte.is_ascii_digit()) {
        return word.to_uppercase();
    }
    let mut characters = word.chars();
    characters
        .next()
        .into_iter()
        .flat_map(char::to_uppercase)
        .chain(characters)
        .collect()
}

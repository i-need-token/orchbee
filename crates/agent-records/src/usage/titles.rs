//! The titles Claude Code and Codex give conversations.

use super::lines;
use serde::Deserialize;
use std::{
    collections::HashMap,
    fs::File,
    io::{Read, Seek, SeekFrom},
    path::Path,
};

/// Claude Code repeats a title near the end of a record that goes on, and first writes it near the
/// start.
const LOOKED_AT_BYTES: u64 = 64 * 1024;
const MAXIMUM_INDEX_BYTES: u64 = 16 * 1024 * 1024;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ClaudeLine {
    /// The person's own title, which comes before the model's.
    #[serde(default)]
    custom_title: Option<String>,
    #[serde(default)]
    ai_title: Option<String>,
}

/// The title of the Claude Code conversation in `record`.
pub(super) fn claude_code(record: &Path) -> Option<String> {
    let mut file = File::open(record).ok()?;
    let length = file.metadata().ok()?.len();
    let end = length.saturating_sub(LOOKED_AT_BYTES);
    let mut in_part = |start: u64| {
        file.seek(SeekFrom::Start(start)).ok()?;
        let mut part = Vec::new();
        (&mut file)
            .take(LOOKED_AT_BYTES)
            .read_to_end(&mut part)
            .ok()?;
        last_title(&part)
    };
    in_part(end).or_else(|| (end > 0).then(|| in_part(0)).flatten())
}

fn last_title(part: &[u8]) -> Option<String> {
    let mut given = None;
    for line in part.rsplit(|byte| *byte == b'\n') {
        let line = std::str::from_utf8(line).ok();
        let line = line.and_then(|line| lines::parsed::<ClaudeLine>(line, &[r#"-title""#]));
        let Some(line) = line else {
            continue;
        };
        if line.custom_title.is_some() {
            return line.custom_title;
        }
        given = given.or(line.ai_title);
    }
    given
}

#[derive(Deserialize)]
struct CodexLine {
    id: String,
    thread_name: String,
}

/// The titles of the Codex conversations `ids`, which `home` keeps in one file.
pub(super) fn codex(home: &Path, ids: &[&str]) -> Vec<Option<String>> {
    let index = lines::bounded(&home.join("session_index.jsonl"), MAXIMUM_INDEX_BYTES);
    let index = index.unwrap_or_default();
    // A renamed conversation has a later line.
    let mut titles: HashMap<String, String> = index
        .split(|byte| *byte == b'\n')
        .filter_map(|line| serde_json::from_slice::<CodexLine>(line).ok())
        .map(|line| (line.id, line.thread_name))
        .collect();
    ids.iter().map(|id| titles.remove(*id)).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_persons_own_title_comes_before_a_later_one_of_the_model() {
        let part = concat!(
            "cut off\"}\n",
            r#"{"type":"custom-title","customTitle":"Prices of models","sessionId":"c"}"#,
            "\n",
            r#"{"type":"ai-title","aiTitle":"Update the price list","sessionId":"c"}"#,
            "\n",
        );
        let titled = |part: &str| last_title(part.as_bytes());
        assert_eq!(titled(part).as_deref(), Some("Prices of models"));
        let model = part.lines().last().unwrap();
        assert_eq!(titled(model).as_deref(), Some("Update the price list"));
        assert_eq!(
            titled(r#"{"type":"user","message":"a \"b-title\" c"}"#),
            None
        );
    }
}

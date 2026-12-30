//! What Antigravity's settings say of a run that has not started.

use serde_json::{Map, Value};
use std::{fs, io::ErrorKind, path::Path};

/// Where the settings lie in a home folder.
const SETTINGS: &str = ".gemini/antigravity-cli/settings.json";

/// The model a run of the home folder `home` starts with: the one `settings` names, the value of its
/// `--settings`, else the one in the settings file, since the run keeps every key of that file which
/// `settings` does not name.
pub(crate) fn model(home: &Path, settings: Option<&str>) -> Option<String> {
    let model = |settings: &Map<String, Value>| {
        let model = settings.get("model").and_then(Value::as_str);
        model.map(str::to_owned)
    };
    let named = settings.map_or(Some(Map::new()), named)?;
    model(&named).or_else(|| model(&read(&fs::read_to_string(home.join(SETTINGS)).ok()?)?))
}

/// What `settings`, the value of a run's `--settings`, says beside the status line, and the status
/// line in force for that run in the home folder `home`: empty where none runs. None where settings
/// cannot be read, and where they have Antigravity use a key of the Gemini API, which has no limits
/// that a status line is told.
pub(crate) fn status_line(
    home: &Path,
    settings: Option<&str>,
) -> Option<(Map<String, Value>, Map<String, Value>)> {
    let mut named = settings.map_or(Some(Map::new()), named)?;
    let mut own = match fs::read_to_string(home.join(SETTINGS)) {
        Ok(text) => read(&text)?,
        Err(error) if error.kind() == ErrorKind::NotFound => Map::new(),
        Err(_) => return None,
    };
    let provider = named
        .get("modelProvider")
        .or_else(|| own.get("modelProvider"));
    if provider.and_then(Value::as_str) == Some("gemini") {
        return None;
    }
    // A key that the run names replaces the whole of it in the file.
    let line = named
        .remove("statusLine")
        .or_else(|| own.remove("statusLine").filter(|line| !line.is_null()));
    let mut line = match line {
        None => Map::new(),
        Some(Value::Object(line)) => line,
        Some(_) => return None,
    };
    let command = line.get("command").and_then(Value::as_str);
    let runs = command.is_some_and(|command| !command.trim().is_empty())
        && line.get("enabled") != Some(&Value::Bool(false));
    if !runs {
        line.clear();
    }
    Some((named, line))
}

/// The settings that the value of a `--settings` names, inline or as a file.
fn named(settings: &str) -> Option<Map<String, Value>> {
    if settings.trim_start().starts_with('{') {
        return read(settings);
    }
    read(&fs::read_to_string(settings).ok()?)
}

fn read(text: &str) -> Option<Map<String, Value>> {
    serde_json::from_str(text.trim_start_matches('\u{feff}')).ok()
}

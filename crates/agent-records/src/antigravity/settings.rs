//! What Antigravity's settings say of a run that has not started.

use serde_json::{Map, Value};
use std::{fs, io::ErrorKind, path::Path};

/// Where the settings lie in a home folder.
const SETTINGS: &str = ".gemini/antigravity-cli/settings.json";

/// The model a run of the home folder `home` starts with: the one `settings` names, the value of its
/// `--settings`, inline or a file, else the one in the settings file, since the run keeps every key
/// of that file which `settings` does not name.
pub(crate) fn model(home: &Path, settings: Option<&str>) -> Option<String> {
    let named = match settings {
        Some(inline) if inline.trim_start().starts_with('{') => model_in(inline)?,
        Some(file) => model_in(&fs::read_to_string(file).ok()?)?,
        None => None,
    };
    named.or_else(|| model_in(&fs::read_to_string(home.join(SETTINGS)).ok()?)?)
}

/// The model that settings written as `text` name, if any. None where they cannot be read.
fn model_in(text: &str) -> Option<Option<String>> {
    let settings: Value = serde_json::from_str(text.trim_start_matches('\u{feff}')).ok()?;
    let model = settings.get("model").and_then(Value::as_str);
    Some(model.map(str::to_owned))
}

/// The status line that the settings of the home folder `home` name, whose command writes the foot of
/// the screen: empty where they name none or turned it off. None where they cannot be read, and where
/// they have Antigravity use a key of the Gemini API, which has no limits that a status line is told.
pub(crate) fn status_line(home: &Path) -> Option<Map<String, Value>> {
    let text = match fs::read_to_string(home.join(SETTINGS)) {
        Ok(text) => text,
        Err(error) if error.kind() == ErrorKind::NotFound => return Some(Map::new()),
        Err(_) => return None,
    };
    let mut settings: Value = serde_json::from_str(text.trim_start_matches('\u{feff}')).ok()?;
    let settings = settings.as_object_mut()?;
    if settings.get("modelProvider").and_then(Value::as_str) == Some("gemini") {
        return None;
    }
    let mut line = match settings.remove("statusLine") {
        None | Some(Value::Null) => return Some(Map::new()),
        Some(Value::Object(line)) => line,
        Some(_) => return None,
    };
    let command = line.get("command").and_then(Value::as_str);
    let runs = command.is_some_and(|command| !command.trim().is_empty())
        && line.get("enabled") != Some(&Value::Bool(false));
    if !runs {
        line.clear();
    }
    Some(line)
}

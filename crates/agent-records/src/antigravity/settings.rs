//! What Antigravity's settings say of a run that has not started.

use serde_json::{Map, Value};
use std::{fs, io::ErrorKind, path::Path};

/// Where the settings lie in a home folder.
const SETTINGS: &str = ".gemini/antigravity-cli/settings.json";

/// The model a run of the home folder `home` starts with: the one `settings` names, the value of its
/// `--settings`, inline or a file, which takes the place of the settings file for the run, else the
/// one in that file.
pub(crate) fn model(home: &Path, settings: Option<&str>) -> Option<String> {
    let text = match settings {
        Some(inline) if inline.trim_start().starts_with('{') => inline.to_owned(),
        Some(file) => fs::read_to_string(file).ok()?,
        None => fs::read_to_string(home.join(SETTINGS)).ok()?,
    };
    let settings: Value = serde_json::from_str(&text).ok()?;
    settings.get("model")?.as_str().map(str::to_owned)
}

/// The status line that the settings of the home folder `home` name, whose command writes the foot of
/// the screen: empty where they name none or turned it off. None where they cannot be read.
pub(crate) fn status_line(home: &Path) -> Option<Map<String, Value>> {
    let text = match fs::read_to_string(home.join(SETTINGS)) {
        Ok(text) => text,
        Err(error) if error.kind() == ErrorKind::NotFound => return Some(Map::new()),
        Err(_) => return None,
    };
    let mut settings: Value = serde_json::from_str(text.trim_start_matches('\u{feff}')).ok()?;
    let mut line = match settings.as_object_mut()?.remove("statusLine") {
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

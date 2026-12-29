//! What Antigravity's settings say of a run that has not started.

use std::path::Path;

/// The model a run of the home folder `home` starts with: the one `settings` names, the value of its
/// `--settings`, inline or a file, which takes the place of the settings file for the run, else the
/// one in that file.
pub(crate) fn model(home: &Path, settings: Option<&str>) -> Option<String> {
    let text = match settings {
        Some(inline) if inline.trim_start().starts_with('{') => inline.to_owned(),
        Some(file) => std::fs::read_to_string(file).ok()?,
        None => std::fs::read_to_string(home.join(".gemini/antigravity-cli/settings.json")).ok()?,
    };
    let settings: serde_json::Value = serde_json::from_str(&text).ok()?;
    settings.get("model")?.as_str().map(str::to_owned)
}

//! Antigravity's question in a folder of ours. In the person's own each run starts every server they
//! set up there, those that are switched off and those of plugins too, and some stay behind when it
//! ends. A folder of ours names none, and holds no conversation that a run could go on with.

use serde::{Deserialize, de::IgnoredAny};
use std::{collections::BTreeMap, fs, io::ErrorKind, path::Path};

/// Names the folder to work in. In front of a command Antigravity knows it by this spelling alone.
const FOLDER: &str = "--gemini_dir";

/// The servers the person set up.
#[derive(Deserialize)]
struct Servers {
    #[serde(default, rename = "mcpServers")]
    set_up: BTreeMap<String, IgnoredAny>,
}

/// What stands in front of the question: the folder `ours`, the file `log` for the run's log, and the
/// settings in `home`, the person's own folder, which say how they sign in. None where a path is no
/// text.
#[must_use]
pub fn arguments(ours: &Path, log: &Path, home: &Path) -> Option<Vec<String>> {
    let text = |path: &Path| path.to_str().map(str::to_owned);
    let mut arguments = vec![FOLDER.into(), text(ours)?, "--log-file".into(), text(log)?];
    let settings = home.join("settings.json");
    if settings.is_file() {
        arguments.extend(["--settings".into(), text(&settings)?]);
    }
    Some(arguments)
}

/// Whether Antigravity cannot be told to work in another folder, by its `exit_code` and what it
/// `complained` of: it names an option that it does not know, and ends before it does anything.
#[must_use]
pub fn refused(exit_code: Option<i32>, complained: &str) -> bool {
    exit_code == Some(2) && complained.contains(FOLDER.trim_start_matches('-'))
}

/// Whether a question in `home`, the person's own folder, starts programs of theirs. What cannot be
/// read may name some.
#[must_use]
pub fn starts_programs(home: &Path) -> bool {
    let Some(folder) = home.parent() else {
        return true;
    };
    let config = folder.join("config");
    let servers = match fs::read_to_string(config.join("mcp_config.json")) {
        // Antigravity makes the file itself, with nothing in it.
        Ok(text) if text.trim().is_empty() => false,
        Ok(text) => serde_json::from_str::<Servers>(&text)
            .map_or(true, |servers| !servers.set_up.is_empty()),
        Err(error) => error.kind() != ErrorKind::NotFound,
    };
    let plugins = || match fs::read_dir(config.join("plugins")) {
        Ok(mut plugins) => {
            plugins.any(|plugin| plugin.map_or(true, |plugin| plugin.path().is_dir()))
        }
        Err(error) => error.kind() != ErrorKind::NotFound,
    };
    // Such a file names plugins that lie elsewhere.
    let lists = [&config, &folder.with_file_name(".agents")];
    let listed = || {
        let mut lists = lists.iter().map(|list| list.join("plugins.json"));
        lists.any(|list| !matches!(list.try_exists(), Ok(false)))
    };
    servers || plugins() || listed()
}

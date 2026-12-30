//! Has the Claude Code of a terminal hand over what it was told of its plan's limits, so that nobody
//! has to be asked for them.
//!
//! Claude Code loads the plugins in the folders `CLAUDE_CODE_PLUGIN_DIRS` names, for one process
//! alone. A terminal starts with the folder of Orchbee's own plugin (`claude-code-limits/`) in front
//! of those the person names themselves, and nothing is written into the settings of Claude Code. The
//! plugin writes one file for each configuration folder and model, which `orchbee-files` reads.
//!
//! An organization that manages Claude Code can forbid such folders, and then Claude Code does not
//! start with one. So the folder is named nowhere on a machine that has any settings of an
//! organization: whether they exist is all that is looked at. It is named nowhere either when its
//! files cannot be laid down in time, since no terminal waits or fails for them.
use crate::bounded_helper::HelperPool;
use orchbee_local_runtime::{DataRoot, PrivateCache};
use orchbee_terminal_protocol::LaunchEnvironmentEntry;
use std::{
    env, fs, io,
    path::{Path, PathBuf},
    thread,
    time::Duration,
};

#[cfg(all(unix, not(target_os = "macos")))]
mod linux;
#[cfg(target_os = "macos")]
mod macos;
#[cfg(windows)]
mod windows;
#[cfg(all(unix, not(target_os = "macos")))]
use self::linux as platform;
#[cfg(target_os = "macos")]
use self::macos as platform;
#[cfg(windows)]
use self::windows as platform;

const VARIABLE: &str = "CLAUDE_CODE_PLUGIN_DIRS";
const SEPARATOR: &str = if cfg!(windows) { ";" } else { ":" };

/// One file of the plugin.
struct PluginFile {
    folder: &'static str,
    /// The name of the file without its extension.
    record: &'static str,
    name: &'static str,
    content: &'static str,
}

const PLUGIN: [PluginFile; 3] = [
    PluginFile {
        folder: ".claude-plugin",
        record: "plugin",
        name: "plugin.json",
        content: include_str!("../claude-code-limits/.claude-plugin/plugin.json"),
    },
    PluginFile {
        folder: "hooks",
        record: "hooks",
        name: "hooks.json",
        content: include_str!("../claude-code-limits/hooks/hooks.json"),
    },
    PluginFile {
        folder: "hooks",
        record: "register",
        name: "register.ts",
        content: include_str!("../claude-code-limits/hooks/register.ts"),
    },
];
const MAXIMUM_FILE_BYTES: usize = 64 * 1024;

/// How long the start of a terminal waits for the plugin at most.
const DEADLINE: Duration = Duration::from_millis(500);
/// Starts that wait for a file system that does not answer; further ones go on without the plugin.
static STARTS: HelperPool = HelperPool::new(2);
/// How often, and how far apart, a file is tried that another process lays down at the moment.
const TRIES: usize = 10;
const GAP: Duration = Duration::from_millis(20);

/// Names the plugin in the environment a terminal starts with, unless `wanted` is false.
pub(crate) fn settle(environment: &mut Vec<LaunchEnvironmentEntry>, wanted: bool) {
    let plugin = if wanted {
        STARTS.run("claude-code-limits", DEADLINE, plugin).flatten()
    } else {
        None
    };
    let named = environment.iter().position(|entry| is_named(&entry.name));
    let before = match named {
        Some(at) => environment[at].value.clone(),
        None => platform::inherited(VARIABLE),
    };
    let value = folders(plugin.as_deref(), before.as_deref());
    if value == before {
        return;
    }
    let entry = LaunchEnvironmentEntry {
        name: VARIABLE.into(),
        value,
    };
    match named {
        Some(at) => environment[at] = entry,
        None => environment.push(entry),
    }
}

/// `plugin` in front of the folders `before` names. The plugin of another Orchbee is left out: a
/// Session started in a terminal of that one inherits it.
fn folders(plugin: Option<&str>, before: Option<&str>) -> Option<String> {
    let theirs = before
        .unwrap_or_default()
        .split(SEPARATOR)
        .filter(|folder| !folder.is_empty() && !DataRoot::is_claude_code_limits(Path::new(folder)));
    let folders: Vec<&str> = plugin.into_iter().chain(theirs).collect();
    (!folders.is_empty()).then(|| folders.join(SEPARATOR))
}

fn is_named(name: &str) -> bool {
    if cfg!(windows) {
        name.eq_ignore_ascii_case(VARIABLE)
    } else {
        name == VARIABLE
    }
}

/// The folder of the plugin with every file in place, where Claude Code may load it.
fn plugin() -> Option<String> {
    if is_managed() {
        return None;
    }
    let root = DataRoot::resolve(|name| env::var_os(name)).ok()?;
    let folder = lay_down(&root).ok()?;
    let folder = folder.into_os_string().into_string().ok()?;
    (!folder.contains(SEPARATOR)).then_some(folder)
}

fn lay_down(root: &DataRoot) -> io::Result<PathBuf> {
    // Claude Code creates its files here; a folder it had to create would not be private.
    PrivateCache::prepare(&root.told_limits())?;
    let plugin = root.claude_code_limits();
    for file in &PLUGIN {
        place(&plugin, file)?;
    }
    // Claude Code writes through no link, and the data root may be one.
    if cfg!(unix) {
        fs::canonicalize(plugin)
    } else {
        Ok(plugin)
    }
}

/// Writes `file` unless it lies there as it should. Claude Code watches the folder while it runs, so
/// a file that is right is left alone and the lock lies outside.
fn place(plugin: &Path, file: &PluginFile) -> io::Result<()> {
    let folder = plugin.join(file.folder);
    let locks = plugin.parent().ok_or(io::ErrorKind::InvalidInput)?;
    for _ in 0..TRIES {
        // One that cannot be read is replaced, or that fails and says why.
        let found = PrivateCache::read_existing(&folder, file.name, MAXIMUM_FILE_BYTES);
        if matches!(found, Ok(Some(found)) if found == file.content.as_bytes()) {
            return Ok(());
        }
        match PrivateCache::acquire_with_lock_in(&folder, file.record, locks) {
            Ok(mut cache) => return cache.replace(file.name, file.content.as_bytes()),
            Err(error) if error.kind() == io::ErrorKind::WouldBlock => thread::sleep(GAP),
            Err(error) => return Err(error),
        }
    }
    Err(io::ErrorKind::WouldBlock.into())
}

/// Whether an organization's settings for Claude Code exist on this machine, or in a folder where
/// Claude Code keeps those it was sent.
fn is_managed() -> bool {
    platform::is_managed()
        || configuration_folders()
            .iter()
            .any(|folder| exists(&folder.join("remote-settings.json")))
}

fn configuration_folders() -> Vec<PathBuf> {
    let named = env::var_os("CLAUDE_CONFIG_DIR").map(PathBuf::from);
    let home = env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" });
    let beside = home.and_then(|home| fs::read_dir(home).ok());
    let beside = beside.into_iter().flatten().flatten().filter(|entry| {
        entry
            .file_name()
            .to_str()
            .is_some_and(|name| name == ".claude" || name.starts_with(".claude-"))
    });
    named
        .into_iter()
        .chain(beside.map(|entry| entry.path()))
        .collect()
}

/// What cannot be looked at counts as there.
fn exists(path: &Path) -> bool {
    fs::symlink_metadata(path).map_or_else(
        |error| {
            !matches!(
                error.kind(),
                io::ErrorKind::NotFound | io::ErrorKind::NotADirectory
            )
        },
        |_| true,
    )
}

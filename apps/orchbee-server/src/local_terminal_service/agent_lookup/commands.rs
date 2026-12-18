//! agy's `/` commands: those built into its release, from data compiled into the Server, then the
//! person's own, found where agy finds them on this computer. A file is read only to the end of its
//! front matter, at most 8 KiB, for the command's name, description and argument hint; no body is
//! read. A list is kept a minute for the same folder.
use std::collections::BTreeMap;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock, PoisonError};
use std::time::{Duration, Instant};

use orchbee_workbench_protocol::{
    AgentCommandKind as Kind, AgentCommandList, AgentLookupCommand, WorkbenchDirectoryPath,
    agent_command_name,
};

/// The built-in commands of agy releases, in their menu's order.
const BUILT_IN: &str = include_str!("../../../resources/agent-interface/antigravity-commands.toml");
/// How long a list stands.
const KEEP: Duration = Duration::from_secs(60);
/// The most of a command file read for its front matter.
const FRONT_MATTER_BYTES: u64 = 8 * 1024;
/// The folders, beside the folder and each parent up to its repository's root, that hold a
/// project's customizations.
const PROJECT_ROOTS: [&str; 4] = [".agents", ".agent", "_agents", "_agent"];

#[derive(Default)]
pub(in crate::local_terminal_service) struct CommandCache(Mutex<Option<Kept>>);

struct Kept {
    folder: Option<WorkbenchDirectoryPath>,
    at: Instant,
    list: AgentCommandList,
}

#[derive(serde::Deserialize)]
struct Releases {
    release: Vec<Release>,
}

#[derive(serde::Deserialize)]
struct Release {
    commands: Vec<String>,
}

impl CommandCache {
    /// agy's commands, with the person's own in `folder` on this computer; for another machine,
    /// only the built-in ones, as a partial list.
    pub(in crate::local_terminal_service) fn agy(
        &self,
        folder: Option<&WorkbenchDirectoryPath>,
    ) -> AgentCommandList {
        let mut kept = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        if let Some(kept) = kept.as_ref()
            && kept.folder.as_ref() == folder
            && kept.at.elapsed() < KEEP
        {
            return kept.list.clone();
        }
        let list = list(folder);
        *kept = Some(Kept {
            folder: folder.cloned(),
            at: Instant::now(),
            list: list.clone(),
        });
        list
    }
}

fn built_in() -> &'static [String] {
    static NAMES: OnceLock<Vec<String>> = OnceLock::new();
    NAMES.get_or_init(|| {
        toml::from_str::<Releases>(BUILT_IN)
            .ok()
            .and_then(|releases| releases.release.into_iter().next_back())
            .map(|release| release.commands)
            .unwrap_or_default()
    })
}

fn list(folder: Option<&WorkbenchDirectoryPath>) -> AgentCommandList {
    let mut commands: Vec<AgentLookupCommand> = built_in()
        .iter()
        .map(|name| AgentLookupCommand {
            name: name.clone(),
            argument_hint: None,
            kind: Kind::BuiltIn,
            description: None,
        })
        .collect();
    let Some(folder) = folder else {
        return AgentCommandList {
            commands,
            partial: true,
        };
    };
    let mut own = Own::default();
    if let Some(home) = std::env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" }) {
        own.find(Path::new(&home), Path::new(folder.as_str()));
    } else {
        own.partial = true;
    }
    let taken: Vec<String> = commands
        .iter()
        .map(|command| command.name.clone())
        .collect();
    for (name, command) in own.found {
        if commands.len() == orchbee_workbench_protocol::MAXIMUM_AGENT_LOOKUP_COMMANDS {
            own.partial = true;
            break;
        }
        if !taken.contains(&name) {
            commands.push(command);
        }
    }
    AgentCommandList {
        commands,
        partial: own.partial,
    }
}

/// The person's own commands by name; the first found keeps a name.
#[derive(Default)]
struct Own {
    found: BTreeMap<String, AgentLookupCommand>,
    partial: bool,
}

impl Own {
    fn find(&mut self, home: &Path, folder: &Path) {
        let project = project_roots(folder);
        // A nearer project folder wins a skill's name, and agy's home wins over `~/.agents`.
        for root in &project {
            self.skills(&root.join("skills"), Kind::Skill);
        }
        let config = home.join(".gemini").join("config");
        self.skills(&config.join("skills"), Kind::Skill);
        self.skills(&home.join(".agents").join("skills"), Kind::Skill);
        self.plugins(&config);
        for root in &project {
            self.workflows(&root.join("workflows"));
        }
        self.workflows(&config.join("global_workflows"));
        self.workflows(&config.join("workflows"));
        // Entries such a file names elsewhere are not followed.
        let registered = ["skills.json", "plugins.json", "workflows.json"];
        if project
            .iter()
            .chain([&config, &home.join(".agents")])
            .any(|root| registered.iter().any(|file| root.join(file).is_file()))
        {
            self.partial = true;
        }
    }

    /// Each `<skill>/SKILL.md` under `root`.
    fn skills(&mut self, root: &Path, kind: Kind) {
        for directory in entries(root).into_iter().filter(|path| path.is_dir()) {
            let file = directory.join("SKILL.md");
            if file.is_file() {
                self.add(&file, &directory, kind);
            }
        }
    }

    /// The skills of each enabled plugin under agy's configuration: on unless `config.json` turns
    /// it off by its folder's name, or its own `plugin.json` ships it off.
    fn plugins(&mut self, config: &Path) {
        let settings = std::fs::read_to_string(config.join("config.json"))
            .ok()
            .and_then(|text| serde_json::from_str::<serde_json::Value>(&text).ok());
        for plugin in entries(&config.join("plugins"))
            .into_iter()
            .filter(|path| path.is_dir())
        {
            let manifest = [
                "plugin.json",
                ".antigravity-plugin/plugin.json",
                ".gemini-plugin/plugin.json",
            ]
            .iter()
            .map(|file| plugin.join(file))
            .find(|file| file.is_file());
            let Some(manifest) = manifest else {
                continue;
            };
            let name = plugin
                .file_name()
                .and_then(|name| name.to_str())
                .unwrap_or_default();
            let switched = settings.as_ref().and_then(|settings| {
                settings
                    .get("plugins")?
                    .get(name)?
                    .get("enabled")?
                    .as_bool()
            });
            let shipped_off = std::fs::read_to_string(&manifest)
                .ok()
                .and_then(|text| serde_json::from_str::<serde_json::Value>(&text).ok())
                .and_then(|manifest| manifest.get("disabled")?.as_bool())
                .unwrap_or(false);
            if switched.unwrap_or(!shipped_off) {
                self.skills(&plugin.join("skills"), Kind::Plugin);
            }
        }
    }

    /// Each `*.md` under `root`, as a command of the person's.
    fn workflows(&mut self, root: &Path) {
        for file in entries(root) {
            if file.is_file() && file.extension().is_some_and(|extension| extension == "md") {
                let named = file.with_extension("");
                self.add(&file, &named, Kind::UserCommand);
            }
        }
    }

    /// The command `file` describes, named by its front matter, else by `named`'s last part.
    fn add(&mut self, file: &Path, named: &Path, kind: Kind) {
        let Some(matter) = front_matter(file) else {
            self.partial = true;
            return;
        };
        if matter
            .get("disable-slash-command")
            .is_some_and(|value| value == "true")
        {
            return;
        }
        let name = matter
            .get("name")
            .cloned()
            .or_else(|| named.file_name()?.to_str().map(str::to_owned));
        let Some(name) = name.filter(|name| agent_command_name(name)) else {
            return;
        };
        let bounded = |key: &str, limit: usize| {
            matter
                .get(key)
                .filter(|value| !value.trim().is_empty() && value.len() <= limit)
                .filter(|value| !value.chars().any(char::is_control))
                .cloned()
        };
        self.found
            .entry(name.clone())
            .or_insert(AgentLookupCommand {
                name,
                argument_hint: bounded(
                    "argument-hint",
                    orchbee_workbench_protocol::MAXIMUM_AGENT_COMMAND_HINT_BYTES,
                ),
                kind,
                description: bounded(
                    "description",
                    orchbee_workbench_protocol::MAXIMUM_AGENT_COMMAND_DESCRIPTION_BYTES,
                ),
            });
    }
}

/// The customization folders of `folder` and each parent up to the repository's root, nearest
/// first; only the folder's own when it is in no repository.
fn project_roots(folder: &Path) -> Vec<PathBuf> {
    let mut roots = Vec::new();
    let in_repository = folder
        .ancestors()
        .any(|ancestor| ancestor.join(".git").exists());
    for ancestor in folder.ancestors() {
        roots.extend(PROJECT_ROOTS.iter().map(|name| ancestor.join(name)));
        if !in_repository || ancestor.join(".git").exists() {
            break;
        }
    }
    roots
}

/// The entries of `root` in name order; none where it cannot be read.
fn entries(root: &Path) -> Vec<PathBuf> {
    let mut entries: Vec<PathBuf> = std::fs::read_dir(root)
        .map(|entries| entries.flatten().map(|entry| entry.path()).collect())
        .unwrap_or_default();
    entries.sort();
    entries
}

/// The keys of `file`'s front matter with their values, a block value's lines joined by spaces;
/// none when the file does not begin with one that ends within its first 8 KiB.
fn front_matter(file: &Path) -> Option<BTreeMap<String, String>> {
    let mut head = Vec::new();
    std::fs::File::open(file)
        .ok()?
        .take(FRONT_MATTER_BYTES)
        .read_to_end(&mut head)
        .ok()?;
    let text = String::from_utf8_lossy(&head);
    let mut lines = text.lines();
    if lines.next()?.trim_end() != "---" {
        return None;
    }
    let mut matter = BTreeMap::new();
    let mut current: Option<(String, Vec<String>)> = None;
    for line in lines {
        if line.trim_end() == "---" {
            if let Some((key, parts)) = current.take() {
                matter.insert(key, parts.join(" "));
            }
            return Some(matter);
        }
        let indented = line.starts_with([' ', '\t']);
        if indented {
            if let Some((_, parts)) = current.as_mut() {
                parts.push(line.trim().to_owned());
            }
            continue;
        }
        if let Some((key, parts)) = current.take() {
            matter.insert(key, parts.join(" "));
        }
        let Some((key, value)) = line.split_once(':') else {
            continue;
        };
        let value = value.trim();
        let value = if matches!(value, ">" | ">-" | "|" | "|-" | ">+" | "|+") {
            String::new()
        } else {
            unquote(value)
        };
        let parts = if value.is_empty() {
            Vec::new()
        } else {
            vec![value]
        };
        current = Some((key.trim().to_owned(), parts));
    }
    None
}

fn unquote(value: &str) -> String {
    for quote in ['"', '\''] {
        if let Some(inner) = value
            .strip_prefix(quote)
            .and_then(|rest| rest.strip_suffix(quote))
        {
            return inner.to_owned();
        }
    }
    value.to_owned()
}

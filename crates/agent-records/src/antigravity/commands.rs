//! The commands of a person's own that Antigravity's `/` takes in a folder: their skills, those of
//! their plugins and their workflows, found where Antigravity finds them. A file is read only to the
//! end of its front matter, at most 8 KiB, for the command's name, description and argument hint; no
//! body is read.

use orchbee_workbench_protocol::{
    AgentCommandKind as Kind, AgentCommandList, AgentLookupCommand,
    MAXIMUM_AGENT_COMMAND_DESCRIPTION_BYTES, MAXIMUM_AGENT_COMMAND_HINT_BYTES,
    MAXIMUM_AGENT_LOOKUP_COMMANDS, agent_command_name,
};
use std::{
    collections::BTreeMap,
    io::Read,
    path::{Path, PathBuf},
};

/// The most of a command file read for its front matter.
const FRONT_MATTER_BYTES: u64 = 8 * 1024;
/// The folders, beside the folder and each parent up to its repository's root, that hold a
/// project's customizations.
const PROJECT_ROOTS: [&str; 4] = [".agents", ".agent", "_agents", "_agent"];

/// The person's own commands in `folder`, by name, in the files of the home folder `home`.
pub(crate) fn own(home: &Path, folder: &Path) -> AgentCommandList {
    let mut own = Own::default();
    own.find(home, folder);
    AgentCommandList {
        partial: own.partial || own.found.len() > MAXIMUM_AGENT_LOOKUP_COMMANDS,
        commands: (own.found.into_values())
            .take(MAXIMUM_AGENT_LOOKUP_COMMANDS)
            .collect(),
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
                argument_hint: bounded("argument-hint", MAXIMUM_AGENT_COMMAND_HINT_BYTES),
                kind,
                description: bounded("description", MAXIMUM_AGENT_COMMAND_DESCRIPTION_BYTES),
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

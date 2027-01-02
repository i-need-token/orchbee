//! The repositories with Worktree settings of their own, as the Session's settings list them, and
//! the change that makes the bases typed in the form of a new branch their own defaults.
use orchbee_workbench_protocol::{
    SettingChange, SettingEntry, SettingEntryValue, SettingPath, SettingValue, SettingsFile,
    SettingsSnapshot, WorkbenchDirectoryPath, WorktreeReference, WorktreeRepositorySettings,
};

/// The structured key that holds the list, which an edit writes whole.
pub(super) const KEY: &str = "worktrees.repositories";

/// A base that the form of a new branch makes its repository's default once the worktree exists.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RepositoryDefault {
    /// The folder of the repository's main checkout.
    pub(super) repository: WorkbenchDirectoryPath,
    pub(super) base: WorktreeReference,
}

/// The repositories with settings of their own, as the newest settings list them.
#[derive(Default)]
pub(super) struct Repositories {
    entries: Vec<WorktreeRepositorySettings>,
    /// The Server names the list whole, and the file takes a change.
    changeable: bool,
}

impl Repositories {
    pub(super) fn of(settings: &SettingsSnapshot) -> Self {
        let diagnostics = &settings.diagnostics;
        // The reader sends no entry of a list it refuses for a mistake in it, and a change would
        // drop what the file says there.
        let refused = settings
            .worktree_repositories
            .as_ref()
            .is_none_or(Vec::is_empty)
            && settings.set.iter().any(|key| key.as_str() == KEY)
            && (diagnostics.omitted_count > 0
                || diagnostics.items.iter().any(|item| item.field == KEY));
        Self {
            changeable: settings.worktree_repositories.is_some()
                && !refused
                && matches!(
                    settings.file,
                    SettingsFile::Ok {} | SettingsFile::Missing {}
                ),
            entries: settings.worktree_repositories.clone().unwrap_or_default(),
        }
    }

    /// The settings of the repository whose main checkout is `repository`.
    pub(super) fn find(&self, repository: &str) -> Option<&WorktreeRepositorySettings> {
        self.entries.iter().find(|entry| entry.names(repository))
    }

    pub(super) const fn changeable(&self) -> bool {
        self.changeable
    }

    /// The one change that gives each of `defaults` to its repository and leaves everything else in
    /// the list as it is; none without any, and while the list cannot be changed.
    pub(super) fn with(&self, defaults: &[RepositoryDefault]) -> Option<SettingChange> {
        if !self.changeable || defaults.is_empty() {
            return None;
        }
        let mut entries: Vec<_> = self.entries.iter().map(entry).collect();
        for default in defaults {
            let repository = default.repository.as_str();
            let index = self
                .entries
                .iter()
                .position(|entry| entry.names(repository))
                .unwrap_or_else(|| {
                    entries.push(SettingEntry::from([("root".to_owned(), text(repository))]));
                    entries.len() - 1
                });
            entries[index].insert("base".to_owned(), text(default.base.as_str()));
        }
        Some(SettingChange::Set {
            key: SettingPath::parse(KEY).ok()?,
            value: SettingValue::Entries(entries),
        })
    }
}

/// `settings` as the file holds them: only what the person set.
fn entry(settings: &WorktreeRepositorySettings) -> SettingEntry {
    let mut entry = SettingEntry::from([("root".to_owned(), text(&settings.root))]);
    if let Some(base) = &settings.base {
        entry.insert("base".to_owned(), text(base.as_str()));
    }
    if let Some(path) = &settings.path {
        entry.insert("path".to_owned(), text(path.as_str()));
    }
    if !settings.after_create.is_empty() {
        entry.insert(
            "after_create".to_owned(),
            SettingEntryValue::List(settings.after_create.clone()),
        );
    }
    entry
}

fn text(value: &str) -> SettingEntryValue {
    SettingEntryValue::Text(value.to_owned())
}

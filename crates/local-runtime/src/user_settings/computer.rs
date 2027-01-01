//! How `config.toml` takes over the settings that belong to the computer and that each Session kept
//! for itself through release 0.1.0-beta.38.
//!
//! The first time, the computer gets what `default` had. Its own file says that, beside which
//! `config.toml` holds only older copies; while `default` has no file, `config.toml` says it already.
//! Where `default` has none of these settings, the Session whose file changed last gives its own. No
//! Session's file is changed, so an earlier release still finds its settings there.
//!
//! An earlier release may still run for `default`, or a person may go back to one, and change a
//! setting there. The record `internal/state/computer-settings.json` therefore holds what `default`
//! had, and a value that is another one since then is taken over as well.
//!
//! A reader takes over in memory what no write has brought yet, so what is in effect never depends
//! on a write. A starting Server writes it, and so does an edit before its own change.
use super::{
    LIMIT, Placed,
    document::{bring, edit_root, position, restore_in},
    lookup, place, placed, read_bytes,
    registry::{SettingKey, SettingOwner},
    table,
};
use crate::{DataRoot, PrivateCache, SessionName, StateRecord};
use serde::{Deserialize, Serialize};
use std::{fs, io, path::Path};
use toml_edit::DocumentMut;

const RECORD: StateRecord = StateRecord::ComputerSettings;
const RECORD_VERSION: u64 = 1;
/// Room for what a whole settings file says, spelled as JSON.
const RECORD_LIMIT: usize = 2 * LIMIT as usize;

/// The settings that were the computer's from the start. An earlier release read them in no
/// Session's file either.
pub(super) const ALWAYS_THE_COMPUTERS: [&str; 3] =
    ["general.language", "update.channel", "update.automatic"];

/// Whether `setting` is the computer's and may still stand in a Session's file, where only an
/// earlier release reads it.
pub(super) fn moved(setting: &SettingKey) -> bool {
    setting.owner == SettingOwner::Device && !ALWAYS_THE_COMPUTERS.contains(&setting.path)
}

/// `config.toml` with what it has to take over.
pub(super) struct Computer {
    /// Its text; `None` while there is no file and nothing to take over.
    pub(super) text: Option<Vec<u8>>,
    /// The record that goes with the text, when it is not the one kept.
    pub(super) record: Option<Vec<u8>>,
}

/// Reads `config.toml` through `config` and takes over what it does not say yet. A file or a record
/// that cannot be used leaves it as it is until it can.
///
/// # Errors
/// Returns the failure of `config`.
pub(super) fn read<E>(
    root: &DataRoot,
    config: impl FnOnce() -> Result<Option<Vec<u8>>, E>,
) -> Result<Computer, E> {
    // A writer changes `config.toml` before the record. Read in the other order, either the change
    // is seen or the same is taken over again.
    let sources = Sources::read(root);
    let text = config()?;
    let taken = sources
        .and_then(|sources| sources.taken_over(&File::parse(text.as_deref().unwrap_or_default())?));
    Ok(match taken {
        None => Computer { text, record: None },
        Some((None, record)) => Computer { text, record },
        Some((Some(text), record)) => Computer {
            text: Some(text.into_bytes()),
            record,
        },
    })
}

/// Keeps `record`, whose text `config.toml` holds by now, under the lock of every settings write.
pub(super) fn remember(root: &DataRoot, record: &[u8]) -> io::Result<()> {
    PrivateCache::acquire_waiting(&root.state(), RECORD.name())?.replace(RECORD.file_name(), record)
}

#[derive(Deserialize, Serialize)]
struct Record {
    version: u64,
    /// The settings `default` had when `config.toml` last took over.
    default: toml::Table,
}

/// The settings `default` had when `config.toml` last took over; `None` while it never did.
fn remembered(root: &DataRoot) -> io::Result<Option<toml::Table>> {
    let Some(bytes) = PrivateCache::read_existing(&root.state(), RECORD.file_name(), RECORD_LIMIT)?
    else {
        return Ok(None);
    };
    let record: Record = serde_json::from_slice(&bytes)?;
    if record.version != RECORD_VERSION {
        return Err(io::ErrorKind::InvalidData.into());
    }
    Ok(Some(record.default))
}

/// A settings file that parses, its values beside its text.
struct File {
    table: toml::Table,
    text: DocumentMut,
}

impl File {
    fn parse(bytes: &[u8]) -> Option<Self> {
        if bytes.len() as u64 > LIMIT {
            return None;
        }
        Some(Self {
            table: table(bytes).ok()?,
            text: std::str::from_utf8(bytes).ok()?.parse().ok()?,
        })
    }

    /// The file at `path`, `None` within while there is none.
    fn read(path: &Path) -> Option<Option<Self>> {
        match read_bytes(path, false).ok()? {
            None => Some(None),
            Some(bytes) => Self::parse(&bytes).map(Some),
        }
    }

    /// What it says of the settings that [`moved`], in its own order.
    fn moved(&self) -> Vec<Placed<'_>> {
        let mut found = placed(&self.table);
        found.retain(|key| moved(key.setting));
        found.sort_by_cached_key(|key| position(self.text.as_item(), &key.segments));
        found
    }

    fn says(&self, key: &Placed<'_>) -> bool {
        lookup(&self.table, &key.segments) == Some(key.value)
    }
}

/// Where the settings of the computer may still come from.
struct Sources {
    remembered: Option<toml::Table>,
    /// The file of `default`.
    default: Option<File>,
    /// The file that counts where `default` never had one of these settings.
    other: Option<File>,
}

impl Sources {
    fn read(root: &DataRoot) -> Option<Self> {
        let remembered = remembered(root).ok()?;
        let default = File::read(&root.session_config_file(&SessionName::default_session()))?;
        let unset = default.as_ref().is_none_or(|file| file.moved().is_empty());
        let other = (remembered.is_none() && unset).then(|| last_changed(root));
        Some(Self {
            remembered,
            default,
            other: other.flatten(),
        })
    }

    /// The file `config` takes from, `None` where it says itself what `default` had.
    fn source(&self, config: &File) -> Option<&File> {
        if self.remembered.is_none() && self.default.is_none() && !config.moved().is_empty() {
            return None;
        }
        self.other.as_ref().or(self.default.as_ref())
    }

    /// The text of `config` with what it takes over, when that changes it, and the record that goes
    /// with it, when that is another one. `None` when the text would not say what it has to.
    fn taken_over(&self, config: &File) -> Option<(Option<String>, Option<Vec<u8>>)> {
        let source = self.source(config);
        let mut wanted = source.map(File::moved).unwrap_or_default();
        let mut stale = Vec::new();
        match (&self.remembered, source) {
            (Some(had), _) => {
                wanted.retain(|key| lookup(had, &key.segments) != Some(key.value));
            }
            // A setting `default` has since restored must not come back from an older copy.
            (None, Some(source)) => {
                stale = config.moved();
                stale.retain(|key| lookup(&source.table, &key.segments).is_none());
            }
            (None, None) => {}
        }
        wanted.retain(|key| !config.says(key));
        let after = match source {
            Some(source) if !wanted.is_empty() || !stale.is_empty() => {
                let mut text = config.text.clone();
                for key in &stale {
                    restore_in(text.as_item_mut(), &key.segments);
                }
                edit_root(&mut text, |root, leading| {
                    wanted.iter().try_for_each(|key| {
                        bring(root, source.text.as_item(), &key.segments, leading)
                    })
                })
                .ok()?;
                // Nobody looks for a lost setting again once the record is kept.
                let after = File::parse(text.to_string().as_bytes())?;
                if !wanted.iter().all(|key| after.says(key))
                    || stale.iter().any(|key| after.says(key))
                {
                    return None;
                }
                Some(after)
            }
            _ => None,
        };
        let had = self.default.as_ref().or(after.as_ref()).unwrap_or(config);
        let mut default = toml::Table::new();
        for key in had.moved() {
            place(&mut default, &key.segments, key.value.clone());
        }
        let record = if self.remembered.as_ref() == Some(&default) {
            None
        } else {
            let version = RECORD_VERSION;
            Some(serde_json::to_vec_pretty(&Record { version, default }).ok()?)
        };
        Some((after.map(|after| after.text.to_string()), record))
    }
}

/// The file of the Session that changed last, of those that say one of the settings that [`moved`].
fn last_changed(root: &DataRoot) -> Option<File> {
    let mut files: Vec<_> = fs::read_dir(root.sessions())
        .ok()?
        .filter_map(|folder| {
            let session = SessionName::parse(folder.ok()?.file_name().to_str()?).ok()?;
            let path = root.session_config_file(&session);
            Some((fs::metadata(&path).ok()?.modified().ok()?, path))
        })
        .collect();
    files.sort_by(|(left, _), (right, _)| right.cmp(left));
    files
        .iter()
        .filter_map(|(_, path)| File::read(path)?)
        .find(|file| !file.moved().is_empty())
}

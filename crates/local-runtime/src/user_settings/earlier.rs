//! How the computer took over the settings each Session used to keep.
//!
//! [`SettingKey::moved`] marks the keys that a Session's file held before the computer did. Until
//! the computer has its own, every Session reads them from `sessions/default/config.toml`: when
//! `default` made that file, `config.toml` kept the values it had then so that an earlier release
//! could still read them, and only `default`'s file followed what the person changed since. A
//! computer whose `default` has no file reads them from `config.toml`, where they still are.
//!
//! The first edit of a moved key copies them all from `default`'s file into `config.toml` with the
//! change, then writes the record `internal/state/computer-settings.json`. From then on
//! `config.toml` alone holds them. The record comes second, so a write that stops between the two
//! leaves every reader on `default`'s file and the next edit starts over from it. `default`'s file
//! stays as it was for an earlier release. A file that `default` starts in this release takes a copy
//! of the moved keys for the same reason, and the record is written before it, so the computer never
//! reads them there.
//!
//! Until then the person may have written a moved key into `config.toml` by hand, where it does
//! nothing. The reader reports it, and the edit that brings `default`'s keys keeps a copy of the
//! `config.toml` they replace ([`outvoted`]).
use super::{
    SettingsError, registered_default,
    registry::{SettingKey, find_setting},
    unknown_field,
};
use crate::{DataRoot, SessionName, StateRecord};
use std::{io, path::PathBuf};

/// Where the computer's moved settings are until it has its own.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct EarlierSettings {
    /// `sessions/default/config.toml`.
    pub file: PathBuf,
    /// The record that says `config.toml` holds them.
    pub record: PathBuf,
}

impl EarlierSettings {
    pub(super) fn new(root: &DataRoot) -> Self {
        Self {
            file: root.session_config_file(&SessionName::default_session()),
            record: root.state().join(StateRecord::ComputerSettings.file_name()),
        }
    }

    /// Whether `config.toml` holds the moved keys for good.
    ///
    /// # Errors
    /// Returns `io-error` when the record can be neither found nor ruled out.
    pub(super) fn adopted(&self) -> Result<bool, SettingsError> {
        match std::fs::symlink_metadata(&self.record) {
            Ok(_) => Ok(true),
            Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(false),
            Err(_) => Err(SettingsError::new("file", "io-error")),
        }
    }
}

/// One registered key a settings file sets. A structured key counts as a whole.
pub(super) struct Placed<'a> {
    /// Where the key is, one segment per table level.
    pub(super) segments: Vec<&'a str>,
    pub(super) setting: &'static SettingKey,
    pub(super) value: &'a toml::Value,
}

impl Placed<'_> {
    /// The key as diagnostics name it.
    pub(super) fn field(&self) -> String {
        self.segments.iter().fold(String::new(), |parent, segment| {
            unknown_field(&parent, segment)
        })
    }
}

/// The moved keys that `device`, the table of `config.toml`, sets to something other than what
/// `effective` gives them, by its own value or by the default of a key it leaves out.
pub(super) fn outvoted<'a>(device: &'a toml::Table, effective: &toml::Table) -> Vec<Placed<'a>> {
    let held = placed(effective, |setting| setting.moved);
    let mut found = placed(device, |setting| setting.moved);
    found.retain(
        |key| match held.iter().find(|held| held.segments == key.segments) {
            Some(held) => held.value != key.value,
            None => !registered_default(&key.segments, key.value),
        },
    );
    found
}

/// Every registered key that `table` sets and `wanted` accepts.
pub(super) fn placed(table: &toml::Table, wanted: impl Fn(&SettingKey) -> bool) -> Vec<Placed<'_>> {
    fn walk<'a>(table: &'a toml::Table, parent: &[&'a str], found: &mut Vec<Placed<'a>>) {
        for (key, value) in table {
            let segments = [parent, &[key.as_str()][..]].concat();
            match (find_setting(&segments), value) {
                (Some(setting), _) => found.push(Placed {
                    segments,
                    setting,
                    value,
                }),
                (None, toml::Value::Table(child)) => walk(child, &segments, found),
                (None, _) => {}
            }
        }
    }
    let mut found = Vec::new();
    walk(table, &[], &mut found);
    found.retain(|placed| wanted(placed.setting));
    found
}

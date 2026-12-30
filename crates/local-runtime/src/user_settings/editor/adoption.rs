//! The text and the record of the computer taking over the settings its Sessions kept, as
//! [`super::super::earlier`] describes it, and what is left for a Session's own file.
use super::{
    super::{
        earlier::{EarlierSettings, Placed, outvoted, placed},
        registry::{SettingKey, SettingOwner},
        table,
    },
    SettingsEditError, commented, io_failure, noted, restore_in,
};
use crate::{DataRoot, PrivateCache, StateRecord, record_migration::keep_copy};
use std::io;
use toml_edit::{DocumentMut, InlineTable, Item, Table, TableLike, Value};

/// What the record holds. Its presence alone says that the computer has its own settings.
const RECORD: &[u8] = b"{\n  \"version\": 1\n}\n";

/// Records that `config.toml` holds the moved keys for good, under the held `internal/config.lock`.
pub(super) fn record(earlier: &EarlierSettings) -> Result<(), SettingsEditError> {
    let record = StateRecord::ComputerSettings;
    earlier
        .record
        .parent()
        .ok_or(io::ErrorKind::InvalidInput.into())
        .and_then(|folder| PrivateCache::acquire(folder, record.name()))
        .and_then(|mut writer| writer.replace(record.file_name(), RECORD))
        .map_err(io_failure)
}

/// `bytes` without the computer's keys, comments of the rest included: what a copy of a Session's
/// settings takes.
pub(super) fn session_keys(bytes: Vec<u8>) -> Vec<u8> {
    without(bytes, |setting| setting.owner == SettingOwner::Device)
}

/// `bytes`, the text of `config.toml`, as the first file of a Session that read its keys there. It
/// keeps the keys the computer took over, which only an earlier release reads in a Session's file:
/// without them that release would show the defaults.
pub(super) fn first_file(bytes: Vec<u8>) -> Vec<u8> {
    without(bytes, |setting| {
        setting.owner == SettingOwner::Device && !setting.moved
    })
}

/// `bytes` without the keys `unwanted` accepts. A file that does not parse stays as it is, so the
/// edit refuses it as it refuses any such file.
fn without(bytes: Vec<u8>, unwanted: impl Fn(&SettingKey) -> bool) -> Vec<u8> {
    let (Ok(table), Some(mut document)) = (table(&bytes), document(&bytes)) else {
        return bytes;
    };
    for key in placed(&table, unwanted) {
        restore_in(document.as_table_mut(), &key.segments, false);
    }
    document.to_string().into_bytes()
}

/// Keeps a copy of `config.toml`, whose bytes are `replaced`, when `adopted` changes a moved key it
/// sets: the person may have written it there. `internal/backups/<date>-computer-settings/` holds
/// the copy.
///
/// # Errors
/// Returns the failure to write the copy, and the edit then leaves `config.toml` as it is.
pub(super) fn keep_replaced(
    root: &DataRoot,
    replaced: &[u8],
    adopted: &[u8],
) -> Result<(), SettingsEditError> {
    let (Ok(before), Ok(after)) = (table(replaced), table(adopted)) else {
        return Ok(());
    };
    if outvoted(&before, &after).is_empty() {
        return Ok(());
    }
    keep_copy(root, "computer-settings", &root.config_file(), replaced)
        .map(drop)
        .map_err(io_failure)
}

/// `config.toml` with the moved keys as `earlier`, the bytes of `default`'s file, sets them: each
/// with its comments, and none that only `config.toml` still had. A `config.toml` that does not
/// parse stays as it is, so the edit refuses it.
///
/// # Errors
/// Refuses an `earlier` that does not parse, and a result that would not hold every moved key as
/// `earlier` sets it.
pub(super) fn adopt(
    device: Option<Vec<u8>>,
    earlier: &[u8],
) -> Result<Option<Vec<u8>>, SettingsEditError> {
    let earlier_table = table(earlier).map_err(SettingsEditError::Syntax)?;
    let bytes = device.as_deref().unwrap_or_default();
    let (Ok(device_table), Some(mut adopted), Some(source)) =
        (table(bytes), document(bytes), document(earlier))
    else {
        return Ok(device);
    };
    let moved = placed(&earlier_table, |setting| setting.moved);
    for stale in placed(&device_table, |setting| setting.moved) {
        if moved.iter().all(|key| key.segments != stale.segments) {
            restore_in(adopted.as_table_mut(), &stale.segments, true);
        }
    }
    for key in &moved {
        bring(
            adopted.as_table_mut(),
            source.as_table(),
            &key.segments,
            false,
        );
    }
    let mut text = adopted.to_string();
    if bytes.is_empty() {
        text = text.trim_start_matches('\n').to_owned();
    }
    // Once the record is written nothing reads `earlier` again, so nothing may be missing here.
    let result = table(text.as_bytes()).map_err(SettingsEditError::Syntax)?;
    let kept = placed(&result, |setting| setting.moved);
    let same = |key: &Placed<'_>| {
        kept.iter()
            .any(|kept| kept.segments == key.segments && kept.value == key.value)
    };
    if kept.len() != moved.len() || !moved.iter().all(same) {
        return Err(SettingsEditError::Io(io::ErrorKind::InvalidData));
    }
    Ok(Some(text.into_bytes()))
}

fn document(bytes: &[u8]) -> Option<DocumentMut> {
    std::str::from_utf8(bytes).ok()?.parse().ok()
}

/// Places the key at `segments` of `source` into `target`, which is an inline table when `inline`
/// says so. A key that already has the value keeps its line in `target`; another takes the line of
/// `source`, but for a comment that only `target` has. A value on the way that is not a table gives
/// way to one.
fn bring(target: &mut dyn TableLike, source: &dyn TableLike, segments: &[&str], inline: bool) {
    let Some((first, rest)) = segments.split_first() else {
        return;
    };
    let Some((key, item)) = source.get_key_value(first) else {
        return;
    };
    if !rest.is_empty() {
        let Some(child) = item.as_table_like() else {
            return;
        };
        let missing = || {
            if inline || item.is_inline_table() {
                return Item::Value(Value::InlineTable(InlineTable::new()));
            }
            let mut table = Table::new();
            if let Some(header) = item.as_table() {
                table.set_implicit(header.is_implicit());
                table.set_dotted(header.is_dotted());
                if commented(item)
                    && let Some(prefix) = header.decor().prefix().and_then(|raw| raw.as_str())
                {
                    let prefix = format!("\n{}", prefix.trim_start_matches('\n'));
                    table.decor_mut().set_prefix(prefix);
                }
            }
            Item::Table(table)
        };
        let slot = target.entry_format(key).or_insert_with(missing);
        if !slot.is_table_like() {
            *slot = missing();
        }
        let inline = slot.is_inline_table();
        if let Some(slot) = slot.as_table_like_mut() {
            bring(slot, child, rest, inline);
        }
        return;
    }
    let mut item = item.clone();
    match &mut item {
        // A table keeps its place in the file it came from unless told otherwise.
        Item::ArrayOfTables(tables) => tables.iter_mut().for_each(|table| table.set_position(None)),
        Item::Table(table) => table.set_position(None),
        Item::Value(_) | Item::None => {}
    }
    if inline {
        item.make_value();
    }
    let Some(present) = target.get(first) else {
        target.entry_format(key).or_insert(item);
        return;
    };
    if plain(present) == plain(&item) {
        return;
    }
    if let (Item::Value(value), Some(present)) = (&mut item, present.as_value())
        && !noted(value.decor())
    {
        *value.decor_mut() = present.decor().clone();
    }
    if noted(key.leaf_decor())
        && let Some(mut present) = target.key_mut(first)
    {
        *present.leaf_decor_mut() = key.leaf_decor().clone();
    }
    if let Some(slot) = target.get_mut(first) {
        *slot = item;
    }
}

/// The value alone, without its formatting.
fn plain(item: &Item) -> Option<toml::Value> {
    let mut document = DocumentMut::new();
    document.insert("value", item.clone());
    document
        .to_string()
        .parse::<toml::Table>()
        .ok()?
        .remove("value")
}

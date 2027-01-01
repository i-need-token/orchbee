//! Changes to the text of a settings file, one key at a time, that leave every other line as the
//! person wrote it.
use super::unknown_field;
use toml_edit::{Array, Decor, DocumentMut, Item, RawString, Table, TableLike, Value};

/// Runs `edit` on the root of `document`. Comments that end the file stay above a table it adds
/// there, so a file that began as the printed reference gains its settings below the reference:
/// `edit` is handed them for the first table header it adds.
pub(super) fn edit_root<E>(
    document: &mut DocumentMut,
    edit: impl FnOnce(&mut Item, &mut Option<String>) -> Result<(), E>,
) -> Result<(), E> {
    let trailing = document.trailing().as_str().unwrap_or_default().to_owned();
    let mut leading = trailing
        .contains('#')
        .then(|| format!("{}\n\n", trailing.trim_end()));
    if leading.is_some() {
        document.set_trailing("");
    }
    edit(document.as_item_mut(), &mut leading)?;
    if leading.is_some() {
        document.set_trailing(trailing);
    }
    Ok(())
}

/// Place `item` at `segments` below `target`, a table. A key already present keeps its own comments
/// and inline comment; `leading` becomes the prefix of the first table header the edit adds. Fails
/// with the field of a value on the way that is not a table.
pub(super) fn set_in(
    target: &mut Item,
    segments: &[&str],
    mut item: Item,
    parent: &str,
    leading: &mut Option<String>,
) -> Result<(), String> {
    let inline = target.is_inline_table();
    let table = target
        .as_table_like_mut()
        .ok_or_else(|| parent.to_owned())?;
    let Some((first, rest)) = segments.split_first() else {
        return Ok(());
    };
    if rest.is_empty() {
        if inline {
            item.make_value();
        }
        put(table, first, item);
        return Ok(());
    }
    if table.get(first).is_none() {
        let mut child = Table::new();
        // Only the table that receives a value gets a header; tables above it, and the table that
        // holds an array of tables, stay implicit.
        let header = rest.len() == 1 && !item.is_array_of_tables();
        child.set_implicit(!header);
        if rest.len() == 1
            && !inline
            && let Some(prefix) = leading.take()
        {
            match &mut item {
                Item::ArrayOfTables(array) => {
                    if let Some(entry) = array.get_mut(0) {
                        entry.decor_mut().set_prefix(prefix);
                    }
                }
                _ => child.decor_mut().set_prefix(prefix),
            }
        }
        table.insert(first, Item::Table(child));
    }
    match table.get_mut(first) {
        Some(child) => set_in(child, rest, item, &unknown_field(parent, first), leading),
        None => Ok(()),
    }
}

/// Sets `key` of `table`; one already present keeps its comments.
fn put(table: &mut dyn TableLike, key: &str, mut item: Item) {
    match table.get_mut(key) {
        Some(slot) => {
            if let (Some(previous), Item::Value(value)) = (slot.as_value(), &mut item) {
                *value.decor_mut() = previous.decor().clone();
            }
            *slot = item;
        }
        None => {
            table.insert(key, item);
        }
    }
}

/// What `source` has at `segments`.
pub(super) fn at<'a>(source: &'a Item, segments: &[&str]) -> Option<&'a Item> {
    segments.iter().try_fold(source, |item, segment| {
        item.as_table_like().and_then(|table| table.get(segment))
    })
}

/// Gives the list `next` the text that list has in `written`: an entry that stays keeps its place,
/// its spelling and its comments. A table is known by its first field, which names it.
pub(super) fn keep_written(next: &mut Item, written: &Item) {
    match (&mut *next, written) {
        (Item::ArrayOfTables(tables), Item::ArrayOfTables(written)) => {
            let mut places = Vec::with_capacity(tables.len());
            for table in tables.iter_mut() {
                let place = table.iter().next().and_then(|(name, value)| {
                    written
                        .iter()
                        .position(|entry| entry.get(name).is_some_and(|had| same(had, value)))
                });
                if let Some(entry) = place.and_then(|place| written.get(place)) {
                    *table = keep_fields(table, entry);
                }
                places.push(place.unwrap_or(usize::MAX));
            }
            // A table prints where the file had it, so a new order is printed as a new list.
            if !places.is_sorted() {
                unplace(next);
            }
        }
        (Item::Value(Value::Array(next)), Item::Value(Value::Array(written))) => {
            keep_values(next, written);
        }
        _ => {}
    }
}

/// The table `written` with what `next` says: a field that says the same stays as it is.
fn keep_fields(next: &Table, written: &Table) -> Table {
    let mut kept = written.clone();
    kept.retain(|key, _| next.contains_key(key));
    for (key, value) in next.iter() {
        let had = written.get(key);
        if had.is_some_and(|had| same(had, value)) {
            continue;
        }
        let mut value = value.clone();
        if let Some(had) = had {
            keep_written(&mut value, had);
        }
        put(&mut kept, key, value);
    }
    kept
}

/// [`keep_written`] for a list of values on lines of their own; a new one gets a line like the
/// last. On one line there is nothing to keep.
fn keep_values(next: &mut Array, written: &Array) {
    let text = |raw: Option<&RawString>| {
        raw.and_then(RawString::as_str)
            .unwrap_or_default()
            .to_owned()
    };
    let Some(last) = written.iter().last() else {
        return;
    };
    let before = text(last.decor().prefix());
    let Some(line) = before.rfind('\n').map(|start| &before[start..]) else {
        return;
    };
    let mut kept = written.clone();
    kept.clear();
    if !written.trailing_comma() {
        // Without that comma the text before the bracket counts as the last value's.
        kept.set_trailing(text(last.decor().suffix()));
    }
    for value in next.iter() {
        let mut value = written
            .iter()
            .find(|had| same_value(had, value))
            .cloned()
            .unwrap_or_else(|| value.clone().decorated(line, ""));
        value.decor_mut().set_suffix("");
        kept.push_formatted(value);
    }
    *next = kept;
}

fn same(left: &Item, right: &Item) -> bool {
    matches!((left.as_value(), right.as_value()), (Some(left), Some(right)) if same_value(left, right))
}

/// Whether two values are the same text or list, however each is spelled.
fn same_value(left: &Value, right: &Value) -> bool {
    match (left, right) {
        (Value::String(left), Value::String(right)) => left.value() == right.value(),
        (Value::Array(left), Value::Array(right)) => {
            left.len() == right.len()
                && left
                    .iter()
                    .zip(right.iter())
                    .all(|(left, right)| same_value(left, right))
        }
        _ => false,
    }
}

/// Remove the key at `segments` below `target`; report whether there was one. Tables emptied by the
/// removal go too unless they carry a comment.
pub(super) fn restore_in(target: &mut Item, segments: &[&str]) -> bool {
    let (Some(table), Some((first, rest))) = (target.as_table_like_mut(), segments.split_first())
    else {
        return false;
    };
    if rest.is_empty() {
        return table.remove(first).is_some();
    }
    let Some(child) = table.get_mut(first) else {
        return false;
    };
    let removed = restore_in(child, rest);
    if removed && !commented(child) && child.as_table_like().is_some_and(|child| child.is_empty()) {
        table.remove(first);
    }
    removed
}

/// Places the key `source` has at `segments` into `target` as [`set_in`] does, with the comments
/// `source` has for it. Where only `target` has one, that one stays.
pub(super) fn bring(
    target: &mut Item,
    source: &Item,
    segments: &[&str],
    leading: &mut Option<String>,
) -> Result<(), String> {
    let Some(mut item) = at(source, segments).cloned() else {
        return Ok(());
    };
    if let Item::Value(value) = &mut item {
        value.decor_mut().clear();
    }
    unplace(&mut item);
    let below = target.as_table().is_some_and(|table| !table.is_empty());
    set_in(target, segments, item, "", leading)?;
    annotate(target, source, segments, below);
    Ok(())
}

/// Lets the tables of `item` follow the text above them: one that was parsed keeps the place it had
/// in its own file.
fn unplace(item: &mut Item) {
    let unplace_table = |table: &mut Table| {
        table.set_position(None);
        table.iter_mut().for_each(|(_, item)| unplace(item));
    };
    match item {
        Item::Table(table) => unplace_table(table),
        Item::ArrayOfTables(tables) => tables.iter_mut().for_each(unplace_table),
        Item::Value(_) | Item::None => {}
    }
}

/// Copies the comments `source` has on the way to the key at `segments` and beside it. Inside an
/// inline table none fits. `below` says whether a table added for the key stands below others.
fn annotate(target: &mut Item, source: &Item, segments: &[&str], below: bool) {
    let Some((first, rest)) = segments.split_first() else {
        return;
    };
    let (Some((mut key, item)), Some((from_key, from))) = (
        target
            .as_table_mut()
            .and_then(|table| table.get_key_value_mut(first)),
        source
            .as_table_like()
            .and_then(|table| table.get_key_value(first)),
    ) else {
        return;
    };
    if noted(from_key.leaf_decor()) {
        *key.leaf_decor_mut() = from_key.leaf_decor().clone();
    }
    match (from, &mut *item) {
        (Item::Value(from), Item::Value(value)) if noted(from.decor()) => {
            *value.decor_mut() = from.decor().clone();
        }
        (Item::Table(from), Item::Table(table)) if noted(from.decor()) && !noted(table.decor()) => {
            let apart = stands_apart(table.decor()).unwrap_or(below);
            *table.decor_mut() = from.decor().clone();
            // The comments a file begins with have no blank line above them, which they need here.
            if apart && stands_apart(from.decor()) == Some(false) {
                let comments = from.decor().prefix().and_then(RawString::as_str);
                let comments = comments.unwrap_or_default();
                table.decor_mut().set_prefix(format!("\n{comments}"));
            }
        }
        _ => {}
    }
    annotate(item, from, rest, below);
}

/// The place of the key at `segments` in each table on the way, which orders keys as the file has
/// them.
pub(super) fn position(source: &Item, segments: &[&str]) -> Vec<Option<usize>> {
    let mut table = source.as_table_like();
    segments
        .iter()
        .map(|segment| {
            let place = table?.iter().position(|(key, _)| key == *segment);
            table = table?.get(segment).and_then(Item::as_table_like);
            place
        })
        .collect()
}

fn commented(item: &Item) -> bool {
    match item {
        Item::Table(table) => noted(table.decor()),
        Item::Value(value) => noted(value.decor()),
        Item::ArrayOfTables(_) | Item::None => true,
    }
}

/// Whether `decor` starts a new line above what it holds; none while it has no text of its own there.
fn stands_apart(decor: &Decor) -> Option<bool> {
    let prefix = decor.prefix()?.as_str()?;
    Some(prefix.starts_with(['\n', '\r']))
}

/// Whether the text around a key, a value or a table header holds a comment.
fn noted(decor: &Decor) -> bool {
    [decor.prefix(), decor.suffix()]
        .into_iter()
        .flatten()
        .any(|raw| raw.as_str().is_none_or(|text| text.contains('#')))
}

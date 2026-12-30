//! A `[[...]]` list that an edit gives as a whole, written so that the person's own text stays. The
//! entries, fields and array elements the edit leaves alone keep their lines, and a comment stays
//! even where what stood next to it goes, but for those of an entry that the edit removes.
use super::super::launch_profiles::SYSTEM_DEFAULT;
use toml_edit::{Array, ArrayOfTables, DocumentMut, Item, RawString, Table, TableLike, Value};

/// The `[[...]]` list at `segments` below `table`.
pub(super) fn list<'a>(table: &'a dyn TableLike, segments: &[&str]) -> Option<&'a ArrayOfTables> {
    let (first, rest) = segments.split_first()?;
    let item = table.get(first)?;
    if rest.is_empty() {
        item.as_array_of_tables()
    } else {
        list(item.as_table_like()?, rest)
    }
}

/// `next`, the list an edit asks for, in the text of `written`, the list the file has. An entry is
/// known by its first key, such as its folder or its id; one whose first key changed takes the
/// place of the only entry left over. An entry keeps the fields that are not `known`, such as a
/// later release's, which no edit can name.
pub(super) fn keep_written(
    written: &ArrayOfTables,
    next: ArrayOfTables,
    known: &dyn Fn(&str) -> bool,
) -> ArrayOfTables {
    let Some(name) = next
        .get(0)
        .and_then(|entry| entry.iter().next())
        .map(|(key, _)| key.to_owned())
    else {
        return next;
    };
    let mut left: Vec<Option<&Table>> = written.iter().map(Some).collect();
    let mut sources: Vec<Option<usize>> = next
        .iter()
        .map(|entry| {
            let found = left.iter().position(|table| {
                table.is_some_and(|table| match (table.get(&name), entry.get(&name)) {
                    (Some(written), Some(asked)) => same(written, asked),
                    _ => false,
                })
            })?;
            left[found] = None;
            Some(found)
        })
        .collect();
    let mut over = left.iter().enumerate().filter(|(_, table)| table.is_some());
    let mut unknown = sources.iter_mut().filter(|source| source.is_none());
    if let (Some((index, _)), None, Some(source), None) =
        (over.next(), over.next(), unknown.next(), unknown.next())
    {
        *source = Some(index);
        left[index] = None;
    }
    let mut kept = ArrayOfTables::new();
    for (entry, source) in next.iter().zip(&sources) {
        kept.push(match source.and_then(|index| written.get(index)) {
            Some(table) => fields(table, entry, known),
            None => entry.clone(),
        });
    }
    // The file places tables by where they stood, so a new order lets that go.
    if !sources.iter().flatten().is_sorted() {
        kept.iter_mut().for_each(|table| table.set_position(None));
    }
    for (index, gone) in left.iter().enumerate().rev() {
        if let Some(gone) = gone {
            let after = sources
                .iter()
                .position(|source| source.is_some_and(|source| source > index));
            leave(&mut kept, after, detached(gone));
        }
    }
    // The text is a courtesy; what the edit asks for is not.
    let asked = |tables: &ArrayOfTables| {
        let mut list = plain(&Item::ArrayOfTables(tables.clone()))?;
        for entry in list.as_array_mut()? {
            let entry = entry.as_table_mut()?;
            let id = entry.get(&name).cloned();
            entry.retain(|key, value| known(key) && !says_nothing(id.as_ref(), key, value));
        }
        Some(list)
    };
    if asked(&kept) == asked(&next) {
        kept
    } else {
        next
    }
}

/// The comments of a list that its removal would take although they speak of something else.
pub(super) fn comments_beside(list: &ArrayOfTables) -> String {
    list.iter().map(detached).collect()
}

/// Gives the last entry of the list at `segments` the comments right below it, up to a blank line,
/// when an edit makes it `length` entries long. They stand in what follows the list in the file, so
/// an entry added there would come between.
pub(super) fn hold_comments_below(document: &mut DocumentMut, segments: &[&str], length: usize) {
    let Some(last) = list(document.as_table(), segments)
        .filter(|list| list.len() < length)
        .and_then(|list| list.iter().last())
        .and_then(Table::position)
    else {
        return;
    };
    let held = match following(document.as_table(), last) {
        Some(next) => {
            let Some(next) = table_at(document.as_table_mut(), next) else {
                return;
            };
            let above = text(next.decor().prefix()).to_owned();
            let (held, rest) = above.split_at(until_blank(&above));
            // Without a blank line the comments are those of the next header.
            if rest.is_empty() {
                return;
            }
            next.decor_mut().set_prefix(rest);
            held.to_owned()
        }
        None => {
            let end = text(Some(document.trailing())).to_owned();
            let (held, rest) = end.split_at(until_blank(&end));
            document.set_trailing(rest);
            held.to_owned()
        }
    };
    if let Some(last) = table_at(document.as_table_mut(), last) {
        below(last, &held);
    }
}

/// The length of the lines of `text` before its first blank one.
fn until_blank(text: &str) -> usize {
    text.split_inclusive('\n')
        .take_while(|line| !line.trim().is_empty())
        .map(str::len)
        .sum()
}

/// The position of the first table the file has after the one at `position`.
fn following(table: &Table, position: isize) -> Option<isize> {
    table
        .iter()
        .filter_map(|(_, item)| match item {
            Item::Table(table) => following(table, position),
            Item::ArrayOfTables(tables) => tables
                .iter()
                .filter_map(|table| following(table, position))
                .min(),
            Item::None | Item::Value(_) => None,
        })
        .chain(table.position().filter(|at| *at > position))
        .min()
}

fn table_at(table: &mut Table, position: isize) -> Option<&mut Table> {
    if table.position() == Some(position) {
        return Some(table);
    }
    table.iter_mut().find_map(|(_, item)| match item {
        Item::Table(table) => table_at(table, position),
        Item::ArrayOfTables(tables) => tables
            .iter_mut()
            .find_map(|table| table_at(table, position)),
        Item::None | Item::Value(_) => None,
    })
}

/// The comments above an entry's header that a blank line parts from it: the end of what stands
/// above, such as a setting or an entry the person commented out.
fn detached(entry: &Table) -> &str {
    let above = text(entry.decor().prefix());
    let mut end = 0;
    let mut length = 0;
    for line in above.split_inclusive('\n') {
        length += line.len();
        if line.trim().is_empty() {
            end = length;
        }
    }
    let above = &above[..end];
    if above.contains('#') { above } else { "" }
}

/// Puts `comments` above the entry `after`, or below the last one.
fn leave(kept: &mut ArrayOfTables, after: Option<usize>, comments: &str) {
    if comments.is_empty() {
        return;
    }
    if let Some(entry) = after.and_then(|after| kept.get_mut(after)) {
        let above = format!("{comments}{}", text(entry.decor().prefix()));
        entry.decor_mut().set_prefix(above);
    } else if let Some(last) = kept.iter_mut().last() {
        below(last, comments);
    }
}

/// Puts `comments` below the last value of `entry`.
fn below(entry: &mut Table, comments: &str) {
    if let Some(value) = entry
        .iter_mut()
        .filter_map(|(_, item)| item.as_value_mut())
        .last()
        && !comments.is_empty()
    {
        let below = format!("{}\n{}", text(value.decor().suffix()), comments.trim_end());
        value.decor_mut().set_suffix(below);
    }
}

/// Whether `value` says of the entry `id` what leaving its field `key` out says. No boolean of an
/// entry is on by default.
fn says_nothing(id: Option<&toml::Value>, key: &str, value: &toml::Value) -> bool {
    match value {
        toml::Value::Array(elements) => elements.is_empty(),
        toml::Value::Boolean(on) => !on,
        // A launch profile without a name shows its id, but for the built-in one.
        toml::Value::String(name) => key == "name" && name != SYSTEM_DEFAULT && id == Some(value),
        _ => false,
    }
}

/// `written` with the fields of `entry`. A field that says nothing stays or stays out, as written,
/// and so does an array for the comments among its elements.
fn fields(written: &Table, entry: &Table, known: &dyn Fn(&str) -> bool) -> Table {
    let mut table = written.clone();
    let id = entry.iter().next().and_then(|(_, item)| plain(item));
    let idle = |key: &str, item: &Item| {
        plain(item).is_some_and(|value| says_nothing(id.as_ref(), key, &value))
    };
    // The reader refuses a launch profile with a field of another kind, even one that says nothing.
    let kind = |table: &Table| table.get("kind").and_then(plain);
    let alike = kind(written) == kind(entry);
    for (key, item) in written {
        if !entry.contains_key(key)
            && known(key)
            && !(alike && (idle(key, item) || emptied(&mut table, key)))
        {
            clear(&mut table, key);
        }
    }
    for (key, item) in entry {
        match (table.get_mut(key), item) {
            (Some(present), _) if same(present, item) => {}
            (None, _) if idle(key, item) => {}
            (Some(Item::Value(Value::Array(present))), Item::Value(Value::Array(next))) => {
                *present = elements(present, next);
            }
            (Some(present), _) => {
                let mut item = item.clone();
                if let (Some(present), Some(value)) = (present.as_value(), item.as_value_mut()) {
                    *value.decor_mut() = present.decor().clone();
                }
                *present = item;
            }
            (None, _) => {
                table.insert(key, item.clone());
            }
        }
    }
    table
}

/// Empties the array at `key`; whether comments are left in it or behind it.
fn emptied(table: &mut Table, key: &str) -> bool {
    let array = table.get_mut(key).and_then(Item::as_array_mut);
    array.is_some_and(|array| {
        *array = elements(array, &Array::new());
        array.to_string().contains('#')
    })
}

/// Removes the field `key`. The comments above it go to what follows.
fn clear(table: &mut Table, key: &str) {
    let above = table
        .key(key)
        .map_or("", |key| text(key.leaf_decor().prefix()));
    let above = above[..above.rfind('\n').map_or(0, |end| end + 1)].to_owned();
    let next = table
        .iter()
        .skip_while(|(name, _)| *name != key)
        .skip(1)
        .find(|(_, item)| item.is_value())
        .map(|(name, _)| name.to_owned());
    table.remove(key);
    if !above.contains('#') {
        return;
    }
    if let Some(mut next) = next.and_then(|next| table.key_mut(&next)) {
        let above = format!("{above}{}", text(next.leaf_decor().prefix()));
        next.leaf_decor_mut().set_prefix(above);
    } else {
        below(table, &above);
    }
}

/// `written` with the elements of `next`. An element that only changed takes the line of the one it
/// replaces.
fn elements(written: &Array, next: &Array) -> Array {
    let mut array = written.clone();
    let line = written
        .iter()
        .map(|value| text(value.decor().prefix()))
        .find_map(|above| above.rfind('\n').map(|start| above[start..].to_owned()));
    let mut at = 0;
    for (index, value) in next.iter().enumerate() {
        let found = (at..array.len()).find(|found| holds(&array, *found, value));
        if let Some(found) = found {
            (at..found).for_each(|_| remove(&mut array, at));
        } else if at < array.len()
            && !next
                .iter()
                .skip(index + 1)
                .any(|later| holds(&array, at, later))
        {
            array.replace(at, value.clone());
        } else if let Some(line) = &line {
            array.insert_formatted(at, value.clone().decorated(line.clone(), ""));
        } else {
            array.insert(at, value.clone());
        }
        at += 1;
    }
    while array.len() > at {
        remove(&mut array, at);
    }
    array
}

fn holds(array: &Array, index: usize, value: &Value) -> bool {
    array
        .get(index)
        .is_some_and(|held| same(&Item::Value(held.clone()), &Item::Value(value.clone())))
}

/// Removes an element, whose comments go to what follows it.
fn remove(array: &mut Array, index: usize) {
    let gone = array.remove(index);
    let comments = format!(
        "{}{}",
        text(gone.decor().prefix()),
        text(gone.decor().suffix())
    );
    if !comments.contains('#') {
        return;
    }
    let above = |rest: &str| {
        let ends_line = rest.trim_start_matches([' ', '\t', '\r']).starts_with('\n');
        let end = if ends_line { "" } else { "\n" };
        format!("{}{end}{rest}", comments.trim_end())
    };
    if let Some(following) = array.get_mut(index) {
        let prefix = above(text(following.decor().prefix()));
        following.decor_mut().set_prefix(prefix);
    } else {
        let trailing = above(text(Some(array.trailing())));
        array.set_trailing(trailing);
    }
}

fn text(raw: Option<&RawString>) -> &str {
    raw.and_then(RawString::as_str).unwrap_or_default()
}

fn same(left: &Item, right: &Item) -> bool {
    plain(left).is_some_and(|left| Some(left) == plain(right))
}

/// The value alone, without its formatting.
fn plain(item: &Item) -> Option<toml::Value> {
    let mut item = item.clone();
    if let Some(value) = item.as_value_mut() {
        value.decor_mut().clear();
    }
    let mut document = DocumentMut::new();
    document.insert("value", item);
    document
        .to_string()
        .parse::<toml::Table>()
        .ok()?
        .remove("value")
}

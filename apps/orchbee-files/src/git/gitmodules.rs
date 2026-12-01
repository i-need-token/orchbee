//! The submodules a repository declares in `.gitmodules`, read with each status as VS Code's Git
//! extension reads them. The file comes with the working tree, so a path in it that leaves the
//! working tree names no submodule.

use super::native_paths;
use std::{fs::File, io::Read, path::Path, sync::Arc};

/// The most of the file that is read.
const FILE_BYTES: u64 = 1024 * 1024;
/// How many of a repository's submodules open with it, VS Code's `git.detectSubmodulesLimit`.
const OPENING: usize = 10;

/// The submodules a repository declares, each by its native path in the file's order.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub(super) struct Submodules {
    pub(super) declared: Arc<[String]>,
    /// Those of the first 10 that are checked out, which open with the repository.
    pub(super) opening: Vec<String>,
}

/// The submodules of the working tree at `toplevel`.
pub(super) fn read(toplevel: &str) -> Submodules {
    let declared = text(&Path::new(toplevel).join(".gitmodules"))
        .map(|text| declared(toplevel, &text))
        .unwrap_or_default();
    let opening = declared
        .iter()
        .take(OPENING)
        .filter(|path| Path::new(path).join(".git").symlink_metadata().is_ok())
        .cloned()
        .collect();
    Submodules {
        declared: declared.into(),
        opening,
    }
}

/// A regular file's text, at most [`FILE_BYTES`] of it.
fn text(file: &Path) -> Option<String> {
    if !file.symlink_metadata().ok()?.is_file() {
        return None;
    }
    let mut bytes = Vec::new();
    File::open(file)
        .ok()?
        .take(FILE_BYTES)
        .read_to_end(&mut bytes)
        .ok()?;
    Some(String::from_utf8_lossy(&bytes).into_owned())
}

/// The native paths of the sections that name both a path and a URL. A line holds one property, and
/// a section's first value of each counts.
fn declared(toplevel: &str, text: &str) -> Vec<String> {
    sections(text)
        .into_iter()
        .filter_map(|section| section.path.zip(section.url))
        .map(|(path, _)| native_paths::join(toplevel, path.trim_end_matches('/')))
        .filter(|path| native_paths::well_formed(path))
        .collect()
}

#[derive(Default)]
struct Section<'a> {
    path: Option<&'a str>,
    url: Option<&'a str>,
}

/// The `[submodule "<name>"]` sections of `text`.
fn sections(text: &str) -> Vec<Section<'_>> {
    let mut sections: Vec<Section<'_>> = Vec::new();
    let mut within = false;
    for line in text.lines().map(str::trim) {
        if line.starts_with('[') {
            within = names_submodule(line);
            if within {
                sections.push(Section::default());
            }
            continue;
        }
        let Some((section, (key, value))) = sections
            .last_mut()
            .filter(|_| within)
            .zip(line.split_once('='))
        else {
            continue;
        };
        let value = value.trim().trim_matches('"');
        match key.trim() {
            _ if value.is_empty() => {}
            "path" => section.path = section.path.or(Some(value)),
            "url" => section.url = section.url.or(Some(value)),
            _ => {}
        }
    }
    sections
}

fn names_submodule(line: &str) -> bool {
    line.strip_prefix('[')
        .and_then(|line| line.strip_suffix(']'))
        .and_then(|header| header.trim().strip_prefix("submodule"))
        .is_some_and(|name| {
            let name = name.trim();
            name.len() > 2 && name.starts_with('"') && name.ends_with('"')
        })
}

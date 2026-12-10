//! The macOS and Linux PATH step: the link `~/.local/bin/<stem>` names the Client of the version
//! directory, `<root>/versions/<version>/<stem>`, so a shell that searches `~/.local/bin` finds the
//! installed version by name. When the installing process's `PATH` lacks that folder, the step also
//! puts it on new shells' `PATH` through the person's shell startup file (`profile`), and `install`
//! prints the line that adds it wherever that did not happen. The link is the step's only entry in
//! `~/.local/bin`: something else at its name, a file or a link that names no Orchbee version's
//! Client, is never replaced, and the step fails and leaves it. A link to another store's version is
//! Orchbee's and is replaced. Whatever the step does, the store's own link `<root>/bin/<stem>`
//! follows the version too. Each link is staged before the pointer moves and renamed over the old
//! one only after it has moved, so no link names a version the pointer does not and no name ever
//! stands empty.
mod profile;

use super::super::{Error, PathStep};
use super::Planned;
use orchbee_local_runtime::{
    LinkOccupant, StagedLink, command_link, command_link_occupant, stage_store_link, version_client,
};
use std::{
    ffi::OsStr,
    io,
    os::unix::ffi::OsStrExt,
    path::{Path, PathBuf},
};

/// The links a completion staged before the pointer moves, renamed into place once it has.
#[must_use]
pub(in crate::cli::update) struct Prepared {
    links: Vec<StagedLink>,
    /// The command link the PATH step placed, which new shells must reach.
    reach: Option<PathBuf>,
}

impl Prepared {
    /// Renames every staged link over the one it replaces, then puts the command link's folder on
    /// new shells' `PATH` when the step placed it. Best effort: the pointer already moved.
    pub(in crate::cli::update) fn commit(self) {
        for link in self.links {
            let _ = link.commit();
        }
        if let Some(link) = self.reach {
            reach(&link);
        }
    }
}

/// The PATH step for the version directory `product` names under `root`, staged: the command link
/// `~/.local/bin/<stem>` naming its Client, the folder created when it is missing, and the store's
/// own link. Something not Orchbee's at the command link's name, or a link that cannot be staged,
/// stops the step before the pointer moves.
pub(in crate::cli::update) fn prepare(root: &Path, product: &str) -> Result<Prepared, Error> {
    let link = own_link().ok_or(Error::PathLauncher)?;
    match command_link_occupant(&link, root) {
        Ok(LinkOccupant::Absent | LinkOccupant::Store | LinkOccupant::OtherStore) => {}
        Ok(LinkOccupant::Foreign) | Err(_) => return Err(Error::PathLauncher),
    }
    let mut links: Vec<StagedLink> = stage_store_link(root, product)
        .ok()
        .flatten()
        .into_iter()
        .collect();
    links.extend(
        StagedLink::stage(&link, &version_client(root, product))
            .map_err(|_| Error::PathLauncher)?,
    );
    Ok(Prepared {
        links,
        reach: Some(link),
    })
}

/// Puts `~/.local/bin` on new shells' `PATH` through the startup file of the shell `SHELL` names
/// when this process's `PATH` lacks it; best effort, as `profile` says.
fn reach(link: &Path) {
    if let Some(folder) = link.parent()
        && !names_folder(std::env::var_os("PATH").as_deref(), folder)
        && let Some(home) = folder.parent().and_then(Path::parent)
    {
        let _added = profile::add(home, std::env::var_os("SHELL").as_deref());
    }
}

/// Without the PATH step, staged as [`prepare`] stages: the store's own link and an existing
/// command link to this store follow the version that becomes active, so the command a shell finds
/// stays the installed one; nothing else is created. Best effort: a link keeps its version when it
/// cannot be renewed, and the install goes on.
pub(in crate::cli::update) fn prepare_present(root: &Path, product: &str) -> Prepared {
    Prepared {
        links: orchbee_local_runtime::stage_store_links(root, product),
        reach: None,
    }
}

/// Nothing to do on macOS and Linux: the completion moves the store's links with the pointer.
#[expect(
    clippy::unnecessary_wraps,
    reason = "the Windows launcher refresh it stands for can fail"
)]
pub(in crate::cli::update) fn refresh_launcher(_root: &Path, _product: &str) -> Result<(), Error> {
    Ok(())
}

/// What the step would do for the store `root`, read without writing; none when something else
/// holds the link's name, where the step will fail.
pub(in crate::cli::update) fn plan(root: &Path) -> Option<Planned> {
    match command_link_occupant(&own_link()?, root).ok()? {
        LinkOccupant::Absent => Some(Planned::Add),
        LinkOccupant::Store => Some(Planned::Keep),
        LinkOccupant::OtherStore => Some(Planned::Replace),
        LinkOccupant::Foreign => None,
    }
}

/// The link the step places, as people read it.
pub(in crate::cli::update) fn location(_root: &Path) -> Option<String> {
    own_link().map(|link| crate::native_path::display(&link.to_string_lossy()))
}

/// The note `install` adds after the step's line when this process's `PATH` lacks `~/.local/bin`:
/// that a startup file now puts it there, or else the line that does.
pub(in crate::cli::update) fn follow_up(step: PathStep) -> Option<&'static str> {
    let linked = matches!(
        step,
        PathStep::Added | PathStep::Present | PathStep::Replaced
    );
    let folder = own_link()?.parent()?.to_owned();
    if !linked || names_folder(std::env::var_os("PATH").as_deref(), &folder) {
        return None;
    }
    let reached = folder
        .parent()
        .and_then(Path::parent)
        .is_some_and(|home| !profile::holders(home).is_empty());
    Some(if reached {
        "path-profile"
    } else {
        "path-not-on-path"
    })
}

/// The link the step places for this person, from `HOME`.
pub(in crate::cli::update) fn own_link() -> Option<PathBuf> {
    command_link(std::env::var_os("HOME").as_deref())
}

/// Whether `path` names `folder` as one of its entries, ignoring trailing separators.
fn names_folder(path: Option<&OsStr>, folder: &Path) -> bool {
    let trim = |entry: &[u8]| -> Vec<u8> {
        let mut entry = entry.to_vec();
        while entry.len() > 1 && entry.last() == Some(&b'/') {
            entry.pop();
        }
        entry
    };
    let wanted = trim(folder.as_os_str().as_bytes());
    path.is_some_and(|path| {
        path.as_bytes()
            .split(|byte| *byte == b':')
            .any(|entry| trim(entry) == wanted)
    })
}

/// Whether the link at `link` names a version's Client in the store `root`: the entry install's
/// PATH step placed, which uninstall removes.
pub(in crate::cli::update) fn store_link(link: &Path, root: &Path) -> io::Result<bool> {
    Ok(command_link_occupant(link, root)? == LinkOccupant::Store)
}

/// Whether a startup file holds the two lines the step added to put `~/.local/bin` on `PATH`.
pub(in crate::cli::update) fn profile_present() -> bool {
    home().is_some_and(|home| !profile::holders(&home).is_empty())
}

/// Removes those two lines from every startup file that holds them.
pub(in crate::cli::update) fn remove_profile() -> io::Result<()> {
    home().map_or(Ok(()), |home| profile::remove(&home))
}

/// The person's home, from `HOME`, when it is an absolute path.
fn home() -> Option<PathBuf> {
    std::env::var_os("HOME")
        .map(PathBuf::from)
        .filter(|home| home.is_absolute())
}

#[cfg(test)]
mod tests;

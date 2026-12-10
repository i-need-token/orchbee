//! The store's links on macOS and Linux, which follow the active version: the store's own
//! `<root>/bin/<stem>`, a relative link to `../versions/<active>/<stem>` in the private `bin` folder,
//! which exists whatever the PATH step did, and the person's command link `~/.local/bin/<stem>`,
//! which the PATH step creates and which follows the active version once it names a version's Client
//! in this store. A placement stages a new link beside the old one and renames it over the old one
//! only once the pointer names its version, so a link never names a version the pointer does not and
//! its name never stands empty. Every writer that moves the pointer re-points both under
//! `install.lock`: the completion and the fallback alike.
use super::{RELEASE_POINTER, RELEASE_POINTER_LIMIT, RELEASE_VERSIONS};
use crate::{CohortArtifact, PrivateCache, environment_stem, is_release_version_directory};
use orchbee_release_records::Pointer;
use std::{
    ffi::OsStr,
    fs, io,
    os::unix::fs::DirBuilderExt,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

/// The store folder that holds `<stem>`, the link that follows the active version.
pub const RELEASE_BIN: &str = "bin";

/// What holds the name of the person's command link.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum LinkOccupant {
    Absent,
    /// A link to a version's Client in this store.
    Store,
    /// A link to a version's Client in another store.
    OtherStore,
    /// A file, a folder, or a link that names no version's Client.
    Foreign,
}

/// `<root>/bin/<stem>`.
pub fn store_link(root: &Path) -> PathBuf {
    root.join(RELEASE_BIN).join(environment_stem())
}

/// The person's command link `<home>/.local/bin/<stem>`; none when `home` is unset or not absolute.
pub fn command_link(home: Option<&OsStr>) -> Option<PathBuf> {
    let home = Path::new(home?);
    home.is_absolute()
        .then(|| home.join(".local").join("bin").join(environment_stem()))
}

/// The Client of the version folder `product` names under `root`, as the command link names it.
pub fn version_client(root: &Path, product: &str) -> PathBuf {
    root.join(RELEASE_VERSIONS)
        .join(product)
        .join(CohortArtifact::Client.file_name())
}

/// What holds `link`'s name, for the store `root`: a link counts as this store's only when its
/// target is absolute and names a version folder's Client below `root`, compared as spelled.
pub fn command_link_occupant(link: &Path, root: &Path) -> io::Result<LinkOccupant> {
    let metadata = match fs::symlink_metadata(link) {
        Ok(metadata) => metadata,
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(LinkOccupant::Absent),
        Err(error) => return Err(error),
    };
    if !metadata.file_type().is_symlink() {
        return Ok(LinkOccupant::Foreign);
    }
    Ok(occupant_of(&fs::read_link(link)?, root))
}

fn occupant_of(target: &Path, root: &Path) -> LinkOccupant {
    let client = CohortArtifact::Client.file_name();
    let store = target
        .parent()
        .filter(|folder| {
            target.is_absolute()
                && target.file_name() == Some(client.as_ref())
                && is_release_version_directory(folder)
        })
        .and_then(Path::parent)
        .and_then(Path::parent);
    match store {
        Some(store) if store == root => LinkOccupant::Store,
        Some(_) => LinkOccupant::OtherStore,
        None => LinkOccupant::Foreign,
    }
}

/// A link staged beside the one it replaces: renamed over it by [`Self::commit`], removed when
/// dropped uncommitted.
#[derive(Debug)]
pub struct StagedLink {
    staged: Option<PathBuf>,
    link: PathBuf,
}

impl StagedLink {
    /// Stages a link naming `target` beside `link`, creating `link`'s folder when it is missing;
    /// none when `link` already names `target`. Nothing a reader sees changes.
    pub fn stage(link: &Path, target: &Path) -> io::Result<Option<Self>> {
        if fs::read_link(link).is_ok_and(|current| current == target) {
            return Ok(None);
        }
        let folder = link.parent().ok_or(io::ErrorKind::InvalidInput)?;
        fs::create_dir_all(folder)?;
        let staged = folder.join(staged_name(link)?);
        std::os::unix::fs::symlink(target, &staged)?;
        Ok(Some(Self {
            staged: Some(staged),
            link: link.to_owned(),
        }))
    }

    /// Renames the staged link over the one it replaces, in one step.
    pub fn commit(mut self) -> io::Result<()> {
        let Some(staged) = self.staged.take() else {
            return Ok(());
        };
        fs::rename(&staged, &self.link).inspect_err(|_| {
            let _ = fs::remove_file(&staged);
        })
    }
}

impl Drop for StagedLink {
    fn drop(&mut self) {
        if let Some(staged) = self.staged.take() {
            let _ = fs::remove_file(staged);
        }
    }
}

/// `.<name>.new-<process>-<nanoseconds>`, hidden beside the link it replaces.
fn staged_name(link: &Path) -> io::Result<String> {
    let name = link.file_name().ok_or(io::ErrorKind::InvalidInput)?;
    Ok(format!(
        "{}{:x}-{:x}",
        stage_prefix(name),
        std::process::id(),
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_or(0, |elapsed| elapsed.as_nanos())
    ))
}

fn stage_prefix(name: &OsStr) -> String {
    format!(".{}.new-", name.to_string_lossy())
}

/// `<root>/bin/<stem>` naming `../versions/<active>/<stem>`, staged, its private folder created
/// when missing; none when it already does.
pub fn stage_store_link(root: &Path, active: &str) -> io::Result<Option<StagedLink>> {
    let link = store_link(root);
    private_folder(link.parent().ok_or(io::ErrorKind::InvalidInput)?)?;
    let target = Path::new("..")
        .join(RELEASE_VERSIONS)
        .join(active)
        .join(CohortArtifact::Client.file_name());
    StagedLink::stage(&link, &target)
}

/// The store links that make `active` the version they name, staged, each as best it can be:
/// `<root>/bin/<stem>` and the person's command link when it names a version's Client in this
/// store. The caller holds `install.lock` and commits them once the pointer names `active`.
pub fn stage_store_links(root: &Path, active: &str) -> Vec<StagedLink> {
    let mut staged = Vec::with_capacity(2);
    staged.extend(stage_store_link(root, active).ok().flatten());
    if let Some(command) = command_link(std::env::var_os("HOME").as_deref())
        && command_link_occupant(&command, root).is_ok_and(|held| held == LinkOccupant::Store)
    {
        staged.extend(
            StagedLink::stage(&command, &version_client(root, active))
                .ok()
                .flatten(),
        );
    }
    staged
}

/// Re-points the store links to the version the pointer names active, under `install.lock`, which
/// the caller holds, and removes the stages earlier writers of this store left: in `<root>/bin`
/// every one, and beside the command link those that name a version of this store. Best effort for
/// each link.
pub fn follow_pointer(root: &Path, pointer: &Pointer) {
    sweep_stages(root);
    for link in stage_store_links(root, &pointer.active.product) {
        let _ = link.commit();
    }
}

/// [`follow_pointer`] for the pointer the store holds now; nothing without a readable pointer.
pub fn follow_store(root: &Path) {
    if let Some(pointer) = PrivateCache::read_existing(root, RELEASE_POINTER, RELEASE_POINTER_LIMIT)
        .ok()
        .flatten()
        .and_then(|bytes| Pointer::parse(&bytes))
    {
        follow_pointer(root, &pointer);
    }
}

/// Whether a store link names another version than the one `pointer` makes active, or the store's
/// own link is missing: what [`follow_pointer`] would change.
pub fn links_behind(root: &Path, pointer: &Pointer) -> bool {
    let active = &pointer.active.product;
    let own = fs::read_link(store_link(root)).ok();
    let own_behind = own.is_none_or(|target| {
        target
            != Path::new("..")
                .join(RELEASE_VERSIONS)
                .join(active)
                .join(CohortArtifact::Client.file_name())
    });
    let command_behind = command_link(std::env::var_os("HOME").as_deref())
        .filter(|command| {
            command_link_occupant(command, root).is_ok_and(|held| held == LinkOccupant::Store)
        })
        .and_then(|command| fs::read_link(command).ok())
        .is_some_and(|target| target != version_client(root, active));
    own_behind || command_behind
}

/// Removes leftover stages: every `.<stem>.new-*` in `<root>/bin`, and those beside the command
/// link that name a version of this store.
fn sweep_stages(root: &Path) {
    let prefix = stage_prefix(OsStr::new(environment_stem()));
    let mut folders = vec![(root.join(RELEASE_BIN), false)];
    if let Some(command) = command_link(std::env::var_os("HOME").as_deref())
        && let Some(folder) = command.parent()
    {
        folders.push((folder.to_owned(), true));
    }
    for (folder, only_this_store) in folders {
        let Ok(listing) = fs::read_dir(&folder) else {
            continue;
        };
        for entry in listing.flatten() {
            let name = entry.file_name();
            if !name.to_string_lossy().starts_with(&prefix) {
                continue;
            }
            let path = entry.path();
            let ours = !only_this_store
                || fs::read_link(&path)
                    .is_ok_and(|target| occupant_of(&target, root) == LinkOccupant::Store);
            if ours && fs::symlink_metadata(&path).is_ok_and(|meta| meta.file_type().is_symlink()) {
                let _ = fs::remove_file(path);
            }
        }
    }
}

/// Creates `folder` with mode 0700 when it is missing; an existing one must be a real folder.
fn private_folder(folder: &Path) -> io::Result<()> {
    match fs::DirBuilder::new().mode(0o700).create(folder) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == io::ErrorKind::AlreadyExists => {
            if fs::symlink_metadata(folder)?.is_dir() {
                Ok(())
            } else {
                Err(io::ErrorKind::AlreadyExists.into())
            }
        }
        Err(error) => Err(error),
    }
}

#[cfg(test)]
mod tests;

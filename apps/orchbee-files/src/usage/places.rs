//! Where a conversation belongs: to the repository its folder lies in, where every linked worktree
//! counts for its repository, and otherwise to the folder itself. A worktree is often deleted once
//! its work is done, sometimes with files left behind, so its repository is also looked for around
//! the folder it had and by the name of the place it stood in.

use std::{
    fs,
    path::{Path, PathBuf},
};

use orchbee_git_process::{canonical_path, is_admissible_path};
use serde::{Deserialize, Serialize};

/// The most neighbours of a deleted folder that are asked for their repository.
const MAXIMUM_NEIGHBOURS: usize = 64;
/// The most bytes of the file `.git` a linked worktree holds.
const MAXIMUM_LINK_BYTES: u64 = 8 * 1024;

/// What the conversations that start in one folder are about.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
pub(super) struct Place {
    /// The name of the project, and where it lies.
    pub(super) project: String,
    pub(super) path: String,
    /// The linked worktree of it, by the name of its folder.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(super) worktree: Option<String>,
}

/// A repository, and the folder of the linked worktree of it, when it is not its own checkout.
type Checkout = (PathBuf, Option<PathBuf>);

impl Place {
    /// The place of a conversation that started in `directory`, and whether a repository there says
    /// so; `home` is the person's own folder.
    pub(super) fn of(directory: &str, home: Option<&Path>) -> (Self, bool) {
        let start = Path::new(directory);
        // Looking at a network share could wait for ever, and on Windows a folder of a Linux
        // distribution would start it.
        let near = is_admissible_path(start);
        let around = if near { around(start) } else { None };
        let certain = around.is_some();
        let (root, worktree) = around
            .or_else(|| near.then(|| among(start)).flatten())
            .or_else(|| named(start))
            .unwrap_or_else(|| (start.to_owned(), None));
        let worktree = worktree.and_then(|folder| called(&folder, &root));
        let path = native(&root);
        let own = home.is_some_and(|home| native(home) == path);
        let project = if own { "~".to_owned() } else { name(&path) };
        let place = Self {
            project,
            path,
            worktree,
        };
        (place, certain)
    }
}

/// `path` as the system writes it, also where what it names was deleted: the records name one folder
/// with either slash and with the letter of its drive in either case.
fn native(path: &Path) -> String {
    let there = path.ancestors().find_map(|folder| {
        let mut native = PathBuf::from(canonical_path(folder).ok()?.as_native());
        native.extend(path.strip_prefix(folder).ok()?);
        Some(native)
    });
    let native = there.as_deref().unwrap_or(path);
    native.to_string_lossy().into_owned()
}

/// The last part of `path`, without the ending of a repository that has no working tree.
fn name(path: &str) -> String {
    let name = path.trim_end_matches(['/', '\\']);
    let name = name.rsplit(['/', '\\']).next().unwrap_or(name);
    let name = name.strip_suffix(".git").unwrap_or(name);
    if name.is_empty() { path } else { name }.to_owned()
}

/// What tells the worktree in `folder` from the others of its `repository`: the name of its folder,
/// or of the one around it where a tool gives every worktree the repository's own name.
fn called(folder: &Path, repository: &Path) -> Option<String> {
    let name = folder.file_name()?;
    let name = if Some(name) == repository.file_name() {
        folder.parent()?.file_name()?
    } else {
        name
    };
    Some(name.to_string_lossy().into_owned())
}

/// The repository `start` lies in.
fn around(start: &Path) -> Option<Checkout> {
    start.ancestors().find_map(|folder| {
        Some(match held(folder)? {
            Some(repository) => (repository, Some(folder.to_owned())),
            // The folder of a worktree in the repository's own, which was deleted since.
            None => named(start)
                .filter(|(repository, _)| repository == folder)
                .unwrap_or_else(|| (folder.to_owned(), None)),
        })
    })
}

/// The repository of the worktrees that a deleted `start` stood among: those of one repository
/// stand side by side, and nothing else beside them has a repository.
fn among(start: &Path) -> Option<Checkout> {
    if start.exists() {
        return None;
    }
    let around = start.ancestors().find(|folder| folder.is_dir())?;
    let gone = start.strip_prefix(around).ok()?.components().next()?;
    let neighbours = fs::read_dir(around).ok()?.flatten();
    let mut found = neighbours
        .take(MAXIMUM_NEIGHBOURS)
        .filter_map(|neighbour| held(&neighbour.path()));
    let repository = found.next()??;
    found
        .all(|other| other.as_ref() == Some(&repository))
        .then(|| (repository, Some(around.join(gone))))
}

/// What the names on the way to `start` say, where a worktree lies as Orchbee
/// (`shop-worktrees/<branch>`), VS Code (`shop.worktrees/<branch>`), Claude Code
/// (`shop/.claude/worktrees/<name>`) and people (`shop/.worktrees/<name>`) put them.
fn named(start: &Path) -> Option<Checkout> {
    start.ancestors().find_map(|folder| {
        let place = folder.parent()?;
        let repository = match place.file_name()?.to_str()? {
            ".worktrees" => place.parent()?.to_owned(),
            "worktrees" => place
                .parent()
                .filter(|tool| tool.ends_with(".claude"))?
                .parent()?
                .to_owned(),
            name => {
                let endings = ["-worktrees", ".worktrees"];
                let mut own = endings
                    .iter()
                    .filter_map(|ending| name.strip_suffix(ending));
                place.with_file_name(own.find(|own| !own.is_empty())?)
            }
        };
        Some((repository, Some(folder.to_owned())))
    })
}

/// Whether `folder` is the top of a working tree, and for a linked worktree its repository.
fn held(folder: &Path) -> Option<Option<PathBuf>> {
    let git = folder.join(".git");
    let metadata = fs::metadata(&git).ok()?;
    if metadata.is_dir() {
        return Some(None);
    }
    if metadata.len() > MAXIMUM_LINK_BYTES {
        return Some(None);
    }
    let link = fs::read_to_string(&git).ok()?;
    let target = link.lines().next()?.strip_prefix("gitdir:")?.trim();
    // `<repository>/.git/worktrees/<name>`, or `<repository>.git/worktrees/<name>` without a
    // working tree of its own. A submodule's `.git/modules/<name>` leaves it a project.
    let target = folder.join(target);
    let worktrees = target.parent()?;
    if worktrees.file_name()? != "worktrees" {
        return Some(None);
    }
    let git = worktrees.parent()?;
    let bare = git.file_name()? != ".git";
    Some(if bare { Some(git) } else { git.parent() }.map(Path::to_owned))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::usage::scratch::Folder;

    /// The project of a conversation that started in `directory`, and its worktree.
    fn place(directory: &Path) -> (String, Option<String>) {
        let (place, _) = Place::of(directory.to_str().unwrap(), None);
        (place.project, place.worktree)
    }

    fn worktree(name: &str) -> (String, Option<String>) {
        ("shop".to_owned(), Some(name.to_owned()))
    }

    fn project(name: &str) -> (String, Option<String>) {
        (name.to_owned(), None)
    }

    #[test]
    fn a_worktree_counts_for_its_repository_also_after_it_was_deleted() {
        let folder = Folder::new();
        let root = folder.path();
        for path in [
            "shop/.git/worktrees/fix",
            "shop/src",
            "shop-worktrees/fix/src",
            "trees/fix",
            "notes",
        ] {
            fs::create_dir_all(root.join(path)).unwrap();
        }
        let link = format!(
            "gitdir: {}\n",
            root.join("shop/.git/worktrees/fix").display()
        );
        fs::write(root.join("shop-worktrees/fix/.git"), &link).unwrap();
        fs::write(root.join("trees/fix/.git"), &link).unwrap();
        assert_eq!(place(&root.join("shop/src")), project("shop"));
        assert_eq!(place(&root.join("shop-worktrees/fix/src")), worktree("fix"));
        assert_eq!(
            place(&root.join("shop-worktrees/gone/src")),
            worktree("gone")
        );
        assert_eq!(place(&root.join("trees/gone/src")), worktree("gone"));
        assert_eq!(place(&root.join("trees/gone/shop")), worktree("gone"));
        assert_eq!(
            place(&root.join("shop/.claude/worktrees/gone")),
            worktree("gone")
        );
        assert_eq!(place(&root.join("notes")), project("notes"));
        assert_eq!(place(&root.join("gone")), project("gone"));
    }

    #[test]
    fn the_names_on_the_way_tell_what_no_folder_says_any_more() {
        let folder = Folder::new();
        let root = folder.path();
        // What a deletion left behind has no repository of its own.
        fs::create_dir_all(root.join("shop-worktrees/fix/target")).unwrap();
        assert_eq!(place(&root.join("shop-worktrees/fix")), worktree("fix"));
        assert_eq!(place(&root.join("shop.worktrees/new/src")), worktree("new"));
        assert_eq!(place(&root.join("shop/.worktrees/new")), worktree("new"));
        assert_eq!(
            place(&root.join(".tool/worktrees/shop/new")),
            project("new")
        );
    }

    #[test]
    fn a_deleted_folder_is_one_however_the_records_write_it() {
        let folder = Folder::new();
        let root = folder.path().join("gone").join("notes");
        let written = format!("{}//gone/notes/", folder.path().display());
        assert_eq!(
            Place::of(&written, None),
            Place::of(root.to_str().unwrap(), None)
        );
    }

    #[test]
    fn a_folder_on_another_machine_is_not_looked_up() {
        let (share, certain) = Place::of(r"\\wsl.localhost\Ubuntu\home\ada\shop", None);
        assert!(!certain);
        assert_eq!(share.project, "shop");
        assert_eq!(share.path, r"\\wsl.localhost\Ubuntu\home\ada\shop");
    }
}

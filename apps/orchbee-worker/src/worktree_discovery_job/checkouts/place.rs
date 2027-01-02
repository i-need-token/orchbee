//! Finds the checkout that holds a folder, as Git finds it, and compares the files its branch facts
//! come from, without starting Git. It reads names, sizes and times only, and the one-line files
//! that lead from a linked checkout or a submodule to its Git folder.

use std::{
    collections::{HashMap, HashSet, hash_map::Entry},
    fs::{self, File, Metadata},
    io::Read,
    path::{Path, PathBuf},
};

/// The most bytes read of a one-line file that names a folder.
const MAXIMUM_POINTER_BYTES: u64 = 32 * 1024;

/// The most entries of a folder that are looked at for the checkouts it holds.
const MAXIMUM_ENTRIES: usize = 4096;

/// A checkout and the folders its Git state is in.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(in super::super) struct Place {
    /// The checkout's root as the file system resolves it.
    pub(in super::super) root: PathBuf,
    git_folder: PathBuf,
    /// The Git folder that all checkouts of the repository share.
    common_folder: PathBuf,
}

impl Place {
    /// The Git folder that all checkouts of the repository share.
    pub(in super::super) fn common_folder(&self) -> &Path {
        &self.common_folder
    }

    /// Whether it is a worktree beside the repository's main checkout.
    pub(in super::super) fn is_linked(&self) -> bool {
        self.git_folder != self.common_folder
    }
}

/// Where a folder stands.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(in super::super) enum Found {
    Checkout(Place),
    /// In no checkout, which Git refuses.
    Nowhere,
}

/// Finds the checkout that holds `folder`; `None` when the folder cannot be resolved.
pub(in super::super) fn find(folder: &Path) -> Option<Found> {
    let canonical = orchbee_git_process::canonical_path(folder).ok()?;
    let folder = Path::new(canonical.as_native());
    let volume = volume(folder);
    for root in folder.ancestors() {
        // Git looks no further than the file system the folder is on.
        if self::volume(root) != volume {
            break;
        }
        let entry = root.join(".git");
        let Ok(found) = fs::metadata(&entry) else {
            // A Git folder itself, such as a bare repository, has no working tree.
            if is_repository(root, root) {
                break;
            }
            continue;
        };
        let git_folder = if found.is_dir() {
            entry
        } else {
            // A file that leads nowhere has Git refuse the checkout.
            pointed_folder(&entry, "gitdir: ").unwrap_or(entry)
        };
        let common_folder =
            pointed_folder(&git_folder.join("commondir"), "").unwrap_or_else(|| git_folder.clone());
        // A `.git` folder that holds no repository is a folder like any other.
        if found.is_dir() && !is_repository(&git_folder, &common_folder) {
            continue;
        }
        if folder.starts_with(root.join(".git")) {
            break;
        }
        return Some(Found::Checkout(Place {
            root: root.to_owned(),
            git_folder,
            common_folder,
        }));
    }
    Some(Found::Nowhere)
}

/// A repository that has checkouts one level below a folder.
pub(in super::super) struct Held {
    /// Its main checkout where that is one of them, else the first by name.
    pub(in super::super) place: Place,
    /// Whether the folder stands for `place`, rather than only collecting the repository's worktrees.
    pub(in super::super) stands: bool,
}

/// The repositories that `folder`, which is in none itself, holds one level below it, by name. One
/// that holds more than `maximum` keeps everything a person has and says nothing about one project.
pub(in super::super) fn held(folder: &Path, maximum: usize) -> Vec<Held> {
    let mut held = HashMap::<PathBuf, Held>::new();
    for (child, _) in git_entries(folder) {
        let Some(Found::Checkout(place)) = find(&child) else {
            continue;
        };
        let Ok(repository) = fs::canonicalize(place.common_folder()) else {
            continue;
        };
        let full = held.len() == maximum;
        match held.entry(repository) {
            Entry::Occupied(known) => {
                let known = known.into_mut();
                let rank = |place: &Place| (place.is_linked(), place.root.clone());
                if rank(&place) < rank(&known.place) {
                    known.place = place;
                }
                known.stands = !known.place.is_linked();
            }
            Entry::Vacant(_) if full => return Vec::new(),
            Entry::Vacant(free) => {
                free.insert(Held {
                    place,
                    stands: true,
                });
            }
        }
    }
    let mut held: Vec<_> = held.into_values().collect();
    held.sort_by(|left, right| left.place.root.cmp(&right.place.root));
    held
}

/// The worktrees that `folder` holds one level below it, with their names and by them, where it is
/// in no checkout and holds no other ones, each of another repository: the folder of one feature in
/// up to `maximum` repositories.
pub(in super::super) fn worktrees_in(folder: &Path, maximum: usize) -> Vec<(String, PathBuf)> {
    let (mut found, mut repositories) = (Vec::new(), HashSet::new());
    for (child, entry) in git_entries(folder) {
        // A main checkout, which has a folder there, says at once that it is no such folder, and two
        // of one repository that the folder only collects them.
        let of_another = entry.is_file()
            && matches!(find(&child), Some(Found::Checkout(place)) if place.is_linked()
                && fs::canonicalize(place.common_folder())
                    .is_ok_and(|repository| repositories.insert(repository)));
        let name = child.file_name().and_then(|name| name.to_str());
        let (true, Some(name)) = (of_another && found.len() < maximum, name) else {
            return Vec::new();
        };
        found.push((name.to_owned(), child));
    }
    if found.is_empty() || find(folder) != Some(Found::Nowhere) {
        return Vec::new();
    }
    found.sort();
    found
}

/// Each folder in `folder` that has a `.git`, with what that is.
fn git_entries(folder: &Path) -> impl Iterator<Item = (PathBuf, Metadata)> {
    fs::read_dir(folder)
        .into_iter()
        .flatten()
        .take(MAXIMUM_ENTRIES)
        .flatten()
        .filter(|entry| !entry.file_type().is_ok_and(|kind| kind.is_file()))
        .filter_map(|entry| {
            let child = entry.path();
            let git = fs::metadata(child.join(".git")).ok()?;
            Some((child, git))
        })
}

/// Whether Git takes `git_folder` for a repository's, which shares `common_folder`.
fn is_repository(git_folder: &Path, common_folder: &Path) -> bool {
    git_folder.join("HEAD").symlink_metadata().is_ok()
        && ["objects", "refs"]
            .iter()
            .all(|name| common_folder.join(name).is_dir())
}

/// The folder a one-line file names after `prefix`, seen from the folder that holds the file.
fn pointed_folder(file: &Path, prefix: &str) -> Option<PathBuf> {
    let mut text = String::new();
    File::open(file)
        .ok()?
        .take(MAXIMUM_POINTER_BYTES)
        .read_to_string(&mut text)
        .ok()?;
    let name = text.strip_prefix(prefix)?.trim_end_matches(['\n', '\r']);
    (!name.is_empty()).then(|| file.parent().map(|holder| holder.join(name)))?
}

/// The branch and the upstream that a checkout's branch facts name.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub(in super::super) struct Names {
    branch: Option<String>,
    upstream: Option<String>,
}

impl Names {
    /// Reads them from the branch headers of a status.
    pub(super) fn of(status: &[u8]) -> Self {
        let status = String::from_utf8_lossy(status);
        let header = |name: &str| {
            status
                .lines()
                .find_map(|line| line.strip_prefix(name))
                .map(str::to_owned)
        };
        Self {
            branch: header("# branch.head ").filter(|name| name != "(detached)"),
            upstream: header("# branch.upstream "),
        }
    }
}

/// The files a checkout's branch facts come from, each as it was at one moment. While they are the
/// same, Git says the same branch, upstream and divergence, and compares the working tree with the
/// same commit, index and rules.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub(in super::super) struct Sources {
    /// The folder that stands at the checkout's path.
    folder: Option<Identity>,
    files: Vec<(PathBuf, Option<Stamp>)>,
}

impl Sources {
    /// Whether they include the file that names the branch, without which they tell nothing.
    pub(super) fn tell(&self) -> bool {
        self.files.first().is_some_and(|(_, stamp)| stamp.is_some())
    }

    /// Whether the checkout's path still names the folder it named in `earlier`.
    pub(super) fn are_of_the_folder_in(&self, earlier: &Self) -> bool {
        self.folder == earlier.folder
    }
}

impl Place {
    /// Looks at the files behind the branch facts of the checkout, whose branch and upstream Git
    /// last called `names`. A reference is a file of its own or a line of `packed-refs`, and the
    /// short name of an upstream leaves open which kind of reference it is.
    pub(in super::super) fn sources(&self, names: &Names) -> Sources {
        let (own, common) = (&self.git_folder, &self.common_folder);
        let mut files: Vec<PathBuf> = ["HEAD", "index", "config.worktree", "reftable/tables.list"]
            .iter()
            .map(|name| own.join(name))
            .collect();
        files.extend(
            [
                "config",
                "packed-refs",
                "reftable/tables.list",
                "shallow",
                "info/exclude",
                "info/attributes",
            ]
            .iter()
            .map(|name| common.join(name)),
        );
        let branch = names.branch.iter().map(|name| ("refs/heads", name));
        let upstream = names
            .upstream
            .iter()
            .flat_map(|name| ["refs/remotes", "refs/heads", "refs"].map(|kind| (kind, name)));
        files.extend(
            branch
                .chain(upstream)
                .map(|(kind, name)| common.join(kind).join(name)),
        );
        files.extend(personal_files());
        let look = |path: &Path| fs::metadata(path).ok();
        Sources {
            folder: look(&self.root).map(|metadata| identity(&metadata)),
            files: files
                .into_iter()
                .map(|file| {
                    let stamp = look(&file).map(|metadata| stamp(&metadata));
                    (file, stamp)
                })
                .collect(),
        }
    }
}

/// The person's own Git settings and ignored names, where Git looks for them by default.
fn personal_files() -> Vec<PathBuf> {
    let home = home_folder();
    let settings = folder_in("XDG_CONFIG_HOME")
        .or_else(|| home.as_ref().map(|home| home.join(".config")))
        .map(|settings| settings.join("git"));
    home.map(|home| home.join(".gitconfig"))
        .into_iter()
        .chain(settings.into_iter().flat_map(|settings| {
            ["config", "ignore", "attributes"].map(|name| settings.join(name))
        }))
        .collect()
}

fn folder_in(variable: &str) -> Option<PathBuf> {
    std::env::var_os(variable)
        .filter(|folder| !folder.is_empty())
        .map(PathBuf::from)
}

/// Whether every change in the checkout at `root` is reported, and worth being told: not where it
/// holds the person's home folder, in which something changes all the time, and not on a file system
/// that reports only what this machine itself changes.
pub(super) fn is_watchable(root: &Path) -> bool {
    let holds_home = home_folder()
        .and_then(|home| orchbee_git_process::canonical_path(&home).ok())
        .is_some_and(|home| Path::new(home.as_native()).starts_with(root));
    !holds_home && root.parent().is_some() && reports_every_change(root)
}

/// What tells one state of a file from another. Git replaces its files, so each state is an inode of
/// its own.
#[cfg(unix)]
type Stamp = (u64, u64, u64, (i64, i64), (i64, i64));

#[cfg(unix)]
fn stamp(metadata: &Metadata) -> Stamp {
    use std::os::unix::fs::MetadataExt;
    (
        metadata.dev(),
        metadata.ino(),
        metadata.size(),
        (metadata.mtime(), metadata.mtime_nsec()),
        (metadata.ctime(), metadata.ctime_nsec()),
    )
}

/// What tells one state of a file from another: its size and when it was created and written.
#[cfg(windows)]
type Stamp = (u64, u64, u64);

#[cfg(windows)]
fn stamp(metadata: &Metadata) -> Stamp {
    use std::os::windows::fs::MetadataExt;
    (
        metadata.file_size(),
        metadata.creation_time(),
        metadata.last_write_time(),
    )
}

/// What tells one folder from another that later takes its path.
#[cfg(unix)]
type Identity = (u64, u64);

#[cfg(unix)]
fn identity(metadata: &Metadata) -> Identity {
    use std::os::unix::fs::MetadataExt;
    (metadata.dev(), metadata.ino())
}

/// What tells one folder from another that later takes its path: when it was created.
#[cfg(windows)]
type Identity = u64;

#[cfg(windows)]
fn identity(metadata: &Metadata) -> Identity {
    use std::os::windows::fs::MetadataExt;
    metadata.creation_time()
}

/// The file system `folder` is on, past which Git looks for no repository.
#[cfg(unix)]
fn volume(folder: &Path) -> Option<u64> {
    use std::os::unix::fs::MetadataExt;
    fs::metadata(folder).ok().map(|metadata| metadata.dev())
}

/// Git for Windows looks as far as the drive's root.
#[cfg(windows)]
fn volume(_folder: &Path) -> Option<u64> {
    None
}

#[cfg(unix)]
fn home_folder() -> Option<PathBuf> {
    folder_in("HOME")
}

#[cfg(windows)]
fn home_folder() -> Option<PathBuf> {
    folder_in("HOME").or_else(|| folder_in("USERPROFILE"))
}

/// A checkout's path names a drive of this machine, never a network location.
#[cfg(windows)]
fn reports_every_change(_root: &Path) -> bool {
    true
}

/// Network and user-space file systems report at most what this machine itself changes.
#[cfg(target_os = "linux")]
fn reports_every_change(root: &Path) -> bool {
    /// The file systems that GNU coreutils counts as remote for the same reason, other than
    /// overlayfs, whose changes are this machine's, and 9P, through which a virtual machine shows
    /// folders of its host.
    const CHANGED_ELSEWHERE: [(u32, &str); 25] = [
        (0x0102_1997, "9P"),
        (0x6163_6673, "ACFS"),
        (0x5346_414f, "AFS"),
        (0x6b41_4653, "AFS in the kernel"),
        (0x6175_6673, "aufs"),
        (0x1983_0326, "BeeGFS"),
        (0x00c3_6400, "Ceph"),
        (0xff53_4d42, "CIFS"),
        (0x7375_7245, "Coda"),
        (0x6573_5546, "FUSE"),
        (0x0116_1970, "GFS2"),
        (0x4750_4653, "GPFS"),
        (0x0131_11a8, "IBRIX"),
        (0x0bd0_0bd0, "Lustre"),
        (0x564c, "NCP"),
        (0x6969, "NFS"),
        (0x7461_636f, "OCFS2"),
        (0xaad7_aaea, "PanFS"),
        (0x7c7c_6673, "Parallels"),
        (0x517b, "SMB 1"),
        (0xfe53_4d42, "SMB 2"),
        (0xbeef_dead, "StorNext"),
        (0x786f_4256, "VirtualBox"),
        (0xbacb_acbc, "VMware"),
        (0xa501_fcf5, "VxFS"),
    ];
    nix::sys::statfs::statfs(root).is_ok_and(|found| {
        // The kernel's numbers are 32 bits wide, whatever the type of the field.
        let kind = found.filesystem_type().0 as u32;
        !CHANGED_ELSEWHERE.iter().any(|(number, _)| *number == kind)
    })
}

/// Network and user-space file systems report at most what this machine itself changes.
#[cfg(target_os = "macos")]
fn reports_every_change(root: &Path) -> bool {
    nix::sys::statfs::statfs(root).is_ok_and(|found| {
        let kind = found.filesystem_type_name().to_ascii_lowercase();
        let remote = ["nfs", "smbfs", "afpfs", "webdav", "ftp", "cifs", "prl_fs"];
        !remote.contains(&kind.as_str()) && !kind.contains("fuse")
    })
}

//! The window part (AU § How the window updates, § Installing a window version, § macOS window
//! versions). The window store `<store root>/desktop/` is a second store root with its own
//! `active.json`, `install.lock` and `versions/<version>/`, each version a window directory that
//! its `desktop-files.json` lists. `update` and the automatic helper run [`update`] after their
//! runtime part; `--installer-window` runs [`installer`] on the window directory that Setup or
//! install.sh unpacked. Both end in one install: under the store root's `install.lock`, then
//! `desktop/install.lock`, after `download.lock` when a download came first, it copies exactly the
//! listed files into a private stage, each checked by size and SHA-256 as it is written and then
//! flushed, gives a file the list marks executable mode 0700 and every other 0600, makes each
//! listed link, publishes the stage without replacing, and moves the window pointer. A stored
//! version with the same list is verified and reused; one with another list is a conflict. The
//! install touches no running window and no path outside `desktop/versions/` and
//! `desktop/active.json`, but for a Linux store's first window entry, which has to be there once the
//! pointer moves; after it, [`layout::tend`] places the window entry, moves a flat layout on and
//! removes old window versions. Only where [`window_updates_live`] holds.
pub(super) mod layout;

use super::{
    Context, Error, Output, Settled,
    acquire::Source,
    answer,
    archive::{Download, Unpack},
    feed::{Window, WindowOffer},
    output, own_directory, path_limit, platform, settle_with, start,
    window_files::{self, Rules, WindowFile, WindowFiles},
};
use crate::{
    invocation::OutputFormat,
    localization::Locale,
    release_store::{ReleaseStore, open_listed_file, open_release_file, read_pointer},
};
use orchbee_local_runtime::{
    EnvironmentKind, automatic_updates_live, compare_product_versions, environment_kind,
    held_versions, window_updates_live,
};
use orchbee_release_records::{Entry, Pointer};
use serde_json::json;
use sha2::{Digest, Sha256};
use std::{
    cmp::Ordering,
    fs::{self, File},
    io::{self, Read, Write},
    path::{Path, PathBuf},
};

/// The window store's folder in the store root.
pub(super) const FOLDER: &str = "desktop";

/// What one window part did: the `desktop` member of `orchbee.update`, and the facts of
/// `--installer-window`'s answer.
pub(super) struct WindowReport {
    pub phase: &'static str,
    pub published: Option<PathBuf>,
    pub reused: bool,
    pub activated: bool,
    /// The offered window version is active or lower than the active one, and nothing changed.
    pub up_to_date: bool,
    /// The offered or installed window version, once known.
    pub version: Option<String>,
    /// The window version the pointer named active before this part, once read.
    pub active_before: Option<String>,
    pub cleanup_pending: Option<PathBuf>,
    pub error: Option<Error>,
}

impl WindowReport {
    fn new(version: Option<String>) -> Self {
        Self {
            phase: "manifest",
            published: None,
            reused: false,
            activated: false,
            up_to_date: false,
            version,
            active_before: None,
            cleanup_pending: None,
            error: None,
        }
    }

    /// The `desktop` member of the `orchbee.update` result.
    pub(super) fn document(&self) -> serde_json::Value {
        json!({
            "phase": self.phase, "releasePath": self.published, "reused": self.reused,
            "activated": self.activated, "upToDate": self.up_to_date,
            "releaseVersion": self.version, "cleanupPending": self.cleanup_pending,
            "error": self.error.map(Error::code),
        })
    }
}

/// The window part of one update whose runtime part succeeded, or none when the run has no window
/// part: this build or platform installs no window versions, the store root has no `desktop`
/// folder, the feed offers no window, or the store's active runtime version is lower than the
/// offered window, whose bundled Client would then start its Session from its own folder, so the
/// window waits for a later run. An automatic run publishes the window version of the runtime
/// version it staged without activating it; one that had no runtime version to stage has a window
/// part only for a window left behind ([`Step::Follow`]). A malformed offer fails the window part
/// alone. Wherever there is a window store, its arrangement follows, whether or not the run had a
/// window part, unless the run was interrupted.
pub(super) fn update(
    root: &Path,
    source: &Source,
    offer: &WindowOffer,
    unpack: Unpack<'_>,
    announce: &dyn Fn(&str, u64),
    step: Step<'_>,
    context: &mut Context,
) -> Option<WindowReport> {
    if !window_updates_live() {
        return None;
    }
    let desktop = root.join(FOLDER);
    // A link or a file in its place is no window store.
    if !fs::symlink_metadata(&desktop).is_ok_and(|metadata| metadata.is_dir()) {
        return None;
    }
    let report = version_step(root, source, offer, unpack, announce, step, context);
    if context.check().is_ok() {
        layout::tend(root);
    }
    report
}

/// What the window part of one run does with the offered window version.
#[derive(Clone, Copy)]
pub(super) enum Step<'a> {
    /// `update`: installs and activates it when the active runtime version is not lower.
    Activate,
    /// The automatic helper that staged this runtime version: publishes the window of that same
    /// version, without activating it.
    Stage(&'a str),
    /// The automatic helper that found nothing to stage. A person installed the active runtime
    /// version by a way that brings no window: install.sh, npm, or an update of another computer
    /// that connects to this one. A window that stayed behind it is installed and activated as
    /// `update` does it, so the open window goes over by itself; no later run would offer it.
    Follow,
}

/// The window part's version step, or none when the run has no window part.
fn version_step(
    root: &Path,
    source: &Source,
    offer: &WindowOffer,
    unpack: Unpack<'_>,
    announce: &dyn Fn(&str, u64),
    step: Step<'_>,
    context: &mut Context,
) -> Option<WindowReport> {
    let window = match offer {
        WindowOffer::Absent => return None,
        WindowOffer::Invalid => {
            let mut report = WindowReport::new(None);
            report.error = Some(Error::ManifestInvalid);
            return Some(report);
        }
        WindowOffer::Offered(window) => window,
    };
    let runtime = current_pointer(root)?;
    let reached =
        compare_product_versions(&runtime.active.product, &window.version) != Ordering::Less;
    let activate = match step {
        Step::Activate if reached => true,
        Step::Follow if reached && left_behind(root, &runtime, &window.version) => true,
        Step::Stage(staged) if staged == window.version => false,
        Step::Activate | Step::Follow | Step::Stage(_) => return None,
    };
    let mut report = WindowReport::new(Some(window.version.clone()));
    let mut part = || {
        offered(
            root,
            source,
            window,
            unpack,
            announce,
            activate,
            context,
            &mut report,
        )
    };
    // A stored copy that is damaged is fetched again by the same run.
    let result = match part() {
        Err(error) if error.damaged() && discard_damaged(root, &window.version) => part(),
        result => result,
    };
    report.error = result.err();
    Some(report)
}

/// [`super::install::discard_damaged`] for the stored window version `version`.
fn discard_damaged(root: &Path, version: &str) -> bool {
    super::install::withdraw_ready(root, version).is_some_and(|_root_store| {
        ReleaseStore::acquire(&root.join(FOLDER))
            .is_ok_and(|store| super::retention::remove_damaged(&store, version))
    })
}

/// Whether the window that goes with the store's `runtime` may be older than the offered window
/// `version`. The window pointer tells. A window from a macOS disk image or a Linux AppImage has
/// none until its first update: it is taken for the version the runtime store began with, behind
/// once that one was replaced. One opened over an older store is not behind and costs one download.
fn left_behind(root: &Path, runtime: &Pointer, version: &str) -> bool {
    current_pointer(&root.join(FOLDER)).map_or(runtime.previous.is_some(), |window| {
        compare_product_versions(&window.active.product, version) == Ordering::Less
    })
}

/// The offered window version that [`Step::Follow`] would install now: the active runtime has
/// reached it and the window may have stayed behind. It reads the two pointers and changes nothing.
pub(super) fn left_behind_offer(root: &Path, offer: &WindowOffer) -> Option<String> {
    let WindowOffer::Offered(window) = offer else {
        return None;
    };
    let runtime = current_pointer(root)?;
    let follows = expects_part(root, offer, &window.version)
        && compare_product_versions(&runtime.active.product, &window.version) != Ordering::Less
        && left_behind(root, &runtime, &window.version);
    follows.then(|| window.version.clone())
}

/// Whether a run that staged the runtime version `version` also stages its window part: the
/// store has a window store and the feed offers a window of that same version.
pub(super) fn expects_part(root: &Path, offer: &WindowOffer, version: &str) -> bool {
    window_updates_live()
        && fs::symlink_metadata(root.join(FOLDER)).is_ok_and(|metadata| metadata.is_dir())
        && matches!(offer, WindowOffer::Offered(window) if window.version == version)
}

/// The active window version of the window store below `root`.
pub(super) fn active_version(root: &Path) -> Option<String> {
    current_pointer(&root.join(FOLDER)).map(|pointer| pointer.active.product)
}

/// The staged window version `version` of the window store below `root`, bound to the SHA-256 of
/// its list, when the store holds it.
pub(super) fn staged_entry(root: &Path, version: &str) -> Option<Entry> {
    let directory = root.join(FOLDER).join("versions").join(version);
    let bytes = stored_bytes(&directory)?;
    let list = WindowFiles::parse(&bytes, Rules::own())?;
    (list.version == version).then_some(Entry {
        product: list.version,
        manifest: list.identity,
    })
}

/// The bytes of the window archive that the window part of a run whose runtime part leaves
/// `runtime` active would download, as [`update`], [`version_step`] and [`decide`] find the window
/// store now without a lock; 0 when it would download none. A stored offered version is verified
/// or refused, and a version below the active one is left, without a download. It reads and
/// changes nothing else, so a run's progress can count the window archive before the runtime
/// part's own transfer starts.
pub(super) fn expected_download(root: &Path, runtime: &str, offer: &WindowOffer) -> u64 {
    let WindowOffer::Offered(window) = offer else {
        return 0;
    };
    let desktop = root.join(FOLDER);
    let downloads = window_updates_live()
        && fs::symlink_metadata(&desktop).is_ok_and(|metadata| metadata.is_dir())
        && compare_product_versions(runtime, &window.version) != Ordering::Less
        && !desktop
            .join("versions")
            .join(&window.version)
            .try_exists()
            .unwrap_or(true)
        && current_pointer(&desktop).is_none_or(|pointer| {
            compare_product_versions(&pointer.active.product, &window.version) != Ordering::Greater
        });
    if downloads { window.archive.size } else { 0 }
}

/// What the window store says the part does next.
enum Next {
    /// Up to date: nothing was requested or written.
    Done,
    /// The offered version is stored with the offered list, not active: verify and activate it.
    Stored(WindowFiles),
    /// Download, unpack and install the window archive.
    Download,
}

/// Decides from the feed and the window store alone, then, under `download.lock` and after deciding
/// again, installs the stored copy of the offered window version, or downloads the window archive
/// bounded by its signed size, checks its size and SHA-256, unpacks it, requires its list to be the
/// one the feed binds, and installs that; activated only when `activate` says so. A version the
/// ready record already names with the offered list is staged already and verified no more.
#[expect(
    clippy::too_many_arguments,
    reason = "one step of the window part, over the run's own values"
)]
fn offered(
    root: &Path,
    source: &Source,
    window: &Window,
    unpack: Unpack<'_>,
    announce: &dyn Fn(&str, u64),
    activate: bool,
    context: &mut Context,
    report: &mut WindowReport,
) -> Result<(), Error> {
    context.check()?;
    let desktop = root.join(FOLDER);
    match decide(&desktop, window, context, report)? {
        Next::Done => return Ok(()),
        Next::Stored(list) if !activate && ready_names_window(root, &list) => {
            report.published = Some(desktop.join("versions").join(&window.version));
            report.reused = true;
            report.phase = "complete";
            return Ok(());
        }
        Next::Stored(_) | Next::Download => {}
    }
    report.phase = "download";
    let mut download = Download::acquire(root, context, &mut report.cleanup_pending)?;
    let result = (|| {
        // Another update may have finished while this one read the feed.
        let (from, list) = match decide(&desktop, window, context, report)? {
            Next::Done => return Ok(()),
            Next::Stored(list) => (desktop.join("versions").join(&window.version), list),
            Next::Download => {
                let archive = source.artifact(&window.archive.url)?;
                announce(&window.version, window.archive.size);
                context
                    .progress
                    .transfer(&window.version, window.archive.size, 0);
                let verified = download.fetch(&archive, &window.archive, context)?;
                let unpacked = download.unpack(verified, unpack, context)?;
                report.phase = "verify";
                // The archive's one folder holds the very list the signed feed binds.
                let list = source_list(&unpacked)
                    .filter(|list| list.identity == window.list && list.version == window.version)
                    .ok_or(Error::ManifestInvalid)?;
                (unpacked, list)
            }
        };
        // The window part is the run's last, so nothing downloads after it.
        context.progress.install(&window.version, 0);
        let goal = if activate { Goal::Active } else { Goal::Stored };
        install(root, &from, &list, Lower::Leave, goal, context, report)
    })();
    download.finish(&mut report.cleanup_pending);
    result
}

/// Decides from the window pointer and `desktop/versions/` alone, without a lock, in the runtime's
/// order: the offered version is active with the offered list, or lower than the active one (up to
/// date); it is stored with another list (`version-conflict`); it is stored with the offered list;
/// otherwise it must be downloaded. Nothing is requested or written.
fn decide(
    desktop: &Path,
    window: &Window,
    context: &mut Context,
    report: &mut WindowReport,
) -> Result<Next, Error> {
    let pointer = current_pointer(desktop);
    report.active_before = pointer
        .as_ref()
        .map(|pointer| pointer.active.product.clone());
    let stored = stored_list(desktop, &window.version, context)?;
    if let Some(active) = pointer.map(|pointer| pointer.active) {
        let identity = stored.as_ref().map(|list| list.identity.as_str());
        if active.product == window.version
            && active.manifest == window.list
            && identity == Some(window.list.as_str())
        {
            report.published = Some(desktop.join("versions").join(&window.version));
            report.reused = true;
            report.activated = true;
            report.up_to_date = true;
            report.phase = "complete";
            return Ok(Next::Done);
        }
        // A window version never moves down.
        if compare_product_versions(&active.product, &window.version) == Ordering::Greater {
            report.up_to_date = true;
            report.phase = "complete";
            return Ok(Next::Done);
        }
    }
    match stored {
        None => Ok(Next::Download),
        Some(list) if list.identity == window.list => Ok(Next::Stored(list)),
        Some(_) => Err(Error::VersionConflict),
    }
}

/// Whether the store root's ready record names the window version `list` describes with that list.
fn ready_names_window(root: &Path, list: &WindowFiles) -> bool {
    orchbee_local_runtime::PrivateCache::read_existing(
        root,
        orchbee_local_runtime::RELEASE_READY,
        orchbee_local_runtime::RELEASE_POINTER_LIMIT,
    )
    .ok()
    .flatten()
    .and_then(|bytes| orchbee_local_runtime::ReadyRecord::parse(&bytes))
    .and_then(|ready| ready.window)
    .is_some_and(|window| window.product == list.version && window.manifest == list.identity)
}

/// What a version above the active window version does to an install.
#[derive(Clone, Copy)]
enum Lower {
    /// `--installer-window`: refused as `downgrade-refused`, as `install` refuses.
    Refuse,
    /// The window part: left alone, up to date.
    Leave,
    /// `install <version> --allow-downgrade`: the window version moves down with the runtime.
    Allow,
}

/// How far an install takes a window version.
#[derive(Clone, Copy, Eq, PartialEq)]
pub(super) enum Goal {
    /// The version is stored, verified, and nothing becomes active.
    Stored,
    /// The version is stored, verified, and active.
    Active,
    /// The stored version is active: this run verified its files a moment ago
    /// ([`verify_staged`]), so they are not read again.
    VerifiedActive,
}

/// Installs the window version `list` names from `from`, the folder that holds its files, into the
/// window store under both writer locks, and, when `goal` says so, makes it the active window
/// version. The decision is taken again under the locks: a version a fallback holds is refused as
/// `version-held`, a higher active version is refused or left as `lower` says, a stored copy with
/// the same list is verified and reused, and one with another list is a conflict.
fn install(
    root: &Path,
    from: &Path,
    list: &WindowFiles,
    lower: Lower,
    goal: Goal,
    context: &mut Context,
    report: &mut WindowReport,
) -> Result<(), Error> {
    context.check()?;
    #[cfg(target_os = "macos")]
    platform::admit_bundle_folders();
    let desktop = root.join(FOLDER);
    // The store root's lock first, as every writer takes it, so one update runs at a time.
    let root_store = acquire(root, context)?;
    let runtime = root_store
        .pointer()
        .ok()
        .flatten()
        .and_then(|bytes| Pointer::parse(&bytes));
    // A store of another environment's builds is never written.
    if runtime
        .as_ref()
        .is_some_and(super::install::other_environment)
    {
        return Err(Error::InstallLocation);
    }
    // A window of a version the runtime store holds after a failed move is never installed again.
    if automatic_updates_live()
        && runtime
            .as_ref()
            .is_some_and(|pointer| held_versions(pointer).contains(&list.version))
    {
        return Err(Error::VersionHeld);
    }
    let mut store = acquire(&desktop, context)?;
    let current = store
        .pointer()
        .map_err(|error| context.storage(&desktop, &error))?
        .and_then(|bytes| Pointer::parse(&bytes));
    report.active_before = current
        .as_ref()
        .map(|pointer| pointer.active.product.clone());
    if current.as_ref().is_some_and(|pointer| {
        compare_product_versions(&pointer.active.product, &list.version) == Ordering::Greater
    }) {
        match lower {
            Lower::Refuse => return Err(Error::DowngradeRefused),
            Lower::Leave => {
                report.up_to_date = true;
                report.phase = "complete";
                return Ok(());
            }
            Lower::Allow => {}
        }
    }
    let destination = store
        .version_path(&list.version)
        .map_err(|error| context.storage(&desktop, &error))?;
    // A window program too long to start would activate and then fail to open, so the refusal
    // comes before anything is published or activated.
    if !executables_fit(&destination, list) {
        return Err(Error::InstallLocation);
    }
    if destination
        .try_exists()
        .map_err(|error| context.storage(&destination, &error))?
    {
        // A version is built once, so another list under its name is a conflict.
        if stored_bytes(&destination).ok_or(Error::CohortInvalid)? != list.encoded {
            return Err(Error::VersionConflict);
        }
        report.phase = "verify";
        if goal != Goal::VerifiedActive {
            verify(&destination, list, context)?;
        }
        report.reused = true;
    } else {
        publish(&store, &desktop, from, list, context, report)?;
    }
    report.published = Some(destination);
    if goal == Goal::Stored {
        // Kept from the arrangement's removals until the ready record names it.
        store.mark_pending(&list.version);
        report.phase = "complete";
        return Ok(());
    }
    report.phase = "activate";
    let entry = Entry {
        product: list.version.clone(),
        manifest: list.identity.clone(),
    };
    if current
        .as_ref()
        .is_none_or(|pointer| pointer.active != entry)
    {
        #[cfg(target_os = "linux")]
        layout::place_first_entry(&desktop, &list.version);
        store
            .replace_pointer(&Pointer::activate(current, entry).encode())
            .map_err(|error| context.storage(&desktop, &error))?;
    }
    report.activated = true;
    report.phase = "complete";
    Ok(())
}

/// Whether every executable of the window version at `directory` fits the Windows program path
/// limit. Only executables start as programs; other listed files are read in place.
fn executables_fit(directory: &Path, list: &WindowFiles) -> bool {
    list.files
        .iter()
        .filter(|file| file.executable)
        .all(|file| path_limit::program_fits(&at(directory, &file.path)))
}

/// Stages the list and every listed file and link, then publishes the stage as
/// `desktop/versions/<version>`. Files come before links, so no file is written through a link.
fn publish(
    store: &ReleaseStore,
    desktop: &Path,
    from: &Path,
    list: &WindowFiles,
    context: &mut Context,
    report: &mut WindowReport,
) -> Result<(), Error> {
    let grammar = Rules::own().grammar();
    let mut stage = store
        .stage()
        .map_err(|error| context.storage(desktop, &error))?;
    let staged = stage.path().to_owned();
    let result = (|| {
        report.phase = "verify";
        {
            // Closed before the stage is renamed, which Windows refuses while a file in it is open.
            let (path, mut file) = stage
                .create_file(window_files::NAME)
                .map_err(|error| context.storage(&staged.join(window_files::NAME), &error))?;
            file.write_all(&list.encoded)
                .and_then(|()| file.sync_all())
                .map_err(|error| context.storage(&path, &error))?;
        }
        for listed in &list.files {
            context.check()?;
            let (path, mut file) = stage
                .create_file_as(grammar, &listed.path)
                .map_err(|error| context.storage(&at(&staged, &listed.path), &error))?;
            let mut input =
                platform::open_source_file(&at(from, &listed.path)).map_err(|_| Error::Checksum)?;
            check(&mut input, listed, Some((&path, &mut file)), context)?;
            if listed.executable {
                stage
                    .mark_executable(&file)
                    .map_err(|error| context.storage(&path, &error))?;
            }
        }
        for link in &list.links {
            stage
                .create_link(&link.path, &link.target)
                .map_err(|error| context.storage(&at(&staged, &link.path), &error))?;
        }
        context.check()?;
        report.phase = "publish";
        stage
            .publish(&list.version)
            .map_err(|error| context.storage(&staged, &error))?;
        Ok(())
    })();
    if stage.cleanup().is_err() {
        report.cleanup_pending = Some(stage.retain_for_recovery());
    }
    result
}

/// Checks every listed file of a stored window version by size and SHA-256, and every listed link
/// by its target.
fn verify(directory: &Path, list: &WindowFiles, context: &mut Context) -> Result<(), Error> {
    let grammar = Rules::own().grammar();
    for listed in &list.files {
        let mut file =
            open_listed_file(directory, &listed.path, grammar).map_err(|_| Error::Checksum)?;
        check(&mut file, listed, None, context)?;
    }
    for link in &list.links {
        let target = fs::read_link(at(directory, &link.path)).map_err(|_| Error::Checksum)?;
        if target != Path::new(&link.target) {
            return Err(Error::Checksum);
        }
    }
    Ok(())
}

/// Reads `input` to its end, at most the listed size, writing each read into `output` when given
/// and flushing it at the end, and requires the listed length and SHA-256.
fn check(
    input: &mut File,
    listed: &WindowFile,
    mut output: Option<(&Path, &mut File)>,
    context: &mut Context,
) -> Result<(), Error> {
    let mut hash = Sha256::new();
    let mut left = listed.size;
    let mut buffer = [0_u8; 64 * 1024];
    loop {
        context.check()?;
        let count = input.read(&mut buffer).map_err(|_| Error::Checksum)?;
        if count == 0 {
            break;
        }
        left = u64::try_from(count)
            .ok()
            .and_then(|count| left.checked_sub(count))
            .ok_or(Error::Checksum)?;
        hash.update(&buffer[..count]);
        if let Some((path, file)) = output.as_mut() {
            file.write_all(&buffer[..count])
                .map_err(|error| context.storage(path, &error))?;
        }
    }
    if left != 0 || crate::hex::encode(&hash.finalize()) != listed.sha256 {
        return Err(Error::Checksum);
    }
    if let Some((path, file)) = output {
        file.sync_all()
            .map_err(|error| context.storage(path, &error))?;
    }
    Ok(())
}

/// Takes the writer lock of the store root `root`; a held lock is another update.
fn acquire(root: &Path, context: &mut Context) -> Result<ReleaseStore, Error> {
    ReleaseStore::acquire(root).map_err(|error| {
        if error.kind() == io::ErrorKind::WouldBlock {
            Error::Busy
        } else {
            context.storage(root, &error)
        }
    })
}

/// The pointer of the store root `root`, read without its lock; none when it is missing or
/// unreadable.
fn current_pointer(root: &Path) -> Option<Pointer> {
    read_pointer(root)
        .ok()
        .flatten()
        .and_then(|bytes| Pointer::parse(&bytes))
}

/// The admitted list of the stored window version `version`, read without a lock; none when the
/// version is not stored.
///
/// # Errors
/// `cohort-invalid` when its list cannot be read or admitted, `storage` when its presence cannot
/// be told.
fn stored_list(
    desktop: &Path,
    version: &str,
    context: &mut Context,
) -> Result<Option<WindowFiles>, Error> {
    let directory = desktop.join("versions").join(version);
    if !directory
        .try_exists()
        .map_err(|error| context.storage(&directory, &error))?
    {
        return Ok(None);
    }
    stored_bytes(&directory)
        .and_then(|bytes| WindowFiles::parse(&bytes, Rules::own()))
        .map(Some)
        .ok_or(Error::CohortInvalid)
}

/// The list bytes a stored window version holds, read without following a link.
fn stored_bytes(directory: &Path) -> Option<Vec<u8>> {
    let file = open_release_file(directory, window_files::NAME).ok()?;
    bounded(file)
}

/// The admitted list of the window directory `from`, which an unpacked archive or an installer
/// holds; it need not be private.
fn source_list(from: &Path) -> Option<WindowFiles> {
    let file = platform::open_source_file(&from.join(window_files::NAME)).ok()?;
    WindowFiles::parse(&bounded(file)?, Rules::own())
}

/// At most one byte more than a list may hold, so a longer one is refused by the reader.
fn bounded(file: File) -> Option<Vec<u8>> {
    let mut bytes = Vec::new();
    file.take(window_files::LIMIT as u64 + 1)
        .read_to_end(&mut bytes)
        .ok()?;
    Some(bytes)
}

/// The path of the list path `relative` below `directory`, one component at a time.
fn at(directory: &Path, relative: &str) -> PathBuf {
    relative
        .split('/')
        .fold(directory.to_path_buf(), |path, part| path.join(part))
}

/// The window directory the running Client is bundled in: `<window>\resources\cohort\` on Windows,
/// `<window>/resources/cohort/` on Linux and `<window>/<name>.app/Contents/Resources/cohort/` on
/// macOS, where the list sits beside the bundle. A Client anywhere else has none.
fn bundled_window() -> Result<PathBuf, Error> {
    let cohort = own_directory()?;
    orchbee_local_runtime::window_of_cohort(&cohort)
        .map(Path::to_path_buf)
        .ok_or(Error::NotReleaseDirectory)
}

/// Whether `install` also makes the window store: on macOS and Linux, where window updates run,
/// when the running Client is a window application's bundled one. A copy dragged from the macOS
/// disk image carries no window list, which sits beside the bundle because a file inside it would
/// break its seal, and a Linux AppImage window lies in a mount that ends with it, so neither is a
/// window version; the store gains the empty window store instead, and the window part of every
/// later update installs the next window version there. A Debian package's window stays in
/// `/opt/<stem>` and carries its list, so `install` stores it too ([`install_package`]). Windows
/// Setup runs `--installer-window`.
pub(super) fn install_makes_store() -> bool {
    cfg!(unix) && window_updates_live() && bundled_window().is_ok()
}

/// The window part of `install` run from a Linux Debian package's bundled Client, after its runtime
/// part: the package's window folder `/opt/<stem>` is installed into the window store and made
/// active, as `--installer-window` installs Setup's, so the store's menu entry, which shadows the
/// package's own, starts the package's version and a package upgrade reaches the store at once. A
/// higher active window version is left as it is. None for any other Client, and where window
/// updates do not run. The arrangement follows unless the run was interrupted.
pub(super) fn install_package(root: &Path, context: &mut Context) -> Option<WindowReport> {
    if !cfg!(target_os = "linux") || !window_updates_live() {
        return None;
    }
    let window = bundled_window().ok()?;
    if window != Path::new("/opt").join(orchbee_local_runtime::environment_stem()) {
        return None;
    }
    let mut report = WindowReport::new(None);
    report.phase = "manifest";
    report.error = source_list(&window)
        .ok_or(Error::ManifestInvalid)
        .and_then(|list| {
            report.version = Some(list.version.clone());
            install(
                root,
                &window,
                &list,
                Lower::Leave,
                Goal::Active,
                context,
                &mut report,
            )
        })
        .err();
    if context.check().is_ok() {
        layout::tend(root);
    }
    Some(report)
}

/// Creates the window store `<root>/desktop/` with its lock and `versions/` when it is missing,
/// under the store root's lock and then its own, as every window install takes them; a store that
/// exists is left as it is.
pub(super) fn make_store(root: &Path, context: &mut Context) -> Result<(), Error> {
    context.check()?;
    let _root = acquire(root, context)?;
    acquire(&root.join(FOLDER), context).map(drop)
}

/// Verifies every file of the staged window version `version` in place, for a run that must know
/// that the window version can follow before its runtime version becomes active. A damaged one
/// leaves the store, so that the next run fetches it again; nothing else is written.
///
/// # Errors
/// `not-staged` when the window store holds no such version; otherwise the first refusal.
pub(super) fn verify_staged(
    root: &Path,
    version: &str,
    context: &mut Context,
) -> Result<(), Error> {
    let desktop = root.join(FOLDER);
    let result = (|| {
        let list = stored_list(&desktop, version, context)?.ok_or(Error::NotStaged)?;
        let directory = desktop.join("versions").join(version);
        if !executables_fit(&directory, &list) {
            return Err(Error::InstallLocation);
        }
        verify(&directory, &list, context)
    })();
    if result.is_err_and(Error::damaged) {
        discard_damaged(root, version);
    }
    result
}

/// The window part of `install <version>`: makes the window version `version`, which an automatic
/// run staged in the window store below `root`, the active window version, verified again in place
/// unless `goal` says that this run did so already; a higher active window version moves down only
/// when `allow_downgrade` says so. None when the run has no window part: no window store, or no
/// staged window of that version. The arrangement follows unless the run was interrupted.
pub(super) fn install_staged(
    root: &Path,
    version: &str,
    allow_downgrade: bool,
    goal: Goal,
    context: &mut Context,
) -> Option<WindowReport> {
    if !window_updates_live() {
        return None;
    }
    let desktop = root.join(FOLDER);
    let from = desktop.join("versions").join(version);
    if !fs::symlink_metadata(&from).is_ok_and(|metadata| metadata.is_dir()) {
        return None;
    }
    let mut report = WindowReport::new(Some(version.to_owned()));
    report.phase = "verify";
    let lower = if allow_downgrade {
        Lower::Allow
    } else {
        Lower::Refuse
    };
    report.error = stored_list(&desktop, version, context)
        .and_then(|list| list.ok_or(Error::CohortInvalid))
        .and_then(|list| install(root, &from, &list, lower, goal, context, &mut report))
        .err();
    if context.check().is_ok() {
        layout::tend(root);
    }
    Some(report)
}

/// `--tend-window-store`: runs [`layout::tend`] on this build's store root outside development,
/// writes nothing and exits 0. Desktop Main runs it shortly after startup so retired window
/// versions and flat-layout leftovers whose process has exited leave disk without waiting for a
/// later update.
pub(crate) fn tend_store() -> Output {
    if window_updates_live()
        && environment_kind() != EnvironmentKind::Development
        && let Ok(root) = platform::install_root()
    {
        layout::tend(&root);
    }
    Output {
        status: 0,
        stdout: Vec::new(),
        stderr: String::new(),
        finalization: None,
    }
}

/// `--installer-window`: installs the window directory the running Client is bundled in, as
/// Setup or install.sh unpacked it, into the window store of this build's store root, creating the
/// `desktop` folder when it is missing, and makes it the active window version; then, whatever the
/// install answered, the window store's arrangement follows unless the run was interrupted. It
/// answers like `install`, with one `orchbee.install` document whatever the outcome: exit 0, or 3
/// with `downgrade-refused` when a higher window version is active and stays active, with
/// `version-held` when a fallback holds this version, or with `version-conflict`. It ignores the
/// store's runtime version otherwise: a window above it hands its Session start to the store's
/// Client once its own runtime is installed there. A development build refuses.
pub(crate) fn installer(locale: Locale) -> Output {
    let mut context = match start(
        super::super::execution::Capability::ReleaseInstall,
        OutputFormat::Json,
        locale,
    ) {
        Ok(context) => context,
        Err(output) => return *output,
    };
    let mut report = WindowReport::new(None);
    report.phase = "source";
    let mut store_root = None;
    let result = (|| {
        context.check()?;
        if environment_kind() == EnvironmentKind::Development {
            return Err(Error::DevelopmentBuild);
        }
        let window = bundled_window()?;
        let root = store_root.insert(platform::install_root().map_err(|_| Error::InstallLocation)?);
        report.phase = "manifest";
        let list = source_list(&window).ok_or(Error::ManifestInvalid)?;
        report.version = Some(list.version.clone());
        install(
            root,
            &window,
            &list,
            Lower::Refuse,
            Goal::Active,
            &mut context,
            &mut report,
        )
    })();
    if let Some(root) = store_root.filter(|_| context.check().is_ok()) {
        layout::tend(&root);
    }
    let settled = settle_with(context, None, report.cleanup_pending.is_some(), result);
    answer_installer(&report, settled, locale)
}

/// The helper's whole answer: the `orchbee.install` document, whose runtime-only members are null
/// or `not-requested`, and nothing on standard error.
fn answer_installer(report: &WindowReport, settled: Settled, locale: Locale) -> Output {
    let document = json!({
        "schema": "orchbee.install", "version": 1,
        "result": {
            "phase": report.phase, "channel": null,
            "releaseVersion": report.version, "buildId": null,
            "releasePath": report.published, "reused": report.reused, "activated": report.activated,
            "activeBefore": report.active_before, "pathStep": "not-requested",
            "cleanupPending": report.cleanup_pending,
            "error": settled.error.map(Error::code), "interrupted": settled.interrupted,
        }
    });
    let encoded = output::encode_document(&document);
    answer(encoded, String::new(), settled, OutputFormat::Json, locale)
}

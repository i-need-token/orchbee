//! The install and activation engine below the CLI's build checks. Every location, key and
//! command it uses arrives as a value, so tests drive it in process with the test key and fixture
//! roots while only the CLI entry layer reads the release environment.
use super::{
    Context, Error, Report,
    acquire::Source,
    archive::{Download, Unpack},
    complete,
    feed::Feed,
    install::{self, Activation, Completion, Probe, Standing, Stored},
    manifest::{self, Release},
    notes, path_step, retention,
    signature::{self, Refusal, TrustedKey, TrustedManifest},
    window,
};
use crate::{cli::configuration, release_store::ReleaseStore};
use orchbee_local_runtime::{UpdateChannel, automatic_updates_live};
use orchbee_release_records::{Entry, Pointer};
use std::{
    ffi::OsString,
    path::{Path, PathBuf},
};

/// Everything one update reads besides the feed itself.
pub(super) struct Inputs<'a> {
    /// The channel `channel set` saves before anything else.
    pub(super) channel: Option<UpdateChannel>,
    /// The environment through which the settings file and the data root resolve.
    pub(super) state: &'a dyn Fn(&str) -> Option<OsString>,
    /// The feed location before `{channel}` expansion; absent means unconfigured.
    pub(super) feed_source: Option<String>,
    /// The public keys a feed or manifest signature must verify against.
    pub(super) keys: &'a [TrustedKey],
    /// The admitted store root, or why its configuration was refused.
    pub(super) install_root: Result<PathBuf, Error>,
    /// Whether a loopback feed address is admitted. Only a test build passes true.
    pub(super) loopback: bool,
    /// Whether the run activates what it installs, only stages it, or only looks for it.
    pub(super) mode: RunMode,
    pub(super) probe: Probe,
    pub(super) activation: Activation,
    /// Unpacks the verified archive into its private folder.
    pub(super) unpack: Unpack<'a>,
    /// Told which part's archive, the offered version and the archive's signed size once, just
    /// before that archive's transfer starts; never for a part that ends without one.
    pub(super) announce: &'a dyn Fn(Part, &str, u64),
}

/// The two parts of an update, each with its own archive.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Part {
    /// The release directory of the CLI, Server, Worker and Terminal Host.
    Runtime,
    /// The window version, after the runtime part.
    Window,
}

/// Everything one `install` reads.
pub(super) struct InstallInputs<'a> {
    /// The signed release directory the running Client sits in, or why it has none.
    pub(super) directory: Result<PathBuf, Error>,
    /// The public keys a manifest signature must verify against.
    pub(super) keys: &'a [TrustedKey],
    /// The admitted store root, or why its configuration was refused.
    pub(super) install_root: Result<PathBuf, Error>,
    pub(super) probe: Probe,
    pub(super) activation: Activation,
    /// Whether the install also makes the window store, as it does from a macOS window
    /// application's bundled cohort.
    pub(super) window_store: bool,
    pub(super) completion: Completion,
}

/// Whether a run activates the offered version, only stages it, or only says that there is one.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum RunMode {
    /// `update`: the offered version becomes active, runtime and window part, and the completion's
    /// PATH step places the launcher and names `bin` in the user `Path`.
    Update,
    /// The automatic helper: the offered version is downloaded, verified and published, runtime
    /// and window part, and the ready record names it; nothing becomes active, and the user `Path`
    /// and the launcher are never read or written. Only a person's `install <version>`, or their
    /// opening Orchbee ([`super::opening`]), activates it. With nothing to stage, a window older
    /// than the active runtime follows that runtime ([`window::Step::Follow`]).
    Stage,
    /// The automatic helper while `update.automatic` is off: the feed is read and verified and the
    /// store decides, held versions included, as for the other modes, and `available` names what a
    /// run that downloads would bring. Of that version only its release notes are requested, the
    /// one thing the run writes and holds a lock for.
    Check,
}

/// Everything one `install <version>` reads: a version an automatic run staged in the store.
pub(super) struct StagedInputs<'a> {
    pub(super) version: &'a str,
    /// The public keys the stored manifest's signature must verify against.
    pub(super) keys: &'a [TrustedKey],
    /// The admitted store root, or why its configuration was refused.
    pub(super) install_root: Result<PathBuf, Error>,
    pub(super) probe: Probe,
    pub(super) activation: Activation,
    /// `--no-path`: the completion runs without the PATH step even where the store keeps it.
    pub(super) no_path: bool,
    pub(super) allow_downgrade: bool,
}

/// What the store says an update does next.
enum Next {
    /// Up to date or lower: the run is complete and nothing was requested or written.
    Done,
    /// The offered version is already stored, not active: activate it without the archive.
    Stored {
        manifest: Vec<u8>,
        signature: Vec<u8>,
    },
    /// Download, unpack and install the archive.
    Download,
}

/// Saves the channel, then reads and verifies the signed feed and decides from it and the store
/// alone, so "up to date", a lower feed and a version conflict end before any archive request.
/// Otherwise, under the download lock and after deciding again, it activates a stored copy of the
/// offered version, or announces the one archive, downloads it bounded by its signed size, checks
/// its size and SHA-256, unpacks it and installs the unpacked release directory exactly as
/// `install` does, which verifies the release's own signature and every file again. Under
/// [`RunMode::Stage`] it publishes the version and its window part without activating either and
/// then names them in the ready record; under [`RunMode::Check`] it ends once it has decided. Each
/// reached phase is recorded in `report`.
/// A settings file that cannot be saved or read stops the run with its typed reason in `report`. A
/// channel switch is the person's choice, so it may move to a lower version. Once that runtime
/// part succeeded, the window part runs and records itself in `report.desktop`; its failure is
/// its own and leaves the runtime part's outcome as it was. A run that found a newer version for a
/// store that had one ends with its release notes ([`notes::keep`]), whatever becomes of them.
///
/// # Errors
/// Returns the runtime part's first refusal or failure; `report` keeps the phase and every
/// committed effect. The download folder holds only its lock afterwards, unless `cleanupPending`
/// names it.
pub(super) fn run(
    inputs: &Inputs<'_>,
    context: &mut Context,
    report: &mut Report,
) -> Result<(), Error> {
    context.check()?;
    if let Some(channel) = inputs.channel {
        match orchbee_local_runtime::set_update_channel(channel, inputs.state) {
            Ok(path) => report.config_path = Some(path),
            Err(error) => return Err(report.configuration(error.into())),
        }
        report.channel_saved = true;
    }
    let selected = match configuration::read_valid(inputs.state) {
        Ok(load) => load.settings.update_channel,
        Err(error) => return Err(report.configuration(error)),
    };
    report.channel = Some(selected);
    report.phase = "source";
    // A build without a trusted key can install nothing, so it never contacts a feed.
    if inputs.keys.is_empty() {
        return Err(Error::SigningKeysUnavailable);
    }
    let source = Source::configured(inputs.feed_source.as_deref(), selected, inputs.loopback)?;
    report.phase = "manifest";
    let feed = admit_feed(&source, inputs.keys, &manifest::own_platform(), context)?;
    if feed.channel != selected {
        return Err(Error::ManifestInvalid);
    }
    report.version = Some(feed.version.clone());
    report.build_id = Some(feed.build_id.clone());
    let root = inputs.install_root.clone()?;
    parts(inputs, &source, &feed, &root, context, report)?;
    let window = report.desktop.as_ref();
    let found = !report.up_to_date
        || report.available.is_some()
        || window.is_some_and(|window| !window.up_to_date);
    if found && report.active_before.is_some() {
        notes::keep(&root, &source, &feed, context);
    }
    Ok(())
}

/// The runtime part and the window part of [`run`] once the feed is admitted, up to the ready
/// record of a run that only stages.
fn parts(
    inputs: &Inputs<'_>,
    source: &Source,
    feed: &Feed,
    root: &Path,
    context: &mut Context,
    report: &mut Report,
) -> Result<(), Error> {
    // A store whose latest install ran with `--no-path` keeps the PATH step off for its updates.
    let completion = Completion {
        path: inputs.mode == RunMode::Update
            && complete::PATH_STEP_BUILT
            && !install::records_no_path(root),
        allow_downgrade: inputs.channel.is_some(),
    };
    let mut part = || runtime(inputs, source, feed, root, completion, context, report);
    // A stored copy that is damaged is fetched again by the same run.
    let staged = match part() {
        Err(error)
            if error.damaged()
                && inputs.mode != RunMode::Check
                && install::discard_damaged(root, &feed.version) =>
        {
            part()?
        }
        result => result?,
    };
    let announce = |version: &str, size: u64| (inputs.announce)(Part::Window, version, size);
    let step = match (inputs.mode, &staged) {
        (RunMode::Update, _) => window::Step::Activate,
        (RunMode::Stage, Some(entry)) => window::Step::Stage(&entry.product),
        (RunMode::Stage, None) => window::Step::Follow,
        // An earlier run staged the offered version, so it needs no download any more.
        (RunMode::Check, Some(entry)) => {
            report.ready = Some(entry.product.clone());
            return Ok(());
        }
        (RunMode::Check, None) => {
            if report.available.is_none() {
                report.available = window::left_behind_offer(root, &feed.window);
            }
            return Ok(());
        }
    };
    report.desktop = window::update(
        root,
        source,
        &feed.window,
        inputs.unpack,
        &announce,
        step,
        context,
    );
    if let Some(entry) = staged {
        // The window part, when the store has one, is ready only once its own files are staged.
        let window = window::staged_entry(root, &entry.product);
        let waits = window.is_none() && window::expects_part(root, &feed.window, &entry.product);
        if !waits {
            install::record_ready(root, entry.clone(), window, context)?;
            report.ready = Some(entry.product);
        }
    }
    Ok(())
}

/// The runtime part of [`parts`]. Under [`RunMode::Stage`] it answers the version it staged, or the
/// one the ready record already names with the offered manifest, which alone [`RunMode::Check`]
/// answers; nothing otherwise.
fn runtime(
    inputs: &Inputs<'_>,
    source: &Source,
    feed: &Feed,
    root: &Path,
    completion: Completion,
    context: &mut Context,
    report: &mut Report,
) -> Result<Option<Entry>, Error> {
    let offered = Entry {
        product: feed.version.clone(),
        manifest: feed.manifest.clone(),
    };
    match decide(root, feed, completion, context, report)? {
        Next::Done => return Ok(None),
        // An automatic run that staged this very version earlier verifies nothing again.
        Next::Stored { .. }
            if inputs.mode != RunMode::Update && install::ready_names(root, &offered) =>
        {
            report.published = Some(root.join("versions").join(&feed.version));
            report.reused = true;
            report.phase = "complete";
            return Ok(Some(offered));
        }
        Next::Stored { .. } | Next::Download => {}
    }
    // The one moment a run knows of a newer version and has fetched nothing of it yet.
    if inputs.mode == RunMode::Check {
        report.available = Some(offered.product);
        report.phase = "complete";
        return Ok(None);
    }
    // A program too long to start would activate and then fail, so the refusal comes before the
    // download folder is taken and before anything is published.
    if !install::programs_fit(root, &feed.version) {
        return Err(Error::InstallLocation);
    }
    report.phase = "download";
    let mut download = Download::acquire(root, context, &mut report.cleanup_pending)?;
    let result = (|| {
        // Another update may have finished while this one read the feed.
        let next = decide(root, feed, completion, context, report)?;
        // A run that reports progress counts the window archive its window part will download
        // after this part as part of one download.
        let later = if context.progress.reporting() && !matches!(next, Next::Done) {
            window::expected_download(root, &feed.version, &feed.window)
        } else {
            0
        };
        let (directory, mut release, signature) = match next {
            Next::Done => return Ok(None),
            Next::Stored {
                manifest,
                signature,
            } => {
                report.phase = "verify";
                context.progress.install(&feed.version, later);
                // The signed feed binds these bytes by their digest, which `decide` compared.
                let release = Release::parse(
                    TrustedManifest::installed(&manifest),
                    &manifest::own_platform(),
                )
                .ok_or(Error::ManifestInvalid)?;
                (
                    root.join("versions").join(&feed.version),
                    release,
                    signature,
                )
            }
            Next::Download => {
                let archive = source.artifact(&feed.archive.url)?;
                (inputs.announce)(Part::Runtime, &feed.version, feed.archive.size);
                context
                    .progress
                    .transfer(&feed.version, feed.archive.size, later);
                let verified = download.fetch(&archive, &feed.archive, context)?;
                let unpacked = download.unpack(verified, inputs.unpack, context)?;
                report.phase = "verify";
                context.progress.install(&feed.version, later);
                let (release, signature) = admit(
                    &Source::release_directory(&unpacked)?,
                    inputs.keys,
                    &manifest::own_platform(),
                    context,
                )
                .map_err(|error| match error {
                    // The archive's one folder is not a signed release directory.
                    Error::LocalSourceRead => Error::ManifestInvalid,
                    other => other,
                })?;
                (unpacked, release, signature)
            }
        };
        if !feed.names(&release) {
            return Err(Error::ManifestInvalid);
        }
        let source = Source::release_directory(&directory)?;
        directory_files(&mut release);
        let path = install::publish(
            root,
            &source,
            &release,
            &signature,
            inputs.probe,
            context,
            report,
        )?;
        if inputs.mode == RunMode::Stage {
            report.phase = "complete";
            return Ok(Some(offered));
        }
        report.phase = "activate";
        match install::activate(
            root,
            &path,
            &release,
            inputs.activation,
            completion,
            context,
            report,
        ) {
            // A fallback held the version after `decide` read the pointer: nothing to do.
            Err(Error::VersionHeld) => report.up_to_date = true,
            result => result?,
        }
        report.phase = "complete";
        Ok(None)
    })();
    download.finish(&mut report.cleanup_pending);
    result
}

/// Decides from the verified feed and the store alone, in this order: the offered release is
/// active (up to date); it is held after a failed move (up to date, even on a channel switch); it
/// is lower than the active one without a channel switch (up to date); its version is stored with
/// another manifest (`version-conflict`); it is stored but not active; otherwise it must be
/// downloaded. Nothing is requested or written.
fn decide(
    root: &Path,
    feed: &Feed,
    completion: Completion,
    context: &mut Context,
    report: &mut Report,
) -> Result<Next, Error> {
    match install::admit_store(root, &feed.version, &feed.manifest, report)? {
        Standing::Active => {
            report.published = Some(root.join("versions").join(&feed.version));
            report.reused = true;
            report.activated = true;
            report.up_to_date = true;
            report.phase = "complete";
            return Ok(Next::Done);
        }
        Standing::Held => {
            report.up_to_date = true;
            report.phase = "complete";
            return Ok(Next::Done);
        }
        Standing::Lower if !completion.allow_downgrade => {
            report.up_to_date = true;
            report.phase = "complete";
            return Ok(Next::Done);
        }
        Standing::Admitted | Standing::Lower => {}
    }
    match install::stored_version(root, &feed.version, &feed.manifest, context)? {
        Stored::Absent => Ok(Next::Download),
        Stored::Same {
            manifest,
            signature,
        } => Ok(Next::Stored {
            manifest,
            signature,
        }),
        Stored::Other => Err(Error::VersionConflict),
    }
}

/// Admits, verifies, publishes and activates the signed release directory the running Client sits
/// in, of whichever channel it names. The held-version and lower-version refusals run before
/// anything is copied. When `window_store` asks for it, the window store is made after those
/// refusals and before the copy, so a run that fails afterwards leaves it for the next one, and a
/// store whose runtime version is active never lacks it; a Linux Debian package's bundled Client
/// then installs the package's window there as well once its runtime is active.
///
/// # Errors
/// Returns the first refusal or failure; `report` keeps the phase and every committed effect.
pub(super) fn install(
    inputs: &InstallInputs<'_>,
    context: &mut Context,
    report: &mut Report,
) -> Result<(), Error> {
    context.check()?;
    report.phase = "source";
    if inputs.keys.is_empty() {
        return Err(Error::SigningKeysUnavailable);
    }
    let source = Source::release_directory(&inputs.directory.clone()?)?;
    report.phase = "manifest";
    let (mut release, document) = admit(&source, inputs.keys, &manifest::own_platform(), context)
        .map_err(|error| match error {
        Error::LocalSourceRead => Error::NotReleaseDirectory,
        other => other,
    })?;
    directory_files(&mut release);
    report.channel = Some(release.channel);
    report.version = Some(release.version.clone());
    report.build_id = Some(release.build_id.clone());
    let root = inputs.install_root.clone()?;
    // Run from a version directory of the store, install verifies and activates that version again.
    match install::admit_store(&root, &release.version, &release.identity, report)? {
        Standing::Held => return Err(Error::VersionHeld),
        Standing::Lower if !inputs.completion.allow_downgrade => {
            return Err(Error::DowngradeRefused);
        }
        Standing::Admitted | Standing::Active | Standing::Lower => {}
    }
    report.phase = "copy";
    if inputs.window_store {
        window::make_store(&root, context)?;
    }
    let path = install::publish(
        &root,
        &source,
        &release,
        &document,
        inputs.probe,
        context,
        report,
    )?;
    report.phase = "activate";
    install::activate(
        &root,
        &path,
        &release,
        inputs.activation,
        inputs.completion,
        context,
        report,
    )?;
    install::record_no_path(&root, !inputs.completion.path)?;
    if inputs.window_store {
        report.desktop = window::install_package(&root, context);
    }
    report.phase = "complete";
    Ok(())
}

/// A version an automatic run staged in the store, once [`admit_staged`] admitted it.
pub(super) struct Staged {
    root: PathBuf,
    source: Source,
    pub(super) release: Release,
    document: Vec<u8>,
}

/// Activates the version `inputs.version` that an automatic run staged in the store, with no
/// network: its stored release directory is admitted with this build's keys, every file is
/// verified again in place, its staged window version's included, and the held-version and
/// lower-version refusals run as `install`'s do; then the stored version's own completion moves the
/// pointer, with the PATH step `update` would run, and the window part makes its staged window
/// version active when the window store holds it. Where either part is damaged neither becomes
/// active, and the damaged one leaves the store, so that the next run fetches it again.
///
/// # Errors
/// `not-staged` when the store holds no such version; otherwise the first refusal or failure, with
/// `report` keeping the phase and every committed effect.
pub(super) fn install_staged(
    inputs: &StagedInputs<'_>,
    context: &mut Context,
    report: &mut Report,
) -> Result<(), Error> {
    let staged = admit_staged(inputs, context, report)?;
    let path = verify_staged(inputs, &staged, context, report)?;
    let window = match window::verify_staged(&staged.root, inputs.version, context) {
        Ok(()) => window::Goal::VerifiedActive,
        Err(error) if error.damaged() => return Err(error),
        // None is staged, or its own part says why it cannot follow.
        Err(_) => window::Goal::Active,
    };
    activate_staged(inputs, &staged, &path, window, context, report)
}

/// Step one of [`install_staged`]: admits the staged version by its signed manifest and by where
/// it stands against the store's active version. Nothing is written.
pub(super) fn admit_staged(
    inputs: &StagedInputs<'_>,
    context: &mut Context,
    report: &mut Report,
) -> Result<Staged, Error> {
    context.check()?;
    report.phase = "source";
    if inputs.keys.is_empty() {
        return Err(Error::SigningKeysUnavailable);
    }
    let root = inputs.install_root.clone()?;
    report.version = Some(inputs.version.to_owned());
    let directory = install::staged_directory(&root, inputs.version).ok_or(Error::NotStaged)?;
    let source = Source::release_directory(&directory)?;
    report.phase = "manifest";
    let (mut release, document) = admit(&source, inputs.keys, &manifest::own_platform(), context)
        .map_err(|error| match error {
        Error::LocalSourceRead => Error::NotStaged,
        other => other,
    })?;
    if release.version != inputs.version {
        return Err(Error::ManifestInvalid);
    }
    directory_files(&mut release);
    report.channel = Some(release.channel);
    report.build_id = Some(release.build_id.clone());
    match install::admit_store(&root, &release.version, &release.identity, report)? {
        Standing::Held => return Err(Error::VersionHeld),
        Standing::Lower if !inputs.allow_downgrade => return Err(Error::DowngradeRefused),
        Standing::Admitted | Standing::Active | Standing::Lower => {}
    }
    Ok(Staged {
        root,
        source,
        release,
        document,
    })
}

/// Step two of [`install_staged`]: verifies every file of the staged runtime version in place and
/// answers its folder. Nothing becomes active, and a damaged version leaves the store.
pub(super) fn verify_staged(
    inputs: &StagedInputs<'_>,
    staged: &Staged,
    context: &mut Context,
    report: &mut Report,
) -> Result<PathBuf, Error> {
    report.phase = "verify";
    let result = install::publish(
        &staged.root,
        &staged.source,
        &staged.release,
        &staged.document,
        inputs.probe,
        context,
        report,
    );
    if result.as_ref().is_err_and(|error| error.damaged()) {
        install::discard_damaged(&staged.root, inputs.version);
    }
    result
}

/// The last step of [`install_staged`]: makes the verified version in `path` the active one, then
/// its window version, taken as far as `window` says.
pub(super) fn activate_staged(
    inputs: &StagedInputs<'_>,
    staged: &Staged,
    path: &Path,
    window: window::Goal,
    context: &mut Context,
    report: &mut Report,
) -> Result<(), Error> {
    let Staged { root, release, .. } = staged;
    report.phase = "activate";
    let completion = Completion {
        path: !inputs.no_path && complete::PATH_STEP_BUILT && !install::records_no_path(root),
        allow_downgrade: inputs.allow_downgrade,
    };
    if !completion.path {
        path_step::refresh_launcher(root, &release.version)?;
    }
    install::activate(
        root,
        path,
        release,
        inputs.activation,
        completion,
        context,
        report,
    )?;
    install::record_no_path(root, !completion.path)?;
    report.desktop = window::install_staged(
        root,
        inputs.version,
        inputs.allow_downgrade,
        window,
        context,
    );
    report.phase = "complete";
    Ok(())
}

/// Publishes and activates the release a machine link delivered into `directory`, which
/// `release` and its signature document describe and which the reception verified and admitted:
/// publication checks every file again and runs the Client's version check, an existing launcher is
/// refreshed, and `activation` completes it without the PATH step and never below the active
/// version. The store's `--no-path` record stays as it was.
///
/// # Errors
/// Returns the first refusal or failure; `report` keeps the phase and every committed effect.
pub(super) fn install_received(
    root: &Path,
    directory: &Path,
    release: &mut Release,
    signature: &[u8],
    activation: Activation,
    context: &mut Context,
    report: &mut Report,
) -> Result<(), Error> {
    let path = publish_received(root, directory, release, signature, context, report)?;
    report.phase = "activate";
    path_step::refresh_launcher(root, &release.version)?;
    install::activate(
        root,
        &path,
        release,
        activation,
        Completion {
            path: false,
            allow_downgrade: false,
        },
        context,
        report,
    )?;
    report.phase = "complete";
    Ok(())
}

/// Publishes the release a machine link delivered into `directory` beside the store's active
/// version, which orders above it, for the nodes of the hub that sent it: publication checks every
/// file again, runs the Client's version check and leaves the version's publication mark, which
/// keeps it until a node starts from it. Nothing becomes active, and the launcher, the PATH and the
/// ready record stay as they were. Retention then runs as after a completion, so a version an
/// earlier hub put here goes once nothing runs from it.
///
/// # Errors
/// Returns the first refusal or failure of publication; `report` keeps the phase and every
/// committed effect.
pub(super) fn stage_received(
    root: &Path,
    directory: &Path,
    release: &mut Release,
    signature: &[u8],
    context: &mut Context,
    report: &mut Report,
) -> Result<(), Error> {
    publish_received(root, directory, release, signature, context, report)?;
    // A store another writer holds, or one without a readable pointer, keeps everything until the
    // next completion.
    if automatic_updates_live()
        && let Ok(store) = ReleaseStore::acquire(root)
        && let Some(pointer) = store
            .pointer()
            .ok()
            .flatten()
            .and_then(|bytes| Pointer::parse(&bytes))
    {
        retention::remove_unused(&store, &pointer);
    }
    report.phase = "complete";
    Ok(())
}

/// Publishes the release a machine link delivered into `directory` as `versions/<version>`.
fn publish_received(
    root: &Path,
    directory: &Path,
    release: &mut Release,
    signature: &[u8],
    context: &mut Context,
    report: &mut Report,
) -> Result<PathBuf, Error> {
    context.check()?;
    report.phase = "copy";
    let source = Source::release_directory(directory)?;
    directory_files(release);
    install::publish(
        root,
        &source,
        release,
        signature,
        install::version_probe,
        context,
        report,
    )
}

/// A release directory holds every file at its path, so no download location is consulted.
fn directory_files(release: &mut Release) {
    for artifact in &mut release.files {
        artifact.url.clone_from(&artifact.path);
    }
}

/// Reads the feed and its signature document into memory, verifies the signature under the feed
/// domain before parsing, and admits the feed for the release platform `platform`, this updater's
/// own or, for a machine hub, a remote's. Nothing touches the disk.
pub(super) fn admit_feed(
    source: &Source,
    keys: &[TrustedKey],
    platform: &str,
    context: &mut Context,
) -> Result<Feed, Error> {
    let bytes = source.feed(context)?;
    let document = source.signature(context)?;
    let trusted = signature::verify_feed(&document, &bytes, keys).map_err(refused)?;
    Feed::parse(trusted, platform).ok_or(Error::ManifestInvalid)
}

/// Reads the manifest and its signature document, verifies the signature before parsing, and
/// admits the manifest for the release platform `platform`. Returns the release and the signature
/// document.
pub(super) fn admit(
    source: &Source,
    keys: &[TrustedKey],
    platform: &str,
    context: &mut Context,
) -> Result<(Release, Vec<u8>), Error> {
    let bytes = source.manifest(context)?;
    let document = source.signature(context)?;
    let trusted = signature::verify(&document, &bytes, keys).map_err(refused)?;
    let release = Release::parse(trusted, platform).ok_or(Error::ManifestInvalid)?;
    Ok((release, document))
}

fn refused(refusal: Refusal) -> Error {
    match refusal {
        Refusal::NoTrustedKeys => Error::SigningKeysUnavailable,
        Refusal::Oversized => Error::ManifestInvalid,
        Refusal::Untrusted => Error::SignatureUntrusted,
        Refusal::Malformed | Refusal::Invalid => Error::SignatureInvalid,
    }
}

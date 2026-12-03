//! A release this computer downloads so that the machine hub can copy it to a remote that has no
//! Orchbee of this version: the signed feed of the remote's release platform, verified with this
//! build's keys before it is read and naming this build's version, then its archive, checked
//! against the feed and unpacked with the system tar into a private folder, whose signed manifest
//! must name the feed's release. The folder stays while the [`MachineRelease`] lives.
//! `apps/orchbee/docs/machines.md#releases-to-install` owns the rules.

use super::{
    Context, DEADLINE, Error, LOOPBACK,
    acquire::Source,
    archive::{Download, system_unpack},
    engine,
    feed::Feed,
    progress::Progress,
    signature::TRUSTED_KEYS,
};
use orchbee_local_runtime::UpdateChannel;
use std::{
    fmt, fs,
    path::{Path, PathBuf},
    sync::{Arc, atomic::AtomicBool},
    time::Instant,
};

/// Why a download for a remote brought nothing to copy.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(in crate::cli) enum DownloadFailure {
    /// The feed or the archive could not be downloaded: no connection, a transfer that broke off
    /// or stalled, an answer other than 200 or 404, or no usable `curl` or `tar` here.
    Offline,
    /// The feed's address is unknown, or the feed names another version: this version has no
    /// release for that system.
    NoRelease,
    /// The feed, the archive or the manifest it holds did not verify.
    VerificationFailed,
    /// Anything else, such as a folder here that could not be written.
    Failed,
    /// Whoever asked gave the download up.
    Cancelled,
}

/// A downloaded release, unpacked into its private folder, which is removed when this drops.
pub(in crate::cli) struct MachineRelease {
    download: Option<Download>,
    /// The signed release directory the archive held.
    directory: PathBuf,
    /// The folder the download was given.
    folder: PathBuf,
}

impl MachineRelease {
    /// The signed release directory: `release.json`, `release.json.sig` and every listed file.
    pub(in crate::cli) fn directory(&self) -> &Path {
        &self.directory
    }
}

impl fmt::Debug for MachineRelease {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter
            .debug_struct("MachineRelease")
            .field("directory", &self.directory)
            .finish_non_exhaustive()
    }
}

impl Drop for MachineRelease {
    fn drop(&mut self) {
        if let Some(download) = self.download.take() {
            settle(download, &self.folder);
        }
    }
}

/// Whether this computer's system tar unpacks the release archive of a remote on `platform`, the
/// system its copy line reports: a Windows release is a zip, which the GNU tar of Linux does not
/// read.
pub(in crate::cli) fn unpacks(platform: &str) -> bool {
    !(cfg!(target_os = "linux") && platform == "windows")
}

/// Downloads Orchbee `version` for the release platform `platform` from `feed`, an HTTPS address,
/// an absolute local path or, in a test build, a loopback address, in which `{platform}` and
/// `{version}` are filled, into a private folder below `folder`, and returns it unpacked.
/// `observe` hears the archive transfer's received bytes and its signed size; `cancel` gives the
/// download up.
///
/// # Errors
/// Why the download brought nothing to copy; [`DownloadFailure::Cancelled`] once `cancel` is set.
pub(in crate::cli) fn download(
    feed: &str,
    platform: &str,
    version: &str,
    folder: &Path,
    cancel: Arc<AtomicBool>,
    observe: Box<dyn FnMut(u64, u64)>,
) -> Result<MachineRelease, DownloadFailure> {
    // A build without a trusted key can verify nothing, so it never contacts a feed.
    if TRUSTED_KEYS.is_empty() {
        return Err(DownloadFailure::VerificationFailed);
    }
    let mut context = Context {
        signals: None,
        cancel: Some(cancel),
        deadline: Instant::now() + DEADLINE,
        curl_checked: false,
        progress: Progress::default(),
        completion_diagnostic: None,
        storage_cause: None,
    };
    context.progress.observe(observe);
    let address = feed
        .replace("{platform}", platform)
        .replace("{version}", version);
    let source =
        Source::configured(Some(&address), UpdateChannel::default(), LOOPBACK).map_err(classify)?;
    let feed =
        engine::admit_feed(&source, TRUSTED_KEYS, platform, &mut context).map_err(classify)?;
    if feed.version != version {
        return Err(DownloadFailure::NoRelease);
    }
    let mut pending = None;
    let mut download = match Download::acquire(folder, &mut context, &mut pending) {
        Ok(download) => download,
        Err(error) => {
            if pending.is_none() {
                let _removed = fs::remove_dir_all(folder);
            }
            return Err(classify(error));
        }
    };
    match unpacked(&source, &feed, platform, &mut download, &mut context) {
        Ok(directory) => Ok(MachineRelease {
            download: Some(download),
            directory,
            folder: folder.to_owned(),
        }),
        Err(error) => {
            settle(download, folder);
            Err(classify(error))
        }
    }
}

/// Fetches the archive `feed` names beside `source`, checks it against the feed, unpacks it and
/// admits its signed manifest for `platform` as the feed's release; returns the release directory.
fn unpacked(
    source: &Source,
    feed: &Feed,
    platform: &str,
    download: &mut Download,
    context: &mut Context,
) -> Result<PathBuf, Error> {
    let archive = source.artifact(&feed.archive.url)?;
    context
        .progress
        .transfer(&feed.version, feed.archive.size, 0);
    let verified = download.fetch(&archive, &feed.archive, context)?;
    let directory = download.unpack(verified, &system_unpack, context)?;
    let (release, _) = engine::admit(
        &Source::release_directory(&directory)?,
        TRUSTED_KEYS,
        platform,
        context,
    )
    .map_err(|error| match error {
        // The archive's one folder is not a signed release directory.
        Error::LocalSourceRead => Error::ManifestInvalid,
        other => other,
    })?;
    if !feed.names(&release) {
        return Err(Error::ManifestInvalid);
    }
    Ok(directory)
}

/// Ends `download` and removes `folder` with it, unless a child that wrote there may still run or
/// what it left could not be removed; the hub empties the folder's parent as it starts.
fn settle(download: Download, folder: &Path) {
    let mut pending = None;
    download.finish(&mut pending);
    if pending.is_none() {
        let _removed = fs::remove_dir_all(folder);
    }
}

/// The failure an update error reads as for a download.
const fn classify(error: Error) -> DownloadFailure {
    match error {
        Error::Cancelled => DownloadFailure::Cancelled,
        Error::Download | Error::DownloadUnavailable | Error::Timeout => DownloadFailure::Offline,
        // A local feed that is not there is the local form of an address the server does not know.
        Error::NoRelease | Error::LocalSourceRead => DownloadFailure::NoRelease,
        Error::SigningKeysUnavailable
        | Error::SignatureUntrusted
        | Error::SignatureInvalid
        | Error::ManifestInvalid
        | Error::Checksum => DownloadFailure::VerificationFailed,
        _ => DownloadFailure::Failed,
    }
}

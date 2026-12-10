//! A release another computer sends over a machine link: its files arrive one after another in a
//! private folder under the store's download lock, and the folder then installs as `install`
//! installs a release directory, verified with this build's keys, without the PATH step. A release
//! below the active version is published beside it and never becomes active, for the nodes of the
//! hub that sent it. A development or test build replaces a version of its own number
//! that another build of the same environment published. The machine schema's install channel
//! owns the records and outcomes; the link helper reads the records and checks each file as it
//! completes.
use super::{
    Context, Error, Report,
    archive::{Download, create_private_folder},
    complete, engine,
    install::{self, Completion, Standing, Stored},
    manifest::{Release, own_platform},
    platform,
    progress::Progress,
    signature::{self, TRUSTED_KEYS},
};
use crate::release_store::ReleaseStore;
use orchbee_local_runtime::private_filesystem as permissions;
use orchbee_release_records::Entry;
use std::{
    fs::File,
    io,
    path::{Path, PathBuf},
    sync::{Arc, atomic::AtomicBool},
    time::{Duration, Instant},
};

/// How long publication and activation may take once every file arrived, and how long taking the
/// folder may take.
const FINISH: Duration = Duration::from_secs(600);

/// Whether this build installs a release it receives.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(in crate::cli) enum Readiness {
    Ready,
    /// The store's active version is built for another architecture.
    ForeignArchitecture,
    /// No store root resolves.
    StoreUnavailable,
}

/// Reads only the store's pointer and its active manifest.
pub(in crate::cli) fn readiness() -> Readiness {
    let Ok(root) = platform::install_root() else {
        return Readiness::StoreUnavailable;
    };
    match install::admit_store(&root, "0.0.0", "", &mut Report::new()) {
        Err(Error::OtherArchitecture) => Readiness::ForeignArchitecture,
        _ => Readiness::Ready,
    }
}

/// Why a received release was not installed; each is the `install` outcome of its name.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(in crate::cli) enum Refusal {
    VerificationFailed,
    PlatformMismatch,
    ForeignArchitecture,
    Downgrade,
    StoreUnwritable,
    DiskFull,
    InUse,
    /// Another install holds the store's lock.
    Busy,
    Failed,
}

/// How a received release ended without a refusal.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(in crate::cli) enum Settled {
    /// It is the store's active version now.
    Installed,
    /// It already was, and the store was left untouched.
    Present,
    /// It is stored beside the active version, which is higher and stays active.
    Beside,
}

/// What the channel's `open` declared.
pub(in crate::cli) struct Declared<'a> {
    pub(in crate::cli) version: &'a str,
    pub(in crate::cli) platform: &'a str,
    pub(in crate::cli) files: u64,
    pub(in crate::cli) bytes: u64,
}

/// One listed file the records carry next.
pub(in crate::cli) struct Expected {
    pub(in crate::cli) path: String,
    pub(in crate::cli) size: u64,
    pub(in crate::cli) sha256: String,
}

/// What the admitted manifest asks for.
pub(in crate::cli) enum Admission {
    /// Every listed file, in manifest order.
    Receive(Vec<Expected>),
    /// Nothing: the release settles without its files.
    Settled(Settled),
}

/// One release being received, from the download lock to its activation. Dropping it empties the
/// folder and releases the lock, so a cancelled or refused release leaves nothing behind.
pub(in crate::cli) struct Reception {
    root: PathBuf,
    /// Taken back only when the reception ends.
    download: Option<Download>,
    folder: PathBuf,
    context: Context,
    report: Report,
    admitted: Option<Admitted>,
}

struct Admitted {
    release: Release,
    signature: Vec<u8>,
    /// A development or test build holds another build of this version, which goes first.
    replaces: bool,
    /// The active version is higher, so the release is only published beside it.
    beside: bool,
}

impl Reception {
    /// Takes the store's download lock, creating the store root as a private folder when it is
    /// missing, and an empty private folder for the files. Setting `cancel` stops the run at its
    /// next check.
    ///
    /// # Errors
    /// `store-unwritable` when the store cannot be prepared, `failed` while another update holds it.
    pub(in crate::cli) fn begin(cancel: Arc<AtomicBool>) -> Result<Self, Refusal> {
        let mut context = Context {
            signals: None,
            cancel: Some(cancel),
            deadline: Instant::now() + FINISH,
            curl_checked: false,
            progress: Progress::default(),
            completion_diagnostic: None,
            storage_cause: None,
        };
        let root = platform::install_root().map_err(|_| Refusal::StoreUnwritable)?;
        // The store root and `versions/` exist as private folders before a lock is taken in them.
        drop(ReleaseStore::acquire(&root).map_err(|error| store_refusal(&error))?);
        let mut report = Report::new();
        let mut download = Download::acquire(&root, &mut context, &mut report.cleanup_pending)
            .map_err(|error| refusal(error, &context))?;
        let folder = match download.receive(&mut context) {
            Ok(folder) => folder,
            Err(error) => {
                let refused = refusal(error, &context);
                download.finish(&mut report.cleanup_pending);
                return Err(refused);
            }
        };
        Ok(Self {
            root,
            download: Some(download),
            folder,
            context,
            report,
            admitted: None,
        })
    }

    /// Verifies `manifest` with this build's keys under the signature document `signature`, admits
    /// it for this platform as `declared` describes it, and reads where it stands against the
    /// store: the files to receive, or how it settles without them.
    ///
    /// # Errors
    /// `platform-mismatch` for a release of another platform, `verification-failed` for a
    /// signature, manifest or declaration that does not hold, `foreign-architecture`, and `failed`
    /// for a version held after a failed move or a release build's other manifest under the same
    /// version. A release below the active version is admitted to be published beside it.
    pub(in crate::cli) fn admit(
        &mut self,
        manifest: &[u8],
        signature: Vec<u8>,
        declared: &Declared<'_>,
    ) -> Result<Admission, Refusal> {
        let platform = own_platform();
        if declared.platform != platform {
            return Err(Refusal::PlatformMismatch);
        }
        let trusted = signature::verify(&signature, manifest, TRUSTED_KEYS)
            .map_err(|_| Refusal::VerificationFailed)?;
        let named = serde_json::from_slice::<serde_json::Value>(manifest)
            .ok()
            .and_then(|value| value.get("platform")?.as_str().map(str::to_owned));
        if named.is_some_and(|named| named != platform) {
            return Err(Refusal::PlatformMismatch);
        }
        let release = Release::parse(trusted, &platform).ok_or(Refusal::VerificationFailed)?;
        let bytes = release
            .files
            .iter()
            .try_fold(0_u64, |total, file| total.checked_add(file.size));
        if release.version != declared.version
            || u64::try_from(release.files.len()).ok() != Some(declared.files)
            || bytes != Some(declared.bytes)
        {
            return Err(Refusal::VerificationFailed);
        }
        let beside = match install::admit_store(
            &self.root,
            &release.version,
            &release.identity,
            &mut self.report,
        ) {
            Ok(Standing::Admitted) => false,
            Ok(Standing::Active) => return Ok(Admission::Settled(Settled::Present)),
            // The hub that sends a version below the active one runs it for its own nodes alone.
            Ok(Standing::Lower) => true,
            Ok(Standing::Held) => return Err(Refusal::Failed),
            Err(Error::OtherArchitecture) => return Err(Refusal::ForeignArchitecture),
            Err(_) => return Err(Refusal::Failed),
        };
        if !install::programs_fit(&self.root, &release.version) {
            return Err(Refusal::StoreUnwritable);
        }
        // A version is built once in release; a development or test build of the same number may
        // come from other sources, and an unreadable copy of it goes too.
        let replaces = match install::stored_version(
            &self.root,
            &release.version,
            &release.identity,
            &mut self.context,
        ) {
            Ok(Stored::Absent | Stored::Same { .. }) => false,
            Ok(Stored::Other) | Err(Error::CohortInvalid)
                if !orchbee_local_runtime::is_release() =>
            {
                true
            }
            Ok(Stored::Other) | Err(_) => return Err(Refusal::Failed),
        };
        let expected = release
            .files
            .iter()
            .map(|file| Expected {
                path: file.path.clone(),
                size: file.size,
                sha256: file.sha256.clone(),
            })
            .collect();
        self.admitted = Some(Admitted {
            release,
            signature,
            replaces,
            beside,
        });
        Ok(Admission::Receive(expected))
    }

    /// Creates the listed file `path`, a `/`-separated path the manifest admitted, in the private
    /// folder, with the folders above it.
    ///
    /// # Errors
    /// `disk-full` when the volume is full, `store-unwritable` otherwise.
    pub(in crate::cli) fn create(&self, path: &str) -> Result<File, Refusal> {
        let mut file = self.folder.clone();
        let mut parts = path.split('/').peekable();
        while let Some(part) = parts.next() {
            file.push(part);
            if parts.peek().is_some() {
                match create_private_folder(&file) {
                    Err(error) if error.kind() != io::ErrorKind::AlreadyExists => {
                        return Err(io_refusal(&error));
                    }
                    _ => {}
                }
            }
        }
        permissions::open_file(&file, true, true).map_err(|error| io_refusal(&error))
    }

    /// Installs the received release once every listed file arrived: publication verifies each
    /// file again and runs the received Client's version check, and activation moves the pointer,
    /// except for a release below the active version, which stays published beside it. The folder
    /// is emptied either way.
    ///
    /// # Errors
    /// The refusal the failure reads as; `in-use` when a development or test version to replace
    /// cannot move, as while a file inside it is open on Windows. One whose programs still run
    /// moves aside and is replaced.
    pub(in crate::cli) fn finish(mut self) -> Result<Settled, Refusal> {
        match self.admitted.take() {
            Some(admitted) => self.install(admitted),
            None => Err(Refusal::Failed),
        }
    }

    fn install(&mut self, admitted: Admitted) -> Result<Settled, Refusal> {
        let Admitted {
            mut release,
            signature,
            replaces,
            beside,
        } = admitted;
        self.context.deadline = Instant::now() + FINISH;
        if replaces {
            let store = ReleaseStore::acquire(&self.root).map_err(|error| store_refusal(&error))?;
            store
                .remove_version(&release.version)
                .map_err(|_| Refusal::InUse)?;
        }
        if beside {
            engine::stage_received(
                &self.root,
                &self.folder,
                &mut release,
                &signature,
                &mut self.context,
                &mut self.report,
            )
            .map_err(|error| refusal(error, &self.context))?;
            return Ok(Settled::Beside);
        }
        // The received Client's own code moves the pointer: this build in process when it is the
        // received version, as a development build's completion helper refuses to run.
        let activation: install::Activation = if release.version == env!("CARGO_PKG_VERSION") {
            activate_in_process
        } else {
            install::run_completion
        };
        engine::install_received(
            &self.root,
            &self.folder,
            &mut release,
            &signature,
            activation,
            &mut self.context,
            &mut self.report,
        )
        .map_err(|error| refusal(error, &self.context))?;
        Ok(Settled::Installed)
    }
}

impl Drop for Reception {
    fn drop(&mut self) {
        if let Some(download) = self.download.take() {
            download.finish(&mut self.report.cleanup_pending);
        }
    }
}

/// Completes the install of the published version directory `version` in process, as its own
/// completion helper would after verifying it again: this build is that version, and a development
/// build's helper refuses to run.
fn activate_in_process(
    root: &Path,
    version: &Path,
    completion: Completion,
    _context: &mut Context,
) -> Result<(), Error> {
    let release = complete::own_release(version)?;
    let entry = Entry {
        product: release.version,
        manifest: release.identity,
    };
    complete::activate(root, &entry, completion)
}

/// The refusal an engine failure reads as.
fn refusal(error: Error, context: &Context) -> Refusal {
    match error {
        Error::SignatureUntrusted
        | Error::SignatureInvalid
        | Error::SigningKeysUnavailable
        | Error::ManifestInvalid
        | Error::Checksum
        | Error::CohortInvalid
        | Error::NotReleaseDirectory
        | Error::SmokeFailed => Refusal::VerificationFailed,
        Error::OtherArchitecture => Refusal::ForeignArchitecture,
        Error::DowngradeRefused => Refusal::Downgrade,
        Error::InstallLocation => Refusal::StoreUnwritable,
        Error::Storage
            if context
                .storage_cause
                .as_ref()
                .is_some_and(|cause| cause.full()) =>
        {
            Refusal::DiskFull
        }
        Error::Storage => Refusal::StoreUnwritable,
        _ => Refusal::Failed,
    }
}

/// The refusal a store lock that could not be taken reads as: `busy` while another install holds
/// it, which the sender may try again.
fn store_refusal(error: &io::Error) -> Refusal {
    if error.kind() == io::ErrorKind::WouldBlock {
        Refusal::Busy
    } else {
        io_refusal(error)
    }
}

/// The refusal a failed write reads as.
pub(in crate::cli) fn io_refusal(error: &io::Error) -> Refusal {
    if full(error.kind()) {
        Refusal::DiskFull
    } else {
        Refusal::StoreUnwritable
    }
}

/// Whether an error of `kind` says the volume or the user's quota is full.
pub(super) fn full(kind: io::ErrorKind) -> bool {
    matches!(
        kind,
        io::ErrorKind::StorageFull | io::ErrorKind::QuotaExceeded
    )
}

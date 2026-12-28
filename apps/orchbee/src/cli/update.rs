//! Native release installation: `install` from the signed release directory the running Client
//! sits in, cohort updates with their window part, save-then-update channel
//! changes on Windows, the automatic helper the Session Server runs, what an opening of Orchbee
//! installs by itself, the completion helper a published copy runs, the Client-failure helper a
//! launcher runs, the window installer helper Setup and install.sh run, and the release a machine
//! hub downloads for a remote; none starts a Session. This entry layer owns the build checks and
//! reads the release environment; the engine below it receives every location, key and command as
//! a value.
use crate::cli_text::CliText;
mod acquire;
mod archive;
mod automatic;
mod client_failure;
mod complete;
mod engine;
mod feed;
mod install;
mod installed;
mod machine_release;
mod manifest;
#[cfg(target_os = "linux")]
mod menu_entry;
mod notes;
mod opening;
mod path_limit;
mod path_step;
#[cfg(windows)]
mod path_value;
#[cfg(windows)]
#[path = "update/windows.rs"]
mod platform;
#[cfg(not(windows))]
#[path = "update/unix.rs"]
mod platform;
mod progress;
mod received;
pub(crate) mod restart_tier;
mod retention;
mod running_programs;
mod session_restart;
mod signature;
mod source_path;
mod uninstall;
mod window;
mod window_files;
use super::{
    Failure, FailureKind, Output,
    console_interrupt::{ArmedSignals, Finish},
    failure_output, output,
};
use crate::{invocation::OutputFormat, localization::Locale};
pub(crate) use automatic::{check as automatic_check, run as automatic_update};
pub(crate) use client_failure::run as record_client_failure;
pub(crate) use complete::run as complete_install;
pub(in crate::cli) use installed::{VerifiedRelease, observe as observe_installation};
pub(in crate::cli) use machine_release::{
    DownloadFailure as MachineDownloadFailure, MachineRelease,
    download as download_machine_release, unpacks as unpacks_machine_release,
};
pub(crate) use opening::{TerminalOpened, TerminalOpening, run as install_on_opening};
pub(in crate::cli) use received::{
    Admission as ReceivedAdmission, Declared as ReceivedDeclaration, Expected as ReceivedFile,
    Readiness as ReceptionReadiness, Reception, Refusal as ReceivedRefusal,
    Settled as ReceivedSettled, io_refusal as received_write_refusal,
    readiness as reception_readiness,
};
pub(crate) use window::{installer as installer_window, tend_store as tend_window_store};

/// The `client-server` generations the active release's manifest lists for its `client`
/// component, for the TUI's join check before an Update switch.
pub(crate) fn active_client_generations(
    release: &orchbee_local_runtime::ActiveRelease,
) -> Option<orchbee_connection_handshake::GenerationRange> {
    installed::client_generations(&release.directory)
}
use orchbee_local_runtime::{
    AdmissionRefusal, CohortArtifact, CommandFailure, CommandOutput, EnvironmentKind,
    RefusalReason, UpdateChannel, environment_kind,
};
use serde_json::json;
use std::{
    io::{self, Write},
    path::{Path, PathBuf},
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
    time::{Duration, Instant},
};
pub(crate) use uninstall::{installer as installer_uninstall, run as uninstall};

/// The deadline of one install or update. It stands still while the archive transfers under its
/// own limit (`acquire::transfer_seconds`).
const DEADLINE: Duration = Duration::from_secs(600);
/// Whether `update` admits a loopback feed address, fixed at compile time: only a test build does,
/// so a release or development build never reads plain HTTP.
const LOOPBACK: bool = matches!(environment_kind(), EnvironmentKind::Test);
/// The update feed a release build reads when `ORCHBEE_UPDATE_FEED` is unset, before `{channel}`
/// expansion; `{platform}` is this updater's own platform. Its signature document is the same
/// address with `.sig`. Frozen from the first version that carries it: what the address serves
/// changes by a website deploy, and it may redirect up to five times to another HTTPS host. A
/// platform or channel without a release answers 404 there, which the update reports as
/// `no-release`.
const RELEASE_FEED: &str = "https://orchbee.com/update/{channel}/{platform}/feed.json";
/// The feed of one published version for one release platform, with `{version}` and `{platform}`
/// filled: the one the release workflow attaches to that version's GitHub release, which the
/// installer scripts read for `--version`. A release build's machine hub downloads a remote's
/// release from it.
pub(in crate::cli) const RELEASE_VERSION_FEED: &str = "https://github.com/i-need-token/orchbee/releases/download/v{version}/orchbee-{version}-{platform}.feed.json";
/// The public variable that names another feed: an absolute local path or an HTTPS address without
/// a query. Frozen with the address.
const FEED_VARIABLE: &str = "ORCHBEE_UPDATE_FEED";

/// [`FEED_VARIABLE`]; when it is unset or empty, [`RELEASE_FEED`] for a release build and nothing
/// for a development or test build, so only a release build ever reads the public feed. A
/// non-Unicode value leaves the source unconfigured.
fn feed_source() -> Option<String> {
    match std::env::var_os(FEED_VARIABLE) {
        Some(value) if !value.is_empty() => value.into_string().ok(),
        _ => orchbee_local_runtime::is_release()
            .then(|| RELEASE_FEED.replace("{platform}", &manifest::own_platform())),
    }
}

#[derive(Clone, Copy)]
enum Error {
    NonReleaseBuild,
    DevelopmentBuild,
    NotReleaseDirectory,
    /// `install <version>` named a version the store does not hold.
    NotStaged,
    Configuration,
    SourceUnconfigured,
    SourceInvalid,
    SigningKeysUnavailable,
    SignatureUntrusted,
    SignatureInvalid,
    ManifestInvalid,
    Download,
    /// A local feed, or a manifest of a local release directory, could not be read.
    LocalSourceRead,
    DownloadUnavailable,
    /// The feed's address is unknown to its server: the public feed answers so for a platform or
    /// channel without a release.
    NoRelease,
    Checksum,
    Storage,
    InstallLocation,
    Busy,
    CohortInvalid,
    VersionConflict,
    DowngradeRefused,
    /// The version fell back after a failed move and stays held until a higher one is active.
    VersionHeld,
    OtherArchitecture,
    SmokeFailed,
    /// The completing Client could not place `bin\<stem>.exe`, or `~/.local/bin/<stem>` on macOS and
    /// Linux.
    PathLauncher,
    /// The completing Client could not edit the user `Path`.
    #[cfg_attr(
        not(windows),
        expect(dead_code, reason = "only the Windows PATH step edits a variable")
    )]
    PathVariable,
    Activation,
    ActivationUnknown,
    Cancelled,
    Timeout,
    PhysicalUnknown,
    Internal,
}
impl Error {
    /// Whether files are not the ones their signed list names, as when something changed or removed
    /// one of a version that a store holds.
    fn damaged(self) -> bool {
        matches!(self, Self::Checksum | Self::CohortInvalid)
    }

    fn code(self) -> &'static str {
        match self {
            Self::NonReleaseBuild => "non-release-build",
            Self::DevelopmentBuild => "development-build",
            Self::NotReleaseDirectory => "not-release-directory",
            Self::NotStaged => "not-staged",
            Self::Configuration => "configuration",
            Self::SourceUnconfigured => "source-unconfigured",
            Self::SourceInvalid => "source-invalid",
            Self::SigningKeysUnavailable => "signing-keys-unavailable",
            Self::SignatureUntrusted => "signature-untrusted",
            Self::SignatureInvalid => "signature-invalid",
            Self::ManifestInvalid => "manifest-invalid",
            Self::Download | Self::LocalSourceRead => "download",
            Self::DownloadUnavailable => "download-unavailable",
            Self::NoRelease => "no-release",
            Self::Checksum => "checksum",
            Self::Storage => "storage",
            Self::InstallLocation => "install-location",
            Self::Busy => "busy",
            Self::CohortInvalid => "cohort-invalid",
            Self::VersionConflict => "version-conflict",
            Self::DowngradeRefused => "downgrade-refused",
            Self::VersionHeld => "version-held",
            Self::OtherArchitecture => "other-architecture",
            Self::SmokeFailed => "smoke-failed",
            Self::PathLauncher => "path-launcher",
            Self::PathVariable => "path-variable",
            Self::Activation => "activation",
            Self::ActivationUnknown => "activation-unknown",
            Self::Cancelled => "cancelled",
            Self::Timeout => "timeout",
            Self::PhysicalUnknown => "physical-unknown",
            Self::Internal => "internal",
        }
    }
    fn status(self) -> u8 {
        match self {
            Self::Cancelled => 130,
            Self::Timeout => 7,
            Self::PhysicalUnknown | Self::ActivationUnknown => 8,
            Self::VersionConflict
            | Self::DowngradeRefused
            | Self::VersionHeld
            | Self::OtherArchitecture => 3,
            Self::DevelopmentBuild
            | Self::NotReleaseDirectory
            | Self::NotStaged
            | Self::NoRelease => 4,
            _ => 1,
        }
    }
    /// The diagnostic text key; a local feed that cannot be read has its own fix.
    fn message(self) -> &'static str {
        match self {
            Self::LocalSourceRead => "local-feed-read",
            _ => self.code(),
        }
    }
}
struct Context {
    /// The console interrupt a command armed; none for a release a machine link receives, which
    /// `cancel` ends instead.
    signals: Option<ArmedSignals>,
    /// Set once whoever started the run gives it up, as a link helper does when its `install`
    /// channel or link ends.
    cancel: Option<Arc<AtomicBool>>,
    deadline: Instant,
    curl_checked: bool,
    /// What the run reports while it downloads and installs; only the automatic helper reports.
    progress: progress::Progress,
    /// The first line a failed completion helper wrote to standard error, which names its cause.
    completion_diagnostic: Option<String>,
    /// Where and why the first `storage` failure happened.
    storage_cause: Option<StorageCause>,
}
impl Context {
    /// Keeps the cause of the run's first storage failure, at `path` unless the error names the
    /// refused object itself, and answers [`Error::Storage`].
    fn storage(&mut self, path: &Path, error: &io::Error) -> Error {
        self.storage_cause
            .get_or_insert_with(|| StorageCause::new(path, error));
        Error::Storage
    }
    fn interrupted(&mut self) -> io::Result<bool> {
        if self
            .cancel
            .as_ref()
            .is_some_and(|cancel| cancel.load(Ordering::Acquire))
        {
            return Ok(true);
        }
        match &mut self.signals {
            Some(signals) => signals.take().map(|s| s.is_some()),
            None => Ok(false),
        }
    }
    fn check(&mut self) -> Result<(), Error> {
        if self.interrupted().map_err(|_| Error::Internal)? {
            return Err(Error::Cancelled);
        }
        if Instant::now() >= self.deadline {
            return Err(Error::Timeout);
        }
        Ok(())
    }
    fn command_result(&self, result: &CommandOutput) -> Result<(), Error> {
        match result.failure {
            None => Ok(()),
            Some(CommandFailure::Cancelled) => Err(Error::Cancelled),
            Some(CommandFailure::Timeout) => Err(Error::Timeout),
            Some(CommandFailure::PhysicalUnknown) => Err(Error::PhysicalUnknown),
            Some(_) => Err(Error::Download),
        }
    }
}
/// The object a store step refused or failed on, and why, so that a `storage` failure says more
/// than that it happened. Only standard error carries it; the documents keep their members.
struct StorageCause {
    path: PathBuf,
    reason: StorageReason,
}
enum StorageReason {
    /// Private admission refused the object.
    Refused(RefusalReason),
    /// The system refused the operation with this error code.
    System(i32),
    /// Neither says more.
    Unknown,
}
impl StorageCause {
    fn new(path: &Path, error: &io::Error) -> Self {
        match AdmissionRefusal::of(error) {
            Some(refusal) => Self {
                path: refusal.path.clone(),
                reason: StorageReason::Refused(refusal.reason),
            },
            None => Self {
                path: path.to_owned(),
                reason: error
                    .raw_os_error()
                    .map_or(StorageReason::Unknown, StorageReason::System),
            },
        }
    }
    /// Whether the system said the volume or the user's quota is full.
    fn full(&self) -> bool {
        matches!(self.reason, StorageReason::System(code)
            if received::full(io::Error::from_raw_os_error(code).kind()))
    }
    /// One localized line: the path, then what was wrong with it.
    fn line(&self, text: CliText) -> String {
        let (key, code) = match self.reason {
            StorageReason::Refused(RefusalReason::OtherOwner) => ("storage-owner", None),
            StorageReason::Refused(
                RefusalReason::OthersCanRead
                | RefusalReason::OthersCanChange
                | RefusalReason::AccessControlList,
            ) => ("storage-access", None),
            StorageReason::Refused(RefusalReason::SymbolicLink) => ("storage-link", None),
            StorageReason::System(code) => ("storage-system", Some(code)),
            StorageReason::Refused(_) | StorageReason::Unknown => ("storage-unknown", None),
        };
        text.cli_storage_cause(
            &crate::native_path::display(&self.path.to_string_lossy()),
            key,
            code,
        )
    }
}

struct Report {
    phase: &'static str,
    /// The effective channel once read from the settings file, or the channel an installed
    /// manifest names.
    channel: Option<UpdateChannel>,
    channel_saved: bool,
    config_path: Option<PathBuf>,
    published: Option<PathBuf>,
    reused: bool,
    activated: bool,
    cleanup_pending: Option<PathBuf>,
    version: Option<String>,
    build_id: Option<String>,
    /// The version the pointer named active before this run, once read.
    active_before: Option<String>,
    /// The update found the channel's release already active, or a lower one on the feed, and
    /// changed nothing.
    up_to_date: bool,
    /// The version an automatic run left named in the ready record, staged and not active.
    ready: Option<String>,
    /// The newer version a run that only checks found on the feed and left there.
    available: Option<String>,
    /// Why the settings file could not be saved or read, once that stopped the run.
    configuration_failure: Option<super::configuration::Error>,
    /// The window part, when the run had one.
    desktop: Option<window::WindowReport>,
    /// Each running Session's restart for the active version, read once the update finished.
    sessions: Vec<session_restart::SessionRestart>,
}
impl Report {
    fn new() -> Self {
        Self {
            phase: "configuration",
            channel: None,
            channel_saved: false,
            config_path: None,
            published: None,
            reused: false,
            activated: false,
            cleanup_pending: None,
            version: None,
            build_id: None,
            active_before: None,
            up_to_date: false,
            ready: None,
            available: None,
            configuration_failure: None,
            desktop: None,
            sessions: Vec::new(),
        }
    }
    /// Records why the settings file stopped the run and returns the run's error.
    fn configuration(&mut self, failure: super::configuration::Error) -> Error {
        self.configuration_failure = Some(failure);
        Error::Configuration
    }
}

/// The `orchbee.update` document for one run that requested `channel`, if any.
fn document(
    channel: Option<UpdateChannel>,
    report: &Report,
    error: Option<Error>,
    interrupted: bool,
) -> serde_json::Value {
    let mut document = json!({
        "schema":"orchbee.update", "version":1, "source":{"kind":"local-installation"},
        "result":{
            "operation": if channel.is_some() {"channel-set"} else {"update"},
            "channel":report.channel.or(channel).map(UpdateChannel::as_str),
            "phase":report.phase, "channelSaved":report.channel_saved, "configPath":report.config_path,
            "releasePath":report.published, "reused":report.reused, "activated":report.activated,
            "upToDate":report.up_to_date, "ready":report.ready, "available":report.available,
            "releaseVersion":report.version, "buildId":report.build_id, "cleanupPending":report.cleanup_pending,
            "error":error.map(Error::code), "interrupted":interrupted,
            "configurationFailure":report.configuration_failure.as_ref()
                .filter(|_| matches!(error, Some(Error::Configuration)))
                .map(super::configuration::Error::details),
        }
    });
    if let Some(window) = &report.desktop {
        document["result"]["desktop"] = window.document();
    }
    if error.is_none() && !interrupted {
        document["result"]["sessions"] = report
            .sessions
            .iter()
            .map(session_restart::SessionRestart::json)
            .collect();
    }
    document
}

/// What `install` did to the user `Path` or, on macOS and Linux, the command link, or why it did
/// nothing.
#[derive(Clone, Copy)]
enum PathStep {
    /// The person passed `--no-path`.
    NotRequested,
    /// This build has no PATH step, so it behaved as if `--no-path` were given.
    Unavailable,
    /// The run ended before the PATH step completed.
    NotReached,
    /// `<store root>\bin` was added to the user `Path`; the link `~/.local/bin/<stem>` was created.
    Added,
    /// The user `Path` already named `<store root>\bin` and was left unchanged; the link already
    /// named this store and now names this version.
    Present,
    /// Entries naming other folders inside the store root were removed, and the user `Path` names
    /// `<store root>\bin`; a link to another store's version now names this one.
    Replaced,
}
impl PathStep {
    fn code(self) -> &'static str {
        match self {
            Self::NotRequested => "not-requested",
            Self::Unavailable => "unavailable",
            Self::NotReached => "not-reached",
            Self::Added => "added",
            Self::Present => "present",
            Self::Replaced => "replaced",
        }
    }

    /// The outcome of a completed PATH step, classified by the step planned from the state before
    /// the completion ran. A state that could not be read beforehand classifies as added, since the
    /// completion succeeded and the step's entry is now in place.
    fn completed(plan: Option<path_step::Planned>) -> Self {
        match plan {
            Some(path_step::Planned::Keep) => Self::Present,
            Some(path_step::Planned::Replace) => Self::Replaced,
            Some(path_step::Planned::Add) | None => Self::Added,
        }
    }
}

/// The `orchbee.install` document for one run; `desktop` is the window part of an
/// `install <version>` that had one.
fn install_document(
    report: &Report,
    path_step: PathStep,
    error: Option<Error>,
    interrupted: bool,
) -> serde_json::Value {
    let mut document = json!({
        "schema":"orchbee.install", "version":1,
        "result":{
            "phase":report.phase, "channel":report.channel.map(UpdateChannel::as_str),
            "releaseVersion":report.version, "buildId":report.build_id,
            "releasePath":report.published, "reused":report.reused, "activated":report.activated,
            "activeBefore":report.active_before, "pathStep":path_step.code(),
            "cleanupPending":report.cleanup_pending,
            "error":error.map(Error::code), "interrupted":interrupted,
        }
    });
    if let Some(window) = &report.desktop {
        document["result"]["desktop"] = window.document();
    }
    document
}

/// The text for a run the settings file stopped: the configuration failure message for the same
/// closed details the JSON form carries.
fn configuration_text(
    details: &serde_json::Map<String, serde_json::Value>,
    locale: Locale,
) -> String {
    CliText::new(locale).cli_failure(
        &Failure::new(FailureKind::CheckFailed)
            .failure_schema("orchbee.cli.failure.configuration")
            .details(details.clone()),
    )
}

/// One run's terminal facts once its signals are settled.
struct Settled {
    status: u8,
    error: Option<Error>,
    interrupted: bool,
    finalization: Option<super::SourceFinalization>,
}

/// Arms the interrupts, Ctrl+C on Windows and `SIGINT` and `SIGTERM` on macOS and Linux, and builds
/// the run's context, or answers the failure.
fn start(
    capability: super::execution::Capability,
    format: OutputFormat,
    locale: Locale,
) -> Result<Context, Box<Output>> {
    super::execution::admit(capability)
        .map_err(|failure| Box::new(failure_output(failure, Some(format), locale)))?;
    let signals = ArmedSignals::arm_interrupts_latched().map_err(|_| {
        Box::new(failure_output(
            Failure::new(FailureKind::InternalFailure),
            Some(format),
            locale,
        ))
    })?;
    Ok(Context {
        signals: Some(signals),
        cancel: None,
        deadline: Instant::now() + DEADLINE,
        curl_checked: false,
        progress: progress::Progress::default(),
        completion_diagnostic: None,
        storage_cause: None,
    })
}

/// Settles the console interrupt and derives the exit status: interruption first, then the
/// error, then the window part's error, then a stage or folder left for recovery by either part.
fn settle(context: Context, report: &Report, result: Result<(), Error>) -> Settled {
    let window = report.desktop.as_ref();
    let pending = report.cleanup_pending.is_some()
        || window.is_some_and(|window| window.cleanup_pending.is_some());
    settle_with(
        context,
        window.and_then(|window| window.error),
        pending,
        result,
    )
}

/// [`settle`] from the facts alone: `later` is an error that did not end the run but sets its
/// status, and `pending` whether something was left for recovery.
fn settle_with(
    context: Context,
    later: Option<Error>,
    pending: bool,
    result: Result<(), Error>,
) -> Settled {
    let mut finalization = None;
    let mut error = result.err();
    let finished = context
        .signals
        .map_or(Ok(Finish::Clear), ArmedSignals::finish);
    let interrupted = match finished {
        Ok(Finish::Clear) => false,
        Ok(Finish::Cancelled { finalization: owed }) => {
            finalization = Some(owed);
            true
        }
        Err(_) => {
            error = Some(Error::Internal);
            false
        }
    };
    let status = if interrupted {
        130
    } else {
        error.or(later).map_or(u8::from(pending), Error::status)
    };
    Settled {
        status,
        error,
        interrupted,
        finalization,
    }
}

/// The published Client's path as people read and paste it.
fn client_line(report: &Report) -> Option<String> {
    report.published.as_ref().map(|path| {
        crate::native_path::display(
            &path
                .join(CohortArtifact::Client.file_name())
                .to_string_lossy(),
        )
    })
}

/// The release store root this build installs into and updates: the `storeRoot` the remote link
/// helper reports.
pub(in crate::cli) fn store_root() -> io::Result<PathBuf> {
    platform::install_root()
}

/// Persists an optional channel first, then attempts its complete update.
pub(crate) fn run(
    channel: Option<UpdateChannel>,
    timeout_ms: u32,
    format: OutputFormat,
    locale: Locale,
) -> Output {
    let mut context = match start(super::execution::Capability::ReleaseUpdate, format, locale) {
        Ok(context) => context,
        Err(output) => return *output,
    };
    context.deadline = Instant::now() + Duration::from_millis(u64::from(timeout_ms));
    let mut report = Report::new();
    let announce = |part: engine::Part, version: &str, size: u64| {
        let text = CliText::new(locale);
        say(&match part {
            engine::Part::Runtime => text.cli_update_downloading(version, size),
            engine::Part::Window => text.cli_update_downloading_window(version, size),
        });
    };
    let result = update_release(
        channel,
        engine::RunMode::Update,
        &announce,
        &mut context,
        &mut report,
    );
    if result.is_ok() {
        report.sessions =
            session_restart::observe(context.signals.as_ref().and_then(ArmedSignals::poll_fd));
    }
    let completion_diagnostic = context.completion_diagnostic.take();
    let storage_cause = context.storage_cause.take();
    let settled = settle(context, &report, result);
    let document = document(channel, &report, settled.error, settled.interrupted);
    let encoded = match format {
        OutputFormat::Json => output::encode_document(&document),
        OutputFormat::Text => {
            let mut text = String::new();
            if report.channel_saved {
                text.push_str(CliText::new(locale).cli_update_message("channel-saved"));
                text.push('\n');
            }
            match document["result"]["configurationFailure"].as_object() {
                // The typed reason and its fix come from the same details the JSON form carries.
                Some(failure) => text.push_str(&configuration_text(failure, locale)),
                // One line naming the version that stays active.
                None if settled.error.is_none() && report.up_to_date => {
                    text.push_str(CliText::new(locale).cli_update_message("up-to-date"));
                    text.push_str(report.active_before.as_deref().unwrap_or_default());
                    text.push('\n');
                }
                None if settled.error.is_none() => {
                    text.push_str(CliText::new(locale).cli_update_message("updated-to"));
                    text.push_str(report.version.as_deref().unwrap_or_default());
                    text.push('\n');
                    text.push_str(CliText::new(locale).cli_update_message("complete"));
                    text.push('\n');
                }
                None => {
                    match (settled.error, report.channel) {
                        (Some(Error::NoRelease), Some(channel)) => text.push_str(
                            &CliText::new(locale)
                                .cli_update_no_release(channel.as_str(), &manifest::own_platform()),
                        ),
                        (error, _) => text.push_str(
                            CliText::new(locale)
                                .cli_update_message(error.map_or("complete", Error::message)),
                        ),
                    }
                    text.push('\n');
                    if let Some(cause) = completion_diagnostic.filter(|_| settled.error.is_some()) {
                        text.push_str(&cause);
                        text.push('\n');
                    }
                    if let Some(cause) = storage_cause
                        .as_ref()
                        .filter(|_| matches!(settled.error, Some(Error::Storage)))
                    {
                        text.push_str(&cause.line(CliText::new(locale)));
                        text.push('\n');
                    }
                }
            }
            if let Some(line) = client_line(&report).filter(|_| !report.up_to_date) {
                text.push_str(&line);
                text.push('\n');
            }
            if let Some(window) = &report.desktop {
                text.push_str(&window_line(window, CliText::new(locale)));
                text.push('\n');
            }
            if settled.error.is_none() && !settled.interrupted {
                for line in report
                    .sessions
                    .iter()
                    .filter_map(|session| session.line(locale))
                {
                    text.push_str(&line);
                    text.push('\n');
                }
            }
            let window_pending = report
                .desktop
                .as_ref()
                .and_then(|window| window.cleanup_pending.as_ref());
            for path in report.cleanup_pending.iter().chain(window_pending) {
                text.push_str(CliText::new(locale).cli_update_message("cleanup-pending"));
                text.push_str(&crate::native_path::display(&path.to_string_lossy()));
                text.push('\n');
            }
            output::encode_text(&text)
        }
    };
    answer(encoded, String::new(), settled, format, locale)
}

/// The one text line of a window part: the version it made active, the version that stays active,
/// or why it failed.
fn window_line(window: &window::WindowReport, text: CliText) -> String {
    match window.error {
        Some(error) => format!(
            "{}{}",
            text.cli_update_message("window-failed"),
            text.cli_update_message(error.message())
        ),
        None if window.up_to_date => format!(
            "{}{}",
            text.cli_update_message("window-up-to-date"),
            window.active_before.as_deref().unwrap_or_default()
        ),
        None => format!(
            "{}{}",
            text.cli_update_message("window-updated-to"),
            window.version.as_deref().unwrap_or_default()
        ),
    }
}

/// One update of the selected channel, after saving `channel` when given, through the feed, keys,
/// store root and commands of this build's release environment; `mode` says how far it goes and
/// whether it activates what it installs, and `announce` hears each part's download line.
fn update_release(
    channel: Option<UpdateChannel>,
    mode: engine::RunMode,
    announce: &dyn Fn(engine::Part, &str, u64),
    context: &mut Context,
    report: &mut Report,
) -> Result<(), Error> {
    context.check()?;
    // A development cohort never installs or saves a channel. A test cohort updates as its
    // `install` does: with the test key its build compiled, into its own store by default.
    if environment_kind() == EnvironmentKind::Development {
        return Err(Error::NonReleaseBuild);
    }
    let environment = |name: &str| std::env::var_os(name);
    let inputs = engine::Inputs {
        channel,
        state: &environment,
        feed_source: feed_source(),
        keys: signature::TRUSTED_KEYS,
        install_root: run_root(mode).map_err(|_| Error::InstallLocation),
        loopback: LOOPBACK,
        mode,
        probe: install::version_probe,
        activation: install::run_completion,
        unpack: &archive::system_unpack,
        announce,
    };
    engine::run(&inputs, context, report)
}

/// The store a run updates: for the automatic helpers, the store whose version folder it runs from,
/// as the Session Server that starts it and the fallback recorder find it, so a Session started from
/// a shell that names another `ORCHBEE_INSTALL_DIR` still stages into its own store; otherwise, and
/// for a helper outside every store, the store the environment names.
fn run_root(mode: engine::RunMode) -> io::Result<PathBuf> {
    let own = (mode != engine::RunMode::Update)
        .then(|| orchbee_local_runtime::current_executable().ok())
        .flatten()
        .and_then(|executable| orchbee_local_runtime::release_store_of(&executable));
    own.map_or_else(platform::install_root, Ok)
}

/// Writes `text` on standard error at once, in every output format, while the run goes on; a
/// failed write changes nothing.
fn say(text: &str) {
    let mut stderr = io::stderr().lock();
    let _ = stderr
        .write_all(text.as_bytes())
        .and_then(|()| stderr.flush());
}

/// The signed release directory this executable sits in.
fn own_directory() -> Result<PathBuf, Error> {
    let executable = orchbee_local_runtime::current_executable().map_err(|_| Error::Internal)?;
    executable
        .parent()
        .map(PathBuf::from)
        .ok_or(Error::NotReleaseDirectory)
}

/// Installs the signed release directory this executable sits in and makes it the active version;
/// with `version`, makes that version, which an automatic run staged in the store, the active one,
/// runtime and window part, without the network. A release build uses the release store root and
/// keys; a test build its own root and the test key; a development build refuses. Run from a macOS
/// window application's bundled cohort, it also makes the window store, as the window's first
/// start with no store does through it.
pub(crate) fn install(
    version: Option<&str>,
    no_path: bool,
    allow_downgrade: bool,
    format: OutputFormat,
    locale: Locale,
) -> Output {
    let mut context = match start(super::execution::Capability::ReleaseInstall, format, locale) {
        Ok(context) => context,
        Err(output) => return *output,
    };
    let install_root = platform::install_root().map_err(|_| Error::InstallLocation);
    // A staged version is installed as `update` installs it: a store whose latest install ran with
    // `--no-path` keeps the PATH step off.
    let store_off = version.is_some()
        && install_root
            .as_ref()
            .is_ok_and(|root| install::records_no_path(root));
    let requested = !no_path && !store_off && complete::PATH_STEP_BUILT;
    let mut path_step = if no_path || store_off {
        PathStep::NotRequested
    } else if requested {
        PathStep::NotReached
    } else {
        PathStep::Unavailable
    };
    let mut path_plan = None;
    let mut report = Report::new();
    report.phase = "source";
    let result = (|| {
        context.check()?;
        if environment_kind() == EnvironmentKind::Development {
            return Err(Error::DevelopmentBuild);
        }
        if requested && let Ok(root) = &install_root {
            path_plan = path_step::plan(root);
        }
        if let Some(version) = version {
            let inputs = engine::StagedInputs {
                version,
                keys: signature::TRUSTED_KEYS,
                install_root: install_root.clone(),
                probe: install::version_probe,
                activation: install::run_completion,
                no_path,
                allow_downgrade,
            };
            return engine::install_staged(&inputs, &mut context, &mut report);
        }
        let inputs = engine::InstallInputs {
            directory: own_directory(),
            keys: signature::TRUSTED_KEYS,
            install_root: install_root.clone(),
            probe: install::version_probe,
            activation: install::run_completion,
            window_store: window::install_makes_store(),
            completion: install::Completion {
                path: requested,
                allow_downgrade,
            },
        };
        engine::install(&inputs, &mut context, &mut report)
    })();
    if requested && result.is_ok() {
        path_step = PathStep::completed(path_plan);
    }
    let completion_diagnostic = context.completion_diagnostic.take();
    let storage_cause = context.storage_cause.take();
    let settled = settle(context, &report, result);
    let text = CliText::new(locale);
    let diagnostic = settled
        .error
        .map(|error| {
            let mut lines = format!("{}\n", text.cli_update_message(error.message()));
            if let Some(cause) = &completion_diagnostic {
                lines.push_str(cause);
                lines.push('\n');
            }
            if let Some(cause) = storage_cause
                .as_ref()
                .filter(|_| matches!(error, Error::Storage))
            {
                lines.push_str(&cause.line(text));
                lines.push('\n');
            }
            lines
        })
        .unwrap_or_default();
    let encoded = match format {
        OutputFormat::Json => output::encode_document(&install_document(
            &report,
            path_step,
            settled.error,
            settled.interrupted,
        )),
        // A failure writes nothing to standard output under text.
        OutputFormat::Text if settled.error.is_some() || settled.interrupted => {
            output::encode_text("")
        }
        OutputFormat::Text => {
            let mut lines = vec![format!(
                "{}{}",
                text.cli_update_message(if report.reused {
                    "install-reused"
                } else {
                    "install-complete"
                }),
                report.version.as_deref().unwrap_or_default()
            )];
            lines.extend(client_line(&report));
            let bin = install_root
                .as_ref()
                .ok()
                .and_then(|root| path_step::location(root))
                .unwrap_or_default();
            lines.push(match path_step {
                PathStep::NotRequested => text.cli_update_message("path-not-requested").to_owned(),
                PathStep::Unavailable => text.cli_update_message("path-unavailable").to_owned(),
                PathStep::NotReached => text.cli_update_message("path-not-reached").to_owned(),
                PathStep::Added => format!("{}{bin}", text.cli_update_message("path-added")),
                PathStep::Present => format!("{}{bin}", text.cli_update_message("path-present")),
                PathStep::Replaced => format!("{}{bin}", text.cli_update_message("path-replaced")),
            });
            if let Some(key) = path_step::follow_up(path_step) {
                lines.push(text.cli_update_message(key).to_owned());
            }
            if let Some(window) = &report.desktop {
                lines.push(window_line(window, text));
            }
            if let Some(path) = &report.cleanup_pending {
                lines.push(format!(
                    "{}{}",
                    text.cli_update_message("cleanup-pending"),
                    crate::native_path::display(&path.to_string_lossy())
                ));
            }
            output::encode_text(&(lines.join("\n") + "\n"))
        }
    };
    answer(encoded, diagnostic, settled, format, locale)
}

fn answer(
    encoded: Result<Vec<u8>, impl Sized>,
    stderr: String,
    settled: Settled,
    format: OutputFormat,
    locale: Locale,
) -> Output {
    let mut answer = match encoded {
        Ok(stdout) => Output {
            status: settled.status,
            stdout,
            stderr,
            finalization: None,
        },
        Err(_) => failure_output(
            Failure::new(FailureKind::OutputTooLarge),
            Some(format),
            locale,
        ),
    };
    answer.finalization = settled.finalization;
    answer
}

#[cfg(test)]
mod tests;

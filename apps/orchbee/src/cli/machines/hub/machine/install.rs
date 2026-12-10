//! A Machine's install: the copy carrier, whose line may first have the remote install the release
//! itself, and otherwise places a Client of the release on the remote, sends it the release, which
//! this computer may first download, and then starts the installed release on the same login, and
//! the rule that finds a remote's release older than this computer's. It installs this computer's
//! version for a consenting request, or the version the hub follows. Each way the install tries
//! and why it did not install is kept for the reply. The requests that consent wait through the
//! install and the start; the others end as the attempt found the Machine. A staging's link events
//! arrive here too and go to the follow.
//! `docs/machines.md#installing-on-a-machine` owns the rules.

use super::{
    ATTEMPT, Attempt, Context, Effect, Failure, Machine, PING_INTERVAL, Phase, Program, not_online,
    time,
};
use crate::cli::machines::shared_carrier::other_source;
use orchbee_connection_handshake::{ProductVersion, SourceCommit};
use orchbee_machine_protocol::{
    Count, Token,
    hub::{
        ConnectFailure, ConnectResult, InstallFailure, InstallMethod, LoginEnd, MachineState,
        NeedsUpdateCause, Stage, Transfer, Tried,
    },
    link::Outcome,
};
use std::{cmp::Ordering, time::Duration};

/// How long the hub waits for the helper's outcome after the release's last byte: the helper's own
/// bound on publishing a release, and a minute more.
pub(super) const PUBLISH: Duration = Duration::from_secs(660);
/// How long the remote may take to download and install the release itself.
const ITSELF: Duration = Duration::from_secs(900);
/// The exit status of `orchbee install`, which the installer scripts pass on, when the release may
/// or may not be active.
const UNSETTLED: i32 = 8;
/// The exit status of `orchbee install`, which the installer scripts pass on, when it refused the
/// release, as it refuses a version below the active one.
const REFUSED: i32 = 3;

/// An install under way.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) struct Install {
    /// What the attempt that started it found, to which a failed install returns the Machine.
    found: Failure,
    /// The version it installs.
    version: ProductVersion,
    /// The way it installs now.
    method: InstallMethod,
    /// The ways it tried before, each with why it did not install.
    tried: Vec<Tried>,
    pub(super) step: Step,
    /// When the link next sends `ping` while the helper settles the release, so a link that falls
    /// quiet meanwhile is not ended for it.
    pub(super) ping_at: Option<std::time::Instant>,
}

/// Where an install is.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Step {
    /// The copy carrier runs. Once its line named the remote system the copy counts `done` of
    /// `total` bytes; `sent` once the release's last byte and `end` went.
    Copying {
        done: u64,
        total: Option<u64>,
        sent: bool,
    },
    /// The copy carrier's line named the remote system, and the remote downloads and installs the
    /// release itself.
    Itself,
    /// The copy carrier's line named the remote system, for which this computer downloads the
    /// release, `done` of `total` bytes of its archive once the transfer started.
    Downloading { done: u64, total: Option<u64> },
    /// The release is the remote's active one, and the copy carrier's line starts it on the same
    /// login.
    Starting,
}

impl Install {
    const fn new(found: Failure, version: ProductVersion) -> Self {
        Self {
            found,
            version,
            method: InstallMethod::Copy,
            tried: Vec::new(),
            step: Step::Copying {
                done: 0,
                total: None,
                sent: false,
            },
            ping_at: None,
        }
    }

    pub(super) const fn version(&self) -> &ProductVersion {
        &self.version
    }

    /// Whether this is the copy carrier's step, before any release starts.
    pub(super) const fn copying(&self) -> bool {
        matches!(
            self.step,
            Step::Copying { .. } | Step::Itself | Step::Downloading { .. }
        )
    }

    /// The state an attempt of this install reads at `stage`.
    pub(super) fn state(&self, stage: Option<Stage>) -> MachineState {
        match self.step {
            Step::Copying {
                done,
                total: Some(total),
                ..
            } => MachineState::Installing {
                stage: Some(Stage::Copying),
                transfer: Count::new(done.min(total))
                    .ok()
                    .zip(Count::new(total).ok())
                    .and_then(|(done, total)| Transfer::new(done, total).ok()),
            },
            Step::Copying { total: None, .. } => MachineState::Installing {
                stage,
                transfer: None,
            },
            Step::Itself => MachineState::Installing {
                stage: Some(Stage::RemoteDownload),
                transfer: None,
            },
            Step::Downloading { done, total } => MachineState::Installing {
                stage: Some(Stage::LocalDownload),
                transfer: total.and_then(|total| {
                    Count::new(done.min(total))
                        .ok()
                        .zip(Count::new(total).ok())
                        .and_then(|(done, total)| Transfer::new(done, total).ok())
                }),
            },
            Step::Starting => MachineState::Installing {
                stage: stage.or(Some(Stage::Starting)),
                transfer: None,
            },
        }
    }

    /// What the install reads as when the copy carrier's link ends now: nothing settled before the
    /// release's last byte went, and the remote may hold it active after, or while it installs the
    /// release itself. None outside the copy.
    pub(super) const fn lost(&self) -> Option<InstallFailure> {
        match self.step {
            Step::Copying { sent: false, .. } | Step::Downloading { .. } => {
                Some(InstallFailure::Failed)
            }
            Step::Copying { sent: true, .. } | Step::Itself => Some(InstallFailure::Unknown),
            Step::Starting => None,
        }
    }

    /// What the install reads as at the attempt's deadline: a copy that stopped moving once its
    /// line named the remote system, a remote that did not finish installing the release itself,
    /// or a download here that stopped moving, which reads as one that could not download. Before
    /// that the deadline reads as any attempt's.
    pub(super) const fn stalled(&self) -> Option<InstallFailure> {
        match self.step {
            Step::Copying { total: Some(_), .. } | Step::Itself => self.lost(),
            Step::Downloading { .. } => Some(InstallFailure::Offline),
            Step::Copying { total: None, .. } | Step::Starting => None,
        }
    }
}

/// The failure an attempt that finds the Machine in `state` reads as, where the Machine lacks
/// this computer's release: not installed, or older.
pub(super) const fn found(state: &MachineState) -> Option<Failure> {
    match state {
        MachineState::NotInstalled => Some(Failure::NotInstalled),
        MachineState::NeedsUpdate {
            cause: Some(NeedsUpdateCause::RemoteTooOld),
        } => Some(Failure::NeedsUpdate(NeedsUpdateCause::RemoteTooOld)),
        _ => None,
    }
}

/// The failure a helper's `install` outcome other than success names, `downgrade` included.
pub(super) const fn failure(outcome: Outcome) -> InstallFailure {
    match outcome {
        Outcome::VerificationFailed => InstallFailure::VerificationFailed,
        Outcome::PlatformMismatch => InstallFailure::PlatformMismatch,
        Outcome::ForeignArchitecture => InstallFailure::ForeignArchitecture,
        Outcome::StoreUnwritable => InstallFailure::StoreUnwritable,
        Outcome::DiskFull => InstallFailure::DiskFull,
        Outcome::InUse => InstallFailure::InUse,
        Outcome::Busy => InstallFailure::Busy,
        Outcome::Downgrade => InstallFailure::Downgrade,
        Outcome::Failed => InstallFailure::Failed,
        _ => InstallFailure::Unknown,
    }
}

/// Whether the version `active` is above `version`.
fn ahead_of(active: &str, version: &ProductVersion) -> bool {
    orchbee_local_runtime::compare_product_versions(active, version.as_str()).is_gt()
}

/// Whether `failure` finds the Machine lacking this computer's release.
pub(super) const fn lacking(failure: &Failure) -> bool {
    matches!(
        failure,
        Failure::NotInstalled | Failure::NeedsUpdate(NeedsUpdateCause::RemoteTooOld)
    )
}

/// How the release a helper answered with, `version` and `commit`, compares with this computer's.
/// A Session's Server and its remote Workers run one release, so a lower product version reads as
/// older and a higher one as newer. The same version from [another source](other_source) also
/// reads as older, as a node's own check refuses it.
pub(super) fn compare(version: &ProductVersion, commit: Option<&SourceCommit>) -> Ordering {
    match orchbee_local_runtime::compare_product_versions(
        version.as_str(),
        env!("CARGO_PKG_VERSION"),
    ) {
        Ordering::Equal if other_source(commit) => Ordering::Less,
        ordering => ordering,
    }
}

impl Machine {
    /// Starts installing `version` on the Machine, which the attempt of `old` found lacking as
    /// `found`: that carrier ends, its login having succeeded, the requests that do not consent
    /// end as the attempt found the Machine, and a copy carrier starts. A remote found running a
    /// version above `version` does not install the release itself, as its installer refuses a
    /// lower one: the copy's helper publishes it beside that version.
    pub(super) fn begin_install(
        &mut self,
        old: Option<u64>,
        found: Failure,
        version: ProductVersion,
        cx: &mut Context<'_>,
    ) -> Vec<Effect> {
        let mut effects: Vec<Effect> = old
            .map(|carrier| Effect::End { carrier })
            .into_iter()
            .collect();
        effects.extend(self.close_episode(LoginEnd::Succeeded));
        let (consenting, others): (Vec<_>, Vec<_>) = std::mem::take(&mut self.waiters)
            .into_iter()
            .partition(|waiter| waiter.install);
        self.waiters = consenting;
        if !others.is_empty() {
            effects.push(Effect::Reply {
                waiters: others,
                result: ConnectResult {
                    outcome: not_online(found.outcome()),
                    state: Some(found.state().name()),
                    install: None,
                    tried: Vec::new(),
                },
            });
        }
        let ahead = matches!(found, Failure::LocalNeedsUpdate)
            && self
                .version
                .as_ref()
                .is_some_and(|running| ahead_of(running.as_str(), &version));
        let program = Program::Copy {
            version: version.clone(),
            itself: !ahead,
        };
        let attempt = Attempt {
            install: Some(Box::new(Install::new(found, version))),
            ..Attempt::new(cx)
        };
        effects.extend(self.begin(attempt, program, cx));
        effects
    }

    /// Starts installing the followed `version` through the copy line on the Machine the attempt
    /// of `old` found as `found`.
    pub(super) fn begin_follow(
        &mut self,
        old: Option<u64>,
        found: Failure,
        version: ProductVersion,
        cx: &mut Context<'_>,
    ) -> Vec<Effect> {
        self.begun(&version);
        self.begin_install(old, found, version, cx)
    }

    /// The copy line of `carrier` named the remote system, `platform` and `architecture`, and the
    /// remote downloads and installs the release itself: `ssh` logged in.
    pub(in super::super) fn installing_itself(
        &mut self,
        carrier: u64,
        platform: Token,
        architecture: Token,
        cx: &Context<'_>,
    ) -> Vec<Effect> {
        let step = Step::Itself;
        self.reported(carrier, platform, architecture, step, ITSELF, cx)
    }

    /// The remote of `carrier` could not download the release itself, so the install goes on with
    /// a copy.
    pub(in super::super) fn offline_itself(&mut self, carrier: u64) -> Vec<Effect> {
        if let Phase::Attempting(attempt) = &mut self.phase
            && attempt.carrier == carrier
            && let Some(install) = &mut attempt.install
            && install.step == Step::Itself
        {
            install.tried.push(Tried {
                method: InstallMethod::Remote,
                failure: InstallFailure::Offline,
            });
            install.method = InstallMethod::Copy;
            install.step = Step::Copying {
                done: 0,
                total: None,
                sent: false,
            };
        }
        Vec::new()
    }

    /// The remote of `carrier` installed the release itself, and the copy line starts it on the
    /// same login, whose helper answers as a launch carrier's would.
    pub(in super::super) fn installed_itself(
        &mut self,
        carrier: u64,
        cx: &Context<'_>,
    ) -> Vec<Effect> {
        if let Phase::Attempting(attempt) = &mut self.phase
            && attempt.carrier == carrier
            && let Some(install) = &mut attempt.install
            && install.step == Step::Itself
        {
            install.step = Step::Starting;
            self.state = install.state(None);
            attempt.deadline = cx.now.at + ATTEMPT;
        }
        Vec::new()
    }

    /// The remote of `carrier` could not install the release itself, its installer exiting with
    /// `status` while its store makes `active` the active version: the install ends, reading
    /// `unknown` where the release may or may not be active. A refusal while a higher version is
    /// active there, since another computer moved the remote ahead, starts the install again as
    /// one found `local-needs-update`, whose copy publishes the release beside that version.
    pub(in super::super) fn failed_itself(
        &mut self,
        carrier: u64,
        status: i32,
        active: Option<&str>,
        cx: &mut Context<'_>,
    ) -> Vec<Effect> {
        let installing = match &self.phase {
            Phase::Attempting(attempt) if attempt.carrier == carrier => attempt.install.as_deref(),
            _ => None,
        };
        let ahead = installing
            .map(|install| install.version.clone())
            .filter(|version| {
                status == REFUSED && active.is_some_and(|active| ahead_of(active, version))
            });
        if let Some(version) = ahead {
            // Without this computer's release there, the remote runs its active one.
            self.version = active.and_then(|active| ProductVersion::new(active).ok());
            return self.begin_install(Some(carrier), Failure::LocalNeedsUpdate, version, cx);
        }
        let failure = if status == UNSETTLED {
            InstallFailure::Unknown
        } else {
            InstallFailure::Failed
        };
        self.install_failed(carrier, failure, cx)
    }

    /// The copy line of `carrier` named the remote system, `platform` and `architecture`, for which
    /// this computer downloads the release: `ssh` logged in, unless the remote tried to install the
    /// release itself first.
    pub(in super::super) fn downloading(
        &mut self,
        carrier: u64,
        platform: Token,
        architecture: Token,
        cx: &Context<'_>,
    ) -> Vec<Effect> {
        if self.staged_progress(carrier, false, cx) {
            return Vec::new();
        }
        let step = Step::Downloading {
            done: 0,
            total: None,
        };
        self.reported(carrier, platform, architecture, step, ATTEMPT, cx)
    }

    /// The download for `carrier` received `done` of the archive's `total` bytes; its deadline
    /// moves on.
    pub(in super::super) fn downloaded(
        &mut self,
        carrier: u64,
        done: u64,
        total: u64,
        cx: &Context<'_>,
    ) -> Vec<Effect> {
        if self.staged_progress(carrier, false, cx) {
            return Vec::new();
        }
        if let Phase::Attempting(attempt) = &mut self.phase
            && attempt.carrier == carrier
            && let Some(install) = &mut attempt.install
            && let Step::Downloading { .. } = install.step
        {
            install.step = Step::Downloading {
                done,
                total: Some(total),
            };
            self.state = install.state(None);
            attempt.deadline = cx.now.at + ATTEMPT;
        }
        Vec::new()
    }

    /// The copy line of `carrier` named the remote system, `platform` and `architecture`, whose
    /// release copies `total` bytes, the Client it runs counted: `ssh` logged in, unless the remote
    /// tried to install the release itself first or this computer downloaded the release.
    pub(in super::super) fn copying(
        &mut self,
        carrier: u64,
        platform: Token,
        architecture: Token,
        total: u64,
        cx: &Context<'_>,
    ) -> Vec<Effect> {
        let step = Step::Copying {
            done: 0,
            total: Some(total),
            sent: false,
        };
        self.reported(carrier, platform, architecture, step, ATTEMPT, cx)
    }

    /// The copy line of `carrier` named the remote system, and the install's step is now `step`,
    /// by the remote [itself](Step::Itself), a [download](Step::Downloading) here or a copy, with
    /// `bound` until the attempt's deadline: `ssh` logged in. A copy goes on with the way that
    /// brought its release.
    fn reported(
        &mut self,
        carrier: u64,
        platform: Token,
        architecture: Token,
        step: Step,
        bound: Duration,
        cx: &Context<'_>,
    ) -> Vec<Effect> {
        let Phase::Attempting(attempt) = &mut self.phase else {
            return Vec::new();
        };
        if attempt.carrier != carrier {
            return Vec::new();
        }
        let Some(install) = attempt.install.as_mut().filter(|install| install.copying()) else {
            return Vec::new();
        };
        install.step = step;
        match step {
            Step::Itself => install.method = InstallMethod::Remote,
            Step::Downloading { .. } => install.method = InstallMethod::Download,
            Step::Copying { .. } | Step::Starting => {}
        }
        self.state = install.state(None);
        attempt.deadline = cx.now.at + bound;
        if attempt
            .episode
            .as_ref()
            .is_some_and(super::Episode::answered_secret)
        {
            self.holds.logged_in();
        }
        self.platform = Some(platform);
        self.architecture = Some(architecture);
        self.close_episode(LoginEnd::Succeeded)
    }

    /// The copy or staging of `carrier` has sent `done` bytes; its deadline moves on.
    pub(in super::super) fn transferred(
        &mut self,
        carrier: u64,
        done: u64,
        cx: &Context<'_>,
    ) -> Vec<Effect> {
        if self.staged_progress(carrier, false, cx) {
            return Vec::new();
        }
        if let Phase::Attempting(attempt) = &mut self.phase
            && attempt.carrier == carrier
            && let Some(install) = &mut attempt.install
            && let Step::Copying { total, sent, .. } = install.step
        {
            install.step = Step::Copying { done, total, sent };
            self.state = install.state(None);
            attempt.deadline = cx.now.at + ATTEMPT;
        }
        Vec::new()
    }

    /// The copy or staging of `carrier` sent the release's last byte and `end`: the helper
    /// verifies and publishes it, and a copy's link sends `ping` meanwhile.
    pub(in super::super) fn sent(&mut self, carrier: u64, cx: &Context<'_>) -> Vec<Effect> {
        if self.staged_progress(carrier, true, cx) {
            return Vec::new();
        }
        if let Phase::Attempting(attempt) = &mut self.phase
            && attempt.carrier == carrier
            && let Some(install) = &mut attempt.install
            && let Step::Copying { done, total, .. } = install.step
        {
            install.step = Step::Copying {
                done,
                total,
                sent: true,
            };
            install.ping_at = Some(cx.now.at + PING_INTERVAL);
            attempt.deadline = cx.now.at + PUBLISH;
        }
        Vec::new()
    }

    /// The helper of `carrier` settled the release with `outcome`. Once it is the remote's active
    /// version, or stored beside a higher one, the copy carrier's link ends and the same carrier
    /// starts it: the attempt begins again on that carrier, whose next helper answers as a launch
    /// carrier's would, with no further login. A higher version that became active there meanwhile
    /// makes this computer the one to update. A staging's outcome goes to the follow, and the link
    /// stays.
    pub(in super::super) fn installed(
        &mut self,
        carrier: u64,
        outcome: Outcome,
        cx: &mut Context<'_>,
    ) -> Vec<Effect> {
        if let Some(effects) = self.staged(carrier, Ok(outcome)) {
            return effects;
        }
        let Phase::Attempting(attempt) = &self.phase else {
            return Vec::new();
        };
        let Some(install) = attempt
            .install
            .as_ref()
            .filter(|install| attempt.carrier == carrier && install.copying())
        else {
            return Vec::new();
        };
        let (found, version) = (install.found.clone(), install.version.clone());
        let (method, tried) = (install.method, install.tried.clone());
        match outcome {
            Outcome::Installed | Outcome::Present | Outcome::Beside => {
                self.installed_version(&version);
                let attempt = Attempt {
                    carrier,
                    install: Some(Box::new(Install {
                        found,
                        version,
                        method,
                        tried,
                        step: Step::Starting,
                        ping_at: None,
                    })),
                    ..Attempt::new(cx)
                };
                self.state = attempt.state(None);
                self.phase = Phase::Attempting(attempt);
                vec![Effect::StartInstalled { carrier }]
            }
            Outcome::Downgrade => {
                self.failed_version(&version, InstallFailure::Downgrade);
                self.fail(carrier, Failure::LocalNeedsUpdate, cx)
            }
            outcome => self.give_up(carrier, failure(outcome), cx),
        }
    }

    /// The `install` channel of `carrier` was reset: the install reads as if the link ended now.
    pub(in super::super) fn install_reset(
        &mut self,
        carrier: u64,
        cx: &Context<'_>,
    ) -> Vec<Effect> {
        if let Some(effects) = self.staged(carrier, Err(InstallFailure::Unknown)) {
            return effects;
        }
        let lost = match &self.phase {
            Phase::Attempting(attempt) if attempt.carrier == carrier => {
                attempt.install.as_deref().and_then(Install::lost)
            }
            _ => None,
        };
        lost.map_or_else(Vec::new, |failure| self.give_up(carrier, failure, cx))
    }

    /// The install of `carrier` failed with `failure` before the helper settled it.
    pub(in super::super) fn install_failed(
        &mut self,
        carrier: u64,
        failure: InstallFailure,
        cx: &Context<'_>,
    ) -> Vec<Effect> {
        if let Some(effects) = self.staged(carrier, Err(failure)) {
            return effects;
        }
        match &self.phase {
            Phase::Attempting(attempt)
                if attempt.carrier == carrier && attempt.install.is_some() =>
            {
                self.give_up(carrier, failure, cx)
            }
            _ => Vec::new(),
        }
    }

    /// Answers the requests that consent to an install the Machine, found lacking as `found`,
    /// cannot get, as no way here suits its system: `remote-install-failed` with `no-release`, as a
    /// copy that finds nothing to copy, the Machine reading as found.
    pub(super) fn unoffered(&mut self, found: &Failure) -> Option<Effect> {
        let (consenting, others): (Vec<_>, Vec<_>) = std::mem::take(&mut self.waiters)
            .into_iter()
            .partition(|waiter| waiter.install);
        self.waiters = others;
        let tried = Tried {
            method: InstallMethod::Copy,
            failure: InstallFailure::NoRelease,
        };
        (!consenting.is_empty()).then(|| Effect::Reply {
            waiters: consenting,
            result: ConnectResult {
                outcome: not_online(ConnectFailure::RemoteInstallFailed),
                state: Some(found.state().name()),
                install: Some(tried.failure),
                tried: vec![tried],
            },
        })
    }

    /// Ends the install of `carrier` with `failure` of the way it tried last: the Machine reads as
    /// the attempt that started it found it, and every waiter reads `remote-install-failed` with
    /// each way it tried.
    pub(super) fn give_up(
        &mut self,
        carrier: u64,
        failure: InstallFailure,
        cx: &Context<'_>,
    ) -> Vec<Effect> {
        let Phase::Attempting(Attempt {
            install: Some(install),
            ..
        }) = &self.phase
        else {
            return Vec::new();
        };
        let found = install.found.state();
        let version = install.version.clone();
        let mut tried = install.tried.clone();
        tried.push(Tried {
            method: install.method,
            failure,
        });
        self.failed_version(&version, failure);
        let mut effects = vec![Effect::End { carrier }];
        effects.extend(self.close_episode(LoginEnd::Unavailable));
        self.last_attempt = Some(time(cx.now.wall));
        self.phase = Phase::Idle;
        self.state = found;
        let waiters = std::mem::take(&mut self.waiters);
        if !waiters.is_empty() {
            effects.push(Effect::Reply {
                waiters,
                result: ConnectResult {
                    outcome: not_online(ConnectFailure::RemoteInstallFailed),
                    state: Some(self.state.name()),
                    install: Some(failure),
                    tried,
                },
            });
        }
        effects
    }
}

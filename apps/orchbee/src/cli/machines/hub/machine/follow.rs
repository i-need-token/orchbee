//! A managed Machine following the version the hub follows: while the Machine runs an older one,
//! the hub stages the version on its link that is up, or installs it through the copy line when an
//! attempt finds the Machine lacking it or the hub finds it so while it is idle. What became of
//! the latest install of a followed version is kept for the Machine's `follow` member and its one
//! retry. `docs/machines.md#following-this-computer` owns the rules.

use super::{
    ATTEMPT, Context, Effect, Failure, Kind, Machine, Phase, install,
    install::{PUBLISH, found},
};
use crate::cli::machines::hub::sources::Offers;
use orchbee_connection_handshake::ProductVersion;
use orchbee_local_runtime::compare_product_versions;
use orchbee_machine_protocol::{
    hub::{FollowPhase, InstallFailure, MachineFollow, MachineState},
    link::Outcome,
};
use std::time::Instant;

/// What became of the latest install of a followed version on one Machine.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) struct Followed {
    version: ProductVersion,
    /// The installs of it started, so that a transient failure is tried once more.
    tries: u8,
    settled: Option<Settled>,
}

/// How an install of a followed version settled.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Settled {
    Installed,
    Failed(InstallFailure),
}

/// A followed version sent over the link that is up, until the helper settles it.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) struct Staging {
    version: ProductVersion,
    /// When a staging that stopped moving is given up.
    pub(super) deadline: Instant,
    /// The release's last byte and `end` went: an end now may leave it active there.
    sent: bool,
}

/// Whether a remote running `running` runs `version` or a newer one.
fn runs(running: &ProductVersion, version: &ProductVersion) -> bool {
    compare_product_versions(running.as_str(), version.as_str()).is_ge()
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

impl Machine {
    /// The record now does or does not keep the Machine on this computer's version; one that
    /// starts to is pursued at once.
    pub(in super::super) fn refollow(
        &mut self,
        follows: bool,
        cx: &mut Context<'_>,
    ) -> Vec<Effect> {
        let started = follows && !self.follows;
        self.follows = follows;
        if started {
            self.pursue(false, cx)
        } else {
            Vec::new()
        }
    }

    /// The version the hub follows, as the transition about to run knows it.
    pub(in super::super) fn retarget(&mut self, target: Option<&ProductVersion>) {
        if self.target.as_ref() != target {
            self.target = target.cloned();
        }
    }

    /// The hub follows another version, or none: a Machine that should run it is installed now
    /// where it can be.
    pub(in super::super) fn follow(&mut self, cx: &mut Context<'_>) -> Vec<Effect> {
        self.pursue(false, cx)
    }

    /// Whether this Machine should install the version the hub follows: a managed catalog record
    /// of the hub's SSH Machines whose remote does not run it or a newer one.
    fn follows_to(&self, version: &ProductVersion) -> bool {
        self.follows
            && self.owner.is_none()
            && matches!(self.kind, Kind::Ssh(_))
            && !self
                .version
                .as_ref()
                .is_some_and(|running| runs(running, version))
    }

    /// Whether the followed `version` is installing on the Machine: staging on its link, or
    /// copied or started by its attempt.
    fn installing(&self, version: &ProductVersion) -> bool {
        match &self.phase {
            Phase::Online(link) => link
                .staging
                .as_ref()
                .is_some_and(|staging| staging.version == *version),
            Phase::Attempting(attempt) => attempt
                .install
                .as_deref()
                .is_some_and(|install| install.version() == version),
            Phase::Idle | Phase::Waiting { .. } => false,
        }
    }

    /// How the latest install of `version` settled, if it did.
    fn settled(&self, version: &ProductVersion) -> Option<Settled> {
        self.followed
            .as_ref()
            .filter(|followed| followed.version == *version)
            .and_then(|followed| followed.settled)
    }

    /// Whether an install of `version` may start now: none runs, it did not install, and it did
    /// not fail, except for a transient failure tried once more when the Machine is `fresh`ly
    /// reached.
    fn admits(&self, version: &ProductVersion, fresh: bool) -> bool {
        if self.installing(version) {
            return false;
        }
        match self
            .followed
            .as_ref()
            .filter(|followed| followed.version == *version)
        {
            Some(Followed {
                settled: Some(Settled::Installed),
                ..
            }) => false,
            Some(Followed {
                settled: Some(Settled::Failed(failure)),
                tries,
                ..
            }) => fresh && failure.retried() && *tries < 2,
            _ => true,
        }
    }

    /// An install of `version` starts.
    pub(super) fn begun(&mut self, version: &ProductVersion) {
        let tries = self
            .followed
            .as_ref()
            .filter(|followed| followed.version == *version)
            .map_or(0, |followed| followed.tries);
        self.followed = Some(Followed {
            version: version.clone(),
            tries: tries.saturating_add(1),
            settled: None,
        });
    }

    /// The install of `version` settled as `settled`, which counts while the hub follows it.
    fn record(&mut self, version: &ProductVersion, settled: Settled) {
        if self.target.as_ref() != Some(version) {
            return;
        }
        match &mut self.followed {
            Some(followed) if followed.version == *version => followed.settled = Some(settled),
            followed => {
                *followed = Some(Followed {
                    version: version.clone(),
                    tries: 1,
                    settled: Some(settled),
                });
            }
        }
    }

    /// An install of `version` on the Machine succeeded: it is the remote's active version.
    pub(super) fn installed_version(&mut self, version: &ProductVersion) {
        self.record(version, Settled::Installed);
    }

    /// An install of `version` on the Machine failed with `failure`.
    pub(super) fn failed_version(&mut self, version: &ProductVersion, failure: InstallFailure) {
        self.record(version, Settled::Failed(failure));
    }

    /// A person asked for an install: every way is tried again, whatever failed before.
    pub(super) fn consented(&mut self) {
        self.followed = None;
    }

    /// The `machine` member `follow`: present on a managed Machine while the hub follows a
    /// version the Machine does not run.
    pub(super) fn member(&self) -> Option<Box<MachineFollow>> {
        let version = self
            .target
            .as_ref()
            .filter(|version| self.follows_to(version))?;
        let phase = match self.settled(version) {
            Some(Settled::Installed) => FollowPhase::Installed,
            _ if self.installing(version) => FollowPhase::Installing,
            Some(Settled::Failed(failure)) => FollowPhase::Failed(failure),
            None => match &self.phase {
                Phase::Online(_) | Phase::Attempting(_) => FollowPhase::Queued,
                Phase::Idle if self.queued() => FollowPhase::Queued,
                Phase::Idle | Phase::Waiting { .. } => FollowPhase::Unreachable,
            },
        };
        Some(Box::new(MachineFollow {
            version: version.clone(),
            phase,
        }))
    }

    /// Whether the Machine should install the version the hub follows and no release of it is
    /// reachable for its known system.
    pub(in super::super) fn lacks_release(&self, offers: &Offers) -> bool {
        let version = offers.version();
        self.follows_to(version)
            && self.settled(version) != Some(Settled::Installed)
            && self
                .platform
                .as_ref()
                .zip(self.architecture.as_ref())
                .is_some_and(|(platform, architecture)| {
                    offers.get(platform, architecture).is_none()
                })
    }

    /// Installs the followed version where it may start now: staged on the link that is up, or
    /// through the copy line on a Machine found lacking it while idle. `fresh` when the Machine
    /// was just reached, which earns a transient failure its one retry.
    pub(super) fn pursue(&mut self, fresh: bool, cx: &mut Context<'_>) -> Vec<Effect> {
        let Some(offers) = cx.follow else {
            return Vec::new();
        };
        let version = offers.version().clone();
        if cx.closing || !self.follows_to(&version) || !self.admits(&version, fresh) {
            return Vec::new();
        }
        match &self.phase {
            Phase::Online(link) if link.staging.is_none() => self.stage(&version, cx),
            Phase::Idle => match self.lacking(&version) {
                Some(found) => {
                    self.begun(&version);
                    self.begin_install(None, found, version, cx)
                }
                None => Vec::new(),
            },
            _ => Vec::new(),
        }
    }

    /// What an attempt that found the Machine as `failure` installs instead, as the follow asks: the
    /// followed version where the remote lacks this computer's release or runs an older one than
    /// that version, and an install of it may start.
    pub(super) fn follows_from(
        &self,
        failure: &Failure,
        cx: &Context<'_>,
    ) -> Option<ProductVersion> {
        let version = cx.follow?.version();
        let older = match failure {
            Failure::LocalNeedsUpdate => true,
            failure => install::lacking(failure),
        };
        (older && !cx.closing && self.follows_to(version) && self.admits(version, true))
            .then(|| version.clone())
    }

    /// The failure an idle Machine found lacking `version` was found as.
    fn lacking(&self, version: &ProductVersion) -> Option<Failure> {
        match &self.state {
            MachineState::LocalNeedsUpdate
                if self.version.as_ref().is_some_and(|v| !runs(v, version)) =>
            {
                Some(Failure::LocalNeedsUpdate)
            }
            state => found(state),
        }
    }

    /// Starts sending `version` over the link that is up; a link whose helper cannot install, or
    /// a remote system no release of it reaches, fails at once.
    fn stage(&mut self, version: &ProductVersion, cx: &Context<'_>) -> Vec<Effect> {
        self.begun(version);
        let remote = self.platform.clone().zip(self.architecture.clone());
        let Phase::Online(link) = &mut self.phase else {
            return Vec::new();
        };
        let reachable = cx
            .follow
            .zip(remote.as_ref())
            .and_then(|(offers, (platform, architecture))| offers.get(platform, architecture));
        let failure = match (link.stageable, reachable, remote) {
            (Err(failure), _, _) => failure,
            (Ok(()), Some(_), Some(remote)) => {
                link.staging = Some(Staging {
                    version: version.clone(),
                    deadline: cx.now.at + ATTEMPT,
                    sent: false,
                });
                return vec![Effect::Stage {
                    carrier: link.carrier,
                    version: version.clone(),
                    remote,
                }];
            }
            (Ok(()), _, _) => InstallFailure::NoRelease,
        };
        self.failed_version(version, failure);
        Vec::new()
    }

    /// The staging on `carrier`'s link, if one runs.
    fn staging(&mut self, carrier: u64) -> Option<&mut Staging> {
        match &mut self.phase {
            Phase::Online(link) if link.carrier == carrier => link.staging.as_mut(),
            _ => None,
        }
    }

    /// The staging on `carrier`'s link moved on: its deadline moves too, a publication's longer
    /// once its last byte `sent`.
    pub(super) fn staged_progress(&mut self, carrier: u64, sent: bool, cx: &Context<'_>) -> bool {
        let Some(staging) = self.staging(carrier) else {
            return false;
        };
        staging.sent |= sent;
        staging.deadline = cx.now.at + if staging.sent { PUBLISH } else { ATTEMPT };
        true
    }

    /// The staging on `carrier`'s link ended: the helper settled it with `outcome`, or, without
    /// one, it failed with `failure`. The channel's release is dropped.
    pub(super) fn staged(
        &mut self,
        carrier: u64,
        outcome: Result<Outcome, InstallFailure>,
    ) -> Option<Vec<Effect>> {
        let Phase::Online(link) = &mut self.phase else {
            return None;
        };
        if link.carrier != carrier {
            return None;
        }
        let staging = link.staging.take()?;
        match outcome {
            Ok(Outcome::Installed | Outcome::Present) => self.installed_version(&staging.version),
            Ok(outcome) => self.failed_version(&staging.version, failure(outcome)),
            Err(failure) => self.failed_version(&staging.version, failure),
        }
        Some(vec![Effect::Unstage { carrier }])
    }

    /// The staging on `carrier`'s link stopped moving by its deadline, or the link went: the
    /// release may or may not be active there.
    pub(super) fn unstaged(&mut self, carrier: u64) -> Vec<Effect> {
        self.staged(carrier, Err(InstallFailure::Unknown))
            .unwrap_or_default()
    }
}

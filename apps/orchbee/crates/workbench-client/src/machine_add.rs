//! Adding a machine: the one staged check pipeline the TUI form and `machine add` share. The new
//! Machine is connected through the hub as a draft under the id it will be saved with, so every
//! check after the first runs on one connection with one login; the record is saved only once the
//! hub reads the draft `online`, and the hub keeps that link when it rereads the catalog. A draft
//! that never comes `online` is dropped with its connection, and nothing was saved.
//!
//! Drawing-free: an interface shows [`Stage`] and the hub's state in its own words.
use crate::machine_color::MachineColor;
use crate::machine_status::Explanation;
use crate::machines::{Catalog, Draft, Edit, Error, ProfileId, Store};
use orchbee_machine_protocol::{
    MachineId, SessionName, Target,
    hub::{
        Connect, ConnectFailure, MachineState, MachineStateName, Origin, Request, Stage as Step,
    },
};

/// The checks of an add, in the order the design lists them.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Stage {
    /// This computer has OpenSSH.
    Ssh,
    /// The host answers.
    Reach,
    /// The host key is trusted.
    Trust,
    /// The login succeeds.
    Login,
    /// The remote system and processor are supported.
    System,
    /// The remote has Orchbee.
    Orchbee,
    /// The two Orchbee builds can work together.
    Compatibility,
    /// The remote Session is ready: a check only where a saved machine still joins that
    /// computer's own Session.
    Session,
}

impl Stage {
    /// How many checks an add runs: the remote Session is the eighth only where a saved machine
    /// still joins that computer's own Session.
    pub fn count() -> u8 {
        if orchbee_machine_hub_client::joins_remote_sessions() {
            8
        } else {
            7
        }
    }

    /// The last check, which the hub's `starting` stage runs once the remote's helper answered.
    fn last() -> Self {
        if orchbee_machine_hub_client::joins_remote_sessions() {
            Self::Session
        } else {
            Self::Compatibility
        }
    }

    /// The check a draft that reads `state` is running.
    pub fn running(state: &MachineState) -> Self {
        match state {
            MachineState::Connecting { stage, .. } | MachineState::Reconnecting { stage, .. } => {
                match stage {
                    Some(Step::Authenticating) => Self::Login,
                    Some(Step::Starting) => Self::last(),
                    Some(Step::Copying | Step::RemoteDownload | Step::LocalDownload) => {
                        Self::Orchbee
                    }
                    Some(Step::Probing) | None => Self::Reach,
                }
            }
            MachineState::Installing { stage, .. } => match stage {
                Some(Step::Authenticating) => Self::Login,
                _ => Self::Orchbee,
            },
            MachineState::Untrusted { .. } | MachineState::KeyChanged { .. } => Self::Trust,
            MachineState::NeedsLogin { .. } | MachineState::LoginFailed { .. } => Self::Login,
            _ => Self::Reach,
        }
    }

    /// The check an add ended at, from the hub's `connect` failure and the state the draft read
    /// then; `None` when the add did not fail at a check: it was cancelled, the hub went away, or
    /// the request itself was refused.
    pub fn failed(failure: ConnectFailure, state: Option<MachineStateName>) -> Option<Self> {
        Some(match failure {
            ConnectFailure::SshUnavailable => Self::Ssh,
            ConnectFailure::HostUnreachable | ConnectFailure::SshFailed => Self::Reach,
            ConnectFailure::HostUntrusted | ConnectFailure::HostKeyChanged => Self::Trust,
            ConnectFailure::AuthRequired | ConnectFailure::AuthFailed => Self::Login,
            ConnectFailure::RemoteUnsupported => Self::System,
            ConnectFailure::RemoteNotInstalled | ConnectFailure::RemoteInstallFailed => {
                Self::Orchbee
            }
            ConnectFailure::VersionIncompatible | ConnectFailure::RemoteOtherEnvironment => {
                Self::Compatibility
            }
            ConnectFailure::RemoteNotReady | ConnectFailure::RemoteProtocol => Self::last(),
            // The attempt's bound passed: the state says which check was running.
            ConnectFailure::Timeout => match state? {
                MachineStateName::NeedsLogin | MachineStateName::LoginFailed => Self::Login,
                MachineStateName::Untrusted | MachineStateName::KeyChanged => Self::Trust,
                _ => Self::Reach,
            },
            ConnectFailure::NotFound
            | ConnectFailure::DisabledMachine
            | ConnectFailure::UnsupportedMachine
            | ConnectFailure::InvalidDraft
            | ConnectFailure::Cancelled
            | ConnectFailure::Stopping
            | ConnectFailure::Internal
            | ConnectFailure::Unknown => return None,
        })
    }
}

/// How the add in progress stands, as discovery reads it from the hub.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Adding {
    /// The check running now.
    Checking(Stage),
    /// This computer's Orchbee is being installed there, as the person agreed; `explanation` says
    /// how far.
    Installing(Explanation),
    /// Every check passed: the record may be saved, and the hub keeps the link once it is.
    Passed,
    /// The add ended at `stage`, or before any check when `None`; `word` and `explanation` say
    /// what the draft read then.
    Failed {
        stage: Option<Stage>,
        word: Option<&'static str>,
        explanation: Explanation,
    },
}

/// A machine being added: the record it will be, under the id it is connected and saved with.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Proposal {
    pub id: ProfileId,
    pub draft: Draft,
    /// `None` takes the catalog's default when the machine is saved.
    pub color: Option<MachineColor>,
}

impl Proposal {
    /// A new machine `draft` under a fresh id; `catalog` must be able to take it.
    pub fn new(draft: Draft, catalog: &Catalog) -> Result<Self, Error> {
        let id = ProfileId::generate()?;
        let proposal = Self {
            id,
            draft,
            color: None,
        };
        catalog.edit(&proposal.edit())?;
        Ok(proposal)
    }

    fn edit(&self) -> Edit {
        Edit::Add {
            id: self.id.clone(),
            draft: self.draft.clone(),
            color: self.color,
        }
    }

    /// The hub's id of the Machine.
    pub fn machine(&self) -> Option<MachineId> {
        MachineId::new(self.id.as_str()).ok()
    }

    /// The draft as the hub carries it; `None` for a draft the hub cannot carry, which
    /// [`Draft::parse`] never builds.
    pub fn hub_draft(&self) -> Option<orchbee_machine_protocol::hub::Draft> {
        let target = Target::new(self.draft.ssh_target()?).ok()?;
        let session = SessionName::new(self.draft.session.as_str()).ok()?;
        Some(orchbee_machine_protocol::hub::Draft { target, session })
    }

    /// The `connect` that brings the draft `online` for `origin`; with `install` it consents to
    /// installing this computer's release on a remote without it.
    pub fn request(&self, origin: Origin, install: bool) -> Option<Request> {
        Some(Request::Connect(Connect {
            machine: self.machine()?,
            origin,
            draft: Some(self.hub_draft()?),
            install,
        }))
    }

    /// Saves the record once the draft is `online`; the hub that rereads the catalog keeps the
    /// draft's link.
    pub fn save(&self, store: &Store) -> Result<(Catalog, bool), Error> {
        store.commit(&self.edit())
    }
}

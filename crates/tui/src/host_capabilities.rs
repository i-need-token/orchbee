//! Names optional host effects, the set of them a composition admits and the refusal of one it
//! does not; `admission` admits each effect on this build and session. View action selection and
//! feature state stay with the composition owner.

// module-layer: values

/// An optional operating-system effect; this is independent of Server action availability.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Capability {
    Clipboard,
    Browser,
    SavedMachines,
    DirectoryInput,
    Worktrees,
    AgentLaunch,
    PositionStorage,
    ConfigurationFile,
    SystemNotification,
    WindowTitle,
    Graphics,
}

/// Refusal before any external effect; it never denotes a failed or unknown commit.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct Unsupported(pub Capability);

impl Capability {
    /// Every optional effect, in declaration order.
    pub const ALL: [Self; 11] = [
        Self::Clipboard,
        Self::Browser,
        Self::SavedMachines,
        Self::DirectoryInput,
        Self::Worktrees,
        Self::AgentLaunch,
        Self::PositionStorage,
        Self::ConfigurationFile,
        Self::SystemNotification,
        Self::WindowTitle,
        Self::Graphics,
    ];

    /// Whether this build's adapter depends on the session (a desktop, a remote login or the
    /// outer terminal), so a refusal describes the session rather than the platform.
    pub(crate) const fn session_dependent(self) -> bool {
        !cfg!(windows)
            && matches!(
                self,
                Self::Clipboard | Self::Browser | Self::SystemNotification | Self::WindowTitle
            )
    }
}

/// Immutable composition input. Pure UI traces can exercise any capability set on any host.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct Capabilities {
    effects: u16,
    pub(crate) login_shell: bool,
    /// The outer terminal is a text console, whose own font has few marks.
    pub(crate) text_console: bool,
}
impl Capabilities {
    /// No optional host effect.
    pub const fn none() -> Self {
        Self {
            effects: 0,
            login_shell: false,
            text_console: false,
        }
    }
    pub(crate) const fn all() -> Self {
        Self {
            effects: (1 << 11) - 1,
            login_shell: true,
            text_console: false,
        }
    }
    /// This set with `capability` admitted as well.
    pub const fn admitting(self, capability: Capability) -> Self {
        Self {
            effects: self.effects | (1 << capability as u8),
            ..self
        }
    }
    /// This set with the POSIX login shell admitted or not.
    pub const fn with_login_shell(self, login_shell: bool) -> Self {
        Self {
            login_shell,
            ..self
        }
    }
    /// This set in a text console, or not.
    pub const fn with_text_console(self, text_console: bool) -> Self {
        Self {
            text_console,
            ..self
        }
    }
    pub const fn supports(self, capability: Capability) -> bool {
        self.effects & (1 << capability as u8) != 0
    }
}

/// The existing default-shell adapter admits POSIX login mode only.
pub const fn login_shell_available() -> bool {
    cfg!(unix)
}

/// What a startup refused for required recovery can say about the Session's checkpoint. Every
/// host refuses without starting a replacement process, so no Server touches the checkpoint.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum RecoveryCheckpoint {
    /// The checkpoint is retained, and `orchbee doctor` and another named Session are admitted.
    Diagnosable,
    /// The checkpoint is retained; neither command is admitted on this host yet.
    Retained,
}

/// This host's [`RecoveryCheckpoint`].
pub const fn startup_recovery_checkpoint() -> RecoveryCheckpoint {
    if cfg!(windows) {
        RecoveryCheckpoint::Diagnosable
    } else {
        RecoveryCheckpoint::Retained
    }
}

impl std::fmt::Display for Unsupported {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "unsupported host capability: {:?}", self.0)
    }
}
impl std::error::Error for Unsupported {}

impl From<Unsupported> for std::io::Error {
    fn from(value: Unsupported) -> Self {
        Self::new(std::io::ErrorKind::Unsupported, value)
    }
}

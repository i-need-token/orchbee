//! Text parameters shared by action owners and localized presentation.
//! They carry no captured command, binding selection, capability or effect.

/// Geometric direction named by panel action labels and their owning interaction.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum PanelDirection {
    Down,
    Left,
    Right,
    Up,
}

/// Semantic operation category carried by Client refusal notices.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum BackendAction {
    CreateWorkspace,
    QuickCreateWorkspace,
    CreateWorktree,
    OpenWorktree,
    CloseWorkspace,
    RenameWorkspace,
    RenameProject,
    RenameTab,
    CloseTab,
    MovePreviousTab,
    MoveNextTab,
    CreateTab,
    SelectNextTab,
    SelectPreviousTab,
    SelectTab(u8),
    SelectPreviousContext,
    SelectNextContext,
    SplitPanel,
    ClosePanel,
    MovePanel,
}

/// Client chrome feedback; action selection and delivery remain with the feature owner.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Notice {
    WorkspaceNavigationUnavailable,
    /// The Session switcher could not open the Session it was asked for; this one stays.
    SessionSwitchFailed,
    /// The Session asked for runs the terminal this TUI is in, so the TUI does not open it.
    SessionHostsTui,
    /// A login succeeded with the remember box ticked, but the credential store did not keep the
    /// answer.
    PasswordNotSaved,
    /// Go to the Agent that notified found no current Agent card; nothing moved.
    NoNotificationTarget,
    /// Update restarts the Session's Server and Worker for the active version first.
    UpdateRestarting,
    /// The restart first waits for this many managed machines to install the version.
    UpdatingMachines(u32),
    /// The store's active Client installs the version Update offered.
    UpdateInstalling,
    /// That install failed; nothing changed.
    UpdateInstallFailed,
    /// Update offered nothing by the time of the click, as after the store moved back; nothing
    /// changed.
    UpdateUnavailable,
    /// The Session runs an older version than this Client, which moves it onto its own version.
    SessionUpdating,
    /// The Session does not move yet, onto the store's active version or onto this Client's, for
    /// the reason `wait` names; when `moves_itself`, its Server moves it once that reason ends.
    SessionUpdateWaiting {
        wait: crate::update_status::SessionWait,
        moves_itself: bool,
    },
    /// The question whether to restart every terminal closed, since another update brought the
    /// Session to the version it asked about or a newer one; nothing restarted.
    SessionUpdatedMeanwhile,
    NavigatorChanged,
    NavigatorTooSmall,
    ResizeBusy,
    ResizeFailed,
    ResizeUnknown,
    ResizeContended,
    ResizeNoSplit,
    ResizeLimit,
    CheckpointRecovered,
    CheckpointEmpty,
    ConfigurationWarning,
    /// The settings file does not parse or cannot be read; the last valid settings stay.
    SettingsFileUnusable,
    ConfigurationFailed,
    WindowTitleUnavailable,
    WindowTitleUnsupported,
    NotificationUnavailable,
    NotificationUnsupported,
    BackendUnavailable(BackendAction),
    TerminalInputUnavailable,
    /// Terminal input arrived while a requested navigation had not landed and was not sent.
    NavigationInputHeld,
    UnknownPrefix,
    /// A pointer gesture's queued input was dropped: the pending-focus
    /// queue overflowed or its bounded wait expired.
    PointerInputDropped,
    /// The outer terminal announced a paste but did not hand over its text; nothing was pasted.
    PasteNotReceived,
}

/// What a saved launch profile is called: its name, else the kind of command it starts, as both
/// Clients call an unnamed one. It keeps no command text.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum LaunchProfileName {
    Named(String),
    SystemShell,
    CustomExecutable,
}

impl From<&orchbee_workbench_protocol::UserLaunchProfile> for LaunchProfileName {
    fn from(profile: &orchbee_workbench_protocol::UserLaunchProfile) -> Self {
        use orchbee_workbench_protocol::UserLaunchCommand;
        match (&profile.name, &profile.command) {
            (Some(name), _) => Self::Named(name.clone()),
            (None, UserLaunchCommand::SystemShell { .. }) => Self::SystemShell,
            (None, UserLaunchCommand::CustomExecutable { .. }) => Self::CustomExecutable,
        }
    }
}

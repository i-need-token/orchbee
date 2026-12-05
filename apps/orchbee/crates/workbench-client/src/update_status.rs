//! What the TUI shows of release updates and what a press asks for: About's check and why it
//! cannot run, what a click on the Update control came to, and why the move of an older Session
//! onto this Client's version waits. The native `release_update` module produces them.

// module-layer: values

/// What a press on About's Updates row asks for.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum UpdateRequest {
    /// Ask the Session Server to run its update job now.
    Check,
    /// Run the Update control's switch, as a click on it does.
    Switch,
}

/// Whether Update offering `version` moves the Session rather than switching this Client: only
/// that move offers this Client's own version, since a version to switch to is always newer.
pub(crate) fn moves_session(version: &str) -> bool {
    version == crate::client_version::CLIENT_VERSION
}

/// Why the move of an older Session onto this Client's version waits.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum SessionWait {
    /// A configured command or plugin job runs in the Session, which the move would end.
    BackgroundPrograms,
    /// An older Client that cannot come back to a new Server by itself is connected.
    Clients,
    /// A Terminal Host must be replaced, which restarts every terminal: the person decides.
    HostRequired,
    /// A failed move stopped moving terminals off a Terminal Host older than the Session's Worker,
    /// so they still run on an older version; a restart's Worker moves them again.
    MovesStopped,
    /// Another reason, such as the restart failing.
    Other,
}

/// What a click on Update came to, or what its restart reached since.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum UpdateSwitch {
    /// The control is no longer Ready, so the click is refused.
    Unavailable,
    /// The active version cannot join this Session yet; the Session must move first.
    Waiting,
    /// The TUI leaves for the active version.
    Leave,
    /// The active version decides on a restart first; its progress follows.
    Started,
    /// The Session's Server and Worker restart for the active version, keeping every terminal.
    Restarting,
    /// A Terminal Host of the Session must be replaced, which restarts the terminals: the TUI asks
    /// the person, and only a confirmed `Updater::replace_host` goes on. `Some` counts the
    /// terminals that could not move once the Session runs the new version.
    HostReplacement(Option<u32>),
    /// The Session runs an older version than this Client, which moves it onto its own version,
    /// keeping every terminal.
    SessionUpdating,
    /// The Session runs this Client's version now.
    SessionUpdated,
    /// The Session still runs an older version, or a failed move left terminals on an older
    /// Terminal Host; Update offers the move again.
    SessionWaiting(SessionWait),
}

/// What About's Updates row reports.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub(crate) enum UpdateCheck {
    /// Nothing to report: no check was asked for here, or it ended in the Update control.
    #[default]
    Idle,
    /// A run is queued or reads the release feed and the store.
    Checking,
    /// The run downloads `version`, and `percent` of everything it downloads has arrived.
    Downloading {
        version: String,
        percent: u8,
    },
    /// The run installs what it downloaded, or the version it installed is being read from the
    /// store.
    Installing,
    UpToDate,
    /// The run this TUI asked for failed in this phase.
    Failed(UpdatePhase),
    /// This TUI cannot ask, for this reason.
    Unavailable(CheckUnavailable),
}

impl UpdateCheck {
    /// A run is queued or under way, so a press joins it.
    pub(crate) const fn running(&self) -> bool {
        matches!(
            self,
            Self::Checking | Self::Downloading { .. } | Self::Installing
        )
    }
}

/// The phase a failed run ended in.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum UpdatePhase {
    /// Reading the release feed and the store; also a run that ran nothing or whose answer was
    /// lost, and any failure a Session without `update-phases` reports.
    Check,
    Download,
    Install,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum CheckUnavailable {
    /// A development build never updates.
    Development,
    /// The Session runs a version that does not take the request.
    Session,
    /// Nothing updates this TUI's store from here: the platform keeps none, the TUI belongs to
    /// another computer's Session, or the Session's Server runs no automatic updates.
    Installation,
}

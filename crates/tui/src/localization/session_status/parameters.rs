//! Immutable presentation facts shared by Workbench projection and text.
//! No executable capture, mutable feature owner, transport or view is retained here.

/// Selected Workbench display phase, independent of its mutable connection and command owners.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum DisplayPhase {
    Starting,
    Empty,
    Ready,
    Creating,
    CreateCommittedNeedDetach,
    ProjectionUnavailable,
    PanelProjectionUnavailable,
    RenameProjectionUnavailable,
    Switching,
    SelectedWithoutAttachment,
    RetryableAttachUnavailable,
    Retired,
}

/// Observed input-control role for the selected terminal.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum DisplayController {
    Controlling,
    ReadOnly,
}

/// Observed launch or binding provenance; no value authorizes another launch.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum DisplayProvenance {
    Started,
    Pending,
    Unavailable,
    Failed,
    OutcomeUnknown,
    BindingOnly,
}

/// Selected Client feedback; its semantic values retain no executable operation.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum WorkbenchClientNotice {
    Unsupported(crate::host_capabilities::Capability),
    /// A record this Session's stores cannot use: saved by a newer version, or not updated from
    /// an earlier one. Its store works without it. The state lasts, so its notice is persistent:
    /// it stays until the next Client action, and no transient notice replaces it.
    RecordUnusable(
        crate::versioned_records::VersionedRecord,
        crate::versioned_records::RecordProblem,
    ),
    Settings(super::super::SettingsNotice),
    MenuUnavailable,
    LocalBusy,
    NoTabAtPosition(u8),
    CreateNotCreated,
    CreateOrderConflict,
    LaunchRequestTooLarge,
    /// The Session refused a create because it retains its bound of terminals; closing some
    /// lets a new one start.
    TerminalLimitReached,
    /// A Change machine the Server refused; nothing changed.
    MachineChangeFailed,
    /// The Session's moves left this many terminals on Terminal Hosts older than it, while it runs
    /// the store's active version, and none of them restarts now; its context names the first of
    /// them in the sidebar's order.
    TerminalsLeft(u32),
    /// A Workspace went to another machine, and this many of the terminals and web pages that were
    /// to go along stayed where they were; its context names them.
    WorkspaceStayedBehind {
        terminals: u16,
        pages: u16,
    },
    DuplicatePending,
    DuplicateNotStarted,
    DuplicateOutcomeUnknown,
    /// A Tab create or rename, or a Panel split, move or close, ran on the Server and its
    /// outcome is unknown. The layout is read again; the notice stays until the next keypress.
    ChangeOutcomeUnknown,
    PanelNotApplied,
    /// A content of a Panel did not close: the Server refused, or the content was gone.
    ContentNotClosed,
    /// The floating window did not join the layout: the Server refused, or it was gone.
    MergeNotApplied,
    /// An Area of Tabs of the layout did not join another: the Server refused, or it was gone.
    AreaNotMerged,
    /// A Tab did not move to another Area: the Server refused, or its place was gone.
    TabNotMoved,
    /// An Area of Tabs did not move: the Server refused, or its place was gone.
    AreaNotMoved,
    /// The Areas beside a separator kept their sizes: the Server refused, or another window
    /// resized them first.
    AreaNotResized,
    /// A move would have taken the Workspace's last Area of Tabs out of its layout.
    LastDockedArea,
    /// A split, or a move that adds one, was refused because its place is split too many times.
    SplitLimit,
    /// A close did not run because another window holds unsaved changes to a file it would close.
    ContentUnsaved,
    /// A close did not run because the web page it would close asks before it is left, which only
    /// a person in a Desktop window answers.
    PageUnsaved,
    /// A page a key of the Open Link box sent did not open: the Server refused it, or the window
    /// could not send it.
    PageNotOpened,
    /// The Server refused the address of a page the Open Link box sent as none it loads.
    PageAddressRefused,
    /// The Ports & Processes page did not open.
    ProcessesNotOpened,
    /// The Ports & Processes page did not change its category.
    ProcessesNotSwitched,
    /// The usage page did not open.
    UsageNotOpened,
    /// The terminal this window typed into moved elsewhere, so typing stopped until the person
    /// clicks or acts in this window.
    TypingStopped,
    RenameNotRenamed,
    TerminalClearUnconfirmed,
    TerminalClearRefused,
    TerminalClearUnavailable,
    TerminalClearUnknown,
    /// The Server or Host did not carry out one input to the terminal.
    TerminalInputNotSent,
    /// The Server or Host did not resize the terminal to its Panel.
    TerminalResizeNotDone,
    /// One input or resize may or may not have reached the terminal.
    TerminalActionUnknown,
    /// An image pasted alone is still on its way to the machine its terminal runs on.
    ImagePasteSending,
    /// The machine of the terminal an image was pasted into has no room for it.
    ImagePasteNoSpace,
    /// A pasted image is larger than one paste to another machine carries.
    ImagePasteTooLarge,
    /// The outer terminal did not hand over the image pasted alone.
    ImagePasteNotRead,
    /// A pasted image did not reach the machine its terminal runs on.
    ImagePasteNotSent,
    CloseRequestNotApplied,
    WorkspaceCloseUnavailable,
    /// A conditional Workspace Close reply no longer matched its target; nothing was closed.
    WorkspaceChanged,
    /// The Agent a notification announced is gone, rebound, or outside the attached Session;
    /// nothing moved.
    AgentUnavailable,
    NoWorkspace,
    /// The current Workspace has no settled view to start a Worktree action from.
    WorkspaceNotReady,
    ConfirmationCancelled,
    DraftCancelled,
    /// A dialog could not be drawn when it was requested; nothing ran.
    DialogRefused,
    /// A modal surface or armed confirmation owns the input layer — the
    /// Start Agent picker refused to open rather than fight for capture.
    ModalOwnsInput,
    AgentStart(super::super::AgentStartStatus),
    /// Retained history could not be entered (demand refused or reset);
    /// the pane stayed Live.
    HistoryUnavailable,
    /// The previous reading position could not be reproduced after navigation.
    HistoryPositionLost,
    CopyModeUnavailable,
    CopyModeBusy,
    CopyModeInvalidated,
    CopyModeQueryFailed,
    CopyModeNoMatch,
    CopyModeSearchLimit,
    CopyModeNoSelection,
    /// The Find bar could not open: the focused Panel has no connected terminal frame.
    FindUnavailable,
    /// The Find bar could not open: the focused Panel is narrower than 20 columns or shorter
    /// than 2 rows.
    PanelTooSmall,
    /// A Find search reached its time limit.
    FindStopped,
    /// A Find search could not read the retained output.
    FindFailed,
    SelectionEvicted,
    CopyFailed,
    CopyUnknown,
    /// Open in Desktop found no current Desktop window when it looked.
    NoDesktopWindow,
    /// Open in Desktop could not reach the Desktop window, or the Server refused to ask it.
    DesktopOpenFailed,
    BellFailed,
    BellUnknown,
    PositionChanged,
    PositionChangedEmpty,
    PositionLocationChanged,
    PositionLocationChangedEmpty,
    PositionUnavailable,
    /// The popup's connection or terminal failed, so the window closed it.
    PopupLost,
    CommandFailed,
    CommandUnknown,
    CommandRefused(orchbee_workbench_protocol::ConfiguredCommandFailure),
    LaunchProfileUnavailable,
    /// A held restore's Retry found the saved directory still unavailable.
    RestoreDirectoryUnavailable,
    /// A held restore started in the home folder, so its Agent conversation was not resumed.
    RestoreAgentNotResumed,
    /// A held restore's terminal did not start for another reason.
    RestoreNotStarted,
    /// The Server gave up resuming an Agent conversation after a restart and typed nothing. The
    /// Agent is `None` when this Client does not know the provider.
    AgentNotResumed(
        Option<crate::agent_provider::IntegrationId>,
        orchbee_workbench_protocol::AgentNotResumedReason,
    ),
    /// Orchbee answered an Agent's confirmation; the notice's context is the command or path.
    ConfirmationAllowed(orchbee_workbench_protocol::AgentConfirmationKind),
    /// Orchbee stopped answering for one Agent run because a confirmation kept coming back.
    ConfirmationStopped,
    /// A choice about answering confirmations did not reach the Server or was refused.
    ConfirmationNotChanged,
    LinkNoLink,
    LinkBusy,
    LinkFailed,
    LinkUnknown,
}

/// Snapshot refresh feedback; a finished refresh shows itself and says nothing.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum RefreshStatus {
    Refreshing,
    Success,
    Failure,
}

/// Current availability of retained terminal display data.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum ClientProjectionStatus {
    Empty,
    FrameAvailable,
    WaitingForFullFrame,
    Blocked,
    /// The pane's records kept failing past their resync bound, or one could not be read: this
    /// pane alone stopped updating until it is attached again.
    Stopped,
}

/// Why display freshness was retired; unknown never authorizes replay.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum DisplayRetirement {
    LaunchRequestTooLarge,
    Unavailable,
    OutcomeUnknown,
}

/// Display context for one local notice; it retains no executable text or launch authority.
pub(crate) enum NoticeContext {
    LaunchProfile(super::super::LaunchProfileName),
    ConfiguredCommand(String),
    /// The command or path of a confirmation Orchbee answered.
    Confirmation(String),
    /// The terminal a notice about terminals left on older Hosts names first: the name the sidebar
    /// shows for it, and its Workspace's.
    LeftTerminal {
        name: String,
        workspace: String,
    },
    /// What stayed on its machine although its Workspace was to take it along.
    StayedBehind(super::super::StayedBehind),
}

/// Bounded launch facts for a failed member; no command arguments or environment.
#[derive(Clone)]
pub(crate) struct LaunchFailure<'a> {
    pub(crate) profile: LaunchProfile<'a>,
    pub(crate) executable: Option<&'a str>,
    /// The folder the terminal was to start in, when what its machine found there kept it from
    /// starting.
    pub(crate) directory: Option<FailedDirectory<'a>>,
    pub(crate) member: FailedMember,
}

/// The folder a failed terminal was to start in, what its machine found there, and that machine.
#[derive(Clone)]
pub(crate) struct FailedDirectory<'a> {
    pub(crate) path: &'a str,
    pub(crate) cause: orchbee_workbench_protocol::PresentationLaunchFailureCause,
    pub(crate) machine: FailedMachine,
}

/// The machine a failed terminal was to run on, as its failure names it.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum FailedMachine {
    /// This computer.
    Local,
    /// A saved machine, by the name the machines list shows.
    Named(String),
    /// A machine no longer saved under any name.
    Unnamed,
}

/// Which terminal of its Panel failed, which decides what replaces or closes it.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum FailedMember {
    /// The Panel's main terminal, which a new Tab replaces.
    Main,
    /// A child terminal, which a new child terminal replaces; `closes_alone` while the Session
    /// closes one child terminal without its Panel.
    Child { closes_alone: bool },
}

/// Display-only profile description for a failed terminal launch.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum LaunchProfile<'a> {
    Saved(&'a super::super::LaunchProfileName),
    Unknown,
}

/// Terminal connection feedback selected by the attachment owner.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum TerminalStatus {
    Connecting,
    Controlling,
    ReadOnly,
    Blocked,
    Unavailable,
    OutcomeUnknown,
}

/// Why a retained Tab duplication stopped, as the status line names it.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum DuplicateStop {
    Changed,
    Deadline,
    NotCreated,
    TerminalNotStarted,
    Recovery,
}

/// Confirmed duplication counts and termination facts for one status line.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct DuplicateProgress {
    pub(crate) total: usize,
    pub(crate) submitted: usize,
    pub(crate) committed: usize,
    pub(crate) started: usize,
    pub(crate) stop: Option<DuplicateStop>,
    pub(crate) complete: bool,
}

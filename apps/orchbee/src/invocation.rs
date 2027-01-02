//! Constructs typed domain requests and structured usage failures under the declared command
//! grammar. It owns operand construction; grammar metadata owns accepted syntax, and application
//! execution owners retain platform admission, live target resolution, and effects.
//!
//! This root declares the typed request vocabulary and the `Options` scan state that every parser
//! shares. `argv`, `scan`, and `dispatch` run one parse; feature children own their commands'
//! operands; the option and `failure` children hold the decoders and failures those parsers share.

// module-layer: values

pub(crate) mod operation;
mod panel_agent;
mod panel_metadata;
pub(crate) mod panel_terminal_creation;
pub(crate) mod plugins;
mod report_target;
pub(crate) use panel_agent::PanelAgentCommand;
mod workspace_metadata;
pub(crate) use panel_metadata::PanelMetadataCommand;
pub(crate) use workspace_metadata::WorkspaceMetadataCommand;
mod client_control;
pub(crate) mod configured_commands;
pub(crate) mod events;
mod layouts;
mod named_sessions;
pub(crate) mod pane_graphics;
mod send_key;
pub(crate) use layouts::{LayoutApplyCommand, LayoutExportCommand, LayoutExportScope};
pub(crate) use layouts::{LayoutDestination, LayoutTabDestination};
pub(crate) use named_sessions::NamedSessionCommand;
pub(crate) use send_key::names_key;
mod machine_change;
pub(crate) mod machine_routing;
mod machines;
pub(crate) use machines::MachineCommand;
mod lent;
pub(crate) use lent::LentCommand;
mod browser;
pub(crate) use browser::{
    BrowserCommand, BrowserNavigation, BrowserOpen, BrowserOperation, BrowserPlace,
    BrowserPlacement, BrowserProfileChoice, PageCommand,
};
mod ports;
pub(crate) mod process_id;
pub(crate) use ports::{
    MachinePort, PortCommand, PortList, PortStop, ProcessCommand, ProcessEnd, ProcessList,
    ProcessSort,
};
mod creation;
pub(crate) mod program;
pub(crate) mod workspace_creation;
pub(crate) use workspace_creation::ParsedWorkspaceCreationCommand;
pub(crate) use workspace_creation::WorkspaceCreationCommand;
mod content;
mod panel_relocation;
use creation::start_directory;
pub(crate) use creation::{CreationCommand, CreationDirectory, CreationKind};
pub(crate) use panel_relocation::{PanelRelocationCommand, PanelRelocationDestination};
mod diagnostics;
mod schema_export;
mod terminal_buffer;
mod terminal_output;
pub(crate) use crate::terminal_copy::TerminalTextPoint;
mod terminal_run;
pub(crate) use terminal_run::CaptureShell;
mod text_source;
pub(crate) use text_source::TextSource;
mod terminal_stream;
mod terminal_target;
pub(crate) use client_control::ClientLayoutTarget;
pub(crate) use client_control::{ClientCommand, LayoutQuery};
pub(crate) use client_control::{ClientNavigationTarget, MaximizeMode};
pub(crate) use client_control::{PanelSwapCommand, PanelSwapDestination};
pub(crate) use terminal_output::{OutputSelection, OutputSource, OutputTarget};
mod output_cursor;
pub(crate) use output_cursor::{OutputAfter, OutputCursor};
pub(crate) use terminal_stream::AttachTarget;
pub(crate) use terminal_stream::{
    TerminalAttachCommand, TerminalControlCommand, TerminalObserveCommand,
};
mod workspace_group_close;
pub(crate) use workspace_group_close::{PROJECT_CLOSE_WAIT_MS, WorkspaceGroupCloseCommand};
mod workspace_layout;
pub(crate) use workspace_layout::WorkspaceLayoutCommand;
mod agent_options;
mod argv;
mod dispatch;
mod failure;
mod guide;
pub(crate) mod handles;
mod launch_options;
mod option_scope;
mod repository;
pub(crate) use repository::{ParsedRepositoryListCommand, RepositoryListCommand};
mod scan;
mod send_input;
mod server_stop;
mod target_syntax;
pub(crate) mod user_path;
mod wait_options;
mod workbench_options;
mod worktree;
use agent_options::{
    agent_after_revision_option, agent_limit_option, agent_selector, agent_send_text,
    agent_start_name, agent_start_task, agent_until_option, agent_wait_timeout_option, agents_wait,
};
#[cfg(test)]
pub(crate) use argv::parse_request;
pub(crate) use argv::parse_selected_request;
use dispatch::resolve_words;
pub(crate) use failure::{
    ExpectedValue, FailureEnvelope, ParseFailure, ParseFailureKind, SendSourceCause, UsageContext,
    UsageReason, selection_envelope, usage_with,
};
use failure::{
    identifier, missing_command, missing_required, unexpected_argument, unknown_command,
};
pub(crate) use guide::{GuidePage, GuideTopic};
use help::resolve_help_path;
pub(crate) use help::usage_option_candidates;
use launch_options::{
    launch_option, launch_options_with_directory, profile_name_option, profile_option,
    profile_selector, reject_launch_profile_conflict, required_launch_option,
};
use option_scope::{
    business_options, check_scope, misplaced_operand, reject_extras, reject_extras_scope,
    reject_filters, required,
};
use scan::{format_envelope, scan};
use send_input::{parse_send_key, send_input};
use server_stop::{confirm_option_required, stop_command};
use target_syntax::{ZERO_IDENTITY, target, valid_typed_id};
pub(crate) use target_syntax::{label_requires_id, names_handle};
use wait_options::{close_wait, wait_matcher_option, wait_timeout_option};
use workbench_options::{
    close_generation_option, directory_option, geometry_option, label_option, panel_direction,
    panel_move_destination, path_option, project_id_option, tab_move_command,
};
pub(crate) use worktree::WORKTREE_WAIT_MS;
pub(crate) use worktree::WorktreeCommand;
pub(crate) use worktree::WorktreeQueryCommand;
pub(crate) use worktree::WorktreeRepositoryPlace;
pub(crate) use worktree::{ParsedWorktreeCommand, ParsedWorktreeQueryCommand};
pub(crate) use worktree::{
    WorktreeOpenSelector, WorktreeRemoval, WorktreeStartCommand, WorktreeStartKind,
};

use orchbee_agent_observation_protocol::{AgentSafeInteger, AgentSessionId};
use orchbee_workbench_protocol::{
    LaunchOptions, LaunchProfileName, LaunchProfileSelector, LaunchSelection, PanelCustomLabel,
    WorkbenchClientId, WorkbenchDirectoryId, WorkbenchDirectoryPath, WorkbenchLabel,
    WorkbenchPanelSplitDirection, WorkbenchProjectId, WorkbenchRequestId, WorkbenchTabInsertIndex,
    WorkbenchTabMoveDirection, WorkbenchTerminalGeometry,
};

/// Launch/version result consumed by `presentation::present`.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Invocation {
    Tui,
    Version,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct UsageFailure;

const MAXIMUM_ARGUMENT_BYTES: usize = 64 * 1024;

/// The longest name `agent start --name` gives, in characters.
pub(crate) const MAXIMUM_AGENT_NAME: usize = 32;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum OutputFormat {
    Text,
    Json,
}

/// A `get`/filter target validated at parse time. `Id` carries the canonical
/// 32-lowercase-hex text; `Label` carries an exact case-sensitive label;
/// `Selector` carries an exact compact `<kind>:0x<hex>` identity, as lists print it.
/// The parser checks its resource kind before effects.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum Target {
    /// Bare ID in the four input/output commands; resolution refuses cross-kind collisions.
    TerminalOrPanelId(String),
    Id(String),
    Label(String),
    Selector(String),
}

impl Target {
    /// Expand an exact compact selector, preserving the original token for diagnostics.
    pub(crate) fn selector_identity(&self) -> Option<String> {
        let Self::Selector(token) = self else {
            return None;
        };
        let (_, payload) = token.split_once(':')?;
        let hex = payload.strip_prefix("0x")?;
        Some(format!("{hex:0>32}"))
    }

    pub(crate) fn text(&self) -> &str {
        match self {
            Self::Id(value)
            | Self::TerminalOrPanelId(value)
            | Self::Label(value)
            | Self::Selector(value) => value,
        }
    }
}

/// Parsed Agent targets keep Workbench Panel selectors out of OBAP DTOs.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum AgentTarget {
    /// One word: an Agent's name, a session ID, a Panel ID or a program.
    Auto {
        target: AgentSessionId,
    },
    /// Text that can only be an Agent's name, such as one with a space in it.
    Name {
        name: PanelCustomLabel,
    },
    Panel {
        target: Target,
    },
    Terminal {
        target: Target,
    },
    Projection {
        selector: AgentSelector,
    },
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum AgentSelector {
    Kind(String),
    Ordinal(usize),
}
impl AgentSelector {
    pub(crate) fn token(&self) -> String {
        match self {
            Self::Kind(kind) => format!("@agent:{kind}"),
            Self::Ordinal(n) => format!("@agent:{n}"),
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Resource {
    Project,
    Workspace,
    Tab,
    Panel,
    Terminal,
    Schema,
    /// An Area of a Workspace: an Area of Tabs by its Terminal Context, or the File Bar by its own
    /// identity; a Server allocates both from one counter.
    Area,
    /// A Panel's content: a terminal content by its main terminal's Presentation, or a file or page
    /// by its own identity.
    Content,
}

impl Resource {
    pub(crate) const fn as_str(self) -> &'static str {
        match self {
            Self::Project => "project",
            Self::Workspace => "workspace",
            Self::Tab => "tab",
            Self::Panel => "panel",
            Self::Terminal => "terminal",
            Self::Schema => "schema",
            Self::Area => "area",
            Self::Content => "content",
        }
    }

    /// The recognized `@<kind>:` selector prefix. `Schema` has none; any
    /// other token is not selector syntax and keeps its label reading.
    fn selector_token(token: &str) -> Option<Self> {
        Some(match token {
            "project" => Self::Project,
            "workspace" => Self::Workspace,
            "tab" => Self::Tab,
            "panel" => Self::Panel,
            "terminal" => Self::Terminal,
            "area" => Self::Area,
            "content" => Self::Content,
            _ => return None,
        })
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum CompletionShell {
    Bash,
    Zsh,
    Fish,
    PowerShell,
    Elvish,
}

mod help;
pub(crate) use help::{HelpPath, help_paths};

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum HelpTopic {
    Family(Family),
    Command(CommandPath),
}

pub(crate) mod grammar;
pub(crate) use grammar::{CommandPath, Family};

pub(crate) use grammar::values::AgentWaitCondition;

/// Explicit total wait intent; omission is resolved by the execution adapter.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum AgentWaitTimeout {
    Milliseconds(u32),
    Forever,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum PanelQueryTarget {
    Current,
    Panel(Target),
    Client(WorkbenchClientId),
}

/// How `tab close` and `workspace close` settle: wait for the close to
/// finish within the deadline, return once accepted, or only preview the
/// terminals that would end.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum CloseWait {
    Wait { timeout_ms: u32 },
    Detach,
    DryRun,
}

/// `terminal list` placement filter; the parser admits at most one.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum TerminalListFilter {
    Workspace(Target),
    Tab(Target),
    Panel(Target),
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum QueryCommand {
    Status,
    AgentList {
        client: Option<WorkbenchClientId>,
        include_ended: bool,
        limit: u64,
        cursor: Option<String>,
    },
    AgentGet(AgentTarget),
    AgentClientGet {
        target: AgentTarget,
        client: WorkbenchClientId,
    },
    /// `agent wait`: one held Client Connection polls the canonical session
    /// document until a requested condition matches, the fence refuses, or
    /// the shared absolute deadline lands.
    AgentWait {
        session: AgentTarget,
        client: Option<WorkbenchClientId>,
        /// None preserves the execution owner's existing default conditions.
        until: Option<Vec<AgentWaitCondition>>,
        /// A global revision fence, never a turn identity.
        after_revision: Option<AgentSafeInteger>,
        /// None preserves the execution owner's existing total timeout.
        timeout_ms: Option<AgentWaitTimeout>,
    },
    /// `agent wait` for several Agents: until each meets a condition at the same time, or one
    /// waits for an answer.
    AgentsWait {
        agents: Vec<AgentTarget>,
        until: Option<Vec<AgentWaitCondition>>,
        timeout_ms: Option<AgentWaitTimeout>,
    },
    ProjectList,
    ProjectGet(Target),
    WorkspaceList {
        project: Option<Target>,
        /// `--worktrees`: join each row's live Git worktree observation.
        worktrees: bool,
    },
    WorkspaceGet(Target),
    TabList {
        workspace: Option<Target>,
    },
    TabGet(Target),
    PanelList {
        tab: Option<Target>,
        workspace: Option<Target>,
    },
    PanelCurrent(PanelQueryTarget),
    PanelGet(Target),
    PanelProcessInfo(PanelQueryTarget),
    TerminalList {
        filter: Option<TerminalListFilter>,
    },
    TerminalGet(Target),
    #[cfg(test)]
    TerminalRead {
        target: Target,
        /// Retained scrollback row count instead of the visible frame.
        history: Option<u16>,
        /// Present joined logical lines instead of physical rows.
        unwrap: bool,
        /// `--lines <n>`: present only the last n emitted entries — logical
        /// lines when joined, physical rows otherwise.
        lines: Option<u16>,
    },
    TerminalOutput {
        target: OutputTarget,
        selection: OutputSelection,
        plain: bool,
        ansi: bool,
    },
    TerminalSourceWait {
        target: Target,
        matcher: WaitPattern,
        selection: OutputSelection,
        timeout_ms: Option<u32>,
        after: Option<OutputAfter>,
    },
    /// `worktree list --project <t> --directory <id>`: both selectors are
    /// mandatory; the directory is a strict nonzero 32-lowercase-hex Workbench
    /// directory ID, never a filesystem path or label.
    WorktreeList {
        directory: WorkbenchDirectoryId,
    },
    /// `launch-profile list`: the whole ephemeral catalog as one bounded
    /// typed read — no selector, no snapshot resolution.
    LaunchProfileList,
    /// `launch-profile get <selector>`: one catalog entry resolved
    /// Server-side by the same selector rule get/delete/use share.
    LaunchProfileGet(LaunchProfileSelector),
    ApiSnapshot,
    ApiSchema {
        schema_id: Option<String>,
    },
    ConfigCheck,
}

/// The `terminal wait-output` search input the grammar admits: the literal
/// `--match` text, or the `--regex` pattern already compiled inside the
/// declared size budgets — the compiled program exists before any session,
/// socket, or viewer effect runs.
#[derive(Clone, Debug)]
pub(crate) enum WaitPattern {
    /// `--match <text>`: a literal, case-sensitive substring.
    Literal(String),
    /// `--regex <pattern>`: a linear-time `regex` program compiled once at
    /// parse; equality compares the source pattern.
    Regex(regex::Regex),
}

impl PartialEq for WaitPattern {
    fn eq(&self, other: &Self) -> bool {
        match (self, other) {
            (Self::Literal(left), Self::Literal(right)) => left == right,
            (Self::Regex(left), Self::Regex(right)) => left.as_str() == right.as_str(),
            _ => false,
        }
    }
}

impl Eq for WaitPattern {}

/// Where a new Tab opens.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum TabContext {
    /// A Workspace the command line names, which a command resolves to one of its Areas of Tabs.
    Workspace(Target),
    /// One Area of Tabs, by its terminal context: what a command resolves. The parser never
    /// builds it.
    Area(orchbee_workbench_protocol::WorkbenchTerminalContextId),
}

/// The `terminal send` payload the grammar admits: literal UTF-8 text, an
/// ordered repeatable semantic key sequence, or a declared local source
/// materialized once into one bounded record. The parser stores the
/// validated choice so the executor never re-reads argv.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum TerminalSendInput {
    /// Literal UTF-8 bytes; `enter` folds one trailing CR into the same
    /// single input record, never a second request.
    Text { text: String, enter: bool },
    /// The ordered `--key` sequence — every element is a named semantic key
    /// or an explicit modifier combination, in argv order.
    Keys(Vec<orchbee_client_server_protocol::SendKeyStroke>),
    /// A declared regular file read once into one bounded record. `enter`
    /// folds one trailing CR; `paste` selects the Host-bracketed paste
    /// record instead of a literal write.
    File {
        path: String,
        enter: bool,
        paste: bool,
    },
    /// A declared noninteractive standard-input stream read once into one
    /// bounded record; `enter`/`paste` follow `File`.
    Stdin { enter: bool, paste: bool },
    /// Materialized-only variant: the literal bytes a declared
    /// `--file`/`--stdin` source produced, with `enter` folding one trailing
    /// CR into the same record. The parser never emits this.
    Bytes { bytes: Vec<u8>, enter: bool },
    /// Opaque command text from `terminal run`, or materialized content a declared
    /// `--paste --file`/`--stdin` source produced; `enter` is a separate
    /// trailing Enter record the executor appends, never folded into the
    /// paste content.
    Paste { content: Vec<u8>, enter: bool },
}

/// The level whose machine a `set-machine` command changes.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum MachineLevel {
    Workspace,
    Tab,
    /// A Panel's main terminal.
    Panel,
    Terminal,
}

/// One effectful command admitted by the grammar. Every field is a
/// wire-ready value already checked against protocol bounds, so the executor
/// never re-validates argv.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum MutationCommand {
    ProjectCreate {
        label: WorkbenchLabel,
        /// `--id`: the identity another Session's Project has, so both name the same Project.
        project_id: Option<WorkbenchProjectId>,
    },
    ProjectDissolve {
        target: Target,
    },
    WorkspaceSetProject {
        target: Target,
        project: Option<Target>,
    },
    ProjectRename {
        target: Target,
        label: WorkbenchLabel,
    },
    WorkspaceLaunch {
        project: Option<Target>,
        label: WorkbenchLabel,
        /// A generated label follows the first terminal's directory until a rename.
        automatic_label: bool,
        geometry: WorkbenchTerminalGeometry,
        launch: Option<LaunchSelection>,
        profile: Option<LaunchProfileSelector>,
        options: LaunchOptions,
    },
    WorkspaceRename {
        target: Target,
        label: WorkbenchLabel,
    },
    WorkspaceMove {
        target: Target,
        insert_index: orchbee_workbench_protocol::WorkbenchWorkspaceInsertIndex,
    },
    WorkspaceSetDirectory {
        target: Target,
        path: WorkbenchDirectoryPath,
    },
    /// `workspace close <target> --confirm`: close every terminal in the
    /// Workspace's Terminal Context, then remove the Workspace and Context.
    /// The Project, checkout, branch and directories survive the close.
    WorkspaceClose {
        target: Target,
        wait: CloseWait,
    },
    /// `workspace`, `tab`, `panel` or `terminal set-machine` where remote nodes run: the level
    /// `target` names places its terminals on the machine `to` names. A Panel's or a terminal's
    /// change starts its terminal again there.
    SetMachine {
        level: MachineLevel,
        target: Target,
        /// `--to` as typed: `local`, or a saved machine's ID or exact name.
        to: String,
        /// The machine `to` names, as the catalog names it before the command runs.
        machine: Option<orchbee_workbench_protocol::WorkbenchPlacement>,
    },
    TabCreate {
        automatic_label: bool,
        context: TabContext,
        label: WorkbenchLabel,
        geometry: WorkbenchTerminalGeometry,
        launch: Option<LaunchSelection>,
        /// `--profile <selector>`: a catalog launch resolved Server-side;
        /// the grammar admits it only when `--exec`/`--arg` are absent.
        profile: Option<LaunchProfileSelector>,
        options: LaunchOptions,
    },
    PanelRename {
        target: Target,
        label: orchbee_workbench_protocol::PanelLabelUpdate,
    },
    TabRename {
        target: Target,
        label: WorkbenchLabel,
    },
    TabMove {
        target: Target,
        direction: WorkbenchTabMoveDirection,
    },
    TabMoveIndex {
        target: Target,
        insert_index: WorkbenchTabInsertIndex,
    },
    TabClose {
        target: Target,
        wait: CloseWait,
    },
    PanelSplit {
        target: Target,
        direction: WorkbenchPanelSplitDirection,
        label: WorkbenchLabel,
        /// The visible name `--label` gives the new Panel, as `panel rename`
        /// would set it; absent when the label is the automatic default.
        custom_label: Option<orchbee_workbench_protocol::PanelCustomLabel>,
        geometry: WorkbenchTerminalGeometry,
        launch: Option<LaunchSelection>,
        /// `--profile <selector>`: a catalog launch resolved Server-side;
        /// the grammar admits it only when `--exec`/`--arg` are absent.
        profile: Option<LaunchProfileSelector>,
        options: LaunchOptions,
    },
    PanelClose {
        target: Target,
    },
    /// `terminal close <terminal> --confirm`: close one child terminal alone, as a child's Close
    /// does in a Client; a Panel's main terminal closes only with its Panel.
    TerminalClose {
        target: Target,
    },
    PanelMove {
        target: Target,
        destination: PanelMoveDestination,
    },
    /// `content move <content> …`: one Panel content to a new Panel of an existing Tab, a new Tab
    /// or a Tab of the floating window.
    ContentMove {
        target: Target,
        destination: ContentMoveDestination,
    },
    /// `content close <content> --confirm`: one Panel content, and with it its Panel.
    ContentClose {
        target: Target,
    },
    /// `launch-profile create --name <n> --exec <abs> [--arg <v>]...`: one
    /// new ephemeral catalog entry; the launch selection passes the same
    /// closed validation as the explicit `--exec`/`--arg` form.
    LaunchProfileCreate {
        name: LaunchProfileName,
        launch: LaunchSelection,
    },
    /// `launch-profile delete <selector>`: removes the entry the Server
    /// resolves under the shared selector rule.
    LaunchProfileDelete {
        selector: LaunchProfileSelector,
    },
    /// `agent send`: one message that names its sender.
    AgentSend {
        target: AgentTarget,
        text: TextSource,
    },
    AgentPrompt {
        target: AgentTarget,
        text: String,
        wait: Option<AgentPromptWait>,
    },
    AgentSendKeys {
        target: AgentTarget,
        keys: Vec<orchbee_client_server_protocol::SendKeyStroke>,
    },
    TerminalSend {
        target: Target,
        input: TerminalSendInput,
    },
    /// `terminal run --wait` or `--capture`: one submission, then bounded observation.
    TerminalRunWait {
        target: Target,
        command: TextSource,
        timeout_ms: u32,
        /// `Some` captures the command's own output and status in this shell syntax.
        capture: Option<CaptureShell>,
    },
}

/// Panel placement uses one existing-Tab form or a new Tab in the source TerminalContext.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum PanelMoveDestination {
    Tab {
        tab: Target,
        panel: Option<Target>,
        direction: WorkbenchPanelSplitDirection,
    },
    NewTab {
        label: WorkbenchLabel,
    },
}

/// Where `content move` puts a content: a new Panel beside a Panel of an existing Tab, or beside
/// the whole Tab; a new Tab; or a Tab of its Workspace's floating window.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum ContentMoveDestination {
    Tab {
        tab: Target,
        panel: Option<Target>,
        direction: WorkbenchPanelSplitDirection,
    },
    NewTab(ContentTabArea),
    Float,
}

/// The Area of Tabs a content's new Tab opens in.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum ContentTabArea {
    /// The Area of Tabs the content sits in.
    Own,
    /// An Area of Tabs the command line names.
    Area(Target),
    /// The first Area of Tabs of a Workspace the command line names.
    Workspace(Target),
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct AgentPromptWait {
    pub(crate) client: Option<WorkbenchClientId>,
    pub(crate) until: Option<Vec<AgentWaitCondition>>,
    pub(crate) timeout_ms: Option<AgentWaitTimeout>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct AgentStartCommand {
    /// The `<program>` positional as a canonical startable provider id, which it names itself or
    /// by the command that starts it.
    pub(crate) provider: String,
    pub(crate) place: AgentStartPlace,
    /// `--name`: the title of the Agent's terminal, by which the Agent commands address it.
    pub(crate) name: Option<PanelCustomLabel>,
    /// `--machine`: where the new Tab, split or child terminal runs; absent, where its Workspace,
    /// its Tab or the reference Panel does.
    pub(crate) machine: Option<String>,
    /// `--task` or `--task-file`: the first message, given to the Agent once it is ready.
    pub(crate) task: Option<TextSource>,
    /// `--panel`: the reference Panel; absent, the caller's own Panel.
    pub(crate) panel: Option<Target>,
    /// `--cwd`: resolved for `--new-tab`, `--split` and `--child` before creation; absent when
    /// omitted.
    pub(crate) directory: CreationDirectory,
    /// Explicit `--cwd <abs>` path; `None` for directory policies and omitted `--cwd`.
    pub(crate) cwd: Option<WorkbenchDirectoryPath>,
    /// The `--cwd` path from a home folder or the command's own, as written, with `directory`
    /// `Home` or `Current`.
    pub(crate) folder: Option<String>,
    /// `--focus`: switch an existing ready TUI Client to the newly created Tab or Panel, or show
    /// the new child terminal in it.
    pub(crate) focus: bool,
    /// `--client`: the TUI Client that `--focus` switches. It is refused without `--focus`.
    pub(crate) client: Option<WorkbenchClientId>,
    pub(crate) args: Vec<String>,
    pub(crate) timeout_ms: u32,
    /// `--wait-ready`, which a task implies: after the start, wait under the same deadline until
    /// the Agent is idle.
    pub(crate) wait_ready: bool,
}

/// Where `agent start` runs the Agent, relative to its reference Panel.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum AgentStartPlace {
    /// `--new-tab`, the default: a new Tab in the reference Panel's Workspace.
    NewTab,
    /// `--here`: typed at the reference Panel's own prompt.
    Here,
    /// `--split right`: a new Panel to the right of the reference Panel.
    SplitRight,
    /// `--split down`: a new Panel below the reference Panel.
    SplitDown,
    /// `--child`: a new child terminal of the reference Panel.
    Child,
}

impl AgentStartPlace {
    pub(crate) const fn as_str(self) -> &'static str {
        match self {
            Self::NewTab => "new-tab",
            Self::Here => "here",
            Self::SplitRight => "split-right",
            Self::SplitDown => "split-down",
            Self::Child => "child",
        }
    }
}

/// Parsed stop/status intent; destructive confirmation and flag conflicts are checked before use.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum ManifestCommand {
    Current,
    Update,
    Reload,
    Status { operation_id: WorkbenchRequestId },
}
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum ServerStopCommand {
    Stop {
        id: Option<orchbee_local_client_protocol::StopId>,
        /// Whether `--confirm` was given. A release Windows build parses a stop without it and
        /// refuses it at destructive admission instead.
        confirm: bool,
        retry: bool,
        detach: bool,
        timeout_ms: u32,
    },
    Status {
        id: orchbee_local_client_protocol::StopId,
    },
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum RuntimeStatusScope {
    Server,
    Client,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum Request {
    /// `operation status|resume`: looked up by the request ID alone.
    Operation {
        operation_id: WorkbenchRequestId,
        resume: Option<operation::Resume>,
        format: OutputFormat,
    },
    PaneGraphics {
        command: pane_graphics::Command,
        format: OutputFormat,
    },
    Events {
        command: events::Command,
        format: OutputFormat,
    },
    ConfiguredCommand {
        command: configured_commands::Command,
        format: OutputFormat,
    },
    TerminalClear {
        target: Target,
        format: OutputFormat,
    },
    MachineHub,
    MachineHubState,
    MachineHubHold,
    MachineLink,
    /// The desktop window's saved machines, for its Main over pipes.
    DesktopMachines,
    /// This computer's Sessions for the desktop window's Session switcher, over pipes.
    DesktopSessions,
    /// The Session's page host for the desktop window's Main, over pipes.
    DesktopPages,
    /// A development build's hidden check of one intent on the Agent in a terminal.
    AgentInterface {
        target: String,
        intent: String,
    },
    Machine {
        command: MachineCommand,
        format: OutputFormat,
    },
    /// The terminals other computers' Sessions run on this computer.
    Lent {
        command: LentCommand,
        format: OutputFormat,
    },
    /// The web pages Agents open and the Session's browser profiles.
    Browser {
        command: BrowserCommand,
        format: OutputFormat,
    },
    /// The services that listen on a port in the Session's terminals.
    Port {
        command: PortCommand,
        format: OutputFormat,
    },
    /// What runs in the Session's terminals.
    Process {
        command: ProcessCommand,
        format: OutputFormat,
    },
    PanelAgent {
        command: PanelAgentCommand,
        format: OutputFormat,
    },
    PanelMetadata {
        command: PanelMetadataCommand,
        format: OutputFormat,
    },
    WorkspaceMetadata {
        command: WorkspaceMetadataCommand,
        format: OutputFormat,
    },
    LayoutApply {
        command: LayoutApplyCommand,
        format: OutputFormat,
    },
    LayoutExport {
        command: LayoutExportCommand,
        format: OutputFormat,
    },
    WorkspaceLayout {
        command: WorkspaceLayoutCommand,
        format: OutputFormat,
    },
    NamedSession {
        command: NamedSessionCommand,
        format: OutputFormat,
    },
    TerminalAttach {
        command: TerminalAttachCommand,
    },
    TerminalObserve {
        command: TerminalObserveCommand,
    },
    TerminalControl {
        command: TerminalControlCommand,
    },
    PanelRelocation {
        command: PanelRelocationCommand,
        format: OutputFormat,
    },
    WorkspaceCreation {
        command: ParsedWorkspaceCreationCommand,
        format: OutputFormat,
    },
    RuntimeStatus {
        scope: RuntimeStatusScope,
        format: OutputFormat,
    },
    PanelTerminalCreation {
        command: panel_terminal_creation::PanelTerminalCreationCommand<program::ParsedLaunch>,
        format: OutputFormat,
    },
    Creation {
        command: CreationCommand<program::ParsedLaunch>,
        format: OutputFormat,
    },
    SchemaExport {
        schema_id: Option<String>,
        path: String,
        format: OutputFormat,
    },
    /// `diagnostics create`: one diagnostic bundle written to `path`.
    DiagnosticsCreate {
        path: String,
        format: OutputFormat,
    },
    Client {
        command: ClientCommand,
        format: OutputFormat,
    },
    WorkspaceGroupClose {
        command: WorkspaceGroupCloseCommand,
        format: OutputFormat,
    },
    WorktreeQuery {
        command: ParsedWorktreeQueryCommand,
        format: OutputFormat,
    },
    RepositoryList {
        command: ParsedRepositoryListCommand,
        format: OutputFormat,
    },
    Worktree {
        command: ParsedWorktreeCommand,
        format: OutputFormat,
    },
    ServerStop {
        command: ServerStopCommand,
        format: OutputFormat,
    },
    /// `mouse` is the `--mouse off|on` selection: whether host pointer
    /// reporting is armed for the session. Only the explicit `tui` path
    /// admits the option; a bare `orchbee` always runs with it on.
    Tui {
        mouse: bool,
    },
    Version,
    /// A page of the embedded, locale-selected Agent guide; no runtime capabilities.
    Skill(GuidePage),
    /// An invocation that reaches a command surface this release withholds; it is refused before
    /// any grammar or runtime work.
    Withheld(grammar::Withheld),
    /// The canonical user configuration template; no runtime discovery.
    DefaultConfig,
    RootHelp,
    Help(HelpTopic),
    Completion(CompletionShell),
    ClientQuery {
        command: QueryCommand,
        client: WorkbenchClientId,
        format: OutputFormat,
    },
    Query {
        command: QueryCommand,
        format: OutputFormat,
    },
    /// `workspace`, `tab`, `panel` or `terminal list` where remote nodes run, keeping the nodes
    /// on the machine the `--machine` prefix names, connected or not; with `client`, as that
    /// Client sees them.
    NarrowedList {
        command: QueryCommand,
        client: Option<WorkbenchClientId>,
        format: OutputFormat,
        machine: String,
    },
    Mutation {
        command: MutationCommand,
        format: OutputFormat,
    },
    /// `server start`: the headless connect-or-activate command — neither a
    /// Workbench query nor a mutation; it runs the shared activation core.
    ServerStart {
        format: OutputFormat,
    },
    /// `server restart`: hands this Session to a new Server and Worker of this build.
    ServerRestart {
        format: OutputFormat,
    },
    /// `server connect`: relays one admitted Client connection over standard input and output.
    ServerConnect,
    Plugin {
        command: plugins::PluginCommand,
        format: OutputFormat,
    },
    ChannelShow {
        format: OutputFormat,
    },
    Update {
        channel: Option<orchbee_local_runtime::UpdateChannel>,
        format: OutputFormat,
    },
    /// `install`: publishes and activates the signed release directory this Client sits in; with a
    /// version, activates that version, which an automatic run staged in the store.
    Install {
        version: Option<String>,
        no_path: bool,
        allow_downgrade: bool,
        format: OutputFormat,
    },
    /// The completion helper a published copy runs to make itself the active version; hidden from
    /// help, completion and the Agent guide.
    CompleteInstall {
        no_path: bool,
        allow_downgrade: bool,
    },
    /// The automatic helper the Session Server runs on its schedule: `update` without the PATH
    /// step, printing only its JSON document; hidden from help, completion and the Agent guide.
    AutomaticUpdate,
    /// The automatic helper while `update.automatic` is off: reads the feed as `AutomaticUpdate`
    /// does, downloads and writes nothing, and prints the newer version in the same document.
    AutomaticCheck,
    /// The restart helper a Session's Server runs to restart that Session, which the selected
    /// Session names: `server restart` from the Server's place, without its relay, printing only
    /// its JSON document. `automatic` marks the Server's own move after an activation, which
    /// refuses rather than leave a Terminal Host the active version requires replacing; hidden from
    /// help, completion and the Agent guide.
    RestartSession {
        automatic: bool,
    },
    /// The Client-failure helper a launcher runs through the previous version after a Client of
    /// `version` failed: records that failure and prints nothing; hidden from help, completion and
    /// the Agent guide.
    RecordClientFailure {
        version: String,
    },
    /// The window installer helper Setup and install.sh run through the Client bundled in a window
    /// directory: installs that window version into the store and prints only its JSON document;
    /// hidden from help, completion and the Agent guide.
    InstallerWindow,
    /// The window-store cleanup helper Desktop Main runs through its bundled Client after startup:
    /// arranges the window store and prints nothing; hidden from help, completion and the Agent
    /// guide.
    TendWindowStore,
    /// The opening helper Desktop Main runs through its bundled Client before its first window:
    /// installs the ready version where an opening may, and prints only its JSON document; hidden
    /// from help, completion and the Agent guide.
    InstallOnOpening,
    /// The window-folder helper Desktop Main runs through its bundled Client before its window
    /// opens: creates the data root and Desktop's folder under the rule every Orchbee folder
    /// follows, printing nothing, or a JSON failure document that names a refusal; hidden from
    /// help, completion and the Agent guide.
    CreateWindowFolder,
    /// The star-hint helper Desktop Main runs through its bundled Client: counts today as a day of
    /// use and prints whether the one-time hint about a star is due, or with `claim` whether the
    /// window won it, as `true` or `false`; hidden from help, completion and the Agent guide.
    StarHint {
        claim: bool,
    },
    /// `uninstall`: removes the installed release, its PATH entry, installer entries and Agent
    /// integrations; data stays unless `delete_data`.
    Uninstall {
        delete_data: bool,
        confirm: bool,
        format: OutputFormat,
    },
    /// The uninstall a platform uninstaller runs after its own confirmation; hidden from help,
    /// completion and the Agent guide.
    InstallerUninstall {
        delete_data: bool,
    },
    /// Read or reload the running Session's configuration; never activates a Session.
    WindowTitle {
        title: Option<orchbee_workbench_protocol::WindowTitle>,
        format: OutputFormat,
    },
    Notification {
        message: orchbee_workbench_protocol::Notification,
        format: OutputFormat,
    },
    RuntimeConfiguration {
        action: orchbee_workbench_protocol::ConfigurationAction,
        format: OutputFormat,
    },
    AgentManifests {
        command: ManifestCommand,
        format: OutputFormat,
    },
    /// `doctor`: six local checks of whether Orchbee works here; never connects as a Client.
    Doctor {
        format: OutputFormat,
    },
    AgentStart {
        command: AgentStartCommand,
        format: OutputFormat,
    },
}

/// Invocation-wide selection is separate from business targets such as Agent sessions.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct SelectedRequest {
    pub(crate) request: Request,
    pub(crate) availability: grammar::Availability,
    pub(crate) format: Option<OutputFormat>,
    pub(crate) session: Option<orchbee_local_runtime::SessionName>,
}

#[derive(Default)]
struct Options {
    /// How many positional tokens preceded a bare `--`; `None` when the argv has none.
    separator: Option<usize>,
    seen: Vec<&'static str>,
    values: Vec<(&'static str, String)>,
    dry_run: bool,
    events: events::Options,
    selection_anchor: Option<String>,
    content_revision: Option<String>,
    spec: Option<String>,
    color: Option<String>,
    plugin_enabled: bool,
    plugin_disabled: bool,
    plugin_id: Option<String>,
    plugin_context: Option<String>,
    plugin_entrypoint: Option<String>,
    /// `plugin panel open --placement` and `browser open --placement`.
    placement: Option<String>,
    plugin_width: Option<String>,
    plugin_height: Option<String>,
    plugin_yes: bool,
    no_path: bool,
    allow_downgrade: bool,
    delete_data: bool,
    plugin_ref: Option<String>,
    notification_body: Option<String>,
    notification_position: Option<String>,
    notification_sound: Option<String>,
    child: bool,
    report_presentation: Option<String>,
    panel_agent: panel_agent::Options,
    metadata: workspace_metadata::Options,
    panel_metadata: panel_metadata::Options,
    session: Option<String>,
    output: Option<String>,
    client: Option<String>,
    focus: bool,
    no_focus: bool,
    maximize_on: bool,
    maximize_off: bool,
    maximize_toggle: bool,
    branch: Option<String>,
    base: Option<String>,
    /// Every `--repository` occurrence of `worktree create` in argv order.
    repositories: Vec<String>,
    /// `worktree create --into-workspace <w>`: the Workspace whose worktrees the repositories join.
    into_workspace: Option<String>,
    force: bool,
    delete_branch: bool,
    takeover: bool,
    trust_repository: bool,
    request_id: Option<String>,
    detach: bool,
    retry: bool,
    format: Option<OutputFormat>,
    project: Option<String>,
    directory: Option<String>,
    workspace: Option<String>,
    tab: Option<String>,

    label: Option<String>,
    id: Option<String>,
    /// `workspace set-machine --to <machine>`.
    to: Option<String>,
    /// `session create --copy <session>`.
    copy: Option<String>,
    direction: Option<String>,
    order: Option<String>,
    terminal: Option<String>,
    others: bool,
    sort: Option<String>,
    end_terminal: bool,
    insert_index: Option<String>,
    amount: Option<String>,
    ratio: Option<String>,
    cols: Option<String>,
    rows: Option<String>,
    cell_width: Option<String>,
    cell_height: Option<String>,
    confirm: bool,
    panel: Option<String>,
    current: bool,
    target_panel: Option<String>,
    swap_target: Option<String>,
    /// `panel move --into-tab <t>`: the existing-Tab placement target.
    into_tab: Option<String>,
    /// `panel move --new-tab`, `content move --new-tab` and `agent start --new-tab`: the new-Tab
    /// destination flag.
    new_tab: bool,
    /// `content move --new-tab --area <area>`: the Area of Tabs the new Tab opens in.
    area: Option<String>,
    /// `content move --float`: the Workspace's floating window as the destination.
    float: bool,
    /// `browser open --temporary` and `browser set-profile --temporary`: a new blank Temporary
    /// profile instead of a named one.
    temporary: bool,
    /// `browser send` and `browser navigate`: the input or destination and their operands.
    page: browser::PageOptions,
    /// `agent start --here`: type at the reference Panel's own prompt.
    here: bool,
    /// `agent start --wait-ready`: return once the Agent is idle.
    wait_ready: bool,
    /// `agent start --task <text>` and `--task-file <path>`: the first message.
    task: Option<String>,
    task_file: Option<String>,
    /// `agent start --split <direction>`.
    split: Option<String>,
    new_workspace: bool,
    tab_label: Option<String>,
    /// `terminal read --lines <n>`: presentation tail over emitted entries.
    lines: Option<String>,
    output_source: Option<String>,
    plain: bool,
    ansi: bool,
    path: Option<String>,
    match_text: Option<String>,
    /// `terminal wait-output --regex <pattern>`: the XOR alternative to the
    /// literal `--match` value; compiled once before any runtime effect.
    regex: Option<String>,
    timeout: Option<String>,
    text: Option<String>,
    enter: bool,
    /// Every `--key` occurrence in argv order: the repeatable value option
    /// builds the ordered stroke record sequence.
    keys: Vec<String>,
    file: Option<String>,
    stdin: bool,
    /// `--paste`: the declared `--file`/`--stdin` source rides the
    /// Host-selected bracketed-paste record instead of a literal write.
    paste: bool,
    mouse: Option<bool>,
    exec: Option<String>,
    /// `--close-on-exit`: the `--exec` program's Panel closes after it exits with code 0.
    close_on_exit: bool,
    cwd: Option<String>,
    environment: Vec<String>,
    args: Vec<String>,
    include_ended: bool,
    worktrees: bool,
    limit: Option<String>,
    cursor: Option<String>,
    /// `agent wait --until <condition>`: the repeatable condition value —
    /// every occurrence appends one raw argv value in order, validated and
    /// deduplicated when the command binds it.
    until: Vec<String>,
    /// `agent wait --after-revision <n>`: the revision-fence value option.
    after_revision: Option<String>,
    output_after: Option<String>,
    name: Option<String>,
    clear: bool,
    prompt_wait: bool,
    /// `terminal run --capture`: wrap the command in output markers.
    capture: bool,
    /// `terminal run --shell <syntax>`: the marker syntax `--capture` writes.
    capture_shell: Option<String>,
    forever: bool,
    profile: Option<String>,
    /// `operation resume --generation <n>`: the explicit attempt
    /// fence; a stale value is a settled `stale` answer, never an effect.
    generation: Option<String>,
}

fn query(command: QueryCommand, options: &Options) -> Request {
    Request::Query {
        command,
        format: options.format.unwrap_or(OutputFormat::Text),
    }
}

fn mutation(command: MutationCommand, options: &Options) -> Request {
    Request::Mutation {
        command,
        format: options.format.unwrap_or(OutputFormat::Text),
    }
}

/// The wire's per-record text bound: literal bytes plus the optional
/// folded CR must fit one `text` record.
pub(crate) const MAXIMUM_SEND_TEXT_BYTES: usize = 4096;

/// The wire's per-record bound for one literal `bytes` record — the
/// materialized `--file`/`--stdin` payload plus its folded `--enter` CR.
pub(crate) const MAXIMUM_SEND_BYTES_BYTES: usize = 1024 * 1024;

/// The wire's per-record bound for one `paste` record's content under
/// `--paste`; the Host's own bracket markers are additional.
pub(crate) const MAXIMUM_SEND_PASTE_BYTES: usize = 256 * 1024;

/// The wire's sequence bound: an ordered `--key` run submits at most 64
/// records in one request.
pub(crate) const MAXIMUM_SEND_RECORDS: usize = 64;

/// The most Agents one `agent wait` takes.
pub(crate) const MAXIMUM_WAIT_AGENTS: usize = 64;

#[cfg(test)]
mod grammar_consistency_tests;
#[cfg(test)]
mod tests;

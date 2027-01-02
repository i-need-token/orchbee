//! Structured usage failures: the failure vocabulary, the stdout envelope a failure may answer on,
//! and the constructors every parser shares. A usage reason is stderr-only classification; the
//! machine contract is the failure kind plus its envelope.

use super::{OutputFormat, Resource};
use orchbee_workbench_client::application::machine_address::AddressError;

/// How a parse failure is allowed to answer on stdout.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum FailureEnvelope {
    /// argv envelope or format-selection failure: stdout stays empty.
    Silent,
    /// A unique valid `--format json` selection preceded this failure.
    Json,
    /// No valid json selection: stdout stays empty.
    Text,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum ParseFailureKind {
    InvalidUsage,
    InvalidIdentifier { resource: Resource, target: String },
}

/// The invocation context a usage diagnostic is anchored to. `Path` carries a
/// real help path ("project list"), so its hint points at `orchbee <path>
/// --help`; `Literal` carries display text with no such spelling
/// ("orchbee --version"), so its hint falls back to the root, or to the Agent guide for
/// "orchbee --skill".
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum UsageContext {
    Root,
    Path(&'static str),
    Literal(&'static str),
}

/// The bounded vocabulary of value shapes an `invalid-usage` diagnostic may
/// expect; rendered per locale, never serialized.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum ExpectedValue {
    DeclaredValue,
    GraphicsSpecification,
    EventsSpecification,
    TerminalSelectionPoint,
    TerminalSelectionSpan,
    TerminalContentRevision,
    TerminalContentGeneration,
    MachineSelector,
    MachineLabel,
    MachineColor,
    /// A `lent close` operand: the 64 lowercase hexadecimal digits `lent list` prints.
    LentNodeId,
    /// The operand of `port get` and the commands that act on a port: 1 to 65535.
    PortNumber,
    ProcessId,
    OtherMachine,
    /// The `install` operand: a release version such as `1.261229.1337`.
    ReleaseVersion,
    /// The operand of `--skill`: a topic of the Agent guide.
    GuideTopic,
    PluginId,
    PluginActionId,
    ConfiguredCommandId,
    PluginContext,
    PluginLogLimit,
    PluginPanePlacement,
    PluginPopupSize,
    PluginPaneDirection,
    PluginGithubSource,
    PluginGitReference,
    WindowTitle,
    NotificationTitle,
    NotificationPosition,
    NotificationSound,
    PresentationId,
    ReportAgent,
    ReportState,
    ReportSize,
    ReportSource,
    MetadataAgent,
    MetadataStateLabel,
    MetadataPresentation,
    MetadataSource,
    MetadataToken,
    MetadataPatchSize,
    MetadataSequence,
    MetadataTtl,
    SessionName,
    SessionLabel,
    PanelLabel,
    OutputFilePath,
    ClientId,
    WorktreeReference,
    /// One `--repository` of `worktree create`: a name or a folder, and the base after a `:`.
    WorktreeRepository,
    /// How many `--repository` options one `worktree create` takes.
    WorktreeRepositories,
    /// The `--match` of `repository list`: a part of a branch's name.
    BranchText,
    /// A request or operation ID operand: nonzero 32-character lowercase hexadecimal.
    OperationId,
    Format,
    Label,
    Dimension,
    TabDirection,
    TabInsertIndex,
    WorkspaceInsertIndex,
    PanelDirection,
    LayoutDirection,
    FiniteNumber,
    SplitPath,
    Shell,
    DirectoryPath,
    WorktreePath,
    /// The `--cwd` of a new terminal on another machine than the command's: an absolute path on
    /// that machine or a `~` path under its home.
    MachineDirectoryPath,
    /// The `--directory` worktree-list selector: a nonzero 32-character
    /// lowercase hexadecimal Workbench directory ID.
    DirectoryId,
    /// The `project create --id` value: a complete Project ID in the random form, first digit
    /// 8 to f.
    ProjectId,
    MatchText,
    /// The `terminal wait-output --regex` operand: a nonempty UTF-8 pattern
    /// of at most 1024 bytes that compiles inside the declared budgets.
    RegexPattern,
    OutputSource,
    OutputLines,
    WaitTimeout,
    /// The `--timeout` of a wait on an Agent or a terminal observation: 1 to 86400000 ms.
    AgentWaitTimeout,
    AgentStartTimeout,
    AgentStartProvider,
    /// `agent start --name`: a name every shell passes on as one word.
    AgentStartName,
    AgentStartArgument,
    ServerStopRequestId,
    SendText,
    SendKey,
    /// The `--cwd` of a new terminal: a folder, or a word that names one.
    StartDirectory,
    /// The repeatable `--key` sequence bound: at most 64 values per request.
    SendKeySequence,
    PromptText,
    CommandText,
    /// `terminal run --shell`: one marker syntax `--capture` can write.
    CaptureShell,
    /// A `terminal run --capture --shell cmd` command: cmd runs each line on its own.
    CmdCommandLine,
    MouseMode,
    Executable,
    ExecutableName,
    ExecutableOnPath,
    LaunchArguments,
    LaunchEnvironment,
    /// A positional Agent target: session ID or name, Panel ID or selector.
    AgentTarget,
    AgentName,
    AgentListLimit,
    AgentCursor,
    OutputCursor,
    /// The `agent wait --until` operand: one of the fourteen
    /// condition names.
    AgentWaitUntil,
    /// The `agent wait --after-revision` operand: a nonnegative
    /// safe-integer global runtime revision.
    AgentAfterRevision,
    /// The `launch-profile create --name` value: a required non-unique
    /// catalog name, 1..=512 UTF-8 bytes.
    ProfileName,
    /// A `launch-profile` selector or `--profile` value: id-first exact
    /// then name cardinality, 1..=512 UTF-8 bytes.
    ProfileSelector,
    /// The `operation resume --generation` operand: the caller's
    /// last-observed nonzero attempt generation, canonical decimal text.
    CloseGeneration,
    /// The `--timeout` of a page operation: 1 to 600000 ms.
    PageTimeout,
    /// An element reference a page snapshot lists, such as `e5`.
    PageElement,
    /// A key as browsers name it, such as `Enter` or `Control+a`.
    PageKey,
    /// Text typed, filled or waited for in a page: at most 8 KiB without control characters
    /// other than tab and line breaks.
    PageInputText,
    /// `browser wait --until`: `load`, `text:<text>` or `url:<pattern>`.
    PageWaitCondition,
    /// The `--value` options of one `browser send --select`: at most 64, 8 KiB together.
    PageSelectValues,
}

/// Why an `invalid-usage` failure was reached. Carried for the localized
/// human stderr diagnostic only — never serialized into the machine envelope
/// and never a second parse.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum UsageReason {
    /// Reserved fallback for a real failure without a more precise
    /// classification; every current exit names its concrete reason.
    #[expect(
        dead_code,
        reason = "fallback kept for exits that cannot honestly name a cause"
    )]
    Invalid,
    /// Non-Unicode argv or argv over the total byte bound; nothing echoes.
    ArgumentEnvelope,
    /// `server connect` on a terminal: its protocol bytes need a program at both ends.
    RelayRequiresPipes,
    UnknownCommand {
        context: UsageContext,
        word: String,
    },
    UnknownOption {
        context: UsageContext,
        option: String,
    },
    UnexpectedOption {
        context: UsageContext,
        option: &'static str,
    },
    DuplicateOption {
        context: UsageContext,
        option: &'static str,
    },
    ConflictingOptions {
        context: UsageContext,
        first: &'static str,
        second: &'static str,
    },
    /// `option` of a command that takes several Agents tells about one of them alone.
    OneAgentOnly {
        context: UsageContext,
        option: &'static str,
    },
    MissingValue {
        context: UsageContext,
        option: &'static str,
    },
    /// `requirement` is the display-ready required form: `'--label'` or
    /// `<tab>` — flag spellings and operand placeholders are locale-neutral.
    MissingRequired {
        context: UsageContext,
        requirement: &'static str,
    },
    /// Missing or invalid Windows caller identity, before runtime discovery.
    CallerContextUnavailable,
    UnexpectedArgument {
        context: UsageContext,
        value: String,
    },
    MissingCommand {
        context: UsageContext,
    },
    UnknownHelpTopic {
        path: String,
    },
    MisplacedFlag {
        context: UsageContext,
        flag: &'static str,
    },
    InvalidValue {
        context: UsageContext,
        option: &'static str,
        value: String,
        expected: ExpectedValue,
    },
    InvalidGeometry {
        context: UsageContext,
        cols: u16,
        rows: u16,
        cell_width: u16,
        cell_height: u16,
    },
    /// A declared `--file`/`--stdin` source failed local validation before
    /// any runtime effect; `cause` names the closed local cause set and
    /// `machine add`'s operand names no machine; the operand itself, which can hold a password,
    /// is never echoed.
    MachineAddress {
        context: UsageContext,
        wrong: AddressError,
    },
    /// `value` echoes only the `--file` operand — never payload bytes.
    SendSource {
        option: &'static str,
        value: Option<String>,
        cause: SendSourceCause,
    },
}

/// The closed causes a declared `terminal send` source can fail with before
/// any byte reaches the wire; rendered per locale, never serialized.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[cfg_attr(
    not(any(windows, target_os = "linux", target_os = "macos")),
    expect(
        dead_code,
        reason = "only the macOS, Linux and Windows source adapters read a declared source"
    )
)]
pub(crate) enum SendSourceCause {
    /// `--file` did not resolve to a regular file: a directory, FIFO,
    /// device, or a nonregular replacement opened at that path.
    NotRegularFile,
    /// `--stdin` was a terminal; declared sources never read interactive
    /// input.
    InteractiveTerminal,
    /// `--stdin` was a descriptor kind the source cannot read, such as a
    /// socket.
    UnsupportedStream,
    /// The source produced no bytes.
    Empty,
    /// The source exceeded the declared form's byte bound — the literal
    /// byte record bound including the folded `--enter` CR, or the paste
    /// content bound under `--paste`.
    Oversize { limit: usize },
    /// The source could not be opened or read.
    Unreadable,
}

#[derive(Clone, Debug, Eq)]
pub(crate) struct ParseFailure {
    pub(crate) kind: ParseFailureKind,
    pub(crate) envelope: FailureEnvelope,
    /// The stderr-only usage classification for `InvalidUsage` failures;
    /// `None` for other kinds and equality ignores it — the machine contract
    /// is `kind` plus `envelope`.
    pub(crate) usage: Option<UsageReason>,
}

impl PartialEq for ParseFailure {
    fn eq(&self, other: &Self) -> bool {
        self.kind == other.kind && self.envelope == other.envelope
    }
}

/// An `invalid-usage` failure carrying the concrete reason the original exit
/// reached; the reason rides the same envelope untouched.
pub(crate) fn usage_with(reason: UsageReason, envelope: FailureEnvelope) -> ParseFailure {
    ParseFailure {
        kind: ParseFailureKind::InvalidUsage,
        envelope,
        usage: Some(reason),
    }
}

pub(super) fn identifier(
    resource: Resource,
    target: String,
    envelope: FailureEnvelope,
) -> ParseFailure {
    ParseFailure {
        kind: ParseFailureKind::InvalidIdentifier { resource, target },
        envelope,
        usage: None,
    }
}

pub(crate) fn selection_envelope(format: Option<OutputFormat>) -> FailureEnvelope {
    match format {
        Some(OutputFormat::Json) => FailureEnvelope::Json,
        Some(OutputFormat::Text) | None => FailureEnvelope::Text,
    }
}

pub(super) fn missing_required(
    context: UsageContext,
    requirement: &'static str,
    envelope: FailureEnvelope,
) -> ParseFailure {
    usage_with(
        UsageReason::MissingRequired {
            context,
            requirement,
        },
        envelope,
    )
}

pub(super) fn missing_command(context: UsageContext, envelope: FailureEnvelope) -> ParseFailure {
    usage_with(UsageReason::MissingCommand { context }, envelope)
}

pub(super) fn unknown_command(
    context: UsageContext,
    word: &str,
    envelope: FailureEnvelope,
) -> ParseFailure {
    usage_with(
        UsageReason::UnknownCommand {
            context,
            word: word.to_owned(),
        },
        envelope,
    )
}

pub(super) fn unexpected_argument(
    context: UsageContext,
    value: &str,
    envelope: FailureEnvelope,
) -> ParseFailure {
    usage_with(
        UsageReason::UnexpectedArgument {
            context,
            value: value.to_owned(),
        },
        envelope,
    )
}

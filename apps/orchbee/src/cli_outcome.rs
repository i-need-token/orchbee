//! Typed CLI outcomes shared by command owners and localized text.
//!
//! The failure model fixes each kind's stable token, exit code, and JSON envelope. The result
//! values below are the typed facts that text presentation renders. Nothing here performs effects
//! or formats prose, so `cli_text` depends on these values instead of on the commands that
//! produce them.

// module-layer: values
// Moving an outcome between owners never changes its token, exit code, or document shape.

use orchbee_agent_observation_protocol::AgentSafeInteger;
use orchbee_workbench_protocol::PanelAgentState;
use serde_json::{Map, Value, json};

use crate::invocation::grammar::schemas::{FAILURE_ID, LAUNCH_PROFILE_FAILURE_ID};

/// The most bytes one command writes to one stream; a document past it is refused before a byte
/// is written. A caller that runs a command reads up to the same bound.
pub(crate) const OUTPUT_LIMIT: usize = 8 * 1024 * 1024;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum FailureKind {
    Ambiguous,
    Cancelled,
    CheckFailed,
    Denied,
    Incompatible,
    InternalFailure,
    InvalidIdentifier,
    InvalidUsage,
    NotFound,
    OutcomeUnknown,
    OutputTooLarge,
    ProtocolInvalid,
    Rejected,
    ServiceUnavailable,
    ConnectionCapacity,
    Timeout,
    TransportLoss,
}

impl FailureKind {
    pub(crate) const fn as_str(self) -> &'static str {
        match self {
            Self::Ambiguous => "ambiguous",
            Self::Cancelled => "cancelled",
            Self::CheckFailed => "check-failed",
            Self::Denied => "denied",
            Self::Incompatible => "incompatible",
            Self::InternalFailure => "internal-failure",
            Self::InvalidIdentifier => "invalid-identifier",
            Self::InvalidUsage => "invalid-usage",
            Self::NotFound => "not-found",
            Self::OutcomeUnknown => "outcome-unknown",
            Self::OutputTooLarge => "output-too-large",
            Self::ProtocolInvalid => "protocol-invalid",
            Self::Rejected => "rejected",
            Self::ServiceUnavailable => "service-unavailable",
            Self::ConnectionCapacity => "connection-capacity",
            Self::Timeout => "timeout",
            Self::TransportLoss => "transport-loss",
        }
    }

    pub(crate) const fn exit_code(self) -> u8 {
        match self {
            Self::InvalidUsage | Self::InvalidIdentifier => 2,
            Self::NotFound | Self::Ambiguous | Self::Denied | Self::Rejected => 3,
            Self::ServiceUnavailable | Self::ConnectionCapacity => 4,
            Self::TransportLoss | Self::ProtocolInvalid => 5,
            Self::Incompatible => 6,
            Self::Timeout => 7,
            Self::OutcomeUnknown => 8,
            Self::Cancelled => 130,
            Self::CheckFailed | Self::InternalFailure | Self::OutputTooLarge => 1,
        }
    }
}

/// One typed CLI failure; `details` stays absent when the matrix omits it.
#[derive(Debug)]
pub(crate) struct Failure {
    pub(crate) kind: FailureKind,
    pub(crate) details: Option<Map<String, Value>>,
    /// An authoritative source only when one genuinely exists.
    pub(crate) source: Option<Value>,
    /// The parser's concrete usage classification for `InvalidUsage`; carried
    /// to the localized stderr diagnostic only and never serialized. Boxed so
    /// the rarely-reached reason does not enlarge every `Result<_, Failure>`.
    pub(crate) usage: Option<Box<crate::invocation::UsageReason>>,
    /// A dedicated failure envelope schema when the failure belongs to a
    /// bounded command family (`worktree list`); `None` is the shared
    /// `orchbee.cli.failure` document.
    pub(crate) failure_schema: Option<&'static str>,
    /// Evidence the localized diagnostic needs beyond the machine details;
    /// never serialized. One boxed slot so text-only evidence never enlarges
    /// the hot Result.
    pub(crate) display: Option<Box<FailureDisplay>>,
    /// The Client's typed reason when it refused one Client view step. Never
    /// serialized here: a command owner publishes it only through its own
    /// closed details vocabulary.
    pub(crate) client_refusal: Option<orchbee_workbench_protocol::ClientViewControlReason>,
    /// Set only on a refusal that applied nothing because the view it was resolved from had
    /// gone stale: a Workbench `revision-mismatch`, or a source read the Workbench outran. Never
    /// serialized; only the bounded stale-view retry reads it.
    pub(crate) stale_view: bool,
}

/// Text-only failure evidence; each variant belongs to one failure family.
#[derive(Debug)]
pub(crate) enum FailureDisplay {
    /// Ambiguity candidates as list handles with their labels, in listing
    /// order; JSON keeps the identifier `candidates` detail.
    Candidates(Vec<String>),
    /// Exact missing-sibling evidence from a native cohort check. Raw I/O
    /// details belong to `doctor` JSON.
    Io(IoDiagnostic),
    /// What an ended Agent wait was waiting for; the machine document keeps
    /// its own deadline details.
    Wait(WaitDisplay),
    /// The outcome a wait was waiting for when its own deadline or an
    /// interrupt ended it while the local session kept answering; the machine
    /// document keeps its own stage details.
    Awaited(Awaited),
    /// A data folder, socket folder or file in one that the local runtime
    /// refused, with the item at fault; the machine document names it in its
    /// `refusal` detail.
    Refused(Box<orchbee_local_runtime::AdmissionRefusal>),
    /// The person's own Session runs as administrator and refused this
    /// standard Client at its endpoint; the machine document keeps the kind
    /// and stage the refusal already had.
    ElevatedSession,
    /// The caller's own terminal, named by an `ORCHBEE_TERMINAL_ID` the process inherited, no
    /// longer exists, or, where Codex started the process, may be another one; the machine
    /// document keeps the not-found terminal target.
    StaleCaller {
        /// Codex started the process.
        codex: bool,
    },
    /// A local start that reads as the TUI words it, such as a recovery a
    /// still-running process blocks or a Server the system refused to create;
    /// the machine document keeps its own details.
    Startup(crate::local_activation::StartupFailure),
    /// The machine a change of machine named, as the person typed it; the machine document keeps
    /// the reason alone.
    Machine(String),
    /// The machine a Workspace's change of machine named, as the person typed it. Refused for a
    /// machine that is not connected, it means the Workspace has used no folder there yet, since
    /// one it used would have taken it all the same; the machine document keeps the reason alone.
    WorkspaceMachine(String),
    /// The machine that did not answer for one of its terminals, and that terminal's presentation;
    /// the machine document keeps the kind and stage alone.
    MachineSilent { name: String, terminal: String },
    /// The kind of each Client a Client selection failure names, in candidate order, where the
    /// Session reported it; the machine document keeps their identifiers.
    ClientKinds(Vec<Option<orchbee_workbench_protocol::ClientKind>>),
    /// The one Client a selection failure names, by kind where the Session reported it, and the
    /// ID of the Panel it shows no terminal of; the machine document keeps the Client's
    /// identifier alone.
    ClientPanel {
        kinds: [Option<orchbee_workbench_protocol::ClientKind>; 1],
        panel_id: String,
    },
    /// The Server refused a split, or a move that adds one, because its place is split too many
    /// times; the machine document keeps the `resource-limit` reason alone.
    SplitLimit,
    /// The Agent that did not take a text, and the end of what its terminal shows; the machine
    /// document names the Agent alone.
    Agent(AgentDisplay),
}

/// An Agent as later commands name it, with the end of what its terminal shows.
#[derive(Clone, Debug)]
pub(crate) struct AgentDisplay {
    /// Its name where a command can carry it, else its handle.
    pub(crate) address: String,
    pub(crate) product: String,
    /// The last rows of its screen; empty where it could not be read.
    pub(crate) screen: Vec<String>,
    /// The name of its machine, where nothing reaches that one now.
    pub(crate) unreachable: Option<String>,
}

/// An Agent `agent wait` was for, as its text shows it.
#[derive(Clone, Debug)]
pub(crate) struct WaitedAgent {
    pub(crate) agent: AgentDisplay,
    pub(crate) state: WaitedState,
    /// What it answered last, where the Session gives that to the Agent that runs the command.
    pub(crate) answer: Option<LastAnswer>,
}

/// What an Agent answered last, as it wrote it.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct LastAnswer {
    pub(crate) text: String,
    /// How much of its end was too long to give.
    pub(crate) omitted_bytes: u64,
}

/// What an Agent did as the wait for it ended.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum WaitedState {
    Is(PanelAgentState),
    /// It was in this state, and works again.
    Was(PanelAgentState),
    /// Its terminal is gone or no longer runs it.
    Ended,
    /// Nothing showed it for as long as the wait goes on without it.
    Unseen,
}

/// An outcome a CLI wait observes through the local session.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Awaited {
    /// Text appearing in a terminal (`terminal wait-output`).
    TerminalText,
    /// An accepted close finishing (`tab close`, `workspace close`).
    CloseFinished,
}

/// The conditions an ended Agent wait was waiting for and, when one step's
/// budget rather than the whole wait deadline ended it, that step's budget.
#[derive(Debug)]
pub(crate) struct WaitDisplay {
    pub(crate) until: Vec<crate::invocation::AgentWaitCondition>,
    pub(crate) step_budget_ms: Option<u64>,
    /// The Agents it was for, as they were last seen; empty where none was.
    pub(crate) agents: Vec<WaitedAgent>,
}

/// What a failed check of the installation's files observed.
#[derive(Debug)]
pub(crate) struct IoDiagnostic {
    /// Artifact identity proven absent by its own open operation.
    pub(crate) missing_artifact: Option<String>,
    /// The check's time ran out before it came to its end.
    pub(crate) timed_out: bool,
}

impl Failure {
    /// Composite operations preserve rich failures alongside earlier known commits.
    pub(crate) fn observation(&self) -> Value {
        json!({"kind":self.kind.as_str(),"details":self.details,"source":self.source,"schema":self.failure_schema.unwrap_or(FAILURE_ID),"version":1})
    }

    pub(crate) fn document(&self) -> Value {
        let mut document = Map::from_iter([
            (
                "schema".to_owned(),
                json!(self.failure_schema.unwrap_or(FAILURE_ID)),
            ),
            ("version".to_owned(), json!(1)),
        ]);
        let mut failure = Map::from_iter([("kind".to_owned(), json!(self.kind.as_str()))]);
        if let Some(details) = &self.details {
            failure.insert("details".to_owned(), json!(details));
        }
        document.insert("failure".to_owned(), Value::Object(failure));
        if let Some(source) = &self.source {
            document.insert("source".to_owned(), source.clone());
        }
        Value::Object(document)
    }

    pub(crate) const fn new(kind: FailureKind) -> Self {
        Self {
            kind,
            details: None,
            source: None,
            usage: None,
            failure_schema: None,
            display: None,
            client_refusal: None,
            stale_view: false,
        }
    }

    /// Mark a refusal that applied nothing because its view had gone stale.
    pub(crate) const fn mark_stale_view(mut self) -> Self {
        self.stale_view = true;
        self
    }

    /// Attach what an ended Agent wait was waiting for, for the localized
    /// diagnostic only.
    pub(crate) fn wait_display(mut self, display: WaitDisplay) -> Self {
        self.display = Some(Box::new(FailureDisplay::Wait(display)));
        self
    }

    /// Attach ambiguity candidates rendered as list handles with labels.
    pub(crate) fn candidate_display(&mut self, lines: Vec<String>) {
        self.display = Some(Box::new(FailureDisplay::Candidates(lines)));
    }

    /// Attach the kind of each Client a selection failure names, for the localized diagnostic
    /// only.
    pub(crate) fn client_kinds(
        mut self,
        kinds: Vec<Option<orchbee_workbench_protocol::ClientKind>>,
    ) -> Self {
        self.display = Some(Box::new(FailureDisplay::ClientKinds(kinds)));
        self
    }

    /// Attach the kind of the one Client a selection failure names and the ID of the Panel it
    /// shows no terminal of, for the localized diagnostic only.
    pub(crate) fn client_panel(
        mut self,
        kind: Option<orchbee_workbench_protocol::ClientKind>,
        panel_id: String,
    ) -> Self {
        self.display = Some(Box::new(FailureDisplay::ClientPanel {
            kinds: [kind],
            panel_id,
        }));
        self
    }

    /// The kinds a Client selection failure names, empty where it names none.
    pub(crate) fn named_client_kinds(&self) -> &[Option<orchbee_workbench_protocol::ClientKind>] {
        match self.display.as_deref() {
            Some(FailureDisplay::ClientKinds(kinds)) => kinds,
            Some(FailureDisplay::ClientPanel { kinds, .. }) => kinds,
            _ => &[],
        }
    }

    /// The ID of the Panel a Client selection failure's Client shows no terminal of.
    pub(crate) fn named_client_panel(&self) -> Option<&str> {
        match self.display.as_deref() {
            Some(FailureDisplay::ClientPanel { panel_id, .. }) => Some(panel_id),
            _ => None,
        }
    }

    pub(crate) fn candidate_lines(&self) -> Option<&[String]> {
        match self.display.as_deref() {
            Some(FailureDisplay::Candidates(lines)) => Some(lines),
            _ => None,
        }
    }

    pub(crate) fn missing_artifact(&self) -> Option<&str> {
        match self.display.as_deref() {
            Some(FailureDisplay::Io(observed)) => observed.missing_artifact.as_deref(),
            _ => None,
        }
    }

    /// Whether checking the installation's files ended because its time ran out, which says
    /// nothing about the files.
    pub(crate) fn check_ran_out_of_time(&self) -> bool {
        matches!(
            self.display.as_deref(),
            Some(FailureDisplay::Io(observed)) if observed.timed_out
        )
    }

    pub(crate) fn waited(&self) -> Option<&WaitDisplay> {
        match self.display.as_deref() {
            Some(FailureDisplay::Wait(wait)) => Some(wait),
            _ => None,
        }
    }

    /// Mark what an ended wait was waiting for, for the localized diagnostic only.
    pub(crate) fn awaiting(mut self, awaited: Awaited) -> Self {
        self.display = Some(Box::new(FailureDisplay::Awaited(awaited)));
        self
    }

    /// Clear the marker once the awaited outcome was observed: a later failure
    /// ended the cleanup, not the wait.
    pub(crate) fn clear_awaited(&mut self) {
        if self.awaited().is_some() {
            self.display = None;
        }
    }

    pub(crate) fn awaited(&self) -> Option<Awaited> {
        match self.display.as_deref() {
            Some(FailureDisplay::Awaited(awaited)) => Some(*awaited),
            _ => None,
        }
    }

    /// Attach the Agent that did not take a text, for the localized diagnostic only.
    pub(crate) fn agent_display(mut self, agent: AgentDisplay) -> Self {
        self.display = Some(Box::new(FailureDisplay::Agent(agent)));
        self
    }

    pub(crate) fn agent(&self) -> Option<&AgentDisplay> {
        match self.display.as_deref() {
            Some(FailureDisplay::Agent(agent)) => Some(agent),
            _ => None,
        }
    }

    pub(crate) fn details(mut self, details: Map<String, Value>) -> Self {
        self.details = Some(details);
        self
    }

    pub(crate) fn source(mut self, source: Value) -> Self {
        self.source = Some(source);
        self
    }

    /// Mark the failure as belonging to a dedicated family envelope; only
    /// post-boundary failures carry it.
    pub(crate) fn failure_schema(mut self, schema_id: &'static str) -> Self {
        self.failure_schema = Some(schema_id);
        self
    }

    /// Retain bounded evidence from a native cohort admission error. The
    /// missing sibling is available only when its artifact-open operation
    /// returned `NotFound`.
    pub(crate) fn io_diagnostic(mut self, error: &orchbee_local_runtime::CohortError) -> Self {
        self.display = Some(Box::new(FailureDisplay::Io(IoDiagnostic {
            missing_artifact: error
                .missing_artifact()
                .map(orchbee_local_runtime::CohortArtifact::file_name),
            timed_out: error.kind() == std::io::ErrorKind::TimedOut,
        })));
        self
    }

    /// Name the item the local runtime refused and the rule it breaks: the
    /// details gain `refusal: {reason, path}`, which a window reads to say the
    /// same, and the localized diagnostic uses the TUI's words.
    pub(crate) fn admission_refusal(
        mut self,
        refusal: Box<orchbee_local_runtime::AdmissionRefusal>,
    ) -> Self {
        self.details.get_or_insert_with(Map::new).insert(
            "refusal".to_owned(),
            json!({
                "reason": refusal_reason_token(refusal.reason),
                "path": refusal.path.to_string_lossy(),
            }),
        );
        self.display = Some(Box::new(FailureDisplay::Refused(refusal)));
        self
    }

    pub(crate) fn refused(&self) -> Option<&orchbee_local_runtime::AdmissionRefusal> {
        match self.display.as_deref() {
            Some(FailureDisplay::Refused(refusal)) => Some(refusal),
            _ => None,
        }
    }

    /// Mark a connection refusal by a Session started as administrator when
    /// the refusal says so, for the localized diagnostic only.
    pub(crate) fn elevated_session_from(
        mut self,
        error: &orchbee_local_client_protocol::ConnectClientError,
    ) -> Self {
        if error.refused_by_elevated_session() {
            self.display = Some(Box::new(FailureDisplay::ElevatedSession));
        }
        self
    }

    /// Mark a not-found caller terminal, of a process that Codex started or of any other, for the
    /// localized diagnostic only.
    pub(crate) fn stale_caller(mut self, codex: bool) -> Self {
        self.display = Some(Box::new(FailureDisplay::StaleCaller { codex }));
        self
    }

    /// Whether Codex started the process whose caller terminal was not found, or `None` for any
    /// other failure.
    pub(crate) fn stale_caller_of_codex(&self) -> Option<bool> {
        match self.display.as_deref() {
            Some(FailureDisplay::StaleCaller { codex }) => Some(*codex),
            _ => None,
        }
    }

    pub(crate) fn elevated_session(&self) -> bool {
        matches!(
            self.display.as_deref(),
            Some(FailureDisplay::ElevatedSession)
        )
    }

    /// Word the failure as the TUI words `startup`, for the localized
    /// diagnostic only.
    pub(crate) fn startup_display(
        mut self,
        startup: crate::local_activation::StartupFailure,
    ) -> Self {
        self.display = Some(Box::new(FailureDisplay::Startup(startup)));
        self
    }

    pub(crate) fn startup(&self) -> Option<&crate::local_activation::StartupFailure> {
        match self.display.as_deref() {
            Some(FailureDisplay::Startup(startup)) => Some(startup),
            _ => None,
        }
    }

    /// Name the machine a failure is about, as a change of machine or a creation that asked for its
    /// home folder names it, for the localized diagnostic only. Other text evidence the failure
    /// already carries stays.
    pub(crate) fn machine_named(mut self, name: &str) -> Self {
        if self.display.is_none() {
            self.display = Some(Box::new(FailureDisplay::Machine(name.to_owned())));
        }
        self
    }

    /// Name the machine a Workspace's change of machine named, as [`Self::machine_named`] does.
    pub(crate) fn workspace_machine_named(mut self, name: &str) -> Self {
        if self.display.is_none() {
            self.display = Some(Box::new(FailureDisplay::WorkspaceMachine(name.to_owned())));
        }
        self
    }

    /// Name the machine whose terminal, the one of the presentation `terminal`, the command asked
    /// and got no answer from.
    pub(crate) fn machine_silent(mut self, name: String, terminal: &str) -> Self {
        if self.display.is_none() {
            self.display = Some(Box::new(FailureDisplay::MachineSilent {
                name,
                terminal: terminal.to_owned(),
            }));
        }
        self
    }

    pub(crate) fn silent_machine(&self) -> Option<&str> {
        match self.display.as_deref() {
            Some(FailureDisplay::MachineSilent { name, .. }) => Some(name),
            _ => None,
        }
    }

    /// The presentation of the terminal [`Self::silent_machine`] did not answer for.
    pub(crate) fn silent_terminal(&self) -> Option<&str> {
        match self.display.as_deref() {
            Some(FailureDisplay::MachineSilent { terminal, .. }) => Some(terminal),
            _ => None,
        }
    }

    pub(crate) fn machine_name(&self) -> Option<&str> {
        match self.display.as_deref() {
            Some(FailureDisplay::Machine(name) | FailureDisplay::WorkspaceMachine(name)) => {
                Some(name)
            }
            _ => None,
        }
    }

    /// Mark a split, or a move that adds one, refused because its place is split too many times,
    /// for the localized diagnostic only.
    pub(crate) fn split_limit(mut self) -> Self {
        self.display = Some(Box::new(FailureDisplay::SplitLimit));
        self
    }

    pub(crate) fn is_split_limit(&self) -> bool {
        matches!(self.display.as_deref(), Some(FailureDisplay::SplitLimit))
    }

    /// Whether the failure is a Workspace's change of machine.
    pub(crate) fn workspace_machine(&self) -> bool {
        matches!(
            self.display.as_deref(),
            Some(FailureDisplay::WorkspaceMachine(_))
        )
    }
}

/// The `not-found` reason of a Panel named for a terminal that holds none.
pub(crate) const PANEL_WITHOUT_TERMINAL: &str = "panel-without-terminal";

pub(crate) fn target_details(
    resource: crate::invocation::Resource,
    target: &str,
) -> Map<String, Value> {
    Map::from_iter([
        ("resource".to_owned(), json!(resource.as_str())),
        ("target".to_owned(), json!(target)),
    ])
}

/// The launch-profile family's `not-found`: the Session resolved `selector` to no profile.
pub(crate) fn launch_profile_not_found(selector: &str) -> Failure {
    Failure::new(FailureKind::NotFound)
        .details(launch_profile_details(selector))
        .failure_schema(LAUNCH_PROFILE_FAILURE_ID)
}

/// The launch-profile family's `ambiguous`: `selector` named every profile of `candidates`, of
/// which the first eight are listed beside their total.
pub(crate) fn launch_profile_ambiguous(
    selector: &str,
    candidates: &[orchbee_workbench_protocol::LaunchProfileId],
) -> Failure {
    let listed: Vec<&str> = candidates
        .iter()
        .take(8)
        .map(orchbee_workbench_protocol::LaunchProfileId::as_str)
        .collect();
    let mut details = launch_profile_details(selector);
    details.insert("candidates".to_owned(), json!(listed));
    details.insert("totalCount".to_owned(), json!(candidates.len()));
    Failure::new(FailureKind::Ambiguous)
        .details(details)
        .failure_schema(LAUNCH_PROFILE_FAILURE_ID)
}

fn launch_profile_details(selector: &str) -> Map<String, Value> {
    Map::from_iter([
        ("resource".to_owned(), json!("launch-profile")),
        ("target".to_owned(), json!(selector)),
    ])
}

/// The `refusal.reason` token of a refused folder or file.
const fn refusal_reason_token(reason: orchbee_local_runtime::RefusalReason) -> &'static str {
    use orchbee_local_runtime::RefusalReason;
    match reason {
        RefusalReason::OtherOwner => "other-owner",
        RefusalReason::OthersCanChange => "others-can-change",
        RefusalReason::OthersCanRead => "others-can-read",
        RefusalReason::PermissionsNotKept => "permissions-not-kept",
        RefusalReason::LocksUnsupported => "locks-unsupported",
        RefusalReason::SymbolicLink => "symbolic-link",
        RefusalReason::AccessControlList => "access-control-list",
        RefusalReason::UnsafeSocketFolder => "unsafe-socket-folder",
    }
}

pub(crate) fn stage_details(stage: &str) -> Map<String, Value> {
    Map::from_iter([("stage".to_owned(), json!(stage))])
}

pub(crate) fn stage_reason_details(stage: &str, reason: &str) -> Map<String, Value> {
    Map::from_iter([
        ("stage".to_owned(), json!(stage)),
        ("reason".to_owned(), json!(reason)),
    ])
}

/// The authority source of answers computed from local runtime files without a Server.
pub(crate) fn local_runtime_source() -> Value {
    json!({ "kind": "local-runtime" })
}

/// The lifecycle state of one named session as the local runtime observed it.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum SessionState {
    Running,
    Stopping,
    Stopped,
    Absent,
    Starting,
    Deleting,
    RecoveryRequired,
    Recoverable,
    Unreadable,
}
impl SessionState {
    pub(crate) fn token(self) -> &'static str {
        match self {
            Self::Running => "running",
            Self::Stopping => "stopping",
            Self::Stopped => "stopped",
            Self::Absent => "absent",
            Self::Starting => "starting",
            Self::Deleting => "deleting",
            Self::RecoveryRequired => "recovery-required",
            Self::Recoverable => "recoverable",
            Self::Unreadable => "unreadable",
        }
    }
    pub(crate) fn running(self) -> Option<bool> {
        match self {
            Self::Running | Self::Stopping => Some(true),
            Self::Stopped | Self::Absent | Self::Recoverable => Some(false),
            _ => None,
        }
    }
}

/// The state column of one `terminal list` row.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum TerminalListState {
    Observed,
    Agent(orchbee_workbench_protocol::PanelAgentState),
}

/// The side a Panel takes in one split of its Tab, as a `terminal list` row places it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum PanelSide {
    Left,
    Right,
    Top,
    Bottom,
}

impl PanelSide {
    /// The two sides of a split, its first child's first: a horizontal split draws its first
    /// child on the left, a vertical one on top.
    pub(crate) const fn of(orientation: orchbee_workbench_protocol::PanelOrientation) -> [Self; 2] {
        match orientation {
            orchbee_workbench_protocol::PanelOrientation::Horizontal => [Self::Left, Self::Right],
            orchbee_workbench_protocol::PanelOrientation::Vertical => [Self::Top, Self::Bottom],
        }
    }

    /// The token of a JSON `panelPosition` entry.
    pub(crate) const fn token(self) -> &'static str {
        match self {
            Self::Left => "left",
            Self::Right => "right",
            Self::Top => "top",
            Self::Bottom => "bottom",
        }
    }
}

/// One Client's attention view of an Agent terminal.
#[derive(Debug)]
pub(crate) struct AgentClientViewDoc {
    pub(crate) client_id: orchbee_workbench_protocol::WorkbenchClientId,
    pub(crate) operation_id: orchbee_workbench_protocol::WorkbenchRequestId,
    pub(crate) phase: orchbee_workbench_protocol::ClientViewPhase,
    pub(crate) outer_focused: Option<bool>,
    pub(crate) focused: bool,
    pub(crate) attention_revision: AgentSafeInteger,
    pub(crate) state: AgentClientVersionMatch,
    pub(crate) state_change_revision: Option<AgentSafeInteger>,
    pub(crate) seen: Option<bool>,
    pub(crate) status: Option<&'static str>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum AgentClientVersionMatch {
    Current,
    Missing,
    Stale,
}

impl AgentClientViewDoc {
    pub(crate) fn document(&self) -> Value {
        let state = match self.state {
            AgentClientVersionMatch::Current => "current",
            AgentClientVersionMatch::Missing => "missing",
            AgentClientVersionMatch::Stale => "stale",
        };
        json!({
            "clientId": self.client_id, "operationId": self.operation_id,
            "phase": self.phase, "outerFocused": self.outer_focused, "focused": self.focused,
            "attentionRevision": self.attention_revision, "state": state,
            "stateChangeRevision": self.state_change_revision, "seen": self.seen, "status": self.status,
        })
    }
}

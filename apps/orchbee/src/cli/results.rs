//! Pure projection of a validated Workbench `Snapshot` into the CLI result
//! model. Everything here is total over a snapshot the transport already
//! verified; no fabricated fields appear where no authoritative source exists.

use orchbee_agent_observation_protocol::AgentListOutcome;
use std::collections::HashMap;

use orchbee_agent_observation_protocol::{
    AgentGetOutcome, AgentSafeInteger, AgentSessionDetail, ObapRequestId,
};
use orchbee_client_server_protocol::{LaunchProfileProvenance, TerminalLaunchFact};
#[cfg(test)]
use orchbee_terminal_protocol::MAXIMUM_FRAME_ROWS;
use orchbee_workbench_protocol::{
    LaunchProfileCatalogRevision, LaunchProfileEntry, PanelContent, PanelNode, PanelSlot,
    Presentation, PresentationHold, PresentationTerminalEnd, ProcessesView, Project, Snapshot, Tab,
    TerminalContext, WebContent, WorkbenchPanelId, WorkbenchProtocolDocument, Workspace,
    WorktreeEntry, WorktreeEntryText,
};
use serde_json::{Map, Value, json};

use super::{Failure, FailureKind, target_details};
use crate::cli_outcome::{AgentClientViewDoc, PanelSide, TerminalListState};
mod content_target;
mod narrowing;
mod panel_terminal;
mod shape;
pub(crate) use content_target::{LocatedContent, locate_content, locate_tab_area};
pub(super) use narrowing::narrow;
pub(crate) use panel_terminal::{
    LocatedPanel, holds_terminal, locate as locate_panel, panel_terminal, sole as sole_terminal,
};
pub(super) use shape::complete;
pub(in crate::cli) mod local_report;
pub(in crate::cli) mod terminal_agent;

use crate::invocation::{
    AgentWaitCondition, PanelQueryTarget, QueryCommand, Resource, TabContext, Target,
    TerminalListFilter,
};

pub(crate) fn schema_id(command: &QueryCommand) -> &'static str {
    match command {
        QueryCommand::Status => "orchbee.status",
        QueryCommand::AgentList { .. } => "orchbee.agent.list",
        QueryCommand::AgentGet(_) | QueryCommand::AgentClientGet { .. } => "orchbee.agent.get",
        QueryCommand::AgentWait { .. } | QueryCommand::AgentsWait { .. } => "orchbee.agent.wait",
        QueryCommand::ProjectList => "orchbee.project.list",
        QueryCommand::ProjectGet(_) => "orchbee.project.get",
        QueryCommand::WorkspaceList { .. } => "orchbee.workspace.list",
        QueryCommand::WorkspaceGet(_) => "orchbee.workspace.get",
        QueryCommand::TabList { .. } => "orchbee.tab.list",
        QueryCommand::TabGet(_) => "orchbee.tab.get",
        QueryCommand::PanelList { .. } => "orchbee.panel.list",
        QueryCommand::PanelCurrent(_) => "orchbee.panel.current",
        QueryCommand::PanelGet(_) => "orchbee.panel.get",
        QueryCommand::PanelProcessInfo(_) => "orchbee.panel.process-info",
        QueryCommand::TerminalList { .. } => "orchbee.terminal.list",
        QueryCommand::TerminalGet(_) => "orchbee.terminal.get",
        #[cfg(test)]
        QueryCommand::TerminalRead { history, .. } => {
            if history.is_some() {
                "orchbee.terminal.history"
            } else {
                "orchbee.terminal.read"
            }
        }
        QueryCommand::TerminalOutput { .. } => "orchbee.terminal.output",
        QueryCommand::TerminalSourceWait { .. } => "orchbee.terminal.wait-output",
        QueryCommand::WorktreeList { .. } => "orchbee.worktree.list",
        QueryCommand::LaunchProfileList => "orchbee.launch-profile.list",
        QueryCommand::LaunchProfileGet(_) => "orchbee.launch-profile.get",
        QueryCommand::ApiSnapshot => "orchbee.api.snapshot",
        QueryCommand::ApiSchema { .. } => "orchbee.api.schema",
        QueryCommand::ConfigCheck => "orchbee.config.check",
    }
}

/// `source` for every snapshot-derived answer.
pub(crate) fn snapshot_source(snapshot: &Snapshot) -> Value {
    json!({
        "kind": "workbench-snapshot",
        "sessionId": snapshot.session_id.as_str(),
        "revision": snapshot.revision,
    })
}

/// `source` for the one answer the Server itself joined: the launch read's
/// session and the Workbench revision it observed under the coordinator lock —
/// a decimal string like every u64 in a machine document.
pub(crate) fn launch_read_source(session_id: &str, revision: u64) -> Value {
    json!({
        "kind": "terminal-launch-read",
        "sessionId": session_id,
        "revision": revision.to_string(),
    })
}

/// `source` for a correlated Agent read answer: the operation family plus
/// the request identity the semantic reply carried back. Only attached after
/// a valid correlated response — local transport, timeout, cancellation, and
/// protocol faults have no honest source.
pub(crate) fn agent_source(request_id: &ObapRequestId) -> Value {
    json!({
        "kind": "agent-read",
        "requestId": request_id.as_str(),
    })
}

#[derive(Clone, Debug)]
pub(crate) struct StatusDoc {
    pub(crate) session_id: String,
    pub(crate) revision: String,
    pub(crate) session_name: Option<String>,
    pub(crate) client_version: String,
    pub(crate) projects: usize,
    pub(crate) workspaces: usize,
    pub(crate) tabs: usize,
    pub(crate) panels: usize,
    pub(crate) bound_terminals: usize,
    /// The Session's processes from its handshake `query`; none where the platform cannot ask.
    pub(crate) server: Option<orchbee_connection_handshake::QueryResult>,
    /// The Session's terminal-runtime state; none from a Server without that read.
    pub(crate) terminal_runtime: Option<orchbee_workbench_protocol::TerminalRuntimeState>,
    /// Each machine whose remote node serves none of the Session's terminals; none from a Server
    /// that names no machines to this Client.
    pub(crate) terminal_machines: Option<Vec<StatusMachine>>,
}

/// A machine `status` names: its ID, its saved label when the Session's catalog has one, and why
/// its node serves none of the Session's terminals.
#[derive(Clone, Debug)]
pub(crate) struct StatusMachine {
    pub(crate) machine: String,
    pub(crate) label: Option<String>,
    pub(crate) state: orchbee_workbench_protocol::TerminalRuntimeMachineState,
}

#[derive(Clone, Debug)]
pub(crate) struct ProjectRow {
    pub(crate) project_id: String,
    /// The text target spelling: full identity or its stable lossless compact form.
    pub(crate) handle: String,
    pub(crate) label: String,
    pub(crate) directory_count: usize,
    pub(crate) workspace_count: usize,
}

#[derive(Clone, Debug)]
pub(crate) struct DirectoryRow {
    pub(crate) directory_id: String,
    pub(crate) worker_id: String,
    pub(crate) path: String,
}

#[derive(Clone, Debug)]
pub(crate) struct WorkspaceRef {
    pub(crate) workspace_id: String,
    pub(crate) label: String,
}

#[derive(Clone, Debug)]
pub(crate) struct ProjectDoc {
    pub(crate) row: ProjectRow,
    pub(crate) directories: Vec<DirectoryRow>,
    pub(crate) workspaces: Vec<WorkspaceRef>,
}

#[derive(Clone, Debug)]
pub(crate) struct WorkspaceRow {
    pub(crate) number: usize,
    pub(crate) tab_count: usize,
    pub(crate) panel_count: usize,
    pub(crate) workspace_id: String,
    /// See [`ProjectRow::handle`].
    pub(crate) handle: String,
    pub(crate) label: String,
    pub(crate) project_id: Option<String>,
    /// Canonical Project label for human output; deliberately absent from the
    /// stable machine projection, which continues to expose `project_id`.
    pub(crate) project_label: Option<String>,
    pub(crate) primary_directory_id: Option<String>,
    /// The first Area of Tabs, where a new Tab opens by default.
    pub(crate) terminal_context_id: String,
    /// Every Area of Tabs, docked then floating, the first included; JSON keeps only the first.
    pub(crate) area_context_ids: Vec<String>,
}

#[derive(Clone, Debug)]
pub(crate) struct TabRef {
    pub(crate) tab_id: String,
    pub(crate) label: String,
    /// The Area of Tabs that holds the Tab.
    pub(crate) terminal_context_id: String,
}

#[derive(Clone, Debug)]
pub(crate) struct WorkspaceDoc {
    pub(crate) row: WorkspaceRow,
    pub(crate) tabs: Vec<TabRef>,
    /// The primary directory's path for human output; JSON keeps the ID.
    pub(crate) primary_directory_path: Option<String>,
}

#[derive(Clone, Debug)]
pub(crate) struct ContextRef {
    pub(crate) terminal_context_id: String,
    pub(crate) workspace_id: String,
    /// Canonical Workspace label for human list ownership; omitted from JSON.
    pub(crate) workspace_label: String,
}

#[derive(Clone, Debug)]
pub(crate) struct TabRow {
    pub(crate) number: usize,
    pub(crate) panel_count: usize,
    pub(crate) tab_id: String,
    /// See [`ProjectRow::handle`].
    pub(crate) handle: String,
    pub(crate) label: String,
    pub(crate) pinned: bool,
    pub(crate) group_id: Option<String>,
    pub(crate) context: ContextRef,
}

#[derive(Clone, Debug)]
pub(crate) struct TabDoc {
    pub(crate) row: TabRow,
    /// Semantic re-encode of the whole PanelNode subtree.
    pub(crate) root: Value,
}

/// A Panel and the one content it holds. Its terminal members describe its terminal; a Panel
/// holding a file has none, and takes its label from the file.
#[derive(Clone, Debug)]
pub(crate) struct PanelRow {
    pub(crate) workspace_id: String,
    pub(crate) label: String,
    pub(crate) custom_label: Option<String>,
    /// Human naming fallback only; never serialized into the Panel query document.
    pub(crate) launch_program: Option<String>,
    /// The Agent whose new conversation names the Panel, a draft's or the one its start runs;
    /// human naming only, never serialized into the Panel query document.
    pub(crate) new_conversation: Option<orchbee_workbench_protocol::AgentStartSelector>,
    pub(crate) display_label: String,
    pub(crate) panel_id: String,
    pub(crate) tab_id: String,
    pub(crate) terminal_context_id: String,
    pub(crate) primary_presentation_id: Option<String>,
    pub(crate) presentation_count: usize,
    pub(crate) primary_terminal_id: Option<String>,
    /// The saved directory a restore held the unbound primary Presentation for.
    pub(crate) primary_unavailable_directory: Option<String>,
    pub(crate) content: ContentRow,
}

impl PanelRow {
    /// Whether the Panel stands for one terminal: it holds a terminal.
    pub(crate) const fn stands_for_one_terminal(&self) -> bool {
        matches!(self.content, ContentRow::Terminal { .. })
    }

    /// The main terminal of the Panel's terminal, when it holds one.
    pub(crate) const fn main_presentation(&self) -> Option<&PresentationRow> {
        match &self.content {
            ContentRow::Terminal { primary, .. } => Some(primary),
            ContentRow::File { .. }
            | ContentRow::Web { .. }
            | ContentRow::Processes { .. }
            | ContentRow::Usage { .. } => None,
        }
    }

    /// Every terminal of the Panel's terminal, the main terminal before its children.
    pub(crate) fn presentations(&self) -> impl Iterator<Item = &PresentationRow> {
        let (primary, children): (Option<&PresentationRow>, &[PresentationRow]) =
            match &self.content {
                ContentRow::Terminal { primary, children } => (Some(primary), children),
                ContentRow::File { .. }
                | ContentRow::Web { .. }
                | ContentRow::Processes { .. }
                | ContentRow::Usage { .. } => (None, &[]),
            };
        primary.into_iter().chain(children)
    }
}

/// The one content a Panel holds.
#[derive(Clone, Debug)]
pub(crate) enum ContentRow {
    /// A main terminal with its child terminals.
    Terminal {
        primary: PresentationRow,
        children: Vec<PresentationRow>,
    },
    /// A file, or another view the File Bar's editors open.
    File {
        content_id: String,
        label: String,
        machine: String,
        path: Option<String>,
    },
    /// A web page, by the address it shows without its query and fragment, which may hold
    /// tokens; the full address is the page commands' to give.
    Web {
        content_id: String,
        title: String,
        /// None for a blank page.
        url: Option<String>,
        machine: String,
    },
    /// The page of ports and processes, on the category it shows.
    Processes {
        content_id: String,
        view: ProcessesView,
    },
    /// The usage page.
    Usage { content_id: String },
}

#[derive(Clone, Debug)]
pub(crate) struct PanelDoc {
    pub(crate) row: PanelRow,
    pub(crate) context: ContextRef,
    pub(crate) slot_path: Vec<String>,
    /// The main terminal of the Panel's terminal; none for a Panel holding a file.
    pub(crate) primary_presentation: Option<PresentationRow>,
    pub(crate) child_presentations: Vec<PresentationRow>,
}

#[derive(Clone, Debug)]
pub(crate) struct PresentationRow {
    pub(crate) presentation_id: String,
    pub(crate) custom_label: Option<String>,
    pub(crate) display_label: String,
    pub(crate) label: String,
    pub(crate) terminal_id: Option<String>,
    pub(crate) worker_id: Option<String>,
    /// The saved directory a restore held this unbound Presentation for.
    pub(crate) unavailable_directory: Option<String>,
    /// How the terminal of this unbound Presentation had ended before the restart, for one a
    /// restore kept ended.
    pub(crate) ended_before_restart: Option<PresentationTerminalEnd>,
}

#[derive(Clone, Debug)]
pub(crate) struct TerminalRow {
    pub(crate) terminal_id: String,
    pub(crate) worker_id: String,
    pub(crate) presentation_id: String,
    pub(crate) panel_id: String,
    pub(crate) tab_id: String,
    pub(crate) terminal_context_id: String,
}

/// Enrichment for one terminal-list row, kept outside `TerminalRow`, whose
/// identity fields are the routing row other documents share. The observed
/// facts also reach the row's JSON `observation`.
#[derive(Clone, Debug, Default)]
pub(crate) struct TerminalListDetails {
    pub(crate) placement: Option<TerminalPlacement>,
    /// The row is the terminal the command runs in, by its caller metadata; the projection never
    /// reads the environment, so the command marks it.
    pub(crate) caller: bool,
    pub(crate) observation: TerminalListObservation,
    /// The Host frame's raw title, which the human table names with the shared terminal title rule.
    pub(crate) title: Option<String>,
    pub(crate) agent: Option<String>,
    pub(crate) state: Option<TerminalListState>,
    pub(crate) cwd: Option<String>,
}

/// How far one terminal-list row was observed.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub(crate) enum TerminalListObservation {
    /// This platform cannot observe terminal frames or Agent reports.
    #[default]
    Unsupported,
    /// Outside the bounded prefix the command samples.
    NotSampled,
    /// Sampled, but the Host frame could not be read; title and directory are unknown.
    FrameUnavailable,
    /// Sampled with a Host frame read.
    Observed,
}

/// Where a listed row sits, from the snapshot. The handles, each unique over every member of its
/// kind so a filtered list still prints resolvable selectors, are text only; the Tab's label and
/// the Panel's position also reach JSON.
#[derive(Clone, Debug)]
pub(crate) struct TerminalPlacement {
    pub(crate) handle: String,
    /// Canonical Workspace handle when a placement is available.
    pub(crate) workspace: String,
    pub(crate) tab: String,
    /// The Tab's display label, as `tab list` reports it.
    pub(crate) tab_label: String,
    /// The Panel's side in each split that holds it, from the Tab's outermost split inward; empty
    /// when the Panel fills its Tab.
    pub(crate) position: Vec<PanelSide>,
    pub(crate) panel: String,
    /// The bound Presentation's committed or failed-launch program, which the text `TITLE` names
    /// while no title is known, as a Tab does. JSON never reports it as a title.
    pub(crate) program: Option<String>,
    /// The name a person chose for the terminal, which the text `TITLE` shows before any title its
    /// program set, as both Clients name it.
    pub(crate) custom_label: Option<String>,
}

#[derive(Clone, Debug)]
pub(crate) struct TerminalListDocument {
    pub(crate) rows: Vec<TerminalRow>,
    /// Aligned with `rows`; missing entries are rendered as unknown values.
    pub(crate) details: Vec<TerminalListDetails>,
}

impl TerminalListDocument {
    /// Rows without placement or observation; text derives handles from them.
    #[cfg(test)]
    pub(crate) const fn bare(rows: Vec<TerminalRow>) -> Self {
        Self {
            rows,
            details: Vec::new(),
        }
    }
}

#[derive(Debug)]
pub(crate) struct PanelProcessInfoDoc {
    pub(crate) terminal: TerminalRow,
    pub(crate) info: orchbee_terminal_protocol::TerminalProcessInfo,
    /// The Server's identity and run anchor, read after `info`; the sole foreground source.
    pub(crate) server: super::processes::ServerIdentity,
}

impl PanelProcessInfoDoc {
    pub(crate) fn foreground(&self) -> super::processes::Foreground {
        super::processes::foreground(&self.info, self.server)
    }

    /// The provider input may reach ([`super::processes::input_provider`]), or the refusal reason
    /// Agent input failures report. `interface_shown` is whether the Agent's own interface or
    /// report gave the state its terminal shows.
    pub(crate) fn input_provider(
        &self,
        interface_shown: bool,
    ) -> Result<&'static str, &'static str> {
        use super::processes::InputRefusal;
        super::processes::input_provider(&self.info, self.server, interface_shown).map_err(
            |refusal| match refusal {
                InputRefusal::NotRunning => "agent-not-running",
                InputRefusal::Ambiguous => "agent-runtime-ambiguous",
                InputRefusal::Unidentified => "agent-identity-unknown",
            },
        )
    }
}

/// `terminal get`: the Server's point-in-time join — the current routing
/// row plus the retained launch fact under one coordinator lock, and the
/// launch-profile provenance when the terminal was launched through a named
/// profile. `terminal` keeps the shared identity shape; only this document
/// version carries `launch`/`launchProfile`.
#[derive(Clone, Debug)]
pub(crate) struct TerminalGetDoc {
    pub(crate) terminal: TerminalRow,
    pub(crate) launch: TerminalLaunchFact,
    pub(crate) launch_profile: Option<LaunchProfileProvenance>,
    pub(crate) launch_selection: Option<orchbee_client_server_protocol::LaunchSelection>,
}

/// Routing metadata of the applied projection, re-encoded as decimal strings
/// so no u64 ever loses precision inside a machine document.
#[derive(Clone, Debug)]
#[cfg(test)]
pub(crate) struct TerminalFrameDoc {
    pub(crate) revision: u64,
    pub(crate) generation: u64,
    pub(crate) sequence: u64,
    pub(crate) alternate_screen: bool,
    pub(crate) columns: u16,
    pub(crate) rows: u16,
    pub(crate) cursor_row: u16,
    pub(crate) cursor_column: u16,
    pub(crate) cursor_visible: bool,
}

/// One grid row emitted in the answer: absolute index, joined cell text, and
/// the soft-wrap continuation flags the frame carried.
#[derive(Clone, Debug)]
#[cfg(test)]
pub(crate) struct TerminalContentRow {
    pub(crate) index: u16,
    pub(crate) text: String,
    pub(crate) from_previous: bool,
    pub(crate) into_next: bool,
}

/// One logical line presented under `--source recent-unwrapped`: the joined text of a maximal
/// verified soft-wrap chain plus the first and last physical rows it spans.
/// A window opening or ending inside a wrapped line yields a fragment, never
/// a claimed complete line — `starts_mid_line`/`ends_mid_line` carry that.
#[derive(Clone, Debug)]
#[cfg(test)]
pub(crate) struct LogicalLine {
    pub(crate) first_row: u64,
    pub(crate) last_row: u64,
    pub(crate) text: String,
    pub(crate) starts_mid_line: bool,
    pub(crate) ends_mid_line: bool,
}

/// The `--lines <n>` presentation tail accounting: how many entries the
/// caller asked to keep and how many leading emitted entries the tail
/// dropped — physical rows, or logical lines under `--source recent-unwrapped`. This count is
/// deliberately separate from `omitted_rows`, which measures rows lost to
/// the fetch window or the encoded-text budget.
#[derive(Clone, Debug)]
#[cfg(test)]
pub(crate) struct ReadTail {
    pub(crate) requested: u16,
    pub(crate) omitted: usize,
}

/// The read-only presentation transforms `terminal read` admits:
/// `--source recent-unwrapped` joins verified soft-wrap chains into logical lines; `--lines`
/// tails the emitted entries. Neither changes the fetched window.
#[derive(Clone, Copy, Debug, Default)]
#[cfg(test)]
pub(crate) struct ReadPresentation {
    pub(crate) unwrap: bool,
    pub(crate) tail: Option<u16>,
}

#[derive(Clone, Debug)]
#[cfg(test)]
pub(crate) struct TerminalReadDoc {
    pub(crate) terminal: TerminalRow,
    pub(crate) frame: TerminalFrameDoc,
    /// Emitted rows only; `row_count` counts every row in the applied frame.
    /// Under `--source recent-unwrapped` the rows stay the join's source but the document
    /// emits `lines` instead.
    pub(crate) rows: Vec<TerminalContentRow>,
    pub(crate) row_count: usize,
    pub(crate) omitted_rows: usize,
    /// `--source recent-unwrapped` output: logical lines joined over the emitted rows.
    pub(crate) lines: Option<Vec<LogicalLine>>,
    /// Logical lines the emitted rows formed before any tail — observed
    /// fragments only, never the retained-history total.
    pub(crate) line_count: Option<usize>,
    /// `--lines` tail accounting over the emitted entries.
    pub(crate) tail: Option<ReadTail>,
}

/// One history row emitted in the answer: absolute index into the complete
/// retained-plus-screen coordinate space, the row's text, and its soft-wrap
/// continuation flags.
#[derive(Clone, Debug)]
#[cfg(test)]
pub(crate) struct HistoryContentRow {
    pub(crate) index: u64,
    pub(crate) text: String,
    pub(crate) from_previous: bool,
    pub(crate) into_next: bool,
}

/// `terminal read --source recent`: the validated frame facts and the bounded
/// scrollback window. `window_rows` is the Host row window's complete row
/// count; `omitted_rows` counts the gap between `min(requested, scrollback)`
/// and the rows actually emitted.
#[derive(Clone, Debug)]
#[cfg(test)]
pub(crate) struct TerminalHistoryDoc {
    pub(crate) terminal: TerminalRow,
    pub(crate) revision: u64,
    pub(crate) generation: u64,
    pub(crate) alternate_screen: bool,
    pub(crate) columns: u16,
    pub(crate) screen_rows: u16,
    pub(crate) scrollback_rows: u64,
    pub(crate) total_rows: u64,
    pub(crate) start_row: u64,
    pub(crate) requested_rows: u16,
    pub(crate) window_rows: usize,
    pub(crate) rows: Vec<HistoryContentRow>,
    pub(crate) omitted_rows: u64,
    /// `--source recent-unwrapped` output: logical lines joined over the emitted window rows.
    pub(crate) lines: Option<Vec<LogicalLine>>,
    /// Logical lines the emitted rows formed before any tail.
    pub(crate) line_count: Option<usize>,
    /// `--lines` tail accounting over the emitted entries.
    pub(crate) tail: Option<ReadTail>,
}

/// The read bound: the summed JSON-encoded `text` member length of emitted
/// rows never exceeds this budget, so every format stays far under the
/// 8 MiB preparation cap even on hostile cell content.
#[cfg(test)]
pub(crate) const READ_TEXT_BYTES: usize = 4 * 1024 * 1024;

/// Join verified soft-wrap chains into logical lines over already-emitted
/// rows. Each item is `(index, text, from_previous, into_next)`; a row joins
/// the open line only when its own `wrap_continuation` bit is set — the
/// decoder already proved every adjacent pair agrees — so a hard boundary
/// always completes the open line and an empty row still forms a line of
/// its own. Boundary flags report the window edges honestly: a line opens
/// mid-line when its first row continues from a row outside the window.
#[cfg(test)]
fn join_logical_lines<'a, I>(rows: I) -> Vec<LogicalLine>
where
    I: IntoIterator<Item = (u64, &'a str, bool, bool)>,
{
    let mut lines = Vec::new();
    let mut current: Option<LogicalLine> = None;
    for (index, text, from_previous, into_next) in rows {
        match current.as_mut() {
            Some(line) if from_previous => {
                line.text.push_str(text);
                line.last_row = index;
                line.ends_mid_line = into_next;
            }
            _ => {
                if let Some(line) = current.take() {
                    lines.push(line);
                }
                current = Some(LogicalLine {
                    first_row: index,
                    last_row: index,
                    text: text.to_owned(),
                    starts_mid_line: from_previous,
                    ends_mid_line: into_next,
                });
            }
        }
    }
    if let Some(line) = current {
        lines.push(line);
    }
    lines
}

/// The `--lines` tail: keep the last `requested` emitted entries and record
/// the honestly counted leading omissions.
#[cfg(test)]
fn apply_tail<T>(entries: &mut Vec<T>, requested: u16) -> ReadTail {
    let omitted = entries.len().saturating_sub(usize::from(requested));
    if omitted > 0 {
        entries.drain(..omitted);
    }
    ReadTail { requested, omitted }
}

/// Project the applied frame into the bounded answer: rows are emitted in
/// frame order until the encoded-text budget would overflow, and every
/// omitted row is counted honestly. The presentation transforms then apply
/// over the emitted rows only — `--source recent-unwrapped` re-presents them as joined
/// logical lines, `--lines` keeps the tail — without touching the bound or
/// the physical-row facts.
#[cfg(any(unix, windows))]
#[cfg(test)]
pub(crate) fn terminal_read_doc(
    terminal: TerminalRow,
    frame: &orchbee_terminal_protocol::TerminalTextFrame,
    presentation: ReadPresentation,
) -> Result<TerminalReadDoc, Failure> {
    let row_count = frame.rows.len();
    let mut budget = READ_TEXT_BYTES;
    let mut rows = Vec::new();
    for row in &frame.rows {
        let mut text = String::new();
        for cell in &row.cells {
            // A spacer tail is already covered by its wide cell; a spacer
            // head or an empty cell renders as one space.
            if cell.width == 2 {
                continue;
            }
            if cell.width == 3 || cell.text.is_empty() {
                text.push(' ');
            } else {
                text.push_str(&cell.text);
            }
        }
        // Trailing cells are grid padding, never content: a blank-only row
        // emits an empty line.
        while text.ends_with(' ') {
            text.pop();
        }
        let encoded =
            serde_json::to_string(&text).map_err(|_| Failure::new(FailureKind::InternalFailure))?;
        if encoded.len() > budget {
            break;
        }
        budget -= encoded.len();
        rows.push(TerminalContentRow {
            index: row.index,
            text,
            // Wire bits: bit 0 is `wrap` (this row continues into the next),
            // bit 1 is `wrap_continuation` (this row continues from the
            // previous); the decoder pairs them across adjacent rows.
            from_previous: row.flags & 2 != 0,
            into_next: row.flags & 1 != 0,
        });
    }
    let doc = TerminalFrameDoc {
        revision: frame.route.revision,
        generation: frame.route.generation.get(),
        sequence: frame.route.sequence.get(),
        alternate_screen: frame.alternate_screen,
        columns: frame.geometry.columns,
        rows: frame.geometry.rows,
        cursor_row: frame.cursor.row,
        cursor_column: frame.cursor.column,
        cursor_visible: frame.cursor.visible,
    };
    let mut doc = TerminalReadDoc {
        terminal,
        frame: doc,
        omitted_rows: row_count - rows.len(),
        rows,
        row_count,
        lines: None,
        line_count: None,
        tail: None,
    };
    if presentation.unwrap {
        let mut lines = join_logical_lines(doc.rows.iter().map(|row| {
            (
                u64::from(row.index),
                row.text.as_str(),
                row.from_previous,
                row.into_next,
            )
        }));
        doc.line_count = Some(lines.len());
        if let Some(requested) = presentation.tail {
            doc.tail = Some(apply_tail(&mut lines, requested));
        }
        doc.lines = Some(lines);
    } else if let Some(requested) = presentation.tail {
        doc.tail = Some(apply_tail(&mut doc.rows, requested));
    }
    Ok(doc)
}

/// The history read bound admitted by the `--rows` grammar: 1..=1000.
#[cfg(test)]
pub(crate) const MAXIMUM_HISTORY_ROWS: u16 = 1000;

/// Project a validated history window into the bounded answer. `window` is
/// the complete Host row window the CLI verified against its request; emitted
/// rows stop when the encoded-text budget would overflow, and `omitted_rows`
/// honestly counts `min(requested, scrollback)` minus the emitted rows —
/// including rows the protocol window cap never reached.
#[cfg(any(unix, windows))]
#[cfg(test)]
#[cfg_attr(
    not(any(windows, target_os = "linux")),
    expect(
        dead_code,
        reason = "only the Linux and Windows terminal read path projects history"
    )
)]
pub(crate) fn terminal_history_doc(
    terminal: TerminalRow,
    frame: &orchbee_terminal_protocol::TerminalTextFrame,
    requested_rows: u16,
    window: Option<&orchbee_terminal_protocol::TerminalTextRowWindow>,
    presentation: ReadPresentation,
) -> Result<TerminalHistoryDoc, Failure> {
    let scrollback_rows = frame.scrollback_rows;
    let screen_rows = frame.geometry.rows;
    let total_rows = scrollback_rows
        .checked_add(u64::from(screen_rows))
        .ok_or_else(|| Failure::new(FailureKind::InternalFailure))?;
    let (start_row, window_rows, window_rows_slice) = match window {
        Some(window) => (window.start_row, window.rows.len(), window.rows.as_slice()),
        None => (0, 0, &[][..]),
    };
    let mut budget = READ_TEXT_BYTES;
    let mut rows = Vec::new();
    for row in window_rows_slice {
        let text = row.text.to_string();
        let encoded =
            serde_json::to_string(&text).map_err(|_| Failure::new(FailureKind::InternalFailure))?;
        if encoded.len() > budget {
            break;
        }
        budget -= encoded.len();
        rows.push(HistoryContentRow {
            index: row.index,
            text,
            from_previous: row.wrap_continuation,
            into_next: row.wrap,
        });
    }
    // Rows the window cap or text budget never emitted still count against
    // the caller's `min(requested, scrollback)` expectation.
    let entitled = u64::from(requested_rows).min(scrollback_rows);
    let omitted_rows = entitled.saturating_sub(u64::try_from(rows.len()).unwrap_or(u64::MAX));
    let mut doc = TerminalHistoryDoc {
        terminal,
        revision: frame.route.revision,
        generation: frame.route.generation.get(),
        alternate_screen: frame.alternate_screen,
        columns: frame.geometry.columns,
        screen_rows,
        scrollback_rows,
        total_rows,
        start_row,
        requested_rows,
        window_rows,
        rows,
        omitted_rows,
        lines: None,
        line_count: None,
        tail: None,
    };
    if presentation.unwrap {
        let mut lines = join_logical_lines(doc.rows.iter().map(|row| {
            (
                row.index,
                row.text.as_str(),
                row.from_previous,
                row.into_next,
            )
        }));
        doc.line_count = Some(lines.len());
        if let Some(requested) = presentation.tail {
            doc.tail = Some(apply_tail(&mut lines, requested));
        }
        doc.lines = Some(lines);
    } else if let Some(requested) = presentation.tail {
        doc.tail = Some(apply_tail(&mut doc.rows, requested));
    }
    Ok(doc)
}

/// The regex-only match detail: a `--regex` hit reports the complete match
/// length, the match text bounded like the excerpt, and whether the observed
/// fragment is an edge fragment — `^`/`$` anchors bound the observed
/// fragment, never unseen text outside it.
#[derive(Clone, Debug)]
pub(crate) struct RegexMatchDetail {
    /// Byte length of the complete match inside the joined fragment; may
    /// exceed the excerpt bound.
    pub(crate) match_length: u64,
    /// The match text itself, bounded to `MAXIMUM_EXCERPT_BYTES` — the
    /// leading slice on a char boundary when the match is longer.
    pub(crate) matched: String,
    /// `true` when `matched` is a prefix of the complete match.
    pub(crate) matched_truncated: bool,
    /// The fragment's first observed row continues a logical line whose
    /// head was never fetched.
    pub(crate) starts_mid_line: bool,
    /// The fragment's last observed row continues into a row that was never
    /// fetched.
    pub(crate) ends_mid_line: bool,
}

/// One hit inside a joined logical line, plus the bounded excerpt that
/// contains the complete match whenever the match fits the excerpt bound.
#[derive(Clone, Debug)]
pub(crate) struct WaitMatch {
    pub(crate) excerpt: String,
    /// `true` when the excerpt is a slice, not the whole observed fragment.
    pub(crate) excerpt_truncated: bool,
    /// Byte offset of the excerpt within the matched logical fragment.
    pub(crate) excerpt_offset: u64,
    /// Byte offset of the match start within the matched logical fragment.
    pub(crate) match_offset: u64,
    /// First and last physical rows the matched logical line spans.
    pub(crate) row_start: u64,
    pub(crate) row_end: u64,
    /// The `--regex` extension members; absent for a literal `--match` hit.
    pub(crate) regex: Option<RegexMatchDetail>,
}

/// The compiled search input `wait-output` matches with: the literal
/// `--match` text, or the `--regex` program compiled once before any effect.
#[cfg(any(unix, windows))]
pub(crate) enum WaitMatcher<'a> {
    Literal(&'a str),
    Regex(&'a regex::Regex),
}

/// The observed-window facts a successful wait reports: the consistent
/// window's own routing and extent, not a frame-ack or revision count.
#[derive(Debug)]
pub(crate) struct WaitObservation {
    pub(crate) matched: WaitMatch,
    pub(crate) revision: u64,
    pub(crate) generation: u64,
    pub(crate) window_start: u64,
    pub(crate) window_rows: u64,
    pub(crate) total_rows: u64,
}

/// `terminal wait-output`: the resolved binding plus the honest match and
/// observation record. Nothing here claims command completion, a new turn,
/// or complete output capture.
#[derive(Debug)]
pub(crate) struct TerminalWaitOutputDoc {
    pub(crate) after: Option<String>,
    pub(crate) terminal: TerminalRow,
    pub(crate) attachment_id: String,
    pub(crate) host_epoch: String,
    pub(crate) matched: WaitMatch,
    pub(crate) revision: u64,
    pub(crate) generation: u64,
    pub(crate) window_start: u64,
    pub(crate) window_rows: u64,
    /// `true` when the byte-capacity clamp — not the requested rows or the
    /// retained total — bound the searched window.
    pub(crate) window_truncated: bool,
    pub(crate) total_rows: u64,
    pub(crate) requested_rows: u16,
    /// Complete validated samples that each completed one match pass,
    /// including source-visible and zero-line samples without a row read.
    pub(crate) observations: u64,
    pub(crate) timeout_ms: Option<u32>,
    pub(crate) selection: Option<crate::invocation::OutputSelection>,
    pub(crate) elapsed_ms: u64,
}

/// The match excerpt bound: at most this many UTF-8 bytes. It always
/// contains a complete `--match` literal; a `--regex` match may exceed it,
/// in which case the excerpt leads with the match's start and the extended
/// members carry the truth.
pub(crate) const MAXIMUM_EXCERPT_BYTES: usize = 4096;

/// Join every wrap-compatible row pair into logical fragments — the decoder
/// already proved `wrap`/`wrap_continuation` agree on every adjacent pair —
/// then find the first fragment the matcher hits. A fragment boundary is a
/// row's own `wrap_continuation` bit, never accumulated-text emptiness, so
/// empty logical lines are observed and matchable (`^$` included). Window
/// edges are reported honestly: a fragment that begins or ends inside a
/// wrapped line marks `starts_mid_line`/`ends_mid_line` on a regex hit, and
/// `^`/`$` anchor at the observed fragment edges only.
#[cfg(any(unix, windows))]
#[cfg(test)]
pub(crate) fn match_window(
    window: &orchbee_terminal_protocol::TerminalTextRowWindow,
    matcher: &WaitMatcher<'_>,
) -> Option<WaitMatch> {
    match_rows(
        window.rows.iter().map(|row| {
            (
                row.index,
                row.text.as_ref(),
                row.wrap_continuation,
                row.wrap,
            )
        }),
        matcher,
        true,
    )
}

#[cfg(any(unix, windows))]
pub(super) fn match_rows<'a>(
    rows: impl IntoIterator<Item = (u64, &'a str, bool, bool)>,
    matcher: &WaitMatcher<'_>,
    join_soft_wraps: bool,
) -> Option<WaitMatch> {
    let mut text = String::new();
    let mut row_start = 0_u64;
    let mut row_end = 0_u64;
    let mut starts_mid_line = false;
    let mut ends_mid_line = false;
    // A fragment is accumulating whenever `open` holds — independent of
    // whether the joined text is empty.
    let mut open = false;
    for (index, content, from_previous, into_next) in rows {
        if open && !(join_soft_wraps && from_previous) {
            // A hard boundary completes the previous logical fragment; it is
            // matched before the new one accumulates.
            if let Some(matched) = match_line(
                &text,
                row_start,
                row_end,
                starts_mid_line,
                ends_mid_line,
                matcher,
            ) {
                return Some(matched);
            }
            text.clear();
            open = false;
        }
        if !open {
            // A hard boundary — or a window opening mid-line on a
            // continuation fragment — starts the observed fragment here.
            row_start = index;
            starts_mid_line = from_previous;
            open = true;
        }
        text.push_str(content);
        row_end = index;
        // Preserve original edge facts even when physical-source matching
        // deliberately separates two wrap-compatible rows.
        ends_mid_line = into_next;
    }
    if open {
        return match_line(
            &text,
            row_start,
            row_end,
            starts_mid_line,
            ends_mid_line,
            matcher,
        );
    }
    None
}

/// The first hit of `matcher` inside one observed logical fragment — the
/// literal substring position, or the regex engine's leftmost match — plus
/// the bounded excerpt around it. Offsets are UTF-8 byte offsets into the
/// joined fragment, not terminal columns.
#[cfg(any(unix, windows))]
fn match_line(
    text: &str,
    row_start: u64,
    row_end: u64,
    starts_mid_line: bool,
    ends_mid_line: bool,
    matcher: &WaitMatcher<'_>,
) -> Option<WaitMatch> {
    let (offset, match_len) = match matcher {
        WaitMatcher::Literal(pattern) => text.find(pattern).map(|found| (found, pattern.len())),
        WaitMatcher::Regex(regex) => regex.find(text).map(|hit| (hit.start(), hit.len())),
    }?;
    let (excerpt, truncated, excerpt_offset) = match_excerpt(text, offset, match_len);
    Some(WaitMatch {
        excerpt,
        excerpt_truncated: truncated,
        excerpt_offset,
        match_offset: u64::try_from(offset).unwrap_or(u64::MAX),
        row_start,
        row_end,
        regex: match matcher {
            WaitMatcher::Literal(_) => None,
            WaitMatcher::Regex(_) => {
                let (matched, matched_truncated) = bounded_match(text, offset, match_len);
                Some(RegexMatchDetail {
                    match_length: u64::try_from(match_len).unwrap_or(u64::MAX),
                    matched,
                    matched_truncated,
                    starts_mid_line,
                    ends_mid_line,
                })
            }
        },
    })
}

/// The match text bounded to the excerpt budget: the complete match when it
/// fits, else its leading slice on a char boundary plus the truncation flag.
/// Never subtracts past the bound — an oversized match yields a prefix, not
/// an underflow.
#[cfg(any(unix, windows))]
fn bounded_match(line: &str, match_start: usize, match_len: usize) -> (String, bool) {
    if match_len <= MAXIMUM_EXCERPT_BYTES {
        return (line[match_start..match_start + match_len].to_owned(), false);
    }
    let mut end = match_start + MAXIMUM_EXCERPT_BYTES;
    while !line.is_char_boundary(end) {
        end -= 1;
    }
    (line[match_start..end].to_owned(), true)
}

/// A ≤4096-byte slice of `line` covering the match at
/// `match_start..match_start+match_len`, on UTF-8 boundaries: a match that
/// fits is centered inside the budget, and the window re-anchors on the
/// match when a tail hit would otherwise lose bytes to boundary alignment.
/// A match longer than the budget cannot sit inside the excerpt — the
/// excerpt then leads with the match's own start instead of claiming the
/// whole. No code point is ever split.
#[cfg(any(unix, windows))]
fn match_excerpt(line: &str, match_start: usize, match_len: usize) -> (String, bool, u64) {
    if line.len() <= MAXIMUM_EXCERPT_BYTES {
        return (line.to_owned(), false, 0);
    }
    if match_len > MAXIMUM_EXCERPT_BYTES {
        // Over-budget match: the excerpt is the slice leading with the
        // match's start — a prefix of the match, explicitly truncated.
        let mut end = match_start + MAXIMUM_EXCERPT_BYTES;
        if end > line.len() {
            end = line.len();
        }
        while !line.is_char_boundary(end) {
            end -= 1;
        }
        return (
            line[match_start..end].to_owned(),
            true,
            u64::try_from(match_start).unwrap_or(u64::MAX),
        );
    }
    let match_end = match_start + match_len;
    let context = (MAXIMUM_EXCERPT_BYTES - match_len) / 2;
    let mut start = match_start.saturating_sub(context);
    while !line.is_char_boundary(start) {
        start -= 1;
    }
    let mut end = start + MAXIMUM_EXCERPT_BYTES;
    if end > line.len() {
        end = line.len();
        start = end - MAXIMUM_EXCERPT_BYTES;
        while !line.is_char_boundary(start) {
            start += 1;
        }
    } else {
        while !line.is_char_boundary(end) {
            end -= 1;
        }
        if end < match_end {
            // The match touches the aligned end; re-anchor on its boundary.
            end = match_end;
            start = end - MAXIMUM_EXCERPT_BYTES;
            while !line.is_char_boundary(start) {
                start += 1;
            }
        }
    }
    (
        line[start..end].to_owned(),
        true,
        u64::try_from(start).unwrap_or(u64::MAX),
    )
}

/// The run facts a wait answer reports beyond the matched window: how many
/// consistent reads completed a match pass, what the caller asked for, and
/// how long the whole wait took.
#[derive(Clone, Copy, Debug)]
pub(crate) struct WaitReport {
    pub(crate) observations: u64,
    pub(crate) requested_rows: u16,
    pub(crate) timeout_ms: Option<u32>,
    pub(crate) elapsed_ms: u64,
}

/// Project the confirmed observation into the answer document; every field
/// already carries validated transport facts, so the projection itself
/// cannot fail.
#[cfg(any(unix, windows))]
pub(crate) fn terminal_wait_output_doc(
    terminal: TerminalRow,
    attachment: orchbee_terminal_protocol::AttachmentId,
    epoch: orchbee_terminal_protocol::HostEpoch,
    observed: WaitObservation,
    report: WaitReport,
) -> TerminalWaitOutputDoc {
    TerminalWaitOutputDoc {
        after: None,
        terminal,
        selection: None,
        attachment_id: attachment.to_text(),
        host_epoch: epoch.to_text(),
        matched: observed.matched,
        revision: observed.revision,
        generation: observed.generation,
        window_start: observed.window_start,
        window_rows: observed.window_rows,
        window_truncated: observed.window_rows
            < u64::from(report.requested_rows).min(observed.total_rows),
        total_rows: observed.total_rows,
        requested_rows: report.requested_rows,
        observations: report.observations,
        timeout_ms: report.timeout_ms,
        elapsed_ms: report.elapsed_ms,
    }
}

/// Every panel id inside one panel tree, in canonical traversal order — the
/// complete candidate set a `panel` operand resolves over within that scope.
pub(crate) fn panel_ids_in(node: &PanelNode) -> Vec<&WorkbenchPanelId> {
    fn collect<'a>(node: &'a PanelNode, ids: &mut Vec<&'a WorkbenchPanelId>) {
        match node {
            PanelNode::Panel(panel) => ids.push(&panel.panel_id),
            PanelNode::Split { children, .. } => {
                for slot in children.iter() {
                    collect(&slot.node, ids);
                }
            }
        }
    }
    let mut ids = Vec::new();
    collect(node, &mut ids);
    ids
}

/// Every panel id with its owning context and tab, in canonical traversal
/// order — the complete candidate set for globally scoped `panel` operands.
pub(crate) fn panel_entries(
    snapshot: &Snapshot,
) -> Vec<(&WorkbenchPanelId, &TerminalContext, &Tab)> {
    let mut entries = Vec::new();
    for context in &snapshot.terminal_contexts {
        for tab in &context.tabs {
            for panel_id in panel_ids_in(&tab.root) {
                entries.push((panel_id, context, tab));
            }
        }
    }
    entries
}

/// One bound terminal row resolved by typed identity or `terminal:0x<hex>`
/// over the snapshot's complete bound set. Panels and terminals admit no
/// labels, so a `Label` target is parser-impossible and stays a defensive
/// internal failure rather than a silent empty match.
pub(crate) fn terminal_select(
    snapshot: &Snapshot,
    target: &Target,
) -> Result<TerminalRow, Failure> {
    if let Target::TerminalOrPanelId(id) = target {
        let terminal = terminal_rows(snapshot)
            .into_iter()
            .find(|row| &row.terminal_id == id);
        let panel_exists = panel_entries(snapshot)
            .iter()
            .any(|(panel, _, _)| panel.as_str() == id);
        if !panel_exists {
            return terminal.ok_or_else(|| not_found(Resource::Terminal, target));
        }
        let panel = primary_terminal(snapshot, &Target::Id(id.clone()));
        return match (terminal, panel) {
            (None, result) => result,
            (Some(terminal), Ok(primary)) if terminal.terminal_id == primary.terminal_id => {
                Ok(terminal)
            }
            (Some(terminal), panel) => {
                let other = panel.map_or_else(|_| id.clone(), |row| row.terminal_id);
                let mut failure = ambiguous(
                    Resource::Terminal,
                    target,
                    vec![terminal.terminal_id, other],
                );
                failure.candidate_display(
                    [
                        crate::invocation::handles::stable("terminal", &[id]),
                        crate::invocation::handles::stable("panel", &[id]),
                    ]
                    .concat(),
                );
                Err(failure)
            }
        };
    }
    if matches!(target, Target::Selector(handle) if handle.starts_with("panel:")) {
        return primary_terminal(snapshot, target);
    }
    if let Target::Label(_) = target {
        return Err(Failure::new(FailureKind::InternalFailure));
    }
    let rows = terminal_rows(snapshot);
    resolve_or_fail(
        rows.iter().map(|row| (row.terminal_id.as_str(), "", row)),
        target,
        Resource::Terminal,
    )
    .cloned()
}

/// The bound main terminal of the one terminal the Panel `target` names stands for.
fn primary_terminal(snapshot: &Snapshot, target: &Target) -> Result<TerminalRow, Failure> {
    let found = panel_terminal(snapshot, target)?;
    let presentation = &found.terminal.primary_presentation.presentation_id;
    terminal_rows(snapshot)
        .into_iter()
        .find(|row| {
            row.panel_id == found.located.panel.panel_id.as_str()
                && row.presentation_id == presentation.as_str()
        })
        .ok_or_else(|| not_found(Resource::Terminal, target))
}

/// A query result document whose owner composes the machine body and renders the human text.
/// The result model sees only this interface, so document owners, which build on result values,
/// never become its dependencies.
pub(crate) trait OwnedDocument: std::fmt::Debug {
    /// The machine `result` body.
    fn result(&self) -> Value;
    /// The human text for `command`.
    fn render(
        &self,
        out: &mut super::output::Bounded,
        command: &QueryCommand,
        locale: crate::localization::Locale,
    ) -> Result<(), super::output::TooLarge>;
}

#[derive(Debug)]
pub(crate) enum Projection {
    WorkbenchQuery(Box<dyn OwnedDocument>),
    Status(StatusDoc),
    /// The typed `listed` outcome, verbatim from the wire.
    AgentList(AgentListOutcome),
    UnifiedAgentList(Box<dyn OwnedDocument>),
    UnifiedAgentInspection(Box<dyn OwnedDocument>),
    /// The typed `found` outcome, verbatim from the wire, with the Explain read's derived
    /// explanation when a machine document asked for it.
    AgentGet {
        outcome: AgentGetOutcome,
        explanation: Option<Box<orchbee_agent_observation_protocol::AgentSessionExplanation>>,
    },
    AgentInspection(Box<AgentInspectionDoc>),
    AgentTerminalInspection {
        client_view: Option<terminal_agent::ClientAttention>,
        /// The selected Client does not read Agent attention.
        client_unsupported: bool,
        binding: orchbee_agent_observation_protocol::AgentLaunchBinding,
        terminal: Value,
        semantic: terminal_agent::TerminalAgentRead,
    },
    /// The `agent wait` matched answer: the satisfying session detail
    /// verbatim plus the requested-order matched conditions and the
    /// effective wait echo.
    AgentWait(AgentWaitDoc),
    AgentTerminalWait(Box<terminal_agent::Matched>),
    ProjectList(Vec<ProjectRow>),
    ProjectGet(ProjectDoc),
    WorkspaceList(Vec<WorkspaceRow>),
    WorkspaceGet(WorkspaceDoc),
    TabList(Vec<TabRow>),
    TabGet(TabDoc),
    PanelList(Vec<PanelRow>),
    /// Boxed: a Panel document holds its terminal's rows inline.
    PanelGet(Box<PanelDoc>),
    /// The fresh process sample and the Server's identity result for the same Terminal.
    PanelProcessInfo(PanelProcessInfoDoc),
    TerminalList(TerminalListDocument),
    TerminalGet(TerminalGetDoc),
    TerminalOutput(Box<dyn OwnedDocument>),
    #[cfg(test)]
    TerminalRead(TerminalReadDoc),
    #[cfg(test)]
    #[cfg_attr(
        not(any(windows, target_os = "linux")),
        expect(
            dead_code,
            reason = "only the Linux and Windows terminal read path projects history"
        )
    )]
    TerminalHistory(TerminalHistoryDoc),
    TerminalWaitOutput(TerminalWaitOutputDoc),
    /// The `worktree list` answer: the registered directory identity plus the
    /// observed Git entries, exactly as the workbench response carried them.
    WorktreeList(WorktreeListDoc),
    /// The `launch-profile list`/`get` answer: the catalog-private revision
    /// plus either the whole catalog or the single resolved entry, exactly
    /// as the Server settled them under its lock.
    LaunchProfileCatalog(LaunchProfileCatalogDoc),
    ApiSnapshot(Value),
}

/// The `agent wait` result body: the satisfying `sessionDetail` verbatim,
/// the matched conditions in the caller's requested order, and the
/// effective wait parameters plus honest observation accounting — the
/// poll that matched is the one `source.requestId` names.
#[derive(Debug)]
pub(crate) struct AgentWaitDoc {
    pub(crate) matched: Vec<AgentWaitCondition>,
    pub(crate) revision: AgentSafeInteger,
    pub(crate) session: Box<AgentSessionDetail>,
    pub(crate) history: Option<AgentWaitHistory>,
    pub(crate) until: Vec<AgentWaitCondition>,
    pub(crate) after_revision: Option<AgentSafeInteger>,
    pub(crate) timeout_ms: Option<u32>,
    pub(crate) observations: u64,
    pub(crate) elapsed_ms: u64,
}

/// Present only when the execution owner observes contiguous change history.
/// A sampled wait omits these fields rather than claiming historical evidence.
#[derive(Debug)]
pub(crate) struct AgentWaitHistory {
    pub(crate) matched_change: Option<orchbee_agent_observation_protocol::AgentChange>,
    pub(crate) client: Option<Box<AgentClientViewDoc>>,
}

#[derive(Debug)]
pub(crate) struct AgentManagementDoc {
    pub(crate) source: Value,
    pub(crate) revision: AgentSafeInteger,
    pub(crate) management: orchbee_agent_observation_protocol::AgentManagement,
}

impl AgentManagementDoc {
    fn document(&self) -> Value {
        json!({"source":self.source,"revision":self.revision,"state":self.management})
    }
}

#[derive(Debug)]
pub(crate) struct AgentInspectionDoc {
    pub(crate) revision: AgentSafeInteger,
    pub(crate) session: Box<AgentSessionDetail>,
    pub(crate) client: Option<Box<AgentClientViewDoc>>,
    /// The selected Client does not read Agent attention.
    pub(crate) client_unsupported: bool,
    pub(crate) runtime: AgentRuntimeDoc,
    pub(crate) terminal: Option<Value>,
    pub(crate) management: AgentManagementDoc,
}

#[derive(Debug)]
pub(crate) enum AgentRuntimeDoc {
    Unavailable(&'static str),
    Observed {
        source: Value,
        processes: Box<PanelProcessInfoDoc>,
        prompt_ready: bool,
    },
}
impl AgentRuntimeDoc {
    fn document(&self) -> Value {
        match self {
            Self::Unavailable(reason) => json!({"kind":"unavailable","reason":reason}),
            Self::Observed {
                source,
                processes,
                prompt_ready,
            } => {
                json!({"kind":"observed","source":source,"processInfo":panel_process_result(processes),"promptReady":prompt_ready})
            }
        }
    }
}

/// The `worktree list` result body. `path` is the registered Workbench
/// directory — distinct from each entry's observed `worktreePath`.
#[derive(Clone, Debug)]
pub(crate) struct WorktreeListDoc {
    pub(crate) directory_id: String,
    pub(crate) path: String,
    pub(crate) entries: Vec<WorktreeEntry>,
}

/// The `launch-profile` catalog answer body: the catalog-private revision
/// the Server resolved under, plus the settled selection.
#[derive(Clone, Debug)]
pub(crate) struct LaunchProfileCatalogDoc {
    pub(crate) catalog_revision: LaunchProfileCatalogRevision,
    pub(crate) selection: LaunchProfileCatalogSelection,
}

/// `list` carries every retained entry; `get` carries the single resolved
/// one — both verbatim wire entries, never re-resolved client-side.
#[derive(Clone, Debug)]
pub(crate) enum LaunchProfileCatalogSelection {
    List(Vec<LaunchProfileEntry>),
    Profile(LaunchProfileEntry),
}

/// A terminal Agent's detection-rule evaluation as `agent get` carries it in `result.detection`.
/// An evaluation from a bundled manifest names no manifest file, which the document says as null.
pub(super) fn agent_detection(
    terminal: &orchbee_workbench_protocol::TerminalAgentExplanation,
) -> Value {
    let mut terminal = json!(terminal);
    if let Some(explanation) = terminal["explanation"].as_object_mut() {
        explanation.entry("manifest").or_insert(Value::Null);
    }
    terminal
}

pub(super) fn panel_process_result(doc: &PanelProcessInfoDoc) -> Value {
    let foreground = doc.foreground();
    json!({
        "terminal": terminal_row_json(&doc.terminal),
        "scope": "windows-job",
        "rootPid": doc.info.root_pid,
        "foreground": {
            "kind": foreground.selection.as_str(),
            "pid": foreground.pid,
            "providerId": foreground.provider,
        },
        "processes": super::processes::interpret(&doc.info).iter().map(|row| {
            let process = row.facts;
            json!({
            "pid": process.pid,
            "parentPid": process.parent_pid,
            "creationTime": process.creation_time.to_string(),
            "image": process.image,
            "commandLine": process.command_line,
            "currentDirectory": process.current_directory,
            "argv": row.argv,
            "providerId": row.provider,
        })}).collect::<Vec<_>>(),
    })
}

impl Projection {
    /// The `result` member of the machine envelope.
    pub(crate) fn result(&self) -> Value {
        match self {
            Self::WorkbenchQuery(doc) => doc.result(),
            // Preserve source facts while using the same current public row shape.
            Self::AgentList(outcome) => shape::canonical_list(outcome),
            Self::UnifiedAgentList(doc) | Self::UnifiedAgentInspection(doc) => doc.result(),
            Self::AgentGet {
                outcome,
                explanation,
            } => {
                let mut result =
                    json!({"kind":"projected","agent":{"kind":"unsupported"},"inspection":outcome});
                result["explanation"] = json!(explanation);
                result
            }
            Self::AgentTerminalInspection {
                binding,
                terminal,
                semantic,
                client_view,
                client_unsupported,
            } => {
                let mut doc = json!({
                "kind":"terminal-found", "target":{"kind":"terminal","binding":binding},
                "terminal":terminal, "semantic":semantic.document(),
                });
                doc["clientView"] = match client_view {
                    Some(view) => view.document(),
                    None if *client_unsupported => json!({"kind":"unsupported"}),
                    None => Value::Null,
                };
                doc
            }
            Self::AgentInspection(doc) => {
                let mut result = json!({"kind":"found","revision":doc.revision,"session":doc.session,"runtime":doc.runtime.document(),"management":doc.management.document()});
                result["terminal"] = json!(doc.terminal);
                result["client"] = match &doc.client {
                    Some(client) => client.document(),
                    None if doc.client_unsupported => json!({"kind":"unsupported"}),
                    None => Value::Null,
                };
                result
            }
            Self::AgentWait(doc) => {
                // The wait echo carries every effective parameter the poll
                // ran under — the condition list in requested order, the
                // nullable fence, and the honest accounting.
                let mut wait = Map::new();
                wait.insert(
                    "until".to_owned(),
                    json!(
                        doc.until
                            .iter()
                            .map(|condition| condition.as_str())
                            .collect::<Vec<_>>()
                    ),
                );
                wait.insert("afterRevision".to_owned(), json!(doc.after_revision));
                wait.insert("timeoutMs".to_owned(), json!(doc.timeout_ms));
                wait.insert("observations".to_owned(), json!(doc.observations));
                wait.insert("elapsedMs".to_owned(), json!(doc.elapsed_ms));
                let mut result = json!({
                    "matchedConditions": doc
                        .matched
                        .iter()
                        .map(|condition| condition.as_str())
                        .collect::<Vec<_>>(),
                    "revision": doc.revision,
                    "session": doc.session,
                    "wait": Value::Object(wait),
                });
                if let Some(history) = &doc.history {
                    result["matchedChange"] = json!(history.matched_change);
                    if let Some(client) = &history.client {
                        result["client"] = client.document();
                    }
                }
                result
            }
            Self::AgentTerminalWait(doc) => doc.waited_document(),
            Self::Status(doc) => {
                let mut result = json!({
                "session": {
                    "reachable": true,
                    "sessionId": doc.session_id,
                    "revision": doc.revision,
                },
                "counts": {
                    "projects": doc.projects,
                    "workspaces": doc.workspaces,
                    "tabs": doc.tabs,
                    "panels": doc.panels,
                    "boundTerminals": doc.bound_terminals,
                },
                "worker": {
                    "status": "unknown",
                    "reason": "not-in-workbench-snapshot",
                },
                "server": doc.server.as_ref().map_or_else(
                    || json!({"kind": "unsupported"}),
                    super::runtime_status::processes_document,
                ),
                });
                if let Some(state) = doc.terminal_runtime {
                    result["terminalRuntime"] = json!(state);
                }
                if let Some(machines) = &doc.terminal_machines {
                    result["terminalMachines"] = machines
                        .iter()
                        .map(|machine| {
                            json!({
                                "machine": machine.machine,
                                "label": machine.label,
                                "state": machine.state,
                            })
                        })
                        .collect();
                }
                result
            }
            Self::ProjectList(rows) => json!({
                "projects": rows
                    .iter()
                    .map(|row| {
                        json!({
                            "projectId": row.project_id,
                            "label": row.label,
                            "directoryCount": row.directory_count,
                            "workspaceCount": row.workspace_count,
                        })
                    })
                    .collect::<Vec<_>>(),
            }),
            Self::ProjectGet(doc) => json!({
                "project": {
                    "projectId": doc.row.project_id,
                    "label": doc.row.label,
                    "directories": doc
                        .directories
                        .iter()
                        .map(|directory| {
                            json!({
                                "directoryId": directory.directory_id,
                                "workerId": directory.worker_id,
                                "path": directory.path,
                            })
                        })
                        .collect::<Vec<_>>(),
                    "workspaces": doc
                        .workspaces
                        .iter()
                        .map(|workspace| {
                            json!({
                                "workspaceId": workspace.workspace_id,
                                "label": workspace.label,
                            })
                        })
                        .collect::<Vec<_>>(),
                },
            }),
            // The close read outcome is the single serialization truth — the
            // retained record answers verbatim, tombstone included.
            Self::WorkspaceList(rows) => json!({
                "workspaces": rows.iter().map(workspace_row_json).collect::<Vec<_>>(),
            }),
            Self::WorkspaceGet(doc) => {
                let mut workspace = match workspace_row_json(&doc.row) {
                    Value::Object(object) => object,
                    _ => unreachable!("workspace rows always encode as objects"),
                };
                workspace.insert(
                    "tabs".to_owned(),
                    json!(
                        doc.tabs
                            .iter()
                            .map(|tab| {
                                json!({
                                    "tabId": tab.tab_id,
                                    "label": tab.label,
                                    "terminalContextId": tab.terminal_context_id,
                                })
                            })
                            .collect::<Vec<_>>()
                    ),
                );
                json!({ "workspace": workspace })
            }
            Self::TabList(rows) => json!({
                "tabs": rows.iter().map(tab_row_json).collect::<Vec<_>>(),
            }),
            Self::TabGet(doc) => {
                let mut tab = match tab_row_json(&doc.row) {
                    Value::Object(object) => object,
                    _ => unreachable!("tab rows always encode as objects"),
                };
                tab.insert("root".to_owned(), doc.root.clone());
                json!({ "tab": tab })
            }
            Self::PanelList(rows) => json!({
                "panels": rows
                    .iter()
                    .map(|row| {
                        json!({
                            "panelId": row.panel_id,
                            "workspaceId": row.workspace_id,
                            "label": row.label,
                            "customLabel": row.custom_label,
                            "displayLabel": row.display_label,
                            "tabId": row.tab_id,
                            "terminalContextId": row.terminal_context_id,
                            "primaryPresentationId": row.primary_presentation_id,
                            "presentationCount": row.presentation_count,
                            "primaryTerminalId": row.primary_terminal_id,
                            "primaryUnavailableDirectory": row.primary_unavailable_directory,
                            "content": content_json(&row.content, false),
                        })
                    })
                    .collect::<Vec<_>>(),
            }),
            Self::PanelProcessInfo(doc) => {
                let mut result = panel_process_result(doc);
                result["identity"] = json!(doc.server.identity);
                result
            }
            Self::PanelGet(doc) => json!({
                "panel": {
                    "panelId": doc.row.panel_id,
                    "tabId": doc.row.tab_id,
                    "context": context_json(&doc.context),
                    "slotPath": doc.slot_path,
                    "primaryPresentation": doc.primary_presentation.as_ref().map(presentation_json),
                    "childPresentations": doc
                        .child_presentations
                        .iter()
                        .map(presentation_json)
                        .collect::<Vec<_>>(),
                    "content": content_json(&doc.row.content, true),
                },
            }),
            Self::TerminalList(doc) => json!({
                "terminals": doc
                    .rows
                    .iter()
                    .enumerate()
                    .map(|(index, row)| terminal_list_row_json(row, doc.details.get(index)))
                    .collect::<Vec<_>>(),
            }),
            Self::TerminalGet(doc) => {
                // `terminal` keeps the shared routing row and gains `launch`
                // inside it — only this document nests the retained fact.
                // `launchProfile` is its sibling: emitted exactly when the
                // launch named a profile, never for explicit/default launches.
                let mut terminal = terminal_row_json(&doc.terminal);
                if let Value::Object(members) = &mut terminal {
                    members.insert("launch".to_owned(), launch_fact_json(&doc.launch));
                    members.insert("launchSelection".to_owned(), json!(doc.launch_selection));
                    members.insert("launchProfile".to_owned(), doc.launch_profile.as_ref().map_or(Value::Null, |provenance| json!({
                        "profileId": provenance.profile_id(), "catalogRevision": provenance.catalog_revision().to_string()
                    })));
                }
                json!({ "terminal": terminal })
            }
            Self::TerminalOutput(doc) => doc.result(),
            #[cfg(test)]
            Self::TerminalRead(doc) => {
                let mut content = Map::from_iter(
                    ["rows", "lines", "lineCount", "tail"].map(|key| (key.to_owned(), Value::Null)),
                );
                // `--source recent-unwrapped` emits joined `lines` in place of `rows`; both
                // shapes keep the physical `rowCount` and the fetch-bound
                // `omittedRows` facts, and `--lines` adds its own `tail`
                // accounting — presentation omission is never folded into
                // `omittedRows`.
                match &doc.lines {
                    Some(lines) => {
                        content.insert(
                            "lines".to_owned(),
                            json!(
                                lines
                                    .iter()
                                    .map(|line| {
                                        json!({
                                            "firstRow": line.first_row,
                                            "lastRow": line.last_row,
                                            "text": line.text,
                                            "startsMidLine": line.starts_mid_line,
                                            "endsMidLine": line.ends_mid_line,
                                        })
                                    })
                                    .collect::<Vec<_>>()
                            ),
                        );
                        content.insert("lineCount".to_owned(), json!(doc.line_count));
                    }
                    None => {
                        content.insert(
                            "rows".to_owned(),
                            json!(
                                doc.rows
                                    .iter()
                                    .map(|row| {
                                        json!({
                                            "index": row.index,
                                            "text": row.text,
                                            "continuation": {
                                                "fromPrevious": row.from_previous,
                                                "intoNext": row.into_next,
                                            },
                                        })
                                    })
                                    .collect::<Vec<_>>()
                            ),
                        );
                    }
                }
                content.insert("rowCount".to_owned(), json!(doc.row_count));
                if let Some(tail) = &doc.tail {
                    content.insert(
                        "tail".to_owned(),
                        json!({
                            "requested": tail.requested,
                            "omitted": tail.omitted,
                            "entries": if doc.lines.is_some() { "lines" } else { "rows" },
                        }),
                    );
                }
                content.insert("truncated".to_owned(), json!(doc.omitted_rows > 0));
                content.insert("omittedRows".to_owned(), json!(doc.omitted_rows));
                content.insert(
                    "limits".to_owned(),
                    json!({
                        "rows": MAXIMUM_FRAME_ROWS,
                        "textBytes": READ_TEXT_BYTES,
                    }),
                );
                json!({
                    "terminal": terminal_row_json(&doc.terminal),
                    "frame": {
                        "revision": doc.frame.revision.to_string(),
                        "generation": doc.frame.generation.to_string(),
                        "sequence": doc.frame.sequence.to_string(),
                        "alternateScreen": doc.frame.alternate_screen,
                        "geometry": {
                            "columns": doc.frame.columns,
                            "rows": doc.frame.rows,
                        },
                        "cursor": {
                            "row": doc.frame.cursor_row,
                            "column": doc.frame.cursor_column,
                            "visible": doc.frame.cursor_visible,
                        },
                    },
                    "content": Value::Object(content),
                })
            }
            #[cfg(test)]
            Self::TerminalHistory(doc) => {
                let mut content = Map::from_iter(
                    ["rows", "lines", "lineCount", "tail"].map(|key| (key.to_owned(), Value::Null)),
                );
                match &doc.lines {
                    Some(lines) => {
                        // History row indexes are u64 — decimal strings like
                        // every large coordinate in a machine document.
                        content.insert(
                            "lines".to_owned(),
                            json!(
                                lines
                                    .iter()
                                    .map(|line| {
                                        json!({
                                            "firstRow": line.first_row.to_string(),
                                            "lastRow": line.last_row.to_string(),
                                            "text": line.text,
                                            "startsMidLine": line.starts_mid_line,
                                            "endsMidLine": line.ends_mid_line,
                                        })
                                    })
                                    .collect::<Vec<_>>()
                            ),
                        );
                        content.insert("lineCount".to_owned(), json!(doc.line_count));
                    }
                    None => {
                        content.insert(
                            "rows".to_owned(),
                            json!(
                                doc.rows
                                    .iter()
                                    .map(|row| {
                                        json!({
                                            "index": row.index.to_string(),
                                            "text": row.text,
                                            "continuation": {
                                                "fromPrevious": row.from_previous,
                                                "intoNext": row.into_next,
                                            },
                                        })
                                    })
                                    .collect::<Vec<_>>()
                            ),
                        );
                    }
                }
                content.insert("rowCount".to_owned(), json!(doc.rows.len()));
                if let Some(tail) = &doc.tail {
                    content.insert(
                        "tail".to_owned(),
                        json!({
                            "requested": tail.requested,
                            "omitted": tail.omitted,
                            "entries": if doc.lines.is_some() { "lines" } else { "rows" },
                        }),
                    );
                }
                content.insert("truncated".to_owned(), json!(doc.omitted_rows > 0));
                content.insert("omittedRows".to_owned(), json!(doc.omitted_rows));
                content.insert(
                    "limits".to_owned(),
                    json!({
                        "rows": MAXIMUM_HISTORY_ROWS,
                        "textBytes": READ_TEXT_BYTES,
                    }),
                );
                json!({
                    "terminal": terminal_row_json(&doc.terminal),
                    "history": {
                        "revision": doc.revision.to_string(),
                        "generation": doc.generation.to_string(),
                        "alternateScreen": doc.alternate_screen,
                        "columns": doc.columns,
                        "screenRows": doc.screen_rows,
                        "scrollbackRows": doc.scrollback_rows.to_string(),
                        "totalRows": doc.total_rows.to_string(),
                        "startRow": doc.start_row.to_string(),
                        "requestedRows": doc.requested_rows,
                        "windowRows": doc.window_rows,
                    },
                    "content": Value::Object(content),
                })
            }
            Self::TerminalWaitOutput(doc) => {
                // Regex-only observations are explicit nulls for a literal match.
                let mut matched = Map::from_iter([
                    ("excerpt".to_owned(), json!(doc.matched.excerpt)),
                    (
                        "excerptTruncated".to_owned(),
                        json!(doc.matched.excerpt_truncated),
                    ),
                    (
                        "excerptOffset".to_owned(),
                        json!(doc.matched.excerpt_offset.to_string()),
                    ),
                    (
                        "matchOffset".to_owned(),
                        json!(doc.matched.match_offset.to_string()),
                    ),
                    (
                        "rowStart".to_owned(),
                        json!(doc.matched.row_start.to_string()),
                    ),
                    ("rowEnd".to_owned(), json!(doc.matched.row_end.to_string())),
                    ("revision".to_owned(), json!(doc.revision.to_string())),
                    ("generation".to_owned(), json!(doc.generation.to_string())),
                ]);
                matched.insert("patternKind".to_owned(), json!("literal"));
                for key in [
                    "matchLength",
                    "matched",
                    "matchedTruncated",
                    "startsMidLine",
                    "endsMidLine",
                ] {
                    matched.insert(key.to_owned(), Value::Null);
                }
                if let Some(regex) = &doc.matched.regex {
                    matched.insert("patternKind".to_owned(), json!("regex"));
                    matched.insert(
                        "matchLength".to_owned(),
                        json!(regex.match_length.to_string()),
                    );
                    matched.insert("matched".to_owned(), json!(regex.matched));
                    matched.insert(
                        "matchedTruncated".to_owned(),
                        json!(regex.matched_truncated),
                    );
                    matched.insert("startsMidLine".to_owned(), json!(regex.starts_mid_line));
                    matched.insert("endsMidLine".to_owned(), json!(regex.ends_mid_line));
                }
                let mut result = json!({
                    "terminal": terminal_row_json(&doc.terminal),
                    "matched": true,
                    "selection": null,
                    "match": Value::Object(matched),
                    "observed": {
                        "attachmentId": doc.attachment_id,
                        "hostEpoch": doc.host_epoch,
                        "completedObservations": doc.observations,
                        "windowStart": doc.window_start.to_string(),
                        "windowRows": doc.window_rows.to_string(),
                        "windowTruncated": doc.window_truncated,
                        "totalRows": doc.total_rows.to_string(),
                        "requestedRows": doc.requested_rows,
                        "timeoutMs": doc.timeout_ms,
                        "elapsedMs": doc.elapsed_ms,
                    },
                });
                if let Some(selection) = doc.selection {
                    result["selection"] =
                        json!({ "source": selection.source.token(), "lines": selection.lines });
                }
                result["after"] = json!(doc.after);
                result
            }
            Self::WorktreeList(doc) => json!({
                "directoryId": doc.directory_id,
                "path": doc.path,
                "worktrees": doc
                    .entries
                    .iter()
                    .map(worktree_entry_json)
                    .collect::<Vec<_>>(),
            }),
            Self::LaunchProfileCatalog(doc) => {
                let catalog_revision = doc.catalog_revision.to_string();
                match &doc.selection {
                    LaunchProfileCatalogSelection::List(entries) => json!({
                        "catalogRevision": catalog_revision,
                        "profiles": entries
                            .iter()
                            .map(launch_profile_entry_json)
                            .collect::<Vec<_>>(),
                    }),
                    LaunchProfileCatalogSelection::Profile(profile) => json!({
                        "catalogRevision": catalog_revision,
                        "profile": launch_profile_entry_json(profile),
                    }),
                }
            }
            Self::ApiSnapshot(document) => json!({ "snapshot": document }),
        }
    }
}

/// One catalog entry as its machine-document value — the same member names
/// the wire contract serializes (`profileId`, `name`, `launch.exec/args`),
/// shared by the list and get documents and the text name/value block.
pub(crate) fn launch_profile_entry_json(entry: &LaunchProfileEntry) -> Value {
    json!({
        "profileId": entry.profile_id.as_str(),
        "name": entry.name.as_str(),
        "launch": {
            "exec": entry.launch.executable(),
            "args": entry.launch.arguments(),
        },
    })
}

/// The wire-faithful entry encoding: `worktreePath`/`worktreePathBytesHex`
/// and `branch`/`branchBytesHex` stay semantic-exclusive, matching the
/// workbench contract byte for byte.
fn worktree_entry_json(entry: &WorktreeEntry) -> Value {
    let mut object = Map::new();
    match &entry.path {
        WorktreeEntryText::Utf8(path) => {
            object.insert("worktreePath".to_owned(), json!(path));
        }
        WorktreeEntryText::Bytes(bytes) => {
            object.insert(
                "worktreePathBytesHex".to_owned(),
                json!(crate::hex::encode(bytes)),
            );
        }
    }
    object.insert("head".to_owned(), json!(entry.head));
    match &entry.branch {
        Some(WorktreeEntryText::Utf8(branch)) => {
            object.insert("branch".to_owned(), json!(branch));
        }
        Some(WorktreeEntryText::Bytes(bytes)) => {
            object.insert(
                "branchBytesHex".to_owned(),
                json!(crate::hex::encode(bytes)),
            );
        }
        None => {
            object.insert("branch".to_owned(), Value::Null);
        }
    }
    object.insert("bare".to_owned(), json!(entry.bare));
    object.insert("detached".to_owned(), json!(entry.detached));
    object.insert("locked".to_owned(), json!(entry.locked));
    object.insert("prunable".to_owned(), json!(entry.prunable));
    Value::Object(object)
}

fn workspace_row_json(row: &WorkspaceRow) -> Value {
    json!({
        "workspaceId": row.workspace_id,
        "number": row.number,
        "tabCount": row.tab_count,
        "panelCount": row.panel_count,
        "label": row.label,
        "projectId": row.project_id,
        "primaryDirectoryId": row.primary_directory_id,
        "terminalContextId": row.terminal_context_id,
    })
}

fn context_json(context: &ContextRef) -> Value {
    json!({"kind":"workspace", "terminalContextId":context.terminal_context_id, "workspaceId":context.workspace_id})
}

fn tab_row_json(row: &TabRow) -> Value {
    json!({
        "tabId": row.tab_id,
        "number": row.number,
        "panelCount": row.panel_count,
        "label": row.label,
        "pinned": row.pinned,
        "groupId": row.group_id,
        "context": context_json(&row.context),
    })
}

/// One content of a Panel; `presentations` adds a terminal's Presentations, as `panel get` shows
/// them.
pub(super) fn content_json(content: &ContentRow, presentations: bool) -> Value {
    match content {
        ContentRow::Terminal { primary, children } => {
            let mut value = json!({
                "kind": "terminal",
                "primaryPresentationId": primary.presentation_id,
                "primaryTerminalId": primary.terminal_id,
                "presentationCount": 1 + children.len(),
                "label": primary.label,
                "customLabel": primary.custom_label,
                "displayLabel": primary.display_label,
            });
            if presentations {
                value["primaryPresentation"] = presentation_json(primary);
                value["childPresentations"] =
                    json!(children.iter().map(presentation_json).collect::<Vec<_>>());
            }
            value
        }
        ContentRow::File {
            content_id,
            label,
            machine,
            path,
        } => json!({
            "kind": "file",
            "contentId": content_id,
            "label": label,
            "machine": machine,
            "path": path,
        }),
        ContentRow::Web {
            content_id,
            title,
            url,
            machine,
        } => json!({
            "kind": "web",
            "contentId": content_id,
            "title": title,
            "url": url,
            "machine": machine,
        }),
        ContentRow::Processes { content_id, view } => json!({
            "kind": "processes",
            "contentId": content_id,
            "view": view,
        }),
        ContentRow::Usage { content_id } => json!({
            "kind": "usage",
            "contentId": content_id,
        }),
    }
}

/// A Tab's split tree as `tab get` and `panel structure` give it: the protocol's spelling, except
/// that a page is the one the Panel documents give, without the query, fragment, profile or opener
/// its address and its page may carry.
pub(in crate::cli) fn tree_json(node: &PanelNode) -> Result<Value, Failure> {
    let mut value =
        serde_json::to_value(node).map_err(|_| Failure::new(FailureKind::InternalFailure))?;
    match node {
        PanelNode::Panel(panel) => {
            if panel.content.web().is_some() {
                value["content"] = content_json(&content_row(&panel.content), false);
            }
        }
        PanelNode::Split { children, .. } => {
            for (index, child) in children.iter().enumerate() {
                value["children"][index]["node"] = tree_json(&child.node)?;
            }
        }
    }
    Ok(value)
}

pub(super) fn presentation_json(row: &PresentationRow) -> Value {
    json!({
        "presentationId": row.presentation_id,
        "label": row.label,
        "customLabel": row.custom_label,
        "displayLabel": row.display_label,
        "binding": match (&row.terminal_id, &row.worker_id) {
            (Some(terminal_id), Some(worker_id)) => json!({
                "terminalId": terminal_id,
                "workerId": worker_id,
            }),
            _ => Value::Null,
        },
        "unavailableDirectory": row.unavailable_directory,
        "endedBeforeRestart": row.ended_before_restart.map(ended_before_restart_json),
    })
}

/// How a held terminal had ended before the restart, with a Windows status as the signed code it
/// stands for, as `terminal run` reports an exit code and the text shows it.
fn ended_before_restart_json(end: PresentationTerminalEnd) -> Value {
    match end {
        PresentationTerminalEnd::Exited { code } => {
            json!({"kind": "exited", "code": code.cast_signed()})
        }
        PresentationTerminalEnd::Signaled { signal } => {
            json!({"kind": "signaled", "signal": signal})
        }
        PresentationTerminalEnd::Unknown => json!({"kind": "unknown"}),
        PresentationTerminalEnd::Failed => json!({"kind": "failed"}),
    }
}

/// The retained launch fact as its machine-document value — the exact
/// protocol shape: kebab-case `state`, a decimal-or-null `workerGeneration`,
/// and the retained `createOutcome`/`geometry` encoders verbatim. The fact is
/// validated at construction, so this projection cannot fail; machine and
/// text output share it.
pub(crate) fn launch_fact_json(launch: &TerminalLaunchFact) -> Value {
    json!({
        "state": launch.state(),
        "workerGeneration": launch
            .worker_generation()
            .map(|generation| generation.get().to_string()),
        "createOutcome": launch.create_outcome(),
        "geometry": launch.geometry(),
    })
}

/// One `terminal list` row: the shared routing row, where it sits in its Tab, whether the command
/// runs in it, and what this platform observed of it.
fn terminal_list_row_json(row: &TerminalRow, details: Option<&TerminalListDetails>) -> Value {
    let mut value = terminal_row_json(row);
    // The projection places every row it lists; only a test document carries a row without one.
    let placement = details.and_then(|details| details.placement.as_ref());
    value["caller"] = json!(details.is_some_and(|details| details.caller));
    value["customLabel"] = json!(placement.and_then(|placement| placement.custom_label.as_deref()));
    value["tabLabel"] = placement.map_or(Value::Null, |placement| json!(placement.tab_label));
    value["panelPosition"] = placement.map_or(Value::Null, |placement| {
        json!(
            placement
                .position
                .iter()
                .map(|side| side.token())
                .collect::<Vec<_>>()
        )
    });
    let observation = details.map_or_else(TerminalListObservation::default, |d| d.observation);
    let observed = || {
        let details = details.cloned().unwrap_or_default();
        let state = match details.state {
            Some(TerminalListState::Agent(state)) => json!(state),
            Some(TerminalListState::Observed) | None => Value::Null,
        };
        (details, state)
    };
    value["observation"] = match observation {
        TerminalListObservation::Unsupported => json!({"kind": "unsupported"}),
        TerminalListObservation::NotSampled => json!({"kind": "not-sampled"}),
        TerminalListObservation::FrameUnavailable => {
            let (details, state) = observed();
            json!({"kind": "frame-unavailable", "agent": details.agent, "state": state})
        }
        TerminalListObservation::Observed => {
            let (details, state) = observed();
            json!({
                "kind": "observed",
                "title": details.title,
                "cwd": details.cwd,
                "agent": details.agent,
                "state": state,
            })
        }
    };
    value
}

pub(super) fn terminal_row_json(row: &TerminalRow) -> Value {
    json!({
        "terminalId": row.terminal_id,
        "workerId": row.worker_id,
        "boundTo": {
            "presentationId": row.presentation_id,
            "panelId": row.panel_id,
            "tabId": row.tab_id,
            "terminalContextId": row.terminal_context_id,
        },
    })
}

/// Context ID → owning Workspace identity and canonical label for each
/// workspace-bound context.
struct ContextIndex<'a> {
    owners: HashMap<&'a str, (&'a str, &'a str)>,
}

impl<'a> ContextIndex<'a> {
    fn new(snapshot: &'a Snapshot) -> Self {
        let mut owners = HashMap::new();
        for workspace in &snapshot.navigation.workspaces {
            // Every Area of Tabs, docked or floating, belongs to its Workspace.
            for context in workspace.terminal_contexts() {
                owners.insert(
                    context.as_str(),
                    (workspace.workspace_id.as_str(), workspace.label.as_str()),
                );
            }
        }
        Self { owners }
    }

    fn reference(&self, context: &'a TerminalContext) -> Result<ContextRef, Failure> {
        let (id, label) = self
            .owners
            .get(context.terminal_context_id.as_str())
            .ok_or_else(|| Failure::new(FailureKind::InternalFailure))?;
        Ok(ContextRef {
            terminal_context_id: context.terminal_context_id.as_str().to_owned(),
            workspace_id: (*id).to_owned(),
            workspace_label: (*label).to_owned(),
        })
    }
}

/// Typed and compact targets match exact identity; only a non-ID, non-selector token becomes an exact
/// case-sensitive label search. Multi-match arms share one epilogue: zero is
/// an empty candidate set, one is the answer, several return every matching
/// id for the bounded ambiguity envelope.
fn resolve<'a, Item, Label: AsRef<str>>(
    mut items: impl Iterator<Item = (&'a str, Label, Item)>,
    target: &Target,
) -> Result<Item, Vec<&'a str>> {
    fn settle<Item, Label>(mut matches: Vec<(&str, Label, Item)>) -> Result<Item, Vec<&str>> {
        match matches.len() {
            0 => Err(Vec::new()),
            1 => Ok(matches.pop().expect("len checked").2),
            _ => Err(matches.into_iter().map(|(id, _label, _item)| id).collect()),
        }
    }
    match target {
        Target::Id(identity) | Target::TerminalOrPanelId(identity) => items
            .find(|(id, _label, _item)| *id == identity.as_str())
            .map(|(_id, _label, item)| item)
            .ok_or_else(Vec::new),
        Target::Label(label) => settle(
            items
                .filter(|(_id, item_label, _item)| item_label.as_ref() == label.as_str())
                .collect(),
        ),
        Target::Selector(_) => {
            let identity = target.selector_identity().ok_or_else(Vec::new)?;
            items
                .find(|(id, _label, _item)| *id == identity)
                .map(|(_id, _label, item)| item)
                .ok_or_else(Vec::new)
        }
    }
}

pub(crate) fn not_found(resource: Resource, target: &Target) -> Failure {
    Failure::new(FailureKind::NotFound).details(target_details(resource, target.text()))
}

pub(super) fn ambiguous(
    resource: Resource,
    target: &Target,
    mut candidates: Vec<String>,
) -> Failure {
    let total = candidates.len();
    candidates.truncate(8);
    Failure::new(FailureKind::Ambiguous).details(Map::from_iter([
        ("resource".to_owned(), json!(resource.as_str())),
        ("target".to_owned(), json!(target.text())),
        ("candidates".to_owned(), json!(candidates)),
        ("totalCount".to_owned(), json!(total)),
    ]))
}

pub(crate) fn resolve_or_fail<'a, Item, Label: AsRef<str>>(
    items: impl Iterator<Item = (&'a str, Label, Item)>,
    target: &Target,
    resource: Resource,
) -> Result<Item, Failure> {
    let items: Vec<_> = items.collect();
    let labels: HashMap<&str, String> = items
        .iter()
        .map(|(id, label, _item)| (*id, label.as_ref().to_owned()))
        .collect();
    let ids: Vec<&str> = items.iter().map(|(id, _label, _item)| *id).collect();
    match resolve(items.into_iter(), target) {
        Ok(item) => Ok(item),
        Err(candidates) if candidates.is_empty() => Err(not_found(resource, target)),
        Err(candidates) => {
            let display = candidate_display(resource, &ids, &candidates, &labels);
            let mut failure = ambiguous(
                resource,
                target,
                candidates.into_iter().map(str::to_owned).collect(),
            );
            failure.candidate_display(display);
            Err(failure)
        }
    }
}

/// Stable compact identity for each member, independent of filtering or peers.
fn list_handles<'a>(
    resource: Resource,
    ids: impl Iterator<Item = &'a str>,
) -> HashMap<&'a str, String> {
    let ids: Vec<&str> = ids.collect();
    ids.iter()
        .copied()
        .zip(crate::invocation::handles::stable(resource.as_str(), &ids))
        .collect()
}

/// Text-only ambiguity candidates: the same bounded prefix as the JSON
/// `candidates`, each as the handle a list would print over the full member
/// set, followed by its quoted label.
fn candidate_display(
    resource: Resource,
    ids: &[&str],
    candidates: &[&str],
    labels: &HashMap<&str, String>,
) -> Vec<String> {
    let handles = list_handles(resource, ids.iter().copied());
    candidates
        .iter()
        .take(8)
        .map(|id| {
            let handle = handles.get(id).map_or(*id, String::as_str);
            match labels.get(id).filter(|label| !label.is_empty()) {
                Some(label) => format!("{handle} ({})", crate::cli_text::escape::quoted(label)),
                None => handle.to_owned(),
            }
        })
        .collect()
}

pub(super) fn resolve_workspace<'a>(
    snapshot: &'a Snapshot,
    target: &Target,
) -> Result<&'a Workspace, Failure> {
    resolve_or_fail(
        snapshot.navigation.workspaces.iter().map(|workspace| {
            (
                workspace.workspace_id.as_str(),
                workspace.label.as_str(),
                workspace,
            )
        }),
        target,
        Resource::Workspace,
    )
}

/// The Area of Tabs a new Tab opens in: a named Workspace's first Area, or the Area a command
/// chose, while a Workspace still holds it.
pub(crate) fn tab_area<'a>(
    snapshot: &'a Snapshot,
    context: &TabContext,
) -> Result<&'a TerminalContext, Failure> {
    let id = match context {
        TabContext::Workspace(target) => &resolve_workspace(snapshot, target)?.terminal_context_id,
        TabContext::Area(id) => id,
    };
    snapshot
        .terminal_contexts
        .iter()
        .find(|context| &context.terminal_context_id == id)
        .filter(|context| {
            snapshot
                .navigation
                .context_workspace(&context.terminal_context_id)
                .is_some()
        })
        .ok_or_else(|| Failure::new(FailureKind::NotFound))
}

/// The Area of Tabs a new Tab of `workspace` opens in for a command run from `origin`, a Panel:
/// the origin's own Area when it sits in that Workspace, else the Workspace's first Area.
pub(crate) fn workspace_area_for(
    snapshot: &Snapshot,
    workspace: &Workspace,
    origin: Option<&Target>,
) -> TabContext {
    let own = origin
        .and_then(|origin| locate_panel(snapshot, origin).ok())
        .map(|found| &found.context.terminal_context_id)
        .filter(|id| workspace.holds_terminal_context(id));
    TabContext::Area(own.unwrap_or(&workspace.terminal_context_id).clone())
}

pub(super) fn resolve_project<'a>(
    snapshot: &'a Snapshot,
    target: &Target,
) -> Result<&'a Project, Failure> {
    resolve_or_fail(
        snapshot
            .navigation
            .projects
            .iter()
            .map(|project| (project.project_id.as_str(), project.label.as_str(), project)),
        target,
        Resource::Project,
    )
}

/// Run one snapshot-derived command over a validated snapshot.
pub(crate) fn project(command: &QueryCommand, snapshot: &Snapshot) -> Result<Projection, Failure> {
    let index = ContextIndex::new(snapshot);
    match command {
        QueryCommand::ProjectList => {
            let mut rows: Vec<_> = snapshot
                .navigation
                .ordered_projects()
                .map_err(|_| Failure::new(FailureKind::InternalFailure))?
                .into_iter()
                .map(|project| project_row(snapshot, project))
                .collect();
            let handles = list_handles(
                Resource::Project,
                snapshot
                    .navigation
                    .projects
                    .iter()
                    .map(|project| project.project_id.as_str()),
            );
            for row in &mut rows {
                row.handle = handles[row.project_id.as_str()].clone();
            }
            Ok(Projection::ProjectList(rows))
        }
        QueryCommand::ProjectGet(target) => {
            let project =
                resolve_or_fail(
                    snapshot.navigation.projects.iter().map(|project| {
                        (project.project_id.as_str(), project.label.as_str(), project)
                    }),
                    target,
                    Resource::Project,
                )?;
            Ok(Projection::ProjectGet(project_doc(snapshot, project)))
        }
        QueryCommand::WorkspaceList { project, .. } => {
            let project_id = project
                .as_ref()
                .map(|target| resolve_project(snapshot, target).map(|project| &project.project_id))
                .transpose()?;
            let mut rows = snapshot
                .navigation
                .ordered_workspaces()
                .map_err(|_| Failure::new(FailureKind::InternalFailure))?
                .into_iter()
                .enumerate()
                .filter(|(_, (_, workspace))| {
                    project_id.is_none_or(|id| workspace.project_id.as_ref() == Some(id))
                })
                .map(|(position, (_, workspace))| workspace_row(snapshot, workspace, position + 1))
                .collect::<Result<Vec<_>, _>>()?;
            // Handles are unique over every Workspace the selector resolves
            // against, not only the filtered rows.
            let handles = list_handles(
                Resource::Workspace,
                snapshot
                    .navigation
                    .workspaces
                    .iter()
                    .map(|workspace| workspace.workspace_id.as_str()),
            );
            for row in &mut rows {
                row.handle = handles[row.workspace_id.as_str()].clone();
            }
            Ok(Projection::WorkspaceList(rows))
        }
        QueryCommand::WorkspaceGet(target) => {
            let workspace = resolve_workspace(snapshot, target)?;
            Ok(Projection::WorkspaceGet(workspace_doc(
                snapshot, workspace,
            )?))
        }
        QueryCommand::TabList { workspace } => {
            let contexts: Vec<&TerminalContext> = if let Some(target) = workspace {
                let (_project, workspace) = resolve_or_fail(
                    snapshot.navigation.workspaces.iter().map(|workspace| {
                        let project = workspace
                            .project_id
                            .as_ref()
                            .and_then(|id| snapshot.navigation.project(id));
                        (
                            workspace.workspace_id.as_str(),
                            workspace.label.as_str(),
                            (project, workspace),
                        )
                    }),
                    target,
                    Resource::Workspace,
                )?;
                workspace_contexts(snapshot, workspace)?
            } else {
                snapshot.terminal_contexts.iter().collect()
            };
            let mut rows: Vec<_> = contexts
                .iter()
                .flat_map(|context| {
                    context.tabs.iter().enumerate().map(|(position, tab)| {
                        index
                            .reference(context)
                            .map(|owner| tab_row(tab, position, owner))
                    })
                })
                .collect::<Result<_, _>>()?;
            let handles = list_handles(
                Resource::Tab,
                snapshot
                    .terminal_contexts
                    .iter()
                    .flat_map(|context| context.tabs.iter().map(|tab| tab.tab_id.as_str())),
            );
            for row in &mut rows {
                row.handle = handles[row.tab_id.as_str()].clone();
            }
            Ok(Projection::TabList(rows))
        }
        QueryCommand::TabGet(target) => {
            let (context, tab, position) = resolve_or_fail(
                snapshot.terminal_contexts.iter().flat_map(|context| {
                    context.tabs.iter().enumerate().map(move |(position, tab)| {
                        (
                            tab.tab_id.as_str(),
                            tab.display_label(position),
                            (context, tab, position),
                        )
                    })
                }),
                target,
                Resource::Tab,
            )?;
            Ok(Projection::TabGet(TabDoc {
                row: tab_row(tab, position, index.reference(context)?),
                root: tree_json(&tab.root)?,
            }))
        }
        QueryCommand::PanelList { tab, workspace } => {
            let tabs: Vec<(&TerminalContext, &Tab)> = match (tab, workspace) {
                (_, Some(target)) => {
                    workspace_contexts(snapshot, resolve_workspace(snapshot, target)?)?
                        .into_iter()
                        .flat_map(|context| context.tabs.iter().map(move |tab| (context, tab)))
                        .collect()
                }
                (Some(target), None) => {
                    let resolved = resolve_or_fail(
                        snapshot.terminal_contexts.iter().flat_map(|context| {
                            context.tabs.iter().enumerate().map(move |(position, tab)| {
                                (
                                    tab.tab_id.as_str(),
                                    tab.display_label(position),
                                    (context, tab),
                                )
                            })
                        }),
                        target,
                        Resource::Tab,
                    )?;
                    vec![resolved]
                }
                (None, None) => snapshot
                    .terminal_contexts
                    .iter()
                    .flat_map(|context| context.tabs.iter().map(move |tab| (context, tab)))
                    .collect(),
            };
            let mut rows = Vec::new();
            for (context, tab) in tabs {
                let mut path = Vec::new();
                collect_panels(
                    &tab.root,
                    context,
                    tab,
                    index.reference(context)?.workspace_id.as_str(),
                    &mut path,
                    &mut |row, _path| {
                        rows.push(row);
                    },
                );
            }
            Ok(Projection::PanelList(rows))
        }
        QueryCommand::PanelGet(target)
        | QueryCommand::PanelCurrent(PanelQueryTarget::Panel(target)) => {
            // The grammar admits only typed IDs and `panel:0x…` selectors for
            // panel targets; a label cannot arrive here.
            if let Target::Label(_) = target {
                return Err(Failure::new(FailureKind::InternalFailure));
            }
            let (panel_id, context, tab) = resolve_or_fail(
                panel_entries(snapshot)
                    .into_iter()
                    .map(|(id, context, tab)| (id.as_str(), "", (id, context, tab))),
                target,
                Resource::Panel,
            )?;
            let mut path = Vec::new();
            let mut found = None;
            collect_panels(
                &tab.root,
                context,
                tab,
                index.reference(context)?.workspace_id.as_str(),
                &mut path,
                &mut |row, slot_path| {
                    if row.panel_id == panel_id.as_str() {
                        found = Some((row, slot_path.to_vec()));
                    }
                },
            );
            let Some((row, slot_path)) = found else {
                return Err(Failure::new(FailureKind::InternalFailure));
            };
            let (primary_presentation, child_presentations) = match &row.content {
                ContentRow::Terminal { primary, children } => {
                    (Some(primary.clone()), children.clone())
                }
                ContentRow::File { .. }
                | ContentRow::Web { .. }
                | ContentRow::Processes { .. }
                | ContentRow::Usage { .. } => (None, Vec::new()),
            };
            Ok(Projection::PanelGet(Box::new(PanelDoc {
                row,
                context: index.reference(context)?,
                slot_path,
                primary_presentation,
                child_presentations,
            })))
        }
        QueryCommand::TerminalList { filter } => {
            terminal_list(snapshot, &index, filter.as_ref()).map(Projection::TerminalList)
        }
        QueryCommand::ApiSnapshot => Ok(Projection::ApiSnapshot(
            serde_json::to_value(WorkbenchProtocolDocument::Snapshot(snapshot.clone()))
                .map_err(|_| Failure::new(FailureKind::InternalFailure))?,
        )),
        // `terminal get` answers the Server's own launch-read join and
        // `terminal read`/`terminal wait-output` project live viewer
        // observations, not snapshot data alone; their answers are built by
        // the query layer. `worktree list` issues its own Workbench request
        // after the snapshot resolves the project; `api schema`/`config
        // check` never reach a snapshot projection, and Agent reads are
        // answered by the OBAP exchange, never a snapshot projection.
        // `launch-profile list`/`get` ride their own typed catalog read.
        #[cfg(test)]
        QueryCommand::TerminalRead { .. } => Err(Failure::new(FailureKind::InternalFailure)),
        // `status` pairs the snapshot with the Session's process query; see `status`.
        QueryCommand::Status
        | QueryCommand::PanelProcessInfo(_)
        | QueryCommand::PanelCurrent(PanelQueryTarget::Current | PanelQueryTarget::Client(_))
        | QueryCommand::AgentList { .. }
        | QueryCommand::AgentGet(_)
        | QueryCommand::AgentClientGet { .. }
        | QueryCommand::AgentWait { .. }
        | QueryCommand::AgentsWait { .. }
        | QueryCommand::TerminalGet(_)
        | QueryCommand::TerminalOutput { .. }
        | QueryCommand::TerminalSourceWait { .. }
        | QueryCommand::WorktreeList { .. }
        | QueryCommand::LaunchProfileList
        | QueryCommand::LaunchProfileGet(_)
        | QueryCommand::ApiSchema { .. }
        | QueryCommand::ConfigCheck => Err(Failure::new(FailureKind::InternalFailure)),
    }
}

/// `status`: the snapshot's identity and counts with the Session's processes and terminal-runtime
/// state.
pub(crate) fn status(snapshot: &Snapshot, facts: super::query::StatusFacts) -> Projection {
    let mut tabs = 0_usize;
    let mut panels = 0_usize;
    let mut bound_terminals = 0_usize;
    for context in &snapshot.terminal_contexts {
        tabs += context.tabs.len();
        for tab in &context.tabs {
            let mut path = Vec::new();
            collect_panel_nodes(&tab.root, &mut path, &mut |node| {
                panels += 1;
                if let PanelNode::Panel(panel) = node {
                    bound_terminals += panel
                        .presentations()
                        .filter(|presentation| presentation.binding.is_some())
                        .count();
                }
            });
        }
    }
    Projection::Status(StatusDoc {
        session_id: snapshot.session_id.as_str().to_owned(),
        revision: snapshot.revision.to_string(),
        session_name: crate::local_activation::selected_session_name(),
        client_version: env!("CARGO_PKG_VERSION").to_owned(),
        projects: snapshot.navigation.projects.len(),
        workspaces: snapshot.navigation.workspaces.len(),
        tabs,
        panels,
        bound_terminals,
        server: facts.server,
        terminal_runtime: facts.terminal_runtime.as_ref().map(|runtime| runtime.state),
        terminal_machines: facts
            .terminal_runtime
            .and_then(|runtime| runtime.machines)
            .map(|machines| {
                machines
                    .into_iter()
                    .map(|named| StatusMachine {
                        label: facts.machine_labels.get(named.machine.as_str()).cloned(),
                        machine: named.machine.as_str().to_owned(),
                        state: named.state,
                    })
                    .collect()
            }),
    })
}

fn project_directories<'a>(
    snapshot: &'a Snapshot,
    project: &Project,
) -> Vec<&'a orchbee_workbench_protocol::Directory> {
    snapshot
        .navigation
        .directories
        .iter()
        .filter(|directory| {
            snapshot
                .navigation
                .workspaces_in_project(Some(&project.project_id))
                .any(|workspace| {
                    workspace.primary_directory_id.as_ref() == Some(&directory.directory_id)
                })
        })
        .collect()
}

fn project_row(snapshot: &Snapshot, project: &Project) -> ProjectRow {
    ProjectRow {
        project_id: project.project_id.to_string(),
        handle: project.project_id.to_string(),
        label: project.label.clone(),
        directory_count: project_directories(snapshot, project).len(),
        workspace_count: snapshot
            .navigation
            .workspaces_in_project(Some(&project.project_id))
            .count(),
    }
}

fn project_doc(snapshot: &Snapshot, project: &Project) -> ProjectDoc {
    ProjectDoc {
        row: project_row(snapshot, project),
        directories: project_directories(snapshot, project)
            .into_iter()
            .map(|directory| DirectoryRow {
                directory_id: directory.directory_id.to_string(),
                worker_id: directory.worker_id.to_string(),
                path: directory.path.as_str().to_owned(),
            })
            .collect(),
        workspaces: snapshot
            .navigation
            .workspaces_in_project(Some(&project.project_id))
            .map(|workspace| WorkspaceRef {
                workspace_id: workspace.workspace_id.to_string(),
                label: workspace.label.clone(),
            })
            .collect(),
    }
}

fn workspace_row(
    snapshot: &Snapshot,
    workspace: &Workspace,
    number: usize,
) -> Result<WorkspaceRow, Failure> {
    let contexts = workspace_contexts(snapshot, workspace)?;
    let tabs = || contexts.iter().flat_map(|context| &context.tabs);
    Ok(WorkspaceRow {
        number,
        tab_count: tabs().count(),
        panel_count: tabs().map(|tab| panel_count(&tab.root)).sum(),
        workspace_id: workspace.workspace_id.as_str().to_owned(),
        handle: workspace.workspace_id.as_str().to_owned(),
        label: workspace.label.clone(),
        project_id: workspace.project_id.as_ref().map(ToString::to_string),
        project_label: workspace
            .project_id
            .as_ref()
            .and_then(|id| snapshot.navigation.project(id))
            .map(|project| project.label.clone()),
        primary_directory_id: workspace
            .primary_directory_id
            .as_ref()
            .map(|id| id.as_str().to_owned()),
        terminal_context_id: workspace.terminal_context_id.as_str().to_owned(),
        area_context_ids: contexts
            .iter()
            .map(|context| context.terminal_context_id.as_str().to_owned())
            .collect(),
    })
}

/// Count structural leaves, never presentations or only bound terminals.
fn panel_count(node: &PanelNode) -> usize {
    match node {
        PanelNode::Panel(_) => 1,
        PanelNode::Split { children, .. } => {
            children.iter().map(|slot| panel_count(&slot.node)).sum()
        }
    }
}

/// The Terminal Contexts of every Area of Tabs of `workspace`: its split tree's, left to right and
/// top to bottom, then its floating ones.
///
/// # Errors
/// An internal failure for an Area `snapshot` lacks, which a validated snapshot never does.
pub(crate) fn workspace_contexts<'a>(
    snapshot: &'a Snapshot,
    workspace: &Workspace,
) -> Result<Vec<&'a TerminalContext>, Failure> {
    workspace
        .terminal_contexts()
        .into_iter()
        .map(|identity| {
            snapshot
                .terminal_contexts
                .iter()
                .find(|context| &context.terminal_context_id == identity)
                .ok_or_else(|| Failure::new(FailureKind::InternalFailure))
        })
        .collect()
}

fn workspace_doc(snapshot: &Snapshot, workspace: &Workspace) -> Result<WorkspaceDoc, Failure> {
    let contexts = workspace_contexts(snapshot, workspace)?;
    let primary_directory_path = workspace.primary_directory_id.as_ref().and_then(|id| {
        snapshot
            .navigation
            .directories
            .iter()
            .find(|directory| &directory.directory_id == id)
            .map(|directory| directory.path.as_str().to_owned())
    });
    Ok(WorkspaceDoc {
        primary_directory_path,
        row: workspace_row(
            snapshot,
            workspace,
            snapshot
                .navigation
                .ordered_workspaces()
                .map_err(|_| Failure::new(FailureKind::InternalFailure))?
                .iter()
                .position(|(_, candidate)| candidate.workspace_id == workspace.workspace_id)
                .ok_or_else(|| Failure::new(FailureKind::InternalFailure))?
                + 1,
        )?,
        tabs: contexts
            .iter()
            .flat_map(|context| {
                context
                    .tabs
                    .iter()
                    .enumerate()
                    .map(|(position, tab)| TabRef {
                        tab_id: tab.tab_id.as_str().to_owned(),
                        label: tab.display_label(position).into_owned(),
                        terminal_context_id: context.terminal_context_id.as_str().to_owned(),
                    })
            })
            .collect(),
    })
}

fn tab_row(tab: &Tab, position: usize, context: ContextRef) -> TabRow {
    TabRow {
        number: position + 1,
        panel_count: panel_count(&tab.root),
        tab_id: tab.tab_id.as_str().to_owned(),
        handle: tab.tab_id.as_str().to_owned(),
        label: tab.display_label(position).into_owned(),
        pinned: tab.pinned,
        group_id: tab.group_id.as_ref().map(|id| id.as_str().to_owned()),
        context,
    }
}

fn presentation_row(presentation: &Presentation) -> PresentationRow {
    PresentationRow {
        presentation_id: presentation.presentation_id.as_str().to_owned(),
        custom_label: presentation
            .custom_label
            .as_ref()
            .map(|value| value.as_str().to_owned()),
        display_label: presentation.display_label().to_owned(),
        label: presentation.label.clone(),
        terminal_id: presentation
            .binding
            .as_ref()
            .map(|binding| binding.terminal_id.as_str().to_owned()),
        worker_id: presentation
            .binding
            .as_ref()
            .map(|binding| binding.worker_id.as_str().to_owned()),
        unavailable_directory: unavailable_directory(presentation),
        ended_before_restart: match presentation
            .launch_failure
            .as_ref()
            .and_then(|failure| failure.hold())
        {
            Some(PresentationHold::EndedBeforeRestart { end, .. }) => Some(end),
            Some(PresentationHold::DirectoryUnavailable { .. }) | None => None,
        },
    }
}

/// The program the Server committed with a Presentation's binding, else its failed launch's.
pub(super) fn launch_program(presentation: &Presentation) -> Option<String> {
    presentation
        .launch_program
        .as_ref()
        .map(|program| program.as_str().to_owned())
        .or_else(|| presentation.launch_failure.as_ref()?.executable.clone())
}

fn unavailable_directory(presentation: &Presentation) -> Option<String> {
    presentation
        .launch_failure
        .as_ref()?
        .unavailable_directory()
        .map(|directory| directory.as_str().to_owned())
}

fn collect_panel_nodes<'a>(
    node: &'a PanelNode,
    path: &mut Vec<String>,
    visit: &mut impl FnMut(&'a PanelNode),
) {
    match node {
        PanelNode::Panel(_) => visit(node),
        PanelNode::Split { children, .. } => {
            for slot in children.iter() {
                let PanelSlot { node, slot_id } = slot;
                path.push(slot_id.as_str().to_owned());
                collect_panel_nodes(node, path, visit);
                path.pop();
            }
        }
    }
}

/// Visit every Panel node with the side it takes in each split that holds it, from the outermost
/// split inward.
fn collect_panel_sides<'a>(
    node: &'a PanelNode,
    sides: &mut Vec<PanelSide>,
    visit: &mut impl FnMut(&'a PanelNode, &[PanelSide]),
) {
    match node {
        PanelNode::Panel(_) => visit(node, sides),
        PanelNode::Split {
            children,
            orientation,
            ..
        } => {
            for (slot, side) in children.iter().zip(PanelSide::of(*orientation)) {
                sides.push(side);
                collect_panel_sides(&slot.node, sides, visit);
                sides.pop();
            }
        }
    }
}

fn collect_panels<'a>(
    node: &'a PanelNode,
    context: &'a TerminalContext,
    tab: &'a Tab,
    workspace_id: &str,
    path: &mut Vec<String>,
    visit: &mut impl FnMut(PanelRow, &[String]),
) {
    match node {
        PanelNode::Panel(panel) => {
            let content = content_row(&panel.content);
            let terminal = panel.sole_terminal();
            let main = terminal.map(|terminal| &terminal.primary_presentation);
            let content_label = || match &panel.content {
                PanelContent::File(file) => file.label.clone(),
                PanelContent::Web(web) => page_label(web),
                // These pages have no name of their own; each Client gives them one in its
                // language.
                PanelContent::Terminal(_) | PanelContent::Processes(_) | PanelContent::Usage(_) => {
                    String::new()
                }
            };
            visit(
                PanelRow {
                    workspace_id: workspace_id.to_owned(),
                    label: main.map_or_else(content_label, |main| main.label.clone()),
                    custom_label: main
                        .and_then(|main| main.custom_label.as_ref())
                        .map(|label| label.as_str().to_owned()),
                    display_label: main
                        .map_or_else(content_label, |main| main.display_label().to_owned()),
                    launch_program: main.and_then(launch_program),
                    new_conversation: main.and_then(|main| {
                        main.agent_draft
                            .as_ref()
                            .map(|draft| draft.provider_id)
                            .or_else(|| main.new_conversation.map(|it| it.provider_id))
                    }),
                    panel_id: panel.panel_id.as_str().to_owned(),
                    tab_id: tab.tab_id.as_str().to_owned(),
                    terminal_context_id: context.terminal_context_id.as_str().to_owned(),
                    primary_presentation_id: main
                        .map(|main| main.presentation_id.as_str().to_owned()),
                    presentation_count: terminal
                        .map_or(0, |terminal| 1 + terminal.child_presentations.len()),
                    primary_terminal_id: main
                        .and_then(|main| main.binding.as_ref())
                        .map(|binding| binding.terminal_id.as_str().to_owned()),
                    primary_unavailable_directory: main.and_then(unavailable_directory),
                    content,
                },
                path,
            );
        }
        PanelNode::Split { children, .. } => {
            for slot in children.iter() {
                path.push(slot.slot_id.as_str().to_owned());
                collect_panels(&slot.node, context, tab, workspace_id, path, visit);
                path.pop();
            }
        }
    }
}

/// The content of a Panel as the Panel documents show it.
pub(super) fn content_row(content: &PanelContent) -> ContentRow {
    match content {
        PanelContent::Terminal(terminal) => ContentRow::Terminal {
            primary: presentation_row(&terminal.primary_presentation),
            children: terminal
                .child_presentations
                .iter()
                .map(presentation_row)
                .collect(),
        },
        PanelContent::File(file) => ContentRow::File {
            content_id: file.content_id.as_str().to_owned(),
            label: file.label.clone(),
            machine: file.machine.as_str().to_owned(),
            path: file.path.as_ref().map(|path| path.as_str().to_owned()),
        },
        PanelContent::Web(web) => ContentRow::Web {
            content_id: web.content_id.as_str().to_owned(),
            title: web.title.as_str().to_owned(),
            url: web
                .address
                .as_ref()
                .map(|address| address.without_query().to_owned()),
            machine: web.machine.as_str().to_owned(),
        },
        PanelContent::Processes(processes) => ContentRow::Processes {
            content_id: processes.content_id.as_str().to_owned(),
            view: processes.view,
        },
        PanelContent::Usage(usage) => ContentRow::Usage {
            content_id: usage.content_id.as_str().to_owned(),
        },
    }
}

/// A page's name: its title, else its address without its query and fragment or the path of its
/// file, as the TUI names its card.
fn page_label(web: &WebContent) -> String {
    if web.title.as_str().is_empty() {
        web.address.as_ref().map_or_else(
            || "about:blank".to_owned(),
            |address| address.shown().into_owned(),
        )
    } else {
        web.title.as_str().to_owned()
    }
}

/// Every bound terminal exactly once, in canonical traversal order. Validation
/// already guarantees bound terminal ids never repeat across the snapshot.
/// Bound terminals, optionally inside one resolved Workspace, Tab or Panel,
/// each with its location handles. A filter naming an absent member is
/// not-found; an existing member without terminals is an empty list.
fn terminal_list(
    snapshot: &Snapshot,
    index: &ContextIndex<'_>,
    filter: Option<&TerminalListFilter>,
) -> Result<TerminalListDocument, Failure> {
    let all = terminal_rows(snapshot);
    let panels = panel_entries(snapshot);
    let keep: Box<dyn Fn(&TerminalRow) -> bool> = match filter {
        None => Box::new(|_| true),
        Some(TerminalListFilter::Workspace(target)) => {
            let contexts: Vec<String> =
                workspace_contexts(snapshot, resolve_workspace(snapshot, target)?)?
                    .into_iter()
                    .map(|context| context.terminal_context_id.as_str().to_owned())
                    .collect();
            Box::new(move |row| contexts.contains(&row.terminal_context_id))
        }
        Some(TerminalListFilter::Tab(target)) => {
            let tab = resolve_or_fail(
                snapshot.terminal_contexts.iter().flat_map(|context| {
                    context.tabs.iter().enumerate().map(|(position, tab)| {
                        (tab.tab_id.as_str(), tab.display_label(position), tab)
                    })
                }),
                target,
                Resource::Tab,
            )?
            .tab_id
            .as_str()
            .to_owned();
            Box::new(move |row| row.tab_id == tab)
        }
        Some(TerminalListFilter::Panel(target)) => {
            let panel = resolve_or_fail(
                panels
                    .iter()
                    .map(|(id, _context, _tab)| (id.as_str(), "", id)),
                target,
                Resource::Panel,
            )?
            .as_str()
            .to_owned();
            Box::new(move |row| row.panel_id == panel)
        }
    };
    let terminals = list_handles(
        Resource::Terminal,
        all.iter().map(|row| row.terminal_id.as_str()),
    );
    let workspaces = list_handles(
        Resource::Workspace,
        snapshot
            .navigation
            .workspaces
            .iter()
            .map(|workspace| workspace.workspace_id.as_str()),
    );
    let panel_handles = list_handles(Resource::Panel, panels.iter().map(|(id, ..)| id.as_str()));
    let tab_handles = list_handles(
        Resource::Tab,
        snapshot
            .terminal_contexts
            .iter()
            .flat_map(|context| context.tabs.iter().map(|tab| tab.tab_id.as_str())),
    );
    let mut tab_labels = HashMap::new();
    let mut positions = HashMap::new();
    let mut programs = HashMap::new();
    let mut custom_labels = HashMap::new();
    for context in &snapshot.terminal_contexts {
        for (position, tab) in context.tabs.iter().enumerate() {
            tab_labels.insert(
                tab.tab_id.as_str(),
                tab.display_label(position).into_owned(),
            );
            collect_panel_sides(&tab.root, &mut Vec::new(), &mut |node, sides| {
                if let PanelNode::Panel(panel) = node {
                    positions.insert(panel.panel_id.as_str(), sides.to_vec());
                    for presentation in panel.presentations() {
                        programs.insert(
                            presentation.presentation_id.as_str(),
                            launch_program(presentation),
                        );
                        custom_labels.insert(
                            presentation.presentation_id.as_str(),
                            presentation
                                .custom_label
                                .as_ref()
                                .map(|label| label.as_str().to_owned()),
                        );
                    }
                }
            });
        }
    }
    let rows: Vec<_> = all.iter().filter(|row| keep(row)).cloned().collect();
    let details = rows
        .iter()
        .map(|row| {
            Ok(TerminalListDetails {
                placement: Some(TerminalPlacement {
                    handle: terminals[row.terminal_id.as_str()].clone(),
                    workspace: index
                        .owners
                        .get(row.terminal_context_id.as_str())
                        .map(|(id, _label)| workspaces[id].clone())
                        .ok_or_else(|| Failure::new(FailureKind::ProtocolInvalid))?,
                    tab: tab_handles[row.tab_id.as_str()].clone(),
                    tab_label: tab_labels[row.tab_id.as_str()].clone(),
                    position: positions[row.panel_id.as_str()].clone(),
                    panel: panel_handles[row.panel_id.as_str()].clone(),
                    program: programs
                        .get(row.presentation_id.as_str())
                        .cloned()
                        .flatten(),
                    custom_label: custom_labels
                        .get(row.presentation_id.as_str())
                        .cloned()
                        .flatten(),
                }),
                ..TerminalListDetails::default()
            })
        })
        .collect::<Result<Vec<_>, Failure>>()?;
    Ok(TerminalListDocument { rows, details })
}

/// The stable handle a person targets a presentation by: its Panel's handle
/// when it is that Panel's primary, otherwise its own bound terminal's
/// handle, because a Panel target resolves only to its primary terminal.
pub(super) fn presentation_handle(snapshot: &Snapshot, presentation_id: &str) -> Option<String> {
    fn find(node: &PanelNode, presentation_id: &str) -> Option<(Resource, String)> {
        match node {
            PanelNode::Panel(panel) => {
                if panel.sole_terminal().is_some_and(|terminal| {
                    terminal.primary_presentation.presentation_id.as_str() == presentation_id
                }) {
                    return Some((Resource::Panel, panel.panel_id.as_str().to_owned()));
                }
                panel
                    .presentations()
                    .find(|member| member.presentation_id.as_str() == presentation_id)
                    .and_then(|member| member.binding.as_ref())
                    .map(|binding| (Resource::Terminal, binding.terminal_id.as_str().to_owned()))
            }
            PanelNode::Split { children, .. } => children
                .iter()
                .find_map(|slot| find(&slot.node, presentation_id)),
        }
    }
    let (resource, id) = snapshot
        .terminal_contexts
        .iter()
        .flat_map(|context| &context.tabs)
        .find_map(|tab| find(&tab.root, presentation_id))?;
    crate::invocation::handles::stable(resource.as_str(), &[id.as_str()]).pop()
}

pub(super) fn terminal_rows(snapshot: &Snapshot) -> Vec<TerminalRow> {
    let mut rows = Vec::new();
    for context in &snapshot.terminal_contexts {
        for tab in &context.tabs {
            collect_terminal_rows(&tab.root, context, tab, &mut rows);
        }
    }
    rows
}

fn collect_terminal_rows(
    node: &PanelNode,
    context: &TerminalContext,
    tab: &Tab,
    rows: &mut Vec<TerminalRow>,
) {
    match node {
        PanelNode::Panel(panel) => {
            let panel_id = &panel.panel_id;
            for presentation in panel.presentations() {
                if let Some(binding) = &presentation.binding {
                    rows.push(TerminalRow {
                        terminal_id: binding.terminal_id.as_str().to_owned(),
                        worker_id: binding.worker_id.as_str().to_owned(),
                        presentation_id: presentation.presentation_id.as_str().to_owned(),
                        panel_id: panel_id.as_str().to_owned(),
                        tab_id: tab.tab_id.as_str().to_owned(),
                        terminal_context_id: context.terminal_context_id.as_str().to_owned(),
                    });
                }
            }
        }
        PanelNode::Split { children, .. } => {
            for slot in children.iter() {
                collect_terminal_rows(&slot.node, context, tab, rows);
            }
        }
    }
}

#[cfg(test)]
mod tests;

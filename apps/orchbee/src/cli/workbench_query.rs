//! Read-only Workbench queries with Agent facts and optional exact-Client memory.
use super::client_control::{exchange as control, view_fence::ViewFence};
use super::workbench_worktrees::ListJoin;
use super::{
    Failure, FailureKind, Output,
    command_interrupt::{ArmedSignals, Finish},
    console_interrupt::SignalWatch,
    failure_output,
    output::{Bounded, TooLarge},
    query,
    results::{self, ContentRow, Projection},
    stale_retry::until_still,
    success_output,
};
use crate::cli_text::CliText;
use crate::{
    invocation::{OutputFormat, QueryCommand},
    localization::Locale,
};
use orchbee_workbench_protocol::{
    ClientContextSelection, ClientNavigationSnapshot, ClientViewAction, ClientViewAvailability,
    ClientViewControl, ClientViewControlStatus, ClientViewIntent, ClientViewObservation,
    ClientViewOutcome, ClientViewPhase, ClientViewRecord, ClientViewSelection,
    MAXIMUM_CLIENT_SELECTION_CONTEXTS, Snapshot, WorkbenchClientId, WorkbenchPlacement,
    WorkbenchRequestId, WorkbenchTerminalContextId,
};
use serde_json::{Map, Value, json};
use std::{
    collections::HashMap,
    time::{Duration, Instant},
};

#[cfg(test)]
mod tests;

#[derive(Debug)]
pub(crate) struct Document {
    pub(super) projection: Box<Projection>,
    client: Option<ClientViewRecord>,
    /// Without a selected Client, the selection of the one current Ready Client, which answers
    /// `focused` alone.
    sole_selection: Option<ClientViewSelection>,
    current_member: Option<super::current_presentation::Resolved>,
    /// Whether the selected Client shows the file or page the Panel holds, so no terminal is
    /// current.
    pub(super) shows_no_terminal: bool,
    agents: Option<super::workbench_agents::Document>,
    terminals: Option<super::workbench_terminals::Document>,
    viewports: Option<super::workbench_viewports::Document>,
    worktrees: Option<super::workbench_worktrees::Document>,
    metadata: Option<super::workbench_metadata::Document>,
    panel_metadata: Option<super::panel_metadata_query::Document>,
    operations: Vec<WorkbenchRequestId>,
    contexts: Vec<ClientContextSelection>,
    panel_table: Option<super::panel_list::Document>,
}

impl super::results::OwnedDocument for Document {
    fn result(&self) -> Value {
        Document::result(self)
    }

    fn render(
        &self,
        out: &mut Bounded,
        command: &QueryCommand,
        locale: Locale,
    ) -> Result<(), TooLarge> {
        Document::render(self, out, command, locale)
    }
}

impl Document {
    fn new(projection: Projection) -> Self {
        Self {
            projection: Box::new(projection),
            client: None,
            sole_selection: None,
            current_member: None,
            shows_no_terminal: false,
            agents: None,
            terminals: None,
            viewports: None,
            worktrees: None,
            metadata: None,
            panel_metadata: None,
            operations: vec![],
            contexts: vec![],
            panel_table: None,
        }
    }
}

fn failure(kind: FailureKind, client: &WorkbenchClientId) -> Failure {
    Failure::new(kind)
        .failure_schema("orchbee.cli.failure.client-query")
        .details(Map::from_iter([
            ("stage".into(), json!("client-query")),
            ("clientId".into(), json!(client)),
        ]))
}

/// Runs `command`, a Workbench read; a list keeps only the rows on `machine` when one is given.
pub(crate) fn run(
    command: &QueryCommand,
    selected: Option<&WorkbenchClientId>,
    machine: Option<&WorkbenchPlacement>,
    format: OutputFormat,
    locale: Locale,
) -> Output {
    if let Err(failure) = super::execution::admit(super::execution::Capability::WorkbenchInspection)
    {
        return failure_output(failure, Some(format), locale);
    }
    let deadline = Instant::now() + Duration::from_secs(5);
    let mut signals = match ArmedSignals::arm_interrupts() {
        Ok(signals) => signals,
        Err(_) => {
            return failure_output(
                selected.map_or_else(
                    || Failure::new(FailureKind::InternalFailure),
                    |id| failure(FailureKind::InternalFailure, id),
                ),
                Some(format),
                locale,
            );
        }
    };
    let result = until_still(deadline, || {
        execute(
            command,
            selected,
            machine,
            format,
            locale,
            deadline,
            &mut signals,
        )
    });
    let mut finalization = None;
    let result = match signals.finish() {
        Ok(Finish::Clear) => result,
        Ok(Finish::Cancelled {
            finalization: owed, ..
        }) => {
            finalization = Some(owed);
            Err(Failure::new(FailureKind::Cancelled))
        }
        Err(_) => Err(Failure::new(FailureKind::InternalFailure)),
    };
    let mut output = match result {
        Ok((source, document)) => success_output(
            Projection::WorkbenchQuery(Box::new(document)),
            source,
            command,
            format,
            locale,
        ),
        Err(error) => {
            // Preserve canonical target ambiguity and admission diagnostics.
            let error = if error.details.is_some() || error.failure_schema.is_some() {
                error
            } else if let Some(selected) = selected {
                failure(error.kind, selected)
            } else {
                error
            };
            failure_output(error, Some(format), locale)
        }
    };
    output.finalization = finalization;
    output
}

fn current(
    client: &mut crate::local_client::LocalClient,
    snapshot: &Snapshot,
    selected: &WorkbenchClientId,
    deadline: Instant,
    signals: &mut impl SignalWatch,
    allow_busy: bool,
) -> Result<ClientViewRecord, Failure> {
    signals.check_before(deadline)?;
    let result = control::exchange(
        client,
        &snapshot.session_id,
        ClientViewAction::Get {
            client_id: selected.clone(),
        },
        deadline,
        signals,
    )?;
    signals.check_before(deadline)?;
    match result.outcome {
        ClientViewOutcome::Found { client } if client.client_id == *selected => {
            if client.availability != ClientViewAvailability::Current
                || !(client.view.phase == ClientViewPhase::Ready
                    || (allow_busy && client.view.phase == ClientViewPhase::Busy))
            {
                return Err(Failure::new(FailureKind::ServiceUnavailable));
            }
            Ok(*client)
        }
        ClientViewOutcome::NotFound {} => Err(Failure::new(FailureKind::NotFound)),
        ClientViewOutcome::Denied {} => Err(Failure::new(FailureKind::Denied)),
        ClientViewOutcome::Unavailable { .. } => Err(Failure::new(FailureKind::ServiceUnavailable)),
        ClientViewOutcome::Synchronized { .. }
        | ClientViewOutcome::Listed { .. }
        | ClientViewOutcome::Found { .. }
        | ClientViewOutcome::Operation { .. }
        | ClientViewOutcome::Conflict { .. } => Err(Failure::new(FailureKind::ProtocolInvalid)),
    }
}

fn requested_contexts(
    projection: &Projection,
    selected: &ClientViewRecord,
) -> Result<Vec<WorkbenchTerminalContextId>, Failure> {
    let ids: Vec<&str> = match projection {
        Projection::WorkspaceList(rows) => rows
            .iter()
            .map(|row| row.terminal_context_id.as_str())
            .collect(),
        Projection::WorkspaceGet(doc) => vec![&doc.row.terminal_context_id],
        Projection::TabList(_) | Projection::TabGet(_) => vec![],
        Projection::PanelList(_) | Projection::PanelGet(_) => return Ok(vec![]),
        _ => return Err(Failure::new(FailureKind::InternalFailure)),
    };
    let mut contexts = ids
        .into_iter()
        .map(|id| {
            WorkbenchTerminalContextId::parse(id)
                .map_err(|_| Failure::new(FailureKind::InternalFailure))
        })
        .collect::<Result<Vec<_>, _>>()?;
    // Always corroborate the current selection too, including an empty Workspace list.
    let current = &selected
        .view
        .selection
        .as_ref()
        .ok_or_else(|| Failure::new(FailureKind::ProtocolInvalid))?
        .terminal_context_id;
    if !contexts.contains(current) {
        contexts.push(current.clone());
    }
    Ok(contexts)
}

fn execute(
    command: &QueryCommand,
    selected: Option<&WorkbenchClientId>,
    machine: Option<&WorkbenchPlacement>,
    format: OutputFormat,
    locale: Locale,
    deadline: Instant,
    signals: &mut impl SignalWatch,
) -> Result<(Value, Document), Failure> {
    let admitted = query::stream_snapshot(deadline, signals.poll_fd());
    signals.check_before(deadline)?;
    let (mut client, snapshot) = admitted?;
    let projection = results::project(command, &snapshot)?;
    let projection = match machine {
        Some(machine) => results::narrow(projection, &snapshot, machine),
        None => projection,
    };
    if format == OutputFormat::Text
        && let Projection::PanelList(rows) = &projection
    {
        let initial = selected
            .map(|id| current(&mut client, &snapshot, id, deadline, signals, true))
            .transpose()?;
        let table =
            super::panel_list::read(&mut client, &snapshot, rows, locale, deadline, signals)?;
        if let Some(initial) = initial {
            let final_client = current(
                &mut client,
                &snapshot,
                &initial.client_id,
                deadline,
                signals,
                true,
            )?;
            if !ViewFence::Selection.holds_record(&initial, &final_client) {
                return Err(super::query::workbench_failure("client-changed"));
            }
        }
        let mut document = Document::new(projection);
        document.panel_table = Some(table);
        return Ok((results::snapshot_source(&snapshot), document));
    }
    if snapshot_only_list_text(command, format) {
        if let Some(selected) = selected {
            let client = current(&mut client, &snapshot, selected, deadline, signals, false)?;
            verify_membership(&snapshot, &client.view, &[])?;
        }
        signals.check_before(deadline)?;
        return Ok((
            results::snapshot_source(&snapshot),
            Document::new(projection),
        ));
    }
    let panel_read = matches!(
        projection,
        Projection::PanelList(_) | Projection::PanelGet(_)
    );
    let original = selected
        .map(|id| current(&mut client, &snapshot, id, deadline, signals, panel_read))
        .transpose()?;
    let worktrees = match command {
        QueryCommand::WorkspaceList {
            worktrees: false, ..
        } => ListJoin::NotRequested,
        _ => ListJoin::Observe,
    };
    let (source, mut document) = collect(
        &mut client,
        &snapshot,
        projection,
        original,
        None,
        worktrees,
        deadline,
        signals,
    )?;
    if selected.is_none() {
        document.sole_selection = sole_ready_selection(&mut client, &snapshot, deadline, signals)?;
    }
    Ok((source, document))
}

/// The selection of the one current Ready Client, or none when no Client or several are. A query
/// that names no Client reads only this published selection, so it adds no Client read or fence.
fn sole_ready_selection(
    client: &mut crate::local_client::LocalClient,
    snapshot: &Snapshot,
    deadline: Instant,
    signals: &mut impl SignalWatch,
) -> Result<Option<ClientViewSelection>, Failure> {
    signals.check_before(deadline)?;
    let result = control::exchange(
        client,
        &snapshot.session_id,
        ClientViewAction::List {},
        deadline,
        signals,
    )?;
    signals.check_before(deadline)?;
    let ClientViewOutcome::Listed { clients } = result.outcome else {
        return Ok(None);
    };
    let mut ready = clients.into_iter().filter(|client| {
        client.availability == ClientViewAvailability::Current
            && client.view.phase == ClientViewPhase::Ready
    });
    Ok(match (ready.next(), ready.next()) {
        (Some(only), None) => only.view.selection,
        _ => None,
    })
}

/// Text lists print only the snapshot table; `--worktrees` asks for the joined form.
fn snapshot_only_list_text(command: &QueryCommand, format: OutputFormat) -> bool {
    matches!(format, OutputFormat::Text)
        && matches!(
            command,
            QueryCommand::WorkspaceList {
                worktrees: false,
                ..
            } | QueryCommand::TabList { .. }
        )
}

/// Enrich an already resolved projection using its original snapshot and Client selection.
/// The caller owns admission, the absolute deadline, and signal finalization.
#[expect(
    clippy::too_many_arguments,
    reason = "each input is an independent read fact the caller already owns"
)]
pub(super) fn collect(
    client: &mut crate::local_client::LocalClient,
    snapshot: &Snapshot,
    projection: Projection,
    original: Option<ClientViewRecord>,
    current_member: Option<super::current_presentation::Resolved>,
    worktrees: ListJoin,
    deadline: Instant,
    signals: &mut impl SignalWatch,
) -> Result<(Value, Document), Failure> {
    signals.check_before(deadline)?;
    let panel_read = matches!(
        projection,
        Projection::PanelList(_) | Projection::PanelGet(_)
    );
    if let Some(record) = &original {
        verify_membership(snapshot, &record.view, &[])?;
    }
    let requested = original
        .as_ref()
        .map(|record| requested_contexts(&projection, record))
        .transpose()?
        .unwrap_or_default();
    if let Some(member) = &current_member
        && !matches!(&projection, Projection::PanelGet(panel) if panel.row.panel_id == member.panel_id.as_str())
    {
        return Err(Failure::new(FailureKind::InternalFailure));
    }
    // A Client-relative read depends on the Client's selection, not its whole view: a background
    // refresh steps the view revision while the selection and every fact read here stay put. A
    // current member keeps the fence it was read under.
    let fence = current_member
        .as_ref()
        .and_then(|member| member.client())
        .map_or(ViewFence::Selection, |read| read.fence);
    let mut document = Document::new(projection);
    document.current_member = current_member;
    document.client = original;
    if let Some(read) = document
        .current_member
        .as_ref()
        .and_then(|member| member.client())
    {
        document.operations.push(read.operation_id.clone());
    }
    for ids in requested.chunks(MAXIMUM_CLIENT_SELECTION_CONTEXTS) {
        let record = document
            .client
            .as_ref()
            .ok_or_else(|| Failure::new(FailureKind::InternalFailure))?;
        let read = fence.address(
            client,
            &snapshot.session_id,
            record,
            deadline,
            signals,
            |client, current, signals| {
                read_selections(client, snapshot, current, ids, deadline, signals)
            },
        );
        // A Client that does not read selections leaves each Workspace's active Tab unknown; its
        // published selection still answers `focused`.
        let (operation_id, navigation, view) = match read {
            Err(failure) if control::unsupported(&failure) => break,
            read => read?,
        };
        if navigation.workbench_revision != snapshot.revision {
            return Err(super::query::workbench_failure("workbench-changed"));
        }
        if !fence.holds(record, &view) {
            return Err(super::query::workbench_failure("client-changed"));
        }
        verify_membership(snapshot, &view, &navigation.contexts)?;
        document.operations.push(operation_id);
        document.contexts.extend(navigation.contexts);
    }
    document.agents = Some(super::workbench_agents::read(
        client,
        snapshot,
        &document.projection,
        document.client.as_ref().map(|record| (record, fence)),
        document.current_member.as_ref(),
        deadline,
        signals,
    )?);
    document.worktrees = super::workbench_worktrees::read(
        client,
        snapshot,
        &document.projection,
        worktrees,
        deadline,
        signals,
    )?;
    document.metadata =
        super::workbench_metadata::read(client, snapshot, &document.projection, deadline, signals)?;
    document.terminals = super::workbench_terminals::read(
        client,
        snapshot,
        &document.projection,
        document.current_member.as_ref(),
        deadline,
        signals,
    )?;
    document.viewports = if let Some(member) = &document.current_member {
        super::workbench_viewports::from_current(member)
    } else {
        super::workbench_viewports::read(
            client,
            snapshot,
            &document.projection,
            document.client.as_ref(),
            fence,
            deadline,
            signals,
        )?
    };
    if let Some(viewports) = &document.viewports {
        document
            .operations
            .extend(viewports.operations.iter().cloned());
    }
    // The Session keeps Panel metadata only for a Panel that stands for one terminal; any other
    // Panel's metadata stays unknown.
    let panel_ids = match document.projection.as_ref() {
        Projection::PanelList(rows) => Some(
            rows.iter()
                .filter(|row| row.stands_for_one_terminal())
                .map(|row| row.panel_id.as_str())
                .collect::<Vec<_>>(),
        ),
        Projection::PanelGet(panel) => Some(
            std::iter::once(&panel.row)
                .filter(|row| row.stands_for_one_terminal())
                .map(|row| row.panel_id.as_str())
                .collect(),
        ),
        _ => None,
    };
    if let Some(ids) = panel_ids {
        let ids = ids
            .into_iter()
            .map(|id| {
                orchbee_workbench_protocol::WorkbenchPanelId::parse(id)
                    .map_err(|_| Failure::new(FailureKind::InternalFailure))
            })
            .collect::<Result<Vec<_>, _>>()?;
        let mut metadata = if let Some(member) = &document.current_member {
            super::panel_metadata_query::read_presentation(
                client, snapshot, member, deadline, signals,
            )?
        } else {
            super::panel_metadata_query::read(client, snapshot, &ids, deadline, signals)?
        };
        metadata.verify(client, snapshot, deadline, signals)?;
        document.panel_metadata = Some(metadata);
    }
    if let Some(metadata) = &mut document.metadata {
        metadata.verify(client, snapshot, deadline, signals)?;
    }
    let final_snapshot = query::refresh_snapshot(
        client,
        &snapshot.session_id,
        snapshot.revision,
        deadline,
        signals,
    )?;
    if final_snapshot.revision != snapshot.revision {
        return Err(super::query::workbench_failure("workbench-changed"));
    }
    if let (Some(original), Some(member)) = (&document.client, &document.current_member) {
        // The member reads above may move the Client's view; its fence decides whether only a
        // selection change, or any view change, fails the final re-read.
        let last = super::current_presentation::confirm(
            client, snapshot, original, member, deadline, signals,
        )?;
        document.operations.extend(last);
    } else if let Some(original) = &document.client {
        let final_client = current(
            client,
            snapshot,
            &original.client_id,
            deadline,
            signals,
            panel_read,
        )?;
        if !fence.holds_record(original, &final_client) {
            return Err(super::query::workbench_failure("client-changed"));
        }
    }
    signals.check_before(deadline)?;
    Ok((results::snapshot_source(snapshot), document))
}

/// One `Selections` read addressed at `record`'s view revision.
fn read_selections(
    client: &mut crate::local_client::LocalClient,
    snapshot: &Snapshot,
    record: &ClientViewRecord,
    ids: &[WorkbenchTerminalContextId],
    deadline: Instant,
    signals: &mut impl SignalWatch,
) -> Result<
    (
        WorkbenchRequestId,
        Box<ClientNavigationSnapshot>,
        ClientViewObservation,
    ),
    Failure,
> {
    signals.check_before(deadline)?;
    let request = ClientViewControl {
        operation_id: query::request_id()?,
        client_id: record.client_id.clone(),
        expected_view_revision: record.view_revision,
        minimum_workbench_revision: snapshot.revision,
        intent: ClientViewIntent::Selections {
            terminal_context_ids: ids.to_vec(),
        },
    };
    let answer = control::submit_control(
        client,
        &snapshot.session_id,
        request.clone(),
        deadline,
        signals,
    )?;
    signals.check_before(deadline)?;
    let outcome = answer.reply.as_ref().map(|reply| &reply.outcome);
    if let Some(ClientViewOutcome::Operation { operation }) = outcome
        && operation.command != request
    {
        return Err(Failure::new(FailureKind::ProtocolInvalid));
    }
    if let Some(failure) = control::submission_refusal(answer.exit_code(), outcome) {
        return Err(failure);
    }
    let Some(reply) = answer.reply else {
        return Err(Failure::new(FailureKind::ProtocolInvalid));
    };
    let ClientViewOutcome::Operation { operation } = reply.outcome else {
        return Err(Failure::new(FailureKind::ProtocolInvalid));
    };
    let ClientViewControlStatus::NavigationRead { navigation, view } = operation.status else {
        return Err(Failure::new(FailureKind::ProtocolInvalid));
    };
    Ok((request.operation_id, navigation, view))
}

fn verify_membership(
    snapshot: &Snapshot,
    view: &orchbee_workbench_protocol::ClientViewObservation,
    entries: &[ClientContextSelection],
) -> Result<(), Failure> {
    let invalid = || Failure::new(FailureKind::ProtocolInvalid);
    let selected = view.selection.as_ref().ok_or_else(invalid)?;
    let context = snapshot
        .terminal_contexts
        .iter()
        .find(|context| context.terminal_context_id == selected.terminal_context_id)
        .ok_or_else(invalid)?;
    match &selected.tab_id {
        Some(id) => {
            let tab = context
                .tabs
                .iter()
                .find(|tab| &tab.tab_id == id)
                .ok_or_else(invalid)?;
            let panels = results::panel_ids_in(&tab.root);
            if panels.len() != usize::from(selected.panel_count)
                || selected
                    .panel_id
                    .as_ref()
                    .is_none_or(|id| !panels.contains(&id))
            {
                return Err(invalid());
            }
        }
        None if !context.tabs.is_empty() => return Err(invalid()),
        None => {}
    }
    for entry in entries {
        let context = snapshot
            .terminal_contexts
            .iter()
            .find(|context| context.terminal_context_id == entry.terminal_context_id)
            .ok_or_else(invalid)?;
        if entry
            .active_tab_id
            .as_ref()
            .map_or(!context.tabs.is_empty(), |id| {
                !context.tabs.iter().any(|tab| &tab.tab_id == id)
            })
        {
            return Err(invalid());
        }
    }
    Ok(())
}

impl Document {
    pub(super) fn result(&self) -> Value {
        let mut value = self.projection.result();
        if let Some(member) = &self.current_member {
            value["panel"]["currentPresentation"] = member.value();
        } else if self.shows_no_terminal {
            value["panel"]["currentPresentation"] = Value::Null;
        }
        if let Some(agents) = &self.agents {
            agents.enrich(&mut value);
        }
        if let Some(terminals) = &self.terminals {
            terminals.enrich(&mut value);
        }
        if let Some(metadata) = &self.panel_metadata {
            metadata.enrich(&mut value);
        }
        if let Some(metadata) = &self.metadata {
            metadata.enrich(&mut value);
        }
        if let Some(worktrees) = &self.worktrees {
            worktrees.enrich(&mut value);
        }
        super::workbench_viewports::enrich(
            self.client.as_ref().and(self.viewports.as_ref()),
            &mut value,
        );
        let selected = match (&self.client, &self.sole_selection) {
            (Some(client), _) => client.view.selection.as_ref(),
            (None, Some(selection)) => Some(selection),
            (None, None) => return value,
        };
        // A Workspace is focused while the selection sits in any of its Areas of Tabs.
        let areas: HashMap<&str, &[String]> = match self.projection.as_ref() {
            Projection::WorkspaceList(rows) => rows
                .iter()
                .map(|row| (row.workspace_id.as_str(), row.area_context_ids.as_slice()))
                .collect(),
            Projection::WorkspaceGet(doc) => HashMap::from([(
                doc.row.workspace_id.as_str(),
                doc.row.area_context_ids.as_slice(),
            )]),
            _ => HashMap::new(),
        };
        let enrich = |row: &mut Value, family: &str| {
            let context = if family == "workspace" || family == "panel-list" {
                row["terminalContextId"].as_str()
            } else {
                row["context"]["terminalContextId"].as_str()
            };
            let areas = (family == "workspace")
                .then(|| row["workspaceId"].as_str().and_then(|id| areas.get(id)))
                .flatten();
            let focused = selected.is_some_and(|selection| {
                areas.map_or(
                    context == Some(selection.terminal_context_id.as_str()),
                    |areas| {
                        areas
                            .iter()
                            .any(|area| area == selection.terminal_context_id.as_str())
                    },
                ) && (family == "workspace"
                    || row["tabId"].as_str() == selection.tab_id.as_ref().map(|id| id.as_str()))
                    && (!family.starts_with("panel")
                        || row["panelId"].as_str()
                            == selection.panel_id.as_ref().map(|id| id.as_str()))
            });
            let active = (family == "workspace").then(|| {
                self.contexts
                    .iter()
                    .find(|entry| Some(entry.terminal_context_id.as_str()) == context)
                    .and_then(|entry| entry.active_tab_id.as_ref())
                    .map(ToString::to_string)
            });
            row["focused"] = json!(focused);
            if let Some(active) = active {
                row["activeTabId"] = json!(active);
            }
        };
        for (key, family) in [
            ("workspaces", "workspace"),
            ("tabs", "tab"),
            ("panels", "panel-list"),
        ] {
            if let Some(rows) = value.get_mut(key).and_then(Value::as_array_mut) {
                for row in rows {
                    enrich(row, family);
                }
            }
        }
        for key in ["workspace", "tab", "panel"] {
            if value.get(key).is_some() {
                enrich(&mut value[key], key);
            }
        }
        if let Some(client) = &self.client {
            value["client"] = json!({ "clientId": client.client_id, "viewRevision": client.view_revision, "operationIds": self.operations, "view": client.view });
        }
        value
    }
    pub(super) fn render(
        &self,
        out: &mut Bounded,
        command: &QueryCommand,
        locale: Locale,
    ) -> Result<(), TooLarge> {
        if let Some(table) = &self.panel_table {
            return table.render(out, locale);
        }
        // A Workspace detail opens with the Workspace itself; its Agent and
        // worktree supplements follow.
        let lead = matches!(*self.projection, Projection::WorkspaceGet(_));
        if lead {
            super::present::render(out, &self.projection, command, locale)?;
        }
        if let Some(member) = &self.current_member {
            out.write(format_args!(
                "{}: {}\n",
                CliText::new(locale).cli_current_panel_label(),
                member.panel_id
            ))?;
            member.render(out, locale)?;
        } else if self.shows_no_terminal
            && let Projection::PanelGet(panel) = self.projection.as_ref()
        {
            let cli = CliText::new(locale);
            out.write(format_args!(
                "{}: {}\n",
                cli.cli_current_panel_label(),
                panel.row.panel_id
            ))?;
            match &panel.row.content {
                ContentRow::File {
                    content_id, label, ..
                } => out.write(format_args!(
                    "{}: {}  {}\n",
                    cli.cli_current_file_label(),
                    content_id,
                    crate::cli_text::escape::escape(label)
                ))?,
                ContentRow::Web {
                    content_id, url, ..
                } => out.write(format_args!(
                    "{}: {}  {}\n",
                    cli.cli_current_page_label(),
                    content_id,
                    url.as_deref().map_or_else(
                        || cli.cli_labels().blank_page.to_owned(),
                        crate::cli_text::escape::escape
                    )
                ))?,
                ContentRow::Processes { content_id, .. } => out.write(format_args!(
                    "{}: {}\n",
                    cli.cli_processes_page_name(),
                    content_id
                ))?,
                ContentRow::Usage { content_id } => out.write(format_args!(
                    "{}: {}\n",
                    cli.cli_usage_page_name(),
                    content_id
                ))?,
                ContentRow::Terminal { .. } => {}
            }
        }
        if let Some(agents) = &self.agents {
            agents.render(out, locale)?;
        }
        if let Some(terminals) = &self.terminals {
            terminals.render(out, locale)?;
        }
        if let Some(worktrees) = &self.worktrees {
            worktrees.render(out, locale)?;
        }
        if let Some(metadata) = &self.panel_metadata {
            metadata.render(out, locale)?;
        }
        if let Some(metadata) = &self.metadata {
            metadata.render(out, locale)?;
        }
        if let Some(viewports) = &self.viewports {
            viewports.render(out, locale)?;
        }
        let Some(client) = &self.client else {
            return if lead {
                Ok(())
            } else {
                super::present::render(out, &self.projection, command, locale)
            };
        };
        let labels = CliText::new(locale).cli_query_client_labels();
        out.write(format_args!("{}: {}\n", labels[0], client.client_id))?;
        if let Some(selection) = &client.view.selection {
            out.write(format_args!(
                "{}: {}\n{}: {}\n",
                labels[1],
                selection.tab_id.as_ref().map_or("-", |id| id.as_str()),
                labels[2],
                selection.panel_id.as_ref().map_or("-", |id| id.as_str())
            ))?;
        }
        // Each Workspace's remembered Tab is keyed by an internal context; it stays in JSON.
        if lead {
            return Ok(());
        }
        super::present::render(out, &self.projection, command, locale)
    }
}

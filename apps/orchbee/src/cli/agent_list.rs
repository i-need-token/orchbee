//! `agent list` over the unified Agent projection: one complete projection read, cursor
//! pagination, names, machines, the folders the Session knows, and optional selected-Client
//! attention per row. It asks no other machine, so one that does not answer holds nothing up.
use super::{
    Failure, FailureKind, Output, agent_answer, agent_name,
    agent_projection::{
        Item, ItemMachine, List, classify, confirm, failure, handle, name, read, source,
    },
    caller_context::{self, CallerTerminal},
    command_interrupt::{ArmedSignals, Finish},
    console_interrupt::SignalWatch,
    failure_output, query,
    results::Projection,
    session_machines,
    stale_retry::until_still,
    success_output,
};
use crate::{
    agent_projection::{
        Row,
        cursor::Cursor,
        read::{Checkpoint, Error},
    },
    invocation::{OutputFormat, QueryCommand},
    local_client::LocalClient,
    localization::Locale,
};
use orchbee_connection_handshake::AGENT_ORCHESTRATION;
use orchbee_local_ipc::LocalIo;
use orchbee_workbench_protocol::{
    MAXIMUM_TERMINAL_AGENT_STATE_ROWS, PanelAgentAction, PanelAgentOutcome, Snapshot,
    TerminalPresentationId, WorkbenchClientId,
};
use serde_json::json;
use std::{
    collections::{BTreeMap, BTreeSet},
    time::{Duration, Instant},
};

/// Lists one page of the unified projection and, with a selected Client, that Client's attention
/// for every listed Agent.
pub(super) fn run(command: &QueryCommand, format: OutputFormat, locale: Locale) -> Output {
    if let Err(failure) = super::execution::admit(super::execution::Capability::AgentProjection) {
        return failure_output(failure, Some(format), locale);
    }
    let QueryCommand::AgentList {
        client: selected,
        include_ended,
        limit,
        cursor,
    } = command
    else {
        return failure_output(classify(Error::Invalid), Some(format), locale);
    };
    let cursor = match super::agent_request::list_cursor(cursor.as_deref(), format, Cursor::parse) {
        Ok(cursor) => cursor,
        Err(failure) => return super::parse_failure(failure, locale),
    };
    // The caller is read before any runtime access, as every caller-mode command reads it.
    let caller = match CallerTerminal::read_optional(|name| std::env::var_os(name)) {
        Ok(caller) => caller,
        Err(failure) => return failure_output(failure, Some(format), locale),
    };
    let mut labels = None;
    let deadline = Instant::now() + Duration::from_secs(5);
    let mut signals = match ArmedSignals::arm_interrupts() {
        Ok(s) => s,
        Err(_) => {
            return failure_output(
                failure(FailureKind::InternalFailure, "unavailable"),
                Some(format),
                locale,
            );
        }
    };
    let attempt = || {
        let (mut client, snapshot) = query::stream_snapshot(deadline, signals.poll_fd())?;
        signals.check_before(deadline)?;
        let checkpoint = read(
            &mut client,
            &snapshot,
            *include_ended,
            deadline,
            signals.poll_fd(),
        )?;
        let own = caller
            .as_ref()
            .and_then(|caller| caller.presentation(&snapshot));
        let offset = cursor
            .as_ref()
            .map(|c| {
                c.offset(&snapshot, &checkpoint, *include_ended, selected.as_ref())
                    .map_err(|_| failure(FailureKind::Rejected, "cursor-restart"))
            })
            .transpose()?
            .unwrap_or(0);
        let end = (offset + *limit as usize).min(checkpoint.rows.len());
        let mut items = checkpoint.rows[offset..end]
            .iter()
            .cloned()
            .enumerate()
            .map(|(i, row)| Item {
                ordinal: offset + i + 1,
                handle: handle(&snapshot, &row),
                name: name(&snapshot, &row),
                caller: own.as_deref().is_some_and(|own| row.in_presentation(own)),
                machine: machine(&snapshot, &row, &mut labels),
                workspace: workspace(&snapshot, &row),
                row,
                cwd: None,
                client: None,
            })
            .collect::<Vec<_>>();
        read_folders(
            &mut client,
            &snapshot,
            &mut items,
            deadline,
            signals.poll_fd(),
        );
        signals.check_before(deadline)?;
        if let Some(selected) = selected {
            match client_memory(
                &mut client,
                &snapshot,
                &checkpoint,
                &mut items,
                selected,
                deadline,
                &mut signals,
            ) {
                // A Client that does not read Agent attention has no view of any row.
                Err(failure) if super::client_control::exchange::unsupported(&failure) => {
                    for item in &mut items {
                        item.client = Some(json!({"kind":"unsupported"}));
                    }
                }
                memory => memory?,
            }
        }
        confirm(
            &mut client,
            &snapshot,
            &checkpoint,
            *include_ended,
            deadline,
            signals.poll_fd(),
        )?;
        signals.check_before(deadline)?;
        let next = if end < checkpoint.rows.len() {
            Some(
                Cursor::next(
                    &snapshot,
                    &checkpoint,
                    *include_ended,
                    selected.as_ref(),
                    end,
                )
                .map_err(|_| classify(Error::Invalid))?,
            )
        } else {
            None
        };
        Ok((
            source(&snapshot, &checkpoint),
            Projection::UnifiedAgentList(Box::new(List {
                items,
                revision: checkpoint.canonical_revision,
                next,
                client: selected.clone(),
                here: caller_context::machine(&snapshot),
            })),
        ))
    };
    let answer = until_still(deadline, attempt);
    let (answer, finalization) = match signals.finish() {
        Ok(Finish::Clear) => (answer, None),
        Ok(Finish::Cancelled { finalization, .. }) => {
            (Err(classify(Error::Cancelled)), Some(finalization))
        }
        Err(_) => (
            Err(failure(FailureKind::InternalFailure, "unavailable")),
            None,
        ),
    };
    let mut output = match answer {
        Ok((source, projection)) => success_output(projection, source, command, format, locale),
        Err(error) => failure_output(error, Some(format), locale),
    };
    output.finalization = finalization;
    output
}

/// Gives each of `items` the folder of its terminal, where the Session knows one.
fn read_folders(
    client: &mut LocalClient,
    snapshot: &Snapshot,
    items: &mut [Item],
    deadline: Instant,
    wake: Option<LocalIo<'_>>,
) {
    if !client.server_serves(AGENT_ORCHESTRATION) {
        return;
    }
    let presentation = |item: &Item| Some(item.row.placement.as_ref()?.presentation.clone());
    let shown: BTreeSet<String> = items.iter().filter_map(presentation).collect();
    let shown: Vec<_> = (shown.iter())
        .filter_map(|id| TerminalPresentationId::parse(id).ok())
        .collect();
    let mut folders = BTreeMap::new();
    for ids in shown.chunks(MAXIMUM_TERMINAL_AGENT_STATE_ROWS) {
        let action = PanelAgentAction::Directories {
            presentation_ids: ids.to_vec(),
        };
        let reply = agent_answer::request(&snapshot.session_id, action)
            .and_then(|request| client.panel_agent(request, deadline, wake).ok());
        if let Some(PanelAgentOutcome::Directories { presentations }) =
            reply.map(|reply| reply.outcome)
        {
            folders.extend(presentations.into_iter().filter_map(|row| {
                Some((
                    row.presentation_id.as_str().to_owned(),
                    row.directory?.as_str().to_owned(),
                ))
            }));
        }
    }
    for item in items {
        item.cwd = presentation(item).and_then(|id| folders.get(&id).cloned());
    }
}

/// The machine a listed Agent's terminal runs on, with what the Session knows of it; `labels` is
/// read once, and only for an Agent on another machine.
fn machine(
    snapshot: &Snapshot,
    row: &Row,
    labels: &mut Option<BTreeMap<String, String>>,
) -> Option<ItemMachine> {
    let placement = agent_name::machine(snapshot, &row.placement.as_ref()?.presentation)?;
    let label = placement.machine().and_then(|id| {
        labels
            .get_or_insert_with(session_machines::labels)
            .get(id.as_str())
            .cloned()
    });
    Some(ItemMachine {
        token: placement.as_str().to_owned(),
        label,
        state: placement.machine().and_then(session_machines::state),
    })
}

/// The name of the Workspace a listed Agent's terminal is in.
fn workspace(snapshot: &Snapshot, row: &Row) -> Option<String> {
    let id = row.placement.as_ref()?.workspace.as_deref()?;
    let workspaces = &snapshot.navigation.workspaces;
    let found = workspaces
        .iter()
        .find(|workspace| workspace.workspace_id.as_str() == id)?;
    Some(found.label.as_str().to_owned())
}

fn client_memory(
    client: &mut LocalClient,
    snapshot: &Snapshot,
    checkpoint: &Checkpoint,
    items: &mut [Item],
    selected: &WorkbenchClientId,
    deadline: Instant,
    signals: &mut ArmedSignals,
) -> Result<(), Failure> {
    use super::agent_view::workflow as attention;
    let initial = attention::current_client(client, snapshot, selected, deadline, signals)?;
    let summaries = items
        .iter()
        .filter_map(|i| i.row.canonical())
        .collect::<Vec<_>>();
    let mut canonical = BTreeMap::new();
    for chunk in summaries.chunks(100) {
        let ids = chunk
            .iter()
            .map(|c| c.session_id.clone())
            .collect::<Vec<_>>();
        let read = attention::read_many(client, snapshot, selected, &ids, deadline, signals)?;
        if *read.view() != initial.view {
            return Err(classify(Error::Changed));
        }
        let views = read.corroborate_summaries(
            client,
            snapshot,
            checkpoint.canonical_revision,
            chunk,
            deadline,
            signals,
        )?;
        for (summary, view) in chunk.iter().zip(views) {
            canonical.insert(summary.session_id.clone(), view.document());
        }
    }
    for item in items {
        let canonical = item
            .row
            .canonical()
            .and_then(|c| canonical.remove(&c.session_id));
        let physical = if let Some(row) = item.row.terminal() {
            let read = attention::terminal_attention::read(
                client,
                snapshot,
                selected,
                &row.binding,
                deadline,
                signals,
            )?;
            if !read.matches_view(&initial.view) {
                return Err(classify(Error::Changed));
            }
            let semantic = query::terminal_agent::read(
                client,
                snapshot,
                &row.binding,
                None,
                deadline,
                signals.poll_fd(),
            )?;
            if semantic.report_revision != checkpoint.report_revision {
                return Err(classify(Error::Changed));
            }
            Some(read.corroborate(&semantic).document())
        } else {
            None
        };
        item.client = Some(json!({"canonical":canonical,"terminal":physical}));
    }
    let final_client = attention::current_client(client, snapshot, selected, deadline, signals)?;
    if final_client.view_revision != initial.view_revision || final_client.view != initial.view {
        return Err(classify(Error::Changed));
    }
    Ok(())
}

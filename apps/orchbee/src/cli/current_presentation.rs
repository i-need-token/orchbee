//! Passive Client-local member reads and exact canonical identity validation.
use super::{
    Failure, FailureKind,
    client_control::{
        exchange, selection,
        view_fence::ViewFence,
        workspace_view::{self, Area},
    },
    console_interrupt::SignalWatch,
    query, results,
};
use crate::cli_text::CliText;
use crate::local_client::LocalClient;
use orchbee_workbench_protocol::{
    ClientKind, ClientPresentationSelection, ClientPresentationSnapshot, ClientViewControl,
    ClientViewControlStatus, ClientViewIntent, ClientViewObservation, ClientViewOutcome,
    ClientViewRecord, PresentationBinding, Snapshot, TerminalId, TerminalPresentationId,
    WorkbenchClientViewResult, WorkbenchPanelId, WorkbenchRequestId, WorkbenchTerminalContextId,
    WorkerId,
};
use std::time::Instant;

#[derive(Debug, Clone)]
pub(super) struct Read {
    pub(super) member: ClientPresentationSelection,
    pub(super) operation_id: WorkbenchRequestId,
    /// The fence every later re-read of this member keeps.
    pub(super) fence: ViewFence,
}

/// Reads the member again at the Client's record that still answers for `original` under
/// `fence`; a moved Client fails with `client-changed`.
fn reread(
    client: &mut LocalClient,
    snapshot: &Snapshot,
    original: &ClientViewRecord,
    panel_id: &WorkbenchPanelId,
    fence: ViewFence,
    deadline: Instant,
    signals: &mut impl SignalWatch,
) -> Result<Read, Failure> {
    let current = fence.next_record(client, &snapshot.session_id, original, deadline, signals)?;
    read_with_receipt(
        client, snapshot, &current, panel_id, fence, deadline, signals,
    )
}

pub(super) fn read_with_receipt(
    client: &mut LocalClient,
    snapshot: &Snapshot,
    selected: &ClientViewRecord,
    panel_id: &WorkbenchPanelId,
    fence: ViewFence,
    deadline: Instant,
    signals: &mut impl SignalWatch,
) -> Result<Read, Failure> {
    located(snapshot, panel_id)?;
    let (operation_id, presentation, view) = fence.address(
        client,
        &snapshot.session_id,
        selected,
        deadline,
        signals,
        |client, record, signals| submit(client, snapshot, record, panel_id, deadline, signals),
    )?;
    // The Client never answers below the snapshot's revision; a later one is a Workbench change.
    if presentation.workbench_revision != snapshot.revision {
        return Err(super::query::workbench_failure("workbench-changed"));
    }
    if !fence.holds(selected, &view) {
        return Err(super::query::workbench_failure("client-changed"));
    }
    if !presentation.answers(panel_id, &view, snapshot.revision) {
        return Err(Failure::new(FailureKind::ProtocolInvalid));
    }
    // The Client shows none of the Panel's terminals, such as while it shows one of its files.
    let member = presentation
        .presentation
        .ok_or_else(|| selection::terminal_unavailable(selected, panel_id))?;
    if let Some(binding) = member.binding() {
        let rows = results::terminal_rows(snapshot);
        if rows
            .iter()
            .filter(|row| row.terminal_id == binding.terminal_id.as_str())
            .count()
            != 1
            || !rows.iter().any(|row| {
                row.panel_id == panel_id.as_str()
                    && row.presentation_id == member.presentation_id().as_str()
                    && row.terminal_id == binding.terminal_id.as_str()
                    && row.worker_id == binding.worker_id.as_str()
            })
        {
            return Err(Failure::new(FailureKind::ProtocolInvalid));
        }
    } else {
        let results::Projection::PanelGet(panel) = results::project(
            &crate::invocation::QueryCommand::PanelGet(crate::invocation::Target::Id(
                panel_id.to_string(),
            )),
            snapshot,
        )?
        else {
            return Err(Failure::new(FailureKind::InternalFailure));
        };
        if !panel.row.presentations().any(|row| {
            row.presentation_id == member.presentation_id().as_str()
                && row.terminal_id.is_none()
                && row.worker_id.is_none()
        }) {
            return Err(Failure::new(FailureKind::ProtocolInvalid));
        }
    }
    Ok(Read {
        member,
        operation_id,
        fence,
    })
}

/// The terminal `selected`'s Client shows in `panel_id`: the member a TUI reads, or, from a Desktop
/// window, which reads none, the terminal its view of the Workspace names.
pub(super) fn shown(
    client: &mut LocalClient,
    snapshot: &Snapshot,
    selected: &ClientViewRecord,
    panel_id: &WorkbenchPanelId,
    deadline: Instant,
    signals: &mut impl SignalWatch,
) -> Result<Origin, Failure> {
    if selected.client_kind == Some(ClientKind::Desktop)
        && let Some(terminal) = viewed(client, snapshot, selected, panel_id, deadline, signals)?
    {
        return Ok(Origin::View(terminal));
    }
    // The member depends on the Client's selection and member, not its whole view, which also
    // steps when unrelated commits refresh the Client.
    read_with_receipt(
        client,
        snapshot,
        selected,
        panel_id,
        ViewFence::Selection,
        deadline,
        signals,
    )
    .map(|read| Origin::Client(Box::new(read)))
}

/// The terminal a Desktop window's view of the Workspace names in `panel_id`; none where the
/// Session or the window reads no such view.
fn viewed(
    client: &mut LocalClient,
    snapshot: &Snapshot,
    selected: &ClientViewRecord,
    panel_id: &WorkbenchPanelId,
    deadline: Instant,
    signals: &mut impl SignalWatch,
) -> Result<Option<TerminalPresentationId>, Failure> {
    let context = located(snapshot, panel_id)?;
    let terminals =
        match workspace_view::area(client, snapshot, selected, context, deadline, signals)? {
            Area::Shown(area) => area.terminals,
            Area::Hidden => Vec::new(),
            Area::Unread => return Ok(None),
        };
    terminals
        .into_iter()
        .find(|shown| &shown.panel_id == panel_id)
        .map(|shown| Some(shown.presentation_id))
        .ok_or_else(|| selection::terminal_unavailable(selected, panel_id))
}

/// The Area of Tabs of a Panel that holds a terminal; one that holds only files shows none.
fn located<'a>(
    snapshot: &'a Snapshot,
    panel_id: &WorkbenchPanelId,
) -> Result<&'a WorkbenchTerminalContextId, Failure> {
    let handle = crate::invocation::handles::panel(panel_id.as_str());
    let located = results::locate_panel(
        snapshot,
        &crate::invocation::Target::Id(panel_id.to_string()),
    )?;
    results::holds_terminal(located.panel, &handle)?;
    Ok(&located.context.terminal_context_id)
}

/// Fails with `client-changed` where `original`'s Client no longer shows `member`, which it was read
/// from. The operation that read a TUI's member again is returned.
pub(super) fn confirm(
    client: &mut LocalClient,
    snapshot: &Snapshot,
    original: &ClientViewRecord,
    member: &Resolved,
    deadline: Instant,
    signals: &mut impl SignalWatch,
) -> Result<Option<WorkbenchRequestId>, Failure> {
    let (same, operation_id) = match &member.origin {
        Origin::Client(first) => {
            let last = reread(
                client,
                snapshot,
                original,
                &member.panel_id,
                first.fence,
                deadline,
                signals,
            )?;
            (
                first.member.same_member(&last.member),
                Some(last.operation_id),
            )
        }
        Origin::View(first) => {
            let last = viewed(
                client,
                snapshot,
                original,
                &member.panel_id,
                deadline,
                signals,
            )?;
            (last.as_ref() == Some(first), None)
        }
        Origin::Primary | Origin::Caller(_) => (true, None),
    };
    if !same {
        return Err(super::query::workbench_failure("client-changed"));
    }
    Ok(operation_id)
}

/// One passive member read addressed at `record`'s view revision.
fn submit(
    client: &mut LocalClient,
    snapshot: &Snapshot,
    record: &ClientViewRecord,
    panel_id: &WorkbenchPanelId,
    deadline: Instant,
    signals: &mut impl SignalWatch,
) -> Result<
    (
        WorkbenchRequestId,
        Box<ClientPresentationSnapshot>,
        ClientViewObservation,
    ),
    Failure,
> {
    signals.check_before(deadline)?;
    let command = ClientViewControl {
        operation_id: query::request_id()?,
        client_id: record.client_id.clone(),
        expected_view_revision: record.view_revision,
        minimum_workbench_revision: snapshot.revision,
        intent: ClientViewIntent::Presentation {
            panel_id: panel_id.clone(),
        },
    };
    let answer = exchange::submit_control(
        client,
        &snapshot.session_id,
        command.clone(),
        deadline,
        signals,
    )?;
    signals.check_before(deadline)?;
    let outcome = answer.reply.as_ref().map(|reply| &reply.outcome);
    if let Some(ClientViewOutcome::Operation { operation }) = outcome
        && operation.command != command
    {
        return Err(Failure::new(FailureKind::ProtocolInvalid));
    }
    if let Some(failure) = exchange::submission_refusal(answer.exit_code(), outcome) {
        return Err(failure);
    }
    let Some(WorkbenchClientViewResult {
        outcome: ClientViewOutcome::Operation { operation },
        ..
    }) = answer.reply
    else {
        return Err(Failure::new(FailureKind::ProtocolInvalid));
    };
    let ClientViewControlStatus::PresentationRead { presentation, view } = operation.status else {
        return Err(Failure::new(FailureKind::ProtocolInvalid));
    };
    Ok((command.operation_id, presentation, view))
}

#[derive(Debug, Clone)]
pub(super) enum Origin {
    Primary,
    Caller(TerminalId),
    Client(Box<Read>),
    /// A Desktop window's view names this terminal, without the window's own member of it.
    View(TerminalPresentationId),
}

/// One resolved member shared by every enrichment; canonical Panel structure stays immutable.
#[derive(Debug, Clone)]
pub(super) struct Resolved {
    pub(super) panel_id: WorkbenchPanelId,
    pub(super) presentation_id: TerminalPresentationId,
    pub(super) binding: Option<PresentationBinding>,
    presentation: results::PresentationRow,
    origin: Origin,
}
impl Resolved {
    pub(super) fn new(panel: &results::PanelDoc, origin: Origin) -> Result<Self, Failure> {
        let invalid = || Failure::new(FailureKind::ProtocolInvalid);
        let members = || panel.row.presentations();
        let presentation = match &origin {
            // The caller applied the Panel terminal rule, so the Panel stands for one terminal.
            Origin::Primary => panel
                .row
                .main_presentation()
                .ok_or_else(|| Failure::new(FailureKind::InternalFailure))?,
            Origin::Caller(terminal) => members()
                .find(|row| row.terminal_id.as_deref() == Some(terminal.as_str()))
                .ok_or_else(invalid)?,
            Origin::Client(read) => members()
                .find(|row| row.presentation_id == read.member.presentation_id().as_str())
                .ok_or_else(invalid)?,
            Origin::View(terminal) => members()
                .find(|row| row.presentation_id == terminal.as_str())
                .ok_or_else(invalid)?,
        };
        let binding = match (&presentation.terminal_id, &presentation.worker_id) {
            (Some(terminal), Some(worker)) => Some(PresentationBinding {
                terminal_id: TerminalId::parse(terminal).map_err(|_| invalid())?,
                worker_id: WorkerId::parse(worker).map_err(|_| invalid())?,
            }),
            (None, None) => None,
            _ => return Err(invalid()),
        };
        if let Origin::Client(read) = &origin
            && binding.as_ref() != read.member.binding()
        {
            return Err(invalid());
        }
        Ok(Self {
            panel_id: WorkbenchPanelId::parse(&panel.row.panel_id).map_err(|_| invalid())?,
            presentation_id: TerminalPresentationId::parse(&presentation.presentation_id)
                .map_err(|_| invalid())?,
            binding,
            presentation: presentation.clone(),
            origin,
        })
    }
    pub(super) fn client(&self) -> Option<&Read> {
        match &self.origin {
            Origin::Client(read) => Some(read),
            _ => None,
        }
    }
    /// Whether a Desktop window's view named the terminal, so none of the window's own state of it
    /// is known.
    pub(super) const fn viewed(&self) -> bool {
        matches!(self.origin, Origin::View(_))
    }
    pub(super) fn value(&self) -> serde_json::Value {
        let mut value = results::presentation_json(&self.presentation);
        value["source"] = match &self.origin {
            Origin::Primary => serde_json::json!({"kind":"primary"}),
            Origin::Caller(_) => serde_json::json!({"kind":"caller"}),
            Origin::View(_) => serde_json::json!({"kind":"client-view"}),
            Origin::Client(read) => match &read.member {
                ClientPresentationSelection::Bound {
                    attachment_generation,
                    incarnation,
                    ..
                } => {
                    serde_json::json!({"kind":"client", "attachmentGeneration":attachment_generation,"incarnation":incarnation})
                }
                ClientPresentationSelection::Unbound {
                    selection_generation,
                    ..
                } => {
                    serde_json::json!({"kind":"client-unbound", "selectionGeneration":selection_generation})
                }
            },
        };
        value
    }
    pub(super) fn render(
        &self,
        out: &mut super::output::Bounded,
        locale: crate::localization::Locale,
    ) -> Result<(), super::output::TooLarge> {
        out.write(format_args!(
            "{}: {}  {}\n",
            CliText::new(locale).cli_current_presentation_label(),
            self.presentation_id,
            crate::cli_text::escape::escape(&self.presentation.display_label)
        ))
    }
}

#[cfg(test)]
mod tests;

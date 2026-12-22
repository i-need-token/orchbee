//! What the selected Client shows of the Tabs a move touches, and the revision-fenced effects the
//! move asks of it.
use super::{
    client_refused, refusal,
    targeting::{self, Panel},
};
use crate::{
    cli::{
        Failure, FailureKind,
        client_control::{Answer, exchange as control, view_fence},
        command_interrupt::ArmedSignals,
        console_interrupt::SignalWatch,
        query,
        workspace_layout::window,
    },
    local_client::LocalClient,
};
use orchbee_connection_handshake::WORKBENCH_AREAS;
use orchbee_workbench_protocol::{
    ClientPanelLayout, ClientSplitIdentity, ClientSplitPath, ClientViewAction,
    ClientViewAvailability, ClientViewControl, ClientViewControlStatus, ClientViewIntent,
    ClientViewOutcome, ClientViewPhase, ClientViewRecord, PanelNode, Snapshot, WorkbenchPanelId,
};
use std::time::{Duration, Instant};

/// How the Client shows one Tab.
pub(super) struct Shown {
    /// Whether the Client maximizes a Panel there.
    pub(super) zoomed: bool,
    /// The Panel with the Tab's focus there.
    pub(super) focused_panel_id: Option<WorkbenchPanelId>,
    /// The Tab as the Client lays it out, from a Client that reports layouts.
    pub(super) layout: Option<ClientPanelLayout>,
}

/// The Client's current record, once it is ready at the snapshot's revision and as long as its
/// selection still follows `original`'s.
pub(super) fn observe(
    client: &mut LocalClient,
    original: &ClientViewRecord,
    snapshot: &Snapshot,
    deadline: Instant,
    signals: &mut ArmedSignals,
) -> Result<ClientViewRecord, Failure> {
    loop {
        signals.check_before(deadline)?;
        let reply = control::exchange(
            client,
            &snapshot.session_id,
            ClientViewAction::Get {
                client_id: original.client_id.clone(),
            },
            deadline,
            signals,
        )?;
        let current = match reply.outcome {
            ClientViewOutcome::Found { client }
                if client.availability == ClientViewAvailability::Current
                    && client.view.phase != ClientViewPhase::Unavailable =>
            {
                *client
            }
            ClientViewOutcome::Found { .. } | ClientViewOutcome::NotFound {} => {
                return Err(refusal(
                    FailureKind::ServiceUnavailable,
                    "client-unavailable",
                ));
            }
            ClientViewOutcome::Denied {} => return Err(Failure::new(FailureKind::Denied)),
            ClientViewOutcome::Unavailable { .. } => {
                return Err(Failure::new(FailureKind::ServiceUnavailable));
            }
            ClientViewOutcome::Synchronized { .. }
            | ClientViewOutcome::Listed { .. }
            | ClientViewOutcome::Operation { .. }
            | ClientViewOutcome::Conflict { .. } => {
                return Err(Failure::new(FailureKind::ProtocolInvalid));
            }
        };
        let can_refresh_empty = current.view.workbench_revision >= original.view.workbench_revision
            && targeting::unchanged_empty_selection(
                original.view.selection.as_ref(),
                current.view.selection.as_ref(),
            );
        if current.view.phase == ClientViewPhase::Ready
            && (current.view.workbench_revision >= snapshot.revision || can_refresh_empty)
        {
            if !targeting::follows_original(
                original.view.selection.as_ref(),
                current.view.selection.as_ref(),
                snapshot,
            ) {
                return Err(refusal(FailureKind::Rejected, "client-selection-changed"));
            }
            return Ok(current);
        }
        std::thread::sleep(
            Duration::from_millis(50).min(deadline.saturating_duration_since(Instant::now())),
        );
    }
}

/// One effect the move asks of the Client. A control the Client refused because its view had
/// moved applied nothing, so it is addressed again; any other answer is final.
pub(super) fn effect(
    client: &mut LocalClient,
    original: &ClientViewRecord,
    snapshot: &Snapshot,
    intent: &ClientViewIntent,
    deadline: Instant,
    signals: &mut ArmedSignals,
) -> Result<Answer, Failure> {
    let mut addresses = 1;
    loop {
        let current = observe(client, original, snapshot, deadline, signals)?;
        let answer = submit(
            client,
            &current,
            snapshot,
            intent.clone(),
            deadline,
            signals,
        )?;
        if addresses == view_fence::ADDRESSES || !answer.stale_refusal() {
            return Ok(answer);
        }
        addresses += 1;
    }
}

fn submit(
    client: &mut LocalClient,
    current: &ClientViewRecord,
    snapshot: &Snapshot,
    intent: ClientViewIntent,
    deadline: Instant,
    signals: &mut ArmedSignals,
) -> Result<Answer, Failure> {
    signals.check_before(deadline)?;
    control::submit_control(
        client,
        &snapshot.session_id,
        ClientViewControl {
            operation_id: query::request_id()?,
            client_id: current.client_id.clone(),
            expected_view_revision: current.view_revision,
            minimum_workbench_revision: snapshot.revision,
            intent,
        },
        deadline,
        signals,
    )
}

/// How the Client shows `target`'s Tab. A Desktop window reports no layout, so its view of the
/// Workspace answers in its place, and its selection does where the window or its Session predates
/// that read: a Tab such a window does not show reads as neither maximized nor focused. `layouts`
/// is whether to ask for a layout, which a Client that gave none before gives none of later.
pub(super) fn shown(
    client: &mut LocalClient,
    original: &ClientViewRecord,
    snapshot: &Snapshot,
    target: &Panel,
    layouts: bool,
    deadline: Instant,
    signals: &mut ArmedSignals,
) -> Result<Shown, Failure> {
    let (current, layout) = if layouts {
        read_layout(client, original, snapshot, target, deadline, signals)?
    } else {
        let current = observe(client, original, snapshot, deadline, signals)?;
        (current, None)
    };
    if let Some(layout) = layout {
        return Ok(Shown {
            zoomed: layout.zoomed,
            focused_panel_id: layout.focused_panel_id.clone(),
            layout: Some(layout),
        });
    }
    let workspace = snapshot
        .navigation
        .context_workspace(&target.terminal_context_id)
        .filter(|_| client.server_serves(WORKBENCH_AREAS));
    if let Some(workspace) = workspace
        && let (_, Some(view)) = window::view(
            client,
            snapshot,
            &current,
            &workspace.workspace_id,
            deadline,
            signals,
        )
        .map_err(client_refused)?
    {
        let area = view.areas.into_iter().find(|area| {
            area.terminal_context_id == target.terminal_context_id
                && area.shown_tab_id.as_ref() == Some(&target.tab_id)
        });
        return Ok(Shown {
            zoomed: area
                .as_ref()
                .is_some_and(|area| area.maximized_panel_id.is_some()),
            focused_panel_id: area.and_then(|area| area.focused_panel_id),
            layout: None,
        });
    }
    let selection = current.view.selection.filter(|selection| {
        selection.terminal_context_id == target.terminal_context_id
            && selection.tab_id.as_ref() == Some(&target.tab_id)
    });
    Ok(Shown {
        zoomed: selection.as_ref().is_some_and(|selection| selection.zoomed),
        focused_panel_id: selection.and_then(|selection| selection.panel_id),
        layout: None,
    })
}

/// How the Client lays `target`'s Tab out; none from a Client that reports no layout.
pub(super) fn layout(
    client: &mut LocalClient,
    original: &ClientViewRecord,
    snapshot: &Snapshot,
    target: &Panel,
    deadline: Instant,
    signals: &mut ArmedSignals,
) -> Result<Option<ClientPanelLayout>, Failure> {
    read_layout(client, original, snapshot, target, deadline, signals).map(|(_, layout)| layout)
}

/// One layout read with the record it was addressed at. It has no effect, so the Client is asked
/// again when it refused only because its view had moved or a passing step held it.
fn read_layout(
    client: &mut LocalClient,
    original: &ClientViewRecord,
    snapshot: &Snapshot,
    target: &Panel,
    deadline: Instant,
    signals: &mut ArmedSignals,
) -> Result<(ClientViewRecord, Option<ClientPanelLayout>), Failure> {
    let mut addresses = 1;
    loop {
        let current = observe(client, original, snapshot, deadline, signals)?;
        let answer = submit(
            client,
            &current,
            snapshot,
            ClientViewIntent::Layout {
                terminal_context_id: target.terminal_context_id.clone(),
                tab_id: target.tab_id.clone(),
                panel_id: target.panel_id.clone(),
            },
            deadline,
            signals,
        )?;
        let outcome = answer.reply.as_ref().map(|reply| &reply.outcome);
        let Some(failure) = control::submission_refusal(answer.exit_code(), outcome) else {
            let Some(ClientViewOutcome::Operation { operation }) =
                answer.reply.map(|reply| reply.outcome)
            else {
                return Err(Failure::new(FailureKind::ProtocolInvalid));
            };
            let ClientViewControlStatus::LayoutRead { layout, .. } = operation.status else {
                return Err(Failure::new(FailureKind::ProtocolInvalid));
            };
            return Ok((current, Some(*layout)));
        };
        if control::unsupported(&failure) {
            return Ok((current, None));
        }
        if addresses == view_fence::ADDRESSES || !view_fence::readdressable(failure.client_refusal)
        {
            return Err(client_refused(failure));
        }
        addresses += 1;
        view_fence::settle(failure.client_refusal, deadline, signals)?;
    }
}

/// The split `identity` names in `target`'s Tab, unless the Tab no longer holds it so.
pub(super) fn split_path(
    snapshot: &Snapshot,
    target: &Panel,
    identity: &ClientSplitIdentity,
) -> Option<ClientSplitPath> {
    fn walk(
        node: &PanelNode,
        identity: &ClientSplitIdentity,
        path: &mut Vec<u8>,
    ) -> Option<ClientSplitPath> {
        let PanelNode::Split {
            split_id, children, ..
        } = node
        else {
            return None;
        };
        if *split_id == identity.split_id {
            return (children[0].slot_id == identity.first_slot_id
                && children[1].slot_id == identity.second_slot_id)
                .then(|| ClientSplitPath::new(path.clone()).ok())
                .flatten();
        }
        for (index, child) in children.iter().enumerate() {
            path.push(u8::try_from(index).ok()?);
            let found = walk(&child.node, identity, path);
            path.pop();
            if found.is_some() {
                return found;
            }
        }
        None
    }
    walk(target.tab_root(snapshot)?, identity, &mut vec![])
}

/// The split that places `target`.
pub(super) fn parent_split(snapshot: &Snapshot, target: &Panel) -> Option<ClientSplitIdentity> {
    fn find(node: &PanelNode, target: &Panel) -> Option<ClientSplitIdentity> {
        let PanelNode::Split {
            split_id, children, ..
        } = node
        else {
            return None;
        };
        if children.iter().any(|child| matches!(&child.node, PanelNode::Panel(panel) if panel.panel_id == target.panel_id)) {
            return Some(ClientSplitIdentity {
                split_id: split_id.clone(),
                first_slot_id: children[0].slot_id.clone(),
                second_slot_id: children[1].slot_id.clone(),
            });
        }
        children.iter().find_map(|child| find(&child.node, target))
    }
    find(target.tab_root(snapshot)?, target)
}

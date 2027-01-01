//! Bounded physical Agent checkpoints, read from one machine's Session over its observation port:
//! the Agent rows of every bound terminal, joined from the Session's states, titles, metadata,
//! reports and names, and fenced so that all of them describe one report revision.

// module-layer: workflow

mod metadata;
mod names;
mod titles;

use super::checkpoint::{Checkpoint, Row, Target, settled_states};
use super::placement::{Placement, placements, places};
use crate::machine_observation::port::{ObservationPort, snapshot};
use crate::workbench_projection::{ClientContextLocation, ClientContextTarget};
use orchbee_client_exchange::time::Instant;
use orchbee_workbench_protocol::{
    AgentViewAction, AgentViewOutcome, AgentViewRequest, AgentViewSnapshot,
    MAXIMUM_TERMINAL_AGENT_STATE_ROWS, PanelAgentAction, PanelAgentRequest, PanelAgentView,
    ProtocolVersion, Snapshot, TerminalAgentStateRow, TerminalAgentStateSnapshot,
    TerminalPresentationId, WorkbenchRevision,
};
use std::{
    collections::{BTreeMap, BTreeSet},
    sync::Arc,
};

/// The most bytes of answers that one checkpoint read takes in.
const MAXIMUM_BYTES: usize = 8 * 1024 * 1024;

fn source_view(
    port: &mut impl ObservationPort,
    snapshot: &Snapshot,
    deadline: Instant,
) -> Result<AgentViewSnapshot, ()> {
    port.check(deadline)?;
    let request_id = port.request_id()?;
    match port
        .exchanges()
        .agent_view(
            AgentViewRequest {
                protocol_version: ProtocolVersion,
                request_id,
                session_id: snapshot.session_id.clone(),
                action: AgentViewAction::Read {},
            },
            deadline,
        )
        .map_err(|_| ())?
        .outcome
    {
        AgentViewOutcome::Available { snapshot } => Ok(snapshot),
        AgentViewOutcome::Failed { .. } => Err(()),
    }
}

fn states(
    port: &mut impl ObservationPort,
    snapshot: &Snapshot,
    ids: &[TerminalPresentationId],
    deadline: Instant,
) -> Result<(WorkbenchRevision, Vec<TerminalAgentStateRow>), ()> {
    port.check(deadline)?;
    let request_id = port.request_id()?;
    let result = port
        .exchanges()
        .panel_agent(
            PanelAgentRequest {
                protocol_version: ProtocolVersion,
                request_id,
                session_id: snapshot.session_id.clone(),
                action: PanelAgentAction::States {
                    presentation_ids: ids.to_vec(),
                },
            },
            deadline,
        )
        .map_err(|_| ())?;
    settled_states(snapshot, ids, result.outcome)
}

/// The machine's Agent checkpoint at its current Snapshot.
///
/// # Errors
/// When the read must stop, or the Session's answers do not join into one checkpoint.
#[expect(
    clippy::result_unit_err,
    reason = "application-private boundary whose callers only branch on failure"
)]
pub fn read(port: &mut impl ObservationPort, deadline: Instant) -> Result<Arc<Checkpoint>, ()> {
    let snapshot = snapshot(port, deadline)?;
    read_at(port, &snapshot, deadline)
}

/// Reuse the physical checkpoint owner inside a caller's already-admitted snapshot span.
///
/// # Errors
/// When the read must stop, or the Session's answers do not join into one checkpoint.
#[expect(
    clippy::result_unit_err,
    reason = "application-private boundary whose callers only branch on failure"
)]
pub fn read_at(
    port: &mut impl ObservationPort,
    snapshot: &Snapshot,
    deadline: Instant,
) -> Result<Arc<Checkpoint>, ()> {
    let initial_view = source_view(port, snapshot, deadline)?;
    let StateCheckpoint {
        placements,
        mut observed,
        revision: head,
        mut bytes,
    } = read_states_at(port, snapshot, deadline)?;
    let mut titles = titles::read(port, snapshot, &observed, deadline, &mut bytes)?;
    let mut metadata = metadata::read(
        port,
        snapshot,
        &placements,
        deadline,
        &mut bytes,
        Some(head),
    )?;
    let names = names::read(port, deadline, &mut bytes)?;
    confirm(port, snapshot, head, deadline)?;
    if source_view(port, snapshot, deadline)? != initial_view {
        return Err(());
    }
    port.check(deadline)?;
    let mut rows = Vec::new();
    for placement in placements {
        if let Some(Some(state)) = observed.remove(&placement.member)
            && let Some(agent) = state.agent
        {
            let terminal_title = titles.remove(&placement.member).ok_or(())?;
            let extra = metadata.remove(&placement.member).ok_or(())?;
            let report = extra.report.ok_or(())?;
            if report.agent.as_ref() != Some(&agent)
                || report.state != state.state
                || report.completion != state.completion
            {
                return Err(());
            }
            let effective = extra
                .metadata
                .presentation(Some(&agent), report.authority_source.as_deref());
            rows.push(Row {
                seen: true,
                name: names.iter().find_map(|named| match &named.target {
                    orchbee_agent_observation_protocol::AgentNameTarget::Terminal { binding }
                        if binding == &state.binding =>
                    {
                        Some(named.name.as_str().to_owned())
                    }
                    orchbee_agent_observation_protocol::AgentNameTarget::Session { .. }
                    | orchbee_agent_observation_protocol::AgentNameTarget::Terminal { .. } => None,
                }),
                order: placement.order,
                metadata: effective,
                tokens: extra.metadata.tokens,
                sequence: state.sequence,
                target: Target {
                    context: placement.context,
                    tab: placement.tab,
                    panel: placement.panel,
                    member: placement.member,
                    terminal: placement.terminal,
                    physical: state.binding,
                    agent,
                },
                primary: placement.primary,
                label: placement.label,
                label_custom: placement.label_custom,
                conversation_title: placement.conversation_title,
                workspace: placement.workspace,
                tab_label: placement.tab_label,
                mark: placement.mark,
                terminal_title,
                state: state.state,
                completion: state.completion,
                since: state.display_state_since,
            });
        }
    }
    let mut contexts = Vec::new();
    contexts.extend(
        snapshot
            .navigation
            .ordered_workspaces()
            .map_err(|_| ())?
            .into_iter()
            .map(|(_, w)| ClientContextTarget {
                session_id: snapshot.session_id.clone(),
                location: ClientContextLocation::Workspace {
                    workspace_id: w.workspace_id.clone(),
                    terminal_context_id: w.terminal_context_id.clone(),
                },
            }),
    );
    Ok(Arc::new(Checkpoint {
        contexts: contexts.into(),
        session_id: snapshot.session_id.clone(),
        report_revision: head,
        view: initial_view,
        rows: rows.into(),
    }))
}

/// Undecorated complete physical states preserve no-Agent incarnation witnesses.
/// The caller must confirm the revision after its other source reads.
pub struct StateCheckpoint {
    pub placements: Vec<Placement>,
    pub observed: BTreeMap<TerminalPresentationId, Option<TerminalAgentStateSnapshot>>,
    pub revision: WorkbenchRevision,
    bytes: usize,
}

/// A state checkpoint over the fixture Workbench's placements at revision 7, holding `states`
/// for their presentations and nothing observed for the rest.
///
/// # Panics
/// When a state names no presentation of the fixture Workbench.
#[cfg(any(test, feature = "test-support"))]
#[must_use]
pub fn state_checkpoint(states: Vec<TerminalAgentStateSnapshot>) -> StateCheckpoint {
    let placements = placements(&super::test_support::fixture()).unwrap();
    let mut observed = placements
        .iter()
        .map(|p| (p.member.clone(), None))
        .collect::<BTreeMap<_, _>>();
    for state in states {
        observed.insert(
            TerminalPresentationId::parse(state.binding.presentation_id.as_str()).unwrap(),
            Some(state),
        );
    }
    StateCheckpoint {
        placements,
        observed,
        revision: WorkbenchRevision::new(7),
        bytes: 0,
    }
}

/// Every placed terminal's physical state at `snapshot`, under one report revision.
///
/// # Errors
/// When the read must stop, or the answers do not cover the placements under one revision.
#[expect(
    clippy::result_unit_err,
    reason = "application-private boundary whose callers only branch on failure"
)]
pub fn read_states_at(
    port: &mut impl ObservationPort,
    snapshot: &Snapshot,
    deadline: Instant,
) -> Result<StateCheckpoint, ()> {
    let placements = placements(snapshot)?;
    let ids: Vec<_> = placements.iter().map(|p| p.member.clone()).collect();
    let mut revision = None;
    let mut observed = BTreeMap::new();
    let mut bytes = 0usize;
    for chunk in ids.chunks(MAXIMUM_TERMINAL_AGENT_STATE_ROWS) {
        let (head, rows) = states(port, snapshot, chunk, deadline)?;
        if revision.is_some_and(|old| old != head) {
            return Err(());
        }
        revision = Some(head);
        for row in rows {
            bytes = bytes
                .checked_add(serde_json::to_vec(&row).map_err(|_| ())?.len())
                .ok_or(())?;
            if bytes > MAXIMUM_BYTES || observed.insert(row.presentation_id, row.snapshot).is_some()
            {
                return Err(());
            }
        }
    }
    let revision = match revision {
        Some(revision) => revision,
        None => {
            let (head, rows) = states(port, snapshot, &[], deadline)?;
            if !rows.is_empty() {
                return Err(());
            }
            head
        }
    };
    Ok(StateCheckpoint {
        placements,
        observed,
        revision,
        bytes,
    })
}

/// What each terminal whose Worker serves none in `states` last reported of its Agent, where it
/// reported one. On a machine that lost its connection, that Agent goes on. A terminal left
/// unserved beside others of its Worker is gone instead, as with its Host, and has no row. The
/// caller confirms the revision of `states` after its other source reads.
///
/// # Errors
/// When the read must stop, or the reports do not stand under the revision of `states`.
#[expect(
    clippy::result_unit_err,
    reason = "application-private boundary whose callers only branch on failure"
)]
pub fn read_last_heard_at(
    port: &mut impl ObservationPort,
    snapshot: &Snapshot,
    states: &StateCheckpoint,
    deadline: Instant,
) -> Result<BTreeMap<TerminalPresentationId, PanelAgentView>, ()> {
    let served =
        |placement: &&Placement| matches!(states.observed.get(&placement.member), Some(Some(_)));
    let serving: BTreeSet<_> = (states.placements.iter())
        .filter(served)
        .map(|placement| placement.terminal.worker_id.as_str())
        .collect();
    let unserved: Vec<_> = (states.placements.iter())
        .filter(|placement| !serving.contains(placement.terminal.worker_id.as_str()))
        .cloned()
        .collect();
    let mut bytes = states.bytes;
    let reports = metadata::reports(
        port,
        snapshot,
        &unserved,
        deadline,
        &mut bytes,
        states.revision,
    )?;
    Ok(reports
        .into_iter()
        .filter_map(|(member, report)| Some((member, report.filter(|r| r.agent.is_some())?)))
        .collect())
}

/// A final report fence lets a composite read prove overlap with another source.
///
/// # Errors
/// When the read must stop, or the Session's report revision moved past `revision`.
#[expect(
    clippy::result_unit_err,
    reason = "application-private boundary whose callers only branch on failure"
)]
pub fn confirm(
    port: &mut impl ObservationPort,
    snapshot: &Snapshot,
    revision: WorkbenchRevision,
    deadline: Instant,
) -> Result<(), ()> {
    let (head, rows) = states(port, snapshot, &[], deadline)?;
    if head != revision || !rows.is_empty() {
        return Err(());
    }
    port.check(deadline)
}

/// Whether `target`'s terminal still runs its Agent where `snapshot` places it.
///
/// # Errors
/// When the read must stop, or the terminal no longer runs the Agent there.
#[expect(
    clippy::result_unit_err,
    reason = "application-private boundary whose callers only branch on failure"
)]
pub fn verify(
    port: &mut impl ObservationPort,
    snapshot: &Snapshot,
    target: &Target,
    deadline: Instant,
) -> Result<(), ()> {
    if !places(snapshot, target) {
        return Err(());
    }
    let (_, rows) = states(
        port,
        snapshot,
        std::slice::from_ref(&target.member),
        deadline,
    )?;
    if !target.runs_in(rows.first()) {
        return Err(());
    }
    port.check(deadline)
}

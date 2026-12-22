//! Endpoint-qualified Client acknowledgements; a complete read never acknowledges a changed version
//! that hands the person something new.

// module-layer: state

use super::checkpoint::{Checkpoint, MAXIMUM_ROWS};
use crate::agent_unread::{TerminalVersion, UnreadVersion};
use crate::machines::Choice;
use orchbee_agent_observation_protocol::AgentLaunchBinding;
use orchbee_workbench_protocol::{
    ClientTerminalAgentAttentionSnapshot, PanelAgentState, SessionId, TerminalPresentationId,
    WorkbenchRevision,
};
use std::collections::BTreeMap;
use std::sync::Arc;
#[derive(Clone, Debug, Eq, PartialEq)]
struct Version {
    binding: AgentLaunchBinding,
    sequence: WorkbenchRevision,
    agent: String,
    facts: UnreadVersion,
    seen: bool,
}
#[derive(Clone, Debug, Eq, PartialEq)]
struct Endpoint {
    choice: Choice,
    session: SessionId,
    report: WorkbenchRevision,
    versions: BTreeMap<TerminalPresentationId, Version>,
}
fn terminal_version<'a>(
    binding: &'a AgentLaunchBinding,
    sequence: WorkbenchRevision,
    agent: &'a str,
    state: PanelAgentState,
) -> TerminalVersion<'a, PanelAgentState> {
    TerminalVersion {
        generation: binding.generation.as_str(),
        host: (
            binding.host_epoch.as_str(),
            binding.host_terminal_id.as_str(),
        ),
        sequence: sequence.value(),
        agent: Some(agent),
        state,
    }
}
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub(crate) struct Attention {
    endpoints: Vec<Endpoint>,
}
impl Attention {
    pub(crate) fn retain(&mut self, mut exists: impl FnMut(&Choice) -> bool) {
        self.endpoints.retain(|e| exists(&e.choice));
    }
    pub(crate) fn project(
        &mut self,
        choice: &Choice,
        round: &Arc<Checkpoint>,
    ) -> Result<Arc<Checkpoint>, ()> {
        let previous = self
            .endpoints
            .iter()
            .find(|e| &e.choice == choice && e.session == round.session_id);
        if previous.is_some_and(|e| e.report > round.report_revision)
            || round.rows.len() > MAXIMUM_ROWS
        {
            return Err(());
        }
        let mut versions = BTreeMap::new();
        let mut rows = Vec::with_capacity(round.rows.len());
        for row in round.rows.iter() {
            if row.target.physical.presentation_id.as_str() != row.target.member.as_str()
                || row.target.context.session_id != round.session_id
            {
                return Err(());
            }
            let current = terminal_version(
                &row.target.physical,
                row.sequence,
                &row.target.agent,
                row.state,
            );
            let old = previous
                .and_then(|e| e.versions.get(&row.target.member))
                .filter(|v| {
                    terminal_version(&v.binding, v.sequence, &v.agent, v.facts.state)
                        .continues_in(&current)
                });
            if old.is_some_and(|v| {
                v.sequence > row.sequence
                    || (v.sequence == row.sequence
                        && (v.agent != row.target.agent || v.facts.state != row.state))
            }) {
                return Err(());
            }
            let facts = UnreadVersion {
                state: row.state,
                completion: row.completion,
            };
            let seen = previous.is_none()
                || match old {
                    Some(v) if v.sequence == row.sequence => v.seen,
                    _ => crate::agent_unread::version_starts_seen(
                        old.filter(|v| v.agent == row.target.agent)
                            .map(|v| (v.facts, v.seen)),
                        facts,
                    ),
                };
            if versions
                .insert(
                    row.target.member.clone(),
                    Version {
                        binding: row.target.physical.clone(),
                        sequence: row.sequence,
                        agent: row.target.agent.clone(),
                        facts,
                        seen,
                    },
                )
                .is_some()
            {
                return Err(());
            }
            let mut projected = row.clone();
            projected.seen = seen;
            rows.push(projected);
        }
        let next = Endpoint {
            choice: choice.clone(),
            session: round.session_id.clone(),
            report: round.report_revision,
            versions,
        };
        if let Some(index) = self.endpoints.iter().position(|e| &e.choice == choice) {
            self.endpoints[index] = next;
        } else {
            if self.endpoints.len() >= 65 {
                return Err(());
            }
            self.endpoints.push(next);
        }
        if rows.as_slice() == round.rows.as_ref() {
            Ok(round.clone())
        } else {
            Ok(Arc::new(Checkpoint {
                rows: rows.into(),
                ..round.as_ref().clone()
            }))
        }
    }
    pub(crate) fn acknowledge(
        &mut self,
        choice: &Choice,
        snapshot: &ClientTerminalAgentAttentionSnapshot,
    ) -> bool {
        if snapshot.validate().is_err() {
            return false;
        }
        let Some(endpoint) = self.endpoints.iter_mut().find(|e| &e.choice == choice) else {
            return false;
        };
        if snapshot.report_revision < endpoint.report {
            return false;
        }
        let mut changed = false;
        for entry in &snapshot.entries {
            let Some(state) = &entry.state else {
                continue;
            };
            if let Some(version) = endpoint
                .versions
                .values_mut()
                .find(|v| v.binding == entry.binding && v.sequence == state.sequence)
            {
                changed |= version.seen != state.seen;
                version.seen = state.seen;
            }
        }
        changed
    }
}
#[cfg(test)]
mod tests;

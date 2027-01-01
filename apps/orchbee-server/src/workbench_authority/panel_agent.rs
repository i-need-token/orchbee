//! Bounded explicit reports commit after generation, capacity and receipt checks under the Session gate.
use super::{
    WorkbenchAuthority,
    agent_reports::{Author, Event, Reports},
    report_membership::{BindingKey, ReportMembership, key},
};
use orchbee_capability_node_protocol::{HostTerminalIdentity, WorkerGeneration};
use orchbee_workbench_protocol::{
    PanelAgentAction as Action, PanelAgentFailure as Failure, PanelAgentOutcome as Outcome,
    PanelAgentReport as Report, PanelAgentRequest, PanelAgentResult, PanelAgentRow,
    PanelAgentState, PresentationAgentRow, PresentationBinding, ProtocolVersion, WorkbenchRequest,
    WorkbenchResponse, WorkbenchRevision, serialize_workbench_request,
    serialize_workbench_response,
};
use std::{
    collections::{BTreeMap, BTreeSet},
    time::Instant,
};
const MAXIMUM_RESOURCES: usize = 4096;
const MAXIMUM_BYTES: usize = 32 * 1024 * 1024;
mod display_time;
pub use display_time::TerminalAgentClock;
mod explanation;
pub use explanation::TerminalAgentExplainContext;
mod observation;
mod semantic;
mod session_agents;
pub use session_agents::SessionAgent;

/// Pure name-ownership observation; never grants canonical Agent authority.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct TerminalAgentNameOwner {
    pub agent: Option<String>,
    pub clear: bool,
}

/// Composition supplies a uniquely retained physical generation for a committed logical terminal.
/// A report request cannot construct this fact or claim its process is alive.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct TerminalAgentBinding {
    pub binding: PresentationBinding,
    pub worker_generation: WorkerGeneration,
    pub identity: HostTerminalIdentity,
}
#[derive(Clone, Debug)]
struct Resource {
    physical: TerminalAgentBinding,
    reports: Reports,
    explicit_revision: u64,
    semantic: semantic::SemanticHistory,
    shown: display_time::DisplayTime,
    bytes: usize,
}
#[derive(Default)]
pub(super) struct PanelAgents {
    resources: BTreeMap<BindingKey, Resource>,
    /// Terminals an accepted Close is removing: their Agents are neither listed nor observable,
    /// although the terminals stay members until the Close's publication lands.
    removing: BTreeSet<BindingKey>,
    revision: u64,
    /// How often a terminal's Agent became another one or went into another state.
    changes: u64,
    bytes: usize,
    origin: Option<Instant>,
}
impl PanelAgents {
    fn time(&self, now: Instant) -> Result<u64, Failure> {
        self.time_from(now, now)
    }
    fn time_from(&self, now: Instant, initial_origin: Instant) -> Result<u64, Failure> {
        let origin = self.origin.unwrap_or(initial_origin);
        let distance = if now >= origin {
            now.duration_since(origin)
        } else {
            origin.duration_since(now)
        };
        let nanos = u64::try_from(distance.as_nanos()).map_err(|_| Failure::ClockOverflow)?;
        if now >= origin {
            (1_u64 << 63).checked_add(nanos)
        } else {
            (1_u64 << 63).checked_sub(nanos)
        }
        .ok_or(Failure::ClockOverflow)
    }
    fn maintain(
        &mut self,
        membership: &ReportMembership,
        facts: &BTreeMap<BindingKey, &TerminalAgentBinding>,
    ) -> Result<(), Failure> {
        let remove: Vec<_> = self
            .resources
            .iter()
            .filter(|(key, resource)| {
                !membership.live.contains(*key)
                    || facts
                        .get(*key)
                        .is_some_and(|fact| **fact != resource.physical)
            })
            .map(|(key, _)| key.clone())
            .collect();
        if remove.is_empty() {
            return Ok(());
        }
        let revision = self
            .revision
            .checked_add(1)
            .ok_or(Failure::RevisionExhausted)?;
        for key in remove {
            if let Some(resource) = self.resources.remove(&key) {
                self.bytes -= resource.bytes;
            }
        }
        self.revision = revision;
        Ok(())
    }
    /// What the owner answers changes with the removing set, so a change advances the revision
    /// every Client fences its reads with.
    fn exclude(&mut self, removing: BTreeSet<BindingKey>) -> Result<(), Failure> {
        if removing == self.removing {
            return Ok(());
        }
        self.revision = self
            .revision
            .checked_add(1)
            .ok_or(Failure::RevisionExhausted)?;
        self.removing = removing;
        Ok(())
    }
}
fn retained_bytes(reports: &Reports) -> Result<usize, Failure> {
    if reports == &Reports::default() {
        Ok(0)
    } else {
        reports.admitted_bytes().map(|bytes| bytes + 256)
    }
}
fn event(report: &Report) -> Result<Event, Failure> {
    let author =
        |source: &str, agent: &str| Author::new(source, agent).ok_or(Failure::InvalidRequest);
    Ok(match report {
        Report::State {
            source,
            agent,
            state,
            message,
            sequence,
            ..
        } => Event::State {
            author: author(source, agent)?,
            status: *state,
            message: message.clone(),
            sequence: *sequence,
        },
        Report::Clear { source, sequence } => Event::Clear {
            source: source.clone(),
            sequence: *sequence,
        },
        Report::Release {
            source,
            agent,
            sequence,
        } => Event::Release {
            author: author(source, agent)?,
            sequence: *sequence,
        },
    })
}
impl WorkbenchAuthority {
    /// Consumes completion only after input was accepted for this exact physical generation, or a
    /// person acknowledged it there with `completion-acknowledge`. Provider status and its unread
    /// sequence remain unchanged.
    pub fn acknowledge_terminal_agent_input(
        &mut self,
        target: &TerminalAgentBinding,
        clock: TerminalAgentClock,
    ) -> Result<bool, Failure> {
        let key = key(&target.binding);
        let Some(prior) = self
            .panel_agent
            .resources
            .get(&key)
            .filter(|r| &r.physical == target)
        else {
            return Ok(false);
        };
        let before = prior.reports.view();
        let mut reports = prior.reports.clone();
        if !reports.acknowledge_input() {
            return Ok(false);
        }
        let candidate = Resource::prepare(
            target.clone(),
            reports,
            prior.explicit_revision,
            Some(prior),
            clock,
        )?;
        let bytes = self
            .panel_agent
            .bytes
            .checked_sub(prior.bytes)
            .and_then(|n| n.checked_add(candidate.bytes))
            .filter(|n| *n <= MAXIMUM_BYTES)
            .ok_or(Failure::ResourceLimit)?;
        let revision = self
            .panel_agent
            .revision
            .checked_add(1)
            .ok_or(Failure::RevisionExhausted)?;
        let after = candidate.reports.view();
        self.panel_agent.resources.insert(key, candidate);
        self.panel_agent.bytes = bytes;
        self.panel_agent.revision = revision;
        self.publish_agent_change(&target.binding, &before, &after);
        Ok(true)
    }

    /// How often an Agent here became another one or went into another state.
    #[must_use]
    pub const fn agent_changes(&self) -> u64 {
        self.panel_agent.changes
    }

    fn publish_agent_change(
        &mut self,
        binding: &PresentationBinding,
        before: &orchbee_workbench_protocol::PanelAgentView,
        after: &orchbee_workbench_protocol::PanelAgentView,
    ) {
        if before == after {
            return;
        }
        if before.agent != after.agent || before.state != after.state {
            self.panel_agent.changes += 1;
        }
        // A completion that begins to await input is one finished turn, recorded once for each
        // Workspace that shows the terminal.
        let awaiting = orchbee_workbench_protocol::AgentCompletion::AwaitingInput;
        let completed = after.completion == awaiting
            && (before.completion != awaiting || before.agent != after.agent);
        let mut completed_in = Vec::new();
        let membership = ReportMembership::read(self.snapshot());
        let journal = self.event_journal();
        for (id, panel_id) in &membership.owners {
            if membership
                .presentations
                .get(id.as_str())
                .and_then(Option::as_ref)
                != Some(binding)
            {
                continue;
            }
            let Some(pane) = crate::semantic_events::semantic_pane(
                self.snapshot(),
                &orchbee_workbench_protocol::SemanticEventSource {
                    panel_id: panel_id.clone(),
                    presentation_id: Some(id.clone()),
                },
            ) else {
                continue;
            };
            let workspace = journal.workspace_for_context(&pane.terminal_context_id);
            if completed
                && let Some(workspace) = &workspace
                && !completed_in.contains(workspace)
            {
                journal.agent_completed(workspace.clone());
                completed_in.push(workspace.clone());
            }
            let data = orchbee_workbench_protocol::SemanticEventData::Agent {
                pane,
                report: after.clone(),
                exited: false,
            };
            if before.agent != after.agent && after.agent.is_some() {
                journal.publish(
                    self.snapshot().revision,
                    workspace.clone(),
                    orchbee_workbench_protocol::SemanticEventKind::PaneAgentDetected,
                    data.clone(),
                );
            }
            if before.agent != after.agent || before.state != after.state {
                journal.publish(
                    self.snapshot().revision,
                    workspace.clone(),
                    orchbee_workbench_protocol::SemanticEventKind::PaneAgentStatusChanged,
                    data.clone(),
                );
            }
            journal.publish(
                self.snapshot().revision,
                workspace,
                orchbee_workbench_protocol::SemanticEventKind::PaneUpdated,
                data,
            );
        }
    }
    /// Executes an explicit report or read against current committed membership and retained facts.
    /// The caller holds the Session gate; source strings never supply physical or process proof.
    pub fn panel_agent(
        &mut self,
        request: PanelAgentRequest,
        facts: &[TerminalAgentBinding],
        now: Instant,
        clock: TerminalAgentClock,
    ) -> PanelAgentResult {
        let outcome = self
            .panel_agent_outcome(&request, facts, now, clock)
            .unwrap_or_else(|reason| Outcome::Failed { reason });
        PanelAgentResult {
            protocol_version: ProtocolVersion,
            request_id: request.request_id,
            session_id: request.session_id,
            outcome,
        }
    }
    /// Once a Close of a Panel, Tab, set, Workspace or group is accepted, its terminals' Agents
    /// leave every Agent list and can no longer be addressed; a Close that stops gives them back.
    fn removing_terminals(&self, membership: &ReportMembership) -> BTreeSet<BindingKey> {
        let mut removing = ReportMembership::context_terminals(
            self.snapshot(),
            self.workspace_group_removing_contexts(),
        );
        removing.extend(
            self.close_removing_terminals()
                .chain(self.tab_set_removing_terminals())
                .map(key),
        );
        removing.retain(|terminal| membership.live.contains(terminal));
        removing
    }

    /// The presentations of the terminals an accepted Close is removing, by the same rule the
    /// physical Agent side uses. The canonical Agent read hides a session bound only to them.
    pub fn agent_removing_presentations(&self) -> BTreeSet<String> {
        let membership = ReportMembership::read(self.snapshot());
        let removing = self.removing_terminals(&membership);
        membership
            .presentations
            .iter()
            .filter(|(_, binding)| {
                binding
                    .as_ref()
                    .is_some_and(|binding| removing.contains(&key(binding)))
            })
            .map(|(presentation, _)| presentation.clone())
            .collect()
    }

    fn panel_agent_outcome(
        &mut self,
        request: &PanelAgentRequest,
        facts: &[TerminalAgentBinding],
        now: Instant,
        clock: TerminalAgentClock,
    ) -> Result<Outcome, Failure> {
        serialize_workbench_request(&WorkbenchRequest::PanelAgent(request.clone()))
            .map_err(|_| Failure::InvalidRequest)?;
        if self.retired {
            return Err(Failure::Unavailable);
        }
        if request.session_id != *self.session_id() {
            return Err(Failure::SessionMismatch);
        }
        if facts.len() > MAXIMUM_RESOURCES {
            return Err(Failure::ResourceLimit);
        }
        let membership = ReportMembership::read(self.snapshot());
        let mut physical = BTreeMap::new();
        for fact in facts {
            let key = key(&fact.binding);
            if !membership.live.contains(&key) {
                return Err(Failure::BindingChanged);
            }
            if physical
                .insert(key, fact)
                .is_some_and(|previous| previous != fact)
            {
                return Err(Failure::BindingChanged);
            }
        }
        self.panel_agent.maintain(&membership, &physical)?;
        let removing = self.removing_terminals(&membership);
        self.panel_agent.exclude(removing)?;
        let workbench_revision = self.snapshot().revision;
        let result = |outcome: Outcome| PanelAgentResult {
            protocol_version: ProtocolVersion,
            request_id: request.request_id.clone(),
            session_id: request.session_id.clone(),
            outcome,
        };
        let admit_result = |outcome: &Outcome| {
            serialize_workbench_response(&WorkbenchResponse::PanelAgent(result(outcome.clone())))
                .map(|_| ())
                .map_err(|_| Failure::ResultTooLarge)
        };
        match &request.action {
            // Host diagnostics and physical titles are composed by LocalTerminalService, never by
            // the canonical owner. Identity results belong to the Session's process observation,
            // a conversation's record to the Client connection that shows it, and keys typed into
            // an Agent's interface, its screen read as one, and what Agents that work with each other
            // ask to the terminal service.
            Action::Explain { .. }
            | Action::Titles { .. }
            | Action::PresentationTitles { .. }
            | Action::Identify { .. }
            | Action::Confirmations { .. }
            | Action::ConfirmationChoose { .. }
            | Action::ConfirmationDecline { .. }
            | Action::QuotaResumes { .. }
            | Action::QuotaResumeChoose { .. }
            | Action::Conversation { .. }
            | Action::InterfaceAct { .. }
            | Action::Interface { .. }
            | Action::StartedBy { .. }
            | Action::LastAnswer { .. }
            | Action::MessageArrived { .. }
            | Action::Directories { .. }
            | Action::TypedStart { .. } => Err(Failure::Unavailable),
            Action::CompletionAcknowledge {
                presentation_id,
                expected_binding,
            } => {
                if !membership.owners.contains_key(presentation_id) {
                    return Err(Failure::NotFound);
                }
                let binding = membership
                    .presentations
                    .get(presentation_id.as_str())
                    .ok_or(Failure::NotFound)?
                    .clone()
                    .ok_or(Failure::Unbound)?;
                if &binding != expected_binding {
                    return Err(Failure::BindingChanged);
                }
                let target = (*physical.get(&key(&binding)).ok_or(Failure::Unavailable)?).clone();
                let outcome = |changed| Outcome::CompletionAcknowledged {
                    presentation_id: presentation_id.clone(),
                    binding: binding.clone(),
                    changed,
                };
                admit_result(&outcome(false))?;
                let changed = self.acknowledge_terminal_agent_input(&target, clock)?;
                Ok(outcome(changed))
            }
            Action::States { presentation_ids } => {
                let outcome = self.agent_states(presentation_ids, &membership, &physical)?;
                admit_result(&outcome)?;
                Ok(outcome)
            }
            Action::Observe {
                binding,
                after_sequence,
            } => {
                let outcome =
                    self.observe_agent(binding, *after_sequence, &membership, &physical)?;
                admit_result(&outcome)?;
                Ok(outcome)
            }
            Action::ReadPresentations { presentation_ids } => {
                let mut presentations = Vec::new();
                for id in presentation_ids {
                    let panel_id = membership.owners.get(id).ok_or(Failure::NotFound)?.clone();
                    let binding = membership
                        .presentations
                        .get(id.as_str())
                        .ok_or(Failure::NotFound)?
                        .clone();
                    let report = binding.as_ref().map(|b| {
                        self.panel_agent
                            .resources
                            .get(&key(b))
                            .map_or_else(Default::default, |r| r.reports.view())
                    });
                    presentations.push(PresentationAgentRow {
                        presentation_id: id.clone(),
                        panel: PanelAgentRow {
                            panel_id,
                            binding,
                            report,
                        },
                    });
                }
                let outcome = Outcome::PresentationsRead {
                    workbench_revision,
                    report_revision: WorkbenchRevision::new(self.panel_agent.revision),
                    presentations,
                };
                admit_result(&outcome)?;
                Ok(outcome)
            }
            Action::Read { panel_ids } => {
                let mut panels = Vec::new();
                for id in panel_ids {
                    let binding = membership
                        .panel_binding(id, None)
                        .ok_or(Failure::NotFound)?
                        .clone();
                    let report = binding.as_ref().map(|b| {
                        self.panel_agent
                            .resources
                            .get(&key(b))
                            .map_or_else(Default::default, |r| r.reports.view())
                    });
                    panels.push(PanelAgentRow {
                        panel_id: id.clone(),
                        binding,
                        report,
                    });
                }
                let outcome = Outcome::Read {
                    workbench_revision,
                    report_revision: WorkbenchRevision::new(self.panel_agent.revision),
                    panels,
                };
                admit_result(&outcome)?;
                Ok(outcome)
            }
            Action::Report {
                panel_id,
                expected_binding,
                report,
            }
            | Action::ReportPresentation {
                panel_id,
                expected_binding,
                report,
                ..
            } => {
                let presentation_id = match &request.action {
                    Action::ReportPresentation {
                        presentation_id, ..
                    } => Some(presentation_id),
                    Action::Titles { .. }
                    | Action::PresentationTitles { .. }
                    | Action::ReadPresentations { .. }
                    | Action::Explain { .. }
                    | Action::Identify { .. }
                    | Action::States { .. }
                    | Action::Observe { .. }
                    | Action::Read { .. }
                    | Action::Report { .. }
                    | Action::Confirmations { .. }
                    | Action::ConfirmationChoose { .. }
                    | Action::ConfirmationDecline { .. }
                    | Action::QuotaResumes { .. }
                    | Action::QuotaResumeChoose { .. }
                    | Action::CompletionAcknowledge { .. }
                    | Action::Conversation { .. }
                    | Action::InterfaceAct { .. }
                    | Action::Interface { .. }
                    | Action::StartedBy { .. }
                    | Action::LastAnswer { .. }
                    | Action::MessageArrived { .. }
                    | Action::Directories { .. }
                    | Action::TypedStart { .. } => None,
                };
                let binding = if let Some(id) = presentation_id {
                    if membership.owners.get(id) != Some(panel_id) {
                        return Err(Failure::NotFound);
                    }
                    membership
                        .presentations
                        .get(id.as_str())
                        .ok_or(Failure::NotFound)?
                } else {
                    membership
                        .panel_binding(panel_id, Some(expected_binding))
                        .ok_or(Failure::NotFound)?
                }
                .as_ref()
                .ok_or(Failure::Unbound)?;
                if binding != expected_binding {
                    return Err(Failure::BindingChanged);
                }
                let key = key(binding);
                let physical = physical.get(&key).ok_or(Failure::Unavailable)?;
                let prior = self.panel_agent.resources.get(&key);
                let current = prior.map_or_else(Reports::default, |r| r.reports.clone());
                let before_view = current.view();
                let transition = current.transition(event(report)?, self.panel_agent.time(now)?);
                let mut candidate =
                    Resource::prepare((*physical).clone(), transition.next, 0, prior, clock)?;
                let (next_bytes, bytes) = if transition.changed {
                    let next_bytes = candidate.bytes;
                    let bytes = self
                        .panel_agent
                        .bytes
                        .checked_sub(prior.map_or(0, |r| r.bytes))
                        .and_then(|n| n.checked_add(next_bytes))
                        .filter(|n| *n <= MAXIMUM_BYTES)
                        .ok_or(Failure::ResourceLimit)?;
                    if next_bytes > 0
                        && prior.is_none()
                        && self.panel_agent.resources.len() >= MAXIMUM_RESOURCES
                    {
                        return Err(Failure::ResourceLimit);
                    }
                    (next_bytes, bytes)
                } else {
                    (prior.map_or(0, |r| r.bytes), self.panel_agent.bytes)
                };
                let revision = if transition.changed {
                    self.panel_agent
                        .revision
                        .checked_add(1)
                        .ok_or(Failure::RevisionExhausted)?
                } else {
                    self.panel_agent.revision
                };
                let outcome = if let Some(id) = presentation_id {
                    Outcome::PresentationReported {
                        workbench_revision,
                        report_revision: WorkbenchRevision::new(revision),
                        panel_id: panel_id.clone(),
                        presentation_id: id.clone(),
                        binding: binding.clone(),
                        disposition: transition.disposition,
                        changed: transition.changed,
                        view: Box::new(candidate.reports.view()),
                    }
                } else {
                    Outcome::Reported {
                        workbench_revision,
                        report_revision: WorkbenchRevision::new(revision),
                        panel_id: panel_id.clone(),
                        binding: binding.clone(),
                        disposition: transition.disposition,
                        changed: transition.changed,
                        view: Box::new(candidate.reports.view()),
                    }
                };
                admit_result(&outcome)?;
                let after_view = candidate.reports.view();
                if transition.changed {
                    if next_bytes == 0 {
                        self.panel_agent.resources.remove(&key);
                    } else {
                        candidate.explicit_revision = revision;
                        self.panel_agent.resources.insert(key, candidate);
                    }
                    self.panel_agent.bytes = bytes;
                    self.panel_agent.revision = revision;
                    self.panel_agent.origin.get_or_insert(now);
                }
                self.publish_agent_change(binding, &before_view, &after_view);
                Ok(outcome)
            }
        }
    }
}
#[cfg(test)]
mod tests;

/// Trusted process facts; only a Host observation adapter may supply these to the Session owner.
/// Sample failure is not this value, and cannot be represented as a fabricated exit.
#[derive(Clone, Copy, Debug)]
pub struct TerminalAgentProcessObservation {
    pub observed_at: Instant,
    pub agent: Option<orchbee_agent_observation_protocol::AgentReportProvider>,
    pub fallback: Option<TerminalAgentScreenObservation>,
    pub exited: bool,
}
/// Fresh screen evidence associated with this exact process sample and its start time.
#[derive(Clone, Copy, Debug)]
pub struct TerminalAgentScreenObservation {
    pub state: orchbee_workbench_protocol::PanelAgentState,
    pub visible_blocker: bool,
}
/// Both report and metadata candidates have committed when this result is returned.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct TerminalAgentProcessOutcome {
    pub changed: bool,
    pub agent_released: bool,
    pub report_revision: WorkbenchRevision,
    pub metadata_revision: WorkbenchRevision,
}
impl PanelAgents {
    pub(super) fn blocks_metadata(
        &self,
        binding: &PresentationBinding,
        patch: &orchbee_workbench_protocol::PanelMetadataPatch,
    ) -> bool {
        use orchbee_agent_observation_protocol::AgentReportProvider as Provider;
        let Some(exited) = self
            .resources
            .get(&key(binding))
            .and_then(|r| r.reports.recent_exit_agent())
        else {
            return false;
        };
        patch
            .agent
            .as_ref()
            .and_then(|a| Provider::lookup(a.as_str()))
            == Some(exited)
    }
}
impl WorkbenchAuthority {
    /// Per-binding explicit-report input stamp; process confirmations never advance it.
    /// The physical identity prevents a replacement from inheriting a previous stamp.
    #[must_use]
    pub fn terminal_agent_input_revision(&self, target: &TerminalAgentBinding) -> u64 {
        self.panel_agent
            .resources
            .get(&key(&target.binding))
            .filter(|r| &r.physical == target)
            .map_or(0, |r| r.explicit_revision)
    }
    /// The state of the Agent in `target`; none while no Agent is known there.
    #[must_use]
    pub fn terminal_agent_state(&self, target: &TerminalAgentBinding) -> Option<PanelAgentState> {
        let view = self
            .panel_agent
            .resources
            .get(&key(&target.binding))
            .filter(|r| &r.physical == target)?
            .reports
            .view();
        view.agent.map(|_| view.state)
    }
    /// Commits a trusted sample and its metadata cleanup together after all capacity/revision checks.
    /// `target` must still match an exact retained fact and committed primary or child membership.
    /// # Errors
    /// Refuses retired, rebound, unavailable, overflowing or over-capacity candidates before their commit.
    pub fn observe_terminal_agent(
        &mut self,
        target: &TerminalAgentBinding,
        facts: &[TerminalAgentBinding],
        observation: TerminalAgentProcessObservation,
        now: Instant,
        clock: TerminalAgentClock,
    ) -> Result<TerminalAgentProcessOutcome, Failure> {
        if self.retired {
            return Err(Failure::Unavailable);
        }
        if observation.observed_at > now {
            return Err(Failure::InvalidRequest);
        }
        let membership = ReportMembership::read(self.snapshot());
        let key = key(&target.binding);
        if !membership.live.contains(&key) {
            return Err(Failure::BindingChanged);
        }
        if facts.len() > MAXIMUM_RESOURCES {
            return Err(Failure::ResourceLimit);
        }
        let mut found = false;
        for fact in facts.iter().filter(|fact| fact.binding == target.binding) {
            if fact != target {
                return Err(Failure::BindingChanged);
            }
            found = true;
        }
        if !found {
            return Err(Failure::Unavailable);
        }
        let prior = self.panel_agent.resources.get(&key);
        // A changed physical generation starts from no report facts. No prior source may leak across it.
        let current = prior
            .filter(|r| &r.physical == target)
            .map_or_else(Reports::default, |r| r.reports.clone());
        let before_view = current.view();
        let observation_tick = self.panel_agent.time_from(observation.observed_at, now)?;
        let transition = current.transition(
            Event::Process(super::agent_reports::Process {
                observed_at: observation_tick,
                agent: observation.agent,
                fallback: observation
                    .fallback
                    .map(|f| super::agent_reports::Fallback {
                        status: f.state,
                        visible_blocker: f.visible_blocker,
                    }),
                exited: observation.exited,
            }),
            self.panel_agent.time(now)?,
        );
        let metadata = transition
            .metadata_exit
            .map(|exit| {
                if exit.observed_at != observation_tick {
                    return Err(Failure::InvalidRequest);
                }
                self.panel_metadata
                    .prepare_exit(&target.binding, exit.agent, observation.observed_at)
                    .map_err(|reason| {
                        if reason
                            == orchbee_workbench_protocol::PanelMetadataFailure::RevisionExhausted
                        {
                            Failure::RevisionExhausted
                        } else {
                            Failure::ResourceLimit
                        }
                    })
            })
            .transpose()?
            .flatten();
        let changed = transition.changed || prior.is_some_and(|r| &r.physical != target);
        let candidate = Resource::prepare(
            target.clone(),
            transition.next,
            prior
                .filter(|r| &r.physical == target)
                .map_or(0, |r| r.explicit_revision),
            prior,
            clock,
        )?;
        let (next_bytes, bytes, revision) = if changed {
            let next_bytes = candidate.bytes;
            if next_bytes > 0
                && prior.is_none()
                && self.panel_agent.resources.len() >= MAXIMUM_RESOURCES
            {
                return Err(Failure::ResourceLimit);
            }
            let bytes = self
                .panel_agent
                .bytes
                .checked_sub(prior.map_or(0, |r| r.bytes))
                .and_then(|n| n.checked_add(next_bytes))
                .filter(|n| *n <= MAXIMUM_BYTES)
                .ok_or(Failure::ResourceLimit)?;
            let revision = self
                .panel_agent
                .revision
                .checked_add(1)
                .ok_or(Failure::RevisionExhausted)?;
            (next_bytes, bytes, revision)
        } else {
            (0, self.panel_agent.bytes, self.panel_agent.revision)
        };
        let any_changed = changed || metadata.is_some();
        let after_view = candidate.reports.view();
        if changed {
            if next_bytes == 0 {
                self.panel_agent.resources.remove(&key);
            } else {
                self.panel_agent.resources.insert(key, candidate);
            }
            self.panel_agent.bytes = bytes;
            self.panel_agent.revision = revision;
            self.panel_agent.origin.get_or_insert(now);
        }
        if let Some(metadata) = metadata {
            self.panel_metadata.commit_exit(metadata);
        }
        self.publish_agent_change(&target.binding, &before_view, &after_view);
        Ok(TerminalAgentProcessOutcome {
            changed: any_changed,
            agent_released: transition.released,
            report_revision: WorkbenchRevision::new(revision),
            metadata_revision: self.panel_metadata.revision(),
        })
    }
}

impl WorkbenchAuthority {
    /// Has the reports and history of each terminal that runs on under another physical identity
    /// follow it, where `renamed` gives that identity. Nothing about its Agent changed, so no Agent
    /// event says so; the revision every Client fences its reads with advances, because what they
    /// read names the identity.
    pub fn follow_terminal_agents(
        &mut self,
        renamed: impl Fn(&TerminalAgentBinding) -> Option<TerminalAgentBinding>,
    ) {
        let Some(revision) = self.panel_agent.revision.checked_add(1) else {
            return;
        };
        let mut followed = false;
        for resource in self.panel_agent.resources.values_mut() {
            if let Some(physical) = renamed(&resource.physical) {
                resource.physical = physical;
                followed = true;
            }
        }
        if followed {
            self.panel_agent.revision = revision;
            self.event_journal().terminals_followed();
        }
    }

    /// Retires explicit reports only for removed memberships or positively replaced retained generations.
    /// Missing Host facts preserve historical report state and never synthesize process exit.
    /// # Errors
    /// Refuses conflicting physical facts, excessive facts or exhausted report revisions.
    pub fn reconcile_terminal_agent_bindings(
        &mut self,
        facts: &[TerminalAgentBinding],
    ) -> Result<(), Failure> {
        if self.retired {
            return Err(Failure::Unavailable);
        }
        if facts.len() > MAXIMUM_RESOURCES {
            return Err(Failure::ResourceLimit);
        }
        let membership = ReportMembership::read(self.snapshot());
        let mut physical = BTreeMap::new();
        for fact in facts {
            let key = key(&fact.binding);
            if !membership.live.contains(&key) {
                return Err(Failure::BindingChanged);
            }
            if physical.insert(key, fact).is_some_and(|old| old != fact) {
                return Err(Failure::BindingChanged);
            }
        }
        self.panel_agent.maintain(&membership, &physical)
    }
}

impl WorkbenchAuthority {
    /// The caller proves current membership and physical generation under its commit guard.
    pub fn terminal_agent_name_owner(
        &self,
        physical: &TerminalAgentBinding,
    ) -> TerminalAgentNameOwner {
        self.panel_agent
            .resources
            .get(&key(&physical.binding))
            .filter(|resource| &resource.physical == physical)
            .map_or_else(TerminalAgentNameOwner::default, |resource| {
                resource.reports.name_owner()
            })
    }
}

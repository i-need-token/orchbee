//! Coordinates Panel creation by pairing prepared Workbench membership with its exact
//! authorized terminal operation and settling the matching completion. Worker dispatch and
//! physical terminal creation remain outside the coordinator lock.

use super::tab_create::{
    client_geometry, pending_authorization, pending_authorization_from_message,
    pending_cwd_matches, pending_environment_matches, pending_launch_matches,
    pending_plugin_environment_matches, placement_matches_worker, record_launch_failure,
    terminal_outcome, terminal_preflight_reason, unavailable_by_id,
};
use super::{PostcommitCoordinationError, SessionCoordinator, presentation_binding};
use crate::terminal_coordinator::{Completion, CreateInputs, PendingOperation, WorkerPlacement};
use orchbee_capability_node_protocol::CapabilityNodeMessage;
use orchbee_client_server_protocol::{
    RequestId, StartMode, TerminalCreateRequest, WorkerConstraint, WorkingDirectory,
};
use orchbee_server::{
    PendingWorkbenchPanelCreate, WorkbenchGrant, WorkbenchPanelCreateBegin,
    WorkbenchPanelCreatePreparation, WorkbenchPanelCreateSettlementTokenMismatch,
};
use orchbee_workbench_protocol::{
    ProtocolVersion, WorkbenchAction, WorkbenchCommand, WorkbenchCommandOutcome,
    WorkbenchCommandResult, WorkbenchCommandUnavailableReason, WorkbenchPanelTerminalTarget,
};

pub(crate) enum PreparedTerminalPanelCreate {
    Ready(WorkbenchCommandResult),
    Dispatch(PendingTerminalPanelCreate),
}

#[derive(Debug, Eq, PartialEq)]
pub(crate) struct CompletedTerminalPanelCreate {
    pub(crate) result: WorkbenchCommandResult,
    /// The Agent start the Server delivers into the started terminal.
    pub(crate) agent_start: Option<super::AgentStartLaunch>,
}

pub(crate) struct PendingTerminalPanelCreate {
    workbench: PendingWorkbenchPanelCreate,
    terminal: Box<PendingOperation>,
    reference: RequestId,
    worker: WorkerPlacement,
    launch_cwd: Option<WorkingDirectory>,
    environment: Box<orchbee_client_server_protocol::LaunchEnvironment>,
    launch: Option<orchbee_client_server_protocol::LaunchSelection>,
    plugin_environment: Option<orchbee_client_server_protocol::PluginTerminalEnvironment>,
    agent_start: Option<orchbee_workbench_protocol::AgentStartSelector>,
    /// The person's first message for that Agent, held in memory only. Boxed, as the draft, so a
    /// pending creation stays small beside a ready answer.
    agent_message: Option<Box<orchbee_workbench_protocol::AgentMessage>>,
    /// The draft a start of one goes back to when its Agent does not start.
    draft: Option<Box<orchbee_workbench_protocol::AgentDraft>>,
}

impl PendingTerminalPanelCreate {
    pub(crate) fn command(&self) -> &CapabilityNodeMessage {
        self.terminal.command()
    }

    fn association_matches(&self) -> bool {
        let metadata = self.workbench.metadata();
        let authorization = pending_authorization(&self.terminal);
        self.terminal.create_reference() == &self.reference
            && authorization.and_then(presentation_binding).as_ref() == Some(metadata.binding())
            && pending_cwd_matches(self.terminal.command(), self.launch_cwd.as_ref())
            && pending_environment_matches(self.terminal.command(), &self.environment)
            && pending_launch_matches(self.terminal.command(), self.launch.as_ref())
            && pending_plugin_environment_matches(
                self.terminal.command(),
                self.plugin_environment.as_ref(),
            )
            && authorization.is_some_and(|authorization| {
                authorization.worker_id() == self.worker.worker_id
                    && authorization.worker_generation() == self.worker.generation
            })
    }
}

impl SessionCoordinator {
    /// `elsewhere` is the other machine the Server reached for a terminal the command places on a
    /// machine other than its Workspace's.
    pub(crate) fn prepare_terminal_panel_create(
        &mut self,
        command: WorkbenchCommand,
        inputs: CreateInputs,
        elsewhere: Option<orchbee_server::OtherMachineLaunch>,
    ) -> PreparedTerminalPanelCreate {
        let (candidate, expiry, worker, capture) = inputs.into_parts();
        let capture = &capture;
        let Self {
            terminals,
            workbench,
            ..
        } = self;
        let Some(workbench) = workbench.as_mut() else {
            return PreparedTerminalPanelCreate::Ready(unavailable(
                &command,
                WorkbenchCommandUnavailableReason::ServiceUnavailable,
            ));
        };
        // The selection is part of the committed command's identity; it is
        // extracted before admission so the same value reaches the Worker
        // verbatim. A decoded selection already passed the closed lexical
        // contract, so conversion failure is an invariant break.
        let launch = match &command.action {
            WorkbenchAction::PanelSplit { launch, .. }
            | WorkbenchAction::PanelCreateTerminal { launch, .. } => launch.clone(),
            // This adapter owns a specific Workbench action subset; other commands use their own admission and receipt paths.
            _ => None,
        };
        let launch = match launch
            .map(|selection| {
                orchbee_client_server_protocol::LaunchSelection::new(
                    selection.executable().to_owned(),
                    selection.arguments().to_vec(),
                )
            })
            .transpose()
        {
            Ok(launch) => launch,
            Err(_) => {
                return PreparedTerminalPanelCreate::Ready(unavailable(
                    &command,
                    WorkbenchCommandUnavailableReason::ServiceUnavailable,
                ));
            }
        };
        let options = match &command.action {
            WorkbenchAction::PanelCreateTerminal {
                target: WorkbenchPanelTerminalTarget::Child { agent_start, .. },
                options,
                ..
            } => {
                let mut options = options.clone();
                options.agent_start = *agent_start;
                options
            }
            WorkbenchAction::PanelSplit { options, .. }
            | WorkbenchAction::PanelCreateTerminal { options, .. } => options.clone(),
            // A draft starts as a creation with its Agent, choices, folder and message would.
            WorkbenchAction::PanelStartAgentDraft {
                draft,
                agent_message,
                ..
            } => Box::new(orchbee_workbench_protocol::LaunchOptions {
                agent_start: Some(draft.provider_id),
                agent_choices: draft.choices.clone(),
                agent_message: agent_message.clone(),
                cwd: draft.directory.clone(),
                ..Default::default()
            }),
            // This adapter owns a specific Workbench action subset; other commands use their own admission and receipt paths.
            _ => Default::default(),
        };
        // The draft a start of one goes back to when its Agent does not start.
        let draft = match &command.action {
            WorkbenchAction::PanelStartAgentDraft { draft, .. } => Some(draft.clone()),
            // Only a draft's start goes back to one.
            _ => None,
        };
        // A draft's start first makes its draft the one its sender showed, as an update would.
        if let Some(draft) = &draft
            && let WorkbenchAction::PanelStartAgentDraft {
                presentation_id, ..
            } = &command.action
            && !workbench.hold_agent_draft(presentation_id, draft)
        {
            return PreparedTerminalPanelCreate::Ready(WorkbenchCommandResult {
                protocol_version: ProtocolVersion,
                request_id: command.request_id.clone(),
                outcome: WorkbenchCommandOutcome::Rejected {
                    revision: workbench.snapshot().revision,
                    reason: orchbee_workbench_protocol::WorkbenchRejectionReason::PanelUnavailable,
                },
            });
        }
        let grant =
            WorkbenchGrant::manage_navigation_and_terminal_create(workbench.session_id().clone());
        let admission = match workbench.begin_terminal_panel_create(
            Some(&grant),
            command,
            elsewhere.as_ref(),
        ) {
            WorkbenchPanelCreateBegin::Ready(result) => {
                return PreparedTerminalPanelCreate::Ready(result);
            }
            WorkbenchPanelCreateBegin::Admitted(admission) => admission,
        };
        // A draft of an Agent's start needs no Worker and starts nothing.
        if admission.holds_draft() {
            return PreparedTerminalPanelCreate::Ready(admission.finish_draft());
        }
        // A `profile` selector resolved inside admission under the coordinator
        // lock; its frozen stored selection substitutes for the explicit
        // launch and its provenance rides alongside, immutable across the gap.
        let plugin_use = admission.plugin_use().cloned();
        let (launch, profile_provenance) = match admission.profile_use() {
            Some(profile_use) => {
                let launch = match orchbee_client_server_protocol::LaunchSelection::new(
                    profile_use.launch.executable().to_owned(),
                    profile_use.launch.arguments().to_vec(),
                ) {
                    Ok(launch) => Some(launch),
                    Err(_) => {
                        return PreparedTerminalPanelCreate::Ready(
                            admission.retire_composition_failure(),
                        );
                    }
                };
                let provenance = match orchbee_client_server_protocol::LaunchProfileProvenance::new(
                    profile_use.profile_id.as_str().to_owned(),
                    profile_use.catalog_revision.value(),
                ) {
                    Ok(provenance) => Some(provenance),
                    Err(_) => {
                        return PreparedTerminalPanelCreate::Ready(
                            admission.retire_composition_failure(),
                        );
                    }
                };
                (launch, provenance)
            }
            None => (launch, None),
        };
        let launch = plugin_use
            .as_ref()
            .map(|resolved| resolved.launch.clone())
            .or(launch);
        let plugin_environment = plugin_use
            .as_ref()
            .map(|resolved| resolved.environment.clone());
        let (worker_constraint, workspace_cwd) = {
            let (worker_id, path) = admission.staged_metadata().workspace_launch();
            let Ok(worker_id) = orchbee_client_server_protocol::WorkerId::parse(worker_id.as_str())
            else {
                return PreparedTerminalPanelCreate::Ready(admission.retire_composition_failure());
            };
            // None starts the terminal in its Worker's home.
            let Ok(cwd) = path
                .map(|path| WorkingDirectory::parse(path.as_str()))
                .transpose()
            else {
                return PreparedTerminalPanelCreate::Ready(admission.retire_composition_failure());
            };
            (Some(WorkerConstraint::Exact { worker_id }), cwd)
        };
        let launch_cwd = match options
            .cwd
            .as_ref()
            .map(|cwd| WorkingDirectory::parse(cwd.as_str()))
            .transpose()
        {
            Ok(cwd) => cwd
                .or_else(|| {
                    plugin_use
                        .as_ref()
                        .map(|resolved| resolved.directory.clone())
                })
                .or_else(|| workspace_cwd.clone()),
            Err(_) => {
                return PreparedTerminalPanelCreate::Ready(admission.retire_composition_failure());
            }
        };
        let environment = match orchbee_client_server_protocol::LaunchEnvironment::new(
            options.environment.entries().to_vec(),
        ) {
            Ok(environment) => environment,
            Err(_) => {
                return PreparedTerminalPanelCreate::Ready(admission.retire_composition_failure());
            }
        };
        let Some(worker) = worker else {
            return PreparedTerminalPanelCreate::Ready(
                admission
                    .runtime_unavailable(WorkbenchCommandUnavailableReason::NoCompatibleWorker),
            );
        };
        if let Some(WorkerConstraint::Exact { worker_id }) = &worker_constraint
            && !placement_matches_worker(worker, worker_id)
        {
            return PreparedTerminalPanelCreate::Ready(
                admission
                    .runtime_unavailable(WorkbenchCommandUnavailableReason::NoCompatibleWorker),
            );
        }
        let (Some(reference), Some(expiry)) = (candidate, expiry) else {
            return PreparedTerminalPanelCreate::Ready(
                admission.runtime_unavailable(WorkbenchCommandUnavailableReason::ServerBusy),
            );
        };
        let Some(geometry) = client_geometry(admission.staged_metadata().geometry()) else {
            return PreparedTerminalPanelCreate::Ready(
                admission.runtime_unavailable(WorkbenchCommandUnavailableReason::ServerBusy),
            );
        };
        let request = match TerminalCreateRequest::new(
            reference.clone(),
            worker_constraint,
            launch_cwd.clone(),
            StartMode::Immediate { geometry },
            launch.clone(),
        )
        .with_environment(environment.clone())
        .with_plugin_environment(plugin_environment.clone())
        {
            Ok(request) => request,
            Err(_) => {
                return PreparedTerminalPanelCreate::Ready(admission.retire_composition_failure());
            }
        };
        let at_terminal_limit = terminals.at_binding_limit();
        let mut terminal = match terminals.plan_create(request, Some(worker), Some(expiry), capture)
        {
            Ok(plan) => plan,
            Err(result) => {
                return PreparedTerminalPanelCreate::Ready(
                    match terminal_preflight_reason(&result, at_terminal_limit) {
                        Ok(reason) => admission.runtime_unavailable(reason.into()),
                        Err(reason) => admission.preflight_rejected(reason),
                    },
                );
            }
        };
        terminal.set_profile_provenance(profile_provenance);
        if options.close_on_exit {
            terminal.close_on_exit();
        }
        if let Some(selector) = &options.agent_start
            && super::agent_start::agent_start_command(
                selector,
                options.agent_choices.as_ref(),
                capture,
            )
            .and_then(|start| terminal.set_agent_start(start))
            .is_err()
        {
            drop(terminal);
            return PreparedTerminalPanelCreate::Ready(admission.retire_composition_failure());
        }
        let authorization = terminal.authorization();
        let Some(binding) = presentation_binding(authorization) else {
            drop(terminal);
            return PreparedTerminalPanelCreate::Ready(
                admission.runtime_unavailable(WorkbenchCommandUnavailableReason::ServerBusy),
            );
        };
        let workbench_plan =
            match admission.finish(binding.clone(), terminal.launch_program().cloned()) {
                WorkbenchPanelCreatePreparation::Ready(result) => {
                    return PreparedTerminalPanelCreate::Ready(result);
                }
                WorkbenchPanelCreatePreparation::Prepared(plan) => plan,
            };
        let metadata = workbench_plan.metadata().clone();
        if terminal.create_reference() != &reference
            || terminal.authorization() != authorization
            || pending_authorization_from_message(terminal.command()) != Some(authorization)
            || !pending_cwd_matches(terminal.command(), launch_cwd.as_ref())
            || !pending_environment_matches(terminal.command(), &environment)
            || !pending_launch_matches(terminal.command(), launch.as_ref())
            || !pending_plugin_environment_matches(terminal.command(), plugin_environment.as_ref())
            || metadata.binding() != &binding
            || authorization.worker_id() != worker.worker_id
            || authorization.worker_generation() != worker.generation
        {
            drop(workbench_plan);
            drop(terminal);
            workbench.retire_terminal_membership();
            return PreparedTerminalPanelCreate::Ready(unavailable_by_id(
                metadata.request_id().clone(),
                WorkbenchCommandUnavailableReason::ServiceUnavailable,
            ));
        }
        // Every fallible association check precedes the two infallible owner moves.
        let terminal = terminal.commit();
        let pending_workbench = workbench_plan.commit_into_pending();
        if let Some(agent) = options.agent_start {
            self.record_agent_start(agent);
        }
        PreparedTerminalPanelCreate::Dispatch(PendingTerminalPanelCreate {
            workbench: pending_workbench,
            terminal,
            reference,
            worker,
            launch_cwd,
            environment: Box::new(environment),
            launch,
            plugin_environment,
            agent_start: options.agent_start,
            agent_message: options.agent_message.map(Box::new),
            draft: draft.map(Box::new),
        })
    }

    pub(crate) fn complete_terminal_panel_create(
        &mut self,
        pending: PendingTerminalPanelCreate,
        completion: Completion,
        current_worker: Option<WorkerPlacement>,
    ) -> Result<CompletedTerminalPanelCreate, PostcommitCoordinationError> {
        if self.workbench.is_none() || !pending.association_matches() {
            return Err(PostcommitCoordinationError);
        }
        let metadata = pending.workbench.metadata().clone();
        let PendingTerminalPanelCreate {
            workbench: workbench_pending,
            terminal,
            reference,
            worker: _,
            launch_cwd: _,
            environment: _,
            launch,
            plugin_environment: _,
            agent_start,
            agent_message,
            draft,
        } = pending;
        let agent_start = super::agent_start::launch_of(
            agent_start,
            agent_message.map(|message| *message),
            terminal.command(),
            metadata.presentation_id(),
            metadata.binding(),
            draft.clone(),
        );
        let directory_cause =
            super::tab_create::launch_directory_cause(terminal.command(), &completion);
        let Self {
            terminals,
            workbench,
            ..
        } = self;
        let Some(workbench) = workbench.as_mut() else {
            return Err(PostcommitCoordinationError);
        };
        let terminal = terminals
            .prepare_completion(terminal, completion, current_worker)
            .map_err(|_mismatch| PostcommitCoordinationError)?;
        let terminal_outcome = terminal_outcome(&reference, metadata.geometry(), terminal.result())
            .ok_or(PostcommitCoordinationError)?;
        let settlement = workbench
            .prepare_terminal_panel_create_settlement(workbench_pending, terminal_outcome.clone())
            .map_err(|_mismatch: WorkbenchPanelCreateSettlementTokenMismatch| {
                PostcommitCoordinationError
            })?;
        let started = matches!(
            terminal_outcome,
            orchbee_workbench_protocol::WorkbenchTerminalOutcome::Started { .. }
        );
        let agent_start = agent_start.filter(|_| started);
        terminal.commit();
        let result = settlement.commit();
        // A draft's start that started no terminal leaves its Presentation holding that draft.
        if let Some(draft) = draft.filter(|_| !started)
            && self
                .return_to_agent_draft(metadata.presentation_id(), metadata.binding(), *draft)
                .is_some()
        {
            return Ok(CompletedTerminalPanelCreate {
                result,
                agent_start: None,
            });
        }
        if let Some(workbench) = self.workbench.as_mut() {
            record_launch_failure(
                workbench,
                &terminal_outcome,
                metadata.presentation_id(),
                metadata.binding(),
                launch.as_ref(),
                directory_cause,
            );
        }
        Ok(CompletedTerminalPanelCreate {
            result,
            agent_start,
        })
    }
}

fn unavailable(
    command: &WorkbenchCommand,
    reason: WorkbenchCommandUnavailableReason,
) -> WorkbenchCommandResult {
    WorkbenchCommandResult {
        protocol_version: ProtocolVersion,
        request_id: command.request_id.clone(),
        outcome: WorkbenchCommandOutcome::Unavailable { reason },
    }
}

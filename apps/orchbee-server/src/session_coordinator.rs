//! Composes committed Workbench membership with retained terminal authorization and physical
//! outcome state under one coordinator owner. It prepares and settles cross-domain operations
//! without performing Worker I/O or owning Client presentation.

use crate::terminal_coordinator::{
    Completion, LaunchCapture, PendingOperation, PreparedOperation,
    TerminalCompletionTokenMismatch, TerminalCoordinator, TerminalPhase, WorkerPlacement,
};
use orchbee_capability_node_protocol::{
    LeaseExpiresAtUnixMilliseconds, TerminalOperationAuthorization,
};
use orchbee_client_server_protocol::{ClientMessage, RequestId, ServerMessage};
use orchbee_server::{
    WorkbenchAuthority, WorkbenchGrant, WorkbenchReadOrNavigationRequest, WorktreeListResolution,
};
use orchbee_workbench_protocol::{
    PresentationBinding, TerminalId, WorkbenchDirectoryId, WorkbenchResponse, WorkerId,
};

mod agent_start;
pub(crate) use agent_start::AgentStartLaunch;
mod agent_answers;
mod agent_messages;
mod agent_starts;
mod checkpoint_restore;
pub(crate) use checkpoint_restore::JustEnded;
mod configured_command;
mod exit_close;
mod held_restore;
pub(crate) use held_restore::PendingHeldRestore;
mod node_reopen;
pub(crate) use node_reopen::PendingNodeReopen;
mod independent_popup;
mod leave_gate;
pub(crate) use leave_gate::{
    command_page_unsaved, group_page_unsaved, tab_set_page_unsaved, worktree_page_unsaved,
};
mod plugin_popup;
mod tab_close;
pub(crate) use tab_close::IdleCloseMember;
mod tab_set_close;
pub(crate) use tab_set_close::TabSetCloseStart;
mod tab_create;
#[cfg(test)]
pub(crate) use tab_create::PendingTerminalTabCreate;
pub(crate) use tab_create::{PostcommitCoordinationError, PreparedTerminalTabCreate};
mod panel_create;
mod panel_machine;
#[cfg(test)]
pub(crate) use panel_create::PendingTerminalPanelCreate;
pub(crate) use panel_create::PreparedTerminalPanelCreate;
pub(crate) use panel_machine::PanelMachineProbe;
mod terminal_selection;
mod workspace_directory;
mod workspace_idle;
mod worktree_restore;
pub(crate) use terminal_selection::{
    BindingViewerPreparationError, PreparedBindingViewer, PreparedSendTarget,
};
mod target_lifecycle;
mod terminal_retirement;
pub(crate) use target_lifecycle::TargetLifecycle;
mod agent_confirmation;
mod agent_names;
mod agent_registration;
mod agent_resume;
mod conversation_ids;
mod conversation_titles;
pub(crate) use agent_resume::{
    ConversationAgent, ConversationHolder, FoundConversation, ProcessSourceEntry, Resuming,
    antigravity_open, comes_back, conversation_name, opens, qoder_program,
};
pub(crate) use conversation_ids::resume_arguments;
mod delivery_target;
pub(crate) use delivery_target::ResumeTarget;
mod directory_label;
mod pane_graphics;
mod presentation_titles;
mod process_observation;
mod process_terminals;
mod recorded_bindings;
pub(crate) use recorded_bindings::BindingObservation;
mod recorded_stops;
mod semantic_events;
mod web_pages;
pub(crate) use web_pages::WebPagesGate;
mod worker_adoption;
#[cfg(all(test, windows))]
pub(crate) use process_observation::SETTLE as PROCESS_IDENTITY_SETTLE;
#[cfg(all(test, windows))]
pub(crate) use process_observation::STALE as PROCESS_IDENTITY_STALE;
pub(crate) use process_observation::{
    ProcessObservationTarget, Selected as HostAgentRun, host_time_as_creation,
    identify as identify_host_agent, named_providers, names_provider, resolve_unverified_rows,
    root_shell,
};

pub(crate) struct SessionCoordinator {
    terminals: TerminalCoordinator,
    workbench: Option<WorkbenchAuthority>,
    process_samples: process_observation::Samples,
    /// How often someone pressed Enter at an Agent or one told its terminal how it comes back.
    agent_entries: u64,
    /// When this Server began to watch the processes of each Worker's terminals, in sample row
    /// creation-time units. An Agent whose process started later has shown every state in the
    /// Server's sight.
    watch_started: std::collections::BTreeMap<String, u64>,
    /// Agent recognitions that wait for their Terminal's next generation, or that a binding record
    /// carried from the Server this one replaced.
    carried_recognitions: process_observation::CarriedRecognitions,
    followed_directories: directory_label::FollowedDirectories,
    /// The folders terminals reopened on a remote node are still to be in.
    awaited_folders: node_reopen::AwaitedFolders,
    /// When each remote node was last lost.
    node_losses: node_reopen::NodeLosses,
    terminal_observations: semantic_events::Observations,
    /// The one Agent cell, shared by managed names and resume capture.
    agents: Option<std::sync::Weak<crate::agent_service::AgentService>>,
    /// The Session's Agent catalog, whose Recent list accepted starts and first-published runs
    /// feed. Its lock is a leaf, so feeding it under this coordinator's lock is safe.
    agent_catalogs: Option<std::sync::Arc<crate::agent_catalog::AgentCatalogs>>,
    /// The sessions typed lines open, until their Agents show.
    carried_agent_sessions: agent_resume::CarriedSessions,
    /// The session each Agent run was last known in.
    known_sessions: agent_resume::KnownSessions,
    /// When a run of each Agent last left each directory of each machine.
    agent_departures: agent_resume::Departures,
    /// Which Agent started which.
    agent_starts: agent_starts::Starts,
    /// The messages that came to Agents at work.
    agent_messages: agent_messages::Messages,
    /// The conversations a typed line opens again, until their Agents are in them.
    agent_returns: agent_resume::Returns,
    /// The conversation each published Agent run was last found in.
    found_conversations: agent_resume::FoundConversations,
}

/// The wall clock for a change to a terminal's Agent. `watched_from_start` says whether the Server
/// has watched that Agent since its process started.
fn agent_clock(watched_from_start: bool) -> orchbee_server::TerminalAgentClock {
    orchbee_server::TerminalAgentClock {
        unix_ms: agent_start::unix_milliseconds(),
        watched_from_start,
    }
}

#[cfg(test)]
mod tests;

impl SessionCoordinator {
    pub(crate) const fn new(workbench: Option<WorkbenchAuthority>) -> Self {
        Self {
            terminals: TerminalCoordinator::new(),
            workbench,
            process_samples: process_observation::Samples::new(),
            agent_entries: 0,
            watch_started: std::collections::BTreeMap::new(),
            carried_recognitions: process_observation::CarriedRecognitions::new(),
            followed_directories: directory_label::FollowedDirectories::new(),
            awaited_folders: node_reopen::AwaitedFolders::new(),
            node_losses: node_reopen::NodeLosses::new(),
            terminal_observations: semantic_events::Observations::new(),
            agents: None,
            agent_catalogs: None,
            carried_agent_sessions: agent_resume::CarriedSessions::new(),
            known_sessions: agent_resume::KnownSessions::new(),
            agent_departures: agent_resume::Departures::new(),
            agent_starts: agent_starts::Starts::new(),
            agent_messages: agent_messages::Messages::new(),
            agent_returns: agent_resume::Returns::new(),
            found_conversations: agent_resume::FoundConversations::new(),
        }
    }

    /// Feeds the Recent list of `catalogs` from this Session's Agent starts.
    pub(crate) fn with_agent_catalogs(
        mut self,
        catalogs: std::sync::Arc<crate::agent_catalog::AgentCatalogs>,
    ) -> Self {
        self.agent_catalogs = Some(catalogs);
        self
    }

    /// The terminals the Session still holds, as a `query` reply counts them: started and not
    /// disposed by a Close since. A started terminal stays retained after its Close for exact
    /// replay, so only the Close's disposal ends its count.
    pub(crate) fn terminal_count(&self) -> usize {
        self.terminals
            .started_targets()
            .filter(|target| self.target_lifecycle(*target) != TargetLifecycle::Disposed)
            .count()
    }

    /// The terminals `terminal_count` counts that `worker` runs, each with the epoch of the Host
    /// it runs in.
    pub(crate) fn worker_terminals(
        &self,
        worker: crate::terminal_coordinator::WorkerPlacement,
    ) -> Vec<(
        orchbee_capability_node_protocol::TerminalId,
        orchbee_capability_node_protocol::HostEpoch,
    )> {
        self.terminals
            .started_targets()
            .filter(|target| {
                target.worker == worker
                    && self.target_lifecycle(*target) != TargetLifecycle::Disposed
            })
            .map(|target| (target.terminal_id, target.identity.host_epoch()))
            .collect()
    }

    /// The terminals `terminal_count` counts that run on each remote machine, by the machine whose
    /// node runs them; this computer's are not listed.
    pub(crate) fn machine_terminal_counts(
        &self,
    ) -> std::collections::BTreeMap<orchbee_workbench_protocol::WorkbenchMachineId, usize> {
        let mut counts = std::collections::BTreeMap::new();
        let Some(workbench) = self.workbench.as_ref() else {
            return counts;
        };
        let machines = recorded_bindings::node_machines(workbench);
        for target in self
            .terminals
            .started_targets()
            .filter(|target| self.target_lifecycle(*target) != TargetLifecycle::Disposed)
        {
            let worker = orchbee_workbench_protocol::WorkerId::parse(&format!(
                "{:032x}",
                u128::from_be_bytes(target.worker.worker_id.as_bytes())
            ));
            if let Some(machine) = worker.ok().and_then(|worker| machines.get(&worker)) {
                *counts.entry(machine.clone()).or_insert(0) += 1;
            }
        }
        counts
    }

    /// At most `limit` of the Session's Agents, as a `query` reply lists them; none without a
    /// Workbench or while its terminals' generations cannot be read.
    pub(crate) fn session_agents(&self, limit: usize) -> Option<Vec<orchbee_server::SessionAgent>> {
        let facts = self.terminal_agent_bindings().ok()?;
        Some(self.workbench.as_ref()?.session_agents(&facts, limit))
    }

    /// Whether a terminal runs or may run: one counted by [`Self::terminal_count`], or a launch
    /// that has not settled.
    pub(crate) fn terminal_activity(&self) -> bool {
        self.terminal_count() > 0 || self.terminals.launch_unsettled()
    }

    /// Whether a Workbench operation is pending.
    pub(crate) fn operation_pending(&self) -> bool {
        self.workbench
            .as_ref()
            .is_some_and(WorkbenchAuthority::operation_pending)
    }

    pub(crate) fn workbench_session_matches(
        &self,
        session: &orchbee_workbench_protocol::SessionId,
    ) -> Option<bool> {
        Some(self.workbench.as_ref()?.session_id() == session)
    }

    /// The Session the open Workbench belongs to.
    pub(crate) fn workbench_session(&self) -> Option<orchbee_workbench_protocol::SessionId> {
        Some(self.workbench.as_ref()?.session_id().clone())
    }

    /// The Workbench revision a command that commits nothing answers with.
    pub(crate) fn workbench_revision(
        &self,
    ) -> Option<orchbee_workbench_protocol::WorkbenchRevision> {
        Some(self.workbench.as_ref()?.snapshot().revision)
    }

    /// The holder the Client view registry fills with each Client's unsaved file contents, which
    /// the Workbench authority reads to refuse their removal.
    pub(crate) fn unsaved_edits(&self) -> Option<orchbee_server::UnsavedEdits> {
        Some(self.workbench.as_ref()?.unsaved_edits())
    }

    /// Whether `request` would close something a Client that reads the projection as `reader`
    /// does cannot read.
    pub(crate) fn workbench_closes_unread(
        &self,
        request: &orchbee_workbench_protocol::WorkbenchRequest,
        reader: orchbee_server::PublicationReader,
    ) -> bool {
        self.workbench
            .as_ref()
            .is_some_and(|authority| authority.closes_unread(request, reader))
    }

    pub(crate) fn plugin_panel(
        &mut self,
        panel_id: &orchbee_workbench_protocol::WorkbenchPanelId,
    ) -> Option<orchbee_workbench_protocol::PluginOutcome> {
        Some(self.workbench.as_mut()?.plugin_panel(panel_id))
    }
    pub(crate) fn workspace_metadata(
        &mut self,
        request: orchbee_workbench_protocol::WorkspaceMetadataRequest,
        now: std::time::Instant,
    ) -> Option<orchbee_workbench_protocol::WorkspaceMetadataResult> {
        Some(self.workbench.as_mut()?.workspace_metadata(request, now))
    }

    pub(crate) fn acknowledge_terminal_input(
        &mut self,
        target: crate::terminal_coordinator::BindingViewerTarget,
    ) {
        if let Some(terminal) = self.input_binding(&target)
            && let Some(workbench) = self.workbench.as_mut()
        {
            let _ = workbench.acknowledge_terminal_agent_input(&terminal, agent_clock(false));
        }
    }

    /// The terminal that input to `target` reached, as the workbench knows the Agent in it.
    fn input_binding(
        &self,
        target: &crate::terminal_coordinator::BindingViewerTarget,
    ) -> Option<orchbee_server::TerminalAgentBinding> {
        let terminal = format!(
            "{:032x}",
            u128::from_be_bytes(target.terminal_id.as_bytes())
        );
        let worker = format!(
            "{:032x}",
            u128::from_be_bytes(target.worker.worker_id.as_bytes())
        );
        self.terminal_agent_bindings()
            .ok()?
            .into_iter()
            .find(|fact| {
                fact.identity == target.identity
                    && fact.worker_generation == target.worker.generation
                    && fact.binding.terminal_id.as_str() == terminal
                    && fact.binding.worker_id.as_str() == worker
            })
    }

    fn terminal_agent_bindings(
        &self,
    ) -> Result<
        Vec<orchbee_server::TerminalAgentBinding>,
        orchbee_server::WorkbenchTerminalInvariantError,
    > {
        Ok(self
            .agent_registration_snapshot()?
            .into_iter()
            .map(|fact| orchbee_server::TerminalAgentBinding {
                binding: fact.binding().clone(),
                worker_generation: fact.worker_generation(),
                identity: fact.identity(),
            })
            .collect())
    }

    pub(crate) fn panel_agent(
        &mut self,
        request: orchbee_workbench_protocol::PanelAgentRequest,
        now: std::time::Instant,
    ) -> Option<orchbee_workbench_protocol::PanelAgentResult> {
        let facts = match self.terminal_agent_bindings() {
            Ok(facts) => facts,
            Err(_) => {
                return Some(orchbee_workbench_protocol::PanelAgentResult {
                    protocol_version: orchbee_workbench_protocol::ProtocolVersion,
                    request_id: request.request_id,
                    session_id: request.session_id,
                    outcome: orchbee_workbench_protocol::PanelAgentOutcome::Failed {
                        reason: orchbee_workbench_protocol::PanelAgentFailure::Unavailable,
                    },
                });
            }
        };
        let release = matches!(&request.action, orchbee_workbench_protocol::PanelAgentAction::Report { report, .. }
            if matches!(report.as_ref(), orchbee_workbench_protocol::PanelAgentReport::Release { .. }));
        // Only a report can show an Agent for the first time here.
        let watched = if let orchbee_workbench_protocol::PanelAgentAction::Report {
            expected_binding,
            ..
        }
        | orchbee_workbench_protocol::PanelAgentAction::ReportPresentation {
            expected_binding,
            ..
        } = &request.action
        {
            self.agent_watched_from_start(expected_binding)
        } else {
            false
        };
        let result =
            self.workbench
                .as_mut()?
                .panel_agent(request, &facts, now, agent_clock(watched));
        if let orchbee_workbench_protocol::PanelAgentOutcome::Reported {
            binding,
            disposition,
            view,
            ..
        } = &result.outcome
        {
            let released = release
                && *disposition == orchbee_workbench_protocol::PanelAgentDisposition::Applied
                && view.agent.is_none();
            self.observe_name_owner(binding, released);
        }
        Some(result)
    }

    pub(crate) fn prepare_agent_explanation(
        &mut self,
        request: &orchbee_workbench_protocol::PanelAgentRequest,
        now: std::time::Instant,
    ) -> Result<
        (
            orchbee_server::TerminalAgentExplainContext,
            ProcessObservationTarget,
        ),
        orchbee_workbench_protocol::PanelAgentFailure,
    > {
        use orchbee_workbench_protocol::PanelAgentFailure as Failure;
        let facts = self
            .terminal_agent_bindings()
            .map_err(|_| Failure::Unavailable)?;
        let context = self
            .workbench
            .as_mut()
            .ok_or(Failure::Unavailable)?
            .prepare_terminal_agent_explain(request, &facts, now)?;
        let target = self
            .process_observation_targets()
            .map_err(|_| Failure::Unavailable)?
            .into_iter()
            .find(|target| {
                target.binding == context.physical.binding
                    && target.target.identity == context.physical.identity
                    && target.target.worker.generation == context.physical.worker_generation
            })
            .ok_or(Failure::BindingChanged)?;
        Ok((context, target))
    }

    pub(crate) fn panel_metadata(
        &mut self,
        request: orchbee_workbench_protocol::PanelMetadataRequest,
        now: std::time::Instant,
    ) -> Option<orchbee_workbench_protocol::PanelMetadataResult> {
        let reconciled = self.terminal_agent_bindings().ok().and_then(|facts| {
            self.workbench
                .as_mut()?
                .reconcile_terminal_agent_bindings(&facts)
                .ok()
        });
        if reconciled.is_none() {
            return Some(orchbee_workbench_protocol::PanelMetadataResult {
                protocol_version: orchbee_workbench_protocol::ProtocolVersion,
                request_id: request.request_id,
                session_id: request.session_id,
                outcome: orchbee_workbench_protocol::PanelMetadataOutcome::Failed {
                    reason: orchbee_workbench_protocol::PanelMetadataFailure::Unavailable,
                },
            });
        }
        Some(self.workbench.as_mut()?.panel_metadata(request, now))
    }

    /// Sets the side a new Workspace's File Bar takes.
    pub(crate) fn set_new_workspace_file_bar(
        &mut self,
        side: orchbee_workbench_protocol::FileBarSide,
    ) {
        if let Some(authority) = self.workbench.as_mut() {
            authority.set_new_workspace_file_bar(side);
        }
    }

    pub(crate) fn worktree_authority(&mut self) -> Option<&mut WorkbenchAuthority> {
        self.workbench.as_mut()
    }

    /// Resolves committed Worktree List membership; `Unavailable` covers an
    /// absent authority so callers need no second poisoning path.
    pub(crate) fn worktree_list_target(
        &self,
        directory_id: &WorkbenchDirectoryId,
    ) -> WorktreeListResolution {
        match self.workbench.as_ref() {
            Some(authority) => authority.worktree_list_target(directory_id),
            None => WorktreeListResolution::Unavailable,
        }
    }

    /// Reserves `count` sequential operation identities once, so the Worktree
    /// List Start/Poll exchanges mint fresh IDs without re-entering the lock.
    pub(crate) fn allocate_identity_block(&mut self, count: u128) -> Option<u128> {
        self.terminals.allocate_identity_block(count)
    }

    pub(crate) fn execute_workbench(
        &mut self,
        request: WorkbenchReadOrNavigationRequest,
        manage_navigation: bool,
    ) -> Option<WorkbenchResponse> {
        let authority = self.workbench.as_mut()?;
        let session = authority.session_id().clone();
        let grant = if manage_navigation {
            WorkbenchGrant::manage_navigation(session)
        } else {
            WorkbenchGrant::read_only(session)
        };
        Some(authority.execute(Some(&grant), request))
    }

    pub(crate) fn prepare(
        &mut self,
        request: ClientMessage,
        worker: Option<WorkerPlacement>,
        expiry: Option<LeaseExpiresAtUnixMilliseconds>,
        capture: &LaunchCapture,
    ) -> PreparedOperation {
        let start_fenced = match &request {
            ClientMessage::TerminalStart(request) => self
                .terminals
                .retained_authorization(request.terminal_create_request_id())
                .and_then(presentation_binding)
                .is_some_and(|binding| self.binding_has_close(&binding)),
            ClientMessage::TerminalControl(..)
            | ClientMessage::TerminalCreate(..)
            | ClientMessage::TerminalViewer(..)
            | ClientMessage::TerminalSend(..)
            | ClientMessage::TerminalLaunchRead(..)
            | ClientMessage::TerminalFile(..) => false,
        };
        self.terminals
            .prepare(start_fenced, request, worker, expiry, capture)
    }

    pub(crate) fn execute_terminal_tab_move(
        &mut self,
        command: orchbee_workbench_protocol::WorkbenchCommand,
    ) -> Option<orchbee_workbench_protocol::WorkbenchCommandResult> {
        use orchbee_server::{WorkbenchTabMoveBegin, WorkbenchTabMovePreparation};
        let Self { workbench, .. } = self;
        let workbench = workbench.as_mut()?;
        let grant = WorkbenchGrant::manage_navigation(workbench.session_id().clone());
        let admission = match workbench.begin_terminal_tab_move(Some(&grant), command) {
            WorkbenchTabMoveBegin::Ready(result) => return Some(result),
            WorkbenchTabMoveBegin::Admitted(admission) => admission,
        };
        Some(match admission.finish() {
            WorkbenchTabMovePreparation::Ready(result) => result,
            WorkbenchTabMovePreparation::Prepared(prepared) => prepared.commit(),
        })
    }

    pub(crate) fn execute_terminal_panel_placement(
        &mut self,
        command: orchbee_workbench_protocol::WorkbenchCommand,
    ) -> Option<orchbee_workbench_protocol::WorkbenchCommandResult> {
        use orchbee_server::{WorkbenchPanelPlacementBegin, WorkbenchPanelPlacementPreparation};
        let Self { workbench, .. } = self;
        let workbench = workbench.as_mut()?;
        let grant = WorkbenchGrant::manage_navigation(workbench.session_id().clone());
        let admission = match workbench.begin_terminal_panel_placement(Some(&grant), command) {
            WorkbenchPanelPlacementBegin::Ready(result) => return Some(result),
            WorkbenchPanelPlacementBegin::Admitted(admission) => admission,
        };
        Some(match admission.finish() {
            WorkbenchPanelPlacementPreparation::Ready(result) => result,
            WorkbenchPanelPlacementPreparation::Prepared(prepared) => prepared.commit(),
        })
    }

    /// Commit retained-Panel topology without creating or disposing a terminal.
    pub(crate) fn execute_terminal_panel_relocate(
        &mut self,
        command: orchbee_workbench_protocol::WorkbenchCommand,
    ) -> Option<orchbee_workbench_protocol::WorkbenchCommandResult> {
        self.execute_terminal_panel_relocate_validated(command, None)
    }

    pub(crate) fn execute_terminal_panel_relocate_validated(
        &mut self,
        command: orchbee_workbench_protocol::WorkbenchCommand,
        directory_worker: Option<orchbee_workbench_protocol::WorkerId>,
    ) -> Option<orchbee_workbench_protocol::WorkbenchCommandResult> {
        use orchbee_server::{WorkbenchPanelRelocateBegin, WorkbenchPanelRelocatePreparation};
        let Self { workbench, .. } = self;
        let workbench = workbench.as_mut()?;
        let grant = WorkbenchGrant::manage_navigation(workbench.session_id().clone())
            .with_directory_association();
        let admission = match workbench.begin_terminal_panel_relocate(Some(&grant), command) {
            WorkbenchPanelRelocateBegin::Ready(result) => return Some(result),
            WorkbenchPanelRelocateBegin::Admitted(admission) => admission,
        };
        let prepared = match directory_worker {
            Some(worker) => admission.finish_with_directory(worker),
            None => admission.finish(),
        };
        Some(match prepared {
            WorkbenchPanelRelocatePreparation::Ready(result) => result,
            WorkbenchPanelRelocatePreparation::Prepared(prepared) => prepared.commit(),
        })
    }

    pub(crate) fn complete(
        &mut self,
        pending: Box<PendingOperation>,
        completion: Completion,
        current_worker: Option<WorkerPlacement>,
    ) -> Result<ServerMessage, TerminalCompletionTokenMismatch> {
        let prepared = self
            .terminals
            .prepare_completion(pending, completion, current_worker)?;
        let result = prepared.result().clone();
        prepared.commit();
        Ok(result)
    }

    /// The Worker that holds the terminal `reference` created, on whichever node it runs.
    pub(crate) fn reference_worker(
        &self,
        reference: &RequestId,
    ) -> Option<orchbee_capability_node_protocol::WorkerId> {
        self.terminals
            .retained_authorization(reference)
            .map(|authorization| authorization.worker_id())
    }

    /// Where `action`'s new terminal runs and where its Workspace stands, as the Workbench places
    /// it now.
    pub(crate) fn creation_machine(
        &self,
        action: &orchbee_workbench_protocol::WorkbenchAction,
    ) -> Option<orchbee_server::CreationMachine> {
        self.workbench.as_ref()?.creation_machine(action)
    }

    /// The Worker of the primary Directory of the Workspace that holds `context`: the terminals of
    /// that Workspace's machine run on it.
    pub(crate) fn context_worker(
        &self,
        context: &orchbee_workbench_protocol::WorkbenchTerminalContextId,
    ) -> Option<orchbee_capability_node_protocol::WorkerId> {
        let navigation = &self.workbench.as_ref()?.snapshot().navigation;
        let workspace = navigation.context_workspace(context)?;
        directory_worker(navigation.directory(workspace.primary_directory_id.as_ref()?)?)
    }

    /// The Worker of `workspace`'s primary Directory, on whichever node it runs: every terminal of
    /// the Workspace runs on it, and its Git is read through it.
    pub(crate) fn workspace_worker(
        &self,
        workspace: &orchbee_workbench_protocol::WorkbenchWorkspaceId,
    ) -> Option<orchbee_capability_node_protocol::WorkerId> {
        directory_worker(
            self.workbench
                .as_ref()?
                .snapshot()
                .navigation
                .workspace_directory(workspace)?,
        )
    }

    /// The machine whose remote node serves `context`, through its Workspace's primary Directory;
    /// none for a context on this computer.
    pub(crate) fn context_machine(
        &self,
        context: &orchbee_workbench_protocol::WorkbenchTerminalContextId,
    ) -> Option<orchbee_workbench_protocol::WorkbenchMachineId> {
        let navigation = &self.workbench.as_ref()?.snapshot().navigation;
        let workspace = navigation.context_workspace(context)?;
        navigation
            .directory(workspace.primary_directory_id.as_ref()?)?
            .machine
            .clone()
    }

    /// The Worker id every Worker of `machine`'s remote node connects with: the one the Session's
    /// Directories name for it, else the one a terminal that runs there is bound on; none while the
    /// Session places nothing there.
    pub(crate) fn machine_worker(
        &self,
        machine: &orchbee_workbench_protocol::WorkbenchMachineId,
    ) -> Option<orchbee_workbench_protocol::WorkerId> {
        let workbench = self.workbench.as_ref()?;
        workbench
            .snapshot()
            .navigation
            .directories
            .iter()
            .find(|directory| directory.machine.as_ref() == Some(machine))
            .map(|directory| directory.worker_id.clone())
            .or_else(|| {
                workbench
                    .node_machines()
                    .into_iter()
                    .find_map(|(worker, placed)| (placed == *machine).then_some(worker))
            })
    }

    pub(crate) fn viewer_target(
        &self,
        reference: &RequestId,
        worker: WorkerPlacement,
    ) -> Option<crate::terminal_coordinator::BindingViewerTarget> {
        let target = self.terminals.viewer_target(reference, worker)?;
        (self.target_lifecycle(target) == TargetLifecycle::Unfenced).then_some(target)
    }

    /// `terminal.launch.read`: the visible binding, the committed revision, and
    /// the retained launch fact all resolve under this one coordinator
    /// acquisition, so the answer is a single point-in-time join. The read
    /// touches no Worker or Host RPC and mutates nothing.
    pub(crate) fn terminal_launch_read(
        &self,
        terminal_id: &str,
    ) -> orchbee_client_server_protocol::TerminalLaunchReadOutcome {
        use orchbee_client_server_protocol::TerminalLaunchReadOutcome as Outcome;
        let Some(workbench) = self.workbench.as_ref() else {
            return Outcome::NotFound;
        };
        let snapshot = workbench.snapshot();
        let Some((route, binding)) = launch_route(snapshot, terminal_id) else {
            return Outcome::NotFound;
        };
        let (launch, launch_profile, launch_selection) =
            retained_launch_fact(&self.terminals, &binding)
                .unwrap_or_else(|| (not_tracked_fact(), None, None));
        let Some(session_id) =
            orchbee_client_server_protocol::SessionId::parse(snapshot.session_id.as_str()).ok()
        else {
            return Outcome::Unavailable {
                reason:
                    orchbee_client_server_protocol::TerminalLaunchReadUnavailableReason::ServerBusy,
            };
        };
        Outcome::Found {
            session_id,
            workbench_revision: snapshot.revision.value(),
            terminal: Box::new(route),
            launch: Box::new(launch),
            launch_profile,
            launch_selection: launch_selection.map(Box::new),
        }
    }

    pub(crate) fn allocate_identity(&mut self) -> Option<[u8; 16]> {
        self.terminals.allocate_identity()
    }
}

/// The Worker `directory` names, on whichever node it runs.
fn directory_worker(
    directory: &orchbee_workbench_protocol::Directory,
) -> Option<orchbee_capability_node_protocol::WorkerId> {
    let value = u128::from_str_radix(directory.worker_id.as_str(), 16).ok()?;
    orchbee_capability_node_protocol::WorkerId::from_bytes(value.to_be_bytes()).ok()
}

fn presentation_binding(
    authorization: TerminalOperationAuthorization,
) -> Option<PresentationBinding> {
    Some(PresentationBinding {
        terminal_id: TerminalId::parse(&format!(
            "{:032x}",
            u128::from_be_bytes(authorization.terminal_id().as_bytes())
        ))
        .ok()?,
        worker_id: WorkerId::parse(&format!(
            "{:032x}",
            u128::from_be_bytes(authorization.worker_id().as_bytes())
        ))
        .ok()?,
    })
}

/// Walks the committed snapshot in traversal order — the same order `terminal
/// list` rows follow — and returns the routing for the first presentation whose
/// binding targets `terminal_id`.
fn launch_route(
    snapshot: &orchbee_workbench_protocol::Snapshot,
    terminal_id: &str,
) -> Option<(
    orchbee_client_server_protocol::TerminalLaunchRoute,
    PresentationBinding,
)> {
    for context in &snapshot.terminal_contexts {
        for tab in &context.tabs {
            if let Some(found) = launch_route_in_node(&tab.root, context, tab, terminal_id) {
                return Some(found);
            }
        }
    }
    None
}

fn launch_route_in_node(
    node: &orchbee_workbench_protocol::PanelNode,
    context: &orchbee_workbench_protocol::TerminalContext,
    tab: &orchbee_workbench_protocol::Tab,
    terminal_id: &str,
) -> Option<(
    orchbee_client_server_protocol::TerminalLaunchRoute,
    PresentationBinding,
)> {
    use orchbee_workbench_protocol::PanelNode;
    match node {
        PanelNode::Panel(panel) => {
            let panel_id = &panel.panel_id;
            for presentation in panel.presentations() {
                let Some(binding) = &presentation.binding else {
                    continue;
                };
                if binding.terminal_id.as_str() != terminal_id {
                    continue;
                }
                let route = launch_route_ids(
                    terminal_id,
                    binding.worker_id.as_str(),
                    presentation.presentation_id.as_str(),
                    panel_id.as_str(),
                    tab.tab_id.as_str(),
                    context.terminal_context_id.as_str(),
                )?;
                return Some((route, binding.clone()));
            }
            None
        }
        PanelNode::Split { children, .. } => children
            .iter()
            .find_map(|slot| launch_route_in_node(&slot.node, context, tab, terminal_id)),
    }
}

/// Converts snapshot identities into OBCS identities. Both sides validate the
/// same 32-hex non-zero shape, so failure is unreachable for a snapshot the
/// authority committed — a `None` propagates as `not-found` rather than a panic.
fn launch_route_ids(
    terminal_id: &str,
    worker_id: &str,
    presentation_id: &str,
    panel_id: &str,
    tab_id: &str,
    terminal_context_id: &str,
) -> Option<orchbee_client_server_protocol::TerminalLaunchRoute> {
    use orchbee_client_server_protocol as obcs;
    Some(obcs::TerminalLaunchRoute::new(
        obcs::TerminalId::parse(terminal_id).ok()?,
        obcs::WorkerId::parse(worker_id).ok()?,
        obcs::TerminalLaunchBoundTo::new(
            obcs::PresentationId::parse(presentation_id).ok()?,
            obcs::PanelId::parse(panel_id).ok()?,
            obcs::TabId::parse(tab_id).ok()?,
            obcs::TerminalContextId::parse(terminal_context_id).ok()?,
        ),
    ))
}

/// The retained coordinator fact for a visible binding: exactly one internally
/// consistent record may answer, otherwise the observation is `not-tracked`.
/// The returned provenance is the Server-side record frozen at prepare —
/// The profile and explicit program remain independent optional captured facts;
/// absence of a unique retained record leaves the entire join unavailable.
fn retained_launch_fact(
    terminals: &TerminalCoordinator,
    binding: &PresentationBinding,
) -> Option<(
    orchbee_client_server_protocol::TerminalLaunchFact,
    Option<orchbee_client_server_protocol::LaunchProfileProvenance>,
    Option<orchbee_client_server_protocol::LaunchSelection>,
)> {
    let terminal = u128::from_str_radix(binding.terminal_id.as_str(), 16)
        .ok()
        .and_then(|identity| {
            orchbee_capability_node_protocol::TerminalId::from_bytes(identity.to_be_bytes()).ok()
        })?;
    let worker = u128::from_str_radix(binding.worker_id.as_str(), 16)
        .ok()
        .and_then(|identity| {
            orchbee_capability_node_protocol::WorkerId::from_bytes(identity.to_be_bytes()).ok()
        })?;
    let retained = terminals.retained_create_for_binding(terminal, worker)?;
    let state = launch_state(retained.phase);
    let geometry = match retained.phase {
        TerminalPhase::Started { geometry, .. } => Some(geometry),
        _ => None,
    };
    let fact = orchbee_client_server_protocol::TerminalLaunchFact::new(
        state,
        std::num::NonZeroU64::new(retained.worker_generation.get()),
        retained.outcome,
        geometry,
    )
    .ok()?;
    Some((fact, retained.profile_provenance, retained.launch_selection))
}

fn launch_state(phase: TerminalPhase) -> orchbee_client_server_protocol::TerminalLaunchState {
    use orchbee_client_server_protocol::TerminalLaunchState as State;
    match phase {
        TerminalPhase::Creating => State::Creating,
        TerminalPhase::AwaitingStart(_) => State::AwaitingStart,
        TerminalPhase::Starting(_) => State::Starting,
        TerminalPhase::Started { .. } => State::Started,
        TerminalPhase::Unknown(_) => State::Unknown,
        TerminalPhase::Unavailable(_) => State::Unavailable,
    }
}

fn not_tracked_fact() -> orchbee_client_server_protocol::TerminalLaunchFact {
    let Ok(fact) = orchbee_client_server_protocol::TerminalLaunchFact::new(
        orchbee_client_server_protocol::TerminalLaunchState::NotTracked,
        None,
        None,
        None,
    ) else {
        unreachable!("not-tracked is the empty fact shape");
    };
    fact
}

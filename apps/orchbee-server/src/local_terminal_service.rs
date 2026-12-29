//! Bridges admitted Client intents to the Session coordinator and pinned Worker exchanges,
//! retaining viewer, controller, and close-maintenance ownership. It coordinates logical and
//! physical outcomes without implementing Host PTY behavior or owning Client presentation.

mod configuration;
pub(crate) mod configured_commands;
mod independent_popup;
pub(crate) use independent_popup::PopupOwner;
mod observation;
mod pane_graphics;
mod plugins;
pub(crate) mod semantic_events;
mod settings;
use std::{
    num::NonZeroU64,
    sync::{Arc, Mutex},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use orchbee_capability_node_protocol::{CapabilityNodeMessage, LeaseExpiresAtUnixMilliseconds};
use orchbee_client_server_protocol::{
    ClientMessage, CreateOutcome, CreateUnavailableReason, RequestId, ServerMessage, StartOutcome,
    StartUnavailableReason, TerminalCreateResult, TerminalStartResult,
};

use crate::{
    agent::AgentRuntimeSnapshot,
    agent_service::{AgentService, PreparedUnavailable},
    fault_records::{GuardedLock, RecordedLock},
    session_coordinator::SessionCoordinator,
    terminal_coordinator::{Completion, LaunchCapture, PreparedOperation, WorkerPlacement},
    worker_obcn_carrier::{
        WorkerOperationRequest, WorkerOperationResult, WorkerRequestError, WorkerRequestHandle,
    },
    worker_registry::WorkerRegistry,
};

mod agent_catalog;
mod agent_confirmation;
mod agent_drain_read;
mod agent_integration;
mod agent_interface;
mod agent_line;
mod agent_lookup;
pub(crate) use agent_interface::{InterfaceStream, StreamReading};
mod agent_names;
mod agent_quota_resume;
mod agent_resume;
mod agent_start_delivery;
mod checkpoint;
pub(crate) use checkpoint::Offered;
pub(crate) use checkpoint::{CheckpointMark, CheckpointRestore};
mod close_maintenance;
mod connected_hosts;
mod controller_connection;
mod controller_focus;
mod current_directory;
mod file_bar;
mod file_transfer;
mod moves_report;
mod open_conversations;
pub(crate) use moves_report::MovesEnd;
mod navigation_icons;
mod operation_maintenance;
mod other_machine;
mod panel_agent;
mod panel_create;
mod panel_machine;
mod panel_metadata;
mod panel_restore;
mod port_forwards;
mod process_observer;
mod processes;
mod projection;
mod prompt_line;
mod prompt_readiness;
mod recorded_stops;
mod remote_nodes;
pub(crate) use remote_nodes::{
    MachineReleased, MachineUpdateState, MachineUpdates, NodeUnreached, RemoteNodes, SavedMachine,
    TerminalPathRules,
};
mod machine_stops;
mod send;
mod tab_close;
mod tab_create;
mod tab_duplicate;
mod tab_set_close;
mod terminal_output;
mod terminal_runtime;
mod usage;
mod viewer_connection;
#[cfg(any(target_os = "linux", target_os = "macos", windows))]
mod worker_replacement;
mod workspace_directory;
mod workspace_git;
mod workspace_group_close;
mod workspace_machine;
mod workspace_metadata;
mod worktree_list;
mod worktree_operation;
mod worktree_query;
mod worktree_removal_facts;

// One queued plus one in-flight exchange, each with a two-second write and twenty-second read.
const LEASE_LIFETIME_MILLISECONDS: u64 = 46_000;

// The private prepared-read budget for one Agent OBAP read: minted once per
// provider call before any preparation lock is taken, so a denied request
// never observes it and an eligible request never re-mints it. It is an
// internal budget only — lock and scheduler delay can overrun it, and its
// expiry surfaces the existing `RuntimeUnavailable` arm, never a client-
// facing guarantee.
const AGENT_DRAIN_READ_WINDOW: Duration = Duration::from_secs(4);
// Cooperative pacing for the `Backpressure` admission arm only: the pump
// sleeps at most this private interval inside the remaining window. It is
// never a no-progress-page delay — an empty page is complete coverage.
const AGENT_DRAIN_READ_RETRY: Duration = Duration::from_millis(25);

pub(crate) struct LocalTerminalService {
    controller_focus: Mutex<controller_focus::FocusRegistry>,
    configuration: configuration::Registry,
    observer: observation::Observer,
    graphics_preparation: Mutex<()>,
    graphics_files: Option<pane_graphics::GraphicsFiles>,
    graphics_stopping: std::sync::atomic::AtomicBool,
    popups: independent_popup::Popups,
    process_observer: process_observer::ProcessObserver,
    shown_terminals: viewer_connection::ShownTerminals,
    close_maintenance: close_maintenance::CloseMaintenance,
    agent_resume: agent_resume::AgentResume,
    agent_start_delivery: agent_start_delivery::AgentStartDelivery,
    agent_confirmations: agent_confirmation::AgentConfirmations,
    agent_interfaces: agent_interface::AgentInterfaces,
    agent_lookups: agent_lookup::AgentLookups,
    moves_ended: moves_report::MovesEnded,
    moves_waiting: moves_report::MovesWaiting,
    #[cfg(windows)]
    plugin_hooks: plugins::PluginHooks,
    worktree_maintenance: operation_maintenance::OperationMaintenance,
    group_close_maintenance: operation_maintenance::OperationMaintenance,
    tab_set_maintenance: operation_maintenance::OperationMaintenance,
    tab_duplicate_maintenance: operation_maintenance::OperationMaintenance,
    worktree_discovery: worktree_list::DiscoveryGate,
    terminal_output: std::sync::OnceLock<Arc<crate::terminal_output::TerminalOutput>>,
    terminal_runtime: Arc<crate::terminal_runtime::TerminalRuntime>,
    saved_stops: machine_stops::SavedStops,
    file_bar: std::sync::OnceLock<Arc<crate::file_bar::FileBars>>,
    remote_nodes: std::sync::OnceLock<Arc<dyn RemoteNodes>>,
    processes: Arc<crate::session_processes::SessionProcesses>,
    port_forwards: Arc<port_forwards::PortForwards>,
    /// The Client connections that follow the icons chosen for Projects and Workspaces.
    navigation_icon_watchers: orchbee_server::SessionChangeSource,
    workers: Arc<Mutex<WorkerRegistry>>,
    coordinator: RecordedLock<SessionCoordinator>,
    controllers: Mutex<
        std::collections::BTreeMap<
            controller_connection::ControlTarget,
            controller_connection::ControllerReservation,
        >,
    >,
}

impl LocalTerminalService {
    pub(crate) fn new(workers: Arc<Mutex<WorkerRegistry>>) -> Self {
        Self::from_identity(workers, random_session_id())
    }

    /// A service over a Workbench a test restored itself.
    #[cfg(test)]
    pub(crate) fn over(
        workers: Arc<Mutex<WorkerRegistry>>,
        workbench: orchbee_server::WorkbenchAuthority,
    ) -> Self {
        Self::from_workbench(workers, Some(workbench))
    }

    fn from_identity(
        workers: Arc<Mutex<WorkerRegistry>>,
        identity: std::io::Result<orchbee_workbench_protocol::SessionId>,
    ) -> Self {
        let workbench = identity
            .ok()
            .and_then(|session| orchbee_server::WorkbenchAuthority::new(session).ok());
        Self::from_workbench(workers, workbench)
    }

    fn from_workbench(
        workers: Arc<Mutex<WorkerRegistry>>,
        workbench: Option<orchbee_server::WorkbenchAuthority>,
    ) -> Self {
        let catalog = workers
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
            .agent_catalog();
        Self {
            controller_focus: Mutex::default(),
            configuration: configuration::Registry::default(),
            observer: observation::Observer::default(),
            graphics_preparation: Mutex::default(),
            graphics_files: None,
            graphics_stopping: std::sync::atomic::AtomicBool::new(false),
            popups: independent_popup::Popups::default(),
            close_maintenance: close_maintenance::CloseMaintenance::default(),
            process_observer: process_observer::ProcessObserver::default(),
            shown_terminals: viewer_connection::ShownTerminals::default(),
            agent_resume: agent_resume::AgentResume::default(),
            agent_start_delivery: agent_start_delivery::AgentStartDelivery::default(),
            agent_confirmations: agent_confirmation::AgentConfirmations::default(),
            agent_interfaces: agent_interface::AgentInterfaces::default(),
            agent_lookups: agent_lookup::AgentLookups::default(),
            moves_ended: moves_report::MovesEnded::default(),
            moves_waiting: moves_report::MovesWaiting::default(),
            #[cfg(windows)]
            plugin_hooks: plugins::PluginHooks::default(),
            worktree_maintenance: operation_maintenance::OperationMaintenance::new(
                "orchbee-worktree-operations",
                orchbee_capability_node_protocol::MAXIMUM_RUNNING_WORKTREE_MUTATIONS,
                Self::worktree_turn,
            ),
            group_close_maintenance: operation_maintenance::OperationMaintenance::new(
                "orchbee-workspace-group-close",
                1,
                Self::workspace_group_close_turn,
            ),
            tab_set_maintenance: operation_maintenance::OperationMaintenance::new(
                "orchbee-tab-set-close",
                1,
                Self::tab_set_close_turn,
            ),
            tab_duplicate_maintenance: operation_maintenance::OperationMaintenance::new(
                "orchbee-tab-duplicate",
                1,
                Self::tab_duplicate_turn,
            ),
            worktree_discovery: worktree_list::DiscoveryGate::default(),
            terminal_output: std::sync::OnceLock::new(),
            terminal_runtime: Arc::default(),
            saved_stops: machine_stops::SavedStops::default(),
            file_bar: std::sync::OnceLock::new(),
            remote_nodes: std::sync::OnceLock::new(),
            processes: Arc::default(),
            port_forwards: Arc::default(),
            navigation_icon_watchers: orchbee_server::SessionChangeSource::default(),
            workers,
            coordinator: RecordedLock::new(
                SessionCoordinator::new(workbench).with_agent_catalog(catalog),
                GuardedLock::Coordinator,
            ),
            controllers: Mutex::new(std::collections::BTreeMap::new()),
        }
    }

    /// The Session's terminal-runtime state, which the Worker replacement sets and the
    /// `workbench.terminal-runtime` read answers from.
    pub(crate) fn terminal_runtime(&self) -> &Arc<crate::terminal_runtime::TerminalRuntime> {
        &self.terminal_runtime
    }

    /// The Session's started terminals, saturating at `u32::MAX`.
    pub(crate) fn terminal_count(&self) -> u32 {
        let coordinator = self
            .coordinator
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        u32::try_from(coordinator.terminal_count()).unwrap_or(u32::MAX)
    }

    /// The Session's terminals on each remote machine, saturating at `u32::MAX`, and whether that
    /// machine's node serves them: false while the terminal-runtime state names the machine.
    pub(crate) fn machine_terminals(
        &self,
    ) -> Vec<(orchbee_workbench_protocol::WorkbenchMachineId, u32, bool)> {
        let counts = self
            .coordinator
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
            .machine_terminal_counts();
        counts
            .into_iter()
            .map(|(machine, count)| {
                let reachable = self.terminal_runtime.machine(&machine).is_none();
                (machine, u32::try_from(count).unwrap_or(u32::MAX), reachable)
            })
            .collect()
    }

    /// This computer, then every machine that runs a terminal of the Session.
    fn session_machines(&self) -> Vec<orchbee_workbench_protocol::WorkbenchPlacement> {
        use orchbee_workbench_protocol::WorkbenchPlacement as Placement;
        std::iter::once(Placement::Local)
            .chain(
                self.machine_terminals()
                    .into_iter()
                    .map(|(machine, _, _)| Placement::Machine(machine)),
            )
            .collect()
    }

    /// The carrier of `machine`'s Worker while it serves; nothing is started or connected for it.
    fn serving_carrier(
        &self,
        machine: &orchbee_workbench_protocol::WorkbenchPlacement,
    ) -> Option<WorkerRequestHandle> {
        use orchbee_workbench_protocol::WorkbenchPlacement as Placement;
        match machine {
            Placement::Local => self.workers.lock().ok()?.request_handle(),
            Placement::Machine(machine) => self.remote_nodes.get()?.serving(machine),
        }
    }

    /// At most `limit` of the Session's Agents, as the `query` reply lists them; none while the
    /// coordinator cannot say.
    pub(crate) fn session_agents(&self, limit: usize) -> Option<Vec<orchbee_server::SessionAgent>> {
        self.coordinator.lock().ok()?.session_agents(limit)
    }

    /// Whether a terminal runs, or a launch has not settled. A poisoned coordinator reads as one.
    pub(crate) fn terminal_activity(&self) -> bool {
        self.coordinator
            .lock()
            .map_or(true, |coordinator| coordinator.terminal_activity())
    }

    /// Whether a Workbench operation is pending. A poisoned coordinator reads as one.
    pub(crate) fn operation_pending(&self) -> bool {
        self.coordinator
            .lock()
            .map_or(true, |coordinator| coordinator.operation_pending())
    }

    /// Whether `request` would close something a Client without `workbench-areas` cannot read.
    /// Only a closing request takes the coordinator, and a poisoned one reads as no, leaving the
    /// request its own answer.
    /// The holder the Client view registry fills with each Client's unsaved file contents.
    pub(crate) fn unsaved_edits(&self) -> Option<orchbee_server::UnsavedEdits> {
        self.coordinator.lock().ok()?.unsaved_edits()
    }

    /// Whether `request` would close something a Client that reads the projection as `reader`
    /// does cannot read.
    pub(crate) fn workbench_closes_unread(
        &self,
        request: &orchbee_workbench_protocol::WorkbenchRequest,
        reader: orchbee_server::PublicationReader,
    ) -> bool {
        reader != orchbee_server::PublicationReader::Full
            && orchbee_server::WorkbenchAuthority::may_close_unread(request)
            && self
                .coordinator
                .lock()
                .is_ok_and(|coordinator| coordinator.workbench_closes_unread(request, reader))
    }

    pub(crate) fn workbench_session_matches(
        &self,
        session: &orchbee_workbench_protocol::SessionId,
    ) -> Option<bool> {
        self.coordinator
            .lock()
            .ok()?
            .workbench_session_matches(session)
    }

    /// The Session's pages under the Session gate, which the page registry's lock follows; none
    /// while the gate is poisoned.
    pub(crate) fn web_pages(&self) -> Option<crate::session_coordinator::WebPagesGate<'_>> {
        self.coordinator
            .lock()
            .ok()
            .map(crate::session_coordinator::WebPagesGate::new)
    }

    /// The Workbench revision a command that commits nothing answers with.
    pub(crate) fn workbench_revision(
        &self,
    ) -> Option<orchbee_workbench_protocol::WorkbenchRevision> {
        self.coordinator.lock().ok()?.workbench_revision()
    }

    /// The conversation the Agent in `presentation`'s terminal has open, which may have no record
    /// yet: the Session lock is held only to name the Agent's run, and its files are read outside
    /// it. None for an Agent whose open conversation this build does not read, and before one is.
    pub(crate) fn agent_open_conversation(
        &self,
        presentation: &orchbee_workbench_protocol::TerminalPresentationId,
    ) -> Option<String> {
        let probe = self
            .coordinator
            .lock()
            .ok()?
            .conversation_probe(presentation)
            .ok()?;
        crate::session_coordinator::antigravity_open(&probe)
            .ok()
            .flatten()
            .map(|open| open.conversation.conversation_id)
    }

    /// Whether the Session saw last that no Agent runs in `presentation`'s terminal, on this machine.
    pub(crate) fn agent_exited(
        &self,
        presentation: &orchbee_workbench_protocol::TerminalPresentationId,
    ) -> bool {
        self.coordinator
            .lock()
            .is_ok_and(|coordinator| coordinator.agent_exited(presentation.as_str()))
    }

    /// The record of the conversation the Agent in `presentation`'s terminal is in, comes back to or
    /// left, or that of the conversation's subagent `subagent`, located with `memory`: the Session
    /// lock is held only to name the Agent's run, and the record is located outside it. `last` is
    /// the conversation the Client knew there before `memory` held any.
    pub(crate) fn agent_conversation(
        &self,
        presentation: &orchbee_workbench_protocol::TerminalPresentationId,
        subagent: Option<&str>,
        last: Option<&orchbee_workbench_protocol::AgentConversationName>,
        memory: &mut crate::session_coordinator::RecordMemory,
    ) -> orchbee_workbench_protocol::AgentConversation {
        use crate::session_coordinator::{
            ConversationAgent, Location, comes_back, conversation_name, locate_conversation,
            locate_known_conversation,
        };
        use orchbee_workbench_protocol::{
            AgentConversation, AgentConversationAbsence as Absence,
            AgentConversationPresence as Presence,
        };
        let absent = |reason| AgentConversation::Absent { reason };
        let resuming = self.agent_resume.waits();
        let agent = match self.coordinator.lock() {
            Ok(coordinator) => coordinator.conversation_agent(presentation, resuming),
            Err(_) => Err(Absence::NotFound),
        };
        let settled = !matches!(agent, Ok(ConversationAgent::Unsettled));
        let settles = memory.settles(settled, Instant::now());
        match agent {
            Ok(ConversationAgent::Runs(probe)) => {
                let Location {
                    mut conversation,
                    found,
                    ..
                } = locate_conversation(&probe, subagent, memory);
                let returned = probe.returns.is_some() && !comes_back(&conversation);
                let moved = found
                    .as_ref()
                    .filter(|found| probe.found.as_ref() != Some(*found));
                if (returned || moved.is_some())
                    && let Ok(mut coordinator) = self.coordinator.lock()
                {
                    if returned {
                        coordinator.agent_returned(presentation);
                    }
                    if let Some(found) = moved {
                        coordinator.find_conversation(
                            probe.anchor,
                            probe.found.as_ref(),
                            found.clone(),
                        );
                    }
                }
                if let (None, Some(found), AgentConversation::Located { also_open_in, .. }) =
                    (subagent, &found, &mut conversation)
                    && found.shared
                {
                    *also_open_in = self
                        .open_conversations()
                        .place(&found.conversation, Some(presentation));
                }
                conversation
            }
            Ok(ConversationAgent::Returns(session)) => {
                self.note_conversation_view(presentation);
                conversation_name(&session).map_or(absent(Absence::UnsupportedAgent), |known| {
                    locate_known_conversation(&known, Presence::Returning, subagent, memory)
                        .unwrap_or(absent(Absence::Returning))
                })
            }
            Ok(ConversationAgent::Left | ConversationAgent::Unsettled) => {
                let (presence, absence) = if settles {
                    (Presence::Unsettled, Absence::Unsettled)
                } else {
                    (Presence::Left, Absence::NoAgent)
                };
                memory
                    .last()
                    .or(last)
                    .cloned()
                    .and_then(|known| locate_known_conversation(&known, presence, subagent, memory))
                    .unwrap_or(absent(absence))
            }
            Err(reason) => absent(reason),
        }
    }

    /// The production prepared-read provider for Agent OBAP reads. One
    /// private four-second window is minted here — after the executor's
    /// policy gate has already admitted this request and before any
    /// preparation lock is taken — then the drain pump runs under it with
    /// the private 25 ms backpressure interval. Every failure arm is the
    /// typed `PreparedUnavailable` the executor maps to
    /// `RuntimeUnavailable`; nothing here fabricates a last-good read.
    pub(crate) fn prepare_agent_drain_read(
        &self,
        agents: &AgentService,
    ) -> Result<AgentRuntimeSnapshot, PreparedUnavailable> {
        let deadline = Instant::now() + AGENT_DRAIN_READ_WINDOW;
        agent_drain_read::agent_drain_prepare(
            self.workers.as_ref(),
            &self.coordinator,
            agents,
            deadline,
            AGENT_DRAIN_READ_RETRY,
        )
    }

    pub(crate) fn execute_workbench(
        &self,
        request: orchbee_server::WorkbenchReadOrNavigationRequest,
        manage_navigation: bool,
    ) -> Option<orchbee_workbench_protocol::WorkbenchResponse> {
        self.coordinator
            .lock()
            .ok()?
            .execute_workbench(request, manage_navigation)
    }

    /// Moves a page to another machine or profile once it met the leave gate of its page, under
    /// the same Session gate as the move.
    pub(crate) fn execute_web_content_move(
        &self,
        mut command: orchbee_workbench_protocol::WorkbenchCommand,
        leave: &mut crate::page_registry::LeaveGate,
        manage_navigation: bool,
    ) -> Option<orchbee_workbench_protocol::WorkbenchResponse> {
        let mut coordinator = self.coordinator.lock().ok()?;
        coordinator.continue_command(&mut command, leave);
        if !coordinator.command_leaves(&command, leave) {
            return Some(orchbee_workbench_protocol::WorkbenchResponse::Command(
                crate::session_coordinator::command_page_unsaved(
                    &command,
                    coordinator.workbench_revision()?,
                ),
            ));
        }
        let request = orchbee_server::WorkbenchReadOrNavigationRequest::try_from(
            orchbee_workbench_protocol::WorkbenchRequest::Command(command),
        )
        .ok()?;
        coordinator.execute_workbench(request, manage_navigation)
    }

    pub(crate) fn execute(&self, request: ClientMessage) -> ServerMessage {
        if let ClientMessage::TerminalSend(request) = request {
            return self.execute_send(&request);
        }
        if let ClientMessage::TerminalLaunchRead(request) = request {
            // A read-only coordinator join: no worker handle, no pending
            // operation, no dispatch. The busy answer covers only a poisoned
            // coordinator lock; an uncontended wait still blocks normally.
            let outcome = self.coordinator.lock().map_or(
                orchbee_client_server_protocol::TerminalLaunchReadOutcome::Unavailable {
                    reason:
                        orchbee_client_server_protocol::TerminalLaunchReadUnavailableReason::ServerBusy,
                },
                |coordinator| {
                    coordinator.terminal_launch_read(request.terminal_id().as_str())
                },
            );
            return ServerMessage::TerminalLaunchReadResult(
                orchbee_client_server_protocol::TerminalLaunchReadResult::new(
                    request.request_id().clone(),
                    outcome,
                ),
            );
        }
        let busy = busy_result(&request);
        // Only a creation reads the Session's settings, and it does so before either lock. A raw
        // terminal creation binds no Presentation, so it needs no reported System shell.
        let capture = match &request {
            ClientMessage::TerminalCreate(_) => self.launch_capture(),
            _ => LaunchCapture::unavailable(),
        };
        let (prepared, handle) = {
            let Ok(workers) = self.workers.lock() else {
                return busy;
            };
            let Ok(mut coordinator) = self.coordinator.lock() else {
                return busy;
            };
            // A creation an exact constraint names, and the start of a deferred terminal, go to
            // that terminal's Worker; any other creation goes to the local Worker.
            let addressed = match &request {
                ClientMessage::TerminalCreate(create) => match create.worker_constraint() {
                    Some(orchbee_client_server_protocol::WorkerConstraint::Exact { worker_id }) => {
                        Some(worker_named(worker_id.as_str()))
                    }
                    _ => None,
                },
                ClientMessage::TerminalStart(start) => coordinator
                    .reference_worker(start.terminal_create_request_id())
                    .map(Some),
                _ => None,
            };
            let handle = match addressed {
                Some(worker) => worker.and_then(|worker| workers.handle_for_worker(worker)),
                None => workers.request_handle(),
            };
            (
                coordinator.prepare(
                    request,
                    placement(handle.as_ref()),
                    lease_expiry(),
                    &capture,
                ),
                handle,
            )
        };
        let pending = match prepared {
            PreparedOperation::Ready(result) => return result,
            PreparedOperation::Dispatch(pending) => pending,
        };
        let dispatched = placement(handle.as_ref());
        let completion = handle.map_or(Completion::Unavailable, |handle| {
            self.submit(&handle, pending.command())
        });
        // Retain registry ownership through commit, so a replacement cannot race this snapshot.
        let Ok(workers) = self.workers.lock() else {
            return unknown_result(&busy);
        };
        let Ok(mut coordinator) = self.coordinator.lock() else {
            return unknown_result(&busy);
        };
        match coordinator.complete(pending, completion, current_placement(&workers, dispatched)) {
            Ok(result) => result,
            Err(_mismatch) => unknown_result(&busy),
        }
    }

    pub(crate) fn execute_terminal_tab_move(
        &self,
        command: orchbee_workbench_protocol::WorkbenchCommand,
    ) -> Option<orchbee_workbench_protocol::WorkbenchCommandResult> {
        self.coordinator
            .lock()
            .ok()?
            .execute_terminal_tab_move(command)
    }

    pub(crate) fn execute_terminal_panel_placement(
        &self,
        command: orchbee_workbench_protocol::WorkbenchCommand,
    ) -> Option<orchbee_workbench_protocol::WorkbenchCommandResult> {
        self.coordinator
            .lock()
            .ok()?
            .execute_terminal_panel_placement(command)
    }

    pub(crate) fn execute_terminal_panel_relocate(
        &self,
        command: orchbee_workbench_protocol::WorkbenchCommand,
    ) -> Option<orchbee_workbench_protocol::WorkbenchCommandResult> {
        self.coordinator
            .lock()
            .ok()?
            .execute_terminal_panel_relocate(command)
    }
}

fn random_session_id() -> std::io::Result<orchbee_workbench_protocol::SessionId> {
    let mut bytes = [0; 16];
    getrandom::fill(&mut bytes).map_err(|error| std::io::Error::other(error.to_string()))?;
    orchbee_workbench_protocol::SessionId::parse(&format!("{:032x}", u128::from_be_bytes(bytes)))
        .map_err(std::io::Error::other)
}

fn create_reference() -> Option<RequestId> {
    let mut bytes = [0_u8; 16];
    getrandom::fill(&mut bytes).ok()?;
    RequestId::parse(&format!("{:032x}", u128::from_be_bytes(bytes))).ok()
}

#[cfg(test)]
mod tests;

/// The `orchbee` CLI shipped beside this Server, which configured commands and plugins invoke.
fn cli_executable() -> Option<std::path::PathBuf> {
    let executable = orchbee_local_runtime::CohortArtifact::Client.file_name();
    std::env::current_exe()
        .ok()
        .and_then(|path| path.parent().map(|parent| parent.join(executable)))
}

impl LocalTerminalService {
    fn submit(&self, handle: &WorkerRequestHandle, message: &CapabilityNodeMessage) -> Completion {
        let request = match message {
            // Planning attached the capture the launch dispatches with.
            CapabilityNodeMessage::AuthorizedTerminalLaunch(request) => {
                WorkerOperationRequest::Launch(request.clone())
            }
            CapabilityNodeMessage::AuthorizedTerminalStart(request) => {
                WorkerOperationRequest::Start(*request)
            }
            // This coordinator path handles only authorized Create/Start operations; other OBCN families use their dedicated paths.
            _ => return Completion::Unavailable,
        };
        submit_request(handle, request)
    }
}

fn submit_request(handle: &WorkerRequestHandle, request: WorkerOperationRequest) -> Completion {
    match handle.request(request) {
        #[cfg(any(windows, test))]
        Ok(WorkerOperationResult::Handoff(_)) => Completion::Unknown,
        Ok(WorkerOperationResult::MoveTurn(_)) => Completion::Unknown,
        Ok(WorkerOperationResult::Shutdown(_)) => Completion::Unknown,
        Ok(WorkerOperationResult::Launch(result)) => Completion::Launch(result),
        Ok(WorkerOperationResult::Start(result)) => Completion::Start(result),
        Ok(
            WorkerOperationResult::CwdValidation(_)
            | WorkerOperationResult::Viewer(_)
            | WorkerOperationResult::Control(_)
            | WorkerOperationResult::Lifecycle(_)
            | WorkerOperationResult::Send(_)
            | WorkerOperationResult::WorktreeJob(_)
            | WorkerOperationResult::PluginJob(_)
            | WorkerOperationResult::AgentIntegrationJob(_)
            | WorkerOperationResult::AgentProbeJob(_)
            | WorkerOperationResult::FilesProcess(_)
            | WorkerOperationResult::FileStage(_)
            | WorkerOperationResult::WorktreeMutation(_),
        ) => Completion::Unknown,
        // The drain variant can never come back from the Launch/Start
        // requests submitted here; it exists for the Agent drain pump.
        Ok(WorkerOperationResult::Titles(_))
        | Ok(WorkerOperationResult::TitleChanges(_))
        | Ok(WorkerOperationResult::HostQuery(_))
        | Ok(WorkerOperationResult::HostProcesses(_))
        | Ok(WorkerOperationResult::AdoptHost(_))
        | Ok(WorkerOperationResult::AgentDrain(_)) => Completion::Unknown,
        Err(WorkerRequestError::Backpressure) => Completion::Busy,
        Err(WorkerRequestError::PostDeliveryOutcomeUnknown(_)) => Completion::Unknown,
        Err(
            WorkerRequestError::Unavailable
            | WorkerRequestError::WrongWorker
            | WorkerRequestError::WrongGeneration
            | WorkerRequestError::InvalidRequest(_)
            | WorkerRequestError::NotDelivered(_)
            | WorkerRequestError::Declined,
        ) => Completion::Unavailable,
    }
}
fn placement(handle: Option<&WorkerRequestHandle>) -> Option<WorkerPlacement> {
    handle.and_then(WorkerPlacement::of)
}
/// The Terminal Context whose Workspace holds the new terminal of a Tab or Panel command.
fn creation_context(
    command: &orchbee_workbench_protocol::WorkbenchCommand,
) -> Option<&orchbee_workbench_protocol::WorkbenchTerminalContextId> {
    use orchbee_workbench_protocol::WorkbenchAction;
    match &command.action {
        WorkbenchAction::TabCreate {
            terminal_context_id,
            ..
        }
        | WorkbenchAction::PanelSplit {
            terminal_context_id,
            ..
        }
        | WorkbenchAction::PanelCreateTerminal {
            terminal_context_id,
            ..
        }
        | WorkbenchAction::PanelStartAgentDraft {
            terminal_context_id,
            ..
        } => Some(terminal_context_id),
        // A Workspace launch validates its new Directory on the Worker that will hold it, and a held
        // restore reaches the machine its terminal ran on.
        _ => None,
    }
}
/// Whether `action` creates a Tab or split that holds a draft of an Agent's start, which starts
/// nothing.
fn holds_agent_draft(action: &orchbee_workbench_protocol::WorkbenchAction) -> bool {
    use orchbee_workbench_protocol::WorkbenchAction;
    matches!(
        action,
        WorkbenchAction::TabCreate { options, .. } | WorkbenchAction::PanelSplit { options, .. }
            if options.agent_draft
    )
}
/// The carrier a new terminal of a Tab or Panel command is created on: that of the Worker of
/// `elsewhere`, the other machine reached for it, else as [`context_handle`] chooses it for the
/// command's Terminal Context.
fn creation_handle(
    workers: &WorkerRegistry,
    coordinator: &crate::session_coordinator::SessionCoordinator,
    command: &orchbee_workbench_protocol::WorkbenchCommand,
    elsewhere: Option<&orchbee_server::OtherMachineLaunch>,
) -> Option<WorkerRequestHandle> {
    match elsewhere {
        Some(elsewhere) => worker_named(elsewhere.worker_id.as_str())
            .and_then(|worker| workers.handle_for_worker(worker)),
        None => context_handle(workers, coordinator, creation_context(command)),
    }
}
/// The carrier a new terminal of the Workspace that holds `context` is created on: that of the
/// Worker of the Workspace's primary Directory, on whichever node it runs. A Workspace without one
/// names the local Worker, which admission then refuses, and so does no context.
fn context_handle(
    workers: &WorkerRegistry,
    coordinator: &crate::session_coordinator::SessionCoordinator,
    context: Option<&orchbee_workbench_protocol::WorkbenchTerminalContextId>,
) -> Option<WorkerRequestHandle> {
    match context.and_then(|context| coordinator.context_worker(context)) {
        Some(worker) => workers.handle_for_worker(worker),
        None => workers.request_handle(),
    }
}
/// The serving carrier of the Worker of `workspace`'s primary Directory, on whichever node it runs,
/// through which the Workspace's Git is read; none while that Worker does not serve. A Workspace
/// without one names the local Worker.
fn workspace_handle(
    workers: &WorkerRegistry,
    coordinator: &crate::session_coordinator::SessionCoordinator,
    workspace: &orchbee_workbench_protocol::WorkbenchWorkspaceId,
) -> Option<WorkerRequestHandle> {
    match coordinator.workspace_worker(workspace) {
        Some(worker) => workers.handle_for_worker(worker),
        None => workers.request_handle(),
    }
}
/// The placement of the generation that serves `worker`'s Worker now, on whichever node it runs,
/// against which a completion of an operation dispatched to `worker` settles.
fn current_placement(
    workers: &WorkerRegistry,
    worker: Option<WorkerPlacement>,
) -> Option<WorkerPlacement> {
    serving_placement(workers, worker?.worker_id)
}
/// The placement of the generation that serves the Worker `worker_id` names now, on whichever
/// node it runs.
fn serving_placement(
    workers: &WorkerRegistry,
    worker_id: orchbee_capability_node_protocol::WorkerId,
) -> Option<WorkerPlacement> {
    placement(workers.handle_for_worker(worker_id).as_ref())
}
/// The serving placement of the Worker a wire id names, on whichever node it runs.
fn current_placement_of(workers: &WorkerRegistry, worker_id: &str) -> Option<WorkerPlacement> {
    placement(
        worker_named(worker_id)
            .and_then(|worker| workers.handle_for_worker(worker))
            .as_ref(),
    )
}
/// The placement of each Worker serving the Session now, local or remote, once per Worker.
fn serving_placements(workers: &WorkerRegistry) -> Vec<WorkerPlacement> {
    workers
        .serving_handles()
        .iter()
        .filter_map(WorkerPlacement::of)
        .collect()
}
/// The carrier among `serving` through which `worker_id`'s Worker serves as exactly `generation`.
fn target_handle(
    serving: &[WorkerRequestHandle],
    worker_id: orchbee_capability_node_protocol::WorkerId,
    generation: orchbee_capability_node_protocol::WorkerGeneration,
) -> Option<&WorkerRequestHandle> {
    let target = WorkerPlacement {
        worker_id,
        generation,
    };
    serving
        .iter()
        .find(|handle| WorkerPlacement::of(handle) == Some(target))
}
/// The Worker a wire id names: 32 lowercase hexadecimal digits, not all zero.
fn worker_named(text: &str) -> Option<orchbee_capability_node_protocol::WorkerId> {
    if text.len() != 32
        || !text
            .bytes()
            .all(|byte| matches!(byte, b'0'..=b'9' | b'a'..=b'f'))
    {
        return None;
    }
    let value = u128::from_str_radix(text, 16).ok()?;
    orchbee_capability_node_protocol::WorkerId::from_bytes(value.to_be_bytes()).ok()
}
/// The Worker incarnation a retained operation was admitted under, in Workbench terms.
fn worker_identity(
    handle: Option<&WorkerRequestHandle>,
) -> Option<(orchbee_workbench_protocol::WorkerId, NonZeroU64)> {
    let handle = handle?;
    let id = orchbee_workbench_protocol::WorkerId::parse(&format!(
        "{:032x}",
        u128::from_be_bytes(handle.worker_id().as_bytes())
    ))
    .ok()?;
    Some((id, handle.generation()))
}
fn lease_expiry() -> Option<LeaseExpiresAtUnixMilliseconds> {
    let now = u64::try_from(
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .ok()?
            .as_millis(),
    )
    .ok()?;
    Some(LeaseExpiresAtUnixMilliseconds::new(NonZeroU64::new(
        now.checked_add(LEASE_LIFETIME_MILLISECONDS)?,
    )?))
}
fn busy_result(request: &ClientMessage) -> ServerMessage {
    match request {
        ClientMessage::TerminalControl(request) => ServerMessage::TerminalControlResult(
            orchbee_client_server_protocol::TerminalControlResult::new(
                request.request_id().clone(),
                orchbee_client_server_protocol::TerminalControlOutcome::Unavailable {
                    reason: orchbee_client_server_protocol::ControlUnavailableReason::ServerBusy,
                },
            ),
        ),
        ClientMessage::TerminalViewer(request) => ServerMessage::TerminalViewerResult(
            orchbee_client_server_protocol::TerminalViewerResult::new(
                request.request_id().clone(),
                orchbee_client_server_protocol::TerminalViewerOutcome::Unavailable {
                    reason: orchbee_client_server_protocol::ViewerUnavailableReason::ServerBusy,
                },
            ),
        ),
        ClientMessage::TerminalCreate(request) => {
            ServerMessage::TerminalCreateResult(TerminalCreateResult::new(
                request.request_id().clone(),
                CreateOutcome::Unavailable {
                    reason: CreateUnavailableReason::ServerBusy,
                },
            ))
        }
        ClientMessage::TerminalStart(request) => {
            ServerMessage::TerminalStartResult(TerminalStartResult::new(
                request.request_id().clone(),
                StartOutcome::Unavailable {
                    reason: StartUnavailableReason::ServerBusy,
                },
            ))
        }
        ClientMessage::TerminalSend(request) => ServerMessage::TerminalSendResult(
            match orchbee_client_server_protocol::TerminalSendResult::new(
                request.request_id().clone(),
                None,
                orchbee_client_server_protocol::TerminalSendOutcome::Unavailable {
                    reason: orchbee_client_server_protocol::SendUnavailableReason::ServerBusy,
                    progress: orchbee_client_server_protocol::SendProgress::none(),
                    cleanup: orchbee_client_server_protocol::SendCleanupStatus::NotNeeded,
                },
            ) {
                Ok(result) => result,
                Err(_) => unreachable!("validated send outcomes are encodable"),
            },
        ),
        ClientMessage::TerminalLaunchRead(request) => ServerMessage::TerminalLaunchReadResult(
            orchbee_client_server_protocol::TerminalLaunchReadResult::new(
                request.request_id().clone(),
                orchbee_client_server_protocol::TerminalLaunchReadOutcome::Unavailable {
                    reason:
                        orchbee_client_server_protocol::TerminalLaunchReadUnavailableReason::ServerBusy,
                },
            ),
        ),
        ClientMessage::TerminalFile(request) => file_transfer::result(
            request.request_id(),
            file_transfer::unavailable(
                orchbee_client_server_protocol::TerminalFileUnavailableReason::ServerBusy,
            ),
        ),
    }
}
fn unknown_result(result: &ServerMessage) -> ServerMessage {
    match result {
        ServerMessage::TerminalControlResult(result) => ServerMessage::TerminalControlResult(orchbee_client_server_protocol::TerminalControlResult::new(result.request_id().clone(), orchbee_client_server_protocol::TerminalControlOutcome::OutcomeUnknown {})),
        ServerMessage::TerminalViewerResult(result) => ServerMessage::TerminalViewerResult(orchbee_client_server_protocol::TerminalViewerResult::new(
            result.request_id().clone(), orchbee_client_server_protocol::TerminalViewerOutcome::Unavailable {
                reason: orchbee_client_server_protocol::ViewerUnavailableReason::TerminalRuntimeUnavailable,
            })),
        ServerMessage::TerminalCreateResult(result) => ServerMessage::TerminalCreateResult(
            TerminalCreateResult::new(result.request_id().clone(), CreateOutcome::OutcomeUnknown),
        ),
        ServerMessage::TerminalStartResult(result) => ServerMessage::TerminalStartResult(
            TerminalStartResult::new(result.request_id().clone(), StartOutcome::OutcomeUnknown),
        ),
        ServerMessage::TerminalSendResult(result) => ServerMessage::TerminalSendResult(
            match orchbee_client_server_protocol::TerminalSendResult::new(
                result.request_id().clone(),
                result.target().cloned(),
                orchbee_client_server_protocol::TerminalSendOutcome::OutcomeUnknown {
                    progress: orchbee_client_server_protocol::SendProgress::none(),
                    cleanup: orchbee_client_server_protocol::SendCleanupStatus::Unconfirmed,
                },
            )
            .or_else(|_| {
                orchbee_client_server_protocol::TerminalSendResult::new(
                    result.request_id().clone(),
                    None,
                    orchbee_client_server_protocol::TerminalSendOutcome::Unavailable {
                        reason: orchbee_client_server_protocol::SendUnavailableReason::ServerBusy,
                        progress: orchbee_client_server_protocol::SendProgress::none(),
                        cleanup: orchbee_client_server_protocol::SendCleanupStatus::NotNeeded,
                    },
                )
            }) {
                Ok(result) => result,
                Err(_) => unreachable!("validated send outcomes are encodable"),
            },
        ),
        ServerMessage::TerminalLaunchReadResult(result) => {
            ServerMessage::TerminalLaunchReadResult(
                orchbee_client_server_protocol::TerminalLaunchReadResult::new(
                    result.request_id().clone(),
                    orchbee_client_server_protocol::TerminalLaunchReadOutcome::Unavailable {
                        reason:
                            orchbee_client_server_protocol::TerminalLaunchReadUnavailableReason::ServerBusy,
                    },
                ),
            )
        }
        ServerMessage::TerminalFileResult(result) => file_transfer::result(
            result.request_id(),
            orchbee_client_server_protocol::TerminalFileOutcome::OutcomeUnknown {},
        ),
    }
}

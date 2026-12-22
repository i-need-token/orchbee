use super::super::*;
use crate::session_coordinator::PreparedTerminalTabCreate;
use crate::terminal_coordinator::{Completion, WorkerPlacement};
use crate::terminal_coordinator::{CreateInputs, LaunchCapture};
use crate::worker_obcn_carrier::create_worker_carrier;
use crate::worker_registry::{WorkerAdmission, WorkerRegistry};
use orchbee_capability_node_protocol::{
    CapabilityNodeMessage, HostCreationId, HostLaunchAccepted, HostLaunchState, HostTerminalId,
    HostTerminalIdentity, TerminalLaunchMode, TerminalLaunchOutcome, TerminalLaunchResult,
    WorkerGeneration,
};
use orchbee_local_ipc::LocalStream as UnixStream;
use orchbee_workbench_protocol::{
    ProtocolVersion, WorkbenchAction, WorkbenchCommand, WorkbenchCommandOutcome, WorkbenchLabel,
    WorkbenchRequest, WorkbenchRequestId, WorkbenchResponse, WorkbenchSnapshotOutcome,
    WorkbenchTerminalGeometry,
};
use std::num::NonZeroU64;
use std::sync::{Arc, Mutex};
use std::thread;

#[path = "worker.rs"]
mod worker;
pub(super) use worker::Effect;
#[cfg(windows)]
pub(super) use worker::{
    POPUP_INVENTORY_PAGES, POPUP_TARGET, SOURCE_EXITED, SOURCE_EXITED_UNREAD, SOURCE_UNCHANGED,
    SOURCE_UNPAINTED, static_codex_process,
};

pub(super) struct Fixture {
    pub(super) service: Arc<LocalTerminalService>,
    targets: Vec<WorkbenchCommand>,
    pub(super) effects: Arc<Mutex<Vec<Effect>>>,
    pub(super) detach_refusals: Arc<std::sync::atomic::AtomicUsize>,
    pub(super) fault: Arc<std::sync::atomic::AtomicU8>,
    static_codex: bool,
    stop: Mutex<UnixStream>,
    marker_sequence: std::sync::atomic::AtomicU64,
    owner: Mutex<Option<thread::JoinHandle<crate::worker_obcn_carrier::WorkerWireExit>>>,
    peer: Mutex<Option<thread::JoinHandle<()>>>,
}

pub(super) fn client_id(value: u128) -> RequestId {
    RequestId::parse(&format!("{value:032x}")).unwrap()
}
fn workbench_id(value: u128) -> WorkbenchRequestId {
    WorkbenchRequestId::parse(&format!("{value:032x}")).unwrap()
}
pub(super) fn read_snapshot(
    service: &LocalTerminalService,
) -> orchbee_workbench_protocol::Snapshot {
    let request = WorkbenchRequest::SnapshotRead(orchbee_workbench_protocol::SnapshotReadIntent {
        protocol_version: ProtocolVersion,
        request_id: workbench_id(9000),
    });
    let WorkbenchResponse::Snapshot(result) = service
        .execute_workbench(request.try_into().unwrap(), false)
        .unwrap()
    else {
        panic!("snapshot result")
    };
    let WorkbenchSnapshotOutcome::Available { snapshot } = result.outcome else {
        panic!("snapshot available")
    };
    snapshot
}
fn placement_value() -> WorkerPlacement {
    WorkerPlacement {
        worker_id: orchbee_capability_node_protocol::WorkerId::from_bytes([9; 16]).unwrap(),
        generation: WorkerGeneration::new(NonZeroU64::MIN),
    }
}
impl Fixture {
    pub(super) fn new() -> Self {
        Self::with_plugin_panes(false)
    }
    pub(super) fn with_plugin_panes(plugin: bool) -> Self {
        Self::with_configuration(plugin, false, |_| {})
    }
    #[cfg(windows)]
    pub(super) fn with_graphics_runtime(runtime: &std::path::Path) -> Self {
        Self::with_configuration(false, false, |service| {
            service.configure_graphics_files(runtime)
        })
    }
    #[cfg(windows)]
    pub(super) fn with_static_codex() -> Self {
        Self::with_configuration(false, true, |_| {})
    }
    fn with_configuration(
        plugin: bool,
        static_codex: bool,
        configure: impl FnOnce(&mut LocalTerminalService),
    ) -> Self {
        let registry = Arc::new(Mutex::new(WorkerRegistry::new()));
        let worker_id = orchbee_local_worker_protocol::WorkerId::from_bytes([9; 16]);
        let WorkerAdmission::Accepted { generation } =
            registry.lock().unwrap().admit(worker_id, None)
        else {
            panic!("worker admission")
        };
        let owner = WorkerRegistry::register_carrier(
            &registry,
            generation,
            create_worker_carrier(worker_id, generation),
        )
        .unwrap();
        let (server, peer) = UnixStream::pair().unwrap();
        peer.set_read_timeout(Some(std::time::Duration::from_secs(5)))
            .unwrap();
        let stop = server.try_clone().unwrap();
        let owner = thread::spawn(move || owner.run(server));
        let effects = Arc::new(Mutex::new(Vec::new()));
        let observation = Arc::clone(&effects);
        let detach_refusals = Arc::new(std::sync::atomic::AtomicUsize::new(0));
        let refusals = Arc::clone(&detach_refusals);
        let fault = Arc::new(std::sync::atomic::AtomicU8::new(0));
        let faults = Arc::clone(&fault);
        let peer =
            thread::spawn(move || worker::run(peer, observation, refusals, faults, static_codex));
        let mut service = LocalTerminalService::session_workspace_fixture(
            registry,
            orchbee_workbench_protocol::SessionId::parse(&format!("{:032x}", 1)).unwrap(),
        );
        configure(&mut service);
        let service = Arc::new(service);
        let mut fixture = Self {
            service,
            targets: Vec::new(),
            effects,
            detach_refusals,
            fault,
            static_codex,
            stop: Mutex::new(stop),
            marker_sequence: std::sync::atomic::AtomicU64::new(1),
            owner: Mutex::new(Some(owner)),
            peer: Mutex::new(Some(peer)),
        };
        for target in 0..10 {
            fixture
                .targets
                .push(add_terminal(&fixture.service, target, plugin));
        }
        fixture
    }
    /// Adds Tabs until the fixture holds `count` targets.
    pub(super) fn with_targets(mut self, count: usize) -> Self {
        for target in self.targets.len()..count {
            let index = u8::try_from(target).unwrap();
            self.targets.push(add_terminal(&self.service, index, false));
        }
        self
    }
    pub(super) fn attach(&self, target: usize, binding: bool) -> Action {
        if !binding {
            return Action::Attach {
                terminal_create_request_id: client_id(11 + target as u128 * 100),
            };
        }
        let snapshot = read_snapshot(&self.service);
        let target_id = match &self.targets[target].action {
            WorkbenchAction::TabClose { tab_id, .. } => tab_id,
            _ => unreachable!(),
        };
        let tab = snapshot
            .terminal_contexts
            .iter()
            .flat_map(|context| &context.tabs)
            .find(|tab| &tab.tab_id == target_id);
        // Removed targets retain a well-formed but unexposed binding selector.
        let terminal_id = tab
            .and_then(|tab| match &tab.root {
                orchbee_workbench_protocol::PanelNode::Panel(panel) => panel
                    .sole_terminal()
                    .and_then(|terminal| terminal.primary_presentation.binding.as_ref()),
                _ => None,
            })
            .map(|binding| binding.terminal_id.as_str().to_owned())
            .unwrap_or_else(|| format!("{:032x}", 90000 + target));
        Action::AttachBinding {
            session_id: ObcsSessionId::parse(snapshot.session_id.as_str()).unwrap(),
            worker_id: ClientWorkerId::parse(&format!("{:032x}", u128::from_be_bytes([9; 16])))
                .unwrap(),
            terminal_id: ClientTerminalId::parse(&terminal_id).unwrap(),
        }
    }
    /// One more Tab whose terminal is still starting, and the attach that names its binding.
    pub(super) fn starting(&self) -> (Starting, Action) {
        let index = u8::try_from(self.targets.len()).unwrap();
        let starting = start_terminal(&self.service, index, false);
        let snapshot = read_snapshot(&self.service);
        let tab = snapshot.terminal_contexts[0].tabs.last().unwrap();
        let orchbee_workbench_protocol::PanelNode::Panel(found_panel) = &tab.root else {
            panic!("one Panel")
        };
        let Some(found_terminal) = found_panel.sole_terminal() else {
            panic!("one Panel")
        };
        let primary_presentation = &found_terminal.primary_presentation;
        let binding = primary_presentation.binding.as_ref().unwrap();
        let action = Action::AttachBinding {
            session_id: ObcsSessionId::parse(snapshot.session_id.as_str()).unwrap(),
            worker_id: ClientWorkerId::parse(binding.worker_id.as_str()).unwrap(),
            terminal_id: ClientTerminalId::parse(binding.terminal_id.as_str()).unwrap(),
        };
        (starting, action)
    }
    pub(super) fn dispose(&self, target: usize) {
        let mut command = self.targets[target].clone();
        command.expected_revision = read_snapshot(&self.service).revision;
        let result = self
            .service
            .coordinator
            .lock()
            .unwrap()
            .execute_terminal_tab_close(
                command,
                &[placement_value()],
                true,
                std::time::Instant::now(),
            )
            .unwrap();
        assert!(matches!(
            result.outcome,
            WorkbenchCommandOutcome::TabCloseAccepted { .. }
        ));
        let mut turns = crate::local_terminal_service::tab_close::CloseTurns::default();
        for _ in 0..6 {
            self.service.close_maintenance_turn(&mut turns).unwrap();
            self.service.settle_held_steps(&mut turns.held);
        }
    }
    pub(super) fn barrier(&self) -> Result<Vec<Effect>, String> {
        let handle = self
            .service
            .workers
            .lock()
            .unwrap()
            .request_handle()
            .ok_or("marker has no active Worker")?;
        let current = super::super::super::placement(Some(&handle)).unwrap();
        let sequence = self
            .marker_sequence
            .fetch_add(1, std::sync::atomic::Ordering::Relaxed);
        let mut marker = [250; 16];
        marker[8..].copy_from_slice(&sequence.to_be_bytes());
        let request = WorkerRequest {
            request_id: OperationId::from_bytes(marker).unwrap(),
            attachment_id: OperationId::from_bytes([249; 16]).unwrap(),
            worker_id: current.worker_id,
            worker_generation: current.generation,
            action: WorkerAction::Poll,
        };
        // The marker takes the blocking high-lane admission path so its response
        // is a strict cut for earlier high-lane and waiter predecessors — which
        // is what these fixtures enqueue (cleanup detaches, session-drop work).
        // Earlier low-lane requests may still be queued when it dispatches;
        // ordinary low-lane producers here complete synchronously beforehand.
        match handle.blocking_admit_for_test(WorkerOperationRequest::Viewer(request)) {
            Ok(WorkerOperationResult::Viewer(result)) if result.outcome == WorkerOutcome::Empty => {
                Ok(self.effects.lock().unwrap().clone())
            }
            other => Err(format!(
                "marker={sequence}, generation={}, result={other:?}, owner_finished={}, peer_finished={}, effects={:?}",
                current.generation.get(),
                self.owner
                    .lock()
                    .unwrap()
                    .as_ref()
                    .is_none_or(thread::JoinHandle::is_finished),
                self.peer
                    .lock()
                    .unwrap()
                    .as_ref()
                    .is_none_or(thread::JoinHandle::is_finished),
                self.effects.lock().unwrap()
            )),
        }
    }
    pub(super) fn replace_worker(&self) {
        self.stop
            .lock()
            .unwrap()
            .shutdown(std::net::Shutdown::Both)
            .unwrap();
        if let Some(owner) = self.owner.lock().unwrap().take() {
            let _ = owner.join();
        }
        if let Some(peer) = self.peer.lock().unwrap().take() {
            peer.join().unwrap();
        }
        let registry = &self.service.workers;
        let worker_id = orchbee_local_worker_protocol::WorkerId::from_bytes([9; 16]);
        let WorkerAdmission::Accepted { generation } =
            registry.lock().unwrap().admit(worker_id, None)
        else {
            panic!("replacement admission")
        };
        assert_eq!(
            generation.get(),
            2,
            "replacement must advance the actual registry generation"
        );
        let owner = WorkerRegistry::register_carrier(
            registry,
            generation,
            create_worker_carrier(worker_id, generation),
        )
        .unwrap();
        let (server, peer) = UnixStream::pair().unwrap();
        peer.set_read_timeout(Some(std::time::Duration::from_secs(5)))
            .unwrap();
        *self.stop.lock().unwrap() = server.try_clone().unwrap();
        *self.owner.lock().unwrap() = Some(thread::spawn(move || owner.run(server)));
        let effects = Arc::clone(&self.effects);
        let refusals = Arc::clone(&self.detach_refusals);
        let faults = Arc::clone(&self.fault);
        let static_codex = self.static_codex;
        *self.peer.lock().unwrap() = Some(thread::spawn(move || {
            worker::run(peer, effects, refusals, faults, static_codex)
        }));
    }
}
impl Drop for Fixture {
    fn drop(&mut self) {
        self.service.stop_close_maintenance();
        #[cfg(windows)]
        if self.service.graphics_files.is_some() {
            self.service
                .stop_graphics_before(std::time::Instant::now() + std::time::Duration::from_secs(5))
                .unwrap();
        }
        let _ = self
            .stop
            .get_mut()
            .unwrap()
            .shutdown(std::net::Shutdown::Both);
        if let Some(owner) = self.owner.get_mut().unwrap().take() {
            let _ = owner.join();
        }
        if let Some(peer) = self.peer.get_mut().unwrap().take() {
            peer.join().unwrap();
        }
    }
}
/// A created Tab whose terminal the Workbench exposes while its launch has not answered.
pub(super) struct Starting {
    pending: crate::session_coordinator::PendingTerminalTabCreate,
    result: TerminalLaunchResult,
}
impl Starting {
    /// The launch answers: the terminal has started.
    pub(super) fn answer(self, service: &LocalTerminalService) {
        service
            .coordinator
            .lock()
            .unwrap()
            .complete_terminal_tab_create(
                self.pending,
                Completion::Launch(self.result),
                Some(placement_value()),
            )
            .unwrap();
    }
}
fn add_terminal(service: &LocalTerminalService, index: u8, plugin: bool) -> WorkbenchCommand {
    start_terminal(service, index, plugin).answer(service);
    let snapshot = read_snapshot(service);
    let tab_id = snapshot.terminal_contexts[0]
        .tabs
        .last()
        .unwrap()
        .tab_id
        .clone();
    WorkbenchCommand {
        protocol_version: ProtocolVersion,
        request_id: workbench_id(20 + u128::from(index) * 100),
        session_id: snapshot.session_id,
        expected_revision: snapshot.revision,
        action: WorkbenchAction::TabClose {
            terminal_context_id: snapshot.navigation.workspaces[0]
                .terminal_context_id
                .clone(),
            tab_id,
            leave_confirmed: false,
        },
    }
}
fn start_terminal(service: &LocalTerminalService, index: u8, plugin: bool) -> Starting {
    let snapshot = read_snapshot(service);
    let create = WorkbenchCommand {
        protocol_version: ProtocolVersion,
        request_id: workbench_id(10 + u128::from(index) * 100),
        session_id: snapshot.session_id,
        expected_revision: snapshot.revision,
        action: WorkbenchAction::TabCreate {
            placement: None,
            automatic_label: false,
            terminal_context_id: snapshot.navigation.workspaces[0]
                .terminal_context_id
                .clone(),
            label: WorkbenchLabel::parse("viewer routing").unwrap(),
            geometry: WorkbenchTerminalGeometry::new(80, 24, 8, 16).unwrap(),
            launch: None,
            profile: None,
            options: Box::new(orchbee_workbench_protocol::LaunchOptions {
                plugin_panel: plugin.then(|| {
                    orchbee_workbench_protocol::PluginPaneSelector::new(
                        "tools".into(),
                        "dashboard".into(),
                    )
                    .unwrap()
                }),
                ..Default::default()
            }),
        },
    };
    let mut session = service.coordinator.lock().unwrap();
    let PreparedTerminalTabCreate::Dispatch(pending) = session.prepare_terminal_tab_create(
        create,
        CreateInputs::new(
            Some(client_id(11 + u128::from(index) * 100)),
            super::super::super::lease_expiry(),
            Some(placement_value()),
            LaunchCapture::absent(),
        ),
        None,
    ) else {
        panic!("create pending")
    };
    let CapabilityNodeMessage::AuthorizedTerminalLaunch(launch) = pending.command() else {
        panic!("launch")
    };
    let TerminalLaunchMode::Immediate(geometry) = launch.mode() else {
        panic!("geometry")
    };
    let identity = HostTerminalIdentity::new(
        HostCreationId::from_bytes([3 + index; 16]).unwrap(),
        orchbee_capability_node_protocol::HostEpoch::from_bytes([4; 16]).unwrap(),
        HostTerminalId::from_bytes([5 + index; 16]).unwrap(),
    );
    let result = TerminalLaunchResult::new(
        launch.authorization(),
        TerminalLaunchOutcome::HostAccepted(HostLaunchAccepted::new(
            identity,
            HostLaunchState::Started(geometry),
        )),
    )
    .unwrap();
    Starting { pending, result }
}

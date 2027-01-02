//! A Workspace whose Directory is on a remote node's Worker runs its terminals there: creation,
//! each Close step and the Worker's retirement reach that node's carrier, never the local one. A
//! Close made while no Worker of the node serves publishes at once, and the node's next Worker ends
//! its terminal before it serves the Session, or once it serves, also after a Server that ended
//! meanwhile, when nothing but that stop names the machine any more. A Session stop made then
//! leaves the terminal running, and the next start ends it the same way, then starts its Tab's
//! terminal there again, with the shell it was created with, in the folder the terminal was last in
//! while the machine still has it, else in the machine's home; nothing starts in its place while
//! its stop waits. So does a terminal whose machine lost it start again while the Session runs on.
//! Where the machine cannot tell, the terminal starts in its Workspace's folder if the machine finds
//! that one, else in the home, and saves keep its own until it is taken elsewhere. A Tab whose
//! terminal ran a command is held ended instead, and starts a shell there once the person reopens
//! it, in the machine's home when the folder is gone. A terminal the machine stopped for good, as a
//! reclaim stops it, never starts there again, also after the Server starts from its checkpoint, and
//! its Tab closes unasked. A node that answers late holds up no Close elsewhere. A viewer whose node
//! went away before it answered holds back no observation, and neither does a node that has not
//! answered a sample yet: this computer's terminals are read on, and the node's again once it
//! answers. Titles are read on in the same way. A read with a time limit ends then whatever the node
//! does, and one that decides what is typed there takes one request and no turn of the sampler. A
//! Tab of a Workspace on this computer that names the machine starts on the node too, in the
//! machine's home when the node lacks the Workspace's folder, and records the machine on the Tab and
//! its terminal.
use super::*;
use crate::session_coordinator::JustEnded;
use orchbee_capability_node_protocol::{
    MAXIMUM_READ_ROWS_BYTES, OperationId, TerminalCwdValidationOutcome,
    TerminalCwdValidationResult, TerminalTitleChangePage, TerminalTitleChangesOutcome,
    TerminalTitleChangesResult, TerminalTitlesChanged, TerminalViewerAction, TerminalViewerOutcome,
    TerminalViewerRequest, TerminalViewerResult, ViewerDelivery, ViewerRejection, ViewerRowDetail,
    ViewerSampleRows, ViewerSampleStep,
};
use std::time::{Duration, Instant};

mod agents;

/// The machine whose node serves the fixture Workspace.
const MACHINE: &str = "77777777777777777777777777777777";

fn machine_id() -> orchbee_workbench_protocol::WorkbenchMachineId {
    orchbee_workbench_protocol::WorkbenchMachineId::parse(MACHINE).unwrap()
}

fn node_id() -> orchbee_local_worker_protocol::WorkerId {
    orchbee_local_worker_protocol::WorkerId::from_bytes([7; 16])
}

/// A Worker's carrier serving one end of a stream pair, and the Worker's end.
struct Wire {
    generation: NonZeroU64,
    peer: UnixStream,
    thread: thread::JoinHandle<crate::worker_obcn_carrier::WorkerWireExit>,
}

impl Wire {
    /// Ends the Worker's wire, which retires its generation.
    fn end(self) {
        drop(self.peer);
        let _exit = self.thread.join().unwrap();
    }
}

/// Admits the Session's local Worker and serves its carrier.
fn local_wire(registry: &Arc<Mutex<WorkerRegistry>>) -> Wire {
    let id = orchbee_local_worker_protocol::WorkerId::from_bytes([9; 16]);
    let WorkerAdmission::Accepted { generation } = registry.lock().unwrap().admit(id, None) else {
        panic!("local Worker admission")
    };
    let owner = WorkerRegistry::register_carrier(
        registry,
        generation,
        create_worker_carrier(id, generation),
    )
    .unwrap();
    run(generation, owner)
}

/// Admits a Worker of `MACHINE`'s node, whose carrier serves at once or, as one that adopts the
/// node's Host first, only once its bindings move into it.
fn node_wire(registry: &Arc<Mutex<WorkerRegistry>>, serving: bool) -> Wire {
    let machine = orchbee_machine_protocol::MachineId::new(MACHINE).unwrap();
    let WorkerAdmission::Accepted { generation } =
        registry
            .lock()
            .unwrap()
            .admit_node(machine, node_id(), None)
    else {
        panic!("node Worker admission")
    };
    let owner = WorkerRegistry::register_node_carrier(
        registry,
        generation,
        create_worker_carrier(node_id(), generation),
        serving,
    )
    .unwrap();
    run(generation, owner)
}

fn run(generation: NonZeroU64, owner: crate::worker_registry::RegisteredWorkerWireOwner) -> Wire {
    let (server, peer) = UnixStream::pair().unwrap();
    peer.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
    Wire {
        generation,
        peer,
        thread: thread::spawn(move || owner.run(server)),
    }
}

/// The node Worker of `generation`, as the Session's bindings name it.
fn node_placement(generation: NonZeroU64) -> WorkerPlacement {
    WorkerPlacement {
        worker_id: orchbee_capability_node_protocol::WorkerId::from_bytes([7; 16]).unwrap(),
        generation: WorkerGeneration::new(generation),
    }
}

/// The Session's terminal service, whose one Workspace has its Directory on `MACHINE`'s node, as a
/// Workspace created there has.
fn node_service(registry: Arc<Mutex<WorkerRegistry>>) -> Arc<LocalTerminalService> {
    use crate::test_support::WorkbenchFixture;
    let service = Arc::new(LocalTerminalService::from_identity(
        registry,
        Ok(orchbee_workbench_protocol::SessionId::parse(&format!("{:032x}", 1)).unwrap()),
    ));
    let node = orchbee_workbench_protocol::WorkerId::parse(&"07".repeat(16)).unwrap();
    let local = orchbee_workbench_protocol::WorkerId::parse(&"09".repeat(16)).unwrap();
    let mut coordinator = service.coordinator.lock().unwrap();
    let authority = coordinator.close_authority().unwrap();
    authority.seed_fixture_workspace(node.clone());
    let mut checkpoint: serde_json::Value =
        serde_json::from_slice(&authority.checkpoint(&node).unwrap()).unwrap();
    checkpoint["navigation"]["directories"][0]["node"] =
        serde_json::json!({"machine": MACHINE, "workerId": node.as_str()});
    *authority = orchbee_server::WorkbenchAuthority::from_checkpoint(
        &serde_json::to_vec(&checkpoint).unwrap(),
        authority.session_id().clone(),
        &local,
    )
    .unwrap();
    drop(coordinator);
    service
}

/// Creates a Tab in the Workspace, whose terminal the node's Worker on `peer` starts; the Tab's
/// Close.
fn create_tab(service: &Arc<LocalTerminalService>, peer: &mut UnixStream) -> WorkbenchCommand {
    create_tab_running(service, peer, None)
}

/// [`create_tab`] whose terminal runs `program` with its arguments, or the default program.
fn create_tab_running(
    service: &Arc<LocalTerminalService>,
    peer: &mut UnixStream,
    program: Option<(&str, &[&str])>,
) -> WorkbenchCommand {
    create_tab_as(service, peer, 10, 5, program)
}

/// [`create_tab_running`] by the request `request`, whose terminal the Worker on `peer` starts as
/// the Host terminal `terminal`.
fn create_tab_as(
    service: &Arc<LocalTerminalService>,
    peer: &mut UnixStream,
    request: u128,
    terminal: u8,
    program: Option<(&str, &[&str])>,
) -> WorkbenchCommand {
    let snapshot = read_snapshot(service);
    let terminal_context_id = snapshot.navigation.workspaces[0]
        .terminal_context_id
        .clone();
    let create = WorkbenchCommand {
        protocol_version: ProtocolVersion,
        request_id: id(request),
        session_id: snapshot.session_id,
        expected_revision: snapshot.revision,
        action: WorkbenchAction::TabCreate {
            placement: None,
            automatic_label: false,
            terminal_context_id: terminal_context_id.clone(),
            label: WorkbenchLabel::parse("remote witness").unwrap(),
            geometry: WorkbenchTerminalGeometry::new(80, 24, 8, 16).unwrap(),
            launch: program.map(|(executable, arguments)| {
                orchbee_workbench_protocol::LaunchSelection::new(
                    executable.to_owned(),
                    arguments
                        .iter()
                        .map(|&argument| argument.to_owned())
                        .collect(),
                )
                .unwrap()
            }),
            profile: None,
            options: Default::default(),
        },
    };
    let creator = Arc::clone(service);
    let creation = thread::spawn(move || creator.execute_terminal_tab_create(create));
    let _launch = start_launch(peer, terminal);
    let WorkbenchCommandOutcome::TabCreated { tab_id, .. } =
        creation.join().unwrap().unwrap().outcome
    else {
        panic!("the Tab starts on the node")
    };
    let snapshot = read_snapshot(service);
    WorkbenchCommand {
        protocol_version: ProtocolVersion,
        request_id: id(20),
        session_id: snapshot.session_id,
        expected_revision: snapshot.revision,
        action: WorkbenchAction::TabClose {
            terminal_context_id,
            tab_id,
            leave_confirmed: false,
        },
    }
}

/// Starts the terminal of the next launch the node's Worker on `peer` is asked for, as the Host
/// terminal `terminal`; that launch.
fn start_launch(
    peer: &mut UnixStream,
    terminal: u8,
) -> orchbee_capability_node_protocol::AuthorizedTerminalLaunch {
    let CapabilityNodeMessage::AuthorizedTerminalLaunch(launch) = read_message(peer).unwrap()
    else {
        panic!("the node's Worker launches the Workspace's terminal")
    };
    answer_launch(peer, &launch, terminal);
    launch
}

/// Starts `launch` on the node's Worker on `peer` as the Host terminal `terminal`.
fn answer_launch(
    peer: &mut UnixStream,
    launch: &orchbee_capability_node_protocol::AuthorizedTerminalLaunch,
    terminal: u8,
) {
    let TerminalLaunchMode::Immediate(geometry) = launch.mode() else {
        panic!("immediate")
    };
    write_message(
        peer,
        &CapabilityNodeMessage::TerminalLaunchResult(
            TerminalLaunchResult::new(
                launch.authorization(),
                TerminalLaunchOutcome::HostAccepted(HostLaunchAccepted::new(
                    HostTerminalIdentity::new(
                        HostCreationId::from_bytes([3; 16]).unwrap(),
                        HostEpoch::from_bytes([4; 16]).unwrap(),
                        HostTerminalId::from_bytes([terminal; 16]).unwrap(),
                    ),
                    HostLaunchState::Started(geometry),
                )),
            )
            .unwrap(),
        ),
    )
    .unwrap();
}

/// Reaches `MACHINE`'s node as one that already serves is reached: the registry's carrier of its
/// Worker. The machine reports a home of its own. It keeps each Worker it was told no recorded
/// stop waits on.
struct ServingNode {
    registry: Arc<Mutex<WorkerRegistry>>,
    stopped: Mutex<Vec<WorkerPlacement>>,
}

impl ServingNode {
    fn new(registry: &Arc<Mutex<WorkerRegistry>>) -> Arc<Self> {
        Arc::new(Self {
            registry: Arc::clone(registry),
            stopped: Mutex::default(),
        })
    }
}

impl crate::local_terminal_service::RemoteNodes for ServingNode {
    fn reach(
        &self,
        machine: &orchbee_workbench_protocol::WorkbenchMachineId,
        _worker: Option<&orchbee_workbench_protocol::WorkerId>,
    ) -> Result<
        crate::worker_obcn_carrier::WorkerRequestHandle,
        crate::local_terminal_service::NodeUnreached,
    > {
        assert_eq!(machine, &machine_id());
        self.registry
            .lock()
            .unwrap()
            .handle_for_worker(
                orchbee_capability_node_protocol::WorkerId::from_bytes([7; 16]).unwrap(),
            )
            .ok_or(crate::local_terminal_service::NodeUnreached::Unavailable)
    }

    fn files(
        &self,
        _machine: &orchbee_workbench_protocol::WorkbenchMachineId,
        _endpoint: &std::path::Path,
        _deadline: std::time::Instant,
    ) -> Option<String> {
        None
    }

    fn home(&self, _machine: &orchbee_workbench_protocol::WorkbenchMachineId) -> Option<String> {
        Some("/home/remote".to_owned())
    }

    fn node_workers(
        &self,
    ) -> Vec<(
        orchbee_workbench_protocol::WorkbenchMachineId,
        orchbee_workbench_protocol::WorkerId,
    )> {
        let worker = orchbee_workbench_protocol::WorkerId::parse(&"07".repeat(16)).unwrap();
        vec![(machine_id(), worker)]
    }

    fn stops_ended(&self, worker: WorkerPlacement) {
        self.stopped.lock().unwrap().push(worker);
    }

    fn release(
        &self,
        _machine: &orchbee_workbench_protocol::WorkbenchMachineId,
    ) -> crate::local_terminal_service::MachineReleased {
        crate::local_terminal_service::MachineReleased::default()
    }
}

fn closed(service: &LocalTerminalService, close: &WorkbenchCommand) -> bool {
    matches!(
        read(service, close),
        WorkbenchTabCloseReadOutcome::Available {
            status: WorkbenchTabCloseStatus::Closed { .. },
            ..
        }
    )
}

/// The Session's terminal service, whose one Workspace is on this computer, and a Tab there that
/// names `MACHINE`, whose terminal the node's Worker on `peer` starts; the Tab's Close.
fn service_with_a_tab_elsewhere(
    registry: &Arc<Mutex<WorkerRegistry>>,
    peer: &mut UnixStream,
) -> (Arc<LocalTerminalService>, WorkbenchCommand) {
    use crate::test_support::WorkbenchFixture;
    let service = Arc::new(LocalTerminalService::from_identity(
        Arc::clone(registry),
        Ok(orchbee_workbench_protocol::SessionId::parse(&format!("{:032x}", 1)).unwrap()),
    ));
    service
        .coordinator
        .lock()
        .unwrap()
        .close_authority()
        .unwrap()
        .seed_fixture_workspace(
            orchbee_workbench_protocol::WorkerId::parse(&"09".repeat(16)).unwrap(),
        );
    service.configure_remote_nodes(ServingNode::new(registry));
    let snapshot = read_snapshot(&service);
    let terminal_context_id = snapshot.navigation.workspaces[0]
        .terminal_context_id
        .clone();
    let create = WorkbenchCommand {
        protocol_version: ProtocolVersion,
        request_id: id(10),
        session_id: snapshot.session_id,
        expected_revision: snapshot.revision,
        action: WorkbenchAction::TabCreate {
            placement: None,
            automatic_label: false,
            terminal_context_id: terminal_context_id.clone(),
            label: WorkbenchLabel::parse("elsewhere").unwrap(),
            geometry: WorkbenchTerminalGeometry::new(80, 24, 8, 16).unwrap(),
            launch: None,
            profile: None,
            options: Box::new(orchbee_workbench_protocol::LaunchOptions {
                machine: Some(orchbee_workbench_protocol::WorkbenchPlacement::Machine(
                    machine_id(),
                )),
                ..Default::default()
            }),
        },
    };
    let creator = Arc::clone(&service);
    let creation = thread::spawn(move || creator.execute_terminal_tab_create(create));
    // The node has none of the Workspace's folders, so the terminal starts in its home.
    let launch = loop {
        match read_message(peer).unwrap() {
            CapabilityNodeMessage::TerminalCwdValidationRequest(request) => write_message(
                peer,
                &CapabilityNodeMessage::TerminalCwdValidationResult(TerminalCwdValidationResult {
                    request,
                    outcome: TerminalCwdValidationOutcome::DirectoryMissing,
                }),
            )
            .unwrap(),
            CapabilityNodeMessage::AuthorizedTerminalLaunch(launch) => break launch,
            _ => panic!("the node validates folders, then launches the Tab's terminal"),
        }
    };
    assert_eq!(launch.cwd(), None);
    answer_launch(peer, &launch, 5);
    let WorkbenchCommandOutcome::TabCreated { tab_id, .. } =
        creation.join().unwrap().unwrap().outcome
    else {
        panic!("the Tab starts on the node")
    };
    let snapshot = read_snapshot(&service);
    let close = WorkbenchCommand {
        protocol_version: ProtocolVersion,
        request_id: id(20),
        session_id: snapshot.session_id,
        expected_revision: snapshot.revision,
        action: WorkbenchAction::TabClose {
            terminal_context_id,
            tab_id,
            leave_confirmed: false,
        },
    };
    (service, close)
}

#[test]
fn a_tab_that_names_another_machine_starts_there_and_records_it() {
    let registry = Arc::new(Mutex::new(WorkerRegistry::new()));
    let local = local_wire(&registry);
    let mut node = node_wire(&registry, true);
    let (service, close) = service_with_a_tab_elsewhere(&registry, &mut node.peer);
    let WorkbenchAction::TabClose { tab_id, .. } = close.action else {
        panic!("the Tab's Close")
    };
    let machine = orchbee_workbench_protocol::WorkbenchPlacement::Machine(machine_id());
    let snapshot = read_snapshot(&service);
    let tab = snapshot.terminal_contexts[0]
        .tabs
        .iter()
        .find(|tab| tab.tab_id == tab_id)
        .unwrap();
    assert_eq!(tab.machine, Some(machine.clone()));
    let orchbee_workbench_protocol::PanelNode::Panel(found_panel) = &tab.root else {
        panic!("the new Tab holds one Panel")
    };
    let Some(found_terminal) = found_panel.sole_terminal() else {
        panic!("the new Tab holds one Panel")
    };
    let primary_presentation = &found_terminal.primary_presentation;
    assert_eq!(primary_presentation.machine, Some(machine));

    node.end();
    local.end();
}

#[test]
fn a_workspace_on_a_remote_node_creates_and_closes_its_terminals_there() {
    let registry = Arc::new(Mutex::new(WorkerRegistry::new()));
    let local = local_wire(&registry);
    let mut node = node_wire(&registry, true);
    let service = node_service(Arc::clone(&registry));
    let close = create_tab(&service, &mut node.peer);

    service.start_close_maintenance().unwrap();
    assert!(matches!(
        service
            .execute_terminal_tab_close(close.clone(), None)
            .unwrap()
            .outcome,
        WorkbenchCommandOutcome::TabCloseAccepted { .. }
    ));
    let query = lifecycle(&mut node.peer);
    assert!(matches!(
        query.action,
        TerminalLifecycleAction::InventoryPage { .. }
    ));
    reply(&mut node.peer, query, settled_page());
    let dispose = lifecycle(&mut node.peer);
    assert_eq!(dispose.action, TerminalLifecycleAction::Dispose);
    reply(&mut node.peer, dispose, TerminalLifecycleOutcome::Disposed);
    // Once the Close ends, the node's Worker is told to forget its Disposed record.
    let retire = lifecycle(&mut node.peer);
    assert_eq!(retire.action, TerminalLifecycleAction::Retire);
    assert_eq!(
        retire.authorization.worker_generation.get(),
        node.generation.get()
    );
    reply(&mut node.peer, retire, TerminalLifecycleOutcome::Retired);
    assert!(closed(&service, &close));

    service.stop_close_maintenance();
    node.end();
    local.end();
}

#[test]
fn a_node_that_answers_late_holds_up_no_close_elsewhere() {
    let registry = Arc::new(Mutex::new(WorkerRegistry::new()));
    let mut local = local_wire(&registry);
    let mut node = node_wire(&registry, true);
    let (service, mut elsewhere) = service_with_a_tab_elsewhere(&registry, &mut node.peer);
    let here = add_terminal(&service, 1);
    elsewhere.expected_revision = here.expected_revision;
    service.start_close_maintenance().unwrap();
    let accept = |close: &WorkbenchCommand| {
        assert!(matches!(
            service
                .execute_terminal_tab_close(close.clone(), None)
                .unwrap()
                .outcome,
            WorkbenchCommandOutcome::TabCloseAccepted { .. }
        ));
    };
    let end = |peer: &mut UnixStream, query: TerminalLifecycleRequest, close: &WorkbenchCommand| {
        reply(peer, query, settled_page());
        let dispose = lifecycle(peer);
        assert_eq!(dispose.action, TerminalLifecycleAction::Dispose);
        reply(peer, dispose, TerminalLifecycleOutcome::Disposed);
        let retire = lifecycle(peer);
        assert_eq!(retire.action, TerminalLifecycleAction::Retire);
        assert!(closed(&service, close));
        reply(peer, retire, TerminalLifecycleOutcome::Retired);
    };

    // The node owes its answer while the Close on this computer runs to its end.
    accept(&elsewhere);
    let owed = lifecycle(&mut node.peer);
    accept(&here);
    let query = lifecycle(&mut local.peer);
    end(&mut local.peer, query, &here);
    assert!(!closed(&service, &elsewhere));
    end(&mut node.peer, owed, &elsewhere);

    service.stop_close_maintenance();
    node.end();
    local.end();
}

#[test]
fn a_close_while_no_worker_serves_the_node_publishes_and_its_next_worker_ends_the_terminal_first() {
    let registry = Arc::new(Mutex::new(WorkerRegistry::new()));
    let local = local_wire(&registry);
    let mut first = node_wire(&registry, true);
    let service = node_service(Arc::clone(&registry));
    let close = create_tab(&service, &mut first.peer);
    let lost = node_placement(first.generation);
    // The node's Worker ends, as a lost link ends it, and its terminal keeps running there.
    first.end();

    // The confirmed Close publishes at once, and the terminal's binding stays, so the node's next
    // Worker adopts the terminal and ends it first.
    let binding = close_unreachable(&service, &close, lost);
    let next = ends_the_stop_before_serving(&service, &registry, lost, binding.terminal_id);

    service.stop_close_maintenance();
    next.end();
    local.end();
}

#[test]
fn a_stop_recorded_while_no_worker_serves_the_node_outlives_a_server_that_ends_meanwhile() {
    let registry = Arc::new(Mutex::new(WorkerRegistry::new()));
    let local = local_wire(&registry);
    let mut first = node_wire(&registry, true);
    let service = node_service(Arc::clone(&registry));
    let close = create_tab(&service, &mut first.peer);
    let lost = node_placement(first.generation);
    first.end();
    let binding = close_unreachable(&service, &close, lost);

    // The Server ends without the Session's stop. The next Server enters the stop under a Worker
    // generation no Worker serves, and the node's next Worker adopts the terminal from it and ends
    // it first.
    let saved = kept(&service, None);
    service.stop_close_maintenance();
    local.end();
    let next = Restarted::from(saved);
    assert_eq!(next.held.worker_id, lost.worker_id);
    assert_eq!(
        next.service.adoption_bindings(next.held).unwrap(),
        [binding]
    );
    let worker = ends_the_stop_before_serving(
        &next.service,
        &next.registry,
        next.held,
        binding.terminal_id,
    );

    worker.end();
    next.local.end();
}

#[test]
fn a_stop_on_a_machine_nothing_else_names_outlives_a_server_that_ends_meanwhile() {
    let registry = Arc::new(Mutex::new(WorkerRegistry::new()));
    let local = local_wire(&registry);
    let mut node = node_wire(&registry, true);
    let (service, close) = service_with_a_tab_elsewhere(&registry, &mut node.peer);
    let lost = node_placement(node.generation);
    node.end();
    let binding = close_unreachable(&service, &close, lost);

    let saved = kept(&service, None);
    service.stop_close_maintenance();
    local.end();
    let next = Restarted::from(saved);
    assert_eq!(
        next.service.adoption_bindings(next.held).unwrap(),
        [binding]
    );
    next.local.end();
}

#[test]
fn a_stop_left_when_the_node_serves_again_is_carried_out_then_and_the_node_told_none_waits() {
    let registry = Arc::new(Mutex::new(WorkerRegistry::new()));
    let local = local_wire(&registry);
    let mut first = node_wire(&registry, true);
    let service = node_service(Arc::clone(&registry));
    let nodes = ServingNode::new(&registry);
    service.configure_remote_nodes(Arc::clone(&nodes) as Arc<_>);
    let close = create_tab(&service, &mut first.peer);
    let lost = node_placement(first.generation);
    first.end();
    let binding = close_unreachable(&service, &close, lost);

    // The node's next Worker serves with the stop still waiting, as it does when the stops before
    // it took too long.
    let mut next = node_wire(&registry, false);
    let serving = node_placement(next.generation);
    assert!(matches!(
        service.serve_replacement(lost, next.generation, &[binding.terminal_id], &[]),
        Ok(Some(crate::terminal_coordinator::AdoptionImport {
            imported: 1,
            missing: 0
        }))
    ));
    ends_the_stop(&mut next, binding.terminal_id);
    let deadline = Instant::now() + Duration::from_secs(5);
    while *nodes.stopped.lock().unwrap() != [serving] {
        assert!(Instant::now() < deadline, "the node was not told");
        thread::sleep(Duration::from_millis(10));
    }
    assert!(service.adoption_bindings(serving).unwrap().is_empty());

    service.stop_close_maintenance();
    next.end();
    local.end();
}

#[test]
fn a_session_stop_while_no_worker_serves_the_node_ends_its_terminal_at_the_next_start_and_starts_its_tab_there_again()
 {
    let registry = Arc::new(Mutex::new(WorkerRegistry::new()));
    let local = local_wire(&registry);
    let mut first = node_wire(&registry, true);
    let service = node_service(Arc::clone(&registry));
    let shell = "C:\\Windows\\System32\\cmd.exe";
    let _close = create_tab_running(&service, &mut first.peer, Some((shell, &[])));
    let lost = node_placement(first.generation);
    first.end();
    let running = service.adoption_bindings(lost).unwrap();
    let [binding] = running.as_slice() else {
        panic!("the terminal keeps running on the node: {running:?}")
    };

    // The Session stops while no Worker of the node serves, so the terminal keeps running there.
    // The next start enters it as a stop, and the node's next Worker ends it before serving.
    let saved = kept(&service, Some(&[]));
    local.end();
    let next = Restarted::from(saved);
    assert_eq!(
        next.service.adoption_bindings(next.held).unwrap(),
        [*binding]
    );
    // Its Tab stays, showing no terminal; while the stop waits, that terminal may still run there,
    // so nothing starts in its place.
    assert!(!next.service.reopens_on(&machine_id(), next.held.worker_id));
    let mut worker = ends_the_stop_before_serving(
        &next.service,
        &next.registry,
        next.held,
        binding.terminal_id,
    );
    assert!(next.service.reopens_on(&machine_id(), next.held.worker_id));
    // Once the node's Worker serves, the Tab's terminal starts there again, with the shell it was
    // created with, in the Workspace's folder on the machine, where it was created.
    let (_, launch) = reopened(
        &next.service,
        &next.registry,
        &mut worker,
        &[TerminalCwdValidationOutcome::DirectoryAvailable],
    );
    assert_eq!(
        launch
            .launch()
            .map(|program| (program.executable(), program.arguments().len())),
        Some((shell, 0))
    );
    let snapshot = read_snapshot(&next.service);
    assert_eq!(
        launch.cwd().map(|cwd| cwd.as_str()),
        Some(snapshot.navigation.directories[0].path.as_str())
    );
    assert_eq!(
        launch.authorization().worker_generation().get(),
        worker.generation.get()
    );
    assert!(!next.service.reopens_on(&machine_id(), next.held.worker_id));

    worker.end();
    next.local.end();
}

/// Has the Session start its one terminal on `MACHINE` again through the node's Worker on `wire`,
/// which answers one of `outcomes` for each folder it is asked about: those folders and the launch.
fn reopened(
    service: &Arc<LocalTerminalService>,
    registry: &Arc<Mutex<WorkerRegistry>>,
    wire: &mut Wire,
    outcomes: &[TerminalCwdValidationOutcome],
) -> (
    Vec<String>,
    orchbee_capability_node_protocol::AuthorizedTerminalLaunch,
) {
    let machine = orchbee_machine_protocol::MachineId::new(MACHINE).unwrap();
    let handle = registry.lock().unwrap().node_handle(&machine).unwrap();
    let reopening = {
        let service = Arc::clone(service);
        thread::spawn(move || service.reopen_node_terminals(&machine_id(), &handle))
    };
    let asked = (outcomes.iter())
        .map(|&outcome| answer_folder(wire, outcome))
        .collect();
    let launch = start_launch(&mut wire.peer, 6);
    assert_eq!(reopening.join().unwrap(), 1);
    (asked, launch)
}

/// Answers `outcome` for the next folder the node's Worker on `wire` is asked about; that folder.
fn answer_folder(wire: &mut Wire, outcome: TerminalCwdValidationOutcome) -> String {
    let CapabilityNodeMessage::TerminalCwdValidationRequest(request) =
        read_message(&mut wire.peer).unwrap()
    else {
        panic!("only the machine can say whether it still has the folder")
    };
    let folder = request.cwd.as_str().to_owned();
    let answer = TerminalCwdValidationResult { request, outcome };
    write_message(
        &mut wire.peer,
        &CapabilityNodeMessage::TerminalCwdValidationResult(answer),
    )
    .unwrap();
    folder
}

/// Commits a sample of the Session's one terminal that finds it in `folder`.
fn found_in(service: &LocalTerminalService, folder: &str) {
    let mut coordinator = service.coordinator.lock().unwrap();
    let target = coordinator.process_observation_targets().unwrap().remove(0);
    let now = Instant::now();
    assert!(
        coordinator.observe_host_screen_with_directory(
            target.target,
            &orchbee_terminal_protocol::TerminalProcessInfo {
                attachment_id: orchbee_terminal_protocol::AttachmentId::from_bytes([1; 16])
                    .unwrap(),
                terminal_id: orchbee_terminal_protocol::TerminalId::from_bytes(
                    target.target.identity.terminal_id().as_bytes(),
                )
                .unwrap(),
                launch_kind: None,
                resume_evidence: Default::default(),
                root_pid: 1,
                processes: Vec::new(),
            },
            Default::default(),
            Some(orchbee_workbench_protocol::WorkbenchDirectoryPath::parse(folder).unwrap()),
            now,
            now,
        )
    );
}

#[test]
fn a_terminal_on_a_node_starts_again_in_the_folder_it_was_last_in_while_the_machine_has_it() {
    use TerminalCwdValidationOutcome::{DirectoryAvailable, DirectoryMissing, WorkerUnavailable};
    const FOLDER: &str = "/home/remote/code/pages";
    let registry = Arc::new(Mutex::new(WorkerRegistry::new()));
    let local = local_wire(&registry);
    let mut first = node_wire(&registry, true);
    let service = node_service(Arc::clone(&registry));
    let _close = create_tab(&service, &mut first.peer);
    found_in(&service, FOLDER);
    let lost = node_placement(first.generation);
    first.end();
    let terminal = service.adoption_bindings(lost).unwrap()[0].terminal_id;
    let workspace = read_snapshot(&service).navigation.directories[0]
        .path
        .clone();

    for (outcomes, starts_in) in [
        (&[DirectoryAvailable][..], Some(FOLDER)),
        // The machine's home.
        (&[DirectoryMissing], None),
        // No answer to go by, so the terminal starts where nothing knows its own folder, but in no
        // folder the machine cannot tell about either: a Host waits there for the disk, and no
        // terminal of the machine starts.
        (
            &[WorkerUnavailable, DirectoryAvailable],
            Some(workspace.as_str()),
        ),
        (&[WorkerUnavailable, WorkerUnavailable], None),
    ] {
        // The Session stops while no Worker serves the node, and once more before one does.
        let once = Restarted::from(kept(&service, Some(&[])));
        let twice = Restarted::from(kept(&once.service, Some(&[])));
        once.local.end();
        let mut worker =
            ends_the_stop_before_serving(&twice.service, &twice.registry, twice.held, terminal);
        let (asked, launch) = reopened(&twice.service, &twice.registry, &mut worker, outcomes);
        assert_eq!(asked, [FOLDER, workspace.as_str()][..outcomes.len()]);
        assert_eq!(launch.cwd().map(|cwd| cwd.as_str()), starts_in);
        worker.end();
        twice.local.end();
    }

    local.end();
}

#[test]
fn a_terminal_its_machine_lost_starts_there_again_in_the_folder_it_was_last_in() {
    let registry = Arc::new(Mutex::new(WorkerRegistry::new()));
    let local = local_wire(&registry);
    let mut first = node_wire(&registry, true);
    let service = node_service(Arc::clone(&registry));
    let _close = create_tab(&service, &mut first.peer);
    found_in(&service, "/home/remote/code/pages");
    let mut next = started_again(&service, &registry, first);
    let (asked, _launch) = reopened(
        &service,
        &registry,
        &mut next,
        &[TerminalCwdValidationOutcome::DirectoryAvailable],
    );
    assert_eq!(asked, ["/home/remote/code/pages"]);

    next.end();
    local.end();
}

/// The machine of `wire` started again, so nothing of its node runs there any more; its next
/// Worker's wire.
fn started_again(
    service: &LocalTerminalService,
    registry: &Arc<Mutex<WorkerRegistry>>,
    wire: Wire,
) -> Wire {
    let lost = node_placement(wire.generation);
    wire.end();
    let terminal = service.adoption_bindings(lost).unwrap()[0].terminal_id;
    service.lose_unadopted(lost, &[terminal]).unwrap();
    node_wire(registry, true)
}

/// The folder a save names for the Session's one terminal, which its next start asks for, on either
/// side of a Session restart.
fn saved_folder(service: &LocalTerminalService) -> String {
    let (checkpoint, _) = kept(service, None);
    let checkpoint: serde_json::Value = serde_json::from_slice(&checkpoint).unwrap();
    checkpoint["terminalDirectories"][0]["path"]
        .as_str()
        .unwrap()
        .to_owned()
}

/// Production: a machine that had just started again could not look at a folder on a network disk
/// yet, and the first sample of the terminal it started elsewhere took that folder's place.
#[test]
fn a_folder_its_machine_could_not_tell_about_is_asked_for_again_until_the_terminal_is_taken_away() {
    const FOLDER: &str = "/net/shop/pages";
    const CANNOT_TELL: TerminalCwdValidationOutcome =
        TerminalCwdValidationOutcome::WorkerUnavailable;
    let registry = Arc::new(Mutex::new(WorkerRegistry::new()));
    let local = local_wire(&registry);
    let mut wire = node_wire(&registry, true);
    let service = node_service(Arc::clone(&registry));
    let _close = create_tab(&service, &mut wire.peer);
    found_in(&service, FOLDER);

    for (seen_in, asked_next) in [
        (["/home/remote", "/home/remote"], FOLDER),
        (["/home/remote", "/home/remote/new"], "/home/remote/new"),
    ] {
        wire = started_again(&service, &registry, wire);
        let (asked, _launch) = reopened(&service, &registry, &mut wire, &[CANNOT_TELL; 2]);
        assert_eq!(asked[0], FOLDER);
        for folder in seen_in {
            found_in(&service, folder);
        }
        assert_eq!(saved_folder(&service), asked_next);
    }

    // Where the Workspace's own folder is on that disk too, one look tells for both, whichever of
    // them the terminal was in, and the terminal's is kept in the same way.
    let workspace = read_snapshot(&service).navigation.directories[0]
        .path
        .clone();
    for folder in [workspace.as_str(), &format!("{}/pages", workspace.as_str())] {
        found_in(&service, folder);
        wire = started_again(&service, &registry, wire);
        let (asked, launch) = reopened(&service, &registry, &mut wire, &[CANNOT_TELL]);
        assert_eq!(asked, [workspace.as_str()]);
        assert_eq!(launch.cwd(), None);
        found_in(&service, "/home/remote");
        assert_eq!(saved_folder(&service), folder);
    }

    // A disk that stops answering once the Workspace's folder was found there: that answer no longer
    // counts where the terminal would start.
    let within = format!("{}/pages", workspace.as_str());
    for (then, starts_in) in [
        (CANNOT_TELL, None),
        (
            TerminalCwdValidationOutcome::DirectoryAvailable,
            Some(workspace.as_str()),
        ),
    ] {
        found_in(&service, &within);
        wire = started_again(&service, &registry, wire);
        let outcomes = [
            TerminalCwdValidationOutcome::DirectoryAvailable,
            CANNOT_TELL,
            then,
        ];
        let (asked, launch) = reopened(&service, &registry, &mut wire, &outcomes);
        assert_eq!(asked, [workspace.as_str(), &within, workspace.as_str()]);
        assert_eq!(launch.cwd().map(|cwd| cwd.as_str()), starts_in);
    }

    wire.end();
    local.end();
}

/// A command never runs again, and no default shell stands in for it: its Tab says that it ended,
/// and a shell starts, on that machine, only once the person reopens it: in the machine's home when
/// the folder is gone, and not at all while the machine cannot tell.
#[test]
fn a_command_a_node_ran_is_held_ended_after_a_restart_and_reopens_as_a_shell_there() {
    use orchbee_workbench_protocol::{
        PanelNode, Presentation, PresentationHold, PresentationTerminalEnd, Snapshot,
        WorkbenchRestoreDirectory,
    };
    fn shown(snapshot: &Snapshot) -> (WorkbenchAction, &Presentation) {
        let context = &snapshot.terminal_contexts[0];
        let tab = &context.tabs[0];
        let PanelNode::Panel(panel) = &tab.root else {
            panic!("the Tab holds one Panel")
        };
        let presentation = &panel.sole_terminal().unwrap().primary_presentation;
        let reopen = WorkbenchAction::PanelRestoreTerminal {
            terminal_context_id: context.terminal_context_id.clone(),
            tab_id: tab.tab_id.clone(),
            panel_id: panel.panel_id.clone(),
            presentation_id: presentation.presentation_id.clone(),
            directory: WorkbenchRestoreDirectory::Saved,
        };
        (reopen, presentation)
    }

    let registry = Arc::new(Mutex::new(WorkerRegistry::new()));
    let local = local_wire(&registry);
    let mut first = node_wire(&registry, true);
    let service = node_service(Arc::clone(&registry));
    let command = Some(("/bin/sh", &["-c", "make deploy"][..]));
    let _close = create_tab_running(&service, &mut first.peer, command);
    let lost = node_placement(first.generation);
    first.end();
    let terminal = service.adoption_bindings(lost).unwrap()[0].terminal_id;
    let saved = kept(&service, Some(&[]));
    local.end();
    for (outcome, in_folder) in [
        (TerminalCwdValidationOutcome::DirectoryAvailable, true),
        (TerminalCwdValidationOutcome::DirectoryMissing, false),
    ] {
        let next = Restarted::from(saved.clone());
        let mut worker =
            ends_the_stop_before_serving(&next.service, &next.registry, next.held, terminal);

        assert!(!next.service.reopens_on(&machine_id(), next.held.worker_id));
        let snapshot = read_snapshot(&next.service);
        let folder = &snapshot.navigation.directories[0].path;
        let (reopen, held) = shown(&snapshot);
        assert_eq!(held.binding, None);
        assert_eq!(
            held.launch_failure.as_ref().unwrap().hold(),
            Some(PresentationHold::EndedBeforeRestart {
                end: PresentationTerminalEnd::Unknown,
                directory: Some(folder),
            })
        );

        next.service
            .configure_remote_nodes(ServingNode::new(&next.registry));
        // The person reopens it, and the machine answers `outcome` of the folder.
        let mut reopening = |request: u128, outcome| {
            let service = Arc::clone(&next.service);
            let command = WorkbenchCommand {
                protocol_version: ProtocolVersion,
                request_id: id(request),
                session_id: snapshot.session_id.clone(),
                expected_revision: snapshot.revision,
                action: reopen.clone(),
            };
            let reopening = thread::spawn(move || service.execute_panel_restore(command));
            let CapabilityNodeMessage::TerminalCwdValidationRequest(request) =
                read_message(&mut worker.peer).unwrap()
            else {
                panic!("the machine checks the folder the shell starts in")
            };
            write_message(
                &mut worker.peer,
                &CapabilityNodeMessage::TerminalCwdValidationResult(TerminalCwdValidationResult {
                    request,
                    outcome,
                }),
            )
            .unwrap();
            reopening
        };
        let cannot_tell = reopening(40, TerminalCwdValidationOutcome::WorkerUnavailable);
        assert!(matches!(
            cannot_tell.join().unwrap().unwrap().outcome,
            WorkbenchCommandOutcome::Unavailable { .. }
        ));
        assert_eq!(read_snapshot(&next.service), snapshot);
        let told = reopening(41, outcome);
        let launch = start_launch(&mut worker.peer, 6);
        assert!(told.join().unwrap().is_ok());
        assert_eq!(launch.launch(), None);
        assert_eq!(
            launch.cwd().map(|cwd| cwd.as_str()),
            in_folder.then_some(folder.as_str())
        );
        let reopened = read_snapshot(&next.service);
        let (_, shell) = shown(&reopened);
        assert!(shell.binding.is_some() && shell.launch_failure.is_none());

        worker.end();
        next.local.end();
    }
}

#[test]
fn a_terminal_its_machine_stopped_never_starts_there_again_and_its_tab_closes_unasked() {
    let registry = Arc::new(Mutex::new(WorkerRegistry::new()));
    let local = local_wire(&registry);
    let mut first = node_wire(&registry, true);
    let service = node_service(Arc::clone(&registry));
    let close = create_tab(&service, &mut first.peer);
    let lost = node_placement(first.generation);
    first.end();

    // The machine's person reclaimed the node, which ended its terminals: the one its Worker
    // served is gone, and the Session records that the machine stopped it.
    let gone: Vec<_> = service
        .adoption_bindings(lost)
        .unwrap()
        .iter()
        .map(|binding| binding.terminal_id)
        .collect();
    service.lose_unadopted(lost, &gone).unwrap();
    let machine = orchbee_workbench_protocol::WorkbenchMachineId::parse(MACHINE).unwrap();
    let reclaimed = orchbee_workbench_protocol::TerminalRuntimeStopReason::Reclaimed;
    assert_eq!(
        service
            .stop_node_terminals(lost.worker_id, &machine, reclaimed)
            .unwrap(),
        1
    );
    let stops = service.coordinator.lock().unwrap().machine_stops();
    let [stop] = stops.as_slice() else {
        panic!("the stopped Presentation is named: {stops:?}")
    };
    assert_eq!((&stop.machine, stop.reason), (&machine, reclaimed));
    // Nothing starts there again, also once a Server starts from the checkpoint.
    assert!(!service.reopens_on(&machine, lost.worker_id));
    let (checkpoint, _) = kept(&service, None);
    let restored = orchbee_server::WorkbenchAuthority::from_checkpoint(
        &checkpoint,
        read_snapshot(&service).session_id,
        &orchbee_workbench_protocol::WorkerId::parse(&"09".repeat(16)).unwrap(),
    )
    .unwrap();
    assert!(restored.machine_stopped(&stop.presentation_id));
    assert!(restored.nodes_to_reopen().is_empty());

    // Its program ended, so a conditional Close admits the Tab unasked and publishes; the stop
    // goes with the Presentation.
    service.start_close_maintenance().unwrap();
    let WorkbenchAction::TabClose {
        terminal_context_id,
        tab_id,
        ..
    } = close.action.clone()
    else {
        panic!("a Tab close")
    };
    let unasked = WorkbenchCommand {
        request_id: id(30),
        action: WorkbenchAction::TabCloseIfIdle {
            terminal_context_id,
            tab_id,
            leave_confirmed: false,
        },
        ..close.clone()
    };
    assert!(matches!(
        service
            .execute_terminal_tab_close(unasked.clone(), None)
            .unwrap()
            .outcome,
        WorkbenchCommandOutcome::TabCloseAccepted { .. }
    ));
    let deadline = Instant::now() + Duration::from_secs(5);
    while !closed(&service, &close) {
        assert!(Instant::now() < deadline, "the Close did not publish");
        thread::sleep(Duration::from_millis(10));
    }
    assert!(
        service
            .coordinator
            .lock()
            .unwrap()
            .machine_stops()
            .is_empty()
    );

    service.stop_close_maintenance();
    local.end();
}

#[test]
fn a_viewer_whose_node_went_away_before_it_answered_holds_back_no_observation() {
    let registry = Arc::new(Mutex::new(WorkerRegistry::new()));
    let local = local_wire(&registry);
    let mut node = node_wire(&registry, true);
    let service = node_service(Arc::clone(&registry));
    let _close = create_tab(&service, &mut node.peer);
    let target = service
        .coordinator
        .lock()
        .unwrap()
        .process_observation_targets()
        .unwrap()
        .remove(0);

    // A sample attaches a temporary viewer through the node's Worker, whose channel ends before it
    // answers, so that Worker can never confirm the viewer's end.
    let sampler = {
        let service = Arc::clone(&service);
        thread::spawn(move || {
            let stop = std::sync::atomic::AtomicBool::new(false);
            service.sample_close_facts(&target, &stop, None, &mut |_| {})
        })
    };
    let CapabilityNodeMessage::TerminalViewerRequest(_) = read_message(&mut node.peer).unwrap()
    else {
        panic!("the sample attaches its viewer through the node's Worker")
    };
    node.end();
    // The viewer ended with that Worker, so nothing waits for the node to return.
    let pending = sampler.join().unwrap();
    assert!(pending.is_none_or(|mut cleanup| cleanup.settle(&service, Instant::now())));

    local.end();
}

/// The next request for a viewer the Worker on `peer` gets.
fn viewer_request(peer: &mut UnixStream) -> TerminalViewerRequest {
    let CapabilityNodeMessage::TerminalViewerRequest(request) = read_message(peer).unwrap() else {
        panic!("only viewers are asked for")
    };
    request
}

fn answer_viewer(
    peer: &mut UnixStream,
    request: TerminalViewerRequest,
    outcome: TerminalViewerOutcome,
) {
    let result = TerminalViewerResult {
        request_id: request.request_id,
        attachment_id: request.attachment_id,
        outcome,
    };
    write_message(peer, &CapabilityNodeMessage::TerminalViewerResult(result)).unwrap();
}

#[test]
fn a_node_that_has_not_answered_a_sample_holds_up_no_other_machines_observation() {
    let registry = Arc::new(Mutex::new(WorkerRegistry::new()));
    let mut local = local_wire(&registry);
    let mut node = node_wire(&registry, true);
    let (service, _close) = service_with_a_tab_elsewhere(&registry, &mut node.peer);
    let _close = create_tab_as(&service, &mut local.peer, 11, 6, None);
    let mut schedule = Default::default();
    // Every terminal is due in each turn. The turn ends only once this computer's was read, whose
    // Worker refuses the viewer here.
    let mut turn = || {
        thread::scope(|scope| {
            let turn = scope.spawn(|| service.process_observer_turn_for_test(&mut schedule));
            let attach = viewer_request(&mut local.peer);
            assert!(matches!(attach.action, TerminalViewerAction::Attach { .. }));
            let refused = TerminalViewerOutcome::Rejected(ViewerRejection::HostRejected);
            answer_viewer(&mut local.peer, attach, refused);
            turn.join().unwrap();
        });
    };

    turn();
    let sample = viewer_request(&mut node.peer);
    let TerminalViewerAction::Sample { target, .. } = sample.action else {
        panic!("a node's Worker takes a whole sample")
    };
    turn();

    let step = |id: u8, action, outcome| ViewerSampleStep {
        request_id: orchbee_capability_node_protocol::OperationId::from_bytes([id; 16]).unwrap(),
        action,
        outcome,
    };
    let attach = TerminalViewerAction::Attach {
        host_epoch: target.host_epoch(),
        terminal_id: target.terminal_id(),
        delivery: orchbee_capability_node_protocol::ViewerDelivery::Hinted,
    };
    let steps = vec![
        step(1, attach, TerminalViewerOutcome::Attached),
        step(
            2,
            TerminalViewerAction::Detach,
            TerminalViewerOutcome::Detached,
        ),
    ];
    answer_viewer(
        &mut node.peer,
        sample,
        TerminalViewerOutcome::Sampled(steps),
    );
    let next = thread::spawn(move || {
        let next = viewer_request(&mut node.peer);
        (next, node)
    });
    while !next.is_finished() {
        turn();
    }
    let (next, node) = next.join().unwrap();
    assert!(matches!(next.action, TerminalViewerAction::Sample { .. }));
    assert_ne!(next.request_id, sample.request_id);

    service.stop_close_maintenance();
    local.end();
    node.end();
}

#[test]
fn a_node_that_has_not_answered_a_title_read_holds_up_no_other_machines_titles() {
    let registry = Arc::new(Mutex::new(WorkerRegistry::new()));
    let mut local = local_wire(&registry);
    let mut node = node_wire(&registry, true);
    let service = node_service(Arc::clone(&registry));
    let title_read = |peer: &mut UnixStream| {
        let CapabilityNodeMessage::TerminalTitleChangesRequest(request) =
            read_message(peer).unwrap()
        else {
            panic!("only titles are read")
        };
        request
    };

    service.start_title_reads().unwrap();
    let _unanswered = title_read(&mut node.peer);
    let request = title_read(&mut local.peer);
    let nothing = TerminalTitleChangePage {
        rows: Vec::new(),
        next: request.after,
        complete: true,
    };
    let answer = TerminalTitleChangesResult {
        request,
        outcome: TerminalTitleChangesOutcome::Page(nothing),
    };
    let answer = CapabilityNodeMessage::TerminalTitleChangesResult(answer);
    write_message(&mut local.peer, &answer).unwrap();
    let through = NonZeroU64::new(request.after + 1).unwrap();
    let changed = CapabilityNodeMessage::TerminalTitlesChanged(TerminalTitlesChanged { through });
    write_message(&mut local.peer, &changed).unwrap();
    let next = title_read(&mut local.peer);
    assert_ne!(next.request_id, request.request_id);

    let stopped = service.stop_title_reads_before(Instant::now() + Duration::from_secs(5));
    stopped.unwrap();
    service.stop_close_maintenance();
    local.end();
    node.end();
}

#[test]
fn a_read_ends_on_time_and_a_node_that_no_longer_has_its_viewer_owes_nothing() {
    let registry = Arc::new(Mutex::new(WorkerRegistry::new()));
    let local = local_wire(&registry);
    let mut node = node_wire(&registry, true);
    let service = node_service(Arc::clone(&registry));
    let _close = create_tab(&service, &mut node.peer);
    let target = service
        .coordinator
        .lock()
        .unwrap()
        .process_observation_targets()
        .unwrap()
        .remove(0);

    // The node does not answer the Attach while the read lasts, so its viewer may be there.
    let stop = std::sync::atomic::AtomicBool::new(false);
    let started = Instant::now();
    let until = started + Duration::from_millis(100);
    let mut pending = service
        .sample_close_facts(&target, &stop, Some(until), &mut |_| {})
        .expect("the viewer's end is not proven");
    assert!(started.elapsed() < Duration::from_secs(10));

    // It answers later, and has no such viewer any more when it comes to the Detach.
    let attach = viewer_request(&mut node.peer);
    answer_viewer(&mut node.peer, attach, TerminalViewerOutcome::Attached);
    let detach = viewer_request(&mut node.peer);
    assert_eq!(detach.action, TerminalViewerAction::Detach);
    assert_eq!(detach.attachment_id, attach.attachment_id);
    let gone = TerminalViewerOutcome::Rejected(ViewerRejection::AttachmentUnavailable);
    answer_viewer(&mut node.peer, detach, gone);
    assert!(pending.settle(&service, Instant::now() + Duration::from_secs(5)));

    service.stop_close_maintenance();
    local.end();
    node.end();
}

/// What a node's Worker answers to `sample` where agy runs in the terminal: the steps it takes, in
/// its order, with the process of agy, a frame, that frame's rows, and the process again.
fn sampled_agent(sample: TerminalViewerRequest) -> TerminalViewerOutcome {
    use orchbee_terminal_protocol::{
        AttachmentId, CURRENT_PROTOCOL_VERSION, CorrelationId, Envelope, HostEpoch, MessageRole,
        PayloadEncoding, ProcessInfoControl, TerminalId, TerminalProcess, TerminalProcessConsole,
        TerminalProcessInfo, decode_terminal_text_frame, encode_process_info_control,
        encode_transport_envelope,
    };
    let TerminalViewerAction::Sample {
        target,
        rows: ViewerSampleRows::Text,
        seen: None,
    } = sample.action
    else {
        panic!("a node's Worker takes the whole read, with the text of the rows")
    };
    let operation = |id: u8| OperationId::from_bytes([id; 16]).unwrap();
    let record = |answers: Option<u8>, kind, role, payload_encoding, payload: &[u8]| {
        let correlation = answers.map(|id| CorrelationId::from_bytes([id; 16]).unwrap());
        let envelope = Envelope {
            correlation_id: correlation,
            host_epoch: Some(HostEpoch::from_bytes(target.host_epoch().as_bytes()).unwrap()),
            kind,
            optional_message: false,
            payload,
            payload_encoding,
            protocol: CURRENT_PROTOCOL_VERSION,
            role,
        };
        TerminalViewerOutcome::Record(encode_transport_envelope(&envelope).unwrap())
    };
    let process = |id| {
        let agy = TerminalProcess {
            pid: 4,
            parent_pid: None,
            creation_time: 134_116_992_000_000_000,
            console: TerminalProcessConsole::Attached,
            image: Some("/fixtures/agy".into()),
            command_line: Some("agy".into()),
            current_directory: None,
        };
        let info =
            encode_process_info_control(&ProcessInfoControl::ProcessInfo(TerminalProcessInfo {
                attachment_id: AttachmentId::from_bytes(sample.attachment_id.as_bytes()).unwrap(),
                terminal_id: TerminalId::from_bytes(target.terminal_id().as_bytes()).unwrap(),
                root_pid: 4,
                processes: vec![agy],
                launch_kind: None,
                resume_evidence: Default::default(),
            }))
            .unwrap();
        let encoding = PayloadEncoding::ControlJson;
        record(Some(id), info.kind, info.role, encoding, &info.payload)
    };
    // The first frame of a viewer is whole, and names the terminal's epoch and its own attachment.
    let whole = |bytes: &[u8], base: bool| {
        let mut payload = bytes.to_vec();
        payload[16..32].copy_from_slice(&target.host_epoch().as_bytes());
        payload[32..48].copy_from_slice(&sample.attachment_id.as_bytes());
        if base {
            payload[56..64].fill(u8::MAX);
        }
        payload
    };
    let mut frame = whole(
        include_bytes!("../../../../../../schemas/terminal/v1/fixtures/terminal-frame.bin"),
        true,
    );
    frame[6] = 1;
    let shown = decode_terminal_text_frame(&frame).unwrap();
    let mut rows = whole(
        include_bytes!("../../../../../../schemas/terminal/v1/fixtures/terminal-row-window.bin"),
        false,
    );
    rows[48..56].copy_from_slice(&shown.route.sequence.get().to_le_bytes());
    rows[80..88].copy_from_slice(&shown.scrollback_rows.to_le_bytes());
    let step = |id, action, outcome| ViewerSampleStep {
        request_id: operation(id),
        action,
        outcome,
    };
    let attach = TerminalViewerAction::Attach {
        host_epoch: target.host_epoch(),
        terminal_id: target.terminal_id(),
        delivery: ViewerDelivery::Hinted,
    };
    let read_rows = TerminalViewerAction::ReadRows {
        detail: ViewerRowDetail::Text,
        start_row: shown.scrollback_rows,
        row_count: shown.geometry.rows,
        revision: shown.route.revision,
        generation: shown.route.generation,
        request_sequence: shown.route.sequence,
        maximum_bytes: MAXIMUM_READ_ROWS_BYTES,
    };
    let (event, encoding) = (MessageRole::Event, PayloadEncoding::TerminalFrame);
    let (response, window) = (MessageRole::Response, PayloadEncoding::RowWindow);
    TerminalViewerOutcome::Sampled(vec![
        step(1, attach, TerminalViewerOutcome::Attached),
        step(2, TerminalViewerAction::ReadProcessInfo, process(2)),
        step(
            3,
            TerminalViewerAction::ReadLifecycle { target },
            TerminalViewerOutcome::LifecycleObserved {
                target,
                revision: shown.route.revision,
                settled: false,
            },
        ),
        step(
            4,
            TerminalViewerAction::Poll,
            record(None, 41, event, encoding, &frame),
        ),
        step(5, read_rows, record(Some(5), 46, response, window, &rows)),
        step(6, TerminalViewerAction::ReadProcessInfo, process(6)),
        step(
            7,
            TerminalViewerAction::Detach,
            TerminalViewerOutcome::Detached,
        ),
    ])
}

/// Every key of an act rests on reads like these, so a round trip for each step, or a turn of the
/// sampler, would leave nothing of a machine that is far away.
#[test]
fn what_decides_a_key_at_a_node_takes_one_request_and_no_turn_of_the_sampler() {
    let registry = Arc::new(Mutex::new(WorkerRegistry::new()));
    let local = local_wire(&registry);
    let mut node = node_wire(&registry, true);
    let service = node_service(Arc::clone(&registry));
    let _close = create_tab(&service, &mut node.peer);
    let target = service
        .coordinator
        .lock()
        .unwrap()
        .process_observation_targets()
        .unwrap()
        .remove(0);

    let (screen, facts) = thread::scope(|scope| {
        let reads = scope.spawn(|| {
            let screen = service.request_interface_screen(&target, None);
            (screen, service.request_resume_facts(target.clone()))
        });
        for _ in 0..2 {
            let sample = viewer_request(&mut node.peer);
            answer_viewer(&mut node.peer, sample, sampled_agent(sample));
        }
        reads.join().unwrap()
    });
    let (capture, run) = screen.expect("a screen").expect("an Agent");
    assert_eq!((run.pid(), capture.rows.len()), (4, 2));
    let facts = facts.expect("the shell's evidence");
    assert!(facts.report.is_some() && facts.sample.is_some());

    service.stop_close_maintenance();
    local.end();
    node.end();
}

/// What the Session keeps once its Server ends: the checkpoint, and the binding record, read back
/// from the bytes it is stored as. With `stop`, the record is the one a Session stop leaves once
/// the nodes `stop` names ended their terminals.
fn kept(
    service: &LocalTerminalService,
    stop: Option<&[orchbee_capability_node_protocol::WorkerId]>,
) -> (Vec<u8>, crate::binding_record::BindingRecord) {
    let local_worker = orchbee_workbench_protocol::WorkerId::parse(&"09".repeat(16)).unwrap();
    let (_, capture) = service.binding_capture(&local_worker).unwrap();
    let capture = match stop {
        Some(ended) => capture.after_session_stop(ended),
        None => capture,
    };
    let (record, _) = crate::binding_record::BindingRecord::assemble(
        [1; 16],
        capture,
        &[],
        false,
        serde_json::Map::new(),
    );
    let record =
        crate::binding_record::decode(&crate::binding_record::encode(&record).unwrap()).unwrap();
    let (_, checkpoint) = service
        .cached_checkpoint(&local_worker, JustEnded::StillThere)
        .unwrap();
    (checkpoint, record)
}

/// The next Server, restored from what its predecessor kept, with its own Worker registry and
/// local Worker.
struct Restarted {
    registry: Arc<Mutex<WorkerRegistry>>,
    local: Wire,
    service: Arc<LocalTerminalService>,
    /// The generation `MACHINE`'s node's terminals wait under, which no Worker serves.
    held: WorkerPlacement,
}

impl From<(Vec<u8>, crate::binding_record::BindingRecord)> for Restarted {
    fn from((checkpoint, record): (Vec<u8>, crate::binding_record::BindingRecord)) -> Self {
        let registry = Arc::new(Mutex::new(WorkerRegistry::new()));
        let local = local_wire(&registry);
        let (service, mut restore) = LocalTerminalService::from_checkpoint(
            Arc::clone(&registry),
            Some(orchbee_server::WorkbenchCheckpoint::parse(&checkpoint).unwrap()),
            &orchbee_local_runtime::UserSettingsLoad::default(),
            Some(&record),
        )
        .unwrap();
        let restored = restore.take_restored_nodes();
        let [(machine, held)] = restored.as_slice() else {
            panic!("the node is restored: {restored:?}")
        };
        assert_eq!(machine.as_str(), MACHINE);
        Self {
            held: *held,
            registry,
            local,
            service: Arc::new(service),
        }
    }
}

/// Closes the Tab `create_tab` created while no Worker of the node serves, once its first Worker
/// ended: the Close publishes at once, with no step sent, and the terminal's binding stays under
/// `lost`, holding its stop. Answers that binding.
fn close_unreachable(
    service: &Arc<LocalTerminalService>,
    close: &WorkbenchCommand,
    lost: WorkerPlacement,
) -> orchbee_capability_node_protocol::AdoptBinding {
    service.start_close_maintenance().unwrap();
    assert!(matches!(
        service
            .execute_terminal_tab_close(close.clone(), None)
            .unwrap()
            .outcome,
        WorkbenchCommandOutcome::TabCloseAccepted { .. }
    ));
    let deadline = Instant::now() + Duration::from_secs(5);
    while !closed(service, close) {
        assert!(Instant::now() < deadline, "the Close did not publish");
        thread::sleep(Duration::from_millis(10));
    }
    let adopted = service.adoption_bindings(lost).unwrap();
    let [binding] = adopted.as_slice() else {
        panic!("the closed terminal is adopted: {adopted:?}")
    };
    *binding
}

/// The node's next Worker, which adopts what `held` holds and ends `terminal`, whose stop is
/// recorded, before it serves: asked to end, observed ended, disposed and forgotten. Nothing of
/// that terminal moves into the Worker's generation once it serves.
fn ends_the_stop_before_serving(
    service: &Arc<LocalTerminalService>,
    registry: &Arc<Mutex<WorkerRegistry>>,
    held: WorkerPlacement,
    terminal: orchbee_capability_node_protocol::TerminalId,
) -> Wire {
    let mut next = node_wire(registry, false);
    let adopting = registry
        .lock()
        .unwrap()
        .adopting_handle_at(next.generation)
        .unwrap();
    let stopper = {
        let service = Arc::clone(service);
        thread::spawn(move || service.carry_out_recorded_stops(&adopting, held, &[]))
    };
    ends_the_stop(&mut next, terminal);
    assert!(stopper.join().unwrap(), "the recorded stop ended");
    assert!(matches!(
        service.serve_replacement(held, next.generation, &[terminal], &[]),
        Ok(Some(crate::terminal_coordinator::AdoptionImport {
            imported: 0,
            missing: 0
        }))
    ));
    assert!(
        service
            .adoption_bindings(node_placement(next.generation))
            .unwrap()
            .is_empty()
    );
    next
}

/// Answers the steps that end `terminal`, whose stop is recorded, as the node's Worker on `wire`:
/// asked to end, observed ended, disposed and forgotten.
fn ends_the_stop(wire: &mut Wire, terminal: orchbee_capability_node_protocol::TerminalId) {
    let running = TerminalLifecycleOutcome::InventoryPage(LifecycleInventoryPage {
        inventory_generation: NonZeroU64::MIN,
        next_cursor: None,
        returned_count: 1,
        target: Some(LifecycleTargetObservation {
            revision: 2,
            phase: LifecycleTerminalPhase::Running {
                terminate_requested: false,
            },
        }),
    });
    let steps = [
        (
            TerminalLifecycleAction::InventoryPage { cursor: None },
            running,
        ),
        (
            TerminalLifecycleAction::Terminate,
            TerminalLifecycleOutcome::TerminateAccepted,
        ),
        (
            TerminalLifecycleAction::InventoryPage { cursor: None },
            settled_page(),
        ),
        (
            TerminalLifecycleAction::Dispose,
            TerminalLifecycleOutcome::Disposed,
        ),
        (
            TerminalLifecycleAction::Retire,
            TerminalLifecycleOutcome::Retired,
        ),
    ];
    for (action, outcome) in steps {
        let step = lifecycle(&mut wire.peer);
        assert_eq!(step.action, action);
        assert_eq!(step.authorization.terminal_id, terminal);
        assert_eq!(
            step.authorization.worker_generation.get(),
            wire.generation.get()
        );
        reply(&mut wire.peer, step, outcome);
    }
}

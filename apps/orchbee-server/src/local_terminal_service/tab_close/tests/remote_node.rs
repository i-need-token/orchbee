//! A Workspace whose Directory is on a remote node's Worker runs its terminals there: creation,
//! each Close step and the Worker's retirement reach that node's carrier, never the local one. A
//! Close made while no Worker of the node serves publishes at once, and the node's next Worker
//! ends its terminal before it serves the Session.
use super::*;

/// The machine whose node serves the fixture Workspace.
const MACHINE: &str = "77777777777777777777777777777777";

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
    let snapshot = read_snapshot(service);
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
            label: WorkbenchLabel::parse("remote witness").unwrap(),
            geometry: WorkbenchTerminalGeometry::new(80, 24, 8, 16).unwrap(),
            launch: None,
            profile: None,
            options: Default::default(),
        },
    };
    let creator = Arc::clone(service);
    let creation = thread::spawn(move || creator.execute_terminal_tab_create(create));
    let CapabilityNodeMessage::AuthorizedTerminalLaunch(launch) = read_message(peer).unwrap()
    else {
        panic!("the node's Worker launches the Workspace's terminal")
    };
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
                        HostTerminalId::from_bytes([5; 16]).unwrap(),
                    ),
                    HostLaunchState::Started(geometry),
                )),
            )
            .unwrap(),
        ),
    )
    .unwrap();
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
        },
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
            .execute_terminal_tab_close(close.clone())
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
fn a_close_while_no_worker_serves_the_node_publishes_and_its_next_worker_ends_the_terminal_first() {
    let registry = Arc::new(Mutex::new(WorkerRegistry::new()));
    let local = local_wire(&registry);
    let mut first = node_wire(&registry, true);
    let service = node_service(Arc::clone(&registry));
    let close = create_tab(&service, &mut first.peer);
    let lost = node_placement(first.generation);
    // The node's Worker ends, as a lost link ends it, and its terminal keeps running there.
    first.end();

    // The confirmed Close publishes at once, with no step sent.
    service.start_close_maintenance().unwrap();
    assert!(matches!(
        service
            .execute_terminal_tab_close(close.clone())
            .unwrap()
            .outcome,
        WorkbenchCommandOutcome::TabCloseAccepted { .. }
    ));
    let deadline = Instant::now() + Duration::from_secs(5);
    while !closed(&service, &close) {
        assert!(Instant::now() < deadline, "the Close did not publish");
        thread::sleep(Duration::from_millis(10));
    }
    // The terminal's binding stays, so the node's next Worker adopts the terminal.
    let adopted = service.adoption_bindings(lost).unwrap();
    let [binding] = adopted.as_slice() else {
        panic!("the closed terminal is adopted: {adopted:?}")
    };

    // That Worker ends it before serving: asked to end, observed ended, disposed and forgotten.
    let mut next = node_wire(&registry, false);
    let adopting = registry
        .lock()
        .unwrap()
        .adopting_handle_at(next.generation)
        .unwrap();
    let stopper = {
        let service = Arc::clone(&service);
        thread::spawn(move || service.carry_out_recorded_stops(&adopting, lost, &[]))
    };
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
        let step = lifecycle(&mut next.peer);
        assert_eq!(step.action, action);
        assert_eq!(step.authorization.terminal_id, binding.terminal_id);
        assert_eq!(
            step.authorization.worker_generation.get(),
            next.generation.get()
        );
        reply(&mut next.peer, step, outcome);
    }
    assert!(stopper.join().unwrap(), "the recorded stop ended");
    // Nothing of the stopped terminal moves into the Worker's generation once it serves.
    assert!(matches!(
        service.serve_replacement(lost, next.generation, &[binding.terminal_id], &[]),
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

    service.stop_close_maintenance();
    next.end();
    local.end();
}

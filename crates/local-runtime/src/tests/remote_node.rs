use super::*;
use crate::{
    Borrower, HostSlot, KeeperSlot, NodeGeneration, NodeName,
    durable_sessions::Directory,
    process_registration::{
        Creator, KeptHost, KeptKeepers, ProcessIdentity, ProcessRole, SessionProcesses,
    },
};

/// A Host that a reclaim or a crash ended leaves its socket file, and a node has no Server to
/// remove it: the next generation does before its Worker starts, so the next Host start in that
/// slot does not meet it.
#[cfg(unix)]
#[test]
fn a_node_generation_removes_the_socket_an_ended_host_left() {
    let local = Fixture::new();
    let root = local.root();
    let name = NodeName::parse(&"a".repeat(32), &"b".repeat(32)).unwrap();
    let begin = |activation| {
        let deadline = Instant::now() + Duration::from_secs(10);
        NodeGeneration::begin(
            &root,
            &name,
            &Borrower::default(),
            false,
            activation,
            deadline,
        )
        .unwrap()
        .unwrap()
    };
    let first = begin([1; 16]);
    let host = Rendezvous::host_endpoint_path(first.rendezvous().runtime_directory());
    drop(std::os::unix::net::UnixListener::bind(&host).unwrap());
    assert!(host.exists());
    drop(first);
    drop(begin([2; 16]));
    assert!(!host.exists());
}

/// A node's Keeper whose Host ended holds that Host's programs. The next generation keeps both
/// registered, so its Worker recovers those programs from that Keeper rather than finding no Host,
/// and no Keeper left unregistered holds its endpoint against every new one.
#[test]
fn a_node_generation_keeps_a_running_keeper_and_the_ended_host_whose_programs_it_holds() {
    let local = Fixture::new();
    let root = local.root();
    let name = NodeName::parse(&"c".repeat(32), &"d".repeat(32)).unwrap();
    let begin = |activation| {
        let deadline = Instant::now() + Duration::from_secs(10);
        NodeGeneration::begin(
            &root,
            &name,
            &Borrower::default(),
            false,
            activation,
            deadline,
        )
        .unwrap()
        .unwrap()
    };
    let (mut ended, host) = stand_in();
    ended.kill().unwrap();
    ended.wait().unwrap();
    let (mut keeper_process, keeper) = stand_in();
    drop(begin([1; 16]));
    let directory = Directory::create_nodes(&root, name.installation()).unwrap();
    let mut record = directory.read(name.session()).unwrap().unwrap();
    // A Worker that is gone as well started both.
    let worker = ProcessIdentity::new(host.pid(), host.creation_time() + 1).unwrap();
    let server = record
        .processes
        .registration(ProcessRole::Server)
        .identity()
        .unwrap();
    let processes = &mut record.processes;
    processes
        .reserve(ProcessRole::Worker, Creator::Process(server))
        .unwrap();
    processes.identify(ProcessRole::Worker, worker).unwrap();
    processes
        .reserve(ProcessRole::Host(HostSlot::FIRST), Creator::Process(worker))
        .unwrap();
    processes
        .identify(ProcessRole::Host(HostSlot::FIRST), host)
        .unwrap();
    processes
        .reserve_keeper(KeeperSlot::First, Creator::Process(worker))
        .unwrap();
    processes
        .identify(ProcessRole::Keeper(KeeperSlot::First), keeper)
        .unwrap();
    directory.publish(name.session(), &record).unwrap();

    drop(begin([2; 16]));
    let next = directory.read(name.session()).unwrap().unwrap();
    keeper_process.kill().unwrap();
    keeper_process.wait().unwrap();
    assert_eq!(next.activation_id, Some([2; 16]));
    let mut expected = SessionProcesses::adopting(
        &[KeptHost {
            slot: HostSlot::FIRST,
            identity: host,
            epoch: None,
        }],
        KeptKeepers {
            slots: [Some(keeper), None],
            current: KeeperSlot::First,
        },
    );
    expected
        .reserve(ProcessRole::Server, Creator::Activator)
        .unwrap();
    expected
        .identify(
            ProcessRole::Server,
            crate::process_observation::current_identity().unwrap(),
        )
        .unwrap();
    assert_eq!(next.processes, expected);
}

/// A process that runs until it is ended, and its identity.
fn stand_in() -> (std::process::Child, ProcessIdentity) {
    #[cfg(windows)]
    let child = std::process::Command::new(
        Path::new(&std::env::var_os("SystemRoot").unwrap())
            .join("System32")
            .join("PING.EXE"),
    )
    .args(["-n", "120", "127.0.0.1"])
    .stdout(std::process::Stdio::null())
    .spawn()
    .unwrap();
    #[cfg(unix)]
    let child = std::process::Command::new("sleep")
        .arg("120")
        .spawn()
        .unwrap();
    #[cfg(windows)]
    let identity = crate::process_observation::identity(
        &winsafe::HPROCESS::OpenProcess(
            winsafe::co::PROCESS::QUERY_LIMITED_INFORMATION,
            false,
            child.id(),
        )
        .unwrap(),
    )
    .unwrap();
    #[cfg(unix)]
    let identity = crate::process_observation::identity(child.id()).unwrap();
    (child, identity)
}

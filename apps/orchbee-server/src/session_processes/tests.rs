//! What is a service, and what a stop may end: never a shell that goes on, an Agent, a sibling
//! command, or a process that was given an identifier another one had.

use super::program::Program;
use super::{HostTable, MachineTable, SessionTerminal, StopRefusal};
use orchbee_capability_node_protocol::HostEpoch;
use orchbee_terminal_protocol::{
    ProcessFacts, ProcessIdentity, ProcessPage, ProcessProgram, ProcessRow, ProcessRowOwner,
    ProcessSampleFacts, TerminalId,
};
use orchbee_workbench_protocol::{
    PortHolderKind, ServiceStarter, TerminalPresentationId, WorkbenchPlacement,
};
use std::collections::BTreeMap;

const SHELL: u32 = 10;

fn terminal() -> TerminalId {
    TerminalId::from_bytes([7; 16]).expect("a terminal identity")
}

fn identity(pid: u32, created: u64) -> ProcessIdentity {
    ProcessIdentity {
        pid,
        creation_time: created,
    }
}

/// One terminal's processes, its interactive shell first: `(pid, parent, created, command line)`.
struct Terminal {
    agent: Option<ProcessIdentity>,
    processes: Vec<(u32, u32, u64, &'static str)>,
    listeners: Vec<(u32, u16, &'static str)>,
}

impl Terminal {
    fn new() -> Self {
        Self {
            agent: None,
            processes: vec![(SHELL, 1, 100, "pwsh.exe")],
            listeners: Vec::new(),
        }
    }

    fn runs(mut self, pid: u32, parent: u32, created: u64, command: &'static str) -> Self {
        self.processes.push((pid, parent, created, command));
        self
    }

    fn listens(mut self, pid: u32, port: u16) -> Self {
        self.listeners.push((pid, port, "127.0.0.1"));
        self
    }

    fn agent(mut self, pid: u32, created: u64) -> Self {
        self.agent = Some(identity(pid, created));
        self
    }

    fn read(&self) -> MachineTable {
        let mut rows = vec![ProcessRow::Terminal {
            terminal: terminal(),
            root_pid: SHELL,
        }];
        rows.extend(
            self.processes
                .iter()
                .map(|(pid, parent, created, command)| {
                    ProcessRow::Process(ProcessFacts {
                        owner: ProcessRowOwner::Terminal(0),
                        identity: identity(*pid, *created),
                        parent_pid: Some(*parent),
                        processor_microseconds: 0,
                        memory_bytes: 1,
                        program: Some(ProcessProgram {
                            image: command.split(' ').next().map(str::to_owned),
                            command: Some((*command).to_owned()),
                        }),
                    })
                }),
        );
        rows.extend(
            self.listeners
                .iter()
                .map(|(pid, port, address)| ProcessRow::Listener {
                    pid: Some(*pid),
                    port: *port,
                    address: address.parse().expect("an address"),
                }),
        );
        rows.push(ProcessRow::Other {
            pid: Some(900),
            port: 5432,
            address: "0.0.0.0".parse().expect("an address"),
            program: ProcessProgram {
                image: Some(r"C:\Program Files\PostgreSQL\bin\postgres.exe".to_owned()),
                command: None,
            },
        });
        let mut host = HostTable::default();
        host.take(
            ProcessPage {
                sample: Some(ProcessSampleFacts {
                    sequence: 1,
                    clock: 1,
                    time: 1,
                    others: true,
                }),
                rows,
                next: None,
            },
            true,
        );
        let epoch = HostEpoch::from_bytes([3; 16]).expect("a Host epoch");
        MachineTable::join(
            &BTreeMap::from([(epoch, host)]),
            vec![SessionTerminal {
                presentation: TerminalPresentationId::parse(&format!("{:032x}", 5)).unwrap(),
                inherited: [0; 16],
                host: epoch,
                terminal: terminal(),
                agent: self.agent,
            }],
        )
    }

    /// The ports it reads as services, and every other port with its kind.
    fn ports(&self) -> (Vec<u16>, Vec<(u16, PortHolderKind)>) {
        let report = self.report();
        (report.0.iter().map(|(port, _)| *port).collect(), report.1)
    }

    #[allow(clippy::type_complexity)]
    fn report(&self) -> (Vec<(u16, ServiceStarter)>, Vec<(u16, PortHolderKind)>) {
        let report = self.read().report(&WorkbenchPlacement::Local, |_| 0);
        (
            report
                .services
                .iter()
                .map(|service| (service.port.get(), service.starter))
                .collect(),
            report
                .holders
                .iter()
                .map(|holder| (holder.port.get(), holder.kind))
                .collect(),
        )
    }

    /// The PIDs a stop of the service `pid` serves on `port` ends, in order.
    fn stop(&self, pid: u32, created: u64, port: u16) -> Result<(Vec<u32>, bool), StopRefusal> {
        let plan = self.read().stop_service(identity(pid, created), port)?;
        Ok((
            plan.ends
                .iter()
                .flat_map(|end| end.processes.iter().map(|process| process.pid))
                .collect(),
            plan.ends_terminal,
        ))
    }
}

fn dev_server() -> Terminal {
    Terminal::new()
        .runs(20, SHELL, 200, r#"node.exe C:\x\npm-cli.js run dev"#)
        .runs(21, 20, 201, r#"cmd.exe /d /s /c "vite --port 5173""#)
        .runs(
            22,
            21,
            202,
            r#"node.exe C:\x\node_modules\vite\bin\vite.js"#,
        )
        .listens(22, 5173)
}

#[test]
fn a_stop_takes_the_command_that_served_and_leaves_the_shell_that_ran_it() {
    let (services, _) = dev_server().ports();
    assert_eq!(services, vec![5173]);
    let (ended, ends_terminal) = dev_server().stop(22, 202, 5173).expect("a plan");
    assert!(ended.contains(&22) && ended.contains(&20));
    assert!(!ended.contains(&SHELL));
    assert!(!ends_terminal);
}

#[test]
fn a_stop_leaves_the_agent_and_what_else_a_command_runs() {
    let table = Terminal::new()
        .runs(30, SHELL, 200, "claude.exe")
        .agent(30, 200)
        .runs(31, 30, 300, r#"node.exe C:\x\concurrently.js"#)
        .runs(32, 31, 301, "node.exe web.js")
        .runs(33, 31, 302, "node.exe api.js")
        .listens(32, 3000)
        .listens(33, 4000);
    let (ended, _) = table.stop(32, 301, 3000).expect("a plan");
    assert_eq!(ended, vec![32]);
    let (services, _) = table.report();
    assert!(
        services
            .iter()
            .all(|(_, starter)| *starter == ServiceStarter::Agent)
    );
}

#[test]
fn a_stop_leaves_a_parent_that_serves_a_port_of_its_own() {
    let table = Terminal::new()
        .runs(30, SHELL, 200, "python.exe gateway.py")
        .runs(31, 30, 201, "node.exe web.js")
        .listens(30, 6130)
        .listens(31, 6131)
        .listens(31, 51000);
    assert_eq!(
        table.ports().0,
        vec![6130, 6131],
        "the port the system chose is part of the command that serves"
    );
    assert_eq!(table.stop(31, 201, 6131), Ok((vec![31], false)));
    assert_eq!(table.stop(30, 200, 6130), Ok((vec![30, 31], false)));
    // A debugger's port alone does not keep the script that would start the server again.
    let script = Terminal::new()
        .runs(30, SHELL, 200, "node.exe --inspect dev.js")
        .runs(31, 30, 201, "node.exe web.js")
        .listens(30, 9229)
        .listens(31, 3000);
    assert_eq!(script.stop(31, 201, 3000), Ok((vec![30, 31], false)));
}

#[test]
fn a_reused_identifier_makes_no_parent_and_is_never_ended() {
    let table = dev_server().runs(23, 20, 150, "python.exe -m http.server");
    let (ended, _) = table.stop(22, 202, 5173).expect("a plan");
    assert!(!ended.contains(&23));
    assert_eq!(table.stop(22, 999, 5173), Err(StopRefusal::Gone));
    assert_eq!(
        table.read().end_process(identity(22, 999)).err(),
        Some(StopRefusal::Gone)
    );
}

#[test]
fn the_ports_of_agents_browsers_and_orchbee_are_no_services() {
    let table = Terminal::new()
        .runs(30, SHELL, 200, "claude.exe")
        .agent(30, 200)
        .listens(30, 51000)
        .runs(31, 30, 300, "chrome.exe --remote-debugging-port=9333")
        .listens(31, 9333)
        .runs(32, 30, 301, "orchbee-server.exe")
        .listens(32, 6000)
        .runs(33, SHELL, 302, "node.exe --inspect server.js")
        .listens(33, 9229)
        .listens(33, 3000);
    let (services, holders) = table.ports();
    assert_eq!(services, vec![3000]);
    for held in [
        (51000, PortHolderKind::Agent),
        (9333, PortHolderKind::Browser),
        (6000, PortHolderKind::Orchbee),
        (9229, PortHolderKind::Debugger),
        (5432, PortHolderKind::Outside),
    ] {
        assert!(holders.contains(&held), "{held:?} in {holders:?}");
    }
    assert_eq!(table.stop(30, 200, 51000), Err(StopRefusal::NotStoppable));
    assert_eq!(
        table.read().stop_service(identity(900, 0), 5432).err(),
        Some(StopRefusal::NotStoppable)
    );
}

#[test]
fn a_port_a_server_shares_with_its_workers_is_one_service() {
    let table = Terminal::new()
        .runs(40, SHELL, 200, "gunicorn app")
        .runs(41, 40, 201, "gunicorn app")
        .runs(42, 40, 202, "gunicorn app")
        .listens(40, 8000)
        .listens(41, 8000)
        .listens(42, 8000);
    let (services, _) = table.ports();
    assert_eq!(services, vec![8000]);
    let (ended, _) = table.stop(40, 200, 8000).expect("a plan");
    assert_eq!(ended.len(), 3);
}

#[test]
fn ending_the_first_program_says_it_ends_the_terminal() {
    let mut table = Terminal::new();
    table.processes[0].3 = "node.exe server.js";
    let table = table.listens(SHELL, 3000);
    let (ended, ends_terminal) = table.stop(SHELL, 100, 3000).expect("a plan");
    assert_eq!(ended, vec![SHELL]);
    assert!(ends_terminal);
}

#[test]
fn a_program_that_wrote_a_title_over_its_arguments_goes_by_it() {
    let read = |image: &str, command: &str| {
        let program = Program::read(&ProcessProgram {
            image: Some(image.to_owned()),
            command: Some(command.to_owned()),
        });
        (program.name, program.command)
    };
    let named = |name: &str, command: &str| (name.to_owned(), command.to_owned());
    assert_eq!(
        read("/opt/node/bin/node", "'npm run dev'"),
        named("npm", "npm run dev")
    );
    assert_eq!(read("/opt/node/bin/node", "gulp"), named("gulp", "gulp"));
    assert_eq!(
        read("/usr/sbin/nginx", "'nginx: worker process'"),
        named("nginx", "nginx worker process")
    );
    // What names the program itself is no title, also with spaces in its path.
    assert_eq!(read("/bin/zsh", "-zsh"), named("zsh", "zsh"));
    let chrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
    assert_eq!(
        read(chrome, &format!("'{chrome}'")),
        named("Google Chrome", "Google Chrome")
    );
}

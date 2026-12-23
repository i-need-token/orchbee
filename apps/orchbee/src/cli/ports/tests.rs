use super::{
    change::choose,
    listing::{
        Ended, Forward, Holder, MachineRow, PortHolders, Ports, Processes, Service, Stopped,
        Terminal, Viewer,
    },
    of_machine,
    places::{Agent, Machine, Place, Workspace},
    unanswered,
};
use crate::{
    cli::{Failure, FailureKind, failure_output},
    invocation::{OutputFormat, grammar::schemas},
    localization::Locale,
};
use orchbee_workbench_protocol::{
    ListedPortHolder, ListedProcess, ListedService, PortHolderKind, ProcessReference,
    ProcessesMachineState, ServiceStarter, TerminalPresentationId, TerminalRuntimeMachineState,
    WorkbenchPlacement,
};
use serde_json::{Value, json};
use std::{num::NonZeroU16, time::SystemTime};

/// Unix milliseconds, `minutes` ago.
fn since(minutes: u64) -> u64 {
    let now = SystemTime::now()
        .duration_since(SystemTime::UNIX_EPOCH)
        .unwrap();
    u64::try_from(now.as_millis()).unwrap() - minutes * 60_000
}

fn port(port: u16) -> NonZeroU16 {
    NonZeroU16::new(port).unwrap()
}

/// This computer, or the saved machine `label`.
fn machine(label: Option<&str>) -> Machine {
    let id = "0000000000000000000000000000000a";
    Machine {
        placement: label.map_or(WorkbenchPlacement::Local, |_| {
            WorkbenchPlacement::parse(id).unwrap()
        }),
        label: label.map(str::to_owned),
        here: label.is_none(),
    }
}

fn workspace(number: u8, label: &str, machine: &Machine) -> Workspace {
    Workspace {
        id: format!("{number:032x}"),
        handle: format!("workspace:0x{number:x}"),
        label: label.to_owned(),
        machine: machine.clone(),
        order: usize::from(number),
    }
}

fn place(number: u8, title: &str, agent: Agent, workspace: Option<&Workspace>) -> Place {
    Place {
        presentation: TerminalPresentationId::parse(&format!("{number:032x}")).unwrap(),
        terminal_id: Some(format!("{number:032x}")),
        handle: Some(format!("panel:0x{number:x}")),
        title: Some(title.to_owned()),
        name: Some(title.to_owned()),
        agent,
        caller: number == 1,
        workspace: workspace.cloned(),
    }
}

fn service(number: u16, program: &str, command: &str, place: &Place, machine: &Machine) -> Service {
    Service {
        listed: ListedService {
            machine: machine.placement.clone(),
            presentation_id: place.presentation.clone(),
            starter: ServiceStarter::Agent,
            port: port(number),
            addresses: vec!["127.0.0.1".to_owned(), "::1".to_owned()],
            process: process(u32::from(number)),
            program: program.to_owned(),
            command: command.to_owned(),
            started_at: since(12),
            ends_terminal: false,
        },
        machine: machine.clone(),
        current: machine.here,
        place: place.clone(),
        local_port: (!machine.here).then(|| port(number + 1)),
    }
}

fn process(pid: u32) -> ProcessReference {
    ProcessReference {
        pid,
        created: 134_107_128_000_000_000,
    }
}

fn viewer() -> Viewer {
    Viewer {
        in_terminal: true,
        workspace: Some(format!("{:032x}", 1)),
        with_session: true,
    }
}

fn row(machine: &Machine, state: ProcessesMachineState) -> MachineRow {
    MachineRow {
        machine: machine.clone(),
        state,
        partial: false,
    }
}

/// A Session whose own Workspace runs on this computer and another on a machine that is away.
fn ports() -> Ports {
    let (here, mac) = (machine(None), machine(Some("mac")));
    let shop = workspace(1, "shop", &here);
    let feature = workspace(2, "feat-a", &mac);
    let ada = place(1, "ada", Agent::Runs("claude".to_owned()), Some(&shop));
    let dev = place(2, "Dev server", Agent::None, Some(&feature));
    Ports {
        viewer: viewer(),
        machines: vec![
            row(&here, ProcessesMachineState::Current {}),
            row(
                &mac,
                ProcessesMachineState::Unreachable {
                    reason: TerminalRuntimeMachineState::Reconnecting,
                },
            ),
        ],
        unread: None,
        services: vec![
            service(3000, "vite", "npm run dev", &ada, &here),
            service(5174, "vite", "vite --port 5174", &dev, &mac),
        ],
        forwards: vec![
            Forward {
                machine: mac.clone(),
                port: port(5174),
                local_port: port(5175),
                with_session: true,
            },
            Forward {
                machine: mac,
                port: port(8080),
                local_port: port(8080),
                with_session: true,
            },
        ],
        others: Some(vec![
            Holder {
                listed: ListedPortHolder {
                    machine: WorkbenchPlacement::Local,
                    kind: PortHolderKind::Outside,
                    port: port(5432),
                    addresses: vec!["0.0.0.0".to_owned()],
                    pid: Some(4321),
                    program: Some("postgres".to_owned()),
                    command: Some("postgres -D /srv/shop".to_owned()),
                    presentation_id: None,
                },
                machine: here.clone(),
                current: true,
                place: None,
                forwards: None,
            },
            Holder {
                listed: ListedPortHolder {
                    machine: WorkbenchPlacement::Local,
                    kind: PortHolderKind::Orchbee,
                    port: port(8080),
                    addresses: vec!["127.0.0.1".to_owned()],
                    pid: None,
                    program: None,
                    command: None,
                    presentation_id: Some(ada.presentation.clone()),
                },
                machine: here,
                current: true,
                place: Some(ada),
                forwards: Some((machine(Some("mac")), port(8080))),
            },
        ]),
    }
}

fn processes() -> Processes {
    let here = machine(None);
    let shop = workspace(1, "shop", &here);
    let listed =
        |pid, parent, program: &str, command: &str, processor, ports: &[u16]| ListedProcess {
            process: process(pid),
            parent,
            program: program.to_owned(),
            command: command.to_owned(),
            processor,
            memory: 48 << 20,
            started_at: since(130),
            ports: ports.iter().map(|&number| port(number)).collect(),
            agent: false,
            ends_terminal: parent.is_none(),
        };
    Processes {
        viewer: viewer(),
        machines: vec![row(&here, ProcessesMachineState::Current {})],
        unread: None,
        terminals: vec![Terminal {
            machine: here,
            current: true,
            place: place(1, "ada", Agent::Unknown, Some(&shop)),
            processes: vec![
                listed(1200, None, "pwsh", "pwsh -NoLogo", Some(4), &[]),
                listed(
                    1201,
                    Some(1200),
                    "node",
                    "npm run dev",
                    None,
                    &[3000, 3001, 9229],
                ),
            ],
        }],
    }
}

/// Every document, of a command and of its own refusals, is one its schema admits.
#[test]
fn documents_match_their_schemas() {
    let holders = PortHolders::new(ports(), &WorkbenchPlacement::Local, port(8080)).unwrap();
    for (schema, result) in [
        ("orchbee.port.list", ports().document()),
        ("orchbee.port.get", holders.document()),
        ("orchbee.process.list", processes().document()),
    ] {
        admits(
            schema,
            &json!({
                "schema": schema,
                "version": 1,
                "source": {
                    "kind": "workbench-snapshot",
                    "sessionId": format!("{:032x}", 7),
                    "revision": "12",
                },
                "result": result,
            }),
        );
    }
    let requests = [
        (
            "orchbee.port.stop",
            Stopped {
                service: ports().services.remove(1),
                stopped: true,
            }
            .document(),
        ),
        (
            "orchbee.process.end",
            Ended {
                process: processes().named(process(1201)).remove(0),
                ended: false,
            }
            .document(),
        ),
        (
            "orchbee.port.forward",
            ports().forwards.remove(0).answer("forwarded"),
        ),
    ];
    for (schema, result) in requests {
        admits(
            schema,
            &json!({
                "schema": schema,
                "version": 1,
                "source": {
                    "kind": "processes-request",
                    "sessionId": format!("{:032x}", 7),
                    "requestId": format!("{:032x}", 8),
                },
                "result": result,
            }),
        );
    }
    let mut unclear = ports().services;
    for service in &mut unclear {
        service.place.workspace = Some(workspace(3, "feat-b", &machine(None)));
    }
    let unclear = choose(unclear, &viewer(), true).err().unwrap();
    let unclear = unclear.failure(port(3000), false, |machine| Some(machine.name().to_owned()));
    let failures = ports()
        .machines
        .iter()
        .filter_map(unanswered)
        .chain([
            of_machine(FailureKind::Rejected, "machine-not-read", &machine(None)),
            of_machine(FailureKind::NotFound, "port-free", &machine(Some("mac"))),
            unclear,
        ])
        .collect::<Vec<Failure>>();
    for failure in failures {
        let output = failure_output(failure, Some(OutputFormat::Json), Locale::EnUs);
        let document = serde_json::from_slice(&output.stdout).unwrap();
        admits(schemas::PROCESSES_FAILURE_ID, &document);
    }
}

/// In a terminal a port alone stops a service of the command's own Workspace, and never the server
/// that another one runs.
#[test]
fn a_port_alone_never_means_the_service_of_another_workspace() {
    let here = machine(None);
    let (own, other) = (workspace(1, "own", &here), workspace(2, "other", &here));
    let chosen = |running: &[&Workspace], caller: Option<Option<&Workspace>>, named| {
        let services = running.iter().map(|workspace| {
            let place = place(1, "ada", Agent::None, Some(workspace));
            service(3000, "vite", "npm run dev", &place, &here)
        });
        let viewer = Viewer {
            in_terminal: caller.is_some(),
            workspace: caller.flatten().map(|workspace| workspace.id.clone()),
            with_session: true,
        };
        choose(services.collect(), &viewer, named)
            .map(|service| service.place.workspace.unwrap().label)
            .map_err(|unclear| unclear.reason)
    };
    let in_own = Some(Some(&own));
    assert_eq!(chosen(&[&other, &own], in_own, false).unwrap(), "own");
    assert_eq!(chosen(&[&other], in_own, false), Err("other-workspace"));
    assert_eq!(
        chosen(&[&other], Some(None), false),
        Err("workspace-unknown")
    );
    assert_eq!(
        chosen(&[&own, &own], in_own, false),
        Err("several-services")
    );
    assert_eq!(chosen(&[&other], in_own, true).unwrap(), "other");
    assert_eq!(chosen(&[&other], None, false).unwrap(), "other");
    assert_eq!(
        chosen(&[&other, &own], None, false),
        Err("several-services")
    );
    assert_eq!(chosen(&[], in_own, false), Err("no-service"));
}

fn admits(schema: &str, document: &Value) {
    let (_, text) = schemas::DOCUMENTS
        .iter()
        .find(|(name, _)| *name == schema)
        .unwrap();
    let validator = jsonschema::validator_for(&serde_json::from_str(text).unwrap()).unwrap();
    let errors: Vec<_> = validator
        .iter_errors(document)
        .map(|error| format!("{} at {}", error, error.instance_path()))
        .collect();
    assert!(errors.is_empty(), "{schema}: {errors:#?}\n{document:#}");
}

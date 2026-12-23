//! What `port list`, `port get` and `process list` answer, joined from the Session's report and
//! the names of its terminals. Text and JSON render these same rows.

use super::places::{Agent, Machine, Place, Places, Workspace};
use crate::invocation::{ProcessSort, process_id};
use orchbee_workbench_protocol::{
    ListedPortHolder, ListedProcess, ListedService, PortForward, PortHolderKind, ProcessReference,
    ProcessesMachine, ProcessesMachineState, ProcessesReport, ServiceStarter,
    TerminalPresentationId, TerminalProcesses, WorkbenchPlacement,
};
use serde_json::{Map, Value, json};
use std::{cmp::Reverse, collections::BTreeSet, num::NonZeroU16};

/// Where the command that lists runs.
#[derive(Clone, Debug)]
pub(super) struct Viewer {
    /// In an Orchbee terminal, though perhaps in one no Workspace shows.
    pub(super) in_terminal: bool,
    /// The Workspace of its terminal.
    pub(super) workspace: Option<String>,
    /// On the Session's computer, whose `localhost` reaches a forwarded port.
    pub(super) with_session: bool,
}

impl Viewer {
    fn new(places: &Places) -> Self {
        Self {
            in_terminal: places.in_terminal(),
            workspace: places.caller().map(|workspace| workspace.id.clone()),
            with_session: *places.here() == WorkbenchPlacement::Local,
        }
    }
}

/// How much of the Session a list keeps.
#[derive(Clone, Copy, Default)]
pub(super) struct Scope<'a> {
    pub(super) workspace: Option<&'a str>,
    pub(super) terminal: Option<&'a str>,
    pub(super) machine: Option<&'a WorkbenchPlacement>,
}

impl Scope<'_> {
    pub(super) fn machine(&self, machine: &WorkbenchPlacement) -> bool {
        self.machine.is_none_or(|kept| kept == machine)
    }

    fn place(&self, place: &Place) -> bool {
        self.terminal
            .is_none_or(|kept| kept == place.presentation.as_str())
            && self.workspace.is_none_or(|kept| {
                place
                    .workspace
                    .as_ref()
                    .is_some_and(|workspace| workspace.id == kept)
            })
    }
}

/// One machine and how its part of the report stands.
pub(super) struct MachineRow {
    pub(super) machine: Machine,
    pub(super) state: ProcessesMachineState,
    /// Some of what runs there is left out.
    pub(super) partial: bool,
}

impl MachineRow {
    /// What is listed of it is all that runs there now.
    pub(super) const fn whole(&self) -> bool {
        matches!(self.state, ProcessesMachineState::Current {}) && !self.partial
    }

    fn document(&self) -> Value {
        let (state, reason) = match &self.state {
            ProcessesMachineState::Reading {} => ("reading", Value::Null),
            ProcessesMachineState::Current {} => ("current", Value::Null),
            ProcessesMachineState::Unreachable { reason } => ("unreachable", json!(reason)),
            ProcessesMachineState::Unsupported {} => ("unsupported", Value::Null),
        };
        let mut row = machine_fields(&self.machine);
        row.insert("state".to_owned(), json!(state));
        row.insert("reason".to_owned(), reason);
        row.insert("partial".to_owned(), json!(self.partial));
        Value::Object(row)
    }
}

/// A service with the terminal it runs in.
pub(super) struct Service {
    pub(super) listed: ListedService,
    pub(super) machine: Machine,
    /// It runs now; else it did when its machine was last read.
    pub(super) current: bool,
    pub(super) place: Place,
    /// The port of the Session's computer it is forwarded to.
    pub(super) local_port: Option<NonZeroU16>,
}

impl Service {
    fn document(&self) -> Value {
        let listed = &self.listed;
        let mut row = machine_fields(&self.machine);
        row.extend(object(json!({
            "kind": "service",
            "port": listed.port,
            "addresses": listed.addresses,
            "current": self.current,
            "program": listed.program,
            "command": listed.command,
            "starter": match listed.starter {
                ServiceStarter::Terminal => "terminal",
                ServiceStarter::Agent => "agent",
            },
            "startedMs": listed.started_at,
            "endsTerminal": listed.ends_terminal,
            "processId": process_id::print(listed.process),
            "pid": listed.process.pid,
            "terminal": terminal_document(&self.place),
            "workspace": workspace_document(self.place.workspace.as_ref()),
            "localPort": self.local_port,
        })));
        Value::Object(row)
    }
}

/// A program that holds a port and is no service.
pub(super) struct Holder {
    pub(super) listed: ListedPortHolder,
    pub(super) machine: Machine,
    pub(super) current: bool,
    /// The Session's terminal it runs in, for one that does.
    pub(super) place: Option<Place>,
    /// The machine's port this port forwards, for the one of a forward.
    pub(super) forwards: Option<(Machine, NonZeroU16)>,
}

impl Holder {
    fn document(&self) -> Value {
        let listed = &self.listed;
        let mut row = machine_fields(&self.machine);
        row.extend(object(json!({
            "kind": kind_token(listed.kind),
            "port": listed.port,
            "addresses": listed.addresses,
            "current": self.current,
            "program": listed.program,
            "command": listed.command,
            "pid": listed.pid,
            "terminal": self.place.as_ref().map(terminal_document),
            "workspace": workspace_document(
                self.place.as_ref().and_then(|place| place.workspace.as_ref()),
            ),
            "forwards": self.forwards.as_ref().map(|(machine, port)| json!({
                "machine": machine.placement.as_str(),
                "machineLabel": machine.label,
                "port": port,
            })),
        })));
        Value::Object(row)
    }
}

/// A machine's port served by the Session's computer.
pub(super) struct Forward {
    pub(super) machine: Machine,
    pub(super) port: NonZeroU16,
    pub(super) local_port: NonZeroU16,
    /// As [`Viewer::with_session`].
    pub(super) with_session: bool,
}

impl Forward {
    pub(super) fn document(&self) -> Value {
        json!({
            "machine": self.machine.placement.as_str(),
            "machineLabel": self.machine.label,
            "port": self.port,
            "localPort": self.local_port,
        })
    }
}

/// What the Session reports of its ports.
pub(super) struct Ports {
    pub(super) viewer: Viewer,
    pub(super) machines: Vec<MachineRow>,
    /// The machine the list was narrowed to, when the Session runs nothing there to read.
    pub(super) unread: Option<Machine>,
    /// The caller's Workspace first, the others in the sidebar's order, each by port.
    pub(super) services: Vec<Service>,
    pub(super) forwards: Vec<Forward>,
    pub(super) others: Option<Vec<Holder>>,
}

impl Ports {
    /// The terminals `report` names.
    pub(super) fn terminals(report: &ProcessesReport) -> BTreeSet<TerminalPresentationId> {
        match report {
            ProcessesReport::Ports {
                services, others, ..
            } => services
                .iter()
                .map(|service| service.presentation_id.clone())
                .chain(
                    others
                        .iter()
                        .flatten()
                        .filter_map(|holder| holder.presentation_id.clone()),
                )
                .collect(),
            ProcessesReport::Processes { terminals, .. } => terminals
                .iter()
                .map(|terminal| terminal.presentation_id.clone())
                .collect(),
        }
    }

    /// The part of a ports report that `scope` keeps. A Workspace keeps its services and their
    /// forwards; the programs outside it that hold a port stay, since any of them may be in the
    /// way.
    pub(super) fn new(report: ProcessesReport, places: &Places, scope: Scope<'_>) -> Option<Self> {
        let ProcessesReport::Ports {
            machines,
            services,
            forwards,
            others,
        } = report
        else {
            return None;
        };
        let current = current(&machines);
        let local_port = |machine: &WorkbenchPlacement, port: NonZeroU16| {
            forwards
                .iter()
                .find(|forward| machine.machine() == Some(&forward.machine) && forward.port == port)
                .map(|forward| forward.local_port)
        };
        let mut services: Vec<_> = services
            .into_iter()
            .map(|listed| Service {
                machine: places.machine(&listed.machine),
                current: current.contains(&listed.machine),
                place: places.terminal(&listed.presentation_id),
                local_port: local_port(&listed.machine, listed.port),
                listed,
            })
            .filter(|service| scope.machine(&service.listed.machine) && scope.place(&service.place))
            .collect();
        // Stable, so services of one Workspace on one port keep the order of their machines.
        services.sort_by_key(|service| (order(places, &service.place), service.listed.port));
        let others = others.map(|others| {
            others
                .into_iter()
                .filter(|holder| scope.machine(&holder.machine))
                .map(|listed| Holder {
                    machine: places.machine(&listed.machine),
                    current: current.contains(&listed.machine),
                    place: listed
                        .presentation_id
                        .as_ref()
                        .map(|id| places.terminal(id)),
                    forwards: forwarded_by(&listed, &forwards, places),
                    listed,
                })
                .collect()
        });
        let forwards = forwards
            .into_iter()
            .map(|forward| self::forward(&forward, places))
            .filter(|forward| {
                scope.machine(&forward.machine.placement)
                    && (scope.workspace.is_none()
                        || services.iter().any(|service| forward.is_of(service)))
            })
            .collect();
        Some(Self {
            viewer: Viewer::new(places),
            unread: unread(&machines, places, scope),
            machines: machine_rows(machines, places, scope),
            services,
            forwards,
            others,
        })
    }

    /// The `result` of `port list`.
    pub(super) fn document(&self) -> Value {
        json!({
            "callerWorkspaceId": self.viewer.workspace,
            "machines": self.machines.iter().map(MachineRow::document).collect::<Vec<_>>(),
            "services": self.services.iter().map(Service::document).collect::<Vec<_>>(),
            "forwards": self.forwards.iter().map(Forward::document).collect::<Vec<_>>(),
            "others": self.others.as_ref().map(|others| {
                others.iter().map(Holder::document).collect::<Vec<_>>()
            }),
        })
    }
}

impl Forward {
    pub(super) fn is_of(&self, service: &Service) -> bool {
        self.machine.placement == service.listed.machine && self.port == service.listed.port
    }

    /// The `result` of `port forward` and `port unforward`.
    pub(super) fn answer(&self, outcome: &str) -> Value {
        let mut result = object(self.document());
        result.insert("outcome".to_owned(), json!(outcome));
        Value::Object(result)
    }
}

/// What `port stop` did.
pub(super) struct Stopped {
    /// The service as it was.
    pub(super) service: Service,
    /// Else it had ended before.
    pub(super) stopped: bool,
}

impl Stopped {
    /// The `result` of `port stop`.
    pub(super) fn document(&self) -> Value {
        json!({
            "outcome": if self.stopped { "stopped" } else { "already-ended" },
            "service": self.service.document(),
        })
    }
}

pub(super) fn forward(forward: &PortForward, places: &Places) -> Forward {
    Forward {
        machine: places.machine(&WorkbenchPlacement::Machine(forward.machine.clone())),
        port: forward.port,
        local_port: forward.local_port,
        with_session: *places.here() == WorkbenchPlacement::Local,
    }
}

/// The forward whose port of the Session's computer `holder` is.
fn forwarded_by(
    holder: &ListedPortHolder,
    forwards: &[PortForward],
    places: &Places,
) -> Option<(Machine, NonZeroU16)> {
    if holder.kind != PortHolderKind::Orchbee || holder.machine != WorkbenchPlacement::Local {
        return None;
    }
    let found = forwards
        .iter()
        .find(|forward| forward.local_port == holder.port)?;
    let forward = forward(found, places);
    Some((forward.machine, forward.port))
}

/// Everything that holds one port of one machine.
pub(super) struct PortHolders {
    pub(super) viewer: Viewer,
    pub(super) port: NonZeroU16,
    pub(super) machine: MachineRow,
    pub(super) services: Vec<Service>,
    pub(super) others: Vec<Holder>,
}

impl PortHolders {
    /// `None` when the report says nothing of `machine`.
    pub(super) fn new(
        ports: Ports,
        machine: &WorkbenchPlacement,
        port: NonZeroU16,
    ) -> Option<Self> {
        Some(Self {
            viewer: ports.viewer,
            port,
            machine: ports
                .machines
                .into_iter()
                .find(|row| row.machine.placement == *machine)?,
            services: ports
                .services
                .into_iter()
                .filter(|service| service.listed.machine == *machine && service.listed.port == port)
                .collect(),
            others: ports
                .others
                .into_iter()
                .flatten()
                .filter(|holder| holder.listed.machine == *machine && holder.listed.port == port)
                .collect(),
        })
    }

    pub(super) const fn is_empty(&self) -> bool {
        self.services.is_empty() && self.others.is_empty()
    }

    /// The `result` of `port get`.
    pub(super) fn document(&self) -> Value {
        json!({
            "port": self.port,
            "machine": self.machine.document(),
            "holders": self
                .services
                .iter()
                .map(Service::document)
                .chain(self.others.iter().map(Holder::document))
                .collect::<Vec<_>>(),
        })
    }
}

/// One terminal with what runs in it.
pub(super) struct Terminal {
    pub(super) machine: Machine,
    pub(super) current: bool,
    pub(super) place: Place,
    pub(super) processes: Vec<ListedProcess>,
}

impl Terminal {
    /// The processor time of its processes together, or none while none of them has any.
    pub(super) fn processor(&self) -> Option<u32> {
        self.processes
            .iter()
            .filter_map(|process| process.processor)
            .reduce(u32::saturating_add)
    }

    pub(super) fn memory(&self) -> u64 {
        self.processes
            .iter()
            .fold(0, |total, process| total.saturating_add(process.memory))
    }

    /// When the first of its processes started.
    pub(super) fn started_at(&self) -> Option<u64> {
        self.processes
            .iter()
            .map(|process| process.started_at)
            .min()
    }

    fn document(&self) -> Value {
        let mut row = machine_fields(&self.machine);
        row.extend(object(json!({
            "terminal": terminal_document(&self.place),
            "workspace": workspace_document(self.place.workspace.as_ref()),
            "current": self.current,
            "cpuPercent": cpu_percent(self.processor()),
            "memoryBytes": self.memory(),
            "processes": self.processes.iter().map(process_document).collect::<Vec<_>>(),
        })));
        Value::Object(row)
    }
}

/// One process with the terminal it runs in.
pub(super) struct Process {
    pub(super) machine: Machine,
    pub(super) place: Place,
    pub(super) listed: ListedProcess,
}

/// What `process end` did.
pub(super) struct Ended {
    /// The process as it was.
    pub(super) process: Process,
    /// Else it had ended before.
    pub(super) ended: bool,
}

impl Ended {
    /// The `result` of `process end`.
    pub(super) fn document(&self) -> Value {
        let mut result = machine_fields(&self.process.machine);
        result.extend(object(json!({
            "outcome": if self.ended { "ended" } else { "already-ended" },
            "terminal": terminal_document(&self.process.place),
            "workspace": workspace_document(self.process.place.workspace.as_ref()),
            "process": process_document(&self.process.listed),
        })));
        Value::Object(result)
    }
}

/// What runs in the Session's terminals.
pub(super) struct Processes {
    pub(super) viewer: Viewer,
    pub(super) machines: Vec<MachineRow>,
    /// As [`Ports::unread`].
    pub(super) unread: Option<Machine>,
    /// In the order asked for, as the processes of each are.
    pub(super) terminals: Vec<Terminal>,
}

impl Processes {
    pub(super) fn new(
        report: ProcessesReport,
        places: &Places,
        scope: Scope<'_>,
        sort: ProcessSort,
    ) -> Option<Self> {
        let ProcessesReport::Processes {
            machines,
            terminals,
        } = report
        else {
            return None;
        };
        let current = current(&machines);
        let mut terminals: Vec<_> = terminals
            .into_iter()
            .map(|listed| terminal(listed, places, &current, sort))
            .filter(|terminal| {
                scope.machine(&terminal.machine.placement) && scope.place(&terminal.place)
            })
            .collect();
        match sort {
            // One without a name comes last.
            ProcessSort::Name => terminals.sort_by_cached_key(|terminal| {
                let name = terminal.place.name.as_deref().map(folded);
                (name.is_none(), name)
            }),
            ProcessSort::Cpu => {
                terminals
                    .sort_by_key(|terminal| Reverse((terminal.processor(), terminal.memory())));
            }
            ProcessSort::Memory => terminals.sort_by_key(|terminal| Reverse(terminal.memory())),
            ProcessSort::Time => terminals.sort_by_key(Terminal::started_at),
        }
        Some(Self {
            viewer: Viewer::new(places),
            unread: unread(&machines, places, scope),
            machines: machine_rows(machines, places, scope),
            terminals,
        })
    }

    /// The process `reference` names, on each machine that lists one.
    pub(super) fn named(&self, reference: ProcessReference) -> Vec<Process> {
        let of = |terminal: &Terminal| {
            let listed = terminal
                .processes
                .iter()
                .find(|process| process.process == reference)?;
            Some(Process {
                machine: terminal.machine.clone(),
                place: terminal.place.clone(),
                listed: listed.clone(),
            })
        };
        self.terminals.iter().filter_map(of).collect()
    }

    /// The `result` of `process list`.
    pub(super) fn document(&self) -> Value {
        json!({
            "callerWorkspaceId": self.viewer.workspace,
            "machines": self.machines.iter().map(MachineRow::document).collect::<Vec<_>>(),
            "terminals": self.terminals.iter().map(Terminal::document).collect::<Vec<_>>(),
        })
    }
}

fn terminal(
    listed: TerminalProcesses,
    places: &Places,
    current: &BTreeSet<WorkbenchPlacement>,
    sort: ProcessSort,
) -> Terminal {
    let mut processes = listed.processes;
    match sort {
        ProcessSort::Name => processes.sort_by_cached_key(|process| folded(&process.program)),
        ProcessSort::Cpu => {
            processes.sort_by_key(|process| Reverse((process.processor, process.memory)));
        }
        ProcessSort::Memory => processes.sort_by_key(|process| Reverse(process.memory)),
        ProcessSort::Time => processes.sort_by_key(|process| process.started_at),
    }
    Terminal {
        machine: places.machine(&listed.machine),
        current: current.contains(&listed.machine),
        place: places.terminal(&listed.presentation_id),
        processes,
    }
}

/// `name` as a list orders it, whichever case its letters have.
fn folded(name: &str) -> String {
    name.to_lowercase()
}

/// The machines whose rows run now.
fn current(machines: &[ProcessesMachine]) -> BTreeSet<WorkbenchPlacement> {
    machines
        .iter()
        .filter(|row| matches!(row.state, ProcessesMachineState::Current {}))
        .map(|row| row.machine.clone())
        .collect()
}

fn machine_rows(
    machines: Vec<ProcessesMachine>,
    places: &Places,
    scope: Scope<'_>,
) -> Vec<MachineRow> {
    machines
        .into_iter()
        .filter(|row| scope.machine(&row.machine))
        .map(|row| MachineRow {
            machine: places.machine(&row.machine),
            state: row.state,
            partial: row.partial,
        })
        .collect()
}

fn unread(machines: &[ProcessesMachine], places: &Places, scope: Scope<'_>) -> Option<Machine> {
    scope
        .machine
        .filter(|asked| !machines.iter().any(|row| row.machine == **asked))
        .map(|asked| places.machine(asked))
}

/// Where the Workspace of `place` stands in a list: the caller's first, then as the sidebar has
/// them, and a terminal of none last.
fn order(places: &Places, place: &Place) -> (bool, usize) {
    place.workspace.as_ref().map_or((true, usize::MAX), |it| {
        (
            places.caller().is_none_or(|caller| caller.id != it.id),
            it.order,
        )
    })
}

fn object(value: Value) -> Map<String, Value> {
    match value {
        Value::Object(members) => members,
        _ => Map::new(),
    }
}

fn machine_fields(machine: &Machine) -> Map<String, Value> {
    object(json!({
        "machine": machine.placement.as_str(),
        "machineLabel": machine.label,
        "onThisComputer": machine.here,
    }))
}

fn terminal_document(place: &Place) -> Value {
    json!({
        "terminalId": place.terminal_id,
        "presentationId": place.presentation,
        "handle": place.handle,
        "title": place.title,
        "agent": match &place.agent {
            Agent::None => Value::Null,
            Agent::Runs(provider) => json!(provider),
            Agent::Unknown => json!("unknown"),
        },
        "caller": place.caller,
    })
}

fn workspace_document(workspace: Option<&Workspace>) -> Value {
    workspace.map_or(Value::Null, |workspace| {
        json!({
            "workspaceId": workspace.id,
            "handle": workspace.handle,
            "label": workspace.label,
        })
    })
}

fn process_document(process: &ListedProcess) -> Value {
    json!({
        "processId": process_id::print(process.process),
        "pid": process.process.pid,
        "parentPid": process.parent,
        "program": process.program,
        "command": process.command,
        "cpuPercent": cpu_percent(process.processor),
        "memoryBytes": process.memory,
        "startedMs": process.started_at,
        "ports": process.ports,
        "agent": process.agent,
        "endsTerminal": process.ends_terminal,
    })
}

/// `tenths` of a percent of one core, or `"unknown"` before a second reading measured it.
fn cpu_percent(tenths: Option<u32>) -> Value {
    tenths.map_or_else(
        || json!("unknown"),
        |tenths| json!(f64::from(tenths) / 10.0),
    )
}

/// The closed word the documents name a holder's kind by.
const fn kind_token(kind: PortHolderKind) -> &'static str {
    match kind {
        PortHolderKind::Outside => "outside",
        PortHolderKind::Agent => "agent",
        PortHolderKind::Browser => "browser",
        PortHolderKind::Debugger => "debugger",
        PortHolderKind::Orchbee => "orchbee",
        PortHolderKind::Private => "private",
    }
}

//! The processes and ports of one machine, from the latest sample of each of its Terminal Hosts,
//! joined to the Session's terminals. It decides which program of a tree a person started, what a
//! port is for and what ending a service takes with it, all from one reading: it asks no machine
//! anything and keeps nothing between readings.

use super::{
    host_table::HostTable,
    program::{Program, Role},
};
use orchbee_capability_node_protocol::HostEpoch;
use orchbee_terminal_protocol::{
    InheritedTerminal, MAXIMUM_ENDED_PROCESSES, ProcessIdentity, ProcessOwner, ProcessProgram,
    ProcessRow, ProcessRowOwner, TerminalId,
};
use orchbee_workbench_protocol::{PortHolderKind, ServiceStarter, TerminalPresentationId};
use std::{
    collections::{BTreeMap, HashMap, HashSet},
    net::IpAddr,
    sync::Arc,
};

/// The first port a system gives a program that names none; Linux starts lowest.
const FIRST_EPHEMERAL_PORT: u16 = 32_768;
/// The ports Node gives its inspectors in turn when an environment variable asks for them.
const INSPECTOR_PORTS: std::ops::RangeInclusive<u16> = 9229..=9239;
/// How far two clocks' readings of one process's creation may differ, in 100 ns units: the Agent
/// observation and the process table may round a Linux start time differently.
const CREATION_TOLERANCE: u64 = 20_000_000;

/// A terminal of the Session on the machine.
#[derive(Clone, Debug)]
pub(crate) struct SessionTerminal {
    pub(crate) presentation: TerminalPresentationId,
    /// The identity its programs inherit.
    pub(crate) inherited: InheritedTerminal,
    pub(crate) host: HostEpoch,
    pub(crate) terminal: TerminalId,
    /// The Agent that runs in it.
    pub(crate) agent: Option<ProcessIdentity>,
}

/// One process of a terminal.
#[derive(Clone, Debug)]
pub(crate) struct Member {
    pub(crate) identity: ProcessIdentity,
    pub(super) parent_pid: Option<u32>,
    host: HostEpoch,
    owner: ProcessOwner,
    /// The terminal's first program.
    pub(super) first: bool,
    pub(super) program: Arc<Program>,
    pub(super) rate: Option<u32>,
    pub(super) memory: u64,
}

pub(super) struct Listener {
    pub(super) member: usize,
    pub(super) port: u16,
    pub(super) address: IpAddr,
}

pub(super) struct TerminalTable {
    pub(super) terminal: SessionTerminal,
    pub(super) members: Vec<Member>,
    pub(super) listeners: Vec<Listener>,
    places: HashMap<u32, usize>,
}

/// A port a program outside the Session's terminals holds.
pub(super) struct Outside {
    pub(super) pid: Option<u32>,
    pub(super) port: u16,
    pub(super) address: IpAddr,
    /// None where the machine does not name it.
    pub(super) program: Option<Arc<Program>>,
}

pub(crate) struct MachineTable {
    pub(super) terminals: Vec<TerminalTable>,
    pub(super) outside: Vec<Outside>,
    /// Whether `outside` covers the programs in no terminal.
    pub(super) others: bool,
    /// Whether every process has the rate two samples give.
    pub(crate) rated: bool,
}

/// The processes of one owner that end in this order through one Host.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct End {
    pub(crate) host: HostEpoch,
    pub(crate) owner: ProcessOwner,
    pub(crate) processes: Vec<ProcessIdentity>,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct StopPlan {
    pub(crate) ends: Vec<End>,
    /// The terminal's first program is among them, so the terminal ends too.
    pub(crate) ends_terminal: bool,
}

/// Why nothing is ended.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum StopRefusal {
    /// It no longer runs, or no longer listens on the port.
    Gone,
    /// It is no service, or not a process, of the Session's terminals.
    NotStoppable,
}

/// A service or another holder of one port.
pub(super) struct PortUse<'a> {
    pub(super) table: &'a TerminalTable,
    pub(super) port: u16,
    pub(super) addresses: Vec<IpAddr>,
    /// The outermost process that holds the port.
    pub(super) holder: usize,
    /// The outermost process a stop ends.
    root: usize,
}

impl MachineTable {
    /// Joins the samples of `hosts` to `terminals`. A process two Hosts list, as a program that
    /// left its terminal's session is beside a Host an update replaced, belongs to the one that
    /// contains it.
    pub(crate) fn join(
        hosts: &BTreeMap<HostEpoch, HostTable>,
        terminals: Vec<SessionTerminal>,
    ) -> Self {
        let inherited: HashMap<InheritedTerminal, usize> = terminals
            .iter()
            .enumerate()
            .map(|(place, terminal)| (terminal.inherited, place))
            .collect();
        let contained: HashMap<(HostEpoch, TerminalId), usize> = terminals
            .iter()
            .enumerate()
            .map(|(place, terminal)| ((terminal.host, terminal.terminal), place))
            .collect();
        let mut tables: Vec<TerminalTable> = terminals
            .into_iter()
            .map(|terminal| TerminalTable {
                terminal,
                members: Vec::new(),
                listeners: Vec::new(),
                places: HashMap::new(),
            })
            .collect();
        let mut listed: HashMap<u32, usize> = HashMap::new();
        for left_session in [false, true] {
            for (epoch, host) in hosts {
                let Some(sample) = host.latest() else {
                    continue;
                };
                let mut rows = Vec::new();
                for row in &sample.rows {
                    if let ProcessRow::Terminal { terminal, root_pid } = row {
                        rows.push((*terminal, *root_pid));
                    }
                }
                for row in &sample.rows {
                    let ProcessRow::Process(process) = row else {
                        continue;
                    };
                    let (place, owner, first) = match process.owner {
                        ProcessRowOwner::Terminal(row) if !left_session => {
                            let Some((terminal, root_pid)) =
                                usize::try_from(row).ok().and_then(|row| rows.get(row))
                            else {
                                continue;
                            };
                            let Some(place) = contained.get(&(*epoch, *terminal)) else {
                                continue;
                            };
                            (
                                *place,
                                ProcessOwner::Terminal(*terminal),
                                *root_pid == process.identity.pid,
                            )
                        }
                        ProcessRowOwner::Inherited(identity) if left_session => {
                            let Some(place) = inherited.get(&identity) else {
                                continue;
                            };
                            (*place, ProcessOwner::Inherited(identity), false)
                        }
                        _ => continue,
                    };
                    let pid = process.identity.pid;
                    if listed.contains_key(&pid) {
                        continue;
                    }
                    listed.insert(pid, place);
                    let table = &mut tables[place];
                    table.places.insert(pid, table.members.len());
                    table.members.push(Member {
                        identity: process.identity,
                        parent_pid: process.parent_pid,
                        host: *epoch,
                        owner,
                        first,
                        program: sample
                            .program(process)
                            .filter(|program| !program.is_unnamed())
                            .cloned()
                            .unwrap_or_else(|| Arc::new(Program::unnamed(pid))),
                        rate: sample.rate(process),
                        memory: process.memory_bytes,
                    });
                }
            }
        }
        let outside = place_listeners(hosts, &mut tables, &listed);
        Self {
            terminals: tables,
            outside,
            others: hosts
                .values()
                .filter_map(HostTable::latest)
                .any(|sample| sample.facts.others),
            rated: hosts
                .values()
                .all(|host| host.latest().is_none() || host.rated()),
        }
    }

    /// Every service of the Session's terminals, and every other port their programs hold with
    /// what it is for.
    pub(super) fn ports(&self) -> impl Iterator<Item = (PortUse<'_>, Option<PortHolderKind>)> {
        self.terminals.iter().flat_map(TerminalTable::ports)
    }

    /// What stopping the service `process` serves on `port` ends.
    pub(crate) fn stop_service(
        &self,
        process: ProcessIdentity,
        port: u16,
    ) -> Result<StopPlan, StopRefusal> {
        self.ports()
            .find(|(used, _)| {
                used.port == port && used.table.members[used.holder].identity == process
            })
            .map_or_else(
                || Err(self.refusal(process, Some(port))),
                |(used, kind)| match kind {
                    None => Ok(used.table.plan(&used.table.tree(used.root))),
                    Some(_) => Err(StopRefusal::NotStoppable),
                },
            )
    }

    /// What ending `process` alone ends.
    pub(crate) fn end_process(&self, process: ProcessIdentity) -> Result<StopPlan, StopRefusal> {
        self.terminals
            .iter()
            .find_map(|table| {
                let place = table.place(process)?;
                Some(table.plan(&[place]))
            })
            .ok_or_else(|| self.refusal(process, None))
    }

    /// Whether any of `processes` still runs in a terminal of the Session.
    pub(crate) fn any_runs(&self, mut processes: impl Iterator<Item = ProcessIdentity>) -> bool {
        processes.any(|process| {
            self.terminals
                .iter()
                .any(|table| table.place(process).is_some())
        })
    }

    fn refusal(&self, process: ProcessIdentity, port: Option<u16>) -> StopRefusal {
        let outside = self.outside.iter().any(|holder| {
            holder.pid == Some(process.pid) && port.is_none_or(|port| holder.port == port)
        });
        if outside {
            StopRefusal::NotStoppable
        } else {
            StopRefusal::Gone
        }
    }
}

/// Gives each terminal the ports its members listen on and returns the rest, each socket once
/// however many Hosts list it.
fn place_listeners(
    hosts: &BTreeMap<HostEpoch, HostTable>,
    tables: &mut [TerminalTable],
    listed: &HashMap<u32, usize>,
) -> Vec<Outside> {
    let mut seen = HashSet::new();
    let mut outside = Vec::new();
    for host in hosts.values() {
        let Some(sample) = host.latest() else {
            continue;
        };
        let mut programs = HashMap::new();
        for row in &sample.rows {
            if let ProcessRow::Process(process) = row
                && let Some(program) = sample.program(process)
            {
                programs.insert(process.identity.pid, Arc::clone(program));
            }
        }
        for row in &sample.rows {
            let (pid, port, address, text) = match row {
                ProcessRow::Listener { pid, port, address } => (*pid, *port, *address, None),
                ProcessRow::Other {
                    pid,
                    port,
                    address,
                    program,
                } => (*pid, *port, *address, Some(program)),
                ProcessRow::Terminal { .. } | ProcessRow::Process(_) => continue,
            };
            if port == 0 || !seen.insert((pid, port, address)) {
                continue;
            }
            match pid.and_then(|pid| Some((*listed.get(&pid)?, pid))) {
                Some((place, pid)) => {
                    let table = &mut tables[place];
                    if let Some(member) = table.places.get(&pid) {
                        table.listeners.push(Listener {
                            member: *member,
                            port,
                            address,
                        });
                    }
                }
                None => outside.push(Outside {
                    pid,
                    port,
                    address,
                    program: pid
                        .map(|pid| {
                            Arc::clone(programs.entry(pid).or_insert_with(|| {
                                Arc::new(Program::read(text.unwrap_or(&ProcessProgram::default())))
                            }))
                        })
                        .filter(|program| !program.is_unnamed()),
                }),
            }
        }
    }
    outside
}

impl TerminalTable {
    fn place(&self, process: ProcessIdentity) -> Option<usize> {
        self.places
            .get(&process.pid)
            .copied()
            .filter(|place| self.members[*place].identity == process)
    }

    /// The member that started `member`: a parent created later is another process that was given
    /// the parent's identifier.
    pub(super) fn parent(&self, member: usize) -> Option<usize> {
        let child = &self.members[member];
        self.places
            .get(&child.parent_pid?)
            .copied()
            .filter(|parent| {
                *parent != member
                    && self.members[*parent].identity.creation_time <= child.identity.creation_time
            })
    }

    fn ancestors(&self, member: usize) -> impl Iterator<Item = usize> {
        std::iter::successors(self.parent(member), |parent| self.parent(*parent))
            .take(self.members.len())
    }

    fn children(&self, member: usize) -> impl Iterator<Item = usize> {
        (0..self.members.len()).filter(move |child| {
            self.members[*child].program.role != Role::ConsoleHost
                && self.parent(*child) == Some(member)
        })
    }

    /// The terminal's Agent.
    pub(super) fn is_agent(&self, member: usize) -> bool {
        self.terminal.agent.is_some_and(|agent| {
            let identity = self.members[member].identity;
            identity.pid == agent.pid
                && identity.creation_time.abs_diff(agent.creation_time) < CREATION_TOLERANCE
        })
    }

    /// Whether a stop of something `member` runs leaves `member` alone: it is no command that only
    /// runs that thing.
    fn stays(&self, member: usize) -> bool {
        self.is_agent(member)
            || !matches!(
                self.members[member].program.role,
                Role::Program | Role::Shell { stays: false }
            )
    }

    /// Who started what `member` runs in: the Agent when it ran already.
    pub(super) fn starter(&self, member: usize) -> ServiceStarter {
        let created = self.members[member].identity.creation_time;
        if self
            .terminal
            .agent
            .is_some_and(|agent| agent.creation_time <= created)
        {
            ServiceStarter::Agent
        } else {
            ServiceStarter::Terminal
        }
    }

    /// The outermost process that was started only to run `member`: a parent joins while it goes
    /// away with its command, runs nothing else and is none of `serving`.
    fn started_for(&self, member: usize, serving: &HashSet<usize>) -> usize {
        let mut root = member;
        for parent in self.ancestors(member) {
            if self.stays(parent)
                || serving.contains(&parent)
                || self.children(parent).nth(1).is_some()
            {
                break;
            }
            root = parent;
        }
        root
    }

    /// `root` and every process below it, each after the one that started it.
    fn tree(&self, root: usize) -> Vec<usize> {
        let mut tree = vec![root];
        let mut next = 0;
        while let Some(member) = tree.get(next).copied() {
            next += 1;
            for child in 0..self.members.len() {
                if self.parent(child) == Some(member) && !tree.contains(&child) {
                    tree.push(child);
                }
            }
        }
        tree
    }

    /// The outermost process on the way from `root` to `holder` that is no shell: what a person or
    /// an Agent typed.
    pub(super) fn typed(&self, used: &PortUse<'_>) -> usize {
        let mut typed = used.holder;
        let mut member = used.holder;
        while member != used.root
            && let Some(parent) = self.parent(member)
        {
            if !matches!(self.members[parent].program.role, Role::Shell { .. }) {
                typed = parent;
            }
            member = parent;
        }
        typed
    }

    /// Whether stopping `used` ends the terminal.
    pub(super) fn ends_with(&self, used: &PortUse<'_>) -> bool {
        self.members[used.root].first
    }

    fn plan(&self, members: &[usize]) -> StopPlan {
        let mut ends: Vec<End> = Vec::new();
        for member in members {
            let member = &self.members[*member];
            match ends.last_mut() {
                Some(end)
                    if end.host == member.host
                        && end.owner == member.owner
                        && end.processes.len() < MAXIMUM_ENDED_PROCESSES =>
                {
                    end.processes.push(member.identity);
                }
                _ => ends.push(End {
                    host: member.host,
                    owner: member.owner,
                    processes: vec![member.identity],
                }),
            }
        }
        StopPlan {
            ends,
            ends_terminal: members.iter().any(|member| self.members[*member].first),
        }
    }

    /// The ports of the terminal's programs, each with what it is for unless it is a service. A
    /// port several processes of one tree share, as a server and its workers do, is one use; two
    /// programs that hold the same port on different addresses are two.
    fn ports(&self) -> Vec<(PortUse<'_>, Option<PortHolderKind>)> {
        let mut uses: Vec<PortUse<'_>> = Vec::new();
        for listener in &self.listeners {
            let holder = self
                .ancestors(listener.member)
                .filter(|ancestor| {
                    self.listeners
                        .iter()
                        .any(|other| other.member == *ancestor && other.port == listener.port)
                })
                .last()
                .unwrap_or(listener.member);
            match uses
                .iter_mut()
                .find(|used| used.port == listener.port && used.holder == holder)
            {
                Some(used) if used.addresses.contains(&listener.address) => {}
                Some(used) => used.addresses.push(listener.address),
                None => uses.push(PortUse {
                    table: self,
                    port: listener.port,
                    addresses: vec![listener.address],
                    holder,
                    root: holder,
                }),
            }
        }
        let kinds: Vec<Option<PortHolderKind>> = uses.iter().map(|used| self.kind(used)).collect();
        let serving: HashSet<usize> = uses
            .iter()
            .zip(&kinds)
            .filter(|(used, kind)| kind.is_none() && !unasked(used))
            .map(|(used, _)| used.holder)
            .collect();
        let command = |holder: usize| self.started_for(holder, &HashSet::new());
        let commands: HashSet<usize> = serving.iter().map(|holder| command(*holder)).collect();
        uses.into_iter()
            .zip(kinds)
            .map(|(mut used, kind)| {
                used.root = self.started_for(used.holder, &serving);
                let private =
                    kind.is_none() && unasked(&used) && commands.contains(&command(used.holder));
                (
                    used,
                    if private {
                        Some(PortHolderKind::Private)
                    } else {
                        kind
                    },
                )
            })
            .collect()
    }

    /// What `used` is for by its holder alone; none for a service.
    fn kind(&self, used: &PortUse<'_>) -> Option<PortHolderKind> {
        let holder = &self.members[used.holder].program;
        for member in std::iter::once(used.holder).chain(self.ancestors(used.holder)) {
            match self.members[member].program.role {
                Role::Orchbee => return Some(PortHolderKind::Orchbee),
                Role::Browser => return Some(PortHolderKind::Browser),
                Role::Application => return Some(PortHolderKind::Private),
                _ => {}
            }
        }
        if self.is_agent(used.holder)
            || holder.role == Role::Agent
            || (holder.mcp && self.starter(used.holder) == ServiceStarter::Agent)
        {
            return Some(PortHolderKind::Agent);
        }
        if holder.role == Role::Daemon {
            return Some(PortHolderKind::Private);
        }
        if holder.inspector == Some(used.port)
            || (holder.javascript && INSPECTOR_PORTS.contains(&used.port))
        {
            return Some(PortHolderKind::Debugger);
        }
        None
    }
}

/// Whether the system chose the port and only this machine reaches it.
fn unasked(used: &PortUse<'_>) -> bool {
    used.port >= FIRST_EPHEMERAL_PORT && used.addresses.iter().all(IpAddr::is_loopback)
}

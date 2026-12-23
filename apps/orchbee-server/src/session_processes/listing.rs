//! A machine's reading as a report lists it: its services, the other holders of a port and the
//! processes of each terminal, in one stable order, so a report that did not change keeps its
//! bytes.

use super::{
    machine_table::{MachineTable, PortUse, TerminalTable},
    program::{Program, Role},
    reports::MachineReport,
};
use orchbee_terminal_protocol::ProcessIdentity;
use orchbee_workbench_protocol::{
    ListedPortHolder, ListedProcess, ListedService, MAXIMUM_LISTED_PORT_HOLDERS,
    MAXIMUM_LISTED_PROCESSES, MAXIMUM_LISTED_SERVICES, MAXIMUM_LISTENING_ADDRESSES,
    MAXIMUM_PROCESS_PORTS, PortHolderKind, ProcessReference, TerminalProcesses, WorkbenchPlacement,
};
use std::{net::IpAddr, num::NonZeroU16};

pub(super) fn reference(process: ProcessIdentity) -> ProcessReference {
    ProcessReference {
        pid: process.pid,
        created: process.creation_time,
    }
}

fn addresses(addresses: &[IpAddr]) -> Vec<String> {
    let mut addresses = addresses.to_vec();
    addresses.sort_unstable();
    addresses.dedup();
    addresses.truncate(MAXIMUM_LISTENING_ADDRESSES);
    addresses.iter().map(ToString::to_string).collect()
}

/// An outside program with a port it holds, at each of its addresses.
type OutsideUse<'a> = (Option<u32>, NonZeroU16, Vec<IpAddr>, Option<&'a Program>);

impl MachineTable {
    /// What the reading lists for `machine`, where `started` gives a process's creation time on
    /// this computer's clock.
    pub(crate) fn report(
        &self,
        machine: &WorkbenchPlacement,
        started: impl Fn(ProcessIdentity) -> u64,
    ) -> MachineReport {
        let mut services = Vec::new();
        let mut holders = Vec::new();
        for (used, kind) in self.ports() {
            let Some(port) = NonZeroU16::new(used.port) else {
                continue;
            };
            match kind {
                None => services.push(service(machine, &used, port, &started)),
                Some(kind) => {
                    let holder = &used.table.members[used.holder];
                    holders.push(ListedPortHolder {
                        machine: machine.clone(),
                        kind,
                        port,
                        addresses: addresses(&used.addresses),
                        pid: Some(holder.identity.pid),
                        program: Some(holder.program.name.clone()),
                        command: Some(holder.program.command.clone()),
                        presentation_id: Some(used.table.terminal.presentation.clone()),
                    });
                }
            }
        }
        for (pid, port, held, program) in self.outside_uses() {
            holders.push(ListedPortHolder {
                machine: machine.clone(),
                kind: match program {
                    Some(program) if program.role == Role::Orchbee => PortHolderKind::Orchbee,
                    _ => PortHolderKind::Outside,
                },
                port,
                addresses: addresses(&held),
                pid,
                program: program.map(|program| program.name.clone()),
                command: program
                    .map(|program| program.placed.as_ref().unwrap_or(&program.command).clone()),
                presentation_id: None,
            });
        }
        services.sort_by(|left, right| {
            (left.port, &left.addresses, left.process).cmp(&(
                right.port,
                &right.addresses,
                right.process,
            ))
        });
        holders.sort_by(|left, right| {
            (left.port, &left.addresses, left.pid).cmp(&(right.port, &right.addresses, right.pid))
        });
        let mut complete = services.len() <= MAXIMUM_LISTED_SERVICES
            && holders.len() <= MAXIMUM_LISTED_PORT_HOLDERS;
        services.truncate(MAXIMUM_LISTED_SERVICES);
        holders.truncate(MAXIMUM_LISTED_PORT_HOLDERS);
        let mut left = MAXIMUM_LISTED_PROCESSES;
        let mut terminals = Vec::new();
        for table in &self.terminals {
            let mut processes = processes(table, &started);
            complete &= processes.len() <= left;
            processes.truncate(left);
            left -= processes.len();
            if !processes.is_empty() {
                terminals.push(TerminalProcesses {
                    machine: machine.clone(),
                    presentation_id: table.terminal.presentation.clone(),
                    processes,
                });
            }
        }
        MachineReport {
            services,
            holders,
            covers_others: self.others,
            terminals,
            complete,
        }
    }

    /// The outside holders, one per program and port with every address it holds.
    fn outside_uses(&self) -> Vec<OutsideUse<'_>> {
        let mut uses: Vec<OutsideUse<'_>> = Vec::new();
        for holder in &self.outside {
            let Some(port) = NonZeroU16::new(holder.port) else {
                continue;
            };
            match uses
                .iter_mut()
                .find(|(pid, used, _, _)| *pid == holder.pid && *used == port)
            {
                Some((_, _, addresses, _)) => addresses.push(holder.address),
                None => uses.push((
                    holder.pid,
                    port,
                    vec![holder.address],
                    holder.program.as_deref(),
                )),
            }
        }
        uses
    }
}

fn service(
    machine: &WorkbenchPlacement,
    used: &PortUse<'_>,
    port: NonZeroU16,
    started: impl Fn(ProcessIdentity) -> u64,
) -> ListedService {
    let table = used.table;
    let holder = &table.members[used.holder];
    let typed = table.typed(used);
    ListedService {
        machine: machine.clone(),
        presentation_id: table.terminal.presentation.clone(),
        starter: table.starter(typed),
        port,
        addresses: addresses(&used.addresses),
        process: reference(holder.identity),
        program: holder.program.name.clone(),
        command: table.members[typed].program.command.clone(),
        started_at: started(table.members[typed].identity),
        ends_terminal: table.ends_with(used),
    }
}

fn processes(
    table: &TerminalTable,
    started: impl Fn(ProcessIdentity) -> u64,
) -> Vec<ListedProcess> {
    let mut listed: Vec<ListedProcess> = table
        .members
        .iter()
        .enumerate()
        .filter(|(_, member)| member.program.role != Role::ConsoleHost)
        .map(|(place, member)| {
            let mut ports: Vec<NonZeroU16> = table
                .listeners
                .iter()
                .filter(|listener| listener.member == place)
                .filter_map(|listener| NonZeroU16::new(listener.port))
                .collect();
            ports.sort_unstable();
            ports.dedup();
            ports.truncate(MAXIMUM_PROCESS_PORTS);
            ListedProcess {
                process: reference(member.identity),
                parent: table
                    .parent(place)
                    .map(|parent| table.members[parent].identity.pid),
                program: member.program.name.clone(),
                command: member.program.command.clone(),
                processor: member.rate,
                memory: member.memory,
                started_at: started(member.identity),
                ports,
                agent: table.is_agent(place),
                ends_terminal: member.first,
            }
        })
        .collect();
    listed.sort_by_key(|process| (process.process.created, process.process.pid));
    listed
}

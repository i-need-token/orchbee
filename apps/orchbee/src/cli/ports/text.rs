//! The text of `port list`, `port get` and `process list`. A list keeps to 80 cells: names and
//! commands give way, while a port, a process ID and a handle stay whole.

use super::{
    listing::{
        Ended, Forward, MachineRow, PortHolders, Ports, Processes, Service, Stopped, Terminal,
    },
    places::{Agent, Machine, Place},
};
use crate::{
    cli::{
        output::{Bounded, TooLarge},
        present::{field, truncate_terminal_cell},
    },
    cli_text::{
        CliText, MachineName,
        escape::{display_width, unquoted},
    },
    invocation::process_id,
    localization::Locale,
};
use orchbee_workbench_client::application::machine_capacity::held;
use orchbee_workbench_protocol::{ListedProcess, WorkbenchPlacement};
use std::{num::NonZeroU16, time::SystemTime};

const WIDTH: usize = 80;
/// The cells before the first column, which mark the row of the command's own terminal.
const MARK: usize = 2;
const GAP: usize = 2;
/// The widest title, program and machine a column keeps whole.
const MAXIMUM_TITLE: usize = 24;
const MAXIMUM_MACHINE: usize = 12;
/// The widest handle that takes room from the names. A child terminal's is its whole ID, and runs
/// past the end of its line instead.
const MAXIMUM_HANDLE: usize = 16;
/// The narrowest a name or command gets, though its line then passes the 80 cells.
const MINIMUM_NAME: usize = 16;
/// The ports of one process a line names.
const NAMED_PORTS: usize = 2;
const NONE: &str = "-";
/// In place of a share of the processor that no reading measured yet.
const UNMEASURED: &str = "–";

#[derive(Clone, Copy)]
pub(super) struct Writer {
    text: CliText,
    /// Unix milliseconds.
    now: u64,
}

impl Writer {
    pub(super) fn new(locale: Locale) -> Self {
        let now = SystemTime::now()
            .duration_since(SystemTime::UNIX_EPOCH)
            .map_or(0, |now| u64::try_from(now.as_millis()).unwrap_or(u64::MAX));
        Self {
            text: CliText::new(locale),
            now,
        }
    }

    pub(super) fn ports(self, out: &mut Bounded, ports: &Ports) -> Result<(), TooLarge> {
        if let Some(machine) = &ports.unread {
            let line = self.text.cli_machine_without_terminals(name(machine));
            return out.write(format_args!("{line}\n"));
        }
        if ports.services.is_empty() {
            let whole = ports.machines.iter().all(MachineRow::whole);
            out.write(format_args!("{}\n", self.text.cli_no_services(whole)))?;
        } else {
            self.services(out, ports)?;
        }
        let unlisted: Vec<_> = ports
            .forwards
            .iter()
            .filter(|forward| !ports.services.iter().any(|service| forward.is_of(service)))
            .map(|forward| {
                Line::row([
                    forward.port.to_string(),
                    truncate_terminal_cell(forward.machine.name(), MAXIMUM_MACHINE),
                    self.text
                        .cli_forward_address(forward.local_port, forward.with_session),
                ])
            })
            .collect();
        if !unlisted.is_empty() {
            out.write(format_args!("\n{}\n", self.text.cli_forwards_heading()))?;
            aligned(out, &self.text.cli_forward_headers(), &[], &unlisted)?;
        }
        if let Some(others) = &ports.others {
            out.write(format_args!("\n{}\n", self.text.cli_holders_heading()))?;
            if others.is_empty() {
                out.write(format_args!("  {}\n", self.text.cli_no_holders()))?;
            } else {
                self.others(out, ports)?;
            }
        }
        self.standings(out, &ports.machines, |machine| {
            ports.services.iter().any(|row| row.machine == *machine)
                || ports
                    .others
                    .iter()
                    .flatten()
                    .any(|row| row.machine == *machine)
        })
    }

    /// The services under their Workspaces.
    fn services(self, out: &mut Bounded, ports: &Ports) -> Result<(), TooLarge> {
        let elsewhere = ports.services.iter().any(|it| apart(it).is_some());
        let [port, service, starter, running, machine, handle] = self.text.cli_service_headers();
        let mut headers = vec![port, service, starter, running];
        headers.extend(elsewhere.then_some(machine));
        headers.push(handle);
        let names: Vec<_> = ports
            .services
            .iter()
            .map(|it| (self.program(it), starter_name(&it.place)))
            .collect();
        let mut rows: Vec<Vec<String>> = ports
            .services
            .iter()
            .map(|it| {
                let mut cells = vec![
                    it.listed.port.to_string(),
                    String::new(),
                    String::new(),
                    self.running(it.listed.started_at, it.current),
                ];
                cells.extend(elsewhere.then(|| {
                    apart(it).map_or_else(
                        || NONE.to_owned(),
                        |machine| truncate_terminal_cell(machine.name(), MAXIMUM_MACHINE),
                    )
                }));
                cells.push(handle_of(&it.place));
                cells
            })
            .collect();
        let widest = |column: usize, cells: &mut dyn Iterator<Item = usize>| {
            cells.fold(display_width(headers[column]), usize::max)
        };
        let taken: usize = (0..headers.len())
            .filter(|column| ![1, 2].contains(column))
            .map(|column| {
                let mut cells = rows.iter().map(|cells| {
                    let width = display_width(&cells[column]);
                    if column + 1 == headers.len() && width > MAXIMUM_HANDLE {
                        0
                    } else {
                        width
                    }
                });
                widest(column, &mut cells)
            })
            .sum();
        let room = WIDTH.saturating_sub(MARK + taken + GAP * (headers.len() - 1));
        let (programs, starters) = share(
            room,
            widest(1, &mut names.iter().map(|(program, _)| program.width())),
            widest(2, &mut names.iter().map(|(_, starter)| starter.width())),
        );
        for (cells, (program, starter)) in rows.iter_mut().zip(&names) {
            cells[1] = program.within(programs);
            cells[2] = starter.within(starters);
        }

        let mut lines = Vec::new();
        let mut above = None;
        for (service, cells) in ports.services.iter().zip(rows) {
            let workspace = service.place.workspace.as_ref();
            let id = workspace.map(|workspace| workspace.id.as_str());
            if above != Some(id) {
                above = Some(id);
                lines.push(Line::Heading(workspace.map_or_else(
                    || self.text.cli_no_workspace().to_owned(),
                    |workspace| {
                        self.text.cli_workspace_heading(
                            &workspace.label,
                            ports.viewer.workspace.as_deref() == id,
                            (!workspace.machine.here).then(|| name(&workspace.machine)),
                        )
                    },
                )));
            }
            lines.push(Line::Row {
                own: service.place.caller,
                cells,
            });
            if let Some(local_port) = service.local_port {
                let target = self.text.cli_forward_target(
                    service.listed.port,
                    local_port,
                    ports.viewer.with_session,
                );
                lines.push(Line::Note(self.text.cli_forwarded(&target)));
            }
        }
        aligned(out, &headers, &[], &lines)
    }

    /// The programs that hold a port and are no service.
    fn others(self, out: &mut Bounded, ports: &Ports) -> Result<(), TooLarge> {
        let others = ports.others.as_deref().unwrap_or_default();
        let elsewhere = others.iter().any(|holder| !holder.machine.here);
        let [port, program, kind, pid, machine] = self.text.cli_holder_headers();
        let mut headers = vec![port, program, kind, pid];
        headers.extend(elsewhere.then_some(machine));
        let lines: Vec<_> = others
            .iter()
            .map(|holder| {
                let program = holder
                    .listed
                    .program
                    .as_deref()
                    .unwrap_or_else(|| self.text.cli_unknown_program());
                let mut cells = vec![
                    holder.listed.port.to_string(),
                    truncate_terminal_cell(program, MAXIMUM_TITLE),
                    self.text.cli_holder_kind(holder.listed.kind).to_owned(),
                    holder
                        .listed
                        .pid
                        .map_or_else(|| NONE.to_owned(), |pid| pid.to_string()),
                ];
                cells.extend(elsewhere.then(|| {
                    if holder.machine.here {
                        NONE.to_owned()
                    } else {
                        truncate_terminal_cell(holder.machine.name(), MAXIMUM_MACHINE)
                    }
                }));
                Line::Row { own: false, cells }
            })
            .collect();
        aligned(out, &headers, &[], &lines)
    }

    /// Everything that holds one port, in full.
    pub(super) fn holders(self, out: &mut Bounded, found: &PortHolders) -> Result<(), TooLarge> {
        let words = self.text.cli_holder_fields();
        let mut first = true;
        for service in &found.services {
            if !std::mem::take(&mut first) {
                out.push("\n")?;
            }
            field(out, words.service, &self.program(service).whole())?;
            field(out, words.addresses, &addresses(&service.listed.addresses))?;
            field(out, words.starter, &starter_name(&service.place).whole())?;
            self.place(out, &service.place, &service.machine)?;
            field(
                out,
                words.running,
                &self.running(service.listed.started_at, service.current),
            )?;
            if let Some(local_port) = service.local_port {
                let target =
                    self.text
                        .cli_forward_target(found.port, local_port, found.viewer.with_session);
                field(out, words.forwarded, &target)?;
            }
            field(
                out,
                words.process,
                &process_id::print(service.listed.process),
            )?;
        }
        for holder in &found.others {
            if !std::mem::take(&mut first) {
                out.push("\n")?;
            }
            let program = holder
                .listed
                .program
                .as_deref()
                .map_or_else(|| self.text.cli_unknown_program().to_owned(), unquoted);
            field(out, words.program, &program)?;
            field(
                out,
                words.kind,
                self.text.cli_holder_kind(holder.listed.kind),
            )?;
            field(out, words.addresses, &addresses(&holder.listed.addresses))?;
            if let Some((machine, port)) = &holder.forwards {
                let origin = self.text.cli_forward_origin(*port, machine.name());
                field(out, words.forwards, &origin)?;
            }
            match &holder.place {
                Some(place) => {
                    field(out, words.terminal, &starter_name(place).whole())?;
                    self.place(out, place, &holder.machine)?;
                }
                None => self.machine(out, &holder.machine)?,
            }
            let pid = holder.listed.pid;
            field(
                out,
                words.pid,
                &pid.map_or_else(|| NONE.to_owned(), |pid| pid.to_string()),
            )?;
        }
        Ok(())
    }

    /// Where a holder runs: its terminal's handle, its Workspace and its machine.
    fn place(self, out: &mut Bounded, place: &Place, machine: &Machine) -> Result<(), TooLarge> {
        let words = self.text.cli_holder_fields();
        field(out, words.handle, &handle_of(place))?;
        if let Some(workspace) = &place.workspace {
            field(out, words.workspace, &unquoted(&workspace.label))?;
        }
        self.machine(out, machine)
    }

    fn machine(self, out: &mut Bounded, machine: &Machine) -> Result<(), TooLarge> {
        if machine.here {
            return Ok(());
        }
        let words = self.text.cli_holder_fields();
        field(out, words.machine, &unquoted(machine.name()))
    }

    pub(super) fn processes(self, out: &mut Bounded, listed: &Processes) -> Result<(), TooLarge> {
        if let Some(machine) = &listed.unread {
            let line = self.text.cli_machine_without_terminals(name(machine));
            return out.write(format_args!("{line}\n"));
        }
        if listed.terminals.is_empty() {
            let whole = listed.machines.iter().all(MachineRow::whole);
            out.write(format_args!("{}\n", self.text.cli_no_terminals(whole)))?;
        } else {
            self.terminals(out, &listed.terminals)?;
        }
        self.standings(out, &listed.machines, |machine| {
            listed.terminals.iter().any(|row| row.machine == *machine)
        })
    }

    /// Each terminal with its totals, and its processes under it.
    fn terminals(self, out: &mut Bounded, terminals: &[Terminal]) -> Result<(), TooLarge> {
        let headers = self.text.cli_terminal_headers();
        let mut rows = Vec::new();
        for terminal in terminals {
            rows.push((
                terminal.place.caller,
                vec![
                    starter_name(&terminal.place).within(MAXIMUM_TITLE),
                    processor(terminal.processor()),
                    held(terminal.memory()),
                    terminal
                        .started_at()
                        .map_or_else(|| NONE.to_owned(), |at| self.running(at, terminal.current)),
                    String::new(),
                    whereabouts(terminal),
                ],
            ));
            rows.extend(terminal.processes.iter().map(|process| {
                let cells = vec![
                    format!("  {}", process_id::print(process.process)),
                    processor(process.processor),
                    held(process.memory),
                    self.running(process.started_at, terminal.current),
                    ports_of(process),
                    String::new(),
                ];
                (false, cells)
            }));
        }
        let taken: usize = (0..headers.len() - 1)
            .map(|column| {
                rows.iter()
                    .map(|(_, cells)| display_width(&cells[column]))
                    .fold(display_width(headers[column]), usize::max)
            })
            .sum();
        let room = WIDTH
            .saturating_sub(MARK + taken + GAP * (headers.len() - 1))
            .max(MINIMUM_NAME);
        let mut commands = terminals
            .iter()
            .flat_map(|terminal| std::iter::once(None).chain(terminal.processes.iter().map(Some)));
        let lines: Vec<_> = rows
            .into_iter()
            .map(|(own, mut cells)| {
                if let Some(Some(process)) = commands.next()
                    && let Some(last) = cells.last_mut()
                {
                    *last = Named::program(&process.program, &process.command).within(room);
                }
                Line::Row { own, cells }
            })
            .collect();
        aligned(out, &headers, &[1, 2], &lines)
    }

    pub(super) fn stopped(self, out: &mut Bounded, done: &Stopped) -> Result<(), TooLarge> {
        let service = &done.service;
        let line = self.text.cli_port_stopped(
            &self.program(service).whole(),
            service.listed.port,
            done.stopped,
        );
        out.write(format_args!("{line}\n"))?;
        self.closed(
            out,
            &service.place,
            done.stopped && service.listed.ends_terminal,
        )
    }

    pub(super) fn ended(self, out: &mut Bounded, done: &Ended) -> Result<(), TooLarge> {
        let process = &done.process.listed;
        let line = self.text.cli_process_ended(
            &process_id::print(process.process),
            &Named::program(&process.program, &process.command).whole(),
            done.ended,
        );
        out.write(format_args!("{line}\n"))?;
        self.closed(
            out,
            &done.process.place,
            done.ended && process.ends_terminal,
        )
    }

    /// Says that a terminal closed with what it ran.
    fn closed(self, out: &mut Bounded, place: &Place, closed: bool) -> Result<(), TooLarge> {
        if !closed {
            return Ok(());
        }
        let line = self.text.cli_terminal_closed(place.title.as_deref());
        out.write(format_args!("{line}\n"))
    }

    pub(super) fn forwarded(self, out: &mut Bounded, forward: &Forward) -> Result<(), TooLarge> {
        let target =
            self.text
                .cli_forward_target(forward.port, forward.local_port, forward.with_session);
        let line = self
            .text
            .cli_port_forwarded(forward.port, name(&forward.machine), &target);
        out.write(format_args!("{line}\n"))
    }

    pub(super) fn unforwarded(self, out: &mut Bounded, forward: &Forward) -> Result<(), TooLarge> {
        let address = self
            .text
            .cli_forward_address(forward.local_port, forward.with_session);
        let line = self
            .text
            .cli_port_unforwarded(forward.port, name(&forward.machine), &address);
        out.write(format_args!("{line}\n"))
    }

    /// One line for each machine of which the list does not show all that runs there now.
    fn standings(
        self,
        out: &mut Bounded,
        machines: &[MachineRow],
        listed: impl Fn(&Machine) -> bool,
    ) -> Result<(), TooLarge> {
        let mut above = "\n";
        for row in machines {
            let listed = listed(&row.machine);
            if let Some(line) =
                self.text
                    .cli_machine_standing(name(&row.machine), &row.state, row.partial, listed)
            {
                out.write(format_args!("{}{line}\n", std::mem::take(&mut above)))?;
            }
        }
        Ok(())
    }

    /// How long something runs that started at `started_at`, or that it is from before.
    fn running(self, started_at: u64, current: bool) -> String {
        if current {
            self.text
                .cli_running_time(self.now.saturating_sub(started_at) / 1000)
        } else {
            self.text.cli_from_before().to_owned()
        }
    }

    fn program(self, service: &Service) -> Named {
        Named::program(&service.listed.program, &service.listed.command)
    }
}

/// A name with what qualifies it in parentheses, one of which gives way where room is short.
struct Named {
    name: String,
    detail: Option<String>,
    /// The name keeps its room and the detail gives way.
    name_first: bool,
}

impl Named {
    /// A program with the command that started it, which stands alone where it names the program
    /// itself: `vite (npm run dev)`, `vite --port 5174`.
    fn program(program: &str, command: &str) -> Self {
        let named = command
            .strip_prefix(program)
            .is_some_and(|rest| rest.is_empty() || rest.starts_with(' '));
        let (name, detail) = if named {
            (command, None)
        } else {
            (program, Some(command).filter(|command| !command.is_empty()))
        };
        Self {
            name: name.to_owned(),
            detail: detail.map(str::to_owned),
            name_first: true,
        }
    }

    fn whole(&self) -> String {
        self.within(usize::MAX)
    }

    fn width(&self) -> usize {
        display_width(&self.whole())
    }

    fn within(&self, width: usize) -> String {
        /// The least of a part that is worth its parentheses.
        const PART: usize = 4;
        let Some(detail) = &self.detail else {
            return truncate_terminal_cell(&self.name, width);
        };
        let [name, detail] = [&self.name, detail].map(|part| unquoted(part));
        let [names, details] = [&name, &detail].map(|part| display_width(part));
        if names.saturating_add(details).saturating_add(3) <= width {
            return format!("{name} ({detail})");
        }
        let kept = if self.name_first { names } else { details };
        match width.checked_sub(kept + 3) {
            Some(room) if room >= PART => {
                if self.name_first {
                    format!("{name} ({})", truncate_terminal_cell(&detail, room))
                } else {
                    format!("{} ({detail})", truncate_terminal_cell(&name, room))
                }
            }
            _ => truncate_terminal_cell(&self.name, width),
        }
    }
}

/// The terminal a program runs in, by its title and the Agent in it.
fn starter_name(place: &Place) -> Named {
    Named {
        name: place.title.clone().unwrap_or_else(|| NONE.to_owned()),
        detail: match &place.agent {
            Agent::Runs(provider) => Some(provider.clone()),
            Agent::None | Agent::Unknown => None,
        },
        name_first: false,
    }
}

fn handle_of(place: &Place) -> String {
    place.handle.clone().unwrap_or_else(|| NONE.to_owned())
}

/// The machine of a service that runs on another than its Workspace's.
fn apart(service: &Service) -> Option<&Machine> {
    let usual = match &service.place.workspace {
        Some(workspace) => workspace.machine == service.machine,
        None => service.machine.here,
    };
    (!usual).then_some(&service.machine)
}

/// A terminal's Workspace, its machine when that is another, and its handle.
fn whereabouts(terminal: &Terminal) -> String {
    let workspace = terminal.place.workspace.as_ref();
    workspace
        .map(|workspace| truncate_terminal_cell(&workspace.label, MAXIMUM_TITLE))
        .into_iter()
        .chain(
            (!terminal.machine.here)
                .then(|| truncate_terminal_cell(terminal.machine.name(), MAXIMUM_MACHINE)),
        )
        .chain([handle_of(&terminal.place)])
        .collect::<Vec<_>>()
        .join(" · ")
}

fn name(machine: &Machine) -> MachineName<'_> {
    if machine.here {
        MachineName::Here
    } else if machine.placement == WorkbenchPlacement::Local {
        MachineName::Session
    } else {
        MachineName::Other(machine.name())
    }
}

fn addresses(addresses: &[String]) -> String {
    unquoted(&addresses.join(", "))
}

fn ports_of(process: &ListedProcess) -> String {
    let mut ports = process
        .ports
        .iter()
        .take(NAMED_PORTS)
        .map(NonZeroU16::to_string)
        .collect::<Vec<_>>()
        .join(", ");
    if let Some(more @ 1..) = process.ports.len().checked_sub(NAMED_PORTS) {
        ports.push_str(&format!(" +{more}"));
    }
    ports
}

/// `tenths` of a percent of one core, with one decimal below 10%.
fn processor(tenths: Option<u32>) -> String {
    match tenths {
        None => UNMEASURED.to_owned(),
        Some(tenths @ 0..100) => format!("{}.{}%", tenths / 10, tenths % 10),
        Some(tenths) => format!("{}%", tenths.saturating_add(5) / 10),
    }
}

/// The widths of two columns that share `room`: each has what it needs while the other needs less
/// than its half, and neither gets below [`MINIMUM_NAME`].
fn share(room: usize, first: usize, second: usize) -> (usize, usize) {
    let half = room / 2;
    let (left, right) = if first <= half {
        (first, second.min(room - first))
    } else if second <= half {
        (first.min(room - second), second)
    } else {
        (room - half, half)
    };
    (
        left.max(first.min(MINIMUM_NAME)),
        right.max(second.min(MINIMUM_NAME)),
    )
}

enum Line {
    /// Above rows, from the first cell of the line.
    Heading(String),
    Row {
        /// It is the command's own terminal.
        own: bool,
        cells: Vec<String>,
    },
    /// Under the row before it, from the second column on.
    Note(String),
}

impl Line {
    fn row<const N: usize>(cells: [String; N]) -> Self {
        Self::Row {
            own: false,
            cells: cells.into(),
        }
    }
}

/// `lines` with their cells aligned under `headers`, those of the columns in `right` at their end.
fn aligned(
    out: &mut Bounded,
    headers: &[&str],
    right: &[usize],
    lines: &[Line],
) -> Result<(), TooLarge> {
    let mut widths: Vec<_> = headers.iter().map(|header| display_width(header)).collect();
    for line in lines {
        if let Line::Row { cells, .. } = line {
            for (width, cell) in widths.iter_mut().zip(cells) {
                *width = display_width(cell).max(*width);
            }
        }
    }
    let write = |out: &mut Bounded, mark: &str, cells: &[&str]| {
        let mut line = mark.to_owned();
        for (column, (cell, width)) in cells.iter().zip(&widths).enumerate() {
            let padding = " ".repeat(width.saturating_sub(display_width(cell)));
            if column > 0 {
                line.push_str("  ");
            }
            if right.contains(&column) {
                line.push_str(&padding);
                line.push_str(cell);
            } else {
                line.push_str(cell);
                line.push_str(&padding);
            }
        }
        out.push(line.trim_end())?;
        out.push("\n")
    };
    write(out, "  ", headers)?;
    for line in lines {
        match line {
            Line::Heading(heading) => out.write(format_args!("{heading}\n"))?,
            Line::Row { own, cells } => {
                let cells: Vec<_> = cells.iter().map(String::as_str).collect();
                write(out, if *own { "* " } else { "  " }, &cells)?;
            }
            Line::Note(note) => {
                let indent = " ".repeat(MARK + widths[0] + GAP);
                out.write(format_args!("{indent}{note}\n"))?;
            }
        }
    }
    Ok(())
}

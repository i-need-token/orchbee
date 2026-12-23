//! The text of `port list`, `port get` and `process list`. A list keeps to 80 cells: names and
//! commands give way, while a port, a process ID and a handle stay whole.

use super::{
    listing::{
        Ended, Forward, Holder, MachineRow, PortHolders, Ports, Processes, Service, Stopped,
        Terminal,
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
        self.standings(out, &ports.machines, |machine| {
            ports.services.iter().any(|row| row.machine == *machine)
                || ports
                    .others
                    .iter()
                    .flatten()
                    .any(|row| row.machine == *machine)
        })?;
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
        Ok(())
    }

    /// The services under their Workspaces.
    fn services(self, out: &mut Bounded, ports: &Ports) -> Result<(), TooLarge> {
        const STARTER: usize = 2;
        const COMMAND: usize = 3;
        const HANDLE: usize = 6;
        let names: Vec<_> = ports
            .services
            .iter()
            .map(|it| (starter_name(&it.place), typed(it)))
            .collect();
        let mut rows: Vec<[String; HANDLE + 1]> = ports
            .services
            .iter()
            .map(|it| {
                [
                    it.listed.port.to_string(),
                    truncate_terminal_cell(&it.listed.program, MAXIMUM_TITLE),
                    String::new(),
                    String::new(),
                    self.running(it.listed.started_at, it.current),
                    apart(it).map_or_else(String::new, |machine| {
                        truncate_terminal_cell(machine.name(), MAXIMUM_MACHINE)
                    }),
                    handle_of(&it.place),
                ]
            })
            .collect();
        let mut widths = self.text.cli_service_headers().map(display_width);
        for (cells, (starter, command)) in rows.iter().zip(&names) {
            for (width, cell) in widths.iter_mut().zip(cells) {
                *width = display_width(cell).max(*width);
            }
            widths[STARTER] = widths[STARTER].max(starter.width());
            widths[COMMAND] = widths[COMMAND].max(display_width(&unquoted(command)));
        }
        if widths[HANDLE] > MAXIMUM_HANDLE {
            widths[HANDLE] = 0;
        }
        // A column no row has a word for is left out.
        let commanded = names.iter().any(|(_, command)| !command.is_empty());
        let shown: Vec<_> = (0..=HANDLE)
            .filter(|&column| match column {
                COMMAND => commanded,
                STARTER => true,
                _ => rows.iter().any(|cells| !cells[column].is_empty()),
            })
            .collect();
        let taken: usize = shown
            .iter()
            .filter(|column| ![STARTER, COMMAND].contains(column))
            .map(|&column| widths[column])
            .sum();
        let (starters, commands) = share(
            WIDTH.saturating_sub(MARK + taken + GAP * (shown.len() - 1)),
            widths[STARTER],
            if commanded { widths[COMMAND] } else { 0 },
        );
        for (cells, (starter, command)) in rows.iter_mut().zip(&names) {
            cells[STARTER] = starter.within(starters);
            cells[COMMAND] = truncate_terminal_cell(command, commands);
        }
        let headers = self.text.cli_service_headers();
        let headers: Vec<_> = shown.iter().map(|&column| headers[column]).collect();

        let mut lines = Vec::new();
        let mut above = None;
        for (service, cells) in ports.services.iter().zip(&rows) {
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
                cells: shown.iter().map(|&column| cells[column].clone()).collect(),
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
        let [port, program, kind, pid, machine, command] = self.text.cli_holder_headers();
        let mut headers = vec![port, program, kind, pid];
        headers.extend(elsewhere.then_some(machine));
        let mut lines: Vec<_> = others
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
                cells
            })
            .collect();
        // Only its command says whose a program outside the terminals is.
        let commands: Vec<_> = others.iter().map(outside_command).collect();
        if commands.iter().any(|command| !command.is_empty()) {
            let taken: usize = (0..headers.len())
                .map(|column| {
                    let cells = lines.iter().map(|cells| display_width(&cells[column]));
                    GAP + cells
                        .max()
                        .unwrap_or_default()
                        .max(display_width(headers[column]))
                })
                .sum();
            let room = WIDTH.saturating_sub(MARK + taken).max(MINIMUM_NAME);
            headers.push(command);
            for (cells, command) in lines.iter_mut().zip(commands) {
                cells.push(truncate_terminal_cell(command, room));
            }
        }
        let lines: Vec<_> = lines
            .into_iter()
            .map(|cells| Line::Row { own: false, cells })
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
            let listed = &service.listed;
            field(out, words.service, &unquoted(&listed.program))?;
            field(out, words.starter, &starter_name(&service.place).whole())?;
            if listed.command != listed.program {
                field(out, words.command, &unquoted(&listed.command))?;
            }
            field(
                out,
                words.running,
                &self.running(listed.started_at, service.current),
            )?;
            self.place(out, &service.place, &service.machine)?;
            field(out, words.addresses, &addresses(&listed.addresses))?;
            if let Some(local_port) = service.local_port {
                let target =
                    self.text
                        .cli_forward_target(found.port, local_port, found.viewer.with_session);
                field(out, words.forwarded, &target)?;
            }
            field(out, words.process, &process_id::print(listed.process))?;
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
            let listed = &holder.listed;
            if let Some(command) = &listed.command
                && listed.program.as_ref() != Some(command)
            {
                field(out, words.command, &unquoted(command))?;
            }
            match &holder.place {
                Some(place) => {
                    field(out, words.terminal, &starter_name(place).whole())?;
                    self.place(out, place, &holder.machine)?;
                }
                None => self.machine(out, &holder.machine)?,
            }
            field(out, words.addresses, &addresses(&holder.listed.addresses))?;
            if let Some((machine, port)) = &holder.forwards {
                let origin = self.text.cli_forward_origin(*port, name(machine));
                field(out, words.forwards, &origin)?;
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

    /// Where a holder runs: its Workspace, its machine and its terminal's handle.
    fn place(self, out: &mut Bounded, place: &Place, machine: &Machine) -> Result<(), TooLarge> {
        let words = self.text.cli_holder_fields();
        if let Some(workspace) = &place.workspace {
            field(out, words.workspace, &unquoted(&workspace.label))?;
        }
        self.machine(out, machine)?;
        field(out, words.handle, &handle_of(place))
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
        self.standings(out, &listed.machines, |machine| {
            listed.terminals.iter().any(|row| row.machine == *machine)
        })?;
        if listed.terminals.is_empty() {
            let whole = listed.machines.iter().all(MachineRow::whole);
            return out.write(format_args!("{}\n", self.text.cli_no_terminals(whole)));
        }
        self.terminals(out, &listed.terminals)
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
        self.terminal_ended(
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
        self.terminal_ended(
            out,
            &done.process.place,
            done.ended && process.ends_terminal,
        )
    }

    /// Says that a terminal ended with what it ran.
    fn terminal_ended(self, out: &mut Bounded, place: &Place, ended: bool) -> Result<(), TooLarge> {
        if !ended {
            return Ok(());
        }
        let line = self.text.cli_terminal_ended(place.name.as_deref());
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

    /// Above a list, one line for each machine of which it does not show all that runs there now.
    fn standings(
        self,
        out: &mut Bounded,
        machines: &[MachineRow],
        listed: impl Fn(&Machine) -> bool,
    ) -> Result<(), TooLarge> {
        let mut said = false;
        for row in machines {
            let listed = listed(&row.machine);
            if let Some(line) =
                self.text
                    .cli_machine_standing(name(&row.machine), &row.state, row.partial, listed)
            {
                out.write(format_args!("{line}\n"))?;
                said = true;
            }
        }
        if said { out.push("\n") } else { Ok(()) }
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

/// The terminal a program runs in, by its name and the Agent in it.
fn starter_name(place: &Place) -> Named {
    Named {
        name: place.name.clone().unwrap_or_else(|| NONE.to_owned()),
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

/// What was typed to start `service`, less what its row says already: nothing where the terminal's
/// title names the command, as a shell's does.
fn typed(service: &Service) -> String {
    let listed = &service.listed;
    let name = service.place.name.as_deref();
    if name.is_some_and(|name| says(name, &listed.command)) {
        return String::new();
    }
    beside(&listed.program, &listed.command).to_owned()
}

/// Whether `title` has every word of `command`, one after the other. The title cmd sets has two
/// spaces after the program, and npm's leaves out a `--`.
fn says(title: &str, command: &str) -> bool {
    let words = |text| -> Vec<&str> {
        str::split_whitespace(text)
            .filter(|word| *word != "--")
            .collect()
    };
    let command = words(command);
    !command.is_empty()
        && words(title)
            .windows(command.len())
            .any(|said| said == command)
}

/// `command` without the name of its `program` where it begins with that.
fn beside<'a>(program: &str, command: &'a str) -> &'a str {
    match command.strip_prefix(program) {
        Some(rest) if rest.is_empty() || rest.starts_with(' ') => rest.trim_start(),
        _ => command,
    }
}

/// What a program outside the Session's terminals runs, less its name.
fn outside_command(holder: &Holder) -> &str {
    match (&holder.listed.program, &holder.listed.command) {
        (Some(program), Some(command)) if holder.place.is_none() => beside(program, command),
        _ => "",
    }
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

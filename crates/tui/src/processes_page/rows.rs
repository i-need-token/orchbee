//! The rows a report makes on one page, with what is worth saying about its machines. Services stand
//! under their Workspaces, the page's own first; what the snapshot does not hold yet has no
//! Workspace to stand under and follows with it.

use std::collections::HashSet;
use std::net::IpAddr;
use std::num::NonZeroU16;

use orchbee_client_exchange::time::Instant;
use orchbee_workbench_protocol::{
    ListedPortHolder, ListedProcess, ListedService, PortForward, PortHolderKind, ProcessesMachine,
    ProcessesMachineState, ProcessesReport, TerminalProcesses, WorkbenchPlacement,
};

use super::order::{memory, processor, started};
use super::values::{
    Below, Body, Listed, NamedTerminal, NamedWorkspace, Names, Note, NoteKind, Other, Process, Row,
    RowKey, Running, Service, Statement, Terminal,
};
use super::{Page, Source};
use crate::search_match::{SearchItem, match_search_item, search_terms};
use crate::terminal_text::sanitize_terminal_text;

/// What a person looks for: what begins with a number, a port or a process by its identifier, or
/// words that a row's numbers and texts hold between them.
enum Filter {
    None,
    Number(String),
    Words(Vec<Vec<char>>),
}

impl Filter {
    fn of(text: &str) -> Self {
        let text = text.trim();
        // A port is also written as addresses end, `:3000`.
        let number = text.strip_prefix(':').unwrap_or(text);
        if text.is_empty() {
            Self::None
        } else if !number.is_empty() && number.bytes().all(|byte| byte.is_ascii_digit()) {
            Self::Number(number.to_owned())
        } else {
            Self::Words(search_terms(text))
        }
    }

    const fn finds_all(&self) -> bool {
        matches!(self, Self::None)
    }

    fn matches(&self, numbers: &[u32], texts: &[&str]) -> bool {
        match self {
            Self::None => true,
            Self::Number(start) => numbers
                .iter()
                .any(|number| number.to_string().starts_with(start)),
            Self::Words(terms) => {
                let numbers: Vec<String> = numbers.iter().map(u32::to_string).collect();
                let aliases: Vec<&str> = numbers
                    .iter()
                    .map(String::as_str)
                    .chain(texts.iter().copied())
                    .collect();
                let item = SearchItem {
                    aliases: &aliases,
                    ..SearchItem::default()
                };
                match_search_item(&item, terms).is_some()
            }
        }
    }

    /// The whole port number it names.
    fn port(&self) -> Option<NonZeroU16> {
        match self {
            Self::Number(text) => text.parse().ok(),
            Self::None | Self::Words(_) => None,
        }
    }
}

pub(super) fn list(page: &Page, report: Option<&ProcessesReport>, source: Source<'_>) -> Listed {
    let build = Build {
        page,
        source,
        filter: Filter::of(page.filter()),
        machines: report.map_or(&[], ProcessesReport::machines),
    };
    let mut listed = match report {
        Some(ProcessesReport::Ports {
            services,
            forwards,
            others,
            ..
        }) => build.ports(services, forwards, others.as_deref()),
        Some(ProcessesReport::Processes { terminals, .. }) => build.processes(terminals),
        None => Listed::default(),
    };
    if report.is_none() && page.reading_shown(&WorkbenchPlacement::Local, source.now) {
        listed.notes.push(Note {
            machine: WorkbenchPlacement::Local,
            kind: NoteKind::Reading,
        });
    }
    listed
}

struct Build<'a> {
    page: &'a Page,
    source: Source<'a>,
    filter: Filter,
    machines: &'a [ProcessesMachine],
}

impl Build<'_> {
    const fn names(&self) -> &Names {
        self.source.names
    }

    const fn now(&self) -> Instant {
        self.source.now
    }

    /// What this window calls `machine`; nothing for this computer.
    fn machine_name(&self, machine: &WorkbenchPlacement) -> &str {
        machine
            .machine()
            .and_then(|machine| self.names().machines.get(machine))
            .map_or("", String::as_str)
    }

    fn unreachable(&self, machine: &WorkbenchPlacement) -> bool {
        self.machines.iter().any(|listed| {
            listed.machine == *machine
                && matches!(listed.state, ProcessesMachineState::Unreachable { .. })
        })
    }

    /// Adds the row of `key`, whose program runs on `machine`, and below it what more there is to
    /// say of it.
    fn add(&self, rows: &mut Vec<Row>, key: RowKey, body: Body, machine: &WorkbenchPlacement) {
        let stale = self.unreachable(machine);
        let forwarded = match &body {
            Body::Service(service) => service.forwarded.map(|local| Body::Forwarded {
                port: service.port,
                local,
            }),
            _ => None,
        };
        let outcome = self
            .page
            .outcome(&key, self.now())
            .map(|outcome| Body::Outcome {
                outcome,
                machine: machine.clone(),
            });
        let below = [(Below::Forwarded, forwarded), (Below::Outcome, outcome)]
            .into_iter()
            .filter_map(|(below, body)| {
                Some(Row {
                    key: RowKey::Below(Box::new(key.clone()), below),
                    body: body?,
                    ending: None,
                    stale,
                })
            })
            .collect::<Vec<_>>();
        rows.push(Row {
            ending: self.page.ending(&key, self.now()),
            key,
            body,
            stale,
        });
        rows.extend(below);
    }

    fn running(&self, started_at: u64, machine: &WorkbenchPlacement) -> Option<Running> {
        // What ran on a machine that cannot be reached may have ended since.
        if self.unreachable(machine) {
            return None;
        }
        let minutes = self.source.unix?.saturating_sub(started_at) / 60_000;
        Some(match minutes {
            0 => Running::JustStarted,
            1..=59 => Running::Minutes(minutes),
            60..=1_439 => Running::Hours(minutes / 60),
            _ => Running::Days(minutes / 1_440),
        })
    }

    /// What is worth saying about each machine; `lists` is whether something of it is listed.
    fn notes(&self, lists: impl Fn(&WorkbenchPlacement) -> bool) -> Vec<Note> {
        self.machines
            .iter()
            .filter_map(|machine| {
                let kind = match machine.state {
                    ProcessesMachineState::Reading {} => (!lists(&machine.machine)
                        && self.page.reading_shown(&machine.machine, self.now()))
                    .then_some(NoteKind::Reading)?,
                    ProcessesMachineState::Unreachable { reason } => NoteKind::Unreachable {
                        reason,
                        listed: lists(&machine.machine),
                    },
                    ProcessesMachineState::Unsupported {} => NoteKind::Unsupported,
                    ProcessesMachineState::Current {} if machine.partial => NoteKind::Partial,
                    ProcessesMachineState::Current {} => return None,
                };
                Some(Note {
                    machine: machine.machine.clone(),
                    kind,
                })
            })
            .collect()
    }

    /// Whether every machine was read, so that what is not listed is not there.
    fn read(&self) -> bool {
        self.machines
            .iter()
            .all(|machine| machine.state != ProcessesMachineState::Reading {})
    }

    fn ports(
        &self,
        services: &[ListedService],
        forwards: &[PortForward],
        others: Option<&[ListedPortHolder]>,
    ) -> Listed {
        let mut rows: Vec<Row> = Vec::new();
        for (index, workspace) in self.workspaces() {
            let mut own: Vec<(&ListedService, &NamedTerminal, Option<NonZeroU16>)> = services
                .iter()
                .filter_map(|service| {
                    let terminal = self.names().terminals.get(&service.presentation_id)?;
                    let local = forwards
                        .iter()
                        .find(|forward| {
                            Some(&forward.machine) == service.machine.machine()
                                && forward.port == service.port
                        })
                        .map(|forward| forward.local_port);
                    let shown = terminal.workspace == index
                        && self.finds_service(service, terminal, local, workspace);
                    shown.then_some((service, terminal, local))
                })
                .collect();
            if own.is_empty() {
                continue;
            }
            own.sort_by_key(|(service, ..)| service.port);
            heading(
                &mut rows,
                RowKey::Workspace(workspace.id.clone()),
                Body::Workspace {
                    name: workspace.name.clone(),
                    mark: elsewhere(&workspace.machine),
                    away: self.unreachable(&workspace.machine),
                },
            );
            for (service, terminal, local) in own {
                let mark = (service.machine != workspace.machine).then(|| service.machine.clone());
                self.service(&mut rows, service, terminal, mark, local);
            }
        }
        let nothing_listed = rows.is_empty();
        self.forwards(&mut rows, services, forwards);
        self.others(&mut rows, others);
        let statement = if self.filter.finds_all() {
            (nothing_listed && self.page.known).then_some(Statement::NoServices)
        } else {
            // A machine still being read may yet hold what is looked for.
            (rows.is_empty() && others.is_some() && self.read()).then(|| {
                self.filter
                    .port()
                    .map_or(Statement::NoMatches, Statement::FreePort)
            })
        };
        let unfiltered = if self.filter.finds_all() {
            Vec::new()
        } else {
            let whole = Build {
                filter: Filter::None,
                ..*self
            };
            whole.ports(services, forwards, others).rows
        };
        Listed {
            notes: self
                .notes(|placement| services.iter().any(|service| service.machine == *placement)),
            statement,
            rows,
            unfiltered,
        }
    }

    /// The Session's Workspaces, the page's own first, each with its place in the names.
    fn workspaces(&self) -> Vec<(usize, &NamedWorkspace)> {
        let mut workspaces: Vec<_> = self.names().workspaces.iter().enumerate().collect();
        // A stable sort: every other one stays in the sidebar's order.
        workspaces.sort_by_key(|(_, workspace)| Some(&workspace.id) != self.source.home);
        workspaces
    }

    fn finds_service(
        &self,
        service: &ListedService,
        terminal: &NamedTerminal,
        local: Option<NonZeroU16>,
        workspace: &NamedWorkspace,
    ) -> bool {
        let ports = [Some(service.port), local];
        let ports: Vec<u32> = ports.into_iter().flatten().map(number).collect();
        self.filter.matches(
            &ports,
            &[
                &service.program,
                &service.command,
                &workspace.name,
                &terminal.name,
                terminal.agent.as_deref().unwrap_or_default(),
                self.machine_name(&service.machine),
            ],
        )
    }

    fn service(
        &self,
        rows: &mut Vec<Row>,
        service: &ListedService,
        terminal: &NamedTerminal,
        mark: Option<WorkbenchPlacement>,
        forwarded: Option<NonZeroU16>,
    ) {
        let program = sanitize_terminal_text(&service.program).into_owned();
        let typed = if says(&terminal.name, &service.command) {
            String::new()
        } else {
            typed(&program, &sanitize_terminal_text(&service.command)).to_owned()
        };
        self.add(
            rows,
            RowKey::Service {
                machine: service.machine.clone(),
                port: service.port,
                process: service.process,
            },
            Body::Service(Box::new(Service {
                machine: service.machine.clone(),
                port: service.port,
                process: service.process,
                terminal: service.presentation_id.clone(),
                program,
                command: service.command.clone(),
                typed,
                title: terminal.name.clone(),
                running: self.running(service.started_at, &service.machine),
                mark,
                forwarded,
                only_at: only_at(&service.addresses),
                ends_terminal: service.ends_terminal,
            })),
            &service.machine,
        );
    }

    /// The forwards no listed service carries, so each can still be ended.
    fn forwards(&self, rows: &mut Vec<Row>, services: &[ListedService], forwards: &[PortForward]) {
        let carried = |forward: &PortForward| {
            services.iter().any(|service| {
                service.machine.machine() == Some(&forward.machine)
                    && service.port == forward.port
                    && self
                        .names()
                        .terminals
                        .contains_key(&service.presentation_id)
            })
        };
        let alone: Vec<&PortForward> = forwards
            .iter()
            .filter(|forward| {
                !carried(forward)
                    && self.filter.matches(
                        &[number(forward.port), number(forward.local_port)],
                        &[self
                            .names()
                            .machines
                            .get(&forward.machine)
                            .map_or("", String::as_str)],
                    )
            })
            .collect();
        if alone.is_empty() {
            return;
        }
        heading(rows, RowKey::Forwards, Body::Forwards);
        for forward in alone {
            let machine = WorkbenchPlacement::Machine(forward.machine.clone());
            self.add(
                rows,
                RowKey::Forward {
                    machine: forward.machine.clone(),
                    port: forward.port,
                },
                Body::Forward {
                    machine: machine.clone(),
                    port: forward.port,
                    local: forward.local_port,
                },
                &machine,
            );
        }
    }

    /// The other programs under their fold, which a filter opens for those it finds.
    fn others(&self, rows: &mut Vec<Row>, others: Option<&[ListedPortHolder]>) {
        let mut found: Vec<(&ListedPortHolder, Option<&NamedTerminal>)> = others
            .into_iter()
            .flatten()
            .filter_map(|holder| {
                let terminal = holder
                    .presentation_id
                    .as_ref()
                    .and_then(|id| self.names().terminals.get(id));
                let workspace = terminal.map_or("", |named| {
                    self.names().workspaces[named.workspace].name.as_str()
                });
                self.filter
                    .matches(
                        &[number(holder.port)],
                        &[
                            holder.program.as_deref().unwrap_or_default(),
                            holder.command.as_deref().unwrap_or_default(),
                            terminal.map_or("", |named| named.name.as_str()),
                            workspace,
                            self.machine_name(&holder.machine),
                        ],
                    )
                    .then_some((holder, terminal))
            })
            .collect();
        if found.is_empty() && !self.filter.finds_all() {
            return;
        }
        let open = self.page.fold(&RowKey::Others) == Some(true);
        heading(rows, RowKey::Others, Body::Others { open });
        if !open {
            return;
        }
        if found.is_empty() && others.is_some() {
            rows.push(plain(RowKey::NoOthers, Body::NoOthers));
        }
        found.sort_by_key(|(holder, _)| holder.port);
        let mut seen = HashSet::new();
        for (holder, terminal) in found {
            let key = RowKey::Other {
                machine: holder.machine.clone(),
                port: holder.port,
                pid: holder.pid,
                address: holder.addresses.first().cloned().unwrap_or_default(),
            };
            // Two holders that a machine names alike are one row to a person.
            if !seen.insert(key.clone()) {
                continue;
            }
            let named = holder.presentation_id.clone().zip(terminal);
            let program = holder
                .program
                .as_deref()
                .map(|program| sanitize_terminal_text(program).into_owned());
            let runs = program
                .as_deref()
                .zip(holder.command.as_deref())
                .filter(|_| holder.kind == PortHolderKind::Outside)
                .map(|(program, command)| {
                    typed(program, &sanitize_terminal_text(command)).to_owned()
                });
            self.add(
                rows,
                key,
                Body::Other(Other {
                    port: holder.port,
                    program,
                    kind: holder.kind,
                    pid: holder.pid,
                    mark: elsewhere(&holder.machine),
                    terminal: named.map(|(id, named)| (id, named.name.clone())),
                    typed: runs.unwrap_or_default(),
                }),
                &holder.machine,
            );
        }
    }

    fn processes(&self, terminals: &[TerminalProcesses]) -> Listed {
        let mut rows = Vec::new();
        for id in self.page.order.terminals() {
            let (Some(terminal), Some(named)) = (
                terminals
                    .iter()
                    .find(|terminal| terminal.presentation_id == *id),
                self.names().terminals.get(id),
            ) else {
                continue;
            };
            let workspace = &self.names().workspaces[named.workspace].name;
            // A terminal the filter names shows whole; else what it finds of its processes.
            let whole = self.filter.matches(
                &[],
                &[
                    &named.name,
                    named.agent.as_deref().unwrap_or_default(),
                    workspace,
                    self.machine_name(&terminal.machine),
                ],
            );
            let found: Vec<&ListedProcess> = self
                .page
                .order
                .processes(id)
                .iter()
                .filter_map(|reference| {
                    terminal
                        .processes
                        .iter()
                        .find(|process| process.process == *reference)
                })
                .filter(|process| whole || self.finds_process(process))
                .collect();
            if found.is_empty() {
                continue;
            }
            let key = RowKey::Terminal(id.clone());
            let open = self.page.fold(&key) == Some(true);
            self.add(
                &mut rows,
                key,
                Body::Terminal(Terminal {
                    id: id.clone(),
                    name: named.name.clone(),
                    agent: named.agent.clone(),
                    workspace: workspace.clone(),
                    mark: elsewhere(&terminal.machine),
                    // An Agent's title says what it works on.
                    runs: named
                        .agent
                        .is_none()
                        .then(|| shell_runs(&terminal.processes))
                        .flatten()
                        .filter(|command| !says(&named.name, command))
                        .map(|command| sanitize_terminal_text(command.trim()).into_owned())
                        .unwrap_or_default(),
                    processor: processor(&terminal.processes),
                    memory: memory(&terminal.processes),
                    running: self.running(started(&terminal.processes), &terminal.machine),
                    open,
                }),
                &terminal.machine,
            );
            for process in found.into_iter().filter(|_| open) {
                self.process(&mut rows, terminal, process);
            }
        }
        let statement = if !rows.is_empty() {
            None
        } else if self.filter.finds_all() {
            self.page.known.then_some(Statement::NoTerminals)
        } else {
            self.read().then_some(Statement::NoMatches)
        };
        Listed {
            notes: self.notes(|placement| {
                terminals
                    .iter()
                    .any(|terminal| terminal.machine == *placement)
            }),
            statement,
            rows,
            unfiltered: Vec::new(),
        }
    }

    fn finds_process(&self, process: &ListedProcess) -> bool {
        let numbers: Vec<u32> = std::iter::once(process.process.pid)
            .chain(process.ports.iter().copied().map(number))
            .collect();
        self.filter
            .matches(&numbers, &[&process.program, &process.command])
    }

    fn process(&self, rows: &mut Vec<Row>, terminal: &TerminalProcesses, process: &ListedProcess) {
        let program = sanitize_terminal_text(&process.program).into_owned();
        self.add(
            rows,
            RowKey::Process {
                machine: terminal.machine.clone(),
                process: process.process,
            },
            Body::Process(Box::new(Process {
                machine: terminal.machine.clone(),
                process: process.process,
                terminal: terminal.presentation_id.clone(),
                typed: typed(&program, &sanitize_terminal_text(&process.command)).to_owned(),
                program,
                command: process.command.clone(),
                processor: process.processor,
                memory: process.memory,
                running: self.running(process.started_at, &terminal.machine),
                ports: process.ports.clone(),
                agent: process.agent,
                ends_terminal: process.ends_terminal,
            })),
            &terminal.machine,
        );
    }
}

/// A row that is about no program.
const fn plain(key: RowKey, body: Body) -> Row {
    Row {
        key,
        body,
        ending: None,
        stale: false,
    }
}

/// Adds a heading, an empty line above it unless it is the first.
fn heading(rows: &mut Vec<Row>, key: RowKey, body: Body) {
    if !rows.is_empty() {
        rows.push(plain(RowKey::Gap(Box::new(key.clone())), Body::Gap));
    }
    rows.push(plain(key, body));
}

fn number(port: NonZeroU16) -> u32 {
    u32::from(port.get())
}

/// The first of `addresses`, when none of them is one `localhost` reaches on its own machine.
fn only_at(addresses: &[String]) -> Option<String> {
    let local = |address: &String| {
        address
            .parse::<IpAddr>()
            .is_ok_and(|address| address.is_loopback() || address.is_unspecified())
    };
    addresses
        .first()
        .filter(|_| !addresses.iter().any(local))
        .cloned()
}

/// Whether the title of a terminal says `command` already, as a shell's does while the command runs
/// in it. Only whole words count, and they are compared alone: `cmd` writes two blanks after the
/// program, and npm leaves out a `--` of its own.
fn says(title: &str, command: &str) -> bool {
    let words = |text| {
        str::split_whitespace(text)
            .filter(|word| *word != "--")
            .collect::<Vec<_>>()
    };
    let (said, wanted) = (words(title), words(command));
    wanted.is_empty() || said.windows(wanted.len()).any(|words| words == wanted)
}

/// The command that the first of a terminal's processes runs, as a shell does, where that is one.
fn shell_runs(processes: &[ListedProcess]) -> Option<&str> {
    let first = sole(processes.iter().filter(|process| {
        process
            .parent
            .is_none_or(|parent| processes.iter().all(|one| one.process.pid != parent))
    }))?;
    let running = sole(
        processes
            .iter()
            .filter(|process| process.parent == Some(first.process.pid)),
    )?;
    Some(&running.command)
}

/// The one of `items`, where there is no other.
fn sole<T>(mut items: impl Iterator<Item = T>) -> Option<T> {
    items.next().filter(|_| items.next().is_none())
}

/// `machine`, when it is not this computer.
fn elsewhere(machine: &WorkbenchPlacement) -> Option<WorkbenchPlacement> {
    machine.machine().is_some().then(|| machine.clone())
}

/// What a row says of `command` after `program`: all of it, or only what follows the program's own
/// name, as a file or quoted, which the row says already.
fn typed<'a>(program: &str, command: &'a str) -> &'a str {
    let command = command.trim();
    let after = |text: &'a str, name: &str| {
        text.get(..name.len())
            .filter(|start| start.eq_ignore_ascii_case(name))
            .map(|_| &text[name.len()..])
    };
    let Some(rest) = after(command, program) else {
        return command;
    };
    let rest = after(rest, ".exe").unwrap_or(rest);
    let rest = rest.strip_prefix('"').unwrap_or(rest);
    if rest.is_empty() || rest.starts_with(char::is_whitespace) {
        rest.trim_start()
    } else {
        command
    }
}

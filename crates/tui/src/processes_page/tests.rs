//! What a person would only notice as a slip: a row that moved away under the cursor or the eye,
//! and a number typed into the filter that means something else than a port.

use super::values::{NamedTerminal, NamedWorkspace, NoteKind, Statement};
use super::*;
use orchbee_workbench_protocol::{
    ListedPortHolder, ListedProcess, ListedService, PortHolderKind, ProcessReference,
    ProcessesMachine, ServiceStarter, TerminalPresentationId, TerminalProcesses,
};
use std::num::NonZeroU16;

fn terminal(seed: u32) -> TerminalPresentationId {
    TerminalPresentationId::parse(&format!("{seed:032x}")).unwrap()
}

fn names() -> Names {
    Names {
        workspaces: vec![NamedWorkspace {
            id: WorkbenchWorkspaceId::parse(&format!("{:032x}", 1)).unwrap(),
            name: "web".into(),
            machine: WorkbenchPlacement::Local,
        }],
        terminals: (1..=4)
            .map(|seed| {
                let named = NamedTerminal {
                    workspace: 0,
                    name: format!("terminal {seed}"),
                    agent: None,
                };
                (terminal(seed), named)
            })
            .collect(),
        machines: HashMap::new(),
    }
}

fn machines(state: ProcessesMachineState) -> Vec<ProcessesMachine> {
    vec![ProcessesMachine {
        machine: WorkbenchPlacement::Local,
        state,
        partial: false,
    }]
}

fn port(port: u16) -> NonZeroU16 {
    NonZeroU16::new(port).unwrap()
}

fn service(number: u16) -> ListedService {
    ListedService {
        machine: WorkbenchPlacement::Local,
        presentation_id: terminal(1),
        starter: ServiceStarter::Terminal,
        port: port(number),
        addresses: vec!["127.0.0.1".into()],
        process: ProcessReference {
            pid: u32::from(number),
            created: 1,
        },
        program: "node".into(),
        command: "node server.js 3000".into(),
        started_at: 1,
        ends_terminal: false,
    }
}

fn ports(numbers: &[u16], others: Option<&[u16]>) -> ProcessesReport {
    ProcessesReport::Ports {
        machines: machines(ProcessesMachineState::Current {}),
        services: numbers.iter().copied().map(service).collect(),
        forwards: Vec::new(),
        others: others.map(|others| {
            others
                .iter()
                .map(|number| ListedPortHolder {
                    machine: WorkbenchPlacement::Local,
                    kind: PortHolderKind::Outside,
                    port: port(*number),
                    addresses: vec!["0.0.0.0".into()],
                    pid: Some(u32::from(*number)),
                    program: Some("postgres".into()),
                    command: Some("postgres -D data".into()),
                    presentation_id: None,
                })
                .collect()
        }),
    }
}

/// One process of `megabytes` in each terminal, by its seed.
fn processes(memory: &[(u32, u64)]) -> ProcessesReport {
    ProcessesReport::Processes {
        machines: machines(ProcessesMachineState::Current {}),
        terminals: memory
            .iter()
            .map(|(seed, megabytes)| TerminalProcesses {
                machine: WorkbenchPlacement::Local,
                presentation_id: terminal(*seed),
                processes: vec![ListedProcess {
                    process: ProcessReference {
                        pid: *seed,
                        created: 1,
                    },
                    parent: None,
                    program: "node".into(),
                    command: "node".into(),
                    processor: Some(0),
                    memory: megabytes * 1024 * 1024,
                    started_at: 1,
                    ports: Vec::new(),
                    agent: false,
                    ends_terminal: true,
                }],
            })
            .collect(),
    }
}

struct Sheet {
    page: Page,
    names: Names,
    now: Instant,
}

impl Sheet {
    fn new(height: u16) -> Self {
        let mut page = Page::default();
        page.note_shown(Rect::new(0, 0, 80, height));
        Self {
            page,
            names: names(),
            now: Instant::now(),
        }
    }

    fn read(&mut self, report: &ProcessesReport) {
        self.page.refresh(
            report.view(),
            Source {
                report: Some(report),
                names: &self.names,
                home: None,
                engaged: false,
                now: self.now,
                unix: Some(60_000),
            },
        );
    }

    fn cursor_port(&self) -> Option<u16> {
        match self.page.cursor()? {
            RowKey::Service { port, .. } | RowKey::Other { port, .. } => Some(port.get()),
            _ => None,
        }
    }

    /// The seeds of the terminals in the order the page shows them.
    fn order(&self) -> Vec<TerminalPresentationId> {
        let rows = &self.page.listed().rows;
        rows.iter()
            .filter_map(|row| match &row.key {
                RowKey::Terminal(terminal) => Some(terminal.clone()),
                _ => None,
            })
            .collect()
    }

    fn listed_ports(&self) -> Vec<u16> {
        let rows = &self.page.listed().rows;
        rows.iter()
            .filter_map(|row| match &row.key {
                RowKey::Service { port, .. } | RowKey::Other { port, .. } => Some(port.get()),
                _ => None,
            })
            .collect()
    }
}

#[test]
fn terminals_change_places_only_for_a_clear_lead_and_never_under_a_hand() {
    let mut sheet = Sheet::new(10);
    sheet.read(&processes(&[(1, 300), (2, 200), (3, 100)]));
    let before = vec![terminal(1), terminal(2), terminal(3)];
    assert_eq!(sheet.order(), before);
    // Four percent ahead is noise.
    sheet.read(&processes(&[(1, 200), (2, 208), (3, 100)]));
    assert_eq!(sheet.order(), before);
    sheet.page.step(1);
    sheet.page.touch(sheet.now);
    let changed = processes(&[(1, 200), (2, 400), (3, 900)]);
    sheet.read(&changed);
    assert_eq!(sheet.order(), before, "a person just used the list");
    let free = sheet.page.deadline(sheet.now).unwrap();
    sheet.now = free;
    sheet.read(&changed);
    assert_eq!(sheet.order(), [terminal(3), terminal(2), terminal(1)]);
    assert_eq!(sheet.page.cursor(), Some(&RowKey::Terminal(terminal(2))));
}

#[test]
fn the_cursor_and_the_first_shown_row_stay_on_what_they_name() {
    let mut sheet = Sheet::new(3);
    let many: Vec<u16> = (10..30).map(|number| number * 100).collect();
    sheet.read(&ports(&many, None));
    sheet.page.step(12);
    assert_eq!(sheet.cursor_port(), Some(2200));
    let shown = |sheet: &Sheet| sheet.page.listed().rows[sheet.page.offset()].key.clone();
    let first = shown(&sheet);
    // Two services start before what is on screen, and one ends there.
    let changed: Vec<u16> = [900, 950]
        .into_iter()
        .chain(many.iter().copied().filter(|number| *number != 1100))
        .collect();
    sheet.read(&ports(&changed, None));
    assert_eq!(shown(&sheet), first);
    assert_eq!(sheet.cursor_port(), Some(2200));
    // The service under the cursor ends: the one after it takes its place.
    let ended: Vec<u16> = changed
        .into_iter()
        .filter(|number| *number != 2200)
        .collect();
    sheet.read(&ports(&ended, None));
    assert_eq!(sheet.cursor_port(), Some(2300));
}

#[test]
fn a_number_finds_the_ports_that_begin_with_it_and_says_when_a_whole_one_is_free() {
    let mut sheet = Sheet::new(10);
    let filtered = |sheet: &mut Sheet, text: &str| {
        sheet.page.clear_filter();
        sheet.page.edit_filter();
        sheet.page.paste(text);
        assert!(sheet.page.wants_others(), "every program is looked through");
        // The command of each service names 3000 as well.
        sheet.read(&ports(&[3001, 5173], Some(&[30_010, 5432])));
    };
    sheet.read(&ports(&[3001, 5173], None));
    filtered(&mut sheet, "300");
    assert_eq!(sheet.listed_ports(), [3001, 30_010]);
    filtered(&mut sheet, "3000");
    assert!(sheet.page.listed().rows.is_empty());
    assert_eq!(
        sheet.page.listed().statement,
        Some(Statement::FreePort(port(3000)))
    );
    filtered(&mut sheet, "postgres 54");
    assert_eq!(sheet.listed_ports(), [5432]);
}

/// A port is called free only once every machine was read.
#[test]
fn nothing_is_called_free_while_a_machine_is_still_read() {
    let mut sheet = Sheet::new(10);
    sheet.read(&ports(&[], None));
    sheet.page.edit_filter();
    sheet.page.paste("3000");
    let mut report = ports(&[], Some(&[]));
    if let ProcessesReport::Ports { machines, .. } = &mut report {
        machines[0].state = ProcessesMachineState::Reading {};
    }
    sheet.read(&report);
    assert_eq!(sheet.page.listed().statement, None);
    sheet.now += READING_SHOWN;
    sheet.read(&report);
    assert!(matches!(
        sheet.page.listed().notes[..],
        [super::values::Note {
            kind: NoteKind::Reading,
            ..
        }]
    ));
}

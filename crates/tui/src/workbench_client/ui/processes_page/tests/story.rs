//! One Session a page is drawn over: two Workspaces of this computer and one on the machine `mac`,
//! with Agents, services and forwarded ports, through the whole shell.

use super::super::super::test_support::snapshot;
use super::super::super::tests::no_server::NoServer;
use super::super::super::{DrawReceipt, WorkbenchClientUi};
use crate::client_view::{ClientActionDisposition, ClientView, Modifiers};
use crate::localization::Locale;
use crate::machine_overview::{Context, Observation};
use crate::machine_picker::Choice;
use crate::machines::{Draft, Profile, ProfileId};
use crate::terminal_input::{
    MouseAction, MouseButton, MouseEvent, PointerProbe, SurfaceAction, TabAction,
    TerminalInputPort, TerminalInputUnavailable,
};
use crate::time::{Clock, TestClock};
use crate::tui_hit_map::{FrameHitMap, HitMapBuilder, HitTarget};
use crate::tui_pointer::PointerState;
use crate::tui_theme::Theme;
use crate::workbench_client::input::{TabDragSource, TabDrop};
use crate::workbench_client::mailbox::test_support::BlockOn;
use crate::workbench_client::mailbox::{CommandMailbox, EventDeadline};
use crate::workbench_client::ui::WorkerEvent;
use crate::workbench_projection::{ClientContextLocation, ClientContextTarget};
use orchbee_client_server_protocol::Geometry;
use orchbee_machine_protocol::hub::MachineStateName;
use orchbee_workbench_protocol::{
    AreaNode, Directory, FloatingArea, ListedProcess, ListedService, Panel, PanelContent,
    PanelNode, PanelOrientation, PanelSlot, PortForward, Presentation, PresentationBinding,
    ProcessReference, ProcessesContent, ProcessesMachine, ProcessesMachineState, ProcessesReport,
    ProcessesView, Project, ServiceStarter, SessionId, Snapshot, Tab, TerminalContext, TerminalId,
    TerminalPresentationId, TerminalProcesses, WorkbenchContentId, WorkbenchDirectoryId,
    WorkbenchDirectoryPath, WorkbenchMachineId, WorkbenchPanelId, WorkbenchPanelSlotId,
    WorkbenchPlacement, WorkbenchProjectId, WorkbenchRevision, WorkbenchSplitId, WorkbenchTabId,
    WorkbenchTerminalContextId, WorkbenchWorkspaceId, WorkerId, Workspace, WorkspaceLayout,
};
use ratatui::{Terminal, backend::TestBackend};
use std::num::NonZeroU16;
use std::rc::Rc;
use std::sync::Arc;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;

/// The clock of the story starts well after what runs in it did.
const NOW: u64 = 1_766_400_000_000;
const MINUTE: u64 = 60_000;

/// The terminals of the story by the seed of their Presentation.
const LOGIN: u64 = 300;
const DEV: u64 = 310;
const NOTEBOOK: u64 = 320;
const DOCS: u64 = 330;
const INVOICES: u64 = 340;
const GRADLE: u64 = 350;

/// The Area of Tabs the floating window shows.
const FLOATING: u64 = 131;

fn id(seed: u64) -> String {
    format!("{seed:032x}")
}

fn port(port: u16) -> NonZeroU16 {
    NonZeroU16::new(port).unwrap()
}

fn mac() -> WorkbenchMachineId {
    WorkbenchMachineId::parse(&id(9_000)).unwrap()
}

fn on_mac() -> WorkbenchPlacement {
    WorkbenchPlacement::Machine(mac())
}

fn content() -> WorkbenchContentId {
    WorkbenchContentId::parse(&id(400)).unwrap()
}

/// How the page sits in its Workspace.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Place {
    /// Alone in its Tab.
    Tab,
    /// In the left half of a Tab, beside a terminal.
    Split,
    /// Alone in the floating window, over a terminal.
    Floating,
}

fn presentation(seed: u64, label: &str) -> Presentation {
    Presentation {
        new_conversation: None,
        machine: None,
        custom_label: None,
        label: label.into(),
        presentation_id: TerminalPresentationId::parse(&id(seed)).unwrap(),
        binding: Some(PresentationBinding {
            terminal_id: TerminalId::parse(&id(seed + 1)).unwrap(),
            worker_id: WorkerId::parse(&id(seed + 2)).unwrap(),
        }),
        launch_failure: None,
        agent_draft: None,
        agent_not_resumed: None,
        agent_start_failure: None,
        launch_program: None,
        conversation_title: None,
    }
}

fn terminal(seed: u64, label: &str) -> Tab {
    Tab {
        machine: None,
        automatic_label: false,
        group_id: None,
        pinned: false,
        label: label.into(),
        tab_id: WorkbenchTabId::parse(&id(seed + 3)).unwrap(),
        root: PanelNode::terminal_panel(
            WorkbenchPanelId::parse(&id(seed + 4)).unwrap(),
            presentation(seed, label),
            Vec::new(),
        ),
    }
}

/// A terminal whose Tab goes by what the Agent in it says it works on.
fn agent(seed: u64, program: &str) -> Tab {
    Tab {
        automatic_label: true,
        ..terminal(seed, program)
    }
}

fn page(view: ProcessesView, place: Place) -> Tab {
    let panel = PanelNode::Panel(Panel {
        content: PanelContent::Processes(ProcessesContent {
            content_id: content(),
            view,
        }),
        panel_id: WorkbenchPanelId::parse(&id(401)).unwrap(),
    });
    let slot = |node, seed| PanelSlot {
        node,
        slot_id: WorkbenchPanelSlotId::parse(&id(seed)).unwrap(),
    };
    Tab {
        machine: None,
        automatic_label: true,
        group_id: None,
        pinned: false,
        label: "Ports & Processes".into(),
        tab_id: WorkbenchTabId::parse(&id(402)).unwrap(),
        root: match place {
            Place::Tab | Place::Floating => panel,
            Place::Split => PanelNode::Split {
                ratio: orchbee_workbench_protocol::WorkbenchSplitRatio::default(),
                children: Box::new([slot(panel, 403), slot(terminal(410, "zsh").root, 404)]),
                orientation: PanelOrientation::Horizontal,
                split_id: WorkbenchSplitId::parse(&id(405)).unwrap(),
            },
        },
    }
}

fn session(view: ProcessesView, place: Place) -> Snapshot {
    let mut session = snapshot(0, 1);
    session.terminal_contexts.clear();
    let project = |seed, label: &str| Project {
        label: label.into(),
        project_id: WorkbenchProjectId::parse(&id(seed)).unwrap(),
    };
    session.navigation.projects = vec![project(500, "orchbee"), project(501, "billing")];
    let directory = |seed, path: &str, machine| Directory {
        directory_id: WorkbenchDirectoryId::parse(&id(seed)).unwrap(),
        worker_id: WorkerId::parse(&id(seed + 1)).unwrap(),
        path: WorkbenchDirectoryPath::parse(path).unwrap(),
        machine,
    };
    session.navigation.directories = vec![
        directory(510, "C:/code/orchbee-worktrees/feat-ports-page", None),
        directory(520, "C:/code/orchbee-docs", None),
        directory(530, "/Users/dev/billing-api", Some(mac())),
    ];
    let workspace = |seed: u64, label: &str, project: u64, directory: u64| Workspace {
        layout: None,
        terminal_directory: None,
        automatic_label: false,
        workspace_id: WorkbenchWorkspaceId::parse(&id(seed)).unwrap(),
        terminal_context_id: WorkbenchTerminalContextId::parse(&id(seed + 1)).unwrap(),
        project_id: Some(WorkbenchProjectId::parse(&id(project)).unwrap()),
        primary_directory_id: Some(WorkbenchDirectoryId::parse(&id(directory)).unwrap()),
        label: label.into(),
    };
    session.navigation.workspaces = vec![
        workspace(100, "feat-ports-page", 500, 510),
        workspace(110, "docs", 500, 520),
        workspace(120, "billing-api", 501, 530),
    ];
    let context = |seed: u64, tabs| TerminalContext {
        groups: Vec::new(),
        terminal_context_id: WorkbenchTerminalContextId::parse(&id(seed)).unwrap(),
        tabs,
    };
    let mut notebook = terminal(NOTEBOOK, "notebook");
    notebook.machine = Some(on_mac());
    let mut tabs = vec![
        page(view, place),
        agent(LOGIN, "claude"),
        terminal(DEV, "npm run api"),
        notebook,
    ];
    if place == Place::Floating {
        session
            .terminal_contexts
            .push(context(FLOATING, vec![tabs.remove(0)]));
        let area = |seed| WorkbenchTerminalContextId::parse(&id(seed)).unwrap();
        session.navigation.workspaces[0].layout = Some(WorkspaceLayout {
            floating: vec![FloatingArea::Tabs {
                terminal_context_id: area(FLOATING),
                raised: false,
            }],
            root: AreaNode::Tabs {
                terminal_context_id: area(101),
            },
        });
    }
    session.terminal_contexts.extend([
        context(101, tabs),
        context(
            111,
            vec![terminal(
                DOCS,
                "Command Prompt - python -m http.server 4321",
            )],
        ),
        context(
            121,
            vec![agent(INVOICES, "codex"), terminal(GRADLE, "gradle")],
        ),
    ]);
    session
}

fn service(
    machine: WorkbenchPlacement,
    seed: u64,
    (number, program, command): (u16, &str, &str),
    minutes: u64,
) -> ListedService {
    ListedService {
        machine,
        presentation_id: TerminalPresentationId::parse(&id(seed)).unwrap(),
        starter: if matches!(seed, LOGIN | INVOICES) {
            ServiceStarter::Agent
        } else {
            ServiceStarter::Terminal
        },
        port: port(number),
        addresses: vec!["127.0.0.1".into()],
        process: ProcessReference {
            pid: u32::from(number) + 1,
            created: 1,
        },
        program: program.into(),
        command: command.into(),
        started_at: NOW - minutes * MINUTE,
        ends_terminal: false,
    }
}

fn services() -> Vec<ListedService> {
    let local = || WorkbenchPlacement::Local;
    let mut listed = vec![
        service(local(), DEV, (3000, "api.mjs", "npm run api"), 134),
        service(
            local(),
            DOCS,
            (4321, "http.server", "python -m http.server 4321"),
            4_400,
        ),
        service(local(), LOGIN, (5173, "vite", "vite --port 5173"), 12),
        service(
            local(),
            LOGIN,
            (
                6006,
                "storybook",
                "storybook dev --port 6006 --ci --no-open --quiet",
            ),
            0,
        ),
        service(
            on_mac(),
            INVOICES,
            (3000, "rails", "rails server -p 3000"),
            47,
        ),
        service(
            on_mac(),
            GRADLE,
            (8080, "java", "java -jar build/libs/billing.jar"),
            190,
        ),
        service(on_mac(), NOTEBOOK, (8888, "jupyter-lab", "jupyter-lab"), 25),
    ];
    // The service is what its terminal was started with.
    listed[1].ends_terminal = true;
    listed
}

fn forwards() -> Vec<PortForward> {
    vec![
        PortForward {
            machine: mac(),
            port: port(3000),
            local_port: port(3001),
        },
        PortForward {
            machine: mac(),
            port: port(9229),
            local_port: port(9229),
        },
    ]
}

fn machines(states: [ProcessesMachineState; 2]) -> Vec<ProcessesMachine> {
    let [local, remote] = states;
    vec![
        ProcessesMachine {
            machine: WorkbenchPlacement::Local,
            state: local,
            partial: false,
        },
        ProcessesMachine {
            machine: on_mac(),
            state: remote,
            partial: false,
        },
    ]
}

pub(super) fn current() -> [ProcessesMachineState; 2] {
    [
        ProcessesMachineState::Current {},
        ProcessesMachineState::Current {},
    ]
}

pub(super) fn ports(states: [ProcessesMachineState; 2]) -> ProcessesReport {
    ProcessesReport::Ports {
        machines: machines(states),
        services: services(),
        forwards: forwards(),
        others: None,
    }
}

fn process(
    pid: u32,
    parent: Option<u32>,
    (program, command): (&str, &str),
    (processor, megabytes): (Option<u32>, u64),
    minutes: u64,
) -> ListedProcess {
    ListedProcess {
        process: ProcessReference { pid, created: 1 },
        parent,
        program: program.into(),
        command: command.into(),
        processor,
        memory: megabytes * 1024 * 1024,
        started_at: NOW - minutes * MINUTE,
        ports: Vec::new(),
        agent: false,
        ends_terminal: false,
    }
}

pub(super) fn processes(states: [ProcessesMachineState; 2]) -> ProcessesReport {
    let of = |machine, seed, processes| TerminalProcesses {
        machine,
        presentation_id: TerminalPresentationId::parse(&id(seed)).unwrap(),
        processes,
    };
    let shell = |pid, command: &str| ListedProcess {
        ends_terminal: true,
        ..process(pid, None, (command, command), (Some(0), 9), 400)
    };
    let serves = |mut process: ListedProcess, number: u16| {
        process.ports = vec![port(number)];
        process
    };
    let agent = |process: ListedProcess| ListedProcess {
        agent: true,
        ..process
    };
    let local = || WorkbenchPlacement::Local;
    ProcessesReport::Processes {
        machines: machines(states),
        terminals: vec![
            of(
                local(),
                LOGIN,
                vec![
                    shell(700, "pwsh"),
                    agent(process(
                        701,
                        Some(700),
                        ("claude", "claude --continue"),
                        (Some(123), 412),
                        180,
                    )),
                    process(
                        702,
                        Some(701),
                        ("rust-analyzer", "rust-analyzer --log-file C:/tmp/ra.log"),
                        (Some(3_406), 2_970),
                        176,
                    ),
                    serves(
                        process(
                            703,
                            Some(701),
                            ("vite", "vite --port 5173"),
                            (Some(21), 184),
                            12,
                        ),
                        5173,
                    ),
                    serves(
                        process(
                            704,
                            Some(701),
                            (
                                "storybook",
                                "storybook dev --port 6006 --ci --no-open --quiet",
                            ),
                            (None, 236),
                            0,
                        ),
                        6006,
                    ),
                ],
            ),
            of(
                local(),
                DEV,
                vec![
                    shell(710, "pwsh"),
                    process(712, Some(710), ("npm", "npm run api"), (Some(0), 41), 134),
                    serves(
                        process(
                            711,
                            Some(712),
                            ("api.mjs", "node api.mjs"),
                            (Some(8), 96),
                            134,
                        ),
                        3000,
                    ),
                ],
            ),
            of(
                local(),
                DOCS,
                vec![serves(
                    ListedProcess {
                        ends_terminal: true,
                        ..process(
                            720,
                            None,
                            ("http.server", "python -m http.server 4321"),
                            (Some(0), 143),
                            4_400,
                        )
                    },
                    4321,
                )],
            ),
            of(
                on_mac(),
                INVOICES,
                vec![
                    shell(730, "zsh"),
                    agent(process(
                        731,
                        Some(730),
                        ("codex", "codex"),
                        (Some(46), 208),
                        90,
                    )),
                    serves(
                        process(
                            732,
                            Some(731),
                            ("rails", "rails server -p 3000"),
                            (Some(112), 331),
                            47,
                        ),
                        3000,
                    ),
                ],
            ),
            of(
                on_mac(),
                GRADLE,
                vec![
                    shell(740, "zsh"),
                    serves(
                        process(
                            741,
                            Some(740),
                            ("java", "java -jar build/libs/billing.jar"),
                            (Some(874), 1_340),
                            190,
                        ),
                        8080,
                    ),
                ],
            ),
            of(on_mac(), NOTEBOOK, vec![shell(750, "zsh")]),
        ],
    }
}

/// The Area of Tabs the layout holds under the floating window.
pub(super) fn layout_area() -> WorkbenchTerminalContextId {
    WorkbenchTerminalContextId::parse(&id(101)).unwrap()
}

/// What a frame showed.
pub(super) struct Frame {
    pub(super) terminal: Terminal<TestBackend>,
    map: FrameHitMap,
}

impl Frame {
    /// The frame's rows as a person reads them.
    pub(super) fn text(&self) -> String {
        let buffer = self.terminal.backend().buffer();
        let mut text = String::new();
        for y in 0..buffer.area.height {
            let mut x = 0;
            while x < buffer.area.width {
                let symbol = buffer[(x, y)].symbol();
                text.push_str(symbol);
                let columns = crate::terminal_text::display_width(symbol).max(1);
                x = x.saturating_add(u16::try_from(columns).unwrap_or(u16::MAX));
            }
            text.push('\n');
        }
        text
    }
}

/// The window as a drag of the page's Tab meets it, which keeps where the Tab would go.
struct DropPort<'a> {
    ui: &'a mut WorkbenchClientUi,
    place: Option<TabDrop>,
}

impl TerminalInputPort for DropPort<'_> {
    fn forward(&mut self, _: &[u8]) -> Result<(), TerminalInputUnavailable> {
        panic!("a drag types nothing")
    }

    fn pointer_probe(&mut self) -> PointerProbe {
        self.ui.pointer_probe()
    }

    fn tab_drag_source(&mut self) -> Option<TabDragSource> {
        self.ui.tab_drag_source()
    }

    fn surface_action(&mut self, action: SurfaceAction<'_>) -> Option<ClientActionDisposition> {
        if let SurfaceAction::Tabs(TabAction::Relocate { destination, .. }) = action {
            self.place = Some(destination.clone());
        }
        None
    }
}

/// The page over its Session, with the window it is drawn in.
pub(super) struct Story {
    ui: WorkbenchClientUi,
    view: ClientView,
    clock: TestClock,
    size: (u16, u16),
}

impl Story {
    pub(super) fn new(view: ProcessesView, place: Place) -> Self {
        let elapsed = Arc::new(AtomicU64::new(0));
        let clock = TestClock::new(Arc::clone(&elapsed));
        let monotonic = clock.clone();
        let clocks = Clock::new(
            move || monotonic.now(),
            move || Some(NOW + elapsed.load(Ordering::SeqCst)),
        );
        let mailbox = Arc::new(CommandMailbox::new(
            10,
            Geometry::new(120, 36, 8, 16).unwrap(),
        ));
        let mut ui = WorkbenchClientUi::new(Arc::clone(&mailbox), clocks);
        let session = session(view, place);
        let area = if place == Place::Floating {
            FLOATING
        } else {
            101
        };
        let shown = ClientContextLocation::Workspace {
            workspace_id: WorkbenchWorkspaceId::parse(&id(100)).unwrap(),
            terminal_context_id: WorkbenchTerminalContextId::parse(&id(area)).unwrap(),
        };
        let wait = mailbox
            .publish_event_before(
                WorkerEvent::Bootstrap {
                    selection: None,
                    cache: crate::workbench_projection::project_native_context_tabs(
                        &session, &shown,
                    )
                    .unwrap(),
                },
                EventDeadline::Startup(clock.now() + crate::workbench_state::OPERATION_TOTAL),
                &clock,
            )
            .block_on()
            .unwrap();
        ui.tick();
        assert!(mailbox.take_deposited_reply(&wait).unwrap().is_some());
        if place == Place::Floating {
            // The box a window shows the floating Area in, once it has taken the layout on.
            let state = ui.state.as_mut().unwrap();
            state.inherit_floating_memory(Default::default());
        }
        ui.set_agent_board_origin(Rc::new(NoServer::serving(&[
            orchbee_connection_handshake::WORKBENCH_AREAS,
            orchbee_connection_handshake::WORKBENCH_WEB_PAGES,
            orchbee_connection_handshake::WORKBENCH_PROCESSES,
        ])));
        let mut story = Self {
            ui,
            view: ClientView::new(120),
            clock,
            size: (120, 36),
        };
        story.list_places(&session);
        story
    }

    /// The sidebar as a window beside this Session shows it, whose names the page uses.
    fn list_places(&mut self, session: &Snapshot) {
        let machines = &mut self.view.machines;
        machines.available = true;
        machines.replace(&[Profile::new(
            ProfileId::parse(mac().as_str()).unwrap(),
            Draft::parse("mac", "dev@mac.local", "main").unwrap(),
        )]);
        machines.observe(&[(
            ProfileId::parse(mac().as_str()).unwrap(),
            Observation::State(MachineStateName::Online),
        )]);
        let target = |workspace: &Workspace| ClientContextTarget {
            session_id: session.session_id.clone(),
            location: ClientContextLocation::Workspace {
                workspace_id: workspace.workspace_id.clone(),
                terminal_context_id: workspace.terminal_context_id.clone(),
            },
        };
        let project = |workspace: &Workspace| {
            session
                .navigation
                .projects
                .iter()
                .find(|project| Some(&project.project_id) == workspace.project_id.as_ref())
                .map(|project| project.label.clone())
        };
        let workspaces = &session.navigation.workspaces;
        machines.observe_local(
            workspaces
                .iter()
                .map(|workspace| Context {
                    target: target(workspace),
                    project_id: workspace.project_id.clone(),
                    project: project(workspace),
                    workspace: Some(workspace.label.clone()),
                })
                .collect(),
        );
        let rows: Vec<_> = workspaces
            .iter()
            .map(|workspace| crate::machine_spaces::Row {
                terminal_directory: None,
                project_id: workspace.project_id.clone(),
                target: target(workspace),
                label: Some(workspace.label.clone()),
                tokens: Default::default(),
                directory: session
                    .navigation
                    .directories
                    .iter()
                    .find(|directory| {
                        Some(&directory.directory_id) == workspace.primary_directory_id.as_ref()
                    })
                    .cloned(),
                git_stale: false,
                held: None,
                git: None,
            })
            .collect();
        machines.observe_spaces(vec![(
            Choice::Local,
            crate::machine_spaces::checkpoint::Observation::Ready(Arc::new(
                crate::machine_spaces::Checkpoint {
                    session_id: session.session_id.clone(),
                    revision: WorkbenchRevision::new(1),
                    metadata_revision: WorkbenchRevision::new(2),
                    git_requested: true,
                    known_git: Vec::new().into(),
                    projects: session
                        .navigation
                        .projects
                        .iter()
                        .map(|project| crate::machine_spaces::ProjectSummary {
                            project_id: project.project_id.clone(),
                            label: project.label.clone(),
                        })
                        .collect::<Vec<_>>()
                        .into(),
                    rows: rows.into(),
                },
            )),
        )]);
        let agent = |seed: u64, workspace: usize, provider: &str, title: &str| {
            let mut row = crate::machine_agents::test_support::row(seed);
            row.target.context = target(&workspaces[workspace]);
            row.target.tab = WorkbenchTabId::parse(&id(seed + 3)).unwrap();
            row.target.panel = WorkbenchPanelId::parse(&id(seed + 4)).unwrap();
            row.target.terminal = presentation(seed, "").binding.unwrap();
            row.target.agent = provider.into();
            row.name = Some(title.into());
            row
        };
        machines.observe_agents(vec![(
            Choice::Local,
            crate::machine_agents::Observation::Ready(
                crate::machine_agents::test_support::checkpoint(vec![
                    agent(
                        LOGIN,
                        0,
                        "claude",
                        "Fix the login redirect after a session expires",
                    ),
                    agent(INVOICES, 2, "codex", "导出发票时按月份分页"),
                ]),
            ),
        )]);
        machines.settle_search_open(true);
        self.ui
            .observe_search_places(self.view.machines.search_places(None));
    }

    /// Puts `report` in the place of the Server's next frame.
    pub(super) fn report(&mut self, report: ProcessesReport) {
        let session = SessionId::parse(&id(1)).unwrap();
        let lane = match report {
            ProcessesReport::Ports { .. } => &mut self.ui.processes.ports,
            ProcessesReport::Processes { .. } => &mut self.ui.processes.processes,
        };
        lane.observe(session, report);
        self.ui.processes.changed = true;
    }

    pub(super) fn advance(&mut self, by: Duration) {
        self.clock.advance(by);
    }

    /// Sizes the window, whose sidebar docks as it does for a person.
    pub(super) fn resize(&mut self, width: u16, height: u16) {
        self.size = (width, height);
        self.view.resize(width);
        self.ui
            .observe_geometry(Geometry::new(width, height, 8, 16).unwrap());
    }

    /// Draws the window until it rests: what a frame shows decides what the page lists.
    pub(super) fn draw(&mut self, locale: Locale, theme: &Theme) -> Frame {
        let (width, height) = self.size;
        self.ui.host.locale = locale;
        let mut last = None;
        for _ in 0..3 {
            let mut terminal = Terminal::new(TestBackend::new(width, height)).unwrap();
            let mut hits = HitMapBuilder::new();
            let mut receipt = DrawReceipt::default();
            terminal
                .draw(|frame| {
                    receipt = crate::tui_render::render_terminal_shell(
                        frame,
                        &self.view,
                        locale,
                        Some(self.ui.view()),
                        theme,
                        &mut hits,
                    );
                })
                .unwrap();
            self.ui.after_close_draw(receipt);
            self.ui.drive_processes_pages();
            last = Some(Frame {
                terminal,
                map: hits.finish(),
            });
        }
        last.unwrap()
    }

    /// Where the page goes when its Tab, as `frame` drew it, is dragged onto `(column, row)`.
    pub(super) fn drag_page(
        &mut self,
        frame: &Frame,
        (column, row): (u16, u16),
    ) -> Option<TabDrop> {
        let page = WorkbenchTabId::parse(&id(402)).unwrap();
        let tab = frame
            .map
            .regions
            .iter()
            .find(|region| region.target == HitTarget::Tab(page.clone()))
            .expect("the page's Tab is drawn")
            .rect;
        let mut pointer = PointerState::default();
        pointer.set_capture(true);
        pointer.publish(frame.map.clone());
        let mut port = DropPort {
            ui: &mut self.ui,
            place: None,
        };
        for (action, column, row) in [
            (MouseAction::Press, tab.x, tab.y),
            (MouseAction::Motion, column, row),
            (MouseAction::Release, column, row),
        ] {
            pointer.event(
                &mut self.view,
                &mut port,
                self.clock.now(),
                MouseEvent {
                    action,
                    button: MouseButton::Left,
                    mods: Modifiers::NONE,
                    column,
                    row,
                },
            );
        }
        port.place
    }
}

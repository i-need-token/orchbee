//! One Session whose Workspace holds a terminal and a usage page, drawn by the whole shell. This
//! computer and the machine `mac` say what their Agents used whenever they are asked.

use super::super::super::test_support::snapshot;
use super::super::super::tests::no_server::NoServer;
use super::super::super::{DrawReceipt, WorkbenchClientUi, WorkerEvent};
use crate::client_view::ClientView;
use crate::localization::Locale;
use crate::machine_overview::Observation;
use crate::machines::{Draft, Profile, ProfileId};
use crate::time::{Clock, TestClock};
use crate::tui_hit_map::{FrameHitMap, HitMapBuilder, HitTarget, UsagePageTarget, UsagePart};
use crate::tui_theme::Theme;
use crate::usage_page::Page;
use crate::usage_page::count::{Choice, Dimension};
use crate::usage_page::layout::Section;
use crate::usage_page::test_support::{NOW_MILLISECONDS, clock_ahead, six_weeks, title_of};
use crate::workbench_client::input::PageGesture;
use crate::workbench_client::mailbox::test_support::BlockOn;
use crate::workbench_client::mailbox::{CommandMailbox, EventDeadline};
use crate::workbench_projection::ClientContextLocation;
use crate::workbench_state::DrawnContentTarget;
use orchbee_client_exchange::time::Instant;
use orchbee_client_server_protocol::Geometry;
use orchbee_files_protocol::{UsageAnswer, UsageQuestion, UsageReport};
use orchbee_machine_protocol::hub::MachineStateName;
use orchbee_workbench_protocol::{
    Panel, PanelContent, PanelNode, PanelOrientation, PanelSlot, Snapshot, Tab, UsageAction,
    UsageContent, UsageFailure, UsageOutcome, UsageRequest, WorkbenchContentId, WorkbenchMachineId,
    WorkbenchPanelId, WorkbenchPanelSlotId, WorkbenchPlacement, WorkbenchSplitId, WorkbenchTabId,
};
use ratatui::{Terminal, backend::TestBackend};
use std::cell::RefCell;
use std::rc::Rc;
use std::sync::Arc;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;

fn id(seed: u64) -> String {
    format!("{seed:032x}")
}

fn content() -> WorkbenchContentId {
    WorkbenchContentId::parse(&id(400)).unwrap()
}

fn mac() -> WorkbenchMachineId {
    WorkbenchMachineId::parse(&id(9_000)).unwrap()
}

/// How the page sits in its Workspace.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Place {
    /// Alone in its Tab.
    Tab,
    /// In the left half of a Tab, beside a terminal.
    Split,
}

fn session(place: Place) -> Snapshot {
    let mut session = snapshot(2, 1);
    let tabs = &mut session.terminal_contexts[0].tabs;
    let beside = tabs.pop().unwrap().root;
    let panel = PanelNode::Panel(Panel {
        content: PanelContent::Usage(UsageContent {
            content_id: content(),
        }),
        panel_id: WorkbenchPanelId::parse(&id(401)).unwrap(),
    });
    let slot = |node, seed| PanelSlot {
        node,
        slot_id: WorkbenchPanelSlotId::parse(&id(seed)).unwrap(),
    };
    let root = match place {
        Place::Tab => panel,
        Place::Split => PanelNode::Split {
            ratio: orchbee_workbench_protocol::WorkbenchSplitRatio::default(),
            children: Box::new([slot(panel, 403), slot(beside, 404)]),
            orientation: PanelOrientation::Horizontal,
            split_id: WorkbenchSplitId::parse(&id(405)).unwrap(),
        },
    };
    let page = Tab {
        machine: None,
        automatic_label: true,
        group_id: None,
        pinned: false,
        label: "Usage".into(),
        tab_id: WorkbenchTabId::parse(&id(402)).unwrap(),
        root,
    };
    tabs.insert(0, page);
    session
}

type Says = Result<UsageReport, UsageFailure>;

/// What each machine says, this computer first, nothing while it takes its time, and how often one
/// was asked.
struct Machines {
    say: [Option<Says>; 2],
    asked: usize,
}

impl Machines {
    fn answer(&mut self, request: &UsageRequest) -> Option<UsageOutcome> {
        self.asked += 1;
        let UsageAction::Ask { machine, question } = &request.action;
        let machines = vec![
            WorkbenchPlacement::Local,
            WorkbenchPlacement::Machine(mac()),
        ];
        let says = self.say[usize::from(*machine != WorkbenchPlacement::Local)].as_ref()?;
        let answer = match (says, question) {
            (Err(reason), _) => {
                return Some(UsageOutcome::Failed {
                    machines,
                    reason: *reason,
                });
            }
            (Ok(report), UsageQuestion::Report { known, .. })
                if known.as_ref() == Some(&report.version) =>
            {
                UsageAnswer::Unchanged {}
            }
            (Ok(report), UsageQuestion::Report { .. }) => UsageAnswer::Report {
                report: Box::new(report.clone()),
            },
            (Ok(_), UsageQuestion::Titles { ids, .. }) => UsageAnswer::Titles {
                titles: ids.iter().map(|id| title_of(id)).collect(),
            },
            // The page takes the limits from the report.
            (Ok(_), UsageQuestion::Limits { .. } | UsageQuestion::Ask { .. }) => return None,
        };
        Some(UsageOutcome::Answered {
            machines,
            answer: Box::new(answer),
        })
    }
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

    /// The parts of the page that a press reaches.
    pub(super) fn parts(&self) -> impl Iterator<Item = &UsagePart> {
        self.map
            .regions
            .iter()
            .filter_map(|region| match &region.target {
                HitTarget::UsagePage(target) => Some(&target.part),
                _ => None,
            })
    }
}

/// The page over its Session, with the window it is drawn in.
pub(super) struct Story {
    ui: WorkbenchClientUi,
    view: ClientView,
    clock: TestClock,
    size: (u16, u16),
    machines: Rc<RefCell<Machines>>,
}

impl Story {
    pub(super) fn new(place: Place) -> Self {
        let elapsed = Arc::new(AtomicU64::new(0));
        let clock = TestClock::new(Arc::clone(&elapsed));
        let monotonic = clock.clone();
        let clocks = Clock::new(
            move || monotonic.now(),
            move || Some(NOW_MILLISECONDS + elapsed.load(Ordering::SeqCst)),
        );
        let mailbox = Arc::new(CommandMailbox::new(
            10,
            Geometry::new(120, 36, 8, 16).unwrap(),
        ));
        let mut ui = WorkbenchClientUi::new(Arc::clone(&mailbox), clocks);
        let session = session(place);
        let workspace = &session.navigation.workspaces[0];
        let shown = ClientContextLocation::Workspace {
            workspace_id: workspace.workspace_id.clone(),
            terminal_context_id: workspace.terminal_context_id.clone(),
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
        let machines = Rc::new(RefCell::new(Machines {
            say: ["C:/code", "/Users/dev/code"].map(|home| Some(Ok(six_weeks(home)))),
            asked: 0,
        }));
        let answering = Rc::clone(&machines);
        let origin = NoServer::serving(&[
            orchbee_connection_handshake::WORKBENCH_AREAS,
            orchbee_connection_handshake::WORKBENCH_WEB_PAGES,
            orchbee_connection_handshake::WORKBENCH_PROCESSES,
            orchbee_connection_handshake::WORKBENCH_USAGE,
        ])
        .with_usage(move |request| answering.borrow_mut().answer(request));
        ui.set_agent_board_origin(Rc::new(origin));
        ui.observe_local_clock(|milliseconds| clock_ahead(milliseconds, 0));
        let mut view = ClientView::new(120);
        view.machines.available = true;
        let profile = ProfileId::parse(mac().as_str()).unwrap();
        view.machines.replace(&[Profile::new(
            profile.clone(),
            Draft::parse("mac", "dev@mac.local", "main").unwrap(),
        )]);
        view.machines
            .observe(&[(profile, Observation::State(MachineStateName::Online))]);
        Self {
            ui,
            view,
            clock,
            size: (120, 36),
            machines,
        }
    }

    /// What the other machine says from now on, nothing while it takes its time.
    pub(super) fn mac_says(&mut self, says: Option<Says>) {
        self.machines.borrow_mut().say[1] = says;
    }

    /// How often a machine was asked.
    pub(super) fn asked(&self) -> usize {
        self.machines.borrow().asked
    }

    pub(super) fn advance(&mut self, by: Duration) {
        self.clock.advance(by);
    }

    pub(super) fn now(&self) -> Instant {
        self.clock.now()
    }

    /// Sizes the window, whose sidebar docks as it does for a person.
    pub(super) fn resize(&mut self, width: u16, height: u16) {
        self.size = (width, height);
        self.view.resize(width);
        self.ui
            .observe_geometry(Geometry::new(width, height, 8, 16).unwrap());
    }

    pub(super) fn tick(&mut self) {
        self.ui.drive_usage_pages();
    }

    /// Paints a frame without a page.
    pub(super) fn hide(&mut self) {
        self.ui.after_close_draw(DrawReceipt::default());
        self.tick();
    }

    pub(super) fn wakes_at(&self) -> Option<Instant> {
        self.ui.usage.wake()
    }

    /// Draws the window until it rests: what a frame shows decides what is asked and added up, and
    /// that is what the next one shows.
    pub(super) fn draw(&mut self, locale: Locale, theme: &Theme) -> Frame {
        self.ui.host.locale = locale;
        let mut frame = self.paint(locale, theme);
        for _ in 0..3 {
            for _ in 0..6 {
                self.tick();
            }
            frame = self.paint(locale, theme);
        }
        frame
    }

    fn paint(&mut self, locale: Locale, theme: &Theme) -> Frame {
        let (width, height) = self.size;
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
        Frame {
            terminal,
            map: hits.finish(),
        }
    }

    pub(super) fn press(&mut self, part: &UsagePart) {
        let target = UsagePageTarget {
            page: DrawnContentTarget {
                tab: WorkbenchTabId::parse(&id(402)).unwrap(),
                panel: WorkbenchPanelId::parse(&id(401)).unwrap(),
                content: content().as_str().to_owned(),
            },
            area: None,
            part: part.clone(),
        };
        self.ui.usage_gesture(&target, PageGesture::Press);
    }

    fn page(&self) -> &Page {
        &self.ui.usage.pages[&content()]
    }

    /// What the page shows of all there is: what a person chose, and the lists with all their rows.
    pub(super) fn shown(&self) -> (Choice, Vec<Section>) {
        let page = self.page();
        let lists = page.counted().unwrap().lists.iter();
        let sections = lists
            .map(|list| Section::List(list.key))
            .chain([Section::Quota]);
        let open = sections.filter(|section| page.opened(*section)).collect();
        (page.choice().clone(), open)
    }

    /// The page's amount as it is written.
    pub(super) fn amount(&self, locale: Locale) -> String {
        let counted = self.page().counted().unwrap();
        let metric = counted.question.choice.metric;
        let amount = counted.summary.total.sums.of(metric).unwrap();
        locale.usage_amount(metric, amount, amount)
    }

    /// What the member `key` of `dimension` has of it, as its list writes it.
    pub(super) fn amount_of(&self, locale: Locale, dimension: Dimension, key: &str) -> String {
        let counted = self.page().counted().unwrap();
        let metric = counted.question.choice.metric;
        let place = counted.table.place(dimension, key).unwrap();
        let shares = &counted.summary.shares[dimension];
        let share = shares.iter().find(|share| share.place == place).unwrap();
        let most = shares[0].sums.of(metric).unwrap();
        locale.usage_amount(metric, share.sums.of(metric).unwrap(), most)
    }
}

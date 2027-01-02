//! The Tab strip's new-Tab menu lists Agents after its shells, and a Workspace menu's Start Agent ▸
//! lists the same Agents; either starts one as the picker's new-Tab place does, from raw terminal
//! bytes through the production dispatcher. More Agents ▸ holds those a menu does not list itself.

use super::*;
use crate::action_menu::{MenuAction, MenuTarget};
use crate::workbench_client::mailbox::QueuedCommand;

/// Opens the new-Tab menu as a right-click on `[+]` asks for it, then paints it once.
fn open_menu(ui: &mut WorkbenchClientUi, route: &TerminalRoute) -> Vec<MenuAction> {
    let create = ui
        .view()
        .tab_create_target()
        .expect("the Tab strip paints [+]");
    assert!(ui.open_action_menu(MenuTarget::TabProfiles(create), None, false));
    render_board_frame(ui, 120, 36, crate::localization::Locale::EnUs, &route.theme).settle(ui);
    menu_actions(ui)
}

/// The rows the open menu shows.
fn menu_actions(ui: &WorkbenchClientUi) -> Vec<MenuAction> {
    let view = ui.view();
    let menu = view.action_menu().expect("a menu is open");
    menu.result_actions
        .iter()
        .map(|index| menu.actions[*index].clone())
        .collect()
}

/// The Agents among them.
fn menu_agents(ui: &WorkbenchClientUi) -> Vec<&'static str> {
    menu_actions(ui)
        .into_iter()
        .filter_map(|action| match action {
            MenuAction::StartAgentInTab(agent) | MenuAction::StartAgentInChild(agent) => {
                Some(agent)
            }
            _ => None,
        })
        .collect()
}

/// Moves the menu's candidate onto `wanted` with Down arrows.
fn select(ui: &mut WorkbenchClientUi, route: &mut TerminalRoute, wanted: &MenuAction) {
    let actions = menu_actions(ui);
    let target = actions
        .iter()
        .position(|action| action == wanted)
        .expect("the row is listed");
    let selected = ui.view().action_menu().unwrap().selected;
    for _ in selected..target {
        route.send(ui, b"\x1b[B");
    }
    let selected = ui.view().action_menu().unwrap().selected;
    assert_eq!(menu_actions(ui).get(selected), Some(wanted));
}

/// Takes the row `wanted` of the open menu with Enter.
fn choose(ui: &mut WorkbenchClientUi, route: &mut TerminalRoute, wanted: &MenuAction) {
    select(ui, route, wanted);
    route.send(ui, b"\r");
}

fn queued_agent_start(ui: &WorkbenchClientUi) -> Option<&'static str> {
    let mut lease = ui
        .mailbox
        .as_ref()
        .unwrap()
        .try_recv()
        .unwrap()
        .expect("the creation of a terminal is queued");
    match lease.record_mut() {
        QueuedCommand::Create(marker) => marker.operation().agent_start(),
        QueuedCommand::Panel(marker) => marker.operation().agent_start(),
        _ => panic!("the queued command creates a Tab or a child terminal"),
    }
}

/// A terminal's Enter is a bare CR, the canonical `Ctrl+M`: on an Agent row it asks for a new Tab
/// whose shell runs that Agent, closes the menu, opens no picker and types into no Panel.
#[test]
fn terminal_enter_on_an_agent_row_starts_it_in_a_new_tab() {
    let (mut ui, mut route) = TerminalRoute::ready(&["codex", "gemini"]);
    open_menu(&mut ui, &route);
    select(&mut ui, &mut route, &MenuAction::StartAgentInTab("gemini"));
    route.send(&mut ui, b"\r");

    assert!(ui.view().action_menu().is_none(), "Enter closes the menu");
    assert!(!ui.board.is_open(), "no picker opens");
    assert!(route.forwarded.is_empty(), "no key reached the Panel");
    assert_eq!(
        ui.board.start_operation_panel_t(),
        None,
        "nothing is typed into the focused Panel"
    );
    assert_eq!(queued_agent_start(&ui), Some("gemini"));
}

/// A Workbench whose Session starts Agents in child terminals and has found none, with everything
/// on `machine`, or on this computer.
fn without_agents(machine: Option<WorkbenchMachineId>) -> (WorkbenchClientUi, TestClock) {
    let mut snapshot = crate::workbench_client::ui::tests::membership::snapshot(1, 1);
    let directory_id = WorkbenchDirectoryId::parse(&format!("{:032x}", 700)).unwrap();
    snapshot.navigation.directories.push(Directory {
        directory_id: directory_id.clone(),
        machine,
        path: WorkbenchDirectoryPath::parse("/work").unwrap(),
        worker_id: WorkerId::parse(&format!("{:032x}", 701)).unwrap(),
    });
    snapshot.navigation.workspaces[0].primary_directory_id = Some(directory_id);
    let (mut ui, _, clock, _) =
        crate::workbench_client::ui::tests::ready::ready_ui_with_snapshot(snapshot);
    ui.set_agent_board_origin(std::rc::Rc::new(
        crate::workbench_client::ui::tests::no_server::NoServer::serving(&[
            "child-terminal-actions",
        ]),
    ));
    ui.board.install_start_catalog_t(&[]);
    (ui, clock)
}

/// Which of the menus that lead to Agents ask the Server to look for them as they open.
fn menus_that_ask(ui: &mut WorkbenchClientUi) -> Vec<&'static str> {
    let location = ui.state.as_ref().unwrap().cache().location().clone();
    let pane = ui.state.as_ref().unwrap().focus_pane_ref().unwrap();
    let view = ui.view();
    let child = view
        .drawn_presentation_target(view.tab(0).unwrap().panel(0).unwrap(), 0)
        .unwrap();
    let create = view.tab_create_target().unwrap();
    [
        // With one shell and no Agent the new-Tab button's menu stays closed, and still asks.
        ("new Tab", MenuTarget::TabProfiles(create)),
        ("child terminal", MenuTarget::ChildProfiles(child)),
        (
            "Workspace's Agents",
            MenuTarget::WorkspaceAgents(location.clone()),
        ),
        ("pane", MenuTarget::Pane(pane)),
        ("Workspace", MenuTarget::Workspace(location.clone())),
        (
            "Workspace's Projects",
            MenuTarget::WorkspaceProjects(location),
        ),
    ]
    .into_iter()
    .filter_map(|(name, target)| {
        ui.open_action_menu(target, None, false);
        ui.cancel_action_menu();
        ui.board.take_catalog_refresh().then_some(name)
    })
    .collect()
}

/// A list of Agents asks the Server to look again each time it opens, before any is known too, so
/// that one installed while Orchbee runs is there at the next opening. A lookup runs the person's
/// login shell, and a pane's or a Workspace's menu opens for much else, so those ask only once the
/// last lookup is a minute old.
#[test]
fn a_menu_asks_for_agents_as_it_opens_and_a_pane_menu_once_a_minute() {
    let lists = ["new Tab", "child terminal", "Workspace's Agents"];
    let (mut ui, clock) = without_agents(None);
    let all = menus_that_ask(&mut ui);
    assert_eq!(all[..3], lists);
    assert_eq!(all[3..], ["pane", "Workspace"]);

    // A lookup that was sent counts, whatever comes of it.
    ui.board.request_catalog_refresh();
    ui.tick();
    assert_eq!(menus_that_ask(&mut ui), lists);
    clock.advance(std::time::Duration::from_secs(60));
    assert_eq!(menus_that_ask(&mut ui), all);

    // So does one that another Client asked for.
    let now = ui.clock.unix_millis().unwrap();
    ui.board.finish_lookup_t(now - 30_000);
    assert_eq!(menus_that_ask(&mut ui), lists);
}

/// The catalog lists this computer's Agents, so menus whose terminals start on another machine ask
/// for nothing.
#[test]
fn a_menu_for_another_machine_asks_for_no_agents() {
    let machine = WorkbenchMachineId::parse(&format!("{:032x}", 7)).unwrap();
    let (mut ui, _) = without_agents(Some(machine));
    assert_eq!(menus_that_ask(&mut ui), Vec::<&str>::new());
}

/// The rows are fixed when the menu opens: a catalog that arrives while it is open neither
/// inserts a row nor moves the candidate, and Enter starts the provider it rests on.
#[test]
fn a_late_lookup_result_leaves_the_open_menu_unchanged() {
    let (mut ui, mut route) = TerminalRoute::ready(&["codex"]);
    let opened = open_menu(&mut ui, &route);
    select(&mut ui, &mut route, &MenuAction::StartAgentInTab("codex"));

    // The picker would now list one more Agent.
    ui.board.install_start_catalog_t(&["amp", "codex"]);
    assert_eq!(ui.board.menu_agents().listed.len(), 2);
    route.send(&mut ui, b"");
    assert_eq!(menu_actions(&ui), opened, "the open menu keeps its rows");

    route.send(&mut ui, b"\r");
    assert_eq!(queued_agent_start(&ui), Some("codex"));
}

/// A Workspace menu leads with Start Agent ▸, whose rows are the new-Tab menu's Agents; Enter on
/// one starts it in a new Tab of that Workspace, with no picker and nothing typed.
#[test]
fn a_workspace_start_agent_row_starts_it_in_a_new_tab_there() {
    let (mut ui, mut route) = TerminalRoute::ready(&["codex", "gemini"]);
    let location = ui.state.as_ref().unwrap().cache().location().clone();
    assert!(ui.open_action_menu(MenuTarget::Workspace(location), None, false));
    render_board_frame(
        &ui,
        120,
        36,
        crate::localization::Locale::EnUs,
        &route.theme,
    )
    .settle(&mut ui);
    assert_eq!(
        menu_actions(&ui).first(),
        Some(&MenuAction::WorkspaceAgents)
    );

    select(&mut ui, &mut route, &MenuAction::WorkspaceAgents);
    route.send(&mut ui, b"\r");
    render_board_frame(
        &ui,
        120,
        36,
        crate::localization::Locale::EnUs,
        &route.theme,
    )
    .settle(&mut ui);
    assert_eq!(
        menu_actions(&ui),
        [
            MenuAction::StartAgentInTab("codex"),
            MenuAction::StartAgentInTab("gemini"),
        ]
    );
    select(&mut ui, &mut route, &MenuAction::StartAgentInTab("gemini"));
    route.send(&mut ui, b"\r");

    assert!(ui.view().action_menu().is_none(), "Enter closes the menu");
    assert!(!ui.board.is_open(), "no picker opens");
    assert!(route.forwarded.is_empty(), "no key reached the Panel");
    assert_eq!(queued_agent_start(&ui), Some("gemini"));
}

/// Every installed Agent stands in a menu that starts Agents or in its More Agents ▸ and in one of
/// them only, one that the lookup the menu asked for finds too, and starts from either where that
/// menu starts one. A Session that moves on meanwhile closes neither.
#[test]
fn more_agents_starts_what_the_menu_beneath_it_does_not_list() {
    use crate::workbench_client::ui::tests::refresh_gating::{
        background_read, settle_background_read,
    };
    let found = [
        "claude-code",
        "codex",
        "antigravity",
        "grok",
        "omp",
        "pi",
        "opencode",
        "amp",
    ];
    for way in [
        None,
        Some(MenuAction::ChildTerminalChoices),
        Some(MenuAction::WorkspaceAgents),
    ] {
        let (mut ui, clock) = without_agents(None);
        let mailbox = Arc::clone(ui.mailbox.as_ref().unwrap());
        let mut route = TerminalRoute::to(&mut ui);
        ui.board.install_start_catalog_t(&found);
        ui.board.accept_start_without_task_t();
        let state = ui.state.as_ref().unwrap();
        let target = match way {
            None => MenuTarget::TabProfiles(ui.view().tab_create_target().unwrap()),
            Some(MenuAction::WorkspaceAgents) => {
                MenuTarget::Workspace(state.cache().location().clone())
            }
            _ => MenuTarget::Pane(state.focus_pane_ref().unwrap()),
        };
        assert!(ui.open_action_menu(target, None, false), "{way:?}");
        route.send(&mut ui, b"");
        if let Some(row) = &way {
            choose(&mut ui, &mut route, row);
        }
        let listed = menu_agents(&ui);

        let mut snapshot = ui
            .state
            .as_ref()
            .unwrap()
            .cache()
            .canonical_snapshot()
            .clone();
        snapshot.revision = orchbee_workbench_protocol::WorkbenchRevision::new(2);
        let read = background_read(&mut ui, &mailbox);
        settle_background_read(&mut ui, &mailbox, &clock, read, snapshot, false);
        ui.board
            .install_start_catalog_t(&[&found[..], &["cursor"]].concat());
        choose(&mut ui, &mut route, &MenuAction::MoreAgents);
        let mut offered = [listed, menu_agents(&ui)].concat();
        offered.sort_unstable();
        let mut installed = [&found[..], &["cursor"]].concat();
        installed.sort_unstable();
        assert_eq!(offered, installed, "{way:?}");

        // Left returns to the menu beneath, whose candidate is the way back in.
        route.send(&mut ui, b"\x1b[D");
        assert!(
            menu_actions(&ui).contains(&MenuAction::MoreAgents),
            "{way:?}"
        );
        route.send(&mut ui, b"\r");
        let row = menu_actions(&ui).pop().unwrap();
        let last = menu_agents(&ui).pop();
        choose(&mut ui, &mut route, &row);
        assert!(ui.view().action_menu().is_none(), "{way:?}");
        assert_eq!(queued_agent_start(&ui), last, "{way:?}");
    }
}

/// Only a More Agents ▸ too long to take in at a glance leads with a query, which finds the Agents
/// the menu beneath it lists as well.
#[test]
fn a_long_more_agents_leads_with_a_query_that_finds_every_agent() {
    let query = |ui: &WorkbenchClientUi| {
        ui.view()
            .action_menu()
            .unwrap()
            .query
            .map(ToOwned::to_owned)
    };
    for (found, asks) in [
        (&crate::agent_provider::CANONICAL_IDS[..10], false),
        (crate::agent_provider::CANONICAL_IDS, true),
    ] {
        let (mut ui, mut route) = TerminalRoute::ready(found);
        open_menu(&mut ui, &route);
        assert_eq!(query(&ui), None);
        let listed = menu_agents(&ui);
        choose(&mut ui, &mut route, &MenuAction::MoreAgents);
        assert_eq!(query(&ui).is_some(), asks);
        assert!(!menu_agents(&ui).iter().any(|agent| listed.contains(agent)));
        if asks {
            let product = crate::agent_provider::product_name(listed[0]);
            route.send(&mut ui, product.as_bytes());
            assert!(menu_agents(&ui).contains(&listed[0]), "{product}");
        }
    }
}

use super::*;
use crate::workbench_client::ui::{
    tests::membership::snapshot,
    tests::publication_hint::{ready_split_ui, split_snapshot},
    tests::ready::ready_ui,
};
use orchbee_workbench_protocol::{
    ClientViewSequence, WorkbenchClientId, WorkbenchRequestId, WorkbenchRevision,
};

fn query(snapshot: &Snapshot, tab_index: usize) -> ClientViewControl {
    let cache = project_preferred_workspace(snapshot).unwrap();
    let tab = &cache.tabs()[tab_index];
    ClientViewControl {
        operation_id: WorkbenchRequestId::parse(&format!("{:032x}", 801)).unwrap(),
        client_id: WorkbenchClientId::parse(&format!("{:032x}", 802)).unwrap(),
        expected_view_revision: ClientViewSequence::new(1).unwrap(),
        minimum_workbench_revision: snapshot.revision,
        intent: ClientViewIntent::Layout {
            terminal_context_id: cache.terminal_context_id().unwrap().clone(),
            tab_id: tab.tab_id().clone(),
            panel_id: tab.panel(0).unwrap().panel_id().clone(),
        },
    }
}

#[test]
fn navigation_read_is_ordered_read_only_and_rejects_missing_membership() {
    let (native, mailbox, _clock, _elapsed) = ready_ui();
    let before = native.control_observation(false).unwrap();
    let snapshot = snapshot(2, 1);
    let mut command = query(&snapshot, 0);
    command.intent = ClientViewIntent::Selections {
        terminal_context_ids: vec![snapshot.terminal_contexts[0].terminal_context_id.clone()],
    };
    let result = native.read_client_selections(&command, &snapshot).unwrap();
    assert_eq!(result.contexts.len(), 1);
    assert_eq!(
        result.contexts[0].active_tab_id,
        before.1.selection.as_ref().unwrap().tab_id
    );
    assert_eq!(native.control_observation(false).unwrap(), before);
    assert!(mailbox.try_recv().unwrap().is_none());

    let mut changed = snapshot.clone();
    changed.terminal_contexts[0].tabs.remove(0);
    assert_eq!(
        native.read_client_selections(&command, &changed),
        Err(Reason::ProjectionUnavailable)
    );
    if let ClientViewIntent::Selections {
        terminal_context_ids,
    } = &mut command.intent
    {
        terminal_context_ids[0] =
            orchbee_workbench_protocol::WorkbenchTerminalContextId::parse(&format!("{:032x}", 900))
                .unwrap();
    }
    assert_eq!(
        native.read_client_selections(&command, &snapshot),
        Err(Reason::TargetUnavailable)
    );
    assert_eq!(native.control_observation(false).unwrap(), before);
    assert!(mailbox.try_recv().unwrap().is_none());
}

#[test]
fn selected_and_inactive_reads_preserve_selection_cache_and_empty_command_queue() {
    let (native, mailbox, _clock, _elapsed) = ready_ui();
    let before = native.control_observation(false).unwrap();
    for tab in [0, 1] {
        let snapshot = snapshot(2, 1);
        let result = native
            .read_client_layout(
                &query(&snapshot, tab),
                &snapshot,
                Rect::new(0, 0, 120, 40),
                SidebarSurface::Hidden,
            )
            .unwrap();
        assert_eq!(result.selected, tab == 0);
        assert_eq!(
            result.focused_panel_id.as_ref(),
            Some(&result.panels[0].panel_id)
        );
        assert_eq!(result.area, cell(Rect::new(0, 1, 119, 39)));
        assert_eq!(result.panels.len(), 1);
        assert_eq!(result.panels[0].displayed, Some(result.area));
        assert_eq!(native.control_observation(false).unwrap(), before);
        assert!(
            mailbox.try_recv().unwrap().is_none(),
            "reads must not queue attachment, refresh or resize"
        );
    }
    // A read cannot install a newer Snapshot into the selected Tab's rendered membership.
    let newer = snapshot(2, 2);
    assert_eq!(
        native.read_client_layout(
            &query(&newer, 0),
            &newer,
            Rect::new(0, 0, 120, 40),
            SidebarSurface::Hidden
        ),
        Err(Reason::ProjectionUnavailable)
    );
    let result = native
        .read_client_layout(
            &query(&newer, 1),
            &newer,
            Rect::new(0, 0, 120, 40),
            SidebarSurface::Hidden,
        )
        .unwrap();
    assert_eq!(result.workbench_revision, WorkbenchRevision::new(2));
    assert!(!result.selected);
    assert_eq!(
        native.state.as_ref().unwrap().cache().revision(),
        WorkbenchRevision::new(1)
    );
    assert_eq!(native.control_observation(false).unwrap(), before);
    assert!(mailbox.try_recv().unwrap().is_none());
}

#[test]
fn actual_chrome_rounding_zoom_and_minimal_collapse_are_observed_without_mutation() {
    let (mut native, mailbox, _clock, _elapsed) = ready_split_ui();
    // The shared ready fixture leaves one ordinary Poll queued. Retire that fixture work first;
    // subsequent observations must enqueue nothing of their own.
    let initial = mailbox
        .try_recv()
        .unwrap()
        .expect("fixture's ordinary Poll");
    assert!(matches!(
        initial.record(),
        crate::workbench_client::mailbox::QueuedCommand::Poll(_)
    ));
    mailbox.finish_lease(initial).unwrap();
    let snapshot = split_snapshot(1);
    let command = query(&snapshot, 0);
    let result = native
        .read_client_layout(
            &command,
            &snapshot,
            Rect::new(0, 0, 120, 40),
            SidebarSurface::Hidden,
        )
        .unwrap();
    assert_eq!(result.panels.len(), 2);
    assert_eq!(
        result.panels[0].unzoomed,
        Some(cell(Rect::new(1, 2, 59, 37)))
    );
    assert_eq!(
        result.panels[0].terminal,
        Some(cell(Rect::new(1, 2, 58, 37)))
    );
    assert_eq!(
        result.panels[1].unzoomed,
        Some(cell(Rect::new(61, 2, 58, 37)))
    );
    assert_eq!(
        result.splits[0].divider,
        Some(cell(Rect::new(60, 2, 1, 37)))
    );
    assert_eq!(
        result.neighbors.right.as_ref(),
        Some(&result.panels[1].panel_id)
    );
    assert!(result.neighbors.left.is_none());

    native.toggle_zoom();
    let before = native.control_observation(false).unwrap();
    let zoomed = native
        .read_client_layout(
            &command,
            &snapshot,
            Rect::new(0, 0, 120, 40),
            SidebarSurface::Hidden,
        )
        .unwrap();
    assert!(zoomed.zoomed);
    assert_eq!(zoomed.area, result.area);
    assert_eq!(zoomed.panels[0].unzoomed, result.panels[0].unzoomed);
    assert_eq!(
        zoomed.panels[0].displayed,
        Some(cell(Rect::new(1, 2, 117, 37)))
    );
    assert_eq!(zoomed.panels[1].displayed, None);
    assert_eq!(zoomed.neighbors, result.neighbors);
    assert_eq!(native.control_observation(false).unwrap(), before);

    let minimal = native
        .read_client_layout(
            &command,
            &snapshot,
            Rect::new(0, 0, 50, 10),
            SidebarSurface::Hidden,
        )
        .unwrap();
    assert_eq!(
        minimal.panels[0].unzoomed,
        Some(cell(Rect::new(0, 0, 49, 10)))
    );
    assert_eq!(minimal.panels[1].unzoomed, None);
    assert_eq!(minimal.splits[0].area, None);
    assert!(minimal.neighbors.right.is_none());
    assert!(mailbox.try_recv().unwrap().is_none());
}

#[test]
fn minimal_split_scrollbar_width_agrees_across_layout_resize_and_drawing() {
    let (mut native, _, _, _) = ready_split_ui();
    let snapshot = split_snapshot(1);
    let viewport = Rect::new(0, 0, 50, 10);
    let shell = crate::client_view::ClientView::new(viewport.width);
    let areas = tui_layout::project_shell_areas(viewport, shell.sidebar_surface());
    for zoomed in [false, true] {
        if zoomed {
            native.toggle_zoom();
        }
        let layout = native
            .read_client_layout(
                &query(&snapshot, 0),
                &snapshot,
                viewport,
                shell.sidebar_surface(),
            )
            .unwrap();
        let view = native.view();
        let displayed = crate::tui_layout::arranged_pane_area(&areas, &view).unwrap();
        assert_eq!(displayed, Rect::new(0, 0, 49, 10));
        assert_eq!(layout.area, cell(displayed));
        let panes = crate::tui_layout::pane_geometries(
            crate::host_graphics::WindowDimensions {
                columns: 50,
                rows: 10,
                pixel_width: 0,
                pixel_height: 0,
            },
            &shell,
            &native.view(),
        )
        .unwrap();
        assert_eq!(panes.len(), 1);
        assert_eq!(panes[0].2.columns(), displayed.width);
        assert_eq!(panes[0].2.rows(), displayed.height);
    }
}

/// A split Tab that shows one Panel alone keeps its other Panels discoverable in the status, and
/// only where the split collapses; maximization keeps its own context.
#[test]
fn a_collapsed_split_names_the_shown_panel_position_only_where_it_collapses() {
    use crate::workbench_client::ui::tests::publication_hint::ready_split_ui_with_mode;
    let controlling = crate::workbench_state::ControllerMode::Controlling(
        orchbee_client_server_protocol::ControllerId::parse(&format!("{:032x}", 8)).unwrap(),
    );
    let last_row = |native: &WorkbenchClientUi, width: u16, height: u16, locale| {
        let mut terminal =
            ratatui::Terminal::new(ratatui::backend::TestBackend::new(width, height)).unwrap();
        let mut hits = crate::tui_hit_map::HitMapBuilder::new();
        terminal
            .draw(|frame| {
                crate::tui_render::render_terminal_shell(
                    frame,
                    &crate::client_view::ClientView::new(width),
                    locale,
                    Some(native.view()),
                    &crate::tui_theme::Theme::rgb_test_dark(),
                    &mut hits,
                );
            })
            .unwrap();
        let buffer = terminal.backend().buffer();
        // Wide glyphs leave padding cells, so rows compare without spaces.
        (0..width)
            .map(|x| buffer[(x, height - 1)].symbol())
            .collect::<String>()
            .replace(' ', "")
    };
    for locale in [
        crate::localization::Locale::EnUs,
        crate::localization::Locale::ZhCn,
    ] {
        let position = locale.panel_position(1, 2).replace(' ', "");
        let switch = locale.status().switch_panel.replace(' ', "");
        for (width, height, collapsed) in [
            (50, 16, true),
            (80, 10, true),
            (80, 24, false),
            (120, 36, false),
        ] {
            let (native, _, _, _) = ready_split_ui_with_mode(controlling.clone());
            let row = last_row(&native, width, height, locale);
            assert_eq!(
                row.contains(&position),
                collapsed,
                "{width}x{height}: {row}"
            );
            assert_eq!(row.contains(&switch), collapsed, "{width}x{height}: {row}");
        }
        let (mut native, _, _, _) = ready_split_ui_with_mode(controlling.clone());
        native.toggle_zoom();
        let row = last_row(&native, 80, 10, locale);
        assert!(
            row.contains(&locale.status().zoomed.replace(' ', "")),
            "{row}"
        );
        assert!(!row.contains(&position), "{row}");
    }
}

#[test]
fn an_unvisited_workspace_is_projected_without_entering_it() {
    use orchbee_workbench_protocol::{
        Project, TerminalContext, WorkbenchProjectId, WorkbenchTerminalContextId,
        WorkbenchWorkspaceId, Workspace,
    };
    let (native, mailbox, _clock, _elapsed) = ready_ui();
    let before = native.control_observation(false).unwrap();
    let mut snapshot = snapshot(2, 2);
    let mut command = query(&snapshot, 1);
    let context_id = WorkbenchTerminalContextId::parse(&format!("{:032x}", 991)).unwrap();
    let ClientViewIntent::Layout {
        terminal_context_id,
        ..
    } = &mut command.intent
    else {
        panic!("layout");
    };
    *terminal_context_id = context_id.clone();
    let tab = snapshot.terminal_contexts[0].tabs.pop().unwrap();
    snapshot.terminal_contexts.push(TerminalContext {
        terminal_context_id: context_id.clone(),
        groups: Vec::new(),
        tabs: vec![tab],
    });
    snapshot.navigation.workspaces.extend(vec![Workspace {
        layout: None,
        terminal_directory: None,
        automatic_label: false,
        project_id: Some((WorkbenchProjectId::parse(&format!("{:032x}", 992)).unwrap()).clone()),
        workspace_id: WorkbenchWorkspaceId::parse(&format!("{:032x}", 993)).unwrap(),
        terminal_context_id: context_id.clone(),
        label: "New workspace".into(),
        primary_directory_id: None,
    }]);
    snapshot.navigation.projects.push(Project {
        project_id: WorkbenchProjectId::parse(&format!("{:032x}", 992)).unwrap(),
        label: "Unvisited".into(),
    });
    let result = native
        .read_client_layout(
            &command,
            &snapshot,
            Rect::new(0, 0, 120, 40),
            SidebarSurface::Docked(crate::tui_layout::SidebarWidth::DEFAULT),
        )
        .unwrap();
    assert_eq!(result.terminal_context_id, context_id);
    assert_eq!(result.workbench_revision, WorkbenchRevision::new(2));
    assert_eq!(result.area, cell(Rect::new(30, 1, 89, 39)));
    assert!(!result.selected);
    assert_eq!(
        result.focused_panel_id.as_ref(),
        Some(&result.panels[0].panel_id)
    );
    assert_eq!(native.control_observation(false).unwrap(), before);
    assert_eq!(native.state.as_ref().unwrap().cache().navigation().len(), 1);
    assert!(mailbox.try_recv().unwrap().is_none());
}

/// A Workspace view read answers what this window shows of the Workspace it shows by the
/// protocol's own rule, and changes nothing: the Area a maximized one covers is not seen, and
/// another Workspace reads as one this window does not show.
#[test]
fn a_workspace_view_read_answers_what_the_window_shows_and_changes_nothing() {
    use crate::workbench_state::test_support::{context_id, two_docked_areas};
    use orchbee_workbench_protocol::{ClientAreaVisibility, ClientWorkspaceFocus};
    let source = two_docked_areas();
    let (mut native, mailbox, _clock, _elapsed) =
        crate::workbench_client::ui::tests::ready::ready_ui_with_snapshot(source.clone());
    let viewport = Rect::new(0, 0, 220, 36);
    native.observe_layout_focus(&crate::tui_layout::project_shell_areas(
        viewport,
        SidebarSurface::Hidden,
    ));
    let state = native.state.as_mut().unwrap();
    state.inherit_floating_memory(crate::workbench_state::FloatingMemory::default());
    assert!(state.toggle_area_maximize());
    while mailbox.try_recv().unwrap().is_some() {}
    let before = native.control_observation(false).unwrap();
    let workspace_id = source.navigation.workspaces[0].workspace_id.clone();
    let mut command = query(&source, 0);
    command.intent = ClientViewIntent::WorkspaceView {
        workspace_id: workspace_id.clone(),
    };
    let view = native
        .read_workspace_view(&command, &source, viewport, SidebarSurface::Hidden)
        .unwrap();
    assert!(view.answers(&workspace_id, &before.1, source.revision));
    assert_eq!(
        view.focus,
        ClientWorkspaceFocus::Area {
            terminal_context_id: context_id(2)
        }
    );
    let [focused, beside] = view.areas.as_slice() else {
        panic!("both Areas, in layout order: {:?}", view.areas)
    };
    assert_eq!(focused.visibility, ClientAreaVisibility::Visible);
    assert_eq!(focused.maximized, Some(true));
    assert_eq!(beside.terminal_context_id, context_id(30));
    assert_eq!(beside.visibility, ClientAreaVisibility::Hidden);
    assert_eq!(native.control_observation(false).unwrap(), before);
    assert!(mailbox.try_recv().unwrap().is_none());

    let mut other = source.clone();
    let mut unshown = other.navigation.workspaces[0].clone();
    unshown.workspace_id =
        orchbee_workbench_protocol::WorkbenchWorkspaceId::parse(&format!("{:032x}", 950)).unwrap();
    other.navigation.workspaces.push(unshown.clone());
    command.intent = ClientViewIntent::WorkspaceView {
        workspace_id: unshown.workspace_id.clone(),
    };
    let view = native
        .read_workspace_view(&command, &other, viewport, SidebarSurface::Hidden)
        .unwrap();
    assert!(!view.shown && view.areas.is_empty());
    assert_eq!(view.focus, ClientWorkspaceFocus::None {});
}

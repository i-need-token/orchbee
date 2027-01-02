//! Anchored placement, cascade geometry and hidden-candidate evidence for compact context menus.
use super::*;
use crate::action_menu::{MenuAnchor, MenuHeading, MenuSelection, MenuTarget, MenuUnavailable};
use crate::existing_branch::{ExistingBranch, Opens};
use orchbee_workbench_protocol::{WorkbenchDirectoryPath, WorkbenchProjectId, WorktreeReference};

/// What the Project menu lists here: a row that opens a submenu, then the Project's own.
const PROJECT_ROWS: [MenuAction; 3] = [
    MenuAction::OpenWorktree,
    MenuAction::RenameProject,
    MenuAction::DeleteProject,
];
/// Lines of the Project menu: its rows, and a separator before each of the last two.
const PROJECT_LINES: u16 = 5;

fn project() -> WorkbenchProjectId {
    WorkbenchProjectId::parse(&format!("{:032x}", 2)).unwrap()
}

/// A painted sidebar row that owns the pressed or focused cell.
fn sidebar_row(y: u16) -> (Rect, HitTarget) {
    let target = crate::machine_picker::SidebarTarget::Project {
        machine: crate::machine_picker::Choice::Local,
        session_id: orchbee_workbench_protocol::SessionId::parse(&format!("{:032x}", 1)).unwrap(),
        project_id: project(),
    };
    (Rect::new(0, y, 29, 3), HitTarget::SidebarMenu(target))
}

fn inside(rect: Rect, x: u16, y: u16) -> bool {
    (rect.x..rect.right()).contains(&x) && (rect.y..rect.bottom()).contains(&y)
}

struct Painted {
    draw: Option<MenuDraw>,
    buffer: Buffer,
    map: FrameHitMap,
}

impl Painted {
    fn draw(&self) -> &MenuDraw {
        self.draw.as_ref().expect("the menu is presented")
    }

    fn row(&self, position: usize) -> Rect {
        action_row_rect_for(&self.map, self.buffer.area, self.draw().token, position)
    }

    /// The active frame from its first painted row; `lines` counts its rows, separators and
    /// headings.
    fn frame(&self, lines: u16) -> Rect {
        let row = self.row(self.draw().first);
        Rect::new(row.x - 1, row.y - 1, row.width + 2, lines + 2)
    }

    /// Whether every listed cell of one line uses the selection surface.
    fn selected(&self, y: u16, mut columns: impl Iterator<Item = u16>, theme: &Theme) -> bool {
        columns.all(|x| self.buffer[(x, y)].bg == theme.color(Role::SurfaceSelection))
    }
}

fn paint(
    size: (u16, u16),
    trigger: Option<(Rect, HitTarget)>,
    menu: MenuView<'_>,
    parents: &[MenuView<'_>],
    theme: &Theme,
) -> Painted {
    let (width, height) = size;
    let client = ClientView::new(width);
    let mut terminal = Terminal::new(TestBackend::new(width, height)).unwrap();
    let mut hits = HitMapBuilder::new();
    if let Some((rect, target)) = trigger {
        hits.record(HitLayer::Foreground, rect, target);
    }
    let mut presentation = ModalPresentation::NotPresented;
    terminal
        .draw(|frame| {
            presentation = render(
                frame,
                frame.area(),
                menu,
                parents,
                client.bindings(),
                Locale::EnUs,
                theme,
                &mut hits,
            );
        })
        .unwrap();
    if matches!(menu.source, MenuTarget::Pane(_)) {
        crate::tui_render::test_capture::capture_screen(
            &mut terminal,
            &format!(
                "panel-menu-{width}x{height}-{:?}-{}",
                menu.anchor.map(|anchor| match anchor {
                    MenuAnchor::Pointer { row, .. } | MenuAnchor::Row { row, .. } => row,
                }),
                theme.name
            ),
            Locale::EnUs,
            theme,
        );
    }
    Painted {
        draw: presentation.into_presented(),
        buffer: terminal.backend().buffer().clone(),
        map: hits.finish(),
    }
}

fn project_menu(anchor: MenuAnchor) -> ActionMenu {
    let mut menu = ActionMenu::default();
    assert!(menu.open_for(
        MenuTarget::Project(project()),
        "Project".into(),
        PROJECT_ROWS.to_vec(),
        Some(anchor),
    ));
    menu
}

/// The list of Open Existing Branch ▸ and its line count: the first of `count` branches is on disk,
/// so a heading stands above it and another one above the rest.
fn branches_menu(count: usize, anchor: MenuAnchor) -> (ActionMenu, u16) {
    let actions = (0..count)
        .map(|index| {
            MenuAction::OpenBranch(Box::new(ExistingBranch {
                branch: Some(WorktreeReference::parse(&format!("feature/branch-{index}")).unwrap()),
                on_disk: index == 0,
                opens: Opens::Checkout(
                    WorkbenchDirectoryPath::parse(&format!("C:/trees/{index}")).unwrap(),
                ),
                repositories: Vec::new(),
                remote: None,
            }))
        })
        .collect();
    let mut menu = ActionMenu::default();
    assert!(menu.open_for(
        MenuTarget::Branches(Some(project())),
        String::new(),
        actions,
        Some(anchor),
    ));
    menu.set_labels(|action| match action {
        MenuAction::OpenBranch(branch) => Some(branch.name().to_owned()),
        _ => None,
    });
    let headings = if count > 1 { 2 } else { 1 };
    (menu, u16::try_from(count).unwrap() + headings)
}

#[test]
fn pointer_menu_opens_at_the_pressed_column_below_its_trigger_else_above_and_shifts_left() {
    let theme = Theme::terminal_native();
    // Below the complete sidebar row, starting at the pressed column.
    let (row, target) = sidebar_row(4);
    let menu = project_menu(MenuAnchor::Pointer { column: 6, row: 5 });
    let painted = paint(
        (80, 24),
        Some((row, target)),
        menu.view().unwrap(),
        &[],
        &theme,
    );
    let frame = painted.frame(PROJECT_LINES);
    assert_eq!((frame.x, frame.y), (6, row.bottom()));

    // Without room below, the frame ends on the row above the trigger.
    let (row, target) = sidebar_row(18);
    let menu = project_menu(MenuAnchor::Pointer { column: 6, row: 19 });
    let painted = paint(
        (80, 24),
        Some((row, target)),
        menu.view().unwrap(),
        &[],
        &theme,
    );
    let frame = painted.frame(PROJECT_LINES);
    assert_eq!((frame.x, frame.bottom()), (6, row.y));

    // Near the right edge, it shifts left to stay inside the viewport.
    let menu = project_menu(MenuAnchor::Pointer { column: 70, row: 2 });
    let painted = paint((80, 24), None, menu.view().unwrap(), &[], &theme);
    let frame = painted.frame(PROJECT_LINES);
    assert_eq!((frame.right(), frame.y), (80, 3));
    assert!(frame.x < 70);

    // With neither side fitting, the larger side shortens the frame and its rows scroll.
    let (row, target) = sidebar_row(2);
    let menu = project_menu(MenuAnchor::Pointer { column: 6, row: 3 });
    let painted = paint(
        (80, 8),
        Some((row, target)),
        menu.view().unwrap(),
        &[],
        &theme,
    );
    assert_eq!(painted.draw().visible_rows, 1);
    let first = painted.row(painted.draw().first);
    assert_eq!(first.y - 1, row.bottom(), "the trigger row stays uncovered");

    // A window shrunk below the pressed cell keeps the frame inside the new viewport.
    let menu = project_menu(MenuAnchor::Pointer {
        column: 100,
        row: 30,
    });
    let painted = paint((80, 24), None, menu.view().unwrap(), &[], &theme);
    let frame = painted.frame(PROJECT_LINES);
    assert!(frame.right() <= 80 && frame.bottom() <= 24);

    // Fewer than three rows on either side refuses the menu and its input.
    let (row, target) = sidebar_row(1);
    let menu = project_menu(MenuAnchor::Pointer { column: 6, row: 2 });
    let painted = paint(
        (80, 5),
        Some((row, target)),
        menu.view().unwrap(),
        &[],
        &theme,
    );
    assert!(painted.draw.is_none());
    assert!((0..5).all(|y| (0..80).all(|x| !matches!(
        painted.map.hit_target_at(x, y),
        Some(HitTarget::ActionMenuRow { .. })
    ))));
}

#[test]
fn keyboard_row_menu_opens_beside_its_row_and_moves_up_only_to_fit() {
    let theme = Theme::terminal_native();
    let (row, target) = sidebar_row(4);
    let menu = project_menu(MenuAnchor::Row { column: 0, row: 4 });
    let painted = paint(
        (80, 24),
        Some((row, target)),
        menu.view().unwrap(),
        &[],
        &theme,
    );
    let frame = painted.frame(PROJECT_LINES);
    assert_eq!((frame.x, frame.y), (row.right(), row.y));

    let (row, target) = sidebar_row(20);
    let menu = project_menu(MenuAnchor::Row { column: 0, row: 20 });
    let painted = paint(
        (80, 24),
        Some((row, target)),
        menu.view().unwrap(),
        &[],
        &theme,
    );
    let frame = painted.frame(PROJECT_LINES);
    assert_eq!((frame.x, frame.bottom()), (row.right(), 24));
    assert!(frame.y < row.y);
}

#[derive(Clone, Copy, Debug)]
enum Side {
    Right,
    Left,
    Over,
}

#[test]
fn cascade_opens_level_with_its_row_right_else_left_else_over_the_parent_end() {
    // Viewport, pressed cell, branch count, expected side, and whether the child moves up to fit.
    let cases = [
        ((80, 24), (6, 2), 2, Side::Right, false),
        ((80, 24), (60, 2), 2, Side::Left, false),
        ((60, 24), (20, 2), 2, Side::Over, false),
        ((80, 10), (6, 9), 5, Side::Right, true),
    ];
    for theme in [Theme::terminal_native(), Theme::orchbee_dark()] {
        for (size, (column, row), branches, side, moved) in cases {
            let anchor = MenuAnchor::Pointer { column, row };
            let parent = project_menu(anchor);
            let alone = paint(size, None, parent.view().unwrap(), &[], &theme);
            let parent_frame = alone.frame(PROJECT_LINES);
            let open = alone.row(0);
            let retained = parent.retain().unwrap();

            let (child, lines) = branches_menu(branches, anchor);
            let mut view = child.view().unwrap();
            view.has_parent = true;
            let painted = paint(size, None, view, &[retained.view(false)], &theme);
            let token = painted.draw().token;
            let first = painted.row(0);
            // The heading of the branches on disk stands above the first row.
            let below = painted.frame(lines);
            let frame = Rect::new(below.x, below.y - 1, below.width, below.height);
            let context = format!("{side:?} {size:?}: {frame:?} beside {parent_frame:?}");
            match side {
                Side::Right => assert_eq!(frame.x, parent_frame.right(), "{context}"),
                Side::Left => assert_eq!(frame.right(), parent_frame.x, "{context}"),
                Side::Over => {
                    assert_eq!(frame.right(), size.0, "{context}");
                    assert!(
                        parent_frame.x < frame.x && frame.x < parent_frame.right(),
                        "{context}"
                    );
                }
            }
            if moved {
                assert_eq!(frame.bottom(), size.1, "{context}");
                assert!(frame.y + 1 < open.y, "{context}");
            } else {
                assert_eq!(frame.y + 1, open.y, "level with the open row: {context}");
            }

            // The parent keeps its frame and title. Its open row keeps the fill without the
            // marker, and every visible parent cell returns to it instead of acting on a row.
            let uncovered = |y: u16| (open.x..open.right()).filter(move |x| !inside(frame, *x, y));
            assert_eq!(painted.buffer[(open.x, open.y)].symbol(), " ", "{context}");
            assert!(
                painted.selected(open.y, uncovered(open.y), &theme),
                "{context}"
            );
            assert!(
                !painted.selected(open.y + 1, uncovered(open.y + 1), &theme),
                "{context}"
            );
            let title = (parent_frame.x..parent_frame.right())
                .filter(|x| !inside(frame, *x, parent_frame.y))
                .map(|x| painted.buffer[(x, parent_frame.y)].symbol())
                .collect::<String>();
            assert!(title.contains("Project"), "{title}: {context}");
            // Each other parent row returns with itself as the candidate, so a resting pointer
            // can choose it; the open row and the frame return to the opening row.
            let rows = (1..PROJECT_ROWS.len())
                .map(|position| (alone.row(position).y, position))
                .collect::<Vec<_>>();
            for y in parent_frame.y..parent_frame.bottom() {
                for x in (parent_frame.x..parent_frame.right()).filter(|x| !inside(frame, *x, y)) {
                    assert!(
                        matches!(
                            painted.map.hit_target_at(x, y),
                            Some(HitTarget::ActionMenuControl { token: owner, back: true })
                                if *owner == token
                        ),
                        "({x}, {y}) {context}"
                    );
                    let row = rows
                        .iter()
                        .find(|(row_y, _)| *row_y == y)
                        .filter(|_| x > parent_frame.x && x < parent_frame.right() - 1);
                    let expected = row.map_or(MenuControl::Back, |(_, position)| {
                        MenuControl::ParentRow(*position)
                    });
                    assert!(
                        matches!(
                            painted.map.interaction_at(x, y).map(|hit| hit.target),
                            Some(InteractionTarget::ActionMenuControl { control, .. })
                                if control == expected
                        ),
                        "({x}, {y}) {expected:?} {context}"
                    );
                }
            }

            // The untitled child holds the keyboard candidate. Its heading starts in the label
            // column, is secondary text and is never a row; a branch's row shows its name.
            let border = (frame.x + 1..frame.right() - 1)
                .map(|x| painted.buffer[(x, frame.y)].symbol())
                .collect::<String>();
            assert!(!border.chars().any(char::is_alphanumeric), "{border}");
            assert_eq!(
                visible_row_text(&painted.buffer, painted.row(1)).trim(),
                "feature/branch-1"
            );
            assert_text_at(
                &painted.buffer,
                first.x,
                first.y,
                theme.glyphs.navigation_marker,
            );
            let heading = Locale::EnUs.menu_heading(MenuHeading::OtherBranches, "");
            let heading_y = (frame.y + 1..frame.bottom() - 1)
                .find(|y| {
                    visible_row_text(&painted.buffer, Rect::new(frame.x, *y, frame.width, 1))
                        .contains(heading.as_ref())
                })
                .expect("the heading of the other branches is painted");
            let label_x =
                first.x + u16::try_from(display_width(theme.glyphs.navigation_marker)).unwrap();
            assert_text_at(&painted.buffer, label_x, heading_y, &heading);
            let secondary = theme.style(Role::TextSecondary);
            let cell = &painted.buffer[(label_x, heading_y)];
            assert!(secondary.fg.is_none_or(|fg| cell.fg == fg), "{context}");
            assert!(cell.modifier.contains(secondary.add_modifier), "{context}");
            assert!((frame.x..frame.right()).all(|x| !matches!(
                painted.map.hit_target_at(x, heading_y),
                Some(HitTarget::ActionMenuRow { .. })
            )));
        }
    }
}

/// The grey row and the moment it stops being grey leave every painted cell of the frame's
/// geometry alone: the reason takes the bottom edge, and only for the candidate.
#[test]
fn a_context_menu_keeps_its_height_and_shows_a_reason_on_its_bottom_edge() {
    let theme = Theme::terminal_native();
    let anchor = MenuAnchor::Pointer { column: 6, row: 2 };
    let reason = MenuUnavailable::NoSelection;
    let mut menu = project_menu(anchor);
    menu.select_action(MenuAction::RenameProject);
    let bottom = |painted: &Painted| {
        let frame = painted.frame(PROJECT_LINES);
        (frame, frame.bottom() - 1)
    };
    let enabled = paint((80, 24), None, menu.view().unwrap(), &[], &theme);
    let (frame, edge) = bottom(&enabled);
    let line = |painted: &Painted, y: u16| -> String {
        (frame.x..frame.right())
            .map(|x| painted.buffer[(x, y)].symbol())
            .collect()
    };
    let border = line(&enabled, edge);
    assert!(border.starts_with(theme.corners.to_border_set().bottom_left));

    menu.refresh_availability(|action| {
        matches!(action, MenuAction::RenameProject).then_some(reason)
    });
    let greyed = paint((80, 24), None, menu.view().unwrap(), &[], &theme);
    let (greyed_frame, greyed_edge) = bottom(&greyed);
    assert_eq!(greyed_frame, frame, "the frame stays where it was");
    assert_eq!(greyed_edge, edge);
    let painted = line(&greyed, edge);
    assert!(
        painted.contains(Locale::EnUs.menu_unavailable(reason).unwrap()),
        "{painted}"
    );
    assert!(painted.starts_with(theme.corners.to_border_set().bottom_left));
    assert!(painted.ends_with(theme.corners.to_border_set().bottom_right));

    // Off the grey row, the edge is a plain border again.
    menu.select_action(MenuAction::DeleteProject);
    let elsewhere = paint((80, 24), None, menu.view().unwrap(), &[], &theme);
    assert_eq!(bottom(&elsewhere).0, frame);
    assert_eq!(line(&elsewhere, edge), border);
}

/// A reason longer than the rows widens the menu only while the candidate shows it, and then whole.
#[test]
fn a_reason_widens_a_context_menu_only_while_it_shows() {
    let theme = Theme::terminal_native();
    let reason = MenuUnavailable::OtherMachine;
    let words = Locale::EnUs.menu_unavailable(reason).unwrap();
    let lines = PROJECT_LINES;
    let mut menu = project_menu(MenuAnchor::Pointer { column: 6, row: 2 });
    menu.select_action(MenuAction::DeleteProject);
    let plain = paint((80, 24), None, menu.view().unwrap(), &[], &theme).frame(lines);

    menu.refresh_availability(|action| {
        matches!(action, MenuAction::RenameProject).then_some(reason)
    });
    let elsewhere = paint((80, 24), None, menu.view().unwrap(), &[], &theme);
    assert_eq!(
        elsewhere.frame(lines),
        plain,
        "a reason that does not show adds no width"
    );

    menu.select_action(MenuAction::RenameProject);
    let shown = paint((80, 24), None, menu.view().unwrap(), &[], &theme);
    let frame = shown.frame(lines);
    let edge = (frame.x..frame.right())
        .map(|x| shown.buffer[(x, frame.bottom() - 1)].symbol())
        .collect::<String>();
    assert!(edge.contains(words), "the reason shows whole: {edge}");
}

#[test]
fn clicked_submenu_paints_no_candidate_or_reason_until_a_key_reveals_its_first_row() {
    let theme = Theme::terminal_native();
    let anchor = MenuAnchor::Pointer { column: 6, row: 2 };
    let retained = project_menu(anchor).retain().unwrap();
    let (mut child, _) = branches_menu(1, anchor);
    child.refresh_availability(|_| Some(MenuUnavailable::NoSelection));
    child.hide_candidate();
    let reasons = [Locale::EnUs
        .menu_unavailable(MenuUnavailable::NoSelection)
        .unwrap()];
    for revealed in [false, true] {
        if revealed {
            child.select(MenuSelection::Next);
        }
        let mut view = child.view().unwrap();
        view.has_parent = true;
        let painted = paint((80, 24), None, view, &[retained.view(false)], &theme);
        let draw = painted.draw().clone();
        assert_eq!(draw.candidate_visible, revealed);
        let first = painted.row(0);
        assert_eq!(
            painted.buffer[(first.x, first.y)].symbol() == theme.glyphs.navigation_marker,
            revealed
        );
        assert_eq!(
            painted.selected(first.y, first.x..first.right(), &theme),
            revealed
        );
        let text = visible_buffer_text(&painted.buffer);
        assert_eq!(
            reasons.iter().any(|reason| text.contains(reason)),
            revealed,
            "only a visible candidate explains why it is unavailable: {text}"
        );
        assert!(child.presented(draw));
    }
}

#[test]
fn panel_menu_keeps_every_action_when_either_side_of_the_pointer_has_room() {
    use crate::action_menu::PANE_ACTIONS;
    use crate::workbench_state::{AttachmentKey, PaneKey, PaneRef};
    use orchbee_workbench_protocol::{WorkbenchPanelId, WorkbenchTabId};
    let pane = PaneRef::new(
        PaneKey::new(
            AttachmentKey::new(1, WorkbenchTabId::parse(&format!("{:032x}", 1)).unwrap()),
            WorkbenchPanelId::parse(&format!("{:032x}", 2)).unwrap(),
        ),
        1,
    );
    for (width, height) in [(80, 27), (120, 36)] {
        for row in [1, height - 2] {
            let mut menu = ActionMenu::default();
            assert!(menu.open_for(
                MenuTarget::Pane(pane.clone()),
                "Command Prompt".into(),
                PANE_ACTIONS.to_vec(),
                Some(MenuAnchor::Pointer { column: 14, row })
            ));
            menu.refresh_availability(|action| {
                (action == MenuAction::CopySelection)
                    .then_some(MenuUnavailable::ProjectWorkspaceRequired)
            });
            menu.select_action(MenuAction::CopySelection);
            for theme in [
                Theme::terminal_native(),
                Theme::orchbee_light().quantize(crate::tui_theme::ColorLevel::Ansi16),
                Theme::orchbee_dark().quantize(crate::tui_theme::ColorLevel::Ansi16),
            ] {
                let painted = paint((width, height), None, menu.view().unwrap(), &[], &theme);
                assert_eq!(painted.draw().first, 0);
                assert_eq!(painted.draw().visible_rows, PANE_ACTIONS.len());
                for position in 0..PANE_ACTIONS.len() {
                    let rect = painted.row(position);
                    assert!(rect.bottom() <= height);
                    assert_ne!(rect.y, row, "the trigger stays uncovered");
                }
                let first = painted.row(0);
                let label = &painted.buffer[(first.x + 1, first.y)];
                assert_ne!(
                    label.fg, label.bg,
                    "disabled selected text must remain legible"
                );
                assert!(
                    !painted
                        .buffer
                        .content()
                        .iter()
                        .any(|cell| cell.symbol() == theme.glyphs.scrollbar_thumb),
                    "a menu with every row visible needs no scroll cue"
                );
            }
        }
    }
}

#[test]
fn a_context_menu_with_hidden_rows_paints_a_scroll_cue() {
    let theme = Theme::terminal_native();
    let (menu, _) = branches_menu(40, MenuAnchor::Pointer { column: 6, row: 12 });
    for size in [(80, 24), (120, 36)] {
        let painted = paint(size, None, menu.view().unwrap(), &[], &theme);
        assert!(painted.draw().visible_rows < menu.view().unwrap().actions.len());
        assert!(
            painted
                .buffer
                .content()
                .iter()
                .any(|cell| cell.symbol() == theme.glyphs.scrollbar_thumb),
            "hidden rows need a visible scrollbar"
        );
    }
}

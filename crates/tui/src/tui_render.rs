//! Composes the Client's terminal frame and interaction receipts from admitted feature views,
//! viewport geometry, and visual roles. It paints and reports what was drawn without owning
//! feature transitions, input admission, or backend effects.

// module-layer: presentation
// Primitives and recurring compositions stay as the shared component layer; business surfaces
// move to their features.

use ratatui::{
    Frame,
    layout::{Constraint, Layout, Rect},
    style::Modifier,
    text::{Line, Span, Text},
    widgets::{Block, Borders, Clear, Padding, Paragraph},
};
mod action_line;
mod action_menu;
#[cfg(test)]
pub(crate) fn render_action_menu_for_test(
    frame: &mut Frame<'_>,
    content: Rect,
    menu: crate::action_menu::MenuView<'_>,
    bindings: &crate::client_view::Bindings,
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) -> ModalPresentation<crate::action_menu::MenuDraw> {
    action_menu::render(frame, content, menu, &[], bindings, locale, theme, hits)
}
mod settings;

#[cfg(test)]
pub(crate) fn render_settings_for_test(
    frame: &mut Frame<'_>,
    content: Rect,
    view: crate::native_settings::View<'_>,
    pending: bool,
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) -> ModalPresentation<crate::native_settings::SettingsDraw> {
    settings::render(frame, content, view, pending, false, locale, theme, hits)
}

/// The Settings dialog's status line in the full viewport `area`.
#[cfg(any(test, feature = "test-support"))]
pub(crate) fn settings_status_area(area: Rect) -> Rect {
    settings::status_area(area)
}

use crate::agent_board::AgentBoardDraw;
use crate::client_view::{ClientView, Overlay};
use crate::localization::{
    ClientProjectionStatus, DisplayController, DisplayPhase, Locale, RecoveryVerb, RefreshStatus,
    ShellText,
};
use crate::read_only_view::ReadOnlyTarget;
use crate::terminal_text::{
    display_width, line_display_width, sanitize_terminal_text, truncate_display, wrap_text,
};
use crate::tui_composition::{
    CaptureClaims, CaptureOwner, ClientCaptureClaims, WorkbenchCaptureOwner,
    client_chrome_overlay_allowed, project_capture,
};
use crate::tui_hit_map::{
    HitLayer, HitMapBuilder, HitTarget, InteractionSpec, InteractionTarget, PrimaryContract,
    ProjectedPointer,
};
use crate::tui_layout::{
    CompanionPlace, PaneFrame, ShellAreas, SidebarArea, SidebarLayer, ViewportTier,
    native_terminal_area, place_overlay, project_shell_areas, status_chip_area, terminal_area,
};
use crate::tui_presentation::ModalPresentation;
use crate::tui_theme::{Role, Theme};
use crate::workbench_client::{ClientTabView, DrawReceipt, WorkbenchClientView};
use crate::workbench_projection::ShownContent;
use crate::workbench_state::{CloseStatusToken, CompanionArea};

use crate::localization::TerminalStatus;

mod agent_board;
mod agent_card;
mod agent_sidebar;
mod child_drawer;
mod close_question;
mod content_drag;
pub use content_drag::render_content_drag_preview;
mod content_card;
mod contexts;
pub(crate) mod controls;
mod copy_mode;
mod divider_resize;
mod docked_areas;
mod end_question;
mod environment_marker;
mod file_card;
mod find_bar;
mod floating_areas;
mod floating_boxes;
pub use docked_areas::render_area_separator_preview;
pub use floating_boxes::render_floating_box_preview;
mod held_restore;
mod host_replacement;
mod left_terminals;
mod left_worktrees;
mod machine_login;
pub(crate) mod machine_marks;
mod machine_move;
mod machine_picker;
mod machine_refusal;
mod machine_waiting;
mod matched_text;
mod modal;
pub(crate) use modal::{OverlayFrame, overlay_surface, titled_overlay};
use modal::{overlay_block, overlay_heading, overlay_title};
use panel_page::PanelPage;
use terminal_cells::Caret;
mod link_box;
mod navigator;
mod no_workspace;
mod one_time_hint;
mod page_parts;
mod pane_graphics;
mod pane_titles;
mod panel_close;
mod panel_page;
mod panel_reports;
mod presentation_selector;
mod processes_page;
mod quota_resume;
mod recovery;
mod selection;
mod sessions;
pub use agent_sidebar::render_width_preview;
pub use divider_resize::render_divider_preview;
pub use tabs::render_tab_drag_preview;
mod sidebar_chrome;
mod sidebar_reorder;
pub use sidebar_reorder::render_sidebar_reorder_preview;
mod scrollbar;
mod sidebar_text;
mod sidebar_touch;
mod status_line;
mod tab_bar;
mod tab_close;
mod tab_rename;
mod tabs;
mod terminal_cells;
mod tooltip;
// The owning application's backend tests paint captured cells through the real native writer.
#[cfg(any(test, feature = "test-support"))]
pub use terminal_cells::render as render_terminal_cells;
mod terminal_failure;
mod terminal_runtime;
#[cfg(any(test, feature = "test-support"))]
pub mod test_capture;
mod usage_page;
mod viewport;
mod web_card;
mod workspace_close;
mod workspace_creation;
mod workspace_setup;
mod workspace_sidebar;
mod worktree_launch;

#[cfg(test)]
pub(crate) fn render_tab_rename_for_test(
    frame: &mut Frame<'_>,
    locale: Locale,
    draft: &crate::workbench_client::RenameDraftView<'_>,
    theme: &Theme,
) -> (
    Rect,
    ModalPresentation<crate::workbench_state::rename_draft::RenameDraftToken>,
) {
    tab_rename::render(frame, locale, draft, theme, &mut HitMapBuilder::new())
}

#[derive(Clone, Copy)]
struct SessionStatus<'a> {
    text: &'a str,
    role: Role,
}

impl SessionStatus<'_> {
    fn line(self, width: usize, theme: &Theme) -> Line<'static> {
        let marker = format!("{} ", theme.glyphs.status_bullet);
        let remaining = width.saturating_sub(display_width(&marker));
        Line::from(vec![
            Span::styled(
                truncate_display(&marker, width, theme.glyphs.ellipsis),
                theme.style(self.role),
            ),
            Span::styled(
                truncate_display(self.text, remaining, theme.glyphs.ellipsis),
                theme.style(Role::TextPrimary),
            ),
        ])
    }
}

#[cfg(test)]
pub(crate) fn render_shell(
    frame: &mut Frame<'_>,
    view: &ClientView,
    locale: Locale,
    theme: &Theme,
) {
    render_terminal_shell(frame, view, locale, None, theme, &mut HitMapBuilder::new());
}

/// Paints the shell and records the pointer hit map in the same pass:
/// every painter reports the exact rect it drew, so a recorded region
/// can never disagree with the frame on screen. The shell publishes the
/// staged map only when the whole draw completes.
#[cfg(any(test, feature = "test-support"))]
pub(crate) fn render_terminal_shell(
    frame: &mut Frame<'_>,
    view: &ClientView,
    locale: Locale,
    workbench_client: Option<WorkbenchClientView<'_>>,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) -> DrawReceipt {
    render_terminal_shell_with_resize(
        frame,
        view,
        locale,
        workbench_client,
        theme,
        hits,
        &crate::tui_layout::ResizeProjection::Canonical,
    )
}

/// Paints the Session switcher's open page over everything else; the area it covers.
pub fn render_sessions(
    frame: &mut Frame<'_>,
    view: &ClientView,
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) -> Option<Rect> {
    sessions::render(frame, view, locale, theme, hits)
}

pub fn render_terminal_shell_with_resize<'a>(
    frame: &mut Frame<'_>,
    view: &'a ClientView,
    locale: Locale,
    mut workbench_client: Option<WorkbenchClientView<'a>>,
    theme: &Theme,
    hits: &mut HitMapBuilder,
    resize: &'a crate::tui_layout::ResizeProjection,
) -> DrawReceipt {
    if let Some(native) = workbench_client.as_mut() {
        native.set_resize_projection(resize);
        native.set_machine_picker(&view.machines);
    }
    let area = frame.area();
    let client_claims = ClientCaptureClaims::default();
    let client_claims = client_claims
        .with_machine(view.machines.captures())
        .with_sessions(view.sessions.captures());
    let native_claims = match workbench_client.as_ref() {
        Some(native) => native.capture_claims(),
        _ => CaptureClaims::default(),
    };
    let capture_owner = project_capture(client_claims, native_claims);
    let native_top = |owner| capture_owner == Some(CaptureOwner::Native(owner));
    let shell_text = locale.shell();
    let shell_bindings = view
        .bindings()
        .shell_bindings(shell_text.binding_unbound, theme.glyphs.key_labels().style);
    let bound_text = shell_text.bind(&shell_bindings);
    let text = bound_text.text();
    frame.render_widget(Block::new().style(theme.style(Role::SurfaceCanvas)), area);

    let sidebar_surface = resize.sidebar(view.sidebar_surface());
    let mut areas = project_shell_areas(area, sidebar_surface);
    // The Mobile tier's bar stands for the strip: it paints over the strip's whole area after the
    // workbench, which sees only the bar's content row. Without a Workbench Client that row keeps
    // the strip's unavailable status and restore control.
    let mobile_bar = (areas.tier == ViewportTier::Mobile && !areas.tabs.is_empty())
        .then_some(areas.tabs)
        .filter(|_| workbench_client.is_some());
    if areas.tier == ViewportTier::Mobile {
        areas.tabs = crate::tui_layout::strip_row(areas.tabs);
    }
    // The Tab row includes the hidden sidebar's restore control.
    let tab_row = Role::SurfaceStrip;

    frame
        .buffer_mut()
        .set_style(areas.tabs, theme.style(tab_row));
    let restore_button = if mobile_bar.is_none()
        && view.machines.available
        && areas.sidebar.is_none()
        && !areas.tabs.is_empty()
    {
        sidebar_chrome::take_strip_toggle(area, &mut areas.tabs)
    } else {
        None
    };
    // The hidden sidebar's switcher control follows the toggle on the strip.
    let strip_switcher = restore_button
        .and_then(|_| sessions::take_strip_control(frame, view, locale, theme, &mut areas.tabs));

    let tier = areas.tier;
    if tier != ViewportTier::TooSmall {
        hits.record_action_menu_source(match workbench_client.as_ref() {
            Some(native) => native.action_menu_source(),
            _ => None,
        });
    }
    let position_uncovered = workbench_client.is_some()
        && tier != ViewportTier::TooSmall
        && !view.sessions.stopped()
        && capture_owner.is_none()
        && !view.prefix_active()
        && view.overlay().is_none()
        && !view.navigator_active()
        && !view.machines.sidebar_navigation_active()
        && !view.resize_pending
        && areas.sidebar.is_none_or(|sidebar| !sidebar.covers());
    // Floating windows' boxes and picture-in-picture boxes show at Full alone, over the panes; a
    // smaller window, and boxes that do not fit, count on the status line instead.
    let floats_shown = workbench_client
        .as_ref()
        .is_some_and(|native| native.floats_shown(tier, view.sessions.stopped()));
    let pictures = workbench_client
        .as_ref()
        .map_or_else(Vec::new, |native| native.pictures_in_picture(locale));
    let mut placed_pictures = match workbench_client.as_ref() {
        Some(native) if floats_shown => floating_areas::place_pictures(
            areas.panel,
            &pictures,
            native.picture_views_available(),
            view,
            locale,
            theme,
        ),
        _ => Vec::new(),
    };
    // The Area this window focuses draws live, in place of the layout or in its box; the boxes of
    // the others stand below or above it in their order, unless it shows expanded over them all.
    let live_box = workbench_client
        .as_ref()
        .filter(|_| floats_shown)
        .and_then(|native| native.shown_box_area(&areas));
    let shown_area = workbench_client
        .as_ref()
        .and_then(|native| native.shown_area_id().cloned());
    let floating_boxes = workbench_client
        .as_ref()
        .map_or_else(Vec::new, |native| native.floating_boxes());
    let unshown_boxes = floating_boxes
        .iter()
        .filter(|shown| Some(&shown.terminal_context_id) != shown_area.as_ref())
        .count();
    // The other visible Areas draw live as well: the layout beneath the focused box, then the
    // boxes in their order, below the focused box or above it.
    let companions = match workbench_client.as_ref() {
        Some(native) => {
            let order =
                |terminal_context_id: &orchbee_workbench_protocol::WorkbenchTerminalContextId| {
                    floating_boxes
                        .iter()
                        .position(|shown| &shown.terminal_context_id == terminal_context_id)
                };
            let shown_order = shown_area.as_ref().and_then(order);
            native
                .companion_places(&areas, view.sessions.stopped())
                .into_iter()
                .map(|(area, place)| {
                    let above = matches!(place, CompanionPlace::Box(_))
                        && (live_box.is_none()
                            || area.location.terminal_context_id().and_then(order) > shown_order);
                    (area, place, above)
                })
                .collect()
        }
        None => Vec::new(),
    };
    let docked_layout = workbench_client
        .as_ref()
        .and_then(|native| native.docked_layout(&areas));
    let docked_frames = workbench_client
        .as_ref()
        .map_or_else(Vec::new, |native| native.docked_frames(&areas));
    let layout_shown = live_box.is_some()
        || docked_frames
            .iter()
            .any(|(area, _)| Some(area) == shown_area.as_ref());
    // The focused Area's Tab row takes the focus color while other Areas stand beside it.
    let layout_beside = live_box.is_none()
        && layout_shown
        && docked_layout
            .as_ref()
            .is_some_and(|layout| layout.places.len() > 1);
    let floating_marked =
        pictures.len() - placed_pictures.len() + if floats_shown { 0 } else { unshown_boxes };
    let mut picture_views = Vec::new();
    // The terminals of the panes of Areas shown without the focus that read-only views draw, in
    // the order they paint.
    let mut companion_views: Vec<Vec<ReadOnlyTarget>> = Vec::new();
    let mut pages = page_parts::Painted::default();
    let picture_surfaces: Vec<Rect> = placed_pictures
        .iter()
        .map(|picture| picture.area)
        .chain(
            companions.iter().filter(|(_, _, above)| *above).filter_map(
                |(_, place, _)| match place {
                    CompanionPlace::Box(area) => Some(*area),
                    CompanionPlace::Layout { .. } => None,
                },
            ),
        )
        .collect();
    let status_held = status_held(view, workbench_client.as_ref(), capture_owner);
    let status_states = status_held || terminal_speaks(view, workbench_client.as_ref());
    // Host image placements would show through a box, so boxes cover them as any overlay does.
    let graphics_uncovered = position_uncovered && picture_surfaces.is_empty() && !status_states;
    if !graphics_uncovered && let Some(native) = workbench_client.as_ref() {
        native.cover_graphics();
    }

    let mut status_draw: Option<(CloseStatusToken, Rect)> = None;
    let mut prompt = None;
    let mut panel_prompt = None;
    let mut close_box = false;
    let mut worktree_box_cut = false;
    let mut workspace_prompt = None;
    let mut link_box = None;
    let mut end_prompt = None;
    let mut rename = None;
    let mut setup = None;
    let mut worktree = None;
    let mut overlay_refused = false;
    let mut board_draw = None;
    let mut graphics_draws = Vec::new();
    let mut copy_crop = None;
    // The pane cursor is placed after the floating status, so a chip that covers its cell hides it.
    let mut pane_cursor = None;
    let sidebar_status;
    let mut sidebar_status_role = Role::StatusWarning;
    let status_text;
    let mut status_shorter = Vec::new();
    let mut status_persistent = None;
    let mut status_ordinary = false;
    let mut status_notice = false;
    // A notice beside the status, then its shorter forms, longest first; empty for none.
    let mut secondary_notice = Vec::new();

    match workbench_client.as_ref() {
        None => {
            sidebar_status = text.backend_status.to_owned();
            status_text = locale.shell_notice(None).to_owned();
            if tier != ViewportTier::TooSmall {
                render_unavailable_workbench(
                    frame,
                    &areas,
                    text,
                    text.tabs_unavailable,
                    tier,
                    theme,
                );
            }
        }
        Some(native) => {
            let phase_status = native.phase_status_text(locale);
            let close = native.announced_close_status().and_then(|status| {
                let label = status.target_label(locale);
                locale.native_close_status(status.text(&label))
            });
            let workspace_close = native.workspace_close_status().and_then(|status| {
                locale
                    .workspace_close_status(status)
                    .map(|text| (text, locale.workspace_close_status_shorter(status)))
            });
            let status = match (workspace_close, close) {
                (Some((text, shorter)), _) => {
                    // Ordinary widths show a documented shorter form instead of dropping the fact.
                    status_shorter = shorter;
                    text
                }
                (None, Some(status)) => status,
                (None, None) => {
                    let selected = native.status(locale, status_chip_area(&areas).width);
                    status_persistent = selected.persistent;
                    status_ordinary = selected.ordinary;
                    status_notice = selected.notice;
                    status_shorter.extend(selected.shorter);
                    selected.text
                }
            };
            secondary_notice = native
                .notice()
                .map(|notice| locale.native_notice_forms(notice, native.notice_context()))
                .or_else(|| {
                    native
                        .completion_reminder()
                        .map(|reminder| vec![locale.command_completion_reminder(reminder)])
                })
                // The offer waits for an answer, so every passing notice shows before it.
                .or_else(|| {
                    native.confirmation_offer().map(|agent| {
                        locale.confirmation_offer_forms(
                            crate::agent_provider::product_name(agent),
                            crate::localization::CONFIRMATIONS_KEY_SLOT,
                        )
                    })
                })
                .unwrap_or_default();
            // A command's login notice waits while something else holds the keyboard.
            if secondary_notice.is_empty()
                && let Some(sign) = login_deferred(view, locale)
            {
                secondary_notice = vec![sign];
            }
            // Saved machines need a login nobody is asked for.
            if secondary_notice.is_empty()
                && let Some(notice) = view.machines.login_notice()
            {
                secondary_notice = match notice {
                    crate::machine_picker::LoginNotice::One(label) => locale.machines_need_login(
                        Some(&crate::terminal_text::sanitize_terminal_text(label)),
                        1,
                    ),
                    crate::machine_picker::LoginNotice::Many(count) => {
                        locale.machines_need_login(None, count)
                    }
                };
            }
            // The focused terminal's machine, or this computer, needs an update that Settings ›
            // Machines offers.
            if secondary_notice.is_empty() {
                secondary_notice = native.machine_update_notice(locale);
            }
            // The focused terminal's machine waits for an older Session, which switching to it in
            // the Session switcher updates.
            if secondary_notice.is_empty() {
                secondary_notice = native.held_session_notice(locale, &view.sessions);
            }
            // A stopped Session's page says what became of its terminals, so their lost
            // connection names nothing.
            let status = if view.sessions.stopped() {
                status_persistent = None;
                status_ordinary = false;
                status_notice = false;
                status_shorter.clear();
                String::new()
            } else {
                status
            };
            sidebar_status = phase_status.to_owned();
            if native.phase() == DisplayPhase::Ready
                && native
                    .focus_panel_id()
                    .and_then(|panel| native.terminal_end(panel))
                    .is_none()
            {
                sidebar_status_role = Role::StatusSuccess;
            }
            // A notice names a key through a slot; its label is the one dispatch resolves.
            let mut status = status;
            shell_bindings.fill_notice(&mut status);
            for form in status_shorter.iter_mut().chain(&mut secondary_notice) {
                shell_bindings.fill_notice(form);
            }
            status_text = status;
            if secondary_notice.is_empty() && view.notice().is_none() {
                secondary_notice.extend(
                    native
                        .close_set_status()
                        .and_then(|set| locale.close_set_status(set)),
                );
            }
            if tier != ViewportTier::TooSmall {
                // A Tab dragged off its row lands on the Areas of the layout as painted here,
                // beneath the boxes painted after them.
                if native.content_drags() {
                    let areas = docked_frames
                        .iter()
                        .filter(|_| layout_shown)
                        .map(|(area, frame)| crate::tui_hit_map::AreaDrop {
                            area: area.clone(),
                            frame: *frame,
                            name: native
                                .area_named(area, locale)
                                .map(|summary| summary.name)
                                .unwrap_or_default(),
                            row: None,
                            shown: None,
                        })
                        .collect();
                    hits.record_area_drops(crate::tui_hit_map::AreaDrops {
                        areas,
                        own: shown_area.clone().filter(|_| !native.shows_floating_area()),
                        shown: None,
                        stratum: 0,
                    });
                }
                if layout_shown && let Some(layout) = &docked_layout {
                    docked_areas::paint_separators(frame, &layout.separators, theme);
                    // A drag of a separator resizes the Areas beside it through the Area commands.
                    if native.content_drags() {
                        for separator in &layout.separators {
                            hits.record_area_separator(separator.clone());
                        }
                    }
                }
                // The Areas of the layout without the focus, and the boxes below the focused one.
                companion_views.extend(paint_companions(
                    frame,
                    (&companions, areas.panel),
                    false,
                    (native, view, locale),
                    theme,
                    hits,
                    &mut pages,
                ));
                if let Some(live) = live_box {
                    pages.cover(live);
                    floating_boxes::paint_live_box(
                        frame,
                        live,
                        native.box_pane_frame() == PaneFrame::Bare,
                        theme,
                        hits,
                    );
                    // Its corner sizes it ahead of anything the box paints there.
                    if let Some(shown) = shown_area.clone() {
                        let drawn = crate::tui_layout::DrawnFloatingBox::new(
                            frame.area(),
                            shown,
                            areas.panel,
                            live,
                            false,
                        );
                        hits.record_floating_box_grip(drawn, crate::tui_layout::BoxGrip::Corner);
                    }
                }
                render_native_workbench(
                    frame,
                    &native.located(areas),
                    view,
                    locale,
                    native,
                    &phase_status,
                    capture_owner.is_none(),
                    None,
                    theme,
                    hits,
                    graphics_uncovered,
                    &mut graphics_draws,
                    &mut pages,
                    &mut pane_cursor,
                    &mut copy_crop,
                    (live_box.is_some(), layout_beside),
                );
                // A drag floats what it carries on the place at the layout's top right.
                if let Some(place) = content_drag::float_place(areas.panel, locale) {
                    hits.record_drop_float(place);
                }
                // The title row's cells that hold no Tab or control move the box, and two clicks
                // there expand it or return it to its box.
                let title = match live_box {
                    Some(live) => Some((live, false)),
                    None if floats_shown && native.shows_floating_area() => {
                        Some((areas.tabs, true))
                    }
                    None => None,
                };
                if let (Some((area, expanded)), Some(shown)) = (title, shown_area.clone()) {
                    let drawn = crate::tui_layout::DrawnFloatingBox::new(
                        frame.area(),
                        shown,
                        areas.panel,
                        area,
                        expanded,
                    );
                    hits.record_floating_box_grip(drawn, crate::tui_layout::BoxGrip::Title);
                }
                companion_views.extend(paint_companions(
                    frame,
                    (&companions, areas.panel),
                    true,
                    (native, view, locale),
                    theme,
                    hits,
                    &mut pages,
                ));
                picture_views = floating_areas::render_pictures(
                    frame,
                    std::mem::take(&mut placed_pictures),
                    |target| native.picture_last_line(target),
                    locale,
                    theme,
                    hits,
                );
            }
        }
    }

    if let (Some(bar), Some(native)) = (mobile_bar, workbench_client.as_ref()) {
        tab_bar::render_native(
            frame,
            bar,
            tab_bar::Native {
                view,
                native,
                locale,
                theme,
                toggle: view.machines.available && areas.sidebar.is_none(),
            },
            hits,
        );
    }
    if let Some((rect, label)) = &strip_switcher {
        sessions::render_strip_control(frame, (*rect, label), view, theme, hits);
    }
    if let Some(button) = restore_button {
        sidebar_chrome::render_strip_toggle(
            frame,
            button,
            &sidebar_chrome::Context {
                view,
                locale,
                theme,
                layer: HitLayer::Foreground,
            },
            hits,
        );
    }

    if tier != ViewportTier::TooSmall
        && capture_owner == Some(CaptureOwner::Copy)
        && let Some(native) = workbench_client.as_ref()
        && let Some(copy) = native.copy_mode()
    {
        copy_mode::render_controls(frame, view, copy, locale, theme, hits);
    }

    let session_status = SessionStatus {
        text: &sidebar_status,
        role: sidebar_status_role,
    };
    if tier == ViewportTier::TooSmall {
        render_too_small_notice(frame, areas.body, text, theme);
    }

    if tier != ViewportTier::TooSmall {
        // A presented sidebar overlay owns the pointer before its rows paint, so each row's
        // draw-time pointer projection resolves against the same overlay layers as the
        // published frame. Claiming it afterwards left the candidate rows exposed to the
        // panes below and their hover band never matched.
        if view
            .overlay()
            .filter(|_| client_chrome_overlay_allowed(capture_owner))
            == Some(Overlay::BusinessSidebar)
            && let Some(sidebar) = areas.sidebar
        {
            hits.mark_overlay_active();
            hits.record(
                HitLayer::OverlaySurface,
                sidebar.area,
                HitTarget::OverlaySurface,
            );
        }
        if let Some(sidebar) = areas.sidebar {
            if view.machines.available {
                let captured = capture_owner.is_some();
                // An open row menu keeps its target row as it was when the menu opened.
                let hold = if native_top(WorkbenchCaptureOwner::ActionMenu) {
                    workbench_client
                        .as_ref()
                        .and_then(|native| sidebar_menu_hold(view, native))
                } else {
                    None
                };
                let mut covered_sidebar = HitMapBuilder::new();
                agent_sidebar::render(
                    frame,
                    sidebar,
                    agent_sidebar::RenderContext {
                        update: workbench_client
                            .as_ref()
                            .and_then(WorkbenchClientView::update_version),
                        view,
                        sidebar_surface,
                        locale,
                        creation: match workbench_client.as_ref() {
                            Some(native) => native.workspace_creation_preview(),
                            _ => None,
                        },
                        backend_status: session_status,
                        theme,
                        input: if hold.as_ref().is_some_and(|(_, keyboard)| *keyboard)
                            && view.machines.sidebar_navigation_active()
                        {
                            // A keyboard-opened row menu leaves the sidebar its focus.
                            agent_sidebar::SidebarInput::Navigation
                        } else if captured
                            || view
                                .overlay()
                                .is_some_and(|overlay| overlay != Overlay::BusinessSidebar)
                        {
                            agent_sidebar::SidebarInput::Suppressed
                        } else if view.machines.sidebar_navigation_active() {
                            agent_sidebar::SidebarInput::Navigation
                        } else {
                            agent_sidebar::SidebarInput::Terminal
                        },
                        held: hold
                            .as_ref()
                            .filter(|(_, keyboard)| !*keyboard)
                            .map(|(target, _)| target),
                    },
                    Some(if captured {
                        &mut covered_sidebar
                    } else {
                        &mut *hits
                    }),
                );
                if captured {
                    hits.record_covered_sidebar_geometry(covered_sidebar);
                }
            } else {
                render_sidebar(frame, sidebar, text, session_status, theme);
            }
        }
        // The Tab list covers the window as the sidebar list does. Under a capture, such as the
        // Tab menu opened from one of its rows, it keeps only the geometry that menu anchors to.
        if view.tab_list_open()
            && let Some(native) = workbench_client.as_ref()
        {
            let context = tabs::list::Context {
                native,
                view,
                locale,
                theme,
            };
            if client_chrome_overlay_allowed(capture_owner) {
                hits.mark_overlay_active();
                hits.record(HitLayer::OverlaySurface, area, HitTarget::OverlaySurface);
                tabs::list::render(frame, area, &context, hits);
            } else {
                let mut covered = HitMapBuilder::new();
                tabs::list::render(frame, area, &context, &mut covered);
                hits.record_covered_sidebar_geometry(covered);
            }
        }

        let overlay = match view
            .overlay()
            .filter(|_| client_chrome_overlay_allowed(capture_owner))
        {
            Some(Overlay::WorkbenchNavigator) => Some(navigator::render(
                frame,
                frame.area(),
                text,
                locale,
                view,
                match workbench_client.as_ref() {
                    Some(native) => Some(native),
                    _ => None,
                },
                theme,
                hits,
            )),

            // The sidebar overlay claimed the pointer before its rows painted; without a
            // sidebar area it is refused.
            Some(Overlay::BusinessSidebar) => areas.sidebar.is_none().then_some(None),
            // The Tab list claimed the pointer before its rows painted; without a Workbench
            // Client it has no Tabs and is refused.
            Some(Overlay::TabList) => workbench_client.is_none().then_some(None),
            None => None,
        };
        if let Some(None) = overlay {
            overlay_refused = true;
        }
        if let Some(Some(area)) = overlay {
            // A presented chrome overlay owns the pointer: clicks on its
            // body die on the surface, and an outside click resolves as
            // the backdrop that dismisses it.
            hits.mark_overlay_active();
            hits.record(HitLayer::OverlaySurface, area, HitTarget::OverlaySurface);
        }

        // The Start Agent picker is Client-owned rather than a ClientView
        // overlay: it paints above the workbench (and any chrome overlay)
        // but below armed modals, and its painted truth settles input
        // capture through the draw receipt.
        if native_top(WorkbenchCaptureOwner::AgentBoard)
            && let Some(native) = workbench_client.as_ref()
            && let Some(board) = native.agent_board()
        {
            board_draw = Some(agent_board::render(frame, text, board, theme, hits));
        }

        if native_top(WorkbenchCaptureOwner::LinkBox)
            && let Some(native) = workbench_client.as_ref()
            && let Some(card) = native.link_box()
        {
            let (area, token) = link_box::render(frame, locale, card, view, theme, hits);
            status_draw = status_draw.filter(|(_, status_area)| !status_area.intersects(area));
            link_box = Some(token);
        }
        if native_top(WorkbenchCaptureOwner::EndQuestion)
            && let Some(native) = workbench_client.as_ref()
            && let Some(question) = native.end_question()
        {
            let (area, token) = end_question::render(frame, locale, question, theme, hits);
            status_draw = status_draw.filter(|(_, status_area)| !status_area.intersects(area));
            end_prompt = Some(token);
        }
        if native_top(WorkbenchCaptureOwner::WorkspaceClose)
            && let Some(native) = workbench_client.as_ref()
            && let Some(confirmation) = native.workspace_close_confirmation()
        {
            let (area, token) = workspace_close::render(frame, locale, confirmation, theme, hits);
            status_draw = status_draw.filter(|(_, status_area)| !status_area.intersects(area));
            workspace_prompt = Some(token);
        }
        if native_top(WorkbenchCaptureOwner::TabClose)
            && let Some(native) = workbench_client.as_ref()
            && let Some(confirmation) = native.close_confirmation()
        {
            let modal = tab_close::render(frame, locale, &confirmation, theme, hits);
            status_draw = status_draw.filter(|(_, area)| !area.intersects(modal.area));
            prompt = Some(modal.prompt);
            close_box = modal.boxed;
        }
        if native_top(WorkbenchCaptureOwner::PanelClose)
            && let Some(native) = workbench_client.as_ref()
            && let Some(confirmation) = native.panel_close_confirmation()
        {
            let modal = panel_close::render(frame, locale, &confirmation, theme, hits);
            status_draw = status_draw.filter(|(_, area)| !area.intersects(modal.area));
            prompt = None;
            panel_prompt = Some(modal.prompt);
            close_box = modal.boxed;
        }
        if native_top(WorkbenchCaptureOwner::Rename)
            && let Some(native) = workbench_client.as_ref()
            && let Some(draft) = native.rename_draft()
        {
            let (area, token) = tab_rename::render(frame, locale, &draft, theme, hits);

            status_draw = status_draw.filter(|(_, status_area)| !status_area.intersects(area));
            prompt = None;
            panel_prompt = None;
            rename = Some(token);
        }
        if native_top(WorkbenchCaptureOwner::Setup)
            && let Some(native) = workbench_client.as_ref()
            && let Some(draft) = native.setup_draft()
        {
            let (area, token) =
                workspace_setup::render(frame, locale, &draft, native.setup_status(), theme, hits);
            status_draw = status_draw.filter(|(_, status_area)| !status_area.intersects(area));
            prompt = None;
            panel_prompt = None;
            rename = None;
            setup = Some(token);
        }
        if native_top(WorkbenchCaptureOwner::Worktree)
            && let Some(native) = workbench_client.as_ref()
            && let Some(draft) = native.worktree()
        {
            let draw = worktree_launch::render(frame, locale, draft, theme, hits);
            status_draw = status_draw.filter(|(_, status_area)| !status_area.intersects(draw.area));
            prompt = None;
            panel_prompt = None;
            rename = None;
            setup = None;
            worktree = Some(draw.presentation);
            worktree_box_cut = draw.box_cut;
        }
    } else {
        // Geometry is a draw fact, not consent or cancellation. The owner
        // refuses an incarnation that has never painted, or suspends a
        // previously presented task while revoking its current draw proof.
        if workbench_client.as_ref().is_some() {
            if native_top(WorkbenchCaptureOwner::WorkspaceClose) {
                workspace_prompt = Some(ModalPresentation::NotPresented);
            }
            if native_top(WorkbenchCaptureOwner::LinkBox) {
                link_box = Some(ModalPresentation::NotPresented);
            }
            if native_top(WorkbenchCaptureOwner::EndQuestion) {
                end_prompt = Some(ModalPresentation::NotPresented);
            }
            if native_top(WorkbenchCaptureOwner::TabClose) {
                prompt = Some(ModalPresentation::NotPresented);
            }
            if native_top(WorkbenchCaptureOwner::PanelClose) {
                panel_prompt = Some(ModalPresentation::NotPresented);
            }
            if native_top(WorkbenchCaptureOwner::Rename) {
                rename = Some(ModalPresentation::NotPresented);
            }
            if native_top(WorkbenchCaptureOwner::Setup) {
                setup = Some(ModalPresentation::NotPresented);
            }
            if native_top(WorkbenchCaptureOwner::Worktree) {
                worktree = Some(ModalPresentation::NotPresented);
            }
        }
    }

    // An open picker that could not paint at all (too-small viewport)
    // still reports its verdict — input capture never settles on an
    // unpainted surface.
    if native_top(WorkbenchCaptureOwner::AgentBoard)
        && board_draw.is_none()
        && let Some(native) = workbench_client.as_ref()
        && let Some(board) = native.agent_board()
    {
        board_draw = Some(AgentBoardDraw::NotPresented(board.episode()));
    }

    // Only the actual top owner's evaluated geometry can explain this frame.
    // Covered lower owners receive no receipt and publish no recovery chrome.
    enum RecoveryStatus {
        LocalReturn {
            phase: crate::tui_presentation::PresentationPhase,
            verb: RecoveryVerb,
        },
        Plain(&'static str),
    }
    let native_recovery = if let (Some(CaptureOwner::Native(owner)), Some(native)) =
        (capture_owner, workbench_client.as_ref())
    {
        match owner {
            WorkbenchCaptureOwner::WorkspaceClose
                if matches!(
                    workspace_prompt.as_ref(),
                    Some(ModalPresentation::NotPresented)
                ) =>
            {
                native
                    .workspace_close_confirmation()
                    .map(|view| (view.presentation(), RecoveryVerb::Cancel))
            }
            WorkbenchCaptureOwner::TabClose
                if matches!(prompt.as_ref(), Some(ModalPresentation::NotPresented)) =>
            {
                native
                    .close_confirmation()
                    .map(|view| (view.presentation(), RecoveryVerb::Cancel))
            }
            WorkbenchCaptureOwner::PanelClose
                if matches!(panel_prompt.as_ref(), Some(ModalPresentation::NotPresented)) =>
            {
                native
                    .panel_close_confirmation()
                    .map(|view| (view.presentation(), RecoveryVerb::Cancel))
            }
            WorkbenchCaptureOwner::Rename
                if matches!(rename.as_ref(), Some(ModalPresentation::NotPresented)) =>
            {
                native
                    .rename_draft()
                    .map(|view| (view.presentation(), RecoveryVerb::Cancel))
            }
            WorkbenchCaptureOwner::Setup
                if matches!(setup.as_ref(), Some(ModalPresentation::NotPresented)) =>
            {
                native
                    .setup_draft()
                    .map(|view| (view.presentation(), RecoveryVerb::Cancel))
            }
            WorkbenchCaptureOwner::Worktree
                if matches!(worktree.as_ref(), Some(ModalPresentation::NotPresented)) =>
            {
                native.worktree().map(|view| {
                    (
                        view.presentation(),
                        match view.stage() {
                            crate::workbench_state::worktree_launch::WorktreeStage::Waiting => {
                                RecoveryVerb::Hide
                            }
                            crate::workbench_state::worktree_launch::WorktreeStage::Result => {
                                RecoveryVerb::Close
                            }
                            _ => RecoveryVerb::Cancel,
                        },
                    )
                })
            }
            WorkbenchCaptureOwner::LinkBox
                if matches!(link_box.as_ref(), Some(ModalPresentation::NotPresented)) =>
            {
                native
                    .link_box()
                    .map(|card| (card.phase, RecoveryVerb::Close))
            }
            WorkbenchCaptureOwner::EndQuestion
                if matches!(end_prompt.as_ref(), Some(ModalPresentation::NotPresented)) =>
            {
                native
                    .end_question()
                    .map(|question| (question.phase, RecoveryVerb::Cancel))
            }
            WorkbenchCaptureOwner::AgentBoard
                if board_draw.as_ref().is_some_and(|draw| !draw.is_presented()) =>
            {
                native
                    .agent_board()
                    .map(|view| (view.presentation(), RecoveryVerb::Close))
            }
            _ => None,
        }
    } else {
        None
    };
    let native_recovery =
        native_recovery.map(|(phase, verb)| RecoveryStatus::LocalReturn { phase, verb });
    let native_recovery = if tier == ViewportTier::TooSmall
        && capture_owner == Some(CaptureOwner::Native(WorkbenchCaptureOwner::Popup))
        && matches!(workbench_client.as_ref(), Some(native) if native.popup().is_some())
    {
        Some(RecoveryStatus::Plain(locale.plugin_popup_resize_recovery()))
    } else {
        native_recovery
    };

    let overlay_refused_forms = [
        text.overlay_refused.to_owned(),
        text.overlay_refused_short.to_owned(),
    ];
    let notice_forms: &[String] = if overlay_refused {
        &overlay_refused_forms
    } else {
        &secondary_notice
    };
    let notice = notice_forms.first().map(String::as_str);
    let zoomed = matches!(
        workbench_client.as_ref(),
        Some(native) if native.zoom_active()
    );
    let hidden_panels = workbench_client
        .as_ref()
        .and_then(|native| hidden_panels(&areas, native));
    let read_only = matches!(
        workbench_client.as_ref(),
        Some(native)
            if native.controller() == Some(DisplayController::ReadOnly)
    );
    // The status floats over the last row and covers only the cells it paints; nothing shows at
    // rest.
    let status_speaks = status_states || notice.is_some();
    let status_visible = status_speaks
        || zoomed
        || hidden_panels.is_some()
        || floating_marked > 0
        || tier == ViewportTier::TooSmall;
    let chip_area = status_chip_area(&areas);
    let caret_cell = pane_cursor.map(|caret| caret.position);
    // A line that a person can act on never covers a placed image, which would end at its edge.
    let free_row = (tier != ViewportTier::TooSmall
        && *resize == crate::tui_layout::ResizeProjection::Canonical
        && !workbench_client
            .as_ref()
            .is_some_and(|native| graphics_draws.iter().any(|draw| native.drew_image(draw)))
        && !view.sessions.stopped())
    .then_some(chip_area);
    // What a closed Workspace left is offered for a short while, so it stands before all that stays
    // for longer, and behind only what was just done or asked.
    let left_worktrees = workbench_client
        .as_ref()
        .filter(|_| !status_held && !overlay_refused && login_deferred(view, locale).is_none())
        .and_then(|native| native.left_worktrees())
        .zip(free_row)
        .and_then(|(name, row)| {
            left_worktrees::render(frame, row, caret_cell, name, locale, theme, hits)
        });
    let line_row = free_row.filter(|_| !status_speaks && left_worktrees.is_none());
    // What becomes of an Agent at its usage limit stands before the marks that only say where the
    // person is.
    let quota_resume = workbench_client
        .as_ref()
        .and_then(|native| native.quota_resume())
        .zip(line_row)
        .and_then(|(line, row)| {
            quota_resume::render(frame, row, caret_cell, line, locale, theme, hits)
        });
    let offered_line = left_worktrees.or(quota_resume);
    let copy_status = capture_owner == Some(CaptureOwner::Copy)
        && workbench_client
            .as_ref()
            .is_some_and(|native| native.copy_mode().is_some());
    let menu_status = native_top(WorkbenchCaptureOwner::ActionMenu)
        && workbench_client
            .as_ref()
            .is_some_and(|native| native.action_menu().is_some());
    let settings_status = native_top(WorkbenchCaptureOwner::Settings)
        && workbench_client
            .as_ref()
            .is_some_and(|native| native.settings().is_some());
    // One owner paints the status cells in a frame: a local owner's feedback replaces the
    // ordinary status instead of stacking a second chip beside it.
    let status_replaced = native_recovery.is_some()
        || copy_status
        || menu_status
        || settings_status
        || offered_line.is_some();
    let painted = if status_visible && !status_replaced {
        render_status(
            frame,
            chip_area,
            view,
            capture_owner,
            locale,
            status_line::StatusFacts {
                primary: &status_text,
                primary_shorter: &status_shorter,
                primary_ordinary: status_ordinary,
                primary_notice: status_notice,
                persistent: status_persistent,
                secondary_notice: notice,
                secondary_shorter: notice_forms.get(1..).unwrap_or_default(),
                zoomed,
                area_maximized: workbench_client
                    .as_ref()
                    .is_some_and(|native| native.area_maximized()),
                panels: hidden_panels,
                floating: floating_marked,
                read_only,
            },
            tier,
            theme,
            workbench_client.as_ref(),
        )
    } else {
        status_line::StatusPaint::default()
    };
    // Covered cells never forward a click to the terminal beneath the status. A tooltip keeps clear
    // of the picture-in-picture boxes too, and a caret beneath one hides.
    let mut status_surfaces = picture_surfaces;
    if let Some(surface) = painted.surface.or(offered_line) {
        hits.record(HitLayer::Status, surface, HitTarget::OverlaySurface);
        status_surfaces.push(surface);
    }
    let visible = painted.primary;
    if let Some(recovery) = native_recovery {
        let surface = match recovery {
            RecoveryStatus::LocalReturn { phase, verb } => {
                let retained = phase != crate::tui_presentation::PresentationPhase::Pending;
                recovery::render(
                    frame,
                    chip_area,
                    locale.presentation_notice(retained),
                    retained.then_some(locale.recovery_verb(verb)),
                    theme,
                )
            }
            RecoveryStatus::Plain(notice) => {
                recovery::render(frame, chip_area, notice, None, theme)
            }
        };
        if let Some(surface) = surface {
            hits.record(HitLayer::Status, surface, HitTarget::OverlaySurface);
            status_surfaces.push(surface);
        }
    }
    // A one-time hint comes last of all the status line shows: it waits for every notice, question,
    // gesture and waiting Agent.
    let hint_row = line_row.filter(|_| {
        !status_visible && !status_replaced && view.notifications.empty() && !view.agent_waits()
    });
    let hint_room = hint_row
        .is_some_and(|row| one_time_hint::fits(frame.area(), row, caret_cell, locale, theme));
    if let Some(row) = hint_row
        && let Some(hint) = view.one_time_hints.shown()
        && let Some(surface) =
            one_time_hint::render(frame, row, caret_cell, hint, locale, theme, hits)
    {
        hits.record(HitLayer::Status, surface, HitTarget::OverlaySurface);
        status_surfaces.push(surface);
    }
    // A pointer tooltip explains persistent chrome only while nothing else owns the screen. Its
    // box hides what lies beneath: a press there reaches nothing.
    if tier != ViewportTier::TooSmall
        && capture_owner.is_none()
        && view.overlay().is_none_or(Overlay::keeps_chrome_pointer)
        && !view.prefix_active()
        && let Some(open) = hits.open_tooltip()
        && let Some(surface) = match &open.content {
            crate::tui_hit_map::TooltipContent::Agent(card) => agent_card::paint(
                frame,
                &open,
                card,
                view.machines.working_frame(),
                &status_surfaces,
                locale,
                theme,
                hits,
            ),
            _ => tooltip::paint(frame, &open, &status_surfaces, theme),
        }
    {
        hits.record(HitLayer::Status, surface, HitTarget::OverlaySurface);
        status_surfaces.push(surface);
    }
    // A caret the pane shows takes the frame's cursor. A hidden one, or one a chip covers, keeps
    // only the host's hidden cursor on its cell, where the host's input method opens.
    let mut hidden_caret = None;
    if let Some(caret) = pane_cursor {
        match caret
            .shown_position()
            .filter(|cursor| !status_surfaces.iter().any(|chip| chip.contains(*cursor)))
        {
            Some(cursor) => frame.set_cursor_position(cursor),
            None => hidden_caret = Some(caret.position),
        }
    }
    if copy_status
        && let Some(copy) = workbench_client
            .as_ref()
            .and_then(|native| native.copy_mode())
    {
        // Copy mode's search editor and actions keep the whole last row while the mode is open.
        copy_mode::render_status(
            frame,
            areas.status,
            copy,
            locale,
            notice,
            theme,
            view.capabilities()
                .supports(crate::tui_capabilities::Capability::Clipboard),
        );
        hits.record(HitLayer::Status, areas.status, HitTarget::OverlaySurface);
    }
    if capture_owner.is_none()
        && let Some(native) = workbench_client.as_ref()
        && let Some(close) = native.announced_close_status()
    {
        status_draw = status_draw.or(visible.map(|area| (close.token(), area)));
    }

    let receipt = DrawReceipt::new(prompt, status_draw.map(|(token, _)| token))
        .with_panel_close(panel_prompt)
        .with_close_box(close_box)
        .with_workspace_close(workspace_prompt)
        .with_link_box(link_box)
        .with_end_question(end_prompt)
        .with_rename(rename)
        .with_setup(setup)
        .with_agent_board(board_draw)
        .with_copy_crop(copy_crop)
        .with_hidden_caret(hidden_caret)
        .with_hint_room(hint_room)
        .with_left_worktrees(left_worktrees.is_some());
    let receipt = receipt.with_worktree(worktree, worktree_box_cut);
    let receipt = receipt.with_attention(match workbench_client.as_ref() {
        Some(native)
            if capture_owner.is_none()
                && view.overlay().is_none()
                && areas.sidebar.is_none_or(|sidebar| !sidebar.covers()) =>
        {
            native.attention_draw(hits.painted_panes())
        }
        _ => None,
    });
    if tier != ViewportTier::TooSmall
        && native_top(WorkbenchCaptureOwner::Popup)
        && let Some(native) = workbench_client.as_ref()
        && let Some(popup) = native.popup()
    {
        let area = native_terminal_area(
            areas.panel,
            PaneFrame::of(
                areas.tier.shows_panel_frame(),
                native
                    .active_position()
                    .and_then(|p| p.checked_sub(1))
                    .and_then(|i| native.tab(i))
                    .map_or(0, |tab| tab.panel_count()),
                native.zoom_active(),
            ),
        );
        // It opens over the Panel this window focuses, which is the one it admits.
        let over = crate::tui_layout::focused_pane(frame.area(), view.sidebar_surface(), native)
            .map_or(area, |(_, pane)| pane);
        render_popup(
            frame,
            crate::independent_popup::PopupSurface { area, over },
            &popup,
            locale,
            theme,
            hits,
        );
    }
    let receipt = if native_top(WorkbenchCaptureOwner::ActionMenu)
        && let Some(native) = workbench_client.as_ref()
        && let Some(menu) = native.action_menu()
    {
        let recovery = native.action_menu_input_context().is_some_and(|context| {
            context.phase() != crate::tui_presentation::PresentationPhase::Pending
        });
        let local_return = if menu.has_parent {
            locale.menu_back_button()
        } else {
            locale.menu_close_button()
        };
        // A menu takes the whole viewport, as Settings does: an anchored menu places itself by
        // its anchor and an unanchored one centers in the window. The status chip that replaces
        // the ordinary status paints after it.
        let menu_area = area;
        let draw = if tier == ViewportTier::TooSmall {
            ModalPresentation::NotPresented
        } else {
            let menu_title = |source: &crate::action_menu::MenuTarget| match source {
                crate::action_menu::MenuTarget::Pane(pane) => {
                    let tab = native.tab_by_id(pane.anchor().tab_id())?;
                    let panel = (0..tab.panel_count())
                        .filter_map(|index| tab.panel(index))
                        .find(|panel| panel.panel_id() == pane.pane().panel())?;
                    Some(native.panel_label(&tab, panel, locale))
                }
                crate::action_menu::MenuTarget::Tab(id)
                | crate::action_menu::MenuTarget::TabGroupChoices(id) => {
                    native.tab_by_id(id).map(|tab| tab.display_label(locale))
                }
                _ => None,
            };
            let title = menu_title(menu.source);
            let terminal_cues = panel_terminal_cues(menu.source, native, view);
            let marks = folder_marks(menu.actions, view);
            let mut menu = menu;
            menu.terminal_cues = &terminal_cues;
            menu.folder_marks = &marks;
            if let Some(title) = title.as_deref() {
                menu.title = title;
            }
            // A cascade parent shows the same Tab name it showed while it was open.
            let mut parents = native.action_menu_cascade();
            let parent_titles: Vec<_> = parents
                .iter()
                .map(|parent| menu_title(parent.source))
                .collect();
            let parent_cues: Vec<_> = parents
                .iter()
                .map(|parent| panel_terminal_cues(parent.source, native, view))
                .collect();
            let parent_marks: Vec<_> = parents
                .iter()
                .map(|parent| folder_marks(parent.actions, view))
                .collect();
            for (((parent, title), cues), marks) in parents
                .iter_mut()
                .zip(&parent_titles)
                .zip(&parent_cues)
                .zip(&parent_marks)
            {
                parent.terminal_cues = cues;
                parent.folder_marks = marks;
                if let Some(title) = title.as_deref() {
                    parent.title = title;
                }
            }
            action_menu::render(
                frame,
                menu_area,
                menu,
                &parents,
                view.bindings(),
                locale,
                theme,
                hits,
            )
        };
        let surface = if matches!(draw, ModalPresentation::NotPresented) {
            recovery::render(
                frame,
                chip_area,
                locale.presentation_notice(recovery),
                recovery.then_some(local_return),
                theme,
            )
        } else {
            // The menu replaces the ordinary status; a command's login notice waiting for the
            // keyboard stays named, as Settings names it.
            login_deferred(view, locale).and_then(|sign| {
                status_line::render_notice_chip(
                    frame,
                    chip_area,
                    &sign,
                    &[],
                    Role::StatusWarning,
                    None,
                    false,
                    theme,
                )
            })
        };
        if let Some(surface) = surface {
            hits.record(HitLayer::Status, surface, HitTarget::OverlaySurface);
        }
        receipt.with_menu(Some(draw))
    } else {
        receipt
    };
    let receipt = if native_top(WorkbenchCaptureOwner::Settings)
        && let Some(native) = workbench_client.as_ref()
        && let Some(settings) = native.settings()
    {
        let local_return = crate::native_settings::footer_bindings(settings)
            .first()
            .map(|hint| locale.settings_hint_label(hint.label()));
        let retained = native.settings_presentation()
            != Some(crate::tui_presentation::PresentationPhase::Pending);
        // A command's login notice waits while the page holds the keyboard; an update notice from
        // About surfaces on the dialog's status row instead of behind the overlay, and otherwise a
        // deferred machine login notice leads while no Settings notice of its own leads.
        let update_notice = view.notice().filter(|notice| {
            matches!(
                notice,
                crate::client_view::Notice::UpdateRestarting
                    | crate::client_view::Notice::UpdatingMachines(_)
                    | crate::client_view::Notice::UpdateInstalling
                    | crate::client_view::Notice::UpdateInstallFailed
                    | crate::client_view::Notice::UpdateUnavailable
                    | crate::client_view::Notice::SessionUpdating
                    | crate::client_view::Notice::SessionUpdateWaiting { .. }
                    | crate::client_view::Notice::SessionUpdatedMeanwhile
            )
        });
        let deferred = login_deferred(view, locale);
        // A page About could not open, or an address it could not copy, answers here as well.
        let page_failure = native
            .notice()
            .filter(|notice| {
                use crate::localization::WorkbenchClientNotice as N;
                matches!(
                    notice,
                    N::LinkBusy | N::LinkFailed | N::LinkUnknown | N::CopyFailed
                )
            })
            .map(|notice| locale.native_notice(notice));
        // How the person's last request on Settings › Machines ended, until the next input; one
        // that ended as asked shows only in place.
        let machine_notice = match settings {
            crate::native_settings::View::Page(page) => page
                .machine_outcome()
                .filter(|outcome| !outcome.routine())
                .map(|outcome| {
                    (
                        locale.machine_outcome(outcome),
                        machine_outcome_role(outcome),
                    )
                }),
            crate::native_settings::View::Loading { .. } => None,
        };
        let draw = if tier == ViewportTier::TooSmall {
            ModalPresentation::NotPresented
        } else {
            // The dialog centers in the whole viewport; its last row is the Settings status line,
            // where a notice replaces the key hints.
            settings::render(
                frame,
                area,
                settings,
                native.settings_pending(),
                native.settings_notice().is_some()
                    || machine_notice.is_some()
                    || page_failure.is_some()
                    || update_notice.is_some()
                    || deferred.is_some(),
                locale,
                theme,
                hits,
            )
        };
        let notice = if matches!(draw, ModalPresentation::NotPresented) {
            // Classify this frame from the owner's pre-settlement incarnation.
            // A new attempt is refused; an admitted task can resume later.
            Some(
                if native.settings_presentation()
                    == Some(crate::tui_presentation::PresentationPhase::Pending)
                {
                    crate::localization::SettingsNotice::PresentationUnavailable
                } else {
                    crate::localization::SettingsNotice::TooSmall
                },
            )
        } else {
            native.settings_notice()
        };
        let update_text = update_notice.map(|notice| locale.client_notice(notice));
        // Settings owns its complete local return and shortcut hint inside the
        // surface. The status chip carries only a distinct notice or recovery.
        let line: Option<(&str, Vec<String>, Role)> = notice.map(|notice| {
            let role = match notice {
                crate::localization::SettingsNotice::Failed
                | crate::localization::SettingsNotice::InvalidValue
                | crate::localization::SettingsNotice::Unsupported
                | crate::localization::SettingsNotice::SyntaxError
                | crate::localization::SettingsNotice::ReadOnly
                | crate::localization::SettingsNotice::TooLarge
                | crate::localization::SettingsNotice::UnusableFile
                | crate::localization::SettingsNotice::Unreadable
                | crate::localization::SettingsNotice::WriteFailed => Role::StatusError,
                crate::localization::SettingsNotice::SourceChanged
                | crate::localization::SettingsNotice::FileBusy
                | crate::localization::SettingsNotice::Unknown
                | crate::localization::SettingsNotice::PresentationUnavailable
                | crate::localization::SettingsNotice::TooSmall => Role::StatusWarning,
                crate::localization::SettingsNotice::Busy => Role::StatusPending,
            };
            let shorter = Vec::from_iter(locale.settings_notice_shorter(notice).map(str::to_owned));
            (locale.settings_notice(notice), shorter, role)
        });
        let line = line
            .or_else(|| {
                machine_notice
                    .as_ref()
                    .map(|(text, role)| (text.as_str(), Vec::new(), *role))
            })
            .or_else(|| {
                page_failure
                    .as_deref()
                    .map(|text| (text, Vec::new(), Role::StatusError))
            })
            .or_else(|| {
                update_notice
                    .zip(update_text.as_deref())
                    .map(|(notice, text)| {
                        let role = match notice {
                            crate::client_view::Notice::UpdateUnavailable => Role::StatusError,
                            _ => Role::StatusWarning,
                        };
                        let shorter =
                            Vec::from_iter(locale.shell_notice_shorter(notice).map(str::to_owned));
                        (text, shorter, role)
                    })
            })
            .or_else(|| {
                deferred
                    .as_deref()
                    .map(|sign| (sign, Vec::new(), Role::StatusWarning))
            });
        let surface = if matches!(draw, ModalPresentation::NotPresented) {
            recovery::render(
                frame,
                chip_area,
                locale.presentation_notice(retained),
                local_return.filter(|_| retained),
                theme,
            )
        } else {
            // The dialog's own status line is its last row.
            let page_status = settings::status_area(area);
            line.and_then(|(text, shorter, role)| {
                status_line::render_notice_chip(
                    frame,
                    page_status,
                    text,
                    &shorter,
                    role,
                    None,
                    false,
                    theme,
                )
            })
        };
        if let Some(surface) = surface {
            hits.record(HitLayer::Status, surface, HitTarget::OverlaySurface);
        }
        receipt.with_settings(Some(draw))
    } else {
        receipt
    };
    let receipt = receipt.with_position(if position_uncovered {
        match workbench_client.as_ref() {
            Some(native) => native.position_draw(hits.painted_panes()),
            _ => None,
        }
    } else {
        None
    });
    receipt
        .with_graphics(if graphics_uncovered {
            graphics_draws
        } else {
            Vec::new()
        })
        .with_pictures(picture_views)
        .with_processes(page_parts::drawn(pages.processes))
        .with_usage(page_parts::drawn(pages.usage))
        // The front-most Area's panes hold the views first.
        .with_panel_views(companion_views.into_iter().rev().flatten().collect())
}

fn render_popup(
    frame: &mut Frame<'_>,
    surface: crate::independent_popup::PopupSurface,
    popup: &crate::independent_popup::PopupView<'_>,
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) {
    let Some((outer, inner)) =
        crate::workbench_client::popup_geometry(popup.width, popup.height, surface)
    else {
        return;
    };
    if frame.area().intersection(outer) != outer || frame.area().intersection(inner) != inner {
        return;
    }
    let Some(close) = controls::frame_close_rect(frame.area(), outer) else {
        return;
    };
    hits.mark_overlay_active();
    let target = InteractionTarget::PopupClose(popup.close_target());
    let interaction = if popup.closing {
        InteractionSpec::disabled(PrimaryContract::ActivateOnRelease)
    } else {
        InteractionSpec::enabled(PrimaryContract::ActivateOnRelease)
    };
    let pointer =
        match hits.projected_pointer(HitLayer::Overlay, close, close, &target, interaction) {
            ProjectedPointer::Rest => controls::PointerPresentation::Rest,
            ProjectedPointer::Hovered => controls::PointerPresentation::Hovered,
            ProjectedPointer::Pressed => controls::PointerPresentation::Pressed,
        };
    frame.render_widget(
        titled_overlay(theme, Padding::ZERO, popup.title, outer.width),
        outer,
    );
    let painted_close = controls::render_frame_icon_action(
        frame,
        close,
        controls::IconActionSpec::new(
            controls::IconActionGlyph::Close,
            controls::ControlSurface::Overlay,
            if popup.closing {
                controls::Availability::Disabled
            } else {
                controls::Availability::Enabled
            },
            pointer,
        ),
        theme,
    )
    .expect("preflighted popup close remains paintable");
    debug_assert_eq!(painted_close, close);
    hits.record_overlay_dismissal(&target);
    if let Some(terminal) = popup
        .projection
        .and_then(crate::terminal_projection::TerminalProjection::frame)
    {
        terminal_cells::render(frame, inner, terminal, !popup.closing, theme);
    } else {
        frame.render_widget(
            Paragraph::new(locale.plugin_popup_pending(popup.closing))
                .style(theme.style(Role::TextSecondary)),
            inner,
        );
    }
    hits.record_interaction(
        HitLayer::Overlay,
        painted_close,
        painted_close,
        target,
        interaction,
    );
    hits.record(
        HitLayer::Overlay,
        inner,
        HitTarget::Popup {
            id: popup.id.clone(),
            content: inner,
        },
    );
    hits.record(HitLayer::OverlaySurface, outer, HitTarget::OverlaySurface);
}

fn render_too_small_notice(frame: &mut Frame<'_>, body: Rect, text: ShellText, theme: &Theme) {
    let row = Rect::new(
        body.x,
        body.y.saturating_add(body.height / 2),
        body.width,
        1,
    );
    let marker = theme.glyphs.status_bullet;
    let marker_width = display_width(marker).saturating_add(1);
    let line = if marker_width < usize::from(body.width) {
        Line::from(vec![
            Span::styled(marker, theme.style(Role::StatusWarning)),
            Span::styled(" ", theme.style(Role::TextPrimary)),
            Span::styled(
                truncate_display(
                    text.too_small_notice,
                    usize::from(body.width) - marker_width,
                    theme.glyphs.ellipsis,
                ),
                theme.style(Role::TextPrimary),
            ),
        ])
    } else {
        Line::styled(
            truncate_display(
                text.too_small_notice,
                usize::from(body.width),
                theme.glyphs.ellipsis,
            ),
            theme.style(Role::TextPrimary),
        )
    };
    render_centered_line(frame, row, &line);
}

/// Paints a single line centered within `row` using unified `line_display_width`.
fn render_centered_line(frame: &mut Frame<'_>, row: Rect, line: &Line<'_>) {
    if row.is_empty() {
        return;
    }
    let width = line_display_width(line);
    let offset = u16::try_from(usize::from(row.width).saturating_sub(width) / 2).unwrap_or(0);
    frame.buffer_mut().set_line(
        row.x.saturating_add(offset),
        row.y,
        line,
        row.width.saturating_sub(offset),
    );
}

/// Wraps `text` cleanly via `wrap_text` and centers each visible row inside `area`.
fn render_centered_wrapped_text(frame: &mut Frame<'_>, area: Rect, text: &Text<'_>) {
    if area.is_empty() {
        return;
    }
    let wrapped = wrap_text(text, area.width);
    for (offset, line) in (0..area.height).zip(&wrapped.lines) {
        let row = Rect::new(area.x, area.y.saturating_add(offset), area.width, 1);
        render_centered_line(frame, row, line);
    }
}

fn render_unavailable_workbench(
    frame: &mut Frame<'_>,
    areas: &ShellAreas,
    text: ShellText,
    tab_status: &str,
    tier: ViewportTier,
    theme: &Theme,
) {
    // Authored guidance stays readable beside an overlay sidebar. This changes only
    // its paint area; terminal geometry continues to use the canonical shell areas.
    let visible_area = |area: Rect| match areas.sidebar {
        Some(sidebar) if sidebar.covers() => {
            let x = area.x.max(sidebar.area.right().min(area.right()));
            Rect::new(x, area.y, area.right().saturating_sub(x), area.height)
        }
        _ => area,
    };
    let tabs = visible_area(areas.tabs);
    let panel = visible_area(areas.panel);
    if !tabs.is_empty() {
        let tab_line = Line::from(vec![
            Span::styled(
                format!(" {} ", text.workbench_title),
                theme.style(Role::AccentFocus).add_modifier(Modifier::BOLD),
            ),
            Span::styled(format!(" {tab_status} "), theme.style(Role::TextSecondary)),
            Span::styled("  !  ", theme.style(Role::StatusWarning)),
        ]);
        frame.render_widget(Paragraph::new(tab_line), tabs);
    }

    let content = vec![
        Line::from(""),
        Line::styled(text.terminal_unavailable, theme.style(Role::StatusWarning)),
        Line::from(""),
        Line::styled(text.shell_only_detail, theme.style(Role::TextPrimary)),
        Line::styled(text.no_client_connection, theme.style(Role::TextSecondary)),
    ];
    let content_area = terminal_area(panel, tier.shows_panel_frame());
    if tier.shows_panel_frame() {
        let surface = Block::new()
            .borders(Borders::ALL)
            .border_style(theme.style(Role::FrameFocused))
            .border_type(theme.corners)
            .padding(Padding::vertical(1))
            .style(theme.style(Role::SurfaceCanvas));
        let title = truncate_display(
            &format!(" {} ", sanitize_terminal_text(text.panel_title)),
            usize::from(panel.width.saturating_sub(2)),
            theme.glyphs.ellipsis,
        );
        let framed = OverlayFrame::new(surface)
            .heading(Line::styled(title, theme.style(Role::TextSecondary)));
        let inner = framed.inner(panel);
        frame.render_widget(framed, panel);
        render_centered_wrapped_text(frame, inner, &Text::from(content));
    } else {
        render_centered_wrapped_text(frame, content_area, &Text::from(content));
    }
}

/// Paints the boxes of floating windows this window does not focus, those above the focused Area
/// while `above` and those below it otherwise, bottom first, each as it last drew; returns each
/// one's pane terminals in that order.
/// Paints the visible Areas of Tabs this window draws without the focus that stand `above` the
/// focused box, or the rest, and returns the terminals their read-only views follow.
/// Paints the Areas of Tabs this window shows without the focus that stand `above` the one it
/// focuses, or below it; the boxes among them stand over `boxes_over`, the layout.
fn paint_companions(
    frame: &mut Frame<'_>,
    (companions, boxes_over): (&[(CompanionArea, CompanionPlace, bool)], Rect),
    above: bool,
    (native, view, locale): (&WorkbenchClientView<'_>, &ClientView, Locale),
    theme: &Theme,
    hits: &mut HitMapBuilder,
    pages: &mut page_parts::Painted,
) -> Vec<Vec<ReadOnlyTarget>> {
    let strip = (
        locale.shell().unnamed_tab_group,
        view.machines.working_frame(),
    );
    // Their dividers take a press while the focused Area's would: it focuses the Area, whose
    // divider then drags as the focused Area's does.
    let divider_source = native.divider_source().filter(|_| {
        !native.capture_claims().exclusive_any()
            && !view.navigator_active()
            && !view.machines.sidebar_navigation_active()
            && !view.machines.captures()
            && !view.sessions.captures()
            && view.overlay().is_none()
            && !view.prefix_active()
    });
    companions
        .iter()
        .filter(|(_, _, over)| *over == above)
        .filter_map(|(area, place, _)| {
            let terminal_context_id = area.location.terminal_context_id()?;
            let tab = area.tab();
            let area_tabs = area.tabs();
            let tabs = area_tabs
                .iter()
                .enumerate()
                .map(|(index, shown)| tabs::groups::GroupTabDisplay {
                    tab: tabs::TabDisplay {
                        position: index + 1,
                        active: index == area.shown(),
                        label: native.companion_tab_label(&area.location, shown, index + 1, locale),
                        mark: None,
                        unsaved: native.holds_unsaved(
                            (0..shown.panel_count()).filter_map(|index| shown.panel(index)),
                        ),
                    },
                    group: shown.group(),
                    collapsed: shown
                        .group()
                        .is_some_and(|group| native.group_collapsed(&group.group_id)),
                    selected: false,
                    pinned: shown.pinned(),
                    agent: view.machines.tab_agent(shown.tab_id()),
                    focused: false,
                })
                .collect();
            let layout = crate::tui_layout::companion_layout(*place, area);
            let leaves = layout
                .projection
                .leaves
                .iter()
                .filter_map(|leaf| {
                    let panel = tab.panel(leaf.panel_index)?;
                    let name = || {
                        native
                            .companion_content(&area.location, panel)
                            .map_or_else(String::new, |shown| {
                                native.shown_name(panel, shown, locale)
                            })
                    };
                    let place = page_parts::Place {
                        tab: tab.tab_id(),
                        panel: panel.panel_id(),
                        area: Some(terminal_context_id),
                        active: false,
                        focused: false,
                        input: false,
                    };
                    let shown = native.companion_content(&area.location, panel);
                    let shows = if let Some(page) = page_shown((native, view, locale), place, shown)
                    {
                        floating_boxes::LeafShows::Page(page)
                    } else if let Some(terminal) =
                        native.companion_frame(&area.location, tab.tab_id(), panel.panel_id())
                    {
                        floating_boxes::LeafShows::Live(terminal)
                    } else if native.companion_waits_for_room(
                        &area.location,
                        tab.tab_id(),
                        panel.panel_id(),
                    ) {
                        floating_boxes::LeafShows::NotLive(name())
                    } else if let Some(target) =
                        native.companion_read_only_target(&area.location, tab.tab_id(), panel)
                    {
                        let terminal = native.panel_view(&target);
                        floating_boxes::LeafShows::View(target, terminal.ok_or_else(name))
                    } else {
                        floating_boxes::LeafShows::Name(name())
                    };
                    Some(floating_boxes::CompanionLeaf {
                        area: *leaf,
                        tab: tab.tab_id().clone(),
                        panel: panel.panel_id().clone(),
                        shows,
                    })
                })
                .collect();
            // A divider names the layout the Area takes once the press focuses it: the Tab it
            // shows, with the Panel it focuses there.
            let dividers = divider_source
                .as_ref()
                .zip(area.active_panel.and_then(|index| tab.panel(index)))
                .map_or_else(Vec::new, |(source, focus)| {
                    let source = crate::tui_layout::DividerSource {
                        context: terminal_context_id.clone(),
                        tab: tab.tab_id().clone(),
                        focus: focus.panel_id().clone(),
                        ..source.clone()
                    };
                    layout
                        .projection
                        .splits
                        .iter()
                        .filter_map(|split| {
                            crate::tui_layout::DrawnDivider::new(
                                source.clone(),
                                frame.area(),
                                split,
                            )
                        })
                        .map(crate::tui_layout::DrawnDivider::unfocused)
                        .collect()
                });
            let companion = floating_boxes::Companion {
                terminal_context_id,
                place: *place,
                dividers,
                window: match place {
                    CompanionPlace::Box(cells) => Some(floating_boxes::CompanionWindow {
                        drawn: crate::tui_layout::DrawnFloatingBox::new(
                            frame.area(),
                            terminal_context_id.clone(),
                            boxes_over,
                            *cells,
                            false,
                        )
                        .unfocused(),
                        // The contents of all its Tabs and Panels, which its close names.
                        contents: area_tabs
                            .iter()
                            .flat_map(|tab| {
                                (0..tab.panel_count()).filter_map(|panel| tab.panel(panel))
                            })
                            .map(|panel| panel.contents().len())
                            .sum(),
                    }),
                    CompanionPlace::Layout { .. } => None,
                },
                layout,
                tabs,
                tab_ids: area_tabs.iter().map(|shown| shown.tab_id()).collect(),
                leaves,
            };
            Some(floating_boxes::paint_companion(
                frame, &companion, strip, locale, theme, hits, pages,
            ))
        })
        .collect()
}

/// The part of the panel beside a covering sidebar.
fn uncovered_panel(areas: &ShellAreas) -> Rect {
    let panel = areas.panel;
    let x = areas
        .sidebar
        .filter(|sidebar| sidebar.covers())
        .map_or(panel.x, |sidebar| {
            panel.x.max(sidebar.area.right().min(panel.right()))
        });
    Rect::new(x, panel.y, panel.right().saturating_sub(x), panel.height)
}

#[expect(clippy::too_many_arguments)]
fn render_native_workbench(
    frame: &mut Frame<'_>,
    areas: &ShellAreas,
    client_view: &ClientView,
    locale: Locale,
    native: &WorkbenchClientView<'_>,
    phase_status: &str,
    directory_guidance_admitted: bool,
    global_action: Option<Rect>,
    theme: &Theme,
    hits: &mut HitMapBuilder,
    graphics_uncovered: bool,
    graphics_draws: &mut Vec<crate::workbench_client::PaneGraphicsDraw>,
    pages: &mut page_parts::Painted,
    pane_cursor: &mut Option<Caret>,
    copy_crop: &mut Option<crate::terminal_copy_mode::CopyCrop>,
    (boxed, beside): (bool, bool),
) {
    if let Some(preview) = native
        .workspace_creation_preview()
        .filter(|preview| preview.replaces_content())
    {
        workspace_creation::render(frame, areas, preview, locale, theme);
        return;
    }
    // A stopped Session's page stands in for its Tabs and terminals.
    if client_view.sessions.stopped() {
        let panel = uncovered_panel(areas);
        sessions::render_stopped(frame, panel, client_view, locale, theme, hits);
        return;
    }
    let shell_text = locale.shell();
    let bound_text = shell_text.bind(
        &client_view
            .bindings()
            .shell_bindings(shell_text.binding_unbound, theme.glyphs.key_labels().style),
    );
    let text = bound_text.text();
    let captured = crate::tui_composition::project_native_capture(native.capture_claims());
    let workbench_focused = !client_view.navigator_active()
        && !client_view.machines.sidebar_navigation_active()
        && !client_view.machines.captures()
        && !client_view.sessions.captures();
    let pane_focused = captured.is_none() && workbench_focused;
    // A page keeps its cursor in view under the menu or the question about that row.
    let page_focused = workbench_focused
        && matches!(
            captured,
            None | Some(WorkbenchCaptureOwner::ActionMenu | WorkbenchCaptureOwner::EndQuestion)
        );
    let input_enabled = pane_focused
        && client_view.overlay().is_none()
        && !client_view.prefix_active()
        && native
            .focus_panel_id()
            .and_then(|panel| native.terminal_end(panel))
            .is_none();
    // An overlay sidebar paints over the panes' leading columns after them, so it covers the pane
    // cursor just as it covers pane graphics and attention.
    let cursor_visible = input_enabled && areas.sidebar.is_none_or(|sidebar| !sidebar.covers());
    let panel_area = areas.panel;
    // The last Tab leaves the Panel with its strip entry: no other Tab remains for the selection
    // to follow, so the Panel reads as the empty Workbench its removal leaves.
    let last_tab_leaving = native.last_tab_leaving() && native.retirement().is_none();
    let active_tab = native
        .active_position()
        .and_then(|p| p.checked_sub(1))
        .and_then(|index| native.tab(index))
        .filter(|_| !last_tab_leaving);
    let pane_frame = PaneFrame::of(
        areas.tier.shows_panel_frame(),
        active_tab.map_or(0, |tab| tab.drawn_panel_count()),
        native.zoom_active(),
    );
    // A bare pane takes its box's frame for its own, which shows its focus as a leaf's frame does.
    if boxed && pane_frame == PaneFrame::Bare && pane_focused {
        emphasize_pane_boundary(frame, areas.panel, areas.workbench, theme);
    }
    let mut tabs_area = areas.tabs;
    if areas.tier == ViewportTier::Compact
        && let Some(sidebar) = areas
            .sidebar
            .filter(|sidebar| sidebar.layer == SidebarLayer::Overlay)
    {
        let start = tabs_area.x.max(sidebar.area.right());
        tabs_area = Rect::new(
            start,
            tabs_area.y,
            tabs_area.right().saturating_sub(start),
            tabs_area.height,
        );
    }
    // The floating window this window shows ends its strip with its own controls; in place of the
    // layout, its strip leads with its name too.
    if areas.tier != ViewportTier::Mobile {
        let shown = native
            .shown_area_id()
            .filter(|_| native.shows_floating_area())
            .map(|terminal_context_id| floating_areas::StripFloat {
                terminal_context_id,
                contents: native.floating_contents(),
                expand: (areas.tier == ViewportTier::Full).then_some(boxed),
                labelled: !boxed,
            });
        tabs_area = floating_areas::strip_controls(frame, tabs_area, shown, locale, theme, hits);
    }
    // A bare pane has no title line, so its member selector, or the inert position while the
    // selector is unavailable, ends the Tab strip.
    let strip_panel = active_tab
        .filter(|_| pane_frame == PaneFrame::Bare)
        .and_then(|tab| tab.active_panel().and_then(|index| tab.panel(index)));
    if native.content_drags()
        && let Some(target) = native.tab_create_target()
    {
        // A drag carried in from another Workspace lands on this Area as painted here.
        hits.record_shown_area(crate::tui_hit_map::ShownAreaDrop {
            location: target.location,
            strip: Some(areas.tabs).filter(|strip| strip.height > 0 && strip.width > 0),
            body: panel_area,
            shown_end: shown_tab_end(native),
            after_shown: after_shown_tab(native),
            stratum: 0,
        });
    }
    let strip_selector = strip_panel.and_then(|panel| {
        presentation_selector::PresentationSelector::new(tabs_area, panel, native)
    });
    let strip_count = strip_panel
        .filter(|_| strip_selector.is_none())
        .and_then(|panel| {
            presentation_selector::PresentationSelector::pending_count(tabs_area, panel, native)
        });
    if let Some(end) = strip_selector
        .as_ref()
        .map(|selector| selector.area.x)
        .or(strip_count.as_ref().map(|(area, _)| area.x))
    {
        tabs_area.width = end.saturating_sub(tabs_area.x);
    }
    let placements = native.placements();
    // A bare pane has no title line either, so where its main terminal runs on another machine
    // than its Tab, the strip's end names that machine, before the member selector.
    if areas.tier != ViewportTier::Mobile
        && let Some(mark) = strip_panel
            .and_then(|panel| {
                placements
                    .as_ref()?
                    .shown_mark(native.shown_terminal_id(panel)?)
            })
            .map(|machine| machine_marks::Mark::of(client_view, machine))
    {
        let width = u16::try_from(mark.width() + 1)
            .unwrap_or(u16::MAX)
            .min(tabs_area.width / 3);
        let area = Rect::new(
            tabs_area.right().saturating_sub(width),
            tabs_area.y,
            width,
            tabs_area.height.min(1),
        );
        tabs_area.width = tabs_area.width.saturating_sub(width);
        let base = theme.style(Role::TextSecondary);
        let line = Line::from(mark.spans(usize::from(width.saturating_sub(1)), base, None, theme));
        frame
            .buffer_mut()
            .set_style(area, theme.style(Role::SurfaceStrip));
        frame
            .buffer_mut()
            .set_line(area.x, area.y, &line, area.width);
    }
    // The Mobile tier's bar stands for the strip and its end controls.
    if areas.tier != ViewportTier::Mobile {
        render_tab_strip(
            frame,
            (tabs_area, beside),
            native,
            client_view,
            locale,
            theme,
            hits,
        );
    }
    if let Some(selector) = strip_selector
        .as_ref()
        .filter(|_| areas.tier != ViewportTier::Mobile)
    {
        frame
            .buffer_mut()
            .set_style(selector.area, theme.style(Role::SurfaceStrip));
        selector.paint(frame, STRIP_CONTROL_SURFACE, locale, theme, hits);
    }
    if let Some((area, count)) = strip_count.filter(|_| areas.tier != ViewportTier::Mobile) {
        frame
            .buffer_mut()
            .set_style(area, theme.style(Role::SurfaceStrip));
        frame.render_widget(
            Paragraph::new(count).style(theme.style(Role::TextSecondary)),
            area,
        );
    }
    if native.no_current_workspace()
        && native.phase() == DisplayPhase::Empty
        && native.retirement().is_none()
    {
        let area = native_terminal_area(uncovered_panel(areas), pane_frame);
        no_workspace::render(frame, area, client_view, locale, theme, hits);
        return;
    }

    let content_area = native_terminal_area(panel_area, pane_frame);
    if active_tab.is_none()
        && let Some(target) = native.tab_create_target()
    {
        hits.record_interaction(
            HitLayer::Foreground,
            content_area,
            content_area,
            InteractionTarget::TabCreate(target),
            InteractionSpec::enabled(PrimaryContract::ActivateOnDoubleClick),
        );
    }
    if last_tab_leaving {
        let empty = locale.native_phase_status_values(DisplayPhase::Empty, None, None, None, None);
        frame.render_widget(
            Paragraph::new(wrap_text(&Text::from(empty), content_area.width))
                .style(theme.style(Role::TextSecondary)),
            content_area,
        );
        return;
    }
    if pane_frame != PaneFrame::Bare && active_tab.is_some() {
        frame.render_widget(
            Block::new()
                .borders(Borders::ALL)
                .style(theme.style(Role::SurfaceCanvas))
                .border_style(theme.style(Role::FrameUnfocused))
                .border_type(theme.corners),
            panel_area,
        );
    }
    // Split and zoomed views share the leaf chrome. Zoom narrows the drawn set only.
    if let Some(tab) = active_tab.filter(|_| pane_frame != PaneFrame::Bare) {
        let projection = if pane_frame == PaneFrame::Split {
            crate::tui_layout::project_panel_tree(
                content_area,
                tab.panel_tree(),
                tab.active_panel(),
                &|split, first, second| tab.split_ratio(split, first, second),
            )
        } else {
            crate::tui_layout::PanelTreeProjection {
                leaves: vec![crate::tui_layout::LeafArea {
                    panel_index: tab.active_panel().unwrap_or(0),
                    leaf: terminal_area(panel_area, true),
                    content: content_area,
                }],
                ..Default::default()
            }
        };
        for pane in &projection.leaves {
            let active = tab.active_panel() == Some(pane.panel_index);
            let page = tab.panel(pane.panel_index).and_then(|panel| {
                let place = page_parts::Place {
                    tab: tab.tab_id(),
                    panel: panel.panel_id(),
                    area: None,
                    active,
                    focused: page_focused && active,
                    input: input_enabled && active,
                };
                let shown = native.shown_content(panel);
                page_shown((native, client_view, locale), place, shown)
            });
            if let Some(page) = page {
                page.render(frame, pane.leaf, theme, hits, pages);
                continue;
            }
            // A pane that shows a child terminal draws it in the drawer over its main terminal.
            let drawer = tab
                .panel(pane.panel_index)
                .and_then(|panel| Some((panel, child_drawer_of(panel, pane.leaf, native)?)));
            let drawn = drawer.map(|(_, drawer)| crate::tui_layout::LeafArea {
                panel_index: pane.panel_index,
                leaf: drawer.inner,
                content: drawer.terminal(),
            });
            let leaf = drawn.as_ref().unwrap_or(pane);
            if let Some((panel, drawer)) = drawer {
                paint_child_drawer(
                    frame,
                    (drawer, pane.leaf),
                    panel,
                    placements.as_ref(),
                    client_view,
                    locale,
                    native,
                    theme,
                    hits,
                );
            }
            render_leaf(
                frame,
                leaf,
                tab,
                input_enabled,
                cursor_visible,
                phase_status,
                locale,
                native,
                client_view,
                theme,
                hits,
                pane_cursor,
                copy_crop,
            );
            // The recorded region carries the pane's exact live
            // incarnation — a press resolves it bit for bit, so it can
            // never migrate onto a re-minted record of the same panel.
            if let Some(panel) = tab.panel(leaf.panel_index) {
                if native
                    .retained_pane_frame(panel.panel_id(), leaf.content.width, leaf.content.height)
                    .is_some()
                {
                    // A retained image has no live terminal input or scrollbar authority.
                    continue;
                }
                if graphics_uncovered {
                    render_panel_graphics(
                        frame,
                        leaf.content,
                        panel,
                        native,
                        theme.color_level(),
                        graphics_draws,
                    );
                }
                let link_source = native.painted_link_source(panel.panel_id());
                let retained_history = native.pane_viewport(panel.panel_id()).is_some()
                    || native.pane_history_stand_in(panel.panel_id()).is_some();
                let target = native
                    .pane_ref_for_panel(panel.panel_id())
                    .map(|pane| HitTarget::Pane {
                        pane,
                        content: if retained_history {
                            leaf.content
                        } else {
                            native
                                .pane_live_view(panel.panel_id())
                                .map_or(leaf.content, |crop| crop.content(leaf.content))
                        },
                    })
                    .or_else(|| {
                        native
                            .unbound_pane(panel)
                            .map(|selected| HitTarget::Unbound {
                                selected,
                                presentation: None,
                            })
                    });
                if let Some(target) = target {
                    let body = match &target {
                        HitTarget::Pane { content, .. } => *content,
                        _ => leaf.leaf,
                    };
                    hits.record(HitLayer::Foreground, body, target);
                }
                scrollbar::render(
                    frame,
                    leaf.leaf,
                    leaf.content,
                    panel.panel_id(),
                    pane_focused,
                    native,
                    theme,
                    hits,
                );
                if let Some(source) = link_source {
                    let content = native
                        .pane_live_view(panel.panel_id())
                        .map_or(leaf.content, |crop| crop.content(leaf.content));
                    hits.record_link_source(content, source);
                }
            }
        }
        let drawn_dividers = if input_enabled {
            native.divider_source().map_or_else(Vec::new, |source| {
                projection
                    .splits
                    .iter()
                    .filter_map(|split| {
                        crate::tui_layout::DrawnDivider::new(source.clone(), frame.area(), split)
                    })
                    .collect()
            })
        } else {
            Vec::new()
        };
        render_dividers(
            frame,
            &projection.dividers,
            panel_area,
            theme,
            &drawn_dividers,
            hits,
        );

        if pane_focused
            && let Some(leaf) = projection
                .leaves
                .iter()
                .find(|leaf| Some(leaf.panel_index) == tab.active_panel())
        {
            emphasize_pane_boundary(frame, leaf.leaf, panel_area, theme);
        }
        let mut drops = Vec::new();
        let mut free_titles = Vec::new();
        for leaf in &projection.leaves {
            let mark = tab
                .panel(leaf.panel_index)
                .and_then(|panel| {
                    placements
                        .as_ref()?
                        .shown_mark(native.shown_terminal_id(panel)?)
                })
                .map(|machine| machine_marks::Mark::of(client_view, machine));
            let cells = pane_titles::paint(
                frame,
                leaf,
                &pane_titles::PaneTitle {
                    tab,
                    focused: pane_focused && tab.active_panel() == Some(leaf.panel_index),
                    zoomed: pane_frame == PaneFrame::Zoomed,
                    working_frame: client_view.machines.working_frame(),
                    text,
                    locale,
                    mark,
                },
                native,
                theme,
                hits,
            );
            if let Some(panel) = tab.panel(leaf.panel_index) {
                // A leaf's frame runs on the frame and divider lines around it.
                let area = leaf.leaf;
                drops.push(content_drag::panel_drop(
                    panel,
                    (
                        (area.y > 0).then(|| Rect::new(area.x, area.y - 1, area.width, 1)),
                        area,
                        Rect::new(
                            area.x.saturating_sub(1),
                            area.y.saturating_sub(1),
                            area.width.saturating_add(2),
                            area.height.saturating_add(2),
                        ),
                    ),
                ));
            }
            free_titles.extend(cells.free);
        }
        // Titles and their selectors on a divider line take pointer precedence over the divider.
        for target in drawn_dividers {
            hits.record_divider(target);
        }
        // Beside a title's name or tabs, the cells no divider took drag the whole Panel.
        for (rect, title) in free_titles {
            hits.record_panel_title(rect, title);
        }
        if native.content_drags() {
            hits.record_drop_zones(crate::tui_hit_map::DropZones {
                panels: drops,
                panel_count: tab.panel_count(),
                zoomed: native.zoom_active(),
                lone_float: native.lone_floating_panel(),
                strip: Some(tabs_area).filter(|strip| strip.height > 0),
                after_shown: after_shown_tab(native),
                float: None,
                stratum: 0,
            });
        }
    } else {
        // A bare pane has no title line to drag, but it takes a drag carried in from another
        // Workspace as a framed Panel's body does, and a drag floats what it carries on the place
        // at the layout's top right as over a split Tab.
        if native.content_drags() {
            let shown = active_tab.and_then(|tab| tab.active_panel().and_then(|i| tab.panel(i)));
            hits.record_drop_zones(crate::tui_hit_map::DropZones {
                panels: shown
                    .map(|panel| content_drag::panel_drop(panel, (None, panel_area, panel_area)))
                    .into_iter()
                    .collect(),
                panel_count: active_tab.map_or(0, |tab| tab.panel_count()),
                zoomed: false,
                lone_float: native.lone_floating_panel(),
                strip: Some(tabs_area).filter(|strip| strip.height > 0),
                after_shown: after_shown_tab(native),
                float: None,
                stratum: 0,
            });
        }
        let page = active_tab.and_then(|tab| {
            let panel = tab.active_panel().and_then(|index| tab.panel(index))?;
            let place = page_parts::Place {
                tab: tab.tab_id(),
                panel: panel.panel_id(),
                area: None,
                active: true,
                focused: page_focused,
                input: input_enabled,
            };
            let shown = native.shown_content(panel);
            page_shown((native, client_view, locale), place, shown)
        });
        if let Some(page) = page {
            page.render(frame, panel_area, theme, hits, pages);
            return;
        }
        // A bare pane that shows a child terminal draws it in the drawer over its main terminal.
        let drawer = active_tab
            .and_then(|tab| tab.active_panel().and_then(|index| tab.panel(index)))
            .and_then(|panel| Some((panel, child_drawer_of(panel, panel_area, native)?)));
        let pane = panel_area;
        let (content_area, panel_area) = drawer
            .map_or((content_area, panel_area), |(_, drawer)| {
                (drawer.terminal(), drawer.inner)
            });
        if let Some((panel, drawer)) = drawer {
            paint_child_drawer(
                frame,
                (drawer, pane),
                panel,
                placements.as_ref(),
                client_view,
                locale,
                native,
                theme,
                hits,
            );
        }
        let terminal = if native.projection_status() == ClientProjectionStatus::FrameAvailable {
            native
                .projection()
                .and_then(crate::terminal_projection::TerminalProjection::frame)
        } else {
            None
        };
        let stand_in = native
            .focus_panel_id()
            .and_then(|panel_id| native.pane_history_stand_in(panel_id));
        let viewport = history_stand_in_surface(stand_in).or_else(|| {
            native
                .focus_panel_id()
                .and_then(|panel_id| native.pane_viewport(panel_id))
        });
        let shown = active_tab.and_then(|tab| tab.active_panel().and_then(|i| tab.panel(i)));
        let card = shown
            .and_then(|panel| native.shown_content(panel))
            .filter(|content| content.card().is_some());
        if let (Some(card), Some(tab), Some(panel)) = (card, active_tab, shown) {
            // A file or page holds no terminal surface: its card is all the Panel paints.
            render_card(
                frame,
                content_area,
                card,
                (&tab, panel),
                (native, client_view),
                locale,
                theme,
                hits,
            );
        } else if terminal_runtime::covers(shown, native) {
            // As in a split leaf, a terminal its machine stopped for good draws nothing of
            // itself: only its stop's rows show, painted below.
        } else if let Some(surface) = viewport {
            let find_origin = window_origin(surface);
            // A non-Live core owns the whole content area the same way a
            // split leaf does — validated window or mode indicator.
            *pane_cursor = viewport::render_selected(
                frame,
                content_area,
                surface,
                terminal,
                cursor_visible,
                locale,
                theme,
                native
                    .focus_panel_id()
                    .filter(|_| stand_in.is_none())
                    .and_then(|panel| native.pane_selection(panel)),
                native.copy_mode().is_some(),
            );
            if input_enabled && let Some(copy) = native.copy_mode() {
                *copy_crop =
                    copy_mode::paint_surface(frame, content_area, copy, native, theme, hits);
            }
            if input_enabled {
                paint_find(
                    frame,
                    (content_area, content_area),
                    find_origin,
                    native.focus_panel_id(),
                    native,
                    locale,
                    theme,
                    pane_cursor,
                    hits,
                );
            }
            if let Some(pane) = active_tab
                .and_then(|tab| tab.active_panel().and_then(|index| tab.panel(index)))
                .and_then(|panel| native.pane_ref_for_panel(panel.panel_id()))
            {
                hits.record(
                    HitLayer::Foreground,
                    content_area,
                    HitTarget::Pane {
                        pane,
                        content: content_area,
                    },
                );
                if let Some(source) = native
                    .focus_panel_id()
                    .and_then(|panel| native.painted_link_source(panel))
                {
                    hits.record_link_source(content_area, source);
                }
            }
        } else if let Some(terminal) = terminal {
            let show_cursor = cursor_visible;
            let show_cursor = show_cursor && native.copy_mode().is_none();
            let tail = native
                .focus_panel_id()
                .and_then(|panel| native.pane_tail_presentation(panel));
            let crop = crate::terminal_live_view::LiveView::new(
                terminal,
                content_area.width,
                content_area.height,
            );
            let painted = if tail.is_some() {
                content_area
            } else {
                crop.content(content_area)
            };
            *pane_cursor = if let Some(tail) = tail {
                terminal_cells::render_tail(frame, content_area, terminal, tail, show_cursor, theme)
            } else {
                viewport::render_live(
                    frame,
                    content_area,
                    terminal,
                    crop,
                    show_cursor,
                    global_action,
                    locale,
                    theme,
                )
            };
            selection::paint_cropped(
                frame,
                painted,
                tail.map_or(
                    terminal.scrollback_rows.saturating_add(u64::from(crop.row)),
                    |tail| tail.start_row,
                ),
                if tail.is_some() { 0 } else { crop.column },
                native
                    .focus_panel_id()
                    .and_then(|panel| native.pane_selection(panel)),
                theme.style(Role::SurfaceSelection),
            );
            if input_enabled && let Some(copy) = native.copy_mode() {
                *copy_crop =
                    copy_mode::paint_surface(frame, content_area, copy, native, theme, hits);
            }
            if input_enabled {
                let origin = tail.map_or(
                    terminal.scrollback_rows.saturating_add(u64::from(crop.row)),
                    |tail| tail.start_row,
                );
                let first_column = if tail.is_some() { 0 } else { crop.column };
                paint_find(
                    frame,
                    (painted, content_area),
                    Some((origin, first_column)),
                    native.focus_panel_id(),
                    native,
                    locale,
                    theme,
                    pane_cursor,
                    hits,
                );
            }
            // Only the tab strip stays above the terminal. Every content cell
            // carries the pane's exact live incarnation, including the edges.
            if let Some(pane) = active_tab
                .and_then(|tab| tab.active_panel().and_then(|index| tab.panel(index)))
                .and_then(|panel| native.pane_ref_for_panel(panel.panel_id()))
            {
                hits.record(
                    HitLayer::Foreground,
                    content_area,
                    HitTarget::Pane {
                        pane,
                        content: painted,
                    },
                );
                if let Some(source) = native
                    .focus_panel_id()
                    .and_then(|panel| native.painted_link_source(panel))
                {
                    hits.record_link_source(painted, source);
                }
            }
        } else if let Some(held) = active_tab
            .and_then(|tab| tab.active_panel().and_then(|index| tab.panel(index)))
            .and_then(|panel| native.held_restore(panel))
        {
            held_restore::render(
                frame,
                content_area,
                &held,
                input_enabled,
                locale,
                theme,
                hits,
            );
        } else if let Some(failure) = active_tab
            .and_then(|tab| tab.active_panel().and_then(|index| tab.panel(index)))
            .and_then(|panel| native.launch_failure(panel))
        {
            terminal_failure::render(frame, content_area, failure, client_view, locale, theme);
        } else if let Some(retained) = native.focus_panel_id().and_then(|panel| {
            native.retained_pane_frame(panel, content_area.width, content_area.height)
        }) {
            terminal_cells::render(frame, content_area, retained, false, theme);
        } else {
            let panel_status = if native.projection_status() == ClientProjectionStatus::Stopped {
                locale.terminal_status(TerminalStatus::Unavailable)
            } else if matches!(
                native.phase(),
                DisplayPhase::Ready
                    | DisplayPhase::PanelProjectionUnavailable
                    | DisplayPhase::RenameProjectionUnavailable
            ) && native.projection_status() != ClientProjectionStatus::FrameAvailable
            {
                locale.terminal_status(TerminalStatus::Blocked)
            } else {
                phase_status
            };
            let directory_guidance = workspace_setup::directory_guidance(
                locale,
                native.phase(),
                native.retirement().is_some(),
                native.workspace_directory_path(),
                native.workspace_directory_unconfigured(),
            );
            if let Some(guidance) = directory_guidance {
                let content_area = crate::tui_layout::guidance_area(content_area, global_action);
                workspace_setup::render_directory_guidance(
                    frame,
                    content_area,
                    &guidance,
                    client_view.bindings(),
                    locale,
                    directory_guidance_admitted,
                    theme,
                );
            } else {
                let panel_status = native
                    .workspace_close_status()
                    .filter(|_| native.retirement().is_some())
                    .and_then(|status| locale.workspace_close_status(status))
                    .unwrap_or_else(|| panel_status.to_owned());
                frame.render_widget(
                    Paragraph::new(wrap_text(&Text::from(panel_status), content_area.width))
                        .style(theme.style(Role::TextSecondary)),
                    content_area,
                );
            }
        }
        terminal_runtime::render(
            frame,
            content_area,
            active_tab.and_then(|tab| tab.active_panel().and_then(|i| tab.panel(i))),
            native,
            &client_view.sessions,
            phase_status,
            locale,
            theme,
        );
        if let Some(panel) =
            active_tab.and_then(|tab| tab.active_panel().and_then(|i| tab.panel(i)))
            && graphics_uncovered
        {
            render_panel_graphics(
                frame,
                content_area,
                panel,
                native,
                theme.color_level(),
                graphics_draws,
            );
        }
        if let Some(panel) =
            active_tab.and_then(|tab| tab.active_panel().and_then(|i| tab.panel(i)))
        {
            scrollbar::render(
                frame,
                panel_area,
                content_area,
                panel.panel_id(),
                pane_focused,
                native,
                theme,
                hits,
            );
        }
    }
}

/// The card of `shown`, the file or page `panel` of `tab` shows, painted in `area`.
#[allow(clippy::too_many_arguments)]
fn render_card(
    frame: &mut Frame<'_>,
    area: Rect,
    shown: ShownContent<'_>,
    (tab, panel): (
        &ClientTabView<'_>,
        &crate::workbench_projection::ClientPanel,
    ),
    (native, client_view): (&WorkbenchClientView<'_>, &ClientView),
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) {
    let target = |content: &orchbee_workbench_protocol::WorkbenchContentId| {
        crate::tui_hit_map::DrawnContentTarget {
            tab: tab.tab_id().clone(),
            panel: panel.panel_id().clone(),
            content: content.as_str().to_owned(),
        }
    };
    match shown {
        ShownContent::File(file) => {
            let mark = file_mark(file, tab, native, client_view);
            let card = file_card::Card {
                file,
                mark: mark.as_ref(),
                desktop: native.desktop_button(),
                unsaved: native.unsaved_elsewhere(file.content_id()),
                target: target(file.content_id()),
                locale,
            };
            file_card::render(frame, area, card, theme, hits);
        }
        ShownContent::Web(page) => {
            let mark = page_mark(page, native, client_view);
            let profile = match page.profile() {
                orchbee_workbench_protocol::WebContentProfile::Default {} => None,
                orchbee_workbench_protocol::WebContentProfile::Named { profile_id } => {
                    native.browser_profile_name(profile_id)
                }
                orchbee_workbench_protocol::WebContentProfile::Temporary { .. } => {
                    Some(locale.temporary_browser_profile())
                }
            };
            let card = web_card::Card {
                page,
                mark: mark.as_ref(),
                profile,
                desktop: native.desktop_button(),
                target: target(page.content_id()),
                locale,
            };
            web_card::render(frame, area, card, theme, hits);
        }
        // None of these is a card: each draws its own Panel.
        ShownContent::Terminal { .. } | ShownContent::Processes(_) | ShownContent::Usage(_) => {}
    }
}

/// The page that a Panel at `place` draws itself for `shown`, what it shows; none for anything else.
fn page_shown<'a>(
    (native, client, locale): (&'a WorkbenchClientView<'_>, &'a ClientView, Locale),
    place: page_parts::Place<'a>,
    shown: Option<ShownContent<'a>>,
) -> Option<PanelPage<'a>> {
    match shown? {
        ShownContent::Processes(page) => Some(PanelPage::Processes(processes_page::Shows {
            page,
            view: native.processes_view(page),
            own: native.processes_page(page),
            held: native.processes_menu_row(page.content_id().as_str()),
            place,
            machines: native.machine_facts(),
            client,
            locale,
        })),
        ShownContent::Usage(content) => Some(PanelPage::Usage(usage_page::Shows {
            content,
            view: native.usage_page(content)?,
            place,
            client,
            locale,
        })),
        ShownContent::Terminal { .. } | ShownContent::File(_) | ShownContent::Web(_) => None,
    }
}

/// The machine mark a page's card shows, as Desktop's address bar does: the page's machine unless
/// both it and the Workspace are this computer.
fn page_mark(
    page: &crate::workbench_projection::ClientWebPage,
    native: &WorkbenchClientView<'_>,
    client_view: &ClientView,
) -> Option<machine_marks::Mark> {
    let local = orchbee_workbench_protocol::WorkbenchPlacement::Local;
    let workspace = native
        .placements()
        .map_or(local.clone(), |placements| placements.workspace().clone());
    (page.machine() != &local || workspace != local)
        .then(|| machine_marks::Mark::of(client_view, page.machine()))
}

/// The machine mark a file's card shows: the file's machine where it differs from its Tab's.
fn file_mark(
    file: &crate::workbench_projection::ClientFile,
    tab: &ClientTabView<'_>,
    native: &WorkbenchClientView<'_>,
    client_view: &ClientView,
) -> Option<machine_marks::Mark> {
    let placements = native.placements();
    let local = orchbee_workbench_protocol::WorkbenchPlacement::Local;
    let tab_machine = placements
        .as_ref()
        .and_then(|placements| placements.tab(tab.tab_id()))
        .unwrap_or(&local);
    (file.machine() != tab_machine).then(|| machine_marks::Mark::of(client_view, file.machine()))
}

/// The boundary right after the Tab this window shows, past the rest of that Tab's group.
fn shown_tab_end(native: &WorkbenchClientView<'_>) -> Option<usize> {
    let shown = native.active_position()?.checked_sub(1)?;
    let group = native
        .tab(shown)?
        .group()
        .map(|group| group.group_id.clone());
    Some(match group {
        Some(group) => {
            shown
                + (shown..native.tab_count())
                    .take_while(|index| {
                        native
                            .tab(*index)
                            .and_then(|tab| tab.group())
                            .is_some_and(|member| member.group_id == group)
                    })
                    .count()
        }
        None => shown + 1,
    })
}

/// The boundary among the shown Area's Tabs right after the Tab this window shows there, past the
/// pinned Tabs, where a Panel dropped on another Panel's middle opens its new Tab.
fn after_shown_tab(
    native: &WorkbenchClientView<'_>,
) -> Option<orchbee_workbench_protocol::WorkbenchTabInsertIndex> {
    let after = native.active_position()?;
    let pinned = (0..native.tab_count())
        .take_while(|index| native.tab(*index).is_some_and(|tab| tab.pinned()))
        .count();
    orchbee_workbench_protocol::WorkbenchTabInsertIndex::new(after.max(pinned)).ok()
}

/// The drawer `panel` shows its child terminal in over its pane, but the child terminal itself.
#[allow(clippy::too_many_arguments)]
fn paint_child_drawer(
    frame: &mut Frame<'_>,
    (drawer, pane): (crate::child_drawer::Drawer, Rect),
    panel: &crate::workbench_projection::ClientPanel,
    placements: Option<&crate::machine_marks::Placements>,
    client_view: &ClientView,
    locale: Locale,
    native: &WorkbenchClientView<'_>,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) {
    let Some(child) = native.selected_presentation(panel) else {
        return;
    };
    let report = native.panel_report(panel);
    let end = native.terminal_end(panel.panel_id());
    let title = child_drawer::DrawerTitle {
        name: end.map_or_else(
            || {
                panel_reports::title(
                    &native.presentation_label(panel, child, locale),
                    report,
                    theme.glyphs.middle_dot,
                )
            },
            |end| locale.terminal_end(end),
        ),
        ended: end.is_some(),
        state: panel_reports::agent_state(report),
        mark: placements
            .and_then(|placements| placements.terminal_mark(child.presentation_id()))
            .map(|machine| machine_marks::Mark::of(client_view, machine)),
        pane: native.pane_ref_for_panel(panel.panel_id()),
        working_frame: client_view.machines.working_frame(),
    };
    let collapse = (matches!(
        native.phase(),
        DisplayPhase::Ready | DisplayPhase::SelectedWithoutAttachment
    ) && native.retirement().is_none())
    .then(|| native.drawn_presentation_target(panel, 0))
    .flatten();
    let edge = crate::tui_layout::DrawnDrawerEdge::new(
        frame.area(),
        panel.panel_id().clone(),
        pane,
        native.child_drawer_start(panel.panel_id()),
    );
    child_drawer::paint(
        frame,
        &child_drawer::DrawerChrome {
            drawer,
            edge,
            main: native.main_terminal_frame(panel.panel_id()),
            collapse,
            title,
            locale,
        },
        theme,
        hits,
    );
}

/// The drawer `panel` shows over its main terminal in `pane`, the cells a shown terminal and its
/// scrollbar column take, while it shows one of its child terminals; none where the pane is too
/// small to frame one, and the child then takes the whole pane.
fn child_drawer_of(
    panel: &crate::workbench_projection::ClientPanel,
    pane: Rect,
    native: &WorkbenchClientView<'_>,
) -> Option<crate::child_drawer::Drawer> {
    native
        .shows_child(panel.panel_id())
        .then(|| {
            crate::child_drawer::Drawer::within(pane, native.child_drawer_start(panel.panel_id()))
        })
        .flatten()
}

fn render_panel_graphics(
    frame: &mut Frame<'_>,
    area: Rect,
    panel: &crate::workbench_projection::ClientPanel,
    native: &WorkbenchClientView<'_>,
    level: crate::tui_theme::ColorLevel,
    draws: &mut Vec<crate::workbench_client::PaneGraphicsDraw>,
) {
    if area.is_empty()
        || native
            .retained_pane_frame(panel.panel_id(), area.width, area.height)
            .is_some()
        || terminal_runtime::covers(Some(panel), native)
    {
        return;
    }
    let crop = native
        .pane_live_view(panel.panel_id())
        .filter(|crop| crop.clipped);
    // Host graphics placements have no local camera transform. The raster
    // fallback can share the exact text crop without covering its indicator.
    let raster_crop = crop.zip(
        native
            .pane_projection(panel.panel_id())
            .and_then(|projection| projection.frame())
            .map(|source| (source.geometry.columns, source.geometry.rows)),
    );
    let cell_pixels = native.graphics_cell_pixels();
    // Below 256 colors a raster would draw the picture from the wrong colors, so the Panel keeps
    // its text, as on a host that shows no image, and reports no raster draw.
    let raster = matches!(
        level,
        crate::tui_theme::ColorLevel::Truecolor | crate::tui_theme::ColorLevel::Ansi256
    );
    // Program-printed images sit below the Session's image layers, through the same renderers.
    let terminal = native.terminal_graphics(panel);
    let mut terminal_drawn = false;
    for canvas in &terminal {
        let physical = crop
            .is_none()
            .then(|| native.physical_terminal_graphics(canvas, area))
            .flatten();
        if physical.is_none() && raster {
            render_raster(
                frame,
                area,
                canvas,
                cell_pixels.as_ref(),
                raster_crop,
                level,
            );
        }
        terminal_drawn |= physical.is_some() || raster;
    }
    if terminal_drawn && let Some(draw) = native.terminal_graphics_draw(panel) {
        draws.push(draw);
    }
    let physical = crop
        .is_none()
        .then(|| native.physical_graphics(panel, area))
        .flatten();
    if physical.is_none()
        && raster
        && let Some(canvas) = native.panel_graphics(panel)
    {
        render_raster(
            frame,
            area,
            canvas,
            cell_pixels.as_ref(),
            raster_crop,
            level,
        );
    }
    if (physical.is_some() || raster)
        && let Some(draw) = native.graphics_draw(panel)
    {
        draws.push(match physical {
            Some(choice) => draw.physical(choice.revision),
            None => draw,
        });
    }
}

/// Cell raster output, sharing a clipped live text crop when there is one.
fn render_raster(
    frame: &mut Frame<'_>,
    area: Rect,
    canvas: &crate::workbench_client::PaneGraphicsCanvas,
    cell_pixels: Option<&orchbee_workbench_protocol::PaneGraphicsCellPixels>,
    crop: Option<(crate::terminal_live_view::LiveView, (u16, u16))>,
    level: crate::tui_theme::ColorLevel,
) {
    match crop {
        Some((crop, source_size)) => pane_graphics::render_cropped(
            frame,
            area,
            canvas,
            cell_pixels,
            crop,
            source_size,
            level,
        ),
        None => pane_graphics::render(frame, area, canvas, cell_pixels, level),
    }
}

/// Paints the Tab row of the Area this window shows in `tabs_area`; `focused` while other Areas
/// stand beside it.
fn render_tab_strip(
    frame: &mut Frame<'_>,
    (tabs_area, focused): (Rect, bool),
    native: &WorkbenchClientView<'_>,
    view: &ClientView,
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) {
    let machines = &view.machines;
    let text = locale.shell();
    if tabs_area.is_empty() {
        return;
    }
    let strip = tabs_area;

    let tab_source = native.tab_create_target();
    // A floating window's strip is its title row and offers no `+`: its menu and keys create Tabs.
    let create_target = tab_source
        .clone()
        .filter(|_| strip.width >= 7 && !native.shows_floating_area());
    // `[v]` follows `[+]` while the new-Tab menu has more to offer and the strip has room.
    let menu_target = create_target
        .clone()
        .filter(|_| native.new_tab_menu() && strip.width >= 10);
    let create_width = match (&create_target, &menu_target) {
        (Some(_), Some(_)) => 7,
        (Some(_), None) => 4,
        (None, _) => 0,
    };

    let tab_area = Rect::new(strip.x, strip.y, strip.width - create_width, strip.height);
    frame
        .buffer_mut()
        .set_style(strip, theme.style(Role::SurfaceStrip));

    let create_offset = {
        // Strip indices map through `shown`.
        let (shown, displayed) = tabs::shown_tabs(native, view, locale, focused);
        let shown_tab = |index: usize| native.tab(*shown.get(index)?);
        let tab_target = |index: usize, part: tabs::groups::StripPart| {
            let tab = shown_tab(index)?;
            match part {
                tabs::groups::StripPart::Header => Some(HitTarget::TabGroup {
                    tab: tab.tab_id().clone(),
                    group: tab.group()?.group_id.clone(),
                }),
                tabs::groups::StripPart::Tab | tabs::groups::StripPart::Close => {
                    Some(HitTarget::Tab(tab.tab_id().clone()))
                }
                tabs::groups::StripPart::Page { .. } => None,
            }
        };
        // Close and the paging edge markers are release-activated controls, not Tab gestures.
        let control_target = |index: usize, part: tabs::groups::StripPart| {
            let source = tab_source.clone()?;
            let tab = shown_tab(index)?.tab_id().clone();
            match part {
                tabs::groups::StripPart::Close => {
                    Some(InteractionTarget::TabCloseRequest { source, tab })
                }
                tabs::groups::StripPart::Page { header } => Some(InteractionTarget::TabStripPage {
                    source,
                    start: crate::workbench_state::TabStripStart { tab, header },
                }),
                tabs::groups::StripPart::Tab | tabs::groups::StripPart::Header => None,
            }
        };
        let is_control = |part: tabs::groups::StripPart| {
            matches!(
                part,
                tabs::groups::StripPart::Close | tabs::groups::StripPart::Page { .. }
            )
        };
        let control_spec = |_| InteractionSpec::enabled(PrimaryContract::ActivateOnRelease);
        let start = native.tab_strip_start().and_then(|start| {
            Some(tabs::groups::StripStart {
                index: (0..shown.len()).position(|index| {
                    shown_tab(index).is_some_and(|tab| *tab.tab_id() == start.tab)
                })?,
                header: start.header,
            })
        });
        tabs::groups::render(
            frame,
            tab_area,
            &displayed,
            theme,
            text.unnamed_tab_group,
            machines.working_frame(),
            start,
            tabs::groups::GroupInteractions::new(
                hits,
                &mut |hits, index, part, rect| {
                    if is_control(part) {
                        return control_target(index, part).map_or(
                            ProjectedPointer::Rest,
                            |target| {
                                hits.projected_pointer(
                                    HitLayer::Foreground,
                                    rect,
                                    rect,
                                    &target,
                                    control_spec(part),
                                )
                            },
                        );
                    }
                    let (Some(source), Some(target)) =
                        (tab_source.as_ref(), tab_target(index, part))
                    else {
                        return ProjectedPointer::Rest;
                    };
                    hits.projected_tab_pointer(source, &target, rect)
                },
                &mut |hits, index, part, rect, cue| {
                    let active = shown_tab(index).is_some_and(|tab| tab.active());
                    let content = tabs::strip_tooltip(view, active, part, cue, locale, theme);
                    if is_control(part) {
                        if let Some(target) = control_target(index, part) {
                            if let Some(content) = content {
                                hits.record_interaction_tooltip(
                                    HitLayer::Foreground,
                                    rect,
                                    &target,
                                    content,
                                );
                            }
                            hits.record_interaction(
                                HitLayer::Foreground,
                                rect,
                                rect,
                                target,
                                control_spec(part),
                            );
                        }
                    } else if let (Some(source), Some(target)) =
                        (tab_source.as_ref(), tab_target(index, part))
                    {
                        if let Some(content) = content {
                            hits.record_tooltip(
                                HitLayer::Foreground,
                                rect,
                                target.clone(),
                                content,
                            );
                        }
                        hits.record_tab_target(source, rect, target);
                    }
                },
            ),
        )
    };
    // A floating window's blank strip cells move its box, and two clicks there expand or restore it.
    if let Some(target) = tab_source.filter(|_| !native.shows_floating_area()) {
        let start = (create_offset + create_width).min(strip.width);
        let blank = Rect::new(strip.x + start, strip.y, strip.width - start, strip.height);
        hits.record_interaction(
            HitLayer::Foreground,
            blank,
            blank,
            InteractionTarget::TabCreate(target),
            InteractionSpec::enabled(PrimaryContract::ActivateOnDoubleClick),
        );
    }
    let controls_width = if menu_target.is_some() { 6 } else { 3 };
    let offset = create_offset.min(strip.width.saturating_sub(controls_width));
    if let Some(target) = create_target {
        render_tab_create_control(
            frame,
            hits,
            Rect::new(strip.x + offset, strip.y, 3, 1),
            InteractionTarget::TabCreate(target),
            PrimaryContract::ActivateOnRelease,
            controls::IconActionGlyph::Add,
            tabs::create_tooltip(view, locale, theme),
            theme,
        );
    }
    if let Some(target) = menu_target {
        // The pointer owner opens the menu on press, as the sidebar's `[+]` does.
        render_tab_create_control(
            frame,
            hits,
            Rect::new(strip.x + offset + 3, strip.y, 3, 1),
            InteractionTarget::TabCreateMenu(target),
            PrimaryContract::Specialized,
            controls::IconActionGlyph::Down,
            tabs::create_menu_tooltip(locale),
            theme,
        );
    }
}

/// One of the Tab strip's creation controls, `[+]` or `[v]`, with its hover, tooltip and target.
#[expect(
    clippy::too_many_arguments,
    reason = "the two controls differ in target, contract, glyph and tooltip"
)]
fn render_tab_create_control(
    frame: &mut Frame<'_>,
    hits: &mut HitMapBuilder,
    offered: Rect,
    interaction: InteractionTarget,
    primary: PrimaryContract,
    glyph: controls::IconActionGlyph,
    tooltip: crate::tui_hit_map::TooltipContent,
    theme: &Theme,
) {
    let Some(rect) = controls::icon_action_rect(frame.area(), offered) else {
        return;
    };
    let spec = InteractionSpec::enabled(primary);
    let pointer = tabs::pointer_presentation(hits.projected_pointer(
        HitLayer::Foreground,
        rect,
        rect,
        &interaction,
        spec,
    ));
    if let Some(painted) = controls::render_icon_action(
        frame,
        offered,
        controls::IconActionSpec::new(
            glyph,
            controls::ControlSurface::Strip,
            controls::Availability::Enabled,
            pointer,
        ),
        theme,
    ) {
        hits.record_interaction_tooltip(HitLayer::Foreground, rect, &interaction, tooltip);
        hits.record_interaction(HitLayer::Foreground, rect, painted, interaction, spec);
    }
}

/// A pending bookmark repaints its last committed window; it has no current position fence.
fn history_stand_in_surface(
    stand_in: Option<&crate::terminal_viewport::ViewportWindow>,
) -> Option<crate::workbench_client::ViewportSurface<'_>> {
    stand_in.map(|window| crate::workbench_client::ViewportSurface::Window { window })
}

/// Paints one projected leaf: its own pane's latest frame when the pane's
/// viewer has delivered one, otherwise the pane-local status. Background
/// panes keep their real terminal content — focus only changes which pane
/// accepts input and shows the focused title chrome.
#[allow(clippy::too_many_arguments)]
fn render_leaf(
    frame: &mut Frame<'_>,
    leaf: &crate::tui_layout::LeafArea,
    tab: ClientTabView<'_>,
    input_enabled: bool,
    cursor_visible: bool,
    phase_status: &str,
    locale: Locale,
    native: &WorkbenchClientView<'_>,
    client_view: &ClientView,
    theme: &Theme,
    hits: &mut HitMapBuilder,
    pane_cursor: &mut Option<Caret>,
    copy_crop: &mut Option<crate::terminal_copy_mode::CopyCrop>,
) {
    // Only the Windows copy-mode surface consumes input ownership and pointer targets here.

    let panel_index = leaf.panel_index;
    let active = tab.active_panel() == Some(panel_index);
    let panel = tab.panel(panel_index);
    let content = leaf.content;
    if !active {
        frame.render_widget(
            Block::new().style(theme.style(Role::SurfaceInactive)),
            content,
        );
    }
    // A file or page holds no terminal surface: its card is all the Panel paints.
    if let Some((panel, card)) = panel.and_then(|panel| {
        native
            .shown_content(panel)
            .filter(|content| content.card().is_some())
            .map(|card| (panel, card))
    }) {
        render_card(
            frame,
            content,
            card,
            (&tab, panel),
            (native, client_view),
            locale,
            theme,
            hits,
        );
        return;
    }
    let terminal = panel.map(|panel| panel.panel_id()).and_then(|panel_id| {
        (native.pane_projection_status(panel_id) == ClientProjectionStatus::FrameAvailable)
            .then(|| {
                native
                    .pane_projection(panel_id)
                    .and_then(crate::terminal_projection::TerminalProjection::frame)
            })
            .flatten()
    });
    let stand_in = panel.and_then(|panel| native.pane_history_stand_in(panel.panel_id()));
    let viewport = history_stand_in_surface(stand_in).or_else(|| {
        panel
            .map(|panel| panel.panel_id())
            .and_then(|panel_id| native.pane_viewport(panel_id))
    });
    let covered = terminal_runtime::covers(panel, native);
    if covered {
        // A terminal its machine stopped for good draws nothing of itself, its cursor included,
        // even while its viewer still holds a frame: only its stop's rows show, painted below.
    } else if let Some(surface) = viewport {
        // A non-Live core owns the leaf: its validated window or its mode
        // indicator paints instead of the live frame path.
        let copy_active = active && native.copy_mode().is_some();
        let find_origin = window_origin(surface);
        let cursor = viewport::render_selected(
            frame,
            content,
            surface,
            terminal,
            cursor_visible && active,
            locale,
            theme,
            panel
                .filter(|_| stand_in.is_none())
                .and_then(|panel| native.pane_selection(panel.panel_id())),
            copy_active,
        );
        // Only the active leaf yields a cursor.
        *pane_cursor = pane_cursor.or(cursor);
        if active && input_enabled {
            paint_find(
                frame,
                (content, content),
                find_origin,
                panel.map(|panel| panel.panel_id()),
                native,
                locale,
                theme,
                pane_cursor,
                hits,
            );
        }
    } else if let Some(terminal) = terminal {
        let show_cursor = cursor_visible && active;
        let show_cursor = show_cursor && native.copy_mode().is_none();
        let tail = panel.and_then(|panel| native.pane_tail_presentation(panel.panel_id()));
        let crop =
            crate::terminal_live_view::LiveView::new(terminal, content.width, content.height);
        let painted = if tail.is_some() {
            content
        } else {
            crop.content(content)
        };
        let cursor = if let Some(tail) = tail {
            terminal_cells::render_tail(frame, content, terminal, tail, show_cursor, theme)
        } else {
            viewport::render_live(
                frame,
                content,
                terminal,
                crop,
                show_cursor,
                None,
                locale,
                theme,
            )
        };
        *pane_cursor = pane_cursor.or(cursor);
        selection::paint_cropped(
            frame,
            painted,
            tail.map_or(
                terminal.scrollback_rows.saturating_add(u64::from(crop.row)),
                |tail| tail.start_row,
            ),
            if tail.is_some() { 0 } else { crop.column },
            panel.and_then(|panel| native.pane_selection(panel.panel_id())),
            theme.style(Role::SurfaceSelection),
        );
        if active && input_enabled {
            let origin = tail.map_or(
                terminal.scrollback_rows.saturating_add(u64::from(crop.row)),
                |tail| tail.start_row,
            );
            let first_column = if tail.is_some() { 0 } else { crop.column };
            paint_find(
                frame,
                (painted, content),
                Some((origin, first_column)),
                panel.map(|panel| panel.panel_id()),
                native,
                locale,
                theme,
                pane_cursor,
                hits,
            );
        }
    } else if let Some(held) = panel.and_then(|panel| native.held_restore(panel)) {
        held_restore::render(frame, content, &held, input_enabled, locale, theme, hits);
    } else if let Some(failure) = panel.and_then(|panel| native.launch_failure(panel)) {
        terminal_failure::render(frame, content, failure, client_view, locale, theme);
    } else if let Some(retained) = panel.and_then(|panel| {
        native.retained_pane_frame(panel.panel_id(), content.width, content.height)
    }) {
        terminal_cells::render(frame, content, retained, false, theme);
    } else {
        let status = if panel.is_some_and(|p| native.panel_is_unbound(p.panel_id())) {
            locale.native_unbound_terminal()
        } else if panel.is_some_and(|p| {
            native.pane_projection_status(p.panel_id()) == ClientProjectionStatus::Stopped
        }) {
            locale.terminal_status(TerminalStatus::Unavailable)
        } else if panel.is_some_and(|p| native.pane_waits_for_room(p.panel_id())) {
            locale.not_shown_live()
        } else if matches!(
            native.phase(),
            DisplayPhase::Ready
                | DisplayPhase::PanelProjectionUnavailable
                | DisplayPhase::RenameProjectionUnavailable
        ) || (!active
            && matches!(
                native.phase(),
                DisplayPhase::SelectedWithoutAttachment | DisplayPhase::RetryableAttachUnavailable
            ))
        {
            // A focus without its own viewer leaves its siblings attaching as under Ready, so one
            // still attaching says so rather than what the focus says.
            locale.terminal_status(TerminalStatus::Blocked)
        } else {
            phase_status
        };
        frame.render_widget(
            Paragraph::new(wrap_text(&Text::from(status), content.width))
                .style(theme.style(Role::TextSecondary)),
            content,
        );
    }
    terminal_runtime::render(
        frame,
        content,
        panel,
        native,
        &client_view.sessions,
        phase_status,
        locale,
        theme,
    );
    if active
        && input_enabled
        && !covered
        && let Some(copy) = native.copy_mode()
    {
        *copy_crop = copy_mode::paint_surface(frame, content, copy, native, theme, hits);
    }
}

/// The absolute top row a validated history window paints from.
fn window_origin(surface: crate::workbench_client::ViewportSurface<'_>) -> Option<(u64, u16)> {
    match surface {
        crate::workbench_client::ViewportSurface::Window { window } => {
            Some((window.route.start_row, 0))
        }
        _ => None,
    }
}

/// Paints the open Find bar and its highlights over the Panel it searches; the draft then holds
/// the terminal cursor. `area` is the painted view inside the Panel's `content`; `origin` is the
/// absolute row and first column the view paints from, when it paints retained rows.
#[allow(clippy::too_many_arguments)]
fn paint_find(
    frame: &mut Frame<'_>,
    (area, content): (Rect, Rect),
    origin: Option<(u64, u16)>,
    panel: Option<&orchbee_workbench_protocol::WorkbenchPanelId>,
    native: &WorkbenchClientView<'_>,
    locale: Locale,
    theme: &Theme,
    pane_cursor: &mut Option<Caret>,
    hits: &mut HitMapBuilder,
) {
    let Some((key, bar, token)) = native.find_bar() else {
        return;
    };
    if panel
        .and_then(|panel| native.pane_ref_for_panel(panel))
        .as_ref()
        != Some(key)
    {
        return;
    }
    if let Some((origin, first_column)) = origin {
        find_bar::paint_highlights(frame, area, origin, first_column, bar, theme);
    }
    *pane_cursor = find_bar::render(frame, area, content, bar, token, locale, theme, hits)
        .map(Caret::shown_at);
}

/// Paints shared dividers; the caller records their targets after the titles drawn over them.
fn render_dividers(
    frame: &mut Frame<'_>,
    dividers: &[Rect],
    panel: Rect,
    theme: &Theme,
    targets: &[crate::tui_layout::DrawnDivider],
    hits: &HitMapBuilder,
) {
    let mut cells = std::collections::BTreeSet::new();
    for divider in dividers {
        for y in divider.y..divider.y.saturating_add(divider.height) {
            for x in divider.x..divider.x.saturating_add(divider.width) {
                cells.insert((x, y));
            }
        }
    }
    if cells.is_empty() || panel.is_empty() {
        return;
    }
    let mut boundary = std::collections::BTreeSet::new();
    for x in panel.x..panel.right() {
        boundary.insert((x, panel.y));
        boundary.insert((x, panel.bottom() - 1));
    }
    for y in panel.y..panel.bottom() {
        boundary.insert((panel.x, y));
        boundary.insert((panel.right() - 1, y));
    }
    let neighbors = |x: u16, y: u16| {
        [
            (x, y.saturating_sub(1)),
            (x, y.saturating_add(1)),
            (x.saturating_sub(1), y),
            (x.saturating_add(1), y),
        ]
    };
    for &(x, y) in cells.iter().chain(
        boundary
            .iter()
            .filter(|&&(x, y)| neighbors(x, y).iter().any(|point| cells.contains(point))),
    ) {
        let [up, down, left, right] = neighbors(x, y)
            .map(|point| point != (x, y) && (cells.contains(&point) || boundary.contains(&point)));
        let glyph = match theme.glyphs.mode() {
            crate::tui_theme::GlyphMode::Unicode => {
                crate::tui_layout::divider_glyph(up, down, left, right)
            }
            #[cfg(any(test, feature = "test-support"))]
            crate::tui_theme::GlyphMode::Simplified => {
                if (up || down) && (left || right) {
                    '+'
                } else if up || down {
                    '|'
                } else {
                    '-'
                }
            }
        };
        let boundary_cell = boundary.contains(&(x, y));
        let pointer = targets
            .iter()
            .filter(|target| target.divider.contains((x, y).into()))
            .map(|target| hits.projected_divider_pointer(target))
            .max_by_key(|state| match state {
                ProjectedPointer::Rest => 0,
                ProjectedPointer::Hovered => 1,
                ProjectedPointer::Pressed => 2,
            })
            .unwrap_or(ProjectedPointer::Rest);
        // A hovered or dragged divider takes the focus color, leaving the canvas untouched.
        let style = if pointer == ProjectedPointer::Rest {
            theme.style(if boundary_cell {
                Role::FrameUnfocused
            } else {
                Role::FrameDivider
            })
        } else {
            theme.style(Role::FrameFocused).add_modifier(Modifier::BOLD)
        };

        frame
            .buffer_mut()
            .set_string(x, y, glyph.to_string(), style);
    }
}

/// The Tab strip's surface under its controls.
const STRIP_CONTROL_SURFACE: controls::ControlSurface = controls::ControlSurface::Strip;

fn native_tab<'a>(
    native: &WorkbenchClientView<'a>,
    index: usize,
    locale: Locale,
    pinned_label: &str,
) -> Option<tabs::TabDisplay<'a>> {
    let tab: ClientTabView<'a> = native.tab(index)?;
    Some(tabs::TabDisplay {
        position: tab.position(),
        active: tab.active(),
        label: tabs::label_with_metadata(
            tab.display_label(locale),
            tab.pinned().then_some(pinned_label),
            tab.group_label(),
        ),
        mark: None,
        unsaved: native.holds_unsaved((0..tab.panel_count()).filter_map(|index| tab.panel(index))),
    })
}

/// The shown Panel's position while the active split Tab shows it alone without being maximized:
/// Minimal and Mobile draw no split, and a framed split that cannot keep its minimum pane size
/// falls back to the focused leaf. The renderer's own projection decides what is drawn.
fn hidden_panels(
    areas: &ShellAreas,
    native: &WorkbenchClientView<'_>,
) -> Option<status_line::HiddenPanels> {
    if areas.tier == ViewportTier::TooSmall
        || native.zoom_active()
        || (native.last_tab_leaving() && native.retirement().is_none())
    {
        return None;
    }
    let tab = native
        .active_position()
        .and_then(|position| position.checked_sub(1))
        .and_then(|index| native.tab(index))?;
    let total = tab.drawn_panel_count();
    if total < 2 {
        return None;
    }
    let tree = tab.panel_tree();
    let leaves = tree.leaf_panel_indices();
    let shown = tab
        .active_panel()
        .filter(|index| leaves.contains(index))
        .or_else(|| leaves.first().copied())?;
    let drawn = if areas.tier.shows_panel_frame() {
        crate::tui_layout::project_panel_tree(
            native_terminal_area(areas.panel, PaneFrame::Split),
            tree,
            Some(shown),
            &|split, first, second| tab.split_ratio(split, first, second),
        )
        .leaves
        .len()
    } else {
        1
    };
    if drawn >= total {
        return None;
    }
    use crate::localization::PanelDirection;
    let toward = [
        PanelDirection::Right,
        PanelDirection::Down,
        PanelDirection::Left,
        PanelDirection::Up,
    ]
    .into_iter()
    .find(|direction| tree.neighbor(shown, *direction).is_some());
    Some(status_line::HiddenPanels {
        position: leaves.iter().position(|index| *index == shown)? + 1,
        total,
        toward,
    })
}

/// Whether an input owner has the status line, or something that was just done or that stopped every
/// terminal.
fn status_held(
    view: &ClientView,
    workbench_client: Option<&WorkbenchClientView<'_>>,
    capture_owner: Option<CaptureOwner>,
) -> bool {
    let visible = view.prefix_active()
        || view.overlay().is_some()
        || view.notice().is_some()
        || view.pointer_released()
        || capture_owner.is_some();
    let visible = visible
        || view.navigator_active()
        || view.machines.sidebar_navigation_active()
        || view.resize_pending;
    // A stopped Session's page stands in for its terminals and what became of them.
    visible
        || workbench_client
            .filter(|_| !view.sessions.stopped())
            .is_some_and(|native| {
                // While the Server replaces its Worker, or once it gave up, or while the focused
                // terminal's machine serves none of its terminals, the status says so.
                let visible = native.terminal_runtime()
                    != orchbee_workbench_protocol::TerminalRuntimeState::Serving
                    || native.machine_runtime().is_some()
                    || native.notice().is_some()
                    || native.takeover_status().is_some()
                    || native.setup_status().is_some()
                    || native.announced_close_status().is_some()
                    || native.workspace_close_status().is_some()
                    || native.close_set_status().is_some();
                visible || native.duplicate_progress().is_some() || native.worktree_told_aside()
            })
}

/// Whether the focused terminal's own state has something to say: that it connects, has ended or is
/// view only.
fn terminal_speaks(view: &ClientView, workbench_client: Option<&WorkbenchClientView<'_>>) -> bool {
    let Some(native) = workbench_client.filter(|_| !view.sessions.stopped()) else {
        return false;
    };
    // The first live frame is already visible while its draw acknowledgement settles. Do not flash
    // a connection-only footer for that handoff.
    let connecting_frame = matches!(
        native.phase(),
        DisplayPhase::Starting | DisplayPhase::Switching
    ) && native.projection_status()
        == ClientProjectionStatus::FrameAvailable;
    // A pane closing after a normal Shell exit, or a Tab closing unreported, raises no automatic
    // connection, view-only or exit cue while Server removes it.
    !native.normal_exit_closing()
        && !native.close_quiet_on_selected()
        && ((native.phase() != DisplayPhase::Ready && !connecting_frame && !native.rests_on_page())
            || native
                .focus_panel_id()
                .and_then(|panel| native.terminal_end(panel))
                .is_some()
            || native.controller() == Some(DisplayController::ReadOnly))
}

/// The tone of a Settings › Machines outcome on the dialog's status line.
const fn machine_outcome_role(outcome: &crate::machine_settings::Outcome) -> Role {
    use crate::machine_settings::Outcome;
    match outcome {
        // This Session's terminals there may keep running, as when nothing released the machine.
        Outcome::Removed {
            ended: Some(false) | None,
            ..
        } => Role::StatusWarning,
        Outcome::Removed { .. } | Outcome::PasswordForgotten => Role::StatusSuccess,
        Outcome::NoPasswordSaved => Role::StatusWarning,
        Outcome::NameRefused
        | Outcome::SaveFailed
        | Outcome::ForgetFailed
        | Outcome::ReclaimFailed(_)
        | Outcome::RemoveFailed(_) => Role::StatusError,
    }
}

/// The status sign naming the Machine whose command login notice waits for the keyboard.
fn login_deferred(view: &ClientView, locale: Locale) -> Option<String> {
    view.machines.waiting_deferred().map(|label| {
        locale.machine_waiting_deferred(&crate::terminal_text::sanitize_terminal_text(label))
    })
}

#[allow(clippy::too_many_arguments)]
fn render_status(
    frame: &mut Frame<'_>,
    area: Rect,
    view: &ClientView,
    capture_owner: Option<CaptureOwner>,
    locale: Locale,
    facts: status_line::StatusFacts<'_>,
    tier: ViewportTier,
    theme: &Theme,
    workbench_client: Option<&WorkbenchClientView<'_>>,
) -> status_line::StatusPaint {
    status_line::render(
        frame,
        area,
        view,
        capture_owner,
        locale,
        facts,
        tier,
        theme,
        workbench_client,
    )
}

fn render_sidebar(
    frame: &mut Frame<'_>,
    sidebar: SidebarArea,
    text: ShellText,
    backend_status: SessionStatus<'_>,
    theme: &Theme,
) {
    if sidebar.covers() {
        frame.render_widget(Clear, sidebar.area);
    }

    // Inner width: right border plus the block's 2/1 horizontal padding.
    // Labels truncate on grapheme boundaries with an ellipsis marker so a
    // long status never clips mid-word or silently hides that it was cut.
    let inner_width = usize::from(sidebar.area.width.saturating_sub(4));
    let fit = |label: String| truncate_display(&label, inner_width, theme.glyphs.ellipsis);
    let items = [
        Line::styled(
            fit(text.session_section.to_owned()),
            theme
                .style(Role::TextSecondary)
                .add_modifier(Modifier::BOLD),
        ),
        backend_status.line(inner_width, theme),
        Line::default(),
        Line::styled(
            fit(text.business_section.to_owned()),
            theme
                .style(Role::TextSecondary)
                .add_modifier(Modifier::BOLD),
        ),
        Line::styled(
            fit(format!("  {}", text.projects)),
            theme.style(Role::TextSecondary),
        ),
        Line::styled(
            fit(format!("  {}", text.workspaces)),
            theme.style(Role::TextSecondary),
        ),
        Line::styled(
            fit(format!("  {}", text.agents)),
            theme.style(Role::TextSecondary),
        ),
        Line::default(),
        Line::styled(
            fit(text.sidebar_hint.to_owned()),
            theme.style(Role::HintLabel),
        ),
    ];
    let block = Block::new()
        // The mobile list fills the window, so it has no divider beside other content.
        .borders(if sidebar.layer == SidebarLayer::Screen {
            Borders::NONE
        } else {
            Borders::RIGHT
        })
        .border_style(theme.style(Role::FrameDivider))
        .padding(Padding::new(2, 1, 1, 0))
        .style(theme.style(Role::SurfaceChrome));
    let inner = block.inner(sidebar.area);
    frame.render_widget(block, sidebar.area);
    let title_width = sidebar
        .area
        .width
        .saturating_sub(u16::from(sidebar.layer != SidebarLayer::Screen));
    if !sidebar.area.is_empty() && title_width > 0 {
        let title = truncate_display(
            &format!(" {} ", sanitize_terminal_text(text.app_title)),
            usize::from(title_width),
            theme.glyphs.ellipsis,
        );
        frame.buffer_mut().set_line(
            sidebar.area.x,
            sidebar.area.y,
            &Line::styled(
                title,
                theme.style(Role::TextPrimary).add_modifier(Modifier::BOLD),
            ),
            title_width,
        );
    }
    // Keep the heading row clear above Block's top padding before painting item rows.
    let content = Rect::new(
        inner.x,
        inner.y.saturating_add(1),
        inner.width,
        inner.height.saturating_sub(1),
    );
    for (offset, line) in (0..content.height).zip(&items) {
        frame.buffer_mut().set_line(
            content.x,
            content.y.saturating_add(offset),
            line,
            content.width,
        );
    }
}

/// Style only the already-drawn shared and outer boundaries around one leaf.
/// The canonical content rectangle and its pointer/wire geometry stay intact.
fn emphasize_pane_boundary(frame: &mut Frame<'_>, leaf: Rect, panel: Rect, theme: &Theme) {
    let outline = Rect::new(
        leaf.x.saturating_sub(1),
        leaf.y.saturating_sub(1),
        leaf.width.saturating_add(2),
        leaf.height.saturating_add(2),
    )
    .intersection(panel);
    if outline.is_empty() {
        return;
    }
    let style = theme.style(Role::FrameFocused).add_modifier(Modifier::BOLD);
    for edge in [
        Rect::new(outline.x, outline.y, outline.width, 1),
        Rect::new(outline.x, outline.bottom() - 1, outline.width, 1),
        Rect::new(outline.x, outline.y, 1, outline.height),
        Rect::new(outline.right() - 1, outline.y, 1, outline.height),
    ] {
        frame.buffer_mut().set_style(edge, style);
    }
}

/// Every overlay shares one opaque theme surface and one neutral single-line frame.
///
/// An overlay already owns input exclusively and occludes what it covers; its heading, caret, or
/// provisional marker identifies that ownership, so the border never repeats a focus accent.
/// The sidebar row that owns an open row menu, and whether the keyboard opened it.
fn sidebar_menu_hold(
    view: &ClientView,
    native: &crate::workbench_client::WorkbenchClientView<'_>,
) -> Option<(crate::machine_picker::SidebarTarget, bool)> {
    use crate::{action_menu::MenuTarget, machine_picker::SidebarTarget};
    let (target, anchor) = native.action_menu_root()?;
    let anchor = anchor?;
    let session_id = native.action_menu_source()?.session;
    let machine = view.machines.current.clone();
    // A Change machine list a row's mark opened holds that row as the row's own menu does.
    let target = match target {
        MenuTarget::Machines(level) => level.as_ref(),
        target => target,
    };
    let target = match target {
        MenuTarget::Project(project_id) => SidebarTarget::Project {
            machine,
            session_id,
            project_id: project_id.clone(),
        },
        MenuTarget::Workspace(location) => SidebarTarget::Context {
            machine,
            target: crate::workbench_projection::ClientContextTarget {
                session_id,
                location: location.clone(),
            },
        },
        MenuTarget::Agent { target, .. } => SidebarTarget::Agent {
            machine,
            target: target.clone(),
        },
        _ => return None,
    };
    Some((
        target,
        matches!(anchor, crate::action_menu::MenuAnchor::Row { .. }),
    ))
}

/// A surviving wide lead outside a floating box would make the terminal diff skip its border.
/// Removes only the glyph remnants that cross the box edge, retaining their style.
fn clear_crossing_wide_cells(frame: &mut Frame<'_>, area: Rect) {
    clear_crossing_wide_buffer_cells(frame.buffer_mut(), area);
}

fn clear_crossing_wide_buffer_cells(buffer: &mut ratatui::buffer::Buffer, area: Rect) {
    use ratatui::buffer::CellWidth;

    for y in area.y..area.bottom() {
        let mut x = buffer.area.x;
        while x < area.right() {
            let cell = &buffer[(x, y)];
            let width = cell.cell_width().max(1);
            let next = x.saturating_add(width).min(buffer.area.right());
            if (x < area.x && next > area.x) || next > area.right() {
                let style = cell.style();
                for column in x..next {
                    if column < area.x || column >= area.right() {
                        let cell = &mut buffer[(column, y)];
                        cell.reset();
                        cell.set_style(style);
                    }
                }
            }
            x = next;
        }
    }
}

/// The mark of each folder row of `actions` whose folder is on another machine than this computer,
/// by action index: a Project's folders are one row per machine, and the mark tells rows that share
/// a folder's name apart.
fn folder_marks(
    actions: &[crate::client_actions::MenuAction],
    view: &ClientView,
) -> Vec<Option<machine_marks::Mark>> {
    actions
        .iter()
        .map(|action| match action {
            crate::client_actions::MenuAction::WorkspaceInFolder(folder) => {
                folder.machine.as_ref().map(|machine| {
                    machine_marks::Mark::of(
                        view,
                        &orchbee_workbench_protocol::WorkbenchPlacement::Machine(machine.clone()),
                    )
                })
            }
            _ => None,
        })
        .collect()
}

/// Join the state cue to the exact bound member that the active Session projects.
fn panel_terminal_cues(
    source: &crate::action_menu::MenuTarget,
    native: &WorkbenchClientView<'_>,
    view: &ClientView,
) -> Vec<crate::action_menu::TerminalCue> {
    let crate::action_menu::MenuTarget::PanelTerminals(drawn) = source else {
        return Vec::new();
    };
    let Some(tab) = native
        .active_position()
        .and_then(|position| position.checked_sub(1))
        .and_then(|index| native.tab(index))
    else {
        return Vec::new();
    };
    let Some(panel) = (0..tab.panel_count())
        .filter_map(|index| tab.panel(index))
        .find(|panel| panel.panel_id() == drawn.panel())
    else {
        return Vec::new();
    };
    let placements = native.placements();
    panel
        .presentations()
        .map(|member| {
            let agent = view.machines.current_agent_rows().iter().find(|agent| {
                Some(&agent.target.context.session_id) == native.navigation_session()
                    && agent.target.tab == *tab.tab_id()
                    && agent.target.panel == *panel.panel_id()
                    && agent.target.member == *member.presentation_id()
                    && member.binding().is_some_and(|binding| {
                        binding.worker_id() == &agent.target.terminal.worker_id
                            && binding.terminal_id() == &agent.target.terminal.terminal_id
                    })
            });
            crate::action_menu::TerminalCue {
                mark: placements
                    .as_ref()
                    .and_then(|placements| placements.terminal_mark(member.presentation_id()))
                    .map(|machine| machine_marks::Mark::of(view, machine)),
                presentation: member.presentation_id().clone(),
                state: panel_reports::agent_state(native.presentation_report(panel, member))
                    .or_else(|| agent.map(crate::machine_agents::Row::display_state)),
            }
        })
        .collect()
}

#[cfg(test)]
mod tests;

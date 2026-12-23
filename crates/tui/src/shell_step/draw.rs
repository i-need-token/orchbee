//! Draws one frame of the shell on the host's backend and settles it with the surface: the held frame
//! or Panel, the gesture previews, notifications, the machine and Session views, the images the
//! host's graphics surface places, and the receipts of what reached the terminal.

use super::{
    Chrome, FrameHost, FrameTiming, LoopFailure, ResizableBackend, client_capture_claims, divider,
};
use crate::{
    client_view::ClientView,
    graphics_surface_port::FrameGraphics,
    localization::Locale,
    terminal_input::{InputDispatcher, ModeRequest},
    tui_hit_map::HitMapBuilder,
    workbench_client::{NavigationHold, ShellSurface},
};
use ratatui::{Terminal, backend::Backend, layout::Rect};
use std::io;

fn frame_appearance(
    view: &ClientView,
    chrome: Chrome<'_>,
    workbench_client: Option<crate::workbench_client::WorkbenchClientView<'_>>,
) -> (crate::tui_theme::Theme, Locale) {
    let preview = match workbench_client.as_ref() {
        Some(native)
            if crate::tui_composition::project_capture(
                client_capture_claims(view),
                native.capture_claims(),
            ) == Some(crate::tui_composition::CaptureOwner::Native(
                crate::tui_composition::WorkbenchCaptureOwner::Settings,
            )) =>
        {
            native.settings_appearance_preview()
        }
        _ => None,
    };
    let (theme, locale) = match preview {
        Some(values) => (
            view.preview_theme(values),
            view.presentation_locale(chrome.locale, Some(values.locale)),
        ),
        None => (
            view.configured_theme().unwrap_or(*chrome.theme),
            view.effective_locale(chrome.locale),
        ),
    };
    // The view's own theme labels keys as the chrome's does, for the keyboard the host reads.
    let key_labels = chrome.theme.glyphs.key_labels().style;
    (
        theme
            .with_no_color(view.no_color())
            .with_key_label_style(key_labels),
        locale,
    )
}

/// Makes the next draw write every cell in place. The previous frame becomes one no real frame
/// matches, so the diff covers every cell without the blank a clear would show first.
fn invalidate_painted_frame<B: Backend>(terminal: &mut Terminal<B>) {
    for cell in &mut terminal.current_buffer_mut().content {
        // A one-column private-use symbol: no frame draws it, and a control byte would break widths.
        cell.set_symbol("\u{10fffd}");
    }
    terminal.swap_buffers();
}

/// Settles the host's graphics replies on the backend's surface; true when a frame is due.
pub(super) fn update_graphics_surface<B: Backend + ResizableBackend>(
    terminal: &Terminal<B>,
    dispatcher: &mut InputDispatcher,
    now: orchbee_client_exchange::time::Instant,
) -> bool {
    let (replies, overflow) = dispatcher.take_graphics_replies();
    terminal
        .backend()
        .graphics_surface()
        .is_some_and(|graphics| {
            graphics.update(dispatcher.graphics_facts(), now, replies, overflow)
        })
}

/// Draws one frame and settles it with the surface; true when the pointer projection asks for
/// another frame.
///
/// # Errors
/// Returns the backend's failure to draw, or the mode writer's failure.
pub fn draw_measured_surface<B: Backend + ResizableBackend>(
    terminal: &mut Terminal<B>,
    view: &mut ClientView,
    chrome: Chrome<'_>,
    surface: &mut (impl ShellSurface + ?Sized),
    dispatcher: &mut InputDispatcher,
    mode: &mut impl FnMut(ModeRequest) -> io::Result<()>,
    frames: &impl FrameHost,
) -> Result<bool, LoopFailure<B::Error>> {
    let mut frame_measurement = frames.time_frame();
    // One reversible projection reaches every painter, including background panes and native
    // chrome. Runtime effects still consume only the separately confirmed preferences.
    let (theme, locale) = frame_appearance(view, chrome, surface.view());
    let chrome = Chrome {
        theme: &theme,
        locale,
    };
    surface.observe_client_viewport(view, terminal.get_frame().area());
    let capture_owner = {
        let native_claims = match surface.view() {
            Some(native) => native.capture_claims(),
            _ => crate::tui_composition::CaptureClaims::default(),
        };
        crate::tui_composition::project_capture(client_capture_claims(view), native_claims)
    };
    let allow_defer = capture_owner.is_none() && view.permits_navigation_hold();
    let hold = surface.prepare_draw(
        terminal.get_frame().area(),
        view.sidebar_surface(),
        allow_defer,
    );
    if hold == NavigationHold::Frame {
        // Pixels remain from the last successful frame: retain a `panel_held` Chrome/Strip map
        // across repeated wait ticks so Strip clicks keep working, while invalidating full-frame
        // holds whose targets cannot authorize actions against the newly selected terminal.
        dispatcher.invalidate_hit_map_preserving_panel_held(surface);
        return Ok(false);
    }
    dispatcher.show_sidebar_reorder(view);
    let mut notification_painted = false;
    let mut receipt = crate::workbench_client::DrawReceipt::default();
    let mut hits = HitMapBuilder::with_pointer(dispatcher.pointer_projection());
    let preview = if capture_owner.is_none() {
        dispatcher
            .divider_preview()
            .map(divider::Preview::Divider)
            .or_else(|| {
                dispatcher
                    .sidebar_width_preview()
                    .map(divider::Preview::Sidebar)
            })
    } else {
        None
    };
    let graphics = terminal.backend().graphics_surface();
    let resize = divider::project(
        view,
        surface,
        terminal.get_frame().area(),
        &dispatcher.resize_projection(),
        dispatcher.resize_presentation_allowed(),
    );
    let mut preview_painted = false;
    let tab_drag = capture_owner
        .is_none()
        .then(|| dispatcher.tab_drag_preview())
        .flatten();
    let content_drag = capture_owner
        .is_none()
        .then(|| dispatcher.content_drag_preview())
        .flatten();
    let sidebar_reorder = capture_owner
        .is_none()
        .then(|| dispatcher.sidebar_reorder_preview())
        .flatten();
    let box_drag = capture_owner
        .is_none()
        .then(|| dispatcher.floating_box_preview())
        .flatten();
    let separator_drag = capture_owner
        .is_none()
        .then(|| dispatcher.area_separator_preview())
        .flatten();
    let panel_held = hold == NavigationHold::Panel;
    if panel_held
        && (resize != crate::tui_layout::ResizeProjection::Canonical
            || preview.is_some()
            || tab_drag.is_some()
            || content_drag.is_some()
            || sidebar_reorder.is_some())
    {
        // A gesture preview reshapes or covers the Panel it would keep; hold the whole frame.
        dispatcher.invalidate_hit_map(surface);
        return Ok(false);
    }
    // The held Panel keeps its pixels, images included, until the next terminal's first frame.
    let graphics = graphics.filter(|_| !panel_held);
    if let Some(measurement) = &mut frame_measurement {
        measurement.buffer_started();
    }
    if dispatcher.full_repaint_pending() {
        // The clear joins the synchronized update the repaint draws into, so a host that honours
        // synchronized updates never shows the blank between the two.
        let cleared = terminal
            .backend_mut()
            .begin_frame()
            .and_then(|()| terminal.clear());
        if let Err(error) = cleared {
            dispatcher.invalidate_hit_map(surface);
            return Err(LoopFailure::Terminal(error));
        }
    } else if dispatcher.rewrite_pending() {
        invalidate_painted_frame(terminal);
    }
    let drawn = terminal.draw(|frame| {
        {
            (receipt, preview_painted) = divider::render(
                frame,
                view,
                chrome,
                surface,
                graphics.as_ref(),
                divider::Presentation {
                    projection: &resize,
                    preview,
                },
                &mut hits,
            );
        }

        let notifications_presentable =
            crate::tui_layout::project_shell_areas(frame.area(), view.sidebar_surface()).tier
                != crate::tui_layout::ViewportTier::TooSmall;
        if notifications_presentable
            && crate::workbench_client::notification_available(view, surface.view())
        {
            notification_painted = crate::notifications::paint::render(
                frame,
                &view.notifications,
                chrome.theme,
                &mut hits,
            )
            .is_some();
        }
        render_machine_surface(
            frame,
            view,
            chrome,
            capture_owner,
            preview_painted,
            &mut hits,
        );
        crate::tui_render::render_sessions(frame, view, chrome.locale, chrome.theme, &mut hits);
        if let Some(preview) = sidebar_reorder
            .as_ref()
            .and_then(|preview| hits.resolve_sidebar_reorder_preview(preview))
        {
            crate::tui_render::render_sidebar_reorder_preview(
                frame,
                &preview,
                chrome.locale,
                chrome.theme,
            );
        }
        if let Some(preview) = &tab_drag {
            crate::tui_render::render_tab_drag_preview(frame, preview, chrome.locale, chrome.theme);
        }
        if let Some(preview) = &content_drag {
            crate::tui_render::render_content_drag_preview(
                frame,
                preview,
                chrome.locale,
                chrome.theme,
            );
        }
        if let Some(drag) = box_drag {
            crate::tui_render::render_floating_box_preview(frame, drag, chrome.theme);
        }
        if let Some(drag) = separator_drag {
            crate::tui_render::render_area_separator_preview(frame, drag, chrome.theme);
        }
        if let Some(graphics) = &graphics {
            graphics.finish_frame(
                receipt.graphics_draws(),
                preview_painted
                    || matches!(
                        capture_owner,
                        Some(
                            crate::tui_composition::CaptureOwner::Machine
                                | crate::tui_composition::CaptureOwner::Sessions
                        )
                    )
                    || notification_painted
                    || sidebar_reorder.is_some()
                    || content_drag.is_some(),
            );
        }
        if panel_held {
            let panel =
                crate::tui_layout::project_shell_areas(frame.area(), view.sidebar_surface()).panel;
            hold_panel(frame.buffer_mut(), panel);
        }
        if let Some(measurement) = &mut frame_measurement {
            measurement.buffer_prepared();
        }
    });
    if let Some(measurement) = frame_measurement {
        measurement.finish(drawn.is_ok());
    }
    if let Err(error) = drawn {
        // A partial frame may already have reached the host. Its candidate
        // cannot authorize interaction; this loop exits before another input.
        dispatcher.invalidate_hit_map(surface);
        return Err(LoopFailure::Terminal(error));
    }
    if let Some(caret) = receipt.hidden_caret()
        && let Err(error) = terminal.backend_mut().anchor_hidden_caret(caret)
    {
        dispatcher.invalidate_hit_map(surface);
        return Err(LoopFailure::Terminal(error));
    }
    // The frame that repainted every cell is painted, so later frames repaint only what changed.
    dispatcher.clear_full_repaint();
    dispatcher.synchronize_host_background(&theme, &mut |request| {
        mode(request).map_err(LoopFailure::Input)
    })?;
    view.one_time_hints
        .drawn(receipt.hint_room() && !panel_held);
    if panel_held {
        // Keep Panel targets held while the previous pane stays visible; freshly drawn
        // Strip and Chrome targets around it stay clickable without minting a panel draw receipt.
        dispatcher.publish_hit_map(hits.finish_panel_held());
        return Ok(false);
    }
    if notification_painted {
        // Settle sound only after the card and its matching hit shield were
        // included in the successfully flushed frame.
        frames.notification_sound(view.notifications.take_sound_after_draw());
    }
    dispatcher.publish_hit_map(hits.finish());
    let pointer_projection_redraw = dispatcher.take_pointer_projection_redraw();
    if matches!(
        capture_owner,
        Some(
            crate::tui_composition::CaptureOwner::Machine
                | crate::tui_composition::CaptureOwner::Sessions
        )
    ) {
        // Covered native content cannot acknowledge successful visible presentation.
        surface.graphics_covered();
        surface.after_close_draw(crate::workbench_client::DrawReceipt::default());
        return Ok(pointer_projection_redraw);
    }
    if notification_painted {
        receipt = receipt.with_attention(None);
        {
            receipt = receipt.with_graphics(Vec::new()).with_position(None);
        }
    }
    surface.after_close_draw(receipt);
    surface.after_draw();
    surface
        .deliver_terminal_effect(&mut |request| mode(request))
        .map_err(LoopFailure::Input)?;
    Ok(pointer_projection_redraw)
}

/// Leaves every Panel cell as the terminal already shows it, so the flush redraws only the chrome
/// around it. The next full frame differs in each of these cells and repaints the whole Panel.
fn hold_panel(buffer: &mut ratatui::buffer::Buffer, panel: Rect) {
    for position in panel.intersection(buffer.area).positions() {
        buffer[position].set_diff_option(ratatui::buffer::CellDiffOption::Skip);
    }
}

fn render_machine_surface(
    frame: &mut ratatui::Frame<'_>,
    view: &mut ClientView,
    chrome: Chrome<'_>,
    capture_owner: Option<crate::tui_composition::CaptureOwner>,
    preview_painted: bool,
    hits: &mut HitMapBuilder,
) {
    // The preview's persistent status owns this tail until the gesture ends.
    if preview_painted || capture_owner == Some(crate::tui_composition::CaptureOwner::Copy) {
    } else {
        view.machines
            .render(frame, chrome.locale, chrome.theme, hits);
    }
}

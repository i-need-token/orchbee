//! Keeps the shell on the host's window: a changed window resizes the backend, the terminal and the
//! view, and each observation gives the surface the panes, popup area and resize the frame draws.

use super::{LoopFailure, ResizableBackend, ViewportSource, divider, to_area};
use crate::{
    client_view::ClientView, host_graphics::WindowDimensions, terminal_input::TerminalObservation,
    tui_layout::terminal_geometry, workbench_client::ShellSurface,
};
use ratatui::{Terminal, backend::Backend, layout::Rect};
use std::io;

fn synchronize_sidebar_visibility(view: &mut ClientView, dimensions: WindowDimensions) -> bool {
    let owned = view.machines.sidebar_navigation_active();
    let areas = crate::tui_layout::project_shell_areas(to_area(dimensions), view.sidebar_surface());
    let visible = areas.sidebar.is_some();
    view.machines.observe_agent_sidebar(visible);
    owned && !view.machines.sidebar_navigation_active()
}

/// The area a popup may cover over the active pane of a window of `dimensions`; empty when the
/// window is too small for the shell.
pub fn popup_surface_area(
    dimensions: WindowDimensions,
    view: &ClientView,
    panel_count: usize,
    zoomed: bool,
) -> Rect {
    let areas = crate::tui_layout::project_shell_areas(to_area(dimensions), view.sidebar_surface());
    if areas.tier == crate::tui_layout::ViewportTier::TooSmall {
        Rect::default()
    } else {
        crate::tui_layout::native_terminal_area(
            areas.panel,
            crate::tui_layout::PaneFrame::of(areas.tier.shows_panel_frame(), panel_count, zoomed),
        )
    }
}

/// Follows the host's window: a changed window resizes the backend, the terminal and the view,
/// and the surface observes the geometry the next frame draws; true when anything changed.
///
/// # Errors
/// Returns the window observation's or the backend's failure.
pub fn synchronize_viewport<B: Backend + ResizableBackend>(
    terminal: &mut Terminal<B>,
    viewport: &impl ViewportSource,
    view: &mut ClientView,
    terminal_input: &mut (impl ShellSurface + ?Sized),
    dimensions: &mut WindowDimensions,
    measurement: Option<crate::terminal_graphics::Measurement>,
    resize: (&crate::tui_layout::ResizeProjection, bool),
) -> Result<bool, LoopFailure<B::Error>> {
    let next = viewport
        .window_dimensions()
        .map_err(LoopFailure::Viewport)?
        .map(|next| measurement.map_or(next, |measurement| measurement.apply(next)))
        .unwrap_or(*dimensions);
    let changed = next != *dimensions;
    if changed {
        {
            view.machines.cancel_sidebar_scroll();
            // A login question or notice is off screen until a frame of this size shows it whole.
            view.machines.login_undrawn();
            view.machines.waiting_undrawn();
            view.machines.move_undrawn();
            view.machines.left_terminals_undrawn();
        }
        terminal_input.observe_terminal(TerminalObservation::DisplayInvalidated);
        terminal.backend_mut().set_window_dimensions(next);
        terminal
            .resize(to_area(next))
            .map_err(LoopFailure::Terminal)?;
        view.resize(next.columns);
        *dimensions = next;
    }
    let changed = synchronize_sidebar_visibility(view, *dimensions) || changed;
    let resize = if changed {
        // Pixel-only host changes also retire a released presentation lease, even when
        // the cell rectangle still matches. An owned projection never enters this branch.
        (&crate::tui_layout::ResizeProjection::Canonical, false)
    } else {
        resize
    };
    observe_surface_geometry(dimensions, view, terminal_input, resize)
        .map_err(LoopFailure::Viewport)?;
    Ok(changed)
}

/// Apply the same admitted local projection used by paint, without changing host ownership.
///
/// # Errors
/// Returns the failure to project the panes of `dimensions`.
pub fn observe_surface_geometry(
    dimensions: &WindowDimensions,
    view: &ClientView,
    terminal_input: &mut (impl ShellSurface + ?Sized),
    resize: (&crate::tui_layout::ResizeProjection, bool),
) -> io::Result<()> {
    let resize = divider::project(
        view,
        terminal_input,
        to_area(*dimensions),
        resize.0,
        resize.1,
    );

    // The Area of Tabs the layout keeps follows the focus first, so this frame's panes and the
    // Areas beside them take their places from it.
    let areas = terminal_input.view().map(|native| {
        crate::tui_layout::project_shell_areas(
            to_area(*dimensions),
            native.sidebar_surface(view.sidebar_surface()),
        )
    });
    if let Some(areas) = areas {
        terminal_input.observe_layout_focus(&areas);
    }
    let mut client_view = terminal_input.view();
    if let Some(native) = client_view.as_mut() {
        native.set_resize_projection(&resize);
    }
    match client_view {
        Some(native) => {
            let panes = native.pane_geometries(*dimensions, view)?;
            let companions = native.companion_geometries(*dimensions, view);
            // A popup opens over the Panel this window focuses, which is the one it admits.
            let focused = crate::tui_layout::focused_pane(
                to_area(*dimensions),
                view.sidebar_surface(),
                &native,
            );
            let presentable = crate::tui_layout::project_shell_areas(
                to_area(*dimensions),
                native.sidebar_surface(view.sidebar_surface()),
            )
            .tier
                != crate::tui_layout::ViewportTier::TooSmall;
            let (panel_count, zoomed) = (
                native
                    .active_position()
                    .and_then(|p| p.checked_sub(1))
                    .and_then(|i| native.tab(i))
                    .map_or(0, |tab| tab.panel_count()),
                native.zoom_active(),
            );
            // TooSmall withholds geometry; it is not evidence that the canonical panes left.
            if presentable {
                terminal_input.observe_panes(&panes);
                terminal_input.observe_companion_panes(&companions);
            }
            {
                let area = popup_surface_area(*dimensions, view, panel_count, zoomed);
                let over = focused.map_or(area, |(_, pane)| pane);
                let pixels = (
                    dimensions
                        .pixel_width
                        .checked_div(dimensions.columns)
                        .unwrap_or(0),
                    dimensions
                        .pixel_height
                        .checked_div(dimensions.rows)
                        .unwrap_or(0),
                );
                let pixels = if pixels.0 == 0 || pixels.1 == 0 {
                    (0, 0)
                } else {
                    pixels
                };
                terminal_input.popup_surface(
                    crate::independent_popup::PopupSurface { area, over },
                    pixels,
                );
            }
        }
        _ => {
            let geometry = terminal_geometry(*dimensions, view)?;
            if let Some(geometry) = geometry {
                terminal_input.observe_terminal(TerminalObservation::Geometry(geometry));
            }
        }
    }
    Ok(())
}

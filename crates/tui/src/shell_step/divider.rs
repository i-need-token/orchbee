//! One admitted local resize projection feeds both frame composition and viewport observations.
use super::Chrome;
use crate::{
    client_view::ClientView,
    graphics_surface_port::FrameGraphics,
    tui_hit_map::HitMapBuilder,
    tui_layout::{DividerDrag, DrawnSidebarWidth, ResizeProjection, SidebarWidthDrag},
    workbench_client::{DrawReceipt, ShellSurface},
};
use ratatui::{Frame, widgets::Clear};

/// The gesture preview a frame paints over its resize projection.
#[derive(Clone, Copy)]
pub enum Preview<'a> {
    /// A Panel divider being dragged.
    Divider(&'a DividerDrag),
    /// The sidebar's edge being dragged.
    Sidebar(&'a SidebarWidthDrag),
}

/// What a frame shows of a resize: the projection and the gesture preview over it.
pub struct Presentation<'a> {
    /// The resize the frame draws.
    pub projection: &'a ResizeProjection,
    /// The gesture preview painted over it, if any.
    pub preview: Option<Preview<'a>>,
}

pub(super) fn project(
    view: &ClientView,
    surface: &mut (impl ShellSurface + ?Sized),
    viewport: ratatui::layout::Rect,
    proposed: &ResizeProjection,
    transport_allowed: bool,
) -> ResizeProjection {
    let native_claims = match surface.view() {
        Some(native) => native.capture_claims(),
        _ => crate::tui_composition::CaptureClaims::default(),
    };
    let allowed = transport_allowed
        && !view.prefix_active()
        && crate::tui_composition::project_capture(
            super::client_capture_claims(view),
            native_claims,
        )
        .is_none();
    if !allowed {
        let _retired = surface.pending_resize_projection(viewport, view.sidebar_surface(), false);
        return ResizeProjection::Canonical;
    }
    match proposed {
        ResizeProjection::Divider { source, .. }
            if view.overlay().is_none()
                && source.viewport == viewport
                && surface
                    .divider_projection_current(source, (viewport, view.sidebar_surface())) =>
        {
            proposed.clone()
        }
        ResizeProjection::Sidebar { source, .. }
            if view.machines.available
                && matches!(
                    view.overlay(),
                    None | Some(crate::client_view::Overlay::BusinessSidebar)
                )
                && DrawnSidebarWidth::new(viewport, view.sidebar_surface()) == Some(*source) =>
        {
            proposed.clone()
        }
        // The drag moves one drawer the frame paints; paint confirms its edge or drops it.
        ResizeProjection::ChildDrawer { source, .. }
            if view.overlay().is_none() && source.viewport == viewport =>
        {
            proposed.clone()
        }
        // The drag moves or sizes the box the frame paints; paint confirms it or drops it.
        ResizeProjection::FloatingBox { source, .. }
            if view.overlay().is_none() && source.viewport == viewport =>
        {
            proposed.clone()
        }
        ResizeProjection::Canonical => surface.pending_resize_projection(
            viewport,
            view.sidebar_surface(),
            view.overlay().is_none(),
        ),
        _ => ResizeProjection::Canonical,
    }
}

/// A lost source gets one clean canonical projection in this same frame, never a second flush.
pub fn render(
    frame: &mut Frame<'_>,
    view: &ClientView,
    chrome: Chrome<'_>,
    surface: &(impl ShellSurface + ?Sized),
    graphics: Option<&impl FrameGraphics>,
    presentation: Presentation<'_>,
    hits: &mut HitMapBuilder,
) -> (DrawReceipt, bool) {
    let mut candidate = presentation.projection;
    loop {
        if let Some(graphics) = graphics {
            graphics.begin_frame(
                *candidate != ResizeProjection::Canonical
                    || view.machines.captures()
                    || (!view.notifications.empty()
                        && crate::workbench_client::notification_available(view, surface.view())),
            );
        }
        let mut session = surface.view();
        if let (Some(native), Some(graphics)) = (session.as_mut(), graphics) {
            native.set_graphics_surface(graphics);
        }
        let receipt = crate::tui_render::render_terminal_shell_with_resize(
            frame,
            view,
            chrome.locale,
            session,
            chrome.theme,
            hits,
            candidate,
        );
        if *candidate == ResizeProjection::Canonical {
            return (receipt, false);
        }
        let exposed = candidate
            .divider()
            .is_some_and(|target| hits.exposes_divider(&target))
            || candidate
                .sidebar_target()
                .is_some_and(|target| hits.exposes_sidebar_width(&target))
            || candidate
                .child_drawer_target()
                .is_some_and(|target| hits.exposes_child_drawer_edge(&target));
        let painted = exposed
            && match presentation.preview {
                Some(Preview::Divider(drag)) => crate::tui_render::render_divider_preview(
                    frame,
                    view,
                    chrome.locale,
                    drag,
                    chrome.theme,
                    hits,
                ),
                Some(Preview::Sidebar(drag)) => {
                    crate::tui_render::render_width_preview(frame, view, drag, chrome.theme, hits)
                }
                None => true,
            };
        if painted {
            return (receipt.with_graphics(Vec::new()).with_position(None), true);
        }
        // Covering during the rejected candidate pass suppressed image planning. Reset both
        // plans and cells before repainting with no preview; the new map then cancels the gesture.
        hits.reset_candidate();
        frame.render_widget(Clear, frame.area());
        candidate = &ResizeProjection::Canonical;
    }
}

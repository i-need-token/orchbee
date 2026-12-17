//! The surface the shell's frame step drives: what a frame shows of the Workbench, and what the
//! surface learns of each tick and frame. The native composition implements it; the native shell's
//! own surface trait adds what only that shell asks.

use super::NavigationHold;
use super::input::{ModeRequest, TerminalInputPort, UnavailableTerminalInputPort};
use crate::client_view::ClientView;
use crate::localization::Locale;
use ratatui::layout::Rect;
use std::io;
use std::time::Duration;

/// What the shell's frame step asks of the surface it shows. A surface that shows no Workbench
/// keeps every default: it never needs a tick, holds no frame and reports nothing.
pub trait ShellSurface: TerminalInputPort {
    /// How soon the surface needs another tick without input; `None` leaves the shell's interval.
    fn next_poll_delay(&self) -> Option<Duration> {
        None
    }
    /// The viewport the next frame fills, with the Client view around it.
    fn observe_client_viewport(&mut self, _view: &ClientView, _viewport: Rect) {}
    /// The cells a popup may cover with the Panel it opens over, and its cell size in pixels; zero
    /// when the host reports none.
    fn popup_surface(
        &mut self,
        _surface: crate::independent_popup::PopupSurface,
        _pixels: (u16, u16),
    ) {
    }
    /// Advances the Client's control work against the shell's view; true when the frame changed.
    fn client_control_tick(
        &mut self,
        _view: &mut ClientView,
        _viewport: Rect,
        _locale: Locale,
    ) -> bool {
        false
    }
    /// Settles the surface's pending work; true when the next frame differs.
    fn tick(&mut self) -> bool {
        false
    }
    /// `tick` while the shell's own captures hold the input `claims` names.
    fn tick_with_client_capture(
        &mut self,
        _claims: crate::tui_composition::ClientCaptureClaims,
    ) -> bool {
        self.tick()
    }
    /// A frame that showed the surface reached the terminal.
    fn after_draw(&mut self) {}
    /// Prepares the next frame of `viewport`; the hold names what stays of the last frame.
    fn prepare_draw(
        &mut self,
        _viewport: Rect,
        _sidebar: crate::client_view::SidebarSurface,
        _allow_defer: bool,
    ) -> NavigationHold {
        NavigationHold::None
    }
    /// Writes the surface's admitted terminal effects through `emit` after a frame reached the
    /// terminal.
    fn deliver_terminal_effect(
        &mut self,
        _emit: &mut dyn FnMut(ModeRequest) -> io::Result<()>,
    ) -> io::Result<()> {
        Ok(())
    }
    /// What the frame that reached the terminal showed of the surface's modals and Panels.
    fn after_close_draw(&mut self, _receipt: crate::workbench_client::DrawReceipt) {}
    /// An overlay covered the surface's images in the frame that reached the terminal.
    fn graphics_covered(&mut self) {}
    /// Every visible pane's `(panel_id, panel_index, geometry)` the next frame draws.
    fn observe_panes(
        &mut self,
        _panes: &[(
            orchbee_workbench_protocol::WorkbenchPanelId,
            usize,
            orchbee_client_server_protocol::Geometry,
        )],
    ) {
    }
    /// Each visible Area of Tabs the next frame draws without the focus, with every leaf of the
    /// Tab it shows there.
    fn observe_companion_panes(&mut self, _areas: &[crate::workbench_state::CompanionLeaves]) {}
    /// The shell areas the next frame lays the current Workspace's Areas of Tabs out in, for the
    /// layout to keep the Area the focus shows in its place.
    fn observe_layout_focus(&mut self, _areas: &crate::tui_layout::ShellAreas) {}
    /// The Workbench view a frame draws; `None` for a surface that shows none.
    fn view(&self) -> Option<crate::workbench_client::WorkbenchClientView<'_>> {
        None
    }
}

impl ShellSurface for UnavailableTerminalInputPort {}

//! The contract between the TUI shell's frame step and the backend it draws on: a fixed viewport the
//! host resizes, with the frames and the graphics surface it writes.

// module-layer: composition

use crate::graphics_surface_port::FrameGraphics;
use crate::host_graphics::WindowDimensions;
use ratatui::backend::Backend;

/// A backend whose viewport follows the host's window rather than ratatui's own size queries.
pub trait ResizableBackend: Backend {
    /// The surface that places Panel images on this backend's terminal.
    type Graphics: FrameGraphics;
    /// The graphics surface of the frames this backend writes; `None` without one.
    fn graphics_surface(&self) -> Option<Self::Graphics> {
        None
    }
    /// The window the terminal now has, before the frames that fill it.
    fn set_window_dimensions(&mut self, dimensions: WindowDimensions);
    /// The identity of the graphics probe this backend's host answers; `None` without one.
    fn graphics_probe_id(&self) -> Option<u32> {
        None
    }
    /// Opens the synchronized frame that the next draw writes into and its flush closes, so a clear
    /// issued before that draw joins the same update. A backend without synchronized frames has none.
    fn begin_frame(&mut self) -> Result<(), Self::Error> {
        Ok(())
    }
}

/// Ratatui's test backend: its buffer follows the window, and it has no graphics surface.
#[cfg(any(test, feature = "test-support"))]
impl ResizableBackend for ratatui::backend::TestBackend {
    type Graphics = crate::graphics_surface_port::NoGraphics;
    fn set_window_dimensions(&mut self, dimensions: WindowDimensions) {
        self.resize(dimensions.columns, dimensions.rows);
    }
}

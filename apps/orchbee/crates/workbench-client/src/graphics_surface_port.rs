//! The graphics surface port: the host's surface that places a Panel's images on the outer
//! terminal itself. An image it does not place, and every image of a frame without one, falls back
//! to cell drawing.

// module-layer: workflow

use crate::pane_canvas::Canvas;
use orchbee_workbench_protocol::{SessionId, WorkbenchRevision};
use ratatui::layout::Rect;

/// A canvas the surface placed in this frame.
pub struct Choice {
    /// The canvas revision on screen once the host confirmed every image of it.
    pub(crate) revision: Option<WorkbenchRevision>,
}

/// The surface one frame stages its images on.
pub trait GraphicsSurface {
    /// Places no image in this frame: an overlay covers the Panels.
    fn cover(&self);
    /// Stages `canvas` in `body` for this frame; `None` when the surface cannot place it.
    fn select(&self, session: &SessionId, canvas: &Canvas, body: Rect) -> Option<Choice>;
}

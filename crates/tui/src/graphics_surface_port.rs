//! The graphics surface port: the host's surface that places a Panel's images on the outer
//! terminal itself. An image it does not place, and every image of a frame without one, falls back
//! to cell drawing.

// module-layer: workflow

use crate::pane_canvas::{Canvas, Draw};
use crate::terminal_graphics::{Facts, Reply};
use orchbee_client_exchange::time::Instant;
use orchbee_workbench_protocol::{SessionId, WorkbenchRevision};
use ratatui::layout::Rect;

/// A canvas the surface placed in this frame.
pub struct Choice {
    /// The canvas revision on screen once the host confirmed every image of it.
    pub revision: Option<WorkbenchRevision>,
}

/// The surface one frame stages its images on.
pub trait GraphicsSurface {
    /// Places no image in this frame: an overlay covers the Panels.
    fn cover(&self);
    /// Stages `canvas` in `body` for this frame; `None` when the surface cannot place it.
    fn select(&self, session: &SessionId, canvas: &Canvas, body: Rect) -> Option<Choice>;
}

/// The frame side of a host's graphics surface: the shell settles the host's replies on it, opens
/// each frame on it and closes the frame with the images the Panels drew.
pub trait FrameGraphics: GraphicsSurface {
    /// Settles the host's graphics `facts` and `replies` at `now`; true when a frame is due.
    fn update(&self, facts: Facts, now: Instant, replies: Vec<Reply>, overflow: bool) -> bool;
    /// Opens a frame; a `covered` frame places no image.
    fn begin_frame(&self, covered: bool);
    /// Closes the frame with the images its Panels drew; a `covered` frame keeps none.
    fn finish_frame(&self, draws: &[Draw], covered: bool);
}

/// The graphics surface of a backend that has none: no value exists, so every image falls back to
/// cell drawing.
#[cfg(any(test, feature = "test-support"))]
pub enum NoGraphics {}

#[cfg(any(test, feature = "test-support"))]
impl GraphicsSurface for NoGraphics {
    fn cover(&self) {
        match *self {}
    }
    fn select(&self, _session: &SessionId, _canvas: &Canvas, _body: Rect) -> Option<Choice> {
        match *self {}
    }
}

#[cfg(any(test, feature = "test-support"))]
impl FrameGraphics for NoGraphics {
    fn update(&self, _facts: Facts, _now: Instant, _replies: Vec<Reply>, _overflow: bool) -> bool {
        match *self {}
    }
    fn begin_frame(&self, _covered: bool) {
        match *self {}
    }
    fn finish_frame(&self, _draws: &[Draw], _covered: bool) {
        match *self {}
    }
}

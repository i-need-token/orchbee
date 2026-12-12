//! The TUI shell that every host runs, one step per turn of the host's loop: it follows the host's
//! window, dispatches the input the host read, draws the Workbench and the shell's chrome on the
//! host's backend, and reports each drawn frame to the surface it shows. The host reads input, owns
//! its surfaces and writes every effect.

// module-layer: composition

mod divider;
mod draw;
mod phases;
mod viewport;

use crate::client_view::ClientView;
use crate::graphics_surface_port::FrameGraphics;
use crate::host_appearance::HostAppearance;
use crate::host_graphics::WindowDimensions;
use crate::localization::Locale;
use orchbee_client_exchange::time::Instant;
use orchbee_workbench_protocol::NotificationSound;
use ratatui::{backend::Backend, layout::Rect};
use std::io;

#[cfg(any(test, feature = "test-support"))]
pub use divider::{
    Presentation as DividerPresentation, Preview as DividerPreview, render as render_divider,
};
#[cfg(any(test, feature = "test-support"))]
pub use draw::draw_measured_surface;
pub use phases::{Advanced, Departure, ShellStep};
#[cfg(any(test, feature = "test-support"))]
pub use viewport::{observe_surface_geometry, popup_surface_area, synchronize_viewport};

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
    /// Leaves the host's hidden cursor on `caret`, the input caret a frame just drawn keeps hidden,
    /// so the host terminal's input method opens there. A frame that shows its own cursor keeps it,
    /// and a backend without a host cursor ignores the caret.
    fn anchor_hidden_caret(&mut self, caret: ratatui::layout::Position) -> Result<(), Self::Error> {
        let _ = caret;
        Ok(())
    }
}

/// Why a shell step failed: reading input or writing a mode request, the terminal backend, or
/// observing the host's window.
#[derive(Debug)]
pub enum LoopFailure<E> {
    /// Reading input or writing a mode request failed.
    Input(io::Error),
    /// The terminal backend failed.
    Terminal(E),
    /// Observing the host's window failed.
    Viewport(io::Error),
}

impl LoopFailure<io::Error> {
    /// The I/O error the failure carries.
    pub fn into_io_error(self) -> io::Error {
        match self {
            Self::Input(error) | Self::Terminal(error) | Self::Viewport(error) => error,
        }
    }
}

/// The host's window, as the shell reads it.
pub trait ViewportSource {
    /// The window's cells and pixels now; `None` while the host reports no usable size.
    fn window_dimensions(&self) -> io::Result<Option<WindowDimensions>>;
}

/// Presentation inputs that travel together through the event loop: the
/// localized copy and the resolved theme.
#[derive(Clone, Copy)]
pub struct Chrome<'a> {
    /// The locale a view without its own language shows.
    pub locale: Locale,
    /// The theme a view without its own theme shows.
    pub theme: &'a crate::tui_theme::Theme,
}

/// What the host does around each frame drawn on its terminal: it may time the frame, and it plays
/// the sound of a notification the frame painted.
pub trait FrameHost {
    /// The timing of one frame.
    type Timing: FrameTiming;
    /// Starts timing a frame; `None` when the host does not measure.
    fn time_frame(&self) -> Option<Self::Timing>;
    /// Plays a painted notification's sound once its frame reached the terminal.
    fn notification_sound(&self, sound: NotificationSound);
}

/// One frame's timing marks, in the order the frame passes them.
pub trait FrameTiming {
    /// The frame's buffer work starts.
    fn buffer_started(&mut self);
    /// The frame's buffer is ready to flush.
    fn buffer_prepared(&mut self);
    /// The frame ended; `succeeded` when it reached the terminal.
    fn finish(self, succeeded: bool);
}

/// The host's side of each step besides the terminal the shell draws on and the writer of its
/// terminal modes: its window and frames, its clock, its request to stop, the timing of each input
/// dispatch, and what it knows of its terminal before the terminal answers.
pub trait StepHost: ViewportSource + FrameHost {
    /// The timing of one input dispatch.
    type Dispatch: DispatchTiming;
    /// The host's monotonic clock now. Each phase reads it at the same points, so a host that
    /// scripts its clock sees each instant land on the same work.
    fn now(&self) -> Instant;
    /// Whether the host asked the shell to stop; each phase asks at the same points.
    fn stop_requested(&self) -> bool;
    /// Starts timing the dispatch of the input the host read last; `None` when it does not measure.
    fn time_dispatch(&self) -> Option<Self::Dispatch>;
    /// Whether the shell withholds its capability probes from the host's terminal: one that prints
    /// the queries it cannot parse, or one that answers none. Each capability then keeps the value an
    /// unanswered probe settles to.
    fn withholds_queries(&self) -> bool;
    /// The appearance the host's system shows, which the shell takes when the terminal does not
    /// report its own in time.
    fn system_appearance() -> HostAppearance;
    /// A random password for this run's clipboard reads, which no other program learns; `None`
    /// asks the host's terminal nothing about its clipboard, so every paste stays a bracketed
    /// paste.
    fn clipboard_secret(&self) -> Option<[u8; 16]> {
        None
    }
    /// Whether the host's terminal, and the clipboard a paste comes from, belong to another
    /// computer, as in a remote login.
    fn remote_login(&self) -> bool {
        false
    }
}

/// One input dispatch's timing.
pub trait DispatchTiming {
    /// The dispatch ended; `succeeded` when it did not fail.
    fn finish(self, succeeded: bool);
}

/// The terminal area a window of `dimensions` shows.
pub const fn to_area(dimensions: WindowDimensions) -> Rect {
    Rect::new(0, 0, dimensions.columns, dimensions.rows)
}

/// The input the shell's own machine and Session views hold.
fn client_capture_claims(_view: &ClientView) -> crate::tui_composition::ClientCaptureClaims {
    let claims = crate::tui_composition::ClientCaptureClaims::default();
    claims
        .with_machine(_view.machines.captures())
        .with_sessions(_view.sessions.captures())
}

/// Ratatui's test backend: its buffer follows the window, and it has no graphics surface.
#[cfg(any(test, feature = "test-support"))]
impl ResizableBackend for ratatui::backend::TestBackend {
    type Graphics = crate::graphics_surface_port::NoGraphics;
    fn set_window_dimensions(&mut self, dimensions: WindowDimensions) {
        self.resize(dimensions.columns, dimensions.rows);
    }
}

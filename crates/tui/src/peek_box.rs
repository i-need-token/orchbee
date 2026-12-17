//! The Peek box: the box in the middle of the window that a click on a web address opens when the
//! link setting sends the address to Orchbee, since this window shows no page itself. It names the
//! address and the machine the page would run on, and its keys put the page beside the clicked
//! terminal, in a floating window or in a new Tab, open it in a Desktop window's Peek, or open it
//! in the system browser. These are its values: its token, what it shows and whether the system
//! browser can open the address; the window's UI owns the box and every effect.
// module-layer: values

use crate::tui_presentation::PresentationPhase;
use orchbee_workbench_protocol::{WebContentUrl, WorkbenchPlacement};

/// One opened box: what an older box painted never takes a newer one's keys.
#[derive(Clone, Copy, Debug, Default, Eq, Hash, PartialEq)]
pub struct PeekToken(u64);

impl PeekToken {
    /// The token of the box opened after this one.
    #[must_use]
    pub const fn next(self) -> Self {
        Self(self.0.wrapping_add(1))
    }
}

/// Whether the system browser can open the box's address here.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum PeekBrowser {
    Available,
    /// This window's host offers no system browser, as over SSH.
    Unsupported,
    /// The address is local to the remote machine the terminal runs on, which this computer's
    /// browser would not reach.
    Remote,
}

/// What the box says of a key that left it open.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum PeekStatus {
    /// A page opened earlier is still on its way, and one goes at a time.
    Busy,
    /// The system browser cannot open the address here.
    NoBrowser,
    /// A Desktop window is asked to show the page in its Peek; the box stays until it does.
    DesktopOpening,
    /// The person is using the Desktop window's Peek, which a page never replaces.
    DesktopBusy,
    /// No Desktop window is open to show the page.
    NoDesktop,
    /// The Desktop window did not show the page, or whether it did is unknown.
    DesktopFailed,
}

/// What the box shows.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PeekCard {
    pub token: PeekToken,
    pub url: WebContentUrl,
    /// The machine the page would run on: the clicked terminal's.
    pub machine: WorkbenchPlacement,
    /// Whether the address names its machine, as a page does unless both it and its Workspace are
    /// this computer.
    pub marked: bool,
    pub browser: PeekBrowser,
    pub status: Option<PeekStatus>,
    pub phase: PresentationPhase,
    /// Whether the last frame painted this box, which only then takes keys beyond `Esc`.
    pub drawn: bool,
}

impl PeekCard {
    /// Whether the box takes its keys: a frame painted it and its presentation is admitted.
    #[must_use]
    pub const fn interactive(&self) -> bool {
        self.drawn && self.phase.interactive()
    }
}

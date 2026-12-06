//! What the interface leaves the page: what a turn did and when to turn again, the effects it asks
//! of the page beyond its screen, the modes it asks of the page's terminal, and why it refused an
//! input request.

use orchbee_terminal_protocol::{MouseFormat, MouseTracking};
use orchbee_tui::browser_host::{Effect, Ended, Interaction, Refused, Turn};
use orchbee_tui::shell_step::Departure;
use orchbee_workbench_protocol::NotificationSound;
use wasm_bindgen::prelude::wasm_bindgen;

/// What one turn left the page.
#[wasm_bindgen]
pub struct TuiTurn(pub(crate) Turn);

#[wasm_bindgen]
impl TuiTurn {
    /// The turn drew a frame, which `Tui.frame` reads.
    #[wasm_bindgen(getter)]
    pub fn drawn(&self) -> bool {
        matches!(self.0, Turn::Continued { drawn: true, .. })
    }

    /// The longest the page may wait before the next turn, in milliseconds; input, or news on a
    /// stream or terminal the page serves, may turn the interface sooner. `undefined` once the
    /// interface ended.
    #[wasm_bindgen(getter)]
    pub fn next(&self) -> Option<f64> {
        match self.0 {
            Turn::Continued { next, .. } => Some(next.as_secs_f64() * 1000.0),
            Turn::Ended(_) => None,
        }
    }

    /// Why the interface ended, in this turn or an earlier one, after which it takes no further
    /// turn; `undefined` while it goes on.
    #[wasm_bindgen(getter)]
    pub fn ended(&self) -> Option<TuiEnded> {
        match self.0 {
            Turn::Continued { .. } => None,
            Turn::Ended(Ended::Departed(Departure::Left)) => Some(TuiEnded::Left),
            Turn::Ended(Ended::Departed(Departure::Stopped)) => Some(TuiEnded::Stopped),
            Turn::Ended(Ended::Failed(_)) => Some(TuiEnded::Failed),
        }
    }

    /// The kind of error that a failed interface ended with, as its description reads;
    /// `undefined` unless it failed.
    #[wasm_bindgen(getter)]
    pub fn failure(&self) -> Option<String> {
        match self.0 {
            Turn::Ended(Ended::Failed(kind)) => Some(kind.to_string()),
            Turn::Continued { .. } | Turn::Ended(Ended::Departed(_)) => None,
        }
    }
}

/// Why the interface ended: the person left it, its host asked it to stop, or its step failed.
#[wasm_bindgen]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum TuiEnded {
    Left = "left",
    Stopped = "stopped",
    Failed = "failed",
}

/// Something the interface asks of the page beyond its screen.
#[wasm_bindgen]
pub struct TuiEffect(pub(crate) Effect);

#[wasm_bindgen]
impl TuiEffect {
    /// What the page does: rings the bell, puts `text` on its clipboard, shows a notification as
    /// its terminal or its system would, or plays a notification's `sound` however the
    /// notification was delivered.
    #[wasm_bindgen(getter)]
    pub fn kind(&self) -> TuiEffectKind {
        match self.0 {
            Effect::Bell => TuiEffectKind::Bell,
            Effect::Clipboard(_) => TuiEffectKind::Clipboard,
            Effect::Notification(_) => TuiEffectKind::Notification,
            Effect::Sound(_) => TuiEffectKind::Sound,
        }
    }

    /// The text for the clipboard.
    #[wasm_bindgen(getter)]
    pub fn text(&self) -> Option<String> {
        match &self.0 {
            Effect::Clipboard(text) => Some(text.clone()),
            Effect::Bell | Effect::Notification(_) | Effect::Sound(_) => None,
        }
    }

    /// The notification's title.
    #[wasm_bindgen(getter)]
    pub fn title(&self) -> Option<String> {
        match &self.0 {
            Effect::Notification(notification) => Some(notification.title.clone()),
            Effect::Bell | Effect::Clipboard(_) | Effect::Sound(_) => None,
        }
    }

    /// The notification's body, when it has one.
    #[wasm_bindgen(getter)]
    pub fn body(&self) -> Option<String> {
        match &self.0 {
            Effect::Notification(notification) => notification.body.clone(),
            Effect::Bell | Effect::Clipboard(_) | Effect::Sound(_) => None,
        }
    }

    /// The sound to play.
    #[wasm_bindgen(getter)]
    pub fn sound(&self) -> Option<TuiSound> {
        match self.0 {
            Effect::Sound(NotificationSound::Done) => Some(TuiSound::Done),
            Effect::Sound(NotificationSound::Request) => Some(TuiSound::Request),
            Effect::Sound(NotificationSound::None)
            | Effect::Bell
            | Effect::Clipboard(_)
            | Effect::Notification(_) => None,
        }
    }
}

/// What an effect asks of the page.
#[wasm_bindgen]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum TuiEffectKind {
    Bell = "bell",
    Clipboard = "clipboard",
    Notification = "notification",
    Sound = "sound",
}

/// A notification's sound: the one for finished work, or the one for a request that waits.
#[wasm_bindgen]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum TuiSound {
    Done = "done",
    Request = "request",
}

/// What the interface asks of the page's terminal: how the page reports paste, focus, and the
/// pointer.
#[wasm_bindgen]
pub struct TuiInteraction(pub(crate) Interaction);

#[wasm_bindgen]
impl TuiInteraction {
    /// Paste arrives between the bracketed-paste markers.
    #[wasm_bindgen(getter, js_name = bracketedPaste)]
    pub fn bracketed_paste(&self) -> bool {
        self.0.bracketed_paste
    }

    /// A change of focus arrives as a focus report.
    #[wasm_bindgen(getter, js_name = focusReporting)]
    pub fn focus_reporting(&self) -> bool {
        self.0.focus_reporting
    }

    /// The pointer events the interface takes.
    #[wasm_bindgen(getter, js_name = mouseTracking)]
    pub fn mouse_tracking(&self) -> TuiMouseTracking {
        match self.0.mouse_tracking {
            MouseTracking::None => TuiMouseTracking::None,
            MouseTracking::X10 => TuiMouseTracking::X10,
            MouseTracking::Normal => TuiMouseTracking::Normal,
            MouseTracking::Button => TuiMouseTracking::Button,
            MouseTracking::Any => TuiMouseTracking::Any,
        }
    }

    /// How a pointer report encodes.
    #[wasm_bindgen(getter, js_name = mouseFormat)]
    pub fn mouse_format(&self) -> TuiMouseFormat {
        match self.0.mouse_format {
            MouseFormat::Default => TuiMouseFormat::Default,
            MouseFormat::Utf8 => TuiMouseFormat::Utf8,
            MouseFormat::Sgr => TuiMouseFormat::Sgr,
            MouseFormat::Urxvt => TuiMouseFormat::Urxvt,
            MouseFormat::SgrPixels => TuiMouseFormat::SgrPixels,
        }
    }
}

/// The DEC mouse-tracking mode: no reports, presses only, presses and releases, those with drags
/// while a button is held, or all motion.
#[wasm_bindgen]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum TuiMouseTracking {
    None = "none",
    X10 = "x10",
    Normal = "normal",
    Button = "button",
    Any = "any",
}

/// The encoding of a pointer report.
#[wasm_bindgen]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum TuiMouseFormat {
    Default = "default",
    Utf8 = "utf8",
    Sgr = "sgr",
    Urxvt = "urxvt",
    SgrPixels = "sgr-pixels",
}

/// Why the interface did not take an input request: the page prepared a paste for a
/// bracketed-paste mode the interface no longer asks for, or the request is no input a terminal
/// reads.
#[wasm_bindgen]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum TuiRefusal {
    PasteModeChanged = "paste-mode-changed",
    Unsupported = "unsupported",
}

impl From<Refused> for TuiRefusal {
    fn from(refused: Refused) -> Self {
        match refused {
            Refused::PasteModeChanged => Self::PasteModeChanged,
            Refused::Unsupported => Self::Unsupported,
        }
    }
}

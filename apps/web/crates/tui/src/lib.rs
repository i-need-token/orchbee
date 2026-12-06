//! The browser module of the Orchbee TUI, which the web application loads: the whole terminal
//! interface over a page that hosts it and plays its Session's Server. The page answers the
//! Session's requests and streams and serves its terminals through the interfaces that `TuiPage`
//! declares; it turns the interface on its own clock, types into it with the terminal protocol's
//! input requests, and draws the frames it returns, in the codes of the terminal frame protocol.
//! The module runs only in a JavaScript host, so other targets build an empty library.

#![cfg(all(target_family = "wasm", target_os = "unknown"))]

mod clock;
mod frame;
mod options;
mod page;
mod turn;

pub use frame::TuiFrame;
pub use options::TuiOptions;
pub use page::{TuiPage, TuiStreamMode};
pub use turn::{
    TuiEffect, TuiEffectKind, TuiEnded, TuiInteraction, TuiMouseFormat, TuiMouseTracking,
    TuiRefusal, TuiSound, TuiTurn,
};

use clock::PageClock;
use options::Start;
use orchbee_machine_protocol::wipe;
use orchbee_terminal_protocol::{MessageRole, decode_input_message};
use orchbee_tui::browser_host;
use page::{Faults, ScriptPage};
use std::rc::Rc;
use wasm_bindgen::{JsError, JsValue, prelude::wasm_bindgen};

/// The terminal interface over a page. Each turn dispatches the input that arrived since the turn
/// before, settles the Session's answers and the interface's timers, and draws when anything
/// changed.
#[wasm_bindgen]
pub struct Tui {
    tui: browser_host::Tui,
    clock: Rc<PageClock>,
    faults: Rc<Faults>,
}

#[wasm_bindgen]
impl Tui {
    /// Starts the interface over `page` in the window that `options` sizes. It draws from its
    /// first turn.
    ///
    /// Throws when an option is malformed or the window is too small to show a terminal.
    #[wasm_bindgen(constructor)]
    pub fn new(page: TuiPage, options: &TuiOptions) -> Result<Self, JsError> {
        let Start {
            dimensions,
            options,
            clock,
        } = options::read(options)?;
        let faults = Rc::new(Faults::default());
        let page = Rc::new(ScriptPage::new(page, Rc::clone(&faults)));
        let tui = browser_host::Tui::new(page, dimensions, options)
            .map_err(|error| JsError::new(&error.to_string()))?;
        Ok(Self { tui, clock, faults })
    }

    /// Takes one input request of the terminal protocol, which the next turn dispatches: `kind` is
    /// its message kind, `payload` the bytes that `encodeInputRequest` wrote for it, and `now` the
    /// page's clock. Returns why the interface did not take it, or `undefined` when it did.
    ///
    /// Throws when `payload` is no input request of `kind`, or `now` is malformed.
    pub fn command(
        &mut self,
        kind: f64,
        mut payload: Vec<u8>,
        now: f64,
    ) -> Result<Option<TuiRefusal>, JsError> {
        let report = options::whole(kind, "kind").and_then(|kind| {
            decode_input_message(kind, MessageRole::Request, &payload)
                .map_err(|error| JsError::new(&error.to_string()))
        });
        // The payload may hold a login answer, so no copy stays behind.
        wipe(&mut payload);
        let report = report?;
        self.clock.advance(now)?;
        Ok(self.tui.command(&report).err().map(TuiRefusal::from))
    }

    /// The page's window is now `columns` by `rows` cells and `pixelWidth` by `pixelHeight` pixels;
    /// the next turn follows it.
    ///
    /// Throws when a size is not a whole number from 0 to 65535.
    pub fn resize(
        &mut self,
        columns: f64,
        rows: f64,
        #[wasm_bindgen(js_name = pixelWidth)] pixel_width: f64,
        #[wasm_bindgen(js_name = pixelHeight)] pixel_height: f64,
    ) -> Result<(), JsError> {
        self.tui
            .resize(options::window(columns, rows, pixel_width, pixel_height)?);
        Ok(())
    }

    /// Turns the interface once at `now`, the page's clock.
    ///
    /// Throws when `now` is malformed and, once the turn has finished, the first error that a
    /// page method threw during it; `frame` then reads the screen as the turn left it.
    pub fn turn(&mut self, now: f64) -> Result<TuiTurn, JsValue> {
        self.clock.advance(now)?;
        let turn = self.tui.turn();
        match self.faults.take() {
            Some(fault) => Err(fault),
            None => Ok(TuiTurn(turn)),
        }
    }

    /// The cells on the page's screen, with the cursor while it shows.
    pub fn frame(&self) -> TuiFrame {
        TuiFrame(self.tui.frame())
    }

    /// What the interface asks of the page's terminal now.
    #[wasm_bindgen(getter)]
    pub fn interaction(&self) -> TuiInteraction {
        TuiInteraction(self.tui.interaction())
    }

    /// The window title the interface asks for; `undefined` leaves the page's own.
    #[wasm_bindgen(getter)]
    pub fn title(&self) -> Option<String> {
        self.tui.title().map(str::to_owned)
    }

    /// The effects due since the last call, in the order the interface asked for them.
    #[wasm_bindgen(js_name = takeEffects)]
    pub fn take_effects(&mut self) -> Vec<TuiEffect> {
        self.tui.take_effects().into_iter().map(TuiEffect).collect()
    }
}

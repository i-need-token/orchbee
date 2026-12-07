//! The page's side of the boundary: the interfaces a page implements to host the interface and
//! play its Session's Server, read as the browser host's `Page`. Every call reaches the page's
//! script; a call that throws reads as one the page did not answer, and its error waits in
//! [`Faults`] until the turn that made it reports it.

use orchbee_client_server_protocol::Geometry;
use orchbee_tui::browser_host::{Page, PageStream, PageViewer, ViewerIdentity};
use orchbee_workbench_protocol::StreamMode;
use std::{cell::Cell, rc::Rc};
use wasm_bindgen::{JsValue, prelude::wasm_bindgen};

#[wasm_bindgen(typescript_custom_section)]
const PAGE_INTERFACES: &str = r#"
/**
 * The page that hosts the interface and plays its Session's Server. Every method returns at once;
 * what a stream or a terminal sends waits there until the interface reads it. No method calls the
 * interface back. A method that throws reads as one the page did not answer, and the turn that
 * called it throws the error once it has finished.
 */
export interface TuiPage {
	/** Answers one OBWP v1 request: `request` and the answer are the JSON payloads of their frames. */
	workbench(request: string): string;
	/**
	 * Opens the stream that answers `request`, an OBWP request's JSON payload, in `mode`;
	 * `undefined` when the page serves no such stream.
	 */
	subscribe(request: string, mode: TuiStreamMode): TuiPageStream | undefined;
	/**
	 * Attaches a viewer to the terminal that `terminal` names; its frames carry the `attachment`
	 * identity, which the interface mints, and the `hostEpoch` that the page's options name.
	 * `undefined` when the page has no such terminal.
	 */
	attach(terminal: string, attachment: string, hostEpoch: string): TuiPageViewer | undefined;
}

/** How a stream that `TuiPage.subscribe` opens sends its records, as the Workbench protocol's do. */
export type TuiStreamMode = "request" | "state" | "events" | "invalidations";

/** A stream that `TuiPage.subscribe` opened. */
export interface TuiPageStream {
	/** The JSON payload of the next record that arrived, if any. */
	next(): string | undefined;
	/** Ends the stream: the interface reads it no more. */
	close(): void;
}

/** One viewer of a page's terminal, which the interface's viewer and control requests reach. */
export interface TuiPageViewer {
	/**
	 * The next frame for the viewer, once the page has one: an OBTF frame under the viewer's
	 * identity, whose sequence follows the last one's. The first frame is a snapshot, as is the
	 * one after `needSnapshot` or `resize`; any other is a snapshot or a delta on the frame before
	 * it.
	 */
	poll(): Uint8Array | undefined;
	/** The viewer applied the frame of `sequence`. */
	frameApplied(sequence: bigint): void;
	/** The viewer could not apply a frame and waits for a snapshot. */
	needSnapshot(): void;
	/**
	 * Holds the viewer's frames back while `paused`; a viewer that resumes gets a frame of the
	 * screen as it is then.
	 */
	setPaused(paused: boolean): void;
	/**
	 * Types `bytes` into the terminal, as a terminal's keyboard sends them. `bytes` is readable
	 * only during the call: copy what the page keeps.
	 */
	input(bytes: Uint8Array): void;
	/**
	 * Pastes `bytes` into the terminal as its emulator pastes: bracketed while the program in it
	 * asks for bracketed paste. `bytes` is readable only during the call: copy what the page keeps.
	 */
	paste(bytes: Uint8Array): void;
	/** Sizes the terminal in cells; the frames after it carry the cell size in pixels. */
	resize(columns: number, rows: number, cellWidth: number, cellHeight: number): void;
	/** Detaches the viewer: the interface reads it no more. */
	detach(): void;
}
"#;

/// How a stream that [`TuiPage`] opens sends its records, as the Workbench protocol's streams do.
/// wasm-bindgen declares a string enum only where an export uses it, and only the page's interface
/// uses this one, so `PAGE_INTERFACES` declares its type.
#[wasm_bindgen(skip_typescript)]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum TuiStreamMode {
    Request = "request",
    State = "state",
    Events = "events",
    Invalidations = "invalidations",
}

// The page's interfaces, as `PAGE_INTERFACES` declares them.
#[wasm_bindgen]
extern "C" {
    /// The page that hosts the interface and plays its Session's Server.
    #[wasm_bindgen(typescript_type = "TuiPage")]
    pub type TuiPage;

    #[wasm_bindgen(method, catch)]
    fn workbench(this: &TuiPage, request: &str) -> Result<String, JsValue>;

    #[wasm_bindgen(method, catch)]
    fn subscribe(
        this: &TuiPage,
        request: &str,
        mode: TuiStreamMode,
    ) -> Result<Option<TuiPageStream>, JsValue>;

    #[wasm_bindgen(method, catch)]
    fn attach(
        this: &TuiPage,
        terminal: &str,
        attachment: &str,
        host_epoch: &str,
    ) -> Result<Option<TuiPageViewer>, JsValue>;

    #[wasm_bindgen(typescript_type = "TuiPageStream")]
    type TuiPageStream;

    #[wasm_bindgen(method, catch)]
    fn next(this: &TuiPageStream) -> Result<Option<String>, JsValue>;

    #[wasm_bindgen(method, catch)]
    fn close(this: &TuiPageStream) -> Result<(), JsValue>;

    #[wasm_bindgen(typescript_type = "TuiPageViewer")]
    type TuiPageViewer;

    #[wasm_bindgen(method, catch)]
    fn poll(this: &TuiPageViewer) -> Result<Option<Vec<u8>>, JsValue>;

    #[wasm_bindgen(method, catch, js_name = frameApplied)]
    fn frame_applied(this: &TuiPageViewer, sequence: u64) -> Result<(), JsValue>;

    #[wasm_bindgen(method, catch, js_name = needSnapshot)]
    fn need_snapshot(this: &TuiPageViewer) -> Result<(), JsValue>;

    #[wasm_bindgen(method, catch, js_name = setPaused)]
    fn set_paused(this: &TuiPageViewer, paused: bool) -> Result<(), JsValue>;

    #[wasm_bindgen(method, catch)]
    fn input(this: &TuiPageViewer, bytes: &[u8]) -> Result<(), JsValue>;

    #[wasm_bindgen(method, catch)]
    fn paste(this: &TuiPageViewer, bytes: &[u8]) -> Result<(), JsValue>;

    #[wasm_bindgen(method, catch)]
    fn resize(
        this: &TuiPageViewer,
        columns: u16,
        rows: u16,
        cell_width: u16,
        cell_height: u16,
    ) -> Result<(), JsValue>;

    #[wasm_bindgen(method, catch)]
    fn detach(this: &TuiPageViewer) -> Result<(), JsValue>;
}

/// The first error a page method threw since the last turn read it. The page's methods run
/// inside a turn, or as it frees what the interface held, so the turn reports what they threw.
#[derive(Default)]
pub(crate) struct Faults(Cell<Option<JsValue>>);

impl Faults {
    /// The value `result` holds; its error is kept unless an earlier one is, and reads as none.
    fn keep<T>(&self, result: Result<T, JsValue>) -> Option<T> {
        match result {
            Ok(value) => Some(value),
            Err(error) => {
                let first = self.0.take();
                self.0.set(Some(first.unwrap_or(error)));
                None
            }
        }
    }

    /// Takes the kept error, if any.
    pub(crate) fn take(&self) -> Option<JsValue> {
        self.0.take()
    }
}

/// The page as the browser host reads it.
pub(crate) struct ScriptPage {
    page: TuiPage,
    faults: Rc<Faults>,
}

impl ScriptPage {
    /// Reads `page`, keeping what its methods throw in `faults`.
    pub(crate) const fn new(page: TuiPage, faults: Rc<Faults>) -> Self {
        Self { page, faults }
    }
}

impl Page for ScriptPage {
    fn workbench(&self, request: &str) -> String {
        // No answer is no response, which retires the connection as a broken Server's does.
        self.faults
            .keep(self.page.workbench(request))
            .unwrap_or_default()
    }

    fn subscribe(&self, request: &str, mode: StreamMode) -> Option<Box<dyn PageStream>> {
        let stream = self
            .faults
            .keep(self.page.subscribe(request, stream_mode(mode)))
            .flatten()?;
        Some(Box::new(ScriptStream {
            stream,
            faults: Rc::clone(&self.faults),
        }))
    }

    fn attach(&self, terminal: &str, identity: &ViewerIdentity) -> Option<Box<dyn PageViewer>> {
        let viewer = self
            .faults
            .keep(self.page.attach(
                terminal,
                identity.attachment.as_str(),
                identity.host_epoch.as_str(),
            ))
            .flatten()?;
        Some(Box::new(ScriptViewer {
            viewer,
            faults: Rc::clone(&self.faults),
        }))
    }
}

const fn stream_mode(mode: StreamMode) -> TuiStreamMode {
    match mode {
        StreamMode::Request => TuiStreamMode::Request,
        StreamMode::State => TuiStreamMode::State,
        StreamMode::Events => TuiStreamMode::Events,
        StreamMode::Invalidations => TuiStreamMode::Invalidations,
    }
}

/// A stream the page opened.
struct ScriptStream {
    stream: TuiPageStream,
    faults: Rc<Faults>,
}

impl PageStream for ScriptStream {
    fn next(&mut self) -> Option<String> {
        self.faults.keep(self.stream.next()).flatten()
    }
}

impl Drop for ScriptStream {
    /// The interface reads the stream no more.
    fn drop(&mut self) {
        self.faults.keep(self.stream.close());
    }
}

/// A viewer of one of the page's terminals.
struct ScriptViewer {
    viewer: TuiPageViewer,
    faults: Rc<Faults>,
}

impl PageViewer for ScriptViewer {
    fn poll(&mut self) -> Option<Vec<u8>> {
        self.faults.keep(self.viewer.poll()).flatten()
    }

    fn frame_applied(&mut self, sequence: u64) {
        self.faults.keep(self.viewer.frame_applied(sequence));
    }

    fn need_snapshot(&mut self) {
        self.faults.keep(self.viewer.need_snapshot());
    }

    fn set_paused(&mut self, paused: bool) {
        self.faults.keep(self.viewer.set_paused(paused));
    }

    fn input(&mut self, bytes: &[u8]) {
        self.faults.keep(self.viewer.input(bytes));
    }

    fn paste(&mut self, bytes: &[u8]) {
        self.faults.keep(self.viewer.paste(bytes));
    }

    fn resize(&mut self, geometry: Geometry) {
        self.faults.keep(self.viewer.resize(
            geometry.columns(),
            geometry.rows(),
            geometry.cell_pixel_width(),
            geometry.cell_pixel_height(),
        ));
    }
}

impl Drop for ScriptViewer {
    /// The interface reads the viewer no more.
    fn drop(&mut self) {
        self.faults.keep(self.viewer.detach());
    }
}

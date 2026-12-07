//! The page's side of the browser host: the OBWP requests and streams it answers as their JSON
//! payloads, and the terminals whose screens it sends to the Client's viewers as OBTF frames. Every
//! call returns at once; what the page's streams and terminals send waits there until the host
//! reads it.

use orchbee_client_server_protocol::{Geometry, HostEpoch, ViewerId};
use orchbee_workbench_protocol::StreamMode;

/// The page that hosts the browser interface and plays its Session's Server.
pub trait Page {
    /// Answers one OBWP v1 request: `request` and the answer are the JSON payloads of their
    /// frames.
    fn workbench(&self, request: &str) -> String;
    /// Opens the stream that answers `request`, an OBWP request's JSON payload, in `mode`; `None`
    /// when the page serves no such stream. Dropping the stream ends it.
    fn subscribe(&self, request: &str, mode: StreamMode) -> Option<Box<dyn PageStream>>;
    /// Attaches a viewer whose frames carry `identity` to the terminal `terminal` names; `None`
    /// when the page has no such terminal. Dropping the viewer detaches it.
    fn attach(&self, terminal: &str, identity: &ViewerIdentity) -> Option<Box<dyn PageViewer>>;
}

/// A stream that [`Page::subscribe`] opened.
pub trait PageStream {
    /// The JSON payload of the next record that arrived, if any.
    fn next(&mut self) -> Option<String>;
}

/// The identity that one viewer's frames carry.
pub struct ViewerIdentity {
    /// The viewer's attachment, which the host mints.
    pub attachment: ViewerId,
    /// The epoch of the host that serves the terminal, as the page's options name it.
    pub host_epoch: HostEpoch,
}

/// One viewer of a page's terminal, which the Client's viewer and control requests reach.
pub trait PageViewer {
    /// The next frame for the viewer, once the page has one: an OBTF frame under the viewer's
    /// identity, whose sequence follows the last one's. The first frame is a snapshot, as is the
    /// one after [`Self::need_snapshot`] or [`Self::resize`]; any other is a snapshot or a delta on
    /// the frame before it.
    fn poll(&mut self) -> Option<Vec<u8>>;
    /// The viewer applied the frame of `sequence`.
    fn frame_applied(&mut self, sequence: u64);
    /// The viewer could not apply a frame and waits for a snapshot.
    fn need_snapshot(&mut self);
    /// Holds the viewer's frames back while `paused`; a viewer that resumes gets a frame of the
    /// screen as it is then.
    fn set_paused(&mut self, paused: bool);
    /// Types `bytes` into the terminal, as a terminal's keyboard sends them.
    fn input(&mut self, bytes: &[u8]);
    /// Pastes `bytes` into the terminal as its emulator pastes: bracketed while the program in it
    /// asks for bracketed paste.
    fn paste(&mut self, bytes: &[u8]);
    /// Sizes the terminal to `geometry`, whose cell size the frames after it carry.
    fn resize(&mut self, geometry: Geometry);
}

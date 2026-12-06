//! The browser host: the interface over a page that hosts it and plays its Session's Server. The
//! page answers the Session's requests and streams and serves its terminals; the host carries the
//! connection worker's exchanges and the lanes' requests to it, runs the worker on the Client's
//! ticks, reads the page's clock, and turns the shell's step on a screen of cells that the page
//! reads, with the page's input reports as its terminal's bytes. A lane the page does not run
//! answers that it is unsupported, as a Server without the feature does.

// module-layer: composition

mod backend;
mod carrier;
mod input;
mod lanes;
mod page;
mod shell;

use crate::host_capabilities::Capabilities;
use crate::time::Clock;
use crate::workbench_client::{
    composition::WorkbenchClient,
    connection::{
        polled::PolledConnection,
        worker::{self, WorkerHost},
    },
    diagnostics_port::{ContainedCommand, Diagnostics, RecordContainment},
    host_facts::HostFacts,
    lane_origin::LaneOrigin,
    mailbox::{ClosedSite, CommandMailbox},
    ui::WorkbenchClientUi,
};
use crate::workbench_state::CarrierFailure;
use carrier::PageCarrier;
use lanes::PageLanes;
use orchbee_client_server_protocol::{Geometry, TerminalControlOutcome, TerminalViewerOutcome};
use orchbee_connection_handshake::CapabilitySet;
use orchbee_workbench_protocol::{
    ProtocolVersion, SnapshotReadIntent, WorkbenchDirectoryPath, WorkbenchRequest,
    WorkbenchRequestId, parse_workbench_response, serialize_workbench_request,
    write_workbench_response,
};
use std::{io, rc::Rc, sync::Arc};

pub use input::{Interaction, Refused};
pub use page::{Page, PageStream, PageViewer, ViewerIdentity};
pub use shell::{Effect, Ended, Tui, Turn};

/// The request identity of the carrier's publication stream, as the native carrier's.
const CARRIER_PUBLICATIONS: u128 = u128::MAX - 1;
/// The request identity of the lanes' change watch, as the native lanes'.
const CHANGES: u128 = u128::MAX - 2;
/// The request identity of the lanes' publication watch, as the native lanes'. The lanes number
/// their own requests downward from below it.
const PUBLICATIONS: u128 = u128::MAX - 3;

/// What a page gives the interface it hosts.
pub struct Options {
    /// The page's monotonic and wall clocks, which every deadline of the Client runs on.
    pub clock: Clock,
    /// The capabilities that the page's Session serves, as a Session's handshake answer lists
    /// them.
    pub session: CapabilitySet,
    /// The optional host effects that the page offers.
    pub effects: Capabilities,
    /// What the interface reads about its host.
    pub facts: HostFacts,
    /// Where the Client's own identities count from: random bits, as the native Client's, unless
    /// the page scripts what it answers.
    pub identity_seed: u128,
    /// The folder the page names as its home, which the interface shows as `~`.
    pub home_folder: Option<String>,
    /// The page's keyboard is a Mac's: a key's Option types characters unless the key reports
    /// that it acts as Alt, and key labels show the Mac's modifier symbols.
    pub mac_keyboard: bool,
}

/// Starts a Client over `page` at its first Workspace, for a terminal of `geometry`. Its
/// connection worker runs each time the Client ticks.
fn start(page: Rc<dyn Page>, geometry: Geometry, options: Options) -> WorkbenchClient<()> {
    let Options {
        clock,
        session,
        effects,
        facts,
        identity_seed,
        // The interface's view takes the home folder, and the shell the keyboard.
        home_folder: _,
        mac_keyboard: _,
    } = options;
    let mailbox = Arc::new(CommandMailbox::new(identity_seed, geometry));
    let carrier = PageCarrier::new(Rc::clone(&page), clock.clone(), session.clone());
    let deferrals = clock.clone();
    let host = WorkerHost {
        clock: clock.clone(),
        deferral_clock: Box::new(move || deferrals.now()),
        diagnostics: Box::new(NoLog),
        launch_directory: no_launch_directory,
    };
    let connection = PolledConnection::new(
        Arc::clone(&mailbox),
        worker::run_over(carrier, host, geometry, Arc::clone(&mailbox), None),
    );
    let lanes: Rc<dyn LaneOrigin> = Rc::new(PageLanes::new(page, clock.clone(), session));
    let mut ui = WorkbenchClientUi::with_capabilities(mailbox, clock.clone(), effects);
    ui.set_host_facts(facts);
    ui.set_agent_board_origin(Rc::clone(&lanes));
    WorkbenchClient::new(ui, clock, Some(Box::new(connection)), Some(lanes), None, ())
}

/// A page names no directory the Client was launched from.
fn no_launch_directory() -> io::Result<Option<WorkbenchDirectoryPath>> {
    Ok(None)
}

/// The JSON payload of `request`'s frame.
fn request_payload(request: &WorkbenchRequest) -> io::Result<String> {
    let payload = serialize_workbench_request(request).map_err(io::Error::other)?;
    String::from_utf8(payload).map_err(io::Error::other)
}

/// The frame a Server sends for the response whose JSON payload is `answer`; `None` when `answer`
/// is not a response.
fn framed_response(answer: &str) -> Option<Vec<u8>> {
    let response = parse_workbench_response(answer.as_bytes()).ok()?;
    let mut frame = Vec::new();
    write_workbench_response(&mut frame, &response).ok()?;
    Some(frame)
}

/// The JSON payload of the snapshot read whose request identity is `identity`, which the host's
/// own Workbench streams answer.
fn snapshot_read(identity: u128) -> io::Result<String> {
    let request_id =
        WorkbenchRequestId::parse(&format!("{identity:032x}")).map_err(io::Error::other)?;
    request_payload(&WorkbenchRequest::SnapshotRead(SnapshotReadIntent {
        protocol_version: ProtocolVersion,
        request_id,
    }))
}

/// A diagnostic log that keeps nothing: a page has no log to write to.
struct NoLog;

impl Diagnostics for NoLog {
    fn record_contained(
        &self,
        _operation: &'static str,
        _stage: &'static str,
        _containment: RecordContainment,
    ) {
    }

    fn connection_retired(&self, _failure: CarrierFailure, _site: ClosedSite) {}

    fn fault_contained(&self, _command: ContainedCommand, _outcome: &TerminalControlOutcome) {}

    fn viewer_fault_contained(&self, _command: ContainedCommand, _outcome: &TerminalViewerOutcome) {
    }
}

#[cfg(test)]
mod tests;

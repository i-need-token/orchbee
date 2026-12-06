use super::{Options, Page, PageStream, PageViewer, ViewerIdentity, start};
use crate::client_view::ClientView;
use crate::host_capabilities::Capabilities;
use crate::localization::{DisplayPhase, TerminalStatus};
use crate::time::Clock;
use crate::workbench_client::host_facts::HostFacts;
use crate::workbench_client::input::TerminalInputPort;
use crate::workbench_client::ui::test_support::{
    ComposedClient, TestResult, shell_frame::render_workbench_client, snapshot, snapshot_terminal,
    spin_with_draw,
};
use orchbee_client_exchange::time::Instant;
use orchbee_client_server_protocol::Geometry;
use orchbee_connection_handshake::CapabilitySet;
use orchbee_terminal_protocol::{AttachmentId, HostEpoch, decode_terminal_text_frame};
use orchbee_workbench_protocol::{
    ProtocolVersion, Snapshot, StreamMode, WorkbenchPublicationOutcome, WorkbenchPublicationResult,
    WorkbenchRequest, WorkbenchResponse, WorkbenchSnapshotOutcome, WorkbenchSnapshotResult,
    parse_workbench_request, serialize_workbench_response,
};
use std::{cell::RefCell, rc::Rc};

const FRAME: &[u8] = include_bytes!(concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/../../schemas/terminal/v1/fixtures/ghostty-surface.bin"
));

/// What the page saw of the Client.
#[derive(Default)]
struct Seen {
    attached: Vec<String>,
    resizes: Vec<Geometry>,
    applied: Vec<u64>,
    input: Vec<u8>,
    /// The requests the page does not serve.
    unexpected: Vec<String>,
}

/// A page whose Session holds `snapshot`, whose terminals all show the surface fixture.
struct FakePage {
    snapshot: Snapshot,
    seen: Rc<RefCell<Seen>>,
}

impl Page for FakePage {
    fn workbench(&self, request: &str) -> String {
        let response = match parse_workbench_request(request.as_bytes()) {
            Ok(WorkbenchRequest::SnapshotRead(intent)) => {
                WorkbenchResponse::Snapshot(WorkbenchSnapshotResult {
                    protocol_version: ProtocolVersion,
                    request_id: intent.request_id,
                    outcome: WorkbenchSnapshotOutcome::Available {
                        snapshot: self.snapshot.clone(),
                    },
                })
            }
            Ok(WorkbenchRequest::PublicationRead(intent)) => {
                WorkbenchResponse::Publication(WorkbenchPublicationResult {
                    protocol_version: ProtocolVersion,
                    request_id: intent.request_id,
                    outcome: WorkbenchPublicationOutcome::Current {
                        revision: self.snapshot.revision,
                    },
                })
            }
            _ => {
                self.seen.borrow_mut().unexpected.push(request.to_owned());
                return String::new();
            }
        };
        serialize_workbench_response(&response)
            .ok()
            .and_then(|answer| String::from_utf8(answer).ok())
            .unwrap_or_default()
    }

    fn subscribe(&self, _request: &str, _mode: StreamMode) -> Option<Box<dyn PageStream>> {
        Some(Box::new(Quiet))
    }

    fn attach(&self, terminal: &str, identity: &ViewerIdentity) -> Option<Box<dyn PageViewer>> {
        self.seen.borrow_mut().attached.push(terminal.to_owned());
        Some(Box::new(FakeViewer {
            attachment: *AttachmentId::parse(identity.attachment.as_str())
                .ok()?
                .as_bytes(),
            host_epoch: *HostEpoch::parse(identity.host_epoch.as_str())
                .ok()?
                .as_bytes(),
            cell_pixels: None,
            sequence: 0,
            owed: true,
            paused: false,
            seen: Rc::clone(&self.seen),
        }))
    }
}

/// A stream on which nothing changes.
struct Quiet;

impl PageStream for Quiet {
    fn next(&mut self) -> Option<String> {
        None
    }
}

/// A viewer of the surface fixture, which sends a snapshot whenever one is owed.
struct FakeViewer {
    attachment: [u8; 16],
    host_epoch: [u8; 16],
    /// The cell size the last resize gave, which the frames after it carry.
    cell_pixels: Option<(u16, u16)>,
    sequence: u64,
    owed: bool,
    paused: bool,
    seen: Rc<RefCell<Seen>>,
}

impl PageViewer for FakeViewer {
    fn poll(&mut self) -> Option<Vec<u8>> {
        if self.paused || !std::mem::take(&mut self.owed) {
            return None;
        }
        self.sequence += 1;
        let mut frame = FRAME.to_vec();
        frame[16..32].copy_from_slice(&self.host_epoch);
        frame[32..48].copy_from_slice(&self.attachment);
        frame[48..56].copy_from_slice(&self.sequence.to_le_bytes());
        frame[56..64].copy_from_slice(&u64::MAX.to_le_bytes());
        frame[64..72].copy_from_slice(&self.sequence.to_le_bytes());
        if let Some((width, height)) = self.cell_pixels {
            frame[136..138].copy_from_slice(&width.to_le_bytes());
            frame[138..140].copy_from_slice(&height.to_le_bytes());
        }
        Some(frame)
    }

    fn frame_applied(&mut self, sequence: u64) {
        self.seen.borrow_mut().applied.push(sequence);
    }

    fn need_snapshot(&mut self) {
        self.owed = true;
    }

    fn set_paused(&mut self, paused: bool) {
        self.owed |= self.paused && !paused;
        self.paused = paused;
    }

    fn input(&mut self, bytes: &[u8]) {
        self.seen.borrow_mut().input.extend_from_slice(bytes);
    }

    fn paste(&mut self, bytes: &[u8]) {
        self.input(bytes);
    }

    fn resize(&mut self, geometry: Geometry) {
        self.cell_pixels = Some((geometry.cell_pixel_width(), geometry.cell_pixel_height()));
        self.owed = true;
        self.seen.borrow_mut().resizes.push(geometry);
    }
}

fn fixture_geometry() -> Result<Geometry, Box<dyn std::error::Error>> {
    let frame = decode_terminal_text_frame(FRAME)?;
    Ok(Geometry::new(
        frame.geometry.columns,
        frame.geometry.rows,
        frame.geometry.cell_pixel_width,
        frame.geometry.cell_pixel_height,
    )?)
}

/// The page's answers satisfy the real connection worker and interface: the Client reads the
/// Workspace, attaches to its terminal, takes control, shows the page's frame and types into it.
#[test]
fn a_page_serves_the_client_its_workspace_screen_and_keyboard() -> TestResult {
    let geometry = fixture_geometry()?;
    let seen = Rc::new(RefCell::new(Seen::default()));
    let page = Rc::new(FakePage {
        snapshot: snapshot(1, 1),
        seen: Rc::clone(&seen),
    });
    let mut client = start(
        page,
        geometry,
        Options {
            clock: Clock::new(Instant::now, || None),
            session: CapabilitySet::new([])?,
            effects: Capabilities::none(),
            facts: HostFacts::default(),
            identity_seed: 0x100,
        },
    );
    let ready = spin_with_draw(&mut client, |client| {
        client.ui().status() == TerminalStatus::Controlling
            && client.ui().view().phase() == DisplayPhase::Ready
    });
    let rendered = render_workbench_client(&client, &ClientView::new(120))?;
    assert!(
        ready,
        "status={:?} phase={:?} unexpected={:?}\n{rendered}",
        client.ui().status(),
        client.ui().view().phase(),
        seen.borrow().unexpected,
    );
    assert!(rendered.contains("Tab 0"), "{rendered}");
    // Each row of the page's screen that holds only single-width text shows in the Tab's pane.
    for row in decode_terminal_text_frame(FRAME)?.rows {
        let text: String = row.cells.iter().map(|cell| &*cell.text).collect();
        let text = text.trim_end();
        if text.is_ascii() {
            assert!(rendered.contains(text), "{text:?} is missing\n{rendered}");
        }
    }
    client
        .forward(b"ls")
        .map_err(|_unavailable| "the controlling Client refused input")?;
    assert!(spin_with_draw(&mut client, |_client| seen
        .borrow()
        .input
        .ends_with(b"ls")));
    drop(client);
    let seen = seen.borrow();
    assert_eq!(seen.attached, [snapshot_terminal(0).as_str()]);
    assert_eq!(seen.resizes.first(), Some(&geometry));
    assert!(seen.applied.contains(&1), "{:?}", seen.applied);
    assert!(seen.unexpected.is_empty(), "{:?}", seen.unexpected);
    Ok(())
}

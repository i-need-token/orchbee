//! Whole-frame graphics evidence: the Client state and assertions stay here while the owning
//! application supplies its real native backend.

use super::super::test_support::{controlling_ui, install_projection};
use super::{PaneGraphicsCanvas, Source, WorkbenchClientUi};
use crate::{
    client_view::ClientView,
    graphics_surface_port::FrameGraphics,
    localization::Locale,
    tui_hit_map::HitMapBuilder,
    tui_theme::Theme,
    workbench_client::{DrawReceipt, pane_graphics::Layer},
};
use orchbee_workbench_protocol::{PaneGraphicsLayer, PaneGraphicsPlacement, WorkbenchRevision};
use ratatui::{Terminal, backend::TestBackend, buffer::Buffer, style::Color};

pub(super) fn draw(
    ui: &WorkbenchClientUi,
    width: u16,
    height: u16,
    locale: Locale,
    theme: &Theme,
) -> (DrawReceipt, Buffer) {
    let mut terminal = Terminal::new(TestBackend::new(width, height)).unwrap();
    let mut receipt = DrawReceipt::default();
    terminal
        .draw(|frame| {
            receipt = crate::tui_render::render_terminal_shell(
                frame,
                &ClientView::new(width),
                locale,
                Some(ui.view()),
                theme,
                &mut HitMapBuilder::new(),
            );
        })
        .unwrap();
    (receipt, terminal.backend().buffer().clone())
}

#[derive(Clone, Default)]
pub struct HostWire(std::rc::Rc<std::cell::RefCell<(Vec<u8>, usize)>>);

struct RepliesOnly;

impl crate::terminal_input::TerminalInputPort for RepliesOnly {
    fn forward(&mut self, _: &[u8]) -> Result<(), crate::terminal_input::TerminalInputUnavailable> {
        panic!("host replies must never reach a retained pane");
    }
}

impl std::io::Write for HostWire {
    fn write(&mut self, bytes: &[u8]) -> std::io::Result<usize> {
        self.0.borrow_mut().0.extend_from_slice(bytes);
        Ok(bytes.len())
    }
    fn flush(&mut self) -> std::io::Result<()> {
        self.0.borrow_mut().1 += 1;
        Ok(())
    }
}

/// Scenario body for the owning application's test of the same name: `native` builds the real
/// native backend over `HostWire` with the given graphics probe id and returns its graphics surface.
pub fn actual_native_shell_places_confirmed_pixels_inside_one_frame_and_clears_under_a_board<B, G>(
    native: impl FnOnce(HostWire, crate::host_graphics::WindowDimensions, u32) -> (B, G),
) where
    B: ratatui::backend::Backend,
    B::Error: std::fmt::Debug,
    G: FrameGraphics,
{
    use crate::{
        host_graphics::WindowDimensions,
        terminal_graphics::{Probe, Reply},
    };
    use ratatui::{TerminalOptions, Viewport};
    let (mut ui, _, _, _) = controlling_ui();
    install_projection(&mut ui, Some((9, false, 24)), 0);
    let theme = Theme::rgb_test_dark();
    ui.after_close_draw(draw(&ui, 80, 24, Locale::EnUs, &theme).0);
    let view = ui.view();
    let panel = view.tab(0).unwrap().panel(0).unwrap();
    let source = Source::capture(panel, view.selected_presentation(panel).unwrap());
    let metadata = PaneGraphicsLayer {
        layer_id: "primary".into(),
        z_index: 0,
        width: 1,
        height: 2,
        placement: PaneGraphicsPlacement {
            grid_columns: 2,
            grid_rows: 1,
            ..Default::default()
        },
        resource_revision: WorkbenchRevision::new(1),
        stream_id: None,
    };
    ui.graphics.install_for_test(
        PaneGraphicsCanvas::new(
            source,
            WorkbenchRevision::new(1),
            vec![Layer::new(metadata, vec![255, 0, 0, 255, 0, 0, 255, 255]).unwrap()],
        )
        .unwrap(),
    );
    let now = std::time::Instant::now();
    let mut probe = Probe::default();
    probe.activate(99);
    probe.query((80, 24), now).unwrap();
    probe.reply(Reply::Cell(Some((1, 2))), now);
    probe.reply(
        Reply::Kitty {
            image_id: 99,
            placement_id: None,
            success: true,
        },
        now,
    );
    let facts = probe.facts();
    ui.observe_host_graphics(facts);
    let wire = HostWire::default();
    let (backend, graphics) = native(
        wire.clone(),
        WindowDimensions {
            columns: 80,
            rows: 24,
            pixel_width: 80,
            pixel_height: 48,
        },
        99,
    );
    graphics.update(facts, now, Vec::new(), false);
    let mut terminal = Terminal::with_options(
        backend,
        TerminalOptions {
            viewport: Viewport::Fixed(ratatui::layout::Rect::new(0, 0, 80, 24)),
        },
    )
    .unwrap();
    *wire.0.borrow_mut() = (Vec::new(), 0);
    let mut dispatcher = crate::terminal_input::InputDispatcher::default();
    let mut input_view = ClientView::new(80);
    let mut receive = |packets: &[&[u8]]| {
        for packet in packets {
            dispatcher
                .dispatch(
                    &mut input_view,
                    packet,
                    &mut RepliesOnly,
                    now,
                    |_, _| Ok::<bool, std::io::Error>(false),
                    &mut |_| Ok(()),
                )
                .unwrap();
        }
        let (replies, overflow) = dispatcher.take_graphics_replies();
        graphics.update(facts, now, replies, overflow);
    };
    let paint = |ui: &mut WorkbenchClientUi, terminal: &mut Terminal<B>| {
        let mut receipt = DrawReceipt::default();
        graphics.begin_frame(false);
        let buffer = terminal
            .draw(|frame| {
                let mut native = ui.view();
                native.set_graphics_surface(&graphics);
                receipt = crate::tui_render::render_terminal_shell(
                    frame,
                    &ClientView::new(80),
                    Locale::EnUs,
                    Some(native),
                    &theme,
                    &mut HitMapBuilder::new(),
                );
                graphics.finish_frame(receipt.graphics_draws(), false);
            })
            .unwrap()
            .buffer
            .clone();
        ui.after_close_draw(receipt);
        (
            ui.graphics_observation(&ui.control_observation(false).unwrap().1)
                .unwrap(),
            buffer,
        )
    };
    let (fallback, cells) = paint(&mut ui, &mut terminal);
    assert_eq!(
        fallback.capabilities.transport,
        orchbee_workbench_protocol::PaneGraphicsTransport::CellRaster
    );
    assert!(
        cells
            .content
            .iter()
            .any(|cell| cell.symbol() == "▀" && cell.fg == Color::Rgb(255, 0, 0))
    );
    assert!(
        String::from_utf8(wire.0.borrow().0.clone())
            .unwrap()
            .contains("a=t,t=d,f=32,s=2,v=2,i=1")
    );
    receive(&[b"\x1b_Gi=1;O", b"K\x1b\\"]);
    let (pending, cells) = paint(&mut ui, &mut terminal);
    assert_eq!(
        pending.capabilities.transport,
        orchbee_workbench_protocol::PaneGraphicsTransport::Kitty
    );
    assert!(
        pending
            .panes
            .iter()
            .all(|pane| pane.drawn_revision.is_none())
    );
    assert!(
        !cells
            .content
            .iter()
            .any(|cell| cell.symbol() == "▀" && cell.fg == Color::Rgb(255, 0, 0))
    );
    receive(&[b"\x1b_Gi=1,p=1;OK\x1b\\"]);
    let (confirmed, _) = paint(&mut ui, &mut terminal);
    assert!(
        confirmed
            .panes
            .iter()
            .any(|pane| pane.drawn_revision == Some(WorkbenchRevision::new(1)))
    );
    ui.board.open_picker(None, false, Default::default());
    let (covered, _) = paint(&mut ui, &mut terminal);
    assert!(covered.panes.is_empty());
    let wire = wire.0.borrow();
    let output = String::from_utf8(wire.0.clone()).unwrap();
    assert!(output.contains("a=p,i=1,p=1,c=2,r=1"));
    let last = output.rsplit("\x1b[?2026h").next().unwrap();
    assert!(last.contains("a=d,d=I,i=1,q=2"));
    assert!(!last.contains("a=p"));
    assert_eq!(output.matches("\x1b[?2026h").count(), 4);
    assert_eq!(output.matches("\x1b[?2026l").count(), 4);
    assert_eq!(
        wire.1, 4,
        "physical output shares each native draw's only flush"
    );
}

const KITTY_PLACED: &[u8] = include_bytes!(
    "../../../../../../schemas/terminal/v1/fixtures/ghostty-kitty-graphics-placed.bin"
);
const KITTY_SCROLLED: &[u8] = include_bytes!(
    "../../../../../../schemas/terminal/v1/fixtures/ghostty-kitty-graphics-scrolled.bin"
);
const KITTY_DELETED: &[u8] = include_bytes!(
    "../../../../../../schemas/terminal/v1/fixtures/ghostty-kitty-graphics-deleted.bin"
);

/// Scenario body for the owning application's test of the same name: the Host's own frames for a
/// program that places a red-over-blue image on the second row, scrolls it to the first, then
/// deletes it, through the actual decode, retention and shell renderers: Kitty commands for a
/// capable host, cell raster and no bytes for an incapable one. `native` makes the host's graphics
/// surface for probe id 99, and `written` writes its frame at the origin and returns the bytes.
pub fn host_kitty_frames_reach_the_shell_as_physical_images_or_cell_raster<G: FrameGraphics>(
    native: impl Fn() -> G,
    written: impl Fn(&G) -> String,
) {
    use crate::terminal_graphics::{Probe, Reply};
    use crate::terminal_projection::TerminalProjection;
    use orchbee_client_server_protocol::Geometry;
    use orchbee_client_server_protocol::TerminalViewerAction;
    use orchbee_terminal_protocol::{
        CURRENT_PROTOCOL_VERSION, Envelope, MessageRole, PayloadEncoding,
        TerminalGraphicsImageFormat, encode_transport_envelope, inspect_terminal_frame_route,
    };
    use std::time::Instant;

    let receive = |ui: &mut WorkbenchClientUi, bytes: &[u8]| {
        let record = encode_transport_envelope(&Envelope {
            protocol: CURRENT_PROTOCOL_VERSION,
            role: MessageRole::Event,
            kind: if bytes[6] == 1 { 41 } else { 42 },
            payload_encoding: PayloadEncoding::TerminalFrame,
            host_epoch: Some(inspect_terminal_frame_route(bytes).unwrap().host_epoch),
            correlation_id: None,
            optional_message: false,
            payload: bytes,
        })
        .unwrap();
        let outcome = ui.projections.last_mut().unwrap().value.receive(&record);
        assert!(matches!(
            outcome,
            Ok(Some(TerminalViewerAction::FrameApplied { .. }))
        ));
    };
    let surface = |kitty: bool| {
        let now = Instant::now();
        let mut probe = Probe::default();
        probe.activate(99);
        probe.query((80, 24), now).unwrap();
        probe.reply(Reply::Cell(Some((8, 16))), now);
        if kitty {
            probe.reply(
                Reply::Kitty {
                    image_id: 99,
                    placement_id: None,
                    success: true,
                },
                now,
            );
        }
        let facts = probe.facts();
        let surface = native();
        surface.update(facts, now, Vec::new(), false);
        (surface, facts, now)
    };
    let theme = Theme::rgb_test_dark();
    let paint = |ui: &mut WorkbenchClientUi, graphics: &G| {
        let mut terminal = Terminal::new(TestBackend::new(80, 24)).unwrap();
        let mut receipt = DrawReceipt::default();
        graphics.begin_frame(false);
        let buffer = terminal
            .draw(|frame| {
                let mut native = ui.view();
                native.set_graphics_surface(graphics);
                receipt = crate::tui_render::render_terminal_shell(
                    frame,
                    &ClientView::new(80),
                    Locale::EnUs,
                    Some(native),
                    &theme,
                    &mut crate::tui_hit_map::HitMapBuilder::new(),
                );
                graphics.finish_frame(receipt.graphics_draws(), false);
            })
            .unwrap()
            .buffer
            .clone();
        let output = written(graphics);
        ui.after_close_draw(receipt);
        (buffer, output)
    };
    let raster_at = |buffer: &ratatui::buffer::Buffer, x: u16, y: u16| {
        let cell = &buffer[(x, y)];
        cell.symbol() == "▀" && cell.fg == Color::Rgb(255, 0, 0) && cell.bg == Color::Rgb(0, 0, 255)
    };

    for kitty in [false, true] {
        let (mut ui, _, _, _) = controlling_ui();
        let areas = crate::tui_layout::project_shell_areas(
            ratatui::layout::Rect::new(0, 0, 80, 24),
            ClientView::new(80).sidebar_surface(),
        );
        let body = crate::tui_layout::arranged_pane_area(&areas, &ui.view()).unwrap();
        ui.observe_geometry(Geometry::new(body.width, body.height, 8, 16).unwrap());
        install_projection(&mut ui, None, 0);
        let route = inspect_terminal_frame_route(KITTY_PLACED).unwrap();
        ui.projections.last_mut().unwrap().value =
            TerminalProjection::new(route.attachment_id, route.host_epoch);
        let (graphics, facts, now) = surface(kitty);

        receive(&mut ui, KITTY_PLACED);
        let retained = ui.projections.last().unwrap().value.graphics().unwrap();
        assert_eq!(retained.images.len(), 1);
        assert_eq!(retained.images[0].format, TerminalGraphicsImageFormat::Rgb);
        assert_eq!(
            retained.images[0].pixels.as_slice(),
            &[255, 0, 0, 255, 0, 0, 0, 0, 255, 0, 0, 255]
        );
        let placement = retained.placements[0];
        assert_eq!((placement.column, placement.row), (0, 1));
        assert_eq!(
            (placement.destination_width, placement.destination_height),
            (16, 16)
        );
        // Retained text frames never hold the pixels.
        assert!(
            ui.projections
                .last()
                .unwrap()
                .value
                .frame()
                .unwrap()
                .graphics
                .is_none()
        );

        let (cells, output) = paint(&mut ui, &graphics);
        assert!(raster_at(&cells, body.x, body.y + 1) && raster_at(&cells, body.x + 1, body.y + 1));
        assert!(!raster_at(&cells, body.x + 2, body.y + 1));
        let observation = ui
            .graphics_observation(&ui.control_observation(false).unwrap().1)
            .unwrap();
        assert!(
            observation
                .panes
                .iter()
                .all(|pane| pane.drawn_revision.is_none()),
            "program images are not Session layer receipts"
        );
        if !kitty {
            assert_eq!(output, "", "an incapable host receives no graphics bytes");
            receive(&mut ui, KITTY_SCROLLED);
            let (cells, output) = paint(&mut ui, &graphics);
            assert!(raster_at(&cells, body.x, body.y) && !raster_at(&cells, body.x, body.y + 1));
            assert_eq!(output, "");
            receive(&mut ui, KITTY_DELETED);
            let (cells, output) = paint(&mut ui, &graphics);
            assert!(!cells.content.iter().any(|cell| cell.symbol() == "▀"));
            assert_eq!(output, "");
            continue;
        }
        // The whole 2x1-cell image is uploaded at the measured 8x16 cell size.
        assert!(output.contains("a=t,t=d,f=32,s=16,v=16,i=1,"), "{output:?}");
        let upload = Reply::Kitty {
            image_id: 1,
            placement_id: None,
            success: true,
        };
        graphics.update(facts, now, vec![upload], false);
        let (cells, output) = paint(&mut ui, &graphics);
        assert!(
            !raster_at(&cells, body.x, body.y + 1),
            "physical output owns the cells"
        );
        assert!(
            output.contains(&format!(
                "\x1b[{};{}H\x1b_Ga=p,i=1,p=1,c=2,r=1,z=0,",
                body.y + 2,
                body.x + 1
            )),
            "{output:?}"
        );

        // The scrolled image retires its old copy and shows as cells until the new one lands.
        receive(&mut ui, KITTY_SCROLLED);
        let (cells, output) = paint(&mut ui, &graphics);
        assert!(raster_at(&cells, body.x, body.y) && !raster_at(&cells, body.x, body.y + 1));
        assert!(output.contains("a=d,d=I,i=1,q=2"), "{output:?}");
        assert!(output.contains("a=t,t=d,f=32,s=16,v=16,i=2,"), "{output:?}");

        // Deletion by the program releases every physical image.
        receive(&mut ui, KITTY_DELETED);
        assert!(
            ui.projections
                .last()
                .unwrap()
                .value
                .graphics()
                .unwrap()
                .is_empty()
        );
        let (cells, output) = paint(&mut ui, &graphics);
        assert!(!cells.content.iter().any(|cell| cell.symbol() == "▀"));
        assert!(output.contains("a=d,d=I,i=2,q=2"), "{output:?}");
    }
}

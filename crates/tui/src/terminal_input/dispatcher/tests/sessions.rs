use super::*;
use crate::client_view::sessions::{Control, Page, Row, RowState, Switcher};
use crate::tui_hit_map::{HitLayer, HitMapBuilder, HitTarget, InteractionAvailability};
use ratatui::layout::Rect;

#[derive(Default)]
struct SessionsPort {
    forwarded: Vec<u8>,
}

impl TerminalInputPort for SessionsPort {
    fn forward(&mut self, bytes: &[u8]) -> Result<(), TerminalInputUnavailable> {
        self.forwarded.extend_from_slice(bytes);
        Ok(())
    }
}

/// An open switcher whose New Session… is painted at columns 10..30 of row 5.
fn painted_switcher(dispatcher: &mut InputDispatcher, port: &mut SessionsPort) -> ClientView {
    let mut view = ClientView::new(100);
    view.sessions = Switcher::new(true, "default".to_owned());
    view.sessions.replace_rows(vec![Row {
        name: "default".to_owned(),
        label: None,
        state: RowState::Running,
        terminals: None,
        agents: Vec::new(),
        machines: Vec::new(),
    }]);
    assert!(view.sessions.open());
    let token = view.sessions.menu().unwrap().token;
    dispatcher.pointer.set_capture(true);
    dispatcher
        .synchronize(&mut view, port, Instant::now(), &mut |_| {
            Ok::<(), io::Error>(())
        })
        .unwrap();
    let mut hits = HitMapBuilder::new();
    hits.start_modal();
    hits.record_modal_control(
        HitLayer::Overlay,
        Rect::new(10, 5, 20, 1),
        HitTarget::Sessions {
            token,
            control: Control::New,
        },
        InteractionAvailability::Enabled,
    );
    dispatcher.publish_hit_map(hits.finish());
    view
}

#[test]
fn a_click_on_the_open_switcher_acts_on_the_control_it_was_pressed_on() {
    // A press, the hover motion after it and the release, in every packet split.
    let bytes = b"\x1b[<0;12;6M\x1b[<32;13;6M\x1b[<0;13;6m";
    for split in 0..=bytes.len() {
        let mut port = SessionsPort::default();
        let mut dispatcher = InputDispatcher::default();
        let mut view = painted_switcher(&mut dispatcher, &mut port);
        dispatch_all(&mut dispatcher, &mut view, &mut port, &bytes[..split]);
        dispatch_all(&mut dispatcher, &mut view, &mut port, &bytes[split..]);
        assert!(
            matches!(
                view.sessions.menu().map(|menu| &menu.page),
                Some(Page::Create(_))
            ),
            "split {split}"
        );
        assert!(port.forwarded.is_empty(), "split {split}");
    }
}

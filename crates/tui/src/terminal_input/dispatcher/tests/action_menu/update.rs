//! A click on Update from the action menu, through the dispatcher to the host's update switch,
//! whose answer the TUI shows or leaves for. The host's updater decides that answer.

use super::*;
use crate::update_status::UpdateSwitch;

/// Chooses the menu's only row, Update, with Enter, as a person does after the prefix and Space;
/// the host's switch answers `switch`.
fn click_update(switch: UpdateSwitch) -> (DispatchOutcome, ClientView, Port) {
    let mut port = Port::new(MenuAction::Update);
    port.update = Some((switch, 0));
    let mut dispatcher = InputDispatcher::default();
    let mut view = ClientView::new(120);
    dispatch_all(&mut dispatcher, &mut view, &mut port, b"\x02 ");
    port.arm();
    let outcome = dispatcher
        .dispatch(
            &mut view,
            b"\r",
            &mut port,
            Instant::now(),
            |_, _| Ok::<bool, io::Error>(false),
            &mut |_| Ok(()),
        )
        .unwrap();
    (outcome, view, port)
}

/// An update that waits for the Session keeps this TUI and says why.
#[test]
fn update_waits_for_a_session_that_does_not_move() {
    let waiting = UpdateSwitch::SessionWaiting {
        wait: crate::update_status::SessionWait::Other,
        moves_itself: false,
    };
    let (outcome, view, port) = click_update(waiting);
    assert_eq!(outcome, DispatchOutcome::Continue);
    assert_eq!(
        view.notice(),
        Some(crate::client_view::Notice::SessionUpdateWaiting {
            wait: crate::update_status::SessionWait::Other,
            moves_itself: false,
        })
    );
    assert_eq!(port.update.map(|(_, runs)| runs), Some(1));
    assert!(forwarded_bytes(&port.calls).is_empty());
}

/// A switch that leaves ends the TUI, once, for the active version.
#[test]
fn update_leaves_the_tui_when_the_switch_leaves() {
    let (outcome, view, port) = click_update(UpdateSwitch::Leave);
    assert_eq!(outcome, DispatchOutcome::Exit);
    assert_eq!(view.notice(), None);
    assert_eq!(port.update.map(|(_, runs)| runs), Some(1));
}

/// A press and release on the Update control's painted target runs the same switch as the menu
/// row: it leaves when the switch leaves, waits when it waits, and says there is nothing to switch
/// to once the control is no longer Ready.
#[test]
fn a_click_on_the_control_switches_as_the_menu_row_does() {
    use crate::tui_hit_map::{
        GlobalChromeAction, HitLayer, HitMapBuilder, InteractionSpec, InteractionTarget,
        PrimaryContract,
    };
    use ratatui::layout::Rect;
    for (update, outcome, notice) in [
        (Some(UpdateSwitch::Leave), DispatchOutcome::Exit, None),
        (
            Some(UpdateSwitch::SessionWaiting {
                wait: crate::update_status::SessionWait::Other,
                moves_itself: false,
            }),
            DispatchOutcome::Continue,
            Some(crate::client_view::Notice::SessionUpdateWaiting {
                wait: crate::update_status::SessionWait::Other,
                moves_itself: false,
            }),
        ),
        (
            None,
            DispatchOutcome::Continue,
            Some(crate::client_view::Notice::UpdateUnavailable),
        ),
    ] {
        let mut port = Port::new(MenuAction::Update);
        port.update = update.map(|switch| (switch, 0));
        let mut dispatcher = InputDispatcher::default();
        let mut view = ClientView::new(120);
        dispatcher.set_pointer_capture(&mut view, &mut port, true);
        let control = Rect::new(13, 39, 10, 1);
        let mut hits = HitMapBuilder::new();
        hits.record_interaction(
            HitLayer::Chrome,
            control,
            control,
            InteractionTarget::GlobalChrome(GlobalChromeAction::Update),
            InteractionSpec::enabled(PrimaryContract::ActivateOnRelease),
        );
        dispatcher.publish_hit_map(hits.finish());
        dispatch_all(&mut dispatcher, &mut view, &mut port, b"\x1b[<0;16;40M");
        let released = dispatcher
            .dispatch(
                &mut view,
                b"\x1b[<0;16;40m",
                &mut port,
                Instant::now(),
                |_, _| Ok::<bool, io::Error>(false),
                &mut |_| Ok(()),
            )
            .unwrap();
        assert_eq!(released, outcome, "{update:?}");
        assert_eq!(view.notice(), notice, "{update:?}");
        assert_eq!(
            port.update.map(|(_, runs)| runs),
            update.map(|_| 1),
            "{update:?}"
        );
        assert!(forwarded_bytes(&port.calls).is_empty(), "{update:?}");
    }
}

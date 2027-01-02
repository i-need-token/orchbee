//! "Don't ask again" in the questions before a close, painted and answered as a person does.

use super::super::settings::test_support::settings_snapshot;
use super::super::*;
use super::ready::ready_ui;
use crate::client_view::{ClientKey, ClientView};
use crate::confirmation_control::ConfirmationControl;
use crate::tui_hit_map::{HitMapBuilder, HitTarget};
use crate::{localization::Locale, tui_theme::Theme};
use orchbee_workbench_protocol::{SettingPath, SettingScalar, UserSettingsValues};
use ratatui::{Terminal, backend::TestBackend};

/// Paints the whole window and returns whether the open question showed its box.
fn paint(ui: &mut WorkbenchClientUi, (width, height): (u16, u16)) -> bool {
    let mut hits = HitMapBuilder::new();
    let mut receipt = None;
    Terminal::new(TestBackend::new(width, height))
        .unwrap()
        .draw(|frame| {
            receipt = Some(crate::tui_render::render_terminal_shell(
                frame,
                &ClientView::new(width),
                Locale::EnUs,
                Some(ui.view()),
                &Theme::terminal_native(),
                &mut hits,
            ));
        })
        .unwrap();
    ui.after_close_draw(receipt.unwrap());
    let map = hits.finish();
    (0..height)
        .flat_map(|y| (0..width).map(move |x| (x, y)))
        .any(|(x, y)| {
            matches!(
                map.hit_target_at(x, y),
                Some(HitTarget::TabClose { control, .. } | HitTarget::PanelClose { control, .. })
                    if *control == ConfirmationControl::Choice
            )
        })
}

/// A tick turns the setting off with the close it was given with: neither Cancel nor a close
/// without it changes anything. This Client has no way to write its settings, so a write it tries
/// shows as the notice that it failed.
#[test]
fn dont_ask_again_counts_only_with_the_close_it_was_ticked_in() {
    use ClientKey::{Enter, Escape, Plain, Tab};
    let mut asking = settings_snapshot(1, &UserSettingsValues::default());
    asking.values.insert(
        SettingPath::parse("terminal.confirm_close").unwrap(),
        Some(SettingScalar::Boolean(true)),
    );
    for action in [ClientAction::RequestCloseTab, ClientAction::ClosePanel] {
        for (keys, closes, stops_asking) in [
            (vec![Tab, Plain(' '), Escape], false, false),
            (vec![Enter], true, false),
            (vec![Tab, Plain(' '), Tab, Tab, Enter], true, true),
        ] {
            let (mut ui, mailbox, _, _) = ready_ui();
            ui.settings.editor.observe(&asking);
            ui.apply_client_action(action.clone());
            assert!(paint(&mut ui, (80, 24)), "{action:?} offers the box");
            for key in &keys {
                assert!(ui.capture_confirmation_key(*key));
            }
            let sent = mailbox.try_recv().unwrap().is_some();
            assert_eq!(sent, closes, "{action:?} {keys:?}");
            let tried = ui.settings.notice().is_some();
            assert_eq!(tried, stops_asking, "{action:?} {keys:?}");
        }

        // The window gets lower until it has no room for the box, and still asks.
        let (mut ui, mailbox, _, _) = ready_ui();
        ui.settings.editor.observe(&asking);
        ui.apply_client_action(action.clone());
        assert!((1..24).rev().any(|height| !paint(&mut ui, (80, height))));
        assert!(ui.capture_confirmation_key(Enter));
        assert!(mailbox.try_recv().unwrap().is_some(), "{action:?}");
    }
}

//! Paints the Peek box a clicked web address opened: the address without its query and fragment,
//! with the machine the page would run on unless both it and its Workspace are this computer, why
//! only Orchbee opens an address local to a remote machine, that pages show only in Desktop, what
//! a key that left the box open says, and its keys, the exit first; Desktop's is disabled while no
//! Desktop window is open. The keys that do not fit the window go from the last. It returns
//! token-bound geometry and presentation evidence and performs no effect.

use super::machine_marks::Mark;
use super::modal::{
    Dialog, DialogClass, DialogFooter, DialogRow, DialogTargets, dialog_layout, modal_key_label,
    paint_dialog,
};
use crate::client_view::{Binding, ClientView, KeyCode, Modifiers};
use crate::localization::{Locale, PeekHint};
use crate::peek_box::{PeekBrowser, PeekCard, PeekStatus, PeekToken};
use crate::tui_hit_map::{HitMapBuilder, HitTarget};
use crate::tui_presentation::ModalPresentation;
use crate::tui_render::controls::{KeyHint, measure_overlay_hints};
use crate::tui_theme::{Role, Theme};
use ratatui::{Frame, layout::Rect};

/// The cells a dialog's frame and padding take beside its content.
const FRAME_CELLS: u16 = 6;

/// `desktop` says whether a Desktop window is open to show the page in its Peek.
pub(super) fn render(
    frame: &mut Frame<'_>,
    (locale, desktop): (Locale, bool),
    card: &PeekCard,
    client_view: &ClientView,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) -> (Rect, ModalPresentation<PeekToken>) {
    let mark = card.marked.then(|| Mark::of(client_view, &card.machine));
    let address = format!(
        "{}{}",
        card.url.without_query(),
        mark.as_ref().map(Mark::text).unwrap_or_default()
    );
    let mut rows = vec![DialogRow::Target(address.into())];
    if card.browser == PeekBrowser::Remote
        && let Some(mark) = &mark
    {
        rows.push(DialogRow::Context(
            locale.peek_remote_address(mark.name()).into(),
        ));
    }
    rows.push(DialogRow::Blank);
    rows.push(DialogRow::Prose(locale.web_card_desktop_only().into()));
    if let Some(status) = card.status {
        let role = match status {
            PeekStatus::Busy => Role::TextSecondary,
            PeekStatus::DesktopOpening => Role::StatusPending,
            PeekStatus::NoBrowser
            | PeekStatus::DesktopBusy
            | PeekStatus::NoDesktop
            | PeekStatus::DesktopFailed => Role::StatusWarning,
        };
        rows.push(DialogRow::Status(locale.peek_status(status).into(), role));
    }
    let key = |code| modal_key_label(theme, &Binding::new(code, Modifiers::NONE));
    let keys = [
        (key(KeyCode::Esc), PeekHint::Close),
        (key(KeyCode::Enter), PeekHint::Beside),
        (key(KeyCode::Char('f')), PeekHint::Float),
        (key(KeyCode::Char('t')), PeekHint::NewTab),
        (key(KeyCode::Char('d')), PeekHint::Desktop),
        (key(KeyCode::Char('b')), PeekHint::Browser),
    ];
    let mut hints = keys
        .iter()
        .filter(|(_, hint)| *hint != PeekHint::Browser || card.browser == PeekBrowser::Available)
        .map(|(key, hint)| {
            if *hint == PeekHint::Desktop && !desktop {
                KeyHint::disabled(key, locale.peek_hint(*hint))
            } else {
                KeyHint::new(key, locale.peek_hint(*hint))
            }
        })
        .collect::<Vec<_>>();
    let room = usize::from(frame.area().width.saturating_sub(FRAME_CELLS));
    while hints.len() > 1 && measure_overlay_hints(&hints, theme).is_none_or(|width| width > room) {
        hints.pop();
    }
    let dialog = Dialog {
        title: locale.peek_title(),
        class: DialogClass::Medium,
        rows,
        footer: DialogFooter::Hints(&hints),
    };
    let Some(layout) = dialog_layout(frame.area(), &dialog, theme) else {
        return (Rect::default(), ModalPresentation::NotPresented);
    };
    paint_dialog(
        frame,
        &dialog,
        &layout,
        &DialogTargets {
            close: HitTarget::Peek(card.token),
            actions: &[],
            // Closing the box loses nothing: the link is still in the terminal.
            dismiss_outside: true,
            scroll: None,
        },
        theme,
        hits,
    );
    (layout.area, ModalPresentation::Presented(card.token))
}

//! Paints the notice of a task refused because a person disconnected the machine it needs: the
//! task as its title, which machine is disconnected, how to connect it, and Close. Every control
//! it records closes it, and a press outside closes it too, since it loses nothing.

use super::controls::ActionKind;
use super::modal::{
    Dialog, DialogClass, DialogFooter, DialogRow, DialogTargets, ModalAction, dialog_layout,
    modal_key_label, paint_dialog,
};
use crate::client_view::{Binding, KeyCode, Modifiers};
use crate::localization::Locale;
use crate::machine_picker::RefusalNotice;
use crate::terminal_text::sanitize_terminal_text;
use crate::tui_hit_map::{HitMapBuilder, HitTarget};
use crate::tui_theme::{Role, Theme};
use ratatui::{Frame, widgets::Clear};

/// Paints `notice` over the whole viewport for the machine named `name`, none where the Client
/// could not tell which. A window that cannot hold it shows the TUI's size notice instead.
pub(super) fn render(
    frame: &mut Frame<'_>,
    notice: &RefusalNotice,
    name: Option<&str>,
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) {
    let refused = notice.refusal.refused;
    let name = name.map(sanitize_terminal_text);
    let enter = modal_key_label(theme, &Binding::new(KeyCode::Enter, Modifiers::NONE));
    let close = [
        ModalAction::new(locale.machine_refusal_close(), ActionKind::Primary, true)
            .with_shortcut(&enter)
            .focused(true),
    ];
    let target = HitTarget::MachineRefusal {
        token: notice.token,
    };
    let dialog = Dialog {
        title: locale.machine_refusal_title(refused),
        class: DialogClass::Narrow,
        rows: vec![
            DialogRow::Whole {
                text: locale
                    .machine_refusal_sentence(refused, name.as_deref())
                    .into(),
                role: Role::TextPrimary,
                widen: false,
            },
            DialogRow::Whole {
                text: locale.machine_refusal_connect().into(),
                role: Role::TextSecondary,
                widen: false,
            },
        ],
        footer: DialogFooter::Actions(&close),
    };
    let targets = DialogTargets {
        close: target.clone(),
        actions: &[target],
        // A notice loses nothing, so a press outside closes it like `[x]`.
        dismiss_outside: true,
        scroll: None,
    };
    let viewport = frame.area();
    let Some(layout) = dialog_layout(viewport, &dialog, theme) else {
        // The notice still owns every key and press; enlarging the window shows it again.
        hits.start_modal();
        frame.render_widget(Clear, viewport);
        super::render_too_small_notice(frame, viewport, locale.shell(), theme);
        return;
    };
    paint_dialog(frame, &dialog, &layout, &targets, theme, hits);
}

//! Paints a close question: what it names and warns of, as its owner resolved it, then its box
//! "Don't ask again" and its two buttons. It records only the controls its owner's target names,
//! and neither decides nor closes anything.

use super::controls::ActionKind;
use super::modal::{
    ChoiceBox, Dialog, DialogClass, DialogFooter, DialogRow, DialogTargets, ModalAction,
    dialog_layout, modal_key_label, paint_dialog,
};
use crate::action_projection::ActionTone;
use crate::client_view::{Binding, KeyCode, Modifiers};
use crate::confirmation_control::{CloseControls, ConfirmationControl};
use crate::localization::Locale;
use crate::tui_hit_map::{HitMapBuilder, HitTarget};
use crate::tui_theme::Theme;
use ratatui::{Frame, layout::Rect};

/// One question as its owner resolved it.
pub(super) struct CloseQuestion<'a> {
    pub(super) title: &'a str,
    /// What it names and warns of.
    pub(super) rows: &'a dyn Fn() -> Vec<DialogRow<'a>>,
    pub(super) controls: CloseControls,
    /// What a press on one of its controls means.
    pub(super) target: &'a dyn Fn(ConfirmationControl) -> HitTarget,
}

/// What a frame showed of a question.
pub(super) struct CloseQuestionDraw {
    pub(super) area: Rect,
    /// Whether it showed the question's box.
    pub(super) boxed: bool,
}

/// Paints `question` over the whole viewport; a window too low for its box shows it without one.
/// `None` means that the window holds neither, and nothing was painted.
pub(super) fn paint(
    frame: &mut Frame<'_>,
    question: &CloseQuestion<'_>,
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) -> Option<CloseQuestionDraw> {
    let target = question.target;
    let escape = modal_key_label(theme, &Binding::new(KeyCode::Esc, Modifiers::NONE));
    let enter = modal_key_label(theme, &Binding::new(KeyCode::Enter, Modifiers::NONE));
    for controls in [question.controls, question.controls.without_box()] {
        let mut rows = (question.rows)();
        if let Some(ticked) = controls.stop_asking {
            rows.extend([
                DialogRow::Blank,
                DialogRow::Choice(Box::new(ChoiceBox {
                    label: locale.close_stop_asking().into(),
                    ticked,
                    focused: controls.focus == ConfirmationControl::Choice,
                    offered: true,
                    target: target(ConfirmationControl::Choice),
                })),
                DialogRow::Help(Some(locale.close_stop_asking_effect().into())),
            ]);
        }
        let confirms = controls.focus == ConfirmationControl::Confirm;
        // A close ends its terminals or discards their output.
        let close = ModalAction::new(locale.close_confirm_label(), ActionKind::Primary, true)
            .with_tone(ActionTone::Destructive)
            .focused(confirms);
        let actions = [
            ModalAction::new(locale.close_cancel_label(), ActionKind::Secondary, true)
                .with_shortcut(&escape)
                .focused(controls.focus == ConfirmationControl::Cancel),
            // It carries Enter only while it holds the keys, as it does when the question opens.
            if confirms {
                close.with_shortcut(&enter)
            } else {
                close
            },
        ];
        let dialog = Dialog {
            title: question.title,
            class: DialogClass::Narrow,
            rows,
            footer: DialogFooter::Actions(&actions),
        };
        let Some(layout) = dialog_layout(frame.area(), &dialog, theme) else {
            continue;
        };
        paint_dialog(
            frame,
            &dialog,
            &layout,
            &DialogTargets {
                close: target(ConfirmationControl::Cancel),
                actions: &[
                    target(ConfirmationControl::Cancel),
                    target(ConfirmationControl::Confirm),
                ],
                dismiss_outside: false,
                scroll: None,
            },
            theme,
            hits,
        );
        return Some(CloseQuestionDraw {
            area: layout.area,
            boxed: controls.stop_asking.is_some(),
        });
    }
    None
}

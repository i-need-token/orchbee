//! Paints the question before a service or process of a Ports & Processes page ends, as every
//! destructive confirmation is painted, and returns the proof that this exact question was drawn.

use super::modal::{
    Dialog, DialogClass, DialogFooter, DialogRow, DialogTargets, ModalAction, dialog_layout,
    modal_key_label, paint_dialog,
};
use crate::client_view::{Binding, KeyCode, Modifiers};
use crate::localization::{EndedWith, Locale, processes_act};
use crate::processes_page::values::Act;
use crate::processes_page::{Ending, EndsWith, Question, QuestionToken};
use crate::terminal_text::{sanitize_terminal_text, truncate_display};
use crate::tui_hit_map::{HitMapBuilder, HitTarget};
use crate::tui_presentation::ModalPresentation;
use crate::tui_theme::{Role, Theme};
use ratatui::{Frame, layout::Rect};
use std::borrow::Cow;

/// The most cells of a name in the question: enough to know it, and few enough that a small window
/// has room for the sentence around it.
const NAME: usize = 36;

/// Returns the cells it covers, and whether the window had room for it.
pub(super) fn render(
    frame: &mut Frame<'_>,
    locale: Locale,
    question: &Question,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) -> (Rect, ModalPresentation<QuestionToken>) {
    let name = |name: &str| {
        let name = sanitize_terminal_text(name);
        truncate_display(&name, NAME, theme.glyphs.ellipsis)
    };
    let (title, says, more, act) = match &question.ending {
        Ending::Service { command, terminal } => (
            locale.stop_service_title().to_owned(),
            locale
                .stop_service_text(&name(command), &name(terminal))
                .into(),
            None,
            Act::Stop,
        ),
        Ending::Process {
            program,
            terminal,
            workspace,
            with,
        } => {
            let (terminal, workspace) = (name(terminal), name(workspace));
            let (says, more) = locale.end_process_text(match with {
                EndsWith::Nothing => EndedWith::Nothing {
                    terminal: &terminal,
                    workspace: &workspace,
                },
                EndsWith::Terminal => EndedWith::Terminal(&terminal),
                EndsWith::Agent => EndedWith::Agent,
            });
            (
                locale.end_process_title(&name(program)),
                says,
                more,
                Act::EndProcess,
            )
        }
    };
    // What ends stands at a sentence's end, so no sentence is cut.
    let whole = |text: Cow<'static, str>| DialogRow::Whole {
        text,
        role: Role::TextPrimary,
        widen: false,
    };
    let escape = modal_key_label(theme, &Binding::new(KeyCode::Esc, Modifiers::NONE));
    let confirm = modal_key_label(theme, &Binding::new(KeyCode::Enter, Modifiers::NONE));
    let actions = [
        ModalAction::new(
            locale.panel_close_cancel_label(),
            super::controls::ActionKind::Secondary,
            true,
        )
        .with_shortcut(&escape),
        ModalAction::new(
            locale.words(processes_act(act)),
            super::controls::ActionKind::Primary,
            true,
        )
        .with_shortcut(&confirm)
        .with_tone(crate::action_projection::ActionTone::Destructive)
        .focused(true),
    ];
    let dialog = Dialog {
        title: &title,
        class: DialogClass::Narrow,
        rows: [Some(says), more.map(Cow::from)]
            .into_iter()
            .flatten()
            .map(whole)
            .collect(),
        footer: DialogFooter::Actions(&actions),
    };
    let Some(layout) = dialog_layout(frame.area(), &dialog, theme) else {
        return (Rect::default(), ModalPresentation::NotPresented);
    };
    let target = |confirm| HitTarget::EndQuestion {
        token: question.token,
        confirm,
    };
    paint_dialog(
        frame,
        &dialog,
        &layout,
        &DialogTargets {
            close: target(false),
            actions: &[target(false), target(true)],
            dismiss_outside: false,
            scroll: None,
        },
        theme,
        hits,
    );
    (layout.area, ModalPresentation::Presented(question.token))
}

//! Paints the question a terminal's restart on another machine asks before it stops a program, and
//! the one Restart terminals… asks before the terminals left on older Terminal Hosts restart here.
//! It records only the controls tied to its token, and neither reads what runs nor moves anything.

use super::controls::ActionKind;
use super::modal::{
    Dialog, DialogClass, DialogFooter, DialogRow, DialogTargets, ModalAction, dialog_layout,
    modal_key_label, paint_dialog,
};
use crate::action_projection::ActionTone;
use crate::client_view::{Binding, KeyCode, Modifiers};
use crate::localization::{Locale, display_name};
use crate::machine_change::{LeftName, Name, Stops};
use crate::machine_picker::MoveConfirmation;
use crate::terminal_text::sanitize_terminal_text;
use crate::tui_hit_map::{HitMapBuilder, HitTarget};
use crate::tui_theme::{Role, Theme};
use ratatui::{Frame, widgets::Clear};

/// The most names the restart of terminals left on older Hosts lists; a row counts the rest.
const LEFT_NAMES: usize = 8;

/// Paints `confirmation` over the whole viewport, and says whether the whole question was shown.
/// It looks and answers as the close-Workspace confirmation does; a window that cannot hold it
/// shows the TUI's size notice instead.
pub(super) fn render(
    frame: &mut Frame<'_>,
    confirmation: &MoveConfirmation,
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) -> bool {
    let question = &confirmation.question;
    if let Stops::Left { names, version } = &question.stops {
        let (title, rows) = left_question(names, version, locale, theme);
        return paint(
            frame,
            confirmation,
            &title,
            rows,
            locale.host_replacement_confirm(),
            locale,
            theme,
            hits,
        );
    }
    // An Agent by its name, else a title that names a program Orchbee knows; the rest are counted.
    let names: Vec<String> = match &question.stops {
        Stops::Busy { names, .. } => names
            .iter()
            .filter_map(|name| match name {
                Name::Agent(name) | Name::Shown(name) => {
                    Some(sanitize_terminal_text(name).into_owned())
                }
                Name::Title(title) => display_name(&sanitize_terminal_text(title), locale),
            })
            .collect(),
        Stops::Unread | Stops::Left { .. } => Vec::new(),
    };
    let to = sanitize_terminal_text(&question.to);
    // What stops is read whole before the primary button acts: the one program the terminal
    // stops, by name where it is known.
    let title = locale.machine_restart_title(&to);
    let rows = vec![
        DialogRow::Whole {
            text: locale
                .machine_restart_sentence(names.first().map(String::as_str))
                .into(),
            role: Role::TextPrimary,
            widen: false,
        },
        DialogRow::Prose(locale.machine_move_files().into()),
    ];
    paint(
        frame,
        confirmation,
        &title,
        rows,
        locale.machine_restart_confirm(),
        locale,
        theme,
        hits,
    )
}

/// The title and rows of the restart of the terminals `names` names on `version`: the terminals
/// by name, a Tab's label before the name its Panel shows, then what the restart does, read whole
/// before Restart acts.
fn left_question(
    names: &[LeftName],
    version: &str,
    locale: Locale,
    theme: &Theme,
) -> (String, Vec<DialogRow<'static>>) {
    let mut rows: Vec<DialogRow<'static>> = names
        .iter()
        .take(LEFT_NAMES)
        .map(|name| {
            let tab = sanitize_terminal_text(&name.tab);
            let text = match &name.terminal {
                Some(terminal) => format!(
                    "{tab} {} {}",
                    theme.glyphs.middle_dot,
                    sanitize_terminal_text(terminal)
                ),
                None => tab.into_owned(),
            };
            DialogRow::Target(text.into())
        })
        .collect();
    if names.len() > LEFT_NAMES {
        rows.push(DialogRow::Context(
            locale.left_restart_more(names.len() - LEFT_NAMES).into(),
        ));
    }
    rows.push(DialogRow::Blank);
    rows.extend(
        locale
            .left_restart_sentences(&sanitize_terminal_text(version))
            .into_iter()
            .map(|sentence| DialogRow::Whole {
                text: sentence.into(),
                role: Role::TextPrimary,
                widen: false,
            }),
    );
    (locale.left_restart_title(names.len()), rows)
}

/// Paints the question titled `title` with `rows` and the destructive `confirm` button, as the
/// close-Workspace confirmation looks and answers.
#[expect(
    clippy::too_many_arguments,
    reason = "the question's own text beside the frame, theme and hit map every dialog paints with"
)]
fn paint(
    frame: &mut Frame<'_>,
    confirmation: &MoveConfirmation,
    title: &str,
    rows: Vec<DialogRow<'_>>,
    confirm: &str,
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) -> bool {
    let escape = modal_key_label(theme, &Binding::new(KeyCode::Esc, Modifiers::NONE));
    let enter = modal_key_label(theme, &Binding::new(KeyCode::Enter, Modifiers::NONE));
    let actions = [
        ModalAction::new(
            locale.workspace_close_cancel_label(),
            ActionKind::Secondary,
            true,
        )
        .with_shortcut(&escape),
        ModalAction::new(confirm, ActionKind::Primary, true)
            .with_shortcut(&enter)
            .with_tone(ActionTone::Destructive)
            .focused(true),
    ];
    let dialog = Dialog {
        title,
        class: DialogClass::Narrow,
        rows,
        footer: DialogFooter::Actions(&actions),
    };
    let target = |confirm| HitTarget::MachineMove {
        token: confirmation.token,
        confirm,
    };
    let targets = DialogTargets {
        close: target(false),
        actions: &[target(false), target(true)],
        dismiss_outside: false,
        scroll: None,
    };
    let viewport = frame.area();
    let Some(layout) = dialog_layout(viewport, &dialog, theme) else {
        // The question still owns every key and press; enlarging the window shows it again.
        hits.start_modal();
        frame.render_widget(Clear, viewport);
        super::render_too_small_notice(frame, viewport, locale.shell(), theme);
        return false;
    };
    paint_dialog(frame, &dialog, &layout, &targets, theme, hits);
    true
}

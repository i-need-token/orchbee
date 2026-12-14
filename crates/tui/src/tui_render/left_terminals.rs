//! Paints the list of the terminals the Session's moves left on older Terminal Hosts: what happens
//! to them and what a restart does, then each terminal as the sidebar shows it, its mark, name and
//! Workspace over its Agent and state, or its restart, with Go to and Restart beside it, then
//! Restart All beside more than one row, and Close. It records only the buttons tied to its token,
//! and neither restarts nor moves anything.

use super::controls::{ActionKind, PointerPresentation, action_rect};
use super::modal::{
    Dialog, DialogClass, DialogFooter, DialogRow, DialogTargets, ModalAction, dialog_layout,
    modal_key_label, paint_dialog, paint_modal_action,
};
use crate::client_view::{Binding, KeyCode, Modifiers};
use crate::localization::Locale;
use crate::machine_change::{LeftRestart, LeftRow};
use crate::machine_picker::{
    LeftControl, LeftTerminalsList, restart_all_enabled, restart_all_offered,
};
use crate::terminal_text::{display_width, sanitize_terminal_text, truncate_display};
use crate::tui_hit_map::{HitMapBuilder, HitTarget, ListScrollTarget};
use crate::tui_theme::{Role, Theme};
use ratatui::{
    Frame,
    layout::Rect,
    text::{Line, Span},
    widgets::{Clear, Paragraph},
};

/// The rows before the list: the description and one blank row.
const LIST: usize = 2;
/// The cells before a row's name: its mark and one blank.
const INDENT: u16 = 2;

/// Paints `shown` over the whole viewport from its first row shown, and answers that row and how
/// many rows had room once the whole list showed. A window that cannot hold it shows the TUI's size
/// notice instead.
pub(super) fn render(
    frame: &mut Frame<'_>,
    shown: &LeftTerminalsList,
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) -> Option<(usize, usize)> {
    let target = |control| HitTarget::LeftTerminals {
        token: shown.token,
        control,
    };
    let rows = &shown.list.rows;
    let go_to = locale.left_list_go_to();
    let restart = locale.left_list_restart();
    let buttons = buttons_width(go_to, restart, theme);
    let width = rows
        .iter()
        .map(|row| row_width(row, buttons, locale))
        .max()
        .unwrap_or(0);
    let letter = modal_key_label(theme, &Binding::new(KeyCode::Char('a'), Modifiers::NONE));
    let enter = modal_key_label(theme, &Binding::new(KeyCode::Enter, Modifiers::NONE));
    let close = ModalAction::new(locale.left_list_close(), ActionKind::Primary, true)
        .with_shortcut(&enter)
        .focused(shown.focus == LeftControl::Close);
    // A single row's own Restart does all Restart All would.
    let (actions, controls) = if restart_all_offered(&shown.list) {
        let restart_all = ModalAction::new(
            locale.left_list_restart_all(),
            ActionKind::Secondary,
            restart_all_enabled(&shown.list),
        )
        .with_shortcut(&letter)
        .focused(shown.focus == LeftControl::RestartAll);
        (
            vec![restart_all, close],
            vec![target(LeftControl::RestartAll), target(LeftControl::Close)],
        )
    } else {
        (vec![close], vec![target(LeftControl::Close)])
    };
    let dialog = Dialog {
        title: locale.left_list_title(),
        class: DialogClass::Medium,
        rows: vec![
            DialogRow::Prose(locale.left_list_description().into()),
            DialogRow::Blank,
            DialogRow::List {
                len: rows.len().saturating_mul(2),
                width,
            },
        ],
        footer: DialogFooter::Actions(&actions),
    };
    let viewport = frame.area();
    let layout = dialog_layout(viewport, &dialog, theme);
    let Some((layout, list)) = layout.and_then(|layout| {
        let list = layout.row(LIST)?;
        (list.height >= 2).then_some((layout, list))
    }) else {
        // The list still owns every key and press; enlarging the window shows it again.
        hits.start_modal();
        frame.render_widget(Clear, viewport);
        super::render_too_small_notice(frame, viewport, locale.shell(), theme);
        return None;
    };
    // The rows that fit from the first row shown, which the keyboard's focus and the wheel move; a
    // list that shrank shows its last rows.
    let capacity = usize::from(list.height / 2);
    let start = shown.top.min(rows.len().saturating_sub(capacity));
    paint_dialog(
        frame,
        &dialog,
        &layout,
        &DialogTargets {
            close: target(LeftControl::Close),
            actions: &controls,
            // A press outside loses nothing: a restart already asked for goes on.
            dismiss_outside: true,
            scroll: (rows.len() > capacity).then_some(HitTarget::ListScroll(
                ListScrollTarget::LeftTerminals {
                    token: shown.token,
                    top: start,
                },
            )),
        },
        theme,
        hits,
    );
    for (offset, row) in rows.iter().skip(start).take(capacity).enumerate() {
        let Ok(offset) = u16::try_from(offset * 2) else {
            break;
        };
        let area = Rect::new(list.x, list.y + offset, list.width, 2);
        paint_row(
            frame,
            area,
            row,
            shown,
            (go_to, restart),
            locale,
            theme,
            hits,
        );
    }
    Some((start, capacity))
}

/// The width Go to and Restart take together, with the blank between them.
fn buttons_width(go_to: &str, restart: &str, theme: &Theme) -> u16 {
    [go_to, restart]
        .into_iter()
        .map(|label| {
            let action = ModalAction::new(label, ActionKind::Auxiliary, true);
            let unbounded = Rect::new(0, 0, u16::MAX, 1);
            action_rect(
                unbounded,
                unbounded,
                action.spec(PointerPresentation::Rest),
                theme,
            )
            .map_or(0, |rect| rect.width)
        })
        .sum::<u16>()
        .saturating_add(1)
}

/// The width `row` takes whole: its first line's names and buttons, or its second line.
fn row_width(row: &LeftRow, buttons: u16, locale: Locale) -> u16 {
    let names = display_width(&sanitize_terminal_text(&row.name))
        + 2
        + display_width(&sanitize_terminal_text(&row.workspace));
    let first = usize::from(INDENT) + names + 1 + usize::from(buttons);
    let second = usize::from(INDENT) + display_width(&detail(row, locale).0);
    u16::try_from(first.max(second)).unwrap_or(u16::MAX)
}

/// What a row's second line says, in its role: a restart under way or one that failed, else the
/// Agent and its state as the sidebar words them; nothing for a terminal that runs no Agent.
fn detail(row: &LeftRow, locale: Locale) -> (String, Role) {
    match (row.restart, &row.agent) {
        (LeftRestart::Restarting, _) => (
            locale.left_list_restarting().to_owned(),
            Role::StatusPending,
        ),
        (LeftRestart::Failed, _) => (
            locale.left_list_restart_failed().to_owned(),
            Role::StatusError,
        ),
        (LeftRestart::Idle, Some(agent)) => (
            format!(
                "{} · {}",
                sanitize_terminal_text(&agent.name),
                sanitize_terminal_text(&agent.state_label)
            ),
            Role::TextSecondary,
        ),
        (LeftRestart::Idle, None) => (String::new(), Role::TextSecondary),
    }
}

/// Paints one row over its two lines of `area`: the mark, the name and the Workspace, which gives
/// way first, with Go to and Restart at the end, over the row's detail.
#[expect(
    clippy::too_many_arguments,
    reason = "the row's own facts beside the frame, theme and hit map every painted control takes"
)]
fn paint_row(
    frame: &mut Frame<'_>,
    area: Rect,
    row: &LeftRow,
    shown: &LeftTerminalsList,
    (go_to, restart): (&str, &str),
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) {
    let target = |control| HitTarget::LeftTerminals {
        token: shown.token,
        control,
    };
    let go_to_control = LeftControl::GoTo(row.terminal.clone());
    let restart_control = LeftControl::Restart(row.terminal.clone());
    let restartable = row.restart != LeftRestart::Restarting;
    let actions = [
        (
            ModalAction::new(go_to, ActionKind::Auxiliary, true)
                .focused(shown.focus == go_to_control),
            go_to_control,
        ),
        (
            ModalAction::new(restart, ActionKind::Auxiliary, restartable)
                .focused(shown.focus == restart_control),
            restart_control,
        ),
    ];
    let unbounded = Rect::new(0, 0, u16::MAX, 1);
    let widths: Vec<u16> = actions
        .iter()
        .map(|(action, _)| {
            action_rect(
                unbounded,
                unbounded,
                action.spec(PointerPresentation::Rest),
                theme,
            )
            .map_or(0, |rect| rect.width)
        })
        .collect();
    let buttons = widths.iter().sum::<u16>().saturating_add(1);
    // The buttons keep their place; the names take what is left, the Workspace first giving way.
    let text_x = area.x + INDENT;
    let buttons_x = area.right().saturating_sub(buttons).max(text_x);
    let names_width = usize::from(buttons_x.saturating_sub(text_x).saturating_sub(1));
    let (mark, mark_role) = match &row.agent {
        Some(agent) => (
            theme.agent_glyph(agent.state),
            Theme::agent_role(agent.state),
        ),
        None => (theme.glyphs.terminal_mark, Role::TextSecondary),
    };
    frame.render_widget(
        Paragraph::new(Span::styled(mark, theme.style(mark_role))),
        Rect::new(area.x, area.y, 1, 1),
    );
    let ellipsis = theme.glyphs.ellipsis;
    let name = truncate_display(&sanitize_terminal_text(&row.name), names_width, ellipsis);
    let rest = names_width.saturating_sub(display_width(&name) + 2);
    let workspace = truncate_display(&sanitize_terminal_text(&row.workspace), rest, ellipsis);
    let mut names = vec![Span::styled(name, theme.style(Role::TextPrimary))];
    if rest > display_width(ellipsis) {
        names.push(Span::raw("  "));
        names.push(Span::styled(workspace, theme.style(Role::TextSecondary)));
    }
    frame.render_widget(
        Paragraph::new(Line::from(names)),
        Rect::new(text_x, area.y, u16::try_from(names_width).unwrap_or(0), 1),
    );
    let (text, role) = detail(row, locale);
    let detail_width = area.right().saturating_sub(text_x);
    frame.render_widget(
        Paragraph::new(Span::styled(
            truncate_display(&text, usize::from(detail_width), ellipsis),
            theme.style(role),
        )),
        Rect::new(text_x, area.y + 1, detail_width, 1),
    );
    let mut x = buttons_x;
    for ((action, control), width) in actions.into_iter().zip(widths) {
        let rect = Rect::new(x, area.y, width, 1);
        if width == 0 || rect.right() > area.right() {
            break;
        }
        paint_modal_action(
            frame,
            Rect::new(x, area.y, area.right() - x, 1),
            rect,
            action,
            target(control),
            theme,
            hits,
        );
        x = rect.right() + 1;
    }
}

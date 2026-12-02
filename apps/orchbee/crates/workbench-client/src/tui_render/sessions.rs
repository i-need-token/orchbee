//! Paints the Session switcher: its centered menu with the search field, the Sessions and New
//! Session…, a row's actions beside it, the starting point list, the New Session, Rename, Stop
//! and Delete dialogs, the switcher control on the sidebar or the Tab strip, and the stopped
//! Session's page with its Start. It reads the switcher's state and publishes typed targets;
//! every change is the switcher's.

use super::controls::{
    ActionKind, ActionSpec, Availability, CheckedState, ControlSurface, CurrentState, FocusState,
    InteractionState, NavigationState, OperationState, PointerPresentation, RowContentBand,
    RowFocusCue, RowTracks, paint_row_interaction, render_action,
};
use super::modal::{
    Dialog, DialogClass, DialogFooter, DialogRow, DialogTargets, FieldTone, ModalAction,
    NAME_FIELD_WIDTH, dialog_layout, field_value_area, modal_key_label, paint_dialog, paint_field,
    pointer_presentation,
};
use super::{OverlayFrame, overlay_heading, overlay_surface};
use crate::action_projection::ActionTone;
use crate::client_view::sessions::{
    Answer, Confirm, Control, CreateField, CreateForm, Cursor, Menu, NameProblem, Page, Request,
    Row, RowAction, RowState, Switcher, row_actions,
};
use crate::client_view::{Binding, ClientView, KeyCode, Modifiers};
use crate::localization::Locale;
use crate::terminal_text::{display_width, sanitize_terminal_text, truncate_display};
use crate::tui_hit_map::{HitLayer, HitMapBuilder, HitTarget, InteractionAvailability};
use crate::tui_theme::{Role, Theme};
use ratatui::{
    Frame,
    layout::Rect,
    style::{Modifier, Style},
    text::{Line, Span, Text},
    widgets::Padding,
};

/// The menu's width range, frame included.
const MENU_WIDTH: (u16, u16) = (32, 44);
/// The narrowest a list may get in a narrower window before it gives way.
const MENU_MINIMUM_WIDTH: u16 = 20;
/// The most Session rows the menu shows before it scrolls.
const MENU_ROWS: usize = 12;
/// Frame, search, two dividers and New Session….
const MENU_CHROME: u16 = 6;
/// The widest the switcher control gets on the Tab strip.
const STRIP_CONTROL_WIDTH: u16 = 24;
/// The blank, the rule and the blank that follow the control on the Tab strip.
const STRIP_RULE: u16 = 3;
/// The Tab cells the strip keeps before the control gives way.
const STRIP_TABS: u16 = 16;

/// The label a row shows.
fn shown(row: &Row, locale: Locale) -> &str {
    Switcher::label(row, locale.sessions_default_label())
}

/// The word a row shows for a state that is not running, or for the switch it is opening.
fn state_word(row: &Row, opening: bool, locale: Locale) -> Option<&'static str> {
    if opening {
        return Some(locale.sessions_opening());
    }
    match row.state {
        RowState::Running => None,
        RowState::Starting => Some(locale.sessions_starting()),
        RowState::Stopping => Some(locale.sessions_stopping()),
        RowState::Stopped => Some(locale.sessions_stopped()),
    }
}

fn target(menu: &Menu, control: Control) -> HitTarget {
    HitTarget::Sessions {
        token: menu.token,
        control,
    }
}

fn width_of(text: &str) -> u16 {
    u16::try_from(display_width(text)).unwrap_or(u16::MAX)
}

/// Writes `text` from `x` within `width` cells, truncated with the theme's marker; the column
/// after it.
fn put(
    frame: &mut Frame<'_>,
    theme: &Theme,
    x: u16,
    y: u16,
    text: &str,
    width: u16,
    style: Style,
) -> u16 {
    if width == 0 {
        return x;
    }
    let text = truncate_display(
        &sanitize_terminal_text(text),
        usize::from(width),
        theme.glyphs.ellipsis,
    );
    frame
        .buffer_mut()
        .set_stringn(x, y, &text, usize::from(width), style)
        .0
}

/// A divider across a frame of `width` at `y`, joined to both sides.
fn divider(frame: &mut Frame<'_>, x: u16, y: u16, width: u16, theme: &Theme) {
    let middle = theme
        .corners
        .to_border_set()
        .horizontal_top
        .repeat(usize::from(width.saturating_sub(2)));
    frame.buffer_mut().set_stringn(
        x,
        y,
        format!("├{middle}┤"),
        usize::from(width),
        theme.style(Role::FrameUnfocused),
    );
}

/// A note on a frame's bottom edge, set like a heading on its top edge.
fn bottom_note(frame: &mut Frame<'_>, area: Rect, note: &str, theme: &Theme) {
    let note = truncate_display(
        &sanitize_terminal_text(note),
        usize::from(area.width.saturating_sub(4)),
        theme.glyphs.ellipsis,
    );
    let line = Line::from(vec![
        Span::styled(
            theme.corners.to_border_set().horizontal_bottom,
            theme.style(Role::FrameUnfocused),
        ),
        Span::raw(" "),
        Span::styled(note, theme.style(Role::TextSecondary)),
        Span::raw(" "),
    ]);
    frame.buffer_mut().set_line(
        area.x + 1,
        area.bottom().saturating_sub(1),
        &line,
        area.width.saturating_sub(2),
    );
}

/// One row of a switcher list inside its frame: the navigation marker, the check track when the
/// list has one, the label and the dot of a Session in the background whose Agent asks for the
/// person, the state word, and the trailing ▸ of a row with actions.
struct ListRow<'a> {
    label: &'a str,
    dot: bool,
    /// Whether the list reserves the check track, and whether this row is checked.
    checked: Option<bool>,
    state: Option<&'a str>,
    actions: bool,
    navigation: NavigationState,
    enabled: bool,
    danger: bool,
}

/// Paints `row` across the frame `area` at `y` under `pointer`; its extent once it fits.
fn paint_row(
    frame: &mut Frame<'_>,
    area: Rect,
    y: u16,
    row: &ListRow<'_>,
    pointer: PointerPresentation,
    theme: &Theme,
) -> Option<Rect> {
    let rect = Rect::new(area.x + 1, y, area.width.saturating_sub(2), 1);
    let label_x = rect.x + if row.checked.is_some() { 3 } else { 2 };
    // Content ends one blank cell before the frame.
    let mut limit = rect.right().saturating_sub(1);
    let mut bands = Vec::new();
    if row.actions {
        let x = limit.saturating_sub(1);
        let role =
            if row.navigation == NavigationState::None && pointer == PointerPresentation::Rest {
                Role::TextSecondary
            } else {
                Role::TextPrimary
            };
        put(
            frame,
            theme,
            x,
            y,
            theme.glyphs.disclosure_closed,
            1,
            theme.style(role),
        );
        bands.push(RowContentBand::semantic(Rect::new(x, y, 1, 1), role));
        limit = x.saturating_sub(1);
    }
    if let Some(state) = row.state {
        let width = width_of(state);
        if let Some(x) = limit
            .checked_sub(width)
            .filter(|&x| x > label_x.saturating_add(1))
        {
            put(
                frame,
                theme,
                x,
                y,
                state,
                width,
                theme.style(Role::TextSecondary),
            );
            bands.push(RowContentBand::semantic(
                Rect::new(x, y, width, 1),
                Role::TextSecondary,
            ));
            limit = x - 1;
        }
    }
    let role = if row.danger {
        Role::AccentDestructive
    } else {
        Role::TextPrimary
    };
    // The dot follows the label after one blank.
    let dot = if row.dot {
        1 + width_of(theme.glyphs.status_bullet)
    } else {
        0
    };
    let budget = limit
        .checked_sub(label_x)
        .and_then(|room| room.checked_sub(dot))
        .filter(|&budget| budget > 0)?;
    let end = put(
        frame,
        theme,
        label_x,
        y,
        row.label,
        budget,
        theme.style(role),
    );
    if row.dot {
        let width = dot - 1;
        put(
            frame,
            theme,
            end + 1,
            y,
            theme.glyphs.status_bullet,
            width,
            theme.style(Role::StatusUnread),
        );
        bands.push(RowContentBand::semantic(
            Rect::new(end + 1, y, width, 1),
            Role::StatusUnread,
        ));
    }
    let mut tracks = RowTracks::new(
        RowFocusCue::EnclosingFrame,
        Rect::new(label_x, y, budget, 1),
    )
    .with_primary_role(role)
    .with_provisional(Rect::new(rect.x, y, 1, 1));
    if row.checked.is_some() {
        tracks = tracks.with_checked(Rect::new(rect.x + 1, y, 1, 1), theme.glyphs.checked_marker);
    }
    let state = InteractionState::new(
        FocusState::Unfocused,
        pointer,
        row.navigation,
        CurrentState::NotCurrent,
        if row.checked == Some(true) {
            CheckedState::Checked
        } else {
            CheckedState::Unchecked
        },
        if row.enabled {
            Availability::Enabled
        } else {
            Availability::Disabled
        },
        OperationState::Idle,
    );
    paint_row_interaction(
        frame,
        rect,
        tracks,
        &bands,
        ControlSurface::Overlay,
        state,
        theme,
    )
}

const fn availability(enabled: bool) -> InteractionAvailability {
    if enabled {
        InteractionAvailability::Enabled
    } else {
        InteractionAvailability::Disabled
    }
}

/// The pointer state the previous frame presented for one of a row's targets.
fn pointer_on(hits: &HitMapBuilder, targets: &[(Rect, &HitTarget, bool)]) -> PointerPresentation {
    targets
        .iter()
        .map(|(rect, target, enabled)| {
            pointer_presentation(hits.projected_modal_pointer(
                HitLayer::Overlay,
                *rect,
                target,
                availability(*enabled),
            ))
        })
        .find(|pointer| *pointer != PointerPresentation::Rest)
        .unwrap_or(PointerPresentation::Rest)
}

fn record(hits: &mut HitMapBuilder, rect: Rect, target: HitTarget, enabled: bool) {
    hits.record_modal_control(HitLayer::Overlay, rect, target, availability(enabled));
}

/// `width` by `height` centered in `viewport`.
const fn centered(viewport: Rect, width: u16, height: u16) -> Rect {
    Rect::new(
        viewport.x + viewport.width.saturating_sub(width) / 2,
        viewport.y + viewport.height.saturating_sub(height) / 2,
        width,
        height,
    )
}

/// The first of `shown` rows that keeps the row at `anchor` in view.
fn first_row(anchor: Option<usize>, shown: usize, len: usize) -> usize {
    anchor
        .map_or(0, |anchor| (anchor + 1).saturating_sub(shown))
        .min(len.saturating_sub(shown))
}

/// The thumb on a list's right frame edge while it holds more rows than it shows.
fn scroll_thumb(
    frame: &mut Frame<'_>,
    x: u16,
    top: u16,
    (first, shown, len): (usize, usize, usize),
    theme: &Theme,
) {
    if len <= shown || shown == 0 {
        return;
    }
    let thumb = ((shown * shown + len / 2) / len).clamp(1, shown);
    let hidden = len - shown;
    let offset = (first * (shown - thumb) + hidden / 2) / hidden;
    for line in offset..offset + thumb {
        let Ok(line) = u16::try_from(line) else {
            return;
        };
        put(
            frame,
            theme,
            x,
            top + line,
            theme.glyphs.scrollbar_thumb,
            1,
            theme.style(Role::TextSecondary),
        );
    }
}

/// Paints the open page; the area it covers, or `None` when the window cannot hold it.
pub(crate) fn render(
    frame: &mut Frame<'_>,
    view: &ClientView,
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) -> Option<Rect> {
    let switcher = &view.sessions;
    let menu = switcher.menu()?;
    hits.start_modal();
    match &menu.page {
        Page::List => {
            paint_menu(frame, switcher, menu, None, locale, theme, hits).map(|(area, _)| area)
        }
        Page::Actions { name, cursor } => {
            let (area, rows) = paint_menu(frame, switcher, menu, Some(name), locale, theme, hits)?;
            let row = switcher.rows().iter().find(|row| row.name == *name)?;
            let y = rows
                .iter()
                .find(|(listed, _)| listed == name)
                .map_or(area.y + 3, |(_, y)| *y);
            let actions = paint_actions(frame, area, y, row, *cursor, menu, locale, theme, hits);
            Some(actions.map_or(area, |actions| area.union(actions)))
        }
        Page::StartingPoint { form, cursor } => {
            paint_starting_points(frame, switcher, menu, form, *cursor, locale, theme, hits)
        }
        Page::Create(form) => paint_create(frame, switcher, menu, form, locale, theme, hits),
        Page::Rename {
            name,
            field,
            failure,
        } => paint_rename(
            frame, switcher, menu, name, field, *failure, locale, theme, hits,
        ),
        Page::Confirm {
            kind,
            name,
            failure,
        } => paint_confirm(
            frame, switcher, menu, *kind, name, *failure, locale, theme, hits,
        ),
    }
}

/// The menu, and the line of each Session row it shows. `opened` names the row whose actions are
/// open: it keeps the selection without the marker, and the search field gives up the caret.
fn paint_menu(
    frame: &mut Frame<'_>,
    switcher: &Switcher,
    menu: &Menu,
    opened: Option<&str>,
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) -> Option<(Rect, Vec<(String, u16)>)> {
    let viewport = frame.area();
    let listed = switcher.listed();
    let opening = match &menu.pending {
        Some(Request::Switch(name)) => Some(name.as_str()),
        _ => None,
    };
    // Every Session sizes the menu, so filtering never changes its width; a dot takes two cells.
    let label = switcher
        .rows()
        .iter()
        .map(|row| display_width(shown(row, locale)) + if switcher.calls(row) { 2 } else { 0 })
        .max()
        .unwrap_or(0)
        .max(10);
    let state = switcher
        .rows()
        .iter()
        .filter_map(|row| state_word(row, false, locale))
        .map(display_width)
        .max()
        .unwrap_or(0);
    let natural = (label + state + 11).max(display_width(locale.sessions_new()) + 8);
    let width = u16::try_from(natural)
        .unwrap_or(u16::MAX)
        .clamp(MENU_WIDTH.0, MENU_WIDTH.1)
        .min(viewport.width);
    let room = usize::from(viewport.height.saturating_sub(MENU_CHROME + 2)).max(1);
    let shown_rows = listed.len().clamp(1, MENU_ROWS).min(room);
    let height = u16::try_from(shown_rows).ok()? + MENU_CHROME;
    if height > viewport.height || width < MENU_MINIMUM_WIDTH {
        return None;
    }
    let area = centered(viewport, width, height);
    let heading = overlay_heading(
        locale.sessions_title(),
        usize::from(width.saturating_sub(4)),
        theme,
    );
    frame.render_widget(
        OverlayFrame::new(overlay_surface(theme, Padding::ZERO)).heading(heading),
        area,
    );
    // The search field: its label, the query, and the caret while the list holds the keyboard.
    let search = area.y + 1;
    let right = area.right().saturating_sub(2);
    let x = put(
        frame,
        theme,
        area.x + 2,
        search,
        locale.sessions_search(),
        right.saturating_sub(area.x + 2),
        theme.style(Role::TextSecondary),
    );
    let room = right.saturating_sub(x);
    if let Some(field) = crate::workbench_state::field_window(&menu.query, usize::from(room)) {
        put(
            frame,
            theme,
            x,
            search,
            field.display(),
            room,
            theme.style(Role::TextPrimary),
        );
        if opened.is_none() && menu.pending.is_none() {
            let column = u16::try_from(field.cursor_column()).unwrap_or(u16::MAX);
            frame.set_cursor_position((x.saturating_add(column).min(right), search));
        }
    }
    divider(frame, area.x, area.y + 2, width, theme);
    let anchor = match &menu.cursor {
        Cursor::Session(name) => listed.iter().position(|row| row.name == *name),
        Cursor::New => Some(listed.len()),
    };
    let first = first_row(anchor, shown_rows, listed.len());
    if listed.is_empty() {
        put(
            frame,
            theme,
            area.x + 4,
            area.y + 3,
            locale.sessions_no_match(),
            width.saturating_sub(6),
            theme.style(Role::TextSecondary),
        );
    }
    let mut rows = Vec::new();
    for (index, row) in listed.iter().enumerate().skip(first).take(shown_rows) {
        let y = area.y + 3 + u16::try_from(index - first).ok()?;
        let row_rect = Rect::new(area.x + 1, y, width.saturating_sub(5), 1);
        let actions_rect = Rect::new(area.right().saturating_sub(4), y, 3, 1);
        let row_target = target(menu, Control::Row(index));
        let actions_target = target(menu, Control::RowActions(index));
        let navigation = match opened {
            Some(name) if name == row.name => NavigationState::Open,
            Some(_) => NavigationState::None,
            None if matches!(&menu.cursor, Cursor::Session(name) if *name == row.name) => {
                NavigationState::Provisional
            }
            None => NavigationState::None,
        };
        let pointer = pointer_on(
            hits,
            &[
                (row_rect, &row_target, true),
                (actions_rect, &actions_target, true),
            ],
        );
        paint_row(
            frame,
            area,
            y,
            &ListRow {
                label: shown(row, locale),
                dot: switcher.calls(row),
                checked: Some(row.name == switcher.current()),
                state: state_word(row, opening == Some(row.name.as_str()), locale),
                actions: true,
                navigation,
                enabled: true,
                danger: false,
            },
            pointer,
            theme,
        );
        record(hits, row_rect, row_target, true);
        record(hits, actions_rect, actions_target, true);
        rows.push((row.name.clone(), y));
    }
    scroll_thumb(
        frame,
        area.right().saturating_sub(1),
        area.y + 3,
        (first, shown_rows, listed.len()),
        theme,
    );
    let bottom = area.y + 3 + u16::try_from(shown_rows).ok()?;
    divider(frame, area.x, bottom, width, theme);
    let new_rect = Rect::new(area.x + 1, bottom + 1, width.saturating_sub(2), 1);
    let new_target = target(menu, Control::New);
    let pointer = pointer_on(hits, &[(new_rect, &new_target, true)]);
    paint_row(
        frame,
        area,
        bottom + 1,
        &ListRow {
            label: locale.sessions_new(),
            dot: false,
            checked: Some(false),
            state: None,
            actions: false,
            navigation: if opened.is_none() && menu.cursor == Cursor::New {
                NavigationState::Provisional
            } else {
                NavigationState::None
            },
            enabled: true,
            danger: false,
        },
        pointer,
        theme,
    );
    record(hits, new_rect, new_target, true);
    finish(hits, menu, area);
    Some((area, rows))
}

/// The surface of a painted page, and the backdrop press that steps back from it.
fn finish(hits: &mut HitMapBuilder, menu: &Menu, area: Rect) {
    hits.record_modal_dismissal(target(menu, Control::Back));
    hits.record(HitLayer::OverlaySurface, area, HitTarget::OverlaySurface);
}

#[expect(
    clippy::too_many_arguments,
    reason = "the parent menu's geometry and the row it opened from stay explicit"
)]
fn paint_actions(
    frame: &mut Frame<'_>,
    parent: Rect,
    y: u16,
    row: &Row,
    cursor: usize,
    menu: &Menu,
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) -> Option<Rect> {
    let viewport = frame.area();
    let actions = row_actions(row);
    let label = |action| match action {
        RowAction::Rename => locale.sessions_rename_action(),
        RowAction::Stop => locale.sessions_stop_action(),
        RowAction::Delete => locale.sessions_delete_action(),
    };
    // A disabled action names why on the frame's bottom edge.
    let reason = actions
        .iter()
        .any(|(_, enabled)| !enabled)
        .then(|| locale.sessions_delete_running());
    // Rename, then a divider before the actions that end the Session's work.
    let divided = actions.len() > 1;
    let natural = actions
        .iter()
        .map(|(action, _)| display_width(label(*action)))
        .max()
        .unwrap_or(0)
        .max(reason.map_or(0, |reason| display_width(reason) + 2))
        + 6;
    let width = u16::try_from(natural).ok()?.min(viewport.width);
    let height = u16::try_from(actions.len()).ok()? + 2 + u16::from(divided);
    if height > viewport.height {
        return None;
    }
    // Beside the menu, on the left when the right has no room, else wherever it fits.
    let x = if parent.right().saturating_add(width) <= viewport.right() {
        parent.right()
    } else if let Some(x) = parent.x.checked_sub(width).filter(|&x| x >= viewport.x) {
        x
    } else {
        viewport.right().saturating_sub(width)
    };
    let top = y
        .saturating_sub(1)
        .min(viewport.bottom().saturating_sub(height))
        .max(viewport.y);
    let area = Rect::new(x, top, width, height);
    frame.render_widget(
        OverlayFrame::new(overlay_surface(theme, Padding::ZERO)),
        area,
    );
    if let Some(reason) = reason {
        bottom_note(frame, area, reason, theme);
    }
    let mut line = area.y + 1;
    for (index, (action, enabled)) in actions.iter().enumerate() {
        if index == 1 && divided {
            divider(frame, area.x, line, width, theme);
            line += 1;
        }
        let rect = Rect::new(area.x + 1, line, width.saturating_sub(2), 1);
        let item = target(menu, Control::Item(index));
        let pointer = pointer_on(hits, &[(rect, &item, *enabled)]);
        paint_row(
            frame,
            area,
            line,
            &ListRow {
                label: label(*action),
                dot: false,
                checked: None,
                state: None,
                actions: false,
                navigation: if index == cursor && *enabled {
                    NavigationState::Provisional
                } else {
                    NavigationState::None
                },
                enabled: *enabled,
                danger: *action != RowAction::Rename,
            },
            pointer,
            theme,
        );
        record(hits, rect, item, *enabled);
        line += 1;
    }
    hits.record(HitLayer::OverlaySurface, area, HitTarget::OverlaySurface);
    Some(area)
}

/// The list the Starting Point field opens: Defaults, then a copy of every Session.
#[expect(
    clippy::too_many_arguments,
    reason = "the switcher, its menu and the form the list returns to stay explicit"
)]
fn paint_starting_points(
    frame: &mut Frame<'_>,
    switcher: &Switcher,
    menu: &Menu,
    form: &CreateForm,
    cursor: usize,
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) -> Option<Rect> {
    let viewport = frame.area();
    let choices: Vec<(String, bool)> =
        std::iter::once((locale.sessions_defaults().to_owned(), form.copy.is_none()))
            .chain(switcher.rows().iter().map(|row| {
                (
                    locale.sessions_copy_of(shown(row, locale)),
                    form.copy.as_deref() == Some(row.name.as_str()),
                )
            }))
            .collect();
    let natural = choices
        .iter()
        .map(|(label, _)| display_width(label) + 7)
        .max()
        .unwrap_or(0);
    let width = u16::try_from(natural)
        .unwrap_or(u16::MAX)
        .clamp(MENU_WIDTH.0, MENU_WIDTH.1)
        .min(viewport.width);
    let room = usize::from(viewport.height.saturating_sub(4)).max(1);
    let shown_rows = choices.len().min(MENU_ROWS).min(room);
    let height = u16::try_from(shown_rows).ok()? + 2;
    if height > viewport.height || width < MENU_MINIMUM_WIDTH {
        return None;
    }
    let area = centered(viewport, width, height);
    let heading = overlay_heading(
        locale.sessions_from(),
        usize::from(width.saturating_sub(4)),
        theme,
    );
    frame.render_widget(
        OverlayFrame::new(overlay_surface(theme, Padding::ZERO)).heading(heading),
        area,
    );
    let first = first_row(Some(cursor), shown_rows, choices.len());
    for (index, (label, checked)) in choices.iter().enumerate().skip(first).take(shown_rows) {
        let y = area.y + 1 + u16::try_from(index - first).ok()?;
        let rect = Rect::new(area.x + 1, y, width.saturating_sub(2), 1);
        let item = target(menu, Control::Item(index));
        let pointer = pointer_on(hits, &[(rect, &item, true)]);
        paint_row(
            frame,
            area,
            y,
            &ListRow {
                label,
                dot: false,
                checked: Some(*checked),
                state: None,
                actions: false,
                navigation: if index == cursor {
                    NavigationState::Provisional
                } else {
                    NavigationState::None
                },
                enabled: true,
                danger: false,
            },
            pointer,
            theme,
        );
        record(hits, rect, item, true);
    }
    scroll_thumb(
        frame,
        area.right().saturating_sub(1),
        area.y + 1,
        (first, shown_rows, choices.len()),
        theme,
    );
    finish(hits, menu, area);
    Some(area)
}

fn key(theme: &Theme, code: KeyCode) -> String {
    modal_key_label(theme, &Binding::new(code, Modifiers::NONE))
}

/// The dialog-level failure a refused or failed change shows.
fn failure_row<'a>(
    failure: Option<Answer>,
    failed: String,
    locale: Locale,
) -> Option<DialogRow<'a>> {
    let text = match failure? {
        Answer::Done => return None,
        Answer::Unknown => locale.sessions_unknown().to_owned(),
        Answer::Taken | Answer::Running | Answer::Failed | Answer::HostsThisTui => failed,
    };
    Some(DialogRow::Status(text.into(), Role::StatusError))
}

/// Paints one editable field from its editor and places the caret when it is focused.
fn paint_editor(
    frame: &mut Frame<'_>,
    row: Rect,
    editor: &crate::terminal_text::line_editor::LineEditor,
    focused: bool,
    theme: &Theme,
) {
    let value_area = field_value_area(row, theme);
    let Some(window) = crate::workbench_state::field_window(editor, usize::from(value_area.width))
    else {
        return;
    };
    let tone = if window.selected() {
        FieldTone::Selected
    } else {
        FieldTone::Value
    };
    paint_field(frame, row, window.display(), tone, theme);
    if focused {
        let column = u16::try_from(window.cursor_column())
            .unwrap_or(u16::MAX)
            .min(value_area.width.saturating_sub(1));
        frame.set_cursor_position((value_area.x.saturating_add(column), value_area.y));
    }
}

fn name_problem(problem: NameProblem, name: &str, locale: Locale) -> String {
    let shown = sanitize_terminal_text(name);
    match problem {
        NameProblem::Required => locale.sessions_name_required().to_owned(),
        NameProblem::Characters => locale.sessions_name_characters().to_owned(),
        NameProblem::TooLong => locale.sessions_name_too_long().to_owned(),
        NameProblem::Dot => locale.sessions_name_dot().to_owned(),
        NameProblem::Reserved => locale.sessions_name_reserved(&shown),
        NameProblem::Taken => locale.sessions_name_taken(&shown),
    }
}

fn paint_create(
    frame: &mut Frame<'_>,
    switcher: &Switcher,
    menu: &Menu,
    form: &CreateForm,
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) -> Option<Rect> {
    let name = form.name.text();
    let label = form.label.text();
    let problem = switcher.name_problem(name);
    let long = Switcher::label_too_long(label);
    // Once the name is sent, the Session it creates joins the rows; it is not a problem with it.
    let name_row = match problem.filter(|_| form.touched && menu.pending.is_none()) {
        Some(problem) => DialogRow::Error(name_problem(problem, name, locale).into()),
        None => DialogRow::Help(Some(locale.sessions_name_help().into())),
    };
    let label_row = if long {
        DialogRow::Error(locale.sessions_label_too_long().into())
    } else {
        DialogRow::Help(Some(locale.sessions_label_help().into()))
    };
    let from = form.copy.as_deref().map_or_else(
        || locale.sessions_defaults().to_owned(),
        |copy| {
            let shown = switcher
                .rows()
                .iter()
                .find(|row| row.name == copy)
                .map_or(copy, |row| shown(row, locale));
            locale.sessions_copy_of(shown)
        },
    );
    let mut rows = vec![
        DialogRow::Label(
            locale.sessions_name().into(),
            form.focus == CreateField::Name,
        ),
        DialogRow::Field {
            minimum: NAME_FIELD_WIDTH,
        },
        name_row,
        DialogRow::Blank,
        DialogRow::Label(
            locale.sessions_label().into(),
            form.focus == CreateField::Label,
        ),
        DialogRow::Field {
            minimum: NAME_FIELD_WIDTH,
        },
        label_row,
        DialogRow::Blank,
        DialogRow::Label(
            locale.sessions_from().into(),
            form.focus == CreateField::From,
        ),
        DialogRow::Field {
            minimum: NAME_FIELD_WIDTH,
        },
        DialogRow::Help(
            form.copy
                .is_some()
                .then(|| locale.sessions_copy_help().into()),
        ),
    ];
    rows.extend(failure_row(
        form.failure,
        locale.sessions_create_failed().to_owned(),
        locale,
    ));
    let escape = key(theme, KeyCode::Esc);
    let enter = key(theme, KeyCode::Enter);
    let valid = problem.is_none() && !long && menu.pending.is_none();
    let actions = [
        ModalAction::new(locale.sessions_cancel(), ActionKind::Secondary, true)
            .with_shortcut(&escape),
        ModalAction::new(locale.sessions_create(), ActionKind::Primary, valid)
            .with_shortcut(&enter),
    ];
    let dialog = Dialog {
        title: locale.sessions_new_title(),
        class: DialogClass::Medium,
        rows,
        footer: DialogFooter::Actions(&actions),
    };
    let layout = dialog_layout(frame.area(), &dialog, theme)?;
    let fields = [layout.row(1)?, layout.row(5)?, layout.row(9)?];
    let back = target(menu, Control::Back);
    paint_dialog(
        frame,
        &dialog,
        &layout,
        &DialogTargets {
            close: back.clone(),
            actions: &[back, target(menu, Control::Submit)],
            dismiss_outside: name.is_empty() && label.is_empty() && form.copy.is_none(),
            scroll: None,
        },
        theme,
        hits,
    );
    paint_editor(
        frame,
        fields[0],
        &form.name,
        form.focus == CreateField::Name,
        theme,
    );
    paint_editor(
        frame,
        fields[1],
        &form.label,
        form.focus == CreateField::Label,
        theme,
    );
    // The starting point is a picker: its value and the ▾ that opens the list.
    let value = field_value_area(fields[2], theme);
    let room = usize::from(value.width.saturating_sub(2));
    paint_field(
        frame,
        fields[2],
        &truncate_display(&from, room, theme.glyphs.ellipsis),
        FieldTone::Value,
        theme,
    );
    put(
        frame,
        theme,
        value.right().saturating_sub(1),
        value.y,
        theme.glyphs.disclosure_open,
        1,
        theme.style(Role::TextSecondary),
    );
    record(hits, fields[2], target(menu, Control::Item(0)), true);
    Some(layout.area)
}

#[expect(
    clippy::too_many_arguments,
    reason = "the switcher, its menu and the draft's parts stay explicit"
)]
fn paint_rename(
    frame: &mut Frame<'_>,
    switcher: &Switcher,
    menu: &Menu,
    name: &str,
    field: &crate::terminal_text::line_editor::LineEditor,
    failure: Option<Answer>,
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) -> Option<Rect> {
    let row = switcher.rows().iter().find(|row| row.name == name)?;
    let long = Switcher::label_too_long(field.text());
    let unnamed = if row.is_default() {
        locale.sessions_default_label()
    } else {
        name
    };
    let mut rows = vec![
        DialogRow::Target(shown(row, locale).to_owned().into()),
        DialogRow::Blank,
        DialogRow::Label(locale.sessions_rename_field().into(), false),
        DialogRow::Field {
            minimum: NAME_FIELD_WIDTH,
        },
        if long {
            DialogRow::Error(locale.sessions_label_too_long().into())
        } else {
            DialogRow::Help(Some(locale.sessions_rename_help(unnamed, name).into()))
        },
    ];
    rows.extend(failure_row(
        failure,
        locale.sessions_rename_failed().to_owned(),
        locale,
    ));
    let escape = key(theme, KeyCode::Esc);
    let enter = key(theme, KeyCode::Enter);
    let actions = [
        ModalAction::new(locale.sessions_cancel(), ActionKind::Secondary, true)
            .with_shortcut(&escape),
        ModalAction::new(
            locale.sessions_rename(),
            ActionKind::Primary,
            !long && menu.pending.is_none(),
        )
        .with_shortcut(&enter),
    ];
    let dialog = Dialog {
        title: locale.sessions_rename_title(),
        class: DialogClass::Narrow,
        rows,
        footer: DialogFooter::Actions(&actions),
    };
    let layout = dialog_layout(frame.area(), &dialog, theme)?;
    let field_row = layout.row(3)?;
    let back = target(menu, Control::Back);
    paint_dialog(
        frame,
        &dialog,
        &layout,
        &DialogTargets {
            close: back.clone(),
            actions: &[back, target(menu, Control::Submit)],
            dismiss_outside: field.text() == row.label.as_deref().unwrap_or(""),
            scroll: None,
        },
        theme,
        hits,
    );
    paint_editor(frame, field_row, field, true, theme);
    Some(layout.area)
}

/// A stop's count on each place that runs `row`'s `terminals` once a remote machine does, this
/// computer first, and why those on a machine its node does not serve keep running.
fn machine_rows(row: &Row, terminals: u32, locale: Locale) -> Vec<DialogRow<'static>> {
    if row.machines.is_empty() {
        return Vec::new();
    }
    let here = terminals.saturating_sub(row.machines.iter().map(|machine| machine.terminals).sum());
    let mut rows = Vec::new();
    if here > 0 {
        rows.push(DialogRow::Prose(locale.sessions_stop_here(here).into()));
    }
    for machine in &row.machines {
        rows.push(DialogRow::Prose(
            if machine.reachable {
                locale.sessions_machine(&machine.machine, machine.terminals)
            } else {
                locale.sessions_machine_unreachable(&machine.machine, machine.terminals)
            }
            .into(),
        ));
    }
    if row.machines.iter().any(|machine| !machine.reachable) {
        rows.push(DialogRow::Prose(locale.sessions_stop_unreachable().into()));
    }
    rows
}

#[expect(
    clippy::too_many_arguments,
    reason = "the switcher, its menu and the confirmation's parts stay explicit"
)]
fn paint_confirm(
    frame: &mut Frame<'_>,
    switcher: &Switcher,
    menu: &Menu,
    kind: Confirm,
    name: &str,
    failure: Option<Answer>,
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) -> Option<Rect> {
    let row = switcher.rows().iter().find(|row| row.name == name)?;
    let label = shown(row, locale);
    let mut rows = vec![DialogRow::Target(label.to_owned().into()), DialogRow::Blank];
    let (title, submit, failed) = match kind {
        Confirm::Stop => {
            if let Some(terminals) = row.terminals {
                // A machine whose node serves none of its terminals keeps them running.
                let away: u32 = row
                    .machines
                    .iter()
                    .filter(|machine| !machine.reachable)
                    .map(|machine| machine.terminals)
                    .sum();
                rows.push(DialogRow::Prose(
                    locale
                        .sessions_stop_terminals(terminals.saturating_sub(away), terminals)
                        .into(),
                ));
                rows.extend(machine_rows(row, terminals, locale));
            }
            // What a stop keeps matters only while terminals run.
            if row.terminals != Some(0) {
                rows.extend(
                    locale
                        .sessions_stop_kept()
                        .map(|sentence| DialogRow::Prose(sentence.into())),
                );
            }
            (
                locale.sessions_stop_title(),
                locale.sessions_stop(),
                locale.sessions_stop_failed(label),
            )
        }
        Confirm::Delete => {
            rows.push(DialogRow::Prose(locale.sessions_delete_what().into()));
            // What the stopped Session still runs on other machines, which nothing ends once it is
            // deleted.
            if !row.machines.is_empty() {
                rows.push(DialogRow::Prose(locale.sessions_delete_machines().into()));
                rows.extend(row.machines.iter().map(|machine| {
                    DialogRow::Prose(
                        locale
                            .sessions_machine(&machine.machine, machine.terminals)
                            .into(),
                    )
                }));
            }
            rows.push(DialogRow::Prose(locale.sessions_delete_kept().into()));
            (
                locale.sessions_delete_title(),
                locale.sessions_delete(),
                locale.sessions_delete_failed(label, failure == Some(Answer::Running)),
            )
        }
    };
    rows.extend(failure_row(failure, failed, locale));
    let escape = key(theme, KeyCode::Esc);
    let enter = key(theme, KeyCode::Enter);
    let actions = [
        ModalAction::new(locale.sessions_cancel(), ActionKind::Secondary, true)
            .with_shortcut(&escape),
        // A confirmation opens with focus on its primary; Enter takes it.
        ModalAction::new(submit, ActionKind::Primary, menu.pending.is_none())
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
    let layout = dialog_layout(frame.area(), &dialog, theme)?;
    let back = target(menu, Control::Back);
    paint_dialog(
        frame,
        &dialog,
        &layout,
        &DialogTargets {
            close: back.clone(),
            actions: &[back, target(menu, Control::Submit)],
            dismiss_outside: false,
            scroll: None,
        },
        theme,
        hits,
    );
    Some(layout.area)
}

const fn rest() -> InteractionState {
    InteractionState::new(
        FocusState::Unfocused,
        PointerPresentation::Rest,
        NavigationState::None,
        CurrentState::NotCurrent,
        CheckedState::Unchecked,
        Availability::Enabled,
        OperationState::Idle,
    )
}

/// The switcher control's label, its current Session, the dot while a Session in the background has
/// an Agent that asks for the person, and the ▾, shortened so the whole control takes at most
/// `width` cells on `surface`; `None` where the build offers no switcher or nothing fits.
pub(super) fn control_label(
    frame: &Frame<'_>,
    view: &ClientView,
    locale: Locale,
    theme: &Theme,
    width: u16,
    surface: ControlSurface,
) -> Option<String> {
    let switcher = &view.sessions;
    if !switcher.offered() {
        return None;
    }
    let label = switcher
        .current_row()
        .map_or(switcher.current(), |row| shown(row, locale));
    let label = if label.is_empty() {
        locale.sessions_default_label()
    } else {
        label
    };
    let dot = if switcher.background_calls() {
        format!(" {}", theme.glyphs.status_bullet)
    } else {
        String::new()
    };
    let marker = format!("{dot} {}", theme.glyphs.disclosure_open);
    // The cells the control's own frame adds around a one-cell label.
    let viewport = frame.area();
    let probe = Rect::new(viewport.x, viewport.y, viewport.width, 1);
    let framed = super::controls::action_rect(
        viewport,
        probe,
        ActionSpec::new("x", ActionKind::Secondary, surface, rest()),
        theme,
    )?
    .width
    .checked_sub(1)?;
    let budget = width
        .checked_sub(framed)?
        .checked_sub(width_of(&marker))
        .filter(|&budget| budget > 0)?;
    let label = truncate_display(
        &sanitize_terminal_text(label),
        usize::from(budget),
        theme.glyphs.ellipsis,
    );
    Some(format!("{label}{marker}"))
}

/// The hidden sidebar's switcher control after the strip's toggle: `tabs` gives up its extent and
/// the rule after it while enough Tab cells remain. The control and its label.
pub(super) fn take_strip_control(
    frame: &Frame<'_>,
    view: &ClientView,
    locale: Locale,
    theme: &Theme,
    tabs: &mut Rect,
) -> Option<(Rect, String)> {
    let label = control_label(
        frame,
        view,
        locale,
        theme,
        STRIP_CONTROL_WIDTH,
        ControlSurface::Strip,
    )?;
    let rect = super::controls::action_rect(
        frame.area(),
        *tabs,
        ActionSpec::new(&label, ActionKind::Secondary, ControlSurface::Strip, rest()),
        theme,
    )?;
    let taken = rect.width + STRIP_RULE;
    if tabs.width < taken + STRIP_TABS {
        return None;
    }
    tabs.x += taken;
    tabs.width -= taken;
    Some((rect, label))
}

/// Paints the control [`take_strip_control`] placed, and the rule after it.
pub(super) fn render_strip_control(
    frame: &mut Frame<'_>,
    (rect, label): (Rect, &str),
    view: &ClientView,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) {
    if let Some(painted) = render_control(
        frame,
        rect,
        label,
        ControlSurface::Strip,
        view,
        theme,
        HitLayer::Foreground,
        Some(hits),
    ) {
        put(
            frame,
            theme,
            painted.right() + 1,
            painted.y,
            theme.glyphs.vertical_rule,
            1,
            theme.style(Role::FrameDivider),
        );
    }
}

/// Paints the switcher control at the start of `area` and publishes the switcher through global
/// chrome; `None` when its whole extent does not fit. It shows pressed while the menu is open.
#[expect(
    clippy::too_many_arguments,
    reason = "the control's place, surface and hit layer stay explicit"
)]
pub(super) fn render_control(
    frame: &mut Frame<'_>,
    area: Rect,
    label: &str,
    surface: ControlSurface,
    view: &ClientView,
    theme: &Theme,
    layer: HitLayer,
    hits: Option<&mut HitMapBuilder>,
) -> Option<Rect> {
    use crate::tui_hit_map::{
        GlobalChromeAction, InteractionSpec, InteractionTarget, PrimaryContract,
    };
    let target = InteractionTarget::GlobalChrome(GlobalChromeAction::Sessions);
    let rect = super::controls::action_rect(
        frame.area(),
        area,
        ActionSpec::new(label, ActionKind::Secondary, surface, rest()),
        theme,
    )?;
    let interaction = InteractionSpec::enabled(PrimaryContract::ActivateOnRelease);
    let pointer = if view.sessions.captures() {
        PointerPresentation::Pressed
    } else {
        hits.as_deref().map_or(PointerPresentation::Rest, |hits| {
            pointer_presentation(hits.projected_pointer(layer, rect, rect, &target, interaction))
        })
    };
    let painted = render_action(
        frame,
        area,
        ActionSpec::new(
            label,
            ActionKind::Secondary,
            surface,
            rest().with_pointer(pointer),
        ),
        theme,
    )?;
    if painted != rect {
        return None;
    }
    tint_dot(frame, painted, view, theme);
    if let Some(hits) = hits {
        hits.record_interaction(layer, rect, rect, target, interaction);
    }
    Some(painted)
}

/// Gives the switcher control's dot, the last `•` on its painted line `area`, the unread role.
pub(super) fn tint_dot(frame: &mut Frame<'_>, area: Rect, view: &ClientView, theme: &Theme) {
    if !view.sessions.background_calls() {
        return;
    }
    let glyph = theme.glyphs.status_bullet;
    let buffer = frame.buffer_mut();
    let dot = (area.x..area.right()).rev().find(|&x| {
        buffer
            .cell((x, area.y))
            .is_some_and(|cell| cell.symbol() == glyph)
    });
    if let Some(cell) = dot.and_then(|x| buffer.cell_mut((x, area.y))) {
        cell.set_style(theme.style(Role::StatusUnread));
    }
}

/// The cells the stopped page keeps clear on each side of its text.
const STOPPED_GUTTER: u16 = 2;

/// Paints the stopped Session's page over `area`, the part of the panel nothing covers: what
/// happened and what Start does above Start and its key, or the Session starting once Start runs.
/// Where the rows run short, the blank before Start gives way first, then the body, then the title.
pub(super) fn render_stopped(
    frame: &mut Frame<'_>,
    area: Rect,
    view: &ClientView,
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) {
    use crate::tui_hit_map::{
        GlobalChromeAction, InteractionSpec, InteractionTarget, PrimaryContract,
    };
    let width = area.width.saturating_sub(2 * STOPPED_GUTTER);
    if area.is_empty() || width == 0 {
        return;
    }
    let text = Rect::new(area.x + STOPPED_GUTTER, area.y, width, area.height);
    let wrap = |copy: String, style: Style| {
        crate::terminal_text::wrap_text(&Text::from(Line::styled(copy, style)), width).lines
    };
    let rows = |lines: &[Line<'_>]| u16::try_from(lines.len()).unwrap_or(u16::MAX);
    let paint = |frame: &mut Frame<'_>, top: u16, lines: &[Line<'_>]| {
        for (offset, line) in (0..).zip(lines) {
            let row = Rect::new(text.x, top + offset, text.width, 1);
            if row.y < text.bottom() {
                super::render_centered_line(frame, row, line);
            }
        }
    };
    let switcher = &view.sessions;
    if switcher.starting() {
        let label = switcher
            .current_row()
            .map_or(switcher.current(), |row| shown(row, locale));
        let starting = wrap(
            locale.sessions_starting_named(&sanitize_terminal_text(label)),
            theme.style(Role::TextSecondary),
        );
        let top = text.y + text.height.saturating_sub(rows(&starting)) / 2;
        paint(frame, top, &starting);
        return;
    }
    let enter = key(theme, KeyCode::Enter);
    let spec = |state| {
        ActionSpec::new(
            locale.sessions_start(),
            ActionKind::Primary,
            ControlSurface::Canvas,
            state,
        )
        .with_shortcut(&enter)
    };
    let Some(probe) = super::controls::action_rect(
        frame.area(),
        Rect::new(text.x, text.y, text.width, 1),
        spec(rest()),
        theme,
    ) else {
        return;
    };
    let title = wrap(
        locale.sessions_stopped_title().to_owned(),
        theme.style(Role::TextPrimary).add_modifier(Modifier::BOLD),
    );
    let body = wrap(
        locale.sessions_stopped_body().to_owned(),
        theme.style(Role::TextSecondary),
    );
    let (title_rows, body_rows) = (rows(&title), rows(&body));
    let (title_rows, body_rows, gap) = [
        (title_rows, body_rows, 1),
        (title_rows, body_rows, 0),
        (title_rows, 0, 1),
        (title_rows, 0, 0),
        (0, 0, 0),
    ]
    .into_iter()
    .find(|(title, body, gap)| title + body + gap < text.height)
    .unwrap_or((0, 0, 0));
    let top = text.y + text.height.saturating_sub(title_rows + body_rows + gap + 1) / 2;
    paint(frame, top, &title[..usize::from(title_rows)]);
    paint(frame, top + title_rows, &body[..usize::from(body_rows)]);
    let row = top + title_rows + body_rows + gap;
    let x = text.x + text.width.saturating_sub(probe.width) / 2;
    let place = Rect::new(x, row, probe.width, 1);
    let Some(rect) = super::controls::action_rect(frame.area(), place, spec(rest()), theme) else {
        return;
    };
    let target = InteractionTarget::GlobalChrome(GlobalChromeAction::StartSession);
    let interaction = InteractionSpec::enabled(PrimaryContract::ActivateOnRelease);
    let layer = HitLayer::Foreground;
    let pointer =
        pointer_presentation(hits.projected_pointer(layer, rect, rect, &target, interaction));
    if render_action(frame, place, spec(rest().with_pointer(pointer)), theme) == Some(rect) {
        hits.record_interaction(layer, rect, rect, target, interaction);
    }
}

//! Settings › Machines' rows: the list's two tool lines above its card, this computer, each saved
//! machine, a machine's page, and the Lent group's Sessions. Their words come from the machine
//! facts the page mirrors; the parent draws frames, headings and notes.
use super::{
    BASE, BUTTON_NAME_MINIMUM, END_INSET, NAME_INSET, fill, focused, interaction_spec, on,
    paint_sides, pointer_surface, put, render_field, update_action_spec,
};
use crate::{
    action_projection::ActionTone,
    localization::{Locale, MachineText},
    machine_capacity,
    machine_color::MachineColor,
    machine_settings::{Machine, State},
    native_settings::{Choice, PageView, Row, STATUS_LINES},
    terminal_text::{display_width, sanitize_terminal_text, truncate_display, wrap_str},
    tui_hit_map::{HitLayer, HitMapBuilder, InteractionTarget, ProjectedPointer},
    tui_render::controls::{QueryField, action_rect, render_action, render_query_field},
    tui_theme::{Role, Theme},
};
use ratatui::{Frame, layout::Rect};

/// Blank cells between a row's name and the state word after it.
const TAG_GAP: usize = 2;

/// Whether `row` belongs to Settings › Machines, which this module draws.
pub(super) const fn draws(row: Row) -> bool {
    matches!(
        row,
        Row::AddMachine
            | Row::FindMachine
            | Row::ThisComputer
            | Row::Machine(_)
            | Row::MachineName
            | Row::MachineColor
            | Row::MachineUpdates
            | Row::MachineAddress
            | Row::MachineStatus
            | Row::MachineFree
            | Row::MachinePassword
            | Row::MachineRemove
            | Row::Lent(_)
    )
}

/// One row of Settings › Machines in `rect`: a tool line above the card, or a framed row whose
/// first `skipped` lines lie above the drawn part.
#[expect(clippy::too_many_arguments, reason = "one row's drawing inputs")]
pub(super) fn render_row(
    frame: &mut Frame<'_>,
    rect: Rect,
    skipped: usize,
    row: Row,
    page: PageView<'_>,
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) {
    match row {
        Row::AddMachine | Row::FindMachine => {
            render_tool(frame, rect, row, page, locale, theme, hits)
        }
        _ => {
            if let Some(parts) = parts(row, page, locale) {
                render_framed(frame, rect, skipped, row, page, parts, theme, hits);
            }
        }
    }
}

/// What one framed row shows.
struct Parts {
    name: String,
    /// The name stays readable while the row's action cannot run, as Status's does.
    name_always: bool,
    /// A word after the name in its own color: a machine's state on its Status row.
    tag: Option<(&'static str, Role)>,
    /// The text at the row's end, where no button is offered.
    value: Option<(String, Role)>,
    /// The value stays whole, with its marker, as a button does, and the name gives up cells to it:
    /// what a machine has free or its state word. Any other value takes at most half the row.
    whole: bool,
    /// Activating the row opens a page, which the marker after its value says.
    opens: bool,
    /// Activating the row opens a list under it, which the marker after its value says.
    lists: bool,
    /// A saved machine's color: its name on a list row, or the value of its Color row.
    name_color: Option<MachineColor>,
    value_color: Option<MachineColor>,
    /// The row's one action, a labeled button at its end.
    button: Option<(&'static str, ActionTone)>,
    /// The line under the name.
    description: (String, Role),
    /// The description takes every line it needs under the name, as a confirmation does; otherwise
    /// it is cut to one.
    wraps: bool,
}

impl Parts {
    fn new(name: impl Into<String>, description: impl Into<String>) -> Self {
        Self {
            name: name.into(),
            name_always: false,
            tag: None,
            value: None,
            whole: false,
            opens: false,
            lists: false,
            name_color: None,
            value_color: None,
            button: None,
            description: (description.into(), Role::TextMuted),
            wraps: false,
        }
    }
}

/// The color of a machine's state word, as the machine list's tone gives it.
pub(in crate::tui_render) const fn state_role(machine: &Machine) -> Role {
    match machine.state {
        State::Online => Role::StatusSuccess,
        State::Connecting | State::Reconnecting => Role::StatusPending,
        State::NeedsUpdate | State::LocalNeedsUpdate | State::Other(_) => Role::StatusWarning,
        State::Offline | State::Disabled | State::NeedsLogin => Role::TextSecondary,
    }
}

fn parts(row: Row, page: PageView<'_>, locale: Locale) -> Option<Parts> {
    let facts = page.machine_facts();
    let label = |machine: &Machine| sanitize_terminal_text(&machine.label).into_owned();
    let address = |machine: &Machine| {
        machine.address.as_deref().map_or_else(
            || machine_capacity::UNKNOWN.to_owned(),
            |address| {
                if machine.options.is_empty() {
                    return sanitize_terminal_text(address).into_owned();
                }
                let line = crate::machine_address::options_line(&machine.options);
                sanitize_terminal_text(&format!("{address}  {line}")).into_owned()
            },
        )
    };
    if let Row::Machine(index) = row {
        let machine = page.listed_machine(index)?;
        let end = if machine.state == State::Online {
            (
                machine_capacity::summary(machine.capacity.as_ref()),
                Role::TextSecondary,
            )
        } else {
            (
                locale.machine_state_word(machine).to_owned(),
                state_role(machine),
            )
        };
        let mut parts = Parts::new(label(machine), address(machine));
        parts.name_always = true;
        parts.value = Some(end);
        parts.whole = true;
        parts.opens = true;
        parts.name_color = Some(machine.color);
        return Some(parts);
    }
    if let Row::Lent(index) = row {
        let lent = page.listed_lent(index)?;
        let mut parts = Parts::new(locale.lent_name(lent), locale.lent_summary(lent));
        parts.name_always = true;
        parts.button = Some((
            locale.machine_text(MachineText::Reclaim),
            ActionTone::Destructive,
        ));
        if let Some(confirmation) = page.confirmation(row, locale) {
            parts.description = (confirmation, Role::StatusWarning);
            parts.wraps = true;
        } else if lent.reclaiming {
            parts.description = (
                locale.machine_text(MachineText::Reclaiming).to_owned(),
                Role::StatusPending,
            );
        }
        return Some(parts);
    }
    if row == Row::ThisComputer {
        let note = if facts.machines.is_empty() {
            MachineText::NoMachine
        } else {
            MachineText::ColumnNote
        };
        let mut parts = Parts::new(row.name(locale), locale.machine_text(note));
        parts.value = Some((
            machine_capacity::summary(facts.local.as_ref()),
            Role::TextSecondary,
        ));
        parts.whole = true;
        return Some(parts);
    }
    let machine = page.shown_machine()?;
    let mut parts = Parts::new(row.name(locale), row.description(locale));
    match row {
        Row::MachineName => parts.value = Some((label(machine), Role::TextSecondary)),
        Row::MachineColor => {
            // A custom color is written as its value.
            parts.value = Some((
                match machine.color {
                    MachineColor::Preset(_) => locale
                        .settings_choice(Choice::MachineColor(machine.color))
                        .to_owned(),
                    MachineColor::Custom(_) => machine.color.to_string(),
                },
                Role::TextPrimary,
            ));
            parts.lists = true;
            parts.value_color = Some(machine.color);
        }
        Row::MachineUpdates => {
            parts.value = Some((
                locale.machine_updates(machine.remote_install).to_owned(),
                Role::TextPrimary,
            ));
            parts.lists = true;
            parts.description.0 = locale
                .machine_updates_description(machine.remote_install)
                .to_owned();
        }
        Row::MachineAddress => parts.value = Some((address(machine), Role::TextSecondary)),
        Row::MachineStatus => {
            parts.name_always = true;
            parts.tag = Some((locale.machine_state_word(machine), state_role(machine)));
            parts.button = machine
                .action(facts.here.release)
                .map(|action| (locale.machine_action(action), ActionTone::Ordinary));
            parts.description.0 = locale.machine_status(machine, facts.here);
        }
        Row::MachineFree => {
            parts.description.0 = locale.machine_capacity_long(machine.capacity.as_ref());
        }
        Row::MachinePassword => {
            parts.button = Some((
                locale.machine_text(MachineText::Forget),
                ActionTone::Ordinary,
            ));
        }
        Row::MachineRemove => {
            parts.button = Some((
                locale.machine_text(MachineText::Remove),
                ActionTone::Destructive,
            ));
            if let Some(confirmation) = page.confirmation(row, locale) {
                parts.description = (confirmation, Role::StatusWarning);
                parts.wraps = true;
            } else if page.removing(machine) {
                parts.description = (
                    locale.machine_text(MachineText::Removing).to_owned(),
                    Role::StatusPending,
                );
            } else {
                parts.description.0 = locale.machine_remove_description().to_owned();
            }
        }
        _ => return None,
    }
    Some(parts)
}

/// A framed row: name, state word and the value or button on the first line, the description, a
/// confirmation, or the open name field under it. `rect` is the drawn part, after the row's first
/// `skipped` lines.
#[expect(clippy::too_many_arguments, reason = "one row's drawing inputs")]
fn render_framed(
    frame: &mut Frame<'_>,
    rect: Rect,
    skipped: usize,
    row: Row,
    page: PageView<'_>,
    parts: Parts,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) {
    let enabled = page.enabled(row);
    let is_focused = focused(page, row);
    let target = InteractionTarget::SettingsRow {
        token: page.token(),
        row,
    };
    let spec = interaction_spec(enabled);
    let inner = Rect::new(
        rect.x + 1,
        rect.y,
        rect.width.saturating_sub(2),
        rect.height,
    );
    let pointer = hits.projected_pointer(HitLayer::Overlay, inner, inner, &target, spec);
    let first_drawn = skipped == 0;
    let name_x = rect.x + NAME_INSET;
    let end = rect.right().saturating_sub(END_INSET);
    let available = usize::from(end.saturating_sub(name_x));
    // A button is painted whole at the row's end and the name gives up cells to it; where it
    // cannot fit beside the least a name needs, the row shows no button.
    let button = parts
        .button
        .filter(|_| first_drawn)
        .and_then(|(label, tone)| {
            let rest = update_action_spec(label, enabled, ProjectedPointer::Rest).with_tone(tone);
            let slot = Rect::new(name_x, rect.y, end.saturating_sub(name_x), 1);
            let width = action_rect(frame.area(), slot, rest, theme)?.width;
            (usize::from(width) + 1 + BUTTON_NAME_MINIMUM <= available)
                .then_some((label, tone, width))
        });
    // The whole row is the button's target, and the button alone shows the pointer.
    let interaction = pointer_surface(pointer)
        .filter(|_| button.is_none())
        .or(is_focused.then_some(Role::SurfaceSelection));
    for y in rect.y..rect.bottom() {
        paint_sides(frame, rect, y, theme);
    }
    fill(frame, inner, BASE, interaction, theme);
    let style = |role| on(theme, BASE, interaction, role);
    // The colored part of the value: all of it before its marker.
    let value_width = parts
        .value
        .as_ref()
        .map_or(0, |(text, _)| display_width(text));
    let value = parts.value.map(|(text, role)| {
        if parts.opens {
            (format!("{text} {}", theme.glyphs.navigation_marker), role)
        } else if parts.lists {
            (format!("{text} {}", theme.glyphs.disclosure_open), role)
        } else {
            (text, role)
        }
    });
    if first_drawn {
        let y = rect.y;
        if is_focused {
            put(
                frame,
                rect.x + 1,
                y,
                1,
                theme.glyphs.navigation_marker,
                style(Role::AccentFocus),
            );
        }
        let end_width = match (button, &value) {
            (Some((_, _, width)), _) => usize::from(width),
            (None, Some((text, _)))
                if parts.whole && display_width(text) + 1 + BUTTON_NAME_MINIMUM <= available =>
            {
                display_width(text)
            }
            (None, Some((text, _))) => display_width(text).min(available / 2),
            (None, None) => 0,
        };
        let name_budget = available.saturating_sub(end_width + 1);
        let name = truncate_display(&parts.name, name_budget, theme.glyphs.ellipsis);
        let name_role = if enabled || parts.name_always {
            Role::TextPrimary
        } else {
            Role::TextDisabled
        };
        let name_style = match parts.name_color {
            Some(color) if name_role == Role::TextPrimary => {
                theme.machine_name_style(color, interaction, style(name_role))
            }
            _ => style(name_role),
        };
        put(
            frame,
            name_x,
            y,
            u16::try_from(name_budget).unwrap_or(0),
            &name,
            name_style,
        );
        if let Some((tag, role)) = parts.tag {
            let lead = display_width(&name) + TAG_GAP;
            let room = name_budget.saturating_sub(lead);
            if room > 0 {
                put(
                    frame,
                    name_x + u16::try_from(lead).unwrap_or(u16::MAX),
                    y,
                    u16::try_from(room).unwrap_or(0),
                    tag,
                    style(role),
                );
            }
        }
        if let Some((label, tone, width)) = button {
            let painted = render_action(
                frame,
                Rect::new(end - width, y, width, 1),
                update_action_spec(label, enabled, pointer).with_tone(tone),
                theme,
            );
            debug_assert_eq!(painted, Some(Rect::new(end - width, y, width, 1)));
        } else if let Some((text, role)) = &value {
            let text = truncate_display(text, end_width, theme.glyphs.ellipsis);
            let x = end.saturating_sub(u16::try_from(display_width(&text)).unwrap_or(0));
            put(
                frame,
                x,
                y,
                u16::try_from(end_width).unwrap_or(0),
                &text,
                style(*role),
            );
            if let Some(color) = parts.value_color.filter(|_| enabled) {
                let width = value_width.min(display_width(&text));
                frame.buffer_mut().set_style(
                    Rect::new(x, y, u16::try_from(width).unwrap_or(0), 1),
                    theme.machine_name_style(color, interaction, style(*role)),
                );
            }
        }
    }
    // The row's line `line` counts from its name's, of which the first `skipped` are not drawn.
    let y_of = |line: usize| {
        line.checked_sub(skipped)
            .and_then(|drawn| u16::try_from(drawn).ok())
            .map(|drawn| rect.y.saturating_add(drawn))
            .filter(|y| *y < rect.bottom())
    };
    let width = end.saturating_sub(name_x);
    let (description, role) = &parts.description;
    if is_focused && let Some((text, cursor)) = page.text() {
        if let Some(y) = y_of(1) {
            render_field(frame, Rect::new(name_x, y, width, 1), text, cursor, theme);
        }
    } else if row == Row::MachineStatus {
        let lines = status_lines(description, usize::from(width), theme);
        for (index, line) in lines.iter().enumerate() {
            if let Some(y) = y_of(1 + index) {
                put(frame, name_x, y, width, line, style(*role));
            }
        }
    } else if parts.wraps {
        for (index, range) in wrap_str(description, usize::from(width))
            .into_iter()
            .enumerate()
        {
            if let Some(y) = y_of(1 + index) {
                put(frame, name_x, y, width, &description[range], style(*role));
            }
        }
    } else if let Some(y) = y_of(1) {
        put(frame, name_x, y, width, description, style(*role));
    }
    hits.record_interaction(HitLayer::Overlay, inner, inner, target, spec);
}

/// A machine's Status description as its lines show it in `width` cells: wrapped whole, up to
/// [`STATUS_LINES`], the last of a longer one ending with an ellipsis.
fn status_lines(description: &str, width: usize, theme: &Theme) -> Vec<String> {
    let ranges = wrap_str(description, width);
    if ranges.len() <= 1 {
        return vec![description.to_owned()];
    }
    let mut lines: Vec<String> = ranges
        .iter()
        .take(STATUS_LINES)
        .map(|range| description[range.clone()].trim_end().to_owned())
        .collect();
    if ranges.len() > STATUS_LINES
        && let (Some(last), Some(range)) = (lines.last_mut(), ranges.get(STATUS_LINES - 1))
    {
        *last = truncate_display(&description[range.start..], width, theme.glyphs.ellipsis);
    }
    lines
}

/// A one-line tool above the list's card: `Add machine…` as a button at the line's end, or the
/// filter's field.
fn render_tool(
    frame: &mut Frame<'_>,
    rect: Rect,
    row: Row,
    page: PageView<'_>,
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) {
    let enabled = page.enabled(row);
    let is_focused = focused(page, row);
    let target = InteractionTarget::SettingsRow {
        token: page.token(),
        row,
    };
    let spec = interaction_spec(enabled);
    let inner = Rect::new(rect.x + 1, rect.y, rect.width.saturating_sub(2), 1);
    let pointer = hits.projected_pointer(HitLayer::Overlay, inner, inner, &target, spec);
    let name_x = rect.x + NAME_INSET;
    let end = rect.right().saturating_sub(END_INSET);
    let slot = Rect::new(name_x, rect.y, end.saturating_sub(name_x), 1);
    let label = row.name(locale);
    let button = (row == Row::AddMachine)
        .then(|| {
            let rest = update_action_spec(label, enabled, ProjectedPointer::Rest);
            action_rect(frame.area(), slot, rest, theme).map(|button| button.width)
        })
        .flatten();
    let interaction = pointer_surface(pointer)
        .filter(|_| button.is_none())
        .or(is_focused.then_some(Role::SurfaceSelection));
    fill(frame, inner, BASE, interaction, theme);
    let style = |role| on(theme, BASE, interaction, role);
    if is_focused {
        put(
            frame,
            rect.x + 1,
            rect.y,
            1,
            theme.glyphs.navigation_marker,
            style(Role::AccentFocus),
        );
    }
    match (row, button) {
        (Row::AddMachine, Some(width)) => {
            let painted = render_action(
                frame,
                Rect::new(end - width, rect.y, width, 1),
                update_action_spec(label, enabled, pointer),
                theme,
            );
            debug_assert_eq!(painted, Some(Rect::new(end - width, rect.y, width, 1)));
        }
        (Row::FindMachine, _) => {
            let query = page.machine_query();
            let field = match page.text().filter(|_| is_focused) {
                Some((draft, cursor)) => Some(QueryField::Editing {
                    label,
                    query: draft,
                    cursor,
                    placeholder: None,
                }),
                None if !query.is_empty() => Some(QueryField::Retained { label, query }),
                None => None,
            };
            if field.is_none_or(|field| render_query_field(frame, slot, field, theme).is_none()) {
                put(
                    frame,
                    slot.x,
                    slot.y,
                    slot.width,
                    label,
                    style(Role::TextSecondary),
                );
            }
        }
        _ => put(
            frame,
            slot.x,
            slot.y,
            slot.width,
            label,
            style(Role::TextPrimary),
        ),
    }
    hits.record_interaction(HitLayer::Overlay, inner, inner, target, spec);
}

//! The global menu as Search's box: a fixed frame centered in the window, the query with its
//! placeholder and count, a divider joined to the frame, the rows its owner lists under their
//! headings, and the footer. A row names its Action with what the query matched in bold and
//! underlined, then its category, and ends with its key, or with why it cannot run.

use super::super::controls::{
    CheckedState, ControlSurface, NavigationState, PointerPresentation, QueryField, RowContentBand,
    RowFocusCue, RowTracks, paint_row_interaction, render_frame_divider, render_query_field,
};
use super::{
    Keys, Level, Measured, Placed, Row, RowState, effective_binding, exit_label, interaction_spec,
    interaction_state, pointer_presentation, trailing, trailing_width,
};
use crate::action_menu::{
    Listed, Listing, MenuAction, MenuControl, MenuRowNote, MenuView, action_name,
};
use crate::client_view::Bindings;
use crate::localization::Locale;
use crate::search_match::MatchRange;
use crate::terminal_text::{display_width, sanitize_terminal_text, truncate_display};
use crate::tui_hit_map::{HitLayer, HitMapBuilder, InteractionTarget};
use crate::tui_theme::{Role, Theme};
use ratatui::{
    Frame,
    layout::Rect,
    style::{Modifier, Style},
    text::{Line, Span},
    widgets::Paragraph,
};
use std::borrow::Cow;

/// The box's size where the window has room for a name, its category and its key.
const BOX_WIDTH: u16 = 96;
const BOX_HEIGHT: u16 = 26;
/// From this height the box keeps a blank row above its query.
const BLANK_ROW_HEIGHT: u16 = 18;
/// The cells a name keeps beside what its row ends with, and that a description needs to show.
const NAME_MINIMUM: u16 = 4;
/// The blank cells between a name and its description, and before what the row ends with.
const GAP: u16 = 2;

/// The box at its fixed size: `min(96, width − 4)` by `min(26, height − 2)`, whatever it lists.
pub(super) fn measure<'v>(
    menu: MenuView<'v>,
    listing: &Listing,
    content: Rect,
    bindings: &Bindings,
    locale: Locale,
    keys: &Keys,
) -> Measured<'v> {
    let binding_labels = menu
        .actions
        .iter()
        .map(|action| effective_binding(bindings, &menu, action, keys.glyphs))
        .collect();
    let result_actions: Vec<usize> = listing.rows.iter().map(|row| row.action).collect();
    let selected = menu.selected.min(result_actions.len().saturating_sub(1));
    let height = content.height.saturating_sub(2).min(BOX_HEIGHT);
    let exit_label = exit_label(&menu, locale);
    Measured {
        menu,
        binding_labels,
        result_actions,
        selected,
        width: content.width.saturating_sub(4).min(BOX_WIDTH),
        height,
        footer_rows: 1,
        search_rows: 2 + usize::from(height >= BLANK_ROW_HEIGHT),
        reason_rows: 0,
        reason: None,
        exit_label,
    }
}

/// The candidate's place among the rows that can run, which are all the keys move through.
pub(super) fn position(measured: &Measured<'_>) -> String {
    let runnable: Vec<usize> = (0..measured.result_actions.len())
        .filter(|position| measured.menu.unavailable[measured.result_actions[*position]].is_none())
        .collect();
    if runnable.is_empty() {
        return String::new();
    }
    let place = runnable
        .iter()
        .position(|position| *position == measured.selected)
        .map_or(0, |place| place + 1);
    format!("{place}/{}", runnable.len())
}

/// Paints the box inside its frame: the query, the divider and the listed rows.
#[allow(clippy::too_many_arguments)]
pub(super) fn paint(
    frame: &mut Frame<'_>,
    measured: &Measured<'_>,
    listing: &Listing,
    layout: &Placed,
    level: Level,
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) {
    let menu = &measured.menu;
    let inner = layout.inner;
    // Below the Mobile width a row keeps only its name.
    let narrow = frame.area().width < crate::tui_layout::COMPACT_MINIMUM_COLUMNS;
    let query_y = layout.rows_y - 1 - u16::from(layout.divider);
    paint_query(
        frame,
        Rect::new(inner.x, query_y, inner.width, 1),
        menu,
        listing,
        locale,
        theme,
    );
    if layout.divider {
        render_frame_divider(
            frame,
            layout.area.x,
            layout.rows_y - 1,
            layout.area.width,
            theme,
        );
    }
    let mut used = 0;
    let line = |used: usize| layout.rows_y + u16::try_from(used).unwrap_or(0);
    for (position, listed) in listing.rows.iter().enumerate().skip(layout.first) {
        let mut heading = listed.heading;
        if used + usize::from(heading.is_some()) >= layout.rows {
            // The first row shown gives up its heading rather than its place.
            if used > 0 {
                break;
            }
            heading = None;
        }
        if let Some(heading) = heading {
            // A heading only groups the rows after it, so it is quieter than they are.
            frame.render_widget(
                Paragraph::new(truncate_display(
                    locale.menu_heading(heading),
                    usize::from(inner.width),
                    theme.glyphs.ellipsis,
                ))
                .style(theme.style(Role::TextMuted)),
                Rect::new(inner.x, line(used), inner.width, 1),
            );
            used += 1;
        }
        // Only a row that can run is ever the candidate, so where none can the box shows none.
        let state = match level {
            Level::Parent if position == measured.selected => RowState::Open,
            Level::Parent => RowState::Inert,
            Level::Active
                if position == measured.selected
                    && !menu.candidate_hidden
                    && menu.unavailable[listed.action].is_none() =>
            {
                RowState::Candidate
            }
            Level::Active => RowState::Live,
        };
        render_row(
            frame,
            Rect::new(inner.x - 1, line(used), inner.width + 2, 1),
            menu,
            listed,
            Row {
                position,
                action_index: listed.action,
                state,
            },
            measured.binding_labels[listed.action].as_deref(),
            narrow,
            locale,
            theme,
            hits,
        );
        used += 1;
    }
    if listing.rows.is_empty() {
        let query = sanitize_terminal_text(menu.query.unwrap_or_default());
        frame.render_widget(
            Paragraph::new(truncate_display(
                &locale.menu_no_actions_match(&query),
                usize::from(inner.width),
                theme.glyphs.ellipsis,
            ))
            .style(theme.style(Role::TextMuted)),
            Rect::new(inner.x, layout.rows_y, inner.width, 1),
        );
    }
}

/// The query after its label, the placeholder while it is empty, and once something is typed how
/// many rows that can run it found.
fn paint_query(
    frame: &mut Frame<'_>,
    area: Rect,
    menu: &MenuView<'_>,
    listing: &Listing,
    locale: Locale,
    theme: &Theme,
) {
    let count = listing.count.map(|count| {
        truncate_display(
            &locale.search_result_count(count),
            usize::from(area.width / 2),
            theme.glyphs.ellipsis,
        )
    });
    let count_width = count.as_deref().map_or(0, |count| {
        u16::try_from(display_width(count)).unwrap_or(u16::MAX)
    });
    let field_width = if count_width == 0 {
        area.width
    } else {
        area.width.saturating_sub(count_width + GAP)
    };
    // Typing always reaches the menu's query, so the field keeps its editing presentation.
    let _ = render_query_field(
        frame,
        Rect::new(area.x, area.y, field_width, 1),
        QueryField::Editing {
            label: locale.menu_search_label(),
            query: menu.query.unwrap_or_default(),
            cursor: menu.query_cursor,
            placeholder: Some(locale.menu_search_placeholder()),
        },
        theme,
    );
    if let Some(count) = count.filter(|_| count_width > 0) {
        frame.render_widget(
            Paragraph::new(count).style(theme.style(Role::TextMuted)),
            Rect::new(area.right() - count_width, area.y, count_width, 1),
        );
    }
}

/// One listed row: the candidate's marker, the name with its submenu mark, the description, and
/// what the row ends with.
#[allow(clippy::too_many_arguments)]
fn render_row(
    frame: &mut Frame<'_>,
    row: Rect,
    menu: &MenuView<'_>,
    listed: &Listed,
    Row {
        position,
        action_index,
        state: row_state,
    }: Row,
    binding: Option<&str>,
    narrow: bool,
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) {
    let action = &menu.actions[action_index];
    let primary_role = action.declaration().tone.content_role(Role::TextPrimary);
    let marker_width = u16::try_from(display_width(theme.glyphs.navigation_marker).max(1))
        .unwrap_or(u16::MAX)
        .min(row.width.saturating_sub(1));
    let navigation = Rect::new(row.x, row.y, marker_width, 1);
    let name_x = navigation.right();
    // Text stops before the row's right padding cell.
    let content_right = row.right().saturating_sub(1);
    let unavailable = menu.unavailable[action_index];
    // A Key row ends with its key, which is what runs it; any other row that cannot run ends with
    // the reason.
    let ending: Vec<(Cow<'_, str>, Role)> = if narrow {
        Vec::new()
    } else if let Some(reason) = unavailable
        .filter(|_| !matches!(action, MenuAction::Key(_)))
        .and_then(|reason| locale.menu_unavailable(reason))
    {
        vec![(reason.into(), Role::TextSecondary)]
    } else {
        trailing(menu, action_index, binding, locale)
    };
    let ending_width = u16::try_from(trailing_width(&ending)).unwrap_or(u16::MAX);
    // What a row ends with shows whole or not at all, and only beside some of its name.
    let ending_rect = (ending_width > 0
        && content_right
            .saturating_sub(name_x)
            .saturating_sub(ending_width)
            >= GAP + NAME_MINIMUM)
        .then(|| Rect::new(content_right - ending_width, row.y, ending_width, 1));
    let name_end = ending_rect.map_or(content_right, |rect| rect.x - GAP);

    let label = menu.labels[action_index].as_deref();
    let scope = menu.tabs.map(|tabs| tabs.rows[action_index]);
    let name = action_name(
        locale,
        menu.source,
        action,
        label,
        scope,
        theme.glyphs.middle_dot,
    );
    // A submenu's mark follows its name, which gives way first.
    let disclosure = action.submenu().then_some(theme.glyphs.disclosure_closed);
    let disclosure_width = disclosure.map_or(0, |mark| display_width(mark) + 1);
    let name_style = theme.style(primary_role);
    let (mut spans, name_width) = highlighted(
        &name,
        &listed.matched.name,
        usize::from(name_end.saturating_sub(name_x)).saturating_sub(disclosure_width),
        name_style,
        theme.glyphs.ellipsis,
    );
    if let Some(mark) = disclosure {
        spans.push(Span::styled(format!(" {mark}"), name_style));
    }
    let name_cells = u16::try_from(name_width + disclosure_width)
        .unwrap_or(u16::MAX)
        .clamp(1, name_end.saturating_sub(name_x).max(1));
    frame
        .buffer_mut()
        .set_line(name_x, row.y, &Line::from(spans), name_cells);
    let primary = Rect::new(name_x, row.y, name_cells, 1);

    let mut bands = Vec::new();
    if !narrow && listed.described {
        let category = locale.words(action.declaration().action.category.words());
        // The other language's name, when the query found that one, says why the row is here.
        let (text, ranges) = match &listed.matched.alternate {
            Some(ranges) => {
                let other = match locale {
                    Locale::EnUs => Locale::ZhCn,
                    Locale::ZhCn => Locale::EnUs,
                };
                let alternate = action_name(
                    other,
                    menu.source,
                    action,
                    label,
                    scope,
                    theme.glyphs.middle_dot,
                );
                (
                    format!("{alternate} {} {category}", theme.glyphs.middle_dot),
                    ranges.as_slice(),
                )
            }
            None => (category.to_owned(), listed.matched.detail.as_slice()),
        };
        let x = primary.right().saturating_add(GAP);
        let room = name_end.saturating_sub(x);
        if room >= NAME_MINIMUM {
            let (spans, width) = highlighted(
                &text,
                ranges,
                usize::from(room),
                theme.style(Role::TextSecondary),
                theme.glyphs.ellipsis,
            );
            frame
                .buffer_mut()
                .set_line(x, row.y, &Line::from(spans), room);
            let width = u16::try_from(width).unwrap_or(room).min(room);
            if width > 0 {
                bands.push(RowContentBand::semantic(
                    Rect::new(x, row.y, width, 1),
                    Role::TextSecondary,
                ));
            }
        }
    }
    if let Some(rect) = ending_rect {
        let mut x = rect.x;
        for (text, role) in &ending {
            let width = u16::try_from(display_width(text)).unwrap_or(u16::MAX);
            let run = Rect::new(x, rect.y, width.min(rect.right().saturating_sub(x)), 1);
            frame.render_widget(Paragraph::new(text.as_ref()).style(theme.style(*role)), run);
            bands.push(RowContentBand::semantic(run, *role));
            x = x.saturating_add(width);
        }
    }

    let enabled = unavailable.is_none() && !menu.transferring;
    let live = matches!(row_state, RowState::Live | RowState::Candidate) && !menu.transferring;
    let target = InteractionTarget::ActionMenuRow {
        source: menu.source.clone(),
        token: menu.token,
        row: position,
    };
    let spec = interaction_spec(enabled);
    // A split row's painted `▸` opens its submenu; the rest of the row runs it.
    let mark = disclosure
        .filter(|_| live && action.split())
        .map(|mark| {
            let width = u16::try_from(display_width(mark)).unwrap_or(1);
            Rect::new(primary.right().saturating_sub(width), row.y, width, 1).intersection(primary)
        })
        .filter(|rect| !rect.is_empty());
    let mut mark_pointer = PointerPresentation::Rest;
    if let Some(rect) = mark {
        let mark_target = InteractionTarget::ActionMenuControl {
            source: menu.source.clone(),
            token: menu.token,
            control: MenuControl::OpenSubmenu(position),
        };
        mark_pointer = pointer_presentation(hits.projected_pointer(
            HitLayer::Overlay,
            rect,
            rect,
            &mark_target,
            spec,
        ));
        hits.record_interaction(HitLayer::Overlay, rect, rect, mark_target, spec);
    }
    let pointer = if live {
        match pointer_presentation(hits.projected_pointer(
            HitLayer::Overlay,
            row,
            row,
            &target,
            spec,
        )) {
            PointerPresentation::Rest => mark_pointer,
            pointer => pointer,
        }
    } else {
        PointerPresentation::Rest
    };
    let navigation_state = match row_state {
        RowState::Candidate => NavigationState::Provisional,
        RowState::Open => NavigationState::Open,
        RowState::Live | RowState::Inert => NavigationState::None,
    };
    let applied = if menu.notes[action_index] == Some(MenuRowNote::Applied) {
        CheckedState::Checked
    } else {
        CheckedState::Unchecked
    };
    let painted = paint_row_interaction(
        frame,
        row,
        RowTracks::new(RowFocusCue::EnclosingFrame, primary)
            .with_provisional(navigation)
            .with_primary_role(primary_role),
        &bands,
        ControlSurface::Overlay,
        interaction_state(navigation_state, enabled, pointer, applied),
        theme,
    )
    .expect("listed-row geometry was resolved before painting");
    debug_assert_eq!(painted, row);
    // Change machine ends with the machine the Workspace runs on, in that machine's color.
    if enabled
        && matches!(action, MenuAction::ChangeMachine)
        && matches!(ending.as_slice(), [(_, Role::TextSecondary)])
        && let (Some(color), Some(rect)) = (menu.here_color, ending_rect)
    {
        let interaction = matches!(
            navigation_state,
            NavigationState::Provisional | NavigationState::Open
        )
        .then_some(Role::SurfaceSelection);
        frame.buffer_mut().set_style(
            rect,
            theme.machine_name_style(color, interaction, Style::new()),
        );
    }
    if live {
        hits.record_interaction(HitLayer::Overlay, row, painted, target, spec);
    }
}

/// A text in `style` within `width` cells with its matched characters bold and underlined, cut
/// with the ellipsis where it does not fit; and the cells it takes.
fn highlighted(
    text: &str,
    ranges: &[MatchRange],
    width: usize,
    style: Style,
    ellipsis: &str,
) -> (Vec<Span<'static>>, usize) {
    let whole = display_width(text);
    let cut = whole > width;
    let limit = if cut {
        width.saturating_sub(display_width(ellipsis))
    } else {
        width
    };
    let marked = style.add_modifier(Modifier::BOLD | Modifier::UNDERLINED);
    let mut spans = Vec::new();
    let mut run = String::new();
    let mut run_marked = false;
    let mut used = 0;
    for (index, character) in text.chars().enumerate() {
        let cells = display_width(character.encode_utf8(&mut [0; 4]));
        if used + cells > limit {
            break;
        }
        let on = ranges.iter().any(|range| range.contains(&index));
        if on != run_marked && !run.is_empty() {
            let style = if run_marked { marked } else { style };
            spans.push(Span::styled(std::mem::take(&mut run), style));
        }
        run_marked = on;
        run.push(character);
        used += cells;
    }
    if !run.is_empty() {
        spans.push(Span::styled(run, if run_marked { marked } else { style }));
    }
    if cut && width >= display_width(ellipsis) {
        spans.push(Span::styled(ellipsis.to_owned(), style));
        used += display_width(ellipsis);
    }
    (spans, used)
}

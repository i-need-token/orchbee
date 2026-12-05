//! The global menu as Search's box: a fixed frame centered in the window, the query with its
//! placeholder and count, Search's filter strip, a divider joined to the frame, the rows its owner
//! lists under their headings, and the footer. A row names its Action with what the query matched
//! in bold and underlined, then its category, and ends with its key, or with why it cannot run;
//! an Agent, a Workspace or a setting shows what its owner gives Search. An Agent and a Workspace
//! start with the mark the sidebar gives them, and every name moves over to line up after it.

use super::super::controls::{
    Availability, CheckedState, ControlSurface, CurrentState, FocusState, InteractionState,
    NavigationState, OperationState, PointerPresentation, QueryField, RowContentBand, RowFocusCue,
    RowTracks, paint_row_interaction, render_frame_divider, render_query_field,
};
use super::{
    Keys, Level, Measured, Placed, Row, RowState, effective_binding, exit_label, interaction_spec,
    interaction_state, pointer_presentation, trailing, trailing_width,
};
use crate::action_menu::{
    Listed, Listing, MenuAction, MenuControl, MenuRowNote, MenuView, SearchRow, SearchView,
    action_name,
};
use crate::client_actions::SearchGlyph;
use crate::client_view::Bindings;
use crate::localization::{Locale, SearchFilter, SearchKind};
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

/// The filter the box lists under: Search's, or Actions for the global menu, which lists what
/// Search's Actions filter does.
fn filter(menu: &MenuView<'_>) -> SearchFilter {
    menu.search
        .map_or(SearchFilter::Only(SearchKind::Actions), |search| {
            search.filter
        })
}

/// The box's fixed size in `content`: `min(96, width − 4)` by `min(26, height − 2)`, whatever it
/// lists. A menu opened from it goes on in a box of the same size.
pub(super) fn frame_size(content: Rect) -> (u16, u16) {
    (
        content.width.saturating_sub(4).min(BOX_WIDTH),
        content.height.saturating_sub(2).min(BOX_HEIGHT),
    )
}

/// The rows above the box's list for its query: a blank row where the box is tall enough, the
/// query and the divider.
pub(super) fn query_rows(height: u16) -> usize {
    2 + usize::from(height >= BLANK_ROW_HEIGHT)
}

/// The box at its fixed size, whatever it lists.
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
    let (width, height) = frame_size(content);
    let exit_label = exit_label(&menu, locale);
    Measured {
        menu,
        binding_labels,
        result_actions,
        selected,
        width,
        height,
        footer_rows: 1,
        search_rows: query_rows(height),
        strip: menu.search.is_some(),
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

/// Paints the box inside its frame: the query, Search's strip, the divider and the listed rows.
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
    // Below the Mobile width a row keeps only its name, and an Agent its state.
    let narrow = frame.area().width < crate::tui_layout::COMPACT_MINIMUM_COLUMNS;
    // Where a listed row starts with a mark, every row leaves its track so the names line up.
    let glyphs = menu.search.is_some_and(|search| {
        listing.rows.iter().any(|listed| {
            search
                .entry(listed.action)
                .is_some_and(|entry| entry.glyph.is_some())
        })
    });
    // The rows that repeat the query show the text the filter matches, as it can be painted.
    let query = sanitize_terminal_text(menu.query.unwrap_or_default());
    let matched = menu
        .search
        .map_or(query.as_ref(), |search| search.matched(&query))
        .trim();
    let query_y = layout.rows_y - 1 - u16::from(layout.divider) - u16::from(layout.strip);
    paint_query(
        frame,
        Rect::new(inner.x, query_y, inner.width, 1),
        menu,
        listing,
        locale,
        theme,
    );
    if let Some(search) = menu.search.filter(|_| layout.strip) {
        paint_strip(
            frame,
            Rect::new(inner.x, query_y + 1, inner.width, 1),
            menu,
            search,
            listing,
            level == Level::Active && !menu.transferring,
            narrow,
            locale,
            theme,
            hits,
        );
    }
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
                    &locale.menu_heading(heading, matched),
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
            matched,
            Tracks { narrow, glyphs },
            locale,
            theme,
            hits,
        );
        used += 1;
    }
    if listing.rows.is_empty() {
        let words = if matched.is_empty() {
            locale.search_empty(filter(menu)).to_owned()
        } else {
            locale.search_no_match(filter(menu), matched)
        };
        frame.render_widget(
            Paragraph::new(truncate_display(
                &words,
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
            placeholder: Some(locale.search_placeholder(filter(menu))),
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

/// One label of Search's strip: its whole extent, its name, and the count after the name.
struct StripLabel<'a> {
    rect: Rect,
    primary: Rect,
    name: &'a str,
    count: Option<(Rect, String)>,
    current: bool,
    /// The filter a press shows; none while the box takes no pointer input.
    shows: Option<SearchFilter>,
}

/// Search's filter strip: each filter's name, and once something is typed how many results it
/// holds, the shown one current. Where the whole strip does not fit, the shown filter's name sits
/// between the controls that show the filter before and after it.
#[allow(clippy::too_many_arguments)]
fn paint_strip(
    frame: &mut Frame<'_>,
    area: Rect,
    menu: &MenuView<'_>,
    search: SearchView<'_>,
    listing: &Listing,
    live: bool,
    narrow: bool,
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) {
    let cells = |text: &str| u16::try_from(display_width(text)).unwrap_or(u16::MAX);
    let labels: Vec<(SearchFilter, &str, Option<String>)> = SearchFilter::STRIP
        .iter()
        .map(|filter| {
            let count = match filter {
                SearchFilter::Only(kind) => {
                    listing.kind_count(*kind).map(|count| count.to_string())
                }
                SearchFilter::All => None,
            };
            (*filter, locale.search_filter(*filter), count)
        })
        .collect();
    // A label is its name and count between blanks, all of it the target.
    let width = |name: &str, count: Option<&String>| {
        cells(name)
            .saturating_add(count.map_or(0, |count| cells(count).saturating_add(1)))
            .saturating_add(2)
    };
    let whole = labels.iter().fold(0u16, |sum, (_, name, count)| {
        sum.saturating_add(width(name, count.as_ref()))
    });
    let mut painted = Vec::new();
    if narrow || whole > area.width {
        let name = locale.search_filter(search.filter);
        let (previous, next) = (theme.glyphs.previous, theme.glyphs.next);
        let named = cells(name).saturating_add(2);
        if cells(previous)
            .saturating_add(named)
            .saturating_add(cells(next))
            > area.width
        {
            return;
        }
        let back = Rect::new(area.x, area.y, cells(previous), 1);
        let shown = Rect::new(back.right(), area.y, named, 1);
        let forward = Rect::new(shown.right(), area.y, cells(next), 1);
        painted.push(StripLabel {
            rect: back,
            primary: back,
            name: previous,
            count: None,
            current: false,
            shows: live.then(|| search.filter.cycled(false)),
        });
        painted.push(StripLabel {
            rect: shown,
            primary: Rect::new(shown.x + 1, area.y, cells(name), 1),
            name,
            count: None,
            current: true,
            shows: None,
        });
        painted.push(StripLabel {
            rect: forward,
            primary: forward,
            name: next,
            count: None,
            current: false,
            shows: live.then(|| search.filter.cycled(true)),
        });
    } else {
        let mut x = area.x;
        for (filter, name, count) in labels {
            let rect = Rect::new(x, area.y, width(name, count.as_ref()), 1);
            let primary = Rect::new(x + 1, area.y, cells(name), 1);
            let count = count.map(|count| {
                (
                    Rect::new(primary.right() + 1, area.y, cells(&count), 1),
                    count,
                )
            });
            painted.push(StripLabel {
                rect,
                primary,
                name,
                count,
                current: filter == search.filter,
                shows: live.then_some(filter),
            });
            x = rect.right();
        }
    }
    for label in painted {
        paint_strip_label(frame, menu, label, theme, hits);
    }
}

/// A strip label: the shown filter's name is current, primary, bold and underlined; another rests
/// secondary and rises to primary under the pointer; a count stays muted.
fn paint_strip_label(
    frame: &mut Frame<'_>,
    menu: &MenuView<'_>,
    label: StripLabel<'_>,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) {
    let spec = interaction_spec(true);
    let target = label
        .shows
        .map(|filter| InteractionTarget::ActionMenuControl {
            source: menu.source.clone(),
            token: menu.token,
            control: MenuControl::Filter(filter),
        });
    let pointer = target.as_ref().map_or(PointerPresentation::Rest, |target| {
        pointer_presentation(hits.projected_pointer(
            HitLayer::Overlay,
            label.rect,
            label.rect,
            target,
            spec,
        ))
    });
    let pressed = matches!(pointer, PointerPresentation::Pressed);
    let role = if label.current || pressed || matches!(pointer, PointerPresentation::Hovered) {
        Role::TextPrimary
    } else {
        Role::TextSecondary
    };
    let buffer = frame.buffer_mut();
    buffer.set_string(
        label.primary.x,
        label.primary.y,
        label.name,
        theme.style(role),
    );
    let mut bands = Vec::new();
    if let Some((rect, count)) = &label.count {
        buffer.set_string(rect.x, rect.y, count, theme.style(Role::TextMuted));
        bands.push(RowContentBand::semantic(*rect, Role::TextMuted));
    }
    let state = InteractionState::new(
        FocusState::Unfocused,
        pointer,
        NavigationState::None,
        if label.current {
            CurrentState::Current
        } else {
            CurrentState::NotCurrent
        },
        CheckedState::Unchecked,
        Availability::Enabled,
        OperationState::Idle,
    );
    if paint_row_interaction(
        frame,
        label.rect,
        RowTracks::new(RowFocusCue::EnclosingFrame, label.primary).with_primary_role(role),
        &bands,
        ControlSurface::Overlay,
        state,
        theme,
    )
    .is_none()
    {
        return;
    }
    // Being current already makes the name bold; a press does too.
    let mut marks = Modifier::empty();
    if label.current {
        marks |= Modifier::UNDERLINED;
    }
    if pressed {
        marks |= Modifier::BOLD;
    }
    frame
        .buffer_mut()
        .set_style(label.primary, Style::new().add_modifier(marks));
    if let Some(target) = target {
        hits.record_interaction(HitLayer::Overlay, label.rect, label.rect, target, spec);
    }
}

/// What a row Search adds says when it offers another place to look, with the text it repeats.
fn fallback_name(row: &SearchRow, count: Option<usize>, matched: &str, locale: Locale) -> String {
    let count = count.unwrap_or_default();
    match row {
        SearchRow::ShowAll(kind) => locale.search_show_all(*kind, count),
        SearchRow::SearchEverything => locale.search_everything(matched, count),
        SearchRow::FindInTerminal => locale.search_find_in_terminal(matched),
        // An Agent, a Workspace and a setting are named by their owners.
        SearchRow::Agent(_) | SearchRow::Workspace(_) | SearchRow::Setting(_) => String::new(),
    }
}

/// What every listed row of one paint leaves room for.
#[derive(Clone, Copy)]
struct Tracks {
    /// The window is narrower than the Compact tier.
    narrow: bool,
    /// A listed row starts with a mark.
    glyphs: bool,
}

/// The mark a row starts with, as the sidebar paints it, in its role: an Agent's in its state's,
/// the current Workspace's in primary text, and every mark of a place whose machine is not
/// connected grey.
fn mark(glyph: SearchGlyph, disconnected: bool, theme: &Theme) -> (&'static str, Role) {
    let text = match glyph {
        SearchGlyph::Agent(state) => theme.agent_glyph(state),
        SearchGlyph::Workspace { current: true } => theme.glyphs.workspace_mark_current,
        SearchGlyph::Workspace { current: false } => theme.glyphs.workspace_mark,
    };
    let role = match glyph {
        _ if disconnected => Role::TextMuted,
        SearchGlyph::Agent(state) => Theme::agent_role(state),
        SearchGlyph::Workspace { current: true } => Role::TextPrimary,
        SearchGlyph::Workspace { current: false } => Role::TextSecondary,
    };
    (text, role)
}

/// One listed row: the candidate's marker, an Agent's or a Workspace's mark, the name with its
/// submenu mark, the description, and what the row ends with.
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
    matched: &str,
    Tracks { narrow, glyphs }: Tracks,
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) {
    let action = &menu.actions[action_index];
    let entry = menu.search.and_then(|search| search.entry(action_index));
    let disconnected = entry.is_some_and(|entry| entry.disconnected);
    // A place on a machine that is not connected is grey throughout.
    let primary_role = if disconnected {
        Role::TextMuted
    } else {
        action.declaration().tone.content_role(Role::TextPrimary)
    };
    let marker_width = u16::try_from(display_width(theme.glyphs.navigation_marker).max(1))
        .unwrap_or(u16::MAX)
        .min(row.width.saturating_sub(1));
    let navigation = Rect::new(row.x, row.y, marker_width, 1);
    // The mark's track is one cell and the blank after it.
    let name_x = navigation
        .right()
        .saturating_add(if glyphs { 2 } else { 0 });
    let mut bands = Vec::new();
    if let Some(glyph) = entry.and_then(|entry| entry.glyph).filter(|_| glyphs) {
        let (text, role) = mark(glyph, disconnected, theme);
        let rect = Rect::new(navigation.right(), row.y, 1, 1);
        frame.render_widget(Paragraph::new(text).style(theme.style(role)), rect);
        // An Agent's state keeps its own color over the row's surface, as on a sidebar row.
        bands.push(if matches!(glyph, SearchGlyph::Agent(_)) && !disconnected {
            RowContentBand::explicit(rect)
        } else {
            RowContentBand::semantic(rect, role)
        });
    }
    // Text stops before the row's right padding cell.
    let content_right = row.right().saturating_sub(1);
    let unavailable = menu.unavailable[action_index];
    // An Agent's state word is in the state's color, which no text role names.
    let state_word = entry.and_then(|entry| match entry.glyph {
        Some(SearchGlyph::Agent(state)) if !entry.disconnected => Some(Theme::agent_role(state)),
        _ => None,
    });
    // A Key row ends with its key, which is what runs it; any other row that cannot run ends with
    // the reason. A narrow row ends only with an Agent's state.
    let ending: Vec<(Cow<'_, str>, Role)> = if let Some(entry) = entry {
        let end = if entry.disconnected {
            Some((locale.search_not_connected(), Role::TextMuted))
        } else {
            entry
                .end
                .as_deref()
                .map(|end| (end, state_word.unwrap_or(Role::TextSecondary)))
        };
        end.filter(|_| !narrow || matches!(entry.glyph, Some(SearchGlyph::Agent(_))))
            .map(|(end, role)| (end.into(), role))
            .into_iter()
            .collect()
    } else if narrow {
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
    let name: Cow<'_, str> = match (entry, action) {
        (Some(entry), _) => entry.name.as_str().into(),
        (None, MenuAction::Search(row)) => fallback_name(row, listed.count, matched, locale).into(),
        _ => action_name(
            locale,
            menu.source,
            action,
            label,
            scope,
            theme.glyphs.middle_dot,
        )
        .into(),
    };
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

    let detail_role = if disconnected {
        Role::TextMuted
    } else {
        Role::TextSecondary
    };
    if !narrow && listed.described {
        let detail = entry.map_or_else(
            || locale.words(action.declaration().action.category.words()),
            |entry| entry.detail.as_str(),
        );
        // The other language's name, when the query found that one, says why the row is here.
        let (text, ranges) = match &listed.matched.alternate {
            Some(ranges) => {
                let alternate: Cow<'_, str> = match entry {
                    Some(entry) => entry.alternate.as_deref().unwrap_or_default().into(),
                    None => action_name(
                        locale.other(),
                        menu.source,
                        action,
                        label,
                        scope,
                        theme.glyphs.middle_dot,
                    )
                    .into(),
                };
                let text = if detail.is_empty() {
                    alternate.into_owned()
                } else {
                    format!("{alternate} {} {detail}", theme.glyphs.middle_dot)
                };
                (text, ranges.as_slice())
            }
            None => (detail.to_owned(), listed.matched.detail.as_slice()),
        };
        let x = primary.right().saturating_add(GAP);
        let room = name_end.saturating_sub(x);
        if room >= NAME_MINIMUM && !text.is_empty() {
            let (spans, width) = highlighted(
                &text,
                ranges,
                usize::from(room),
                theme.style(detail_role),
                theme.glyphs.ellipsis,
            );
            frame
                .buffer_mut()
                .set_line(x, row.y, &Line::from(spans), room);
            let width = u16::try_from(width).unwrap_or(room).min(room);
            if width > 0 {
                bands.push(RowContentBand::semantic(
                    Rect::new(x, row.y, width, 1),
                    detail_role,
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
            bands.push(if state_word == Some(*role) {
                RowContentBand::explicit(run)
            } else {
                RowContentBand::semantic(run, *role)
            });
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

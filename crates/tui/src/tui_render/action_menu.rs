//! Retained action-menu projection; only a complete successful frame arms input.

use crate::{
    action_menu::menu_binding_action,
    action_menu::{
        KeyRow, MenuAction, MenuAnchor, MenuControl, MenuDraw, MenuHeading, MenuRowNote,
        MenuTarget, MenuView, TabMenuScope, action_name, machine_name,
    },
    client_view::{Binding, Bindings, KeyCode, KeyLabels, Modifiers, join_key_labels},
    existing_branch::BranchesNote,
    localization::Locale,
    terminal_text::{
        display_width, sanitize_terminal_text, truncate_display, truncate_display_middle,
    },
    tui_hit_map::{
        HitLayer, HitMapBuilder, HitTarget, InteractionSpec, InteractionTarget, PrimaryContract,
        ProjectedPointer,
    },
    tui_presentation::ModalPresentation,
    tui_theme::{GlyphMode, Role, Theme},
};
use ratatui::{
    Frame,
    layout::Rect,
    style::{Modifier, Style},
    text::{Line, Span},
    widgets::{Padding, Paragraph},
};
use std::borrow::Cow;

mod listed;
mod machines;

use super::controls::{
    ActionKind, ActionSpec, Availability, CheckedState, ControlSurface, CurrentState, FocusState,
    IconActionGlyph, IconActionSpec, InteractionState, KeyHint, NavigationState, OperationState,
    PointerPresentation, QueryField, RowContentBand, RowFocusCue, RowTracks, measure_overlay_hints,
    paint_row_interaction, render_divider, render_frame_divider, render_overlay_hints,
    render_query_field,
};

/// Keeps the right-aligned effective chord visually independent from the action label.
const ROW_BINDING_GAP: u16 = 2;

/// The key labels a frame's footer and widths are measured with.
struct Keys {
    glyphs: KeyLabels,
    exit: String,
    enter: String,
}

/// The cells a cascaded list's query row leaves for the query itself.
const QUERY_ROOM: usize = 12;

/// How wide a list of branches is that a query leads, whatever branches a text brings.
const SEARCHED_BRANCHES_WIDTH: usize = 60;
/// The cells of a branch's name that its row's end leaves it, where the name has as many.
const BRANCH_NAME_MINIMUM: usize = 16;
/// The cells that the end of a branch's row needs to show that a Workspace has it.
const BRANCH_END_MINIMUM: usize = 12;

/// One menu frame's rows, candidate and natural size, before it is placed.
struct Measured<'v> {
    menu: MenuView<'v>,
    binding_labels: Vec<Option<String>>,
    result_actions: Vec<usize>,
    selected: usize,
    width: u16,
    height: u16,
    footer_rows: usize,
    /// The query row and the divider under it, or none.
    search_rows: usize,
    /// Whether Search's filter strip sits between the query row and the divider.
    strip: bool,
    reason_rows: usize,
    /// The words the frame paints for its candidate, if any.
    reason: Option<&'static str>,
    exit_label: &'static str,
}

/// A placed frame's interior and the result window it shows.
struct Placed {
    area: Rect,
    inner: Rect,
    rows: usize,
    first: usize,
    visible_rows: usize,
    rows_y: u16,
    /// Whether the divider under the query row fits; it is the first row a short frame gives up.
    divider: bool,
    /// Whether Search's filter strip fits, which a short frame gives up after the divider.
    strip: bool,
}

/// How a frame's rows take input: the open menu, or a cascade parent kept painted beside it.
#[derive(Clone, Copy, Eq, PartialEq)]
enum Level {
    Active,
    Parent,
}

/// Paints the open menu, and for a cascade every parent beside it. Every frame must fit;
/// a cascade that cannot place one of its frames is not presented at all.
#[allow(clippy::too_many_arguments)]
pub(super) fn render(
    frame: &mut Frame<'_>,
    content: Rect,
    menu: MenuView<'_>,
    parents: &[MenuView<'_>],
    bindings: &Bindings,
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) -> ModalPresentation<MenuDraw> {
    if content.width < 16 || content.height < if menu.context_menu { 3 } else { 5 } {
        return ModalPresentation::NotPresented;
    }
    let glyphs = theme.glyphs.key_labels();
    let keys = Keys {
        glyphs,
        exit: glyphs.label(&Binding::new(KeyCode::Esc, Modifiers::NONE)),
        enter: glyphs.label(&Binding::new(KeyCode::Enter, Modifiers::NONE)),
    };
    let mut levels = Vec::with_capacity(parents.len() + 1);
    for (index, view) in parents
        .iter()
        .copied()
        .chain(std::iter::once(menu))
        .enumerate()
    {
        let level = if index == parents.len() {
            Level::Active
        } else {
            Level::Parent
        };
        let Some(measured) = measure(view, level, content, bindings, locale, theme, &keys) else {
            return ModalPresentation::NotPresented;
        };
        levels.push(measured);
    }
    let mut placed: Vec<Placed> = Vec::with_capacity(levels.len());
    for (index, measured) in levels.iter().enumerate() {
        let area = match placed.last() {
            None => place_root(measured, content, hits),
            Some(parent) => {
                let open = &levels[index - 1];
                row_y(open, parent, open.selected)
                    .and_then(|row| place_child(parent.area, row, measured, content))
            }
        };
        let Some(layout) = area.and_then(|area| layout(measured, area, theme)) else {
            return ModalPresentation::NotPresented;
        };
        placed.push(layout);
    }
    let (Some(active), Some(active_layout)) = (levels.last(), placed.last()) else {
        return ModalPresentation::NotPresented;
    };
    let Some(chrome) = Chrome::admit(frame.area(), active, active_layout, locale, theme, &keys)
    else {
        return ModalPresentation::NotPresented;
    };

    // Admission is complete. Only a menu that will paint may replace lower overlay hits and claim
    // the unresolved pointer backdrop for this frame.
    hits.start_action_menu();
    for (index, (measured, layout)) in levels.iter().zip(&placed).enumerate() {
        let level = if index + 1 == levels.len() {
            Level::Active
        } else {
            Level::Parent
        };
        paint_frame(frame, measured, layout, level, locale, theme, hits);
    }
    chrome.paint(frame, active, active_layout, locale, theme, hits);

    let rows_height = u16::try_from(active_layout.rows).unwrap_or(u16::MAX);
    let inner = active_layout.inner;
    hits.record(
        HitLayer::OverlaySurface,
        Rect::new(
            inner.x - 1,
            active_layout.rows_y,
            inner.width + 2,
            rows_height,
        ),
        HitTarget::ListScroll(crate::tui_hit_map::ListScrollTarget::Menu(
            active.menu.token,
        )),
    );
    hits.record(
        HitLayer::OverlaySurface,
        active_layout.area,
        HitTarget::OverlaySurface,
    );
    // A click on the parent of a cascade returns to it; the submenu's frame keeps its own cells.
    // Each other enabled parent row is its own return target, so a pointer can choose it; the
    // first region recorded wins, so the rest of the frame returns to the opening row.
    if let Some(index) = placed.len().checked_sub(2) {
        let (opener, parent) = (&levels[index], &placed[index]);
        let target = |control| InteractionTarget::ActionMenuControl {
            source: active.menu.source.clone(),
            token: active.menu.token,
            control,
        };
        let spec = interaction_spec(true);
        for position in parent.first..parent.first + parent.visible_rows {
            let enabled = opener
                .result_actions
                .get(position)
                .is_some_and(|action| opener.menu.unavailable[*action].is_none());
            let Some(y) =
                row_y(opener, parent, position).filter(|_| enabled && position != opener.selected)
            else {
                continue;
            };
            let row = Rect::new(parent.inner.x - 1, y, parent.inner.width + 2, 1);
            for rect in subtract(row, active_layout.area) {
                let control = MenuControl::ParentRow(position);
                hits.record_interaction(HitLayer::Overlay, rect, rect, target(control), spec);
            }
        }
        for rect in subtract(parent.area, active_layout.area) {
            hits.record_interaction(
                HitLayer::Overlay,
                rect,
                rect,
                target(MenuControl::Back),
                spec,
            );
        }
    }
    for layout in &placed[..placed.len() - 1] {
        hits.record(
            HitLayer::OverlaySurface,
            layout.area,
            HitTarget::OverlaySurface,
        );
    }
    ModalPresentation::Presented(MenuDraw {
        token: active.menu.token,
        first: active_layout.first,
        visible_rows: active_layout.visible_rows,
        selected: active.selected,
        candidate_visible: !active.menu.candidate_hidden,
        result_actions: active.result_actions.clone(),
    })
}

fn measure<'v>(
    menu: MenuView<'v>,
    level: Level,
    content: Rect,
    bindings: &Bindings,
    locale: Locale,
    theme: &Theme,
    keys: &Keys,
) -> Option<Measured<'v>> {
    if let Some(listing) = menu.listing {
        return Some(listed::measure(
            menu, listing, content, bindings, locale, keys,
        ));
    }
    let footer_rows = usize::from(!menu.context_menu);
    let binding_labels = menu
        .actions
        .iter()
        .map(|action| effective_binding(bindings, &menu, action, keys.glyphs))
        .collect::<Vec<_>>();
    let result_actions =
        search_result_actions(&menu, bindings, locale, keys.glyphs, &binding_labels);
    let selected = menu
        .pending_selected_action
        .and_then(|action| {
            result_actions
                .iter()
                .position(|index| menu.actions.get(*index) == Some(action))
        })
        .unwrap_or_else(|| {
            if result_actions.is_empty() {
                0
            } else {
                menu.selected.min(result_actions.len() - 1)
            }
        });
    let marker_width = display_width(theme.glyphs.navigation_marker);
    if marker_width == 0 {
        return None;
    }
    let desired = menu
        .actions
        .iter()
        .enumerate()
        .map(|(index, action)| {
            let label = action_label(
                locale,
                menu.source,
                action,
                menu.labels[index].as_deref(),
                menu.tabs.map(|tabs| tabs.rows[index]),
                theme.glyphs.middle_dot,
                theme.glyphs.disclosure_closed,
            );
            let trailing = trailing(&menu, index, binding_labels[index].as_deref(), locale);
            marker_width
                .saturating_add(check_track_width(menu.source, action, theme))
                .saturating_add(if matches!(action, MenuAction::ShowPanelTerminal { .. }) {
                    4
                } else {
                    0
                })
                .saturating_add(display_width(&label))
                // A folder row's machine mark is part of its name, which tells the row from the
                // same folder's row on another machine.
                .saturating_add(
                    menu.folder_marks
                        .get(index)
                        .and_then(Option::as_ref)
                        .map_or(0, crate::machine_marks::Mark::width),
                )
                .saturating_add(match trailing_width(&trailing) {
                    0 => 0,
                    width => width.saturating_add(usize::from(ROW_BINDING_GAP)),
                })
                // The frame's two edges, then the row's right padding cell and one blank
                // cell after its content.
                .saturating_add(4)
        })
        .max()
        .unwrap_or(16);
    // A group heading starts in the label column of the rows it introduces.
    let desired = (0..result_actions.len())
        .filter_map(|position| menu.result_heading_before(&result_actions, position))
        .map(|heading| {
            marker_width
                .saturating_add(heading_indent(menu.source, theme))
                .saturating_add(display_width(&locale.menu_heading(heading, "")))
                .saturating_add(heading_note(&menu, heading, locale).map_or(0, |note| {
                    display_width(&note).saturating_add(usize::from(ROW_BINDING_GAP))
                }))
                .saturating_add(4)
        })
        .fold(desired, usize::max);
    let desired = if result_actions.is_empty() {
        // Preserve the full message inside the one-cell frame and horizontal padding on both sides.
        desired.max(display_width(no_results(&menu, locale)).saturating_add(4))
    } else {
        desired
    };
    let exit_label = exit_label(&menu, locale);
    // A footer-owning menu widens until its exit button, exit and run hints, and the widest
    // position counter share one row inside the frame and its padding.
    let desired = if menu.context_menu {
        desired
    } else {
        let count = result_actions.len().max(1);
        measure_overlay_hints(
            &[
                KeyHint::new(keys.exit.as_str(), exit_label),
                KeyHint::new(keys.enter.as_str(), locale.menu_run_hint()),
            ],
            theme,
        )
        .map_or(desired, |hints| {
            desired.max(
                // The exit button paints ` [ label ]`, then a two-cell gap precedes the hints.
                display_width(exit_label)
                    .saturating_add(7)
                    .saturating_add(hints)
                    .saturating_add(1)
                    .saturating_add(display_width(&format!("{count}/{count}")))
                    .saturating_add(4),
            )
        })
    };
    // A cascaded list's query row keeps its label, some room to type, and the match count.
    let desired = if menu.context_menu && menu.query.is_some() {
        desired.max(
            display_width(locale.menu_search_label())
                .saturating_add(QUERY_ROOM)
                .saturating_add(display_width(&locale.menu_search_count(menu.actions.len())))
                .saturating_add(7),
        )
    } else {
        desired
    };
    // The candidate's reason shows whole wherever the screen is wide enough: on a context menu's
    // bottom edge, between its corner, rule and a blank cell on each side, or on the global menu's
    // reason row inside the frame and its padding. Only a reason the frame shows counts, so a
    // reason on any other row, or on a hidden candidate, adds no width.
    let reason = shown_reason(&menu, &result_actions, selected, level, locale);
    let reason_room = if menu.context_menu { 6 } else { 4 };
    let desired = reason.map_or(desired, |reason| {
        desired.max(display_width(reason).saturating_add(reason_room))
    });
    let desired = if menu.source.lists_branches() && menu.query.is_some() {
        SEARCHED_BRANCHES_WIDTH
    } else {
        desired
    };
    let width = u16::try_from(desired.max(26))
        .unwrap_or(u16::MAX)
        .min(content.width);
    // Typing never moves the query or the footer: while a query filters the rows, the frame keeps
    // the size of the unsearched menu it opened as, rather than resizing and moving to stay
    // centred; a longer result scrolls.
    let unsearched = menu
        .query
        .is_some_and(|query| !query.is_empty())
        .then(|| unsearched_actions(&menu));
    // The global menu's reason row exists only while one of the rows has a reason to show. A context
    // menu keeps its height whatever its rows' availability: the reason takes the frame's bottom edge.
    let reason_rows = usize::from(
        !menu.context_menu
            && result_actions
                .iter()
                .chain(unsearched.iter().flatten())
                .any(|index| {
                    menu.unavailable[*index]
                        .is_some_and(|reason| locale.menu_unavailable(reason).is_some())
                }),
    );
    let sized_by = unsearched.as_deref().unwrap_or(&result_actions);
    let result_row_count = if sized_by.is_empty() {
        1
    } else {
        menu.result_row_height(sized_by, 0, sized_by.len())
    };
    // A long list of Agents or branches scrolls instead of filling the terminal, as in the window.
    let searched_branches = menu.source.lists_branches() && menu.query.is_some();
    let result_row_count = if searched_branches {
        // A typed text can bring other rows, under which the frame stays as it is.
        crate::action_menu::ROWS_WITHOUT_QUERY
    } else if menu.source.lists_branches() || matches!(menu.source, MenuTarget::MoreAgents { .. }) {
        result_row_count.min(crate::action_menu::ROWS_WITHOUT_QUERY)
    } else {
        result_row_count
    };
    // A menu opened from the global menu goes on in its box, as Search's box keeps its size
    // whatever it lists.
    let (width, height, search_rows) = if menu.in_box {
        let (width, height) = listed::frame_size(content);
        let search_rows = if menu.query.is_some() {
            listed::query_rows(height)
        } else {
            0
        };
        (width, height, search_rows)
    } else {
        let search_rows = if menu.query.is_some() { 2 } else { 0 };
        let height = u16::try_from(result_row_count + search_rows + 2 + footer_rows + reason_rows)
            .unwrap_or(u16::MAX);
        (width, height, search_rows)
    };
    Some(Measured {
        menu,
        binding_labels,
        result_actions,
        selected,
        width,
        height,
        footer_rows,
        search_rows,
        strip: false,
        reason_rows,
        reason,
        exit_label,
    })
}

/// The words of the footer's exit: Cancel while an action is under way, Back in a submenu that
/// replaced its parent, otherwise Close.
fn exit_label(menu: &MenuView<'_>, locale: Locale) -> &'static str {
    if menu.transferring {
        locale.menu_cancel_hint()
    } else if menu.has_parent {
        locale.menu_back_button()
    } else {
        locale.menu_close_button()
    }
}

/// The words a frame paints for its candidate: only the open menu's visible candidate explains why
/// it is unavailable, and only a reason its locale words.
fn shown_reason(
    menu: &MenuView<'_>,
    result_actions: &[usize],
    selected: usize,
    level: Level,
    locale: Locale,
) -> Option<&'static str> {
    if level != Level::Active || menu.candidate_hidden || menu.source.reasons_on_rows() {
        return None;
    }
    locale.menu_unavailable(menu.unavailable[*result_actions.get(selected)?]?)
}

/// The complete trigger that owns an anchor cell in the frame being drawn, else the cell itself.
/// A resize can leave the anchor outside the content; the nearest content cell then stands in,
/// so placement never derives a frame beyond the viewport.
fn trigger(hits: &HitMapBuilder, content: Rect, column: u16, row: u16) -> Rect {
    let trigger = hits
        .context_menu_anchor_rect(column, row)
        .unwrap_or(Rect::new(column, row, 1, 1))
        .intersection(content);
    if !trigger.is_empty() {
        return trigger;
    }
    Rect::new(
        column.clamp(content.x, content.right().saturating_sub(1).max(content.x)),
        row.clamp(content.y, content.bottom().saturating_sub(1).max(content.y)),
        1,
        1,
    )
}

fn place_root(measured: &Measured<'_>, content: Rect, hits: &HitMapBuilder) -> Option<Rect> {
    let width = measured.width.min(content.width);
    let height = measured.height.min(content.height);
    // Search's box, and a menu that goes on in it, centers however it opened.
    let anchor = measured
        .menu
        .anchor
        .filter(|_| measured.menu.listing.is_none() && !measured.menu.in_box);
    match anchor {
        None => Some(Rect::new(
            content.x + (content.width - width) / 2,
            content.y + (content.height - height) / 2,
            width,
            height,
        )),
        // Beside a keyboard-focused row: level with it, moving up only to fit.
        Some(MenuAnchor::Row { column, row }) => {
            let trigger = trigger(hits, content, column, row);
            Some(Rect::new(
                trigger.right().min(content.right() - width),
                trigger.y.min(content.bottom() - height).max(content.y),
                width,
                height,
            ))
        }
        // At the pressed column on the row below the trigger, else ending on the row above it;
        // neither side fitting shortens the frame on the larger side, never covering the trigger.
        Some(MenuAnchor::Pointer { column, row }) => {
            let trigger = trigger(hits, content, column, row);
            let below = content.bottom().saturating_sub(trigger.bottom());
            let above = trigger.y.saturating_sub(content.y);
            let use_below = below >= height || (above < height && below >= above);
            let height = height.min(if use_below { below } else { above });
            if height < 3 {
                return None;
            }
            Some(Rect::new(
                column.clamp(content.x, content.right() - width),
                if use_below {
                    trigger.bottom()
                } else {
                    trigger.y - height
                },
                width,
                height,
            ))
        }
    }
}

/// A submenu opens beside its parent, first row level with the row that opened it; it moves up
/// only to fit, and opens to the left, else over the parent's end, when the right has no room.
/// Like any frame, a submenu taller than the viewport scrolls its rows.
fn place_child(
    parent: Rect,
    open_row: u16,
    measured: &Measured<'_>,
    content: Rect,
) -> Option<Rect> {
    let (width, height) = (measured.width, measured.height.min(content.height));
    if width > content.width {
        return None;
    }
    let x = if parent.right().saturating_add(width) <= content.right() {
        parent.right()
    } else if parent.x >= content.x.saturating_add(width) {
        parent.x - width
    } else {
        content.right() - width
    };
    let y = open_row
        .saturating_sub(1)
        .clamp(content.y, content.bottom() - height);
    Some(Rect::new(x, y, width, height))
}

fn layout(measured: &Measured<'_>, area: Rect, theme: &Theme) -> Option<Placed> {
    let menu = &measured.menu;
    let inner = super::overlay_surface(theme, Padding::horizontal(1)).inner(area);
    let chrome = measured.footer_rows + measured.reason_rows;
    let room = usize::from(inner.height).saturating_sub(chrome);
    // A short frame gives up its blank row and its divider first, then Search's strip; the query
    // row and one row of results stay.
    let (search_rows, strip) = if room > measured.search_rows + usize::from(measured.strip) {
        (measured.search_rows, measured.strip)
    } else {
        (measured.search_rows.min(1), measured.strip && room > 2)
    };
    let rows = room.saturating_sub(search_rows + usize::from(strip));
    if rows == 0 {
        return None;
    }
    let first = menu.first_visible_result_row(rows, &measured.result_actions, measured.selected);
    let visible_rows = visible_action_rows(menu, &measured.result_actions, first, rows);
    if visible_rows == 0 && !measured.result_actions.is_empty() {
        return None;
    }
    Some(Placed {
        area,
        inner,
        rows,
        first,
        visible_rows,
        rows_y: inner.y + u16::try_from(search_rows + usize::from(strip)).unwrap_or(0),
        divider: search_rows > 1,
        strip,
    })
}

/// The terminal row of one visible result, following the same walk as painting.
fn row_y(measured: &Measured<'_>, layout: &Placed, position: usize) -> Option<u16> {
    let mut used = 0;
    for current in layout.first..layout.first + layout.visible_rows {
        if current > layout.first
            && measured
                .menu
                .result_separator_before(&measured.result_actions, current)
        {
            used += 1;
        }
        if measured
            .menu
            .result_heading_before(&measured.result_actions, current)
            .is_some()
        {
            used += 1;
        }
        if current == position {
            return Some(layout.rows_y + u16::try_from(used).ok()?);
        }
        used += 1;
    }
    None
}

/// The parts of `outer` outside `inner`, as at most four bands.
fn subtract(outer: Rect, inner: Rect) -> Vec<Rect> {
    let overlap = outer.intersection(inner);
    if overlap.is_empty() {
        return vec![outer];
    }
    [
        Rect::new(outer.x, outer.y, outer.width, overlap.y - outer.y),
        Rect::new(
            outer.x,
            overlap.bottom(),
            outer.width,
            outer.bottom() - overlap.bottom(),
        ),
        Rect::new(outer.x, overlap.y, overlap.x - outer.x, overlap.height),
        Rect::new(
            overlap.right(),
            overlap.y,
            outer.right() - overlap.right(),
            overlap.height,
        ),
    ]
    .into_iter()
    .filter(|rect| !rect.is_empty())
    .collect()
}

fn title(measured: &Measured<'_>, area: Rect, locale: Locale, theme: &Theme) -> Option<String> {
    let menu = &measured.menu;
    // A cascaded submenu continues its parent's subject, so it carries no heading of its own.
    if menu.context_menu && menu.has_parent {
        return None;
    }
    // A submenu that goes on in the global menu's box goes by the name of the row that opened it.
    if menu.in_box
        && let Some(row) = menu.opened_by
    {
        return Some(row.title(locale).to_owned());
    }
    let legacy = matches!(
        menu.source,
        MenuTarget::Workspace(crate::workbench_projection::ClientContextLocation::NoWorkspace)
    );
    Some(
        if matches!(
            menu.source,
            MenuTarget::Tab(_) | MenuTarget::TabGroups { .. }
        ) {
            tab_title(
                menu,
                locale,
                theme,
                usize::from(area.width.saturating_sub(6)),
            )
        } else if matches!(menu.source, MenuTarget::TabProfiles(_)) {
            MenuAction::NewTab.title(locale).to_owned()
        } else if matches!(menu.source, MenuTarget::ChildProfiles(_)) {
            MenuAction::ChildTerminalChoices.title(locale).to_owned()
        } else if matches!(menu.source, MenuTarget::PanelTerminals(_)) {
            MenuAction::PanelTerminals.title(locale).to_owned()
        } else if matches!(menu.source, MenuTarget::AgentConfirmations { .. }) {
            // Opened by its key, the answers say what they are about.
            crate::action_menu::MenuAction::AgentConfirmations
                .title(locale)
                .to_owned()
        } else if matches!(menu.source, MenuTarget::Create(_)) {
            // Every row of a `+` menu creates a Workspace; a Project's name would read as adding one.
            locale.start_work_title().to_owned()
        } else if menu.source.lists_branches() {
            // Opened by its key, the list names itself.
            MenuAction::OpenWorktree.title(locale).to_owned()
        } else if let MenuTarget::MainTerminal { main, .. } = match menu.source {
            // A level's Change machine list names the level as its own menu does.
            MenuTarget::Machines(level) => level.as_ref(),
            source => source,
        } {
            crate::machine_overview::display_label(&crate::machine_picker::main_label(main, locale))
        } else if menu.search.is_some() {
            locale.search_title().to_owned()
        } else if menu.context_menu && !menu.title.is_empty() {
            sanitize_terminal_text(menu.title).into_owned()
        } else if menu.title.is_empty() && legacy {
            format!(
                "{} {} {}",
                locale.menu_title(),
                theme.glyphs.middle_dot,
                locale.shell().no_workspace
            )
        } else if menu.title.is_empty() {
            locale.menu_title().to_owned()
        } else {
            format!(
                "{} {} {}",
                locale.menu_title(),
                theme.glyphs.middle_dot,
                sanitize_terminal_text(menu.title)
            )
        },
    )
}

/// The global menu's own controls: its close button, footer action, hints and position.
struct Chrome {
    close: Option<Rect>,
    footer: Option<(Rect, Rect, Rect)>,
    hints: Vec<(String, &'static str)>,
    position: String,
}

impl Chrome {
    fn admit(
        bounds: Rect,
        measured: &Measured<'_>,
        layout: &Placed,
        locale: Locale,
        theme: &Theme,
        keys: &Keys,
    ) -> Option<Self> {
        let menu = &measured.menu;
        let position = if menu.listing.is_some() {
            listed::position(measured)
        } else if measured.result_actions.is_empty() {
            "0/0".to_owned()
        } else {
            format!(
                "{}/{}",
                measured.selected + 1,
                measured.result_actions.len()
            )
        };
        if menu.context_menu {
            return Some(Self {
                close: None,
                footer: None,
                hints: Vec::new(),
                position,
            });
        }
        let inner = layout.inner;
        let position_width = u16::try_from(display_width(&position)).unwrap_or(u16::MAX);
        let hints_width = inner.width.checked_sub(position_width.saturating_add(1))?;
        let footer_area = Rect::new(inner.x, inner.bottom() - 1, hints_width, 1);
        let navigation_key = join_key_labels(
            &[
                keys.glyphs
                    .label(&Binding::new(KeyCode::Up, Modifiers::NONE)),
                keys.glyphs
                    .label(&Binding::new(KeyCode::Down, Modifiers::NONE)),
            ],
            keys.glyphs.style,
            "/",
        );
        let selected_visible = !menu.candidate_hidden
            && (layout.first..layout.first.saturating_add(layout.visible_rows))
                .contains(&measured.selected);
        let selected_action = measured.result_actions.get(measured.selected).copied();
        let mut hints = vec![(keys.exit.clone(), measured.exit_label)];
        if !menu.transferring
            && selected_visible
            && let Some(index) = selected_action.filter(|index| menu.unavailable[*index].is_none())
        {
            // A row Search adds names what Enter does to it: go to it, switch to it, open it.
            let verb = match &menu.actions[index] {
                MenuAction::Search(row) => locale.search_verb(row.verb()),
                _ => locale.menu_run_hint(),
            };
            hints.push((keys.enter.clone(), verb));
        }
        if !menu.transferring {
            hints.push((navigation_key, locale.menu_select_hint()));
        }
        if !menu.transferring && menu.search.is_some() {
            hints.push((
                keys.glyphs
                    .label(&Binding::new(KeyCode::Tab, Modifiers::NONE)),
                locale.search_filter_hint(),
            ));
        }
        let key_hints = hints
            .iter()
            .map(|(key, label)| KeyHint::new(key.as_str(), label))
            .collect::<Vec<_>>();
        measure_overlay_hints(&key_hints, theme)?;
        let required_hint_width = measure_overlay_hints(&key_hints[..1], theme)?;
        if required_hint_width > usize::from(footer_area.width) {
            return None;
        }
        let close = super::controls::frame_close_rect(bounds, layout.area)?;
        let footer = footer_action_layout(
            bounds,
            footer_area,
            measured.exit_label,
            required_hint_width,
            theme,
        )
        .map(|(action, hints)| (action, footer_area, hints));
        Some(Self {
            close: Some(close),
            footer,
            hints,
            position,
        })
    }

    fn paint(
        &self,
        frame: &mut Frame<'_>,
        measured: &Measured<'_>,
        layout: &Placed,
        _locale: Locale,
        theme: &Theme,
        hits: &mut HitMapBuilder,
    ) {
        let menu = &measured.menu;
        if menu.context_menu {
            return;
        }
        let inner = layout.inner;
        if let Some(close) = self.close {
            render_close(frame, close, menu, theme, hits);
        }
        let position_width = u16::try_from(display_width(&self.position)).unwrap_or(u16::MAX);
        let footer_area = Rect::new(
            inner.x,
            inner.bottom() - 1,
            inner.width.saturating_sub(position_width.saturating_add(1)),
            1,
        );
        if let Some((action, area, _)) = self.footer {
            render_footer_action(
                frame,
                action,
                area,
                measured.exit_label,
                if menu.has_parent && !menu.transferring {
                    MenuControl::Back
                } else {
                    MenuControl::Close
                },
                menu,
                theme,
                hits,
            );
        }
        let hint_area = self.footer.map_or(footer_area, |(_, _, hints)| hints);
        let hints = self
            .hints
            .iter()
            .map(|(key, label)| KeyHint::new(key.as_str(), label))
            .collect::<Vec<_>>();
        let painted_hints = render_overlay_hints(frame, hint_area, &hints, theme)
            .expect("the required exit hint was measured in the same area");
        debug_assert!(hint_area.intersection(painted_hints) == painted_hints);
        frame.render_widget(
            Paragraph::new(self.position.clone()).style(theme.style(Role::TextSecondary)),
            Rect::new(
                inner.right() - position_width,
                inner.bottom() - 1,
                position_width,
                1,
            ),
        );
    }
}

/// A context menu's reason sits on its bottom edge, as its heading does on the top one.
pub(super) fn paint_edge_reason(frame: &mut Frame<'_>, area: Rect, reason: &str, theme: &Theme) {
    let line = Line::from(vec![
        Span::styled(
            theme.corners.to_border_set().horizontal_bottom,
            theme.style(Role::FrameUnfocused),
        ),
        Span::raw(" "),
        Span::styled(
            truncate_display(
                reason,
                usize::from(area.width).saturating_sub(6),
                theme.glyphs.ellipsis,
            ),
            theme.style(Role::TextSecondary),
        ),
        Span::raw(" "),
    ]);
    frame.buffer_mut().set_line(
        area.x.saturating_add(1),
        area.bottom().saturating_sub(1),
        &line,
        area.width.saturating_sub(2),
    );
}

fn paint_frame(
    frame: &mut Frame<'_>,
    measured: &Measured<'_>,
    layout: &Placed,
    level: Level,
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) {
    let menu = &measured.menu;
    let area = layout.area;
    let inner = layout.inner;
    let block = super::OverlayFrame::new(super::overlay_surface(theme, Padding::horizontal(1)));
    let block = match title(measured, area, locale, theme) {
        Some(title) if menu.context_menu => block.heading(super::overlay_heading(
            &title,
            usize::from(area.width).saturating_sub(6),
            theme,
        )),
        Some(title) => block.heading(super::overlay_title(&title, area.width, theme)),
        None => block,
    };

    frame.render_widget(block, area);

    if let Some(listing) = menu.listing {
        listed::paint(frame, measured, listing, layout, level, locale, theme, hits);
        return;
    }

    if let Some(query) = menu.query {
        // The query sits above the divider, below the blank row a menu in Search's box keeps.
        let query_y = layout.rows_y - 1 - u16::from(layout.divider);
        let query_area = Rect::new(inner.x, query_y, inner.width, 1);
        if menu.in_box {
            // In the box the query reads as Search's does: a placeholder until something is
            // typed, then how many rows that can run it found.
            let count = (!query.is_empty()).then(|| {
                measured
                    .result_actions
                    .iter()
                    .filter(|index| menu.unavailable[**index].is_none())
                    .count()
            });
            listed::paint_query(
                frame,
                query_area,
                menu,
                locale.submenu_placeholder(),
                count,
                locale,
                theme,
            );
        } else {
            render_search_row(
                frame,
                query_area,
                query,
                menu.query_cursor,
                &locale.menu_search_count(measured.result_actions.len()),
                if menu.machines.is_some() {
                    locale.machine_change_find()
                } else {
                    locale.menu_search_label()
                },
                theme,
            );
        }
        if layout.divider && menu.in_box {
            render_frame_divider(frame, area.x, query_y + 1, area.width, theme);
        } else if layout.divider {
            render_divider(
                frame,
                Rect::new(inner.x, query_y + 1, inner.width, 1),
                theme,
            );
        }
    }

    let rule = match theme.glyphs.mode() {
        GlyphMode::Unicode => "─",
        #[cfg(any(test, feature = "test-support"))]
        GlyphMode::Simplified => "-",
    };
    let marker_width =
        u16::try_from(display_width(theme.glyphs.navigation_marker).max(1)).unwrap_or(u16::MAX);
    let mut painted_rows = 0;
    let mut used_rows = 0;
    let line = |used: usize| layout.rows_y + u16::try_from(used).unwrap_or(0);
    for position in layout.first..measured.result_actions.len() {
        let action_index = measured.result_actions[position];
        let action = &menu.actions[action_index];
        let heading = menu.result_heading_before(&measured.result_actions, position);
        let separator = position > layout.first
            && menu.result_separator_before(&measured.result_actions, position);
        let lead = usize::from(separator) + usize::from(heading.is_some());
        if used_rows + lead >= layout.rows {
            break;
        }
        if separator {
            frame.render_widget(
                Paragraph::new(rule.repeat(usize::from(inner.width)))
                    .style(theme.style(Role::TextSecondary)),
                Rect::new(inner.x, line(used_rows), inner.width, 1),
            );
            used_rows += 1;
        }
        if let Some(heading) = heading {
            // Headings name a group in the label column; they are never a candidate.
            let x = (inner.x - 1)
                .saturating_add(marker_width)
                .saturating_add(u16::try_from(heading_indent(menu.source, theme)).unwrap_or(0));
            // The names of the columns the rows end with end the heading where the columns end,
            // while the rows show them; the heading's words give way to them.
            let note = heading_note(menu, heading, locale).and_then(|note| {
                let width = u16::try_from(display_width(&note)).ok()?;
                let words = inner
                    .right()
                    .saturating_sub(width)
                    .saturating_sub(x)
                    .saturating_sub(ROW_BINDING_GAP);
                (usize::from(words) >= machines::NAME_MINIMUM).then_some((note, width, words))
            });
            let words = locale.menu_heading(heading, "");
            let (words, room) = match &note {
                Some((_, _, room)) => (
                    truncate_display(&words, usize::from(*room), theme.glyphs.ellipsis),
                    *room,
                ),
                None => (words.into_owned(), inner.right().saturating_sub(x)),
            };
            frame.render_widget(
                Paragraph::new(words).style(theme.style(Role::TextSecondary)),
                Rect::new(x, line(used_rows), room, 1),
            );
            if let Some((note, width, _)) = note {
                frame.render_widget(
                    Paragraph::new(note).style(theme.style(Role::TextSecondary)),
                    Rect::new(inner.right() - width, line(used_rows), width, 1),
                );
            }
            used_rows += 1;
        }
        let row_area = Rect::new(inner.x - 1, line(used_rows), inner.width + 2, 1);
        render_row(
            frame,
            row_area,
            menu,
            Row {
                position,
                action_index,
                state: match level {
                    Level::Parent if position == measured.selected => RowState::Open,
                    Level::Parent => RowState::Inert,
                    Level::Active if position == measured.selected && !menu.candidate_hidden => {
                        RowState::Candidate
                    }
                    Level::Active => RowState::Live,
                },
            },
            action,
            &trailing(
                menu,
                action_index,
                measured.binding_labels[action_index].as_deref(),
                locale,
            ),
            locale,
            theme,
            hits,
        );
        used_rows += 1;
        painted_rows += 1;
    }
    debug_assert_eq!(painted_rows, layout.visible_rows);

    if measured.result_actions.is_empty() {
        // In the box the line is as quiet as Search's own.
        let role = if menu.in_box {
            Role::TextMuted
        } else {
            Role::TextSecondary
        };
        frame.render_widget(
            Paragraph::new(no_results(menu, locale)).style(theme.style(role)),
            Rect::new(inner.x, layout.rows_y, inner.width, 1),
        );
    }

    // Compact menus have no footer counter. Their frame carries a scrollbar whenever either
    // end of the result window is hidden; it consumes no action or reason cells.
    if menu.context_menu && layout.visible_rows < measured.result_actions.len() {
        let total = measured.result_actions.len();
        let track_height = layout.rows;
        let thumb_height = (track_height * layout.visible_rows / total).max(1);
        let last_first = total - layout.visible_rows;
        let thumb_start = (track_height - thumb_height) * layout.first / last_first;
        for offset in 0..track_height {
            let thumb = (thumb_start..thumb_start + thumb_height).contains(&offset);
            frame.buffer_mut().set_string(
                area.right() - 1,
                layout.rows_y + u16::try_from(offset).unwrap_or(0),
                if thumb {
                    theme.glyphs.scrollbar_thumb
                } else {
                    theme.glyphs.scrollbar_track
                },
                theme.style(if thumb {
                    Role::TextSecondary
                } else {
                    Role::FrameUnfocused
                }),
            );
        }
    }

    if let Some(reason) = measured.reason {
        if menu.context_menu {
            paint_edge_reason(frame, area, reason, theme);
            return;
        }
        frame.render_widget(
            Paragraph::new(reason).style(theme.style(Role::TextSecondary)),
            Rect::new(
                inner.x,
                inner.bottom() - 1 - u16::try_from(measured.footer_rows).unwrap_or(0),
                inner.width,
                1,
            ),
        );
    }
}

fn visible_action_rows(menu: &MenuView<'_>, results: &[usize], first: usize, rows: usize) -> usize {
    let mut painted_rows = 0;
    let mut used_rows = 0;
    for position in first..results.len() {
        let mut lead =
            usize::from(position > first && menu.result_separator_before(results, position))
                + usize::from(menu.result_heading_before(results, position).is_some());
        if used_rows + lead >= rows {
            // Search's box gives up the heading of its first row before the row itself.
            if painted_rows > 0 || menu.listing.is_none() {
                break;
            }
            lead = 0;
        }
        used_rows += lead + 1;
        painted_rows += 1;
    }
    painted_rows
}

fn search_result_actions(
    menu: &MenuView<'_>,
    bindings: &Bindings,
    locale: Locale,
    glyphs: KeyLabels,
    binding_labels: &[Option<String>],
) -> Vec<usize> {
    let Some(query) = menu.query.filter(|query| !query.is_empty()) else {
        return unsearched_actions(menu);
    };
    if let Some(rows) = menu.machines {
        return machines::results(menu, rows, query, locale);
    }
    if menu.source.lists_branches() {
        return branch_results(menu, query);
    }
    menu.actions
        .iter()
        .enumerate()
        .filter_map(|(index, action)| {
            let label = action_label(
                locale,
                menu.source,
                action,
                menu.labels[index].as_deref(),
                menu.tabs.map(|tabs| tabs.rows[index]),
                "·",
                "›",
            );
            let own_match = action_matches_query(
                query,
                locale,
                action,
                &label,
                binding_labels[index].as_deref(),
            );
            let child_match = !own_match
                && menu.search_children.iter().any(|child| {
                    child.parent == *action
                        && child
                            .actions
                            .iter()
                            .enumerate()
                            .any(|(child_index, action)| {
                                let label = action_label(
                                    locale,
                                    &child.source,
                                    action,
                                    child.labels.get(child_index).and_then(Option::as_deref),
                                    None,
                                    "·",
                                    "›",
                                );
                                let binding = effective_binding_for_source(
                                    bindings,
                                    &child.source,
                                    action,
                                    glyphs,
                                );
                                action_matches_query(
                                    query,
                                    locale,
                                    action,
                                    &label,
                                    binding.as_deref(),
                                )
                            })
                });
            (own_match || child_match).then_some(index)
        })
        .collect()
}

/// The branches `query` names, and what the list says of itself, which no text hides.
fn branch_results(menu: &MenuView<'_>, query: &str) -> Vec<usize> {
    (0..menu.actions.len())
        .filter(|index| match &menu.actions[*index] {
            MenuAction::OpenBranch(branch) => branch.matches(query),
            MenuAction::BranchesNote(note) => *note != BranchesNote::More,
            _ => false,
        })
        .collect()
}

/// The rows of a menu before any text, without those only a search shows.
fn unsearched_actions(menu: &MenuView<'_>) -> Vec<usize> {
    (0..menu.actions.len())
        .filter(|index| !menu.source.waits_for_search(&menu.actions[*index]))
        .collect()
}

fn action_matches_query(
    query: &str,
    locale: Locale,
    action: &MenuAction,
    label: &str,
    binding: Option<&str>,
) -> bool {
    let aliases = action
        .declaration()
        .action
        .search_aliases
        .iter()
        .map(|alias| locale.words(*alias))
        .collect::<Vec<_>>()
        .join(" ");
    let candidate = format!("{label} {aliases} {}", binding.unwrap_or_default());
    fuzzy_contains(query, &candidate)
}

fn fuzzy_contains(query: &str, candidate: &str) -> bool {
    let query = query.to_lowercase();
    let candidate = candidate.to_lowercase();
    let mut candidate = candidate.chars();
    query
        .chars()
        .all(|character| candidate.by_ref().any(|candidate| candidate == character))
}

fn render_search_row(
    frame: &mut Frame<'_>,
    area: Rect,
    query: &str,
    cursor: usize,
    count: &str,
    label: &str,
    theme: &Theme,
) {
    let count = truncate_display(count, usize::from(area.width / 2), theme.glyphs.ellipsis);
    let count_width = u16::try_from(display_width(&count)).unwrap_or(u16::MAX);
    let left_width = area.width.saturating_sub(count_width.saturating_add(1));
    let left = Rect::new(area.x, area.y, left_width, area.height);
    let right = Rect::new(
        area.right().saturating_sub(count_width),
        area.y,
        count_width,
        area.height,
    );
    // Typing always reaches the menu query, so the slot keeps its editing presentation.
    let _ = render_query_field(
        frame,
        left,
        QueryField::Editing {
            label,
            query,
            cursor,
            placeholder: None,
        },
        theme,
    );
    if count_width > 0 {
        frame.render_widget(
            Paragraph::new(count).style(theme.style(Role::TextSecondary)),
            right,
        );
    }
}

fn effective_binding(
    bindings: &Bindings,
    menu: &MenuView<'_>,
    action: &MenuAction,
    glyphs: KeyLabels,
) -> Option<String> {
    if matches!(menu.source, MenuTarget::TabProfiles(_))
        && matches!(action, MenuAction::NewTabWithProfile(_))
        && menu.actions.first() == Some(action)
    {
        return effective_binding_for_source(bindings, menu.source, &MenuAction::NewTab, glyphs);
    }
    // The menu of the Workspace the person is in starts work where the keys do.
    if menu.starts_here
        && matches!(
            action,
            MenuAction::NewWorktree | MenuAction::OpenWorktree | MenuAction::QuickWorkspace
        )
    {
        return effective_binding_for_source(bindings, &MenuTarget::Create(None), action, glyphs);
    }
    effective_binding_for_source(bindings, menu.source, action, glyphs)
}

fn effective_binding_for_source(
    bindings: &Bindings,
    source: &crate::action_menu::MenuTarget,
    action: &MenuAction,
    glyphs: KeyLabels,
) -> Option<String> {
    let label = match action {
        MenuAction::Key(KeyRow::Copy(desc)) => crate::client_view::copy_key_label(*desc, glyphs),
        MenuAction::Key(KeyRow::Sidebar(command)) => {
            crate::machine_picker::sidebar_binding_label(*command, glyphs)
        }
        // The page's own key does the same to the row under its cursor.
        MenuAction::ProcessesAct(act) => {
            crate::processes_page::binding_for(*act).map(|binding| glyphs.label(&binding))
        }
        _ => None,
    };
    if let Some(label) = label {
        return Some(sanitize_terminal_text(&label).into_owned());
    }
    let action = menu_binding_action(source, action.clone())?;
    bindings
        .action_labels_with_glyphs(action, glyphs)
        .into_iter()
        .next()
        .map(|label| sanitize_terminal_text(&label).into_owned())
        .filter(|label| display_width(label) > 0)
}

fn pointer_presentation(pointer: ProjectedPointer) -> PointerPresentation {
    match pointer {
        ProjectedPointer::Rest => PointerPresentation::Rest,
        ProjectedPointer::Hovered => PointerPresentation::Hovered,
        ProjectedPointer::Pressed => PointerPresentation::Pressed,
    }
}

fn interaction_spec(enabled: bool) -> InteractionSpec {
    if enabled {
        InteractionSpec::enabled(PrimaryContract::ActivateOnRelease)
    } else {
        InteractionSpec::disabled(PrimaryContract::ActivateOnRelease)
    }
}

fn interaction_state(
    navigation: NavigationState,
    enabled: bool,
    pointer: PointerPresentation,
    checked: CheckedState,
) -> InteractionState {
    InteractionState::new(
        if navigation == NavigationState::Provisional {
            FocusState::Focused
        } else {
            FocusState::Unfocused
        },
        pointer,
        navigation,
        CurrentState::NotCurrent,
        checked,
        if enabled {
            Availability::Enabled
        } else {
            Availability::Disabled
        },
        OperationState::Idle,
    )
}

/// How one painted row takes part in input.
#[derive(Clone, Copy, Eq, PartialEq)]
enum RowState {
    /// A row of the open menu that is not its candidate.
    Live,
    /// The open menu's visible candidate.
    Candidate,
    /// The cascade parent's row that opened the submenu: filled, without the marker.
    Open,
    /// Any other cascade parent row: painted without input.
    Inert,
}

#[derive(Clone, Copy)]
struct Row {
    position: usize,
    action_index: usize,
    state: RowState,
}

#[allow(clippy::too_many_arguments)]
fn render_row(
    frame: &mut Frame<'_>,
    row: Rect,
    menu: &MenuView<'_>,
    Row {
        position: result_position,
        action_index,
        state: row_state,
    }: Row,
    action: &MenuAction,
    trailing: &[(Cow<'_, str>, Role)],
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) {
    let primary_role = action.declaration().tone.content_role(Role::TextPrimary);
    let marker_width = u16::try_from(display_width(theme.glyphs.navigation_marker).max(1))
        .unwrap_or(u16::MAX)
        .min(row.width.saturating_sub(1));
    let navigation = Rect::new(row.x, row.y, marker_width, 1);
    let color = matches!(action, MenuAction::GroupColor(_));
    let checked = (check_track_width(menu.source, action, theme) > 0).then(|| {
        Rect::new(
            navigation.right(),
            row.y,
            u16::try_from(display_width(theme.glyphs.checked_marker)).unwrap_or(1),
            1,
        )
    });
    let swatch = checked
        .filter(|_| color)
        .map(|rect| Rect::new(rect.right() + 1, row.y, 2, 1));
    let mut label_left = swatch
        .or(checked)
        .map_or(navigation.right(), |rect| rect.right() + 1);
    // Text stops before the row's right padding cell; a destructive band still reaches the edge.
    let content_right = row.right().saturating_sub(1);
    let mut bands = Vec::new();
    let terminal_cue = match action {
        MenuAction::ShowPanelTerminal { presentation } => menu
            .terminal_cues
            .iter()
            .find(|cue| &cue.presentation == presentation),
        _ => None,
    };
    if matches!(action, MenuAction::ShowPanelTerminal { .. }) {
        let state = terminal_cue.and_then(|cue| cue.state);
        let (glyph, role) = state
            .map(|state| (theme.agent_glyph(state), Theme::agent_role(state)))
            .unwrap_or((theme.glyphs.terminal_mark, Role::TextSecondary));
        let width = u16::try_from(display_width(glyph)).unwrap_or_default();
        if content_right.saturating_sub(label_left) > width {
            let rect = Rect::new(label_left, row.y, width, 1);
            frame.render_widget(Paragraph::new(glyph).style(theme.style(role)), rect);
            // An Agent's state glyph keeps its own color over the row's surface, as a Sidebar
            // Agent row's does; the plain terminal mark is secondary text.
            bands.push(if state.is_some() {
                RowContentBand::explicit(rect)
            } else {
                RowContentBand::semantic(rect, role)
            });
            label_left += width + 1;
        }
    }
    let whole = action_label(
        locale,
        menu.source,
        action,
        menu.labels[action_index].as_deref(),
        menu.tabs.map(|tabs| tabs.rows[action_index]),
        theme.glyphs.middle_dot,
        theme.glyphs.disclosure_closed,
    );
    // A label keeps at least one cell beside what the row ends with, and a machine's or a branch's
    // name enough to tell it apart; with less room the row ends with nothing.
    let label_minimum = match action {
        MenuAction::MoveToMachine(_) if menu.machines.is_some() => machines::NAME_MINIMUM,
        MenuAction::OpenBranch(_) => BRANCH_NAME_MINIMUM.min(display_width(&whole)),
        _ => 1,
    };
    let cut = match action {
        MenuAction::OpenBranch(_) => cut_end(
            trailing,
            usize::from(content_right.saturating_sub(label_left))
                .saturating_sub(usize::from(ROW_BINDING_GAP) + label_minimum),
            theme.glyphs.ellipsis,
        ),
        _ => None,
    };
    let trailing = cut.as_ref().map_or(trailing, std::slice::from_ref);
    let binding_width = Some(trailing_width(trailing))
        .filter(|width| *width > 0)
        .and_then(|width| u16::try_from(width).ok())
        .filter(|width| {
            usize::from(
                content_right
                    .saturating_sub(label_left)
                    .saturating_sub(*width),
            ) >= usize::from(ROW_BINDING_GAP) + label_minimum
        });
    let binding_rect = binding_width.map(|width| Rect::new(content_right - width, row.y, width, 1));
    let primary_right =
        binding_rect.map_or(row.right(), |rect| rect.x.saturating_sub(ROW_BINDING_GAP));
    // A row that names a path truncates it in the middle (docs/tui/layout.md); every other label
    // truncates at its end.
    let path = match action {
        MenuAction::WorkspaceInFolder(_) => true,
        MenuAction::OpenBranch(branch) => branch.branch.is_none(),
        _ => false,
    };
    let truncate = if path {
        truncate_display_middle
    } else {
        truncate_display
    };
    let room = usize::from(primary_right.min(content_right).saturating_sub(label_left));
    // A terminal on another machine than the one above it, and a folder on another machine than
    // this computer, names that machine after its name, which gives way first.
    let mark = terminal_cue
        .and_then(|cue| cue.mark.as_ref())
        .or_else(|| menu.folder_marks.get(action_index).and_then(Option::as_ref));
    let (room, mark_cells) = mark.map_or((room, 0), |mark| mark.split(display_width(&whole), room));
    let label = truncate(&whole, room, theme.glyphs.ellipsis);
    let mark_spans = mark.map_or_else(Vec::new, |mark| {
        mark.spans(mark_cells, Style::new(), None, theme)
    });
    // Where the machine's name lands, which takes its color below.
    let mark_name = mark
        .and_then(crate::tui_render::machine_marks::Mark::color)
        .zip(mark_spans.get(1))
        .map(|(color, name)| {
            let x = display_width(&label) + display_width(&mark_spans[0].content);
            (color, x, display_width(&name.content))
        });
    let label: String = std::iter::once(label)
        .chain(mark_spans.into_iter().map(|span| span.content.into_owned()))
        .collect();
    let label_width = u16::try_from(display_width(&label)).unwrap_or(u16::MAX);
    let split_mark = action.split() && label.ends_with(theme.glyphs.disclosure_closed);
    let primary = Rect::new(
        label_left,
        row.y,
        primary_right.saturating_sub(label_left),
        1,
    );
    frame.render_widget(
        Paragraph::new(label).style(theme.style(primary_role)),
        primary,
    );
    if let Some(rect) = swatch {
        bands.push(RowContentBand::explicit(rect));
    }
    if let Some(rect) = binding_rect {
        let mut x = rect.x;
        for (text, role) in trailing {
            let width = u16::try_from(display_width(text)).unwrap_or(u16::MAX);
            let run = Rect::new(x, rect.y, width.min(rect.right().saturating_sub(x)), 1);
            frame.render_widget(Paragraph::new(text.as_ref()).style(theme.style(*role)), run);
            bands.push(RowContentBand::semantic(run, *role));
            x = x.saturating_add(width);
        }
    }

    let enabled = menu.unavailable[action_index].is_none() && !menu.transferring;
    let live = matches!(row_state, RowState::Live | RowState::Candidate) && !menu.transferring;
    let target = InteractionTarget::ActionMenuRow {
        source: menu.source.clone(),
        token: menu.token,
        row: result_position,
    };
    let spec = interaction_spec(enabled);
    // A split row's painted `▸` opens its submenu, as a Session switcher row's does; the rest of
    // the row runs it. A label cut short of its `▸` leaves the row whole.
    let mark_width = u16::try_from(display_width(theme.glyphs.disclosure_closed)).unwrap_or(1);
    let mark = (live && split_mark)
        .then(|| {
            let x = label_left
                .saturating_add(label_width)
                .saturating_sub(mark_width);
            Rect::new(x, row.y, mark_width, 1).intersection(row)
        })
        .filter(|rect| !rect.is_empty());
    let mut mark_pointer = PointerPresentation::Rest;
    if let Some(rect) = mark {
        let mark_target = InteractionTarget::ActionMenuControl {
            source: menu.source.clone(),
            token: menu.token,
            control: MenuControl::OpenSubmenu(result_position),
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
    let mut tracks = RowTracks::new(RowFocusCue::EnclosingFrame, primary)
        .with_provisional(navigation)
        .with_primary_role(primary_role);
    if let Some(rect) = checked {
        tracks = tracks.with_checked(rect, theme.glyphs.checked_marker);
    }
    let applied = if menu.tabs.is_some_and(|tabs| tabs.checked(action))
        || menu.notes[action_index] == Some(MenuRowNote::Applied)
    {
        CheckedState::Checked
    } else {
        CheckedState::Unchecked
    };
    let navigation = match row_state {
        RowState::Candidate => NavigationState::Provisional,
        RowState::Open => NavigationState::Open,
        RowState::Live | RowState::Inert => NavigationState::None,
    };
    let state = interaction_state(navigation, enabled, pointer, applied);
    let painted = paint_row_interaction(
        frame,
        row,
        tracks,
        &bands,
        ControlSurface::Overlay,
        state,
        theme,
    )
    .expect("action-menu row geometry was resolved before painting");
    debug_assert_eq!(painted, row);
    // A saved machine's name takes its color over the row's surface: a row of the list names one,
    // and the Change machine row ends with the one the Workspace runs on.
    let interaction = matches!(
        navigation,
        NavigationState::Provisional | NavigationState::Open
    )
    .then_some(Role::SurfaceSelection);
    let named = match (action, menu.machines) {
        (MenuAction::MoveToMachine(index), Some(rows)) => rows
            .get(usize::from(*index))
            .and_then(|row| row.machine.as_ref())
            .map(|machine| {
                (
                    machine.color,
                    Rect::new(primary.x, primary.y, label_width.min(primary.width), 1),
                )
            }),
        // Only the machine's name ends the row: a shortcut would take its place.
        (MenuAction::ChangeMachine, _) if matches!(trailing, [(_, Role::TextSecondary)]) => {
            menu.here_color.zip(binding_rect)
        }
        (MenuAction::ShowPanelTerminal { .. }, _) => mark_name.and_then(|(color, x, width)| {
            let x = primary.x.saturating_add(u16::try_from(x).ok()?);
            let width = u16::try_from(width)
                .ok()?
                .min(primary.right().saturating_sub(x));
            Some((color, Rect::new(x, primary.y, width, 1)))
        }),
        _ => None,
    };
    if enabled && let Some((color, rect)) = named {
        frame.buffer_mut().set_style(
            rect,
            theme.machine_name_style(color, interaction, Style::new()),
        );
    }
    if let (MenuAction::GroupColor(color), Some(rect)) = (action, swatch) {
        // The swatch shows the accent its group header uses, independently of the row's fill.
        let style = if enabled {
            Style::new()
                .bg(theme.tab_groups.accent(*color))
                .remove_modifier(Modifier::all())
        } else {
            theme.style(Role::TextDisabled)
        };
        frame.render_widget(Paragraph::new("  ").style(style), rect);
    }
    if live {
        hits.record_interaction(HitLayer::Overlay, row, painted, target, spec);
    }
}

fn action_state(pointer: PointerPresentation) -> InteractionState {
    InteractionState::new(
        FocusState::Unfocused,
        pointer,
        NavigationState::None,
        CurrentState::NotCurrent,
        CheckedState::Unchecked,
        Availability::Enabled,
        OperationState::Idle,
    )
}

fn action_spec(label: &str, pointer: PointerPresentation) -> ActionSpec<'_> {
    ActionSpec::new(
        label,
        ActionKind::Secondary,
        ControlSurface::Overlay,
        action_state(pointer),
    )
}

fn footer_action_layout(
    bounds: Rect,
    footer: Rect,
    label: &str,
    required_hint_width: usize,
    theme: &Theme,
) -> Option<(Rect, Rect)> {
    let action = super::controls::action_rect(
        bounds,
        footer,
        action_spec(label, PointerPresentation::Rest),
        theme,
    )?;
    let hints_x = action.right().checked_add(2)?;
    let hint_width = footer.right().checked_sub(hints_x)?;
    if usize::from(hint_width) < required_hint_width {
        return None;
    }
    Some((
        action,
        Rect::new(hints_x, footer.y, hint_width, footer.height),
    ))
}

#[allow(clippy::too_many_arguments)]
fn render_footer_action(
    frame: &mut Frame<'_>,
    rect: Rect,
    area: Rect,
    label: &str,
    control: MenuControl,
    menu: &MenuView<'_>,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) {
    let target = InteractionTarget::ActionMenuControl {
        source: menu.source.clone(),
        token: menu.token,
        control,
    };
    let spec = interaction_spec(true);
    let pointer =
        pointer_presentation(hits.projected_pointer(HitLayer::Overlay, rect, rect, &target, spec));
    let painted = super::controls::render_action(frame, area, action_spec(label, pointer), theme)
        .expect("preflighted menu action remains paintable");
    debug_assert_eq!(painted, rect);
    hits.record_interaction(HitLayer::Overlay, rect, painted, target, spec);
}

fn render_close(
    frame: &mut Frame<'_>,
    rect: Rect,
    menu: &MenuView<'_>,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) {
    let target = InteractionTarget::ActionMenuControl {
        source: menu.source.clone(),
        token: menu.token,
        control: MenuControl::Close,
    };
    let spec = interaction_spec(true);
    let pointer =
        pointer_presentation(hits.projected_pointer(HitLayer::Overlay, rect, rect, &target, spec));
    let painted = super::controls::render_frame_icon_action(
        frame,
        rect,
        IconActionSpec::new(
            IconActionGlyph::Close,
            ControlSurface::Overlay,
            Availability::Enabled,
            pointer,
        ),
        theme,
    )
    .expect("the preflighted action-menu close target remains paintable");
    debug_assert_eq!(painted, rect);
    hits.record_interaction(HitLayer::Overlay, rect, painted, target, spec);
}

/// A row's trailing text, in runs of one role each: its shortcut, else its note. A Change machine
/// row ends with the machine the Workspace runs on, and a row of its list with its columns: what
/// that machine has free and how many terminals run there, or the word for its state. A grey row
/// of a menu that says why on its rows ends with why.
fn trailing<'a>(
    menu: &MenuView<'a>,
    index: usize,
    binding: Option<&'a str>,
    locale: Locale,
) -> Vec<(Cow<'a, str>, Role)> {
    let action = &menu.actions[index];
    if let Some(reason) = menu.unavailable[index]
        .filter(|_| menu.source.reasons_on_rows())
        .and_then(|reason| locale.menu_unavailable(reason))
    {
        return vec![(reason.into(), Role::TextSecondary)];
    }
    if let (MenuAction::MoveToMachine(row), Some(rows)) = (action, menu.machines) {
        return rows.get(usize::from(*row)).map_or_else(Vec::new, |row| {
            machines::Columns::of(rows, locale).cells(row, locale)
        });
    }
    if let Some(binding) = binding {
        return vec![(binding.into(), Role::HintKey)];
    }
    if let MenuAction::OpenBranch(branch) = action {
        return vec![(
            sanitize_terminal_text(&locale.branch_end(branch))
                .into_owned()
                .into(),
            Role::TextSecondary,
        )];
    }
    if let (MenuAction::ChangeMachine, Some(label)) = (action, menu.labels[index].as_deref()) {
        return vec![(machine_name(label, locale), Role::TextSecondary)];
    }
    menu.notes[index]
        .and_then(|note| locale.menu_row_note(note))
        .map_or_else(Vec::new, |note| vec![(note, Role::TextSecondary)])
}

/// The end of a branch's row cut to `room` cells; none where it fits, and where what stands first
/// in it does not.
fn cut_end(
    trailing: &[(Cow<'_, str>, Role)],
    room: usize,
    ellipsis: &str,
) -> Option<(Cow<'static, str>, Role)> {
    let (text, role) = trailing.first()?;
    (room >= BRANCH_END_MINIMUM && display_width(text) > room)
        .then(|| (truncate_display(text, room, ellipsis).into(), *role))
}

fn trailing_width(trailing: &[(Cow<'_, str>, Role)]) -> usize {
    trailing
        .iter()
        .map(|(text, _)| display_width(text))
        .fold(0, usize::saturating_add)
}

/// The words a search that finds nothing shows.
fn no_results(menu: &MenuView<'_>, locale: Locale) -> &'static str {
    if menu.machines.is_some() {
        locale.machine_change_no_match()
    } else if matches!(menu.source, MenuTarget::MoreAgents { .. }) {
        locale.shell().board.picker.no_match
    } else if matches!(menu.source, MenuTarget::ChildProfiles(_)) {
        locale.new_terminal_no_results()
    } else if menu.source.lists_branches() {
        locale.branches_no_results()
    } else {
        locale.menu_search_no_results()
    }
}

/// The cells a heading starts after the label column: past the check its rows keep.
fn heading_indent(source: &MenuTarget, theme: &Theme) -> usize {
    check_track_width(source, &MenuAction::MoveToMachine(0), theme)
}

/// The words a heading ends with, naming the columns its rows end with, each over its own.
fn heading_note(menu: &MenuView<'_>, heading: MenuHeading, locale: Locale) -> Option<String> {
    let rows = menu.machines?;
    matches!(
        heading,
        MenuHeading::RunsOn | MenuHeading::NewTerminalsOpenOn
    )
    .then(|| machines::Columns::of(rows, locale).heading())
}

fn action_label(
    locale: Locale,
    source: &MenuTarget,
    action: &MenuAction,
    label: Option<&str>,
    scope: Option<TabMenuScope>,
    separator: &str,
    disclosure: &str,
) -> String {
    let name = action_name(locale, source, action, label, scope, separator);
    if action.submenu() {
        format!("{name} {disclosure}")
    } else {
        name
    }
}

/// The cells a single-choice row keeps before its label: the check, a gap, and for a color its
/// swatch and another gap. An offer's answers are no such choice: none of them is in force.
fn check_track_width(source: &MenuTarget, action: &MenuAction, theme: &Theme) -> usize {
    let check = display_width(theme.glyphs.checked_marker);
    match action {
        MenuAction::GroupColor(_) => check + 4,
        // Show in Desktop lines up with the ways to divide a page's bars.
        MenuAction::ShowPanelTerminal { .. } | MenuAction::UsageAct(_) => check + 1,
        MenuAction::AgentConfirmation(_)
            if matches!(source, MenuTarget::AgentConfirmations { offer: false, .. }) =>
        {
            check + 1
        }
        // Manage machines… lines up with the machines' names.
        MenuAction::MoveToMachine(_) | MenuAction::ManageMachines
            if matches!(source, MenuTarget::Machines(_)) =>
        {
            check + 1
        }
        _ => 0,
    }
}

/// A Tab menu names its Tab; a group menu names its group and the group's Tab count. The name
/// comes first: a title too wide for both drops the count whole before the name truncates.
fn tab_title(menu: &MenuView<'_>, locale: Locale, theme: &Theme, width: usize) -> String {
    let Some(tabs) = menu.tabs else {
        return String::new();
    };
    let name = sanitize_terminal_text(if menu.title.is_empty() {
        locale.shell().unnamed_tab_group
    } else {
        menu.title
    });
    if matches!(menu.source, MenuTarget::Tab(_)) {
        return truncate_display(&name, width, theme.glyphs.ellipsis);
    }
    let titled = format!(
        "{name} {} {}",
        theme.glyphs.middle_dot,
        locale.menu_group_path(tabs.scope)
    );
    if display_width(&titled) <= width {
        titled
    } else {
        truncate_display(&name, width, theme.glyphs.ellipsis)
    }
}

#[cfg(test)]
mod tests;

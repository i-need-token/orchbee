//! The Settings dialog: a large framed overlay over the workspace holding a category column and the
//! framed groups of the chosen category, one column at a time in a narrow dialog. Only controls
//! from the last successful frame authorize input.
use crate::{
    client_view::Binding,
    localization::Locale,
    native_settings::{
        Category, Choice, Control, Entry, Group, Measure, Page, PageRoute, PageView, Pane, Row,
        SettingsDraw, View, footer_bindings, shown_name,
    },
    search_match::{MatchRange, SearchMatch},
    terminal_text::{
        display_width, project_terminal_text, sanitize_terminal_text, truncate_display,
        truncate_display_start, wrap_str,
    },
    tui_hit_map::{
        HitLayer, HitMapBuilder, HitTarget, InteractionSpec, InteractionTarget, ListScrollTarget,
        PrimaryContract, ProjectedPointer,
    },
    tui_presentation::ModalPresentation,
    tui_theme::{GlyphMode, Role, Theme},
    update_status::UpdateCheck,
};
use ratatui::{
    Frame,
    layout::Rect,
    style::{Color, Style},
    text::Line,
    widgets::{Padding, Paragraph},
};

use super::controls::{KeyHint, QueryField, render_overlay_hints, render_query_field};
use super::matched_text::{Piece, highlighted_pieces};

pub(super) mod machines;
#[cfg(test)]
mod tests;

/// The dialog's preferred outer size: two columns with the full reading measure, and room for the
/// longest category. A smaller viewport shrinks it by the overlay margins.
const PREFERRED_WIDTH: u16 = 112;
const PREFERRED_HEIGHT: u16 = 36;
/// The dialog's base surface, as every overlay's.
const BASE: Role = Role::SurfaceOverlay;
/// Below this inner width the dialog shows one column at a time.
pub(crate) const NARROW_WIDTH: u16 = 56;
/// The smallest inner area the dialog draws in; a smaller one shows the recovery notice instead.
const MINIMUM_WIDTH: u16 = 24;
const MINIMUM_HEIGHT: u16 = 8;
/// The right column's widest reading measure.
const CONTENT_WIDTH: u16 = 76;
/// Viewports at least this tall keep a blank row above both columns.
const PADDED_HEIGHT: u16 = 16;

/// A row's text starts this many cells into its group frame and ends this many before its edge.
const NAME_INSET: u16 = 4;
const END_INSET: u16 = 2;

/// The dialog's frame centered in the full viewport `area`, inside the overlay margins.
fn dialog_area(area: Rect) -> Rect {
    let width = PREFERRED_WIDTH.min(area.width.saturating_sub(4));
    let height = PREFERRED_HEIGHT.min(area.height.saturating_sub(2));
    Rect::new(
        area.x + (area.width - width) / 2,
        area.y + (area.height - height) / 2,
        width,
        height,
    )
}

/// The dialog's status line in the full viewport `area`: the last row inside its frame.
pub(super) fn status_area(area: Rect) -> Rect {
    let dialog = dialog_area(area);
    Rect::new(
        dialog.x + 2,
        dialog.bottom().saturating_sub(2),
        dialog.width.saturating_sub(4),
        u16::from(dialog.height > 2),
    )
}

/// The category column's width beside the rows of a page `width` cells wide.
fn nav_width(width: u16) -> u16 {
    (width.saturating_add(2) / 5).clamp(20, 26)
}

/// The width of the right column's groups in a region `width` cells wide.
fn column_width(width: u16, narrow: bool) -> u16 {
    if narrow {
        width.saturating_sub(2)
    } else {
        CONTENT_WIDTH.min(width.saturating_sub(4))
    }
}

/// The cells a line of a group's description has in a right column `column` cells wide: it starts
/// two cells into the group's frame and ends two before its edge.
const fn heading_description_width(column: u16) -> u16 {
    column.saturating_sub(4)
}

/// The cells a row's description line has on a page `width` cells wide that shows two columns.
#[cfg(test)]
fn description_width(width: u16) -> usize {
    let region = width.saturating_sub(nav_width(width) + 1);
    usize::from(column_width(region, false).saturating_sub(NAME_INSET + END_INSET))
}

#[expect(clippy::too_many_arguments, reason = "the page's drawing inputs")]
pub(super) fn render(
    frame: &mut Frame<'_>,
    area: Rect,
    view: View<'_>,
    pending: bool,
    notice: bool,
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) -> ModalPresentation<SettingsDraw> {
    let theme = &theme.paired_pointer_surfaces();
    let dialog = dialog_area(area);
    let inner = Rect::new(
        dialog.x + 1,
        dialog.y + 1,
        dialog.width.saturating_sub(2),
        dialog.height.saturating_sub(2),
    );
    if inner.width < MINIMUM_WIDTH
        || inner.height < MINIMUM_HEIGHT
        || frame.area().intersection(area) != area
    {
        return ModalPresentation::NotPresented;
    }
    hits.start_settings();
    frame.render_widget(
        super::modal::OverlayFrame::new(super::modal::overlay_surface(theme, Padding::ZERO))
            .heading(super::modal::overlay_title(
                locale.settings_title(),
                dialog.width,
                theme,
            )),
        dialog,
    );
    let body = Rect::new(inner.x, inner.y, inner.width, inner.height - 1);
    let status = Rect::new(
        inner.x + 1,
        inner.bottom() - 1,
        inner.width.saturating_sub(2),
        1,
    );
    let (draw, token) = match view {
        View::Loading { token } => {
            if pending {
                let top = body.y + u16::from(body.height >= PADDED_HEIGHT);
                frame.render_widget(
                    Paragraph::new(super::modal::status_line(
                        locale.settings_pending(),
                        Role::StatusPending,
                        theme,
                    )),
                    Rect::new(body.x + 2, top, body.width.saturating_sub(4), 1),
                );
            }
            (SettingsDraw::surface(token), token)
        }
        View::Page(page) => (
            render_page(frame, body, page, locale, theme, hits),
            page.token(),
        ),
    };
    if !notice {
        render_hints(frame, status, view, locale, theme);
    }
    hits.record(HitLayer::OverlaySurface, dialog, HitTarget::OverlaySurface);
    let holds_draft = matches!(view, View::Page(page) if page.holds_draft());
    render_close(frame, dialog, token, !holds_draft, theme, hits);
    ModalPresentation::Presented(draw)
}

/// The `[x]` on the frame's top edge; a press outside the dialog closes it the same way unless
/// something typed would be lost.
fn render_close(
    frame: &mut Frame<'_>,
    dialog: Rect,
    token: crate::native_settings::Token,
    dismiss_outside: bool,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) {
    use super::controls::{
        Availability, ControlSurface, IconActionGlyph, IconActionSpec, PointerPresentation,
    };
    let Some(rect) = super::controls::frame_close_rect(frame.area(), dialog) else {
        return;
    };
    let target = InteractionTarget::SettingsControl {
        token,
        control: Control::Close,
    };
    let spec = interaction_spec(true);
    let pointer = match hits.projected_pointer(HitLayer::Overlay, rect, rect, &target, spec) {
        ProjectedPointer::Rest => PointerPresentation::Rest,
        ProjectedPointer::Hovered => PointerPresentation::Hovered,
        ProjectedPointer::Pressed => PointerPresentation::Pressed,
    };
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
    );
    if painted == Some(rect) {
        if dismiss_outside {
            hits.record_overlay_dismissal(&target);
        }
        hits.record_interaction(HitLayer::Overlay, rect, rect, target, spec);
    }
}

fn render_page(
    frame: &mut Frame<'_>,
    body: Rect,
    page: PageView<'_>,
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) -> SettingsDraw {
    let narrow = body.width < NARROW_WIDTH;
    let top = u16::from(body.height >= PADDED_HEIGHT);
    let (nav, content) = if narrow {
        if page.pane() == Pane::Categories && page.page() == Page::General {
            (Some(body), None)
        } else {
            (None, Some(body))
        }
    } else {
        let width = nav_width(body.width);
        let nav = Rect::new(body.x, body.y, width, body.height);
        let divider = Rect::new(body.x + width, body.y, 1, body.height);
        let glyph = theme.glyphs.vertical_rule;
        for y in divider.y..divider.bottom() {
            put(
                frame,
                divider.x,
                y,
                1,
                glyph,
                theme.style(Role::FrameDivider),
            );
        }
        let content = Rect::new(
            divider.right(),
            body.y,
            body.right().saturating_sub(divider.right()),
            body.height,
        );
        (Some(nav), Some(content))
    };
    if let Some(nav) = nav {
        render_nav(frame, nav, top, narrow, page, locale, theme, hits);
    }
    let column = content.map_or(0, |content| column_width(content.width, narrow));
    let measure = Measure {
        width: heading_description_width(column),
        row_width: column.saturating_sub(NAME_INSET + END_INSET),
        locale,
    };
    let visible = match content {
        Some(content) => render_content(frame, content, top, narrow, page, measure, theme, hits),
        None => 1,
    };
    page.presentation(visible, narrow, measure)
}

/// The left column: search and the seven categories.
#[expect(
    clippy::too_many_arguments,
    reason = "one page column's drawing inputs"
)]
fn render_nav(
    frame: &mut Frame<'_>,
    nav: Rect,
    top: u16,
    narrow: bool,
    page: PageView<'_>,
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) {
    let base = if narrow { BASE } else { Role::SurfaceChrome };
    frame.buffer_mut().set_style(nav, theme.style(base));
    let token = page.token();
    let x = nav.x + 1;
    let width = nav.width.saturating_sub(2);
    let mut y = nav.y + top;
    // Search.
    if y < nav.bottom() {
        let field = Rect::new(x, y, width, 1);
        let key = "/";
        let query = page.query();
        let field_state = if page.searching() {
            QueryField::Editing {
                label: key,
                query,
                cursor: page.search_cursor(),
                placeholder: None,
            }
        } else if query.is_empty() {
            QueryField::Rest {
                key,
                prompt: locale.settings_search_prompt(),
            }
        } else {
            QueryField::Retained { label: key, query }
        };
        let target = InteractionTarget::SettingsControl {
            token,
            control: Control::Search,
        };
        let enabled = page.page() == Page::General && page.text().is_none();
        let spec = interaction_spec(enabled);
        let pointer = hits.projected_pointer(HitLayer::Overlay, field, field, &target, spec);
        if let Some(interaction) = pointer_surface(pointer) {
            fill(frame, field, base, Some(interaction), theme);
        }
        if render_query_field(frame, field, field_state, theme).is_some() {
            hits.record_interaction(HitLayer::Overlay, field, field, target, spec);
        }
    }
    y += 2;
    for &category in page.categories() {
        if y >= nav.bottom() {
            break;
        }
        let current = page.query().is_empty() && page.category() == category;
        let focused = current && page.pane() == Pane::Categories && !page.searching();
        let row = Rect::new(nav.x, y, nav.width, 1);
        let target = InteractionTarget::SettingsControl {
            token,
            control: Control::Category(category),
        };
        let spec = interaction_spec(true);
        let pointer = hits.projected_pointer(HitLayer::Overlay, row, row, &target, spec);
        let interaction = pointer_surface(pointer).or(if focused {
            Some(Role::SurfaceSelection)
        } else if current {
            Some(Role::SurfaceCurrent)
        } else {
            None
        });
        fill(frame, row, base, interaction, theme);
        if focused {
            put(
                frame,
                nav.x,
                y,
                1,
                theme.glyphs.navigation_marker,
                on(theme, base, interaction, Role::AccentFocus),
            );
        }
        put(
            frame,
            x + 1,
            y,
            width.saturating_sub(1),
            category.name(locale),
            on(
                theme,
                base,
                interaction,
                if current {
                    Role::TextPrimary
                } else {
                    Role::TextSecondary
                },
            ),
        );
        hits.record_interaction(HitLayer::Overlay, row, row, target, spec);
        y += 1;
    }
}

/// The right column; returns how many list lines it drew.
#[expect(
    clippy::too_many_arguments,
    reason = "one page column's drawing inputs"
)]
fn render_content(
    frame: &mut Frame<'_>,
    region: Rect,
    top: u16,
    narrow: bool,
    page: PageView<'_>,
    measure: Measure,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) -> usize {
    let locale = measure.locale;
    let token = page.token();
    let width = column_width(region.width, narrow);
    let x = region.x + (region.width - width) / 2;
    let mut y = region.y + top;
    // The title: the category, search results, or a child page with its way back.
    let child = page.page().is_child();
    let title = match page.page() {
        Page::Profiles => Group::LaunchProfiles
            .heading(locale)
            .unwrap_or_default()
            .to_owned(),
        Page::AgentLaunch(provider) => Row::AgentLaunchProvider(provider).name(locale).to_owned(),
        Page::Machine => page.shown_machine().map_or_else(
            || Category::Machines.name(locale).to_owned(),
            |machine| sanitize_terminal_text(&machine.label).into_owned(),
        ),
        Page::General if !page.query().is_empty() || page.searching() => {
            locale.settings_search_results().to_owned()
        }
        Page::General => page.category().name(locale).to_owned(),
    };
    let title_rect = Rect::new(x, y, width, 1);
    if child || narrow {
        paint_line_target(
            frame,
            title_rect,
            &format!("{} {title}", arrow(theme)),
            Role::TextPrimary,
            BASE,
            false,
            InteractionTarget::SettingsControl {
                token,
                control: Control::Back,
            },
            true,
            theme,
            hits,
        );
        if page.page() == Page::Machine
            && let Some(machine) = page.shown_machine()
        {
            let lead = u16::try_from(display_width(arrow(theme)) + 1).unwrap_or(u16::MAX);
            let named = Rect::new(
                x.saturating_add(lead),
                y,
                u16::try_from(display_width(&title))
                    .unwrap_or(u16::MAX)
                    .min(width.saturating_sub(lead)),
                1,
            );
            frame.buffer_mut().set_style(
                named,
                theme.machine_name_style(machine.color, None, Style::new()),
            );
        }
    } else {
        put(frame, x, y, width, &title, theme.style(Role::TextPrimary));
    }
    y += 1;
    // The file line names a settings file the page cannot use; otherwise the line says what
    // keeps a page's controls from working, or the integration lane's state.
    if let Some(fact) = page.file_fact() {
        let full = locale.settings_file_fact(fact);
        let text = if display_width(&full) <= usize::from(width) {
            full
        } else {
            locale.settings_file_fact_compact(fact)
        };
        frame.render_widget(
            Paragraph::new(super::modal::status_line(&text, Role::StatusWarning, theme)),
            Rect::new(x, y, width, 1),
        );
    } else if page.page() == Page::General
        && page.query().is_empty()
        && page.category() == Category::Themes
        && (theme.no_color() || page.reduced_color())
    {
        let text = if theme.no_color() {
            locale.settings_no_color().to_owned()
        } else {
            locale.settings_detail(crate::localization::SettingsDetail::Message(
                crate::localization::SettingsDetailKind::TruecolorRequired,
            ))
        };
        put(frame, x, y, width, &text, theme.style(Role::TextMuted));
    } else if page.page() == Page::General
        && page.query().is_empty()
        && page.category() == Category::Machines
    {
        let text = locale.machine_text(crate::localization::MachineText::Description);
        put(frame, x, y, width, text, theme.style(Role::TextMuted));
    }
    y += 1;
    let detail = page.page() == Page::Profiles;
    let bottom = region.bottom().saturating_sub(u16::from(detail));
    let list = Rect::new(x, y, width, bottom.saturating_sub(y));
    if list.height == 0 || list.width < 8 {
        return 1;
    }
    let visible = usize::from(list.height);
    let first = page.first_visible(visible, measure);
    let column = Column {
        area: list,
        first,
        visible,
    };
    render_entries(frame, column, page, measure, theme, hits);
    let total = total_lines(page, measure);
    if total > visible {
        render_scrollbar(frame, list, region, first, visible, total, theme);
    }
    if detail && bottom < region.bottom() {
        let line = Rect::new(x, bottom, width, 1);
        let (text, role) = child_detail(page, locale);
        put(frame, x, bottom, width, &text, theme.style(role));
        let _ = line;
    }
    hits.record(
        HitLayer::OverlaySurface,
        list,
        HitTarget::ListScroll(ListScrollTarget::Settings(token)),
    );
    visible
}

fn total_lines(page: PageView<'_>, measure: Measure) -> usize {
    page.entries()
        .iter()
        .enumerate()
        .map(|(index, entry)| page.height(*entry, index == 0, measure))
        .sum()
}

/// The part of the right column that scrolls.
#[derive(Clone, Copy)]
struct Column {
    area: Rect,
    first: usize,
    visible: usize,
}

impl Column {
    fn y(self, line: usize) -> Option<u16> {
        (line >= self.first && line < self.first + self.visible)
            .then(|| self.area.y + u16::try_from(line - self.first).unwrap_or(0))
    }

    /// The drawn part of an entry's lines.
    fn rect(self, line: usize, height: usize) -> Option<Rect> {
        let start = line.max(self.first);
        let end = (line + height).min(self.first + self.visible);
        (start < end).then(|| {
            Rect::new(
                self.area.x,
                self.y(start).unwrap_or(self.area.y),
                self.area.width,
                u16::try_from(end - start).unwrap_or(1),
            )
        })
    }
}

struct Frames {
    top_left: &'static str,
    top_right: &'static str,
    bottom_left: &'static str,
    bottom_right: &'static str,
    horizontal: &'static str,
    vertical: &'static str,
}

const fn frames(theme: &Theme) -> Frames {
    match theme.glyphs.mode() {
        GlyphMode::Unicode => Frames {
            top_left: "┌",
            top_right: "┐",
            bottom_left: "└",
            bottom_right: "┘",
            horizontal: "─",
            vertical: "│",
        },
        #[cfg(any(test, feature = "test-support"))]
        GlyphMode::Simplified => Frames {
            top_left: "+",
            top_right: "+",
            bottom_left: "+",
            bottom_right: "+",
            horizontal: "-",
            vertical: "|",
        },
    }
}

const fn arrow(theme: &Theme) -> &'static str {
    match theme.glyphs.mode() {
        GlyphMode::Unicode => "←",
        #[cfg(any(test, feature = "test-support"))]
        GlyphMode::Simplified => "<",
    }
}

fn render_entries(
    frame: &mut Frame<'_>,
    column: Column,
    page: PageView<'_>,
    measure: Measure,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) {
    let locale = measure.locale;
    let entries = page.entries();
    let child = page.page().one_line_rows();
    let mut line = 0;
    // The group whose rows follow, under which a query matched them.
    let mut group = None;
    for (index, entry) in entries.iter().copied().enumerate() {
        let height = page.height(entry, index == 0, measure);
        let gap = usize::from(index != 0);
        if let Entry::Heading(heading) = entry {
            group = Some(heading);
        }
        match entry {
            Entry::Heading(group) if child => {
                if let Some(y) = column.y(line + gap)
                    && let Some(name) = group.heading(locale)
                {
                    put(
                        frame,
                        column.area.x,
                        y,
                        column.area.width,
                        name,
                        theme.style(Role::TextSecondary),
                    );
                }
            }
            Entry::Heading(group) => {
                render_heading(frame, column, line + gap, group, page, measure, theme);
            }
            Entry::Setting(row) if child => {
                if let Some(rect) = column.rect(line, 1) {
                    render_child_row(frame, rect, row, page, locale, theme, hits);
                }
            }
            Entry::Setting(row) if machines::draws(row) => {
                if let Some(rect) = column.rect(line, height) {
                    let skipped = column.first.saturating_sub(line);
                    machines::render_row(frame, rect, skipped, row, page, locale, theme, hits);
                }
            }
            Entry::Setting(row) => {
                if let Some(rect) = column.rect(line, height) {
                    let first_drawn = column.y(line).is_some();
                    let matched = group.and_then(|group| page.query_match(row, group, locale));
                    let matched = matched.as_ref();
                    render_row(
                        frame,
                        rect,
                        first_drawn,
                        row,
                        page,
                        matched,
                        locale,
                        theme,
                        hits,
                    );
                }
            }
            Entry::Option(choice) => {
                if let Some(y) = column.y(line) {
                    render_option(frame, column.area, y, choice, page, locale, theme, hits);
                }
            }
            Entry::End => {
                if let Some(y) = column.y(line) {
                    let frames = frames(theme);
                    let width = usize::from(column.area.width.saturating_sub(2));
                    let text = format!(
                        "{}{}{}",
                        frames.bottom_left,
                        frames.horizontal.repeat(width),
                        frames.bottom_right
                    );
                    put(
                        frame,
                        column.area.x,
                        y,
                        column.area.width,
                        &text,
                        theme.style(Role::FrameUnfocused),
                    );
                }
            }
            Entry::Note(group) => {
                if let Some(y) = column.y(line) {
                    paint_sides(frame, column.area, y, theme);
                    let refused = group == Group::WorktreeRepositories
                        && page.worktree_repositories_refused();
                    let note = if refused {
                        Some(locale.settings_worktree_repositories_refused())
                    } else {
                        group.note(locale)
                    };
                    if let Some(note) = note {
                        put(
                            frame,
                            column.area.x + 2,
                            y,
                            column.area.width.saturating_sub(4),
                            note,
                            theme.style(if refused {
                                Role::StatusError
                            } else {
                                Role::TextMuted
                            }),
                        );
                    }
                }
            }
            Entry::ConfigFile => {
                if let Some(y) = column.y(line + 1) {
                    let label = locale.settings_config_file();
                    let text = match page.file_path() {
                        Some(path) => {
                            let lead = format!("{label} {} ", theme.glyphs.middle_dot);
                            let budget = usize::from(column.area.width.saturating_sub(1))
                                .saturating_sub(display_width(&lead));
                            format!("{lead}{}", fit_path(&sanitize_terminal_text(path), budget))
                        }
                        None => label.to_owned(),
                    };
                    put(
                        frame,
                        column.area.x + 1,
                        y,
                        column.area.width.saturating_sub(1),
                        &text,
                        theme.style(Role::TextMuted),
                    );
                }
            }
            Entry::NoResults => {
                if let Some(y) = column.y(line) {
                    put(
                        frame,
                        column.area.x + 1,
                        y,
                        column.area.width.saturating_sub(1),
                        locale.settings_no_results(),
                        theme.style(Role::TextMuted),
                    );
                }
            }
        }
        line += height;
    }
}

/// A group's top edge with its name, the in-use tag of a theme list, and its description line.
fn render_heading(
    frame: &mut Frame<'_>,
    column: Column,
    line: usize,
    group: Group,
    page: PageView<'_>,
    measure: Measure,
    theme: &Theme,
) {
    let locale = measure.locale;
    let frames = frames(theme);
    let area = column.area;
    let width = usize::from(area.width);
    if let Some(y) = column.y(line) {
        let frame_style = theme.style(Role::FrameUnfocused);
        let name = group
            .heading(locale)
            .map(|name| truncate_display(name, width.saturating_sub(6), theme.glyphs.ellipsis));
        let tag = (group.is_theme_list() && page.in_use(group, system_dark(theme)))
            .then(|| locale.settings_in_use());
        let mut used = 1;
        put(frame, area.x, y, 1, frames.top_left, frame_style);
        // A theme list whose slot the file sets carries the changed marker; Del on a line restores it.
        let slot = match group {
            Group::LightThemes => Some(Row::LightTheme),
            Group::DarkThemes => Some(Row::DarkTheme),
            _ => None,
        };
        if let Some(name) = &name {
            let text = format!(" {name} ");
            put(
                frame,
                area.x + u16::try_from(used).unwrap_or(0),
                y,
                area.width
                    .saturating_sub(u16::try_from(used + 1).unwrap_or(u16::MAX)),
                &text,
                theme.style(Role::TextPrimary),
            );
            used += display_width(&text);
        }
        if slot.is_some_and(|slot| page.changed(slot)) && used + MARKER_WIDTH + 1 < width {
            put(
                frame,
                area.x + u16::try_from(used).unwrap_or(0),
                y,
                1,
                theme.glyphs.status_bullet,
                theme.style(Role::AccentAction),
            );
            put(
                frame,
                area.x + u16::try_from(used + 1).unwrap_or(0),
                y,
                1,
                " ",
                frame_style,
            );
            used += MARKER_WIDTH;
        }
        let tag_width = tag.map_or(0, |tag| display_width(tag) + 2);
        let rule = width.saturating_sub(used + tag_width + 1);
        put(
            frame,
            area.x + u16::try_from(used).unwrap_or(0),
            y,
            u16::try_from(rule).unwrap_or(0),
            &frames.horizontal.repeat(rule),
            frame_style,
        );
        if let Some(tag) = tag
            && used + rule + tag_width < width
        {
            put(
                frame,
                area.x + u16::try_from(used + rule).unwrap_or(0),
                y,
                u16::try_from(tag_width).unwrap_or(0),
                &format!(" {tag} "),
                theme.style(Role::AccentAction),
            );
        }
        put(frame, area.right() - 1, y, 1, frames.top_right, frame_style);
    }
    // The description takes the lines the layout gave it: a wrapping one each of its lines, any
    // other one line that `put` shortens.
    let description = group.description(locale).unwrap_or_default();
    let width = heading_description_width(area.width);
    let lines: Vec<&str> = if group.wraps() {
        wrap_str(description, usize::from(width))
            .into_iter()
            .filter_map(|range| description.get(range))
            .collect()
    } else {
        vec![description]
    };
    for index in 0..page.description_lines(group, measure) {
        if let Some(y) = column.y(line + 1 + index) {
            paint_sides(frame, area, y, theme);
            if let Some(text) = lines.get(index) {
                put(
                    frame,
                    area.x + 2,
                    y,
                    width,
                    text,
                    theme.style(Role::TextMuted),
                );
            }
        }
    }
}

fn paint_sides(frame: &mut Frame<'_>, area: Rect, y: u16, theme: &Theme) {
    let frames = frames(theme);
    let style = theme.style(Role::FrameUnfocused);
    put(frame, area.x, y, 1, frames.vertical, style);
    put(frame, area.right() - 1, y, 1, frames.vertical, style);
}

/// Whether the host shows the dark slot, which a System appearance follows.
fn system_dark(theme: &Theme) -> bool {
    match theme.style(Role::SurfaceCanvas).bg {
        Some(Color::Rgb(red, green, blue)) => {
            u32::from(red) * 299 + u32::from(green) * 587 + u32::from(blue) * 114 < 128_000
        }
        _ => true,
    }
}

fn focused(page: PageView<'_>, row: Row) -> bool {
    page.pane() == Pane::Rows
        && !page.searching()
        && page.picker().is_none()
        && page.selected() == row
}

/// One setting inside its group's frame: name, effect and control on the first line, the
/// always-visible description, or the open text field, on the second.
#[expect(clippy::too_many_arguments, reason = "one row's drawing inputs")]
fn render_row(
    frame: &mut Frame<'_>,
    rect: Rect,
    first_drawn: bool,
    row: Row,
    page: PageView<'_>,
    matched: Option<&SearchMatch>,
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) {
    let token = page.token();
    let enabled = page.enabled(row);
    let is_focused = focused(page, row);
    let target = InteractionTarget::SettingsRow { token, row };
    let spec = interaction_spec(enabled);
    let inner = Rect::new(
        rect.x + 1,
        rect.y,
        rect.width.saturating_sub(2),
        rect.height,
    );
    let pointer = hits.projected_pointer(HitLayer::Overlay, inner, inner, &target, spec);
    let name_x = rect.x + NAME_INSET;
    let end = rect.right().saturating_sub(END_INSET);
    let pending = page.waits(row);
    let available = usize::from(end.saturating_sub(name_x));
    // An action of About is a labeled button: the shared control paints it whole at the row's
    // end, and the name gives up cells to it. Where it cannot fit beside the least a name needs,
    // the row shows no button and stays an ordinary row.
    let button = about_action_label(row, page, locale)
        .filter(|_| first_drawn)
        .and_then(|label| {
            let rest = update_action_spec(label, enabled && !pending, ProjectedPointer::Rest);
            let slot = Rect::new(name_x, rect.y, end.saturating_sub(name_x), 1);
            let width = super::controls::action_rect(frame.area(), slot, rest, theme)?.width;
            (usize::from(width) + 1 + BUTTON_NAME_MINIMUM <= available).then_some((label, width))
        });
    // The whole row is the button's target, and the button alone shows the pointer: a row fill
    // beneath it would be the button's own fill, or join its band.
    let interaction = pointer_surface(pointer)
        .filter(|_| button.is_none())
        .or(is_focused.then_some(Role::SurfaceSelection));
    let base = BASE;
    for y in rect.y..rect.bottom() {
        paint_sides(frame, rect, y, theme);
    }
    fill(frame, inner, base, interaction, theme);
    let editing = is_focused && page.text().is_some();
    let content_role = if enabled {
        Role::TextPrimary
    } else {
        Role::TextDisabled
    };
    let style = |role| on(theme, base, interaction, role);
    if let Row::ThemeOption(theme_option) = row {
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
        if theme_option.current(page.values()) {
            put(
                frame,
                rect.x + 2,
                rect.y,
                1,
                theme.glyphs.checked_marker,
                style(Role::AccentAction),
            );
        }
        let name_style = style(if pending {
            Role::StatusPending
        } else {
            content_role
        });
        let alternate = alternate_name(row, matched, locale);
        let mut pieces: Vec<Piece<'_>> = vec![(
            shown_name(row, locale),
            matched.map_or(&[], |matched| matched.name.as_slice()),
            name_style,
        )];
        if let Some((text, ranges)) = &alternate {
            pieces.push((text, ranges, style(Role::TextMuted)));
        }
        let width = usize::from(end.saturating_sub(name_x));
        put_matched(frame, (name_x, rect.y), width, &pieces, ELLIPSIS);
        // Painted after the row's fill so hover and focus never tint the theme's own colors.
        if let Some(swatch) = theme.swatch(theme_option.theme())
            && end >= name_x + SWATCH_WIDTH + 12
        {
            render_swatch(frame, end - SWATCH_WIDTH, rect.y, swatch);
        }
        hits.record_interaction(HitLayer::Overlay, inner, inner, target, spec);
        return;
    }
    let repository = page.worktree_repository(row);
    let mut recorded_controls = Vec::new();
    // The restore action of a focused changed row sits beside the row's control, where the
    // Desktop puts it, and never takes cells from the name or the description: it moves to the
    // description line while both fit there whole, and is left to its key when neither line has
    // room.
    let mut restore = (is_focused && !editing && page.changed(row))
        .then(|| format!("[{}]", locale.settings_restore()));
    let restore_width = restore.as_ref().map_or(0, |label| display_width(label));
    let restore_target = || InteractionTarget::SettingsControl {
        token,
        control: Control::Restore(row),
    };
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
        let control = control_text(row, page, locale, theme, available / 2);
        let control_width = button.map_or_else(
            || {
                control
                    .as_ref()
                    .map_or(0, |control| display_width(&control.text).min(available / 2))
            },
            |(_, width)| usize::from(width),
        );
        let control_role = match about_control(row, page) {
            _ if pending => Role::StatusPending,
            Some(AboutControl::Running) => Role::StatusPending,
            _ if enabled => Role::TextSecondary,
            _ => Role::TextDisabled,
        };
        // The title: the name, its effect, and its name in the other language where that is
        // what the query matched.
        let effect = row
            .applies(locale)
            .map(|effect| format!(" {} {effect}", theme.glyphs.middle_dot));
        let alternate = alternate_name(row, matched, locale);
        // A listed repository is named by its folder, as the file spells it.
        let name = repository.map_or(std::borrow::Cow::Borrowed(row.name(locale)), |listed| {
            sanitize_terminal_text(&listed.root)
        });
        let mut pieces: Vec<Piece<'_>> = vec![(
            &name,
            matched.map_or(&[], |matched| matched.name.as_slice()),
            style(content_role),
        )];
        if let Some(effect) = &effect {
            pieces.push((effect, &[], style(content_role)));
        }
        if let Some((text, ranges)) = &alternate {
            pieces.push((text, ranges, style(Role::TextMuted)));
        }
        // A changed row's marker follows its title one cell apart; the title gives up cells
        // before the marker does.
        let marker = page.changed(row);
        let name_budget = available
            .saturating_sub(control_width + 1)
            .saturating_sub(if marker { MARKER_WIDTH } else { 0 });
        let title = put_matched(
            frame,
            (name_x, y),
            name_budget,
            &pieces,
            theme.glyphs.ellipsis,
        );
        if marker && name_budget > 0 {
            put(
                frame,
                name_x + u16::try_from(title + 1).unwrap_or(u16::MAX),
                y,
                1,
                theme.glyphs.status_bullet,
                style(Role::AccentAction),
            );
        }
        // Only a changed row offers restore, so the marker always precedes it; one blank cell after
        // the marker separates them.
        let gap = if marker {
            MARKER_WIDTH + 1
        } else {
            RESTORE_GAP
        };
        let lead = title + gap;
        let control_span = if control_width == 0 {
            0
        } else {
            control_width + RESTORE_GAP
        };
        if lead + restore_width + control_span <= available
            && let Some(label) = restore.take()
        {
            let x = end.saturating_sub(u16::try_from(control_span + restore_width).unwrap_or(0));
            recorded_controls.push(render_restore(
                frame,
                hits,
                (x, y),
                &label,
                restore_target(),
                interaction,
                theme,
            ));
        }
        if let Some((label, width)) = button {
            // The button shows the row's pointer state, and its whole extent lies inside the
            // row's recorded rectangle.
            let painted = super::controls::render_action(
                frame,
                Rect::new(end - width, y, width, 1),
                update_action_spec(label, enabled && !pending, pointer),
                theme,
            );
            debug_assert_eq!(painted, Some(Rect::new(end - width, y, width, 1)));
        } else if let Some(control) = control {
            let control_x = end.saturating_sub(u16::try_from(control_width).unwrap_or(0));
            let text = truncate_display(&control.text, control_width, theme.glyphs.ellipsis);
            put(
                frame,
                control_x,
                y,
                u16::try_from(control_width).unwrap_or(0),
                &text,
                style(control_role),
            );
            if control.adjust && display_width(&text) == display_width(&control.text) {
                let adjustment = page.adjustment(row);
                let stepper = |forward: bool| {
                    let width = 3;
                    let x = if forward {
                        end.saturating_sub(width)
                    } else {
                        control_x
                    };
                    (Rect::new(x, y, width, 1), forward)
                };
                for (step, forward) in [stepper(false), stepper(true)] {
                    let enabled = enabled
                        && !pending
                        && adjustment.is_some_and(|adjustment| {
                            if forward {
                                adjustment.forward
                            } else {
                                adjustment.backward
                            }
                        });
                    recorded_controls.push((
                        step,
                        InteractionTarget::SettingsControl {
                            token,
                            control: Control::Adjust { row, forward },
                        },
                        interaction_spec(enabled),
                    ));
                }
            }
        }
    }
    let second = if first_drawn { rect.y + 1 } else { rect.y };
    if second < rect.bottom() {
        let available = end.saturating_sub(name_x);
        if editing && let Some((text, cursor)) = page.text() {
            render_field(
                frame,
                Rect::new(name_x, second, available, 1),
                text,
                cursor,
                theme,
            );
        } else {
            // NO_COLOR, not the color depth it implies, is why a color setting cannot show; a
            // focused unavailable row says why it is unavailable.
            let description = if theme.no_color()
                && matches!(
                    row,
                    Row::Theme | Row::TerminalTheme | Row::Foreground | Row::Background
                ) {
                locale.settings_no_color().to_owned()
            } else if let Some(listed) = repository {
                sanitize_terminal_text(&locale.settings_worktree_repository(listed)).into_owned()
            } else if row == Row::Version {
                locale.about_build(page.about().environment()).to_owned()
            } else if row == Row::Updates {
                // The offered version comes from the release store, so it is sanitized as the
                // Update control's tooltip is.
                let update = page.about().update().map(sanitize_terminal_text);
                locale.about_updates(update.as_deref(), page.about().check())
            } else if let Row::HintPage(hint) = row
                && page.about().page_route() != PageRoute::Open
            {
                // The address reaches the person where no browser opens from here.
                hint.address().to_owned()
            } else if let Row::AgentCommand(provider) = row {
                let agent = provider.agent();
                let mut arguments: Vec<String> = agent
                    .launch_arguments()
                    .iter()
                    .map(|argument| (*argument).to_owned())
                    .collect();
                if let Some(launch) = page.values().agent_launch.get(&provider)
                    && let Ok(extra) = launch.extra_arguments(provider)
                {
                    arguments.extend(extra);
                }
                orchbee_user_settings::posix_command_line::posix_command_line(
                    agent.executable(),
                    &arguments,
                )
                .unwrap_or_default()
            } else if let Row::AgentYolo(provider) = row
                && crate::native_settings::agent_yolo_overridden(page.values(), provider)
            {
                locale
                    .words(crate::localization::words(
                        "Custom launch arguments choose the permission mode.",
                        "权限模式由自定义启动参数指定。",
                    ))
                    .to_owned()
            } else if is_focused && !enabled {
                locale.settings_detail(page)
            } else if row == Row::WorktreePath
                && let Some(example) = page.worktree_example()
            {
                // Where the pattern puts a branch, the preview the location needs.
                locale.settings_worktree_example(
                    &sanitize_terminal_text(&example),
                    crate::native_settings::WORKTREE_EXAMPLE_BRANCH,
                )
            } else {
                row.description(locale).to_owned()
            };
            // A check's result carries its outcome's color, as the window's tone does.
            let description_role = match (row, page.about().update(), page.about().check()) {
                (Row::Updates, None, UpdateCheck::UpToDate) => Role::StatusSuccess,
                (Row::Updates, None, UpdateCheck::Failed(_)) => Role::StatusError,
                _ => Role::TextMuted,
            };
            // What the query matched shows where the line is the description it matched.
            let ranges = match matched {
                Some(matched) if description == row.description(locale) => {
                    matched.detail.as_slice()
                }
                _ => &[],
            };
            let pieces = [(description.as_str(), ranges, style(description_role))];
            put_matched(
                frame,
                (name_x, second),
                usize::from(available),
                &pieces,
                ELLIPSIS,
            );
            if display_width(&description) + RESTORE_GAP + restore_width <= usize::from(available)
                && let Some(label) = restore.take()
            {
                let x = end.saturating_sub(u16::try_from(restore_width).unwrap_or(0));
                recorded_controls.push(render_restore(
                    frame,
                    hits,
                    (x, second),
                    &label,
                    restore_target(),
                    interaction,
                    theme,
                ));
            }
        }
    }
    for (rect, target, spec) in recorded_controls {
        hits.record_interaction(HitLayer::Overlay, rect, rect, target, spec);
    }
    hits.record_interaction(HitLayer::Overlay, inner, inner, target, spec);
}

/// Blank cells between a row's restore action and the text or control beside it.
const RESTORE_GAP: usize = 2;
/// The cells a row's name keeps beside a button: one glyph and the ellipsis.
const BUTTON_NAME_MINIMUM: usize = 2;
/// The cells a changed marker takes after a title: one blank cell and the marker.
const MARKER_WIDTH: usize = 2;

/// Paints a changed row's restore action from `origin` and returns its pointer target.
fn render_restore(
    frame: &mut Frame<'_>,
    hits: &mut HitMapBuilder,
    origin: (u16, u16),
    label: &str,
    target: InteractionTarget,
    row_surface: Option<Role>,
    theme: &Theme,
) -> (Rect, InteractionTarget, InteractionSpec) {
    let width = u16::try_from(display_width(label)).unwrap_or(0);
    let button = Rect::new(origin.0, origin.1, width, 1);
    let spec = interaction_spec(true);
    let pointer = hits.projected_pointer(HitLayer::Overlay, button, button, &target, spec);
    let surface = pointer_surface(pointer).or(row_surface);
    put(
        frame,
        button.x,
        button.y,
        width,
        label,
        on(theme, BASE, surface, Role::AccentAction),
    );
    (button, target, spec)
}

/// Cells of a theme swatch: a foreground sample on the theme canvas, then five ANSI fills.
const SWATCH_WIDTH: u16 = 14;

fn render_swatch(frame: &mut Frame<'_>, x: u16, y: u16, swatch: [Style; 6]) {
    let [sample, fills @ ..] = swatch;
    put(frame, x, y, 4, " Aa ", sample);
    for (offset, fill) in (0_u16..).zip(fills) {
        put(frame, x + 4 + offset * 2, y, 2, "  ", fill);
    }
}

struct ControlText {
    text: String,
    /// The text starts and ends with a one-step stepper.
    adjust: bool,
}

/// What About's Updates row shows at its right edge.
enum AboutControl {
    /// Check for updates, or the Update control's switch.
    Action,
    /// A run is under way, so the action gives way to its pending status.
    Running,
}

fn about_control(row: Row, page: PageView<'_>) -> Option<AboutControl> {
    if row != Row::Updates {
        return None;
    }
    let about = page.about();
    Some(if about.update().is_none() && about.check().running() {
        AboutControl::Running
    } else {
        AboutControl::Action
    })
}

/// The label of the button a row of About offers: a page's own action, or copying its address where
/// no browser opens from here; the Update control's switch while a newer version is offered,
/// otherwise Check for updates.
fn about_action_label(row: Row, page: PageView<'_>, locale: Locale) -> Option<&'static str> {
    if let Row::HintPage(hint) = row {
        return match page.about().page_route() {
            PageRoute::Open => Some(locale.one_time_hint_action(hint)),
            PageRoute::Copy => {
                Some(locale.content_card_label(crate::localization::ContentCardLabel::CopyUrl))
            }
            PageRoute::Show => None,
        };
    }
    matches!(about_control(row, page), Some(AboutControl::Action)).then(|| {
        if page.about().update().is_some() {
            locale.update_control()
        } else {
            locale.about_check()
        }
    })
}

/// The Updates row's button as the shared action control draws it. It is not a dialog's
/// confirming action, so it takes the ordinary fill, as the sidebar's Update does.
fn update_action_spec(
    label: &str,
    enabled: bool,
    pointer: ProjectedPointer,
) -> super::controls::ActionSpec<'_> {
    use super::controls::{
        ActionKind, ActionSpec, Availability, CheckedState, ControlSurface, CurrentState,
        FocusState, InteractionState, NavigationState, OperationState, PointerPresentation,
    };
    ActionSpec::new(
        label,
        ActionKind::Secondary,
        ControlSurface::Overlay,
        InteractionState::new(
            FocusState::Unfocused,
            match pointer {
                ProjectedPointer::Rest => PointerPresentation::Rest,
                ProjectedPointer::Hovered => PointerPresentation::Hovered,
                ProjectedPointer::Pressed => PointerPresentation::Pressed,
            },
            NavigationState::None,
            CurrentState::NotCurrent,
            CheckedState::Unchecked,
            if enabled {
                Availability::Enabled
            } else {
                Availability::Disabled
            },
            OperationState::Idle,
        ),
    )
}

/// The text control a row shows at its right edge, in at most `budget` cells where it has a
/// shorter form.
fn control_text(
    row: Row,
    page: PageView<'_>,
    locale: Locale,
    theme: &Theme,
    budget: usize,
) -> Option<ControlText> {
    let value = locale.settings_value((page, row));
    let plain = |text: String| {
        Some(ControlText {
            text,
            adjust: false,
        })
    };
    match row {
        Row::LaunchProfiles => plain(
            format!("{value} {}", theme.glyphs.navigation_marker)
                .trim_start()
                .to_owned(),
        ),
        // The row's action is a button, which the shared control draws whole. This text stands
        // in only where the button cannot fit, cut like any other row's value. While a run is under
        // way it gives way to the pending glyph and the longest form of the run's stage that fits;
        // the version downloading comes from the Server, so it is sanitized as the offered version
        // is.
        Row::Updates => plain(match about_action_label(row, page, locale) {
            Some(label) => label.to_owned(),
            None => {
                let forms: Vec<String> = locale
                    .about_running(page.about().check())
                    .iter()
                    .map(|form| {
                        format!(
                            "{} {}",
                            theme.glyphs.status_bullet,
                            sanitize_terminal_text(form)
                        )
                    })
                    .collect();
                let fits = forms.iter().find(|form| display_width(form) <= budget);
                fits.or(forms.last()).cloned().unwrap_or_default()
            }
        }),
        _ if page.checked(row).is_some() => plain(
            if page.checked(row) == Some(true) {
                "[x]"
            } else {
                "[ ]"
            }
            .to_owned(),
        ),
        _ if page.adjustment(row).is_some() => Some(ControlText {
            text: format!("[-] {value} [+]"),
            adjust: true,
        }),
        // The folder row shows a custom folder, which is user text.
        _ if !Choice::options(row).is_empty() => plain(format!(
            "{} {}",
            sanitize_terminal_text(&value),
            theme.glyphs.disclosure_open
        )),
        _ if row.text_limit().is_some() => plain(if value.is_empty() {
            locale.settings_value(crate::localization::SettingsValue::Default)
        } else {
            sanitize_terminal_text(&value).into_owned()
        }),
        _ => (!value.is_empty()).then_some(ControlText {
            text: value,
            adjust: false,
        }),
    }
}

/// One option of the open list under its row; the candidate carries focus, the value in effect
/// carries the checked marker.
#[expect(clippy::too_many_arguments, reason = "one option's drawing inputs")]
fn render_option(
    frame: &mut Frame<'_>,
    area: Rect,
    y: u16,
    choice: Choice,
    page: PageView<'_>,
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) {
    let Some(picker) = page.picker() else {
        return;
    };
    let base = BASE;
    let inner = Rect::new(area.x + 1, y, area.width.saturating_sub(2), 1);
    let target = InteractionTarget::SettingsControl {
        token: page.token(),
        control: Control::Choose(choice),
    };
    let spec = interaction_spec(true);
    let pointer = hits.projected_pointer(HitLayer::Overlay, inner, inner, &target, spec);
    let candidate = picker.candidate() == choice;
    let interaction = pointer_surface(pointer).or(candidate.then_some(Role::SurfaceSelection));
    paint_sides(frame, area, y, theme);
    fill(frame, inner, base, interaction, theme);
    let x = area.x + 6;
    if candidate {
        put(
            frame,
            area.x + 4,
            y,
            1,
            theme.glyphs.navigation_marker,
            on(theme, base, interaction, Role::AccentFocus),
        );
    }
    if picker.marks(choice) {
        put(
            frame,
            x,
            y,
            1,
            theme.glyphs.checked_marker,
            on(theme, base, interaction, Role::AccentAction),
        );
    }
    let label_style = on(theme, base, interaction, Role::TextPrimary);
    put(
        frame,
        x + 2,
        y,
        area.right().saturating_sub(x + 4),
        locale.settings_choice(choice),
        // A machine's color is named in that color.
        match choice {
            Choice::MachineColor(color) => {
                theme.machine_name_style(color, interaction, label_style)
            }
            _ => label_style,
        },
    );
    hits.record_interaction(HitLayer::Overlay, inner, inner, target, spec);
}

/// One line of a child page: name at the left, value or field at the right.
fn render_child_row(
    frame: &mut Frame<'_>,
    rect: Rect,
    row: Row,
    page: PageView<'_>,
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) {
    let token = page.token();
    let enabled = page.enabled(row);
    let is_focused = focused(page, row);
    let target = InteractionTarget::SettingsRow { token, row };
    let spec = interaction_spec(enabled);
    let pointer = hits.projected_pointer(HitLayer::Overlay, rect, rect, &target, spec);
    let base = BASE;
    let interaction = pointer_surface(pointer).or(is_focused.then_some(Role::SurfaceSelection));
    fill(frame, rect, base, interaction, theme);
    let style = |role| on(theme, base, interaction, role);
    if is_focused {
        put(
            frame,
            rect.x,
            rect.y,
            1,
            theme.glyphs.navigation_marker,
            style(Role::AccentFocus),
        );
    }
    let half = rect.width / 2;
    let name_role = if enabled {
        Role::TextPrimary
    } else {
        Role::TextDisabled
    };
    let mut controls = Vec::new();
    let end = rect.right();
    put(
        frame,
        rect.x + 2,
        rect.y,
        half.saturating_sub(3),
        row.name(locale),
        style(name_role),
    );
    let value_x = rect.x + half;
    let value_width = end.saturating_sub(value_x);
    if is_focused && let Some((text, cursor)) = page.text() {
        render_field(
            frame,
            Rect::new(value_x, rect.y, value_width, 1),
            text,
            cursor,
            theme,
        );
    } else {
        let value = sanitize_terminal_text(&locale.settings_value((page, row))).into_owned();
        let value = match page.adjustment(row) {
            Some(_) => format!("< {value} >"),
            None => value,
        };
        let text = truncate_display(&value, usize::from(value_width), theme.glyphs.ellipsis);
        let width = u16::try_from(display_width(&text)).unwrap_or(0);
        let x = end.saturating_sub(width);
        put(
            frame,
            x,
            rect.y,
            value_width,
            &text,
            style(if enabled {
                Role::TextSecondary
            } else {
                Role::TextDisabled
            }),
        );
        if let Some(adjustment) = page.adjustment(row)
            && text == value
            && width >= 5
        {
            for (forward, step_x) in [(false, x), (true, end - 1)] {
                let step_enabled = enabled
                    && if forward {
                        adjustment.forward
                    } else {
                        adjustment.backward
                    };
                controls.push((
                    Rect::new(step_x, rect.y, 1, 1),
                    InteractionTarget::SettingsControl {
                        token,
                        control: Control::Adjust { row, forward },
                    },
                    interaction_spec(step_enabled),
                ));
            }
        }
    }
    for (rect, target, spec) in controls {
        hits.record_interaction(HitLayer::Overlay, rect, rect, target, spec);
    }
    hits.record_interaction(HitLayer::Overlay, rect, rect, target, spec);
}

/// The line under a child page's rows: a field rule, a confirmation, or why a row is unavailable.
fn child_detail(page: PageView<'_>, locale: Locale) -> (String, Role) {
    let role = if page.confirm_delete() {
        Role::StatusWarning
    } else if page.invalid() {
        Role::StatusError
    } else {
        Role::TextMuted
    };
    (locale.settings_detail(page), role)
}
fn render_scrollbar(
    frame: &mut Frame<'_>,
    list: Rect,
    region: Rect,
    first: usize,
    visible: usize,
    total: usize,
    theme: &Theme,
) {
    let x = list.right();
    if x >= region.right() {
        return;
    }
    let height = usize::from(list.height);
    let thumb = (height * visible / total).clamp(1, height);
    let start = (height - thumb) * first / total.saturating_sub(visible).max(1);
    for offset in 0..height {
        let (glyph, role) = if offset >= start && offset < start + thumb {
            (theme.glyphs.scrollbar_thumb, Role::TextSecondary)
        } else {
            (theme.glyphs.scrollbar_track, Role::FrameDivider)
        };
        put(
            frame,
            x,
            list.y + u16::try_from(offset).unwrap_or(0),
            1,
            glyph,
            theme.style(role),
        );
    }
}

/// A one-line text field with its cursor; the text scrolls to keep the cursor visible.
fn render_field(frame: &mut Frame<'_>, area: Rect, text: &str, cursor: usize, theme: &Theme) {
    if area.width < 4 {
        return;
    }
    let style = theme.style(Role::AccentFocus);
    put(frame, area.x, area.y, 1, "[", style);
    put(frame, area.right() - 1, area.y, 1, "]", style);
    let value_width = usize::from(area.width - 2);
    let projection = project_terminal_text(text);
    let displayed = projection.display();
    let cursor_column = display_width(&displayed[..projection.cursor_boundary(cursor)]);
    let left = cursor_column.saturating_sub(value_width.saturating_sub(1));
    let value_area = Rect::new(area.x + 1, area.y, area.width - 2, 1);
    frame.render_widget(
        Paragraph::new(displayed.as_ref())
            .scroll((0, u16::try_from(left).unwrap_or(u16::MAX)))
            .style(
                theme
                    .style(Role::SurfaceField)
                    .patch(theme.style(Role::TextPrimary)),
            ),
        value_area,
    );
    frame.set_cursor_position((
        value_area.x + u16::try_from(cursor_column - left).unwrap_or(0),
        value_area.y,
    ));
}

/// The keys the focused row answers, local return first, on the page's status line. A row editor
/// holding a text the page refused names what it accepts there instead, until the text changes.
fn render_hints(frame: &mut Frame<'_>, area: Rect, view: View<'_>, locale: Locale, theme: &Theme) {
    if area.is_empty() {
        return;
    }
    if let View::Page(page) = view
        && let Some(requirement) = page.text_requirement()
    {
        let reason = locale.settings_text_requirement(&requirement);
        put(
            frame,
            area.x,
            area.y,
            area.width,
            &reason,
            theme.style(Role::StatusError),
        );
        return;
    }
    let resolved: Vec<(String, &str)> = footer_bindings(view)
        .iter()
        .map(|hint| {
            (
                format_settings_bindings(hint.bindings(), theme),
                locale.settings_hint_label(hint.label()),
            )
        })
        .collect();
    let hints: Vec<KeyHint<'_>> = resolved
        .iter()
        .map(|(key, label)| KeyHint::new(key, label))
        .collect();
    let _ = render_overlay_hints(frame, area, &hints, theme);
}

fn format_settings_bindings(bindings: impl Iterator<Item = Binding>, theme: &Theme) -> String {
    let glyphs = theme.glyphs.key_labels();
    bindings
        .map(|binding| glyphs.label(&binding))
        .collect::<Vec<_>>()
        .join("/")
}

/// A whole-line control such as Back: painted, hovered and recorded at its exact extent.
#[expect(
    clippy::too_many_arguments,
    reason = "one line control's drawing inputs"
)]
fn paint_line_target(
    frame: &mut Frame<'_>,
    rect: Rect,
    label: &str,
    role: Role,
    base: Role,
    selected: bool,
    target: InteractionTarget,
    enabled: bool,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) {
    let width = u16::try_from(display_width(label)).unwrap_or(rect.width);
    let hit = Rect::new(rect.x, rect.y, width.min(rect.width), 1);
    let spec = interaction_spec(enabled);
    let pointer = hits.projected_pointer(HitLayer::Overlay, hit, hit, &target, spec);
    let interaction = pointer_surface(pointer).or(selected.then_some(Role::SurfaceSelection));
    put(
        frame,
        rect.x,
        rect.y,
        rect.width,
        label,
        on(theme, base, interaction, role),
    );
    hits.record_interaction(HitLayer::Overlay, hit, hit, target, spec);
}

fn interaction_spec(enabled: bool) -> InteractionSpec {
    if enabled {
        InteractionSpec::enabled(PrimaryContract::ActivateOnRelease)
    } else {
        InteractionSpec::disabled(PrimaryContract::ActivateOnRelease)
    }
}

const fn pointer_surface(pointer: ProjectedPointer) -> Option<Role> {
    match pointer {
        ProjectedPointer::Rest => None,
        ProjectedPointer::Hovered => Some(Role::SurfaceHover),
        ProjectedPointer::Pressed => Some(Role::SurfacePressed),
    }
}

fn on(theme: &Theme, base: Role, interaction: Option<Role>, content: Role) -> Style {
    theme.content_on_surface(base, interaction, Some(content), theme.style(content))
}

fn fill(frame: &mut Frame<'_>, rect: Rect, base: Role, interaction: Option<Role>, theme: &Theme) {
    let style = on(theme, base, interaction, Role::TextPrimary);
    for y in rect.y..rect.bottom() {
        put(
            frame,
            rect.x,
            y,
            rect.width,
            &" ".repeat(usize::from(rect.width)),
            style,
        );
    }
}

/// Writes text in `width` cells. Text that does not fit is cut at a grapheme boundary and ends in
/// the ellipsis, measured in display cells.
fn put(frame: &mut Frame<'_>, x: u16, y: u16, width: u16, text: &str, style: Style) {
    let area = frame.area();
    if width == 0 || y >= area.bottom() || x >= area.right() {
        return;
    }
    let width = usize::from(width.min(area.right() - x));
    let text = truncate_display(text, width, ELLIPSIS);
    frame.buffer_mut().set_stringn(x, y, &text, width, style);
}

/// Writes the pieces of a line from `at` in `width` cells, each with the characters the query
/// matched bold and underlined, cut as `put` cuts a text; returns the cells written.
fn put_matched(
    frame: &mut Frame<'_>,
    (x, y): (u16, u16),
    width: usize,
    pieces: &[Piece<'_>],
    ellipsis: &str,
) -> usize {
    let area = frame.area();
    if width == 0 || y >= area.bottom() || x >= area.right() {
        return 0;
    }
    let width = width.min(usize::from(area.right() - x));
    let (spans, used) = highlighted_pieces(pieces, width, ellipsis);
    let cells = u16::try_from(width).unwrap_or(u16::MAX);
    frame.buffer_mut().set_line(x, y, &Line::from(spans), cells);
    used
}

/// The name of `row` in the other language, two cells after what precedes it, with what the query
/// matched of it; none unless the query matched that name.
fn alternate_name(
    row: Row,
    matched: Option<&SearchMatch>,
    locale: Locale,
) -> Option<(String, Vec<MatchRange>)> {
    const LEAD: &str = "  ";
    let ranges = matched?.alternate.as_ref()?;
    let offset = LEAD.chars().count();
    let shifted = ranges
        .iter()
        .map(|range| range.start + offset..range.end + offset)
        .collect();
    Some((
        format!("{LEAD}{}", shown_name(row, locale.other())),
        shifted,
    ))
}

/// The standard ellipsis the presented page's glyph set draws.
const ELLIPSIS: &str = "\u{2026}";

/// A path in `budget` cells that keeps its file name: leading folders go first, behind the
/// ellipsis, and only a file name wider than the budget loses its start.
fn fit_path(path: &str, budget: usize) -> String {
    if display_width(path) <= budget {
        return path.to_owned();
    }
    path.match_indices(['/', '\\'])
        .map(|(index, _)| format!("{ELLIPSIS}{}", &path[index..]))
        .find(|candidate| display_width(candidate) <= budget)
        .unwrap_or_else(|| truncate_display_start(path, budget, ELLIPSIS))
}

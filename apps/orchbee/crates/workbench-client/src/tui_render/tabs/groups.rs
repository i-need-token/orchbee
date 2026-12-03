//! The Windows Tab strip: group headers, Agent cues, hover-revealed close and paging overflow
//! markers, painted with the hit regions derived from the same pass.
use super::TabDisplay;
use crate::{
    machine_picker::{TabAgent, urgency},
    terminal_text::{display_width, truncate_display},
    tui_hit_map::ProjectedPointer,
    tui_render::{
        controls::{Availability, ControlSurface, icon_action_style},
        machine_marks::Mark,
        sidebar_text::{state_glyph, truncate_machine_name},
    },
    tui_theme::{Role, Theme},
};
use orchbee_workbench_protocol::{MetadataState, TabGroup, TabGroupColor};
use ratatui::{
    Frame,
    layout::Rect,
    style::{Modifier, Style},
};
#[cfg(test)]
mod tests;

pub(in crate::tui_render) struct GroupTabDisplay<'a> {
    pub(in crate::tui_render) tab: TabDisplay<'a>,
    pub(in crate::tui_render) group: Option<&'a TabGroup>,
    pub(in crate::tui_render) collapsed: bool,
    pub(in crate::tui_render) selected: bool,
    pub(in crate::tui_render) pinned: bool,
    pub(in crate::tui_render) agent: Option<TabAgent>,
}

/// The painted part of a token that a pointer projection or hit region belongs to.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(in crate::tui_render) enum StripPart {
    /// A Tab's body, including its close track while the control is hidden.
    Tab,
    /// A group header.
    Header,
    /// A Tab's revealed close control.
    Close,
    /// A Tab's machine mark, its `@` and name.
    Mark,
    /// An edge marker that pages the strip. Its index names the new window's first token: that
    /// Tab, or the header of its group when `header` is set.
    Page { header: bool },
}

/// What a recorded part shows that its pointer tooltip names.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub(in crate::tui_render) struct PartCue<'a> {
    /// The Agent states behind the token's glyph, most urgent first: a Tab's own, or each state
    /// among a collapsed group's hidden members.
    pub(in crate::tui_render) states: &'a [MetadataState],
    /// The token shows the unread dot.
    pub(in crate::tui_render) unread: bool,
    /// Where the token paints its state glyph, the only cells that name its states.
    pub(in crate::tui_render) glyph: Option<Rect>,
    /// Where the token paints the unread dot, the only cells that name unread activity.
    pub(in crate::tui_render) dot: Option<Rect>,
    /// The whole name the token cuts.
    pub(in crate::tui_render) name: Option<&'a str>,
    /// The edge marker pages toward later Tabs rather than earlier ones.
    pub(in crate::tui_render) later: bool,
    /// A group header's whole name, which its tooltip leads with.
    pub(in crate::tui_render) group: Option<&'a str>,
    /// A group header's member names in strip order, which its tooltip lists.
    pub(in crate::tui_render) members: &'a [String],
}

/// The first token of a paged strip window, by display index: the Tab, or its group's header.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(in crate::tui_render) struct StripStart {
    pub(in crate::tui_render) index: usize,
    pub(in crate::tui_render) header: bool,
}

/// Longer Tab labels end in an ellipsis.
const LABEL_LIMIT: usize = 24;
/// Every Tab reserves its close control, so revealing it never resizes the strip.
const CLOSE_WIDTH: usize = 3;
/// A truncated Tab keeps its close track only from this width.
const MINIMUM_CLOSE_TOKEN: usize = 7;
/// A truncated label keeps this many leading cells before its ellipsis.
const MINIMUM_LABEL_CELLS: usize = 3;

pub(super) enum Kind {
    Tab {
        active: bool,
        checked: bool,
        label: String,
        /// The whole label before the strip's 24-cell limit.
        full: String,
        /// The machine the Tab opens new terminals on, where that differs from its Workspace's.
        mark: Option<Mark>,
    },
    Header {
        color: TabGroupColor,
        collapsed: bool,
        current: bool,
        checked: bool,
        name: String,
        /// The whole name before the strip's 24-cell limit.
        full: String,
        /// Every member's whole label, in strip order.
        members: Vec<String>,
    },
    Divider,
}

pub(super) struct Token {
    /// The Tab this token activates; a header's representative member.
    pub(super) index: usize,
    /// The header of the group this token belongs to.
    pub(super) header: Option<usize>,
    /// The expanded group this Tab belongs to, whose band rests under it and the gap before it.
    pub(super) band: Option<TabGroupColor>,
    pub(super) agent: Option<TabAgent>,
    /// Each distinct state behind `agent`, most urgent first.
    pub(super) states: Vec<MetadataState>,
    pub(super) kind: Kind,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Piece {
    Pad,
    /// An expanded group member's mark in its leading cell where no group color shows.
    Rule,
    Glyph,
    Label,
    /// The blank cell and `@` of a Tab's machine mark.
    MarkLead,
    /// The machine's name in a Tab's mark.
    MarkName,
    Unread,
    Arrow,
    Close,
}

impl Token {
    fn is_tab(&self) -> bool {
        matches!(self.kind, Kind::Tab { .. })
    }

    fn active(&self) -> bool {
        match self.kind {
            Kind::Tab { active, .. } => active,
            Kind::Header { current, .. } => current,
            Kind::Divider => false,
        }
    }

    fn text(&self) -> &str {
        match &self.kind {
            Kind::Tab { label, .. } => label,
            Kind::Header { name, .. } => name,
            Kind::Divider => "",
        }
    }

    const fn mark(&self) -> Option<&Mark> {
        match &self.kind {
            Kind::Tab { mark, .. } => mark.as_ref(),
            Kind::Header { .. } | Kind::Divider => None,
        }
    }

    /// The whole name, which painted `pieces` may cut.
    fn full_text(&self) -> &str {
        match &self.kind {
            Kind::Tab { full, .. } | Kind::Header { full, .. } => full,
            Kind::Divider => self.text(),
        }
    }

    fn natural_width(&self, theme: &Theme) -> usize {
        self.pieces(theme, 0, usize::MAX).map_or(0, |pieces| {
            pieces.iter().map(|(text, _)| display_width(text)).sum()
        })
    }

    /// Whether painted `pieces` show this token's whole label.
    fn whole(&self, pieces: &[(String, Piece)]) -> bool {
        matches!(self.kind, Kind::Divider)
            || pieces
                .iter()
                .any(|(text, piece)| *piece == Piece::Label && text == self.text())
    }

    /// The token's cells within `budget`, truncating its label before dropping the close track.
    /// A label keeps three cells and its ellipsis, or the whole of a shorter label; a token that
    /// cannot is not painted, and the strip's edge marker stands for it.
    fn pieces(
        &self,
        theme: &Theme,
        working_frame: usize,
        budget: usize,
    ) -> Option<Vec<(String, Piece)>> {
        if matches!(self.kind, Kind::Divider) {
            return (budget > 0).then(|| vec![(theme.glyphs.vertical_rule.to_owned(), Piece::Pad)]);
        }
        let glyph = self
            .agent
            .map(|agent| state_glyph(agent.state, theme, working_frame).to_owned());
        let unread = self.agent.is_some_and(|agent| agent.unread);
        let lead = 1 + glyph.as_ref().map_or(0, |glyph| display_width(glyph) + 1);
        let trail = if unread {
            1 + display_width(theme.glyphs.status_bullet)
        } else {
            0
        };
        let (tail, closes): (usize, &[bool]) = if self.is_tab() {
            if budget >= MINIMUM_CLOSE_TOKEN {
                (1, &[true, false])
            } else {
                (1, &[false])
            }
        } else {
            (3, &[false])
        };
        let text = self.text();
        let least = display_width(text)
            .min(MINIMUM_LABEL_CELLS + display_width(theme.glyphs.ellipsis))
            .max(1);
        for &close in closes {
            let fixed = lead + trail + tail + usize::from(close) * CLOSE_WIDTH;
            let Some(room) = budget.checked_sub(fixed).filter(|room| *room >= least) else {
                continue;
            };
            // Without a group color, a member's leading cell carries the group's mark in place of
            // its band, the same single cell as a pad.
            let mut pieces = vec![match self.band {
                Some(color) if !theme.tab_groups.colored(color) => {
                    (theme.glyphs.tree_guide.to_owned(), Piece::Rule)
                }
                _ => (" ".to_owned(), Piece::Pad),
            }];
            if let Some(glyph) = &glyph {
                pieces.push((glyph.clone(), Piece::Glyph));
                pieces.push((" ".to_owned(), Piece::Pad));
            }
            let (room, mark_cells) = self
                .mark()
                .map_or((room, 0), |mark| mark.split(display_width(text), room));
            pieces.push((
                truncate_display(text, room, theme.glyphs.ellipsis),
                Piece::Label,
            ));
            if let Some(mark) = self.mark()
                && let Some(cells) = mark_cells.checked_sub(2).filter(|cells| *cells > 0)
            {
                pieces.push((" @".to_owned(), Piece::MarkLead));
                pieces.push((
                    truncate_machine_name(mark.name(), cells, theme.glyphs.ellipsis),
                    Piece::MarkName,
                ));
            }
            if unread {
                // The gap stays in the token's band; only the bullet carries the unread hue.
                pieces.push((" ".to_owned(), Piece::Pad));
                pieces.push((theme.glyphs.status_bullet.to_owned(), Piece::Unread));
            }
            if self.is_tab() {
                pieces.push((" ".to_owned(), Piece::Pad));
                if close {
                    pieces.push((" ".repeat(CLOSE_WIDTH), Piece::Close));
                }
            } else {
                pieces.push((" ".to_owned(), Piece::Pad));
                pieces.push((" ".to_owned(), Piece::Arrow));
                pieces.push((" ".to_owned(), Piece::Pad));
            }
            return Some(pieces);
        }
        None
    }
}

/// The strip's tokens in painted order, which the Tab list shows as its rows.
pub(super) fn tokens(
    tabs: &[GroupTabDisplay<'_>],
    unnamed_group: &str,
    theme: &Theme,
) -> Vec<Token> {
    let mut tokens = Vec::<Token>::new();
    let mut current_header = None;
    for (index, item) in tabs.iter().enumerate() {
        if let Some(group) = item.group {
            if index == 0 || tabs[index - 1].group.map(|g| &g.group_id) != Some(&group.group_id) {
                let members: Vec<_> = tabs[index..]
                    .iter()
                    .take_while(|item| item.group.map(|g| &g.group_id) == Some(&group.group_id))
                    .collect();
                let active = members.iter().position(|item| item.tab.active);
                current_header = Some(tokens.len());
                // A collapsed group carries its hidden members' cue.
                let hidden: Vec<_> = if item.collapsed {
                    members.iter().filter_map(|item| item.agent).collect()
                } else {
                    Vec::new()
                };
                let mut states: Vec<_> = hidden.iter().map(|agent| agent.state).collect();
                states.sort_by_key(|state| urgency(*state));
                states.dedup();
                let full =
                    crate::terminal_text::sanitize_terminal_text(if group.label.is_empty() {
                        unnamed_group
                    } else {
                        &group.label
                    })
                    .into_owned();
                tokens.push(Token {
                    index: index + active.unwrap_or(0),
                    header: None,
                    band: None,
                    agent: summarize(hidden.into_iter()),
                    states,
                    kind: Kind::Header {
                        color: group.color,
                        collapsed: item.collapsed,
                        current: item.collapsed && active.is_some(),
                        checked: item.collapsed && members.iter().any(|item| item.selected),
                        name: truncate_display(&full, LABEL_LIMIT, theme.glyphs.ellipsis),
                        full,
                        members: members
                            .iter()
                            .map(|item| {
                                crate::terminal_text::sanitize_terminal_text(&item.tab.label)
                                    .into_owned()
                            })
                            .collect(),
                    },
                });
            }
            if item.collapsed {
                continue;
            }
        } else {
            current_header = None;
        }
        let full = crate::terminal_text::sanitize_terminal_text(&item.tab.label).into_owned();
        tokens.push(Token {
            index,
            header: current_header,
            // Only members of an expanded group reach this point; a collapsed group skips them.
            band: item.group.map(|group| group.color),
            agent: item.agent,
            states: item.agent.map(|agent| agent.state).into_iter().collect(),
            kind: Kind::Tab {
                active: item.tab.active,
                checked: item.selected,
                label: truncate_display(&full, LABEL_LIMIT, theme.glyphs.ellipsis),
                full,
                mark: item.tab.mark.clone(),
            },
        });
        // Pinned Tabs lead the strip; one rule separates them from the rest.
        if item.pinned && tabs.get(index + 1).is_some_and(|next| !next.pinned) {
            tokens.push(Token {
                index,
                header: None,
                band: None,
                agent: None,
                states: Vec::new(),
                kind: Kind::Divider,
            });
        }
    }
    tokens
}

/// The most urgent member state, and whether any member is unread.
fn summarize(agents: impl Iterator<Item = TabAgent>) -> Option<TabAgent> {
    let agents: Vec<_> = agents.collect();
    Some(TabAgent {
        state: crate::machine_picker::most_urgent(agents.iter().map(|agent| agent.state))?,
        unread: agents.iter().any(|agent| agent.unread),
    })
}

/// Paints the strip into `area` and returns the column after which the create control belongs.
/// `start` draws the window the person paged to with an edge marker; it applies only while the
/// Tabs overflow a strip wide enough for its markers.
#[expect(
    clippy::too_many_arguments,
    reason = "one strip paint takes its view inputs and interaction ports together"
)]
pub(in crate::tui_render) fn render<C, P, R>(
    frame: &mut Frame<'_>,
    area: Rect,
    tabs: &[GroupTabDisplay<'_>],
    theme: &Theme,
    unnamed_group: &str,
    working_frame: usize,
    start: Option<StripStart>,
    mut interactions: GroupInteractions<'_, C, P, R>,
) -> u16
where
    P: FnMut(&C, usize, StripPart, Rect) -> ProjectedPointer,
    R: FnMut(&mut C, usize, StripPart, Rect, PartCue<'_>),
{
    if area.is_empty() {
        return 0;
    }
    let tokens = tokens(tabs, unnamed_group, theme);
    let width = usize::from(area.width);
    let marker_width = display_width(theme.glyphs.ellipsis);
    // Keep a complete active tab target on tiny strips. Wider strips reserve
    // edge markers before selecting the visible token window.
    let overflow_track = if width >= 2 * (marker_width + 1) + 4 {
        marker_width + 1
    } else {
        0
    };
    let widths: Vec<_> = tokens
        .iter()
        .map(|token| token.natural_width(theme))
        .collect();
    let total_width = widths
        .iter()
        .sum::<usize>()
        .saturating_add(tokens.len().saturating_sub(1));
    let window_width = if total_width <= width {
        width
    } else {
        width.saturating_sub(2 * overflow_track)
    };
    let active = tokens.iter().position(Token::active).unwrap_or(0);
    // A paged window starts where the person paged it, wherever the current Tab is.
    let scrolled = start
        .filter(|_| total_width > width && overflow_track > 0)
        .and_then(|start| start_token(&tokens, tabs, start));
    let mut first = scrolled.unwrap_or(active);
    let mut prefix = None;
    if scrolled.is_none() {
        let mut occupied = widths.get(active).copied().unwrap_or(0);
        while first > 0 {
            let previous = widths[first - 1] + 1;
            if occupied.saturating_add(previous) > window_width {
                break;
            }
            occupied += previous;
            first -= 1;
        }
        let missing_header = tokens
            .get(first)
            .and_then(|token| token.header)
            .filter(|header| *header < first);
        // Keep the active member and its group identity together when the window starts inside
        // a group.
        if missing_header.is_some() && window_width >= 8 {
            first = active;
            prefix = tokens.get(active).and_then(|token| token.header);
        }
    }
    let leading = first > 0 && overflow_track > 0;
    let mut used = if leading { overflow_track } else { 0 };
    let indices: Vec<_> = prefix.into_iter().chain(first..tokens.len()).collect();
    let needed = indices
        .iter()
        .map(|index| {
            if Some(*index) == prefix {
                widths[*index].min(window_width / 3)
            } else {
                widths[*index]
            }
        })
        .sum::<usize>()
        .saturating_add(indices.len().saturating_sub(1));
    let trailing = overflow_track > 0
        && needed > width.saturating_sub(used)
        && (scrolled.is_some() || active + 1 < tokens.len());
    let content_end = width.saturating_sub(usize::from(trailing) * overflow_track);
    let mut painted_end = 0;
    let mut painted = 0;
    // The first token this window leaves out or shortens: the next page starts there.
    let mut next_page = None;
    // The last painted token and its place in `indices`, which a group's band continues from.
    let mut previous: Option<(usize, usize)> = None;
    for (position, token_index) in indices.iter().copied().enumerate() {
        let token = &tokens[token_index];
        if painted > 0 && used < content_end {
            // The gap between two tokens of one expanded group carries its band.
            if let Some(color) =
                band_between(&tokens, previous.map(|(index, _)| index), Some(token_index))
            {
                paint_band(frame, area, used, 1, color, theme);
            }
            used += 1;
        }
        let budget = if Some(token_index) == prefix {
            (window_width / 3)
                .max(1)
                .min(content_end.saturating_sub(used))
        } else {
            content_end.saturating_sub(used)
        };
        let Some(pieces) = token.pieces(theme, working_frame, budget) else {
            // A shortened group identity yields to its member rather than hiding it.
            if Some(token_index) == prefix {
                continue;
            }
            next_page.get_or_insert(token_index);
            break;
        };
        // A shortened label opens the next page unless it already opens this one.
        if painted > 0 && Some(token_index) != prefix && !token.whole(&pieces) {
            next_page.get_or_insert(token_index);
        }
        let cells: usize = pieces.iter().map(|(text, _)| display_width(text)).sum();
        let rect = Rect::new(
            area.x
                .saturating_add(u16::try_from(used).unwrap_or(u16::MAX)),
            area.y,
            u16::try_from(cells).unwrap_or(u16::MAX),
            1,
        );
        paint_token(
            frame,
            rect,
            token,
            &pieces,
            theme,
            working_frame,
            &mut interactions,
        );
        if !matches!(token.kind, Kind::Divider) {
            painted_end = used + cells;
        }
        painted += 1;
        used += cells;
        previous = Some((token_index, position));
        if used >= content_end {
            if let Some(next) = indices.get(position + 1) {
                next_page.get_or_insert(*next);
            }
            break;
        }
    }
    if leading {
        let target = previous_page(&tokens, &widths, first, window_width);
        paint_page_marker(
            frame,
            area,
            0,
            &tokens[target],
            false,
            theme,
            &mut interactions,
        );
    }
    if trailing
        && let Some((last, position)) = previous
        && let Some(color) = band_between(&tokens, Some(last), indices.get(position + 1).copied())
    {
        // A group the window cuts keeps its band up to the trailing marker.
        paint_band(
            frame,
            area,
            used,
            content_end.saturating_sub(used),
            color,
            theme,
        );
    }
    if trailing {
        // A rule never opens a window.
        let target = next_page
            .map(|index| index + usize::from(matches!(tokens[index].kind, Kind::Divider)))
            .and_then(|index| tokens.get(index));
        match target {
            Some(target) => paint_page_marker(
                frame,
                area,
                content_end + 1,
                target,
                true,
                theme,
                &mut interactions,
            ),
            None => paint_text(
                frame,
                area,
                content_end + 1,
                theme.glyphs.ellipsis,
                theme.content_on_surface(
                    Role::SurfaceStrip,
                    None,
                    Some(Role::TextSecondary),
                    theme.style(Role::TextSecondary),
                ),
            ),
        }
        // Hidden Tabs follow the marker; creation moves to the strip's end.
        return area.width.saturating_add(1);
    }
    u16::try_from(painted_end + usize::from(painted_end > 0)).unwrap_or(u16::MAX)
}

/// The expanded group whose band joins `previous` to `next`: `next` is one of its members and
/// `previous` its header or another of its members.
fn band_between(
    tokens: &[Token],
    previous: Option<usize>,
    next: Option<usize>,
) -> Option<TabGroupColor> {
    let next = tokens.get(next?)?;
    let header = next.header?;
    let previous = previous?;
    (previous == header || tokens.get(previous)?.header == Some(header))
        .then_some(next.band)
        .flatten()
}

/// Paints `width` cells of a group's band from `offset`, keeping what they show.
fn paint_band(
    frame: &mut Frame<'_>,
    area: Rect,
    offset: usize,
    width: usize,
    color: TabGroupColor,
    theme: &Theme,
) {
    let (Ok(offset), Ok(width)) = (u16::try_from(offset), u16::try_from(width)) else {
        return;
    };
    let rect = Rect::new(area.x.saturating_add(offset), area.y, width, 1)
        .intersection(area)
        .intersection(frame.area());
    if !rect.is_empty() {
        frame.buffer_mut().set_style(
            rect,
            theme.tab_group_band_style(color, None, None, Style::new()),
        );
    }
}

/// The token a paged start names while it is in the strip: the Tab, or its group's header when
/// the header was paged to or the group is collapsed.
fn start_token(tokens: &[Token], tabs: &[GroupTabDisplay<'_>], start: StripStart) -> Option<usize> {
    let group = tabs.get(start.index)?.group.map(|group| &group.group_id);
    let header = || {
        let group = group?;
        tokens.iter().position(|token| {
            matches!(token.kind, Kind::Header { .. })
                && tabs
                    .get(token.index)
                    .and_then(|tab| tab.group)
                    .is_some_and(|candidate| candidate.group_id == *group)
        })
    };
    if start.header
        && let Some(header) = header()
    {
        return Some(header);
    }
    tokens
        .iter()
        .position(|token| token.is_tab() && token.index == start.index)
        .or_else(header)
}

/// The first token of the window that ends just before `first`: one page back.
fn previous_page(tokens: &[Token], widths: &[usize], first: usize, window: usize) -> usize {
    let mut start = first.saturating_sub(1);
    let mut occupied = widths.get(start).copied().unwrap_or(0);
    while start > 0 {
        let previous = widths[start - 1] + 1;
        if occupied.saturating_add(previous) > window {
            break;
        }
        occupied += previous;
        start -= 1;
    }
    // A rule never opens a window.
    if matches!(
        tokens.get(start).map(|token| &token.kind),
        Some(Kind::Divider)
    ) {
        if start + 1 < first {
            start += 1;
        } else {
            start = start.saturating_sub(1);
        }
    }
    start
}

/// Paints an edge marker as a glyph action that pages the strip to start at `target`, toward
/// `later` Tabs or earlier ones.
fn paint_page_marker<C, P, R>(
    frame: &mut Frame<'_>,
    area: Rect,
    offset: usize,
    target: &Token,
    later: bool,
    theme: &Theme,
    interactions: &mut GroupInteractions<'_, C, P, R>,
) where
    P: FnMut(&C, usize, StripPart, Rect) -> ProjectedPointer,
    R: FnMut(&mut C, usize, StripPart, Rect, PartCue<'_>),
{
    let marker = theme.glyphs.ellipsis;
    let (Ok(offset), Ok(width)) = (u16::try_from(offset), u16::try_from(display_width(marker)))
    else {
        return;
    };
    let rect = Rect::new(area.x.saturating_add(offset), area.y, width, 1);
    if area.intersection(rect) != rect || frame.area().intersection(rect) != rect {
        return;
    }
    let part = StripPart::Page {
        header: matches!(target.kind, Kind::Header { .. }),
    };
    let pointer = interactions.project(target.index, part, rect);
    let style = icon_action_style(
        theme,
        ControlSurface::Strip,
        Availability::Enabled,
        super::pointer_presentation(pointer),
    );
    frame
        .buffer_mut()
        .set_stringn(rect.x, rect.y, marker, usize::from(width), style);
    interactions.record(
        target.index,
        part,
        rect,
        PartCue {
            later,
            ..PartCue::default()
        },
    );
}

fn paint_text(frame: &mut Frame<'_>, area: Rect, offset: usize, text: &str, style: Style) {
    let Ok(offset) = u16::try_from(offset) else {
        return;
    };
    if offset < area.width {
        frame.buffer_mut().set_stringn(
            area.x + offset,
            area.y,
            text,
            usize::from(area.width - offset),
            style,
        );
    }
}

fn paint_token<C, P, R>(
    frame: &mut Frame<'_>,
    rect: Rect,
    token: &Token,
    pieces: &[(String, Piece)],
    theme: &Theme,
    working_frame: usize,
    interactions: &mut GroupInteractions<'_, C, P, R>,
) where
    P: FnMut(&C, usize, StripPart, Rect) -> ProjectedPointer,
    R: FnMut(&mut C, usize, StripPart, Rect, PartCue<'_>),
{
    let on_screen = |rect: Rect| frame.area().intersection(rect) == rect;
    let close = pieces
        .iter()
        .any(|(_, piece)| *piece == Piece::Close)
        .then(|| {
            let width = u16::try_from(CLOSE_WIDTH).unwrap_or(u16::MAX);
            Rect::new(rect.right().saturating_sub(width), rect.y, width, 1)
        });
    let body = close.map_or(rect, |close| {
        Rect::new(rect.x, rect.y, close.x.saturating_sub(rect.x), 1)
    });
    let part = if token.is_tab() {
        StripPart::Tab
    } else {
        StripPart::Header
    };
    let visible = on_screen(rect) && !matches!(token.kind, Kind::Divider);
    let project = |interactions: &mut GroupInteractions<'_, C, P, R>, part, rect| {
        if visible {
            interactions.project(token.index, part, rect)
        } else {
            ProjectedPointer::Rest
        }
    };
    let mark = token
        .is_tab()
        .then(|| mark_cells(rect, pieces))
        .flatten()
        .map(|cells| cells.intersection(body))
        .filter(|cells| !cells.is_empty());
    let body_pointer = project(interactions, part, body);
    let track_pointer = close.map_or(ProjectedPointer::Rest, |close| {
        project(interactions, StripPart::Tab, close)
    });
    let close_pointer = close.map_or(ProjectedPointer::Rest, |close| {
        project(interactions, StripPart::Close, close)
    });
    let mark_pointer = mark.map_or(ProjectedPointer::Rest, |mark| {
        project(interactions, StripPart::Mark, mark)
    });
    // A pointer on the close control or the mark still hovers its Tab.
    let pointer = match (body_pointer, track_pointer) {
        (ProjectedPointer::Pressed, _) | (_, ProjectedPointer::Pressed) => {
            ProjectedPointer::Pressed
        }
        _ if [body_pointer, track_pointer, close_pointer, mark_pointer]
            .iter()
            .all(|pointer| *pointer == ProjectedPointer::Rest) =>
        {
            ProjectedPointer::Rest
        }
        _ => ProjectedPointer::Hovered,
    };
    let revealed = token.active() || pointer != ProjectedPointer::Rest;
    let style = |piece: Piece| {
        piece_style(
            token,
            piece,
            pointer,
            close_pointer,
            revealed,
            theme,
            working_frame,
        )
    };
    let mut x = rect.x;
    let (mut glyph, mut dot) = (None, None);
    for (text, piece) in pieces {
        let text = match piece {
            Piece::Close if revealed => "[x]",
            Piece::Arrow => match &token.kind {
                Kind::Header {
                    collapsed: true, ..
                } => theme.glyphs.disclosure_closed,
                Kind::Header { .. } => theme.glyphs.disclosure_open,
                _ => text,
            },
            _ => text,
        };
        let (next, _) = frame.buffer_mut().set_stringn(
            x,
            rect.y,
            text,
            usize::from(rect.right().saturating_sub(x)),
            style(*piece),
        );
        let painted = Rect::new(x, rect.y, next.saturating_sub(x), 1);
        match piece {
            Piece::Glyph => glyph = Some(painted),
            Piece::Unread => dot = Some(painted),
            _ => {}
        }
        x = next;
    }
    if !visible {
        return;
    }
    // A cut machine name, like a cut title, names the Tab whole with its mark.
    let mark_cut = token.mark().is_some_and(|mark| {
        !pieces
            .iter()
            .any(|(text, piece)| *piece == Piece::MarkName && text == mark.name())
    });
    let cut = mark_cut
        || pieces
            .iter()
            .any(|(text, piece)| *piece == Piece::Label && text != token.full_text());
    let marked = token
        .mark()
        .map(|mark| format!("{}{}", token.full_text(), mark.text()));
    let cue = PartCue {
        states: &token.states,
        unread: token.agent.is_some_and(|agent| agent.unread),
        glyph: glyph
            .filter(|glyph| !token.states.is_empty() && body.intersection(*glyph) == *glyph),
        dot: dot.filter(|dot| body.intersection(*dot) == *dot),
        name: cut.then(|| marked.as_deref().unwrap_or(token.full_text())),
        later: false,
        group: matches!(token.kind, Kind::Header { .. }).then(|| token.full_text()),
        members: match &token.kind {
            Kind::Header { members, .. } => members,
            _ => &[],
        },
    };
    // The mark records first, so it wins within its own cells.
    if let Some(mark) = mark {
        let cue = PartCue {
            glyph: None,
            dot: None,
            ..cue
        };
        interactions.record(token.index, StripPart::Mark, mark, cue);
    }
    interactions.record(token.index, part, body, cue);
    if let Some(close) = close {
        let close_part = if revealed {
            StripPart::Close
        } else {
            StripPart::Tab
        };
        let cue = PartCue {
            glyph: None,
            dot: None,
            ..cue
        };
        interactions.record(token.index, close_part, close, cue);
    }
}

/// Where a Tab painted from `rect` as `pieces` shows its mark's `@` and name, past the blank cell
/// before them.
fn mark_cells(rect: Rect, pieces: &[(String, Piece)]) -> Option<Rect> {
    let mut x = rect.x;
    let mut cells: Option<Rect> = None;
    for (text, piece) in pieces {
        let width = u16::try_from(display_width(text)).unwrap_or(u16::MAX);
        match piece {
            Piece::MarkLead => {
                cells = Some(Rect::new(
                    x.saturating_add(1),
                    rect.y,
                    width.saturating_sub(1),
                    1,
                ));
            }
            Piece::MarkName => {
                cells = cells
                    .map(|lead| Rect::new(lead.x, lead.y, lead.width.saturating_add(width), 1));
            }
            _ => {}
        }
        x = x.saturating_add(width);
    }
    cells
}

fn piece_style(
    token: &Token,
    piece: Piece,
    pointer: ProjectedPointer,
    close_pointer: ProjectedPointer,
    revealed: bool,
    theme: &Theme,
    working_frame: usize,
) -> Style {
    let pointer_surface = match pointer {
        ProjectedPointer::Rest => None,
        ProjectedPointer::Hovered => Some(Role::SurfaceHover),
        ProjectedPointer::Pressed => Some(Role::SurfacePressed),
    };
    match &token.kind {
        Kind::Divider => theme.content_on_surface(
            Role::SurfaceStrip,
            None,
            None,
            theme.style(Role::FrameDivider),
        ),
        Kind::Tab {
            active, checked, ..
        } => {
            let surface = pointer_surface
                .or_else(|| checked.then_some(Role::SurfaceSelection))
                .or_else(|| active.then_some(Role::SurfaceCurrent));
            // Where the group color shows without a tint, a resting member's label takes the
            // accent instead of the band.
            let accent_label = token
                .band
                .filter(|color| {
                    surface.is_none()
                        && theme.tab_groups.colored(*color)
                        && theme.tab_groups.tint(*color).is_none()
                })
                .map(|color| Style::new().fg(theme.tab_groups.accent(color)));
            let (role, content) = match piece {
                Piece::Label if accent_label.is_some() => (None, accent_label.unwrap_or_default()),
                Piece::Label => {
                    // Hover raises an inactive label to primary text; bold stays with current and press.
                    let role = if *active || pointer != ProjectedPointer::Rest {
                        Role::TextPrimary
                    } else {
                        Role::TextSecondary
                    };
                    let emphasis = *active || pointer == ProjectedPointer::Pressed;
                    let style = theme.style(role);
                    (
                        Some(role),
                        if emphasis {
                            style.add_modifier(Modifier::BOLD)
                        } else {
                            style
                        },
                    )
                }
                // The mark keeps the label's hue at regular weight; the name takes its machine's
                // color over the Tab's surface.
                Piece::MarkLead | Piece::MarkName => {
                    let role = if *active || pointer != ProjectedPointer::Rest {
                        Role::TextPrimary
                    } else {
                        Role::TextSecondary
                    };
                    let plain = accent_label.unwrap_or_else(|| theme.style(role));
                    match token.mark().and_then(Mark::color) {
                        Some(color) if piece == Piece::MarkName => (
                            None,
                            theme.machine_name_style(
                                color,
                                checked.then_some(Role::SurfaceSelection),
                                plain,
                            ),
                        ),
                        _ => (accent_label.is_none().then_some(role), plain),
                    }
                }
                Piece::Glyph => token.agent.map_or((None, Style::new()), |agent| {
                    (
                        Some(Theme::agent_role(agent.state)),
                        theme.agent_style(agent.state, working_frame),
                    )
                }),
                Piece::Unread => (Some(Role::StatusUnread), theme.style(Role::StatusUnread)),
                Piece::Close if revealed => {
                    return match close_pointer {
                        ProjectedPointer::Rest => theme.content_on_surface(
                            Role::SurfaceStrip,
                            surface,
                            Some(Role::TextSecondary),
                            theme.style(Role::TextSecondary),
                        ),
                        ProjectedPointer::Hovered | ProjectedPointer::Pressed => theme
                            .content_on_surface(
                                Role::SurfaceStrip,
                                Some(if close_pointer == ProjectedPointer::Pressed {
                                    Role::SurfacePressed
                                } else {
                                    Role::SurfaceHover
                                }),
                                Some(Role::AccentDestructive),
                                theme.style(Role::AccentDestructive),
                            ),
                    };
                }
                Piece::Rule => (None, Style::new()),
                Piece::Pad | Piece::Arrow | Piece::Close => (None, Style::new()),
            };
            match token.band {
                Some(color) => theme.tab_group_band_style(color, surface, role, content),
                None => theme.content_on_surface(Role::SurfaceStrip, surface, role, content),
            }
        }
        Kind::Header {
            color,
            current,
            checked,
            ..
        } => {
            let surface = pointer_surface
                .or_else(|| checked.then_some(Role::SurfaceSelection))
                .or_else(|| current.then_some(Role::SurfaceCurrent));
            let state = |piece: Piece| match piece {
                Piece::Glyph => token.agent.map(|agent| {
                    (
                        Some(Theme::agent_role(agent.state)),
                        theme.agent_style(agent.state, working_frame),
                    )
                }),
                Piece::Unread => Some((Some(Role::StatusUnread), theme.style(Role::StatusUnread))),
                _ => None,
            };
            // At rest the header is a solid block of the accent with black or white text; a
            // pointer, marked or current surface replaces the block and paints the name in the
            // accent.
            let Some(surface) = surface else {
                let text = theme.tab_group_chip_text(*color);
                let (role, content) = match piece {
                    Piece::Label => (None, text.add_modifier(Modifier::BOLD)),
                    Piece::Arrow => (None, text),
                    _ => state(piece).unwrap_or((None, Style::new())),
                };
                return theme.tab_group_chip_style(*color, role, content);
            };
            let accent = Style::new().fg(theme.tab_group_accent(*color, Some(surface)));
            let (role, content) = match piece {
                Piece::Label => (None, accent.add_modifier(Modifier::BOLD)),
                Piece::Arrow if pointer_surface.is_some() => (None, theme.style(Role::TextPrimary)),
                Piece::Arrow => (None, accent),
                _ => state(piece).unwrap_or((None, Style::new())),
            };
            theme.content_on_surface(Role::SurfaceStrip, Some(surface), role, content)
        }
    }
}

pub(in crate::tui_render) struct GroupInteractions<'a, C, P, R> {
    context: &'a mut C,
    project_pointer: &'a mut P,
    record_token: &'a mut R,
}

impl<'a, C, P, R> GroupInteractions<'a, C, P, R>
where
    P: for<'context> FnMut(&'context C, usize, StripPart, Rect) -> ProjectedPointer,
    R: for<'context> FnMut(&'context mut C, usize, StripPart, Rect, PartCue<'_>),
{
    pub(in crate::tui_render) const fn new(
        context: &'a mut C,
        project_pointer: &'a mut P,
        record_token: &'a mut R,
    ) -> Self {
        Self {
            context,
            project_pointer,
            record_token,
        }
    }
}

impl<C, P, R> GroupInteractions<'_, C, P, R>
where
    P: FnMut(&C, usize, StripPart, Rect) -> ProjectedPointer,
    R: FnMut(&mut C, usize, StripPart, Rect, PartCue<'_>),
{
    fn project(&mut self, index: usize, part: StripPart, rect: Rect) -> ProjectedPointer {
        (self.project_pointer)(&*self.context, index, part, rect)
    }

    fn record(&mut self, index: usize, part: StripPart, rect: Rect, cue: PartCue<'_>) {
        (self.record_token)(self.context, index, part, rect, cue);
    }
}

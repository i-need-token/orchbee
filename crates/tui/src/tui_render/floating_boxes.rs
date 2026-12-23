//! The Areas of Tabs of the current Workspace that this window shows at Full but does not focus:
//! the boxes of floating windows over the layout, and the layout beneath the box it focuses. Each
//! draws its shown Tab live, from the viewers the companion lane holds for its panes; a pane without
//! one shows its terminal as a read-only view reads it, else the name of what it shows. A box's
//! strip ends with its window's controls, and its title row and corner move and size it, as the
//! focused box's do. A press on a pane focuses that Area and that pane; a press on a Tab, the
//! revealed `[x]` of the Tab it shows, a group's header, a divider, a control or a part of the
//! Ports & Processes page acts at once and focuses the Area too, except a box's `[_]`; and a press
//! elsewhere on it focuses the Area. The focused box's own chrome, its strip row and the frame a
//! bare pane lacks, is painted here too; its Tabs and Panels draw live.

use ratatui::{
    Frame,
    layout::Rect,
    text::{Line, Text},
    widgets::{Block, Borders, Clear, Paragraph},
};

use super::tabs::groups::{self, GroupInteractions, GroupTabDisplay, PartCue, StripPart};
use crate::localization::Locale;
use crate::read_only_view::ReadOnlyTarget;
use crate::terminal_live_view::LiveView;
use crate::terminal_text::{sanitize_terminal_text, truncate_display, wrap_text};
use crate::tui_hit_map::{
    AreaRow, AreaRowSlot, AreaShownTab, FloatingAreaControl, HitLayer, HitMapBuilder,
    InteractionSpec, InteractionTarget, PanelDrop, PrimaryContract, ProjectedPointer,
};
use crate::tui_layout::{
    BoxGrip, CompanionLayout, CompanionPlace, DrawnDivider, DrawnFloatingBox, LeafArea, PaneFrame,
};
use crate::tui_theme::{Role, Theme};
use orchbee_terminal_protocol::TerminalTextFrame;
use orchbee_workbench_protocol::{
    WorkbenchPanelId, WorkbenchTabId, WorkbenchTabInsertIndex, WorkbenchTerminalContextId,
};

/// An Area of Tabs this window draws without the focus, laid out where it stands.
pub(super) struct Companion<'a> {
    pub(super) terminal_context_id: &'a WorkbenchTerminalContextId,
    pub(super) place: CompanionPlace,
    /// The floating window it is, while it stands in a box.
    pub(super) window: Option<CompanionWindow>,
    /// The dividers between the Panels of the Tab it shows, which a press drags once it focuses
    /// the Area.
    pub(super) dividers: Vec<DrawnDivider>,
    pub(super) layout: CompanionLayout<'a>,
    /// Its Tabs, as its strip names them.
    pub(super) tabs: Vec<GroupTabDisplay<'a>>,
    /// The Tab each of `tabs` stands for.
    pub(super) tab_ids: Vec<&'a WorkbenchTabId>,
    /// What each leaf of the Tab it shows draws, in the layout's leaf order.
    pub(super) leaves: Vec<CompanionLeaf<'a>>,
}

/// The box of a floating window this window draws without the focus, as its grips take it, and the
/// contents of all its Tabs and Panels, which its close names.
pub(super) struct CompanionWindow {
    pub(super) drawn: DrawnFloatingBox,
    pub(super) contents: usize,
}

/// One leaf of an Area of Tabs this window draws without the focus.
pub(super) struct CompanionLeaf<'a> {
    pub(super) area: LeafArea,
    pub(super) tab: WorkbenchTabId,
    pub(super) panel: WorkbenchPanelId,
    pub(super) shows: LeafShows<'a>,
}

/// What a leaf of an Area of Tabs this window does not focus draws.
pub(super) enum LeafShows<'a> {
    /// The frame its live viewer drew last.
    Live(&'a TerminalTextFrame),
    /// Its terminal as a read-only view reads it, where the Area holds no viewer for it: the
    /// view's last frame, or the name of what it shows until the view read one.
    View(ReadOnlyTarget, Result<&'a TerminalTextFrame, String>),
    /// The name of what it shows, while nothing draws it.
    Name(String),
    /// The name of what it shows, and that it is not shown live because the Server had no room
    /// for its viewer.
    NotLive(String),
    /// The page of ports and processes, which draws and acts as in the focused Area.
    Processes(super::processes_page::Shows<'a>),
}

/// Paints `companion` over what lies beneath it. A box hides the presses on what it covers. The
/// terminals of the panes a read-only view draws return, in their order, for those views to
/// follow.
pub(super) fn paint_companion(
    frame: &mut Frame<'_>,
    companion: &Companion<'_>,
    (unnamed_group, working_frame): (&str, usize),
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
    pages: &mut super::processes_page::Painted,
) -> Vec<ReadOnlyTarget> {
    let rects = companion.place.rects();
    if let CompanionPlace::Box(area) = companion.place {
        hits.occlude(area);
        pages.cover(area);
    }
    for rect in &rects {
        super::clear_crossing_wide_cells(frame, *rect);
        frame.render_widget(Clear, *rect);
        frame
            .buffer_mut()
            .set_style(*rect, theme.style(Role::SurfaceCanvas));
    }
    // A box's corner sizes it ahead of anything the box paints there.
    if let Some(window) = &companion.window {
        hits.record_floating_box_grip(window.drawn.clone(), BoxGrip::Corner);
    }
    let layout = &companion.layout;
    frame
        .buffer_mut()
        .set_style(layout.strip, theme.style(Role::SurfaceStrip));
    // A box's strip ends with its window's controls.
    let strip = companion.window.as_ref().map_or(layout.strip, |window| {
        super::floating_areas::strip_controls(
            frame,
            layout.strip,
            Some(super::floating_areas::StripFloat {
                terminal_context_id: companion.terminal_context_id,
                contents: window.contents,
                expand: Some(true),
                labelled: false,
            }),
            locale,
            theme,
            hits,
        )
    });
    let mut painted = Vec::new();
    groups::render(
        frame,
        strip,
        &companion.tabs,
        theme,
        unnamed_group,
        working_frame,
        None,
        GroupInteractions::new(
            hits,
            &mut |_: &HitMapBuilder, _: usize, _: StripPart, _: Rect| ProjectedPointer::Rest,
            &mut |hits: &mut HitMapBuilder,
                  index: usize,
                  part: StripPart,
                  cells: Rect,
                  _: PartCue<'_>| {
                if matches!(part, StripPart::Tab | StripPart::Header | StripPart::Close) {
                    painted.push((index, cells));
                }
                let area = companion.terminal_context_id.clone();
                let control =
                    match part {
                        StripPart::Tab => {
                            companion
                                .tab_ids
                                .get(index)
                                .map(|tab| FloatingAreaControl::SelectTab {
                                    area,
                                    tab: (*tab).clone(),
                                })
                        }
                        StripPart::Close => {
                            companion
                                .tab_ids
                                .get(index)
                                .map(|tab| FloatingAreaControl::CloseTab {
                                    area,
                                    tab: (*tab).clone(),
                                })
                        }
                        StripPart::Header => companion
                            .tabs
                            .get(index)
                            .and_then(|tab| tab.group)
                            .map(|group| FloatingAreaControl::ToggleGroup {
                                area,
                                group: group.group_id.clone(),
                            }),
                        StripPart::Page { .. } => None,
                    };
                if let Some(control) = control {
                    hits.record_interaction(
                        HitLayer::Foreground,
                        cells,
                        cells,
                        InteractionTarget::FloatingArea(control),
                        InteractionSpec::enabled(PrimaryContract::ActivateOnRelease),
                    );
                }
            },
        ),
    );
    // The box's strip cells that hold no Tab or control move it; a docked Area's take its row's
    // presses.
    if let Some(window) = &companion.window {
        hits.record_floating_box_grip(window.drawn.clone(), BoxGrip::Title);
    } else {
        hits.record_interaction(
            HitLayer::Foreground,
            layout.strip,
            layout.strip,
            InteractionTarget::FloatingArea(FloatingAreaControl::Row(
                companion.terminal_context_id.clone(),
            )),
            InteractionSpec::enabled(PrimaryContract::ActivateOnRelease),
        );
    }
    hits.record_area_row(
        companion.terminal_context_id,
        area_row(&companion.tabs, &painted),
    );
    if let Some(shown) = shown_tab(companion) {
        hits.record_area_tab(companion.terminal_context_id, shown);
    }
    match (layout.frame, layout.body) {
        (PaneFrame::Bare, Some(body)) => {
            frame.render_widget(frame_block(theme, Role::FrameUnfocused), body);
        }
        (PaneFrame::Bare, None) => {}
        (PaneFrame::Split | PaneFrame::Zoomed, _) => {
            frame.render_widget(frame_block(theme, Role::FrameUnfocused), layout.panel);
            super::render_dividers(
                frame,
                &layout.projection.dividers,
                layout.panel,
                theme,
                &companion.dividers,
                hits,
            );
            for divider in &companion.dividers {
                hits.record_divider(divider.clone());
            }
        }
    }
    let mut views = Vec::new();
    for leaf in &companion.leaves {
        let content = leaf.area.content;
        match &leaf.shows {
            LeafShows::Live(terminal) => paint_view(frame, content, terminal, locale, theme),
            LeafShows::View(target, terminal) => {
                match terminal {
                    Ok(terminal) => paint_view(frame, content, terminal, locale, theme),
                    Err(name) => paint_name(frame, content, name, theme),
                }
                views.push(target.clone());
            }
            LeafShows::Name(name) => paint_name(frame, content, name, theme),
            LeafShows::NotLive(name) => {
                paint_name(frame, content, name, theme);
                paint_reason(frame, content, locale.not_shown_live(), theme);
            }
            LeafShows::Processes(shows) => {
                super::processes_page::render(frame, leaf.area.leaf, shows, theme, hits, pages);
            }
        }
        hits.record_interaction(
            HitLayer::Foreground,
            leaf.area.leaf,
            leaf.area.leaf,
            InteractionTarget::FloatingArea(FloatingAreaControl::FocusPanel {
                area: companion.terminal_context_id.clone(),
                tab: leaf.tab.clone(),
                panel: leaf.panel.clone(),
            }),
            InteractionSpec::enabled(PrimaryContract::ActivateOnRelease),
        );
    }
    let target = InteractionTarget::FloatingArea(FloatingAreaControl::Restore(
        companion.terminal_context_id.clone(),
    ));
    for rect in rects {
        hits.record_interaction(
            HitLayer::Foreground,
            rect,
            rect,
            target.clone(),
            InteractionSpec::enabled(PrimaryContract::ActivateOnRelease),
        );
    }
    views
}

/// The Tab `companion` shows with its Panels as painted, which take a dragged Panel as the focused
/// Area's do: a framed Panel by the line above it too, and its frame outlined.
fn shown_tab(companion: &Companion<'_>) -> Option<AreaShownTab> {
    let shown = companion.tabs.iter().position(|tab| tab.tab.active)?;
    let pinned = companion.tabs.iter().take_while(|tab| tab.pinned).count();
    let bare = companion.layout.frame == PaneFrame::Bare;
    let panels = companion
        .leaves
        .iter()
        .map(|leaf| {
            let area = leaf.area.leaf;
            PanelDrop {
                panel: leaf.panel.clone(),
                header: (!bare && area.y > 0).then(|| Rect::new(area.x, area.y - 1, area.width, 1)),
                body: area,
                frame: if bare {
                    area
                } else {
                    Rect::new(
                        area.x.saturating_sub(1),
                        area.y.saturating_sub(1),
                        area.width.saturating_add(2),
                        area.height.saturating_add(2),
                    )
                },
            }
        })
        .collect();
    Some(AreaShownTab {
        tab: (*companion.tab_ids.get(shown)?).clone(),
        panels,
        after_shown: WorkbenchTabInsertIndex::new((shown + 1).max(pinned)).ok(),
    })
}

/// The Tab row of an Area holding `tabs` as its strip painted them, each painted part with the
/// Tab it stands for: a Tab Group's name and Tabs stand as one stretch.
fn area_row(tabs: &[GroupTabDisplay<'_>], painted: &[(usize, Rect)]) -> AreaRow {
    let mut slots: Vec<AreaRowSlot> = Vec::new();
    for (index, cells) in painted {
        let Some(tab) = tabs.get(*index) else {
            continue;
        };
        let (before, after) = match tab.group {
            Some(group) => {
                let member = |tab: &GroupTabDisplay<'_>| {
                    tab.group
                        .is_some_and(|other| other.group_id == group.group_id)
                };
                let Some(first) = tabs.iter().position(member) else {
                    continue;
                };
                (
                    first,
                    first + tabs[first..].iter().take_while(|tab| member(tab)).count(),
                )
            }
            None => (*index, *index + 1),
        };
        let (first, last) = (cells.x, cells.right().saturating_sub(1));
        match slots.iter_mut().find(|slot| slot.before == before) {
            Some(slot) => {
                slot.first = slot.first.min(first);
                slot.last = slot.last.max(last);
            }
            None => slots.push(AreaRowSlot {
                first,
                last,
                before,
                after,
            }),
        }
    }
    slots.sort_by_key(|slot| slot.first);
    // The shown Tab ends its stretch, unless a group holds it: then the group's last member does.
    let shown_end = tabs.iter().position(|tab| tab.tab.active).map(|shown| {
        tabs[shown].group.map_or(shown + 1, |group| {
            shown
                + tabs[shown..]
                    .iter()
                    .take_while(|tab| {
                        tab.group
                            .is_some_and(|other| other.group_id == group.group_id)
                    })
                    .count()
        })
    });
    AreaRow {
        slots,
        pinned: tabs.iter().take_while(|tab| tab.pinned).count(),
        shown_end,
    }
}

/// Paints a pane's terminal as its viewer last read it: cropped to the pane as a live pane crops
/// a larger terminal, or padded with blank cells, never stretched, and with no cursor.
fn paint_view(
    frame: &mut Frame<'_>,
    pane: Rect,
    terminal: &TerminalTextFrame,
    locale: Locale,
    theme: &Theme,
) {
    super::clear_crossing_wide_cells(frame, pane);
    frame.render_widget(Clear, pane);
    let view = LiveView::new(terminal, pane.width, pane.height);
    super::viewport::render_live(frame, pane, terminal, view, false, None, locale, theme);
}

/// Names what a pane shows on its first row while nothing draws it.
fn paint_name(frame: &mut Frame<'_>, pane: Rect, name: &str, theme: &Theme) {
    if pane.width <= 2 || pane.height == 0 {
        return;
    }
    let name = truncate_display(
        &sanitize_terminal_text(name),
        usize::from(pane.width - 2),
        theme.glyphs.ellipsis,
    );
    frame.buffer_mut().set_line(
        pane.x + 1,
        pane.y,
        &Line::styled(name, theme.style(Role::TextSecondary)),
        pane.width - 2,
    );
}

/// Paints `reason` under the name a pane shows on its first row, wrapped to the pane's width.
fn paint_reason(frame: &mut Frame<'_>, pane: Rect, reason: &str, theme: &Theme) {
    if pane.width <= 2 || pane.height <= 1 {
        return;
    }
    let area = Rect::new(pane.x + 1, pane.y + 1, pane.width - 2, pane.height - 1);
    frame.render_widget(
        Paragraph::new(wrap_text(&Text::from(reason), area.width))
            .style(theme.style(Role::TextSecondary)),
        area,
    );
}

/// Clears the box `area` of the floating window this window focuses for its Tabs and Panels to
/// draw in, and frames a bare pane, which draws no frame of its own; the frame takes the focus
/// color while the pane holds the keyboard.
pub(super) fn paint_live_box(
    frame: &mut Frame<'_>,
    area: Rect,
    bare: bool,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) {
    hits.occlude(area);
    super::clear_crossing_wide_cells(frame, area);
    frame.render_widget(Clear, area);
    let (strip, body) = box_rows(area);
    frame
        .buffer_mut()
        .set_style(area, theme.style(Role::SurfaceCanvas));
    frame
        .buffer_mut()
        .set_style(strip, theme.style(Role::SurfaceStrip));
    if bare {
        frame.render_widget(frame_block(theme, Role::FrameUnfocused), body);
    }
}

/// Where a drag of a floating window's box puts it on release, outlined in the bold focus color
/// over the box, which stays where it was until then.
pub fn render_floating_box_preview(
    frame: &mut Frame<'_>,
    drag: &crate::tui_layout::FloatingBoxDrag,
    theme: &Theme,
) {
    let outline = drag.area.intersection(frame.area());
    if drag.moved() && outline.width > 1 && outline.height > 1 {
        let focus = theme
            .style(Role::FrameFocused)
            .add_modifier(ratatui::style::Modifier::BOLD);
        super::content_drag::paint_outline(frame, outline, focus, theme);
    }
}

/// A box's strip row and the rows below it.
fn box_rows(area: Rect) -> (Rect, Rect) {
    (
        Rect::new(area.x, area.y, area.width, area.height.min(1)),
        Rect::new(
            area.x,
            area.y.saturating_add(1),
            area.width,
            area.height.saturating_sub(1),
        ),
    )
}

fn frame_block(theme: &Theme, role: Role) -> Block<'static> {
    Block::new()
        .borders(Borders::ALL)
        .border_type(theme.corners)
        .border_style(theme.style(role))
        .style(theme.style(Role::SurfaceCanvas))
}

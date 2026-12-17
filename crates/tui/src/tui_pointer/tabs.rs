//! A local press/drag/release transaction. Painted geometry and the exact source
//! snapshot remain fixed; only release can emit one canonical configuration.
use super::{
    FrameHitMap, Gesture, HitTarget, MouseAction, MouseButton, MouseEvent, PointerOutcome,
    PointerState, TabDragPreview, contains,
};
use crate::localization::{ContentDropHint, ContentDropLabel};
use crate::tui_hit_map::tabs::{exposed_regions, tab_regions};
use crate::tui_hit_map::{AreaDrops, ContentDragPreview};
use crate::{
    action_menu::DrawnTabCreate,
    client_actions::MovedTabs,
    client_view::{ClientAction, ClientView, Modifiers},
    workbench_client::input::{
        CarriedFrom, SurfaceAction, SurfaceInput, TabAction, TabDragSource, TabDrop,
        TerminalInputPort,
    },
};
use orchbee_workbench_protocol::{
    TabConfiguration, WorkbenchTabGroupId, WorkbenchTabId, WorkbenchTabIdSet,
    WorkbenchTabInsertIndex,
};
use ratatui::layout::Rect;
mod area_press;
#[cfg(test)]
mod tests;

pub(super) use area_press::AreaTabPress;

pub(super) struct TabClick {
    source: DrawnTabCreate,
    tab: WorkbenchTabId,
    position: (u16, u16),
    at: orchbee_client_exchange::time::Instant,
}

enum Phase {
    Pressed { activation_cancelled: bool },
    Dragging(Option<Drop>),
}

struct Drop {
    index: WorkbenchTabInsertIndex,
    group: Option<WorkbenchTabGroupId>,
    marker: (u16, u16),
    /// The Tab list's marker is a line this wide from `marker`, between its rows.
    line: Option<u16>,
}

/// Where the one Tab, or the Tab Group by its name, a drag carries may land off its row: the Areas
/// of the layout as the press found them, named as they were then, and the place that floats it
/// unless it is all the floating window it sits in holds.
struct Across {
    moved: MovedTabs,
    drops: AreaDrops,
    float: Option<Rect>,
    /// It is all its Area holds, which a new Area beside that Area would only move.
    alone: bool,
}

/// What a release off the Tab row does where the pointer is.
struct AreaLanding {
    destination: TabDrop,
    outline: Option<Rect>,
    /// The boundary on another Area's Tab row it lands at.
    marker: Option<(u16, u16)>,
    label: ContentDropLabel,
}

pub(super) struct TabDrag {
    pub(super) source: TabDragSource,
    target: HitTarget,
    /// The pressed target's regions as painted at the press: activation and the pressed projection.
    pressed: Vec<Rect>,
    origin: (u16, u16),
    /// Whole strip tokens, which the drop resolves against and the preview tints.
    regions: Vec<(Rect, HitTarget)>,
    ids: WorkbenchTabIdSet,
    carries_group: bool,
    pinned: bool,
    /// The drag runs down the Mobile tier's Tab list, whose rows stand for the strip's tokens.
    vertical: bool,
    phase: Phase,
    across: Option<Across>,
    /// Where a release off the row lands, as the last motion found it.
    landing: Option<AreaLanding>,
}

impl TabDrag {
    pub(super) fn begin(
        source: TabDragSource,
        map: &FrameHitMap,
        target: HitTarget,
        event: MouseEvent,
    ) -> Option<Self> {
        // The Tab list is the one overlay whose rows are the strip's tokens.
        let vertical = map.tab_list_paint().is_some();
        if (map.overlay_active && !vertical)
            || map.menu_source.as_ref() != Some(&source.drawn.source)
        {
            return None;
        }
        let id = match &target {
            HitTarget::Tab(id) | HitTarget::TabGroup { tab: id, .. } => id,
            _ => return None,
        };
        let source_tab = source.tabs.iter().find(|tab| &tab.id == id)?;
        let pinned = source_tab.pinned;
        let ids: Vec<_> = source
            .tabs
            .iter()
            .filter(|tab| match &target {
                HitTarget::TabGroup { group, .. } => tab.group.as_ref() == Some(group),
                _ if source_tab.selected => tab.selected && tab.pinned == pinned,
                _ => &tab.id == id,
            })
            .map(|tab| tab.id.clone())
            .collect();
        let carries_group = source
            .tabs
            .iter()
            .filter_map(|tab| tab.group.as_ref())
            .any(|group| {
                source
                    .tabs
                    .iter()
                    .filter(|tab| tab.group.as_ref() == Some(group))
                    .all(|tab| ids.contains(&tab.id))
            });
        let pressed = exposed_regions(map)
            .filter(|(_, painted)| **painted == target)
            .map(|(rect, _)| rect)
            .collect();
        // One Tab, or a group by its name, may leave its row for another Area, a new one or a
        // floating window.
        let moved = match &target {
            _ if vertical => None,
            HitTarget::Tab(tab) if ids.len() == 1 => Some(MovedTabs::Tab(tab.clone())),
            HitTarget::TabGroup { group, .. } => Some(MovedTabs::Group(group.clone())),
            _ => None,
        };
        let across = moved.zip(map.area_drops()).map(|(moved, drops)| {
            let alone = ids.len() == source.tabs.len();
            Across {
                moved,
                float: map
                    .drop_zones()
                    .and_then(|zones| zones.float)
                    .filter(|_| drops.own.is_some() || !alone),
                alone,
                drops: drops.clone(),
            }
        });
        Some(Self {
            source,
            target,
            pressed,
            origin: (event.column, event.row),
            regions: tab_regions(map),
            ids: WorkbenchTabIdSet::try_from(ids).ok()?,
            carries_group,
            pinned,
            vertical,
            phase: Phase::Pressed {
                activation_cancelled: false,
            },
            across,
            landing: None,
        })
    }

    /// Where a release at `(column, row)` off the Tab row lands: the place that floats the Tab;
    /// another Area's Tab row takes it where the pointer is, and the middle of its Panel right
    /// after the Tab it shows; the quarter of an Area's Panel at each edge makes a new Area on that
    /// side. A box painted over the Areas takes the pointer from them.
    fn area_landing(&self, map: &FrameHitMap, column: u16, row: u16) -> Option<AreaLanding> {
        let across = self.across.as_ref()?;
        if across
            .float
            .is_some_and(|place| contains(place, column, row))
        {
            return Some(AreaLanding {
                destination: TabDrop::Float,
                outline: None,
                marker: None,
                label: ContentDropLabel::Float,
            });
        }
        let painted = map.area_drops()?;
        if map.floor(column, row) > painted.stratum {
            return None;
        }
        let drop = across
            .drops
            .areas
            .iter()
            .find(|drop| contains(drop.frame, column, row))?;
        let own = across.drops.own.as_ref() == Some(&drop.area);
        let into = |index, marker: Option<u16>| {
            (!own).then(|| AreaLanding {
                destination: TabDrop::Area {
                    area: drop.area.clone(),
                    index,
                },
                outline: marker.is_none().then_some(drop.frame),
                marker: marker.map(|marker| (marker, drop.frame.y)),
                label: ContentDropLabel::IntoArea(drop.name.clone()),
            })
        };
        let (strip, body) = crate::tui_layout::area_rows(drop.frame);
        // A group goes with the Tabs no Tab pins.
        let pinned = self.pinned && matches!(across.moved, MovedTabs::Tab(_));
        let row_painted = painted
            .areas
            .iter()
            .find(|painted| painted.area == drop.area)
            .and_then(|painted| painted.row.as_ref());
        if contains(strip, column, row) {
            // Its Tab row as this frame painted it takes the Tab where the pointer is.
            let (index, marker) =
                row_painted.map_or((None, None), |strip| strip.place(column, pinned));
            let index = match index.map(WorkbenchTabInsertIndex::new).transpose() {
                Ok(index) => index,
                Err(_) => return None,
            };
            return into(index, marker);
        }
        match super::content_drag::edge(body, column, row) {
            Some(direction) if !(own && across.alone) => Some(AreaLanding {
                destination: TabDrop::NewArea {
                    beside: drop.area.clone(),
                    direction,
                },
                outline: Some(super::content_drag::half(drop.frame, direction)),
                marker: None,
                label: ContentDropLabel::NewArea(direction),
            }),
            _ => {
                let index = row_painted.and_then(|row| row.after_shown(pinned));
                match index.map(WorkbenchTabInsertIndex::new).transpose() {
                    Ok(index) => into(index, None),
                    Err(_) => None,
                }
            }
        }
    }

    /// What the drag carries off to another Workspace, while it drags one Tab, or a Tab Group by its
    /// name, that may leave its row.
    pub(super) fn carry(&self) -> Option<super::sidebar_drop::Carry> {
        let across = self.across.as_ref()?;
        matches!(self.phase, Phase::Dragging(_)).then_some(())?;
        Some(super::sidebar_drop::Carry {
            carried: CarriedFrom::Tabs {
                from: self.source.drawn.location.terminal_context_id()?.clone(),
                moved: across.moved.clone(),
            },
            session: self.source.drawn.source.session.clone(),
            origin: self.source.drawn.location.clone(),
            // A group goes with the Tabs no Tab pins.
            pinned: self.pinned && matches!(across.moved, MovedTabs::Tab(_)),
        })
    }

    pub(super) fn painted_in(&self, map: &FrameHitMap) -> bool {
        (!map.overlay_active || self.vertical)
            && map.tab_list_paint().is_some() == self.vertical
            && map.menu_source.as_ref() == Some(&self.source.drawn.source)
            && tab_regions(map) == self.regions
            && self.across.as_ref().is_none_or(|across| {
                map.area_drops()
                    .is_some_and(|drops| across.drops.same_places(drops))
            })
    }

    pub(super) fn projection_fingerprint(&self) -> Option<crate::tui_hit_map::chrome::Fingerprint> {
        if !matches!(
            self.phase,
            Phase::Pressed {
                activation_cancelled: false,
            }
        ) {
            return None;
        }
        let area = *self.pressed.first()?;
        // The Tab list's rows sit on the overlay layer the list paints them on.
        let layer = if self.vertical {
            crate::tui_hit_map::HitLayer::Overlay
        } else {
            crate::tui_hit_map::HitLayer::Foreground
        };
        crate::tui_hit_map::chrome::Fingerprint::tab_on(
            layer,
            &self.source.drawn,
            &self.target,
            area,
        )
    }

    fn over_pressed_target(&self, column: u16, row: u16) -> bool {
        self.pressed.iter().any(|area| contains(*area, column, row))
    }

    /// Carries the drag to `(column, row)` of `map`: where a release there lands, on its row or
    /// off it.
    fn drag_to(&mut self, map: Option<&FrameHitMap>, column: u16, row: u16) {
        let drop = self.destination(column, row);
        self.landing = drop
            .is_none()
            .then(|| map.and_then(|map| self.area_landing(map, column, row)))
            .flatten();
        self.phase = Phase::Dragging(drop);
    }

    /// A drop on the Tab list, by rows rather than columns: a spaced row's text line inserts before
    /// it and its blank line after it; a closed-up row inserts on the side the drag came from.
    fn vertical_destination(&self, column: u16, row: u16) -> Option<Drop> {
        let left = self.regions.iter().map(|(area, _)| area.x).min()?;
        let right = self.regions.iter().map(|(area, _)| area.right()).max()?;
        let top = self.regions.iter().map(|(area, _)| area.y).min()?;
        let bottom = self.regions.iter().map(|(area, _)| area.bottom()).max()?;
        if column < left || column >= right || row < top || row >= bottom {
            return None;
        }
        let (area, target) = self
            .regions
            .iter()
            .find(|(area, _)| row >= area.y && row < area.bottom())?;
        let after = if area.height > 1 {
            row >= area.y + area.height / 2
        } else {
            row > self.origin.1
        };
        let before_line = area.y.saturating_sub(1);
        let after_line = area.bottom().saturating_sub(1);
        let (index, group, line) = match target {
            HitTarget::Tab(id) => {
                let index = self.source.tabs.iter().position(|tab| &tab.id == id)?;
                let tab = &self.source.tabs[index];
                if tab.pinned != self.pinned {
                    return None;
                }
                (
                    index + usize::from(after),
                    (!self.carries_group && !self.pinned && !tab.collapsed)
                        .then(|| tab.group.clone())
                        .flatten(),
                    if after { after_line } else { before_line },
                )
            }
            HitTarget::TabGroup { group, .. } => {
                if self.pinned {
                    return None;
                }
                let (start, end) = self.group_span(group)?;
                let end_line = self
                    .member_regions(group)
                    .map(|area| area.bottom().saturating_sub(1))
                    .max()
                    .unwrap_or(after_line);
                (
                    if after { end } else { start },
                    None,
                    if after { end_line } else { before_line },
                )
            }
            _ => return None,
        };
        // The line spans the list's rule, indented like a member row when the drop joins a group,
        // so the boundary after a group's last member reads apart from the one before the next row.
        let start = left + 1 + if group.is_some() { 2 } else { 0 };
        let width = right.saturating_sub(1).saturating_sub(start);
        self.drop_at(index, group, (start, line), Some(width))
    }

    /// The canonical index span of `group` within the drag's source.
    fn group_span(&self, group: &WorkbenchTabGroupId) -> Option<(usize, usize)> {
        let start = self
            .source
            .tabs
            .iter()
            .position(|tab| tab.group.as_ref() == Some(group))?;
        let end = start
            + self.source.tabs[start..]
                .iter()
                .take_while(|tab| tab.group.as_ref() == Some(group))
                .count();
        Some((start, end))
    }

    /// The painted member Tabs of `group`.
    fn member_regions<'a>(
        &'a self,
        group: &'a WorkbenchTabGroupId,
    ) -> impl Iterator<Item = &'a Rect> + 'a {
        self.regions
            .iter()
            .filter_map(move |(rect, target)| match target {
                HitTarget::Tab(id)
                    if self
                        .source
                        .tabs
                        .iter()
                        .any(|tab| &tab.id == id && tab.group.as_ref() == Some(group)) =>
                {
                    Some(rect)
                }
                _ => None,
            })
    }

    fn destination(&self, column: u16, row: u16) -> Option<Drop> {
        if self.vertical {
            return self.vertical_destination(column, row);
        }
        let first = self.regions.iter().min_by_key(|(area, _)| area.x)?.0;
        let last = self.regions.iter().max_by_key(|(area, _)| area.right())?.0;
        if row != first.y || column < first.x || column >= last.right() {
            return None;
        }
        let hit = self
            .regions
            .iter()
            .find(|(area, _)| contains(*area, column, row));
        let (index, group, marker) = match hit {
            Some((area, HitTarget::Tab(id))) => {
                let index = self.source.tabs.iter().position(|tab| &tab.id == id)?;
                let tab = &self.source.tabs[index];
                if tab.pinned != self.pinned {
                    return None;
                }
                let after = column >= area.x + area.width / 2;
                (
                    index + usize::from(after),
                    (!self.carries_group && !self.pinned && !tab.collapsed)
                        .then(|| tab.group.clone())
                        .flatten(),
                    (
                        if after {
                            area.right().saturating_sub(1)
                        } else {
                            area.x
                        },
                        row,
                    ),
                )
            }
            Some((area, HitTarget::TabGroup { group, .. })) => {
                if self.pinned {
                    return None;
                }
                let start = self
                    .source
                    .tabs
                    .iter()
                    .position(|tab| tab.group.as_ref() == Some(group))?;
                let end = start
                    + self.source.tabs[start..]
                        .iter()
                        .take_while(|tab| tab.group.as_ref() == Some(group))
                        .count();
                let after = column >= area.x + area.width / 2;
                let end_column =
                    self.regions
                        .iter()
                        .filter_map(|(rect, target)| match target {
                            HitTarget::Tab(id)
                                if self.source.tabs.iter().any(|tab| {
                                    &tab.id == id && tab.group.as_ref() == Some(group)
                                }) =>
                            {
                                Some(rect.right().saturating_sub(1))
                            }
                            _ => None,
                        })
                        .max()
                        .unwrap_or(area.right().saturating_sub(1));
                (
                    if after { end } else { start },
                    None,
                    (if after { end_column } else { area.x }, row),
                )
            }
            _ => {
                let next = self
                    .regions
                    .iter()
                    .filter(|(area, _)| area.x > column)
                    .min_by_key(|(area, _)| area.x);
                let index = next
                    .and_then(|(_, target)| match target {
                        HitTarget::Tab(id) => self.source.tabs.iter().position(|tab| &tab.id == id),
                        HitTarget::TabGroup { group, .. } => self
                            .source
                            .tabs
                            .iter()
                            .position(|tab| tab.group.as_ref() == Some(group)),
                        _ => None,
                    })
                    .or_else(|| {
                        self.regions
                            .iter()
                            .filter(|(area, _)| area.x <= column)
                            .filter_map(|(area, target)| match target {
                                HitTarget::Tab(id) => self
                                    .source
                                    .tabs
                                    .iter()
                                    .position(|tab| &tab.id == id)
                                    .map(|index| (area.x, index + 1)),
                                HitTarget::TabGroup { group, .. } => self
                                    .source
                                    .tabs
                                    .iter()
                                    .rposition(|tab| tab.group.as_ref() == Some(group))
                                    .map(|index| (area.x, index + 1)),
                                _ => None,
                            })
                            .max_by_key(|(x, _)| *x)
                            .map(|(_, index)| index)
                    })?;
                (index, None, (column, row))
            }
        };
        self.drop_at(index, group, marker, None)
    }

    /// The drop inserting at `index`, shown at `marker` unless it lands between two members of a
    /// group it does not join, where the marker moves to that group's near edge: the same
    /// collection boundary the pure authority will choose.
    fn drop_at(
        &self,
        index: usize,
        group: Option<WorkbenchTabGroupId>,
        marker: (u16, u16),
        line: Option<u16>,
    ) -> Option<Drop> {
        let partition = self.source.tabs.iter().take_while(|tab| tab.pinned).count();
        if (self.pinned && index > partition) || (!self.pinned && index < partition) {
            return None;
        }
        // Show the same collection boundary the pure authority will choose.
        let first_index = self
            .source
            .tabs
            .iter()
            .position(|tab| self.ids.as_slice().contains(&tab.id))?;
        let remaining: Vec<_> = self
            .source
            .tabs
            .iter()
            .filter(|tab| !self.ids.as_slice().contains(&tab.id))
            .collect();
        let adjusted = index
            - self.source.tabs[..index]
                .iter()
                .filter(|tab| self.ids.as_slice().contains(&tab.id))
                .count();
        let left = adjusted
            .checked_sub(1)
            .and_then(|i| remaining.get(i))
            .and_then(|tab| tab.group.as_ref());
        let right = remaining.get(adjusted).and_then(|tab| tab.group.as_ref());
        let marker = if let Some(adjacent) =
            left.filter(|id| Some(*id) == right && Some(*id) != group.as_ref())
        {
            let group_regions: Vec<_> = self
                .regions
                .iter()
                .filter(|(_, target)| match target {
                    HitTarget::Tab(id) => self
                        .source
                        .tabs
                        .iter()
                        .any(|tab| &tab.id == id && tab.group.as_ref() == Some(adjacent)),
                    HitTarget::TabGroup { group, .. } => group == adjacent,
                    _ => false,
                })
                .map(|(area, _)| area)
                .collect();
            if self.vertical {
                let line = if index <= first_index {
                    group_regions
                        .iter()
                        .map(|area| area.y.saturating_sub(1))
                        .min()
                } else {
                    group_regions
                        .iter()
                        .map(|area| area.bottom().saturating_sub(1))
                        .max()
                };
                (marker.0, line?)
            } else {
                let column = if index <= first_index {
                    group_regions.iter().map(|area| area.x).min()
                } else {
                    group_regions
                        .iter()
                        .map(|area| area.right().saturating_sub(1))
                        .max()
                };
                (column?, marker.1)
            }
        } else {
            marker
        };
        Some(Drop {
            index: WorkbenchTabInsertIndex::new(index).ok()?,
            group,
            marker,
            line,
        })
    }

    fn preview(&self) -> Option<TabDragPreview> {
        let Phase::Dragging(drop) = &self.phase else {
            return None;
        };
        let landing = self.landing.as_ref();
        let across = self.across.as_ref().map(|across| ContentDragPreview {
            grabbed: Vec::new(),
            float: across.float.map(|place| {
                (
                    place,
                    landing.is_some_and(|landing| landing.destination == TabDrop::Float),
                )
            }),
            outline: landing.and_then(|landing| landing.outline),
            divide: None,
            marker: landing.and_then(|landing| landing.marker),
            hint: match (landing, drop) {
                (Some(landing), _) => ContentDropHint::Lands(landing.label.clone()),
                (None, Some(_)) => ContentDropHint::Lands(ContentDropLabel::Reorder),
                (None, None) => ContentDropHint::Nowhere,
            },
            row: None,
        });
        Some(TabDragPreview {
            across,
            grabbed: self
                .regions
                .iter()
                .filter(|(_, target)| match target {
                    HitTarget::Tab(id) => self.ids.as_slice().contains(id),
                    HitTarget::TabGroup { group, .. } => self
                        .source
                        .tabs
                        .iter()
                        .filter(|tab| tab.group.as_ref() == Some(group))
                        .all(|tab| self.ids.as_slice().contains(&tab.id)),
                    _ => false,
                })
                .map(|(area, _)| *area)
                .collect(),
            marker: drop.as_ref().map(|drop| drop.marker),
            marker_line: drop.as_ref().and_then(|drop| drop.line),
            count: self.ids.as_slice().len(),
        })
    }
}

impl PointerState {
    pub(crate) fn tab_drag_preview(&self) -> Option<TabDragPreview> {
        match &self.gesture {
            Gesture::Tab(drag) => drag.preview().map(|mut preview| {
                // On another Workspace's sidebar row it joins the end of that Workspace's first
                // Area.
                if let Some(row) = drag.carry().and_then(|carry| self.rested_row_drop(&carry))
                    && let Some(across) = &mut preview.across
                {
                    *across = ContentDragPreview {
                        float: across.float.map(|(place, _)| (place, false)),
                        outline: None,
                        divide: None,
                        marker: None,
                        hint: ContentDropHint::Lands(ContentDropLabel::IntoWorkspace),
                        row: Some(row),
                        grabbed: Vec::new(),
                    };
                }
                preview
            }),
            _ => None,
        }
    }

    pub(crate) fn tab_drag_captured(&self) -> bool {
        matches!(self.gesture, Gesture::Tab(_) | Gesture::AreaTab(_))
    }

    /// Cancels an armed or dragging tab gesture. A remembered completed click survives: map
    /// invalidation after its own tab selection must not erase the first half of a double click.
    pub(crate) fn cancel_tab_drag(&mut self) -> bool {
        if self.tab_drag_captured() {
            self.gesture = Gesture::TabCancelled;
            true
        } else {
            false
        }
    }

    pub(super) fn tab_event(
        &mut self,
        view: &mut ClientView,
        port: &mut (impl TerminalInputPort + ?Sized),
        now: orchbee_client_exchange::time::Instant,
        event: MouseEvent,
    ) -> PointerOutcome {
        let Gesture::Tab(mut drag) = std::mem::replace(&mut self.gesture, Gesture::TabCancelled)
        else {
            if event.action == MouseAction::Press {
                self.gesture = Gesture::Idle;
                let probe = port.pointer_probe();
                return self.fresh_event(view, port, &probe, now, event);
            }
            if event.action == MouseAction::Release
                && matches!(event.button, MouseButton::Left | MouseButton::None)
            {
                self.gesture = Gesture::Idle;
                return PointerOutcome::TabGestureEnded;
            }
            return PointerOutcome::Handled;
        };
        let alive = port.tab_drag_source().as_ref() == Some(&drag.source)
            && self.map.as_ref().is_some_and(|map| drag.painted_in(map))
            && event.mods == Modifiers::NONE;
        if !alive {
            if event.action == MouseAction::Release
                && matches!(event.button, MouseButton::Left | MouseButton::None)
            {
                self.gesture = Gesture::Idle;
                return PointerOutcome::TabGestureEnded;
            }
            // This report is the causal end of the active drag. Keep the
            // cancelled tombstone for its late primary release, but tell the
            // dispatcher to fence the rest of this physical packet now.
            return PointerOutcome::TabGestureEnded;
        }
        if event.action == MouseAction::Release
            && matches!(event.button, MouseButton::Left | MouseButton::None)
        {
            self.gesture = Gesture::Idle;
            match drag.phase {
                Phase::Pressed {
                    activation_cancelled,
                } => {
                    if !activation_cancelled && drag.over_pressed_target(event.column, event.row) {
                        let action = match drag.target {
                            HitTarget::Tab(id) => {
                                let position = (event.column, event.row);
                                // The first click selects the tab, which republishes the
                                // workbench revision; the pair only needs the same context.
                                let double = self.tab_click.take().is_some_and(|click| {
                                    click.source.source.session == drag.source.drawn.source.session
                                        && click.source.location == drag.source.drawn.location
                                        && click.tab == id
                                        && click.position.0.abs_diff(position.0) <= 1
                                        && click.position.1 == position.1
                                        && now.saturating_duration_since(click.at)
                                            <= std::time::Duration::from_millis(500)
                                });
                                if double {
                                    if let Some(disposition) = port.surface_action(
                                        SurfaceAction::Tabs(TabAction::RequestRename {
                                            source: &drag.source.drawn,
                                            tab: &id,
                                        }),
                                    ) {
                                        view.commit_pointer(disposition);
                                    }
                                    None
                                } else {
                                    port.surface_input(SurfaceInput::TabStripFollow {
                                        source: &drag.source.drawn,
                                        tab: &id,
                                    });
                                    // A chosen Tab list row closes the list on its Tab.
                                    if drag.vertical {
                                        view.close_tab_list();
                                    }
                                    self.tab_click = Some(TabClick {
                                        source: drag.source.drawn.clone(),
                                        tab: id.clone(),
                                        position,
                                        at: now,
                                    });
                                    drag.source
                                        .tabs
                                        .iter()
                                        .position(|tab| tab.id == id)
                                        .and_then(|index| u8::try_from(index + 1).ok())
                                        .map(ClientAction::SelectTab)
                                }
                            }
                            HitTarget::TabGroup { group, .. } => {
                                Some(ClientAction::ToggleTabGroup(group))
                            }
                            _ => None,
                        };
                        if let Some(disposition) =
                            action.and_then(|action| port.apply_client_action((action).into()))
                        {
                            view.commit_pointer(disposition);
                        }
                        return PointerOutcome::TabGestureEnded;
                    }
                }
                Phase::Dragging(_) => {
                    self.tab_click = None;
                    if let Some(drop) = drag.destination(event.column, event.row) {
                        port.surface_action(SurfaceAction::Tabs(TabAction::Drag {
                            source: &drag.source.drawn,
                            operation: TabConfiguration::MoveTabsByDrag {
                                tab_ids: drag.ids,
                                insert_index: drop.index,
                                group_id: drop.group,
                            },
                        }));
                        return PointerOutcome::TabGestureEnded;
                    }
                    if let Some(carry) = drag.carry()
                        && let Some((_, area)) =
                            self.workspace_row_drop(view, &carry, event.column, event.row)
                    {
                        if let Some(across) = &drag.across
                            && let Some(disposition) =
                                port.surface_action(SurfaceAction::Tabs(TabAction::Relocate {
                                    source: &drag.source.drawn,
                                    moved: &across.moved,
                                    destination: &TabDrop::Area { area, index: None },
                                }))
                        {
                            view.commit_pointer(disposition);
                        }
                        return PointerOutcome::TabGestureEnded;
                    }
                    let landing = self
                        .map
                        .as_ref()
                        .and_then(|map| drag.area_landing(map, event.column, event.row));
                    if let (Some(landing), Some(across)) = (landing, &drag.across)
                        && let Some(disposition) =
                            port.surface_action(SurfaceAction::Tabs(TabAction::Relocate {
                                source: &drag.source.drawn,
                                moved: &across.moved,
                                destination: &landing.destination,
                            }))
                    {
                        view.commit_pointer(disposition);
                    }
                }
            }
            return PointerOutcome::TabGestureEnded;
        } else if event.action == MouseAction::Motion && event.button == MouseButton::Left {
            let over_pressed_target = drag.over_pressed_target(event.column, event.row);
            // A Tab list row spans its blank line too, so the drag starts when the pointer leaves
            // the row rather than its line.
            let crossed_drag_threshold = if drag.vertical {
                !over_pressed_target || drag.origin.1.abs_diff(event.row) >= 2
            } else {
                drag.origin.0.abs_diff(event.column) >= 2 || drag.origin.1 != event.row
            };
            if matches!(drag.phase, Phase::Dragging(_)) || crossed_drag_threshold {
                drag.drag_to(self.map.as_ref(), event.column, event.row);
            } else if let Phase::Pressed {
                activation_cancelled,
            } = &mut drag.phase
                && !over_pressed_target
            {
                *activation_cancelled = true;
            }
            self.gesture = Gesture::Tab(drag);
            self.note_sidebar_rest(view, event.column, event.row, now);
        } else if event.action == MouseAction::Press {
            return PointerOutcome::TabGestureEnded;
        } else {
            self.gesture = Gesture::Tab(drag);
        }
        PointerOutcome::Handled
    }
}

//! A drag of a content tab or a Panel's title. A press arms it; a move of two columns or onto
//! another row drags it; a release on a place the frame painted for drops moves what it carries
//! there, and a release on a content tab before any drag shows that content. The places stay as the
//! press found them: a repaint that changes them, an overlay, a modifier, focus loss or Esc cancels
//! the drag, and its release then does nothing.
//!
//! Drops resolve in this order: the place at the layout's top right floats what the drag carries;
//! the Area's Tab row makes a new Tab at the boundary nearest the pointer; a Panel's title line or
//! content row joins it at the tab boundary nearest the pointer; the quarter of a Panel at each
//! edge splits it on that side, and the rest joins it. While a Panel is maximized no Panel takes a
//! drop. A drop that would leave everything as it is, such as a whole Panel onto itself, does
//! nothing.

use super::{
    Gesture, MouseAction, MouseButton, MouseEvent, PointerOutcome, PointerState, contains,
};
use crate::client_view::{ClientView, Modifiers, PanelDirection};
use crate::localization::{ContentDropHint, ContentDropLabel};
use crate::tui_hit_map::tabs::tab_regions;
use crate::tui_hit_map::{
    ContentDragPreview, DragSubject, DropDestination, DropZones, FrameHitMap, HitTarget, PanelDrop,
};
use crate::workbench_client::input::{SurfaceAction, TabDragSource, TerminalInputPort};
use orchbee_workbench_protocol::WorkbenchTabInsertIndex;
use ratatui::layout::Rect;

#[cfg(test)]
mod tests;

/// One painted token of the Area's Tab row: its cells, the span of Tabs it stands for, and the
/// column a drop after it is marked at.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) struct StripSlot {
    pub(super) rect: Rect,
    pub(super) start: usize,
    pub(super) end: usize,
    pub(super) after: u16,
}

/// The Area's Tab row as drops resolve on it.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub(super) struct Strip {
    pub(super) slots: Vec<StripSlot>,
    /// Whether each of the Area's Tabs, in order, is pinned.
    pub(super) pinned: Vec<bool>,
    /// The Tab the drag empties and so closes: its own, while what it carries is all it holds.
    pub(super) closing: Option<usize>,
}

/// What a release where the pointer is would do, and how the preview shows it.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) struct Landing {
    pub(super) destination: Option<DropDestination>,
    pub(super) hint: ContentDropHint,
    pub(super) outline: Option<Rect>,
    pub(super) divide: Option<Rect>,
    pub(super) marker: Option<(u16, u16)>,
    /// The release floats what the drag carries, which lights the place that does.
    pub(super) floats: bool,
}

impl Landing {
    const fn nowhere() -> Self {
        Self {
            destination: None,
            hint: ContentDropHint::Nowhere,
            outline: None,
            divide: None,
            marker: None,
            floats: false,
        }
    }

    fn lands(destination: DropDestination, label: ContentDropLabel, outline: Rect) -> Self {
        Self {
            destination: Some(destination),
            hint: ContentDropHint::Lands(label),
            outline: Some(outline),
            divide: None,
            marker: None,
            floats: false,
        }
    }
}

/// The place at the layout's top right `subject` floats on, unless it is all the floating window
/// it sits in holds, which a new floating window would only move whole.
fn float_place(subject: &DragSubject, zones: &DropZones) -> Option<Rect> {
    let all = match subject {
        DragSubject::Panel(_) => true,
        DragSubject::Content(content) => zones
            .panels
            .iter()
            .find(|panel| panel.panel == content.panel)
            .is_some_and(|panel| panel.contents.len() == 1),
    };
    zones.float.filter(|_| !(zones.lone_float && all))
}

/// Where `subject` lands at `(column, row)` among `zones`, and on `strip` while the Tab row resolves.
pub(super) fn landing(
    subject: &DragSubject,
    zones: &DropZones,
    strip: Option<&Strip>,
    column: u16,
    row: u16,
) -> Landing {
    if float_place(subject, zones).is_some_and(|place| contains(place, column, row)) {
        return Landing {
            destination: Some(DropDestination::Float),
            hint: ContentDropHint::Lands(ContentDropLabel::Float),
            outline: None,
            divide: None,
            marker: None,
            floats: true,
        };
    }
    if zones.strip.is_some_and(|rect| contains(rect, column, row)) {
        return strip.map_or_else(Landing::nowhere, |strip| strip_landing(strip, column, row));
    }
    if zones.zoomed {
        return Landing::nowhere();
    }
    for panel in &zones.panels {
        if let Some(header) = panel.header.filter(|rect| contains(*rect, column, row)) {
            return header_landing(subject, panel, header, column);
        }
    }
    zones
        .panels
        .iter()
        .find(|panel| contains(panel.body, column, row))
        .map_or_else(Landing::nowhere, |panel| {
            body_landing(subject, panel, column, row)
        })
}

/// A new Tab at the boundary nearest the pointer: before or after the token under it by its
/// halves, else before the next token, else after the last.
fn strip_landing(strip: &Strip, column: u16, row: u16) -> Landing {
    let hit = strip
        .slots
        .iter()
        .find(|slot| contains(slot.rect, column, row));
    let next = || {
        strip
            .slots
            .iter()
            .filter(|slot| slot.rect.x > column)
            .min_by_key(|slot| slot.rect.x)
    };
    let (boundary, marker) = match hit {
        Some(slot) if column >= slot.rect.x + slot.rect.width / 2 => (slot.end, slot.after),
        Some(slot) => (slot.start, slot.rect.x),
        None => match next() {
            Some(next) => (next.start, column),
            None => match strip.slots.iter().max_by_key(|slot| slot.rect.x) {
                Some(last) => (last.end, column),
                None => return Landing::nowhere(),
            },
        },
    };
    // Beside the Tab that closes, the new Tab would stand where that one stood.
    if strip
        .closing
        .is_some_and(|closing| boundary == closing || boundary == closing + 1)
    {
        return Landing::nowhere();
    }
    if strip
        .pinned
        .iter()
        .enumerate()
        .skip(boundary)
        .any(|(index, pinned)| *pinned && strip.closing != Some(index))
    {
        return Landing {
            hint: ContentDropHint::Pinned,
            ..Landing::nowhere()
        };
    }
    let index = if boundary < strip.pinned.len() {
        match WorkbenchTabInsertIndex::new(boundary) {
            Ok(index) => Some(index),
            Err(_) => return Landing::nowhere(),
        }
    } else {
        None
    };
    Landing {
        destination: Some(DropDestination::NewTab { index }),
        hint: ContentDropHint::Lands(ContentDropLabel::NewTab),
        outline: None,
        divide: None,
        marker: Some((marker, row)),
        floats: false,
    }
}

/// Into `panel` at the boundary among its painted tabs nearest the pointer: before the first whose
/// middle is right of it, else after the last; a Panel without tabs takes it at its end.
fn header_landing(subject: &DragSubject, panel: &PanelDrop, header: Rect, column: u16) -> Landing {
    let own = subject.panel() == &panel.panel;
    let from = match subject {
        DragSubject::Panel(_) if own => return Landing::nowhere(),
        DragSubject::Panel(_) => None,
        DragSubject::Content(content) => panel
            .contents
            .iter()
            .position(|held| held == &content.content),
    };
    let Some(&(last_position, last)) = panel.tabs.last() else {
        return if own {
            Landing::nowhere()
        } else {
            Landing::lands(
                DropDestination::Join {
                    panel: panel.panel.clone(),
                    index: None,
                },
                ContentDropLabel::Join(panel.name.clone()),
                panel.frame,
            )
        };
    };
    let (index, marker) = panel
        .tabs
        .iter()
        .enumerate()
        .find(|(_, (_, rect))| rect.x + rect.width / 2 > column)
        .map_or(
            (
                last_position + 1,
                last.right().min(header.right().saturating_sub(1)),
            ),
            |(painted, (position, rect))| {
                // The marker takes the cell that parts the tab from the one before it.
                let marker = if painted == 0 {
                    rect.x
                } else {
                    rect.x.saturating_sub(1)
                };
                (*position, marker)
            },
        );
    let label = if own {
        match from {
            Some(from) if index != from && index != from + 1 => ContentDropLabel::Reorder,
            _ => return Landing::nowhere(),
        }
    } else {
        ContentDropLabel::Join(panel.name.clone())
    };
    Landing {
        marker: Some((marker, header.y)),
        ..Landing::lands(
            DropDestination::Join {
                panel: panel.panel.clone(),
                index: Some(index),
            },
            label,
            panel.frame,
        )
    }
}

/// A split of `panel` on the side whose quarter holds the pointer, else a join at its end.
fn body_landing(subject: &DragSubject, panel: &PanelDrop, column: u16, row: u16) -> Landing {
    let own = subject.panel() == &panel.panel;
    if own && matches!(subject, DragSubject::Panel(_)) {
        return Landing::nowhere();
    }
    match edge(panel.body, column, row) {
        // A split from a Panel that holds nothing else would only move the Panel.
        Some(_) if own && panel.contents.len() < 2 => Landing::nowhere(),
        Some(direction) => {
            let half = half(panel.frame, direction);
            Landing {
                divide: Some(inner_edge(half, direction)),
                ..Landing::lands(
                    DropDestination::Split {
                        panel: panel.panel.clone(),
                        direction,
                    },
                    ContentDropLabel::Split(direction),
                    half,
                )
            }
        }
        None if own => Landing::nowhere(),
        None => Landing::lands(
            DropDestination::Join {
                panel: panel.panel.clone(),
                index: None,
            },
            ContentDropLabel::Join(panel.name.clone()),
            panel.frame,
        ),
    }
}

/// The side of `area` within a quarter of whose length the center of the cell `(column, row)`
/// lies, the nearest such side by that share.
pub(super) fn edge(area: Rect, column: u16, row: u16) -> Option<PanelDirection> {
    let (width, height) = (u32::from(area.width), u32::from(area.height));
    // Twice each distance from a side to the cell's center, beside twice the length it is a share
    // of.
    let left = 2 * u32::from(column.saturating_sub(area.x)) + 1;
    let top = 2 * u32::from(row.saturating_sub(area.y)) + 1;
    [
        (left, width, PanelDirection::Left),
        (
            (2 * width).saturating_sub(left),
            width,
            PanelDirection::Right,
        ),
        (top, height, PanelDirection::Up),
        (
            (2 * height).saturating_sub(top),
            height,
            PanelDirection::Down,
        ),
    ]
    .into_iter()
    .filter(|(distance, length, _)| 2 * distance <= *length)
    .min_by(|(near, near_length, _), (far, far_length, _)| {
        (near * far_length).cmp(&(far * near_length))
    })
    .map(|(_, _, direction)| direction)
}

/// The half of `frame` on its `direction` side, which a split there would take.
pub(super) fn half(frame: Rect, direction: PanelDirection) -> Rect {
    let (width, height) = (frame.width.div_ceil(2), frame.height.div_ceil(2));
    match direction {
        PanelDirection::Left => Rect { width, ..frame },
        PanelDirection::Right => Rect {
            x: frame.right() - width,
            width,
            ..frame
        },
        PanelDirection::Up => Rect { height, ..frame },
        PanelDirection::Down => Rect {
            y: frame.bottom() - height,
            height,
            ..frame
        },
    }
}

/// The edge of `half` inside the Panel it halves, between its corners: where a split on its
/// `direction` side would put the new divider.
fn inner_edge(half: Rect, direction: PanelDirection) -> Rect {
    let (width, height) = (half.width.saturating_sub(2), half.height.saturating_sub(2));
    match direction {
        PanelDirection::Left => Rect::new(half.right().saturating_sub(1), half.y + 1, 1, height),
        PanelDirection::Right => Rect::new(half.x, half.y + 1, 1, height),
        PanelDirection::Up => Rect::new(half.x + 1, half.bottom().saturating_sub(1), width, 1),
        PanelDirection::Down => Rect::new(half.x + 1, half.y, width, 1),
    }
}

/// The Area's Tab row as `map` painted it for `source`, the Tabs the strip drew.
fn strip(
    map: &FrameHitMap,
    zones: &DropZones,
    source: &TabDragSource,
    subject: &DragSubject,
) -> Option<Strip> {
    let row = zones.strip?.y;
    if map.menu_source.as_ref() != Some(&source.drawn.source) {
        return None;
    }
    let tokens: Vec<_> = tab_regions(map)
        .into_iter()
        .filter(|(rect, target)| {
            rect.y == row && matches!(target, HitTarget::Tab(_) | HitTarget::TabGroup { .. })
        })
        .collect();
    let position = |id| source.tabs.iter().position(|tab| &tab.id == id);
    let group_of = |id| source.tabs.get(position(id)?)?.group.as_ref();
    let slots = tokens
        .iter()
        .filter_map(|(rect, target)| match target {
            HitTarget::Tab(id) => {
                let index = position(id)?;
                Some(StripSlot {
                    rect: *rect,
                    start: index,
                    end: index + 1,
                    after: rect.right() - 1,
                })
            }
            HitTarget::TabGroup { group, .. } => {
                let start = source
                    .tabs
                    .iter()
                    .position(|tab| tab.group.as_ref() == Some(group))?;
                let end = start
                    + source.tabs[start..]
                        .iter()
                        .take_while(|tab| tab.group.as_ref() == Some(group))
                        .count();
                // A drop after a group lands after its last member, which an open group paints.
                let after = tokens
                    .iter()
                    .filter_map(|(member, target)| match target {
                        HitTarget::Tab(id) if group_of(id) == Some(group) => {
                            Some(member.right() - 1)
                        }
                        _ => None,
                    })
                    .max()
                    .unwrap_or(rect.right() - 1);
                Some(StripSlot {
                    rect: *rect,
                    start,
                    end,
                    after,
                })
            }
            _ => None,
        })
        .collect();
    let empties = zones.panel_count == 1
        && match subject {
            DragSubject::Panel(_) => true,
            DragSubject::Content(content) => zones
                .panels
                .iter()
                .find(|panel| panel.panel == content.panel)
                .is_some_and(|panel| panel.contents.len() == 1),
        };
    Some(Strip {
        slots,
        pinned: source.tabs.iter().map(|tab| tab.pinned).collect(),
        closing: empties.then(|| position(subject.tab())).flatten(),
    })
}

enum Phase {
    Pressed { activation_cancelled: bool },
    Dragging(Landing),
}

pub(super) struct ContentDrag {
    subject: DragSubject,
    /// The cells the tab or title was painted on at the press.
    pressed: Vec<Rect>,
    origin: (u16, u16),
    /// Where the drag may land, unless the frame painted no places for it.
    zones: Option<DropZones>,
    /// The Tabs the strip drew at the press.
    source: Option<TabDragSource>,
    strip: Option<Strip>,
    phase: Phase,
}

impl ContentDrag {
    pub(super) fn begin(
        map: &FrameHitMap,
        source: Option<TabDragSource>,
        target: &HitTarget,
        event: MouseEvent,
    ) -> Option<Self> {
        let subject = match target {
            HitTarget::PanelContent(content) => DragSubject::Content(content.clone()),
            HitTarget::PanelTitle(title) => DragSubject::Panel(title.clone()),
            _ => return None,
        };
        let pressed = map.drag_subject_cells(&subject);
        if pressed.is_empty() {
            return None;
        }
        let zones = map.drop_zones().cloned();
        let strip = zones
            .as_ref()
            .zip(source.as_ref())
            .and_then(|(zones, source)| strip(map, zones, source, &subject));
        Some(Self {
            subject,
            pressed,
            origin: (event.column, event.row),
            zones,
            source,
            strip,
            phase: Phase::Pressed {
                activation_cancelled: false,
            },
        })
    }

    /// Whether `map` paints the tab or title and the places for drops as the press found them.
    fn painted_in(&self, map: &FrameHitMap) -> bool {
        map.drag_subject_cells(&self.subject) == self.pressed
            && map.drop_zones() == self.zones.as_ref()
            && self
                .zones
                .as_ref()
                .zip(self.source.as_ref())
                .and_then(|(zones, source)| strip(map, zones, source, &self.subject))
                == self.strip
    }

    fn over_pressed(&self, column: u16, row: u16) -> bool {
        self.pressed.iter().any(|rect| contains(*rect, column, row))
    }

    /// Where a release at `(column, row)` of `map` lands. A surface painted over the places takes
    /// the pointer from them, all but the floating place, which the preview paints on top.
    fn landing(&self, map: &FrameHitMap, column: u16, row: u16) -> Option<Landing> {
        let zones = self.zones.as_ref()?;
        let landing = landing(&self.subject, zones, self.strip.as_ref(), column, row);
        Some(
            if !landing.floats && map.floor(column, row) > zones.stratum {
                Landing::nowhere()
            } else {
                landing
            },
        )
    }

    fn preview(&self) -> Option<ContentDragPreview> {
        let Phase::Dragging(landing) = &self.phase else {
            return None;
        };
        let place = self
            .zones
            .as_ref()
            .and_then(|zones| float_place(&self.subject, zones));
        Some(ContentDragPreview {
            grabbed: self.pressed.clone(),
            float: place.map(|place| (place, landing.floats)),
            outline: landing.outline,
            divide: landing.divide,
            marker: landing.marker,
            hint: landing.hint.clone(),
        })
    }
}

const fn ends(event: MouseEvent) -> bool {
    matches!(event.action, MouseAction::Release)
        && matches!(event.button, MouseButton::Left | MouseButton::None)
}

impl PointerState {
    pub(crate) fn content_drag_preview(&self) -> Option<ContentDragPreview> {
        match &self.gesture {
            Gesture::ContentDrag(drag) => drag.preview(),
            _ => None,
        }
    }

    pub(crate) const fn content_drag_captured(&self) -> bool {
        matches!(self.gesture, Gesture::ContentDrag(_))
    }

    /// Cancels an armed or running drag of a content tab or a Panel's title; its release then
    /// ends it, as a cancelled Tab drag's does.
    pub(crate) fn cancel_content_drag(&mut self) -> bool {
        if matches!(self.gesture, Gesture::ContentDrag(_)) {
            self.gesture = Gesture::TabCancelled;
            true
        } else {
            false
        }
    }

    /// Whether the published frame no longer paints the running drag as its press found it.
    pub(super) fn content_drag_lost(&self, map: &FrameHitMap) -> bool {
        matches!(&self.gesture, Gesture::ContentDrag(drag) if !drag.painted_in(map))
    }

    pub(super) fn begin_content_drag(
        &mut self,
        port: &mut (impl TerminalInputPort + ?Sized),
        target: &HitTarget,
        event: MouseEvent,
    ) -> PointerOutcome {
        if event.action != MouseAction::Press
            || event.button != MouseButton::Left
            || event.mods != Modifiers::NONE
        {
            return PointerOutcome::Ignored;
        }
        let source = port.tab_drag_source();
        let Some(drag) = self
            .map
            .as_ref()
            .and_then(|map| ContentDrag::begin(map, source, target, event))
        else {
            return PointerOutcome::Ignored;
        };
        self.click = None;
        self.wheel.clear();
        self.gesture = Gesture::ContentDrag(drag);
        PointerOutcome::Handled
    }

    pub(super) fn content_drag_event(
        &mut self,
        view: &mut ClientView,
        port: &mut (impl TerminalInputPort + ?Sized),
        event: MouseEvent,
    ) -> PointerOutcome {
        let Gesture::ContentDrag(mut drag) =
            std::mem::replace(&mut self.gesture, Gesture::TabCancelled)
        else {
            return PointerOutcome::Handled;
        };
        let alive = event.mods == Modifiers::NONE
            && port.tab_drag_source() == drag.source
            && self.map.as_ref().is_some_and(|map| drag.painted_in(map));
        if !alive {
            // As a cancelled Tab drag's, the release that ends it does nothing.
            if ends(event) {
                self.gesture = Gesture::Idle;
            }
            return PointerOutcome::TabGestureEnded;
        }
        if ends(event) {
            self.gesture = Gesture::Idle;
            let disposition = match &drag.phase {
                Phase::Pressed {
                    activation_cancelled: false,
                } if drag.over_pressed(event.column, event.row) => match &drag.subject {
                    DragSubject::Content(content) => {
                        port.surface_action(SurfaceAction::PanelContent(content))
                    }
                    DragSubject::Panel(_) => None,
                },
                Phase::Pressed { .. } => None,
                Phase::Dragging(_) => self
                    .map
                    .as_ref()
                    .and_then(|map| drag.landing(map, event.column, event.row))
                    .and_then(|landing| landing.destination)
                    .and_then(|destination| {
                        port.surface_action(SurfaceAction::ContentDrop {
                            subject: &drag.subject,
                            destination: &destination,
                        })
                    }),
            };
            if let Some(disposition) = disposition {
                view.commit_pointer(disposition);
            }
            return PointerOutcome::TabGestureEnded;
        }
        match event.action {
            MouseAction::Motion if event.button == MouseButton::Left => {
                let crossed =
                    drag.origin.0.abs_diff(event.column) >= 2 || drag.origin.1 != event.row;
                let dragging = matches!(drag.phase, Phase::Dragging(_)) || crossed;
                if let Some(landing) = self
                    .map
                    .as_ref()
                    .and_then(|map| drag.landing(map, event.column, event.row))
                    .filter(|_| dragging)
                {
                    drag.phase = Phase::Dragging(landing);
                } else if let Phase::Pressed {
                    activation_cancelled,
                } = &mut drag.phase
                    && !drag
                        .pressed
                        .iter()
                        .any(|rect| contains(*rect, event.column, event.row))
                {
                    *activation_cancelled = true;
                }
                self.gesture = Gesture::ContentDrag(drag);
                PointerOutcome::Handled
            }
            MouseAction::Press => PointerOutcome::TabGestureEnded,
            _ => {
                self.gesture = Gesture::ContentDrag(drag);
                PointerOutcome::Handled
            }
        }
    }
}

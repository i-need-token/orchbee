//! A drag of a Tab or a Panel's title over the sidebar's Workspace rows. A rest of 0.6 s on another
//! Workspace's row shows that Workspace, and the drag goes on there: what it carries lands on the
//! Area of Tabs this window then focuses, and a Tab also on the other Areas of that Workspace's
//! layout, as a drag into another Workspace lands in the GUI. A release on another Workspace's row
//! moves a Tab to the end of that Workspace's first Area, and the row takes the focus color while
//! it would; a Panel's title lands on no row. Esc, a release where nothing lands, and whatever
//! else cancels the drag show again the Area it started in.
//!
//! After a rest showed another Workspace, nothing lands in the Area the drag started in, a Tab
//! makes no new Area or floating window, and a Panel lands only in the Tab the focused Area shows.

use super::content_drag::{self, ends};
use super::{
    Gesture, MouseAction, MouseButton, MouseEvent, PointerOutcome, PointerState, contains,
};
use crate::client_view::{ClientView, Modifiers};
use crate::localization::{ContentDropHint, ContentDropLabel};
use crate::startup_directory::ClientStartupTarget;
use crate::tui_hit_map::tabs::tab_regions;
use crate::tui_hit_map::{
    AreaDrops, AreaRow, AreaRowSlot, ContentDragPreview, DrawnPanelTitle, DropZones, FrameHitMap,
    HitRegionResolution, HitTarget, ShownAreaDrop,
};
use crate::workbench_client::input::{
    CarriedDrop, CarriedFrom, SurfaceAction, TabDragSource, TerminalInputPort,
};
use crate::workbench_projection::ClientContextLocation;
use orchbee_client_exchange::time::Instant;
use orchbee_workbench_protocol::{
    SessionId, WorkbenchTabInsertIndex, WorkbenchTerminalContextId, WorkbenchWorkspaceId,
};
use ratatui::layout::Rect;
use std::time::Duration;

/// How long the pointer rests on a Workspace row before the drag shows that Workspace.
const REST: Duration = Duration::from_millis(600);

/// How long an ended drag goes on asking to show again the Area it started in while this window is
/// busy.
const RETURN: Duration = Duration::from_secs(3);

/// What a drag of a Tab or a Panel's title carries off to another Workspace.
pub(super) struct Carry {
    pub(super) carried: CarriedFrom,
    /// The Session the drag runs in.
    pub(super) session: SessionId,
    /// The Area of Tabs the drag started in.
    pub(super) origin: ClientContextLocation,
    /// A carried Tab is pinned, so it stays among the pinned Tabs where it lands.
    pub(super) pinned: bool,
}

impl Carry {
    /// What the drag of a Panel's title `drag` carries off to another Workspace while it drags.
    fn of_content(drag: &content_drag::ContentDrag) -> Option<Self> {
        let source = drag.source()?;
        Some(Self {
            carried: drag.carried()?,
            session: source.drawn.source.session.clone(),
            origin: source.drawn.location.clone(),
            pinned: false,
        })
    }
}

/// A sidebar Workspace row a drag is over.
pub(super) struct Rest {
    /// Where the pointer is on it.
    at: (u16, u16),
    /// Its cells.
    row: Rect,
    /// The Workspace's first Area of Tabs, which the row stands for.
    target: ClientContextLocation,
    since: Instant,
    /// The rest showed that Workspace, or found it shown, which it does once.
    done: bool,
}

/// The Area of Tabs an ended drag that showed another Workspace shows again, while this window lets
/// it before `until`.
pub(super) struct Return {
    location: ClientContextLocation,
    until: Option<Instant>,
}

/// What a release where the pointer is does with what a carried drag holds, and how the preview
/// shows it.
#[derive(Clone, Debug, Eq, PartialEq)]
struct Landing {
    drop: Option<CarriedDrop>,
    hint: ContentDropHint,
    outline: Option<Rect>,
    divide: Option<Rect>,
    marker: Option<(u16, u16)>,
    /// The Workspace row a release lands on, which takes the focus color.
    row: Option<Rect>,
}

impl Landing {
    const fn nowhere() -> Self {
        Self {
            drop: None,
            hint: ContentDropHint::Nowhere,
            outline: None,
            divide: None,
            marker: None,
            row: None,
        }
    }
}

pub(super) struct CarriedDrag {
    carry: Carry,
    /// The drag as it began, which goes on once a rest has shown again the Area it started in, a
    /// frame paints that Area as its press found it, and this window takes its changes again.
    home: Box<Gesture>,
    /// The Workspace the last rest showed, where what the drag carries lands.
    shown: WorkbenchWorkspaceId,
    /// The last rest showed again the Area the drag started in.
    returning: bool,
    at: (u16, u16),
    landing: Landing,
    /// The landing was found in the frame published last.
    resolved: bool,
}

impl CarriedDrag {
    pub(super) fn preview(&self) -> ContentDragPreview {
        ContentDragPreview {
            grabbed: Vec::new(),
            float: None,
            outline: self.landing.outline,
            divide: self.landing.divide,
            marker: self.landing.marker,
            hint: self.landing.hint.clone(),
            row: self.landing.row,
        }
    }
}

fn workspace(location: &ClientContextLocation) -> Option<&WorkbenchWorkspaceId> {
    match location {
        ClientContextLocation::Workspace { workspace_id, .. } => Some(workspace_id),
        ClientContextLocation::NoWorkspace => None,
    }
}

/// The sidebar Workspace row painted at `(column, row)` of `map`: its cells, and the Session and
/// first Area of the Workspace it stands for on the machine `machine`.
fn row_at(
    map: &FrameHitMap,
    column: u16,
    row: u16,
) -> Option<(
    Rect,
    &crate::machine_picker::Choice,
    &SessionId,
    &ClientContextLocation,
)> {
    let HitRegionResolution::Region(region) = map.hit_region(column, row) else {
        return None;
    };
    let HitTarget::MachineWorkspaceRow { selected, .. } = &region.target else {
        return None;
    };
    let Some(ClientStartupTarget::Context(target)) = &selected.context else {
        return None;
    };
    workspace(&target.location)?;
    Some((
        region.rect,
        &selected.machine,
        &target.session_id,
        &target.location,
    ))
}

/// The row at `(column, row)` of `map` of a Workspace of the Session `session` this window shows:
/// its cells and the Workspace's first Area.
fn workspace_row(
    map: &FrameHitMap,
    view: &ClientView,
    session: &SessionId,
    column: u16,
    row: u16,
) -> Option<(Rect, ClientContextLocation)> {
    let (rect, machine, row_session, location) = row_at(map, column, row)?;
    (machine == &view.machines.current && row_session == session).then(|| (rect, location.clone()))
}

/// The Tab row of the Area this window focuses as `map` painted it for `source`, as a Tab carried
/// in finds its place on it: a Tab Group's name and Tabs stand as one stretch.
fn shown_row(
    map: &FrameHitMap,
    strip: Rect,
    source: &TabDragSource,
    shown_end: Option<usize>,
) -> AreaRow {
    let tabs = &source.tabs;
    let stretch = |index: usize| match tabs.get(index).and_then(|tab| tab.group.as_ref()) {
        Some(group) => {
            let first = tabs
                .iter()
                .position(|tab| tab.group.as_ref() == Some(group))
                .unwrap_or(index);
            let count = tabs[first..]
                .iter()
                .take_while(|tab| tab.group.as_ref() == Some(group))
                .count();
            (first, first + count)
        }
        None => (index, index + 1),
    };
    let mut slots: Vec<AreaRowSlot> = Vec::new();
    for (rect, target) in tab_regions(map) {
        let (HitTarget::Tab(id) | HitTarget::TabGroup { tab: id, .. }) = &target else {
            continue;
        };
        let Some(index) = tabs.iter().position(|tab| &tab.id == id) else {
            continue;
        };
        if rect.y != strip.y {
            continue;
        }
        let (before, after) = stretch(index);
        let (first, last) = (rect.x, rect.right().saturating_sub(1));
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
    AreaRow {
        slots,
        pinned: tabs.iter().take_while(|tab| tab.pinned).count(),
        shown_end,
    }
}

/// A carried Tab joining the Area `area`, whose cells are `frame` with its Tab row `strip` as
/// painted, `painted`: on that row where the pointer is, on the rest right after the Tab it shows.
#[allow(clippy::too_many_arguments)]
fn into_area(
    area: &WorkbenchTerminalContextId,
    frame: Rect,
    strip: Option<Rect>,
    painted: Option<&AreaRow>,
    pinned: bool,
    label: ContentDropLabel,
    column: u16,
    row: u16,
) -> Landing {
    let (index, marker) = match strip.filter(|strip| contains(*strip, column, row)) {
        Some(strip) => {
            let (index, marker) = painted.map_or((None, None), |row| row.place(column, pinned));
            (index, marker.map(|marker| (marker, strip.y)))
        }
        None => (painted.and_then(|row| row.after_shown(pinned)), None),
    };
    let Ok(index) = index.map(WorkbenchTabInsertIndex::new).transpose() else {
        return Landing::nowhere();
    };
    Landing {
        drop: Some(CarriedDrop::Area {
            area: area.clone(),
            index,
        }),
        hint: ContentDropHint::Lands(label),
        outline: marker.is_none().then_some(frame),
        divide: None,
        marker,
        row: None,
    }
}

/// Where a carried Tab from the Area `from` lands at `(column, row)`: the Area this window focuses,
/// `shown`, or another Area of the layout as painted beside it, unless a box painted over them takes
/// the pointer.
#[allow(clippy::too_many_arguments)]
fn tabs_landing(
    map: &FrameHitMap,
    drops: &AreaDrops,
    shown: &ShownAreaDrop,
    from: &WorkbenchTerminalContextId,
    pinned: bool,
    source: Option<&TabDragSource>,
    column: u16,
    row: u16,
) -> Landing {
    let focused = shown.location.terminal_context_id();
    let floor = map.floor(column, row);
    let frame = shown.frame();
    let on_shown = floor <= shown.stratum && contains(frame, column, row);
    if let Some(drop) = drops.areas.iter().find(|drop| {
        !on_shown
            && floor <= drops.stratum
            && Some(&drop.area) != focused
            && contains(drop.frame, column, row)
    }) {
        if &drop.area == from {
            return Landing::nowhere();
        }
        let (strip, _) = crate::tui_layout::area_rows(drop.frame);
        return into_area(
            &drop.area,
            drop.frame,
            Some(strip),
            drop.row.as_ref(),
            pinned,
            ContentDropLabel::IntoArea(drop.name.clone()),
            column,
            row,
        );
    }
    let Some(area) = focused.filter(|area| on_shown && *area != from) else {
        return Landing::nowhere();
    };
    let name = drops
        .areas
        .iter()
        .find(|drop| &drop.area == area)
        .map(|drop| drop.name.clone())
        .unwrap_or_default();
    let painted = shown
        .strip
        .zip(source.filter(|source| {
            map.menu_source.as_ref() == Some(&source.drawn.source)
                && source.drawn.location == shown.location
        }))
        .map(|(strip, source)| shown_row(map, strip, source, shown.shown_end));
    into_area(
        area,
        frame,
        shown.strip,
        painted.as_ref(),
        pinned,
        ContentDropLabel::IntoArea(name),
        column,
        row,
    )
}

/// Where a carried Panel, `subject`, lands at `(column, row)` in the Area this window focuses,
/// `shown`, whose Tab row and shown Tab's Panels take it as they take a drag of a Panel's title
/// there, but no floating window.
fn panel_landing(
    map: &FrameHitMap,
    shown: &ShownAreaDrop,
    subject: &DrawnPanelTitle,
    source: Option<&TabDragSource>,
    column: u16,
    row: u16,
) -> Option<content_drag::Landing> {
    let zones = map.drop_zones().map_or_else(
        || DropZones {
            panels: Vec::new(),
            panel_count: 1,
            zoomed: false,
            lone_float: false,
            strip: shown.strip,
            after_shown: shown.after_shown,
            float: None,
            stratum: shown.stratum,
        },
        |zones| DropZones {
            float: None,
            ..zones.clone()
        },
    );
    if map.floor(column, row) > zones.stratum {
        return None;
    }
    let strip = source
        .filter(|source| source.drawn.location == shown.location)
        .and_then(|source| content_drag::strip(map, &zones, source, subject));
    Some(content_drag::landing(
        subject,
        &zones,
        strip.as_ref(),
        column,
        row,
    ))
}

impl PointerState {
    /// Where a release at `(column, row)` lands what the carried drag `drag` holds, in the frame
    /// published last.
    fn carried_landing(
        &self,
        view: &ClientView,
        source: Option<&TabDragSource>,
        drag: &CarriedDrag,
        column: u16,
        row: u16,
    ) -> Landing {
        let Some(map) = self.map.as_ref() else {
            return Landing::nowhere();
        };
        if let Some((rect, target)) = workspace_row(map, view, &drag.carry.session, column, row) {
            return match (&drag.carry.carried, target.terminal_context_id()) {
                (CarriedFrom::Tabs { .. }, Some(area))
                    if workspace(&target) != workspace(&drag.carry.origin) =>
                {
                    Landing {
                        drop: Some(CarriedDrop::Area {
                            area: area.clone(),
                            index: None,
                        }),
                        hint: ContentDropHint::Lands(ContentDropLabel::IntoWorkspace),
                        row: Some(rect),
                        ..Landing::nowhere()
                    }
                }
                _ => Landing::nowhere(),
            };
        }
        let Some(drops) = map.area_drops() else {
            return Landing::nowhere();
        };
        let Some(shown) = drops
            .shown
            .as_ref()
            .filter(|shown| workspace(&shown.location) == Some(&drag.shown))
        else {
            return Landing::nowhere();
        };
        match &drag.carry.carried {
            CarriedFrom::Tabs { from, .. } => tabs_landing(
                map,
                drops,
                shown,
                from,
                drag.carry.pinned,
                source,
                column,
                row,
            ),
            CarriedFrom::Panel { from, tab, panel } => {
                let Some(area) = shown
                    .location
                    .terminal_context_id()
                    .filter(|area| *area != from)
                else {
                    return Landing::nowhere();
                };
                let subject = DrawnPanelTitle {
                    tab: tab.clone(),
                    panel: panel.clone(),
                };
                panel_landing(map, shown, &subject, source, column, row).map_or_else(
                    Landing::nowhere,
                    |landing| Landing {
                        drop: landing.destination.map(|destination| CarriedDrop::Shown {
                            area: area.clone(),
                            destination,
                        }),
                        hint: landing.hint,
                        outline: landing.outline,
                        divide: landing.divide,
                        marker: landing.marker,
                        row: None,
                    },
                )
            }
        }
    }

    /// The Session of the running drag, while it may carry what it holds to another Workspace.
    fn carrying_session(&self) -> Option<SessionId> {
        match &self.gesture {
            Gesture::Tab(drag) => drag.carry().map(|carry| carry.session),
            Gesture::ContentDrag(drag) => Carry::of_content(drag).map(|carry| carry.session),
            Gesture::Carried(drag) => Some(drag.carry.session.clone()),
            _ => None,
        }
    }

    /// Follows the pointer of a drag that may carry what it holds to another Workspace onto, along
    /// and off the sidebar's Workspace rows.
    pub(super) fn note_sidebar_rest(
        &mut self,
        view: &ClientView,
        column: u16,
        row: u16,
        now: Instant,
    ) {
        let over = self
            .carrying_session()
            .zip(self.map.as_ref())
            .and_then(|(session, map)| workspace_row(map, view, &session, column, row));
        self.sidebar_rest = match (over, self.sidebar_rest.take()) {
            (Some((rect, target)), Some(rest)) if rest.target == target => Some(Rest {
                at: (column, row),
                row: rect,
                ..rest
            }),
            (Some((rect, target)), _) => Some(Rest {
                at: (column, row),
                row: rect,
                target,
                since: now,
                done: false,
            }),
            (None, _) => None,
        };
    }

    /// The cells of the sidebar row the pointer rests on, while a release there moves the Tab the
    /// drag of `carry` holds to another Workspace.
    pub(super) fn rested_row_drop(&self, carry: &Carry) -> Option<Rect> {
        let rest = self.sidebar_rest.as_ref()?;
        (matches!(carry.carried, CarriedFrom::Tabs { .. })
            && workspace(&rest.target) != workspace(&carry.origin))
        .then_some(rest.row)
    }

    /// The other Workspace whose sidebar row is at `(column, row)`, with the row's cells, and its
    /// first Area, where a Tab the drag of `carry` holds lands on release.
    pub(super) fn workspace_row_drop(
        &self,
        view: &ClientView,
        carry: &Carry,
        column: u16,
        row: u16,
    ) -> Option<(Rect, WorkbenchTerminalContextId)> {
        let CarriedFrom::Tabs { .. } = &carry.carried else {
            return None;
        };
        let (rect, target) = workspace_row(self.map.as_ref()?, view, &carry.session, column, row)?;
        if workspace(&target) == workspace(&carry.origin) {
            return None;
        }
        Some((rect, target.terminal_context_id()?.clone()))
    }

    /// A newly published frame: a rest whose row moved out from under the pointer ends, and a
    /// carried drag finds again where it lands.
    pub(super) fn publish_sidebar_drop(&mut self, map: &FrameHitMap) {
        if let Some(rest) = &mut self.sidebar_rest {
            match row_at(map, rest.at.0, rest.at.1) {
                Some((rect, _, _, location)) if location == &rest.target => rest.row = rect,
                _ => self.sidebar_rest = None,
            }
        }
        if let Gesture::Carried(drag) = &mut self.gesture {
            drag.resolved = false;
        }
    }

    /// Back in the Area it started in, a carried drag goes on as it began, every place it could
    /// take there taking it again; true when it does. Its first frame there comes before the switch
    /// has settled, and until then this window takes no change to its Tabs.
    pub(super) fn go_on_as_begun(&mut self, port: &mut (impl TerminalInputPort + ?Sized)) -> bool {
        let Gesture::Carried(drag) = &self.gesture else {
            return false;
        };
        let Some(map) = self.map.as_ref().filter(|_| drag.returning) else {
            return false;
        };
        let source = match &*drag.home {
            Gesture::Tab(home) if home.painted_in(map) => Some(&home.source),
            Gesture::ContentDrag(home) if home.painted_in(map) => home.source(),
            _ => None,
        };
        if source.is_none() || port.tab_drag_source().as_ref() != source {
            return false;
        }
        if let Some(drag) = self.take_carried() {
            self.gesture = *drag.home;
        }
        true
    }

    /// Takes a drag carried on to another Workspace out of the gesture.
    pub(super) fn take_carried(&mut self) -> Option<CarriedDrag> {
        match std::mem::replace(&mut self.gesture, Gesture::Idle) {
            Gesture::Carried(mut drag) => {
                drag.resolved = false;
                Some(drag)
            }
            gesture => {
                self.gesture = gesture;
                None
            }
        }
    }

    /// Ends a drag carried on to another Workspace without a move: this window shows again the
    /// Area it started in.
    pub(super) fn end_carried(&mut self, drag: CarriedDrag) {
        self.sidebar_rest = None;
        self.drag_return = Some(Return {
            location: drag.carry.origin,
            until: None,
        });
    }

    /// Shows the Workspace a drag has rested on long enough, shows again the Area an ended drag
    /// started in, and finds where a carried drag lands in a new frame; true when what shows
    /// changed.
    pub(super) fn tick_sidebar_drop(
        &mut self,
        view: &ClientView,
        port: &mut (impl TerminalInputPort + ?Sized),
        now: Instant,
    ) -> bool {
        if !matches!(
            self.gesture,
            Gesture::Tab(_) | Gesture::ContentDrag(_) | Gesture::Carried(_)
        ) {
            self.sidebar_rest = None;
            return self.return_after_drag(view, port, now);
        }
        // A drag started meanwhile keeps the Workspace it started in.
        self.drag_return = None;
        let mut changed = self.go_on_as_begun(port);
        changed |= self.show_rested_workspace(view, port, now);
        if let Gesture::Carried(drag) = &self.gesture
            && !drag.resolved
        {
            let source = port.tab_drag_source();
            let landing = self.carried_landing(view, source.as_ref(), drag, drag.at.0, drag.at.1);
            if let Gesture::Carried(drag) = &mut self.gesture {
                changed |= drag.landing != landing;
                drag.landing = landing;
                drag.resolved = true;
            }
        }
        changed
    }

    /// Shows the Workspace whose row the running drag has rested on for [`REST`], unless this
    /// window shows it already: a drag that stands as its press found it goes on there, carried.
    fn show_rested_workspace(
        &mut self,
        view: &ClientView,
        port: &mut (impl TerminalInputPort + ?Sized),
        now: Instant,
    ) -> bool {
        let Some(rest) = self
            .sidebar_rest
            .as_mut()
            .filter(|rest| !rest.done && now.saturating_duration_since(rest.since) >= REST)
        else {
            return false;
        };
        let Some(target) = workspace(&rest.target).cloned() else {
            return false;
        };
        let at = rest.at;
        let shown = view
            .machines
            .current_context
            .as_ref()
            .and_then(|context| workspace(&context.location));
        if shown == Some(&target) {
            rest.done = true;
            return false;
        }
        let carry = match &self.gesture {
            Gesture::Tab(drag) => {
                let current = port.tab_drag_source();
                drag.carry()
                    .filter(|_| current.as_ref() == Some(&drag.source))
            }
            Gesture::ContentDrag(drag) => {
                let current = port.tab_drag_source();
                Carry::of_content(drag).filter(|_| current.as_ref() == drag.source())
            }
            _ => None,
        };
        // A rest on the Workspace the drag started in shows again the very Area it started in.
        let origin = match (&self.gesture, &carry) {
            (Gesture::Carried(drag), _) => &drag.carry.origin,
            (_, Some(carry)) => &carry.origin,
            (_, None) => return false,
        };
        let returning = workspace(origin) == Some(&target);
        let location = if returning {
            origin.clone()
        } else {
            rest.target.clone()
        };
        // A window busy with another change refuses; the rest asks again on the next tick.
        if port
            .surface_action(SurfaceAction::DragShow(&location))
            .is_none()
        {
            return false;
        }
        if let Some(rest) = &mut self.sidebar_rest {
            rest.done = true;
        }
        match (&mut self.gesture, carry) {
            (Gesture::Carried(drag), _) => {
                drag.shown = target;
                drag.returning = returning;
                drag.landing = Landing::nowhere();
                drag.resolved = false;
            }
            (_, Some(carry)) => {
                let home = std::mem::replace(&mut self.gesture, Gesture::Idle);
                self.gesture = Gesture::Carried(CarriedDrag {
                    carry,
                    home: Box::new(home),
                    shown: target,
                    returning: false,
                    at,
                    landing: Landing::nowhere(),
                    resolved: false,
                });
            }
            (_, None) => {}
        }
        true
    }

    /// Shows again the Area an ended drag started in, until this window shows it or [`RETURN`]
    /// passes.
    fn return_after_drag(
        &mut self,
        view: &ClientView,
        port: &mut (impl TerminalInputPort + ?Sized),
        now: Instant,
    ) -> bool {
        let Some(back) = self.drag_return.as_mut() else {
            return false;
        };
        let until = *back.until.get_or_insert(now + RETURN);
        if now > until
            || view
                .machines
                .current_context
                .as_ref()
                .is_some_and(|context| context.location == back.location)
        {
            self.drag_return = None;
            return false;
        }
        if port
            .surface_action(SurfaceAction::DragShow(&back.location))
            .is_some()
        {
            self.drag_return = None;
            return true;
        }
        false
    }

    pub(super) fn carried_event(
        &mut self,
        view: &mut ClientView,
        port: &mut (impl TerminalInputPort + ?Sized),
        now: Instant,
        event: MouseEvent,
    ) -> PointerOutcome {
        let Gesture::Carried(mut drag) =
            std::mem::replace(&mut self.gesture, Gesture::TabCancelled)
        else {
            return PointerOutcome::Handled;
        };
        if event.mods != Modifiers::NONE {
            self.end_carried(drag);
            if ends(event) {
                self.gesture = Gesture::Idle;
            }
            return PointerOutcome::TabGestureEnded;
        }
        if ends(event) {
            self.gesture = Gesture::Idle;
            self.sidebar_rest = None;
            let source = port.tab_drag_source();
            let landing =
                self.carried_landing(view, source.as_ref(), &drag, event.column, event.row);
            let moved = landing.drop.as_ref().and_then(|drop| {
                port.surface_action(SurfaceAction::CarriedDrop {
                    carried: &drag.carry.carried,
                    drop,
                })
            });
            match moved {
                Some(disposition) => view.commit_pointer(disposition),
                None => self.end_carried(drag),
            }
            return PointerOutcome::TabGestureEnded;
        }
        match event.action {
            MouseAction::Motion if event.button == MouseButton::Left => {
                let source = port.tab_drag_source();
                drag.at = (event.column, event.row);
                drag.landing =
                    self.carried_landing(view, source.as_ref(), &drag, event.column, event.row);
                drag.resolved = self.map.is_some();
                self.gesture = Gesture::Carried(drag);
                self.note_sidebar_rest(view, event.column, event.row, now);
                PointerOutcome::Handled
            }
            MouseAction::Press => {
                self.end_carried(drag);
                PointerOutcome::TabGestureEnded
            }
            _ => {
                self.gesture = Gesture::Carried(drag);
                PointerOutcome::Handled
            }
        }
    }
}

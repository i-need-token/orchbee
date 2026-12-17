//! A bounded independent projection/control lane: the Driver, and the port through which it
//! starts each popup's run. Canonical Pane state is never modified.

// module-layer: workflow

use crate::{
    terminal_events::{
        DecodedItem, DecodedKind, MouseAction, MouseButton, MouseEvent, PaneEncode, PaneMouseEvent,
        encode_cursor_arrows, encode_pane_report,
    },
    terminal_projection::TerminalProjection,
};
use orchbee_client_exchange::time::Instant;
use orchbee_client_server_protocol::{ControlInput, Geometry, PasteContent};
use orchbee_terminal_protocol::MouseTracking;
use orchbee_workbench_protocol::{
    ClientViewCompletionOutcome, ClientViewControlReason as Reason, PluginPopupSize,
    PluginPopupSpec, SessionId, WorkbenchRequestId,
};
use ratatui::layout::Rect;
use std::{
    collections::VecDeque,
    io,
    rc::Rc,
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
};

#[derive(Clone)]
pub enum PopupSpec {
    Configured(Box<orchbee_workbench_protocol::ConfiguredCommandPopupSpec>),
    Plugin(Box<PluginPopupSpec>),
}
impl PopupSpec {
    fn width(&self) -> Option<PluginPopupSize> {
        match self {
            Self::Configured(spec) => spec.width,
            Self::Plugin(spec) => spec.width,
        }
    }
    fn height(&self) -> Option<PluginPopupSize> {
        match self {
            Self::Configured(spec) => spec.height,
            Self::Plugin(spec) => spec.height,
        }
    }
    fn title(&self) -> String {
        match self {
            Self::Configured(_) => String::new(),
            Self::Plugin(spec) => spec.selector.entrypoint_id.clone(),
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Phase {
    Opening,
    Active,
    Closing,
    Closed,
    Refused(Reason),
    Failed(Reason),
}
#[derive(Clone)]
pub struct Latest {
    pub serial: u64,
    pub phase: Phase,
    pub title: String,
    pub projection: Option<Arc<TerminalProjection>>,
    pub geometry: Geometry,
}
pub enum Input {
    Bytes(ControlInput),
    Paste(PasteContent),
}

/// Input on its way to a popup's terminal, in order. The Driver adds it without waiting, and the
/// run takes one input per turn.
#[derive(Clone, Default)]
pub struct InputQueue(Arc<Mutex<VecDeque<Input>>>);

impl InputQueue {
    /// How many inputs may wait.
    const BOUND: usize = 16;

    /// Adds `input`, or returns `false` when too much waits. Keys that wait together become one
    /// input, so a burst neither fills the queue nor falls behind; only a lone Esc takes none
    /// after it, because a program reads Esc with a key behind it as Alt and that key.
    fn add(&self, input: Input) -> bool {
        let Ok(mut waiting) = self.0.lock() else {
            return false;
        };
        if let (Some(Input::Bytes(last)), Input::Bytes(next)) = (waiting.back_mut(), &input)
            && !last.as_bytes().ends_with(b"\x1b")
            && let Ok(joined) = ControlInput::new([last.as_bytes(), next.as_bytes()].concat())
        {
            *last = joined;
            return true;
        }
        if waiting.len() == Self::BOUND {
            return false;
        }
        waiting.push_back(input);
        true
    }

    /// The next input, if one waits.
    pub fn take(&self) -> Option<Input> {
        self.0.lock().ok()?.pop_front()
    }
}

/// What one popup's run shares with the Driver that starts it.
pub struct PopupLaunch {
    pub session: SessionId,
    pub id: WorkbenchRequestId,
    pub spec: PopupSpec,
    /// The geometry the popup opens at.
    pub geometry: Geometry,
    /// Where the run publishes the popup's phase, title and projection.
    pub output: Arc<Mutex<Latest>>,
    /// The geometry the Driver last asked for, which the run follows.
    pub desired: Arc<Mutex<Geometry>>,
    /// Set once the Driver asks the popup to close.
    pub close: Arc<AtomicBool>,
    /// Input for the popup's terminal.
    pub input: InputQueue,
}

/// Starts the runs that open, project and close popups on the Session's Server.
pub trait PopupOrigin {
    /// Starts the run `launch` describes; the run publishes into `launch`'s output until it ends.
    fn popup_run(&self, launch: PopupLaunch) -> io::Result<Box<dyn PopupRun>>;
}

/// One popup's run, under way on its own.
pub trait PopupRun {
    /// Asks the run to stop without waiting.
    fn interrupt(&mut self);
    /// Waits for the run to end.
    fn join(&mut self);
    /// Process exit: observes the run's end against the shared deadline.
    fn join_before(&mut self, deadline: Instant) -> io::Result<()>;
}

struct Lane {
    input: InputQueue,
    latest: Arc<Mutex<Latest>>,
    resize: Arc<Mutex<Geometry>>,
    closing: Arc<AtomicBool>,
    run: Box<dyn PopupRun>,
}
impl Lane {
    fn interrupt(&mut self) {
        self.run.interrupt();
    }
    /// Joins the interrupted run; only Client retirement waits here.
    fn close(mut self) {
        self.interrupt();
        self.run.join();
    }
}
impl Drop for Lane {
    fn drop(&mut self) {
        // Only close and the exit deadline wait; an unfinished run is detached here.
        self.interrupt();
    }
}

pub(crate) struct PopupView<'a> {
    pub(crate) id: &'a WorkbenchRequestId,
    pub(crate) title: &'a str,
    pub(crate) projection: Option<&'a TerminalProjection>,
    pub(crate) width: Option<PluginPopupSize>,
    pub(crate) height: Option<PluginPopupSize>,
    pub(crate) closing: bool,
}

/// Exact independent-popup incarnation that painted one native close action.
///
/// Popup request IDs are unique opening identities. The close owner still
/// revalidates this witness against the current captured lane on release, so
/// a late click can never migrate to a replacement popup.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct DrawnPopupClose(WorkbenchRequestId);

impl DrawnPopupClose {
    pub(crate) const fn id(&self) -> &WorkbenchRequestId {
        &self.0
    }
}

impl PopupView<'_> {
    pub(crate) fn close_target(&self) -> DrawnPopupClose {
        DrawnPopupClose(self.id.clone())
    }
}

/// Current exclusive-input identity for the independent popup.
///
/// Opening and closing popups still capture input, but only an exact active
/// projection may forward semantic input to the popup terminal.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PopupInputContext {
    id: WorkbenchRequestId,
    interactive: bool,
}

impl PopupInputContext {
    #[cfg(test)]
    pub(crate) fn for_test(id: WorkbenchRequestId, interactive: bool) -> Self {
        Self { id, interactive }
    }

    pub(crate) fn id(&self) -> &WorkbenchRequestId {
        &self.id
    }

    pub(crate) const fn interactive(&self) -> bool {
        self.interactive
    }
}

/// The cells a popup may cover, which its size is a share of, and the cells of the Panel it opens
/// over, on whose middle it centers as far as it stays within the cells it may cover.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub struct PopupSurface {
    pub area: Rect,
    pub over: Rect,
}

impl From<Rect> for PopupSurface {
    /// A popup centered on all of `area`.
    fn from(area: Rect) -> Self {
        Self { area, over: area }
    }
}

/// The outer and inner cells of a popup of `width` and `height` on `surface`: a share of its cells
/// centered on the Panel it opens over and kept within them; `None` while they are too small.
pub(crate) fn resolve_geometry(
    width: Option<PluginPopupSize>,
    height: Option<PluginPopupSize>,
    surface: impl Into<PopupSurface>,
) -> Option<(Rect, Rect)> {
    let PopupSurface { area, over } = surface.into();
    if area.width < 6 || area.height < 4 {
        return None;
    }
    let dimension = |size: Option<PluginPopupSize>, available: u16, minimum| {
        let value = match size {
            Some(PluginPopupSize::Cells(value)) => value,
            Some(PluginPopupSize::Percent(percent)) => {
                (u32::from(available) * u32::from(percent) / 100) as u16
            }
            None => available / 2,
        };
        value.clamp(minimum, available)
    };
    let width = dimension(width, area.width, 6);
    let height = dimension(height, area.height, 4);
    // Centered on the Panel, then moved back within the area where it would cross its edge.
    let place = |start: u16, length: u16, over: (u16, u16), size: u16| {
        let centered = i32::from(over.0) + (i32::from(over.1) - i32::from(size)) / 2;
        let last = i32::from(start) + i32::from(length - size);
        u16::try_from(centered.clamp(i32::from(start), last)).unwrap_or(start)
    };
    let outer = Rect::new(
        place(area.x, area.width, (over.x, over.width), width),
        place(area.y, area.height, (over.y, over.height), height),
        width,
        height,
    );
    Some((
        outer,
        Rect::new(outer.x + 1, outer.y + 1, width - 2, height - 2),
    ))
}

#[derive(Default)]
pub(crate) struct Driver {
    origin: Option<Rc<dyn PopupOrigin>>,
    lane: Option<Lane>,
    id: Option<WorkbenchRequestId>,
    spec: Option<PopupSpec>,
    latest: Option<Latest>,
    surface: Option<(PopupSurface, u16, u16)>,
    close_had_popup: bool,
    last_mouse_cell: Option<(u16, u16)>,
    mouse_pressed: bool,
}
impl Driver {
    pub(crate) fn set_origin(&mut self, origin: Rc<dyn PopupOrigin>) {
        self.shutdown();
        self.origin = Some(origin);
    }
    /// Process exit: asks the popup run to stop without waiting.
    pub(crate) fn request_stop(&mut self) {
        if let Some(lane) = &mut self.lane {
            lane.interrupt();
        }
    }
    /// Process exit: observes the popup run's end against the shared deadline.
    pub(crate) fn stop_before(&mut self, deadline: Instant) -> std::io::Result<()> {
        self.lane.as_mut().map_or(Ok(()), |lane| {
            lane.interrupt();
            lane.run.join_before(deadline)
        })
    }
    pub(crate) fn shutdown(&mut self) {
        if let Some(lane) = self.lane.take() {
            lane.close();
        }
        self.latest = None;
        self.id = None;
        self.spec = None;
        self.origin = None;
        self.surface = None;
        self.mouse_pressed = false;
        self.last_mouse_cell = None;
    }
    /// Whether the last popup ended without a known close or refusal.
    pub(crate) fn failed(&self) -> bool {
        self.latest
            .as_ref()
            .is_some_and(|latest| matches!(latest.phase, Phase::Failed(_)))
    }
    pub(crate) fn identity(&self) -> Option<&WorkbenchRequestId> {
        self.captured().then_some(self.id.as_ref()).flatten()
    }
    /// Whether a popup is open, from its opening until its run ends for any reason.
    pub(crate) fn captured(&self) -> bool {
        self.latest.as_ref().is_some_and(|latest| {
            matches!(
                latest.phase,
                Phase::Opening | Phase::Active | Phase::Closing
            )
        })
    }
    pub(crate) fn input_context(&self) -> Option<PopupInputContext> {
        if !self.captured() {
            return None;
        }
        Some(PopupInputContext {
            id: self.id.clone()?,
            interactive: self.input_ready(),
        })
    }
    pub(crate) fn observe_surface(&mut self, surface: impl Into<PopupSurface>, pixels: (u16, u16)) {
        let previous = self.surface;
        let surface = surface.into();
        self.surface = Some((surface, pixels.0, pixels.1));
        if previous != self.surface {
            self.last_mouse_cell = None;
            self.mouse_pressed = false;
        }
        if let (Some(lane), Some((_, inner))) = (
            &self.lane,
            self.spec
                .as_ref()
                .and_then(|spec| resolve_geometry(spec.width(), spec.height(), surface)),
        ) && let Ok(geometry) = Geometry::new(inner.width, inner.height, pixels.0, pixels.1)
            && let Ok(mut desired) = lane.resize.lock()
        {
            *desired = geometry;
        }
    }
    pub(crate) fn begin_open(
        &mut self,
        session: SessionId,
        id: WorkbenchRequestId,
        spec: PluginPopupSpec,
    ) -> Result<(), Reason> {
        self.begin_spec(session, id, PopupSpec::Plugin(Box::new(spec)))
    }
    pub(crate) fn begin_configured(
        &mut self,
        session: SessionId,
        id: WorkbenchRequestId,
        spec: orchbee_workbench_protocol::ConfiguredCommandPopupSpec,
    ) -> Result<(), Reason> {
        spec.validate().map_err(|_| Reason::StaleView)?;
        self.begin_spec(session, id, PopupSpec::Configured(Box::new(spec)))
    }
    fn begin_spec(
        &mut self,
        session: SessionId,
        id: WorkbenchRequestId,
        spec: PopupSpec,
    ) -> Result<(), Reason> {
        if self.captured() {
            return Err(Reason::ModalOpen);
        }
        let origin = self.origin.clone().ok_or(Reason::ProjectionUnavailable)?;
        let (surface, width, height) = self.surface.ok_or(Reason::InsufficientSpace)?;
        let (_, inner) = resolve_geometry(spec.width(), spec.height(), surface)
            .ok_or(Reason::InsufficientSpace)?;
        let geometry = Geometry::new(inner.width, inner.height, width, height)
            .map_err(|_| Reason::InsufficientSpace)?;
        self.lane.take();
        let latest = Arc::new(Mutex::new(Latest {
            serial: 1,
            phase: Phase::Opening,
            title: spec.title(),
            projection: None,
            geometry,
        }));
        let resize = Arc::new(Mutex::new(geometry));
        let closing = Arc::new(AtomicBool::new(false));
        let input = InputQueue::default();
        let run = origin
            .popup_run(PopupLaunch {
                session,
                id: id.clone(),
                spec: spec.clone(),
                geometry,
                output: Arc::clone(&latest),
                desired: Arc::clone(&resize),
                close: Arc::clone(&closing),
                input: input.clone(),
            })
            .map_err(|_| Reason::Busy)?;
        self.latest = latest.lock().ok().map(|latest| latest.clone());
        self.id = Some(id);
        self.spec = Some(spec);
        self.close_had_popup = false;
        self.last_mouse_cell = None;
        self.mouse_pressed = false;
        self.lane = Some(Lane {
            input,
            latest,
            resize,
            closing,
            run,
        });
        Ok(())
    }
    pub(crate) fn begin_close(&mut self) -> bool {
        self.close_had_popup = self.captured();
        if let Some(lane) = &self.lane
            && self.captured()
        {
            lane.closing.store(true, Ordering::Release);
            if let Some(latest) = &mut self.latest {
                latest.phase = Phase::Closing;
            }
            return true;
        }
        false
    }
    pub(crate) fn activate_drawn_close(&mut self, target: &DrawnPopupClose) -> bool {
        if self.identity() != Some(target.id())
            || !self
                .latest
                .as_ref()
                .is_some_and(|latest| matches!(latest.phase, Phase::Opening | Phase::Active))
        {
            return false;
        }
        self.begin_close()
    }
    pub(crate) fn tick(&mut self) -> bool {
        let Some(lane) = &self.lane else {
            return false;
        };
        let Ok(latest) = lane.latest.try_lock() else {
            return false;
        };
        if self
            .latest
            .as_ref()
            .is_some_and(|current| current.serial == latest.serial)
        {
            return false;
        }
        let mut current = latest.clone();
        if lane.closing.load(Ordering::Acquire)
            && matches!(current.phase, Phase::Opening | Phase::Active)
        {
            current.phase = Phase::Closing;
        }
        self.latest = Some(current);
        true
    }
    pub(crate) fn completion(
        &self,
        operation: &WorkbenchRequestId,
        open: bool,
    ) -> Option<ClientViewCompletionOutcome> {
        // A close found no popup, however the last one ended.
        if !open && !self.close_had_popup {
            return Some(ClientViewCompletionOutcome::PopupClosed { had_popup: false });
        }
        let latest = self.latest.as_ref()?;
        match latest.phase {
            Phase::Active
                if open
                    && self.id.as_ref() == Some(operation)
                    && latest
                        .projection
                        .as_ref()
                        .is_some_and(|p| p.frame().is_some()) =>
            {
                Some(ClientViewCompletionOutcome::PopupOpened {
                    popup_id: operation.clone(),
                })
            }
            Phase::Closed if !open => {
                Some(ClientViewCompletionOutcome::PopupClosed { had_popup: true })
            }
            Phase::Closed if open => Some(ClientViewCompletionOutcome::Incomplete {
                reason: Reason::Interrupted,
            }),
            Phase::Failed(reason) | Phase::Refused(reason) => {
                Some(ClientViewCompletionOutcome::Incomplete { reason })
            }
            _ => None,
        }
    }
    pub(crate) fn view(&self) -> Option<PopupView<'_>> {
        if !self.captured() {
            return None;
        }
        let latest = self.latest.as_ref()?;
        let spec = self.spec.as_ref()?;
        Some(PopupView {
            id: self.id.as_ref()?,
            title: &latest.title,
            projection: self
                .input_ready()
                .then_some(latest.projection.as_deref())
                .flatten(),
            width: spec.width(),
            height: spec.height(),
            closing: latest.phase == Phase::Closing,
        })
    }
    pub(crate) fn input(&mut self, id: &WorkbenchRequestId, item: &DecodedItem) {
        if self.identity() != Some(id) || !self.input_ready() {
            return;
        }
        let input = match &item.kind {
            DecodedKind::Paste { text } if !text.is_empty() => {
                PasteContent::new(text.as_bytes().to_vec())
                    .ok()
                    .map(Input::Paste)
            }
            DecodedKind::Key(key) if key.kind != crate::client_view::KeyKind::Release => {
                ControlInput::new(item.raw.to_vec()).ok().map(Input::Bytes)
            }
            DecodedKind::Nondecision => ControlInput::new(item.raw.to_vec()).ok().map(Input::Bytes),
            _ => None,
        };
        if let Some(input) = input {
            self.enqueue(input);
        }
    }
    fn input_ready(&self) -> bool {
        let Some(latest) = &self.latest else {
            return false;
        };
        if self
            .lane
            .as_ref()
            .is_none_or(|lane| lane.closing.load(Ordering::Acquire))
            || latest.phase != Phase::Active
            || latest
                .projection
                .as_ref()
                .is_none_or(|p| p.frame().is_none())
        {
            return false;
        }
        let Some((surface, width, height)) = self.surface else {
            return false;
        };
        self.spec
            .as_ref()
            .and_then(|spec| resolve_geometry(spec.width(), spec.height(), surface))
            .and_then(|(_, inner)| Geometry::new(inner.width, inner.height, width, height).ok())
            == Some(latest.geometry)
    }
    fn enqueue(&mut self, input: Input) {
        if !self.lane.as_ref().is_some_and(|lane| lane.input.add(input)) {
            self.begin_close();
        }
    }
    pub(crate) fn mouse(&mut self, id: &WorkbenchRequestId, content: Rect, event: MouseEvent) {
        if self.id.as_ref() != Some(id) {
            return;
        }
        if !self.input_ready() {
            return;
        }
        let Some((surface, _, _)) = self.surface else {
            return;
        };
        let Some((_, inner)) = self
            .spec
            .as_ref()
            .and_then(|spec| resolve_geometry(spec.width(), spec.height(), surface))
        else {
            return;
        };
        if content != inner {
            return;
        }
        let Some(frame) = self
            .latest
            .as_ref()
            .and_then(|latest| latest.projection.as_ref())
            .and_then(|projection| projection.frame())
        else {
            return;
        };
        let tracking = frame.interaction.mouse_tracking();
        let format = frame.interaction.mouse_format();
        let alternate = frame.alternate_screen;
        let application = frame.interaction.application_cursor_keys();
        let local = PaneMouseEvent {
            action: event.action,
            button: Some(event.button),
            mods: event.mods,
            column: i32::from(event.column) - i32::from(content.x),
            row: i32::from(event.row) - i32::from(content.y),
        };
        if let PaneEncode::Bytes(bytes) = encode_pane_report(
            &local,
            tracking,
            format,
            (content.width, content.height),
            self.mouse_pressed,
            &mut self.last_mouse_cell,
        ) {
            if let Ok(bytes) = ControlInput::new(bytes) {
                self.enqueue(Input::Bytes(bytes));
            }
        } else if tracking == MouseTracking::None
            && alternate
            && event.action == MouseAction::Press
            && matches!(event.button, MouseButton::WheelUp | MouseButton::WheelDown)
            && let Ok(bytes) = ControlInput::new(encode_cursor_arrows(
                event.button == MouseButton::WheelUp,
                3,
                application,
            ))
        {
            self.enqueue(Input::Bytes(bytes));
        }
        if matches!(
            event.button,
            MouseButton::Left | MouseButton::Middle | MouseButton::Right | MouseButton::Extended(_)
        ) {
            self.mouse_pressed = event.action != MouseAction::Release;
        }
    }
}

#[cfg(any(test, feature = "test-support"))]
pub mod test_support;
#[cfg(test)]
mod tests;

//! UI-owned remote navigation. The lane transports observations; only this owner advances UI steps.
use super::WorkbenchClientUi;
use crate::time::Clock;
use orchbee_client_exchange::time::Instant;
use orchbee_workbench_protocol::{
    ClientLayoutAdjustment, ClientViewCompletion, ClientViewCompletionOutcome, ClientViewControl,
    ClientViewControlReason as Reason, ClientViewIntent, ClientViewObservation, ClientViewSequence,
};
use std::{rc::Rc, time::Duration};

mod adjustment;
mod desktop;
mod local_resize;
use crate::workbench_client::client_control::{ClientControlLane, ClientControlOrigin, Sample};
use adjustment::SharedAdjustment;
pub use local_resize::LocalResizeFeedback;
use local_resize::{LocalResizePending, ReleasedDivider, UnlandedDrafts};

/// How long this window waits after a lane ended before it opens another.
const REOPEN_PAUSE: Duration = Duration::from_secs(2);

#[derive(Default)]
enum FocusModes {
    #[default]
    Unprepared,
    Exiting,
    Finished,
}

#[derive(Debug, PartialEq)]
enum ModeStep {
    Prepare,
    Wait,
    Navigate,
    Interrupted,
}

impl FocusModes {
    fn decide(&self, shell_mode: bool, dialog: bool, history: bool) -> ModeStep {
        match self {
            Self::Unprepared => ModeStep::Prepare,
            _ if shell_mode || dialog => ModeStep::Interrupted,
            Self::Exiting if history => ModeStep::Wait,
            Self::Finished if history => ModeStep::Interrupted,
            _ => ModeStep::Navigate,
        }
    }
}

#[derive(Default)]
pub(in crate::workbench_client) struct StepProgress {
    pub(in crate::workbench_client) refresh_requested: bool,
    pub(in crate::workbench_client) overlay_registered: bool,
    pub(in crate::workbench_client) context_attempted: bool,
    pub(in crate::workbench_client) tab_attempted: bool,
    pub(in crate::workbench_client) had_effect: bool,
    pub(in crate::workbench_client) toggle_origin: Option<bool>,
    /// This step's wait for a background read paused further background reads.
    pub(super) reads_yielded: bool,
    focus_modes: FocusModes,
}
pub(in crate::workbench_client) enum ControlStep {
    Waiting,
    Changed,
    Observed,
    ZoomUnchanged,
    Failed(Reason),
    Completed(ClientViewCompletionOutcome),
}
enum Execution {
    Popup {
        target: ClientViewControl,
    },
    Navigation {
        target: ClientViewControl,
        progress: StepProgress,
    },
    Adjustment(SharedAdjustment),
}
impl Execution {
    fn focus_target(&self) -> Option<&ClientViewControl> {
        match self {
            Self::Navigation { target, .. }
                if matches!(
                    target.intent,
                    ClientViewIntent::Context { .. }
                        | ClientViewIntent::Tab { .. }
                        | ClientViewIntent::Panel { .. }
                        | ClientViewIntent::AgentFocus { .. }
                        | ClientViewIntent::TerminalFocus { .. }
                        | ClientViewIntent::ContentFocus { .. }
                ) =>
            {
                Some(target)
            }
            // This handler implements its own ClientView intent subset; other intents belong to their feature handlers.
            _ => None,
        }
    }
    fn had_effect(&self) -> bool {
        match self {
            Self::Popup { .. } => true,
            Self::Navigation { progress, .. } => progress.had_effect,
            Self::Adjustment(flow) => flow.had_effect(),
        }
    }
    fn step(
        &mut self,
        native: &mut WorkbenchClientUi,
        shell_mode: bool,
        too_small: bool,
        dismiss_shell_modes: &mut bool,
    ) -> ControlStep {
        match self {
            Self::Popup { target } => {
                if shell_mode || too_small {
                    return ControlStep::Failed(Reason::Interrupted);
                }
                if native.popup_control_outcome(target).is_some() {
                    ControlStep::Observed
                } else {
                    ControlStep::Waiting
                }
            }
            Self::Navigation { target, progress }
                if matches!(
                    target.intent,
                    ClientViewIntent::AgentFocus { .. }
                        | ClientViewIntent::Panel { .. }
                        | ClientViewIntent::TerminalFocus { .. }
                        | ClientViewIntent::ContentFocus { .. }
                ) =>
            {
                if let Err(reason) = native.agent_focus_source(target) {
                    return ControlStep::Failed(reason);
                }
                if too_small {
                    return ControlStep::Failed(Reason::Busy);
                }
                match progress.focus_modes.decide(
                    shell_mode,
                    native.control_dialog(),
                    native.control_history(),
                ) {
                    ModeStep::Prepare => {
                        if native.control_awaits_background_read(progress) {
                            return ControlStep::Waiting;
                        }
                        let changed = match native.dismiss_focus_modes(target) {
                            Ok(changed) => changed,
                            Err(reason) => return ControlStep::Failed(reason),
                        };
                        progress.focus_modes = FocusModes::Exiting;
                        progress.had_effect |= changed || shell_mode;
                        *dismiss_shell_modes = shell_mode;
                        if changed || shell_mode {
                            return ControlStep::Changed;
                        }
                    }
                    ModeStep::Wait => return ControlStep::Waiting,
                    ModeStep::Interrupted => return ControlStep::Failed(Reason::Interrupted),
                    ModeStep::Navigate => {}
                }
                progress.focus_modes = FocusModes::Finished;
                native.control_step(target, progress)
            }
            _ if shell_mode || too_small || native.control_modal() => {
                ControlStep::Failed(Reason::Interrupted)
            }
            Self::Navigation { target, progress } => native.control_step(target, progress),
            Self::Adjustment(flow) => flow.step(native),
        }
    }
    fn outcome(
        &self,
        native: &WorkbenchClientUi,
        command: &ClientViewControl,
        view: &ClientViewObservation,
    ) -> Option<ClientViewCompletionOutcome> {
        match self {
            Self::Popup { target } => native.popup_control_outcome(target),
            Self::Adjustment(flow) => flow.outcome(native),
            Self::Navigation { target, progress } => {
                if target
                    .intent
                    .is_observed(view, command.minimum_workbench_revision)
                {
                    Some(match (&command.intent, &target.intent) {
                        (
                            ClientViewIntent::FocusDirection { .. },
                            ClientViewIntent::Panel { panel_id, .. },
                        ) => ClientViewCompletionOutcome::DirectionFocused {
                            panel_id: panel_id.clone(),
                        },
                        // This handler implements its own ClientView intent subset; other intents belong to their feature handlers.
                        _ => ClientViewCompletionOutcome::Applied {},
                    })
                } else if let Some(previously_zoomed) = progress.toggle_origin
                    && command.intent.is_toggle_observed(
                        view,
                        command.minimum_workbench_revision,
                        previously_zoomed,
                    )
                {
                    Some(ClientViewCompletionOutcome::ZoomToggled { previously_zoomed })
                } else if command
                    .intent
                    .is_single_panel_zoom_observed(view, command.minimum_workbench_revision)
                {
                    Some(ClientViewCompletionOutcome::ZoomUnchanged {})
                } else {
                    None
                }
            }
        }
    }
}
struct Pending {
    command: ClientViewControl,
    execution: Execution,
    deadline: Instant,
    interrupted: bool,
    awaiting_draw: bool,
}
pub struct ClientControl {
    origin: Rc<dyn ClientControlOrigin>,
    clock: Clock,
    lane: Option<ClientControlLane>,
    /// When the next lane may open, once one ended.
    reopen: Option<Instant>,
    stopped: bool,
    heartbeat: u64,
    revision: u64,
    observed: Option<ClientViewObservation>,
    pending: Option<Pending>,
    local_resize: Option<LocalResizePending>,
    /// A divider release made while `local_resize` settles; it is submitted after that one.
    queued_divider: Option<ReleasedDivider>,
    /// What the last resize that ended without landing painted, until the pointer next checks a
    /// divider; a drag pressed there ends under that resize's notice.
    unlanded: Option<UnlandedDrafts>,
    local_resize_feedback: Option<LocalResizeFeedback>,
    shell_blocked: bool,
    dismiss_shell_modes: bool,
    viewport: Option<(ratatui::layout::Rect, crate::client_view::SidebarSurface)>,
    /// When this window last asked the lane to list the Client views for a shown file card.
    desktop_asked: Option<Instant>,
    /// While a Desktop window is asked to show a page in its Peek: when to read its answer
    /// again, and when to stop waiting for it.
    peek_wait: Option<(Instant, Instant)>,
}
impl ClientControl {
    pub fn invoke_configured(
        &mut self,
        native: &WorkbenchClientUi,
        id: String,
    ) -> Result<(), orchbee_workbench_protocol::ConfiguredCommandFailure> {
        use orchbee_workbench_protocol::ConfiguredCommandFailure as F;
        if self.pending.is_some() || self.local_resize.is_some() || self.stopped {
            return Err(F::Busy);
        }
        let Some((source, view)) = native.configured_command_source() else {
            return Err(F::StaleSource);
        };
        let sample = self.sample(view, native).ok_or(F::Unavailable)?;
        self.lane
            .as_ref()
            .ok_or(F::Unavailable)?
            .invoke_configured(id, source, sample)
    }
    pub const fn new(origin: Rc<dyn ClientControlOrigin>, clock: Clock) -> Self {
        Self {
            origin,
            clock,
            lane: None,
            reopen: None,
            stopped: false,
            heartbeat: 0,
            revision: 0,
            observed: None,
            pending: None,
            local_resize: None,
            queued_divider: None,
            unlanded: None,
            local_resize_feedback: None,
            shell_blocked: false,
            dismiss_shell_modes: false,
            viewport: None,
            desktop_asked: None,
            peek_wait: None,
        }
    }
    pub fn observe_geometry(
        &mut self,
        viewport: ratatui::layout::Rect,
        sidebar: crate::client_view::SidebarSurface,
    ) {
        self.viewport = Some((viewport, sidebar));
    }
    /// The viewport and sidebar this Client last drew its panes in.
    pub const fn viewport(
        &self,
    ) -> Option<(ratatui::layout::Rect, crate::client_view::SidebarSurface)> {
        self.viewport
    }
    fn sample(
        &mut self,
        view: ClientViewObservation,
        native: &WorkbenchClientUi,
    ) -> Option<Sample> {
        self.heartbeat = self.heartbeat.checked_add(1)?;
        if self.observed.as_ref() != Some(&view) {
            self.revision = self.revision.checked_add(1)?;
            self.observed = Some(view.clone());
        }
        Some(Sample {
            heartbeat: ClientViewSequence::new(self.heartbeat).ok()?,
            revision: ClientViewSequence::new(self.revision).ok()?,
            graphics: native.graphics_observation(&view),
            view,
        })
    }
    pub fn interrupt(&mut self) {
        self.interrupt_local_resize();
        if let Some(pending) = &mut self.pending {
            pending.interrupted = true;
        }
    }
    pub fn interrupt_focus(&mut self) {
        if let Some(pending) = &mut self.pending
            && pending.execution.focus_target().is_some()
        {
            pending.interrupted = true;
        }
    }
    pub fn take_shell_mode_dismissal(&mut self) -> bool {
        std::mem::take(&mut self.dismiss_shell_modes)
    }
    pub fn tick(&mut self, native: &mut WorkbenchClientUi, shell_mode: bool) -> bool {
        let too_small = self.viewport.is_some_and(|(viewport, sidebar)| {
            crate::tui_layout::project_shell_areas(viewport, sidebar).tier
                == crate::tui_layout::ViewportTier::TooSmall
        });
        let shell_blocked = shell_mode || too_small;
        self.shell_blocked = shell_blocked;
        if self.stopped {
            return false;
        }
        let Some((session_id, view)) =
            native.control_observation(shell_blocked || self.local_resize.is_some())
        else {
            return false;
        };
        let view_changed = self.observed.as_ref() != Some(&view);
        let Some(sample) = self.sample(view, native) else {
            self.lose_lane();
            return false;
        };
        if self.lane.is_none() {
            if self.reopen.is_some_and(|reopen| self.clock.now() < reopen) {
                return false;
            }
            match ClientControlLane::open(&*self.origin, session_id.clone()) {
                Ok(lane) => self.lane = Some(lane),
                Err(_) => {
                    self.lose_lane();
                    return false;
                }
            }
        }
        if let Some(result) = self
            .lane
            .as_ref()
            .and_then(ClientControlLane::take_layout_result)
        {
            if let Some(pending) = self.local_resize.as_mut()
                && pending.request_id == result.operation_id
            {
                pending.flow.settle(result.reply);
            } else if let Some(pending) = self.pending.as_mut()
                && pending.command.operation_id == result.operation_id
                && let Execution::Adjustment(flow) = &mut pending.execution
            {
                flow.settle(result.reply);
            }
        }
        let local_resize_changed = self.advance_local_resize(native, too_small);
        let Some(lane) = &self.lane else {
            return local_resize_changed;
        };
        let command_changed = if let Some(result) = lane.take_invocation_result() {
            native.configured_command_completed(result);
            true
        } else {
            false
        };
        if lane.failed() || !lane.publish(sample.clone()) {
            self.lose_lane();
            return false;
        }
        if let Some(delivery) = lane.take_control() {
            let command = delivery.command;
            if self.pending.is_some() {
                self.lose_lane();
                return false;
            }
            let reason = if self.local_resize.is_some() {
                Some(Reason::Busy)
            } else if command.expected_view_revision != sample.revision {
                Some(Reason::StaleView)
            } else if command.intent.blocked_by_busy_phase(sample.view.phase) {
                // A popup refusal names its cause so the requester can act on it.
                Some(if command.intent.popup_source().is_none() {
                    Reason::Busy
                } else if too_small {
                    Reason::InsufficientSpace
                } else if shell_mode || native.popup_modal_open() {
                    Reason::ModalOpen
                } else {
                    Reason::Busy
                })
            } else {
                None
            };
            if let Some(reason) = reason {
                if !lane.complete(
                    sample,
                    ClientViewCompletion {
                        operation_id: command.operation_id,
                        outcome: ClientViewCompletionOutcome::Rejected { reason },
                    },
                ) {
                    self.lose_lane();
                }
                return false;
            }
            let execution = if matches!(
                command.intent,
                ClientViewIntent::CommandPopupOpen { .. }
                    | ClientViewIntent::PopupOpen { .. }
                    | ClientViewIntent::PopupClose {}
            ) {
                if let Err(reason) =
                    native.begin_popup_control(&command, delivery.workbench_snapshot.as_ref())
                {
                    if !lane.complete(
                        sample,
                        ClientViewCompletion {
                            operation_id: command.operation_id,
                            outcome: ClientViewCompletionOutcome::Rejected { reason },
                        },
                    ) {
                        self.lose_lane();
                    }
                    return false;
                }
                Execution::Popup {
                    target: command.clone(),
                }
            } else if matches!(
                command.intent,
                ClientViewIntent::Resize { .. } | ClientViewIntent::SetSplitRatio { .. }
            ) {
                let prepared = delivery
                    .workbench_snapshot
                    .as_ref()
                    .ok_or(Reason::ProjectionUnavailable)
                    .and_then(|snapshot| {
                        if shell_blocked || native.control_modal() {
                            return Err(Reason::Interrupted);
                        }
                        native.prepare_layout_adjustment(&command, snapshot, self.viewport)
                    });
                match prepared {
                    Ok(adjustment) if adjustment.change.changed() => {
                        let prepared = SharedAdjustment::prepare(
                            session_id,
                            command.operation_id.clone(),
                            adjustment,
                            sample.view.clone(),
                        )
                        .and_then(|(flow, mutation)| lane.submit_layout(mutation).map(|()| flow));
                        match prepared {
                            Ok(flow) => Execution::Adjustment(flow),
                            Err(reason) => {
                                if !lane.complete(
                                    sample,
                                    ClientViewCompletion {
                                        operation_id: command.operation_id,
                                        outcome: ClientViewCompletionOutcome::Rejected { reason },
                                    },
                                ) {
                                    self.lose_lane();
                                }
                                return false;
                            }
                        }
                    }
                    result => {
                        let outcome = match result {
                            Ok(adjustment) => {
                                ClientViewCompletionOutcome::LayoutAdjusted { adjustment }
                            }
                            Err(reason) => ClientViewCompletionOutcome::Rejected { reason },
                        };
                        if !lane.complete(
                            sample,
                            ClientViewCompletion {
                                operation_id: command.operation_id,
                                outcome,
                            },
                        ) {
                            self.lose_lane();
                        }
                        return false;
                    }
                }
            } else {
                let target = match prepare_control(
                    native,
                    &command,
                    delivery.workbench_snapshot.as_ref(),
                    self.viewport,
                ) {
                    Ok(execution) => execution,
                    Err(outcome) => {
                        if !lane.complete(
                            sample,
                            ClientViewCompletion {
                                operation_id: command.operation_id,
                                outcome: *outcome,
                            },
                        ) {
                            self.lose_lane();
                        }
                        // Layout reads and no-neighbor decisions have no display side effects.
                        return false;
                    }
                };
                Execution::Navigation {
                    target,
                    progress: StepProgress::default(),
                }
            };
            self.pending = Some(Pending {
                command,
                execution,
                deadline: self.clock.now() + crate::workbench_state::OPERATION_TOTAL,
                interrupted: false,
                awaiting_draw: false,
            });
        }
        let Some(pending) = &mut self.pending else {
            return command_changed || local_resize_changed;
        };
        let step = if pending.interrupted {
            ControlStep::Failed(Reason::Interrupted)
        } else if self.clock.now() >= pending.deadline {
            ControlStep::Failed(Reason::Expired)
        } else {
            pending
                .execution
                .step(native, shell_mode, too_small, &mut self.dismiss_shell_modes)
        };
        match step {
            ControlStep::Completed(outcome) => {
                let completion = ClientViewCompletion {
                    operation_id: pending.command.operation_id.clone(),
                    outcome,
                };
                self.pending = None;
                let Some((_, view)) = native.control_observation(shell_blocked) else {
                    self.lose_lane();
                    return false;
                };
                let Some(sample) = self.sample(view, native) else {
                    self.lose_lane();
                    return false;
                };
                if !self
                    .lane
                    .as_ref()
                    .is_some_and(|lane| lane.complete(sample, completion))
                {
                    self.lose_lane();
                }
                view_changed
            }
            ControlStep::Waiting => view_changed,
            ControlStep::Changed => true,
            ControlStep::Observed | ControlStep::ZoomUnchanged => {
                pending.awaiting_draw = true;
                true
            }
            ControlStep::Failed(reason) => {
                let completion = ClientViewCompletion {
                    operation_id: pending.command.operation_id.clone(),
                    outcome: if pending.execution.had_effect() {
                        ClientViewCompletionOutcome::Incomplete { reason }
                    } else {
                        ClientViewCompletionOutcome::Rejected { reason }
                    },
                };
                self.pending = None;
                // The observation is resampled after the last attempted semantic step.
                let Some((_, view)) = native.control_observation(shell_blocked) else {
                    self.lose_lane();
                    return true;
                };
                let Some(sample) = self.sample(view, native) else {
                    self.lose_lane();
                    return true;
                };
                if !self
                    .lane
                    .as_ref()
                    .is_some_and(|lane| lane.complete(sample, completion))
                {
                    self.lose_lane();
                }
                true
            }
        }
    }
    pub fn after_draw(&mut self, native: &mut WorkbenchClientUi) {
        if self.stopped {
            return;
        }
        self.local_resize_after_draw(native);
        let Some((_, view)) =
            native.control_observation(self.shell_blocked || self.local_resize.is_some())
        else {
            return;
        };
        let completion = self
            .pending
            .as_ref()
            .filter(|pending| pending.awaiting_draw && !pending.interrupted)
            .and_then(|pending| {
                let mut outcome = pending.execution.outcome(native, &pending.command, &view)?;
                if let Some(target) = pending.execution.focus_target() {
                    let result = if self.clock.now() >= pending.deadline {
                        Err(Reason::Expired)
                    } else {
                        native.finish_focus(target)
                    };
                    if let Err(reason) = result {
                        outcome = if pending.execution.had_effect() {
                            ClientViewCompletionOutcome::Incomplete { reason }
                        } else {
                            ClientViewCompletionOutcome::Rejected { reason }
                        };
                    }
                }
                Some(ClientViewCompletion {
                    operation_id: pending.command.operation_id.clone(),
                    outcome,
                })
            });
        let Some(sample) = self.sample(view, native) else {
            self.lose_lane();
            return;
        };
        let Some(lane) = &self.lane else {
            return;
        };
        if let Some(completion) = completion {
            if lane.complete(sample, completion) {
                self.pending = None;
            } else {
                self.lose_lane();
            }
        } else if !lane.publish(sample) {
            self.lose_lane();
        }
    }
    /// Stops for good, as when another machine shows.
    pub fn close(&mut self) {
        self.stopped = true;
        self.end_lane();
    }
    /// Ends the lane until a later tick opens another, which registers this window anew: one answer
    /// that came too late, as after a moment without the network, must not cost it resizing,
    /// configured commands and the CLI until it is closed.
    fn lose_lane(&mut self) {
        self.end_lane();
        self.reopen = Some(self.clock.now() + REOPEN_PAUSE);
    }
    fn end_lane(&mut self) {
        self.queued_divider = None;
        if self.local_resize.take().is_some() {
            self.local_resize_feedback = Some(LocalResizeFeedback::Notice(
                crate::client_view::Notice::ResizeUnknown,
            ));
        }
        self.pending = None;
        self.dismiss_shell_modes = false;
        if let Some(mut lane) = self.lane.take() {
            lane.close();
        }
    }
    /// Process exit: asks the control lane to stop without waiting.
    pub fn request_stop(&mut self) {
        self.stopped = true;
        if let Some(lane) = &mut self.lane {
            lane.request_stop();
        }
    }
    /// Process exit: observes the control lane against the shared deadline.
    pub fn stop_before(
        &mut self,
        deadline: orchbee_client_exchange::time::Instant,
    ) -> std::io::Result<()> {
        self.request_stop();
        self.lane
            .as_mut()
            .map_or(Ok(()), |lane| lane.stop_before(deadline))
    }
}

/// Resolve geometry exactly once, before any navigation. Err is a terminal receipt,
/// including successful reads and no-neighbor observations that require no draw.
fn prepare_control(
    native: &WorkbenchClientUi,
    command: &ClientViewControl,
    snapshot: Option<&orchbee_workbench_protocol::Snapshot>,
    viewport: Option<(ratatui::layout::Rect, crate::client_view::SidebarSurface)>,
) -> Result<ClientViewControl, Box<ClientViewCompletionOutcome>> {
    if native.popup_captured() && !command.intent.is_passive_read() {
        return Err(Box::new(ClientViewCompletionOutcome::Rejected {
            reason: Reason::Busy,
        }));
    }
    native
        .agent_focus_source(command)
        .map_err(|reason| Box::new(ClientViewCompletionOutcome::Rejected { reason }))?;
    if matches!(
        command.intent,
        ClientViewIntent::Panel { .. }
            | ClientViewIntent::TerminalFocus { .. }
            | ClientViewIntent::ContentFocus { .. }
    ) {
        snapshot
            .ok_or(Reason::ProjectionUnavailable)
            .and_then(|snapshot| native.validate_panel_focus(command, snapshot))
            .map_err(|reason| Box::new(ClientViewCompletionOutcome::Rejected { reason }))?;
    }
    if matches!(command.intent, ClientViewIntent::Presentation { .. }) {
        return Err(Box::new(
            snapshot
                .ok_or(Reason::ProjectionUnavailable)
                .and_then(|snapshot| native.read_client_presentation(command, snapshot))
                .map_or_else(
                    |reason| ClientViewCompletionOutcome::Rejected { reason },
                    |presentation| ClientViewCompletionOutcome::PresentationRead {
                        presentation: Box::new(presentation),
                    },
                ),
        ));
    }
    if matches!(command.intent, ClientViewIntent::Viewports { .. }) {
        return Err(Box::new(
            snapshot
                .ok_or(Reason::ProjectionUnavailable)
                .and_then(|snapshot| native.read_client_viewports(command, snapshot))
                .map_or_else(
                    |reason| ClientViewCompletionOutcome::Rejected { reason },
                    |viewport| ClientViewCompletionOutcome::ViewportRead {
                        viewport: Box::new(viewport),
                    },
                ),
        ));
    }
    if matches!(command.intent, ClientViewIntent::Selections { .. }) {
        return Err(Box::new(
            snapshot
                .ok_or(Reason::ProjectionUnavailable)
                .and_then(|snapshot| native.read_client_selections(command, snapshot))
                .map_or_else(
                    |reason| ClientViewCompletionOutcome::Rejected { reason },
                    |navigation| ClientViewCompletionOutcome::NavigationRead {
                        navigation: Box::new(navigation),
                    },
                ),
        ));
    }
    if matches!(command.intent, ClientViewIntent::WorkspaceView { .. }) {
        return Err(Box::new(
            match (snapshot, viewport) {
                (Some(snapshot), Some((viewport, sidebar))) => {
                    native.read_workspace_view(command, snapshot, viewport, sidebar)
                }
                _ => Err(Reason::ProjectionUnavailable),
            }
            .map_or_else(
                |reason| ClientViewCompletionOutcome::Rejected { reason },
                |workspace| ClientViewCompletionOutcome::WorkspaceViewRead {
                    workspace: Box::new(workspace),
                },
            ),
        ));
    }
    if let ClientViewIntent::TerminalAgentAttention { bindings } = &command.intent {
        return Err(Box::new(
            native.read_terminal_agent_attention(bindings).map_or(
                ClientViewCompletionOutcome::Rejected {
                    reason: Reason::ProjectionUnavailable,
                },
                |attention| ClientViewCompletionOutcome::TerminalAttentionRead {
                    attention: Box::new(attention),
                },
            ),
        ));
    }
    if let ClientViewIntent::AgentAttention { session_ids } = &command.intent {
        return Err(Box::new(native.read_agent_attention(session_ids).map_or(
            ClientViewCompletionOutcome::Rejected {
                reason: Reason::ProjectionUnavailable,
            },
            |attention| ClientViewCompletionOutcome::AttentionRead {
                attention: Box::new(attention),
            },
        )));
    }
    if !matches!(
        command.intent,
        ClientViewIntent::Layout { .. } | ClientViewIntent::FocusDirection { .. }
    ) {
        return Ok(command.clone());
    }
    let layout = match (snapshot, viewport) {
        (Some(snapshot), Some((viewport, sidebar))) => {
            native.read_client_layout(command, snapshot, viewport, sidebar)
        }
        _ => Err(Reason::ProjectionUnavailable),
    }
    .map_err(|reason| ClientViewCompletionOutcome::Rejected { reason })?;
    let ClientViewIntent::FocusDirection { direction, .. } = &command.intent else {
        return Err(Box::new(ClientViewCompletionOutcome::LayoutRead {
            layout: Box::new(layout),
        }));
    };
    if !layout.source_available {
        return Err(Box::new(ClientViewCompletionOutcome::Rejected {
            reason: Reason::ProjectionUnavailable,
        }));
    }
    let crossing = layout
        .areas_beyond
        .as_ref()
        .and_then(|areas| areas.get(*direction))
        .and_then(|beyond| command.intent.crossing_target(beyond));
    let intent = match (layout.neighbors.get(*direction), crossing) {
        (Some(destination), _) => command.intent.directional_target(destination),
        // At its Area's edge a move that asks for it goes on into the Area beyond, as the keys do.
        (None, Some(crossing)) => Some(crossing),
        (None, None) => {
            return Err(Box::new(ClientViewCompletionOutcome::DirectionUnchanged {
                layout_revision: layout.workbench_revision,
            }));
        }
    }
    .ok_or(ClientViewCompletionOutcome::Rejected {
        reason: Reason::ProjectionUnavailable,
    })?;
    Ok(ClientViewControl {
        intent,
        ..command.clone()
    })
}

#[cfg(any(test, feature = "test-support"))]
pub mod test_support;
#[cfg(test)]
mod tests;

//! The phases of the shell's steps: `start` once before the host's first read, then each turn
//! `advance` after the host's read and `present` after the host's own work. Each phase keeps its
//! work in one order, so the host's clock and its request to stop are read at the same points on
//! every host.

use super::{
    Chrome, DispatchTiming, LoopFailure, ResizableBackend, StepHost, client_capture_claims,
    draw::{draw_measured_surface, update_graphics_surface},
    to_area,
    viewport::{observe_surface_geometry, synchronize_viewport},
};
use crate::{
    client_view::ClientView,
    host_graphics::WindowDimensions,
    terminal_input::{
        DispatchOutcome, InputDispatcher, ModeRequest, PointerCaptureRequest, TerminalInputPort,
        TerminalObservation,
    },
    workbench_client::ShellSurface,
};
use orchbee_client_exchange::time::Instant;
use ratatui::Terminal;
use std::{io, ops::ControlFlow};

/// The shell a host's loop runs: the shell's view, the input dispatcher, and the window both
/// follow. The host starts it once, then turns it with each read: `advance`, its own work over
/// `host_turn`, then `present`.
pub struct ShellStep {
    view: ClientView,
    dispatcher: InputDispatcher,
    dimensions: WindowDimensions,
    /// The pointer projection of the last frame asked for another frame.
    pointer_projection_redraw: bool,
}

/// Why the shell's loop ends.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Departure {
    /// The host asked the shell to stop.
    Stopped,
    /// The person left the shell.
    Left,
}

/// What `advance` leaves for the host's own work and for `present`.
#[derive(Clone, Copy, Debug)]
pub struct Advanced {
    /// The next frame differs from the one the terminal shows.
    pub redraw: bool,
    /// The time the turn read; the host's own work and `present` keep it.
    pub now: Instant,
}

impl ShellStep {
    /// A shell over `view` in a window of `dimensions`.
    pub fn new(view: ClientView, dimensions: WindowDimensions) -> Self {
        Self {
            view,
            dispatcher: InputDispatcher::default(),
            dimensions,
            pointer_projection_redraw: false,
        }
    }

    /// The shell's view.
    pub const fn view(&self) -> &ClientView {
        &self.view
    }

    /// Starts the shell before the host's first read: settles the pointer capture the host's
    /// terminal already has, follows the window, draws the first frame, and only then sends the
    /// host queries whose reply windows that frame must not use up. `Continue(true)` when the
    /// first frame asks for another at once.
    ///
    /// # Errors
    /// Returns the window's, the backend's or the mode writer's failure.
    pub fn start<B: ResizableBackend, H: StepHost>(
        &mut self,
        terminal: &mut Terminal<B>,
        host: &H,
        mode: &mut impl FnMut(ModeRequest) -> io::Result<()>,
        surface: &mut (impl ShellSurface + ?Sized),
        chrome: Chrome<'_>,
        pointer: PointerCaptureRequest,
    ) -> Result<ControlFlow<Departure, bool>, LoopFailure<B::Error>> {
        let Self {
            view,
            dispatcher,
            dimensions,
            pointer_projection_redraw,
        } = self;
        if host.withholds_queries() {
            dispatcher.withhold_host_queries();
        }
        if let Some(id) = terminal.backend().graphics_probe_id() {
            dispatcher.activate_graphics_probe(id);
        }
        // The host's terminal already armed or released pointer reporting; the dispatcher and
        // the status indicator settle to the same truth here.
        dispatcher.settle_pointer_capture(view, surface, pointer);
        if host.stop_requested() {
            return Ok(ControlFlow::Break(Departure::Stopped));
        }
        synchronize_viewport(
            terminal,
            host,
            view,
            surface,
            dimensions,
            dispatcher.graphics_facts().measurement,
            (
                &dispatcher.resize_projection(),
                dispatcher.resize_presentation_allowed(),
            ),
        )?;
        dispatcher.query_graphics(
            (dimensions.columns, dimensions.rows),
            host.now(),
            &mut |request| mode(request).map_err(LoopFailure::Input),
        )?;
        surface.observe_terminal(TerminalObservation::HostGraphics(
            dispatcher.graphics_facts(),
        ));
        let _changed = surface.tick_with_client_capture(client_capture_claims(view));
        if surface.client_control_tick(view, to_area(*dimensions), chrome.locale) {
            dispatcher.invalidate_hit_map_for_control(surface);
            synchronize_viewport(
                terminal,
                host,
                view,
                surface,
                dimensions,
                dispatcher.graphics_facts().measurement,
                (
                    &dispatcher.resize_projection(),
                    dispatcher.resize_presentation_allowed(),
                ),
            )?;
        }
        update_graphics_surface(terminal, dispatcher, host.now());
        *pointer_projection_redraw =
            draw_measured_surface(terminal, view, chrome, surface, dispatcher, mode, host)?;
        // Cold viewport synchronization and the first paint must not consume
        // the host's bounded reply window before the reader can run.
        dispatcher.begin_host_appearance(host.now(), H::system_appearance, &mut |request| {
            mode(request).map_err(LoopFailure::Input)
        })?;
        dispatcher.begin_pointer_admission(host.now(), &mut |request| {
            mode(request).map_err(LoopFailure::Input)
        })?;
        dispatcher.begin_grapheme_clustering(host.now(), &mut |request| {
            mode(request).map_err(LoopFailure::Input)
        })?;
        dispatcher.begin_clipboard(
            host.now(),
            host.clipboard_secret(),
            host.remote_login(),
            &mut |request| mode(request).map_err(LoopFailure::Input),
        )?;
        Ok(ControlFlow::Continue(*pointer_projection_redraw))
    }

    /// Turns the shell after the host's read: `input` is what the read returned with the time it
    /// arrived, or `None` when the wait ended without any. The turn follows the window, ticks the
    /// surface, reads the host's clock once, settles host replies and deferred input, dispatches
    /// the input, and runs the Client's control work. `Break` when the turn ends the loop.
    ///
    /// # Errors
    /// Returns the window's, the backend's, the mode writer's or the dispatch's failure.
    pub fn advance<B: ResizableBackend, H: StepHost>(
        &mut self,
        terminal: &mut Terminal<B>,
        host: &H,
        mode: &mut impl FnMut(ModeRequest) -> io::Result<()>,
        surface: &mut (impl ShellSurface + ?Sized),
        chrome: Chrome<'_>,
        input: Option<(Vec<u8>, Instant)>,
    ) -> Result<ControlFlow<Departure, Advanced>, LoopFailure<B::Error>> {
        let Self {
            view,
            dispatcher,
            dimensions,
            pointer_projection_redraw,
        } = self;
        let mut redraw = std::mem::take(pointer_projection_redraw);
        let viewport_changed = synchronize_viewport(
            terminal,
            host,
            view,
            surface,
            dimensions,
            dispatcher.graphics_facts().measurement,
            (
                &dispatcher.resize_projection(),
                dispatcher.resize_presentation_allowed(),
            ),
        )?;
        redraw |= viewport_changed;
        if viewport_changed {
            // Resize discards the recorded regions: until the next
            // successful draw publishes a fresh map, pointer events drop
            // instead of resolving against stale geometry.
            dispatcher.invalidate_hit_map(surface);
        }
        // A claim of the focused terminal reads the Workbench again and resizes the terminal, which
        // would end a held press on a Tab, a Panel's title or a link, so the Client lets the claim
        // wait for the release.
        surface.observe_terminal(TerminalObservation::PressHeld(dispatcher.press_held()));
        redraw |= surface.tick_with_client_capture(client_capture_claims(view));
        let now = host.now();
        redraw |= view.expire_notice(now);
        redraw |= view.machines.advance_working_motion(now);
        redraw |= dispatcher.query_graphics(
            (dimensions.columns, dimensions.rows),
            now,
            &mut |request| mode(request).map_err(LoopFailure::Input),
        )?;
        surface.observe_terminal(TerminalObservation::HostGraphics(
            dispatcher.graphics_facts(),
        ));
        // A ready continuation outranks the idle timeout, even when the
        // previous frame took longer than the decoder's bounded wait.
        // Dispatch still reconciles current owners before reading bytes.
        if input.is_none() {
            redraw |= dispatcher.synchronize(view, surface, now, &mut |request| {
                mode(request).map_err(LoopFailure::Input)
            })?;
        }
        let menu_measurement = dispatcher.graphics_facts().measurement;
        let menu_resize = dispatcher.resize_projection();
        let menu_resize_allowed = dispatcher.resize_presentation_allowed();
        if let Some(outcome) = dispatcher.complete_deferred_input(
            view,
            surface,
            now,
            &mut |view, surface| {
                synchronize_viewport(
                    terminal,
                    host,
                    view,
                    surface,
                    dimensions,
                    menu_measurement,
                    (&menu_resize, menu_resize_allowed),
                )
            },
            &mut |request| mode(request).map_err(LoopFailure::Input),
        )? {
            if outcome == DispatchOutcome::Exit {
                return Ok(ControlFlow::Break(Departure::Left));
            }
            redraw = true;
        }
        let previous_measurement = dispatcher.graphics_facts().measurement;
        if let Some((mut input, received_at)) = input {
            let login = view.machines.login_shown();
            let measurement = dispatcher.graphics_facts().measurement;
            let resize = dispatcher.resize_projection();
            let resize_allowed = dispatcher.resize_presentation_allowed();
            let timing = host.time_dispatch();
            let outcome = dispatcher.dispatch(
                view,
                &input,
                surface,
                received_at,
                |view, surface| {
                    synchronize_viewport(
                        terminal,
                        host,
                        view,
                        surface,
                        dimensions,
                        measurement,
                        (&resize, resize_allowed),
                    )
                },
                &mut |request| mode(request).map_err(LoopFailure::Input),
            );
            // The bytes a login answer arrived in leave no copy behind.
            if login || view.machines.login_shown() {
                orchbee_machine_protocol::wipe(&mut input);
            }
            if let Some(timing) = timing {
                timing.finish(outcome.is_ok());
            }
            if outcome? == DispatchOutcome::Exit {
                return Ok(ControlFlow::Break(Departure::Left));
            }
            redraw |= dispatcher.dispatch_requested_redraw();
        }
        redraw |= dispatcher.query_graphics(
            (dimensions.columns, dimensions.rows),
            now,
            &mut |request| mode(request).map_err(LoopFailure::Input),
        )?;
        surface.observe_terminal(TerminalObservation::HostGraphics(
            dispatcher.graphics_facts(),
        ));
        if previous_measurement != dispatcher.graphics_facts().measurement {
            redraw |= synchronize_viewport(
                terminal,
                host,
                view,
                surface,
                dimensions,
                dispatcher.graphics_facts().measurement,
                (
                    &dispatcher.resize_projection(),
                    dispatcher.resize_presentation_allowed(),
                ),
            )?;
        }
        // Observe the newest owned draft without sampling or reporting an external
        // host change. This keeps both geometry consumers on one held position.
        observe_surface_geometry(
            dimensions,
            view,
            surface,
            (
                &dispatcher.resize_projection(),
                dispatcher.resize_presentation_allowed(),
            ),
        )
        .map_err(LoopFailure::Viewport)?;
        if host.stop_requested() {
            return Ok(ControlFlow::Break(Departure::Stopped));
        }
        if surface.client_control_tick(view, to_area(*dimensions), chrome.locale) {
            synchronize_viewport(
                terminal,
                host,
                view,
                surface,
                dimensions,
                dispatcher.graphics_facts().measurement,
                (
                    &dispatcher.resize_projection(),
                    dispatcher.resize_presentation_allowed(),
                ),
            )?;
            dispatcher.invalidate_hit_map_for_control(surface);
            redraw = true;
        }
        redraw |= view.sidebar_rows.take_clock_step() && view.machines.times_an_agent();
        Ok(ControlFlow::Continue(Advanced { redraw, now }))
    }

    /// Lends the host's own work between `advance` and `present` the shell's view and the window
    /// it fills, with the release that drops the hit map of a surface the host replaces.
    pub fn host_turn(
        &mut self,
    ) -> (
        &mut ClientView,
        WindowDimensions,
        impl FnMut(&mut dyn TerminalInputPort) + '_,
    ) {
        let Self {
            view,
            dispatcher,
            dimensions,
            ..
        } = self;
        (
            view,
            *dimensions,
            move |surface: &mut dyn TerminalInputPort| dispatcher.invalidate_hit_map(surface),
        )
    }

    /// Another surface shows in place of the one before: the dispatcher drops what it held for the
    /// old surface, the window title returns to the default until the new surface names one, and
    /// the new surface joins the Client's control work and the window.
    ///
    /// # Errors
    /// Returns the window's or the backend's failure.
    pub fn surface_switched<B: ResizableBackend, H: StepHost>(
        &mut self,
        terminal: &mut Terminal<B>,
        host: &H,
        mode: &mut impl FnMut(ModeRequest) -> io::Result<()>,
        surface: &mut (impl ShellSurface + ?Sized),
        chrome: Chrome<'_>,
    ) -> Result<(), LoopFailure<B::Error>> {
        let Self {
            view,
            dispatcher,
            dimensions,
            ..
        } = self;
        dispatcher.machine_surface_changed();
        if let Err(error) = mode(ModeRequest::WindowTitle(None)) {
            view.window_title_unavailable(error.kind() == io::ErrorKind::Unsupported);
        }
        // This new surface has not participated in the old surface's controller tick.
        surface.client_control_tick(view, to_area(*dimensions), chrome.locale);
        synchronize_viewport(
            terminal,
            host,
            view,
            surface,
            dimensions,
            dispatcher.graphics_facts().measurement,
            (
                &dispatcher.resize_projection(),
                dispatcher.resize_presentation_allowed(),
            ),
        )?;
        Ok(())
    }

    /// Presents the turn: settles the host's graphics replies, writes a changed window title, draws
    /// the frame when anything changed, and hands a notification to the host. True when a frame
    /// asks for another at once.
    ///
    /// # Errors
    /// Returns the backend's or the mode writer's failure.
    pub fn present<B: ResizableBackend, H: StepHost>(
        &mut self,
        terminal: &mut Terminal<B>,
        host: &H,
        mode: &mut impl FnMut(ModeRequest) -> io::Result<()>,
        surface: &mut (impl ShellSurface + ?Sized),
        chrome: Chrome<'_>,
        advanced: Advanced,
    ) -> Result<bool, LoopFailure<B::Error>> {
        let Self {
            view,
            dispatcher,
            pointer_projection_redraw,
            ..
        } = self;
        let Advanced { mut redraw, now } = advanced;
        surface.observe_terminal(TerminalObservation::HostGraphics(
            dispatcher.graphics_facts(),
        ));
        redraw |= update_graphics_surface(terminal, dispatcher, now);
        if let Some(snapshot) = view.window_title.take()
            && let Err(error) = mode(ModeRequest::WindowTitle(snapshot.title))
        {
            view.window_title_unavailable(error.kind() == io::ErrorKind::Unsupported);
            redraw = true;
        }
        let mut another_frame = false;
        if redraw {
            *pointer_projection_redraw =
                draw_measured_surface(terminal, view, chrome, surface, dispatcher, mode, host)?;
            another_frame |= *pointer_projection_redraw;
        }
        if let Some(effect) = view.notifications.take_effect()
            && let Err(error) = mode(ModeRequest::Notification(effect))
        {
            view.notification_unavailable(error.kind() == io::ErrorKind::Unsupported);
            *pointer_projection_redraw =
                draw_measured_surface(terminal, view, chrome, surface, dispatcher, mode, host)?;
            another_frame |= *pointer_projection_redraw;
        }
        Ok(another_frame)
    }

    /// Ends the shell while `surface` still shows: a pointer selection or gesture it admitted ends
    /// with it.
    pub fn finish(&mut self, surface: &mut (impl ShellSurface + ?Sized)) {
        self.dispatcher.cancel_pointer(surface);
    }
}

//! Owns the inherited-terminal TUI event loop: bounded input polling, the turns of the shell step
//! that every host runs, the native work between its phases (surface switching for machines and
//! Sessions, the release update's progress, the one-time hints and the choice of what the sidebar's
//! rows show), and the terminal writes of its mode requests. It does not own canonical Workbench
//! state or treat transport observations as painted output.

// module-layer: composition

mod job;
mod machines;
mod measurement;
mod one_time_hints;
mod sessions;
mod sidebar_rows;

use std::{
    fmt,
    io::{self, BufWriter, Write},
    ops::ControlFlow,
    time::{Duration, Instant},
};
#[cfg(unix)]
use std::{fs::File, io::Read};

use measurement::{MeasuredWriter, Measurements};
#[cfg(unix)]
use nix::{
    errno::Errno,
    poll::{PollFd, PollFlags, PollTimeout, poll},
};
use ratatui::{Terminal, TerminalOptions, Viewport, backend::Backend};
#[cfg(unix)]
use std::os::fd::AsFd;

#[cfg(test)]
use crate::terminal_input::InputDispatcher;
use crate::{
    client_view::ClientView,
    environment_marker::{EnvironmentMarker, MarkedEnvironment},
    host_appearance::HostAppearance,
    localization::Locale,
    shell_step::{
        Chrome, Departure, FrameHost, LoopFailure, ResizableBackend, ShellStep, StepHost,
        ViewportSource, to_area,
    },
    terminal_device::{InheritedTerminal, TerminalAdmissionError, WindowDimensions},
    terminal_input::{ModeRequest, PointerCaptureRequest, UnavailableTerminalInputPort},
    terminal_lifecycle::{InheritedTerminalModes, PointerTrackingLevel, TerminalModeGuard},
    termination_signal::{TerminationSignal, TerminationSource},
    tui_backend::{FixedViewportBackend, RestorationGatedWriter},
    tui_layout::terminal_geometry,
};
#[cfg(test)]
use orchbee_workbench_client::test_support::shell_step::{
    draw_measured_surface, observe_surface_geometry, synchronize_viewport,
};

const EVENT_POLL_INTERVAL_MILLISECONDS: u16 = 50;
#[cfg(unix)]
const MAXIMUM_INPUT_BYTES_PER_POLL: usize = 4096;
const OUTPUT_BUFFER_CAPACITY: usize = 64 * 1024;

/// This build's environment from its compiled stem, which the sidebar marks; release has none.
const fn build_environment_marker() -> Option<EnvironmentMarker> {
    let environment = match orchbee_local_runtime::environment_kind() {
        orchbee_local_runtime::EnvironmentKind::Release => return None,
        orchbee_local_runtime::EnvironmentKind::Development => MarkedEnvironment::Development,
        orchbee_local_runtime::EnvironmentKind::Test => MarkedEnvironment::Test,
    };
    Some(EnvironmentMarker::new(
        environment,
        orchbee_local_runtime::checkout_name(),
    ))
}

fn pointer_tracking_level(request: PointerCaptureRequest) -> Option<PointerTrackingLevel> {
    match request {
        PointerCaptureRequest::Release => None,
        PointerCaptureRequest::ButtonOnly => Some(PointerTrackingLevel::ButtonOnly),
        PointerCaptureRequest::AnyMotion => Some(PointerTrackingLevel::AnyMotion),
        PointerCaptureRequest::MenuMotion => Some(PointerTrackingLevel::MenuMotion),
    }
}

#[derive(Debug)]
pub(crate) enum TuiFailure {
    Admission(TerminalAdmissionError),
    Runtime(io::Error),
}

impl fmt::Display for TuiFailure {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Admission(error) => write!(formatter, "terminal admission failed: {error}"),
            Self::Runtime(error) => write!(formatter, "TUI runtime failed: {error}"),
        }
    }
}

impl std::error::Error for TuiFailure {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::Admission(error) => Some(error),
            Self::Runtime(error) => Some(error),
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum LoopExit {
    Signal,
    User,
}

impl From<Departure> for LoopExit {
    fn from(departure: Departure) -> Self {
        match departure {
            Departure::Stopped => Self::Signal,
            Departure::Left => Self::User,
        }
    }
}

#[derive(Debug)]
struct LoopCompletion {
    exit: LoopExit,
    locale: Locale,
    return_command: String,
}

trait InputSource {
    fn next_input(&mut self, timeout: Duration) -> io::Result<Option<Vec<u8>>>;

    fn measurements(&self) -> Measurements {
        Measurements::default()
    }

    fn next_input_or_wakeup(
        &mut self,
        timeout: Duration,
        wakeup: &crate::workbench_client::UiWakeup,
    ) -> io::Result<Option<Vec<u8>>> {
        self.next_input(if wakeup.take() {
            Duration::ZERO
        } else {
            timeout
        })
    }

    fn sample_time(&self) -> Instant {
        Instant::now()
    }
}

struct InheritedInputSource {
    measurements: Measurements,
    #[cfg(unix)]
    input: File,
    #[cfg(windows)]
    terminal: InheritedTerminal,
}

impl InheritedInputSource {
    fn open(terminal: &InheritedTerminal, measurements: Measurements) -> io::Result<Self> {
        Ok(Self {
            measurements,
            #[cfg(unix)]
            input: File::from(terminal.duplicate_input()?),
            #[cfg(windows)]
            terminal: terminal.clone(),
        })
    }
}

impl InputSource for InheritedInputSource {
    fn measurements(&self) -> Measurements {
        self.measurements.clone()
    }

    #[cfg(windows)]
    fn next_input_or_wakeup(
        &mut self,
        timeout: Duration,
        wakeup: &crate::workbench_client::UiWakeup,
    ) -> io::Result<Option<Vec<u8>>> {
        self.terminal.next_input_until(timeout, wakeup)
    }

    #[cfg(unix)]
    fn next_input_or_wakeup(
        &mut self,
        timeout: Duration,
        wakeup: &crate::workbench_client::UiWakeup,
    ) -> io::Result<Option<Vec<u8>>> {
        wakeup.drain_wait();
        let timeout = if wakeup.take() {
            Duration::ZERO
        } else {
            timeout
        };
        self.wait_for_input(timeout, wakeup.wait_descriptor())
    }

    fn next_input(&mut self, timeout: Duration) -> io::Result<Option<Vec<u8>>> {
        #[cfg(windows)]
        {
            self.terminal.next_input(timeout)
        }
        #[cfg(unix)]
        {
            self.wait_for_input(timeout, None)
        }
    }
}

#[cfg(unix)]
impl InheritedInputSource {
    /// `wake` ends the wait without producing input.
    fn wait_for_input(
        &mut self,
        timeout: Duration,
        wake: Option<std::os::fd::BorrowedFd<'_>>,
    ) -> io::Result<Option<Vec<u8>>> {
        {
            let timeout = PollTimeout::try_from(timeout).map_err(|error| {
                io::Error::new(
                    io::ErrorKind::InvalidInput,
                    format!("input poll timeout is outside the supported range: {error}"),
                )
            })?;
            let mut descriptors = vec![PollFd::new(self.input.as_fd(), PollFlags::POLLIN)];
            descriptors.extend(wake.map(|wake| PollFd::new(wake, PollFlags::POLLIN)));
            match poll(&mut descriptors, timeout) {
                Ok(0) | Err(Errno::EINTR) => return Ok(None),
                Ok(_) => {}
                Err(error) => return Err(io::Error::from(error)),
            }
            let flags = match descriptors.first().and_then(PollFd::revents) {
                Some(flags) => flags,
                None => {
                    return Err(io::Error::other(
                        "input poll returned unknown readiness flags",
                    ));
                }
            };
            if flags.is_empty() {
                return Ok(None);
            }
            if !flags.contains(PollFlags::POLLIN) {
                return Err(io::Error::new(
                    io::ErrorKind::UnexpectedEof,
                    "the inherited terminal input closed",
                ));
            }

            let mut buffer = [0_u8; MAXIMUM_INPUT_BYTES_PER_POLL];
            let count = self.input.read(&mut buffer)?;
            if count == 0 {
                return Err(io::Error::new(
                    io::ErrorKind::UnexpectedEof,
                    "the inherited terminal input reached end of file",
                ));
            }
            let input = buffer.get(..count).map(<[u8]>::to_vec);
            // Typed characters may be a login answer: the read buffer keeps no copy.
            orchbee_machine_protocol::wipe(&mut buffer);
            let input = input.ok_or_else(|| {
                io::Error::new(
                    io::ErrorKind::InvalidData,
                    "the inherited terminal returned an invalid input length",
                )
            })?;
            Ok(Some(input))
        }
    }
}

/// The inherited terminal's window, as the frame step reads it.
struct InheritedViewport<'a>(&'a InheritedTerminal);

impl ViewportSource for InheritedViewport<'_> {
    fn window_dimensions(&self) -> io::Result<Option<WindowDimensions>> {
        self.0.observe_window_dimensions()
    }
}

/// The native shell's frames: its measurements time them, and the system plays a painted
/// notification's sound.
struct NativeFrames<'a>(&'a Measurements);

impl FrameHost for NativeFrames<'_> {
    type Timing = measurement::Frame;
    fn time_frame(&self) -> Option<measurement::Frame> {
        self.0.frame()
    }
    fn notification_sound(&self, sound: orchbee_workbench_protocol::NotificationSound) {
        crate::notifications::sound(sound);
    }
}

/// The native shell's side of one step: the inherited terminal's window, the clock of the input
/// source, the termination signal, and the measurements, which time the frames and the dispatch of
/// the batch the loop read last.
struct NativeHost<'a, I, T, V> {
    inputs: &'a I,
    termination: &'a T,
    viewport: &'a V,
    frames: NativeFrames<'a>,
    batch: Option<measurement::Batch>,
}

impl<I, T, V: ViewportSource> ViewportSource for NativeHost<'_, I, T, V> {
    fn window_dimensions(&self) -> io::Result<Option<WindowDimensions>> {
        self.viewport.window_dimensions()
    }
}

impl<I, T, V> FrameHost for NativeHost<'_, I, T, V> {
    type Timing = measurement::Frame;
    fn time_frame(&self) -> Option<measurement::Frame> {
        self.frames.time_frame()
    }
    fn notification_sound(&self, sound: orchbee_workbench_protocol::NotificationSound) {
        self.frames.notification_sound(sound);
    }
}

impl<I: InputSource, T: TerminationSource, V: ViewportSource> StepHost for NativeHost<'_, I, T, V> {
    type Dispatch = measurement::Dispatch;
    fn now(&self) -> Instant {
        self.inputs.sample_time()
    }
    fn stop_requested(&self) -> bool {
        self.termination.requested()
    }
    fn time_dispatch(&self) -> Option<measurement::Dispatch> {
        self.frames.0.dispatch(self.batch)
    }
    fn withholds_queries(&self) -> bool {
        crate::tui_capabilities::host_prints_unparsed_queries()
    }
    fn system_appearance() -> HostAppearance {
        crate::system_appearance::system_fallback()
    }
    fn clipboard_secret(&self) -> Option<[u8; 16]> {
        let mut secret = [0; 16];
        getrandom::fill(&mut secret).ok().map(|()| secret)
    }
    fn remote_login(&self) -> bool {
        crate::tui_capabilities::remote_login()
    }
}

pub(crate) fn run(locale: Locale, mouse: bool) -> Result<(), TuiFailure> {
    run_with_client(locale, None, mouse)
}

fn run_with_client(
    locale: Locale,
    connection: Option<crate::local_client::LocalClient>,
    mouse: bool,
) -> Result<(), TuiFailure> {
    let inherited = InheritedTerminal::admit().map_err(TuiFailure::Admission)?;
    let dimensions = inherited.window_dimensions().map_err(TuiFailure::Runtime)?;
    let terminal_input: Box<dyn TerminalSurface> = match connection {
        Some(client) => {
            let geometry = terminal_geometry(dimensions, &ClientView::new(dimensions.columns))
                .and_then(|geometry| {
                    geometry.ok_or_else(|| {
                        io::Error::other("viewport too small to present a terminal panel")
                    })
                })
                .map_err(TuiFailure::Runtime)?;
            Box::new(crate::workbench_client::start(client, geometry).map_err(TuiFailure::Runtime)?)
        }
        None => Box::new(UnavailableTerminalInputPort),
    };
    run_prepared_surface(locale, inherited, dimensions, terminal_input, mouse, None)
}

#[cfg(any(target_os = "linux", target_os = "macos", windows))]
pub(crate) fn run_prepared(
    locale: Locale,
    inherited: InheritedTerminal,
    dimensions: WindowDimensions,
    workbench_client: crate::workbench_client::WorkbenchClient,
    mouse: bool,
    notice: Option<crate::client_view::Notice>,
) -> Result<(), TuiFailure> {
    run_prepared_surface(
        locale,
        inherited,
        dimensions,
        Box::new(workbench_client),
        mouse,
        notice,
    )
}

fn run_prepared_surface(
    locale: Locale,
    inherited: InheritedTerminal,
    dimensions: WindowDimensions,
    terminal_input: Box<dyn TerminalSurface>,
    mouse: bool,
    notice: Option<crate::client_view::Notice>,
) -> Result<(), TuiFailure> {
    let measurement_recorder =
        measurement::Recorder::open(std::env::var_os("ORCHBEE_TUI_MEASUREMENTS"), locale)
            .map_err(TuiFailure::Runtime)?;
    let measurements = measurement_recorder.measurements();

    let mut initial_view =
        ClientView::with_capabilities(dimensions.columns, crate::tui_capabilities::for_host());
    initial_view.mark_build_environment(build_environment_marker());
    initial_view.configure_home_folder(
        std::env::home_dir().and_then(|home| home.into_os_string().into_string().ok()),
    );
    if let Some(notice) = notice {
        initial_view.startup_notice(notice);
    }
    {
        // A connected Client may paint one provisional local projection while the configuration
        // watcher obtains the Server's authoritative baseline. A later local fatal error cannot
        // invalidate an already admitted Session; Workbench startup still fails on that boundary.
        let [
            no_color,
            force_color,
            color_term,
            term,
            term_program,
            term_program_version,
        ] = [
            "NO_COLOR",
            "FORCE_COLOR",
            "COLORTERM",
            "TERM",
            "TERM_PROGRAM",
            "TERM_PROGRAM_VERSION",
        ]
        .map(|name| std::env::var(name).ok());
        initial_view.configure_no_color(no_color.as_ref().is_some_and(|value| !value.is_empty()));
        initial_view.configure_color_level(crate::tui_theme::resolve_color_level(
            crate::tui_theme::HostColorEnvironment {
                no_color: no_color.as_deref(),
                force_color: force_color.as_deref(),
                color_term: color_term.as_deref(),
                term: term.as_deref(),
                term_program: term_program.as_deref(),
                term_program_version: term_program_version.as_deref(),
                screen_session: std::env::var_os("STY").is_some(),
                tmux_session: std::env::var_os("TMUX").is_some(),
            },
        ));
    }
    {
        // `config.toml` reaches the Client only through the Server's configuration snapshot; the
        // watcher applies the startup baseline before the first creation can read it.
        if crate::tui_capabilities::available(
            crate::tui_capabilities::Capability::ConfigurationFile,
        ) {
            initial_view.configure_theme(crate::tui_theme::ThemeName::TerminalNative);
        }
    }
    let termination = TerminationSignal::install().map_err(TuiFailure::Runtime)?;
    let mut modes = TerminalModeGuard::enter(InheritedTerminalModes::new(inherited.clone()))
        .map_err(TuiFailure::Runtime)?;
    let synchronized_update = modes.synchronized_update_lease();
    let output = BufWriter::with_capacity(
        OUTPUT_BUFFER_CAPACITY,
        RestorationGatedWriter::new(
            MeasuredWriter::new(
                inherited.output().map_err(TuiFailure::Runtime)?,
                measurements.clone(),
            ),
            synchronized_update,
        ),
    );
    let backend = FixedViewportBackend::new(output, dimensions, modes.synchronized_update_lease());
    let backend = {
        let mut backend = backend;
        let mut nonce = [0; 4];
        if crate::tui_capabilities::available(crate::tui_capabilities::Capability::Graphics)
            && getrandom::fill(&mut nonce).is_ok()
        {
            backend.enable_graphics_probe(u32::from_ne_bytes(nonce).max(1));
        }
        backend
    };
    let mut terminal = Terminal::with_options(
        backend,
        TerminalOptions {
            viewport: Viewport::Fixed(to_area(dimensions)),
        },
    )
    .map_err(TuiFailure::Runtime)?;
    let mut inputs = InheritedInputSource::open(&inherited, measurements.clone())
        .map_err(TuiFailure::Runtime)?;
    let theme = crate::tui_theme::Theme::terminal_native();
    // Pointer reporting is armed (or left released) before the loop so the
    // first drawn frame already agrees with the dispatcher's settled flag.
    modes
        .set_pointer_capture_level(pointer_tracking_level(if mouse {
            PointerCaptureRequest::ButtonOnly
        } else {
            PointerCaptureRequest::Release
        }))
        .map_err(TuiFailure::Runtime)?;

    modes
        .set_focus_reporting(true)
        .map_err(TuiFailure::Runtime)?;
    // Bracketed paste stays on for the TUI's whole life: every paste arrives as one paste, which
    // a capture takes or the focused terminal writes in the mode its program asked for.
    modes
        .set_bracketed_paste(true)
        .map_err(TuiFailure::Runtime)?;

    // An inherited outer-host marker cannot admit effects through a multiplexer or nested host:
    // tmux, Zellij, screen, Herdr, an Orchbee terminal, or any host that names itself in
    // TERM_PROGRAM (Windows Terminal sets none). Their panes would retint the outer window.
    let host_background_admitted = cfg!(windows)
        && std::env::var("WT_SESSION").is_ok_and(|value| {
            value.len() == 36
                && value.bytes().enumerate().all(|(index, byte)| {
                    if matches!(index, 8 | 13 | 18 | 23) {
                        byte == b'-'
                    } else {
                        byte.is_ascii_hexdigit()
                    }
                })
        })
        && ![
            "TMUX",
            "ZELLIJ",
            "STY",
            "HERDR_ENV",
            "ORCHBEE_TERMINAL_ID",
            "TERM_PROGRAM",
        ]
        .iter()
        .any(|name| std::env::var_os(name).is_some());
    let mut system_notifications = crate::notifications::SystemNotifications::new();
    let mut surface = SurfaceSlot::Owned(terminal_input);
    let mut retained = Retained::default();
    let run_result = run_surface_loop(
        &mut terminal,
        Chrome {
            locale,
            theme: &theme,
        },
        (&mut inputs, &mut |request| {
            let started = measurements.start();
            let result = match request {
                ModeRequest::Bell => modes.ring_bell(),
                ModeRequest::Clipboard(text) => modes.write_clipboard(&text),
                ModeRequest::HostBackground(rgb) => {
                    if host_background_admitted {
                        modes.set_host_background(rgb)
                    } else {
                        Ok(())
                    }
                }
                ModeRequest::GraphicsQuery(query) => modes.query_graphics(query),
                ModeRequest::PointerAdmissionQuery(query) => modes.query_pointer_admission(query),
                ModeRequest::GraphemeQuery(query) => modes.query_grapheme_clustering(query),
                ModeRequest::EnableGraphemeClustering => modes.enable_grapheme_clustering(),
                ModeRequest::AppearanceQuery(query) => modes.query_host_appearance(query),
                ModeRequest::ClipboardRead(request) => modes.read_clipboard(&request),
                ModeRequest::PasteEvents(enabled) => modes.set_paste_events(enabled),
                ModeRequest::Notification(effect) => {
                    use orchbee_local_runtime::NotificationDelivery as Delivery;
                    let result = match effect.delivery {
                        Delivery::Terminal => modes.notify_terminal(&effect.message),
                        Delivery::System if system_notifications.through_terminal() => {
                            modes.notify_terminal(&effect.message)
                        }
                        Delivery::System => system_notifications.submit(effect.message.clone()),
                        Delivery::Off | Delivery::Tui => Ok(()),
                    };
                    crate::notifications::sound(effect.message.sound);
                    result
                }
                ModeRequest::WindowTitle(title) => crate::tui_capabilities::require(
                    crate::tui_capabilities::Capability::WindowTitle,
                )
                .map_err(io::Error::from)
                .and_then(|()| {
                    modes.set_window_title(
                        title
                            .as_ref()
                            .map_or("Orchbee", orchbee_workbench_protocol::WindowTitle::as_str),
                    )
                }),
                ModeRequest::PointerCapture(request) => {
                    modes.set_pointer_capture_level(pointer_tracking_level(request))
                }
            };
            if let Some(started) = started {
                started.control_completed(result.is_ok());
            }
            result
        }),
        &mut surface,
        &termination,
        &InheritedViewport(&inherited),
        dimensions,
        mouse,
        initial_view,
        &mut retained,
    )
    .map_err(LoopFailure::into_io_error);
    let cleanup = settle_background_exit(&mut surface, &mut retained, &mut system_notifications);
    // Leaving for a newer version is not a detach: the launcher starts that version, or the
    // application names the command that does.
    let leaves_for_update = surface.active().leaves_for_update();
    let detach_notice = run_result
        .as_ref()
        .ok()
        .filter(|completion| completion.exit == LoopExit::User && !leaves_for_update)
        .map(|completion| completion.locale.tui_detached(&completion.return_command));
    if run_result.is_err() {
        // BufWriter's drop may retry buffered bytes. Fence incomplete frame
        // output first; mode restoration still sends its own control bytes.
        modes.discard_frame_output();
    }
    drop(terminal);
    drop(surface);
    drop(retained);
    // Windows releases its notification owner before restoration finishes; POSIX holds nothing.
    #[cfg(windows)]
    drop(system_notifications);
    measurement_recorder
        .finish_after_restore(
            run_result.map(|_| ()),
            || {
                let restored = modes.restore().map_err(io::Error::other);
                drop(modes);
                restored
            },
            locale,
        )
        .map_err(TuiFailure::Runtime)?;
    if let Some(notice) = detach_notice {
        // Human guidance belongs after raw/alternate-screen restoration, on stderr.
        let mut stderr = io::stderr().lock();
        writeln!(stderr, "{notice}")
            .and_then(|_| stderr.flush())
            .map_err(TuiFailure::Runtime)?;
    }
    // A thread still running at the exit deadline was detached; exit reports failure, not success.
    cleanup.map_err(|error| {
        TuiFailure::Runtime(io::Error::new(
            error.kind(),
            format!("Client background cleanup did not finish before exit: {error}"),
        ))
    })
}

/// The background owners a loop leaves for exit settlement besides its surface.
#[derive(Default)]
struct Retained {
    machines: Option<machines::Manager>,
    /// The Session switcher's steps and the surfaces of the Sessions this TUI left.
    sessions: Option<sessions::Sessions>,
    hints: Option<one_time_hints::OneTimeHints>,
    sidebar_rows: Option<sidebar_rows::SidebarRows>,
}

/// Observes every background owner against one process-exit deadline. The loop already asked
/// the surface, the machine manager and the Session switcher to stop; the system-notification
/// owner is asked here, still before any wait. Every owner is observed even after a failure.
fn settle_background_exit(
    surface: &mut SurfaceSlot<'_>,
    retained: &mut Retained,
    system_notifications: &mut crate::notifications::SystemNotifications,
) -> io::Result<()> {
    system_notifications.request_stop();
    let deadline = Instant::now() + crate::background_thread::EXIT_BUDGET;
    let surface = surface.active().stop_before(deadline);
    let machines = retained
        .machines
        .as_mut()
        .map_or(Ok(()), |machines| machines.stop_before(deadline));
    let sessions = retained
        .sessions
        .as_mut()
        .map_or(Ok(()), |sessions| sessions.stop_before(deadline));
    let hints = retained
        .hints
        .as_mut()
        .map_or(Ok(()), |hints| hints.stop_before(deadline));
    let sidebar_rows = retained
        .sidebar_rows
        .as_mut()
        .map_or(Ok(()), |rows| rows.stop_before(deadline));
    let notifications = system_notifications.stop_before(deadline);
    surface
        .and(machines)
        .and(sessions)
        .and(hints)
        .and(sidebar_rows)
        .and(notifications)
}

#[cfg(test)]
#[expect(clippy::too_many_arguments)]
fn run_event_loop<B: Backend + ResizableBackend>(
    terminal: &mut Terminal<B>,
    chrome: Chrome<'_>,
    inputs: &mut impl InputSource,
    terminal_input: &mut dyn TerminalSurface,
    termination: &impl TerminationSource,
    viewport: &impl ViewportSource,
    dimensions: WindowDimensions,
    mouse: bool,
) -> Result<LoopExit, LoopFailure<B::Error>> {
    run_event_loop_with_modes(
        terminal,
        chrome,
        (inputs, &mut |_request| Ok(())),
        terminal_input,
        termination,
        viewport,
        dimensions,
        mouse,
        ClientView::new(dimensions.columns),
    )
}

#[cfg(test)]
#[expect(clippy::too_many_arguments)]
fn run_event_loop_with_modes<B: Backend + ResizableBackend>(
    terminal: &mut Terminal<B>,
    chrome: Chrome<'_>,
    input_runtime: (
        &mut impl InputSource,
        &mut impl FnMut(ModeRequest) -> io::Result<()>,
    ),
    terminal_input: &mut dyn TerminalSurface,
    termination: &impl TerminationSource,
    viewport: &impl ViewportSource,
    dimensions: WindowDimensions,
    mouse: bool,
    view: ClientView,
) -> Result<LoopExit, LoopFailure<B::Error>> {
    let mut surface = SurfaceSlot::Borrowed(terminal_input);
    run_surface_loop(
        terminal,
        chrome,
        input_runtime,
        &mut surface,
        termination,
        viewport,
        dimensions,
        mouse,
        view,
        &mut Retained::default(),
    )
    .map(|completion| completion.exit)
}

enum SurfaceSlot<'a> {
    Owned(Box<dyn TerminalSurface>),
    #[cfg_attr(
        not(test),
        expect(
            dead_code,
            reason = "borrowed surfaces belong to deterministic loop tests"
        )
    )]
    Borrowed(&'a mut dyn TerminalSurface),
}
impl SurfaceSlot<'_> {
    fn active(&mut self) -> &mut dyn TerminalSurface {
        match self {
            Self::Owned(surface) => surface.as_mut(),
            Self::Borrowed(surface) => *surface,
        }
    }
    fn replace(&mut self, next: Box<dyn TerminalSurface>) -> Box<dyn TerminalSurface> {
        match self {
            Self::Owned(surface) => {
                surface.set_ui_wakeup(None);
                std::mem::replace(surface, next)
            }
            Self::Borrowed(_) => unreachable!("machine manager requires an owned surface"),
        }
    }
}

#[expect(clippy::too_many_arguments)]
fn run_surface_loop<B: Backend + ResizableBackend>(
    terminal: &mut Terminal<B>,
    chrome: Chrome<'_>,
    input_runtime: (
        &mut impl InputSource,
        &mut impl FnMut(ModeRequest) -> io::Result<()>,
    ),
    surface: &mut SurfaceSlot<'_>,
    termination: &impl TerminationSource,
    viewport: &impl ViewportSource,
    dimensions: WindowDimensions,
    mouse: bool,
    mut view: ClientView,
    retained: &mut Retained,
) -> Result<LoopCompletion, LoopFailure<B::Error>> {
    let wakeup = crate::workbench_client::UiWakeup::current();
    surface.active().set_ui_wakeup(Some(wakeup.clone()));
    // Only an owned surface can be replaced by another machine's or Session's.
    let owned = matches!(surface, SurfaceSlot::Owned(_));
    let mut sessions = owned.then(|| sessions::Sessions::new(&mut view, wakeup.clone()));
    let mut machines = owned.then(|| machines::Manager::new(&mut view, wakeup.clone()));
    let mut hints = owned.then(|| one_time_hints::OneTimeHints::new(wakeup.clone()));
    let mut sidebar_rows = owned.then(|| sidebar_rows::SidebarRows::new(wakeup.clone()));
    let mut step = ShellStep::new(view, dimensions);
    let result = (|| {
        let (inputs, mode) = input_runtime;
        let measurements = inputs.measurements();
        let host = NativeHost {
            inputs: &*inputs,
            termination,
            viewport,
            frames: NativeFrames(&measurements),
            batch: None,
        };
        let pointer = if mouse {
            PointerCaptureRequest::ButtonOnly
        } else {
            PointerCaptureRequest::Release
        };
        match step.start(terminal, &host, mode, surface.active(), chrome, pointer)? {
            ControlFlow::Break(departure) => return Ok(departure.into()),
            ControlFlow::Continue(another_frame) => {
                if another_frame {
                    wakeup.signal();
                }
            }
        }
        loop {
            if termination.requested() {
                return Ok(LoopExit::Signal);
            }
            let maximum_wait = Duration::from_millis(u64::from(EVENT_POLL_INTERVAL_MILLISECONDS));
            let timeout = surface
                .active()
                .next_poll_delay()
                .unwrap_or(maximum_wait)
                .min(maximum_wait);
            let started = measurements.start();
            let input = inputs.next_input_or_wakeup(timeout, &wakeup);
            let input_received_at = inputs.sample_time();
            let batch = started.and_then(|started| started.input_completed(&input));
            let input = input.map_err(LoopFailure::Input)?;
            let host = NativeHost {
                inputs: &*inputs,
                termination,
                viewport,
                frames: NativeFrames(&measurements),
                batch,
            };
            let mut advanced = match step.advance(
                terminal,
                &host,
                mode,
                surface.active(),
                chrome,
                input.map(|input| (input, input_received_at)),
            )? {
                ControlFlow::Break(departure) => return Ok(departure.into()),
                ControlFlow::Continue(advanced) => advanced,
            };
            let now = advanced.now;
            let mut switched = false;
            {
                let (view, dimensions, mut release) = step.host_turn();
                // A click's restart reaches the shell whichever surface now holds the update offer.
                match surface.active().take_update_progress() {
                    Some(crate::release_update::UpdateSwitch::Leave) => return Ok(LoopExit::User),
                    Some(progress) => {
                        view.update_refused(progress);
                        advanced.redraw = true;
                    }
                    None => {}
                }
                // A Host replacement waits for the person's answer; declined, the update waits.
                if let Some(confirmed) = view.machines.take_host_replacement_answer() {
                    let answer = surface.active().replace_host_for_update(confirmed);
                    view.update_refused(answer);
                    advanced.redraw = true;
                }
                advanced.redraw |= view.machines.tick_host_replacement(now);
                if let Some(machines) = &mut machines {
                    let change = machines.tick(surface, view, dimensions, now, &mut release);
                    advanced.redraw |= change.redraw;
                    if change.leave {
                        // The idle move ended the local Session to run a newer version, which this
                        // TUI leaves for as a click on Update does.
                        return Ok(LoopExit::User);
                    }
                    switched |= change.switched;
                }
                if let Some(sessions) = &mut sessions {
                    advanced.redraw |= view.sessions.set_default_label(
                        view.effective_locale(chrome.locale)
                            .sessions_default_label(),
                    );
                    let change =
                        sessions.tick(surface, view, &mut machines, dimensions, now, &mut release);
                    advanced.redraw |= change.redraw || change.switched;
                    switched |= change.switched;
                }
                if let Some(hints) = &mut hints {
                    advanced.redraw |= hints.tick(view, now);
                }
                if let Some(rows) = &mut sidebar_rows {
                    advanced.redraw |= rows.tick(view);
                }
            }
            if switched {
                surface.active().set_ui_wakeup(Some(wakeup.clone()));
                step.surface_switched(terminal, &host, mode, surface.active(), chrome)?;
            }
            if step.present(terminal, &host, mode, surface.active(), chrome, advanced)? {
                wakeup.signal();
            }
        }
    })();
    step.finish(surface.active());
    surface.active().set_ui_wakeup(None);
    // Exit settlement starts here: every background owner is asked to stop before any wait.
    surface.active().request_stop();
    if let Some(machines) = &mut machines {
        machines.request_stop();
    }
    if let Some(sessions) = &mut sessions {
        sessions.request_stop();
    }
    retained.machines = machines;
    retained.sessions = sessions;
    retained.hints = hints;
    retained.sidebar_rows = sidebar_rows;
    result.map(|exit| LoopCompletion {
        exit,
        locale: step.view().effective_locale(chrome.locale),
        return_command: return_command(crate::local_activation::selected_session_name().as_deref()),
    })
}

/// The command that reopens this TUI: the local Session this invocation selected. A remote view
/// lives inside this local TUI, since `--machine` routes commands but never a TUI, so it returns
/// the same way and the machine picker reaches that machine again. Session names need no shell
/// quoting; a name that starts with `-`, which includes `--`, takes the joined `--session=` form
/// so the parser reads it as the option's value.
fn return_command(session: Option<&str>) -> String {
    match session.and_then(|name| orchbee_local_runtime::SessionName::parse(name).ok()) {
        Some(name) if !name.is_default() && name.as_str().starts_with('-') => {
            format!("orchbee --session={}", name.as_str())
        }
        Some(name) if !name.is_default() => format!("orchbee --session {}", name.as_str()),
        _ => "orchbee".to_owned(),
    }
}

#[cfg(test)]
fn draw_surface<B: Backend + ResizableBackend>(
    terminal: &mut Terminal<B>,
    view: &mut ClientView,
    chrome: Chrome<'_>,
    surface: &mut (impl TerminalSurface + ?Sized),
    dispatcher: &mut InputDispatcher,
    mode: &mut impl FnMut(ModeRequest) -> io::Result<()>,
) -> Result<bool, LoopFailure<B::Error>> {
    draw_measured_surface(
        terminal,
        view,
        chrome,
        surface,
        dispatcher,
        mode,
        &NativeFrames(&Measurements::default()),
    )
}

/// What only the native shell asks of a surface, beside the frame step's `ShellSurface`.
trait TerminalSurface: crate::workbench_client::ShellSurface {
    fn navigate_main_terminal(
        &mut self,
        _context: &crate::workbench_client::ClientContextTarget,
        _member: &crate::workbench_client::ClientMemberTarget,
    ) -> crate::workbench_client::ContextNavigationAdmission {
        crate::workbench_client::ContextNavigationAdmission::Unavailable
    }

    fn navigate_agent(
        &mut self,
        _target: &crate::machine_agents::Target,
    ) -> crate::workbench_client::ContextNavigationAdmission {
        crate::workbench_client::ContextNavigationAdmission::Unavailable
    }
    fn navigate_context(
        &mut self,
        _target: &crate::workbench_client::ClientContextTarget,
    ) -> crate::workbench_client::ContextNavigationAdmission {
        crate::workbench_client::ContextNavigationAdmission::Unavailable
    }
    /// The direct navigation the shell still holds for this surface, after every machine tick.
    fn observe_direct_navigation(
        &mut self,
        _target: Option<&crate::workbench_client::ClientContextTarget>,
    ) {
    }
    fn set_ui_wakeup(&mut self, _wakeup: Option<crate::workbench_client::UiWakeup>) {}
    /// Process exit: asks every background owner of this surface to stop without waiting.
    fn request_stop(&mut self) {}
    /// Process exit: observes every background owner of this surface against one deadline.
    fn stop_before(&mut self, _deadline: Instant) -> io::Result<()> {
        Ok(())
    }
    /// The attached Session published an Agent change; Client-owned Agent reads start early.
    fn expedite_agent_reads(&mut self) {}

    fn machine_source(
        &self,
    ) -> Option<(
        crate::local_client::LocalClientOrigin,
        crate::local_client::LocalOperationClock,
    )> {
        None
    }
    fn suspend_machine(&mut self) -> Option<bool> {
        None
    }
    fn resume_machine(&mut self, _focus: Option<bool>) {}

    fn retained_frame_bank(&self) -> Option<crate::workbench_client::RetainedFrameBank> {
        None
    }

    fn reusable_machine(&self) -> bool {
        true
    }

    /// The local Session's runtime folder, for a surface started on this computer's Session.
    fn local_runtime(&self) -> Option<std::path::PathBuf> {
        None
    }
    /// Whether the lost connection's status says it is coming back; true when that changed.
    fn set_rejoining(&mut self, _rejoining: bool) -> bool {
        false
    }
    /// Leaves for the store's active version once the idle move ended this surface's Session.
    fn leave_for_moved_session(&mut self) -> bool {
        false
    }
    /// Hands the update offer to the surface that replaces this one.
    fn take_updater(&mut self) -> Option<crate::release_update::Updater> {
        None
    }

    /// Whether the user exit leaves for a newer version, which names its own next step.
    fn leaves_for_update(&self) -> bool {
        false
    }
    /// The update's next report, once.
    fn take_update_progress(&mut self) -> Option<crate::release_update::UpdateSwitch> {
        None
    }
    /// The person's answer to a Host replacement's question: `Started` when the replacement
    /// started, else what the update says instead.
    fn replace_host_for_update(&mut self, _confirmed: bool) -> crate::release_update::UpdateSwitch {
        crate::release_update::UpdateSwitch::Unavailable
    }

    /// `None` while Settings is closed; otherwise whether Settings › Machines shows.
    fn machine_settings_shown(&self) -> Option<bool> {
        None
    }
    fn take_machine_settings_request(&mut self) -> Option<crate::machine_settings::Request> {
        None
    }
    fn observe_machine_settings(&mut self, _facts: crate::machine_settings::Facts) -> bool {
        false
    }
    fn machine_change_wanted(&self) -> bool {
        false
    }
    fn machine_list_open(&self) -> bool {
        false
    }
    fn observe_machine_change(&mut self, _facts: crate::machine_change::Facts) -> bool {
        false
    }
    /// The question a change of machine asks, once.
    fn take_machine_question(&mut self) -> Option<crate::machine_change::Question> {
        None
    }
    /// The person's answer to the question last taken.
    fn answer_machine_question(&mut self, _answer: crate::machine_change::Answer) {}
    /// A task refused because a person disconnected the machine it needs, once.
    fn take_machine_refusal(&mut self) -> Option<crate::machine_refusal::Refusal> {
        None
    }
    /// The rows of the list of the terminals left on older Hosts while a person has it open.
    fn left_terminals_list(&mut self) -> Option<crate::machine_change::LeftList> {
        None
    }
    /// What the person chose in that list.
    fn answer_left_terminals(&mut self, _intent: crate::machine_change::LeftIntent) {}
}
impl TerminalSurface for UnavailableTerminalInputPort {}
impl TerminalSurface for crate::workbench_client::WorkbenchClient {
    fn leaves_for_update(&self) -> bool {
        self.host().leaves_for_update()
    }
    fn take_update_progress(&mut self) -> Option<crate::release_update::UpdateSwitch> {
        self.host_mut().take_update_progress()
    }
    fn replace_host_for_update(&mut self, confirmed: bool) -> crate::release_update::UpdateSwitch {
        self.host_mut().replace_host_for_update(confirmed)
    }
    fn local_runtime(&self) -> Option<std::path::PathBuf> {
        self.host().local_runtime().map(std::path::Path::to_owned)
    }
    fn set_rejoining(&mut self, rejoining: bool) -> bool {
        crate::workbench_client::WorkbenchClient::set_rejoining(self, rejoining)
    }
    fn leave_for_moved_session(&mut self) -> bool {
        self.host_mut().leave_for_moved_session()
    }
    fn take_updater(&mut self) -> Option<crate::release_update::Updater> {
        self.host_mut().take_updater()
    }
    fn navigate_agent(
        &mut self,
        target: &crate::machine_agents::Target,
    ) -> crate::workbench_client::ContextNavigationAdmission {
        self.navigate_agent(target)
    }

    fn navigate_main_terminal(
        &mut self,
        context: &crate::workbench_client::ClientContextTarget,
        member: &crate::workbench_client::ClientMemberTarget,
    ) -> crate::workbench_client::ContextNavigationAdmission {
        self.navigate_main_terminal(context, member)
    }
    fn navigate_context(
        &mut self,
        target: &crate::workbench_client::ClientContextTarget,
    ) -> crate::workbench_client::ContextNavigationAdmission {
        self.navigate_context(target)
    }
    fn observe_direct_navigation(
        &mut self,
        target: Option<&crate::workbench_client::ClientContextTarget>,
    ) {
        self.observe_direct_navigation(target);
    }
    fn set_ui_wakeup(&mut self, wakeup: Option<crate::workbench_client::UiWakeup>) {
        self.set_ui_wakeup(wakeup);
    }
    fn request_stop(&mut self) {
        crate::workbench_client::WorkbenchClient::request_stop(self);
    }
    fn stop_before(&mut self, deadline: Instant) -> io::Result<()> {
        crate::workbench_client::WorkbenchClient::stop_before(self, deadline)
    }
    fn expedite_agent_reads(&mut self) {
        self.expedite_agent_reads();
    }

    fn machine_source(
        &self,
    ) -> Option<(
        crate::local_client::LocalClientOrigin,
        crate::local_client::LocalOperationClock,
    )> {
        self.host().machine_source()
    }
    fn suspend_machine(&mut self) -> Option<bool> {
        self.suspend_machine()
    }
    fn resume_machine(&mut self, focus: Option<bool>) {
        self.resume_machine(focus);
    }
    fn retained_frame_bank(&self) -> Option<crate::workbench_client::RetainedFrameBank> {
        self.retained_frame_bank()
    }
    fn reusable_machine(&self) -> bool {
        // A canonical placeholder is a usable workspace, despite having no
        // attached terminal. Preserve it when revisiting the cached machine.
        let view = self.view();
        if view.retirement().is_none()
            && matches!(
                view.phase(),
                crate::workbench_client::DisplayPhase::SelectedWithoutAttachment
                    | crate::workbench_client::DisplayPhase::RetryableAttachUnavailable
            )
        {
            return true;
        }
        !matches!(
            self.status(),
            crate::workbench_client::TerminalStatus::Unavailable
                | crate::workbench_client::TerminalStatus::OutcomeUnknown
        )
    }
    fn machine_settings_shown(&self) -> Option<bool> {
        crate::workbench_client::WorkbenchClient::machine_settings_shown(self)
    }
    fn take_machine_settings_request(&mut self) -> Option<crate::machine_settings::Request> {
        crate::workbench_client::WorkbenchClient::take_machine_settings_request(self)
    }
    fn observe_machine_settings(&mut self, facts: crate::machine_settings::Facts) -> bool {
        crate::workbench_client::WorkbenchClient::observe_machine_settings(self, facts)
    }
    fn machine_change_wanted(&self) -> bool {
        crate::workbench_client::WorkbenchClient::machine_change_wanted(self)
    }
    fn machine_list_open(&self) -> bool {
        crate::workbench_client::WorkbenchClient::machine_list_open(self)
    }
    fn observe_machine_change(&mut self, facts: crate::machine_change::Facts) -> bool {
        crate::workbench_client::WorkbenchClient::observe_machine_change(self, facts)
    }
    fn take_machine_question(&mut self) -> Option<crate::machine_change::Question> {
        crate::workbench_client::WorkbenchClient::take_machine_question(self)
    }
    fn answer_machine_question(&mut self, answer: crate::machine_change::Answer) {
        crate::workbench_client::WorkbenchClient::answer_machine_question(self, answer);
    }
    fn take_machine_refusal(&mut self) -> Option<crate::machine_refusal::Refusal> {
        crate::workbench_client::WorkbenchClient::take_machine_refusal(self)
    }
    fn left_terminals_list(&mut self) -> Option<crate::machine_change::LeftList> {
        crate::workbench_client::WorkbenchClient::left_terminals_list(self)
    }
    fn answer_left_terminals(&mut self, intent: crate::machine_change::LeftIntent) {
        crate::workbench_client::WorkbenchClient::answer_left_terminals(self, intent);
    }
}

#[cfg(test)]
pub(crate) mod tests;

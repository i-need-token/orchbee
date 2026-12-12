//! The interface a page runs: the Workbench Client and the shell's step over a screen of cells.
//! The page hands it its input reports and its window's size and turns it when either arrives or
//! the last turn's wait is over; it then reads the screen the turn drew, the modes the interface
//! asked of its terminal, and the effects that are due.

use super::backend::CellBackend;
use super::input::{Encoder, Interaction, Refused};
use super::machines::Machines;
use super::{Options, Page};
use crate::client_view::{ClientView, LabelStyle};
use crate::frame::CellFrame;
use crate::host_appearance::HostAppearance;
use crate::host_capabilities::Capability;
use crate::host_graphics::WindowDimensions;
use crate::localization::Locale;
use crate::shell_step::{
    Chrome, Departure, DispatchTiming, FrameHost, FrameTiming, LoopFailure, ShellStep, StepHost,
    ViewportSource, to_area,
};
use crate::terminal_input::{ModeRequest, PointerCaptureRequest};
use crate::time::Clock;
use crate::tui_layout::terminal_geometry;
use crate::tui_theme::{ColorLevel, Theme};
use crate::workbench_client::composition::WorkbenchClient;
use orchbee_client_exchange::time::Instant;
use orchbee_machine_protocol::wipe;
use orchbee_terminal_protocol::{InputMessage, MouseFormat, MouseTracking};
use orchbee_user_settings::notification_policy::NotificationDelivery;
use orchbee_workbench_protocol::{Notification, NotificationSound, WindowTitle};
use ratatui::{Terminal, TerminalOptions, Viewport};
use std::{cell::RefCell, convert::Infallible, io, ops::ControlFlow, rc::Rc, time::Duration};

/// The longest a page waits between turns without input, as the native shell's input poll does.
const LONGEST_WAIT: Duration = Duration::from_millis(50);

/// The interface a page runs. Its first turn draws the first frame; each later turn dispatches the
/// input that arrived since the turn before, settles the Client's work and timers, and draws when
/// anything changed.
pub struct Tui {
    client: WorkbenchClient<()>,
    /// The machine sidebar's feed over the page's Session.
    machines: Machines,
    step: ShellStep,
    screen: Terminal<CellBackend>,
    host: PageHost,
    theme: Theme,
    locale: Locale,
    terminal: PageTerminal,
    encoder: Encoder,
    /// The input that arrived since the last turn, and when its first byte did.
    input: Option<(Vec<u8>, Instant)>,
    stage: Stage,
}

/// What a turn leaves the page.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Turn {
    /// The interface goes on: `drawn` when the turn drew a frame, and `next` is the longest the page
    /// may wait before the next turn. Input, or news on a terminal or stream the page serves, may
    /// turn it sooner.
    Continued { drawn: bool, next: Duration },
    /// The interface ended, in this turn or an earlier one, and takes no further turn.
    Ended(Ended),
}

/// Why the interface ended.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Ended {
    /// The person left it, or its host asked it to stop.
    Departed(Departure),
    /// Its step failed with an error of this kind.
    Failed(io::ErrorKind),
}

/// Something the interface asks of the page beyond its screen.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Effect {
    /// The terminal's bell.
    Bell,
    /// Text for the page's clipboard.
    Clipboard(String),
    /// A notification the person chose to see outside the interface: the page shows it as its
    /// terminal or its system would. Its sound follows as [`Effect::Sound`].
    Notification(Notification),
    /// A notification's sound, which plays however the notification was delivered.
    Sound(NotificationSound),
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Stage {
    Starting,
    Running,
    Ended(Ended),
}

impl Tui {
    /// The interface over `page` in a window of `dimensions`. It starts drawing at its first turn.
    ///
    /// # Errors
    /// Returns `InvalidInput` when the window is too small to show a terminal.
    pub fn new(
        page: Rc<dyn Page>,
        dimensions: WindowDimensions,
        mut options: Options,
    ) -> io::Result<Self> {
        let mut view = ClientView::with_capabilities(dimensions.columns, options.effects);
        view.configure_home_folder(options.home_folder.take());
        view.configure_color_level(ColorLevel::Truecolor);
        if let Some(name) = options.session_name.take() {
            super::sessions::offer(&mut view, &name);
        }
        let geometry = terminal_geometry(dimensions, &view)?.ok_or_else(|| {
            io::Error::new(
                io::ErrorKind::InvalidInput,
                "the page's window is too small to show a terminal",
            )
        })?;
        let locale = options.facts.locale;
        let titles = options.effects.supports(Capability::WindowTitle);
        let clock = options.clock.clone();
        let encoder = Encoder::new(options.mac_keyboard);
        // A Mac keyboard's keys are labeled with the Mac's modifier symbols, as on a native Mac.
        let key_labels = if options.mac_keyboard {
            LabelStyle::Apple
        } else {
            LabelStyle::Other
        };
        let (client, machines) = super::start(page, geometry, options, &mut view);
        let Ok(screen) = Terminal::with_options(
            CellBackend::new(dimensions),
            TerminalOptions {
                viewport: Viewport::Fixed(to_area(dimensions)),
            },
        );
        Ok(Self {
            client,
            machines,
            step: ShellStep::new(view, dimensions),
            screen,
            host: PageHost {
                clock,
                dimensions,
                effects: RefCell::default(),
            },
            theme: Theme::terminal_native().with_key_label_style(key_labels),
            locale,
            terminal: PageTerminal {
                interaction: STARTING_INTERACTION,
                titles,
                title: None,
            },
            encoder,
            input: None,
            stage: Stage::Starting,
        })
    }

    /// Takes one of the page's input reports as the bytes a terminal sends for it while the
    /// interface asks for its current [`Interaction`]; the next turn dispatches them with whatever
    /// else arrived before it. A report that sends nothing, such as a key's release, changes
    /// nothing, and so does any report once the interface ended.
    ///
    /// # Errors
    /// Refuses a paste that the page prepared for another bracketed-paste mode, and a report that
    /// is no terminal's input.
    pub fn command(&mut self, report: &InputMessage) -> Result<(), Refused> {
        let mut bytes = Vec::new();
        let encoded = self.encoder.encode(
            report,
            self.terminal.interaction,
            self.host.dimensions,
            &mut bytes,
        );
        self.queue(&bytes);
        wipe(&mut bytes);
        encoded
    }

    /// Queues `bytes` for the next turn, unless the interface ended.
    fn queue(&mut self, bytes: &[u8]) {
        if bytes.is_empty() || matches!(self.stage, Stage::Ended(_)) {
            return;
        }
        match &mut self.input {
            Some((pending, _)) => append(pending, bytes),
            None => self.input = Some((bytes.to_vec(), self.host.clock.now())),
        }
    }

    /// The page's window now has `dimensions`; the next turn follows it.
    pub fn resize(&mut self, dimensions: WindowDimensions) {
        self.host.dimensions = dimensions;
    }

    /// Turns the interface once.
    pub fn turn(&mut self) -> Turn {
        let Self {
            client,
            machines,
            step,
            screen,
            host,
            theme,
            locale,
            terminal,
            encoder: _,
            input,
            stage,
        } = self;
        let host = &*host;
        let chrome = Chrome {
            locale: *locale,
            theme,
        };
        let mode = &mut |request| terminal.write(request, host);
        let turned = match *stage {
            Stage::Ended(ended) => return Turn::Ended(ended),
            Stage::Starting => step.start(screen, host, mode, client, chrome, STARTING_CAPTURE),
            Stage::Running => {
                match step.advance(screen, host, mode, client, chrome, input.take()) {
                    Ok(ControlFlow::Continue(mut advanced)) => {
                        // The host's own work between the advance and the present, as the native
                        // shell's machine and Session work.
                        {
                            let (view, _dimensions, mut release) = step.host_turn();
                            advanced.redraw |=
                                machines.tick(client, view, advanced.now, &mut release);
                            advanced.redraw |= super::sessions::tick(view, *locale);
                        }
                        step.present(screen, host, mode, client, chrome, advanced)
                            .map(ControlFlow::Continue)
                    }
                    Ok(ControlFlow::Break(departure)) => Ok(ControlFlow::Break(departure)),
                    Err(failure) => Err(failure),
                }
            }
        };
        let ended = match turned {
            Ok(ControlFlow::Continue(again)) => {
                *stage = Stage::Running;
                return Turn::Continued {
                    drawn: screen.backend_mut().take_flushed(),
                    next: if again {
                        Duration::ZERO
                    } else {
                        client
                            .next_poll_delay()
                            .map_or(LONGEST_WAIT, |delay| delay.min(LONGEST_WAIT))
                    },
                };
            }
            Ok(ControlFlow::Break(departure)) => Ended::Departed(departure),
            Err(failure) => Ended::Failed(failure_kind(failure)),
        };
        // A gesture the interface admitted ends with it, and its streams close.
        step.finish(client);
        client.request_stop();
        if let Some((mut pending, _)) = input.take() {
            wipe(&mut pending);
        }
        *stage = Stage::Ended(ended);
        Turn::Ended(ended)
    }

    /// The cells on the page's screen, with the cursor while it shows.
    pub fn frame(&self) -> CellFrame {
        self.screen.backend().frame()
    }

    /// What the interface asks of the page's terminal now.
    pub const fn interaction(&self) -> Interaction {
        self.terminal.interaction
    }

    /// The window title the interface asks for; `None` leaves the page's own.
    pub fn title(&self) -> Option<&str> {
        self.terminal.title.as_ref().map(WindowTitle::as_str)
    }

    /// The effects due since the last call, in the order the interface asked for them.
    pub fn take_effects(&mut self) -> Vec<Effect> {
        std::mem::take(self.host.effects.get_mut())
    }
}

impl Drop for Tui {
    /// Input that never reached the interface may hold a login answer, so no copy stays behind.
    fn drop(&mut self) {
        if let Some((pending, _)) = &mut self.input {
            wipe(pending);
        }
    }
}

/// The pointer level the page's terminal starts with, as the native shell arms its terminal when
/// the pointer is on.
const STARTING_CAPTURE: PointerCaptureRequest = PointerCaptureRequest::ButtonOnly;

/// The modes the page's terminal starts with, as the native shell sets its terminal's: bracketed
/// paste, which stays on, focus reports and the starting pointer level.
const STARTING_INTERACTION: Interaction = Interaction {
    bracketed_paste: true,
    focus_reporting: true,
    mouse_tracking: MouseTracking::None,
    mouse_format: MouseFormat::Default,
}
.capturing(STARTING_CAPTURE);

impl Interaction {
    /// These modes once the interface asks for the pointer level `capture`. The menu's level asks
    /// for button tracking and then any motion, which takes the buttons too.
    const fn capturing(self, capture: PointerCaptureRequest) -> Self {
        let (mouse_tracking, mouse_format) = match capture {
            PointerCaptureRequest::Release => (MouseTracking::None, MouseFormat::Default),
            PointerCaptureRequest::ButtonOnly => (MouseTracking::Button, MouseFormat::Sgr),
            PointerCaptureRequest::AnyMotion | PointerCaptureRequest::MenuMotion => {
                (MouseTracking::Any, MouseFormat::Sgr)
            }
        };
        Self {
            mouse_tracking,
            mouse_format,
            ..self
        }
    }
}

/// The page's terminal as the interface sets it: its modes and its title.
struct PageTerminal {
    interaction: Interaction,
    /// The page shows the window titles the interface asks for.
    titles: bool,
    title: Option<WindowTitle>,
}

impl PageTerminal {
    /// Performs one mode request the way a terminal would, and queues on `host` what the page
    /// performs. The page's terminal answers no probe, and its frame is all of its canvas, so no
    /// padding takes the canvas's background.
    fn write(&mut self, request: ModeRequest, host: &PageHost) -> io::Result<()> {
        match request {
            ModeRequest::Bell => host.effect(Effect::Bell),
            ModeRequest::Clipboard(text) => host.effect(Effect::Clipboard(text)),
            ModeRequest::Notification(effect) => {
                let sound = effect.message.sound;
                match effect.delivery {
                    NotificationDelivery::Terminal | NotificationDelivery::System => {
                        host.effect(Effect::Notification(effect.message));
                    }
                    NotificationDelivery::Off | NotificationDelivery::Tui => {}
                }
                host.sound(sound);
            }
            ModeRequest::WindowTitle(title) => {
                if !self.titles {
                    return Err(io::ErrorKind::Unsupported.into());
                }
                self.title = title;
            }
            ModeRequest::PointerCapture(capture) => {
                self.interaction = self.interaction.capturing(capture);
            }
            // The page withholds every probe, the clipboard's too, so a paste stays the
            // page's own paste and no image is read from its clipboard.
            ModeRequest::HostBackground(_)
            | ModeRequest::GraphicsQuery(_)
            | ModeRequest::PointerAdmissionQuery(_)
            | ModeRequest::GraphemeQuery(_)
            | ModeRequest::EnableGraphemeClustering
            | ModeRequest::AppearanceQuery(_)
            | ModeRequest::ClipboardRead(_)
            | ModeRequest::PasteEvents(_) => {}
        }
        Ok(())
    }
}

/// The page's side of each step: its window, its clock, and the effects it has yet to take. It
/// times nothing and never asks the shell to stop, and its terminal answers no probe.
struct PageHost {
    clock: Clock,
    dimensions: WindowDimensions,
    /// The effects due, in the order the interface asked for them.
    effects: RefCell<Vec<Effect>>,
}

impl PageHost {
    fn effect(&self, effect: Effect) {
        self.effects.borrow_mut().push(effect);
    }

    /// Queues `sound` unless it is silence.
    fn sound(&self, sound: NotificationSound) {
        if sound != NotificationSound::None {
            self.effect(Effect::Sound(sound));
        }
    }
}

impl ViewportSource for PageHost {
    fn window_dimensions(&self) -> io::Result<Option<WindowDimensions>> {
        Ok(Some(self.dimensions))
    }
}

impl FrameHost for PageHost {
    type Timing = Untimed;

    fn time_frame(&self) -> Option<Untimed> {
        None
    }

    fn notification_sound(&self, sound: NotificationSound) {
        self.sound(sound);
    }
}

impl StepHost for PageHost {
    type Dispatch = Untimed;

    fn now(&self) -> Instant {
        self.clock.now()
    }

    fn stop_requested(&self) -> bool {
        false
    }

    fn time_dispatch(&self) -> Option<Untimed> {
        None
    }

    fn withholds_queries(&self) -> bool {
        true
    }

    fn system_appearance() -> HostAppearance {
        HostAppearance::Unknown
    }
}

/// The timing of a host that measures nothing: no value exists.
enum Untimed {}

impl FrameTiming for Untimed {
    fn buffer_started(&mut self) {
        match *self {}
    }

    fn buffer_prepared(&mut self) {
        match *self {}
    }

    fn finish(self, _succeeded: bool) {
        match self {}
    }
}

impl DispatchTiming for Untimed {
    fn finish(self, _succeeded: bool) {
        match self {}
    }
}

/// The kind of error a failed step ended with; the screen cannot fail.
fn failure_kind(failure: LoopFailure<Infallible>) -> io::ErrorKind {
    match failure {
        LoopFailure::Input(error) | LoopFailure::Viewport(error) => error.kind(),
        LoopFailure::Terminal(never) => match never {},
    }
}

/// Appends `bytes` to `pending`; when `pending` must grow, its old storage is wiped first, since
/// typed input may be a login answer.
fn append(pending: &mut Vec<u8>, bytes: &[u8]) {
    if pending.capacity() - pending.len() < bytes.len() {
        let mut grown = Vec::with_capacity(pending.len().saturating_add(bytes.len()));
        grown.extend_from_slice(pending);
        wipe(pending);
        *pending = grown;
    }
    pending.extend_from_slice(bytes);
}

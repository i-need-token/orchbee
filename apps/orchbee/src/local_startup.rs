//! Coordinates local activation, inherited-terminal admission, bounded startup geometry
//! waiting, and transfer of the prepared surface into the TUI. It does not own Server lifetime
//! after activation or define terminal mode restoration policy.

// module-layer: composition

use crate::{
    cli::{
        StartRestart,
        update::{TerminalOpened, TerminalOpening},
    },
    client_view::{Bindings, ClientView},
    local_activation,
    localization::Locale,
    startup_wait::{
        self, InheritedWaitInput, InheritedWaitViewport, StartupWait, WaitPrompt,
        startup_presentable_area,
    },
    terminal_device::InheritedTerminal,
    terminal_lifecycle::{InheritedTerminalModes, TerminalModeGuard},
    termination_signal::TerminationSignal,
    tui_layout, tui_shell,
    workbench_client::TerminalStatus,
};
use std::{
    io::{self, Write},
    sync::mpsc::{self, Sender},
    thread::{self, JoinHandle},
    time::{Duration, Instant},
};

// The verdict enum is owned by the shared activation core so the core has
// no dependency back on this adapter; the re-export keeps the TUI call
// sessions and the localization routing on their existing path.
pub(crate) use crate::local_activation::StartupFailure;

mod fallback;
mod older_session;

/// How long the start may take before the TUI shows, counted again once a Session too old to join
/// was restarted or stopped.
const STARTUP: Duration = Duration::from_secs(20);
/// How long the start stays silent before it says that it goes on, and before it says that it
/// installs a version.
const SILENT_START: Duration = Duration::from_millis(500);
const SILENT_UPDATE: Duration = Duration::from_secs(1);

/// What a person started the TUI with.
#[derive(Clone, Copy, Eq, PartialEq)]
pub(crate) enum TuiStart {
    /// `orchbee` itself, which opens Orchbee and so installs a version that waits first.
    Opening,
    /// `orchbee session attach`, which opens the Session it names and installs nothing.
    Attach,
}

/// Runs the TUI until it closes, answering the version a click on Update left for, or the one this
/// start installed in place of opening a TUI. Its start is recorded for the fallback after a failed
/// move beside it.
pub(crate) fn run(start: TuiStart, locale: Locale, mouse: bool) -> crate::relaunch::TuiOutcome {
    fallback::with_start_recorded(fallback::record_start, || run_tui(start, locale, mouse))
}

fn run_tui(start: TuiStart, locale: Locale, mouse: bool) -> crate::relaunch::TuiOutcome {
    // A TUI inside a terminal of the Session it selects could select its own hosting terminal.
    if local_activation::inside_selected_session().map_err(|_| StartupFailure::Runtime)? {
        return Err(StartupFailure::AlreadyInSession);
    }
    let inherited = InheritedTerminal::admit().map_err(|_| StartupFailure::Terminal)?;
    if start == TuiStart::Opening {
        match install_waiting_version(locale) {
            TerminalOpened::Own => {}
            TerminalOpened::Installed(version) => return Ok(Some(version)),
            TerminalOpened::Interrupted => return Ok(None),
        }
    }
    let mut deadline = Instant::now() + STARTUP;
    let startup_cwd = std::env::current_dir().ok();
    // A temporary zero-cell report is not drawable yet but is not a fault
    // either; the bounded wait keeps polling instead of failing admission.
    let reported = match inherited.window_dimensions() {
        Ok(dimensions) => Some(dimensions),
        Err(error) if error.kind() == io::ErrorKind::InvalidData => None,
        Err(_) => return Err(StartupFailure::Terminal),
    };
    let dimensions = match reported {
        Some(dimensions) if startup_presentable_area(dimensions).is_some() => dimensions,
        _ => match await_geometry(&inherited, locale, deadline) {
            StartupWait::Available(dimensions) => dimensions,
            StartupWait::Cancelled => return Ok(None),
            StartupWait::TimedOut => return Err(StartupFailure::TimedOut),
            StartupWait::Fault(error) => return Err(failure(error, StartupFailure::Terminal)),
        },
    };
    let geometry = tui_layout::terminal_geometry(dimensions, &ClientView::new(dimensions.columns))
        .ok()
        .flatten()
        .ok_or(StartupFailure::Terminal)?;
    let mut progress = DelayedProgress::startup(locale).map_err(|_| StartupFailure::Runtime)?;
    // The shared activation core owns cohort validation, rendezvous, the
    // socket-path budget, and the connect-or-activate loop; the TUI verdict
    // is exactly the `StartupFailure` it always derived.
    let started = match local_activation::activate_local_session(deadline) {
        Err(failure) if move_older_session(&failure.failure, &mut progress, locale) => {
            deadline = Instant::now() + STARTUP;
            local_activation::activate_local_session(deadline)
        }
        result => result,
    }
    .map_err(|failure| failure.failure)?;
    let allow_startup_directory = !matches!(
        started.restore_notice,
        Some(orchbee_local_runtime::CheckpointRestoreNotice::Empty)
    );
    // The launch directory is the absolute path the operating system reports, not typed input, so
    // directory startup does not wait on the directory-input adapter.
    let directory = crate::workbench_client::StartupDirectory::new(
        startup_cwd.as_deref(),
        locale,
        allow_startup_directory,
    );
    let notice = started.restore_notice.map(|notice| match notice {
        orchbee_local_runtime::CheckpointRestoreNotice::Recovered => {
            crate::client_view::Notice::CheckpointRecovered
        }
        orchbee_local_runtime::CheckpointRestoreNotice::Empty => {
            crate::client_view::Notice::CheckpointEmpty
        }
    });
    let mut client = started.client;
    client.set_submission_deadline(Some(deadline));
    let mut workbench_client = crate::workbench_client::start_local(
        client,
        geometry,
        &started.runtime_directory,
        directory.clone(),
    )
    .map_err(|_| StartupFailure::TerminalUnavailable)?;
    let ready = (|| {
        loop {
            local_activation::check_deadline(deadline).map_err(|failure| failure.failure)?;
            if workbench_client.startup_draw_ready() {
                local_activation::check_deadline(deadline).map_err(|failure| failure.failure)?;
                break;
            }
            match workbench_client.status() {
                TerminalStatus::Unavailable => return Err(StartupFailure::TerminalUnavailable),
                TerminalStatus::OutcomeUnknown => return Err(StartupFailure::OutcomeUnknown),
                _ => local_activation::pause(deadline).map_err(|failure| failure.failure)?,
            }
        }
        Ok(())
    })();
    if ready.is_err()
        && let Some(note) = directory
            .failure_note(locale)
            .map_err(|_| StartupFailure::Interface)?
    {
        io::stderr()
            .lock()
            .write_all(note.as_bytes())
            .map_err(|_| StartupFailure::Interface)?;
    }
    ready?;
    workbench_client.finish_startup();
    let updater = crate::release_update::Updater::start(Box::new(
        crate::cli::update::active_client_generations,
    ));
    let departure = updater.departure();
    workbench_client.host_mut().offer_updates(updater);
    drop(progress);
    tui_shell::run_prepared(
        locale,
        inherited,
        dimensions,
        workbench_client,
        mouse,
        notice,
    )
    .map_err(|_| StartupFailure::Interface)?;
    Ok(departure.take())
}

/// Installs the version that waits in the release store, if this opening may, and says so once that
/// takes long. Nothing of the TUI is up yet.
fn install_waiting_version(locale: Locale) -> TerminalOpened {
    if !crate::relaunch::can_leave() {
        return TerminalOpened::Own;
    }
    let Some(opening) = TerminalOpening::offered() else {
        return TerminalOpened::Own;
    };
    let mut progress = None;
    opening.install(
        &mut |version| {
            progress = DelayedProgress::start(SILENT_UPDATE, locale.startup_update(version)).ok();
        },
        locale,
    )
}

/// Moves a Session too old to join onto this version, unless the store holds this version back:
/// by itself where a restart keeps every terminal, as Desktop does, and where its terminals cannot
/// move at all, through the stop the Orchbee that started it makes once the person agrees. True
/// once the start may try again; the refusal stands otherwise.
fn move_older_session(
    failure: &StartupFailure,
    progress: &mut DelayedProgress,
    locale: Locale,
) -> bool {
    let StartupFailure::SessionTooOld(versions) = failure else {
        return false;
    };
    if crate::release_update::holds_back_own_version() {
        return false;
    }
    // The restart hands the Session to this build's Server and Worker, as `server restart` does,
    // keeping every terminal.
    match crate::cli::restart_for_start(locale) {
        StartRestart::Moved => return true,
        StartRestart::HostRequired => {}
        StartRestart::Stayed => return false,
    }
    // A Session from before version checks names no version whose Client could stop it.
    let Some(session) = versions.session.as_deref() else {
        return false;
    };
    // The question must not share its lines with a progress line still to come.
    progress.settle();
    let stopped = older_session::stop(session, &versions.client, locale);
    if stopped && let Ok(restarting) = DelayedProgress::startup(locale) {
        *progress = restarting;
    }
    stopped
}

fn await_geometry(inherited: &InheritedTerminal, locale: Locale, deadline: Instant) -> StartupWait {
    let (termination, input, output) = match (
        TerminationSignal::install(),
        InheritedWaitInput::open(inherited),
        inherited.output(),
    ) {
        (Ok(termination), Ok(input), Ok(output)) => (termination, input, output),
        _ => {
            return StartupWait::Fault(io::Error::other(
                "the inherited terminal could not arm the startup wait",
            ));
        }
    };
    let mut input = input;
    let mut output = output;
    let mut viewport = InheritedWaitViewport::new(inherited);
    let mut presentable = startup_presentable_area;
    let exit_hint = Bindings::startup_wait_hint(locale);
    startup_wait::await_presentable_geometry(
        || TerminalModeGuard::enter(InheritedTerminalModes::new(inherited.clone())),
        startup_wait::StartupWaitDeps {
            viewport: &mut viewport,
            input: &mut input,
            output: &mut output,
            termination: &termination,
            clock: &Instant::now,
            deadline,
            prompt: WaitPrompt {
                notice: locale.startup_wait_notice(),
                exit_hint: &exit_hint,
            },
            presentable: &mut presentable,
        },
    )
}

fn failure(error: io::Error, fallback: StartupFailure) -> StartupFailure {
    if error.kind() == io::ErrorKind::TimedOut {
        StartupFailure::TimedOut
    } else {
        fallback
    }
}
struct DelayedProgress {
    cancel: Option<Sender<()>>,
    task: Option<JoinHandle<()>>,
}
impl DelayedProgress {
    /// The line of a start that goes on.
    fn startup(locale: Locale) -> io::Result<Self> {
        Self::start(SILENT_START, locale.startup_progress().to_owned())
    }

    /// Writes `line` on standard error after `delay`, unless this ends sooner.
    fn start(delay: Duration, line: String) -> io::Result<Self> {
        let (cancel, receiver) = mpsc::channel();
        let task = thread::Builder::new()
            .name("orchbee-startup-progress".into())
            .spawn(move || {
                if matches!(
                    receiver.recv_timeout(delay),
                    Err(mpsc::RecvTimeoutError::Timeout)
                ) {
                    let _written = io::stderr().lock().write_all(line.as_bytes());
                }
            })?;
        Ok(Self {
            cancel: Some(cancel),
            task: Some(task),
        })
    }

    /// Ends the wait for the progress line; once this returns, the line no longer appears.
    fn settle(&mut self) {
        self.cancel.take();
        if let Some(task) = self.task.take() {
            let _joined = task.join();
        }
    }
}
impl Drop for DelayedProgress {
    fn drop(&mut self) {
        self.settle();
    }
}

//! Cancels the escape sequence a program stopped inside, in the terminal the Keeper holds for it.
//! It writes one CAN there, as the program itself could: a terminal takes it as the end of the
//! sequence it is in and ignores it otherwise. It neither reads the terminal nor touches the
//! program.
//!
//! On macOS and Linux the terminal is a device the Worker opens. On Windows a process writes to a
//! console only once it is attached to it, and then receives that console's control events, which
//! end it; so a short-lived process of this program does, never the Worker.

use std::{fs::OpenOptions, io};

use orchbee_local_runtime::Holding;

/// `CAN`, which ends the escape sequence a terminal is in.
const CANCEL: &[u8] = b"\x18";

/// Cancels the sequence the terminal of `holding` is in. The write is bounded; what the terminal
/// makes of it shows in its Host.
#[cfg(unix)]
pub(crate) fn cancel(holding: &Holding) -> io::Result<()> {
    use nix::fcntl::OFlag;
    use std::{io::Write as _, os::unix::fs::OpenOptionsExt as _};
    // The Keeper keeps the terminal's other end, so its device names no other terminal meanwhile.
    let device = holding.device.as_ref().ok_or(io::ErrorKind::NotFound)?;
    OpenOptions::new()
        .write(true)
        .custom_flags((OFlag::O_NOCTTY | OFlag::O_NONBLOCK).bits())
        .open(device)?
        .write_all(CANCEL)
}

/// Cancels the sequence the terminal of `holding` is in. The write is bounded; what the terminal
/// makes of it shows in its Host.
#[cfg(windows)]
pub(crate) fn cancel(holding: &Holding) -> io::Result<()> {
    windows::run_helper(holding.program)
}

/// Runs this process as the helper that writes to another process's console, when its `arguments`
/// ask for that.
#[cfg(windows)]
pub(crate) use windows::helper;

#[cfg(windows)]
mod windows {
    use std::{
        ffi::OsString,
        io::Write as _,
        os::windows::process::CommandExt as _,
        process::{Command, ExitCode, Stdio},
        thread,
        time::{Duration, Instant},
    };

    use ::windows::Win32::System::{
        Console::{ENABLE_PROCESSED_OUTPUT, ENABLE_VIRTUAL_TERMINAL_PROCESSING},
        Threading::DETACHED_PROCESS,
    };
    use orchbee_local_runtime::KeeperProcess;
    use winsafe::{AttachConsole, HPROCESS, PidParent, co};

    use super::{CANCEL, OpenOptions, io};

    /// The private argument that makes this program the helper, followed by the process ID and the
    /// creation time of a program on the console.
    const HELPER: &str = "--cancel-output";
    /// How long the helper may take to start, write and exit.
    const HELPER_BOUND: Duration = Duration::from_secs(2);

    pub(super) fn run_helper(program: KeeperProcess) -> io::Result<()> {
        let mut helper = Command::new(std::env::current_exe()?)
            .arg(HELPER)
            .arg(program.pid.to_string())
            .arg(program.created.to_string())
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            // Without a console of its own, so it can attach to the program's.
            .creation_flags(DETACHED_PROCESS.0)
            .spawn()?;
        let deadline = Instant::now() + HELPER_BOUND;
        loop {
            match helper.try_wait()? {
                Some(status) if status.success() => return Ok(()),
                Some(_) => return Err(io::Error::other("the console took no cancel")),
                None if Instant::now() >= deadline => {
                    helper.kill()?;
                    helper.wait()?;
                    return Err(io::ErrorKind::TimedOut.into());
                }
                None => thread::sleep(Duration::from_millis(10)),
            }
        }
    }

    pub(crate) fn helper(mut arguments: impl Iterator<Item = OsString>) -> Option<ExitCode> {
        if arguments.next()? != HELPER {
            return None;
        }
        let mut number = || arguments.next()?.to_str()?.parse().ok();
        let program = number().zip(number()).and_then(|(pid, created)| {
            Some(KeeperProcess {
                pid: u32::try_from(pid).ok()?,
                created,
            })
        });
        Some(match program.map(write_to_console_of) {
            Some(Ok(())) => ExitCode::SUCCESS,
            Some(Err(_)) | None => ExitCode::FAILURE,
        })
    }

    fn write_to_console_of(program: KeeperProcess) -> io::Result<()> {
        // Its open handle keeps the process ID from naming another process.
        let process =
            HPROCESS::OpenProcess(co::PROCESS::QUERY_LIMITED_INFORMATION, false, program.pid)
                .map_err(io::Error::other)?;
        let (created, _, _, _) = process.GetProcessTimes().map_err(io::Error::other)?;
        if u64::from(created) != program.created {
            return Err(io::ErrorKind::NotFound.into());
        }
        AttachConsole(PidParent::Pid(program.pid)).map_err(io::Error::other)?;
        let mut console = OpenOptions::new().read(true).write(true).open("CONOUT$")?;
        // A shell takes the console out of its escape-sequence mode once a program ends, and the
        // console then draws a control character instead of acting on it.
        let mode = winapi_util::console::mode(&console)?;
        let acting = mode | ENABLE_PROCESSED_OUTPUT.0 | ENABLE_VIRTUAL_TERMINAL_PROCESSING.0;
        if acting != mode {
            winapi_util::console::set_mode(&console, acting)?;
        }
        let written = console.write_all(CANCEL);
        if acting != mode {
            winapi_util::console::set_mode(&console, mode)?;
        }
        written
    }
}

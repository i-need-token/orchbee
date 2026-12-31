//! Does something on the console of a terminal's program. A process writes to a console, or sets
//! anything in it, only once it is attached to it, and then receives that console's control events,
//! which end it; so a short-lived process of this program does, never the Worker.

use std::{
    ffi::{OsStr, OsString},
    io,
    os::windows::process::CommandExt as _,
    process::{Command, ExitCode, Stdio},
    thread,
    time::{Duration, Instant},
};

use ::windows::Win32::System::Threading::DETACHED_PROCESS;
use orchbee_local_runtime::KeeperProcess;
use winsafe::{AttachConsole, HPROCESS, PidParent, co};

/// How long the helper may take to start, act and exit.
const BOUND: Duration = Duration::from_secs(2);
/// How often, and how far apart, a console is tried whose program is about to reach it.
const TRIES: usize = 50;
const GAP: Duration = Duration::from_millis(10);

/// What the helper does on the console it is attached to.
pub(crate) struct Deed {
    /// The private argument that makes this program the helper. The process ID and the creation
    /// time of a program on the console follow it, and then what `act` is given.
    pub(crate) option: &'static str,
    pub(crate) act: fn(Option<OsString>) -> io::Result<()>,
}

impl Deed {
    /// Has a helper do it on the console of `program`.
    pub(crate) fn run(&self, program: KeeperProcess, given: Option<&OsStr>) -> io::Result<()> {
        let mut helper = Command::new(std::env::current_exe()?)
            .arg(self.option)
            .arg(program.pid.to_string())
            .arg(program.created.to_string())
            .args(given)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            // Without a console of its own, so it can attach to the program's.
            .creation_flags(DETACHED_PROCESS.0)
            .spawn()?;
        let deadline = Instant::now() + BOUND;
        loop {
            match helper.try_wait()? {
                Some(status) if status.success() => return Ok(()),
                Some(_) => return Err(io::Error::other("the console did not take it")),
                None if Instant::now() >= deadline => {
                    helper.kill()?;
                    helper.wait()?;
                    return Err(io::ErrorKind::TimedOut.into());
                }
                None => thread::sleep(GAP),
            }
        }
    }
}

/// Runs this process as the helper when its `arguments` ask for one of `deeds`.
pub(crate) fn helper(
    mut arguments: impl Iterator<Item = OsString>,
    deeds: &[Deed],
) -> Option<ExitCode> {
    let option = arguments.next()?;
    let deed = deeds.iter().find(|deed| option == deed.option)?;
    let mut number = || arguments.next()?.to_str()?.parse::<u64>().ok();
    let program = number().zip(number()).and_then(|(pid, created)| {
        Some(KeeperProcess {
            pid: u32::try_from(pid).ok()?,
            created,
        })
    });
    let done = program
        .ok_or_else(|| io::ErrorKind::InvalidInput.into())
        .and_then(attach)
        .and_then(|()| (deed.act)(arguments.next()));
    Some(match done {
        Ok(()) => ExitCode::SUCCESS,
        Err(_) => ExitCode::FAILURE,
    })
}

fn attach(program: KeeperProcess) -> io::Result<()> {
    // Its open handle keeps the process ID from naming another process.
    let process = HPROCESS::OpenProcess(co::PROCESS::QUERY_LIMITED_INFORMATION, false, program.pid)
        .map_err(io::Error::other)?;
    let (created, _, _, _) = process.GetProcessTimes().map_err(io::Error::other)?;
    if u64::from(created) != program.created {
        return Err(io::ErrorKind::NotFound.into());
    }
    let mut tries = 1;
    while let Err(error) = AttachConsole(PidParent::Pid(program.pid)) {
        if tries >= TRIES {
            return Err(io::Error::other(error));
        }
        tries += 1;
        thread::sleep(GAP);
    }
    Ok(())
}

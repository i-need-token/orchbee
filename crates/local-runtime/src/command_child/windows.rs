//! Retains one Windows command's Job through root and descendant settlement.
use std::{
    io,
    process::{Command, ExitStatus},
    thread,
    time::{Duration, Instant},
};

use ::windows::Win32::System::Threading::{
    BELOW_NORMAL_PRIORITY_CLASS, CREATE_NO_WINDOW, DETACHED_PROCESS,
};
use process_wrap::std::{
    AllowBreakaway, ChildWrapper, CommandWrap, CreationFlags, JobObject, KillOnJobClose,
};
use winsafe::{HPROCESS, co};

mod capture;
mod program;
pub(crate) use capture::run_contained_command;
pub use capture::{
    run_background_command_exchange, run_contained_command_exchange, run_windows_command,
    run_windows_command_exchange,
};
pub use program::{resolve_windows_program, windows_system_program};

enum Settlement {
    Running,
    Failed,
    Complete(ExitStatus),
}

pub struct CommandChild {
    child: Box<dyn ChildWrapper>,
    settlement: Settlement,
}

use super::CommandSpawnFailure;

impl CommandChild {
    /// Assignment happens while suspended, before any command can spawn a child.
    pub fn spawn(command: Command) -> Result<Self, CommandSpawnFailure> {
        let mut wrapped = CommandWrap::from(command);
        wrapped
            .wrap(CreationFlags(CREATE_NO_WINDOW))
            .wrap(JobObject);
        Self::from_wrapped(wrapped)
    }

    /// As [`Self::spawn`], and the Job also ends every member when its last handle closes. Only
    /// this owner holds that handle, so the owning process's end, an exit, a kill or an abort that
    /// runs no destructor included, ends the command and everything it started.
    pub fn spawn_contained(command: Command) -> Result<Self, CommandSpawnFailure> {
        let mut wrapped = CommandWrap::from(command);
        wrapped
            .wrap(CreationFlags(CREATE_NO_WINDOW))
            .wrap(JobObject)
            .wrap(KillOnJobClose);
        Self::from_wrapped(wrapped)
    }

    /// As [`Self::spawn_contained`], and a process in the Job may create a child outside it by
    /// asking for `CREATE_BREAKAWAY_FROM_JOB`, as the Job Win32-OpenSSH gives each connection
    /// allows. A child that does not ask stays in the Job and ends with it.
    pub fn spawn_contained_allowing_breakaway(
        command: Command,
    ) -> Result<Self, CommandSpawnFailure> {
        let mut wrapped = CommandWrap::from(command);
        wrapped
            .wrap(CreationFlags(CREATE_NO_WINDOW))
            .wrap(JobObject)
            .wrap(KillOnJobClose)
            .wrap(AllowBreakaway);
        Self::from_wrapped(wrapped)
    }

    /// As [`Self::spawn_contained`], without a console, which spares the console host process Windows
    /// starts beside every other command. Only for a program that uses no console and starts its own
    /// children without one, as Git does: a console program started otherwise would open a window.
    pub fn spawn_contained_without_console(command: Command) -> Result<Self, CommandSpawnFailure> {
        let mut wrapped = CommandWrap::from(command);
        wrapped
            .wrap(CreationFlags(DETACHED_PROCESS))
            .wrap(JobObject)
            .wrap(KillOnJobClose);
        Self::from_wrapped(wrapped)
    }

    /// As [`Self::spawn_contained`], at below-normal priority. Every process the command starts
    /// inherits that priority, so the whole tree yields the processor to the person's programs.
    pub fn spawn_background(command: Command) -> Result<Self, CommandSpawnFailure> {
        let mut wrapped = CommandWrap::from(command);
        wrapped
            .wrap(CreationFlags(
                CREATE_NO_WINDOW | BELOW_NORMAL_PRIORITY_CLASS,
            ))
            .wrap(JobObject)
            .wrap(KillOnJobClose);
        Self::from_wrapped(wrapped)
    }

    fn from_wrapped(mut wrapped: CommandWrap) -> Result<Self, CommandSpawnFailure> {
        let mut created = false;
        let child = wrapped.spawn_with(|command| {
            let child = command.spawn()?;
            created = true;
            Ok(child)
        });
        // Release duplicate parent pipe writers before the caller drains output.
        drop(wrapped);
        let child = child.map_err(|error| CommandSpawnFailure { error, created })?;
        Ok(Self {
            child,
            settlement: Settlement::Running,
        })
    }

    pub fn id(&self) -> u32 {
        self.child.id()
    }

    /// The root's exact identity: its process ID and creation time. The retained root handle keeps
    /// the ID from naming another process while it is opened again here.
    ///
    /// # Errors
    ///
    /// Returns an error when the root cannot be opened or its times cannot be read.
    pub fn exact_identity(&self) -> io::Result<(u32, u64)> {
        let root = HPROCESS::OpenProcess(co::PROCESS::QUERY_LIMITED_INFORMATION, false, self.id())
            .map_err(io::Error::other)?;
        crate::process_observation::identity(&root)
            .map(|identity| (identity.pid(), identity.creation_time()))
    }

    /// Runs only on the retained command owner thread. A root exit is not completion
    /// until the owned Job has settled, even when a descendant holds output open. After a failed
    /// [`settle`](Self::settle) it ends the Job's members again and looks once without waiting:
    /// an empty Job completes the command, and one that still holds a member stays unknown.
    pub fn try_wait(&mut self) -> io::Result<Option<ExitStatus>> {
        match self.settlement {
            Settlement::Complete(status) => return Ok(Some(status)),
            Settlement::Failed => {
                self.child.start_kill()?;
                let status = self.child.try_wait()?.ok_or_else(unknown_settlement)?;
                self.settlement = Settlement::Complete(status);
                return Ok(Some(status));
            }
            Settlement::Running => {}
        }
        // Root polling never consumes the private completion port. We terminate
        // remaining descendants before asking the corrected wrapper for all exit.
        if self.child.inner_mut().try_wait()?.is_none() {
            return Ok(None);
        }
        self.settle().map(Some)
    }

    /// Waits at most `timeout` for the root process to exit and wakes at that exit. It reports
    /// root exit only: `try_wait` still owns the Job settlement and the exit status.
    pub fn wait_root_exit(&mut self, timeout: Duration) -> io::Result<bool> {
        if !matches!(self.settlement, Settlement::Running) {
            return Ok(true);
        }
        self.wait_root(timeout)
    }

    fn wait_root(&mut self, timeout: Duration) -> io::Result<bool> {
        if self.child.inner_mut().try_wait()?.is_some() {
            return Ok(true);
        }
        // The retained root handle keeps this process ID from being reused while we wait.
        let root = HPROCESS::OpenProcess(co::PROCESS::SYNCHRONIZE, false, self.child.id())
            .map_err(io::Error::other)?;
        let milliseconds = u32::try_from(timeout.as_millis()).unwrap_or(u32::MAX - 1);
        Ok(root
            .WaitForSingleObject(Some(milliseconds))
            .map_err(io::Error::other)?
            == co::WAIT::OBJECT_0)
    }

    /// Terminates remaining members, then observes the corrected wrapper's
    /// root-and-Job completion with a bounded cleanup budget. A call after a failed one tries
    /// again, since only the Job's own completion, never a cached root exit, counts as settled.
    pub fn settle(&mut self) -> io::Result<ExitStatus> {
        if let Settlement::Complete(status) = self.settlement {
            return Ok(status);
        }
        // Until the Job is seen complete, the command's settlement stays unknown.
        self.settlement = Settlement::Failed;
        self.child.start_kill()?;
        let deadline = Instant::now() + Duration::from_secs(5);
        let mut root_exited = false;
        loop {
            if let Some(status) = self.child.try_wait()? {
                self.settlement = Settlement::Complete(status);
                return Ok(status);
            }
            let remaining = deadline.saturating_duration_since(Instant::now());
            if remaining.is_zero() {
                return Err(io::ErrorKind::TimedOut.into());
            }
            // Sleep only while the Job's final notification trails the root's exit; each
            // read drains every notification already queued.
            if root_exited {
                thread::sleep(remaining.min(Duration::from_millis(1)));
            } else {
                root_exited = self.wait_root(remaining)?;
            }
        }
    }
}

impl Drop for CommandChild {
    fn drop(&mut self) {
        if !matches!(self.settlement, Settlement::Complete(_)) {
            // Best effort only: explicit settle owns every successful receipt.
            // Drop never hides a blocking wait or upgrades unknown settlement.
            let _ = self.child.start_kill();
        }
    }
}

fn unknown_settlement() -> io::Error {
    io::Error::other("Windows command Job settlement is unknown")
}

#[cfg(test)]
mod tests;

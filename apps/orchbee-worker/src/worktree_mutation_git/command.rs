//! Each Git command of a mutation, run by `orchbee-git-process` under one exact process owner with
//! bounded output, and its outcome in the mutation's failure vocabulary. A command runs for as long
//! as it shows that it moves; only a long silence ends it.
use super::{Abort, Context, failed};
use crate::worktree_mutation_job::Progress;
use orchbee_capability_node_protocol::{
    MAXIMUM_WORKTREE_DIAGNOSTIC_BYTES, WorktreeMutationError as Error, WorktreeMutationStage,
};
use orchbee_git_process::{GIT_PROGRAM, ObserveError, Observer, Output, Run};
use std::{
    io,
    path::Path,
    process::{Command, ExitStatus},
    sync::{Mutex, TryLockError, atomic::Ordering},
    thread,
    time::{Duration, Instant},
};

const MAXIMUM_OUTPUT_BYTES: usize = 64 * 1024;
/// How long a command that only reads the repository's records may say nothing.
const RECORDS_SILENCE: Duration = Duration::from_secs(60);
/// How long a command that reads or writes the checkout's files may say nothing. Git reports a
/// checkout at least once a second while it writes files, but a status says nothing until it has
/// read them all, and neither does a hook that installs what a checkout needs.
pub(super) const FILES_SILENCE: Duration = Duration::from_secs(10 * 60);

/// Held while a job's Git may write a repository's configuration.
static CONFIGURATION: Mutex<()> = Mutex::new(());

/// One Git command of a mutation.
pub(super) struct Call<'a> {
    pub(super) at: &'a str,
    pub(super) args: &'a [&'a str],
    pub(super) stage: WorktreeMutationStage,
    /// It may change the repository or the checkout.
    pub(super) mutation: bool,
    /// It reads or writes the checkout's files, however many there are.
    pub(super) files: bool,
    /// The index it uses instead of the worktree's own.
    pub(super) index: Option<&'a Path>,
    pub(super) input: Vec<u8>,
}

/// A command that ran to its end.
pub(super) struct Exit {
    pub(super) status: ExitStatus,
    /// The end of its standard error, without the progress it reported.
    pub(super) stderr: Vec<u8>,
}

impl Context<'_> {
    /// Runs `call`, handing its standard output to `read` as it arrives. Once `read` answers that it
    /// has read enough, by `false`, the command is ended and has no exit.
    pub(super) fn run(
        &mut self,
        call: Call<'_>,
        read: impl FnMut(&[u8]) -> bool,
    ) -> Result<Option<Exit>, Abort> {
        self.stage = call.stage;
        self.check()?;
        let mut command = Command::new(GIT_PROGRAM);
        crate::git_repository::configure(&mut command, Path::new(call.at), self.trust)
            .map_err(|_| self.failure(Error::InvalidRepository, vec![]))?;
        command.args(["-C", call.at]).args(call.args);
        if let Some(index) = call.index {
            command.env("GIT_INDEX_FILE", index);
        }
        // Begin the conservative handoff observation; a proven pre-creation
        // failure below restores the previous effect fact.
        let previous_effect = self.changed;
        self.changed |= call.mutation;
        let mut watch = Watch {
            context: self,
            silence: if call.files {
                self.files_silence
            } else {
                RECORDS_SILENCE
            },
            heard: Instant::now(),
            report: Report::default(),
            read,
        };
        // The Windows wrapper may fail after suspended creation or Job assignment.
        // Retire on post-creation failure; an observed no-child failure preserves
        // normal error reporting and does not poison the owner.
        let ended = Run::new(command).input(call.input).observe(&mut watch);
        let stderr = watch.report.end();
        self.progress.clear();
        match ended {
            Ok(status) => Ok(Some(Exit { status, stderr })),
            Err(ObserveError::Stopped(Halt::Enough)) => Ok(None),
            Err(ObserveError::Stopped(Halt::Abort(abort))) => Err(abort),
            Err(ObserveError::Pipe) => {
                self.changed = previous_effect;
                Err(self.failure(Error::Io, vec![]))
            }
            Err(ObserveError::Spawn(kind)) => {
                self.changed = previous_effect;
                Err(self.failure(
                    if kind == io::ErrorKind::NotFound {
                        Error::SpawnUnavailable
                    } else {
                        Error::SpawnFailed
                    },
                    vec![],
                ))
            }
            Err(ObserveError::Unsettled) => Err(Abort::PhysicalUnknown),
            Err(ObserveError::Io) => Err(self.failure(Error::Io, stderr)),
        }
    }

    /// Runs `call` and keeps its whole standard output, which is bounded.
    pub(super) fn output(&mut self, call: Call<'_>) -> Result<Output, Abort> {
        let mut stdout = Vec::new();
        let exit = self.run(call, |bytes| {
            let fits = stdout.len() + bytes.len() <= MAXIMUM_OUTPUT_BYTES;
            if fits {
                stdout.extend_from_slice(bytes);
            }
            fits
        })?;
        match exit {
            Some(Exit { status, stderr }) => Ok(Output {
                status,
                stdout,
                stderr,
            }),
            None => Err(self.failure(Error::TooLarge, vec![])),
        }
    }

    /// Runs one command that reads or changes only the repository's records.
    pub(super) fn git(
        &mut self,
        at: &str,
        args: &[&str],
        stage: WorktreeMutationStage,
        mutation: bool,
    ) -> Result<Output, Abort> {
        self.output(Call {
            at,
            args,
            stage,
            mutation,
            files: false,
            index: None,
            input: vec![],
        })
    }

    /// Runs one command that makes or deletes a branch, which may write the repository's
    /// configuration. Git fails at once where another Git has that file, so jobs that run side by
    /// side take turns.
    pub(super) fn branch(&mut self, at: &str, args: &[&str]) -> Result<Output, Abort> {
        let _turn = loop {
            match CONFIGURATION.try_lock() {
                Ok(turn) => break turn,
                Err(TryLockError::Poisoned(turn)) => break turn.into_inner(),
                Err(TryLockError::WouldBlock) => {
                    self.check()?;
                    thread::sleep(Duration::from_millis(10));
                }
            }
        };
        let mut branch = vec!["branch"];
        branch.extend(args);
        self.git(at, &branch, WorktreeMutationStage::Mutate, true)
    }

    pub(super) fn required(
        &mut self,
        at: &str,
        args: &[&str],
        stage: WorktreeMutationStage,
        mutation: bool,
    ) -> Result<Vec<u8>, Abort> {
        let output = self.git(at, args, stage, mutation)?;
        if !output.status.success() {
            return Err(self.failure(Error::GitFailed(output.status.code()), output.stderr));
        }
        Ok(output.stdout)
    }

    /// Fails where the command did. One that was ended because its reader had enough did not fail.
    pub(super) fn succeeded(&self, exit: Option<Exit>) -> Result<(), Abort> {
        match exit {
            Some(Exit { status, stderr }) if !status.success() => {
                Err(self.failure(Error::GitFailed(status.code()), stderr))
            }
            _ => Ok(()),
        }
    }

    pub(super) fn check(&self) -> Result<(), Abort> {
        if self.cancel.load(Ordering::Relaxed) {
            return Err(self.failure(Error::Cancelled, vec![]));
        }
        Ok(())
    }

    pub(super) fn failure(&self, error: Error, diagnostics: Vec<u8>) -> Abort {
        failed(self.stage, self.changed, error, diagnostics)
    }
}

/// Watches one running command: what it says, how long it has said nothing, and the job's cancel.
struct Watch<'a, 'b, F> {
    context: &'a Context<'b>,
    silence: Duration,
    heard: Instant,
    report: Report,
    read: F,
}

enum Halt {
    Abort(Abort),
    Enough,
}

impl<F: FnMut(&[u8]) -> bool> Observer for Watch<'_, '_, F> {
    type Stop = Halt;

    fn check(&mut self) -> Result<(), Halt> {
        self.context.check().map_err(Halt::Abort)?;
        if self.heard.elapsed() >= self.silence {
            return Err(Halt::Abort(self.context.failure(Error::Timeout, vec![])));
        }
        Ok(())
    }

    fn stdout(&mut self, bytes: &[u8]) -> Result<(), Halt> {
        self.heard = Instant::now();
        if (self.read)(bytes) {
            Ok(())
        } else {
            Err(Halt::Enough)
        }
    }

    fn stderr(&mut self, bytes: &[u8]) {
        self.heard = Instant::now();
        self.report.take(bytes, self.context.progress);
    }
}

/// What a command says on standard error. Git's reports on a checkout go to the job's progress; the
/// end of everything else is kept, because Git writes its final error last.
#[derive(Default)]
struct Report {
    line: Vec<u8>,
    kept: Vec<u8>,
}

impl Report {
    fn take(&mut self, bytes: &[u8], progress: &Progress) {
        // Git ends each report of its progress with a carriage return, so that the next replaces it.
        for part in bytes.split_inclusive(|byte| matches!(byte, b'\n' | b'\r')) {
            self.line.extend_from_slice(part);
            if part.ends_with(b"\n") || part.ends_with(b"\r") {
                self.end_line(progress);
            } else if self.line.len() > MAXIMUM_WORKTREE_DIAGNOSTIC_BYTES {
                self.keep();
            }
        }
    }

    fn end_line(&mut self, progress: &Progress) {
        let line = String::from_utf8_lossy(&self.line);
        match checked_out(&line) {
            // What follows the last file, such as a hook, counts none.
            Some((done, total)) if done >= total => progress.clear(),
            Some((done, total)) => progress.set(done, total),
            // The line Git writes before it does anything.
            None if line.starts_with("Preparing worktree (") => {}
            None => return self.keep(),
        }
        self.line.clear();
    }

    fn keep(&mut self) {
        self.kept.append(&mut self.line);
        let excess = self
            .kept
            .len()
            .saturating_sub(MAXIMUM_WORKTREE_DIAGNOSTIC_BYTES);
        self.kept.drain(..excess);
    }

    fn end(mut self) -> Vec<u8> {
        self.keep();
        self.kept
    }
}

/// The counts in Git's report on the files of a checkout, `Updating files:  70% (7061/10002)`.
fn checked_out(line: &str) -> Option<(u32, u32)> {
    let (_, counts) = line.strip_prefix("Updating files:")?.split_once("% (")?;
    let (done, rest) = counts.split_once('/')?;
    let (total, _) = rest.split_once(')')?;
    Some((done.parse().ok()?, total.parse().ok()?))
}

//! The Git a read starts, with the variables it needs beside the consumer's own.
use crate::platform;
use std::{ffi::OsString, process::Command};

/// Git for a command that only reads a repository. On Windows it is the Git behind the Git for
/// Windows launcher, where that launcher is what a command would start, with the environment the
/// launcher would give it; everywhere else, and in any doubt, it is the bare name.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ReadGit {
    program: OsString,
    /// The variables the launcher would set, by the environment it would have been given.
    environment: Vec<(&'static str, OsString)>,
}

impl ReadGit {
    /// Looks the program up as process creation would now.
    pub fn find() -> Self {
        match platform::git_behind_launcher() {
            Some((program, environment)) => Self {
                program: program.into_os_string(),
                environment,
            },
            None => Self {
                program: platform::GIT_PROGRAM.into(),
                environment: Vec::new(),
            },
        }
    }

    /// A command that starts this Git, in this process's environment.
    pub fn command(&self) -> Command {
        let mut command = Command::new(&self.program);
        command.envs(
            self.environment
                .iter()
                .map(|(name, value)| (name, value.as_os_str())),
        );
        command
    }
}

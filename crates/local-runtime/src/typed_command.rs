//! A command run the way a person's new terminal runs it: typed by its name into the shell that
//! terminal starts, after its profile or startup files, so the person's own alias or function of
//! that name applies, as it does when they type it. The caller owns the deadline, the cancellation
//! and what the output means; nothing of it is logged here.

use std::{ffi::OsStr, io, path::Path, time::Instant};

use crate::{CommandFailure, command_child::Dialogue, resolve_default_interactive_launch};

#[cfg(unix)]
mod unix;
#[cfg(windows)]
mod windows;

#[cfg(unix)]
use unix as platform;
#[cfg(windows)]
use windows as platform;

/// Startup files may print before the command; output past this is dropped.
const OUTPUT_LIMIT: usize = 256 * 1024;
/// Begins the line that the shell prints between its startup files' output and the command's.
const MARKER: &str = "orchbee-typed-command";
/// With a number behind it, names the variable that holds a value on its way to the shell, which reads
/// it there whatever the encoding of its script is.
const VALUE: &str = "ORCHBEE_TYPED_VALUE";

/// What is typed, and where.
#[derive(Clone, Copy, Debug, Default)]
pub struct TypedCommand<'a> {
    /// Typed without quotes, so that an alias of it applies: ASCII letters and digits, `.`, `_` and
    /// `-` alone, which no shell reads anything into.
    pub name: &'a str,
    /// Whether the program of that name itself runs, past the person's alias or function.
    pub itself: bool,
    /// Each reaches the command as it stands here.
    pub arguments: &'a [&'a str],
    /// The variables the command gets once the startup files ran, or without a value does not get.
    pub variables: &'a [(&'a str, Option<&'a OsStr>)],
    /// Where the shell starts; the person's home folder without one.
    pub folder: Option<&'a Path>,
    /// What the command is asked on its standard input, if it answers there.
    pub questions: Option<Questions<'a>>,
}

/// What a command is asked that serves another program over its standard input and output.
#[derive(Clone, Copy, Debug)]
pub struct Questions<'a> {
    /// Written once the startup files ran, which could read them otherwise.
    pub lines: &'a str,
    /// Whether what the command printed so far answers them. Its input ends then, and it with that.
    pub answered: fn(&str) -> bool,
}

/// What came of it.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct TypedOutput {
    /// What the name stood for, as PowerShell or the POSIX `type` calls it, such as `Application`,
    /// `Alias` or `Function`.
    pub kind: String,
    /// What the command printed on its standard output.
    pub printed: String,
    /// What the startup files and the command printed on the standard error.
    pub complained: String,
    pub exit_code: Option<i32>,
    pub failure: Option<CommandFailure>,
}

impl TypedOutput {
    /// Whether the command ended by itself and well.
    #[must_use]
    pub fn succeeded(&self) -> bool {
        self.exit_code == Some(0) && self.failure.is_none()
    }

    /// Whether the name stood for the person's own alias or function.
    #[must_use]
    pub fn wrapped(&self) -> bool {
        matches!(self.kind.as_str(), "Alias" | "Function" | "Filter")
    }
}

impl TypedCommand<'_> {
    /// Runs it until `deadline` at the latest. What it started ends with it. None when the shell
    /// did not get as far as the command.
    pub fn run(
        &self,
        deadline: Instant,
        interrupted: impl FnMut() -> io::Result<bool>,
    ) -> Option<TypedOutput> {
        let mut bytes = self.name.bytes();
        let plain = |byte: u8| byte.is_ascii_alphanumeric() || b"._-".contains(&byte);
        if self.name.is_empty() || !bytes.all(plain) {
            return None;
        }
        let shell = resolve_default_interactive_launch().ok()?;
        let begun = |printed: &[u8]| after_marker(&String::from_utf8_lossy(printed)).is_some();
        let answered = |printed: &[u8]| {
            let printed = String::from_utf8_lossy(printed);
            self.questions
                .zip(after_marker(&printed))
                .is_some_and(|(questions, (_, printed))| (questions.answered)(printed))
        };
        let dialogue = self.questions.map(|questions| Dialogue {
            begun: &begun,
            questions: questions.lines.as_bytes(),
            answered: &answered,
        });
        let output = platform::run(&shell.executable, self, dialogue, deadline, interrupted)?;
        let stdout = String::from_utf8_lossy(&output.stdout);
        let (kind, printed) = after_marker(&stdout)?;
        Some(TypedOutput {
            kind: kind.to_owned(),
            printed: printed.to_owned(),
            complained: String::from_utf8_lossy(&output.stderr).into_owned(),
            exit_code: output.exit_code,
            failure: output.failure,
        })
    }
}

/// Whether a person's new terminal finds the command `name`, as far as that is known by `deadline`.
#[must_use]
pub fn finds_command(name: &str, deadline: Instant) -> bool {
    platform::finds(name, deadline)
}

/// What the marker's line in `stdout` says, and all that follows it.
fn after_marker(stdout: &str) -> Option<(&str, &str)> {
    let mut rest = stdout;
    while !rest.is_empty() {
        let (line, next) = rest.split_once('\n').unwrap_or((rest, ""));
        let kind = line.strip_prefix(MARKER).map(str::trim);
        if let Some(kind) = kind.filter(|kind| !kind.is_empty()) {
            return Some((kind, next));
        }
        rest = next;
    }
    None
}

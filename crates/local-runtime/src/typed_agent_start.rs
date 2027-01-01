//! The line an Agent start types at the prompt of a shell that already runs, and the run mark a
//! typed line carries: one composition for every caller that types one, a Client's start in a Panel
//! and the Server's typed start and resume, so all of them type the same text into the same
//! shells. It builds text only; whether and when a line is typed stays with its caller.
use crate::command::{posix_command_line, posix_shell_word, windows_powershell_literal};
use crate::directory::{windows_cmd_agent_start_line, windows_powershell_agent_start_line};

#[cfg(test)]
mod tests;

/// The family of shell a line is typed into, by what the shell reads.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum TypedLineShell {
    /// PowerShell. The managed one strips a run mark and echoes its token.
    Powershell,
    /// cmd, which takes its line bare.
    Cmd,
    /// Managed zsh, bash or fish, which strip a run mark and echo its token.
    Posix,
    /// Any other shell, as Git Bash, Nushell or elvish, in the words all of them read alike and
    /// without a run mark.
    Plain,
}

impl TypedLineShell {
    /// The family of line this platform's shells read, for a budget check before any effect: a
    /// Windows Host starts PowerShell or cmd, a macOS or Linux Host zsh, bash or fish.
    pub const NATIVE: Self = if cfg!(windows) {
        Self::Cmd
    } else {
        Self::Posix
    };

    /// Whether the managed shell strips a run mark and runs the line with its token: PowerShell,
    /// zsh, bash and fish do; cmd and any other shell take the line bare.
    #[must_use]
    pub const fn takes_run_mark(self) -> bool {
        match self {
            Self::Powershell | Self::Posix => true,
            Self::Cmd | Self::Plain => false,
        }
    }
}

/// The most bytes of an Agent start's line before its run mark. The line is typed into an existing
/// shell, and every shell keeps cmd.exe's smaller limit.
const TYPED_LIMIT: usize = 8000;

/// The line that starts `program` with `arguments` when typed at `shell`'s prompt. Each shell
/// resolves the program as it resolves a line the person types, so their own alias or function of
/// that name runs, and every argument reaches the program as the literal word it is. Nothing when
/// the shell cannot carry a word, or when the line is longer than 8000 bytes, the limit of cmd.exe
/// that every shell keeps.
#[must_use]
pub fn typed_agent_start_line(
    shell: TypedLineShell,
    program: &str,
    arguments: &[String],
) -> Option<String> {
    match shell {
        TypedLineShell::Powershell => windows_powershell_agent_start_line(program, arguments),
        TypedLineShell::Cmd => windows_cmd_agent_start_line(program, arguments),
        TypedLineShell::Posix | TypedLineShell::Plain => posix_command_line(program, arguments),
    }
    .filter(|line| line.len() <= TYPED_LIMIT)
}

/// `line` typed into a shell that stands in another folder than `directory`, an absolute one, where
/// the line is to run: it takes the shell there first and leaves it there, and runs nothing where
/// that fails, except in a [plain](TypedLineShell::Plain) shell, since not all of those have `&&`.
/// Nothing when the shell cannot be told the folder's name, as cmd one with a `%`, which it expands
/// inside quotes too.
#[must_use]
pub fn line_in_directory(shell: TypedLineShell, directory: &str, line: &str) -> Option<String> {
    if directory.chars().any(char::is_control) {
        return None;
    }
    Some(match shell {
        TypedLineShell::Powershell => {
            let directory = windows_powershell_literal(directory);
            format!("Set-Location -LiteralPath {directory} -ErrorAction Stop; {line}")
        }
        TypedLineShell::Cmd if directory.contains(['"', '%']) => return None,
        TypedLineShell::Cmd => format!("cd /d \"{directory}\" && {line}"),
        TypedLineShell::Posix => {
            format!("builtin cd {} && {line}", posix_shell_word(directory)?)
        }
        // Single quotes mean the same to all of them, but how one stands inside them does not.
        TypedLineShell::Plain if directory.contains('\'') => return None,
        TypedLineShell::Plain if directory.starts_with('/') => format!("cd '{directory}'; {line}"),
        // A Windows folder, which each of them also knows by slashes. Some take a backslash for an
        // escape there.
        TypedLineShell::Plain => format!("cd '{}'; {line}", directory.replace('\\', "/")),
    })
}

/// `line`, the program and plain words that start it, with the environment variable `name` set to
/// `value` for that program alone: the shell goes on with what it had. Nothing when the shell
/// cannot be told the value.
#[must_use]
pub fn line_with_variable(
    shell: TypedLineShell,
    name: &str,
    value: &str,
    line: &str,
) -> Option<String> {
    if value.chars().any(char::is_control) {
        return None;
    }
    Some(match shell {
        TypedLineShell::Powershell => {
            let value = windows_powershell_literal(value);
            format!(
                "& {{ $usual = $env:{name}; $env:{name} = {value}; \
                 try {{ {line} }} finally {{ $env:{name} = $usual }} }}"
            )
        }
        // It has no way to set one for a single program, so another cmd runs the line. Inside its
        // quotes the value stands bare, as `set` would take a quote for a part of it.
        TypedLineShell::Cmd if value.contains(['"', '%', '^', '&', '|', '<', '>']) => return None,
        TypedLineShell::Cmd => {
            format!("%ComSpec% /d /c \"set {name}={value}&& {line}\"")
        }
        TypedLineShell::Posix => format!("{name}={} {line}", posix_shell_word(value)?),
        // As in `line_in_directory`.
        TypedLineShell::Plain if value.contains('\'') => return None,
        TypedLineShell::Plain if value.starts_with('/') => format!("{name}='{value}' {line}"),
        TypedLineShell::Plain => format!("{name}='{}' {line}", value.replace('\\', "/")),
    })
}

/// `line` as typed, marked with `run_token` for a shell that [strips the
/// mark](TypedLineShell::takes_run_mark): managed PowerShell's `<#orchbee-run:<token>#> ` comment,
/// or managed zsh's, bash's and fish's `: orchbee-run:<token>; ` no-op (`orchbee.zsh`,
/// `orchbee.bash`, `orchbee.fish`). Either shell runs the command with that token, echoes it in the
/// command's start and finish marks, and keeps neither form in the person's history. A marked
/// PowerShell without the managed wrapper reads its prefix as a block comment, and zsh, bash or
/// fish without it run the no-op first; both then run the command unchanged. cmd and a plain shell
/// get no mark, and neither does a line without a token.
#[must_use]
pub fn run_marked_line(line: &str, shell: TypedLineShell, run_token: Option<&str>) -> String {
    match (run_token, shell) {
        (Some(token), TypedLineShell::Powershell) => format!("<#orchbee-run:{token}#> {line}"),
        (Some(token), TypedLineShell::Posix) => format!(": orchbee-run:{token}; {line}"),
        (None, TypedLineShell::Powershell | TypedLineShell::Posix)
        | (_, TypedLineShell::Cmd | TypedLineShell::Plain) => line.to_owned(),
    }
}

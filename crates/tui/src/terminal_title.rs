//! Native chrome names for terminal titles, shared by queries and the main TUI: the program that a
//! console default title or a launch path names. The activity-prefix rule itself belongs to the
//! Workbench protocol, which the Server shares.

// module-layer: values

use orchbee_workbench_protocol::strip_terminal_title;

/// What native chrome shows for an automatic name.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum ChromeName<'a> {
    /// A program-set title or a person's Panel name, shown as written.
    Text(&'a str),
    /// A launched program, with the command that cmd appends to its console default title while
    /// it runs one.
    Program {
        program: Program<'a>,
        command: Option<&'a str>,
    },
    /// A new conversation with the Agent of this product name: a draft of its start, or the Agent
    /// a draft's start runs until it exits or the start fails.
    Conversation(&'a str),
    /// The page of ports and processes, which goes by its name in the Client's language.
    Processes,
    /// The usage page, which does too.
    Usage,
}

impl<'a> ChromeName<'a> {
    /// Console hosts title a window with the absolute path of its launched program until that
    /// program sets a title, and cmd extends it to `<path> - <command>` while it runs a command.
    /// The path is launch identity rather than a task name, so chrome names the program instead.
    pub(crate) fn of_title(title: &'a str) -> Option<Self> {
        strip_terminal_title(title).map(Self::of_stripped)
    }

    /// The same naming for a title already stripped, as the Server publishes every title and as
    /// this Client records a frame's title: a console default title still names its program, and
    /// nothing is stripped again.
    pub(crate) fn of_stripped(title: &'a str) -> Self {
        let console = console_program(title)
            .map(|program| Self::Program {
                program,
                command: None,
            })
            .or_else(|| {
                title.match_indices(" - ").find_map(|(end, separator)| {
                    let program = console_program(&title[..end])?;
                    let command = title[end + separator.len()..].trim();
                    Some(Self::Program {
                        program,
                        command: (!command.is_empty()).then_some(command),
                    })
                })
            });
        console.unwrap_or(Self::Text(title))
    }
}

/// A launched program as native chrome names it.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Program<'a> {
    /// A shell that chrome names by its product name.
    Shell(KnownShell),
    /// Any other program's file name without its directory or Windows executable extension.
    File(&'a str),
}

impl<'a> Program<'a> {
    /// Names the program at a path written with either separator. Matching ignores ASCII case, as
    /// Windows file names do, so every platform applies one rule.
    pub(crate) fn from_path(path: &'a str) -> Option<Self> {
        let name = path.rsplit(['\\', '/']).next().unwrap_or(path);
        let file = executable_stem(name).unwrap_or(name);
        if file.trim().is_empty() {
            return None;
        }
        Some(
            SHELLS
                .iter()
                .find(|(stem, _)| file.eq_ignore_ascii_case(stem))
                .map_or(Self::File(file), |&(_, shell)| Self::Shell(shell)),
        )
    }
}

/// Shells whose product name differs from their executable's file name.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum KnownShell {
    PowerShell,
    WindowsPowerShell,
    CommandPrompt,
    Bash,
    Zsh,
}

const SHELLS: [(&str, KnownShell); 5] = [
    ("pwsh", KnownShell::PowerShell),
    ("powershell", KnownShell::WindowsPowerShell),
    ("cmd", KnownShell::CommandPrompt),
    ("bash", KnownShell::Bash),
    ("zsh", KnownShell::Zsh),
];

/// Whether a title is what a shell gives its terminal at its prompt, to say where it stands:
/// `MINGW64:/c/code` in Git Bash, `name@host: ~/code` in the Bash of most Linux systems.
pub(crate) fn says_where_a_shell_stands(title: &str) -> bool {
    const MSYS: [&str; 6] = [
        "MSYS",
        "MINGW32",
        "MINGW64",
        "UCRT64",
        "CLANG64",
        "CLANGARM64",
    ];
    let Some((shell, place)) = title.split_once(':') else {
        return false;
    };
    let person = !shell.contains(char::is_whitespace)
        && shell.split_once('@').is_some_and(|(name, host)| {
            !name.is_empty() && !host.is_empty() && !host.contains('@')
        });
    let place = place.strip_prefix(' ').unwrap_or(place);
    (person || MSYS.contains(&shell)) && place.starts_with(['~', '/'])
}

/// The program that a console default title names: an absolute drive or UNC path to a Windows
/// executable.
fn console_program(title: &str) -> Option<Program<'_>> {
    let mut prefix = title.chars();
    let absolute = matches!(
        (prefix.next(), prefix.next(), prefix.next()),
        (Some(drive), Some(':'), Some('\\' | '/')) if drive.is_ascii_alphabetic()
    ) || title.starts_with(r"\\");
    let name = title.rsplit(['\\', '/']).next().unwrap_or(title);
    if absolute && executable_stem(name).is_some() {
        Program::from_path(title)
    } else {
        None
    }
}

/// A file name's stem when the name ends in a Windows executable extension.
fn executable_stem(name: &str) -> Option<&str> {
    let (stem, extension) = name.rsplit_once('.')?;
    (!stem.is_empty()
        && ["exe", "com", "bat", "cmd"]
            .iter()
            .any(|known| extension.eq_ignore_ascii_case(known)))
    .then_some(stem)
}

#[cfg(test)]
mod tests;

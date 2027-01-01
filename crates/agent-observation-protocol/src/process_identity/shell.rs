//! Interactive shell recognition for the root of a terminal's process sample. Owners that decide
//! whether a terminal runs anything beyond its shell read the root through this one rule.
use super::{POSIX_SHELLS, names_posix_shell, native_agent_basename};

/// How a terminal's root process reads as an interactive shell.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ShellRoot {
    /// `cmd`, `powershell` or `pwsh` started with only interactive switches or the Worker's fixed
    /// initialization, or `sh`, `bash`, `zsh` or `fish` started with only interactive or login
    /// options. Arbitrary command bodies, scripts and noninteractive launches do not qualify.
    Interactive,
    /// Another program, or a shell started to run something.
    Other,
    /// The root's image or arguments cannot be read.
    Unreadable,
}

/// The shells a platform's Terminal Host starts as a terminal's interactive root. Each platform
/// reads only its own family, so a POSIX shell rooting a Windows terminal stays another program.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum InteractiveShells<'a> {
    /// `cmd`, `powershell` and `pwsh`. `initializations` are the fixed PowerShell initializations of
    /// the Workers whose terminals may still run. Each finishes before the interactive prompt.
    Windows { initializations: &'a [&'a str] },
    /// `sh`, `bash`, `zsh` and `fish`.
    Posix,
}

/// Classifies a root from its actual image and its decoded arguments, reading only the shells of
/// the given family as interactive.
#[must_use]
pub fn classify_shell_root(
    image: Option<&str>,
    argv: Option<&[String]>,
    shells: InteractiveShells<'_>,
) -> ShellRoot {
    let Some(image) = image else {
        return ShellRoot::Unreadable;
    };
    let shell = native_agent_basename(image);
    let initializations = match shells {
        InteractiveShells::Posix if POSIX_SHELLS.contains(&shell.as_str()) => {
            return posix_shell_root(&shell, argv);
        }
        InteractiveShells::Windows { initializations }
            if matches!(shell.as_str(), "cmd" | "powershell" | "pwsh") =>
        {
            initializations
        }
        InteractiveShells::Posix | InteractiveShells::Windows { .. } => return ShellRoot::Other,
    };
    let Some(args) = argv else {
        return ShellRoot::Unreadable;
    };
    let Some((first, switches)) = args.split_first() else {
        return ShellRoot::Other;
    };
    if native_agent_basename(first) != shell {
        return ShellRoot::Other;
    }
    let runtime_initialization = shell != "cmd"
        && switches
            .last()
            .is_some_and(|script| initializations.contains(&script.as_str()));
    let flags = if switches.len() >= 3
        && runtime_initialization
        && switches[switches.len() - 2].eq_ignore_ascii_case("-Command")
        && switches[..switches.len() - 2]
            .iter()
            .any(|flag| flag.eq_ignore_ascii_case("-NoExit"))
    {
        &switches[..switches.len() - 2]
    } else {
        switches
    };
    let interactive = flags.iter().all(|arg| {
        let arg = arg.to_ascii_lowercase();
        if shell == "cmd" {
            matches!(
                arg.as_str(),
                "/d" | "/q" | "/a" | "/u" | "/v:on" | "/v:off" | "/e:on" | "/e:off"
            )
        } else {
            matches!(arg.as_str(), "-nologo" | "-noprofile" | "-noexit")
        }
    });
    if interactive {
        ShellRoot::Interactive
    } else {
        ShellRoot::Other
    }
}

/// The options that keep a POSIX shell interactive, as the Host's own interactive launch rule
/// (`interactive_shell.zig`) and the Server's launch capture admit them.
const POSIX_INTERACTIVE_OPTIONS: [&str; 7] =
    ["-i", "-l", "-il", "-li", "--login", "--noprofile", "--norc"];

/// A POSIX shell root is interactive when it carries only those options, and also what the Host
/// gives a shell its managed startup with: for a `bash` image a startup file named by `--rcfile`,
/// for a `fish` one a command run before its first prompt, `--init-command=<command>`. Its argv[0]
/// may name any POSIX shell: macOS's `sh` re-executes as `bash` or `zsh` with its arguments
/// unchanged, and a login shell's argv[0] starts with `-`.
fn posix_shell_root(image: &str, argv: Option<&[String]>) -> ShellRoot {
    let Some(args) = argv else {
        return ShellRoot::Unreadable;
    };
    let Some((first, options)) = args.split_first() else {
        return ShellRoot::Other;
    };
    let mut interactive = names_posix_shell(&native_agent_basename(first));
    let mut options = options.iter();
    while interactive && let Some(option) = options.next() {
        interactive = POSIX_INTERACTIVE_OPTIONS.contains(&option.as_str())
            || (image == "bash" && option == "--rcfile" && options.next().is_some())
            || (image == "fish" && option.starts_with("--init-command="));
    }
    if interactive {
        ShellRoot::Interactive
    } else {
        ShellRoot::Other
    }
}

/// The console host a Windows terminal's process tree carries beside its shell, never a program
/// the terminal runs.
#[must_use]
pub fn is_console_host(image: &str) -> bool {
    matches!(
        native_agent_basename(image).as_str(),
        "conhost" | "openconsole"
    )
}

/// Whether `image` belongs to the shell it runs beside and is no program a person runs there: a
/// console host, or `gitstatusd`, which reads the Git state for the prompts of Powerlevel10k as
/// long as their shell lives.
#[must_use]
pub fn stays_beside_shell(image: &str) -> bool {
    is_console_host(image) || native_agent_basename(image).starts_with("gitstatusd")
}

/// The strict idle-shell rule that admits typing a command into a terminal: the sample is
/// complete, its root is an interactive shell, and every other row belongs to that shell. A row
/// whose image cannot be read may be any program, so it refuses.
#[must_use]
pub fn idle_shell_only<'a>(
    root: ShellRoot,
    complete: bool,
    others: impl IntoIterator<Item = Option<&'a str>>,
) -> bool {
    complete
        && root == ShellRoot::Interactive
        && others
            .into_iter()
            .all(|image| image.is_some_and(stays_beside_shell))
}

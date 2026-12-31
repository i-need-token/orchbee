//! Windows terminal directory observations and process-local PowerShell synchronization.

// Invoke the original prompt first: preceding statements would overwrite `$?`
// on Windows PowerShell 5.1, so the wrapper captures it as a parameter default during
// binding. Single-quoted constant text also avoids that shell's command-line quoting
// differences. No launch argument is interpolated here. Typed commands get a shell-minted
// run boundary and leave OSC 133 completion to the user's shell integration. A line
// submitted with the run prefix stays out of PSReadLine history while the reader holds
// it, and the next prompt removes its session-history entry.
//
// The commands asset runs the text of `ORCHBEE_SHELL_COMMANDS`, in which a launch defines commands
// of Orchbee's own once the profile has defined the person's. The text clears the variable itself:
// the startup is so close to the limit below that it holds no more than the call.
//
// A profile may leave the shell in strict mode, in which reading a variable that is not set is an
// error, so what is Orchbee's own turns that off for itself.
//
// The start asset runs an Agent as the shell's first command when the launch sets
// `ORCHBEE_AGENT_START` to the line [`windows_agent_start_command`] composes. It clears the
// variable before anything runs, marks the run like a typed line, and runs the line as if it
// were typed. Without the variable it does nothing. The command travels in the environment,
// so the startup argument stays the same fixed bytes.
//
// The assets carry no comments and indent with tabs: the interactive startup is one
// `-Command` argument, and the Host samples a command line longer than 4096 UTF-16 units
// as unreadable, which hides the idle managed shell from Agent start.
const INITIALIZATION: &str = concat!(
    include_str!("windows/initialization.ps1"),
    include_str!("windows/reader.ps1"),
    include_str!("windows/commands.ps1"),
    include_str!("windows/start.ps1")
);
/// The one of the versions up to 0.1.0-beta.38, whose terminals stay open for weeks.
const EARLIER_INITIALIZATION: &str = concat!(
    include_str!("windows/earlier-initialization.ps1"),
    include_str!("windows/reader.ps1"),
    include_str!("windows/start.ps1")
);

/// Fixed initialization for runtime-owned interactive PowerShell processes.
/// Shared assets are also the Host's exact interactive-launch recognition input.
#[must_use]
pub fn windows_interactive_powershell_initialization() -> String {
    INITIALIZATION.to_owned()
}

/// Every [initialization](windows_interactive_powershell_initialization) that a terminal which
/// still runs may have been started with.
#[must_use]
pub fn windows_interactive_powershell_initializations() -> [&'static str; 2] {
    [INITIALIZATION, EARLIER_INITIALIZATION]
}

/// How PowerShell resolves an Agent's command name: as a line the person types at the prompt
/// resolves it, so their own alias or function of that name runs first, before an application or
/// script on the search path, and the first match only. A name that resolves to nothing stops the
/// line with PowerShell's own error before anything runs.
#[must_use]
pub fn windows_powershell_agent(program: &str) -> String {
    format!("& (Get-Command '{program}' -ErrorAction Stop | Select-Object -First 1)")
}

/// The line managed PowerShell runs as its first command with literal arguments, resolving the
/// program as [a typed line does](windows_powershell_agent). The short invocation suits plain
/// tokens; general argv uses the Windows adapter of a configured executable, which hands an alias
/// or function the literal values as its arguments.
#[must_use]
pub fn windows_agent_start_command(program: &str, arguments: &[String]) -> Option<String> {
    if !plain_agent_token(program) {
        return None;
    }
    if !arguments.iter().all(|argument| plain_agent_token(argument)) {
        return crate::command::windows_agent_invocation(program, arguments);
    }
    Some(
        std::iter::once(windows_powershell_agent(program))
            .chain(arguments.iter().map(|argument| format!("'{argument}'")))
            .collect::<Vec<_>>()
            .join(" "),
    )
}

/// [The same start](windows_agent_start_command) as one line typed at a managed PowerShell prompt:
/// the general argv adapter spans lines, so it travels encoded.
#[must_use]
pub fn windows_powershell_agent_start_line(program: &str, arguments: &[String]) -> Option<String> {
    let command = windows_agent_start_command(program, arguments)?;
    Some(if command.contains('\n') {
        crate::command::windows_script_line(&command)
    } else {
        command
    })
}

/// The line a marked cmd can take at its prompt. When an argument needs quoting, the encoded
/// Windows argv adapter carries it intact without exposing it to cmd expansion. The commands that
/// the launch defined for a PowerShell count there too.
#[must_use]
pub fn windows_cmd_agent_start_line(program: &str, arguments: &[String]) -> Option<String> {
    if !plain_agent_token(program) {
        return None;
    }
    if arguments.iter().all(|argument| plain_agent_token(argument)) {
        return Some(
            std::iter::once(program)
                .chain(arguments.iter().map(String::as_str))
                .collect::<Vec<_>>()
                .join(" "),
        );
    }
    crate::command::windows_cmd_agent_invocation(
        include_str!("windows/commands.ps1"),
        program,
        arguments,
    )
}

fn plain_agent_token(token: &str) -> bool {
    !token.is_empty()
        && token
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || b"._:=-".contains(&byte))
}

/// Decodes reported paths as observations; callers separately admit launchable path syntax. It
/// reads the spelling alone, so a machine of any platform reads a Windows terminal's report alike.
#[must_use]
pub fn windows_reported_directory(value: &str) -> Option<String> {
    let path = if let Some(uri) = value.strip_prefix("file://") {
        if uri.contains(['?', '#', '\\']) {
            return None;
        }
        let (host, path) = uri.split_once('/')?;
        if matches!(host, "." | "..")
            || host.contains(['@', ':', '%'])
            || host.chars().any(char::is_whitespace)
        {
            return None;
        }
        let path = super::percent_decoded(path)?.replace('/', "\\");
        if path.as_bytes().get(1) == Some(&b':') {
            path
        } else if !host.is_empty() && !host.eq_ignore_ascii_case("localhost") {
            format!("\\\\{host}\\{path}")
        } else {
            return None;
        }
    } else {
        value.to_owned()
    };
    if path.len() > super::OBSERVATION_LIMIT
        || path.chars().any(char::is_control)
        || !absolute(&path)
    {
        return None;
    }
    Some(path)
}

/// Whether `path` is absolute under a drive or UNC prefix, verbatim or not, as Windows reads its
/// spelling: `C:\` or `C:/`, `\\?\C:`, `\\server\share` with either separator, and `\\?\UNC\`. A
/// device path, another verbatim prefix, a path relative to a drive's current directory and one
/// rooted without a drive are refused. Observed UNC directories are data, not permission to launch
/// a Workspace there, so their validation stays independent of the narrower Workbench launch-path
/// contract.
fn absolute(path: &str) -> bool {
    let separator = |byte: &u8| matches!(byte, b'\\' | b'/');
    match path.as_bytes() {
        // A verbatim prefix is spelled with `\` and names a drive only exactly: alone, or before a
        // separator.
        [b'\\', b'\\', b'?', b'\\', rest @ ..] => match rest {
            [b'U', b'N', b'C', next, ..] => separator(next),
            [letter, b':'] => letter.is_ascii_alphabetic(),
            [letter, b':', next, ..] => letter.is_ascii_alphabetic() && separator(next),
            _ => false,
        },
        [first, second, rest @ ..] if separator(first) && separator(second) => {
            // `\\.\` names a device.
            if matches!(rest, [b'.', next, ..] if separator(next)) {
                return false;
            }
            let mut parts = rest.split(separator);
            matches!(
                (parts.next(), parts.next()),
                (Some(server), Some(share)) if !server.is_empty() && !share.is_empty()
            )
        }
        [letter, b':', root, ..] => letter.is_ascii_alphabetic() && separator(root),
        _ => false,
    }
}

/// The long-spelling equality behind [`super::same_existing_folder`]. An 8.3 short name always
/// carries `~`, so a pair without one needs no file-system lookup.
#[cfg(windows)]
pub(super) fn same_existing_folder(left: &str, right: &str) -> bool {
    if !left.contains('~') && !right.contains('~') {
        return false;
    }
    match (long_drive_folder(left), long_drive_folder(right)) {
        (Some(left), Some(right)) => {
            trimmed_separator(&left).eq_ignore_ascii_case(trimmed_separator(&right))
        }
        _ => false,
    }
}

/// The long spelling of an 8.3 short-name path, from [`long_drive_folder`]. A path without `~`
/// is never resolved, so ordinary spellings never reach the file system.
#[cfg(windows)]
pub(super) fn long_form_of_short_name(path: &str) -> Option<String> {
    if path.contains('~') {
        long_drive_folder(path)
    } else {
        None
    }
}

/// The long spelling Windows gives an absolute plain drive path on a local fixed disk or RAM disk,
/// read with `\` separators. Any other prefix, a relative path, a network, removable, optical,
/// unknown or missing drive, or a path Windows cannot resolve gives `None`.
#[cfg(windows)]
fn long_drive_folder(path: &str) -> Option<String> {
    let native = path.replace('/', "\\");
    let parsed = std::path::Path::new(&native);
    let Some(std::path::Component::Prefix(prefix)) = parsed.components().next() else {
        return None;
    };
    let std::path::Prefix::Disk(letter) = prefix.kind() else {
        return None;
    };
    if !parsed.is_absolute() || !is_local_fixed_or_ram_drive(letter) {
        return None;
    }
    winsafe::GetLongPathName(&native).ok()
}

/// Whether a drive's root is a fixed disk or a RAM disk. `GetDriveType` answers from the local
/// mount manager without contacting a server, so a remote drive is refused before
/// `GetLongPathName` could wait on its share.
#[cfg(windows)]
fn is_local_fixed_or_ram_drive(letter: u8) -> bool {
    let root = format!("{}:\\", char::from(letter));
    let drive = winsafe::GetDriveType(Some(root.as_str()));
    drive == winsafe::co::DRIVE::FIXED || drive == winsafe::co::DRIVE::RAMDISK
}

/// Drops trailing separators, but keeps the one that makes a drive root.
#[cfg(windows)]
fn trimmed_separator(path: &str) -> &str {
    let rest = path.trim_end_matches('\\');
    if rest.is_empty() || rest.ends_with(':') {
        path
    } else {
        rest
    }
}

//! What a process runs, read from its image and command line: the short name a person knows it by
//! (`vite`, not `node`), the command as it was typed (`npm run dev`, not the path of npm's script)
//! and the part it plays in a terminal.

use orchbee_agent_observation_protocol::{
    AgentProcessRecognition, classify_agent_process, is_console_host,
};
use orchbee_terminal_protocol::{ProcessProgram, process_arguments};
use orchbee_workbench_protocol::{MAXIMUM_PROCESS_COMMAND_BYTES, MAXIMUM_PROCESS_PROGRAM_BYTES};

/// The part a program plays in its terminal.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Role {
    /// Any other program, which a stop of what it runs may end with it.
    Program,
    /// A shell; `stays` when it goes on after the command it runs now.
    Shell {
        stays: bool,
    },
    /// An Agent's own program.
    Agent,
    /// A browser, its driver, or a program a debugging port was opened for.
    Browser,
    /// An editor or another desktop application.
    Application,
    /// A build daemon, which a build leaves behind.
    Daemon,
    Orchbee,
    /// The console a Windows program without a window of its own is given.
    ConsoleHost,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct Program {
    /// The name a person knows it by.
    pub(crate) name: String,
    /// The name and its arguments.
    pub(crate) command: String,
    /// The command with the folder of the script it runs, where it names one: what says whose a
    /// program in no terminal is.
    pub(crate) placed: Option<String>,
    pub(crate) role: Role,
    /// It names itself a Model Context Protocol server, which an Agent runs for itself.
    pub(crate) mcp: bool,
    /// The port its command opens for a debugger.
    pub(crate) inspector: Option<u16>,
    /// Node or another runtime of JavaScript runs it, which an environment variable can have open
    /// a port for a debugger too.
    pub(crate) javascript: bool,
}

impl Program {
    pub(crate) fn read(text: &ProcessProgram) -> Self {
        let arguments = process_arguments(text.image.as_deref(), text.command.as_deref());
        let image = text
            .image
            .as_deref()
            .map(base_name)
            .or_else(|| {
                arguments
                    .as_ref()
                    .and_then(|arguments| arguments.first())
                    .map(|first| base_name(first))
            })
            .unwrap_or_default();
        let rest = arguments
            .as_deref()
            .and_then(|arguments| arguments.get(1..))
            .unwrap_or_default();
        let lower = image.to_ascii_lowercase();
        let script = script(&lower, rest);
        let title = title(text.image.as_deref(), &lower, arguments.as_deref());
        let (name, shown) = match (&script, title.as_deref().and_then(<[_]>::split_first)) {
            (Some(script), _) => (script.name.clone(), &rest[script.after..]),
            (None, Some((name, words))) => (name.trim_end_matches(':').to_owned(), words),
            (None, None) => (image.to_owned(), rest),
        };
        let recognized = classify_agent_process(text.image.as_deref(), arguments.as_deref());
        let placed = script
            .as_ref()
            .map(|script| &rest[script.after - 1..])
            .filter(|words| words[0].contains(['/', '\\']))
            .map(|words| command("", words));
        Self {
            placed,
            role: role(&lower, &name, rest, arguments.is_some(), recognized),
            mcp: names_mcp(&name) || rest.iter().take(2).any(|argument| argument == "mcp"),
            inspector: inspector(&lower, rest),
            javascript: is_javascript(&lower),
            command: command(&name, shown),
            name: bounded(&name, MAXIMUM_PROCESS_PROGRAM_BYTES),
        }
    }

    /// What stands for a process that withholds both its image and its command.
    pub(crate) fn unnamed(pid: u32) -> Self {
        let name = format!("pid {pid}");
        Self {
            command: name.clone(),
            placed: None,
            name,
            role: Role::Program,
            mcp: false,
            inspector: None,
            javascript: false,
        }
    }

    pub(crate) fn is_unnamed(&self) -> bool {
        self.name.is_empty()
    }
}

/// The file name of `path` without the extension that only marks a Windows program.
fn base_name(path: &str) -> &str {
    let name = path.rsplit(['/', '\\']).next().unwrap_or(path);
    match name.len().checked_sub(4) {
        Some(stem) if name.is_char_boundary(stem) && name[stem..].eq_ignore_ascii_case(".exe") => {
            &name[..stem]
        }
        _ => name,
    }
}

/// The words of the title a program on macOS or Linux wrote over its own arguments, which leaves one:
/// npm says the command it was given (`npm run dev`), Postgres what each of its processes is for.
fn title(path: Option<&str>, image: &str, arguments: Option<&[String]>) -> Option<Vec<String>> {
    let [title] = arguments? else { return None };
    let own_name = base_name(title).trim_start_matches('-');
    if !path?.starts_with('/') || title.starts_with('/') || own_name.eq_ignore_ascii_case(image) {
        return None;
    }
    let words: Vec<String> = title.split_whitespace().map(str::to_owned).collect();
    (words.len() > 1 || interpreter_options(image).is_some()).then_some(words)
}

/// The script an interpreter runs: its name and how many arguments it and the options before it
/// take.
struct Script {
    name: String,
    after: usize,
}

fn is_python(image: &str) -> bool {
    image.strip_prefix("python").is_some_and(|version| {
        version
            .bytes()
            .all(|byte| byte.is_ascii_digit() || byte == b'.')
    })
}

type Options = &'static [&'static str];

/// The options of `interpreter` that take a value, and those that hold the program itself; none for
/// a program that runs no scripts.
fn interpreter_options(interpreter: &str) -> Option<(Options, Options)> {
    Some(match interpreter {
        "node" | "nodejs" | "electron" => (
            &[
                "-r",
                "--require",
                "--import",
                "--loader",
                "--experimental-loader",
                "-C",
                "--conditions",
                "--env-file",
                "--title",
            ],
            &["-e", "--eval", "-p", "--print"],
        ),
        "bun" | "deno" => (&["-r", "--preload", "--config", "-c"], &["-e", "--eval"]),
        "ruby" | "perl" | "php" => (&["-I", "-r", "-c", "-d"], &["-e", "-S"]),
        "java" | "javaw" => (
            &[
                "-cp",
                "-classpath",
                "--class-path",
                "-p",
                "--module-path",
                "--add-modules",
                "--add-opens",
                "--add-exports",
                "--add-reads",
            ],
            &[],
        ),
        "dotnet" => (&[], &[]),
        "py" | "pythonw" => (&["-W", "-X"], &["-c"]),
        _ if is_python(interpreter) => (&["-W", "-X"], &["-c"]),
        _ => return None,
    })
}

fn script(interpreter: &str, arguments: &[String]) -> Option<Script> {
    let (valued, inline) = interpreter_options(interpreter)?;
    let python = is_python(interpreter) || matches!(interpreter, "py" | "pythonw");
    let mut index = 0;
    while let Some(argument) = arguments.get(index) {
        if inline.contains(&argument.as_str()) {
            return None;
        }
        if python && argument == "-m" {
            let module = arguments.get(index + 1)?;
            return Some(Script {
                name: module.clone(),
                after: index + 2,
            });
        }
        if interpreter.starts_with("java") && argument == "-jar" {
            let archive = arguments.get(index + 1)?;
            return Some(Script {
                name: base_name(archive).to_owned(),
                after: index + 2,
            });
        }
        if valued.contains(&argument.as_str()) {
            index += 2;
            continue;
        }
        if argument.starts_with('-') || (interpreter == "py" && argument.starts_with("-3")) {
            index += 1;
            continue;
        }
        let name = match interpreter {
            // Both run a package's script or a subcommand as well as a file.
            "bun" | "deno" if !names_file(argument) => return None,
            "dotnet" => base_name(argument).strip_suffix(".dll")?.to_owned(),
            _ if interpreter.starts_with("java") => argument.rsplit('.').next()?.to_owned(),
            _ => script_name(argument),
        };
        return Some(Script {
            name,
            after: index + 1,
        });
    }
    None
}

fn names_file(argument: &str) -> bool {
    argument.contains(['/', '\\'])
        || [".js", ".mjs", ".cjs", ".ts", ".mts", ".cts", ".tsx", ".jsx"]
            .iter()
            .any(|extension| argument.ends_with(extension))
}

/// The name a person knows the script at `path` by: the package manager or package it belongs to,
/// the command a package installed it as, or its file name.
fn script_name(path: &str) -> String {
    let parts: Vec<&str> = path
        .split(['/', '\\'])
        .filter(|part| !part.is_empty())
        .collect();
    let file = parts.last().copied().unwrap_or(path);
    let stem = [".js", ".mjs", ".cjs"]
        .iter()
        .find_map(|extension| file.strip_suffix(extension))
        .unwrap_or(file);
    match stem {
        "npm-cli" => return "npm".to_owned(),
        "npx-cli" => return "npx".to_owned(),
        "npm" | "npx" | "pnpm" | "pnpx" | "yarn" => return stem.to_owned(),
        _ if stem.starts_with("yarn-") => return "yarn".to_owned(),
        _ => {}
    }
    if let Some(place) = parts.iter().rposition(|part| *part == "node_modules") {
        match parts.get(place + 1..) {
            Some([".bin", command, ..]) => return base_name(command).to_owned(),
            Some([scope, package, ..]) if scope.starts_with('@') && place + 2 < parts.len() => {
                return format!("{scope}/{package}");
            }
            Some([package, ..]) => return (*package).to_owned(),
            _ => {}
        }
    }
    let installed = parts
        .len()
        .checked_sub(2)
        .and_then(|folder| parts.get(folder))
        .is_some_and(|folder| matches!(*folder, "bin" | "Scripts" | "scripts" | "sbin"));
    if installed && !stem.is_empty() {
        return base_name(stem)
            .strip_suffix(".py")
            .unwrap_or(base_name(stem))
            .to_owned();
    }
    file.to_owned()
}

fn role(
    image: &str,
    name: &str,
    arguments: &[String],
    readable: bool,
    recognized: AgentProcessRecognition,
) -> Role {
    if is_console_host(image) {
        return Role::ConsoleHost;
    }
    if is_orchbee(image) {
        return Role::Orchbee;
    }
    if is_browser(image)
        || arguments
            .iter()
            .any(|argument| argument.starts_with("--remote-debugging-p"))
    {
        return Role::Browser;
    }
    if let Some(stays) = shell_stays(image, arguments, readable) {
        return Role::Shell { stays };
    }
    if matches!(
        recognized,
        AgentProcessRecognition::Interactive { .. }
            | AgentProcessRecognition::Noninteractive { .. }
            | AgentProcessRecognition::Unresolved {
                provider: Some(_),
                ..
            }
    ) {
        return Role::Agent;
    }
    if is_application(image) {
        return Role::Application;
    }
    if is_daemon(name) {
        return Role::Daemon;
    }
    Role::Program
}

/// Whether `image` is one of Orchbee's own programs, released or built for development and tests.
fn is_orchbee(image: &str) -> bool {
    let image = image.to_ascii_lowercase();
    image.starts_with("orchbee") || image.starts_with("ob-dev-") || image.starts_with("ob-test-")
}

fn is_browser(image: &str) -> bool {
    matches!(
        image,
        "chrome"
            | "chromium"
            | "chromium-browser"
            | "chrome-headless-shell"
            | "headless_shell"
            | "google chrome"
            | "google chrome for testing"
            | "google chrome canary"
            | "msedge"
            | "microsoft edge"
            | "brave"
            | "brave browser"
            | "firefox"
            | "minibrowser"
            | "playwright"
            | "chromedriver"
            | "msedgedriver"
            | "geckodriver"
            | "safaridriver"
    ) || image.starts_with("agent-browser")
}

/// Editors and other desktop applications people start from a terminal, whose ports are their own.
fn is_application(image: &str) -> bool {
    matches!(
        image,
        "code"
            | "code - insiders"
            | "code helper"
            | "cursor"
            | "windsurf"
            | "zed"
            | "trae"
            | "devenv"
            | "idea"
            | "idea64"
            | "webstorm"
            | "webstorm64"
            | "pycharm"
            | "pycharm64"
            | "goland"
            | "goland64"
            | "rider"
            | "rider64"
            | "clion"
            | "clion64"
            | "phpstorm"
            | "phpstorm64"
            | "rubymine"
            | "rubymine64"
            | "studio"
            | "studio64"
            | "fleet"
            | "sublime_text"
    )
}

/// Daemons build tools leave running for the next build.
fn is_daemon(name: &str) -> bool {
    matches!(
        name.to_ascii_lowercase().as_str(),
        "gradledaemon" | "kotlincompiledaemon" | "vbcscompiler" | "mspdbsrv" | "watchman"
    )
}

/// Whether the shell `image` goes on after what it runs now; none for a program that is no shell.
/// One whose arguments cannot be read is taken to go on, so nothing ends it.
fn shell_stays(image: &str, arguments: &[String], readable: bool) -> Option<bool> {
    let posix = matches!(
        image.trim_start_matches('-'),
        "sh" | "bash"
            | "zsh"
            | "fish"
            | "dash"
            | "ksh"
            | "csh"
            | "tcsh"
            | "nu"
            | "elvish"
            | "xonsh"
    );
    if !posix && !matches!(image, "cmd" | "powershell" | "pwsh") {
        return None;
    }
    if !readable {
        return Some(true);
    }
    let lower = || {
        arguments
            .iter()
            .map(|argument| argument.to_ascii_lowercase())
    };
    Some(if image == "cmd" {
        // The first of `/c` and `/k` decides, and the rest of the line is the command.
        lower()
            .find_map(|argument| match argument.get(..2) {
                Some("/k") => Some(true),
                Some("/c" | "/r") => Some(false),
                _ => None,
            })
            .unwrap_or(true)
    } else if posix {
        let mut arguments = arguments.iter();
        loop {
            match arguments.next().map(String::as_str) {
                None => break true,
                Some("--rcfile" | "--init-file" | "-o" | "+o" | "-O" | "+O") => {
                    arguments.next();
                }
                Some(option) if option.starts_with("--") => {}
                Some(option) if option.starts_with(['-', '+']) => {
                    if option.contains('c') {
                        break false;
                    }
                }
                Some(_) => break false,
            }
        }
    } else {
        lower().any(|argument| argument.len() >= 4 && "-noexit".starts_with(&argument))
            || !lower().any(|argument| {
                !argument.starts_with('-')
                    || ["-c", "-f", "-e"]
                        .iter()
                        .any(|option| argument.starts_with(option) && !argument.starts_with("-ex"))
            })
    })
}

/// Whether a word of `name` says it is a Model Context Protocol server.
fn names_mcp(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    lower.starts_with("@modelcontextprotocol/")
        || lower
            .split(|character: char| !character.is_ascii_alphanumeric())
            .any(|word| word.starts_with("mcp") || word.ends_with("mcp"))
}

fn is_javascript(image: &str) -> bool {
    matches!(image, "node" | "nodejs" | "bun" | "deno" | "electron")
}

/// The port the runtime's inspector listens on for this command.
fn inspector(image: &str, arguments: &[String]) -> Option<u16> {
    if !is_javascript(image) {
        return None;
    }
    arguments.iter().find_map(|argument| {
        let option = argument.strip_prefix("--inspect")?;
        let value = option.split_once('=').map(|(_, value)| value);
        let port = value.map_or(Some(9229), |value| {
            value.rsplit(':').next().and_then(|port| port.parse().ok())
        });
        Some(port.unwrap_or(9229))
    })
}

/// `name` and `arguments` on one line.
fn command(name: &str, arguments: &[String]) -> String {
    let mut line = name.to_owned();
    for argument in arguments {
        if line.len() > MAXIMUM_PROCESS_COMMAND_BYTES {
            break;
        }
        line.push(' ');
        if argument.is_empty() || argument.contains(char::is_whitespace) {
            line.push('"');
            line.push_str(argument);
            line.push('"');
        } else {
            line.push_str(argument);
        }
    }
    bounded(&line, MAXIMUM_PROCESS_COMMAND_BYTES)
}

/// `text` on one line without control characters, cut to `maximum` UTF-8 bytes with an ellipsis.
fn bounded(text: &str, maximum: usize) -> String {
    const ELLIPSIS: &str = "\u{2026}";
    let mut line = String::with_capacity(text.len().min(maximum));
    for character in text.trim().chars() {
        let character = if character.is_control() {
            ' '
        } else {
            character
        };
        if line.len() + character.len_utf8() > maximum {
            while line.len() + ELLIPSIS.len() > maximum {
                line.pop();
            }
            line.push_str(ELLIPSIS);
            break;
        }
        line.push(character);
    }
    line
}

//! Real shells read the typed line back as meant.
use super::{TypedLineShell, line_in_directory, line_with_variable};
use std::{fs, process::Command};

/// A variable of each shell, with the value `usual`.
const VARIABLE: &str = "ORCHBEE_TYPED_LINE_TEST";

/// The shells of this computer that take a typed line, each with the arguments before one line, and
/// what prints the folder it stands in.
fn shells() -> Vec<(
    TypedLineShell,
    &'static str,
    &'static [&'static str],
    &'static str,
)> {
    if cfg!(windows) {
        let git_bash = r"C:\Program Files\Git\bin\bash.exe";
        let mut shells = vec![
            (
                TypedLineShell::Powershell,
                "powershell.exe",
                &["-NoProfile", "-Command"][..],
                "[Console]::OutputEncoding=[Text.Encoding]::UTF8; (Get-Location).ProviderPath",
            ),
            (TypedLineShell::Cmd, "cmd.exe", &["/d", "/u", "/c"], "cd"),
        ];
        if std::path::Path::new(git_bash).is_file() {
            shells.push((
                TypedLineShell::Plain,
                git_bash,
                &["-c"],
                "cygpath -w \"$PWD\"",
            ));
        }
        shells
    } else {
        [
            (TypedLineShell::Posix, "/bin/bash"),
            (TypedLineShell::Posix, "/bin/zsh"),
            (TypedLineShell::Posix, "/usr/bin/fish"),
            (TypedLineShell::Posix, "/opt/homebrew/bin/fish"),
            (TypedLineShell::Plain, "/bin/sh"),
        ]
        .into_iter()
        .filter(|(_, shell)| std::path::Path::new(shell).is_file())
        .map(|(family, shell)| (family, shell, &["-c"][..], "pwd"))
        .collect()
    }
}

/// A folder's name can hold whatever its system allows: the shell reaches that folder, and the
/// line runs there, or not at all where the folder is gone. The words that any other shell reads
/// have neither a name with a quote nor the last of these.
#[test]
fn a_line_runs_in_the_folder_it_names_or_not_at_all() {
    let root = std::env::temp_dir().join(format!("orchbee-typed-folder-{}", std::process::id()));
    for name in [
        "plain",
        "a b & c",
        "it's (1) $HOME",
        "l\u{2019}\u{e9}t\u{e9} ^!",
    ] {
        let folder = root.join(name);
        fs::create_dir_all(&folder).unwrap();
        let folder = fs::canonicalize(&folder).unwrap();
        let folder = folder.to_str().unwrap().trim_start_matches(r"\\?\");
        for (family, shell, before, print) in shells() {
            let Some(line) = line_in_directory(family, folder, print) else {
                assert!(family == TypedLineShell::Plain && folder.contains('\''));
                continue;
            };
            let stood = printed(family, shell, before, &line);
            assert_eq!(stood.trim(), folder, "{shell}: {line}");
        }
    }
    let gone = root.join("gone");
    for (family, shell, before, _) in shells() {
        if family == TypedLineShell::Plain {
            continue;
        }
        let line = line_in_directory(family, gone.to_str().unwrap(), "echo ran").unwrap();
        let printed = printed(family, shell, before, &line);
        assert_eq!(printed.trim(), "", "{shell}: {line}");
    }
    fs::remove_dir_all(&root).unwrap();
    // cmd expands a variable's name even inside quotes, and a line cannot hold a line break.
    assert_eq!(
        line_in_directory(TypedLineShell::Cmd, r"C:\%PATH%", "x"),
        None
    );
    assert_eq!(line_in_directory(TypedLineShell::Posix, "/a\nb", "x"), None);
}

/// What a person set in their shell for every program is theirs: the line gives its own program
/// another value and leaves the shell as it was.
#[test]
fn a_line_gives_its_variable_to_its_own_program_alone() {
    for (family, shell, before, _) in shells() {
        let (print, next) = match family {
            TypedLineShell::Powershell => (
                format!(
                    "[Console]::OutputEncoding=[Text.Encoding]::UTF8; \
                     [Console]::WriteLine($env:{VARIABLE})"
                ),
                ";",
            ),
            TypedLineShell::Cmd => (format!("set {VARIABLE}"), "&"),
            TypedLineShell::Posix | TypedLineShell::Plain => (format!("printenv {VARIABLE}"), ";"),
        };
        for value in ["/plain", "/a b (c)", "/it's $HOME & \u{2019}x"] {
            let Some(line) = line_with_variable(family, VARIABLE, value, &print) else {
                let untellable = match family {
                    TypedLineShell::Cmd => value.contains('&'),
                    _ => family == TypedLineShell::Plain && value.contains('\''),
                };
                assert!(untellable, "{shell}: {value}");
                continue;
            };
            let mut bytes = output(family, shell, before, &format!("{line}{next} {print}"));
            // One cmd writes UTF-16 as it was asked to, and the other does not.
            bytes.retain(|byte| *byte != 0);
            let printed = String::from_utf8(bytes).unwrap();
            let lines: Vec<&str> = (printed.lines())
                .map(|line| line.trim().trim_start_matches(&format!("{VARIABLE}=")))
                .collect();
            assert_eq!(lines, [value, "usual"], "{shell}: {line}");
        }
    }
}

/// What the shell prints when it runs `line` from another folder.
fn output(family: TypedLineShell, shell: &str, before: &[&str], line: &str) -> Vec<u8> {
    let mut command = Command::new(shell);
    command.args(before).current_dir(std::env::temp_dir());
    match family {
        #[cfg(windows)]
        TypedLineShell::Cmd => std::os::windows::process::CommandExt::raw_arg(&mut command, line),
        _ => command.arg(line),
    };
    command.env(VARIABLE, "usual").output().unwrap().stdout
}

/// [`output`] as text.
fn printed(family: TypedLineShell, shell: &str, before: &[&str], line: &str) -> String {
    let bytes = output(family, shell, before, line);
    if family == TypedLineShell::Cmd {
        // As it was asked for.
        let units: Vec<u16> = (bytes.chunks_exact(2))
            .map(|pair| u16::from_le_bytes([pair[0], pair[1]]))
            .collect();
        String::from_utf16(&units).unwrap()
    } else {
        String::from_utf8(bytes).unwrap()
    }
}

//! The person's own status line gets what it would get alone, and writes what it would write.
use super::{super::scratch::Folder, Command, platform};
use std::{
    fs,
    io::Write as _,
    path::Path,
    process::{self, Stdio},
};

/// Passes on what it is told where it is asked to, as this program does.
#[cfg(windows)]
const PROGRAM: (&str, &str) = ("told.cmd", "@if \"%~4\"==\"--pass\" findstr \"^\"\r\n");
#[cfg(unix)]
const PROGRAM: (&str, &str) = ("told", "#!/bin/sh\n[ \"$4\" != --pass ] || cat\n");

/// Has the shell Antigravity uses run `command`, tells it `input`, and gives what it printed.
fn printed(command: &str, input: &str) -> String {
    #[cfg(windows)]
    let mut shell = {
        use std::os::windows::process::CommandExt as _;
        let mut shell = process::Command::new("cmd");
        shell.raw_arg(format!("/s /c \"{command}\""));
        shell
    };
    #[cfg(unix)]
    let mut shell = {
        let mut shell = process::Command::new("sh");
        shell.args(["-c", command]);
        shell
    };
    let mut shell = shell
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .unwrap();
    // A command that reads nothing may have ended already.
    let _ = shell.stdin.take().unwrap().write_all(input.as_bytes());
    let output = shell.wait_with_output().unwrap();
    assert!(output.status.success(), "{command}");
    String::from_utf8(output.stdout).unwrap().trim().to_owned()
}

fn written(folder: &Path) -> std::path::PathBuf {
    let program = folder.join(PROGRAM.0);
    fs::create_dir_all(folder).unwrap();
    fs::write(&program, PROGRAM.1).unwrap();
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt as _;
        fs::set_permissions(&program, fs::Permissions::from_mode(0o755)).unwrap();
    }
    program
}

#[test]
fn the_persons_own_status_line_writes_what_it_would_alone() {
    let folder = Folder::new();
    let there = written(&folder.path().join("odd (a) & b's"));
    let gone = there.with_file_name("gone");
    #[cfg(windows)]
    let own = "findstr /n \"^\"";
    // Its last line may be a comment.
    #[cfg(unix)]
    let own = "sed 's/^/1:/' # mine";
    let copy = there.with_file_name("run-1.json");
    for (program, copy) in [
        (&there, None),
        (&there, Some(copy.to_str().unwrap())),
        (&gone, None),
    ] {
        let command = |theirs| {
            platform::command(&Command {
                program: program.to_str().unwrap(),
                folder: folder.path().to_str().unwrap(),
                theirs,
                copy,
            })
            .unwrap()
        };
        assert_eq!(printed(&command(Some(own)), "{\"a\":1}\n"), "1:{\"a\":1}");
        assert_eq!(printed(&command(None), "{\"a\":1}\n"), "");
    }
}

/// Behind another command each of these would mean something else.
#[test]
fn a_command_that_cannot_stand_behind_another_is_left_alone() {
    let command = |theirs| {
        platform::command(&Command {
            program: "told",
            folder: "folder",
            theirs: Some(theirs),
            copy: None,
        })
    };
    #[cfg(windows)]
    let refused = [
        "one & two",
        "one | two",
        "one > file",
        "\"one",
        "(one)",
        "one ^",
    ];
    #[cfg(unix)]
    let refused = ["one \\"];
    for theirs in refused {
        assert_eq!(command(theirs), None, "{theirs}");
    }
    assert!(command("one \"two & three\" --four").is_some());
}

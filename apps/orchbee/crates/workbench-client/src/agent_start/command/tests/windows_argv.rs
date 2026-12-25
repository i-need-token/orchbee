//! Real Windows script and native argument boundaries, with an owned Job.

use super::*;
use process_wrap::std::{ChildWrapper, CommandWrap, CreationFlags, JobObject};
use std::{
    fs,
    os::windows::process::CommandExt as _,
    path::PathBuf,
    process::{Command, Stdio},
    thread,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

struct Fixture(PathBuf);
impl Drop for Fixture {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}
struct Child(Box<dyn ChildWrapper>);
impl Drop for Child {
    fn drop(&mut self) {
        let _ = self.0.start_kill();
        let _ = self.0.wait();
    }
}

/// Runs `command` in an owned Job with the fixture's search path and output file.
fn run(mut command: Command, path: &std::ffi::OsStr, output: &std::path::Path, context: &str) {
    command
        .env("ORCHBEE_START_ARGV_FILE", output)
        .env("PATH", path)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    let mut wrapped = CommandWrap::from(command);
    wrapped
        .wrap(CreationFlags(
            windows::Win32::System::Threading::CREATE_NO_WINDOW,
        ))
        .wrap(JobObject);
    let mut child = Child(wrapped.spawn().unwrap());
    let end = Instant::now() + Duration::from_secs(15);
    loop {
        if let Some(status) = child.0.try_wait().unwrap() {
            assert!(status.success(), "{context}: {status}");
            return;
        }
        assert!(Instant::now() < end, "{context}: timeout");
        thread::sleep(Duration::from_millis(10));
    }
}

#[test]
fn actual_windows_programs_receive_literal_arguments() {
    let root = std::env::temp_dir().join(format!(
        "orchbee-start-argv-{}-{}",
        std::process::id(),
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    fs::create_dir(&root).unwrap();
    let fixture = Fixture(root);
    let output = fixture.0.join("argv.json");
    let script = fixture.0.join("dump.cjs");
    fs::write(&script, "require('fs').writeFileSync(process.env.ORCHBEE_START_ARGV_FILE,JSON.stringify(process.argv.slice(2)))").unwrap();
    // What a program, a script and a person's own function each saw as their arguments.
    let witness = "[IO.File]::WriteAllText($env:ORCHBEE_START_ARGV_FILE,(ConvertTo-Json -InputObject @($args) -Compress),[Text.UTF8Encoding]::new($false))";
    fs::write(fixture.0.join("codex.ps1"), witness).unwrap();
    let batch = format!("@echo off\r\nnode.exe \"{}\" %*\r\n", script.display());
    for name in ["cursor-agent.cmd", "qoder.cmd"] {
        fs::write(fixture.0.join(name), &batch).unwrap();
    }
    // A regression must fail locally, never launch a real historical install.
    for name in ["agent.cmd", "qodercli.cmd", "codex.cmd", "claude.cmd"] {
        fs::write(fixture.0.join(name), b"@exit /b 23\r\n").unwrap();
    }
    let path = std::env::join_paths(
        std::iter::once(fixture.0.clone())
            .chain(std::env::split_paths(&std::env::var_os("PATH").unwrap())),
    )
    .unwrap();
    let values: Vec<String> = [
        "",
        "a b",
        "中文😀",
        "a'b",
        "a\"b",
        "trail\\",
        "%PATH%",
        "!literal!",
        "a&b",
        "$x;()`x",
    ]
    .into_iter()
    .map(str::to_owned)
    .collect();
    let plain: Vec<String> = ["--model", "haiku"].map(str::to_owned).to_vec();
    let native = [vec![script.to_str().unwrap().to_owned()], values.clone()].concat();
    let powershell = |line: Option<String>| (Shell::Powershell, line);
    for (program, (shell, line), expected) in [
        (
            "node.exe",
            powershell(orchbee_local_runtime::windows_powershell_agent_start_line(
                "node.exe", &native,
            )),
            &values,
        ),
        (
            "codex",
            powershell(launch("codex", None, &values, None, Shell::Powershell)),
            &values,
        ),
        (
            "cursor",
            powershell(launch("cursor", None, &values, None, Shell::Powershell)),
            &values,
        ),
        (
            "qodercli",
            powershell(launch("qodercli", None, &values, None, Shell::Powershell)),
            &values,
        ),
        // The person's own function of the command's name runs before an installed program.
        (
            "claude-code",
            powershell(launch(
                "claude-code",
                None,
                &values,
                None,
                Shell::Powershell,
            )),
            &values,
        ),
        (
            "claude-code",
            powershell(launch("claude-code", None, &plain, None, Shell::Powershell)),
            &plain,
        ),
        (
            "cursor",
            (
                Shell::Cmd,
                launch("cursor", None, &values, None, Shell::Cmd),
            ),
            &values,
        ),
        (
            "cursor",
            (Shell::Cmd, launch("cursor", None, &plain, None, Shell::Cmd)),
            &plain,
        ),
    ] {
        let line = line.unwrap();
        let context = format!("{program} in {shell:?}");
        let mut command;
        if shell == Shell::Powershell {
            // The shell stays after the Agent ends, so neither a helper nor the error policy may
            // leak into it.
            command = Command::new("powershell.exe");
            command.args([
                "-NoLogo",
                "-NoProfile",
                "-Command",
                &format!(
                    "function claude {{ {witness} }};$before=$ErrorActionPreference;{line};if($ErrorActionPreference -ne $before -or (Test-Path Function:q)){{throw 'launch scope leaked'}}"
                ),
            ]);
        } else {
            command = Command::new(
                PathBuf::from(std::env::var_os("SystemRoot").unwrap()).join("System32\\cmd.exe"),
            );
            command.raw_arg(format!("/d /s /c \"{line}\""));
        }
        run(command, &path, &output, &context);
        let observed: Vec<String> =
            serde_json::from_slice(&fs::read(&output).expect("argument witness")).unwrap();
        assert_eq!(&observed, expected, "{context}");
        fs::remove_file(&output).unwrap();
    }
}

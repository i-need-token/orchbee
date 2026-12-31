//! What the person has for `agy` stays theirs.
use super::*;
use orchbee_local_runtime::windows_interactive_powershell_initialization;
use std::{env, os::windows::process::CommandExt as _, path::PathBuf, process::Command};

/// What `agy` stands for in the end. The commands leave nothing else behind.
const SAYS: &str = "$own = Get-Command agy -ErrorAction Ignore | Select-Object -First 1
if ($own) { \"$($own.CommandType) $($own.Name) $($own.Definition)\" } else { 'nothing' }
if ($env:ORCHBEE_SHELL_COMMANDS) { 'and the text' }";

/// Only a real shell tells what the name stands for once a profile ran.
#[test]
fn actual_powershell_defines_agy_only_where_it_is_the_program() {
    let folder = env::temp_dir().join(format!("orchbee agy {}", std::process::id()));
    let (programs, scripts) = (folder.join("programs"), folder.join("scripts"));
    fs::create_dir_all(&programs).unwrap();
    fs::create_dir_all(&scripts).unwrap();
    // It is looked for by its name alone.
    fs::write(programs.join("agy.exe"), "").unwrap();
    let script = scripts.join("agy.cmd");
    fs::write(&script, "").unwrap();
    let ours = folder.join("it's here").join("ob-agy.exe");
    let is_ours = format!("Alias agy {}", ours.display());
    let is_script = format!("Application agy.cmd {}", script.display());
    let system = PathBuf::from(env::var_os("SystemRoot").unwrap()).join("System32");
    // What the profile did, the search path in front of the system's, and what the name stands for.
    let rows: [(&str, &[&Path], &str); 5] = [
        ("Set-StrictMode -Version Latest", &[&programs], &is_ours),
        ("function agy {}", &[&programs], "Function agy"),
        (
            "Set-Alias agy where.exe",
            &[&programs],
            "Alias agy where.exe",
        ),
        ("", &[&scripts, &programs], &is_script),
        ("", &[], "nothing"),
    ];
    let startup = windows_interactive_powershell_initialization();
    for shell in [
        system.join("WindowsPowerShell/v1.0/powershell.exe"),
        PathBuf::from(env::var_os("ProgramFiles").unwrap()).join("PowerShell/7/pwsh.exe"),
    ] {
        if !shell.is_file() {
            continue;
        }
        for (profile, first, expected) in rows {
            let path = first.iter().copied().chain([system.as_path()]);
            let output = Command::new(&shell)
                .args(["-NoLogo", "-NoProfile", "-NonInteractive", "-Command"])
                .arg(format!("{profile}\n{startup}\n{SAYS}"))
                .env(
                    SHELL_COMMANDS_VARIABLE,
                    commands(ours.to_str().unwrap()).unwrap(),
                )
                .env("PATH", env::join_paths(path).unwrap())
                .creation_flags(0x0800_0000)
                .output()
                .unwrap();
            let said = String::from_utf8_lossy(&output.stdout);
            assert_eq!(said.trim(), expected, "{} {profile}", shell.display());
        }
    }
    let _ = fs::remove_dir_all(&folder);
}

/// Only a real bash tells what the name stands for, with its own idea of paths and programs.
#[test]
fn actual_bash_runs_agy_by_ours_only_where_it_is_the_program() {
    let bash = PathBuf::from(env::var_os("ProgramFiles").unwrap()).join("Git/bin/bash.exe");
    if !bash.is_file() {
        return;
    }
    let folder = env::temp_dir().join(format!("orchbee agy bash {}", std::process::id()));
    let (programs, scripts) = (folder.join("programs"), folder.join("scripts"));
    fs::create_dir_all(&programs).unwrap();
    fs::create_dir_all(&scripts).unwrap();
    fs::write(programs.join("agy.exe"), "MZ").unwrap();
    let says = |who: &str| format!("#!/bin/sh\nprintf '%s' {who}\nprintf ' [%s]' \"$@\"\nexit 7\n");
    fs::write(scripts.join("agy"), says("script")).unwrap();
    let ours = folder.join("it's here").join("ob-agy.exe");
    fs::create_dir_all(ours.parent().unwrap()).unwrap();
    fs::write(&ours, says("ours")).unwrap();
    // What the startup file does, the search path, and what runs with which arguments.
    let rows: [(&str, &[&Path], &str); 4] = [
        ("", &[&programs], "ours [-p] [a  b] [$x] ended 7"),
        (
            "",
            &[&scripts, &programs],
            "script [-p] [a  b] [$x] ended 7",
        ),
        (
            "agy() { printf function; }",
            &[&programs],
            "function ended 0",
        ),
        ("", &[], "ended 127"),
    ];
    let startup = folder.join("startup");
    for (theirs, path, expected) in rows {
        fs::write(&startup, theirs).unwrap();
        let given = entries(Some((Shell::Bash, ours.to_str().unwrap())));
        let output = Command::new(&bash)
            .arg("--rcfile")
            .arg(&startup)
            .args(["-i", "-c", "agy -p 'a  b' '$x'; echo \" ended $?\""])
            .envs(given.filter_map(|(name, value)| Some((name, value?))))
            .env("PATH", env::join_paths(path).unwrap())
            .creation_flags(0x0800_0000)
            .output()
            .unwrap();
        let said = String::from_utf8_lossy(&output.stdout);
        assert_eq!(said.trim(), expected, "{theirs}");
    }
    let _ = fs::remove_dir_all(&folder);
}

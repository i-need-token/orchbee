use super::*;
use std::{
    fs,
    os::unix::fs::{PermissionsExt as _, symlink},
    path::Path,
    process::Command,
};

/// The person's own `agy` may name settings itself, and Antigravity takes only the last ones. Only a
/// real shell tells what the name stands for once its startup files ran.
#[test]
fn actual_shells_name_settings_only_to_the_program_itself() {
    let folder = std::env::temp_dir().join(format!("orchbee agy {}", std::process::id()));
    let (programs, scripts) = (folder.join("programs"), folder.join("scripts"));
    fs::create_dir_all(&programs).unwrap();
    fs::create_dir_all(&scripts).unwrap();
    // This program stands in for Antigravity. It refuses the option, which it does not know, and
    // otherwise lists its tests.
    symlink(std::env::current_exe().unwrap(), programs.join("agy")).unwrap();
    let script = scripts.join("agy");
    fs::write(&script, "#!/bin/sh\necho theirs \"$@\"\n").unwrap();
    fs::set_permissions(&script, fs::Permissions::from_mode(0o755)).unwrap();
    let start = AgentStartCommand::new("agy".to_owned(), vec!["--list".to_owned()]).unwrap();
    let settings = folder.join("it's here.json");
    let (named, theirs) = ("'settings'", "theirs --list");
    for shell in ["bash", "zsh", "fish"] {
        let places = ["/bin", "/usr/bin", "/usr/local/bin", "/opt/homebrew/bin"];
        let mut places = places.iter().map(|place| Path::new(place).join(shell));
        let Some(shell) = places.find(|shell| shell.is_file()) else {
            continue;
        };
        let executable = shell.to_str().unwrap();
        let line = with_settings(executable, &start, settings.to_str().unwrap()).unwrap();
        let function = if shell.ends_with("fish") {
            "function agy; echo theirs $argv; end"
        } else {
            "agy() { echo theirs \"$@\"; }"
        };
        let alias = if shell.ends_with("bash") {
            "shopt -s expand_aliases; alias agy='echo theirs'"
        } else {
            "alias agy='echo theirs'"
        };
        for (startup, first, expected) in [
            ("", &programs, named),
            (function, &programs, theirs),
            (alias, &programs, theirs),
            ("", &scripts, theirs),
        ] {
            let output = Command::new(&shell)
                .args(["-c", &format!("{startup}\neval \"$LINE\"")])
                .env("LINE", &line)
                .env("PATH", format!("{}:/usr/bin:/bin", first.display()))
                .env("HOME", &folder)
                .output()
                .unwrap();
            let said = [output.stdout, output.stderr].concat();
            let said = String::from_utf8_lossy(&said);
            assert!(
                said.contains(expected) && (expected == named || !said.contains(named)),
                "{executable} {startup}: {said}"
            );
        }
    }
    let _ = fs::remove_dir_all(&folder);
}

use super::*;
#[test]
fn a_development_or_test_build_runs_only_its_own_environment_on_the_far_computer() {
    use base64::Engine as _;
    // Builds never meet across environments: a test build's remote command names only its own
    // store and Client, so it can neither run nor reach a release installation's state there.
    assert!(!orchbee_local_runtime::is_release());
    let line = link_program(OWN);
    let encoded = line
        .split_whitespace()
        .skip_while(|word| *word != "-EncodedCommand")
        .nth(1)
        .unwrap_or_default();
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(encoded)
        .unwrap();
    let units = bytes
        .chunks_exact(2)
        .map(|pair| u16::from_le_bytes([pair[0], pair[1]]))
        .collect::<Vec<_>>();
    let script = String::from_utf16(&units).unwrap();
    let stem = orchbee_local_runtime::environment_stem();
    assert!(
        script.contains(&literal(&format!("Programs\\{stem}"))),
        "{script}"
    );
    assert!(
        script.contains(&literal(&format!("\\{stem}.exe"))),
        "{script}"
    );
    for release in ["Programs\\Orchbee", "\\orchbee.exe"] {
        assert!(!script.contains(&literal(release)), "{script}");
    }
    let posix = posix(LINK_HELPER, EARLIER_LINK_HELPER, Some(OWN));
    assert!(
        posix.contains(&format!("/.local/share/{stem}}}")),
        "{posix}"
    );
    assert!(posix.contains(&format!("/Programs/{stem}}}")), "{posix}");
    assert!(
        !posix.contains("/orchbee}") && !posix.contains("/Orchbee}"),
        "{posix}"
    );
}

#[test]
fn the_launch_line_parses_alike_in_every_remote_shell() {
    // The longest version a store names, with a test build's stem, `ob-test-` and 16 digits, the
    // longest the identity rules allow, makes the longest line of each kind.
    let longest = format!("1.{}", "0".repeat(62));
    assert!(store_version(&longest) && !store_version(&format!("{longest}0")));
    assert_eq!(
        orchbee_local_runtime::environment_kind(),
        orchbee_local_runtime::EnvironmentKind::Test
    );
    for line in [
        link_program(OWN),
        link_program(&longest),
        copy_program(VERSION, None).unwrap(),
        copy_program(&longest, Some(&remote())).unwrap(),
    ] {
        // `cmd.exe` refuses a command line over 8191 characters; Win32-OpenSSH passes the line to
        // PowerShell without escaping double quotes; the POSIX program sits in one single-quoted
        // word.
        assert!(line.len() < 8191, "{}", line.len());
        assert!(!line.contains('"'), "{line}");
        assert_eq!(line.matches('\'').count(), 2, "{line}");
        assert_eq!(line.lines().count(), 2, "{line}");
        // fish reads `\\` and `\'`, and csh `!`, even inside single quotes.
        for special in ["\\", "!"] {
            assert!(!line.contains(special), "{line}");
        }
        // A shell that globs the first line's word aborts the whole line: zsh does so for `^`, `~`
        // and `#` under `extendedglob`.
        let first = line.lines().next().unwrap_or_default();
        assert!(!first.contains(['*', '?', '[', '^', '~', '#']), "{first}");
    }
}

/// A remote install from addresses no test reaches.
fn remote() -> RemoteInstall {
    RemoteInstall::configured(
        Some("https://example.invalid/"),
        Some("https://example.invalid/feed.json"),
    )
    .unwrap()
}

/// The program `line` runs in PowerShell, decoded from its first line.
#[cfg(windows)]
fn encoded(line: &str) -> String {
    line.split_whitespace()
        .skip_while(|word| *word != "-EncodedCommand")
        .nth(1)
        .unwrap_or_default()
        .to_owned()
}

/// Runs `command`, writes `first` to its input, reads its output through [`READY`], writes
/// `then`, and returns its exit status, its whole output and its standard error, as the hub
/// drives a copy.
fn drive(mut command: Command, first: &[u8], then: &[u8]) -> (Option<i32>, Vec<u8>, Vec<u8>) {
    use std::io::{Read as _, Write as _};
    use std::process::Stdio;
    let mut child = command
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    let mut input = child.stdin.take().unwrap();
    let mut output = child.stdout.take().unwrap();
    input.write_all(first).unwrap();
    let mut seen = Vec::new();
    let mut byte = [0];
    while !seen.ends_with(format!("{READY}\n").as_bytes()) && output.read(&mut byte).unwrap() == 1 {
        seen.push(byte[0]);
    }
    input.write_all(then).unwrap();
    drop(input);
    output.read_to_end(&mut seen).unwrap();
    let mut errors = Vec::new();
    child
        .stderr
        .take()
        .unwrap()
        .read_to_end(&mut errors)
        .unwrap();
    (child.wait().unwrap().code(), seen, errors)
}

/// The launch line's and the copy line's PowerShell programs toward a store under a temporary
/// `LOCALAPPDATA`: the launch line reports the system even when it finds no Client, and a copy
/// places exactly the counted bytes and runs them as the link helper on the same input, whose later
/// bytes reach it untouched, while one whose bytes end early leaves no partial file. The copied
/// program is the system's `cmd.exe`, which ignores the helper's word and runs its input.
#[cfg(windows)]
#[test]
fn the_launch_line_reports_and_the_copy_line_places_the_client_on_windows() {
    let local = std::env::temp_dir().join(format!("ob-copy-line-{}", std::process::id()));
    std::fs::create_dir_all(&local).unwrap();
    let system = PathBuf::from(std::env::var_os("SystemRoot").unwrap()).join("System32");
    let powershell = |line: String| {
        let mut command = Command::new(system.join("WindowsPowerShell/v1.0/powershell.exe"));
        command
            .args(POWERSHELL_OPTIONS.split(' '))
            .args(["-EncodedCommand", &encoded(&line)])
            .env("LOCALAPPDATA", &local)
            .env_remove("ORCHBEE_INSTALL_DIR");
        command
    };
    let architecture = if cfg!(target_arch = "aarch64") {
        "aarch64"
    } else {
        "x86_64"
    };
    let (code, output, errors) = drive(powershell(link_program(OWN)), b"", b"");
    assert_eq!(code, Some(PROGRAM_NOT_FOUND));
    assert!(output.is_empty());
    assert_eq!(reported(&errors), Some(("windows", architecture)));

    // The launch line runs the hub's own version where the store holds it, and otherwise the
    // version the pointer names. Each program is the system's `cmd.exe`, which echoes the command
    // line that started it.
    let stem = orchbee_local_runtime::environment_stem();
    let store = local.join("Programs").join(stem);
    let place = |version: &str| {
        let folder = store.join("versions").join(version);
        std::fs::create_dir_all(&folder).unwrap();
        std::fs::copy(system.join("cmd.exe"), folder.join(format!("{stem}.exe"))).unwrap();
    };
    place("1.2.3");
    std::fs::write(
        store.join("active.json"),
        format!(
            "{{\"version\":1,\"active\":{{\"product\":\"1.2.3\",\"manifest\":\"{}\"}}}}",
            "0".repeat(64)
        ),
    )
    .unwrap();
    let ran = |line: String| {
        let (code, output, _) = drive(powershell(line), b"echo %CMDCMDLINE%\r\nexit 7\r\n", b"");
        assert_eq!(code, Some(7));
        String::from_utf8_lossy(&output).into_owned()
    };
    let output = ran(link_program(OWN));
    assert!(output.contains("versions\\1.2.3\\"), "{output}");
    assert!(output.contains(LINK_HELPER), "{output}");
    place(OWN);
    let output = ran(link_program(OWN));
    assert!(output.contains(&format!("versions\\{OWN}\\")), "{output}");
    std::fs::remove_dir_all(store.join("versions")).unwrap();
    std::fs::remove_file(store.join("active.json")).unwrap();

    // The hub writes the rest of the copy first, as the report asks.
    let report = format!("{REPORT} windows {architecture} {POWERSHELL_READS}");
    let rest = copy_rest(VERSION, None, report.as_bytes()).unwrap();
    let client = std::fs::read(system.join("cmd.exe")).unwrap();
    let first = [
        rest.as_bytes(),
        format!("{}\n", client.len()).as_bytes(),
        &client,
    ]
    .concat();
    let (code, output, _) = drive(
        powershell(copy_program(VERSION, None).unwrap()),
        &first,
        b"echo continued\r\nexit 7\r\n",
    );
    let output = String::from_utf8_lossy(&output).into_owned();
    assert_eq!(code, Some(7), "{output}");
    assert!(
        output.starts_with(&format!("{report}\n{READY}\n")),
        "{output}"
    );
    assert!(output.contains("\ncontinued"), "{output}");
    let stem = orchbee_local_runtime::environment_stem();
    let placed = local
        .join("Programs")
        .join(stem)
        .join(COPY_FOLDER)
        .join(format!("{stem}.exe"));
    assert_eq!(std::fs::read(&placed).unwrap(), client);

    let mut short = powershell(copy_program(VERSION, None).unwrap())
        .stdin(std::process::Stdio::piped())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .spawn()
        .unwrap();
    let counted = [
        rest.as_bytes(),
        format!("{}\n", client.len() + 1).as_bytes(),
        &client,
    ]
    .concat();
    std::io::Write::write_all(&mut short.stdin.take().unwrap(), &counted).unwrap();
    assert_eq!(short.wait().unwrap().code(), Some(PROGRAM_NOT_FOUND));
    assert!(!placed.with_extension("exe.part").exists());
    std::fs::remove_dir_all(&local).unwrap();
}

/// The copy line run by each login shell this computer has, as a macOS or Linux OpenSSH server
/// runs it, toward a store under a temporary `HOME`: a copied Client that fails ends the line with
/// its status, and one that exits 0 after reading a line is followed on the same input by the
/// installed release's program, under the login's own mask of files rather than the copy's.
#[cfg(unix)]
#[test]
fn the_copy_line_places_and_runs_the_counted_client_on_macos_and_linux() {
    use std::os::unix::fs::PermissionsExt as _;
    let home = std::env::temp_dir().join(format!("ob-copy-line-{}", std::process::id()));
    let stem = orchbee_local_runtime::environment_stem();
    let installed = home
        .join(".local/share")
        .join(stem)
        .join("versions")
        .join(VERSION);
    std::fs::create_dir_all(&installed).unwrap();
    let program = installed.join(stem);
    std::fs::write(
        &program,
        "#!/bin/sh\nprintf 'installed %s %s|' \"$(umask)\" \"$*\"\ncat\nexit 7\n",
    )
    .unwrap();
    std::fs::set_permissions(&program, std::fs::Permissions::from_mode(0o755)).unwrap();
    let mask = Command::new("/bin/sh")
        .args(["-c", "umask"])
        .output()
        .unwrap();
    let mask = String::from_utf8_lossy(&mask.stdout).trim().to_owned();
    let failing = b"#!/bin/sh\nprintf '%s|' \"$*\"\ncat\nexit 7\n".as_slice();
    let ending = b"#!/bin/sh\nread -r line\nprintf '%s %s|' \"$*\" \"$line\"\n".as_slice();
    for shell in SHELLS
        .into_iter()
        .filter(|shell| Path::new(shell).is_file())
    {
        for (client, then, after) in [
            (
                failing,
                b"after".as_slice(),
                "--machine-link|after".to_owned(),
            ),
            (
                ending,
                b"bye\nafter".as_slice(),
                format!("--machine-link bye|installed {mask} --machine-link|after"),
            ),
        ] {
            let first = [format!("{}\n", client.len()).as_bytes(), client].concat();
            let mut command = Command::new(shell);
            command
                .arg("-c")
                .arg(copy_program(VERSION, None).unwrap())
                .env("HOME", &home)
                .env_remove("ORCHBEE_INSTALL_DIR");
            let (code, output, _) = drive(command, &first, then);
            let output = String::from_utf8_lossy(&output).into_owned();
            assert_eq!(code, Some(7), "{shell}: {output}");
            let (platform, architecture) = reported(output.as_bytes()).unwrap();
            assert_eq!(
                platform,
                if cfg!(target_os = "macos") {
                    "macos"
                } else {
                    "linux"
                }
            );
            assert_eq!(
                output,
                format!("{REPORT} {platform} {architecture}\n{READY}\n{after}"),
                "{shell}"
            );
            let placed = home
                .join(".local/share")
                .join(stem)
                .join(COPY_FOLDER)
                .join(stem);
            assert_eq!(std::fs::read(placed).unwrap(), client);
        }
    }
    std::fs::remove_dir_all(&home).unwrap();
}

/// With a remote install, a copy line on macOS or Linux first runs the program the hub writes after
/// the report, which downloads the installer script and runs it with this version and the feed,
/// under the login's own mask and apart from the link's input: a script that installs answers
/// `installed` and runs the installed release's helper; one that could not download, or that
/// cannot be downloaded itself, answers `offline`, and the copy goes on; any other status answers
/// `failed` with it and the version the store's pointer makes active, and ends the line.
#[cfg(unix)]
#[test]
fn the_copy_line_has_the_remote_install_itself_first_on_macos_and_linux() {
    use std::os::unix::fs::PermissionsExt as _;
    let home = std::env::temp_dir().join(format!("ob-remote-install-{}", std::process::id()));
    let stem = orchbee_local_runtime::environment_stem();
    let installed = home
        .join(".local/share")
        .join(stem)
        .join("versions")
        .join(VERSION);
    std::fs::create_dir_all(&installed).unwrap();
    let pointer = home.join(".local/share").join(stem).join("active.json");
    std::fs::write(pointer, ACTIVE_POINTER).unwrap();
    let program = installed.join(stem);
    std::fs::write(
        &program,
        "#!/bin/sh\nread -r line\n\
        printf 'installed %s %s|%s' \"$(umask)\" \"$*\" \"$line\"\nexit 7\n",
    )
    .unwrap();
    std::fs::set_permissions(&program, std::fs::Permissions::from_mode(0o755)).unwrap();
    let scripts = |name: &str, status: i32| {
        let folder = home.join(name);
        std::fs::create_dir_all(&folder).unwrap();
        std::fs::write(
            folder.join("install.sh"),
            format!(
                "printf '%s|%s|%s|%s' \"$*\" \"$ORCHBEE_INSTALL_SH_FEED\" \"$(umask)\" \"$(cat)\" \
                >\"$HOME/asked\"\nexit {status}\n"
            ),
        )
        .unwrap();
        format!("file://{}/", folder.display())
    };
    let feed = "file:///feed/feed.json";
    let mask = Command::new("/bin/sh")
        .args(["-c", "umask"])
        .output()
        .unwrap();
    let mask = String::from_utf8_lossy(&mask.stdout).trim().to_owned();
    let client = b"#!/bin/sh\nprintf '%s|' \"$*\"\ncat\nexit 7\n".as_slice();
    let copied = [format!("{}\n", client.len()).as_bytes(), client].concat();
    let copies = (
        copied.as_slice(),
        b"after".as_slice(),
        7,
        format!("{OFFLINE}\n{READY}\n--machine-link|after"),
    );
    for (address, (input, then, code, answered)) in [
        (
            scripts("installs", 0),
            (
                b"after\n".as_slice(),
                b"".as_slice(),
                7,
                format!("{INSTALLED}\ninstalled {mask} --machine-link|after"),
            ),
        ),
        (scripts("offline", 10), copies.clone()),
        (
            scripts("refuses", 3),
            (
                b"".as_slice(),
                b"".as_slice(),
                1,
                format!("{FAILED} 3 9.8.7\n"),
            ),
        ),
        (
            format!("file://{}/", home.join("missing").display()),
            copies,
        ),
    ] {
        let _ = std::fs::remove_file(home.join("asked"));
        let remote = RemoteInstall::configured(Some(&address), Some(feed)).unwrap();
        let report = format!("{REPORT} linux x86_64");
        let program = remote.program(VERSION, report.as_bytes()).unwrap();
        let first = [program.as_bytes(), input].concat();
        let mut command = Command::new("/bin/sh");
        command
            .arg("-c")
            .arg(copy_program(VERSION, Some(&remote)).unwrap())
            .env("HOME", &home)
            .env_remove("ORCHBEE_INSTALL_DIR");
        let (status, output, _) = drive(command, &first, then);
        let output = String::from_utf8_lossy(&output).into_owned();
        let (platform, architecture) = reported(output.as_bytes()).unwrap();
        assert_eq!(status, Some(code), "{address}: {output}");
        assert_eq!(
            output,
            format!("{REPORT} {platform} {architecture}\n{answered}"),
            "{address}"
        );
        // The script ran with the pinned version and the feed, and read none of the link's input.
        let asked = std::fs::read_to_string(home.join("asked")).ok();
        let expected = (!address.ends_with("missing/"))
            .then(|| format!("--version {VERSION} --no-path|{feed}|{mask}|"));
        assert_eq!(asked, expected, "{address}");
    }
    std::fs::remove_dir_all(&home).unwrap();
}

/// The copy line's PowerShell has the remote install the release itself first, toward a store
/// under a temporary `LOCALAPPDATA`: its report says that it reads the program, which downloads
/// `install.ps1` and runs it with the pinned version, `-NoPath` and the feed in a Windows
/// PowerShell of its own, apart from the link's input, and leaves no temporary folder behind. A
/// script that installs answers `installed` and runs the installed release's helper, here the
/// system's `cmd.exe`, on the link's input; one that could not download, or that cannot be
/// downloaded itself, answers `offline`, and the copy goes on; any other status answers `failed`
/// with it and the version the store's pointer makes active, and ends the line.
#[cfg(windows)]
#[test]
fn the_copy_line_has_the_remote_install_itself_first_on_windows() {
    let local = std::env::temp_dir().join(format!("ob-remote-install-{}", std::process::id()));
    let temporary = local.join("temporary");
    let stem = orchbee_local_runtime::environment_stem();
    let installed = local
        .join("Programs")
        .join(stem)
        .join("versions")
        .join(VERSION);
    std::fs::create_dir_all(&installed).unwrap();
    let pointer = local.join("Programs").join(stem).join("active.json");
    std::fs::write(pointer, ACTIVE_POINTER).unwrap();
    std::fs::create_dir_all(&temporary).unwrap();
    let system = PathBuf::from(std::env::var_os("SystemRoot").unwrap()).join("System32");
    let client = std::fs::read(system.join("cmd.exe")).unwrap();
    std::fs::write(installed.join(format!("{stem}.exe")), &client).unwrap();
    let scripts = |name: &str, status: i32| {
        let folder = local.join(name);
        std::fs::create_dir_all(&folder).unwrap();
        std::fs::write(
            folder.join("install.ps1"),
            format!(
                "[IO.File]::WriteAllText((Join-Path $env:LOCALAPPDATA 'asked'),($args -join ' ')+'|'+\
                $env:ORCHBEE_INSTALL_PS1_FEED+'|'+[Console]::In.ReadToEnd())\nexit {status}\n"
            ),
        )
        .unwrap();
        file_address(&folder)
    };
    let feed = "file:///feed/feed.json";
    let architecture = if cfg!(target_arch = "aarch64") {
        "aarch64"
    } else {
        "x86_64"
    };
    let link = b"echo continued\r\nexit 7\r\n".as_slice();
    let copied = [format!("{}\n", client.len()).as_bytes(), &client].concat();
    let copies = (copied.as_slice(), link, 7, format!("{OFFLINE}\n{READY}\n"));
    for (address, (input, then, code, answered)) in [
        (
            scripts("installs", 0),
            (link, b"".as_slice(), 7, format!("{INSTALLED}\n")),
        ),
        (scripts("offline", 10), copies.clone()),
        (
            scripts("refuses", 3),
            (
                b"".as_slice(),
                b"".as_slice(),
                1,
                format!("{FAILED} 3 9.8.7\n"),
            ),
        ),
        (file_address(&local.join("missing")), copies),
    ] {
        let _ = std::fs::remove_file(local.join("asked"));
        let remote = RemoteInstall::configured(Some(&address), Some(feed)).unwrap();
        let report = format!("{REPORT} windows {architecture} {POWERSHELL_READS}");
        let rest = copy_rest(VERSION, Some(&remote), report.as_bytes()).unwrap();
        let program = remote.program(VERSION, report.as_bytes()).unwrap();
        let first = [rest.as_bytes(), program.as_bytes(), input].concat();
        let mut command = Command::new(system.join("WindowsPowerShell/v1.0/powershell.exe"));
        command
            .args(POWERSHELL_OPTIONS.split(' '))
            .args([
                "-EncodedCommand",
                &encoded(&copy_program(VERSION, Some(&remote)).unwrap()),
            ])
            .env("LOCALAPPDATA", &local)
            .env("TEMP", &temporary)
            .env("TMP", &temporary)
            .env_remove("ORCHBEE_INSTALL_DIR")
            .env_remove("ORCHBEE_INSTALL_PS1_FEED");
        let (status, output, _) = drive(command, &first, then);
        let output = String::from_utf8_lossy(&output).into_owned();
        assert_eq!(status, Some(code), "{address}: {output}");
        assert!(
            output.starts_with(&format!("{report}\n{answered}")),
            "{address}: {output}"
        );
        assert_eq!(
            code == 7,
            output.contains("\ncontinued"),
            "{address}: {output}"
        );
        // The script ran with the pinned version and the feed, and read none of the link's input.
        let asked = std::fs::read_to_string(local.join("asked")).ok();
        let expected =
            (!address.ends_with("missing/")).then(|| format!("-Version {VERSION} -NoPath|{feed}|"));
        assert_eq!(asked, expected, "{address}");
        let left = std::fs::read_dir(&temporary).unwrap().count();
        assert_eq!(left, 0, "{address}");
    }
    std::fs::remove_dir_all(&local).unwrap();
}

/// `folder` as the `file:` address of a folder a copy line carries, each byte it cannot carry
/// percent-encoded, as in a runner's `RUNNER~1`.
#[cfg(windows)]
fn file_address(folder: &Path) -> String {
    let mut address = String::from("file:///");
    for byte in folder.to_str().unwrap().replace('\\', "/").bytes() {
        if byte.is_ascii_alphanumeric() || b"-._/:".contains(&byte) {
            address.push(char::from(byte));
        } else {
            address.push_str(&format!("%{byte:02X}"));
        }
    }
    address + "/"
}

/// The version the copy lines in these tests start once their Client exits 0.
const VERSION: &str = "0.1.0-beta.26";
/// A store pointer that makes 9.8.7 the active version.
const ACTIVE_POINTER: &str = r#"{"version":1,"active":{"product":"9.8.7"}}"#;
/// The hub's own version, which a line prefers where the remote store holds it.
const OWN: &str = "0.1.0-beta.31";

/// The login shells a macOS or Linux OpenSSH server may run the launch line with.
#[cfg(unix)]
const SHELLS: [&str; 7] = [
    "/bin/sh",
    "/bin/bash",
    "/bin/zsh",
    "/bin/dash",
    "/bin/ksh",
    "/bin/csh",
    "/usr/bin/fish",
];

/// The launch line run by each login shell this computer has, as a macOS or Linux OpenSSH server
/// runs it with `<shell> -c`, toward a store under a temporary `HOME`.
#[cfg(unix)]
#[test]
fn the_launch_line_runs_the_store_client_on_macos_and_linux() {
    use std::os::unix::fs::PermissionsExt as _;
    let home = std::env::temp_dir().join(format!("ob-launch-line-{}", std::process::id()));
    let stem = orchbee_local_runtime::environment_stem();
    let store = home.join(".local/share").join(stem);
    let place = |version: &str| {
        let folder = store.join("versions").join(version);
        std::fs::create_dir_all(&folder).unwrap();
        let client = folder.join(stem);
        std::fs::write(
            &client,
            format!("#!/bin/sh\nprintf '{version} %s' \"$*\"\nexit 7\n"),
        )
        .unwrap();
        std::fs::set_permissions(&client, std::fs::Permissions::from_mode(0o755)).unwrap();
    };
    for version in ["1.2.3", "0.1.0-beta.24", "0.1.0-beta.25"] {
        place(version);
    }
    // A `uname` that names a system no release runs on.
    let other = home.join("other-system");
    std::fs::create_dir_all(&other).unwrap();
    std::fs::write(other.join("uname"), "#!/bin/sh\necho FreeBSD\n").unwrap();
    std::fs::set_permissions(other.join("uname"), std::fs::Permissions::from_mode(0o755)).unwrap();
    let shells = SHELLS
        .into_iter()
        .filter(|shell| Path::new(shell).is_file());
    let pointer = |product: &str| {
        format!(
            "{{ \"version\": 1, \"active\": {{ \"product\": \"{product}\", \"manifest\": \"{}\" }} }}\n",
            "0".repeat(64)
        )
    };
    for shell in shells {
        let reports = std::cell::RefCell::new(Vec::new());
        let run = |path: Option<&Path>| {
            let mut command = Command::new(shell);
            command
                .arg("-c")
                .arg(link_program(OWN))
                .env("HOME", &home)
                .env_remove("ORCHBEE_INSTALL_DIR");
            if let Some(path) = path {
                let inherited = std::env::var("PATH").unwrap_or_default();
                command.env("PATH", format!("{}:{inherited}", path.display()));
            }
            let output = command.output().unwrap();
            let stdout = String::from_utf8_lossy(&output.stdout).into_owned();
            reports.borrow_mut().push(reported(&output.stderr));
            (output.status.code(), stdout, shell)
        };
        let _ = std::fs::remove_file(store.join("active.json"));
        assert_eq!(run(None), (Some(PROGRAM_NOT_FOUND), String::new(), shell));
        // Outside release the line reports the system before it looks for a Client.
        let (platform, _) = reports.borrow_mut().pop().flatten().unwrap();
        assert_eq!(
            platform,
            if cfg!(target_os = "macos") {
                "macos"
            } else {
                "linux"
            }
        );
        // Releases up to 0.1.0-beta.24 read only the helper's earlier spelling.
        for (product, helper) in [
            ("0.1.0-beta.24", "--machine-link-v1"),
            ("0.1.0-beta.25", "--machine-link"),
            ("1.2.3", "--machine-link"),
        ] {
            std::fs::write(store.join("active.json"), pointer(product)).unwrap();
            assert_eq!(run(None), (Some(7), format!("{product} {helper}"), shell));
            assert!(reports.borrow_mut().pop().flatten().is_some(), "{shell}");
        }
        let unsupported = (Some(PLATFORM_UNSUPPORTED), String::new(), shell);
        assert_eq!(run(Some(&other)), unsupported);
        std::fs::write(store.join("active.json"), pointer("1.2.4")).unwrap();
        assert_eq!(run(None), (Some(PROGRAM_NOT_FOUND), String::new(), shell));
        // The hub's own version runs where the store holds it, whatever the pointer names.
        place(OWN);
        let own = (Some(7), format!("{OWN} --machine-link"), shell);
        assert_eq!(run(None), own);
        std::fs::remove_file(store.join("active.json")).unwrap();
        assert_eq!(run(None), own);
        std::fs::remove_dir_all(store.join("versions").join(OWN)).unwrap();
    }
    std::fs::remove_dir_all(&home).unwrap();
}
#[test]
fn a_report_names_every_system_a_release_is_built_for() {
    // Each host runs the launch and copy lines only for its own system, so every pair is read here
    // on every host: a parse that read only Windows on x86-64 once passed there and failed
    // elsewhere.
    for platform in ["windows", "macos", "linux"] {
        for architecture in ["x86_64", "aarch64"] {
            let text = format!("banner\r\n{REPORT} {platform} {architecture}\r\n");
            assert_eq!(
                reported(text.as_bytes()),
                Some((platform, architecture)),
                "{text}"
            );
        }
    }
    for text in [
        format!("{REPORT} linux riscv64"),
        format!("{REPORT} freebsd x86_64"),
        format!("{REPORT} linux x86_64 extra"),
        format!("{REPORT} linux x86_64 {POWERSHELL_READS}"),
        format!("{REPORT} linux"),
    ] {
        assert_eq!(reported(text.as_bytes()), None, "{text}");
    }
    // A remote installs itself with the script its report reads: `sh` on macOS and Linux, and
    // PowerShell only where its report says so, as a Windows MSYS or Cygwin shell's never does.
    for (text, script) in [
        (format!("{REPORT} macos aarch64"), Some("install.sh")),
        (format!("{REPORT} linux x86_64"), Some("install.sh")),
        (
            format!("{REPORT} windows aarch64 {POWERSHELL_READS}"),
            Some("install.ps1"),
        ),
        (format!("{REPORT} windows x86_64"), None),
    ] {
        let program = remote().program(VERSION, text.as_bytes());
        assert_eq!(program.is_some(), script.is_some(), "{text}");
        if let (Some(program), Some(script)) = (program, script) {
            let address = format!("https://example.invalid/{script}");
            assert!(program.contains(&address), "{text}: {program}");
            assert!(reported(text.as_bytes()).is_some(), "{text}");
        }
    }
}
#[test]
fn only_an_openssh_release_line_of_8_5_or_later_lets_answers_be_remembered() {
    // The text `ssh -V` printed, the release it names, and whether answers may be remembered.
    type Case = (&'static str, Option<(u32, u32)>, bool);
    let cases: [Case; 14] = [
        (
            "OpenSSH_for_Windows_9.5p1, LibreSSL 3.8.2\r\n",
            Some((9, 5)),
            true,
        ),
        (
            "OpenSSH_for_Windows_8.1p1, LibreSSL 3.0.2\r\n",
            Some((8, 1)),
            false,
        ),
        (
            "OpenSSH_8.4p1 Debian-5+deb11u3, OpenSSL 1.1.1w  11 Sep 2023\n",
            Some((8, 4)),
            false,
        ),
        (
            "OpenSSH_8.5p1, OpenSSL 1.1.1k  25 Mar 2021\n",
            Some((8, 5)),
            true,
        ),
        ("OpenSSH_10.0p2, LibreSSL 3.3.6\n", Some((10, 0)), true),
        ("  OpenSSH_9.6\nsecond line\n", Some((9, 6)), true),
        ("", None, false),
        ("ssh: unknown option -- V\r\n", None, false),
        ("OpenSSH_\n", None, false),
        ("OpenSSH_x.y\n", None, false),
        ("OpenSSH_9\n", None, false),
        ("OpenSSH_9.\n", None, false),
        ("OpenSSH_99999999999.5\n", None, false),
        ("PuTTY Release 0.81\nOpenSSH_9.5p1\n", None, false),
    ];
    for (text, expected, remembers) in cases {
        let version = Version::parse(text);
        assert_eq!(
            version.map(|version| (version.major, version.minor)),
            expected,
            "{text:?}"
        );
        assert_eq!(
            version.is_some_and(Version::remembers),
            remembers,
            "{text:?}"
        );
    }
}

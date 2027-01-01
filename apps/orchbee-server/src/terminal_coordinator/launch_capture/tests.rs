use super::LaunchCapture;
use crate::terminal_coordinator::{TerminalCoordinator, WorkerPlacement};
use orchbee_capability_node_protocol::{
    CapabilityNodeMessage, DefaultCustomProgram, DefaultLaunchProgram, LaunchPreferences,
    LeaseExpiresAtUnixMilliseconds, TerminalLaunchPreferences, TerminalLaunchThemes,
    WorkerGeneration, WorkerId,
};
use orchbee_client_server_protocol::{
    LaunchSelection, RequestId, StartMode, TerminalCreateRequest,
};
use orchbee_local_runtime::TypedLineShell;
use orchbee_workbench_protocol::PresentationLaunchProgram;
use std::num::NonZeroU64;

fn available(program: Option<DefaultLaunchProgram>) -> LaunchPreferences {
    let themes = TerminalLaunchThemes::new("l".into(), "d".into()).unwrap();
    LaunchPreferences::Available(
        TerminalLaunchPreferences::new(1_000, None, themes, program).unwrap(),
    )
}

/// The preferences the planned launch dispatches with and the program its binding publishes.
fn planned(
    capture: &LaunchCapture,
    selection: Option<LaunchSelection>,
) -> (LaunchPreferences, Option<String>) {
    let mut coordinator = TerminalCoordinator::new();
    let request = TerminalCreateRequest::new(
        RequestId::parse(&format!("{:032x}", 1)).unwrap(),
        None,
        None,
        StartMode::Deferred,
        selection,
    );
    let worker = WorkerPlacement {
        worker_id: WorkerId::from_bytes([9; 16]).unwrap(),
        generation: WorkerGeneration::new(NonZeroU64::MIN),
    };
    let expiry = LeaseExpiresAtUnixMilliseconds::new(NonZeroU64::new(10_000).unwrap());
    let plan = coordinator
        .plan_create(request, Some(worker), Some(expiry), capture)
        .unwrap();
    let CapabilityNodeMessage::AuthorizedTerminalLaunch(launch) = plan.command() else {
        panic!("a planned creation dispatches a launch")
    };
    (
        launch.preferences().clone(),
        plan.launch_program()
            .map(|program| program.as_str().to_owned()),
    )
}

#[test]
fn the_published_program_is_the_one_the_dispatched_launch_starts() {
    let shell = PresentationLaunchProgram::parse("pwsh.exe").ok();
    let custom = DefaultLaunchProgram::Custom(
        DefaultCustomProgram::new("C:\\tools\\nu.exe".into(), vec!["-l".into()]).unwrap(),
    );
    let system = DefaultLaunchProgram::SystemShell { login: false };
    let explicit = || LaunchSelection::new("/usr/bin/fish".into(), Vec::new()).unwrap();

    // An explicit selection names its own executable and never carries the default program.
    let capture = LaunchCapture::new(available(None), available(Some(custom.clone())))
        .with_system_shell(shell.clone());
    assert_eq!(
        planned(&capture, Some(explicit())),
        (available(None), Some("fish".into()))
    );
    // A default launch names the program the captured default profile dispatches.
    assert_eq!(
        planned(&capture, None),
        (available(Some(custom)), Some("nu.exe".into()))
    );
    let capture = LaunchCapture::new(available(None), available(Some(system.clone())))
        .with_system_shell(shell.clone());
    assert_eq!(
        planned(&capture, None),
        (available(Some(system.clone())), Some("pwsh.exe".into()))
    );
    // A generation that reported no System shell leaves the Client's own fallback in charge.
    let capture = LaunchCapture::new(available(None), available(Some(system.clone())));
    assert_eq!(planned(&capture, None), (available(Some(system)), None));
    // Device defaults start the System shell.
    let capture = LaunchCapture::absent().with_system_shell(shell.clone());
    assert_eq!(
        planned(&capture, None),
        (LaunchPreferences::Absent, Some("pwsh.exe".into()))
    );
    // The Worker refuses an unavailable capture; only an explicit selection still names the program
    // it requested.
    let capture = LaunchCapture::unavailable().with_system_shell(shell);
    assert_eq!(
        planned(&capture, None),
        (LaunchPreferences::Unavailable, None)
    );
    assert_eq!(
        planned(&capture, Some(explicit())),
        (LaunchPreferences::Unavailable, Some("fish".into()))
    );
}

/// A restart starts a shell given nothing to run again, however it is set up, and a launch
/// profile's program with its arguments. Anything else ran a command, which never runs again.
#[test]
fn only_a_shell_given_nothing_to_run_or_a_profile_starts_again() {
    let capture = LaunchCapture::absent()
        .with_profiles(vec![("C:\\tools\\repl.exe".into(), vec!["--quiet".into()])]);
    let starts_again = |executable: &str, arguments: &[&str]| {
        let arguments = arguments.iter().map(|&a| a.to_owned()).collect();
        capture.restarts(&LaunchSelection::new(executable.into(), arguments).unwrap())
    };
    let cmd = "C:\\Windows\\System32\\cmd.exe";
    let pwsh = "C:\\Program Files\\PowerShell\\7\\pwsh.exe";
    for (executable, arguments) in [
        (cmd, &[][..]),
        (cmd, &["/d", "/V:ON"]),
        (pwsh, &["-NoLogo", "-ExecutionPolicy", "Bypass", "-NoExit"]),
        ("/bin/zsh", &["-l"]),
        (
            "/bin/bash",
            &["--noprofile", "--rcfile", "/etc/team.rc", "-i"],
        ),
        ("/usr/bin/fish", &[]),
        ("C:\\tools\\repl.exe", &["--quiet"]),
    ] {
        assert!(
            starts_again(executable, arguments),
            "{executable} {arguments:?}"
        );
    }
    for (executable, arguments) in [
        (cmd, &["/k", "build.cmd"][..]),
        (cmd, &["/d/c", "build.cmd"]),
        (cmd, &["/V:ON/C", "build.cmd"]),
        (pwsh, &["-NoExit", "-Command", "build"]),
        (pwsh, &["build.ps1"]),
        ("/bin/zsh", &["-lc", "make"]),
        ("/bin/bash", &["deploy.sh"]),
        ("/usr/bin/fish", &["--init-command=make"]),
        ("/usr/bin/env", &["A=1", "/bin/zsh"]),
        ("C:\\tools\\repl.exe", &[]),
        ("C:\\tools\\repl.exe", &["--quiet", "run.txt"]),
    ] {
        assert!(
            !starts_again(executable, arguments),
            "{executable} {arguments:?}"
        );
    }
}

/// An Agent's line can be typed in every shell that comes to a prompt, also after it ran what it
/// was given, and in no other program.
#[test]
fn an_agent_comes_back_in_a_program_that_comes_to_a_prompt() {
    let cmd = "C:\\Windows\\System32\\cmd.exe";
    let pwsh = "C:\\Program Files\\PowerShell\\7\\pwsh.exe";
    let bash = "C:\\Program Files\\Git\\bin\\bash.exe";
    let system = DefaultLaunchProgram::SystemShell { login: false };
    for (executable, arguments, shell) in [
        (bash, &["--login", "-i"][..], Some(TypedLineShell::Plain)),
        ("/opt/bin/nu", &[], Some(TypedLineShell::Plain)),
        (cmd, &["/D"], Some(TypedLineShell::Cmd)),
        (
            cmd,
            &["/K", "VsDevCmd.bat", "/C"],
            Some(TypedLineShell::Cmd),
        ),
        (cmd, &["/C", "build.cmd", "/K"], None),
        (
            pwsh,
            &["-NoExit", "-Command", "conda"],
            Some(TypedLineShell::Powershell),
        ),
        (pwsh, &["-Command", "build", "-NoExit"], None),
        ("/bin/zsh", &["-lc", "make"], None),
        ("C:\\Windows\\System32\\wsl.exe", &[], None),
    ] {
        let arguments: Vec<String> = arguments.iter().map(|&a| a.to_owned()).collect();
        assert_eq!(
            super::prompting_shell(executable, &arguments),
            shell,
            "{executable} {arguments:?}"
        );
        // As the default program, one that comes to none gives way to the System shell.
        let own = available(Some(DefaultLaunchProgram::Custom(
            DefaultCustomProgram::new(executable.into(), arguments).unwrap(),
        )));
        let capture = LaunchCapture::new(available(None), own.clone())
            .with_other_machine(available(Some(system.clone())));
        assert_eq!(
            capture.for_agent().preferences(None),
            shell.map_or(available(Some(system.clone())), |_| own)
        );
    }
}

#[test]
fn an_env_launch_names_the_program_it_starts() {
    let named = |executable: &str, arguments: &[&str]| {
        super::explicit_program(
            executable,
            &arguments.iter().map(|&a| a.to_owned()).collect::<Vec<_>>(),
        )
        .map(|program| program.as_str().to_owned())
    };
    let env = "/usr/bin/env";
    assert_eq!(
        named(env, &["ORCHBEE_A=1", "/opt/bin/tool", "-x"]),
        Some("tool".into())
    );
    // A custom command's login shell names the program its command line starts.
    let shell = |command| named(env, &["ORCHBEE_A=/w x", "/bin/zsh", "-l", "-c", command]);
    assert_eq!(shell("npm test"), Some("npm".into()));
    assert_eq!(shell("  ./build.sh --all"), Some("build.sh".into()));
    assert_eq!(
        named(env, &["/bin/tcsh", "-c", "make"]),
        Some("make".into())
    );
    // Assignments, expansions, quotes, compound lines and builtins name the shell.
    for command in [
        "FOO=1 make",
        "$EDITOR x",
        "'npm' test",
        "cd src && make",
        "(ls)",
        "exec ls",
    ] {
        assert_eq!(shell(command), Some("zsh".into()), "{command}");
    }
    // An option to env, or no program, names env; only env is unwrapped.
    assert_eq!(named(env, &["-i", "/bin/sh"]), Some("env".into()));
    assert_eq!(named(env, &["A=1"]), Some("env".into()));
    assert_eq!(
        named("/bin/zsh", &["-l", "-c", "npm test"]),
        Some("zsh".into())
    );
}

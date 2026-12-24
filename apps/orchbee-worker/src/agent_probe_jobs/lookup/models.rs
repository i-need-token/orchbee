//! Lists the models one Agent prints with its `models` subcommand, run the way a person's new
//! terminal runs the Agent's command: through the shell that terminal starts, after its profile or
//! startup files, so the person's own alias or function of that name applies, as it does when
//! they type it. The first line names what the name resolved to, `orchbee-agent-models` and the
//! kind PowerShell or the POSIX `type` reports; the Agent's own lines follow. Nothing the Agent
//! prints is logged here.
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use orchbee_capability_node_protocol::{MAXIMUM_AGENT_MODEL_LINE_BYTES, MAXIMUM_AGENT_MODEL_LINES};

/// The whole run, profile included; the Server waits fifteen seconds in all.
const DEADLINE: Duration = Duration::from_secs(14);
/// Startup files may print before the list; output past this is dropped.
const OUTPUT_LIMIT: usize = 256 * 1024;

/// The lines `command` printed, empty when the run did not end well.
pub(in crate::agent_probe_jobs) fn run(
    command: &str,
    settings: &[String],
    cancelled: &AtomicBool,
) -> Vec<String> {
    // The name is typed unquoted, so an alias of it applies; it holds nothing a shell reads.
    if command.is_empty()
        || !command
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || b"._-".contains(&byte))
    {
        return Vec::new();
    }
    let Ok(shell) = orchbee_local_runtime::resolve_default_interactive_launch() else {
        return Vec::new();
    };
    let deadline = Instant::now() + DEADLINE;
    let output = platform::run(&shell.executable, command, settings, cancelled, deadline);
    match output {
        Some(output) if output.exit_code == Some(0) && output.failure.is_none() => {
            lines(&String::from_utf8_lossy(&output.stdout))
        }
        _ => Vec::new(),
    }
}

/// The printed lines from the marker on, without blank lines and trailing spaces; a line the
/// carrier cannot hold ends the list there.
fn lines(stdout: &str) -> Vec<String> {
    let mut kept = Vec::new();
    let Some(start) = stdout
        .lines()
        .position(|line| line.starts_with("orchbee-agent-models "))
    else {
        return kept;
    };
    for line in stdout.lines().skip(start) {
        let line = line.trim_end();
        if line.is_empty() {
            continue;
        }
        if kept.len() == MAXIMUM_AGENT_MODEL_LINES
            || line.len() > MAXIMUM_AGENT_MODEL_LINE_BYTES
            || line.chars().any(|c| c.is_control() && c != '\t')
        {
            break;
        }
        kept.push(line.to_owned());
    }
    kept
}

fn stopped(cancelled: &AtomicBool) -> std::io::Result<bool> {
    Ok(cancelled.load(Ordering::Acquire))
}

#[cfg(windows)]
mod platform {
    use std::process::Command;
    use std::sync::atomic::AtomicBool;
    use std::time::Instant;

    use orchbee_local_runtime::CommandOutput;

    /// PowerShell with the person's profile reads the script on its standard input, so nothing
    /// in it is parsed as a command-line argument. The search path is the one a new terminal
    /// starts with, from the registry.
    pub(super) fn run(
        shell: &str,
        command: &str,
        settings: &[String],
        cancelled: &AtomicBool,
        deadline: Instant,
    ) -> Option<CommandOutput> {
        let path = crate::shell_path::current()?;
        let mut script =
            String::from("[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)\n");
        script.push_str(&format!(
            "$c = Get-Command '{command}' -ErrorAction Stop | Select-Object -First 1\n'orchbee-agent-models ' + $c.CommandType\n& $c"
        ));
        for value in settings {
            script.push_str(" --settings '");
            script.push_str(&value.replace('\'', "''"));
            script.push('\'');
        }
        script.push_str(" models\nexit $LASTEXITCODE\n");
        let mut child = Command::new(shell);
        child
            .args(["-NoLogo", "-NonInteractive", "-Command", "-"])
            .env("PATH", path);
        if let Some(home) = std::env::var_os("USERPROFILE") {
            child.current_dir(home);
        }
        Some(orchbee_local_runtime::run_contained_command_exchange(
            child,
            Some(script.as_bytes()),
            super::OUTPUT_LIMIT,
            Some(deadline),
            || super::stopped(cancelled),
        ))
    }
}

#[cfg(unix)]
mod platform {
    use std::path::Path;
    use std::process::Command;
    use std::sync::atomic::AtomicBool;
    use std::time::Instant;

    use nix::sys::signal::SigSet;
    use orchbee_local_runtime::CommandOutput;

    /// What the person's shell runs once its startup files have run: the line in its own grammar,
    /// so their alias or function of the name applies.
    const HANDOFF: &str = "eval \"$ORCHBEE_AGENT_MODELS\"";

    pub(super) fn run(
        shell: &str,
        command: &str,
        settings: &[String],
        cancelled: &AtomicBool,
        deadline: Instant,
    ) -> Option<CommandOutput> {
        // A child keeps the signal mask of the thread that starts it.
        SigSet::empty().thread_set_mask().ok()?;
        // fish has a grammar of its own, and its aliases are functions.
        let mut line = if Path::new(shell)
            .file_name()
            .is_some_and(|name| name == "fish")
        {
            format!(
                "if functions -q {command}; echo orchbee-agent-models Function; else; echo orchbee-agent-models Application; end; {command}"
            )
        } else {
            format!(
                "case \"$(type {command} 2>/dev/null)\" in *function*) k=Function;; *alias*) k=Alias;; *) k=Application;; esac; echo \"orchbee-agent-models $k\"; {command}"
            )
        };
        for value in settings {
            line.push_str(" --settings ");
            line.push_str(&orchbee_local_runtime::posix_shell_word(value)?);
        }
        line.push_str(" models");
        let mut child = Command::new(shell);
        child
            .args(["-i", "-l", "-c", HANDOFF])
            .env("ORCHBEE_AGENT_MODELS", line);
        if let Some(home) = std::env::var_os("HOME") {
            child.current_dir(home);
        }
        Some(orchbee_local_runtime::run_unix_command(
            child,
            super::OUTPUT_LIMIT,
            Some(deadline),
            || super::stopped(cancelled),
        ))
    }
}

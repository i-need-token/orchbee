//! Lists the models one Agent prints with its `models` subcommand, run the way a person's new
//! terminal runs the Agent's command, so the person's own alias or function of that name applies.
//! The first line names what the name resolved to, `orchbee-agent-models` and the kind PowerShell
//! or the POSIX `type` reports; the Agent's own lines follow. Nothing the Agent prints is logged
//! here.
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use orchbee_capability_node_protocol::{MAXIMUM_AGENT_MODEL_LINE_BYTES, MAXIMUM_AGENT_MODEL_LINES};
use orchbee_local_runtime::{TypedCommand, TypedOutput};

/// The whole run, profile included; the Server waits fifteen seconds in all.
const DEADLINE: Duration = Duration::from_secs(14);

/// The lines `command` printed, empty when the run did not end well.
pub(in crate::agent_probe_jobs) fn run(
    command: &str,
    settings: &[String],
    cancelled: &AtomicBool,
) -> Vec<String> {
    let settings = settings
        .iter()
        .flat_map(|value| ["--settings", value.as_str()]);
    let arguments: Vec<&str> = settings.chain(["models"]).collect();
    let typed = TypedCommand {
        name: command,
        arguments: &arguments,
        ..TypedCommand::default()
    };
    let stopped = || Ok(cancelled.load(Ordering::Acquire));
    let output = typed.run(Instant::now() + DEADLINE, stopped);
    output
        .filter(TypedOutput::succeeded)
        .map_or_else(Vec::new, |output| lines(&output))
}

/// The line that names what ran, then the printed ones without blank lines and trailing spaces; a
/// line the carrier cannot hold ends the list there.
fn lines(output: &TypedOutput) -> Vec<String> {
    let resolved = format!("orchbee-agent-models {}", output.kind);
    let printed = output.printed.lines().map(str::trim_end);
    std::iter::once(resolved.as_str())
        .chain(printed.filter(|line| !line.is_empty()))
        .take(MAXIMUM_AGENT_MODEL_LINES)
        .take_while(|line| {
            line.len() <= MAXIMUM_AGENT_MODEL_LINE_BYTES
                && !line.chars().any(|c| c.is_control() && c != '\t')
        })
        .map(str::to_owned)
        .collect()
}

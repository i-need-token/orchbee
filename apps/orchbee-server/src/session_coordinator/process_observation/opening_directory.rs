//! The folder a terminal opens in again. An Agent finds its conversation by the folder it runs in,
//! and the terminal around it may name another: PowerShell is in a new folder only from its next
//! prompt on, so not in the one `cd project; claude` went to, a shell may report its folder no
//! earlier, a subshell changes only its own, and an Agent may enter the one it is given. This
//! compares the paths of one sample as they are spelled and asks no file system, which could keep
//! the Session waiting.

use super::{RunProcesses, Sample, key};
use crate::session_coordinator::SessionCoordinator;
use orchbee_agent_observation_protocol::AgentReportProvider;
use orchbee_workbench_protocol::{
    PresentationBinding, WorkbenchDirectoryPath, directory_spelling_within, same_directory_spelling,
};

#[cfg(test)]
mod tests;

impl SessionCoordinator {
    /// The folder the terminal `binding` names opens in again: that of the Agent in it, or that just
    /// left it, where the Agent would not find its conversation in `seen`, the one the terminal was
    /// last seen in, and otherwise that one.
    pub(in crate::session_coordinator) fn opens_in(
        &self,
        binding: &PresentationBinding,
        seen: Option<WorkbenchDirectoryPath>,
    ) -> Option<WorkbenchDirectoryPath> {
        let sample = self.process_samples.get(&key(binding));
        sample
            .filter(|sample| sample.target.binding == *binding)
            .and_then(|sample| sample.agent_directory(seen.as_ref()))
            .or(seen)
    }
}

impl Sample {
    fn agent_directory(
        &self,
        seen: Option<&WorkbenchDirectoryPath>,
    ) -> Option<WorkbenchDirectoryPath> {
        let run = self.published().or(self.left.map(|(run, _)| run))?;
        let processes = (self.run_processes.as_ref()).filter(|of| of.run == run.anchor())?;
        let arguments = (self.command_line.as_ref())
            .filter(|(of, _)| *of == run)
            .map_or(&[][..], |(_, arguments)| arguments);
        let directory = agent_directory(
            run.provider,
            arguments,
            processes,
            seen.map(WorkbenchDirectoryPath::as_str),
        )?;
        WorkbenchDirectoryPath::parse(directory).ok()
    }
}

/// The folder a run of `provider` started with `arguments` has to open in again, where a terminal
/// opened in `seen` would be in the wrong one; `run` is that run as its terminal was last sampled.
fn agent_directory<'a>(
    provider: AgentReportProvider,
    arguments: &[String],
    run: &'a RunProcesses,
    seen: Option<&str>,
) -> Option<&'a str> {
    let own = run.directory.as_deref()?;
    // From its checkout, Claude Code finds the conversation of a worktree it made there and goes
    // back into that one by itself, if it still is there.
    let checkout = (provider == AgentReportProvider::Claude)
        .then(|| claude_checkout(own))
        .flatten();
    let right = seen.is_some_and(|seen| {
        same_directory_spelling(seen, own)
            || checkout.is_some_and(|checkout| directory_spelling_within(seen, checkout))
            || links_to(seen, own, run.root_directory.as_deref())
            // Such an option is typed again, and there it is right.
            || (provider.registry_entry().grammar).names_folder_from_start(arguments)
    });
    (!right).then(|| checkout.unwrap_or(own))
}

/// Whether the shell, which reported `seen`, seems to name the folder `own` by a link: its process,
/// in `root`, is in that folder too, and both names end alike.
fn links_to(seen: &str, own: &str, root: Option<&str>) -> bool {
    let name = |path: &str| {
        let path = path.trim_end_matches(['/', '\\']);
        path.rsplit(['/', '\\']).next().map(str::to_ascii_lowercase)
    };
    root.is_some_and(|root| same_directory_spelling(root, own)) && name(seen) == name(own)
}

/// The checkout the worktree `directory` is in belongs to, where Claude Code made that worktree.
fn claude_checkout(directory: &str) -> Option<&str> {
    ["/.claude/worktrees/", r"\.claude\worktrees\"]
        .iter()
        .find_map(|made| directory.split_once(made))
        .map(|(checkout, _)| checkout)
}

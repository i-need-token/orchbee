//! Resolve the explicit Workspace path in the host's grammar after execution admission, or take an
//! absolute one as written for a Workspace on another machine.
use super::{
    CreationDirectory, OutputFormat, ParseFailure, ParsedWorkspaceCreationCommand,
    ParsedWorkspaceCreationDirectory, UsageContext, WorkspaceCreationCommand, path_failure,
};
use crate::invocation::selection_envelope;
use orchbee_workbench_protocol::WorkbenchDirectoryPath;
impl ParsedWorkspaceCreationCommand {
    /// Resolves explicit paths in the final process, before configuration or runtime access.
    ///
    /// # Errors
    /// Returns the existing workspace-create usage failure for invalid execution context.
    pub(crate) fn into_resolved(
        self,
        format: OutputFormat,
        environment: impl FnMut(&str) -> Option<std::ffi::OsString>,
        cwd: impl FnOnce() -> std::io::Result<std::path::PathBuf>,
    ) -> Result<WorkspaceCreationCommand, ParseFailure> {
        let mut options = self.options;
        // Parsed directory intent is the sole path authority, including policy defaults.
        options.cwd = None;
        // A path on another machine is that machine's: an absolute one goes as written, in either
        // system's form, and the Worker that runs the Workspace there validates it.
        let elsewhere = self
            .machine
            .as_deref()
            .is_some_and(|selector| !crate::machines::names_this_computer(selector));
        let directory = match self.directory {
            ParsedWorkspaceCreationDirectory::Default => CreationDirectory::Default,
            ParsedWorkspaceCreationDirectory::Follow => CreationDirectory::Follow,
            ParsedWorkspaceCreationDirectory::Home => CreationDirectory::Home,
            ParsedWorkspaceCreationDirectory::Current => CreationDirectory::Current,
            ParsedWorkspaceCreationDirectory::Workspace => CreationDirectory::Workspace,
            ParsedWorkspaceCreationDirectory::Explicit(path) => {
                let literal = WorkbenchDirectoryPath::parse(path.as_str())
                    .ok()
                    .filter(|_| elsewhere);
                options.cwd = Some(match literal {
                    Some(literal) => literal,
                    None => crate::invocation::user_path::resolve(
                        path.as_str(),
                        crate::invocation::user_path::HOST_GRAMMAR,
                        environment,
                        cwd,
                    )
                    .map_err(|failure| {
                        path_failure(path.as_str(), failure, selection_envelope(Some(format)))
                    })?,
                });
                CreationDirectory::Explicit
            }
        };
        Ok(WorkspaceCreationCommand {
            project: self.project,
            source: self.source,
            directory,
            label: self.label,
            geometry: self.geometry,
            launch: crate::invocation::program::resolve(
                self.launch,
                UsageContext::Path("workspace create"),
                selection_envelope(Some(format)),
            )?,
            profile: self.profile,
            options,
            client: self.client,
            focus: self.focus,
            timeout_ms: self.timeout_ms,
            machine: self.machine,
        })
    }
}

#[cfg(test)]
mod tests;

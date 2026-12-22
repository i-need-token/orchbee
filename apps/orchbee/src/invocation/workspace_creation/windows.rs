//! Resolve the explicit Workspace path in the host's grammar after execution admission. For a
//! Workspace on another machine a path names a folder there: an absolute one goes as written, a `~`
//! one waits for the home folder that machine reports, and a relative one or `current`, which only
//! this computer could resolve, is refused.
use super::{
    CreationDirectory, ExpectedValue, OutputFormat, ParseFailure, ParsedWorkspaceCreationCommand,
    ParsedWorkspaceCreationDirectory, UsageContext, UsageReason, WorkspaceCreationCommand,
    path_failure,
};
use crate::invocation::{selection_envelope, usage_with};
use orchbee_local_runtime::UserPathOperand;
use orchbee_workbench_protocol::WorkbenchDirectoryPath;
impl ParsedWorkspaceCreationCommand {
    /// Resolves explicit paths in the final process, before configuration or runtime access.
    ///
    /// # Errors
    /// Returns the existing workspace-create usage failure for invalid execution context, and a
    /// usage failure for a relative path or `current` on another machine.
    pub(crate) fn into_resolved(
        self,
        format: OutputFormat,
        environment: impl FnMut(&str) -> Option<std::ffi::OsString>,
        cwd: impl FnOnce() -> std::io::Result<std::path::PathBuf>,
    ) -> Result<WorkspaceCreationCommand, ParseFailure> {
        let mut options = self.options;
        // Parsed directory intent is the sole path authority, including policy defaults.
        options.cwd = None;
        let elsewhere = self
            .machine
            .as_deref()
            .is_some_and(|selector| !crate::machines::names_this_computer(selector));
        let refused = |value: &str| {
            usage_with(
                UsageReason::InvalidValue {
                    context: UsageContext::Path("workspace create"),
                    option: "--cwd",
                    value: value.to_owned(),
                    expected: ExpectedValue::MachineDirectoryPath,
                },
                selection_envelope(Some(format)),
            )
        };
        let mut home_operand = None;
        let directory = match self.directory {
            ParsedWorkspaceCreationDirectory::Default => CreationDirectory::Default,
            ParsedWorkspaceCreationDirectory::Follow => CreationDirectory::Follow,
            ParsedWorkspaceCreationDirectory::Home => CreationDirectory::Home,
            ParsedWorkspaceCreationDirectory::Current if elsewhere => {
                return Err(refused("current"));
            }
            ParsedWorkspaceCreationDirectory::Current => CreationDirectory::Current,
            ParsedWorkspaceCreationDirectory::Workspace => CreationDirectory::Workspace,
            // An absolute path in either system's form goes as written, and the Worker that runs
            // the Workspace there validates it.
            ParsedWorkspaceCreationDirectory::Explicit(path) if elsewhere => {
                let path = path.as_str();
                if let Ok(literal) = WorkbenchDirectoryPath::parse(path) {
                    options.cwd = Some(literal);
                    CreationDirectory::Explicit
                } else if UserPathOperand::parse(path).is_ok_and(|path| path.starts_at_home()) {
                    home_operand = Some(path.to_owned());
                    CreationDirectory::Home
                } else {
                    return Err(refused(path));
                }
            }
            ParsedWorkspaceCreationDirectory::Explicit(path) => {
                options.cwd = Some(
                    crate::invocation::user_path::resolve(
                        path.as_str(),
                        crate::invocation::user_path::HOST_GRAMMAR,
                        environment,
                        cwd,
                    )
                    .map_err(|failure| {
                        path_failure(path.as_str(), failure, selection_envelope(Some(format)))
                    })?,
                );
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
            home_operand,
        })
    }
}

#[cfg(test)]
mod tests;

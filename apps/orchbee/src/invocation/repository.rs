//! Constructs the typed read of the repositories in reach. It performs no Git or filesystem effect
//! and leaves host-specific path resolution to the CLI that executes it.

use super::{
    ExpectedValue, FailureEnvelope, Options, OutputFormat, ParseFailure, Request, UsageContext,
    UsageReason, usage_with,
    user_path::HOST_GRAMMAR,
    worktree::{self, ParsedWorktreeQueryCommand, WorktreeQueryCommand},
};
use orchbee_workbench_protocol::WorktreeReference;
use std::{ffi::OsString, path::PathBuf};

const LIST: UsageContext = UsageContext::Path("repository list");

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct RepositoryListCommand<Source = WorktreeQueryCommand> {
    pub(crate) source: Source,
    /// Only the branches whose name holds this text.
    pub(crate) branches_like: Option<WorktreeReference>,
}
pub(crate) type ParsedRepositoryListCommand = RepositoryListCommand<ParsedWorktreeQueryCommand>;

pub(super) fn list(options: &Options, envelope: FailureEnvelope) -> Result<Request, ParseFailure> {
    let source = worktree::read_source(options, LIST, envelope)?;
    let branches_like = options
        .match_text
        .as_deref()
        .map(|text| {
            WorktreeReference::parse(text).map_err(|_| {
                usage_with(
                    UsageReason::InvalidValue {
                        context: LIST,
                        option: "--match",
                        value: text.to_owned(),
                        expected: ExpectedValue::BranchText,
                    },
                    envelope,
                )
            })
        })
        .transpose()?;
    Ok(Request::RepositoryList {
        command: RepositoryListCommand {
            source,
            branches_like,
        },
        format: options.format.unwrap_or(OutputFormat::Text),
    })
}

impl ParsedRepositoryListCommand {
    /// Resolves the explicit source path in this computer's path grammar, before any runtime access.
    ///
    /// # Errors
    /// Returns the command's usage failure when the executing path context is invalid.
    pub(crate) fn into_resolved(
        self,
        format: OutputFormat,
        environment: impl FnMut(&str) -> Option<OsString>,
        cwd: impl FnMut() -> std::io::Result<PathBuf>,
    ) -> Result<RepositoryListCommand, ParseFailure> {
        Ok(RepositoryListCommand {
            source: self
                .source
                .into_resolved(LIST, format, HOST_GRAMMAR, environment, cwd)?,
            branches_like: self.branches_like,
        })
    }
}

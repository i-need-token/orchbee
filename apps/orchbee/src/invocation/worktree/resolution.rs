//! Resolve admitted literal operands only in the CLI that executes the Worktree request, in the
//! path grammar that CLI supplies: its host's, in production.
use super::{
    ExpectedValue, OutputFormat, ParseFailure, ParsedWorktreeCommand, ParsedWorktreeQueryCommand,
    UsageContext, WorktreeCommand, WorktreeOpenSelector, WorktreeQueryCommand, WorktreeRemoval,
    WorktreeRepository, WorktreeRepositoryPlace, WorktreeStartCommand, WorktreeStartKind, invalid,
};
use crate::invocation::{selection_envelope, user_path::resolve};
use orchbee_local_runtime::{UserPathError as PathFailure, UserPathGrammar};
use orchbee_workbench_protocol::{WorkbenchDirectoryPath, WorktreeReference};
use std::{ffi::OsString, path::PathBuf};

impl ParsedWorktreeCommand {
    /// Resolves explicit paths before request identity, configuration or runtime access.
    /// `is_folder` says whether a folder is there, which only a `--repository` with a `:` asks.
    ///
    /// # Errors
    /// Returns the command's usage failure when the executing path context is invalid.
    pub(crate) fn into_resolved(
        self,
        format: OutputFormat,
        grammar: UserPathGrammar,
        mut environment: impl FnMut(&str) -> Option<OsString>,
        mut cwd: impl FnMut() -> std::io::Result<PathBuf>,
        is_folder: impl Fn(&WorkbenchDirectoryPath) -> bool,
    ) -> Result<WorktreeCommand, ParseFailure> {
        Ok(match self {
            WorktreeCommand::Start(command) => {
                let command = *command;
                let context = UsageContext::Path(match &command.kind {
                    WorktreeStartKind::Create { .. } => "worktree create",
                    WorktreeStartKind::Open { .. } => "worktree open",
                    WorktreeStartKind::Remove(_) => "worktree remove",
                });
                let mut folder =
                    |operand: &str| resolve(operand, grammar, &mut environment, &mut cwd);
                let checked =
                    |operand: &super::ParsedWorktreePath,
                     option,
                     path: Result<WorkbenchDirectoryPath, PathFailure>| {
                        path.map_err(|failure| {
                            path_failure(operand.as_str(), failure, context, option, format)
                        })
                    };
                // Preserve target-before-source precedence when both contexts are invalid.
                let kind = match command.kind {
                    WorktreeStartKind::Create {
                        branch,
                        base,
                        path,
                        repositories: operands,
                        into_workspace,
                    } => {
                        let path = path
                            .map(|path| checked(&path, "--path", folder(path.as_str())))
                            .transpose()?;
                        let mut repositories: Vec<WorktreeRepository> = vec![];
                        for operand in &operands {
                            let refused = |expected| {
                                let envelope = selection_envelope(Some(format));
                                invalid(context, "--repository", operand, expected, envelope)
                            };
                            let named = repository(operand, &mut folder, &is_folder).map_err(
                                |failure| match failure {
                                    PathFailure::Input => {
                                        refused(ExpectedValue::WorktreeRepository)
                                    }
                                    PathFailure::Context(_) => path_failure(
                                        operand,
                                        failure,
                                        context,
                                        "--repository",
                                        format,
                                    ),
                                },
                            )?;
                            // Two bases for one repository would leave the second unsaid.
                            if repositories.iter().any(|one| one.place == named.place) {
                                return Err(refused(ExpectedValue::WorktreeRepositories));
                            }
                            repositories.push(named);
                        }
                        WorktreeStartKind::Create {
                            branch,
                            base,
                            path,
                            repositories,
                            into_workspace,
                        }
                    }
                    WorktreeStartKind::Open { selector } => WorktreeStartKind::Open {
                        selector: match selector {
                            WorktreeOpenSelector::Path { path } => WorktreeOpenSelector::Path {
                                path: checked(&path, "--path", folder(path.as_str()))?,
                            },
                            WorktreeOpenSelector::Branch { branch } => {
                                WorktreeOpenSelector::Branch { branch }
                            }
                        },
                    },
                    WorktreeStartKind::Remove(removal) => {
                        WorktreeStartKind::Remove(WorktreeRemoval {
                            folder: removal
                                .folder
                                .map(|path| checked(&path, "--path", folder(path.as_str())))
                                .transpose()?,
                            force: removal.force,
                            delete_branch: removal.delete_branch,
                        })
                    }
                };
                WorktreeCommand::Start(Box::new(WorktreeStartCommand {
                    project: command.project,
                    workspace: command.workspace,
                    cwd: command
                        .cwd
                        .map(|path| checked(&path, "--cwd", folder(path.as_str())))
                        .transpose()?,
                    client: command.client,
                    kind,
                    label: command.label,
                    geometry: command.geometry,
                    trust_repository: command.trust_repository,
                    operation_id: command.operation_id,
                    focus: command.focus,
                    detach: command.detach,
                    timeout_ms: command.timeout_ms,
                }))
            }
            WorktreeCommand::Status { operation_id } => WorktreeCommand::Status { operation_id },
            WorktreeCommand::Resume {
                operation_id,
                expected_attempt,
                detach,
                timeout_ms,
            } => WorktreeCommand::Resume {
                operation_id,
                expected_attempt,
                detach,
                timeout_ms,
            },
        })
    }
}

impl ParsedWorktreeQueryCommand {
    /// Resolves the explicit source path of the command `context` before deadline, signal or
    /// runtime acquisition.
    ///
    /// # Errors
    /// Returns that command's usage failure when the executing path context is invalid.
    pub(crate) fn into_resolved(
        self,
        context: UsageContext,
        format: OutputFormat,
        grammar: UserPathGrammar,
        environment: impl FnMut(&str) -> Option<OsString>,
        cwd: impl FnMut() -> std::io::Result<PathBuf>,
    ) -> Result<WorktreeQueryCommand, ParseFailure> {
        let cwd = self
            .cwd
            .map(|operand| {
                resolve(operand.as_str(), grammar, environment, cwd).map_err(|failure| {
                    path_failure(operand.as_str(), failure, context, "--cwd", format)
                })
            })
            .transpose()?;
        Ok(WorktreeQueryCommand {
            workspace: self.workspace,
            cwd,
            client: self.client,
            trust_repository: self.trust_repository,
        })
    }
}

/// Splits a `--repository` operand at its last `:` into the repository and the base of its new
/// branch, unless the whole is a folder that is there or the path goes on after the `:`, as it does
/// after a drive letter. Only what is written as a path names a folder, so a name that no repository
/// in reach has never falls back to one.
fn repository(
    operand: &str,
    folder: &mut impl FnMut(&str) -> Result<WorkbenchDirectoryPath, PathFailure>,
    is_folder: &impl Fn(&WorkbenchDirectoryPath) -> bool,
) -> Result<WorktreeRepository, PathFailure> {
    let separators = ['/', '\\'];
    let (place, base) = match operand.rsplit_once(':') {
        Some((_, rest)) if rest.starts_with(separators) => (operand, None),
        Some(_) if folder(operand).is_ok_and(|whole| is_folder(&whole)) => (operand, None),
        Some((place, base)) => (place, Some(base)),
        None => (operand, None),
    };
    let base = base
        .map(WorktreeReference::parse)
        .transpose()
        .map_err(|_| PathFailure::Input)?;
    let place = match place {
        "" => return Err(PathFailure::Input),
        "." | ".." | "~" => WorktreeRepositoryPlace::Folder(folder(place)?),
        path if path.contains(separators) => WorktreeRepositoryPlace::Folder(folder(path)?),
        name => WorktreeRepositoryPlace::Name(name.to_owned()),
    };
    Ok(WorktreeRepository { place, base })
}

fn path_failure(
    operand: &str,
    failure: PathFailure,
    context: UsageContext,
    option: &'static str,
    format: OutputFormat,
) -> ParseFailure {
    let (option, value, expected) = match failure {
        PathFailure::Input => (option, operand, ExpectedValue::WorktreePath),
        PathFailure::Context(name) => (name, "", ExpectedValue::DirectoryPath),
    };
    invalid(
        context,
        option,
        value,
        expected,
        selection_envelope(Some(format)),
    )
}

#[cfg(test)]
mod tests;

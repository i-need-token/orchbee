//! Constructs typed Worktree start, observation, and query commands with checked selectors,
//! references, paths, and budgets. It performs no Git or filesystem effect and leaves
//! host-specific path resolution to its admitted adapter.

use super::{
    ExpectedValue, FailureEnvelope, Options, OutputFormat, ParseFailure, Request, Resource, Target,
    UsageContext, UsageReason, WorkbenchDirectoryPath, WorkbenchLabel, WorkbenchRequestId,
    WorkbenchTerminalGeometry, check_scope, geometry_option, label_option, missing_required,
    target, usage_with, wait_timeout_option,
};
use orchbee_workbench_protocol::{
    MAXIMUM_WORKTREE_SET_MEMBERS, WorkbenchClientId, WorktreeReference,
};

mod resolution;

type ParsedWorktreePath = super::user_path::ParsedUserPath;
/// A `--repository` operand stays as it was typed: which `:` splits it depends on the folders of the
/// computer that runs the command.
pub(crate) type ParsedWorktreeCommand = WorktreeCommand<ParsedWorktreePath, String>;
pub(crate) type ParsedWorktreeQueryCommand = WorktreeQueryCommand<ParsedWorktreePath>;

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum WorktreeOpenSelector<P = WorkbenchDirectoryPath> {
    Path { path: P },
    Branch { branch: WorktreeReference },
}
/// One `--repository` of `worktree create`.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct WorktreeRepository {
    pub(crate) place: WorktreeRepositoryPlace,
    /// What its new branch starts at, where the operand says so.
    pub(crate) base: Option<WorktreeReference>,
}
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum WorktreeRepositoryPlace {
    /// The name `repository list` gives it.
    Name(String),
    /// A folder in it.
    Folder(WorkbenchDirectoryPath),
}
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum WorktreeStartKind<P = WorkbenchDirectoryPath, R = WorktreeRepository> {
    Create {
        branch: Option<WorktreeReference>,
        base: Option<WorktreeReference>,
        path: Option<P>,
        /// A worktree of each goes into one folder; empty for the source's own repository alone.
        repositories: Vec<R>,
        /// The source Workspace takes them beside the worktrees it has (`--into-workspace`).
        into_workspace: bool,
    },
    Open {
        selector: WorktreeOpenSelector<P>,
    },
    Remove(WorktreeRemoval<P>),
}
/// What `worktree remove` deletes: a Workspace with its worktrees, unless it names their folder.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct WorktreeRemoval<P = WorkbenchDirectoryPath> {
    /// The folder of worktrees that no Workspace has (`--path`).
    pub(crate) folder: Option<P>,
    pub(crate) force: bool,
    /// Also delete each checkout's local branch once the checkout is gone.
    pub(crate) delete_branch: bool,
}
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct WorktreeStartCommand<P = WorkbenchDirectoryPath, R = WorktreeRepository> {
    pub(crate) project: Option<Target>,
    pub(crate) workspace: Option<Target>,
    pub(crate) cwd: Option<P>,
    pub(crate) client: Option<WorkbenchClientId>,
    pub(crate) kind: WorktreeStartKind<P, R>,
    pub(crate) label: Option<WorkbenchLabel>,
    pub(crate) geometry: WorkbenchTerminalGeometry,
    pub(crate) trust_repository: bool,
    pub(crate) operation_id: Option<WorkbenchRequestId>,
    pub(crate) focus: bool,
    pub(crate) detach: bool,
    pub(crate) timeout_ms: u32,
}
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum WorktreeCommand<P = WorkbenchDirectoryPath, R = WorktreeRepository> {
    Start(Box<WorktreeStartCommand<P, R>>),
    Status {
        operation_id: WorkbenchRequestId,
    },
    Resume {
        operation_id: WorkbenchRequestId,
        expected_attempt: u32,
        detach: bool,
        timeout_ms: u32,
    },
}
pub(super) fn start(
    verb: &str,
    options: &Options,
    envelope: FailureEnvelope,
) -> Result<Request, ParseFailure> {
    let context = UsageContext::Path(match verb {
        "create" => "worktree create",
        "open" => "worktree open",
        _ => "worktree remove",
    });
    let remove = verb == "remove";
    check_scope(options, context, envelope)?;
    if remove && !options.confirm {
        return Err(missing_required(context, "'--confirm'", envelope));
    }
    if options.project.is_some() && options.workspace.is_some() {
        return Err(usage_with(
            UsageReason::ConflictingOptions {
                context,
                first: "--project",
                second: "--workspace",
            },
            envelope,
        ));
    }
    if options.workspace.is_some() && options.cwd.is_some() {
        return Err(usage_with(
            UsageReason::ConflictingOptions {
                context,
                first: "--workspace",
                second: "--cwd",
            },
            envelope,
        ));
    }
    for (conflict, second) in [
        (options.focus && options.no_focus, "--no-focus"),
        (options.focus && options.detach, "--detach"),
    ] {
        if conflict {
            return Err(usage_with(
                UsageReason::ConflictingOptions {
                    context,
                    first: "--focus",
                    second,
                },
                envelope,
            ));
        }
    }
    let workspace = options
        .workspace
        .as_ref()
        .or(options.into_workspace.as_ref())
        .map(|value| target(value.clone(), Resource::Workspace, envelope))
        .transpose()?;
    if remove && workspace.is_none() && options.path.is_none() {
        return Err(missing_required(
            context,
            "'--workspace' or '--path'",
            envelope,
        ));
    }
    if options.into_workspace.is_some() && options.repositories.is_empty() {
        return Err(missing_required(
            context,
            "'--repository' with '--into-workspace'",
            envelope,
        ));
    }
    if let Some(over) = options.repositories.get(MAXIMUM_WORKTREE_SET_MEMBERS) {
        return Err(invalid(
            context,
            "--repository",
            over,
            ExpectedValue::WorktreeRepositories,
            envelope,
        ));
    }
    let reference = |value: &str, option| {
        WorktreeReference::parse(value).map_err(|_| {
            invalid(
                context,
                option,
                value,
                ExpectedValue::WorktreeReference,
                envelope,
            )
        })
    };
    let branch = options
        .branch
        .as_deref()
        .map(|value| reference(value, "--branch"))
        .transpose()?;
    let base = options
        .base
        .as_deref()
        .map(|value| reference(value, "--base"))
        .transpose()?;
    let path = options
        .path
        .as_ref()
        .map(|value| worktree_path(value, context, "--path", envelope))
        .transpose()?;
    let kind = match verb {
        "create" => WorktreeStartKind::Create {
            branch,
            base,
            path,
            repositories: options.repositories.clone(),
            into_workspace: options.into_workspace.is_some(),
        },
        "open" => {
            let selector = match (path, branch) {
                (Some(path), None) => WorktreeOpenSelector::Path { path },
                (None, Some(branch)) => WorktreeOpenSelector::Branch { branch },
                (None, None) => {
                    return Err(missing_required(
                        context,
                        "'--path' or '--branch'",
                        envelope,
                    ));
                }
                _ => {
                    return Err(usage_with(
                        UsageReason::ConflictingOptions {
                            context,
                            first: "--path",
                            second: "--branch",
                        },
                        envelope,
                    ));
                }
            };
            WorktreeStartKind::Open { selector }
        }
        _ => WorktreeStartKind::Remove(WorktreeRemoval {
            folder: path,
            force: options.force,
            delete_branch: options.delete_branch,
        }),
    };
    let command = WorktreeStartCommand {
        project: options
            .project
            .as_ref()
            .map(|value| target(value.clone(), Resource::Project, envelope))
            .transpose()?,
        workspace,
        cwd: options
            .cwd
            .as_deref()
            .map(|value| worktree_path(value, context, "--cwd", envelope))
            .transpose()?,
        kind,
        client: super::client_control::client_id(options, context, envelope)?,
        focus: options.focus,
        label: options
            .label
            .as_ref()
            .map(|_| label_option(options, context, envelope))
            .transpose()?,
        geometry: geometry_option(options, context, envelope)?,
        trust_repository: options.trust_repository,
        operation_id: options
            .request_id
            .as_deref()
            .map(|value| operation_id(value, context, "--request-id", envelope))
            .transpose()?,
        detach: options.detach,
        timeout_ms: timeout(options, context, envelope)?,
    };
    Ok(Request::Worktree {
        command: WorktreeCommand::Start(Box::new(command)),
        format: options.format.unwrap_or(OutputFormat::Text),
    })
}
fn operation_id(
    value: &str,
    context: UsageContext,
    option: &'static str,
    envelope: FailureEnvelope,
) -> Result<WorkbenchRequestId, ParseFailure> {
    WorkbenchRequestId::parse(value)
        .map_err(|_| invalid(context, option, value, ExpectedValue::OperationId, envelope))
}
/// How long a Worktree command waits unless `--timeout` says otherwise: a checkout with many files
/// takes minutes to write or delete on a busy disk.
pub(crate) const WORKTREE_WAIT_MS: u32 = 30 * 60 * 1000;

fn timeout(
    options: &Options,
    context: UsageContext,
    envelope: FailureEnvelope,
) -> Result<u32, ParseFailure> {
    if options.timeout.is_some() {
        wait_timeout_option(options, context, envelope)
    } else {
        Ok(WORKTREE_WAIT_MS)
    }
}
fn invalid(
    context: UsageContext,
    option: &'static str,
    value: &str,
    expected: ExpectedValue,
    envelope: FailureEnvelope,
) -> ParseFailure {
    usage_with(
        UsageReason::InvalidValue {
            context,
            option,
            value: value.to_owned(),
            expected,
        },
        envelope,
    )
}

/// Where a read of checkouts or repositories starts from.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct WorktreeQueryCommand<P = WorkbenchDirectoryPath> {
    pub(crate) workspace: Option<Target>,
    pub(crate) cwd: Option<P>,
    pub(crate) client: Option<WorkbenchClientId>,
    pub(crate) trust_repository: bool,
}

pub(super) fn list(options: &Options, envelope: FailureEnvelope) -> Result<Request, ParseFailure> {
    let context = UsageContext::Path("worktree list");
    if options.directory.is_some() {
        check_scope(options, context, envelope)?;
        return Ok(super::query(
            super::QueryCommand::WorktreeList {
                directory: super::directory_option(options, context, envelope)?,
            },
            options,
        ));
    }
    Ok(Request::WorktreeQuery {
        command: read_source(options, context, envelope)?,
        format: options.format.unwrap_or(OutputFormat::Text),
    })
}

/// The source that `context`'s own options name.
pub(super) fn read_source(
    options: &Options,
    context: UsageContext,
    envelope: FailureEnvelope,
) -> Result<ParsedWorktreeQueryCommand, ParseFailure> {
    check_scope(options, context, envelope)?;
    if options.workspace.is_some() && options.cwd.is_some() {
        return Err(usage_with(
            UsageReason::ConflictingOptions {
                context,
                first: "--workspace",
                second: "--cwd",
            },
            envelope,
        ));
    }
    Ok(WorktreeQueryCommand {
        client: super::client_control::client_id(options, context, envelope)?,
        workspace: options
            .workspace
            .as_ref()
            .map(|value| target(value.clone(), Resource::Workspace, envelope))
            .transpose()?,
        cwd: options
            .cwd
            .as_deref()
            .map(|value| worktree_path(value, context, "--cwd", envelope))
            .transpose()?,
        trust_repository: options.trust_repository,
    })
}

fn worktree_path(
    value: &str,
    context: UsageContext,
    option: &'static str,
    envelope: FailureEnvelope,
) -> Result<ParsedWorktreePath, ParseFailure> {
    ParsedWorktreePath::parse(value).map_err(|_| {
        invalid(
            context,
            option,
            value,
            ExpectedValue::WorktreePath,
            envelope,
        )
    })
}

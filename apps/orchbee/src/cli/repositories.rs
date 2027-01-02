//! `repository list`: the repositories in reach of a source, with their checkouts and branches.

use super::{
    Failure, FailureKind, Output, answer,
    command_interrupt::ArmedSignals,
    console_interrupt::SignalWatch,
    execution::Capability,
    output, parse_failure, query,
    repository_survey::{Survey, failed, refusal, scope, served, survey},
    stale_retry::until_still,
    worktree_source::workflow::{self as source, Prepared},
};
use crate::{
    cli_text::CliText,
    invocation::{OutputFormat, ParsedRepositoryListCommand, RepositoryListCommand},
    localization::Locale,
};
use orchbee_workbench_protocol::{
    RepositoriesOutcome, RepositoriesScope, SurveyedRepository, WorktreeReference,
};
use serde_json::{Value, json};
use std::time::{Duration, Instant};

/// How long `repository list` takes at most, the way to the Session included.
const LIST: Duration = Duration::from_secs(12);

pub(crate) fn run(
    command: ParsedRepositoryListCommand,
    format: OutputFormat,
    locale: Locale,
) -> Output {
    let command =
        match command.into_resolved(format, |name| std::env::var_os(name), std::env::current_dir) {
            Ok(command) => command,
            Err(failure) => return parse_failure(failure, locale),
        };
    answer::run(
        Capability::WorktreeOperation,
        LIST,
        (format, locale),
        |deadline, signals| {
            until_still(deadline, || list(&command, deadline, signals)).map_err(|failure| {
                match (failure.kind, &failure.details) {
                    (FailureKind::Timeout, None) => refusal(FailureKind::Timeout, "read-timeout"),
                    _ => failure,
                }
            })
        },
        |listed| match format {
            OutputFormat::Json => output::encode_document(&listed.document()),
            OutputFormat::Text => output::encode_text(
                &CliText::new(locale).cli_repositories(
                    &listed.repositories,
                    command
                        .branches_like
                        .as_ref()
                        .map(WorktreeReference::as_str),
                ),
            ),
        },
    )
}

struct Listed {
    source: Value,
    scope: RepositoriesScope,
    group_name: Option<String>,
    repositories: Vec<SurveyedRepository>,
}

impl Listed {
    fn document(&self) -> Value {
        let repositories: Vec<_> = self
            .repositories
            .iter()
            .map(|repository| {
                json!({
                    "name": repository.name,
                    "root": repository.root,
                    "commonDirectory": repository.common_directory,
                    "checkout": repository.checkout,
                    "base": repository.base,
                    "checkouts": repository.checkouts,
                    "branches": repository.branches,
                    "moreBranches": repository.more_branches,
                })
            })
            .collect();
        json!({
            "schema": "orchbee.repository.list",
            "version": 1,
            "source": self.source,
            "result": {
                "scope": self.scope,
                "groupName": self.group_name,
                "repositories": repositories,
            },
        })
    }
}

fn list(
    command: &RepositoryListCommand,
    deadline: Instant,
    signals: &mut ArmedSignals,
) -> Result<Listed, Failure> {
    signals.check_before(deadline)?;
    let connected = query::stream_snapshot(deadline, signals.poll_fd());
    signals.check_before(deadline)?;
    let (mut client, snapshot) = connected?;
    served(&client)?;
    let Prepared { source, .. } = source::prepare(
        source::Request {
            project: &None,
            workspace: &command.source.workspace,
            cwd: &command.source.cwd,
            client: command.source.client.as_ref(),
            focus: false,
        },
        &mut client,
        &snapshot,
        deadline,
        signals,
    )?;
    let scope = scope(source);
    let outcome = survey(
        &mut client,
        &snapshot,
        Survey {
            scope: scope.clone(),
            branches_like: command.branches_like.clone(),
            trust_repository: command.source.trust_repository,
        },
        (deadline, signals),
    )?;
    match outcome {
        RepositoriesOutcome::Found {
            workbench_revision,
            group_name,
            repositories,
        } => Ok(Listed {
            source: json!({
                "kind": "repositories",
                "sessionId": snapshot.session_id,
                "revision": workbench_revision,
            }),
            scope,
            group_name,
            repositories,
        }),
        RepositoriesOutcome::Failed { reason } => Err(failed(reason)),
    }
}

//! `browser`: the web pages Agents open and operate in the Session, and its browser profiles.
//! Every command answers `agent-pages-disabled` alike while the setting that lets Agents use web
//! pages is off, and a page closes with `content close`.

mod address;
mod change;
pub(crate) mod desktop;
mod listing;
mod open;
mod operations;
mod profiles;

use super::{
    Failure, FailureKind, Output,
    caller_context::CallerTerminal,
    command_interrupt::{ArmedSignals, Finish},
    console_interrupt::SignalWatch,
    execution, failure_output, output, query,
};
use crate::{
    cli_text::CliText,
    invocation::{BrowserCommand, OutputFormat, grammar::schemas::BROWSER_FAILURE_ID},
    local_client::{LocalClient, MetadataExchangeReason},
    localization::Locale,
};
use orchbee_workbench_protocol::{
    PageRegistry, PagesFailure, PagesOutcome, PagesRequest, ProtocolVersion, Snapshot,
    WebContentProfile, WebContentProfileChoice, WorkbenchPlacement,
};
use serde_json::{Map, Value, json};
use std::time::{Duration, Instant};

pub(crate) fn run(command: &BrowserCommand, format: OutputFormat, locale: Locale) -> Output {
    match command {
        BrowserCommand::Open(open) => open::run(open, format, locale),
        BrowserCommand::List => listing::list(format, locale),
        BrowserCommand::Get(page) => listing::get(page, format, locale),
        BrowserCommand::SetMachine { page, to } => change::set_machine(page, to, format, locale),
        BrowserCommand::SetProfile { page, profile } => {
            change::set_profile(page, profile, format, locale)
        }
        BrowserCommand::ProfileList => profiles::list(format, locale),
        BrowserCommand::Operate(command) => operations::run(command, format, locale),
    }
}

/// Run `body` under one cancellable deadline of `budget` once `capability` is admitted, and answer
/// with the document it returns, which `text` renders for a person.
fn answer(
    capability: execution::Capability,
    budget: Duration,
    (format, locale): (OutputFormat, Locale),
    body: impl FnOnce(Instant, &mut ArmedSignals) -> Result<Value, Failure>,
    text: fn(CliText, &Value) -> String,
) -> Output {
    if let Err(failure) = execution::admit(capability) {
        return failure_output(failure, Some(format), locale);
    }
    let deadline = Instant::now() + budget;
    let Ok(mut signals) = ArmedSignals::arm_interrupts() else {
        return failure_output(
            Failure::new(FailureKind::InternalFailure),
            Some(format),
            locale,
        );
    };
    let result = body(deadline, &mut signals);
    let mut finalization = None;
    let result = match signals.finish() {
        Ok(Finish::Clear) => result,
        // What finished before the interrupt is reported: a page it opened stays open.
        Ok(Finish::Cancelled {
            finalization: owed, ..
        }) => {
            finalization = Some(owed);
            result.map_err(|_| Failure::new(FailureKind::Cancelled))
        }
        Err(_) => Err(Failure::new(FailureKind::InternalFailure)),
    };
    let mut answer = match result {
        Ok(document) => {
            let encoded = match format {
                OutputFormat::Json => output::encode_document(&document),
                OutputFormat::Text => output::encode_text(&text(CliText::new(locale), &document)),
            };
            match encoded {
                Ok(stdout) => Output {
                    status: 0,
                    stdout,
                    stderr: String::new(),
                    finalization: None,
                },
                Err(_) => failure_output(
                    Failure::new(FailureKind::OutputTooLarge),
                    Some(format),
                    locale,
                ),
            }
        }
        Err(failure) => failure_output(failure, Some(format), locale),
    };
    answer.finalization = finalization;
    answer
}

/// A refusal of the browser commands' own, for `reason`.
fn refusal(kind: FailureKind, reason: &'static str) -> Failure {
    Failure::new(kind)
        .details(Map::from_iter([
            ("stage".to_owned(), json!("browser")),
            ("reason".to_owned(), json!(reason)),
        ]))
        .failure_schema(BROWSER_FAILURE_ID)
}

/// `failure` in the browser envelope when the Server refused a page command for a reason only a
/// page or a profile has, keeping the revision it refused at and its source.
fn from_server(failure: Failure) -> Failure {
    if failure.kind != FailureKind::Rejected || failure.failure_schema.is_some() {
        return failure;
    }
    let reason = failure
        .details
        .as_ref()
        .and_then(|details| details.get("reason"))
        .and_then(Value::as_str);
    let reason = match reason {
        Some("url-invalid") => "url-invalid",
        Some("agent-pages-disabled") => "agent-pages-disabled",
        Some("page-unsaved") => "page-unsaved",
        Some("profile-unavailable") => "profile-unavailable",
        _ => return failure,
    };
    let mut refused = refusal(FailureKind::Rejected, reason);
    if let (Some(details), Some(revision)) = (
        refused.details.as_mut(),
        failure
            .details
            .as_ref()
            .and_then(|details| details.get("revision")),
    ) {
        details.insert("revision".to_owned(), revision.clone());
    }
    refused.source = failure.source;
    refused
}

/// The Session's live pages, or `None` while it keeps no registry yet. A Session that lets no Agent
/// use web pages refuses every browser command alike.
fn registry(
    client: &mut LocalClient,
    snapshot: &Snapshot,
    deadline: Instant,
    signals: &mut impl SignalWatch,
) -> Result<Option<PageRegistry>, Failure> {
    signals.check_before(deadline)?;
    let reply = client.pages(
        PagesRequest {
            protocol_version: ProtocolVersion,
            request_id: query::request_id()?,
            session_id: snapshot.session_id.clone(),
        },
        deadline,
        signals.poll_fd(),
    );
    signals.check_before(deadline)?;
    let reply = reply.map_err(|error| {
        Failure::new(match error.reason {
            MetadataExchangeReason::ConnectionUnavailable => FailureKind::ServiceUnavailable,
            MetadataExchangeReason::Encoding => FailureKind::InternalFailure,
            MetadataExchangeReason::Deadline | MetadataExchangeReason::ResponseDeadline => {
                FailureKind::Timeout
            }
            MetadataExchangeReason::Correlation | MetadataExchangeReason::Protocol => {
                FailureKind::ProtocolInvalid
            }
            _ => FailureKind::TransportLoss,
        })
    })?;
    match reply.outcome {
        PagesOutcome::Current { registry } => Ok(Some(registry)),
        PagesOutcome::Failed {
            reason: PagesFailure::Unavailable,
        } => Ok(None),
        PagesOutcome::Failed {
            reason: PagesFailure::AgentPagesDisabled,
        } => Err(refusal(FailureKind::Rejected, "agent-pages-disabled")),
        PagesOutcome::Failed {
            reason: PagesFailure::Denied,
        } => Err(Failure::new(FailureKind::Denied)),
    }
}

/// The profile `choice` names in `snapshot`'s catalog: Default or Temporary by their names in
/// either language, else the named profile no deletion holds.
///
/// # Errors
/// `not-found` with `profile-not-found`, naming the profiles a page may take.
fn profile_choice(
    snapshot: &Snapshot,
    choice: &crate::invocation::BrowserProfileChoice,
) -> Result<WebContentProfileChoice, Failure> {
    use crate::invocation::BrowserProfileChoice;
    let name = match choice {
        BrowserProfileChoice::Default => return Ok(WebContentProfileChoice::Default {}),
        BrowserProfileChoice::Temporary => {
            return Ok(WebContentProfileChoice::Temporary { temporary_id: None });
        }
        BrowserProfileChoice::Named(name) => name,
    };
    let same = |reserved: &str| reserved.to_lowercase() == name.to_lowercase();
    if same("Default") || same("默认") {
        return Ok(WebContentProfileChoice::Default {});
    }
    if same("Temporary") || same("临时") {
        return Ok(WebContentProfileChoice::Temporary { temporary_id: None });
    }
    let catalog = &snapshot.navigation.browser_profiles;
    if let Some(profile) = catalog
        .iter()
        .find(|profile| !profile.deleting && profile.name.names(name))
    {
        return Ok(WebContentProfileChoice::Named {
            profile_id: profile.profile_id.clone(),
        });
    }
    let mut failure = refusal(FailureKind::NotFound, "profile-not-found");
    if let Some(details) = failure.details.as_mut() {
        details.insert(
            "profiles".to_owned(),
            json!(
                catalog
                    .iter()
                    .filter(|profile| !profile.deleting)
                    .map(|profile| profile.name.as_str())
                    .collect::<Vec<_>>()
            ),
        );
    }
    Err(failure)
}

/// A page's profile as the machine documents name it, with a named profile's name where the
/// catalog still lists it.
fn profile_json(snapshot: &Snapshot, profile: &WebContentProfile) -> Value {
    match profile {
        WebContentProfile::Default {} => json!({"kind": "default"}),
        WebContentProfile::Temporary { .. } => json!({"kind": "temporary"}),
        WebContentProfile::Named { profile_id } => json!({
            "kind": "named",
            "profileId": profile_id.as_str(),
            "name": snapshot
                .navigation
                .browser_profiles
                .iter()
                .find(|profile| &profile.profile_id == profile_id)
                .map(|profile| profile.name.as_str()),
        }),
    }
}

/// The label this computer saved for `machine`, which the documents name beside its token; `null`
/// for the Session's computer and for a machine it saved no label for.
fn machine_label(machine: &WorkbenchPlacement) -> Value {
    machine
        .machine()
        .and_then(|id| super::query::saved_machine_labels().remove(id.as_str()))
        .map_or(Value::Null, Value::String)
}

/// Where this command runs, as the Session names it: its terminal's machine, which may be another
/// than the Session's computer, and the Session's computer outside the Session's terminals.
fn own_machine(snapshot: &Snapshot) -> WorkbenchPlacement {
    CallerTerminal::read_optional(|name| std::env::var_os(name))
        .ok()
        .flatten()
        .and_then(|caller| {
            super::results::terminal_rows(snapshot)
                .into_iter()
                .find(|row| caller.binds(row))
        })
        .and_then(|row| open::terminal_machine(snapshot, &row).ok())
        .unwrap_or(WorkbenchPlacement::Local)
}

/// A profile choice as the machine documents name it, before a page takes it.
fn choice_json(snapshot: &Snapshot, choice: &WebContentProfileChoice) -> Value {
    match choice {
        WebContentProfileChoice::Default {} => json!({"kind": "default"}),
        WebContentProfileChoice::Temporary { .. } => json!({"kind": "temporary"}),
        WebContentProfileChoice::Named { profile_id } => profile_json(
            snapshot,
            &WebContentProfile::Named {
                profile_id: profile_id.clone(),
            },
        ),
    }
}

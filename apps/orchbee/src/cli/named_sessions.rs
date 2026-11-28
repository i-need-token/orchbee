//! Projects named-Session catalog and lifecycle observations and executes explicit guarded
//! deletion with typed receipts. It does not adopt unregistered processes or
//! infer a running Session solely from an endpoint pathname.

use super::console_interrupt::{ArmedSignals, Finish, SignalWatch};
use super::destructive_request::{DestructiveCommand, admit};
use super::{Failure, FailureKind, Output, failure_output, output};
use crate::cli_outcome::SessionState;
use crate::cli_text::CliText;
use crate::{
    invocation::{NamedSessionCommand, OutputFormat, ServerStopCommand},
    localization::Locale,
};
use orchbee_connection_handshake::ProcessState;
use orchbee_local_client_protocol::ConnectClientError;
use orchbee_local_runtime::{
    ActivationState, ModeCheckedLocalSessionRendezvous as Rendezvous, NamedSessionDeleteFailure,
    NamedSessionDeleteOutcome, NamedSessionDeleteReason as Reason, NamedSessionEntry,
    RendezvousError, SessionCatalog as Catalog, SessionChangeFailure, SessionLabel,
    SessionLifetimeObservation, SessionName,
};
use serde_json::{Value, json};
use std::{
    io,
    time::{Duration, Instant},
};

pub(crate) fn run(command: &NamedSessionCommand, format: OutputFormat, locale: Locale) -> Output {
    if let Err(failure) = super::execution::admit(super::execution::Capability::NamedSessions) {
        return failure_output(failure, Some(format), locale);
    }
    match command {
        NamedSessionCommand::Attach { mouse, .. } => {
            let outcome = crate::relaunch::run_tui(|| crate::local_startup::run(locale, *mouse));
            crate::relaunch::tui_output(&outcome, locale)
        }
        NamedSessionCommand::Stop { name, command } => {
            if let ServerStopCommand::Stop { confirm, .. } = command
                && let Err(refusal) = admit(
                    DestructiveCommand::SessionStop,
                    *confirm,
                    Some(name.as_str()),
                    format,
                    locale,
                )
            {
                return *refusal;
            }
            super::server_stop(command, format, locale)
        }
        NamedSessionCommand::List => list(format, locale),
        NamedSessionCommand::Create { name, label, copy } => {
            create(name, label.as_ref(), copy.as_ref(), format, locale)
        }
        NamedSessionCommand::Rename { name, label } => rename(name, label, format, locale),
        NamedSessionCommand::Delete { name, confirm } => {
            match admit(
                DestructiveCommand::SessionDelete,
                *confirm,
                Some(name.as_str()),
                format,
                locale,
            ) {
                Ok(()) => delete(name, format, locale),
                Err(refusal) => *refusal,
            }
        }
    }
}

fn delete(
    name: &orchbee_local_runtime::SessionName,
    format: OutputFormat,
    locale: Locale,
) -> Output {
    if name.as_str() == "default" {
        return delete_output(
            name.as_str(),
            Err(NamedSessionDeleteFailure {
                reason: Reason::DefaultSession,
                pending: false,
            }),
            format,
            locale,
        );
    }
    let deadline = Instant::now() + Duration::from_secs(5);
    let mut signals = match ArmedSignals::arm_interrupts_latched() {
        Ok(signals) => signals,
        Err(_) => return failed(Failure::new(FailureKind::InternalFailure), format, locale),
    };
    let result = (|| {
        signals.check_before(deadline)?;
        let (base, _) = crate::local_activation::runtime_location()
            .map_err(|error| local_error_at(error, "runtime-base"))?;
        let root = data_root()?;
        let catalog = Catalog::try_lock(&base, &root)
            .map_err(|error| local_error_at(error, "runtime-base"))?;
        Ok::<_, Failure>(catalog.delete(name, deadline, || {
            signals.take().map(|signal| signal.is_some())
        }))
    })();
    let pending = matches!(&result, Ok(Err(failure)) if failure.pending);
    let mut finalization = None;
    let result = match signals.finish() {
        Ok(Finish::Clear) => result,
        Ok(Finish::Cancelled {
            finalization: owed, ..
        }) => {
            finalization = Some(owed);
            match result {
                Ok(_) => Ok(Err(NamedSessionDeleteFailure {
                    reason: Reason::Interrupted,
                    pending,
                })),
                Err(_) => Err(Failure::new(FailureKind::Cancelled)),
            }
        }
        Err(_) => Err(Failure::new(FailureKind::InternalFailure)),
    };
    let mut output = match result {
        Ok(result) => delete_output(name.as_str(), result, format, locale),
        Err(failure) => failed(failure, format, locale),
    };
    output.finalization = finalization;
    output
}

fn create(
    name: &SessionName,
    label: Option<&SessionLabel>,
    copy: Option<&SessionName>,
    format: OutputFormat,
    locale: Locale,
) -> Output {
    let (result, finalization) = change(|catalog| {
        catalog
            .create(name, label, copy, &|variable| std::env::var_os(variable))
            .map(|()| true)
    });
    let mut output = match result {
        Ok(result) => {
            let reason = result.as_ref().err().map(change_reason);
            let document = json!({"name":name.as_str(),"label":label.map(SessionLabel::as_str),
                "copy":copy.map(SessionName::as_str),
                "outcome":if result.is_ok() { "created" } else { "refused" },"reason":reason});
            let text = CliText::new(locale).cli_session_create(
                name.as_str(),
                copy.map(SessionName::as_str),
                reason,
            );
            change_output(
                "orchbee.session.create",
                document,
                text,
                result.as_ref().err(),
                format,
                locale,
            )
        }
        Err(failure) => failed(failure, format, locale),
    };
    output.finalization = finalization;
    output
}

fn rename(
    name: &SessionName,
    label: &SessionLabel,
    format: OutputFormat,
    locale: Locale,
) -> Output {
    let (result, finalization) = change(|catalog| catalog.set_label(name, label));
    let mut output = match result {
        Ok(result) => {
            let reason = result.as_ref().err().map(change_reason);
            let outcome = match result {
                Ok(true) => "renamed",
                Ok(false) => "unchanged",
                Err(_) => "refused",
            };
            let document = json!({"name":name.as_str(),"label":label.as_str(),"outcome":outcome,
                "reason":reason});
            let text = CliText::new(locale).cli_session_rename(
                name.as_str(),
                label.as_str(),
                outcome,
                reason,
            );
            change_output(
                "orchbee.session.rename",
                document,
                text,
                result.as_ref().err(),
                format,
                locale,
            )
        }
        Err(failure) => failed(failure, format, locale),
    };
    output.finalization = finalization;
    output
}

/// Runs one `session create` or `session rename` under the Session namespace lock, which
/// activation and deletion take too; a lock held past a moment refuses at once with `in-use`.
/// An interrupt ends the command as cancelled, even one that arrives after the change, which
/// then stays made.
fn change(
    effect: impl FnOnce(&Catalog) -> Result<bool, SessionChangeFailure>,
) -> (
    Result<Result<bool, SessionChangeFailure>, Failure>,
    Option<super::SourceFinalization>,
) {
    let deadline = Instant::now() + Duration::from_secs(5);
    let mut signals = match ArmedSignals::arm_interrupts_latched() {
        Ok(signals) => signals,
        Err(_) => return (Err(Failure::new(FailureKind::InternalFailure)), None),
    };
    let result = (|| -> Result<Result<bool, SessionChangeFailure>, Failure> {
        signals.check_before(deadline)?;
        // A computer where no Session ran yet has no runtime base, which the catalog lock needs.
        let base = crate::local_activation::prepared_runtime_base()
            .map_err(|error| local_error_at(error, "runtime-base"))?;
        let root = data_root()?;
        let catalog = match Catalog::try_lock(&base, &root) {
            Ok(catalog) => catalog,
            Err(error) if error.kind() == io::ErrorKind::WouldBlock => {
                return Ok(Err(SessionChangeFailure::InUse));
            }
            Err(error) => return Err(local_error_at(error, "runtime-base")),
        };
        Ok(effect(&catalog))
    })();
    match signals.finish() {
        Ok(Finish::Clear) => (result, None),
        Ok(Finish::Cancelled { finalization, .. }) => (
            Err(Failure::new(FailureKind::Cancelled)),
            Some(finalization),
        ),
        Err(_) => (Err(Failure::new(FailureKind::InternalFailure)), None),
    }
}

/// The reason a refused `session create` or `session rename` document names.
const fn change_reason(failure: &SessionChangeFailure) -> &'static str {
    match failure {
        SessionChangeFailure::Exists => "exists",
        SessionChangeFailure::NotFound => "not-found",
        SessionChangeFailure::Deleting => "deleting",
        SessionChangeFailure::InUse => "in-use",
        SessionChangeFailure::Unreadable => "unreadable",
        SessionChangeFailure::Settings(_) => "settings",
        SessionChangeFailure::Filesystem => "filesystem",
    }
}

/// The document of a `session create` or `session rename`; a refusal also writes its text to
/// standard error, and under `text` only there.
fn change_output(
    schema: &str,
    document: Value,
    text: String,
    refusal: Option<&SessionChangeFailure>,
    format: OutputFormat,
    locale: Locale,
) -> Output {
    let status = match refusal {
        None => 0,
        Some(SessionChangeFailure::Settings(_) | SessionChangeFailure::Filesystem) => 1,
        Some(_) => 3,
    };
    let mut output = emit(schema, document, text.clone(), status, format, locale);
    if output.status == status && status != 0 {
        output.stderr = text;
        if format == OutputFormat::Text {
            output.stdout.clear();
        }
    }
    output
}

fn failed(failure: Failure, format: OutputFormat, locale: Locale) -> Output {
    failure_output(
        failure.source(crate::cli_outcome::local_runtime_source()),
        Some(format),
        locale,
    )
}
fn data_root() -> Result<orchbee_local_runtime::DataRoot, Failure> {
    orchbee_local_runtime::DataRoot::resolve(|name| std::env::var_os(name))
        .map_err(|_| local_error(io::ErrorKind::NotFound.into()))
}
fn local_error(error: io::Error) -> Failure {
    local_error_at(error, "runtime-directory")
}
fn local_error_at(error: io::Error, stage: &str) -> Failure {
    if error.kind() == io::ErrorKind::TimedOut {
        Failure::new(FailureKind::Timeout)
    } else {
        Failure::new(FailureKind::CheckFailed).details(super::stage_details(stage))
    }
}

fn list(format: OutputFormat, locale: Locale) -> Output {
    let deadline = Instant::now() + Duration::from_secs(5);
    let mut signals = match ArmedSignals::arm_interrupts_latched() {
        Ok(signals) => signals,
        Err(_) => return failed(Failure::new(FailureKind::InternalFailure), format, locale),
    };
    let collected = (|| {
        let (base, _) = crate::local_activation::runtime_location()
            .map_err(|error| local_error_at(error, "runtime-base"))?;
        let unstarted = crate::local_activation::runtime_base_unstarted()
            .map_err(|error| local_error_at(error, "runtime-base"))?;
        let root = data_root()?;
        let entries = if unstarted {
            Vec::new()
        } else {
            Catalog::list(&base, &root, deadline)
                .map_err(|error| local_error_at(error, "runtime-base"))?
        };
        let mut documents = Vec::new();
        let mut rows = Vec::new();
        let mut absent = false;
        let mut labelled = false;
        for entry in entries {
            if Instant::now() >= deadline {
                return Err(Failure::new(FailureKind::Timeout));
            }
            if signals
                .take()
                .map_err(|_| Failure::new(FailureKind::InternalFailure))?
                .is_some()
            {
                return Err(Failure::new(FailureKind::Cancelled));
            }
            let (state, pid) = observe(&entry, deadline, &signals)?;
            let [endpoint, _] = Rendezvous::socket_paths(&entry.runtime);
            let path = Value::Object(serde_json::Map::from_iter([crate::native_path::detail(
                &entry.runtime,
            )]));
            documents.push(json!({"name":entry.name.as_str(),"label":entry.label,
                "default":entry.name.as_str()=="default",
                "state":state.token(),"running":state.running(),"pid":pid,
                "runtimeDirectory":path,"endpoint":endpoint.to_str()}));
            absent |= state == SessionState::Absent;
            labelled |= entry.label.is_some();
            // The runtime directory stays in JSON.
            rows.push(vec![
                entry.name.as_str().to_owned(),
                entry
                    .label
                    .as_deref()
                    .map(crate::cli_text::escape::table_label)
                    .unwrap_or_default(),
                CliText::new(locale).cli_session_state(state).to_owned(),
            ]);
        }
        let text = if rows.is_empty() {
            CliText::new(locale).cli_session_empty().to_owned()
        } else {
            // The display name column shows only once a Session has one.
            if !labelled {
                for row in &mut rows {
                    row.remove(1);
                }
            }
            let mut text =
                super::present::columns(CliText::new(locale).cli_session_headers(labelled), &rows);
            if absent {
                text.push_str(CliText::new(locale).cli_session_absent_note());
            }
            text
        };
        Ok((json!({"sessions":documents}), text))
    })();
    let mut finalization = None;
    let collected = match signals.finish() {
        Ok(Finish::Clear) => collected,
        Ok(Finish::Cancelled {
            finalization: owed, ..
        }) => {
            finalization = Some(owed);
            Err(Failure::new(FailureKind::Cancelled))
        }
        Err(_) => Err(Failure::new(FailureKind::InternalFailure)),
    };
    let mut output = match collected {
        Ok((result, text)) => emit("orchbee.session.list", result, text, 0, format, locale),
        Err(failure) => failed(failure, format, locale),
    };
    output.finalization = finalization;
    output
}

fn observe(
    entry: &NamedSessionEntry,
    deadline: Instant,
    signals: &ArmedSignals,
) -> Result<(SessionState, Option<u32>), Failure> {
    if entry.deleting {
        return Ok((SessionState::Deleting, None));
    }
    if entry.unreadable {
        return Ok((SessionState::Unreadable, None));
    }
    // Activation and deletion refuse this name while two folders spell it.
    if entry.conflicted {
        return Ok((SessionState::RecoveryRequired, None));
    }
    if entry.cold_recoverable().map_err(local_error)? {
        return Ok((SessionState::Recoverable, None));
    }
    let session = match Rendezvous::from_runtime_directory(&entry.runtime) {
        Ok(session) => session,
        Err(RendezvousError::System { source, .. }) if source.kind() == io::ErrorKind::NotFound => {
            let state = match entry.absent_runtime_state().map_err(local_error)? {
                // A Session `session create` made, or one that keeps only its settings or
                // saved machines, has never run.
                None if entry.has_folder => SessionState::Stopped,
                None => SessionState::Absent,
                Some(ActivationState::Stopped { .. }) => SessionState::Stopped,
                _ => SessionState::RecoveryRequired,
            };
            return Ok((state, None));
        }
        Err(_) => return Err(local_error(io::ErrorKind::InvalidData.into())),
    };
    match super::server_query::read(session.client_socket_path(), deadline, signals.poll_fd()) {
        // The answering Server comes first.
        Ok(result) => Ok(match result.processes().first() {
            Some(server) => (
                if server.state == ProcessState::Stopping {
                    SessionState::Stopping
                } else {
                    SessionState::Running
                },
                Some(server.pid.get()),
            ),
            None => (SessionState::Running, None),
        }),
        Err(ConnectClientError::ConnectFailed(error))
            if matches!(
                error.kind(),
                io::ErrorKind::NotFound | io::ErrorKind::ConnectionRefused
            ) =>
        {
            let marker = session.activation_state().map_err(local_error)?;
            let lifetime = session
                .observe_session_lifetime_lock()
                .map_err(local_error)?;
            let state = if entry.accepts_runtime_state(marker) {
                inactive_state(marker, lifetime)
            } else {
                SessionState::RecoveryRequired
            };
            Ok((state, None))
        }
        Err(ConnectClientError::ConnectFailed(error) | ConnectClientError::Io(error)) => {
            Err(local_error(error))
        }
        Err(_) => Err(local_error_at(io::ErrorKind::InvalidData.into(), "socket")),
    }
}

fn inactive_state(marker: ActivationState, lifetime: SessionLifetimeObservation) -> SessionState {
    match (marker, lifetime) {
        (
            ActivationState::Absent,
            SessionLifetimeObservation::Absent | SessionLifetimeObservation::Free,
        ) => SessionState::Absent,
        (ActivationState::Stopped { .. }, SessionLifetimeObservation::Free) => {
            SessionState::Stopped
        }
        (ActivationState::Active, SessionLifetimeObservation::Held) => SessionState::Starting,
        _ => SessionState::RecoveryRequired,
    }
}

fn delete_output(
    name: &str,
    result: Result<NamedSessionDeleteOutcome, NamedSessionDeleteFailure>,
    format: OutputFormat,
    locale: Locale,
) -> Output {
    if matches!(&result, Err(failure) if failure.reason == Reason::Unsupported) {
        return failure_output(
            Failure::new(FailureKind::ServiceUnavailable).details(super::stage_reason_details(
                "platform",
                "unsupported-platform",
            )),
            Some(format),
            locale,
        );
    }
    let (outcome, reason, pending, status) = match result {
        Ok(NamedSessionDeleteOutcome::Deleted) => ("deleted", None, false, 0),
        Ok(NamedSessionDeleteOutcome::Absent) => ("absent", None, false, 0),
        Err(failure) => (
            if failure.reason == Reason::Interrupted {
                "interrupted"
            } else if failure.pending {
                "incomplete"
            } else {
                "refused"
            },
            Some(failure.reason),
            failure.pending,
            match failure.reason {
                Reason::Filesystem => 1,
                Reason::TimedOut => FailureKind::Timeout.exit_code(),
                Reason::Interrupted => FailureKind::Cancelled.exit_code(),
                _ => 3,
            },
        ),
    };
    let reason_token = reason.map(|reason| match reason {
        Reason::DefaultSession => "default-session",
        Reason::InUse => "in-use",
        Reason::RecoveryRequired => "recovery-required",
        Reason::Filesystem => "filesystem",
        Reason::TimedOut => "timed-out",
        Reason::Interrupted => "interrupted",
        Reason::Unsupported => "unsupported-platform",
    });
    let result = json!({"name":name,"outcome":outcome,"reason":reason_token,"pending":pending});
    let diagnostic = CliText::new(locale).cli_session_delete(name, outcome, reason);
    let mut output = emit(
        "orchbee.session.delete",
        result,
        diagnostic.clone(),
        status,
        format,
        locale,
    );
    if output.status == status && status != 0 {
        output.stderr = diagnostic;
        if format == OutputFormat::Text {
            output.stdout.clear();
        }
    }
    output
}

fn emit(
    schema: &str,
    result: Value,
    text: String,
    status: u8,
    format: OutputFormat,
    locale: Locale,
) -> Output {
    let encoded = match format {
        OutputFormat::Json => output::encode_document(
            &json!({"schema":schema,"version":1,"source":crate::cli_outcome::local_runtime_source(),"result":result}),
        ),
        OutputFormat::Text => output::encode_text(&text),
    };
    match encoded {
        Ok(stdout) => Output {
            status,
            stdout,
            stderr: String::new(),
            finalization: None,
        },
        Err(_) => failed(Failure::new(FailureKind::OutputTooLarge), format, locale),
    }
}

#[cfg(test)]
mod tests;

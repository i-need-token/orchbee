//! Running-Session configuration control. A submitted reload is never automatically retried.
use super::{Failure, FailureKind, Output, failure_output};
use crate::cli_text::CliText;
use crate::{invocation::OutputFormat, localization::Locale};
use orchbee_workbench_protocol::{ConfigurationAction, WorktreeLocation};

pub(crate) fn run(action: ConfigurationAction, format: OutputFormat, locale: Locale) -> Output {
    if let Err(failure) = super::execution::admit(super::execution::Capability::Reports) {
        return failure_output(failure, Some(format), locale);
    }
    use super::{
        command_interrupt::{ArmedSignals, Finish},
        console_interrupt::SignalWatch,
        output, query,
    };
    use orchbee_workbench_protocol::{
        ConfigurationFailure, ConfigurationOutcome, ConfigurationRequest,
    };
    let deadline = std::time::Instant::now() + std::time::Duration::from_secs(5);
    let mut signals = match ArmedSignals::arm_interrupts() {
        Ok(signals) => signals,
        Err(_) => {
            return failure_output(
                Failure::new(FailureKind::InternalFailure),
                Some(format),
                locale,
            );
        }
    };
    let submitted = (|| {
        signals.check_before(deadline)?;
        let (mut client, snapshot) = query::stream_snapshot(deadline, signals.poll_fd())?;
        let request = ConfigurationRequest {
            protocol_version: snapshot.protocol_version,
            request_id: query::request_id()?,
            session_id: snapshot.session_id,
            action,
        };
        signals.check_before(deadline)?;
        match client.configuration(request, deadline, signals.poll_fd()) {
            Ok(reply) => Ok(Some(reply)),
            Err(error) if error.submitted => Ok(None),
            Err(_) => {
                signals.check_before(deadline)?;
                Err(Failure::new(FailureKind::TransportLoss))
            }
        }
    })();
    let mut finalization = None;
    let (interrupted, cleanup_failed) = match signals.finish() {
        Ok(Finish::Clear) => (false, false),
        Ok(Finish::Cancelled {
            finalization: owed, ..
        }) => {
            finalization = Some(owed);
            (true, false)
        }
        Err(_) => (false, true),
    };
    let mut result = match submitted {
        Err(failure) => failure_output(failure, Some(format), locale),
        Ok(reply) => {
            let (status, message, revision) = match reply.as_ref().map(|reply| &reply.outcome) {
                None => (
                    if action == ConfigurationAction::Reload {
                        8
                    } else {
                        4
                    },
                    "unknown",
                    None,
                ),
                Some(
                    ConfigurationOutcome::Current { snapshot }
                    | ConfigurationOutcome::Reloaded { snapshot, .. },
                ) => (
                    0,
                    if !snapshot.diagnostics.items.is_empty()
                        || snapshot.diagnostics.omitted_count > 0
                    {
                        "warning"
                    } else if snapshot.revision.value() == 0 {
                        "startup"
                    } else {
                        "published"
                    },
                    Some(snapshot.revision.value()),
                ),
                Some(ConfigurationOutcome::Failed { reason, .. }) => (
                    match reason {
                        ConfigurationFailure::Denied
                        | ConfigurationFailure::SessionMismatch
                        | ConfigurationFailure::Busy => 3,
                        ConfigurationFailure::Unavailable => 4,
                        ConfigurationFailure::LoadFailed
                        | ConfigurationFailure::RevisionExhausted => 1,
                    },
                    "failed",
                    None,
                ),
            };
            let document = serde_json::json!({"schema":"orchbee.server.configuration","version":1,"source":{"kind":"local-runtime"},"result":{"action":action,"reply":reply,"interrupted":interrupted,"cleanupFailed":cleanup_failed}});
            let encoded = match format {
                OutputFormat::Json => output::encode_document(&document),
                OutputFormat::Text => {
                    let mut text =
                        CliText::new(locale).cli_runtime_configuration(message, revision);
                    if let Some(
                        ConfigurationOutcome::Current { snapshot }
                        | ConfigurationOutcome::Reloaded { snapshot, .. },
                    ) = reply.as_ref().map(|reply| &reply.outcome)
                    {
                        text.push_str(&CliText::new(locale).cli_configuration_notifications(
                            &crate::cli_text::escape::escape(&snapshot.notification_profile),
                        ));
                        text.push_str(&CliText::new(locale).cli_configuration_title(
                            &crate::cli_text::escape::escape(&snapshot.window_title),
                        ));
                        text.push_str(&format!(
                            "spacesSidebarProfile={}\nnewCwd={}\n",
                            crate::cli_text::escape::escape(&snapshot.spaces_sidebar_profile),
                            crate::cli_text::escape::escape(&snapshot.new_cwd),
                        ));
                        // A Server without `worktrees-path` states the sealed folder, if any.
                        match &snapshot.worktrees {
                            WorktreeLocation::Rule(rule) => text.push_str(&format!(
                                "worktreesPath={}\n",
                                crate::cli_text::escape::escape(rule)
                            )),
                            WorktreeLocation::Directory(Some(directory)) => {
                                text.push_str(&format!(
                                    "worktreesDirectory={}\n",
                                    crate::cli_text::escape::escape(directory)
                                ));
                            }
                            WorktreeLocation::Directory(None) => {}
                        }
                        text.push_str(&CliText::new(locale).cli_configuration_sidebar(
                            &crate::cli_text::escape::escape(&snapshot.agent_sidebar_profile),
                        ));
                        text.push_str(&CliText::new(locale).cli_configuration_diagnostics(
                            snapshot.diagnostics.items.len(),
                            snapshot.diagnostics.omitted_count,
                        ));
                        for diagnostic in &snapshot.diagnostics.items {
                            text.push_str(&CliText::new(locale).cli_configuration_diagnostic(
                                &crate::cli_text::escape::escape(&diagnostic.field),
                                &diagnostic.reason,
                                match diagnostic.disposition {
                                    orchbee_workbench_protocol::ConfigurationDiagnosticDisposition::Defaulted => "defaulted",
                                    orchbee_workbench_protocol::ConfigurationDiagnosticDisposition::Disabled => "disabled",
                                    orchbee_workbench_protocol::ConfigurationDiagnosticDisposition::Ignored => "ignored",
                                },
                            ));
                        }
                    }
                    output::encode_text(&text)
                }
            };
            match encoded {
                Ok(stdout) => Output {
                    status: if cleanup_failed { 1 } else { status },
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
    };
    result.finalization = finalization;
    result
}

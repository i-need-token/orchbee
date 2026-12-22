//! `browser set-machine` and `browser set-profile`: a page loads its address again on another
//! machine or with another profile, as a new instance under the same identity. A page that asks
//! before it is left is refused as `page-unsaved`: only a person may leave it.

use super::{
    answer, choice_json, from_server, machine_label, own_machine, profile_choice, refusal,
};
use crate::{
    cli::{
        Failure, FailureKind, Output, command_interrupt::ArmedSignals,
        console_interrupt::SignalWatch, execution, machines, mutation, query, results,
    },
    invocation::{BrowserProfileChoice, OutputFormat, Target},
    localization::Locale,
};
use orchbee_workbench_protocol::{
    PanelContent, WebContentProfileChoice, WorkbenchAction, WorkbenchPlacement,
};
use serde_json::{Value, json};
use std::time::{Duration, Instant};

/// What a change gives the page.
enum Change<'a> {
    Machine(WorkbenchPlacement),
    Profile(&'a BrowserProfileChoice),
}

pub(super) fn set_machine(page: &Target, to: &str, format: OutputFormat, locale: Locale) -> Output {
    // The machine is found by the catalog's one selector rule before anything reaches the Session.
    let machine = match machines::routing::placement(to) {
        Ok(machine) => machine,
        Err(refused) => return machines::routing::refused(refused, format, locale),
    };
    answer(
        execution::Capability::WorkbenchMutation,
        Duration::from_secs(10),
        (format, locale),
        |deadline, signals| change(page, &Change::Machine(machine), deadline, signals),
        |text, document| text.cli_browser_changed(document),
    )
}

pub(super) fn set_profile(
    page: &Target,
    profile: &BrowserProfileChoice,
    format: OutputFormat,
    locale: Locale,
) -> Output {
    answer(
        execution::Capability::WorkbenchMutation,
        Duration::from_secs(10),
        (format, locale),
        |deadline, signals| change(page, &Change::Profile(profile), deadline, signals),
        |text, document| text.cli_browser_changed(document),
    )
}

fn change(
    page: &Target,
    change: &Change<'_>,
    deadline: Instant,
    signals: &mut ArmedSignals,
) -> Result<Value, Failure> {
    signals.check_before(deadline)?;
    let connected = query::stream_snapshot(deadline, signals.poll_fd());
    signals.check_before(deadline)?;
    let (mut client, mut snapshot) = connected?;
    let mut chosen: Option<WebContentProfileChoice> = None;
    let mut content = None;
    let receipt =
        mutation::submit_fresh_action(&mut client, &mut snapshot, deadline, signals, |snapshot| {
            let located = results::locate_content(snapshot, page)?;
            let PanelContent::Web(web) = &located.panel.content else {
                return Err(refusal(FailureKind::Rejected, "not-a-page"));
            };
            content = Some(web.content_id.clone());
            Ok(match change {
                Change::Machine(machine) => WorkbenchAction::WebContentSetMachine {
                    content_id: web.content_id.clone(),
                    machine: machine.clone(),
                    leave_confirmed: false,
                },
                Change::Profile(choice) => {
                    let profile = profile_choice(snapshot, choice)?;
                    chosen = Some(profile.clone());
                    WorkbenchAction::WebContentSetProfile {
                        content_id: web.content_id.clone(),
                        profile,
                        leave_confirmed: false,
                    }
                }
            })
        })
        .map_err(from_server)?;
    drop(client);
    let content = content.ok_or_else(|| Failure::new(FailureKind::InternalFailure))?;
    Ok(json!({
        "schema": "orchbee.browser.change",
        "version": 1,
        "source": {
            "kind": "workbench-command",
            "sessionId": snapshot.session_id,
            "requestId": receipt.request_id(),
            "expectedRevision": snapshot.revision,
        },
        "result": {
            "action": match change {
                Change::Machine(_) => "set-machine",
                Change::Profile(_) => "set-profile",
            },
            "outcome": receipt.outcome(),
            "revision": receipt.committed_revision(),
            "contentId": content.as_str(),
            "handle": crate::invocation::handles::content(content.as_str()),
            "machine": match change {
                Change::Machine(machine) => json!(machine.as_str()),
                Change::Profile(_) => Value::Null,
            },
            "machineLabel": match change {
                Change::Machine(machine) => machine_label(machine),
                Change::Profile(_) => Value::Null,
            },
            "onThisComputer": match change {
                Change::Machine(machine) => json!(*machine == own_machine(&snapshot)),
                Change::Profile(_) => Value::Null,
            },
            "profile": chosen.as_ref().map_or(Value::Null, |choice| choice_json(&snapshot, choice)),
        },
    }))
}

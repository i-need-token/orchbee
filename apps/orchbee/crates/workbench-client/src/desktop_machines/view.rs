//! The whole view the desktop page shows of the saved machines: Settings › Machines' facts, each
//! with the words the TUI says them in, in the page's locale, beside the values the page acts on.
//
// module-layer: presentation

use super::add::{Add, Check};
use crate::{
    action_menu::{MenuHeading, MenuUnavailable},
    client_actions::MenuAction,
    localization::{Locale, MachineColumn, ManageText},
    machine_add::Stage,
    machine_address,
    machine_capacity::{parts, summary},
    machine_change::Band,
    machine_overview::display_label,
    machine_picker::ManageProblem,
    machine_settings::{Action, Facts, Machine, State},
    machine_status::{self, Line},
};
use orchbee_machine_protocol::capacity::Capacity;
use serde_json::{Value, json};

/// The members other modules project: what asks the person over whatever holds the window, the
/// login question or the notice of a command login offered to it.
pub(super) struct Projected {
    pub(super) login: Option<Value>,
    pub(super) offer: Option<Value>,
}

/// How an add ended while its form was away, for the page's notification.
pub(super) struct Report {
    pub(super) number: u64,
    pub(super) saved: bool,
    pub(super) text: String,
}

pub(super) fn project(
    locale: Locale,
    facts: &Facts,
    hub: Option<&'static str>,
    unreadable: bool,
    notice: Option<&(u64, String)>,
    projected: Projected,
    (add, report): (Option<&Add>, Option<&Report>),
) -> Value {
    json!({
        "catalog": if unreadable { "unreadable" } else { "read" },
        // One paragraph: the TUI's picker breaks the message where its two rows do.
        "hub": hub.map(|key| locale.paragraph(locale.machine_picker_text(key).lines())),
        "local": capacity(locale, facts.local.as_ref()),
        "passwords": facts.passwords,
        "added": facts.added,
        "notice": notice.map(|(number, text)| json!({ "number": number, "text": text })),
        "login": projected.login,
        "offer": projected.offer,
        // The words each level's machine mark says, and every level's Change machine.
        "placement": placement(locale, facts),
        "add": json!({
            "labels": {
                "addMachine": locale.machine_manage_text(ManageText::AddMachine),
                "title": locale.machine_manage_text(ManageText::AddTitle),
                "address": locale.machine_manage_text(ManageText::Address),
                "hosts": locale.machine_manage_text(ManageText::Hosts),
                "cancel": locale.machine_manage_text(ManageText::Cancel),
                "add": locale.machine_manage_text(ManageText::Add),
                "follows": locale.machine_manage_text(ManageText::Follows),
                "example": locale.machine_manage_text(ManageText::Example),
                "cancelAdd": locale.machine_manage_text(ManageText::CancelAdd),
                "background": locale.machine_manage_text(ManageText::Background),
                "show": locale.machine_manage_text(ManageText::Show),
            },
            "form": add.map(|add| self::add(locale, add, facts.here)),
            "report": report.map(|report| json!({
                "number": report.number,
                "tone": if report.saved { "success" } else { "error" },
                "text": report.text,
            })),
        }),
        "machines": facts
            .machines
            .iter()
            .map(|machine| self::machine(locale, machine, facts.here))
            .collect::<Vec<_>>(),
        "lent": facts
            .lent
            .iter()
            .map(|lent| json!({
                "node": lent.node.id(),
                "name": locale.lent_name(lent),
                "summary": locale.lent_summary(lent),
                "confirmation": locale.lent_reclaim_confirmation(lent),
                "reclaiming": lent.reclaiming,
            }))
            .collect::<Vec<_>>(),
    })
}

fn machine(locale: Locale, machine: &Machine, here: machine_status::Here) -> Value {
    json!({
        "machine": machine.id,
        "label": machine.label,
        "address": machine.address,
        "options": (!machine.options.is_empty())
            .then(|| machine_address::options_line(&machine.options)),
        "color": machine.color.to_string(),
        "updates": machine.remote_install.as_str(),
        "state": state(machine.state),
        "word": locale.machine_state_word(machine),
        "status": locale.machine_status(machine, here),
        "lines": locale.machine_status_lines(&machine.explanation, &machine.label, here),
        "action": machine.action(here.release).map(|action| json!({
            "act": self::action(action),
            "label": locale.machine_action(action),
        })),
        "version": machine.version(),
        "capacity": capacity(locale, machine.capacity.as_ref()),
        "removeDescription": locale.machine_remove_description(),
    })
}

/// How the add stands: the check running or the one that failed with its lines, how far a
/// transfer is, what was read of the address, the problem that kept it from starting, and the
/// label of the primary button.
fn add(locale: Locale, add: &Add, here: machine_status::Here) -> Value {
    let mut status = None;
    let mut lines = Vec::new();
    let mut submit = locale.machine_manage_text(ManageText::Add);
    let mut blocked = false;
    let mut progress = None;
    match &add.check {
        None => {}
        Some(Check::Starting) => status = Some(("pending", locale.machine_checking(Stage::Ssh))),
        Some(Check::Checking(stage)) => status = Some(("pending", locale.machine_checking(*stage))),
        Some(Check::Installing(explanation)) => {
            progress = explanation.lines.iter().find_map(|line| match line {
                Line::Copying { done, total }
                | Line::Downloading {
                    transfer: Some((done, total)),
                } => Some(json!({ "done": done, "total": total })),
                _ => None,
            });
            let mut words = locale
                .machine_status_lines(explanation, &add.label, here)
                .into_iter();
            status = words.next().map(|text| ("pending", text));
            lines = words.collect();
        }
        Some(Check::Failed {
            stage,
            explanation,
            retry,
        }) => {
            status = Some(("error", locale.machine_check_failed(*stage)));
            lines = locale.machine_status_lines(explanation, &add.label, here);
            if *retry {
                submit = locale.machine_status_action(
                    explanation.action.unwrap_or(machine_status::Action::Retry),
                );
            }
            blocked = !retry;
        }
        Some(Check::Saving) => status = Some(("pending", locale.machine_saving().to_owned())),
    }
    let read = machine_address::parse(&add.typed)
        .ok()
        .filter(|address| address.detailed)
        .map(|address| {
            let summary = machine_address::summary(&address.target, &address.options);
            json!({
                "summary": locale.machine_address_summary(&summary),
                "leftOut": locale.machine_address_left_out(&address.left_out),
            })
        });
    let problem = add.problem.as_ref().map(|problem| {
        json!({
            "field": match problem {
                // The name comes from the address: the form asks for no other.
                ManageProblem::Address(_) | ManageProblem::Name => Some("address"),
                ManageProblem::Save => None,
            },
            "text": locale.machine_manage_problem(problem),
        })
    });
    json!({
        "hosts": add
            .hosts
            .iter()
            .map(|host| json!({ "host": host, "label": display_label(host) }))
            .collect::<Vec<_>>(),
        "shown": add.shown,
        "address": add.address,
        "running": add.running(),
        "progress": progress,
        "read": read,
        "status": status.map(|(tone, text)| json!({ "tone": tone, "text": text })),
        "lines": lines,
        "problem": problem,
        "submit": submit,
        "blocked": blocked,
        "color": add.color.to_string(),
    })
}

/// The short form, its three facts, each "—" while it is not read, and the long sentence.
fn capacity(locale: Locale, capacity: Option<&Capacity>) -> Value {
    json!({
        "summary": summary(capacity),
        "parts": parts(capacity.unwrap_or(&Capacity::default()))
            .iter()
            .map(|part| json!({ "text": part.text, "low": part.low }))
            .collect::<Vec<_>>(),
        "long": locale.machine_capacity_long(capacity),
    })
}

const fn state(state: State) -> &'static str {
    match state {
        State::Online => "online",
        State::Connecting => "connecting",
        State::Reconnecting => "reconnecting",
        State::Offline => "offline",
        State::Disabled => "disabled",
        State::NeedsLogin => "needs-login",
        State::NeedsUpdate => "needs-update",
        State::LocalNeedsUpdate => "local-needs-update",
        State::Other(key) => key,
    }
}

/// The intent's `act` that the machine's button carries out.
const fn action(action: Action) -> &'static str {
    match action {
        Action::Disconnect => "disconnect",
        Action::Connect => "connect",
        Action::Retry => "retry",
        Action::RetryNow => "retry-now",
        Action::LogIn => "log-in",
        Action::Install => "install",
        Action::Update => "update",
        Action::UpdateThisComputer => "update-this-computer",
    }
}

/// The word a level's mark says for this computer, and every level's Change machine, its words and its list as the TUI orders it when it opens. A Workspace's or a
/// Tab's list says where its new terminals open, a terminal's where it runs.
fn placement(locale: Locale, facts: &Facts) -> Value {
    json!({
        "here": orchbee_workbench_protocol::WorkbenchPlacement::LOCAL,
        "labels": {
            "title": MenuAction::ChangeMachine.title(locale),
            "newTerminals": locale.menu_heading(MenuHeading::NewTerminalsOpenOn, ""),
            "runsOn": locale.menu_heading(MenuHeading::RunsOn, ""),
            "cpu": locale.machine_change_column(MachineColumn::Cpu),
            "memory": locale.machine_change_column(MachineColumn::Memory),
            "disk": locale.machine_change_column(MachineColumn::Disk),
            "terminals": locale.machine_change_column(MachineColumn::Terminals),
            "thisComputer": locale.machine_change_here(),
            "find": locale.machine_change_find(),
            "noMatch": locale.machine_change_no_match(),
            "manage": MenuAction::ManageMachines.title(locale),
            "worktree": locale
                .menu_unavailable(MenuUnavailable::WorktreeStays)
                .unwrap_or_default(),
        },
        "rows": change_rows(facts),
    })
}

/// Change machine's list in the order it takes when it opens: This computer (null), then every
/// saved machine by band and name.
fn change_rows(facts: &Facts) -> Vec<Value> {
    crate::machine_change::rows(&crate::machine_change::Facts {
        local: facts.local.clone(),
        machines: facts.machines.clone(),
    })
    .iter()
    .map(|row| {
        json!({
            "machine": row.id(),
            "band": match row.band {
                Band::Room => "room",
                Band::Low => "low",
                Band::Login => "login",
                Band::Unusable => "unusable",
            },
        })
    })
    .collect()
}

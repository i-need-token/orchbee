//! Pure projection of the Session's process facts and this executable's local facts.
use super::{Failure, FailureKind, Locale, Output, OutputFormat, failed};
use crate::cli::{io_kind::IoKind, output};
use crate::cli_text::CliText;
use crate::cli_text::escape::escape;
use orchbee_connection_handshake::{ProcessEntry, ProcessRole, QueryResult};
use orchbee_local_runtime::{CohortArtifact, CohortError};
use serde_json::{Value, json};
use std::path::{Path, PathBuf};

#[cfg(test)]
mod tests;

#[derive(Clone, Copy)]
pub(super) enum CohortIssue {
    Missing,
    Invalid,
    Denied,
    TimedOut,
    Io,
}
impl CohortIssue {
    pub(super) fn token(self) -> &'static str {
        match self {
            Self::Missing => "missing",
            Self::Invalid => "invalid",
            Self::Denied => "denied",
            Self::TimedOut => "timed-out",
            Self::Io => "io-error",
        }
    }
}
#[derive(Clone, Debug)]
pub(super) struct CohortDiagnostic {
    io_kind: IoKind,
    os_error: Option<i32>,
    missing_artifact: Option<String>,
}

impl CohortDiagnostic {
    pub(super) fn from_error(error: &CohortError) -> Self {
        Self {
            io_kind: IoKind::of(error.kind()),
            os_error: error.raw_os_error(),
            missing_artifact: error.missing_artifact().map(CohortArtifact::file_name),
        }
    }

    fn json(&self) -> Value {
        let mut value = json!({"ioKind":self.io_kind.token(),"osError":self.os_error});
        if let Some(artifact) = &self.missing_artifact {
            value["missingArtifact"] = json!(artifact);
        }
        value
    }
}
pub(super) enum Cohort {
    Available(String),
    Unavailable(CohortIssue, Option<CohortDiagnostic>),
}
impl Cohort {
    fn json(&self, include_diagnostic: bool) -> Value {
        match self {
            Self::Available(id) => json!({"state":"available","identity":id}),
            Self::Unavailable(reason, diagnostic) => {
                let mut value = json!({"state":"unavailable","reason":reason.token()});
                if include_diagnostic && let Some(diagnostic) = diagnostic {
                    value["diagnostic"] = diagnostic.json();
                }
                value
            }
        }
    }
}
pub(super) enum Absence {
    Runtime,
    /// No Server answers; `moved_to` is the store's active version the idle move ended the
    /// Session to run, when its record says so, and `interrupted` whether the Server ended without
    /// a stop while the Session's programs run on.
    Endpoint {
        moved_to: Option<String>,
        interrupted: bool,
    },
}
pub(super) enum Server {
    /// The Session's answer, and the `restart` member read for it.
    Observed(QueryResult, Option<Value>),
    Absent(Absence),
}
pub(super) struct ServerReport {
    pub(super) scope: String,
    pub(super) runtime: PathBuf,
    pub(super) endpoint: Option<PathBuf>,
    pub(super) server: Server,
}
pub(super) enum Report {
    Client {
        executable: PathBuf,
        cohort: Cohort,
        installation: crate::cli::installation::Installation,
    },
    Server(ServerReport),
}
fn path(value: &Path) -> Value {
    Value::Object(serde_json::Map::from_iter([crate::native_path::detail(
        value,
    )]))
}
fn protocols(terminal: u8) -> Value {
    json!({"admission":orchbee_local_client_protocol::PROTOCOL_VERSION,"terminal":terminal})
}
/// One reported process; its role is the text label, so the text form leaves it out.
fn process(entry: &ProcessEntry, with_role: bool) -> Value {
    let mut value = json!({"version":entry.product_version.as_str(),"processId":entry.pid.get(),
        "state":entry.state.as_str(),"terminals":entry.terminals});
    if with_role {
        value["role"] = json!(entry.role.as_str());
    }
    value
}
/// The `server` member of `status`: whether Restart Session keeps terminals, then each process.
pub(in crate::cli) fn processes_document(result: &QueryResult) -> Value {
    json!({"restartKeepsTerminals":result.restart_keeps_terminals(),
        "processes":result.processes().iter().map(|entry| process(entry, true)).collect::<Vec<_>>()})
}
/// The labelled text lines `status` prints for the Session's processes: one per process named by
/// its role, then whether Restart Session keeps terminals, each as `status server` prints it.
pub(in crate::cli) fn process_lines(
    result: &QueryResult,
    locale: Locale,
) -> Vec<(&'static str, String)> {
    let text = CliText::new(locale);
    let mut lines = result
        .processes()
        .iter()
        .map(|entry| {
            (
                text.cli_runtime_status_label(role_label(entry.role)),
                display("process", &process(entry, false), locale),
            )
        })
        .collect::<Vec<_>>();
    if !lines.is_empty() {
        lines.push((
            text.cli_runtime_status_label("restartKeepsTerminals"),
            display(
                "restartKeepsTerminals",
                &json!(result.restart_keeps_terminals()),
                locale,
            ),
        ));
    }
    lines
}
/// The text label naming a process role.
/// The `moves` member: the terminals that Hosts older than the Worker run, the oldest such Host's
/// version, the refusal that has held their moves up for long, when one has, and from a Server that
/// lists them, how the moves stand, what the last one waited for while they run, and each product
/// terminal still to move with its Host's version.
fn moves_json(moves: &crate::cli::server_query::Moves) -> Value {
    let mut value = json!({"terminals": moves.terminals, "version": moves.version});
    if let Some(stopped) = &moves.stopped {
        value["stopped"] = json!({"step": stopped.step, "reason": stopped.reason});
    }
    if let Some(state) = moves.state {
        value["state"] = json!(state.token());
        if let Some(waiting) = &moves.waiting {
            value["waiting"] = json!(waiting);
        }
        value["left"] = moves
            .left
            .iter()
            .map(|left| json!({"terminalId": left.terminal_id, "version": left.version}))
            .collect();
    }
    value
}

/// The `machineUpdates` member: the version the Session's Server follows, how many managed machines
/// are still queued or installing it, and each listed machine's state.
fn machine_updates_json(updates: &crate::cli::server_query::MachineUpdates) -> Value {
    json!({"version": updates.version, "pending": updates.pending,
        "machines": updates.machines.iter()
            .map(|update| json!({"machine": update.machine, "state": update.state}))
            .collect::<Vec<_>>()})
}

fn role_label(role: ProcessRole) -> &'static str {
    match role {
        ProcessRole::Server => "role-server",
        ProcessRole::Worker => "role-worker",
        ProcessRole::TerminalHost => "role-terminal-host",
        // A Session's query lists only its Server, Worker, and Hosts; machine processes and the
        // Keeper answer their own queries, which this status report does not send.
        ProcessRole::MachineHub
        | ProcessRole::MachineLink
        | ProcessRole::Keeper
        | ProcessRole::Unknown => "role-unknown",
    }
}
impl Report {
    pub(super) fn document(&self) -> Value {
        json!({"schema":self.schema(),"version":1,"source":crate::cli_outcome::local_runtime_source(),"result":self.result()})
    }

    fn schema(&self) -> &'static str {
        match self {
            Self::Client { .. } => "orchbee.status.client",
            Self::Server(_) => "orchbee.status.server",
        }
    }

    /// The facts themselves, without the document envelope: `doctor` reports them as its
    /// installation and Session details.
    pub(super) fn result(&self) -> Value {
        match self {
            Self::Client {
                executable,
                cohort,
                installation,
            } => json!({
                "version":env!("CARGO_PKG_VERSION"),"platform":std::env::consts::OS,"architecture":std::env::consts::ARCH,
                "buildProfile":if cfg!(debug_assertions) {"debug"} else {"release"},
                "delivery":installation.delivery(),"updateChannel":installation.channel(),"installation":installation.json(),"executable":path(executable),
                "protocols":protocols(orchbee_client_server_protocol::PROTOCOL_VERSION),"cohort":cohort.json(true),
            }),
            Self::Server(report) => {
                let server = match &report.server {
                    Server::Absent(Absence::Runtime) => {
                        json!({"state":"not-running","reason":"runtime-absent"})
                    }
                    Server::Absent(Absence::Endpoint {
                        moved_to,
                        interrupted,
                    }) => {
                        let mut server = json!({"state":"not-running","reason":"endpoint-absent"});
                        if let Some(version) = moved_to {
                            server["movedTo"] = json!(version);
                        }
                        if *interrupted {
                            server["interrupted"] = json!(true);
                        }
                        server
                    }
                    Server::Observed(result, restart) => {
                        let mut server = json!({"state":"running",
                            "restartKeepsTerminals":result.restart_keeps_terminals(),
                            "processes":result.processes().iter().map(|entry| process(entry, true)).collect::<Vec<_>>()});
                        if let Some(restart) = restart {
                            server["restart"] = restart.clone();
                        }
                        if let Some(moves) = crate::cli::server_query::moves(result) {
                            server["moves"] = moves_json(&moves);
                        }
                        if let Some(updates) = crate::cli::server_query::machine_updates(result) {
                            server["machineUpdates"] = machine_updates_json(&updates);
                        }
                        server
                    }
                };
                json!({"scope":report.scope,"runtimeDirectory":path(&report.runtime),
                "endpoint":report.endpoint.as_deref().map(path),"server":server,
                "clientVersion":crate::local_client::CLIENT_VERSION})
            }
        }
    }
}

pub(super) fn emit(report: Report, format: OutputFormat, locale: Locale) -> Output {
    let document = report.document();
    let bytes = match format {
        OutputFormat::Json => output::encode_document(&document),
        OutputFormat::Text => output::render_text(|out| {
            let value = &document["result"];
            let client_cohort_text = match &report {
                Report::Client { cohort, .. } => Some(cohort.json(false)),
                Report::Server(_) => None,
            };
            // Each process is one line labelled by its role.
            let processes = match &report {
                Report::Server(ServerReport {
                    server: Server::Observed(result, _),
                    ..
                }) => result
                    .processes()
                    .iter()
                    .map(|entry| (role_label(entry.role), process(entry, false)))
                    .collect(),
                _ => Vec::new(),
            };
            // The failed move that stopped moving terminals off older Hosts, with those left there.
            let stopped = value["server"]["moves"]["stopped"].is_object().then(|| {
                let moves = &value["server"]["moves"];
                json!({"step": moves["stopped"]["step"], "reason": moves["stopped"]["reason"],
                    "left": moves["terminals"]})
            });
            // What moves that still run wait for.
            let waiting = &value["server"]["moves"]["waiting"];
            // Moves that finished while terminals still run on older Hosts.
            let settled = (value["server"]["moves"]["state"] == "settled").then(|| {
                let moves = &value["server"]["moves"];
                json!({"left": moves["terminals"], "version": moves["version"]})
            });
            // How far the managed machines are in installing the followed version, as one line.
            let machine_updates = value["server"]["machineUpdates"].is_object().then(|| {
                let updates = &value["server"]["machineUpdates"];
                json!(CliText::new(locale).cli_runtime_status_machine_updates(
                    updates["pending"].as_u64().unwrap_or(0),
                    updates["machines"].as_array().map_or(0, Vec::len),
                    updates["version"].as_str().unwrap_or_default(),
                ))
            });
            // Each Host the active version must replace and whose terminals it does not move.
            let staying = value["server"]["restart"]["hosts"]
                .as_array()
                .into_iter()
                .flatten()
                .filter(|host| host["tier"] == "required" && host["moves"] == false)
                .map(|host| json!({"processId": host["processId"], "terminals": host["terminals"]}))
                .collect::<Vec<_>>();
            let entries = match &report {
                Report::Client { .. } => vec![
                    ("client", &value["version"]),
                    ("platform", &value["platform"]),
                    ("architecture", &value["architecture"]),
                    ("profile", &value["buildProfile"]),
                    ("delivery", &value["delivery"]),
                    ("channel", &value["updateChannel"]),
                    ("installation", &value["installation"]),
                    ("executable", &value["executable"]),
                    ("protocols", &value["protocols"]),
                    (
                        "local-cohort",
                        client_cohort_text
                            .as_ref()
                            .expect("client text cohort projection"),
                    ),
                ],
                Report::Server(_) => {
                    let mut entries = vec![
                        ("server", &value["server"]["state"]),
                        ("scope", &value["scope"]),
                        ("endpoint", &value["endpoint"]),
                    ];
                    if value["server"]["movedTo"].is_string() {
                        entries.push(("movedTo", &value["server"]["movedTo"]));
                    }
                    entries.extend(processes.iter().map(|(label, value)| (*label, value)));
                    if !processes.is_empty() {
                        entries.push((
                            "restartKeepsTerminals",
                            &value["server"]["restartKeepsTerminals"],
                        ));
                    }
                    if let Some(stopped) = &stopped {
                        entries.push(("movesStopped", stopped));
                    }
                    if waiting.is_string() {
                        entries.push(("movesWaiting", waiting));
                    }
                    if let Some(settled) = &settled {
                        entries.push(("movesSettled", settled));
                    }
                    if let Some(updates) = &machine_updates {
                        entries.push(("machineUpdates", updates));
                    }
                    if value["server"]["restart"].is_object() {
                        entries.push(("restart", &value["server"]["restart"]["tier"]));
                    }
                    entries.extend(staying.iter().map(|host| ("restartStaying", host)));
                    entries.push(("client", &value["clientVersion"]));
                    entries
                }
            };
            for (label, value) in entries {
                let text = display(label, value, locale);
                out.write(format_args!(
                    "{}: {}\n",
                    CliText::new(locale).cli_runtime_status_label(label),
                    text
                ))?;
            }
            Ok(())
        }),
    };
    match bytes {
        Ok(stdout) => Output {
            status: 0,
            stdout,
            stderr: String::new(),
            finalization: None,
        },
        Err(_) => failed(
            Failure::new(FailureKind::OutputTooLarge).details(serde_json::Map::from_iter([(
                "limitBytes".into(),
                json!(output::LIMIT),
            )])),
            format,
            locale,
        ),
    }
}

fn display(label: &str, value: &Value, locale: Locale) -> String {
    match value {
        Value::Null => CliText::new(locale).cli_runtime_status_unknown().to_owned(),
        Value::Bool(value) => CliText::new(locale)
            .cli_runtime_status_value(if *value { "true" } else { "false" })
            .to_owned(),
        Value::String(value) => escape(
            if matches!(
                label,
                "server" | "state" | "reason" | "mode" | "profile" | "delivery" | "restart"
            ) {
                CliText::new(locale).cli_runtime_status_value(value)
            } else {
                value
            },
        ),
        Value::Object(fields) => {
            if let Some(path) = fields.get("path") {
                return display("path", path, locale);
            }
            fields
                .iter()
                .map(|(name, value)| {
                    format!(
                        "{}: {}",
                        CliText::new(locale).cli_runtime_status_label(name),
                        display(name, value, locale)
                    )
                })
                .collect::<Vec<_>>()
                .join("; ")
        }
        _ => escape(&value.to_string()),
    }
}

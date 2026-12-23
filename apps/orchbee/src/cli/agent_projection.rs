//! CLI adapters over one complete Agent projection: reads, selector resolution, and the list and
//! inspection documents. Command workflows compose these adapters; the adapters never call back.
use super::{
    Failure, FailureKind, agent_name,
    results::{self, Projection},
    session_machines,
};
use crate::{
    agent_projection::{
        self as model,
        cursor::Cursor,
        read::{Checkpoint, Error},
    },
    invocation::{AgentSelector, QueryCommand, Target},
    local_client::{Cancellation, LocalClient},
    localization::Locale,
};
use orchbee_agent_observation_protocol::{AgentNameTarget, AgentSessionId};
use orchbee_machine_protocol::hub::MachineStateName;
use orchbee_workbench_protocol::{Snapshot, WorkbenchClientId, WorkbenchPlacement};
use serde_json::{Value, json};
use std::{
    cell::OnceCell,
    time::{Duration, Instant},
};
mod present;
pub(super) const FAILURE_SCHEMA: &str = "orchbee.cli.failure.agent-projection";
/// How long a read looks again for the Agents of a machine whose terminals nothing serves although
/// the Session reaches it, as for a moment after it came back or during an update.
const RETURNS: Duration = Duration::from_secs(2);
const RETURNS_PAUSE: Duration = Duration::from_millis(250);

#[derive(Debug)]
pub(crate) struct Item {
    pub(super) ordinal: usize,
    pub(super) row: model::Row,
    pub(super) handle: Option<String>,
    pub(super) name: Option<String>,
    /// The Agent runs in the terminal this command runs in.
    pub(super) caller: bool,
    /// The machine its terminal runs on; none for an Agent that stands in no terminal.
    pub(super) machine: Option<ItemMachine>,
    /// The name of the Workspace its terminal is in.
    pub(super) workspace: Option<String>,
    pub(super) cwd: Option<String>,
    pub(super) client: Option<Value>,
}
/// The machine a listed Agent's terminal runs on.
#[derive(Debug)]
pub(super) struct ItemMachine {
    /// `local`, or its ID.
    pub(super) token: String,
    /// The name the Session saved for it.
    pub(super) label: Option<String>,
    /// How the Session reaches it, where it is not the Session's own computer.
    pub(super) state: Option<MachineStateName>,
}
#[derive(Debug)]
pub(crate) struct List {
    pub(super) items: Vec<Item>,
    pub(super) revision: orchbee_agent_observation_protocol::AgentSafeInteger,
    pub(super) next: Option<Cursor>,
    pub(super) client: Option<WorkbenchClientId>,
    /// The machine this command runs on.
    pub(super) here: WorkbenchPlacement,
}
impl List {
    pub(super) fn document(&self) -> Value {
        let items = self
            .items
            .iter()
            .map(|i| {
                let mut row = i.row.document(i.ordinal, i.cwd.as_deref());
                row["client"] = i.client.clone().unwrap_or(Value::Null);
                row["name"] = json!(i.name);
                row["handle"] = json!(i.handle);
                row["caller"] = json!(i.caller);
                let machine = i.machine.as_ref();
                row["machine"] = json!(machine.map(|machine| &machine.token));
                row["machineLabel"] = json!(machine.and_then(|machine| machine.label.as_ref()));
                row["machineState"] =
                    json!(machine.and_then(|machine| Some(machine.state?.as_str())));
                row["workspaceLabel"] = json!(i.workspace);
                row
            })
            .collect::<Vec<_>>();
        let mut result = json!({"kind":"listed","revision":self.revision,"nextCursor":self.next.as_ref().map(Cursor::as_str),"items":items});
        result["clientId"] = json!(self.client);
        result
    }
}
#[derive(Debug)]
pub(crate) struct Inspection {
    pub(super) row: model::Row,
    pub(super) detail: Box<Projection>,
    pub(super) explained: Explained,
}
/// What the Explain read added for a machine document; text skips the read, and a read that gave
/// no explanation adds nothing.
#[derive(Debug, Default)]
pub(crate) enum Explained {
    #[default]
    None,
    Session(Box<orchbee_agent_observation_protocol::AgentSessionExplanation>),
    Terminal(Box<orchbee_workbench_protocol::TerminalAgentExplanation>),
}
impl results::OwnedDocument for List {
    fn result(&self) -> Value {
        self.document()
    }

    fn render(
        &self,
        out: &mut super::output::Bounded,
        _command: &QueryCommand,
        locale: Locale,
    ) -> Result<(), super::output::TooLarge> {
        present::render_list(out, self, locale)
    }
}
impl results::OwnedDocument for Inspection {
    fn result(&self) -> Value {
        self.document()
    }

    fn render(
        &self,
        out: &mut super::output::Bounded,
        command: &QueryCommand,
        locale: Locale,
    ) -> Result<(), super::output::TooLarge> {
        present::render_inspection(out, self, command, locale)
    }
}
impl Inspection {
    pub(super) fn document(&self) -> Value {
        let detail = self.detail.result();
        let mut row = self.row.document(1, detail["terminal"]["cwd"].as_str());
        row.as_object_mut()
            .expect("typed Agent row")
            .remove("ordinal");
        let mut document = json!({"kind":"projected","agent":row,"inspection":detail});
        let (explanation, detection) = match &self.explained {
            Explained::None => (Value::Null, Value::Null),
            Explained::Session(explanation) => (json!(explanation), Value::Null),
            Explained::Terminal(terminal) => (Value::Null, results::agent_detection(terminal)),
        };
        document["explanation"] = explanation;
        document["detection"] = detection;
        document
    }
}
pub(super) fn failure(kind: FailureKind, reason: &str) -> Failure {
    Failure::new(kind)
        .failure_schema(FAILURE_SCHEMA)
        .details(super::stage_reason_details("agent-projection", reason))
}
pub(super) fn classify(error: Error) -> Failure {
    let (kind, reason) = match error {
        Error::Unavailable => (FailureKind::ServiceUnavailable, "unavailable"),
        Error::Denied => (FailureKind::Denied, "denied"),
        Error::Changed => (FailureKind::Rejected, "changed"),
        Error::Invalid => (FailureKind::ProtocolInvalid, "invalid"),
        Error::TooLarge => (FailureKind::OutputTooLarge, "too-large"),
        Error::Timeout => (FailureKind::Timeout, "timeout"),
        Error::Cancelled => (FailureKind::Cancelled, "cancelled"),
    };
    let failure = failure(kind, reason);
    // A read outrun by its sources changed nothing; a fresh snapshot may read it again.
    if error == Error::Changed {
        failure.mark_stale_view()
    } else {
        failure
    }
}
/// Whether `failure` broke off a look at a Session that had answered, which so showed nothing: the
/// connection ended under it, or a part of the Session or a machine did not answer. The next look
/// may show it.
pub(super) fn broke_off(failure: &Failure) -> bool {
    failure.kind == FailureKind::TransportLoss
        || (failure.kind == FailureKind::ServiceUnavailable
            && failure.failure_schema == Some(FAILURE_SCHEMA))
}
pub(super) fn read(
    client: &mut LocalClient,
    snapshot: &Snapshot,
    ended: bool,
    deadline: Instant,
    wake: Option<orchbee_local_ipc::LocalIo<'_>>,
) -> Result<Checkpoint, Failure> {
    let start = Instant::now();
    let returns = start + RETURNS.min(deadline.saturating_duration_since(start) / 2);
    loop {
        // Asked after the read whose rows it explains.
        let machines = OnceCell::new();
        let away = |row: &model::Row| {
            let machine = (row.placement.as_ref())
                .and_then(|placement| session_machines::of(snapshot, &placement.presentation));
            machine.is_some_and(|machine| {
                let machines =
                    machines.get_or_init(|| session_machines::elsewhere().unwrap_or_default());
                machines.holding(&machine).is_some()
            })
        };
        let cancel = Cancellation::new(wake);
        let read =
            model::read::read(client, snapshot, ended, away, deadline, cancel).map_err(classify)?;
        if read.unserved.is_empty() || Instant::now() >= returns {
            return Ok(read);
        }
        if crate::agent_runtime::wait_backoff(wake, RETURNS_PAUSE) {
            return Err(classify(Error::Cancelled));
        }
    }
}
pub(super) fn confirm(
    client: &mut LocalClient,
    snapshot: &Snapshot,
    read: &Checkpoint,
    ended: bool,
    deadline: Instant,
    wake: Option<orchbee_local_ipc::LocalIo<'_>>,
) -> Result<(), Failure> {
    model::read::confirm(
        client,
        snapshot,
        read,
        ended,
        deadline,
        Cancellation::new(wake),
    )
    .map_err(classify)
}
pub(super) fn source(snapshot: &Snapshot, read: &Checkpoint) -> Value {
    json!({"kind":"agent-projection","sessionId":snapshot.session_id,"workbenchRevision":snapshot.revision,
        "reportRevision":read.report_revision,"canonicalRevision":read.canonical_revision})
}

pub(super) fn select<'a>(
    rows: &'a [model::Row],
    selector: &AgentSelector,
) -> Vec<(usize, &'a model::Row)> {
    match selector {
        AgentSelector::Ordinal(n) => rows.get(n - 1).map(|r| vec![(*n, r)]).unwrap_or_default(),
        AgentSelector::Kind(kind) => {
            let kind = model::provider(kind).unwrap_or(kind);
            rows.iter()
                .enumerate()
                .filter(|(_, r)| r.provider() == kind)
                .map(|(i, r)| (i + 1, r))
                .collect()
        }
    }
}
/// The most Agents one failure names.
const MAXIMUM_CANDIDATES: usize = 16;

/// The one Agent of `matches`, or a failure that names each match; where there is none, it names
/// the Agents that run, so the next command can name one of them. Where the one Agent is on a
/// machine that does not answer, or one of the terminals `sought` is, which leaves open what runs
/// in it, the failure names that machine.
fn choose(
    snapshot: &Snapshot,
    rows: &[model::Row],
    matches: &[(usize, &model::Row)],
    token: &str,
    sought: &[&str],
) -> Result<AgentNameTarget, Failure> {
    let silent = |machine, terminal: &str| {
        failure(FailureKind::ServiceUnavailable, "unavailable").machine_silent(machine, terminal)
    };
    match matches {
        [(_, row)] => {
            let unreached = || {
                let terminal = row.placement.as_ref()?.presentation.as_str();
                let machine = session_machines::holding(snapshot, terminal)?;
                Some(silent(machine, terminal))
            };
            // A machine that is back since the read tells more in the next one.
            return (row.target())
                .ok_or_else(|| unreached().unwrap_or_else(|| classify(Error::Changed)));
        }
        [] => {
            let unreached = sought.iter().find_map(|terminal| {
                let machine = session_machines::away(&agent_name::machine(snapshot, terminal)?)?;
                Some(silent(machine, terminal))
            });
            if let Some(failure) = unreached {
                return Err(failure);
            }
        }
        _ => {}
    }
    let (kind, reason) = if matches.is_empty() {
        (FailureKind::NotFound, "target-not-found")
    } else {
        (FailureKind::Ambiguous, "target-ambiguous")
    };
    let named = |matches: &mut dyn Iterator<Item = (usize, &model::Row)>| {
        matches
            .take(MAXIMUM_CANDIDATES)
            .map(|(number, row)| candidate(snapshot, number, row))
            .collect::<Vec<_>>()
    };
    let mut details = super::stage_reason_details("agent-projection", reason);
    details.insert("selector".into(), json!(token));
    details.insert(
        "candidates".into(),
        json!(named(&mut matches.iter().copied())),
    );
    if matches.is_empty() {
        let mut running = rows.iter().enumerate().map(|(index, row)| (index + 1, row));
        details.insert("running".into(), json!(named(&mut running)));
    }
    Err(Failure::new(kind)
        .failure_schema(FAILURE_SCHEMA)
        .details(details))
}

/// One Agent as a failure names it: what a later command can target it by, and what tells it from
/// the others.
fn candidate(snapshot: &Snapshot, number: usize, row: &model::Row) -> Value {
    json!({
        "selector": format!("@agent:{number}"),
        "name": name(snapshot, row),
        "handle": handle(snapshot, row),
        "provider": row.provider(),
        "status": row.status(),
        "sessionId": row.canonical().map(|c| &c.session_id),
        "panelId": row.placement.as_ref().map(|p| &p.panel),
        "binding": row.terminal().map(|t| &t.binding),
    })
}
pub(super) fn resolve(
    client: &mut LocalClient,
    snapshot: &Snapshot,
    selector: &AgentSelector,
    deadline: Instant,
    wake: Option<orchbee_local_ipc::LocalIo<'_>>,
) -> Result<AgentNameTarget, Failure> {
    let checkpoint = read(client, snapshot, false, deadline, wake)?;
    choose(
        snapshot,
        &checkpoint.rows,
        &select(&checkpoint.rows, selector),
        &selector.token(),
        &[],
    )
}

/// The Agent whose terminal is named `name`, or none where no terminal has that name. A named
/// terminal without an Agent is a failure: the name never falls through to another Agent.
pub(super) fn named(
    client: &mut LocalClient,
    snapshot: &Snapshot,
    name: &str,
    deadline: Instant,
    wake: Option<orchbee_local_ipc::LocalIo<'_>>,
) -> Result<Option<AgentNameTarget>, Failure> {
    let titled = agent_name::titled(snapshot, name);
    if titled.is_empty() {
        return Ok(None);
    }
    let rows = read(client, snapshot, false, deadline, wake)?.rows;
    let matches = matching(&rows, |row| titled.iter().any(|id| row.in_presentation(id)));
    choose(snapshot, &rows, &matches, name, &titled)
        .map(Some)
        .map_err(|mut failure| {
            if failure.kind == FailureKind::NotFound {
                let terminals = titled
                    .iter()
                    .filter_map(|id| results::presentation_handle(snapshot, id))
                    .take(MAXIMUM_CANDIDATES)
                    .collect::<Vec<_>>();
                failure
                    .details
                    .get_or_insert_default()
                    .insert("terminals".into(), json!(terminals));
            }
            failure
        })
}

/// The Agent a word names that is no terminal's name: the only one of the program `word`, or a
/// failure that names the Agents that run.
pub(super) fn only_of_program(
    client: &mut LocalClient,
    snapshot: &Snapshot,
    word: &str,
    deadline: Instant,
    wake: Option<orchbee_local_ipc::LocalIo<'_>>,
) -> Result<AgentNameTarget, Failure> {
    let rows = read(client, snapshot, false, deadline, wake)?.rows;
    let matches = select(&rows, &AgentSelector::Kind(word.to_owned()));
    choose(snapshot, &rows, &matches, word, &[])
}

/// Whether the Session knows `session`, live or ended.
pub(super) fn knows_session(
    client: &mut LocalClient,
    snapshot: &Snapshot,
    session: &AgentSessionId,
    deadline: Instant,
    wake: Option<orchbee_local_ipc::LocalIo<'_>>,
) -> Result<bool, Failure> {
    let target = AgentNameTarget::Session {
        session_id: session.clone(),
    };
    read(client, snapshot, true, deadline, wake)
        .map(|checkpoint| checkpoint.rows.iter().any(|row| identifies(row, &target)))
}

/// The rows `of` admits, with their numbers in the whole list.
fn matching(rows: &[model::Row], of: impl Fn(&model::Row) -> bool) -> Vec<(usize, &model::Row)> {
    rows.iter()
        .enumerate()
        .filter(|(_, row)| of(row))
        .map(|(index, row)| (index + 1, row))
        .collect()
}
pub(super) fn panel(
    client: &mut LocalClient,
    snapshot: &Snapshot,
    target: &Target,
    deadline: Instant,
    wake: Option<orchbee_local_ipc::LocalIo<'_>>,
) -> Result<AgentNameTarget, Failure> {
    // A Panel names the Agent of the one terminal it stands for.
    let found = results::panel_terminal(snapshot, target)?;
    let main = found.terminal.primary_presentation.presentation_id.as_str();
    let rows = read(client, snapshot, false, deadline, wake)?.rows;
    let matches = matching(&rows, |row| row.in_presentation(main));
    choose(
        snapshot,
        &rows,
        &matches,
        found.located.panel.panel_id.as_str(),
        &[main],
    )
}
pub(super) fn terminal(
    client: &mut LocalClient,
    snapshot: &Snapshot,
    terminal: &results::TerminalRow,
    deadline: Instant,
    wake: Option<orchbee_local_ipc::LocalIo<'_>>,
) -> Result<AgentNameTarget, Failure> {
    let rows = read(client, snapshot, false, deadline, wake)?.rows;
    let presentation = terminal.presentation_id.as_str();
    let matches = matching(&rows, |row| row.in_presentation(presentation));
    choose(
        snapshot,
        &rows,
        &matches,
        &terminal.terminal_id,
        &[presentation],
    )
}
/// Whether `row` is the Agent `target` names.
pub(super) fn identifies(row: &model::Row, target: &AgentNameTarget) -> bool {
    match target {
        AgentNameTarget::Session { session_id } => {
            row.canonical().is_some_and(|c| &c.session_id == session_id)
        }
        AgentNameTarget::Terminal { binding } => {
            row.terminal().is_some_and(|t| &t.binding == binding)
        }
    }
}
pub(super) fn inspection_row(
    checkpoint: &Checkpoint,
    target: &AgentNameTarget,
) -> Result<model::Row, Failure> {
    checkpoint
        .rows
        .iter()
        .find(|row| identifies(row, target))
        .cloned()
        .ok_or_else(|| failure(FailureKind::NotFound, "target-not-found"))
}
/// The handle that selects this row's Agent alone, as `agent prompt` and `agent wait` name it. A
/// sub-Agent shares its Panel with the main Agent and a Panel selects only its main terminal, so a
/// child terminal's Agent is named by its own terminal.
pub(super) fn handle(snapshot: &Snapshot, row: &model::Row) -> Option<String> {
    row.placement
        .as_ref()
        .and_then(|placement| results::presentation_handle(snapshot, &placement.presentation))
}
/// The name of this row's Agent, which is its terminal's.
pub(super) fn name(snapshot: &Snapshot, row: &model::Row) -> Option<String> {
    row.placement
        .as_ref()
        .and_then(|placement| agent_name::of(snapshot, &placement.presentation))
        .map(str::to_owned)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::agent_projection::tests::{rows, rows_with_last_heard, state, summary};

    #[test]
    fn selectors_preserve_global_ordinals_aliases_and_ambiguity() {
        let rows = rows(
            vec![summary("session-a", 12, "codex")],
            vec![
                state(12, Some("codex")),
                state(22, Some("grok-build")),
                state(23, Some("codex")),
            ],
        );
        let snapshot = orchbee_workbench_client::test_support::machine_agents::fixture();
        let selected = select(&rows, &AgentSelector::Ordinal(2));
        assert_eq!(selected[0].0, 2);
        assert_eq!(
            choose(&snapshot, &rows, &selected, "@agent:2", &[]).unwrap(),
            AgentNameTarget::Terminal {
                binding: orchbee_workbench_client::test_support::machine_agents::physical(22)
            }
        );
        assert_eq!(
            select(&rows, &AgentSelector::Kind("grok-build".into()))[0].0,
            2
        );
        let failure = choose(
            &snapshot,
            &rows,
            &select(&rows, &AgentSelector::Kind("codex".into())),
            "@agent:codex",
            &[],
        )
        .unwrap_err();
        assert_eq!(failure.kind, FailureKind::Ambiguous);
        let details = json!(failure.details);
        assert_eq!(details["candidates"][0]["selector"], "@agent:1");
        assert_eq!(details["candidates"][0]["sessionId"], "session-a");
        assert_eq!(details["candidates"][1]["selector"], "@agent:3");
        assert!(details["candidates"][1]["sessionId"].is_null());
        assert_eq!(
            choose(
                &snapshot,
                &rows,
                &select(&rows, &AgentSelector::Ordinal(4)),
                "@agent:4",
                &[]
            )
            .unwrap_err()
            .kind,
            FailureKind::NotFound
        );
    }
    #[test]
    fn no_other_agent_answers_for_one_whose_machine_is_away() {
        let rows = rows_with_last_heard(vec![state(22, Some("codex"))], 12, "codex");
        let snapshot = orchbee_workbench_client::test_support::machine_agents::fixture();
        let chosen = |selector: AgentSelector| {
            let matches = select(&rows, &selector);
            choose(&snapshot, &rows, &matches, &selector.token(), &[])
        };
        assert_eq!(
            chosen(AgentSelector::Kind("codex".into()))
                .unwrap_err()
                .kind,
            FailureKind::Ambiguous
        );
        assert_eq!(
            chosen(AgentSelector::Ordinal(2)).unwrap(),
            AgentNameTarget::Terminal {
                binding: orchbee_workbench_client::test_support::machine_agents::physical(22)
            }
        );
        assert_ne!(
            chosen(AgentSelector::Ordinal(1)).unwrap_err().kind,
            FailureKind::NotFound
        );
    }
    #[test]
    fn inspection_never_substitutes_a_replaced_terminal_incarnation() {
        let checkpoint = Checkpoint {
            canonical_revision: orchbee_agent_observation_protocol::AgentSafeInteger::new(2),
            report_revision: orchbee_workbench_protocol::WorkbenchRevision::new(7),
            rows: rows(Vec::new(), vec![state(12, Some("codex"))]),
            unserved: Vec::new(),
        };
        let mut binding = orchbee_workbench_client::test_support::machine_agents::physical(12);
        binding.host_epoch =
            orchbee_agent_observation_protocol::AgentHostEpoch::parse(&format!("{:032x}", 9))
                .unwrap();
        assert_eq!(
            inspection_row(&checkpoint, &AgentNameTarget::Terminal { binding })
                .unwrap_err()
                .kind,
            FailureKind::NotFound
        );
    }
}

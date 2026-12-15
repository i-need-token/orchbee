//! Each Workspace, Tab and Panel row's Agent status, read from the same Agents as `agent list` in
//! every terminal of the row, beside the live Agent sessions joined to its primary Presentations.
use super::{
    Failure, agent_projection,
    agent_view::workflow as attention,
    client_control::view_fence::ViewFence,
    console_interrupt::SignalWatch,
    output::{Bounded, TooLarge},
    query,
    results::{self, PanelRow, Projection},
    stale_retry,
};
use crate::cli_outcome::AgentClientViewDoc;
use crate::cli_text::CliText;
use crate::{
    agent_projection as model, invocation::QueryCommand, local_client::LocalClient,
    localization::Locale,
};
use orchbee_agent_observation_protocol::{
    AgentLifecycle, AgentListCursor, AgentListOutcome, AgentSafeInteger, AgentSessionId,
    AgentSessionSummary, ObapRequestId,
};
use orchbee_workbench_protocol::{ClientViewRecord, Snapshot};
use serde_json::{Value, json};
use std::{
    collections::{BTreeMap, BTreeSet},
    time::Instant,
};

const MAXIMUM_SESSIONS: usize = 512;
const PAGE_SIZE: usize = 100;
const MAXIMUM_PAGES: usize = MAXIMUM_SESSIONS.div_ceil(PAGE_SIZE);

use super::query::workbench_failure as failure;

#[derive(Debug)]
struct Session {
    summary: AgentSessionSummary,
    client: Option<AgentClientViewDoc>,
}

#[derive(Debug)]
pub(super) struct Document {
    /// The selected Client does not read Agent attention, so no Session has a Client view.
    client_unsupported: bool,
    revision: AgentSafeInteger,
    requests: Vec<ObapRequestId>,
    sessions: Vec<Session>,
    rows: BTreeMap<String, BTreeSet<String>>,
    /// The status `agent list` reports for each Agent in a row's terminals, child terminals
    /// included, keyed as `rows` is.
    statuses: BTreeMap<String, Vec<&'static str>>,
}

#[derive(Default)]
struct Pages {
    revision: Option<AgentSafeInteger>,
    items: Vec<AgentSessionSummary>,
    requests: Vec<ObapRequestId>,
    cursors: BTreeSet<String>,
    ids: BTreeSet<AgentSessionId>,
}
impl Pages {
    fn push(
        &mut self,
        request: ObapRequestId,
        outcome: AgentListOutcome,
    ) -> Result<Option<AgentListCursor>, Failure> {
        let AgentListOutcome::Listed {
            revision,
            items,
            next_cursor,
        } = outcome
        else {
            return Err(failure("agent-page-invalid"));
        };
        if self.revision.is_some_and(|prior| prior != revision) {
            return Err(failure("agent-revision-changed"));
        }
        if items.len() > PAGE_SIZE
            || (items.is_empty() && next_cursor.is_some())
            || items.iter().any(|item| {
                !self.ids.insert(item.session_id.clone()) || item.lifecycle != AgentLifecycle::Live
            })
            || next_cursor
                .as_ref()
                .is_some_and(|cursor| !self.cursors.insert(cursor.as_str().to_owned()))
        {
            return Err(failure("agent-page-invalid"));
        }
        if self.items.len() + items.len() > MAXIMUM_SESSIONS || self.requests.len() >= MAXIMUM_PAGES
        {
            return Err(failure("agent-capacity"));
        }
        self.revision = Some(revision);
        self.items.extend(items);
        self.requests.push(request);
        Ok(next_cursor)
    }
}

fn list(
    client: &mut LocalClient,
    deadline: Instant,
    signals: &mut impl SignalWatch,
) -> Result<Pages, Failure> {
    let mut pages = Pages::default();
    let mut cursor = None;
    for _ in 0..MAXIMUM_PAGES {
        signals.check_before(deadline)?;
        let (request, outcome) = query::read_agent_list(
            client,
            false,
            PAGE_SIZE as u64,
            cursor,
            deadline,
            signals.poll_fd(),
        )?;
        signals.check_before(deadline)?;
        cursor = pages.push(request, outcome)?;
        if cursor.is_none() {
            return Ok(pages);
        }
    }
    Err(failure("agent-capacity"))
}

/// Each projected row's Panels, keyed by the row's ID.
fn membership(
    projection: &Projection,
    snapshot: &Snapshot,
) -> Result<BTreeMap<String, Vec<PanelRow>>, Failure> {
    let (family, ids): (_, Vec<String>) = match projection {
        Projection::WorkspaceList(rows) => (
            "workspace",
            rows.iter().map(|row| row.workspace_id.clone()).collect(),
        ),
        Projection::WorkspaceGet(doc) => ("workspace", vec![doc.row.workspace_id.clone()]),
        Projection::TabList(rows) => ("tab", rows.iter().map(|row| row.tab_id.clone()).collect()),
        Projection::TabGet(doc) => ("tab", vec![doc.row.tab_id.clone()]),
        Projection::PanelList(rows) => (
            "panel",
            rows.iter().map(|row| row.panel_id.clone()).collect(),
        ),
        Projection::PanelGet(doc) => ("panel", vec![doc.row.panel_id.clone()]),
        _ => return Err(failure("agent-page-invalid")),
    };
    let mut rows: BTreeMap<_, Vec<_>> = ids.into_iter().map(|id| (id, Vec::new())).collect();
    let Projection::PanelList(panels) = results::project(
        &QueryCommand::PanelList {
            tab: None,
            workspace: None,
        },
        snapshot,
    )?
    else {
        return Err(failure("agent-page-invalid"));
    };
    for panel in panels {
        let key = match family {
            "workspace" => &panel.workspace_id,
            "tab" => &panel.tab_id,
            _ => &panel.panel_id,
        };
        if let Some(row) = rows.get_mut(key) {
            row.push(panel);
        }
    }
    Ok(rows)
}

/// The main terminals' Presentations of `panels` that hold a terminal, which live Agent sessions
/// join; a Panel stacks one per terminal content.
fn primaries(panels: &[PanelRow]) -> BTreeSet<String> {
    panels
        .iter()
        .flat_map(PanelRow::main_presentations)
        .filter(|main| main.terminal_id.is_some())
        .map(|main| main.presentation_id.clone())
        .collect()
}

/// The status `agent list` reports for each of `agents` that `placed` finds, each Agent once.
fn statuses(agents: &[model::Row], placed: impl Fn(&model::Row) -> bool) -> Vec<&'static str> {
    agents
        .iter()
        .filter(|agent| placed(agent))
        .map(model::Row::status)
        .collect()
}

/// Each row's Agent statuses: the Agents in any terminal of its Panels, child terminals included.
fn row_statuses(
    agents: &[model::Row],
    members: &BTreeMap<String, Vec<PanelRow>>,
) -> BTreeMap<String, Vec<&'static str>> {
    members
        .iter()
        .map(|(id, panels)| {
            let placed =
                |agent: &model::Row| panels.iter().any(|panel| agent.in_panel(&panel.panel_id));
            (id.clone(), statuses(agents, placed))
        })
        .collect()
}

/// The Agents `agent list` reads. A read that an Agent's report or session outran is read again;
/// a Workbench that moved fails the query as its final fence would.
fn agents(
    client: &mut LocalClient,
    snapshot: &Snapshot,
    deadline: Instant,
    signals: &mut impl SignalWatch,
) -> Result<Vec<model::Row>, Failure> {
    let mut retries = 0;
    loop {
        signals.check_before(deadline)?;
        let read = agent_projection::read(client, snapshot, false, deadline, signals.poll_fd());
        signals.check_before(deadline)?;
        match read {
            Ok(checkpoint) => return Ok(checkpoint.rows),
            Err(error) if stale_retry::stale(&error) => {
                let current = query::refresh_snapshot(
                    client,
                    &snapshot.session_id,
                    snapshot.revision,
                    deadline,
                    signals,
                )?;
                if current.revision != snapshot.revision {
                    return Err(failure("workbench-changed"));
                }
                if retries == stale_retry::RETRIES {
                    return Err(failure("agent-revision-changed"));
                }
                retries += 1;
            }
            Err(error) => return Err(error),
        }
    }
}

fn matches(item: &AgentSessionSummary, presentations: &BTreeSet<String>) -> bool {
    item.lifecycle == AgentLifecycle::Live
        && item.presentation_attachments.iter().any(|attachment| {
            attachment.navigable && presentations.contains(attachment.presentation_id.as_str())
        })
}

/// Joins Agent summaries and the Agents in each row's terminals to the projection. A selected
/// Client comes with the fence that decides which of its later views still answer for its
/// attention reads.
pub(super) fn read<S: SignalWatch>(
    client: &mut LocalClient,
    snapshot: &Snapshot,
    projection: &Projection,
    selected: Option<(&ClientViewRecord, ViewFence)>,
    current: Option<&super::current_presentation::Resolved>,
    deadline: Instant,
    signals: &mut S,
) -> Result<Document, Failure> {
    let members = match current {
        Some(_) => BTreeMap::new(),
        None => membership(projection, snapshot)?,
    };
    let rows = if let Some(member) = current {
        BTreeMap::from([(
            member.panel_id.to_string(),
            member
                .binding
                .as_ref()
                .map(|_| member.presentation_id.to_string())
                .into_iter()
                .collect(),
        )])
    } else {
        members
            .iter()
            .map(|(id, panels)| (id.clone(), primaries(panels)))
            .collect()
    };
    let presentations = rows.values().flatten().cloned().collect::<BTreeSet<_>>();
    let first = list(client, deadline, signals)?;
    let ids = first
        .items
        .iter()
        .filter(|item| matches(item, &presentations))
        .map(|item| item.session_id.clone())
        .collect::<Vec<_>>();
    let mut reads = Vec::new();
    let mut owners = BTreeMap::new();
    let mut client_unsupported = false;
    if let Some((selected, fence)) = selected {
        for chunk in ids.chunks(PAGE_SIZE) {
            // Each read addresses the Client's current view revision itself.
            let read = match fence.address(
                client,
                &snapshot.session_id,
                selected,
                deadline,
                signals,
                |client, _, signals| {
                    attention::read_many(
                        client,
                        snapshot,
                        &selected.client_id,
                        chunk,
                        deadline,
                        signals,
                    )
                },
            ) {
                Err(failure) if super::client_control::exchange::unsupported(&failure) => {
                    client_unsupported = true;
                    reads.clear();
                    owners.clear();
                    break;
                }
                read => read?,
            };
            if !fence.holds(selected, read.view()) {
                return Err(failure("client-changed"));
            }
            for id in chunk {
                owners.insert(id.clone(), reads.len());
            }
            reads.push(read);
        }
    }
    let (mut pages, requests) = if reads.is_empty() {
        (first, Vec::new())
    } else {
        let later = list(client, deadline, signals)?;
        if later.revision < first.revision {
            return Err(failure("agent-page-invalid"));
        }
        (later, first.requests)
    };
    let revision = pages
        .revision
        .ok_or_else(|| failure("agent-page-invalid"))?;
    let mut requests = requests;
    requests.append(&mut pages.requests);
    let items = pages
        .items
        .into_iter()
        .filter(|item| matches(item, &presentations))
        .collect::<Vec<_>>();
    let mut joined = BTreeMap::new();
    if selected.is_some() && !client_unsupported {
        for (index, read) in reads.iter().enumerate() {
            // A Session appearing after the first list is missing from that checkpoint;
            // the first authenticated batch supplies an explicit missing projection.
            let group = items
                .iter()
                .filter(|item| owners.get(&item.session_id).copied().unwrap_or(0) == index)
                .collect::<Vec<_>>();
            if group.is_empty() {
                continue;
            }
            let views =
                read.corroborate_summaries(client, snapshot, revision, &group, deadline, signals)?;
            for (item, view) in group.into_iter().zip(views) {
                joined.insert(item.session_id.clone(), view);
            }
        }
    }
    let agents = agents(client, snapshot, deadline, signals)?;
    let statuses = match current {
        // The current member's own terminal answers for the Panel, as its sessions do.
        Some(member) => BTreeMap::from([(
            member.panel_id.to_string(),
            statuses(&agents, |agent| {
                agent.in_presentation(member.presentation_id.as_str())
            }),
        )]),
        None => row_statuses(&agents, &members),
    };
    signals.check_before(deadline)?;
    Ok(Document {
        client_unsupported,
        revision,
        requests,
        rows,
        statuses,
        sessions: items
            .into_iter()
            .map(|summary| {
                let client = joined.remove(&summary.session_id);
                Session { summary, client }
            })
            .collect(),
    })
}

/// The most urgent of `statuses`, ranked as the TUI and Desktop rank a Tab's Agents; a row with no
/// Agent in a known state is unknown.
fn aggregate(statuses: &[&str]) -> &'static str {
    const URGENCY: [&str; 5] = ["idle", "working", "done", "error", "blocked"];
    statuses
        .iter()
        .filter_map(|status| URGENCY.iter().position(|rank| rank == status))
        .max()
        .map_or("unknown", |rank| URGENCY[rank])
}

impl Document {
    fn row_status(&self, id: &str) -> &'static str {
        aggregate(self.statuses.get(id).map_or(&[], Vec::as_slice))
    }
    fn row_sessions(&self, id: &str) -> Vec<&Session> {
        self.rows.get(id).map_or_else(Vec::new, |presentations| {
            self.sessions
                .iter()
                .filter(|session| matches(&session.summary, presentations))
                .collect()
        })
    }
    pub(super) fn enrich(&self, result: &mut Value) {
        for (key, id) in [
            ("workspaces", "workspaceId"),
            ("tabs", "tabId"),
            ("panels", "panelId"),
            ("workspace", "workspaceId"),
            ("tab", "tabId"),
            ("panel", "panelId"),
        ] {
            let Some(value) = result.get_mut(key) else {
                continue;
            };
            let enrich = |row: &mut Value| {
                let id = row[id].as_str().unwrap_or_default();
                let sessions = self.row_sessions(id);
                row["agentStatus"] = json!(self.row_status(id));
                row["agentSessionIds"] = json!(
                    sessions
                        .iter()
                        .map(|session| &session.summary.session_id)
                        .collect::<Vec<_>>()
                );
            };
            if let Some(rows) = value.as_array_mut() {
                rows.iter_mut().for_each(enrich);
            } else {
                enrich(value);
            }
        }
        result["agents"] = json!({"revision":self.revision,"requestIds":self.requests,"sessions":self.sessions.iter().map(|session| {
            let mut row = json!({"session":session.summary});
            if let Some(client) = &session.client { row["client"] = client.document(); }
            else if self.client_unsupported { row["client"] = json!({"kind":"unsupported"}); }
            row
        }).collect::<Vec<_>>()});
    }
    pub(super) fn render(&self, out: &mut Bounded, locale: Locale) -> Result<(), TooLarge> {
        out.write(format_args!(
            "{}\n",
            CliText::new(locale).cli_workbench_agents_heading()
        ))?;
        for (id, statuses) in &self.statuses {
            out.write(format_args!(
                "{}  {}  {}\n",
                id,
                CliText::new(locale).cli_workbench_agent_status(self.row_status(id)),
                statuses.len()
            ))?;
        }
        Ok(())
    }
}

#[cfg(test)]
pub(super) mod tests;

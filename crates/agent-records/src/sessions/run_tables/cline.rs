//! Which session a Cline is in. The first one keeps its sessions itself, and each session's record
//! `~/.cline/data/sessions/<session>/<session>.json` names its process. It also leaves a background
//! process behind, Cline's hub, which holds the sessions of every later Cline, so that their records name
//! the hub's process. The hub notes what it does in `~/.cline/data/db/hub-events-hub-production.db`: each
//! Cline that connects with its process, and who takes part in each session that is opened.

use super::super::named;
use crate::{
    RunAnchor,
    files::{holds_open, json_file, listed, text},
    followed::Followed,
    sqlite::Row,
    times::{rfc3339_milliseconds, since, unix_milliseconds},
};
use serde::{Deserialize, de::DeserializeOwned};
use std::{
    collections::HashMap,
    path::Path,
    sync::{Mutex, PoisonError},
};

/// The most read of the hub's events. Cline keeps them below 64 MiB, but for what it added since it last
/// looked.
const MAXIMUM_EVENT_BYTES: u64 = 192 * 1024 * 1024;
/// At most this many Clines are remembered, those that connected last.
const MAXIMUM_CLIENTS: usize = 4_096;

/// What was read of the hub's events so far.
struct Hub {
    events: Followed,
    /// The Clines that connected, in their order.
    clients: Vec<Client>,
}

static HUB: Mutex<Option<Hub>> = Mutex::new(None);

/// A Cline that connected to the hub.
struct Client {
    /// Its name there.
    id: String,
    pid: u64,
    /// When it connected, in Unix milliseconds.
    connected: u64,
    /// The session it opened last, and when.
    session: Option<(u64, String)>,
}

/// What an event of the hub tells.
enum Event {
    Connected(Client),
    /// This session was opened, in which these Clines take part since a time of their own.
    Opened(String, Vec<Participant>),
}

#[derive(Deserialize)]
struct Envelope<T> {
    payload: T,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Registration {
    client_id: String,
    client_type: String,
    metadata: Registered,
    connected_at: u64,
}

#[derive(Deserialize)]
struct Registered {
    pid: u64,
}

#[derive(Deserialize)]
struct Opening {
    session: OpenedSession,
}

#[derive(Deserialize)]
struct OpenedSession {
    participants: Vec<Participant>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Participant {
    client_id: String,
    attached_at: u64,
}

fn event(row: &Row<'_>) -> Option<Event> {
    fn payload<T: DeserializeOwned>(row: &Row<'_>) -> Option<T> {
        let envelope: Envelope<T> = serde_json::from_str(row.text("envelope_json")?).ok()?;
        Some(envelope.payload)
    }
    match row.text("event")? {
        "hub.client.registered" => {
            let client: Registration = payload(row)?;
            (client.client_type == "cli").then_some(Event::Connected(Client {
                id: client.client_id,
                pid: client.metadata.pid,
                connected: client.connected_at,
                session: None,
            }))
        }
        "session.created" | "session.attached" => {
            let opened: Opening = payload(row)?;
            let session = named(row.text("session_id")?)?;
            Some(Event::Opened(session, opened.session.participants))
        }
        _ => None,
    }
}

impl Hub {
    fn read_on(&mut self) {
        for event in self.events.added("hub_events", MAXIMUM_EVENT_BYTES, event) {
            match event {
                Event::Connected(client) => {
                    match (self.clients.iter_mut()).find(|known| known.id == client.id) {
                        // It lost the hub for a while.
                        Some(known) => known.connected = client.connected,
                        None => self.clients.push(client),
                    }
                }
                Event::Opened(session, participants) => {
                    for Participant {
                        client_id,
                        attached_at,
                    } in participants
                    {
                        let mut clients = self.clients.iter_mut();
                        if let Some(client) = clients.find(|client| client.id == client_id) {
                            let opened = (attached_at, session.clone());
                            client.session = client.session.take().max(Some(opened));
                        }
                    }
                }
            }
        }
        let forgotten = self.clients.len().saturating_sub(MAXIMUM_CLIENTS);
        self.clients.drain(..forgotten);
    }

    /// The session that one of `processes` opened last, and when.
    fn session(&self, processes: &[RunAnchor]) -> Option<(u64, String)> {
        let own = |client: &&Client| {
            processes.iter().any(|process| {
                client.pid == u64::from(process.pid)
                    && unix_milliseconds(process.created)
                        .is_some_and(|started| since(client.connected, started))
            })
        };
        let own = self.clients.iter().filter(own);
        own.filter_map(|client| client.session.clone()).max()
    }
}

/// The session the hub holds for one of `processes`, and when that opened it.
fn held(data: &Path, processes: &[RunAnchor]) -> Option<(u64, String)> {
    let events = data.join("db").join("hub-events-hub-production.db");
    if !events.is_file() {
        return None;
    }
    let mut hub = HUB.lock().unwrap_or_else(PoisonError::into_inner);
    let hub = match &mut *hub {
        Some(hub) if hub.events.is(&events) => hub,
        other => other.insert(Hub {
            events: Followed::new(&events),
            clients: Vec::new(),
        }),
    };
    hub.read_on();
    hub.session(processes).filter(|(_, session)| {
        let record = data.join("sessions").join(session);
        record.join(format!("{session}.json")).is_file()
    })
}

/// The newest session one of `processes` keeps itself, and when it began. Cline names each by its start in
/// Unix milliseconds, so only sessions named for a time since the run started are read. On Windows the hub
/// is still one of the first run's own processes, told by its lock.
fn kept(data: &Path, processes: &[RunAnchor]) -> Option<(u64, String)> {
    let lock = (data.join("locks").join("hub")).join("production.json.instance.lock");
    let started = unix_milliseconds(processes.first()?.created)?;
    let mut background = HashMap::new();
    listed(&data.join("sessions"))
        .into_iter()
        .filter(|(name, _, metadata)| metadata.is_dir() && cline_begun_since(name, started))
        .filter_map(|(name, folder, _)| {
            let record: serde_json::Value = json_file(&folder.join(format!("{name}.json")))?;
            let pid = record.get("pid")?.as_u64()?;
            let process = *processes.iter().find(|own| u64::from(own.pid) == pid)?;
            let begun = rfc3339_milliseconds(text(&record, "started_at")?)?;
            let own = text(&record, "session_id")? == name
                && since(begun, unix_milliseconds(process.created)?);
            own.then(|| Some((begun, process, named(&name)?))).flatten()
        })
        .filter(|(_, process, _)| {
            let held = || holds_open(*process, &lock);
            !*background.entry(process.pid).or_insert_with(held)
        })
        .map(|(begun, _, session)| (begun, session))
        .max()
}

pub(super) fn read(home: &Path, processes: &[RunAnchor]) -> Option<String> {
    let data = home.join(".cline").join("data");
    let last = kept(&data, processes).max(held(&data, processes));
    last.map(|(_, session)| session)
}

/// Whether the Cline session `name` began at or after `instant`, by the start in its name.
pub(in crate::sessions) fn cline_begun_since(name: &str, instant: u64) -> bool {
    name.get(..13)
        .and_then(|digits| digits.parse::<u64>().ok())
        .is_some_and(|begun| since(begun, instant))
}

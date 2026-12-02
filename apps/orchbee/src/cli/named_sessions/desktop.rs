//! `orchbee --desktop-sessions`: this computer's Sessions for the desktop window's Session
//! switcher, for its Main over pipes. Main writes one JSON object per line on standard input and
//! reads the same on standard output. The process reads every Session about every second and a
//! half without starting one, sends the list whenever it changes, and carries out each create,
//! rename, stop and delete Main asks for, answered by its request number. It ends when its
//! standard input ends. [`crate::session_control`] does the work; the
//! [Session switcher](../../../docs/session-switcher.md#desktop-sessions-process) owns the
//! contract.

use crate::cli::Output;
use crate::session_control::{
    self,
    switcher::{Answer, Intent, Row, RowState},
};
use orchbee_local_runtime::{SessionLabel, SessionName};
use serde_json::{Value, json};
use std::{
    collections::BTreeMap,
    io::{self, BufRead, Write},
    sync::mpsc,
    thread,
    time::Duration,
};

/// The longest line Main writes; a longer one is discarded up to its LF.
const MAIN_LINE: usize = 16 * 1024;
/// The largest request number Main may choose, JavaScript's largest safe integer.
const LARGEST_REQUEST: u64 = (1 << 53) - 1;
/// How often the list is read while nothing asks for it sooner.
const POLL: Duration = Duration::from_millis(1_500);
/// The most Agents one `sessions` line carries, which keeps it far below the line Main accepts; a
/// Session whose Agents would pass it carries none.
const LINE_AGENTS: usize = 256;

/// One line of Main's.
enum Line {
    /// Read the list again at once, as when the menu opens.
    Refresh,
    Request {
        request: u64,
        intent: Intent,
    },
}

/// What reaches the serving loop.
enum Event {
    Line(Line),
    /// Main's request line did not parse; answered as `malformed` when it carried a number.
    Malformed(Option<u64>),
    /// Standard input ended.
    Ended,
    Sessions(Vec<Row>),
    Answer {
        request: u64,
        /// The Session a stop ended for, which no longer reads as stopping for it.
        stopped: Option<String>,
        answer: Answer,
    },
}

pub(crate) fn serve() -> Output {
    let available = session_control::switcher_offered();
    // The Session this process's environment names, which the window shows until it switches.
    let session =
        crate::local_activation::target_session_name().map(|name| name.as_str().to_owned());
    let mut out = io::stdout().lock();
    let started = write(
        &mut out,
        &json!({ "version": 1, "kind": "started", "available": available, "session": session }),
    );
    if started.is_err() || !available {
        return finished(0);
    }
    let (events, received) = mpsc::channel();
    let (refresh, refreshes) = mpsc::channel::<()>();
    let input = events.clone();
    let listing = events.clone();
    if thread::Builder::new()
        .name("desktop-sessions-input".to_owned())
        .spawn(move || read(&input))
        .is_err()
        || thread::Builder::new()
            .name("desktop-sessions-list".to_owned())
            .spawn(move || list(&listing, &refreshes))
            .is_err()
    {
        return finished(1);
    }
    // The Sessions a request of this process is stopping, which read as stopping until they stop.
    let mut stopping: BTreeMap<String, usize> = BTreeMap::new();
    let mut observed: Option<Vec<Row>> = None;
    let mut sent: Option<Vec<Row>> = None;
    while let Ok(event) = received.recv() {
        let result = match event {
            Event::Ended => break,
            Event::Line(Line::Refresh) => {
                let _ = refresh.send(());
                Ok(())
            }
            Event::Line(Line::Request { request, intent }) => {
                let stopped = matches!(intent, Intent::Stop(_))
                    .then(|| intent.name().as_str().to_ascii_lowercase());
                if let Some(key) = &stopped {
                    *stopping.entry(key.clone()).or_default() += 1;
                }
                let answers = events.clone();
                let spawned = thread::Builder::new()
                    .name("desktop-sessions-request".to_owned())
                    .spawn(move || {
                        let answer = session_control::switcher::carry(
                            intent,
                            &mut session_control::Unwatched,
                        );
                        let _ = answers.send(Event::Answer {
                            request,
                            stopped,
                            answer,
                        });
                    });
                let _ = refresh.send(());
                match spawned {
                    Ok(_) => Ok(()),
                    Err(_) => write(&mut out, &answer(request, "failed", Some("thread"))),
                }
            }
            Event::Malformed(Some(request)) => {
                write(&mut out, &answer(request, "refused", Some("malformed")))
            }
            Event::Malformed(None) => Ok(()),
            Event::Answer {
                request,
                stopped,
                answer: carried,
            } => {
                if let Some(key) = stopped
                    && let Some(count) = stopping.get_mut(&key)
                {
                    *count -= 1;
                    if *count == 0 {
                        stopping.remove(&key);
                    }
                }
                let _ = refresh.send(());
                write(
                    &mut out,
                    &answer(request, carried.outcome.word(), carried.reason),
                )
            }
            Event::Sessions(rows) => {
                observed = Some(rows);
                Ok(())
            }
        };
        if result.is_err() {
            break;
        }
        let Some(rows) = &observed else {
            continue;
        };
        let shown: Vec<Row> = rows
            .iter()
            .map(|row| {
                let mut row = row.clone();
                if row.state != RowState::Stopped
                    && stopping.contains_key(&row.name.to_ascii_lowercase())
                {
                    row.state = RowState::Stopping;
                }
                row
            })
            .collect();
        if sent.as_ref() != Some(&shown) {
            let mut room = LINE_AGENTS;
            let sessions: Vec<Value> = shown
                .iter()
                .map(|row| {
                    let agents = row.agents.as_ref().filter(|agents| agents.len() <= room);
                    room -= agents.map_or(0, Vec::len);
                    json!({ "name": row.name, "label": row.label, "state": row.state.word(),
                        "terminals": row.terminals, "agents": agents, "machines": row.machines })
                })
                .collect();
            if write(
                &mut out,
                &json!({ "version": 1, "kind": "sessions", "sessions": sessions }),
            )
            .is_err()
            {
                break;
            }
            sent = Some(shown);
        }
    }
    finished(0)
}

fn finished(status: u8) -> Output {
    Output {
        status,
        stdout: Vec::new(),
        stderr: String::new(),
        finalization: None,
    }
}

fn answer(request: u64, outcome: &str, reason: Option<&str>) -> Value {
    json!({ "version": 1, "kind": "answer", "request": request, "outcome": outcome, "reason": reason })
}

/// Reads the list at once and then every [`POLL`], or sooner when the loop asks.
fn list(events: &mpsc::Sender<Event>, refreshes: &mpsc::Receiver<()>) {
    loop {
        if events
            .send(Event::Sessions(session_control::switcher::rows()))
            .is_err()
        {
            return;
        }
        match refreshes.recv_timeout(POLL) {
            Ok(()) => while refreshes.try_recv().is_ok() {},
            Err(mpsc::RecvTimeoutError::Timeout) => {}
            Err(mpsc::RecvTimeoutError::Disconnected) => return,
        }
    }
}

fn write(out: &mut impl Write, line: &Value) -> io::Result<()> {
    let mut bytes = serde_json::to_vec(line)?;
    bytes.push(b'\n');
    out.write_all(&bytes)?;
    out.flush()
}

/// Reads Main's lines until standard input ends, then says so.
fn read(events: &mpsc::Sender<Event>) {
    let mut input = io::stdin().lock();
    let mut buffer = Vec::new();
    loop {
        buffer.clear();
        let event = match read_line(&mut input, &mut buffer) {
            Ok(Some(true)) => match parse(&buffer) {
                Ok(line) => Event::Line(line),
                Err(request) => {
                    eprintln!("desktop-sessions: dropped a line of another shape");
                    Event::Malformed(request)
                }
            },
            Ok(Some(false)) => {
                eprintln!("desktop-sessions: dropped a line over its bound");
                Event::Malformed(None)
            }
            Ok(None) | Err(_) => break,
        };
        if events.send(event).is_err() {
            return;
        }
    }
    let _ = events.send(Event::Ended);
}

/// One LF-ended line of at most [`MAIN_LINE`] bytes, `Some(false)` for a longer one, which is
/// discarded up to its LF, and `None` at the end; an unended last line is no line.
fn read_line(input: &mut impl BufRead, buffer: &mut Vec<u8>) -> io::Result<Option<bool>> {
    let mut fits = true;
    loop {
        let available = input.fill_buf()?;
        if available.is_empty() {
            return Ok(None);
        }
        let end = available.iter().position(|&byte| byte == b'\n');
        let take = end.unwrap_or(available.len());
        if fits && buffer.len() + take <= MAIN_LINE {
            buffer.extend_from_slice(&available[..take]);
        } else {
            fits = false;
            buffer.clear();
        }
        input.consume(end.map_or(take, |end| end + 1));
        if end.is_some() {
            return Ok(Some(fits));
        }
    }
}

/// Main's line, or the request number of a request line that did not parse.
fn parse(bytes: &[u8]) -> Result<Line, Option<u64>> {
    let line: Value = serde_json::from_slice(bytes).map_err(|_| None)?;
    if line.get("version").and_then(Value::as_u64) != Some(1) {
        return Err(None);
    }
    match line.get("kind").and_then(Value::as_str) {
        Some("refresh") => Ok(Line::Refresh),
        Some("request") => {
            let request = line
                .get("request")
                .and_then(Value::as_u64)
                .filter(|request| (1..=LARGEST_REQUEST).contains(request))
                .ok_or(None)?;
            let intent = line
                .get("intent")
                .and_then(parse_intent)
                .ok_or(Some(request))?;
            Ok(Line::Request { request, intent })
        }
        _ => Err(None),
    }
}

fn parse_intent(intent: &Value) -> Option<Intent> {
    let name = |member: &str| SessionName::parse(intent.get(member)?.as_str()?).ok();
    // A missing or null display name is none; any other value must be one.
    let label = || match intent.get("label") {
        None | Some(Value::Null) => Some(None),
        Some(Value::String(label)) => SessionLabel::parse(label).map(Some),
        Some(_) => None,
    };
    Some(match intent.get("kind")?.as_str()? {
        "create" => Intent::Create {
            name: name("name")?,
            label: label()?,
            copy: match intent.get("copy") {
                None | Some(Value::Null) => None,
                Some(_) => Some(name("copy")?),
            },
        },
        "rename" => Intent::Rename {
            name: name("name")?,
            label: label()?,
        },
        "stop" => Intent::Stop(name("name")?),
        "delete" => Intent::Delete(name("name")?),
        _ => return None,
    })
}

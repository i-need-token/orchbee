//! Defines the `terminal-processes` requests a Worker sends its Terminal Host, `ReadProcesses` and
//! `EndProcesses`, and the answers a Server reads. A page of a sample travels from the Host to its
//! reader as the Host wrote it, so only the reader decodes the rows.

use std::net::IpAddr;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::{
    MessageRole, ProtocolError, ProtocolErrorCode, TerminalId,
    control::{decode_wire, preflight_json, serialize_wire},
    handover::hex,
};

pub const READ_PROCESSES_KIND: u16 = 120;
pub const END_PROCESSES_KIND: u16 = 121;
/// The most processes one `EndProcesses` names.
pub const MAXIMUM_ENDED_PROCESSES: usize = 256;
/// The most bytes one `ReadProcesses` answer takes, so it fits every record on its way.
pub const MAXIMUM_PROCESS_PAGE_BYTES: usize = 33 * 1024;

/// The value of `ORCHBEE_TERMINAL_ID`, which a terminal's programs inherit: 32 lowercase
/// hexadecimal digits.
pub type InheritedTerminal = [u8; 16];

/// A process by its PID and its creation time in 100 ns units since 1601, which no later process
/// with the same PID shares.
#[derive(Clone, Copy, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
pub struct ProcessIdentity {
    pub pid: u32,
    pub creation_time: u64,
}

/// What a process belongs to.
#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq)]
pub enum ProcessOwner {
    /// The Host's terminal that contains it.
    Terminal(TerminalId),
    /// The terminal its environment names, on macOS and Linux for a process that left its
    /// terminal's session.
    Inherited(InheritedTerminal),
}

/// `ReadProcesses`: a page of the Host's latest sample, which also has it take the next one.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub struct ReadProcesses {
    /// Goes on from a page's `next` in the same sample, or starts over.
    pub after: Option<ProcessPageCursor>,
    /// The latest sample the reader has whole, whose images and commands are left out.
    pub known: Option<u64>,
    /// Whether the reader wants the ports of programs outside the terminals.
    pub others: bool,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct ProcessPageCursor {
    pub sample: u64,
    pub offset: u32,
}

/// `EndProcesses`: every process of one owner, in the order they end. Without `force` a macOS or
/// Linux process is asked to stop and is forced five seconds later.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct EndProcesses {
    pub owner: ProcessOwner,
    pub processes: Vec<ProcessIdentity>,
    pub force: bool,
}

/// What became of one process of an [`EndProcesses`].
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ProcessEnd {
    /// It was ended, or asked to stop.
    Ended,
    /// No process with that PID and creation time lives.
    Gone,
    /// It does not belong to the named owner.
    Foreign,
    /// The system refused.
    Refused,
}

/// A sample's facts, which each of its pages repeats.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct ProcessSampleFacts {
    pub sequence: u64,
    /// Its time on the Host's monotonic clock, in microseconds.
    pub clock: u64,
    /// Its time on the machine's wall clock, in the units of a creation time.
    pub time: u64,
    /// Whether it covers the ports of programs outside the terminals.
    pub others: bool,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum ProcessRow {
    /// A terminal and its root's PID; processes name it by its place among these rows.
    Terminal {
        terminal: TerminalId,
        root_pid: u32,
    },
    Process(ProcessFacts),
    /// A TCP port a listed process listens on.
    Listener {
        pid: Option<u32>,
        port: u16,
        address: IpAddr,
    },
    /// One a program outside the terminals does.
    Other {
        pid: Option<u32>,
        port: u16,
        address: IpAddr,
        name: Option<String>,
    },
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ProcessRowOwner {
    /// The terminal row at this place.
    Terminal(u32),
    Inherited(InheritedTerminal),
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ProcessFacts {
    pub owner: ProcessRowOwner,
    pub identity: ProcessIdentity,
    pub parent_pid: Option<u32>,
    pub processor_microseconds: u64,
    pub memory_bytes: u64,
    /// The image and command, or `None` when the reader has them from an earlier sample.
    pub program: Option<ProcessProgram>,
}

/// What a process runs; each text is absent when the process withholds it.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct ProcessProgram {
    pub image: Option<String>,
    pub command: Option<String>,
}

/// One page; without a sample the Host has not finished its first.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ProcessPage {
    pub sample: Option<ProcessSampleFacts>,
    pub rows: Vec<ProcessRow>,
    /// Where the next page of the sample starts, unless this is its last.
    pub next: Option<u32>,
}

pub fn encode_read_processes(value: &ReadProcesses) -> Result<Vec<u8>, ProtocolError> {
    serialize_wire(&ReadWire {
        after: value.after.map(|cursor| CursorWire {
            offset: cursor.offset,
            sample: cursor.sample.to_string(),
        }),
        known: value.known.map(|known| known.to_string()),
        others: value.others,
    })
}

pub fn encode_end_processes(value: &EndProcesses) -> Result<Vec<u8>, ProtocolError> {
    if value.processes.is_empty() || value.processes.len() > MAXIMUM_ENDED_PROCESSES {
        return Err(invalid_field("an end names from 1 to 256 processes"));
    }
    let (environment, terminal_id) = match &value.owner {
        ProcessOwner::Terminal(terminal) => (None, Some(hex(terminal.as_bytes()))),
        ProcessOwner::Inherited(terminal) => (Some(hex(terminal)), None),
    };
    serialize_wire(&EndWire {
        environment,
        force: value.force,
        processes: value
            .processes
            .iter()
            .map(|process| IdentityWire {
                creation_time: process.creation_time.to_string(),
                pid: process.pid,
            })
            .collect(),
        terminal_id,
    })
}

/// Checks that an answer of kind `kind` is a page a reader may decode, without reading its rows.
pub fn check_process_page(
    kind: u16,
    role: MessageRole,
    payload: &[u8],
) -> Result<(), ProtocolError> {
    if (kind, role) != (READ_PROCESSES_KIND, MessageRole::Response) {
        return Err(invalid_field("the answer is not a process page"));
    }
    if payload.len() > MAXIMUM_PROCESS_PAGE_BYTES {
        return Err(ProtocolError::new(
            ProtocolErrorCode::LimitExceeded,
            "a process page exceeds its maximum byte length",
        ));
    }
    Ok(())
}

pub fn decode_process_page(payload: &[u8]) -> Result<ProcessPage, ProtocolError> {
    preflight_json(payload)?;
    let wire = decode_wire::<PageWire>(payload)?;
    let sample = wire
        .sample
        .map(|sample| {
            Ok(ProcessSampleFacts {
                sequence: counter(&sample.sequence)?,
                clock: counter(&sample.clock)?,
                time: counter(&sample.time)?,
                others: sample.others,
            })
        })
        .transpose()?;
    if sample.is_none() && !(wire.rows.is_empty() && wire.next.is_none()) {
        return Err(invalid_field("a page without a sample has rows"));
    }
    Ok(ProcessPage {
        sample,
        rows: wire
            .rows
            .into_iter()
            .map(row_from_wire)
            .collect::<Result<_, _>>()?,
        next: wire.next,
    })
}

/// Decodes the answer to an `EndProcesses` that named `count` processes.
pub fn decode_process_ends(
    kind: u16,
    role: MessageRole,
    payload: &[u8],
    count: usize,
) -> Result<Vec<ProcessEnd>, ProtocolError> {
    preflight_json(payload)?;
    if (kind, role) != (END_PROCESSES_KIND, MessageRole::Response) {
        return Err(invalid_field("the answer is not a process end"));
    }
    let wire = decode_wire::<EndsWire>(payload)?;
    if wire.outcomes.len() != count {
        return Err(invalid_field("a process end does not match its request"));
    }
    Ok(wire
        .outcomes
        .into_iter()
        .map(|outcome| match outcome {
            EndOutcomeWire::Ended => ProcessEnd::Ended,
            EndOutcomeWire::Gone => ProcessEnd::Gone,
            EndOutcomeWire::Foreign => ProcessEnd::Foreign,
            EndOutcomeWire::Refused => ProcessEnd::Refused,
        })
        .collect())
}

fn row_from_wire(row: Vec<Value>) -> Result<ProcessRow, ProtocolError> {
    let mut fields = row.into_iter();
    let mut next = move || fields.next();
    let kind = next().ok_or_else(bad_row)?;
    let row = match kind.as_str() {
        Some("t") => ProcessRow::Terminal {
            terminal: TerminalId::from_bytes(identifier(&next().ok_or_else(bad_row)?)?)
                .map_err(|_error| bad_row())?,
            root_pid: pid(&next().ok_or_else(bad_row)?)?.ok_or_else(bad_row)?,
        },
        Some("p") => {
            let owner = match next().ok_or_else(bad_row)? {
                Value::Number(place) => ProcessRowOwner::Terminal(
                    place
                        .as_u64()
                        .and_then(|place| u32::try_from(place).ok())
                        .ok_or_else(bad_row)?,
                ),
                inherited => ProcessRowOwner::Inherited(identifier(&inherited)?),
            };
            let process_pid = pid(&next().ok_or_else(bad_row)?)?.ok_or_else(bad_row)?;
            let parent_pid = pid(&next().ok_or_else(bad_row)?)?;
            let creation_time = counter(
                next()
                    .as_ref()
                    .and_then(Value::as_str)
                    .ok_or_else(bad_row)?,
            )?;
            let processor_microseconds = next()
                .as_ref()
                .and_then(Value::as_u64)
                .ok_or_else(bad_row)?;
            let memory_bytes = next()
                .as_ref()
                .and_then(Value::as_u64)
                .ok_or_else(bad_row)?;
            let program = match next() {
                None => None,
                Some(image) => Some(ProcessProgram {
                    image: text(image)?,
                    command: text(next().ok_or_else(bad_row)?)?,
                }),
            };
            ProcessRow::Process(ProcessFacts {
                owner,
                identity: ProcessIdentity {
                    pid: process_pid,
                    creation_time,
                },
                parent_pid,
                processor_microseconds,
                memory_bytes,
                program,
            })
        }
        Some(kind @ ("l" | "o")) => {
            let listener_pid = pid(&next().ok_or_else(bad_row)?)?;
            let port = next()
                .as_ref()
                .and_then(Value::as_u64)
                .and_then(|port| u16::try_from(port).ok())
                .ok_or_else(bad_row)?;
            let address = next()
                .as_ref()
                .and_then(Value::as_str)
                .and_then(|address| address.parse().ok())
                .ok_or_else(bad_row)?;
            if kind == "l" {
                ProcessRow::Listener {
                    pid: listener_pid,
                    port,
                    address,
                }
            } else {
                ProcessRow::Other {
                    pid: listener_pid,
                    port,
                    address,
                    name: text(next().ok_or_else(bad_row)?)?,
                }
            }
        }
        _ => return Err(bad_row()),
    };
    if next().is_some() {
        return Err(bad_row());
    }
    Ok(row)
}

fn pid(value: &Value) -> Result<Option<u32>, ProtocolError> {
    if value.is_null() {
        return Ok(None);
    }
    value
        .as_u64()
        .and_then(|pid| u32::try_from(pid).ok())
        .filter(|pid| *pid != 0)
        .map(Some)
        .ok_or_else(bad_row)
}

fn text(value: Value) -> Result<Option<String>, ProtocolError> {
    match value {
        Value::Null => Ok(None),
        Value::String(text) => Ok(Some(text)),
        _ => Err(bad_row()),
    }
}

fn identifier(value: &Value) -> Result<[u8; 16], ProtocolError> {
    let digits = value.as_str().map(str::as_bytes).unwrap_or_default();
    if digits.len() != 32 {
        return Err(bad_row());
    }
    let mut bytes = [0; 16];
    for (byte, pair) in bytes.iter_mut().zip(digits.chunks_exact(2)) {
        *byte = digit(pair[0])? << 4 | digit(pair[1])?;
    }
    Ok(bytes)
}

fn digit(byte: u8) -> Result<u8, ProtocolError> {
    match byte {
        b'0'..=b'9' => Ok(byte - b'0'),
        b'a'..=b'f' => Ok(byte - b'a' + 10),
        _ => Err(bad_row()),
    }
}

fn counter(text: &str) -> Result<u64, ProtocolError> {
    if text.len() > 1 && text.starts_with('0') || !text.bytes().all(|byte| byte.is_ascii_digit()) {
        return Err(invalid_field("a process counter is not decimal digits"));
    }
    text.parse()
        .map_err(|_error| invalid_field("a process counter is out of range"))
}

const fn bad_row() -> ProtocolError {
    invalid_field("a process row is malformed")
}

const fn invalid_field(detail: &'static str) -> ProtocolError {
    ProtocolError::new(ProtocolErrorCode::InvalidField, detail)
}

#[derive(Serialize)]
struct CursorWire {
    offset: u32,
    sample: String,
}

#[derive(Serialize)]
struct ReadWire {
    #[serde(skip_serializing_if = "Option::is_none")]
    after: Option<CursorWire>,
    #[serde(skip_serializing_if = "Option::is_none")]
    known: Option<String>,
    others: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct IdentityWire {
    creation_time: String,
    pid: u32,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct EndWire {
    #[serde(skip_serializing_if = "Option::is_none")]
    environment: Option<String>,
    force: bool,
    processes: Vec<IdentityWire>,
    #[serde(skip_serializing_if = "Option::is_none")]
    terminal_id: Option<String>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct SampleWire {
    clock: String,
    others: bool,
    sequence: String,
    time: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct PageWire {
    next: Option<u32>,
    rows: Vec<Vec<Value>>,
    sample: Option<SampleWire>,
}

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
enum EndOutcomeWire {
    Ended,
    Gone,
    Foreign,
    Refused,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct EndsWire {
    outcomes: Vec<EndOutcomeWire>,
}

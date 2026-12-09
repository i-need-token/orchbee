//! The records the Terminal Host and its Keeper leave in a Session's runtime folder, as a bundle
//! carries them: each line that is exactly a closed record, with every string scrubbed, so a bundle
//! never carries text the Host did not write as a token.
use super::DiagnosticRedactor;
use crate::{HostSlot, private_filesystem};
use serde_json::Value;
use std::{
    io::{self, Read},
    path::Path,
};

/// A Host's log starts over before it would pass 256 KiB, and its fatal records are one short line.
const RECORD_LIMIT_BYTES: u64 = 256 * 1024;
const MAXIMUM_FIELDS: usize = 16;
const MAXIMUM_TOKEN: usize = 64;
const MAXIMUM_FIELD_NAME: usize = 32;

/// What one Session's runtime folder holds of its Hosts' and Keepers' records.
#[derive(Debug, Default)]
pub struct HostRecords {
    /// Each file that kept a record, named `<host folder>/<file>`, such as
    /// `host/host-diagnostics.jsonl`, with the lines it kept.
    pub files: Vec<(String, Vec<u8>)>,
    /// Lines that are not a closed record, which are not carried.
    pub omitted_lines: u64,
    /// Files that exist but could not be read as private regular files, which are not carried.
    pub unreadable_files: u64,
}

/// Reads the fatal records and diagnostic logs of every Host folder of the Session runtime
/// `runtime`, creating nothing. A line is kept only when it is one JSON object of at most 16
/// fields, each named in lowercase snake case and holding null, a flag, an unsigned number or a
/// token of letters, digits, `.`, `_` and `-`; the redactor then scrubs its strings.
pub fn host_records(runtime: &Path, redactor: &DiagnosticRedactor) -> HostRecords {
    let mut records = HostRecords::default();
    for slot in HostSlot::ALL {
        let scope = crate::rendezvous_types::slot_scope_name(slot);
        let folder = runtime.join(&scope);
        for name in crate::session_catalog::HOST_FILES {
            match read(&folder.join(name)) {
                Ok(Some(bytes)) => {
                    let (kept, omitted) = closed_lines(&bytes, redactor);
                    records.omitted_lines += omitted;
                    if !kept.is_empty() {
                        records.files.push((format!("{scope}/{name}"), kept));
                    }
                }
                Ok(None) => {}
                Err(_) => records.unreadable_files += 1,
            }
        }
    }
    records
}

/// The file's first [`RECORD_LIMIT_BYTES`], or `None` when it or its folder does not exist.
fn read(path: &Path) -> io::Result<Option<Vec<u8>>> {
    let file = match private_filesystem::open_file(path, false, false) {
        Ok(file) => file,
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(error),
    };
    let mut bytes = Vec::new();
    file.take(RECORD_LIMIT_BYTES).read_to_end(&mut bytes)?;
    Ok(Some(bytes))
}

/// The closed records of `bytes`, scrubbed and written again one per line, and the count of the
/// other lines.
pub(super) fn closed_lines(bytes: &[u8], redactor: &DiagnosticRedactor) -> (Vec<u8>, u64) {
    let mut kept = Vec::new();
    let mut omitted = 0;
    for line in bytes
        .split(|byte| *byte == b'\n')
        .filter(|line| !line.is_empty())
    {
        let Some(mut record) = closed_record(line) else {
            omitted += 1;
            continue;
        };
        redactor.scrub_json(&mut record);
        match serde_json::to_vec(&record) {
            Ok(encoded) => {
                kept.extend_from_slice(&encoded);
                kept.push(b'\n');
            }
            Err(_) => omitted += 1,
        }
    }
    (kept, omitted)
}

fn closed_record(line: &[u8]) -> Option<Value> {
    let record: Value = serde_json::from_slice(line).ok()?;
    let fields = record.as_object()?;
    (fields.len() <= MAXIMUM_FIELDS
        && fields
            .iter()
            .all(|(name, value)| is_field_name(name) && closed_value(value)))
    .then_some(record)
}

fn closed_value(value: &Value) -> bool {
    match value {
        Value::Null | Value::Bool(_) => true,
        Value::Number(number) => number.is_u64(),
        Value::String(token) => is_token(token),
        Value::Array(_) | Value::Object(_) => false,
    }
}

fn is_token(value: &str) -> bool {
    (1..=MAXIMUM_TOKEN).contains(&value.len())
        && value
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'.' | b'_' | b'-'))
}

fn is_field_name(name: &str) -> bool {
    (1..=MAXIMUM_FIELD_NAME).contains(&name.len())
        && name.as_bytes()[0].is_ascii_lowercase()
        && name
            .bytes()
            .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'_')
}

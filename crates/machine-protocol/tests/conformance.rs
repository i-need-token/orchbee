//! The payload and frame fixtures against the frame decoders and each connection's records.

use std::error::Error;

use orchbee_machine_protocol::{
    Frame, FrameDecoder, FrameError, FrameKind, Gates, Open, Protocol, Record, RecordError, Role,
    decode_frame, hub::Hub, link::Link,
};
use serde::Deserialize;

use crate::support::{self, TestResult};

const VALID: &str = include_str!("../../../schemas/machine/v1/fixtures/valid.json");
const BOUNDARY: &str = include_str!("../../../schemas/machine/v1/fixtures/boundary.json");
const INVALID: &str = include_str!("../../../schemas/machine/v1/fixtures/invalid.json");
const CAPACITY: &str = include_str!("../../../schemas/machine/v1/fixtures/capacity.json");
const CAPACITY_INVALID: &str =
    include_str!("../../../schemas/machine/v1/fixtures/capacity-invalid.json");
const CATALOG_PARTS: &str = include_str!("../../../schemas/machine/v1/fixtures/catalog-parts.json");
const CATALOG_PARTS_INVALID: &str =
    include_str!("../../../schemas/machine/v1/fixtures/catalog-parts-invalid.json");
const NODE: &str = include_str!("../../../schemas/machine/v1/fixtures/node.json");
const NODE_INVALID: &str = include_str!("../../../schemas/machine/v1/fixtures/node-invalid.json");
const SESSIONS: &str = include_str!("../../../schemas/machine/v1/fixtures/sessions.json");
const SESSIONS_INVALID: &str =
    include_str!("../../../schemas/machine/v1/fixtures/sessions-invalid.json");
const INSTALL: &str = include_str!("../../../schemas/machine/v1/fixtures/install.json");
const INSTALL_INVALID: &str =
    include_str!("../../../schemas/machine/v1/fixtures/install-invalid.json");
const FOLLOW: &str = include_str!("../../../schemas/machine/v1/fixtures/follow.json");
const FOLLOW_INVALID: &str =
    include_str!("../../../schemas/machine/v1/fixtures/follow-invalid.json");
const TCP: &str = include_str!("../../../schemas/machine/v1/fixtures/tcp.json");
const TCP_INVALID: &str = include_str!("../../../schemas/machine/v1/fixtures/tcp-invalid.json");
const SSH_OPTIONS: &str = include_str!("../../../schemas/machine/v1/fixtures/ssh-options.json");
const SSH_OPTIONS_INVALID: &str =
    include_str!("../../../schemas/machine/v1/fixtures/ssh-options-invalid.json");

/// The gates a fixture file's cases are decoded with: those of capability `install` for its own
/// files, those of `install` and `follow` for the follow files, those of `tcp` and `ssh-options`
/// for their own files, and none for every other, whose cases hold without them.
const INSTALL_GATES: Gates = Gates {
    install: true,
    follow: false,
    tcp: false,
    ssh_options: false,
};
const FOLLOW_GATES: Gates = Gates {
    install: true,
    follow: true,
    tcp: false,
    ssh_options: false,
};
const TCP_GATES: Gates = Gates {
    install: false,
    follow: false,
    tcp: true,
    ssh_options: false,
};
const SSH_OPTIONS_GATES: Gates = Gates {
    install: false,
    follow: false,
    tcp: false,
    ssh_options: true,
};

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Cases {
    cases: Vec<Case>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Case {
    name: String,
    connection: String,
    direction: String,
    kind: Option<String>,
    payload: Option<String>,
    frame_hex: Option<String>,
    layer: Option<String>,
}

impl Case {
    fn sender(&self) -> Result<Role, Box<dyn Error>> {
        Role::from_name(&self.direction)
            .ok_or_else(|| format!("{}: unknown direction {}", self.name, self.direction).into())
    }

    /// The fixture's bytes: `frameHex` as written, or `payload` framed on channel 0 for a
    /// `message` and channel 1 for every channel kind.
    fn bytes(&self) -> Result<Vec<u8>, Box<dyn Error>> {
        match (&self.frame_hex, &self.kind, &self.payload) {
            (Some(hex), None, None) => support::from_hex(hex),
            (None, Some(kind), Some(payload)) => {
                let kind = FrameKind::from_name(kind)
                    .ok_or_else(|| format!("{}: unknown frame kind {kind}", self.name))?;
                let channel = u32::from(!kind.on_channel_zero());
                Ok(Frame::new(kind, channel, payload.as_bytes().to_vec())
                    .map_err(|error| format!("{}: {error}", self.name))?
                    .encode())
            }
            _ => Err(format!("{}: a case holds frameHex or kind and payload", self.name).into()),
        }
    }
}

fn round_trip<P: Protocol>(case: &Case, gates: Gates) -> TestResult {
    let name = &case.name;
    let bytes = case.bytes()?;
    let frame = decode_frame(&bytes).map_err(|error| format!("{name} must frame: {error}"))?;
    assert_eq!(frame.encode(), bytes, "{name} must re-frame to its bytes");
    let mut decoder = FrameDecoder::new();
    let mut streamed = None;
    for byte in &bytes {
        let (consumed, frame) = decoder.decode(std::slice::from_ref(byte))?;
        assert_eq!(consumed, 1, "{name} must be read one byte at a time");
        streamed = streamed.or(frame);
    }
    assert_eq!(streamed.as_ref(), Some(&frame), "{name} must stream");
    let sender = case.sender()?;
    let record = Record::<P>::decode_gated(sender, &frame, gates)
        .map_err(|error| format!("{name} must decode: {error}"))?;
    let encoded = record
        .encode(frame.channel())
        .map_err(|error| format!("{name} must re-encode: {error}"))?;
    assert_eq!(
        Record::<P>::decode_gated(sender, &encoded, gates),
        Ok(record),
        "{name} must re-encode to an equal value"
    );
    Ok(())
}

#[test]
fn valid_and_boundary_cases_decode_and_re_encode_to_an_equal_value() -> TestResult {
    for (source, gates) in [
        (VALID, Gates::NONE),
        (BOUNDARY, Gates::NONE),
        (CAPACITY, Gates::NONE),
        (CATALOG_PARTS, Gates::NONE),
        (NODE, Gates::NONE),
        (SESSIONS, Gates::NONE),
        (INSTALL, INSTALL_GATES),
        (FOLLOW, FOLLOW_GATES),
        (TCP, TCP_GATES),
        (SSH_OPTIONS, SSH_OPTIONS_GATES),
    ] {
        let fixtures: Cases = serde_json::from_str(source)?;
        assert!(!fixtures.cases.is_empty());
        for case in &fixtures.cases {
            assert_eq!(case.layer, None, "{} carries no layer", case.name);
            match case.connection.as_str() {
                "machine-hub" => round_trip::<Hub>(case, gates)?,
                "machine-link" => round_trip::<Link>(case, gates)?,
                other => return Err(format!("{}: unknown connection {other}", case.name).into()),
            }
        }
    }
    Ok(())
}

fn refuse<P: Protocol>(case: &Case, layer: &str, gates: Gates) -> TestResult {
    let name = &case.name;
    let bytes = case.bytes()?;
    let framed = decode_frame(&bytes);
    if layer == "frame" {
        let Err(error) = framed else {
            return Err(format!("{name} must be refused as a frame").into());
        };
        let mut decoder = FrameDecoder::new();
        let streamed = decoder.decode(&bytes);
        match error {
            FrameError::Truncated => assert!(
                matches!(streamed, Ok((consumed, None)) if consumed == bytes.len()),
                "{name} must leave a stream reader waiting"
            ),
            FrameError::TrailingBytes => assert!(
                matches!(streamed, Ok((consumed, Some(_))) if consumed < bytes.len()),
                "{name} must leave the trailing bytes unread"
            ),
            header => assert_eq!(
                streamed.map(|_| ()),
                Err(header),
                "{name} must be refused by a stream reader at its header"
            ),
        }
        return Ok(());
    }
    let frame = framed.map_err(|error| format!("{name} must frame: {error}"))?;
    let expected = match layer {
        "encoding" => RecordError::Encoding,
        "record" => RecordError::Record,
        other => return Err(format!("{name}: unknown layer {other}").into()),
    };
    assert_eq!(
        Record::<P>::decode_gated(case.sender()?, &frame, gates).err(),
        Some(expected),
        "{name} must be refused by the {layer} layer"
    );
    Ok(())
}

#[test]
fn every_invalid_case_is_refused_by_its_first_layer() -> TestResult {
    for (source, gates) in [
        (INVALID, Gates::NONE),
        (CAPACITY_INVALID, Gates::NONE),
        (CATALOG_PARTS_INVALID, Gates::NONE),
        (NODE_INVALID, Gates::NONE),
        (SESSIONS_INVALID, Gates::NONE),
        (INSTALL_INVALID, INSTALL_GATES),
        (FOLLOW_INVALID, FOLLOW_GATES),
        (TCP_INVALID, TCP_GATES),
        (SSH_OPTIONS_INVALID, SSH_OPTIONS_GATES),
    ] {
        let fixtures: Cases = serde_json::from_str(source)?;
        assert!(!fixtures.cases.is_empty());
        for case in &fixtures.cases {
            let layer = case
                .layer
                .as_deref()
                .ok_or_else(|| format!("{} names its layer", case.name))?;
            match case.connection.as_str() {
                "machine-hub" => refuse::<Hub>(case, layer, gates)?,
                "machine-link" => refuse::<Link>(case, layer, gates)?,
                other => return Err(format!("{}: unknown connection {other}", case.name).into()),
            }
        }
    }
    Ok(())
}

/// Whether `case` decodes, without the gates, as an `open` of a kind this build does not know.
fn unknown_kind<P: Protocol>(case: &Case) -> Result<bool, Box<dyn Error>> {
    let frame = decode_frame(&case.bytes()?)?;
    Ok(matches!(
        Record::<P>::decode_gated(case.sender()?, &frame, Gates::NONE),
        Ok(Record::Open(Open::Unknown { .. }))
    ))
}

#[test]
fn a_tcp_open_without_its_capability_is_an_unknown_kind() -> TestResult {
    let fixtures: Cases = serde_json::from_str(TCP)?;
    for case in fixtures
        .cases
        .iter()
        .filter(|case| case.kind.as_deref() == Some("open"))
    {
        let unknown = match case.connection.as_str() {
            "machine-hub" => unknown_kind::<Hub>(case)?,
            "machine-link" => unknown_kind::<Link>(case)?,
            other => return Err(format!("{}: unknown connection {other}", case.name).into()),
        };
        assert!(
            unknown,
            "{} must be an unknown kind without `tcp`",
            case.name
        );
    }
    Ok(())
}

#[test]
fn ssh_options_without_their_capability_are_an_unknown_member() -> TestResult {
    let fixtures: Cases = serde_json::from_str(SSH_OPTIONS)?;
    for case in &fixtures.cases {
        refuse::<Hub>(case, "record", Gates::NONE)?;
    }
    Ok(())
}

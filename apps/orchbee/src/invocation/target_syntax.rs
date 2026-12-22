//! Target operand syntax: typed identities, compact selectors, and display labels, classified
//! before any live resolution.

use super::{FailureEnvelope, ParseFailure, ParseFailureKind, Resource, Target};

const MAXIMUM_LABEL_SCALARS: usize = 512;

pub(super) const ZERO_IDENTITY: &str = "00000000000000000000000000000000";

fn lowercase_hex(bytes: &[u8]) -> bool {
    bytes
        .iter()
        .all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(byte))
}

pub(super) fn valid_typed_id(value: &str) -> bool {
    value.len() == 32 && lowercase_hex(value.as_bytes())
}

/// Display labels remain literal, but these spellings claim target syntax.
pub(crate) fn label_requires_id(value: &str) -> bool {
    valid_typed_id(value) || claim(value).is_some()
}

/// The resource whose selector syntax `value` claims, whether or not the rest of it is valid.
pub(super) fn claimed_resource(value: &str) -> Option<Resource> {
    claim(value).map(|(resource, _)| resource)
}

/// The resource a token claims by its `<kind>:` and whether a compact identity follows. A leading
/// `@`, which earlier versions printed, always claims. Without it only a `0x` payload does, so a
/// label such as `workspace:main` stays a label.
fn claim(value: &str) -> Option<(Resource, bool)> {
    let marked = value.strip_prefix('@');
    let (kind, payload) = marked.unwrap_or(value).split_once(':')?;
    let resource = Resource::selector_token(kind)?;
    (marked.is_some() || payload.starts_with("0x"))
        .then(|| (resource, valid_selector_identity(payload)))
}

/// Whether `value` is a handle such as `panel:0x9`, whatever it names.
pub(crate) fn names_handle(value: &str) -> bool {
    claim(value).is_some_and(|(_, admitted)| admitted)
}

/// Compact identities have a distinct `0x` marker and all significant digits.
fn valid_selector_identity(payload: &str) -> bool {
    payload.strip_prefix("0x").is_some_and(|hex| {
        (1..=32).contains(&hex.len()) && !hex.starts_with('0') && lowercase_hex(hex.as_bytes())
    })
}

fn valid_label(value: &str) -> bool {
    let scalars = value.chars().count();
    (1..=MAXIMUM_LABEL_SCALARS).contains(&scalars)
}

pub(super) fn target(
    value: String,
    resource: Resource,
    envelope: FailureEnvelope,
) -> Result<Target, ParseFailure> {
    let identifier = |target: String| ParseFailure {
        kind: ParseFailureKind::InvalidIdentifier { resource, target },
        envelope,
        usage: None,
    };
    // A token that claims selector syntax does so wherever it appears: the kind must equal the
    // operand's resource and the payload must be an exact compact identity. Both failures are
    // parse-time `invalid-identifier`. Any other token falls through to the label rule unchanged.
    if let Some((kind, admitted)) = claim(&value) {
        if !admitted || kind != resource {
            return Err(identifier(value));
        }
        let printed = value.strip_prefix('@').map(str::to_owned);
        return Ok(Target::Selector(printed.unwrap_or(value)));
    }
    if valid_typed_id(&value) {
        if value == ZERO_IDENTITY {
            return Err(identifier(value));
        }
        return Ok(Target::Id(value));
    }
    match resource {
        Resource::Panel | Resource::Terminal | Resource::Area | Resource::Content => {
            Err(identifier(value))
        }
        _ if valid_label(&value) => Ok(Target::Label(value)),
        _ => Err(identifier(value)),
    }
}

//! Separates Workbench identity domains and validates canonical nonzero hexadecimal
//! identities, decimal revisions, and the current protocol marker. It neither allocates
//! identities nor establishes revision freshness or permission to change state.

use std::fmt;

use serde::{Deserialize, Deserializer, Serialize, Serializer, de};

const IDENTITY_TEXT_LENGTH: usize = 32;
const ZERO_IDENTITY: &str = "00000000000000000000000000000000";

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum IdentityError {
    InvalidFormat,
    ZeroSentinel,
}

impl fmt::Display for IdentityError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::InvalidFormat => formatter
                .write_str("identity must contain exactly 32 lowercase hexadecimal characters"),
            Self::ZeroSentinel => formatter.write_str("identity must not use the zero sentinel"),
        }
    }
}

impl std::error::Error for IdentityError {}

macro_rules! define_identity {
    ($name:ident) => {
        #[derive(Clone, Debug, Eq, Hash, Ord, PartialEq, PartialOrd, Serialize)]
        #[serde(transparent)]
        pub struct $name(String);

        impl $name {
            pub fn parse(value: &str) -> Result<Self, IdentityError> {
                validate_identity(value)?;
                Ok(Self(value.to_owned()))
            }

            #[must_use]
            pub fn as_str(&self) -> &str {
                &self.0
            }

            /// The owned backing capacity of this identity's buffer — a
            /// read-only accounting surface for retained-ledger budgets.
            /// Parsing, wire shape, and equality never consult it.
            #[must_use]
            pub fn owned_capacity(&self) -> usize {
                self.0.capacity()
            }
        }

        impl<'de> Deserialize<'de> for $name {
            fn deserialize<DeserializerType>(
                deserializer: DeserializerType,
            ) -> Result<Self, DeserializerType::Error>
            where
                DeserializerType: Deserializer<'de>,
            {
                let value = String::deserialize(deserializer)?;
                Self::parse(&value).map_err(de::Error::custom)
            }
        }

        impl fmt::Display for $name {
            fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
                formatter.write_str(self.as_str())
            }
        }
    };
}

define_identity!(SessionId);
define_identity!(WorkbenchClientId);
define_identity!(WorkbenchRequestId);
define_identity!(WorkbenchProjectId);
define_identity!(WorkbenchWorkspaceId);
define_identity!(WorkbenchDirectoryId);
define_identity!(WorkbenchTerminalContextId);
define_identity!(WorkbenchTabGroupId);
define_identity!(WorkbenchTabId);
define_identity!(WorkbenchPanelId);
define_identity!(WorkbenchSplitId);
define_identity!(WorkbenchPanelSlotId);
define_identity!(TerminalPresentationId);
// A Panel's content other than a terminal, which its main terminal's Presentation names instead.
define_identity!(WorkbenchContentId);
// An Area other than an Area of Tabs, whose Terminal Context names it instead.
define_identity!(WorkbenchAreaId);
define_identity!(WorkbenchAreaSplitId);
define_identity!(WorkbenchAreaSlotId);
define_identity!(WorkerId);
// A machine of the Session's own catalog, as the `id` of its record names it.
define_identity!(WorkbenchMachineId);
// A named browser profile of the Session's catalog.
define_identity!(WorkbenchBrowserProfileId);
// A Temporary browser profile instance, which the pages opened from it share and the catalog
// never lists.
define_identity!(WorkbenchTemporaryProfileId);
define_identity!(TerminalId);
// The identity a Session stop is recorded and read under, as `server stop --request-id` names it.
define_identity!(WorkbenchStopId);

impl WorkbenchProjectId {
    /// Whether this is a random Project identity, whose first digit is `8` to `f`: drawn at random
    /// with its top bit set, unique across machines, and out of reach of the counter a Server
    /// allocates every other identity from. Only these identities join Projects of different
    /// Sessions.
    #[must_use]
    pub fn is_random(&self) -> bool {
        self.0
            .as_bytes()
            .first()
            .is_some_and(|digit| matches!(digit, b'8'..=b'9' | b'a'..=b'f'))
    }
}

impl WorkbenchStopId {
    /// The 16 bytes this identity spells, most significant first; never all zero.
    ///
    /// # Panics
    ///
    /// Never: an identity is exactly 32 lowercase hexadecimal digits.
    #[must_use]
    pub fn bytes(&self) -> [u8; 16] {
        u128::from_str_radix(&self.0, 16)
            .expect("a parsed identity is hexadecimal")
            .to_be_bytes()
    }
}

/// Where a level of the Workbench places its terminals: this computer, or a machine of the
/// Session's own catalog through that machine's remote node. On the wire it is `local` or the
/// machine's identity, which never spells `local`.
#[derive(Clone, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
pub enum WorkbenchPlacement {
    Local,
    Machine(WorkbenchMachineId),
}

impl WorkbenchPlacement {
    /// How the wire names this computer.
    pub const LOCAL: &'static str = "local";

    pub fn parse(value: &str) -> Result<Self, IdentityError> {
        if value == Self::LOCAL {
            return Ok(Self::Local);
        }
        WorkbenchMachineId::parse(value).map(Self::Machine)
    }

    /// The placement a machine names, where `None` names this computer.
    #[must_use]
    pub fn of(machine: Option<&WorkbenchMachineId>) -> Self {
        machine.map_or(Self::Local, |machine| Self::Machine(machine.clone()))
    }

    /// The owned backing capacity of the machine identity it names, none for this computer.
    #[must_use]
    pub fn owned_capacity(&self) -> usize {
        match self {
            Self::Local => 0,
            Self::Machine(machine) => machine.owned_capacity(),
        }
    }

    /// The machine it names; `None` for this computer.
    #[must_use]
    pub const fn machine(&self) -> Option<&WorkbenchMachineId> {
        match self {
            Self::Local => None,
            Self::Machine(machine) => Some(machine),
        }
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        match self {
            Self::Local => Self::LOCAL,
            Self::Machine(machine) => machine.as_str(),
        }
    }
}

impl fmt::Display for WorkbenchPlacement {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str(self.as_str())
    }
}

impl Serialize for WorkbenchPlacement {
    fn serialize<SerializerType>(
        &self,
        serializer: SerializerType,
    ) -> Result<SerializerType::Ok, SerializerType::Error>
    where
        SerializerType: Serializer,
    {
        serializer.serialize_str(self.as_str())
    }
}

impl<'de> Deserialize<'de> for WorkbenchPlacement {
    fn deserialize<DeserializerType>(
        deserializer: DeserializerType,
    ) -> Result<Self, DeserializerType::Error>
    where
        DeserializerType: Deserializer<'de>,
    {
        let value = String::deserialize(deserializer)?;
        Self::parse(&value).map_err(de::Error::custom)
    }
}

#[derive(Clone, Copy, Debug, Eq, Ord, PartialEq, PartialOrd)]
pub struct WorkbenchRevision(u64);

impl WorkbenchRevision {
    #[must_use]
    pub const fn new(value: u64) -> Self {
        Self(value)
    }

    pub fn parse(value: &str) -> Result<Self, RevisionError> {
        if value.is_empty()
            || (value.len() > 1 && value.starts_with('0'))
            || !value.bytes().all(|byte| byte.is_ascii_digit())
        {
            return Err(RevisionError);
        }
        let revision = value.parse::<u64>().map_err(|_error| RevisionError)?;
        Ok(Self(revision))
    }

    #[must_use]
    pub const fn value(self) -> u64 {
        self.0
    }
}

impl fmt::Display for WorkbenchRevision {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(formatter, "{}", self.0)
    }
}

impl Serialize for WorkbenchRevision {
    fn serialize<SerializerType>(
        &self,
        serializer: SerializerType,
    ) -> Result<SerializerType::Ok, SerializerType::Error>
    where
        SerializerType: Serializer,
    {
        serializer.serialize_str(&self.to_string())
    }
}

impl<'de> Deserialize<'de> for WorkbenchRevision {
    fn deserialize<DeserializerType>(
        deserializer: DeserializerType,
    ) -> Result<Self, DeserializerType::Error>
    where
        DeserializerType: Deserializer<'de>,
    {
        let value = String::deserialize(deserializer)?;
        Self::parse(&value).map_err(de::Error::custom)
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct RevisionError;

impl fmt::Display for RevisionError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str("revision must be canonical unsigned 64-bit decimal text")
    }
}

impl std::error::Error for RevisionError {}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct ProtocolVersion;

impl Serialize for ProtocolVersion {
    fn serialize<SerializerType>(
        &self,
        serializer: SerializerType,
    ) -> Result<SerializerType::Ok, SerializerType::Error>
    where
        SerializerType: Serializer,
    {
        serializer.serialize_u8(1)
    }
}

impl<'de> Deserialize<'de> for ProtocolVersion {
    fn deserialize<DeserializerType>(
        deserializer: DeserializerType,
    ) -> Result<Self, DeserializerType::Error>
    where
        DeserializerType: Deserializer<'de>,
    {
        // The schema governs decoded numeric value, including JSON 1.0 and 1e0.
        let value = f64::deserialize(deserializer)?;
        if value == 1.0 {
            Ok(Self)
        } else {
            Err(de::Error::custom("unsupported Workbench protocol version"))
        }
    }
}

fn validate_identity(value: &str) -> Result<(), IdentityError> {
    if value.len() != IDENTITY_TEXT_LENGTH
        || !value
            .bytes()
            .all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte))
    {
        return Err(IdentityError::InvalidFormat);
    }
    if value == ZERO_IDENTITY {
        return Err(IdentityError::ZeroSentinel);
    }
    Ok(())
}

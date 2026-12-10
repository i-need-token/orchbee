//! Whether Orchbee keeps a saved machine on this computer's version or asks before it installs
//! anything there: the person's choice and the spelling its record, receipt and every interface's
//! choice carry. The catalog stores it; Settings and `machine set-updates` change it.
// module-layer: values

/// Whether Orchbee keeps the machine on this computer's version, installing it there before this
/// computer moves to it, or asks the person before it installs anything there.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum RemoteInstall {
    Managed,
    Manual,
}

impl RemoteInstall {
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Managed => "managed",
            Self::Manual => "manual",
        }
    }

    /// The value [`Self::as_str`] spells, as the record's top-level member, the receipt and every
    /// interface's choice carry it.
    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "managed" => Some(Self::Managed),
            "manual" => Some(Self::Manual),
            _ => None,
        }
    }
}

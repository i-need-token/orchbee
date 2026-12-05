//! What the TUI shows of remembered login answers: which answers a computer remembers, how long
//! this platform's credential store keeps one, and how a forget ended. `machine_credentials`
//! keeps the store.

// module-layer: values

use orchbee_machine_protocol::hub::QuestionKind;

/// What a remembered answer answers. Only these two kinds are ever remembered.
#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq)]
pub enum SecretKind {
    Password,
    KeyPassphrase,
}

impl SecretKind {
    /// Both kinds, in the order a forget or a removal deletes them.
    pub const ALL: [Self; 2] = [Self::Password, Self::KeyPassphrase];

    /// The kind's name in an item name: `password` or `key-passphrase`.
    pub const fn name(self) -> &'static str {
        match self {
            Self::Password => "password",
            Self::KeyPassphrase => "key-passphrase",
        }
    }

    /// The kind a question's answer is remembered as; `None` for a question whose answer is never
    /// remembered.
    pub const fn of(kind: &QuestionKind) -> Option<Self> {
        match kind {
            QuestionKind::Password => Some(Self::Password),
            QuestionKind::KeyPassphrase => Some(Self::KeyPassphrase),
            _ => None,
        }
    }
}

/// How long this platform's store keeps an answer, or why none is remembered here.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Remembering {
    /// Until the person forgets it or removes the Machine.
    Lasting,
    /// Until this computer restarts: a store held only in memory.
    UntilRestart,
    /// No store can be used in this login, such as a process in an SSH logon.
    Unavailable,
    /// The store can be used, but the `ssh` the machine hub runs is older than OpenSSH 8.5 or names
    /// no release, so no answer is remembered or recalled; saved ones can still be forgotten. The
    /// store itself never answers this; `machine_ssh::remembering` does.
    NeedsNewerSsh,
}

/// How a forget ended, as the picker reports it.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Forgotten {
    Removed,
    NothingSaved,
    Failed,
}

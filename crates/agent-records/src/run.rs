//! The run whose files are read, as its owner's process samples describe it, and how a read that
//! finds no conversation says why.

/// An Agent whose conversation records this crate reads.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Agent {
    ClaudeCode,
    Codex,
    Antigravity,
}

impl Agent {
    /// The canonical Agent provider id.
    #[must_use]
    pub const fn id(self) -> &'static str {
        match self {
            Self::ClaudeCode => "claude-code",
            Self::Codex => "codex",
            Self::Antigravity => "antigravity",
        }
    }

    /// The Agent a canonical provider id names, if its records are read here.
    #[must_use]
    pub fn from_id(id: &str) -> Option<Self> {
        [Self::ClaudeCode, Self::Codex, Self::Antigravity]
            .into_iter()
            .find(|agent| agent.id() == id)
    }
}

/// One process: its pid and its creation time in sample row units, 100 ns since 1601, which defeats
/// pid reuse.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct RunAnchor {
    pub pid: u32,
    pub created: u64,
}

/// What finding a run's conversation needs of the run.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct Run<'a> {
    pub anchor: RunAnchor,
    /// The run and the processes descending from it in its latest sample, the run first.
    pub processes: &'a [RunAnchor],
    /// The run's own current directory in its latest sample, if read.
    pub directory: Option<&'a str>,
    /// The conversation its own command line names, if any.
    pub named: Option<&'a str>,
    /// Whether another run of the same Agent on this machine has the same directory.
    pub shared_directory: bool,
}

/// Why no conversation is named as a run's, or no record of it.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Unnamed {
    /// Nothing tells which conversation the run holds.
    NotFound,
    /// The conversation has no record yet.
    NotStarted,
    /// Another run of the Agent has the same directory, and nothing tells the two apart.
    SharedDirectory,
}

/// Whether `id` is a conversation id as these Agents write one: 8-4-4-4-12 hex digits in either
/// case, so it names no other folder as a path's part.
#[must_use]
pub fn is_conversation_id(id: &str) -> bool {
    id.len() == 36
        && id.bytes().enumerate().all(|(index, byte)| match index {
            8 | 13 | 18 | 23 => byte == b'-',
            _ => byte.is_ascii_hexdigit(),
        })
}

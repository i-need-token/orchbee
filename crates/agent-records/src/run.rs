//! The run whose files are read, as its owner's process samples describe it, and how a read that
//! finds no conversation says why.

use orchbee_workbench_protocol::{
    AgentConversationName, AgentConversationProvider, MAXIMUM_AGENT_CONVERSATION_ID_BYTES,
};
use serde::{Deserialize, Serialize};

/// An Agent whose own files name the conversation a run of it holds.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Agent {
    ClaudeCode,
    Codex,
    Antigravity,
    Grok,
    #[serde(rename = "opencode")]
    OpenCode,
    Kilo,
    Mimo,
    #[serde(rename = "qodercli")]
    QoderCli,
    Droid,
    Kimi,
    Pi,
    Omp,
    Gemini,
    #[serde(rename = "github-copilot")]
    GitHubCopilot,
    QwenCode,
    Cline,
    MinimaxCode,
    Amp,
    #[serde(rename = "atomcode")]
    AtomCode,
    #[serde(rename = "codebuddy")]
    CodeBuddy,
    CommandCode,
    Cursor,
    #[serde(rename = "deveco")]
    DevEco,
    Devin,
    Doubao,
    Hermes,
    #[serde(rename = "jcode")]
    JCode,
    Kiro,
    Letta,
    Maki,
    Mastracode,
    #[serde(rename = "mothx")]
    MothX,
    Muse,
    #[serde(rename = "openclaw")]
    OpenClaw,
    PrimeAgent,
    Reasonix,
    Snow,
}

impl Agent {
    pub(crate) const ALL: [Self; 37] = [
        Self::ClaudeCode,
        Self::Codex,
        Self::Antigravity,
        Self::Grok,
        Self::OpenCode,
        Self::Kilo,
        Self::Mimo,
        Self::QoderCli,
        Self::Droid,
        Self::Kimi,
        Self::Pi,
        Self::Omp,
        Self::Gemini,
        Self::GitHubCopilot,
        Self::QwenCode,
        Self::Cline,
        Self::MinimaxCode,
        Self::Amp,
        Self::AtomCode,
        Self::CodeBuddy,
        Self::CommandCode,
        Self::Cursor,
        Self::DevEco,
        Self::Devin,
        Self::Doubao,
        Self::Hermes,
        Self::JCode,
        Self::Kiro,
        Self::Letta,
        Self::Maki,
        Self::Mastracode,
        Self::MothX,
        Self::Muse,
        Self::OpenClaw,
        Self::PrimeAgent,
        Self::Reasonix,
        Self::Snow,
    ];

    /// The canonical Agent provider id.
    #[must_use]
    pub const fn id(self) -> &'static str {
        match self {
            Self::ClaudeCode => "claude-code",
            Self::Codex => "codex",
            Self::Antigravity => "antigravity",
            Self::Grok => "grok",
            Self::OpenCode => "opencode",
            Self::Kilo => "kilo",
            Self::Mimo => "mimo",
            Self::QoderCli => "qodercli",
            Self::Droid => "droid",
            Self::Kimi => "kimi",
            Self::Pi => "pi",
            Self::Omp => "omp",
            Self::Gemini => "gemini",
            Self::GitHubCopilot => "github-copilot",
            Self::QwenCode => "qwen-code",
            Self::Cline => "cline",
            Self::MinimaxCode => "minimax-code",
            Self::Amp => "amp",
            Self::AtomCode => "atomcode",
            Self::CodeBuddy => "codebuddy",
            Self::CommandCode => "command-code",
            Self::Cursor => "cursor",
            Self::DevEco => "deveco",
            Self::Devin => "devin",
            Self::Doubao => "doubao",
            Self::Hermes => "hermes",
            Self::JCode => "jcode",
            Self::Kiro => "kiro",
            Self::Letta => "letta",
            Self::Maki => "maki",
            Self::Mastracode => "mastracode",
            Self::MothX => "mothx",
            Self::Muse => "muse",
            Self::OpenClaw => "openclaw",
            Self::PrimeAgent => "prime-agent",
            Self::Reasonix => "reasonix",
            Self::Snow => "snow",
        }
    }

    /// The Agent a canonical provider id names, if its files are read here.
    #[must_use]
    pub fn from_id(id: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|agent| agent.id() == id)
    }

    /// The Agent whose conversations `provider` names.
    #[must_use]
    pub const fn of(provider: AgentConversationProvider) -> Self {
        match provider {
            AgentConversationProvider::ClaudeCode => Self::ClaudeCode,
            AgentConversationProvider::Codex => Self::Codex,
            AgentConversationProvider::Antigravity => Self::Antigravity,
        }
    }

    /// The Agent as the records of its conversations name it, where this crate reads those too.
    #[must_use]
    pub const fn recorded(self) -> Option<AgentConversationProvider> {
        match self {
            Self::ClaudeCode => Some(AgentConversationProvider::ClaudeCode),
            Self::Codex => Some(AgentConversationProvider::Codex),
            Self::Antigravity => Some(AgentConversationProvider::Antigravity),
            _ => None,
        }
    }
}

/// One process: its pid and its creation time in sample row units, 100 ns since 1601, which defeats
/// pid reuse.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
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

/// The conversation a run was found in.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Found {
    pub conversation: AgentConversationName,
    /// Another Antigravity had it open first and holds its lock, so no file tells that this run is in
    /// it.
    pub shared: bool,
}

impl Found {
    /// In the Antigravity conversation `id`, which another one had open first.
    #[must_use]
    pub fn shared(id: &str) -> Self {
        Self {
            conversation: AgentConversationName {
                provider: AgentConversationProvider::Antigravity,
                conversation_id: id.to_owned(),
            },
            shared: true,
        }
    }
}

/// A run with what its owner knows of it beside: what it takes to tell which conversation it is in.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RunProbe {
    pub agent: Agent,
    pub anchor: RunAnchor,
    /// The run and the processes descending from it in its latest sample, the run first.
    pub processes: Vec<RunAnchor>,
    /// The process that started the run, as that sample names it.
    pub parent: Option<u32>,
    /// The run's own current directory in its latest sample, if read.
    pub directory: Option<String>,
    /// The conversation its own command line names, if any.
    pub named: Option<String>,
    /// The conversation it comes back to and was not seen in yet, if a resume started it.
    pub returns: Option<AgentConversationName>,
    /// The conversation it was last found in, if any.
    pub found: Option<Found>,
    /// Whether another run of the same Agent on its machine has the same directory.
    pub shared_directory: bool,
    /// The processes of the other runs of the same Agent on its machine.
    pub others: Vec<RunAnchor>,
}

impl RunProbe {
    /// The run alone.
    pub(crate) fn run(&self) -> Run<'_> {
        Run {
            anchor: self.anchor,
            processes: &self.processes,
            directory: self.directory.as_deref(),
            named: self.named.as_deref(),
            shared_directory: self.shared_directory,
        }
    }
}

/// Why no conversation is named as a run's, or no record of it.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Unnamed {
    /// Nothing tells which conversation the run holds.
    NotFound,
    /// The conversation has no record yet.
    NotStarted,
    /// Another run of the Agent has the same directory, and nothing tells the two apart.
    SharedDirectory,
}

/// Whether `id` is a conversation identity a Client can be told, which names no other folder as a
/// path's part.
pub(crate) fn identity(id: &str) -> bool {
    (1..=MAXIMUM_AGENT_CONVERSATION_ID_BYTES).contains(&id.len())
        && id
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_')
}

/// Whether `id` is a conversation id as most of these Agents write one: 8-4-4-4-12 hex digits in either
/// case, so it names no other folder as a path's part.
pub(crate) fn is_conversation_id(id: &str) -> bool {
    id.len() == 36
        && id.bytes().enumerate().all(|(index, byte)| match index {
            8 | 13 | 18 | 23 => byte == b'-',
            _ => byte.is_ascii_hexdigit(),
        })
}

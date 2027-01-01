//! Retained per-Presentation Agent session references: the closed table of resumable providers,
//! the native session id format, and their whole-document validation and capture. Selecting a live
//! reference from observations belongs to the Session, and delivering a resume belongs to the
//! restore runtime. Beside the id a reference keeps only the run's own carried options, as inert
//! tokens a resume types after its own, and the configuration directory its Agent used; it never
//! carries a program, a prompt or other command text.
use super::directories::{StoredDirectory, members};
use super::{WorkbenchAuthority, WorkbenchCheckpointError as Error};
use orchbee_agent_observation_protocol::AgentProviderId;
use orchbee_workbench_protocol::{
    AgentNotResumedReason, PresentationAgentNotResumed, PresentationBinding, Snapshot,
    TerminalPresentationId, WorkbenchDirectoryPath, WorkerId,
};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

/// A provider whose native session a restart may resume. The table is closed: a provider joins it
/// only when its resume form is source-verified or documented, the id is bound to a value-taking
/// option or a resume subcommand, a strict validator below admits only inert ids, and a wrong or
/// stale id can only fail or open an empty or new session. Each spelling is the provider's native
/// process id and, for every provider with a hook adapter, its hook-contract provider id.
#[derive(Clone, Copy, Debug, Eq, Hash, Ord, PartialEq, PartialOrd, Serialize, Deserialize)]
pub enum AgentResumeProvider {
    #[serde(rename = "claude-code")]
    ClaudeCode,
    #[serde(rename = "codex")]
    Codex,
    #[serde(rename = "grok")]
    Grok,
    #[serde(rename = "opencode")]
    OpenCode,
    #[serde(rename = "kilo")]
    Kilo,
    #[serde(rename = "mimo")]
    Mimo,
    #[serde(rename = "cursor")]
    Cursor,
    #[serde(rename = "qodercli")]
    QoderCli,
    #[serde(rename = "antigravity")]
    Antigravity,
    #[serde(rename = "droid")]
    Droid,
    #[serde(rename = "kimi")]
    Kimi,
    #[serde(rename = "letta")]
    Letta,
    #[serde(rename = "devin")]
    Devin,
    #[serde(rename = "hermes")]
    Hermes,
    #[serde(rename = "pi")]
    Pi,
    #[serde(rename = "omp")]
    Omp,
    #[serde(rename = "gemini")]
    Gemini,
    #[serde(rename = "github-copilot")]
    GitHubCopilot,
    #[serde(rename = "qwen-code")]
    QwenCode,
    #[serde(rename = "cline")]
    Cline,
    #[serde(rename = "minimax-code")]
    MinimaxCode,
    #[serde(rename = "mastracode")]
    Mastracode,
    #[serde(rename = "kiro")]
    Kiro,
    #[serde(rename = "amp")]
    Amp,
    #[serde(rename = "maki")]
    Maki,
    #[serde(rename = "muse")]
    Muse,
    #[serde(rename = "atomcode")]
    AtomCode,
    #[serde(rename = "codebuddy")]
    CodeBuddy,
    #[serde(rename = "command-code")]
    CommandCode,
    #[serde(rename = "deveco")]
    DevEco,
    #[serde(rename = "reasonix")]
    Reasonix,
    #[serde(rename = "snow")]
    Snow,
    #[serde(rename = "mothx")]
    Mothx,
    #[serde(rename = "jcode")]
    Jcode,
    #[serde(rename = "openclaw")]
    OpenClaw,
    #[serde(rename = "prime-agent")]
    PrimeAgent,
    #[serde(rename = "doubao")]
    Doubao,
}

impl AgentResumeProvider {
    /// Every resumable provider.
    pub const ALL: [Self; 37] = [
        Self::ClaudeCode,
        Self::Codex,
        Self::Grok,
        Self::OpenCode,
        Self::Kilo,
        Self::Mimo,
        Self::Cursor,
        Self::QoderCli,
        Self::Antigravity,
        Self::Droid,
        Self::Kimi,
        Self::Letta,
        Self::Devin,
        Self::Hermes,
        Self::Pi,
        Self::Omp,
        Self::Gemini,
        Self::GitHubCopilot,
        Self::QwenCode,
        Self::Cline,
        Self::MinimaxCode,
        Self::Mastracode,
        Self::Kiro,
        Self::Amp,
        Self::Maki,
        Self::Muse,
        Self::AtomCode,
        Self::CodeBuddy,
        Self::CommandCode,
        Self::DevEco,
        Self::Reasonix,
        Self::Snow,
        Self::Mothx,
        Self::Jcode,
        Self::OpenClaw,
        Self::PrimeAgent,
        Self::Doubao,
    ];

    /// Maps a canonical Agent provider id onto the table; any other provider has no row.
    #[must_use]
    pub fn from_provider_id(provider_id: &str) -> Option<Self> {
        Self::ALL
            .into_iter()
            .find(|provider| provider.provider_id() == provider_id)
    }

    /// The canonical Agent provider id, identical to the checkpoint spelling.
    #[must_use]
    pub const fn provider_id(self) -> &'static str {
        match self {
            Self::ClaudeCode => "claude-code",
            Self::Codex => "codex",
            Self::Grok => "grok",
            Self::OpenCode => "opencode",
            Self::Kilo => "kilo",
            Self::Mimo => "mimo",
            Self::Cursor => "cursor",
            Self::QoderCli => "qodercli",
            Self::Antigravity => "antigravity",
            Self::Droid => "droid",
            Self::Kimi => "kimi",
            Self::Letta => "letta",
            Self::Devin => "devin",
            Self::Hermes => "hermes",
            Self::Pi => "pi",
            Self::Omp => "omp",
            Self::Gemini => "gemini",
            Self::GitHubCopilot => "github-copilot",
            Self::QwenCode => "qwen-code",
            Self::Cline => "cline",
            Self::MinimaxCode => "minimax-code",
            Self::Mastracode => "mastracode",
            Self::Kiro => "kiro",
            Self::Amp => "amp",
            Self::Maki => "maki",
            Self::Muse => "muse",
            Self::AtomCode => "atomcode",
            Self::CodeBuddy => "codebuddy",
            Self::CommandCode => "command-code",
            Self::DevEco => "deveco",
            Self::Reasonix => "reasonix",
            Self::Snow => "snow",
            Self::Mothx => "mothx",
            Self::Jcode => "jcode",
            Self::OpenClaw => "openclaw",
            Self::PrimeAgent => "prime-agent",
            Self::Doubao => "doubao",
        }
    }
}

/// At most this many carried tokens, and this many bytes in all.
const MAXIMUM_ARGUMENTS: usize = 32;
const MAXIMUM_ARGUMENT_BYTES: usize = 1024;

/// One admitted native session reference. The id is kept verbatim and is valid for its provider:
/// every accepted id is inert in PowerShell argument mode and in cmd, and none begins with `-`.
/// The carried options are the options the run that held the session was started with, which a
/// resume types again after the id; each passes [`Self::valid_arguments`]. The configuration
/// directory is the one a person gave that run in the place of its Agent's usual one, which holds
/// its account, its settings and mostly its sessions.
#[derive(Clone, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
pub struct RetainedAgentSession {
    provider: AgentResumeProvider,
    session_id: String,
    arguments: Vec<String>,
    config_directory: Option<WorkbenchDirectoryPath>,
}

impl RetainedAgentSession {
    /// Admits `session_id` only when it is valid for `provider`; any other text has no reference.
    #[must_use]
    pub fn new(provider: AgentResumeProvider, session_id: &str) -> Option<Self> {
        valid_id(provider, session_id).then(|| Self {
            provider,
            session_id: session_id.to_owned(),
            arguments: Vec::new(),
            config_directory: None,
        })
    }

    /// The same reference carrying `arguments`, or carrying none when they are not
    /// [valid](Self::valid_arguments).
    #[must_use]
    pub fn with_arguments(mut self, arguments: Vec<String>) -> Self {
        self.arguments = if Self::valid_arguments(&arguments) {
            arguments
        } else {
            Vec::new()
        };
        self
    }

    /// The same reference of a run that used the configuration directory `directory`, or with none
    /// its Agent's usual one.
    #[must_use]
    pub fn in_config_directory(mut self, directory: Option<WorkbenchDirectoryPath>) -> Self {
        self.config_directory = directory;
        self
    }

    /// The configuration directory a resume has to name to the Agent, if any.
    #[must_use]
    pub const fn config_directory(&self) -> Option<&WorkbenchDirectoryPath> {
        self.config_directory.as_ref()
    }

    /// The carried options a resume types after its own tokens; empty when none.
    #[must_use]
    pub fn arguments(&self) -> &[String] {
        &self.arguments
    }

    /// Whether every carried token is inert as typed: non-empty, built only from ASCII letters,
    /// digits and `_ - = : / \ . + ,`, which no shell a resume types into expands or splits, and
    /// within the bounds above. A resume types each token as one word after its own.
    #[must_use]
    pub fn valid_arguments(arguments: &[String]) -> bool {
        arguments.len() <= MAXIMUM_ARGUMENTS
            && arguments.iter().map(String::len).sum::<usize>() <= MAXIMUM_ARGUMENT_BYTES
            && arguments.iter().all(|token| {
                !token.is_empty()
                    && token.bytes().all(|byte| {
                        byte.is_ascii_alphanumeric()
                            || matches!(
                                byte,
                                b'_' | b'-' | b'=' | b':' | b'/' | b'\\' | b'.' | b'+' | b','
                            )
                    })
            })
    }

    /// The `(provider, id)` pair no two retained rows share.
    fn key(&self) -> (AgentResumeProvider, &str) {
        (self.provider, &self.session_id)
    }

    #[must_use]
    pub fn provider(&self) -> AgentResumeProvider {
        self.provider
    }

    /// The provider's native session id. It is private: it never reaches the wire, logs or notices.
    #[must_use]
    pub fn session_id(&self) -> &str {
        &self.session_id
    }
}

/// Whether `id` is a native session id in `provider`'s own grammar. Every grammar admits only ASCII
/// letters, digits, `_` and `-`, plus the `.` of Reasonix's, and the `:` of OpenClaw's and of Letta's
/// stored default-conversation key, which is split before it is typed; none admits a leading `-`.
/// Case is kept verbatim, never folded.
fn valid_id(provider: AgentResumeProvider, id: &str) -> bool {
    use AgentResumeProvider as P;
    match provider {
        P::ClaudeCode
        | P::Codex
        | P::Grok
        | P::Cursor
        | P::QoderCli
        | P::Antigravity
        | P::Droid
        | P::Pi
        | P::Omp
        | P::Gemini
        | P::GitHubCopilot
        | P::QwenCode
        | P::Mastracode
        | P::Muse
        | P::CodeBuddy
        | P::CommandCode
        | P::PrimeAgent => hyphenated_uuid(id),
        P::AtomCode | P::Snow => uuid_v4(id),
        P::Amp => id.strip_prefix("T-").is_some_and(hyphenated_uuid),
        P::Kiro => hyphenated_uuid(id.strip_prefix("sess_").unwrap_or(id)),
        P::OpenCode | P::Kilo | P::Mimo | P::DevEco => opencode_session(id),
        P::Kimi => id.strip_prefix("session_").is_some_and(uuid_v4),
        P::Letta => letta_conversation(id),
        P::Devin => devin_session(id),
        P::Hermes => hermes_session(id),
        P::Cline => cline_session(id),
        P::MinimaxCode => minimax_session(id),
        P::Maki => maki_session(id),
        P::Mothx => id.len() == 16 && lower_hex(id),
        P::Reasonix => reasonix_session(id),
        P::Jcode => jcode_session(id),
        P::OpenClaw => openclaw_session(id),
        P::Doubao => doubao_conversation(id),
    }
}

/// 8-4-4-4-12 hex digits in either case.
fn hyphenated_uuid(value: &str) -> bool {
    value.len() == 36
        && value.bytes().enumerate().all(|(index, byte)| match index {
            8 | 13 | 18 | 23 => byte == b'-',
            _ => byte.is_ascii_hexdigit(),
        })
}

/// A hyphenated UUID of version 4 and the RFC variant.
fn uuid_v4(value: &str) -> bool {
    hyphenated_uuid(value)
        && value.as_bytes()[14] == b'4'
        && matches!(
            value.as_bytes()[19],
            b'8' | b'9' | b'a' | b'b' | b'A' | b'B'
        )
}

fn lower_hex(value: &str) -> bool {
    value
        .bytes()
        .all(|byte| matches!(byte, b'0'..=b'9' | b'a'..=b'f'))
}

/// `ses_`, 12 lowercase hex digits, then 14 ASCII letters or digits.
fn opencode_session(value: &str) -> bool {
    value.strip_prefix("ses_").is_some_and(|rest| {
        rest.len() == 26
            && rest.is_ascii()
            && lower_hex(&rest[..12])
            && rest[12..].bytes().all(|byte| byte.is_ascii_alphanumeric())
    })
}

/// A conversation, `conv-U`, `local-conv-U` or `local-conv-` and a number, or an agent's default
/// conversation, `default:agent-U` or `default:agent-local-U`.
fn letta_conversation(value: &str) -> bool {
    if let Some(number) = value.strip_prefix("local-conv-")
        && (1..=9).contains(&number.len())
    {
        return number.bytes().all(|byte| byte.is_ascii_digit());
    }
    let conversation = value
        .strip_prefix("local-")
        .unwrap_or(value)
        .strip_prefix("conv-");
    let agent = value
        .strip_prefix("default:agent-")
        .map(|rest| rest.strip_prefix("local-").unwrap_or(rest));
    conversation.or(agent).is_some_and(hyphenated_uuid)
}

/// One to eight ASCII alphanumeric runs joined by single hyphens, at most 64 characters.
fn devin_session(value: &str) -> bool {
    value.len() <= 64
        && value.split('-').count() <= 8
        && value
            .split('-')
            .all(|run| !run.is_empty() && run.bytes().all(|byte| byte.is_ascii_alphanumeric()))
}

/// `YYYYMMDD_HHMMSS_` and 6 to 12 lowercase hex digits, or `local-` and 64 lowercase hex digits.
fn hermes_session(value: &str) -> bool {
    if let Some(digest) = value.strip_prefix("local-") {
        return digest.len() == 64 && lower_hex(digest);
    }
    let digits =
        |text: &str, len: usize| text.len() == len && text.bytes().all(|b| b.is_ascii_digit());
    let mut parts = value.split('_');
    matches!(
        (parts.next(), parts.next(), parts.next(), parts.next()),
        (Some(date), Some(time), Some(suffix), None)
            if digits(date, 8) && digits(time, 6) && (6..=12).contains(&suffix.len()) && lower_hex(suffix)
    )
}

/// 13 decimal digits, `_`, then 5 lowercase letters or digits.
fn cline_session(value: &str) -> bool {
    value.len() == 19
        && value.bytes().enumerate().all(|(index, byte)| match index {
            0..13 => byte.is_ascii_digit(),
            13 => byte == b'_',
            _ => byte.is_ascii_digit() || byte.is_ascii_lowercase(),
        })
}

/// A number that fits 64 bits.
fn doubao_conversation(value: &str) -> bool {
    !value.starts_with(['0', '+']) && value.parse::<u64>().is_ok()
}

/// A UUID in base58, which has no `0`, `I`, `O` and `l`.
fn maki_session(value: &str) -> bool {
    (21..=22).contains(&value.len())
        && (value.bytes())
            .all(|byte| byte.is_ascii_alphanumeric() && !matches!(byte, b'0' | b'I' | b'O' | b'l'))
}

/// `YYYYMMDD-HHMMSS.` and 9 digits, `-`, then the model's name of letters, digits, `.`, `_` and `-`.
fn reasonix_session(value: &str) -> bool {
    let form = b"dddddddd-dddddd.ddddddddd-";
    value.len() <= 128
        && value.len() > form.len()
        && value
            .bytes()
            .enumerate()
            .all(|(index, byte)| match form.get(index) {
                Some(b'd') => byte.is_ascii_digit(),
                Some(fixed) => byte == *fixed,
                None => byte.is_ascii_alphanumeric() || matches!(byte, b'.' | b'_' | b'-'),
            })
}

/// `session_`, a name of letters, digits and `-`, `_` and its milliseconds, `_` and hex digits.
fn jcode_session(value: &str) -> bool {
    let named = |name: &str| {
        !name.is_empty()
            && name
                .bytes()
                .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-')
    };
    let mut parts = value.split('_');
    matches!(
        (parts.next(), parts.next(), parts.next(), parts.next(), parts.next()),
        (Some("session"), Some(name), Some(time), Some(suffix), None)
            if value.len() <= 128
                && named(name)
                && time.len() >= 10
                && time.bytes().all(|byte| byte.is_ascii_digit())
                && !suffix.is_empty()
                && lower_hex(suffix)
    )
}

/// `agent:`, the agent's name, `:`, then the session's own name, which may have several parts.
fn openclaw_session(value: &str) -> bool {
    let part = |part: &str| {
        !part.is_empty()
            && (part.bytes())
                .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'.' | b'_' | b'-'))
    };
    let mut parts = value.split(':');
    value.len() <= 128
        && parts.next() == Some("agent")
        && value.split(':').count() >= 3
        && parts.all(part)
}

/// `mvs_`, then 32 lowercase hex digits.
fn minimax_session(value: &str) -> bool {
    value
        .strip_prefix("mvs_")
        .is_some_and(|digits| digits.len() == 32 && lower_hex(digits))
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct StoredAgentSession {
    presentation_id: TerminalPresentationId,
    provider: AgentResumeProvider,
    session_id: String,
    /// Written only when there are carried options; an omitted list carries none.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    arguments: Vec<String>,
    /// Written only for a run that used another than its Agent's usual one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    config_directory: Option<WorkbenchDirectoryPath>,
}

/// Admits the whole list or rejects the document: every row names a distinct member Presentation
/// that also has a directory row, a valid id, valid carried options and a distinct
/// `(provider, sessionId)`.
pub(super) fn validate(
    rows: &[StoredAgentSession],
    snapshot: &Snapshot,
    directories: &[StoredDirectory],
) -> Result<BTreeMap<TerminalPresentationId, RetainedAgentSession>, Error> {
    let retained = members(snapshot);
    let directories = directory_rows(directories);
    let mut admitted = BTreeMap::new();
    let mut sessions = BTreeSet::new();
    for row in rows {
        if !RetainedAgentSession::valid_arguments(&row.arguments) {
            return Err(Error::InvalidAgentSession);
        }
        let session = RetainedAgentSession::new(row.provider, &row.session_id)
            .ok_or(Error::InvalidAgentSession)?
            .with_arguments(row.arguments.clone())
            .in_config_directory(row.config_directory.clone());
        if !retained.contains_key(&row.presentation_id)
            || !directories.contains(&row.presentation_id)
            || !sessions.insert((session.provider, session.session_id.clone()))
            || admitted
                .insert(row.presentation_id.clone(), session)
                .is_some()
        {
            return Err(Error::InvalidAgentSession);
        }
    }
    Ok(admitted)
}

/// `observed = None` means recording is off and writes no rows, pending ones included. Otherwise
/// each member takes its live reference, which only terminals of the Session's own Workers,
/// `served`, can have, else its pending restart reference, and is written only when the same
/// checkpoint has its directory row; the first member in capture order keeps a shared
/// `(provider, sessionId)`.
pub(super) fn capture(
    authority: &WorkbenchAuthority,
    served: impl Fn(&WorkerId) -> bool,
    observed: Option<&[(PresentationBinding, RetainedAgentSession)]>,
    directories: &[StoredDirectory],
) -> Result<Vec<StoredAgentSession>, Error> {
    let Some(observed) = observed else {
        return Ok(Vec::new());
    };
    let retained = members(authority.snapshot());
    let mut live = BTreeMap::new();
    for (binding, session) in observed {
        let terminal = (binding.worker_id.clone(), binding.terminal_id.clone());
        if !served(&binding.worker_id)
            || !retained.values().any(|b| b.as_ref() == Some(binding))
            || live.insert(terminal, session).is_some()
        {
            return Err(Error::InvalidAgentSession);
        }
    }
    let directories = directory_rows(directories);
    let mut sessions = BTreeSet::new();
    Ok(retained
        .into_iter()
        .filter(|(id, _)| directories.contains(id))
        .filter_map(|(id, binding)| {
            let session = binding
                .as_ref()
                .and_then(|b| {
                    live.get(&(b.worker_id.clone(), b.terminal_id.clone()))
                        .copied()
                })
                .or_else(|| authority.restart_agent_sessions.get(&id))?;
            sessions.insert(session.key()).then(|| StoredAgentSession {
                presentation_id: id,
                provider: session.provider,
                session_id: session.session_id.clone(),
                arguments: session.arguments.clone(),
                config_directory: session.config_directory.clone(),
            })
        })
        .collect())
}

fn directory_rows(directories: &[StoredDirectory]) -> BTreeSet<&TerminalPresentationId> {
    directories.iter().map(|row| &row.presentation_id).collect()
}

impl WorkbenchAuthority {
    /// The restart reference still pending for this Presentation, if any.
    #[must_use]
    pub fn pending_agent_session(
        &self,
        presentation_id: &TerminalPresentationId,
    ) -> Option<&RetainedAgentSession> {
        self.restart_agent_sessions.get(presentation_id)
    }

    /// Consumes the pending restart reference so later captures no longer carry it. Taking it
    /// never changes the Workbench revision.
    pub fn take_pending_agent_session(
        &mut self,
        presentation_id: &TerminalPresentationId,
    ) -> Option<RetainedAgentSession> {
        self.restart_agent_sessions.remove(presentation_id)
    }

    /// Puts back a reference a delivery took when the Host then typed nothing, so later attempts
    /// and captures see it again. A slot that holds a reference keeps it. Never changes the
    /// Workbench revision.
    pub fn return_pending_agent_session(
        &mut self,
        presentation_id: &TerminalPresentationId,
        session: RetainedAgentSession,
    ) {
        self.restart_agent_sessions
            .entry(presentation_id.clone())
            .or_insert(session);
    }

    /// Consumes the pending reference and publishes, in exactly one revision on the Presentation
    /// still bound as `binding`, that its resume typed nothing for `reason` at `at` Unix
    /// milliseconds. The fact names the provider only. Returns whether a fact was published;
    /// nothing later clears it except a rebinding, a removal or the end of this Server lifetime.
    pub fn give_up_agent_resume(
        &mut self,
        presentation_id: &TerminalPresentationId,
        binding: Option<&PresentationBinding>,
        reason: AgentNotResumedReason,
        at: u64,
    ) -> bool {
        let Some(session) = self.restart_agent_sessions.remove(presentation_id) else {
            return false;
        };
        let (Some(binding), Ok(provider_id)) = (
            binding,
            AgentProviderId::parse(session.provider().provider_id()),
        ) else {
            return false;
        };
        let fact = PresentationAgentNotResumed {
            at,
            provider_id,
            reason,
        };
        self.commit_presentation_fact(presentation_id, binding, |presentation| {
            presentation.agent_not_resumed = Some(Box::new(fact));
            true
        })
    }
}

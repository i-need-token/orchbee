//! Recognized interactive Agent identities and their canonical command names. The startable
//! catalog itself lives in `orchbee-agent-observation-protocol`, which the Server reads too.

// module-layer: values

pub use orchbee_agent_observation_protocol::STARTABLE_AGENT_PROVIDER_IDS as CANONICAL_IDS;
pub use orchbee_agent_observation_protocol::normalize_agent_report_label as reported_label;
use orchbee_agent_observation_protocol::{AgentReportProvider, StartableAgent};

/// Exact canonical provider ID; aliases, report labels, and process names stay absent.
pub fn provider(canonical: &str) -> Option<&'static str> {
    AgentReportProvider::from_native_provider_id(canonical)
        .map(AgentReportProvider::native_provider_id)
}

/// Only canonical identities select a command; aliases remain read-only recognition.
pub fn executable(canonical: &str) -> Option<&'static str> {
    StartableAgent::parse(canonical).map(StartableAgent::executable)
}

/// The command of the provider's other edition, such as Qoder CLI's for China.
pub fn other_edition(canonical: &str) -> Option<&'static str> {
    StartableAgent::parse(canonical).and_then(StartableAgent::other_edition)
}

/// The fixed arguments that open a provider's interactive session when its bare command does
/// not, such as OpenClaw's `chat`; caller arguments follow them.
pub fn launch_arguments(canonical: &str) -> &'static [&'static str] {
    StartableAgent::parse(canonical).map_or(&[], StartableAgent::launch_arguments)
}

/// The option through which a provider opens a new conversation under an id its caller chose,
/// for the providers that document one. An Agent start passes it a fresh id after the fixed
/// arguments unless the caller's own arguments already choose a conversation; the Session reads
/// that id back from the Agent process's command line, so it is stored nowhere else.
pub fn launch_session_option(canonical: &str) -> Option<&'static str> {
    StartableAgent::parse(canonical).and_then(StartableAgent::session_option)
}

/// Whether the caller's arguments already choose a conversation for a provider with a launch
/// session option: an id, a resume, a continue of the latest one, a fork, or none at all. Options
/// match before `=`, and nothing after `--` is an option.
pub fn chooses_session(canonical: &str, args: &[String]) -> bool {
    StartableAgent::parse(canonical).is_some_and(|agent| agent.chooses_session(args))
}

/// One startable provider as a person chooses it: the canonical id a start and the CLI take, the
/// product name every list shows, and the command a start sends.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct ProviderChoice {
    pub id: &'static str,
    pub product: &'static str,
    pub command: &'static str,
    /// Whether finding `command` on PATH says the provider is installed
    /// ([`StartableAgent::checkable`]). The catalog skips the search-path lookup for generic
    /// commands such as `snow`.
    pub checkable: bool,
}

/// Every startable provider in the catalog's stable order.
pub fn choices() -> impl Iterator<Item = ProviderChoice> {
    CANONICAL_IDS.iter().filter_map(|id| choice(id))
}

/// Agents in the order the product offers them. Claude Code, Codex, Antigravity CLI, Grok, OMP, Pi
/// and OpenCode lead, as the Agents most people use; the rest follow most popular first: public npm
/// weekly downloads, then GitHub stars and reach for those not on npm, as read on 2026-11-22. The
/// wire catalog keeps its own fixed order. The Web Client keeps the same list, and the shared Agent start
/// rows corpus holds the two together.
const POPULARITY: &[&str] = &[
    "claude-code",
    "codex",
    "antigravity",
    "grok",
    "omp",
    "pi",
    "opencode",
    "cursor",
    "openclaw",
    "github-copilot",
    "gemini",
    "hermes",
    "qwen-code",
    "codebuddy",
    "kimi",
    "cline",
    "command-code",
    "letta",
    "kilo",
    "droid",
    "qodercli",
    "amp",
    "devin",
    "kiro",
    "mastracode",
    "reasonix",
    "snow",
];

/// A provider's place in the default Agent order; one not ranked follows every ranked one.
pub fn popularity_rank(canonical: &str) -> usize {
    POPULARITY
        .iter()
        .position(|id| *id == canonical)
        .unwrap_or(POPULARITY.len())
}

/// The catalog entry for a canonical id; aliases and report labels stay absent.
pub fn choice(canonical: &str) -> Option<ProviderChoice> {
    let provider = AgentReportProvider::from_native_provider_id(canonical)?;
    let agent = StartableAgent::parse(canonical)?;
    Some(ProviderChoice {
        id: provider.native_provider_id(),
        product: provider.product_name(),
        command: agent.executable(),
        checkable: agent.checkable(),
    })
}

/// The canonical id of the startable provider `word` names: by that id, or by a command that
/// starts it, such as `claude` or `agy`.
pub fn startable(word: &str) -> Option<&'static str> {
    choices()
        .find(|choice| {
            choice.id == word || choice.command == word || other_edition(choice.id) == Some(word)
        })
        .map(|choice| choice.id)
}

/// The product name of a canonical id or report label, else the text itself, for what a person
/// reads.
pub fn product_name(label: &str) -> &str {
    AgentReportProvider::lookup(label).map_or(label, |provider| provider.product_name())
}

/// The shortest name of a canonical id or report label, else the text itself, for a narrow row.
pub(crate) fn short_name(label: &str) -> &str {
    AgentReportProvider::lookup(label).map_or(label, |provider| provider.short_name())
}

/// A name as names are compared, without case, spacing and punctuation, so `Claude Code` names
/// `claude-code`.
pub(crate) fn name_key(name: &str) -> String {
    name.chars()
        .filter(|ch| ch.is_alphanumeric())
        .flat_map(char::to_lowercase)
        .collect()
}

/// Whether `text` only names the provider of `agent`: its reported label, product name, canonical
/// ID, or a command of it.
pub(crate) fn names_agent(agent: &str, text: &str) -> bool {
    let text = name_key(text);
    let known = AgentReportProvider::lookup(agent);
    [agent, product_name(agent)]
        .into_iter()
        .chain(known.into_iter().flat_map(|provider| {
            let id = provider.native_provider_id();
            [
                Some(provider.report_label()),
                Some(id),
                executable(id),
                other_edition(id),
            ]
            .into_iter()
            .flatten()
        }))
        .any(|name| name_key(name) == text)
}

/// The integration writer identity that manages a canonical
/// interactive identity, when a managed integration exists for it.
pub fn integration_id(canonical: &str) -> Option<&'static str> {
    let id = match canonical {
        "antigravity" => "antigravity-cli",
        other => other,
    };
    IntegrationId::parse(id).map(|id| id.as_str())
}

pub use orchbee_agent_integration::IntegrationId;

#[cfg(test)]
mod tests;

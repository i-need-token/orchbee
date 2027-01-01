//! Pure machine-qualified Agent list projection, independent of network and input ownership.

// module-layer: state

use super::checkpoint::Row;
use crate::client_context::{ClientContextLocation, ClientContextTarget};
use crate::machine_overview::display_label;
use crate::machines::Choice;
use crate::terminal_title::{ChromeName, says_where_a_shell_stands};
use orchbee_workbench_protocol::{
    AgentViewSpec, MetadataState, PanelAgentState, TerminalTitleObservation,
};
mod source;
pub(crate) use source::project_source;

pub(crate) struct Entry<'a> {
    pub(crate) machine: &'a Choice,
    pub(crate) label: &'a str,
    pub(crate) row: &'a Row,
}
impl Row {
    pub(crate) fn title(&self) -> &str {
        self.metadata
            .title
            .as_ref()
            .map_or(&self.label, |v| v.as_str())
    }
    /// The Panel's display Agent, else the observed provider's product name, else its label.
    pub(crate) fn provider(&self) -> &str {
        self.metadata.display_agent.as_ref().map_or_else(
            || crate::agent_provider::product_name(&self.target.agent),
            |v| v.as_str(),
        )
    }

    /// The shortest name for this Agent: the Panel's display Agent, else the command people type
    /// for the observed provider, else its label.
    pub(crate) fn short_provider(&self) -> &str {
        self.metadata.display_agent.as_ref().map_or_else(
            || crate::agent_provider::short_name(&self.target.agent),
            |v| v.as_str(),
        )
    }

    /// Whether the row shows a state to say the length of: how long the Agent has worked or has
    /// waited for the person, or how long ago it finished or failed. One at rest, still opening or
    /// unknown has nothing under way to time.
    pub(crate) fn timed(&self) -> bool {
        matches!(self.status(), "blocked" | "done" | "error" | "working")
    }

    /// What names this Agent ahead of its provider, sanitized: a person's name for it, then a Panel
    /// name the person chose, then an explicit title, then the title of the conversation it holds,
    /// then the title its terminal program set, then the Panel's creation label. Blank text, an
    /// automatic number, a console's launch path, a shell's own title, text that only names the
    /// provider or its program, as an Agent's idle title does, and the title of an Agent whose title
    /// only reports its state, name nothing.
    pub(crate) fn identity_title(&self) -> Option<String> {
        // A Panel name the person chose outranks a title a program reported, as in the Panel header.
        let explicit = self
            .label_custom
            .then_some(self.label.as_str())
            .or_else(|| self.metadata.title.as_ref().map(|title| title.as_str()));
        let observed = match &self.terminal_title {
            _ if self.titles_only_state() => None,
            TerminalTitleObservation::Observed {
                title: Some(title), ..
            } => match ChromeName::of_title(title) {
                Some(ChromeName::Text(title)) if !says_where_a_shell_stands(title) => Some(title),
                Some(
                    ChromeName::Text(_)
                    | ChromeName::Program { .. }
                    | ChromeName::Conversation(_)
                    | ChromeName::Processes
                    | ChromeName::Usage,
                )
                | None => None,
            },
            TerminalTitleObservation::Observed { title: None, .. }
            | TerminalTitleObservation::Unavailable {} => None,
        };
        let creation = (!self.label_custom).then_some(self.label.as_str());
        [
            (self.name.as_deref(), false),
            (explicit, true),
            (self.conversation_title.as_deref(), false),
            (observed, false),
            (creation, true),
        ]
        .into_iter()
        .find_map(|(text, numbered)| {
            let text = display_label(text?);
            let text = text.trim();
            let automatic = numbered && text.chars().all(|ch| ch.is_ascii_digit());
            (!text.is_empty() && !automatic && !self.names_provider(text)).then(|| text.to_owned())
        })
    }

    /// Whether this Agent's own terminal title only reports its state and working folder, never
    /// a task: Gemini CLI writes `◇  Ready (<folder>)`, `✦  Working… (<folder>)` and the like.
    fn titles_only_state(&self) -> bool {
        orchbee_agent_observation_protocol::AgentReportProvider::lookup(&self.target.agent)
            == Some(orchbee_agent_observation_protocol::AgentReportProvider::Gemini)
    }

    /// Whether `text` only names this Agent's provider: its shown or reported label, canonical
    /// ID, or a command of it, ignoring case, spacing and punctuation, so `Claude Code` names
    /// `claude-code`.
    fn names_provider(&self, text: &str) -> bool {
        let key = |name: &str| -> String {
            name.chars()
                .filter(|ch| ch.is_alphanumeric())
                .flat_map(char::to_lowercase)
                .collect()
        };
        let text = key(text);
        let known =
            orchbee_agent_observation_protocol::AgentReportProvider::lookup(&self.target.agent);
        [self.provider(), self.target.agent.as_str()]
            .into_iter()
            .chain(known.into_iter().flat_map(|provider| {
                [
                    Some(provider.report_label()),
                    Some(provider.native_provider_id()),
                    crate::agent_provider::executable(provider.native_provider_id()),
                    crate::agent_provider::other_edition(provider.native_provider_id()),
                ]
                .into_iter()
                .flatten()
            }))
            .any(|name| key(name) == text)
    }
    pub(crate) fn display_state(&self) -> MetadataState {
        match self.status() {
            "blocked" => MetadataState::Blocked,
            "done" => MetadataState::Done,
            "error" => MetadataState::Error,
            // An opening Agent breathes with the working glyph until its screen is recognised.
            "working" | "opening" => MetadataState::Working,
            "idle" => MetadataState::Idle,
            _ => MetadataState::Unknown,
        }
    }
    /// The machine-picker text key of this row's state word.
    pub(crate) fn state_word_key(&self) -> &'static str {
        match self.status() {
            "opening" => "agent-starting",
            _ => match self.display_state() {
                MetadataState::Idle => "agent-idle",
                MetadataState::Done => "agent-done",
                MetadataState::Error => "agent-error",
                MetadataState::Working => "agent-working",
                MetadataState::Blocked => "agent-blocked",
                MetadataState::Unknown => "agent-unknown",
            },
        }
    }
    pub(crate) fn state_label(&self) -> Option<&str> {
        let state = match self.completion.display(self.state) {
            PanelAgentState::Done => MetadataState::Done,
            PanelAgentState::Error => MetadataState::Error,
            PanelAgentState::Blocked => MetadataState::Blocked,
            PanelAgentState::Working | PanelAgentState::Opening => MetadataState::Working,
            PanelAgentState::Idle => MetadataState::Idle,
            PanelAgentState::Unknown => MetadataState::Unknown,
        };
        self.metadata.state_labels.get(&state).map(|v| v.as_str())
    }
}
#[cfg(test)]
mod tests;

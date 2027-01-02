//! Bounded pure provider screen rules and the program status reports that outrank them; neither
//! terminal identity nor explicit report authority is inferred.
use orchbee_agent_observation_protocol::AgentReportProvider;
use orchbee_terminal_protocol::TerminalProgramState;
use orchbee_workbench_protocol::{AgentScreenExplanation, PanelAgentState};

mod loading;
mod manifest;
mod regions;
mod stability;
mod startup;
pub(crate) mod updating;
pub(crate) use loading::RemoteCache;
pub(crate) use orchbee_agent_records::Version;
pub(crate) use stability::Stability;
pub(crate) use startup::admit as admit_startup_evidence;
#[cfg(test)]
mod tests;

#[derive(Clone, Copy, Debug)]
pub(crate) struct ScreenInput<'a> {
    pub(crate) screen: &'a str,
    pub(crate) title: &'a str,
    pub(crate) progress: &'a str,
    /// The program in front has taken the terminal over for an interface of its own.
    pub(crate) taken_over: bool,
}
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct Detection {
    pub(crate) state: PanelAgentState,
    pub(crate) skip: bool,
    pub(crate) visible_idle: bool,
    pub(crate) visible_blocker: bool,
    pub(crate) visible_working: bool,
}
impl Detection {
    pub(crate) fn fallback(_known: bool) -> Self {
        Self {
            state: PanelAgentState::Unknown,
            skip: false,
            visible_idle: false,
            visible_blocker: false,
            visible_working: false,
        }
    }
    /// A program's own OSC 7501 state. It is explicit evidence: no state waits for the startup
    /// grace or the idle hold, and `blocked` keeps a visible blocker's precedence.
    pub(crate) fn reported(state: TerminalProgramState) -> Self {
        let state = match state {
            TerminalProgramState::Idle => PanelAgentState::Idle,
            TerminalProgramState::Working => PanelAgentState::Working,
            TerminalProgramState::Blocked => PanelAgentState::Blocked,
            TerminalProgramState::Done => PanelAgentState::Done,
            TerminalProgramState::Error => PanelAgentState::Error,
        };
        Self {
            state,
            skip: false,
            visible_idle: matches!(
                state,
                PanelAgentState::Idle | PanelAgentState::Done | PanelAgentState::Error
            ),
            visible_blocker: state == PanelAgentState::Blocked,
            visible_working: state == PanelAgentState::Working,
        }
    }
}
/// What the terminal showed of the one Agent run that the process samples on both sides of it name.
#[derive(Clone, Copy, Debug, Default)]
pub(crate) struct ScreenEvidence {
    /// The run's state, as a screen rule or the program's own status tells it.
    pub(crate) detection: Option<Detection>,
    /// Whether the run has an interface of its own there.
    pub(crate) interface: bool,
}
impl ScreenEvidence {
    /// A program that only prints neither takes the terminal over nor shows a state.
    pub(crate) fn new(detection: Option<Detection>, taken_over: bool) -> Self {
        let state = detection.is_some_and(|detection| {
            detection.visible_idle || detection.visible_blocker || detection.visible_working
        });
        Self {
            detection,
            interface: taken_over || state,
        }
    }
}
/// Fully validated compiled rules; callers retain the engine instead of recompiling per sample.
pub(crate) struct ScreenDetector(Vec<manifest::Manifest>);
fn bounded(input: ScreenInput<'_>) -> Result<(), &'static str> {
    if input.screen.len() > 64 * 1024 || input.title.len() > 4096 || input.progress.len() > 4096 {
        Err("Screen detection input exceeds bound")
    } else {
        Ok(())
    }
}
fn fallback_explanation(provider: AgentReportProvider) -> AgentScreenExplanation {
    AgentScreenExplanation {
        manifest: None,
        agent: provider.report_label().into(),
        state: PanelAgentState::Unknown,
        manifest_source: None,
        manifest_version: None,
        matched_rule: None,
        visible_idle: false,
        visible_blocker: false,
        visible_working: false,
        skip_state_update: false,
        skipped_update_reason: None,
        fallback_reason: Some("no-matching-state-evidence".into()),
        evaluated_rules: vec![],
    }
}
impl ScreenDetector {
    pub(crate) fn summaries(&self) -> Vec<orchbee_workbench_protocol::AgentManifestSummary> {
        self.0
            .iter()
            .map(|m| orchbee_workbench_protocol::AgentManifestSummary {
                agent: m.provider.report_label().into(),
                version: m.version.clone(),
                manifest: m.provenance.clone(),
            })
            .collect()
    }
    /// Parses all pinned rules atomically; a bad bundled asset fails the entire engine.
    pub(crate) fn bundled() -> Result<Self, String> {
        manifest::bundled().map(Self)
    }
    /// Interprets bounded decoded content for a separately proven provider; no I/O or state change.
    pub(crate) fn detect(
        &self,
        provider: Option<AgentReportProvider>,
        input: ScreenInput<'_>,
    ) -> Result<Detection, &'static str> {
        bounded(input)?;
        let Some(provider) = provider else {
            return Ok(Detection::fallback(false));
        };
        Ok(self
            .0
            .iter()
            .find(|m| m.provider == provider)
            .map_or_else(|| Detection::fallback(true), |m| m.detect(input)))
    }

    /// The provider's input area's first row on bounded live-screen text whose lines are screen
    /// rows; unknown without rule data, a match or an admissible input.
    pub(crate) fn input_row(
        &self,
        provider: AgentReportProvider,
        input: ScreenInput<'_>,
    ) -> Option<u16> {
        bounded(input).ok()?;
        self.0
            .iter()
            .find(|m| m.provider == provider)?
            .input_row(input.screen)
    }

    pub(crate) fn explain(
        &self,
        provider: AgentReportProvider,
        input: ScreenInput<'_>,
    ) -> Result<AgentScreenExplanation, &'static str> {
        bounded(input)?;
        let explanation = self
            .0
            .iter()
            .find(|m| m.provider == provider)
            .map_or_else(|| fallback_explanation(provider), |m| m.explain(input));
        explanation
            .validate()
            .map_err(|_| "Invalid screen explanation")?;
        Ok(explanation)
    }
}

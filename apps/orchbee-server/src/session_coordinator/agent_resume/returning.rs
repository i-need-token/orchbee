//! The conversations Agents come back to: from the reference a restart left for a terminal, or the
//! line that opens one there again, until the Agent that line started is in it. A Client shows that
//! conversation meanwhile, and its title names the terminal. It decides neither what is typed nor
//! what a checkpoint retains, which the carried reference does by stricter rules.

use super::{super::SessionCoordinator, Probed, RunProbe, recorded};
use crate::session_coordinator::ProcessObservationTarget;
use orchbee_agent_observation_protocol::{AgentProcessIdentity, AgentReportProvider};
use orchbee_server::{RetainedAgentSession, TerminalAgentBinding};
use orchbee_terminal_protocol::TerminalObservedCommand;
use orchbee_workbench_protocol::{
    AgentConversationAbsence as Absence, PresentationBinding, TerminalPresentationId,
    WorkbenchPlacement,
};
use std::{
    collections::{BTreeMap, BTreeSet},
    time::{Duration, Instant},
};
#[cfg(test)]
mod tests;

/// How long an Agent's process may take to show once its line was typed.
const STARTS: Duration = Duration::from_secs(20);
/// How long after its line an Agent that runs may take to open its conversation, as one that first
/// asks whether to trust the folder does.
const OPENS: Duration = Duration::from_secs(60);

/// A conversation a typed line opens again in one exact Terminal generation.
pub(in crate::session_coordinator) struct Return {
    terminal: TerminalAgentBinding,
    session: RetainedAgentSession,
    typed: Instant,
    /// The latest command the shell had echoed before that line.
    before: Option<[u8; 16]>,
}

/// Each terminal's return, keyed like process samples.
pub(in crate::session_coordinator) type Returns = BTreeMap<(String, String), Return>;

/// The references a restart left that are still to be typed: none, or all that are pending but
/// those of these Presentations, whose shell takes too long to start for anyone to wait for it.
#[derive(Clone, Debug, Default)]
pub(crate) struct Resuming(Option<BTreeSet<TerminalPresentationId>>);

impl Resuming {
    pub(crate) const fn all_but(late: BTreeSet<TerminalPresentationId>) -> Self {
        Self(Some(late))
    }

    /// Whether what is pending for `presentation` is still to be typed.
    fn expects(&self, presentation: &TerminalPresentationId) -> bool {
        (self.0.as_ref()).is_some_and(|late| !late.contains(presentation))
    }
}

/// Where the Agent of a Presentation's terminal is.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum ConversationAgent {
    /// It runs there, as this probe of its run says.
    Runs(RunProbe),
    /// It comes back to this conversation and does not run yet.
    Returns(RetainedAgentSession),
    /// None runs there.
    Left,
    /// The Session has yet to see whether one runs there.
    Unsettled,
}

/// A Presentation whose Agent runs, comes back to its conversation, or has yet to be seen.
#[derive(Clone, Debug)]
pub(crate) struct ConversationHolder {
    pub(crate) presentation: TerminalPresentationId,
    pub(crate) binding: PresentationBinding,
    /// The machine its terminal runs on.
    pub(crate) machine: WorkbenchPlacement,
    pub(crate) agent: ConversationAgent,
}

impl Return {
    /// Whether the Agent still comes back at `now`, while `run` is the Agent that runs in the
    /// terminal and `latest` the shell's latest command.
    fn comes(
        &self,
        run: Option<AgentReportProvider>,
        latest: Option<TerminalObservedCommand>,
        now: Instant,
    ) -> bool {
        let since = now.saturating_duration_since(self.typed);
        match run {
            Some(provider) => {
                provider.native_provider_id() == self.session.provider().provider_id()
                    && since < OPENS
            }
            // The line ended without an Agent: the shell found no such program, or it stopped.
            None => {
                since < STARTS
                    && !latest
                        .is_some_and(|command| command.completed && Some(command.id) != self.before)
            }
        }
    }
}

impl SessionCoordinator {
    /// Notes that a line typed into `target`'s exact Terminal generation opens `session` there.
    pub(crate) fn expect_agent_return(
        &mut self,
        target: &ProcessObservationTarget,
        session: RetainedAgentSession,
    ) {
        let terminal = target.physical();
        let typed = Instant::now();
        self.agent_returns
            .retain(|_, back| typed.saturating_duration_since(back.typed) < OPENS);
        let before = self.latest_command(&terminal).map(|command| command.id);
        self.agent_returns.insert(
            target.key(),
            Return {
                terminal,
                session,
                typed,
                before,
            },
        );
    }

    /// Forgets the return `target`'s terminal expects, whose line was not typed after all.
    pub(crate) fn drop_agent_return(&mut self, target: &ProcessObservationTarget) {
        self.agent_returns.remove(&target.key());
    }

    /// Ends the return `presentation`'s terminal expects: its Agent is in a conversation.
    pub(crate) fn agent_returned(&mut self, presentation: &TerminalPresentationId) {
        if let Some(terminal) = self.conversation_terminal(presentation) {
            self.agent_returns
                .remove(&super::super::process_observation::key(&terminal.binding));
        }
    }

    /// The conversation the Agent in the terminal `physical` names comes back to by a typed line,
    /// if any.
    pub(super) fn agent_return(
        &self,
        physical: &TerminalAgentBinding,
    ) -> Option<RetainedAgentSession> {
        self.agent_returns
            .get(&super::super::process_observation::key(&physical.binding))
            .filter(|back| back.terminal == *physical)
            .filter(|back| {
                back.comes(
                    self.published_run(physical).map(|run| run.provider),
                    self.latest_command(physical),
                    Instant::now(),
                )
            })
            .map(|back| back.session.clone())
    }

    /// The machine that runs `presentation`'s terminal and where its Agent is, or why no
    /// conversation of one can be told. `resuming` says which references a restart left are still
    /// to be typed.
    pub(crate) fn conversation_agent(
        &self,
        presentation: &TerminalPresentationId,
        resuming: &Resuming,
    ) -> Result<(WorkbenchPlacement, ConversationAgent), Absence> {
        let machine = (self.presentation_machine(presentation.as_str())).ok_or(Absence::NoAgent)?;
        let agent = match self.conversation_terminal(presentation) {
            Some(terminal) => {
                let probes = self.run_probes();
                self.terminal_agent(presentation, &terminal, &probes, resuming)?
            }
            // Its terminal is still to start, or the Host that runs it to be reached again.
            None if self.presentation_unstarted(presentation.as_str()) => ConversationAgent::Left,
            None => self
                .resumed_session(presentation, resuming)
                .map_or(ConversationAgent::Unsettled, ConversationAgent::Returns),
        };
        Ok((machine, agent))
    }

    /// The probe of the run the Agent in `presentation`'s terminal is and the machine it runs on, for
    /// reading its files, or why there is none: read under the Session lock, the files outside it.
    pub(crate) fn conversation_probe(
        &self,
        presentation: &TerminalPresentationId,
    ) -> Result<(WorkbenchPlacement, RunProbe), Absence> {
        match self.conversation_agent(presentation, &Resuming::default())? {
            (machine, ConversationAgent::Runs(probe)) => Ok((machine, probe)),
            (
                _,
                ConversationAgent::Returns(_)
                | ConversationAgent::Left
                | ConversationAgent::Unsettled,
            ) => Err(Absence::NoAgent),
        }
    }

    /// Each Presentation whose Agent runs or comes back, or may, for the titles of the conversations
    /// they hold and where one is open: read under the Session lock, the Agents' files outside it.
    /// One whose records this build does not locate is left out. `None` when the Agent registrations
    /// cannot be read.
    pub(crate) fn conversation_agents(
        &self,
        resuming: &Resuming,
    ) -> Option<Vec<ConversationHolder>> {
        let facts = self.agent_registration_snapshot().ok()?;
        let probes = self.run_probes();
        Some(
            facts
                .into_iter()
                .filter_map(|fact| {
                    let machine = self.presentation_machine(fact.presentation_id().as_str())?;
                    let terminal = TerminalAgentBinding {
                        binding: fact.binding().clone(),
                        worker_generation: fact.worker_generation(),
                        identity: fact.identity(),
                    };
                    let agent = self
                        .terminal_agent(fact.presentation_id(), &terminal, &probes, resuming)
                        .ok()
                        .filter(|agent| match agent {
                            ConversationAgent::Runs(_) | ConversationAgent::Unsettled => true,
                            ConversationAgent::Returns(session) => {
                                recorded(session.provider()).is_some()
                            }
                            ConversationAgent::Left => false,
                        })?;
                    Some(ConversationHolder {
                        presentation: fact.presentation_id().clone(),
                        binding: terminal.binding,
                        machine,
                        agent,
                    })
                })
                .collect(),
        )
    }

    fn terminal_agent(
        &self,
        presentation: &TerminalPresentationId,
        terminal: &TerminalAgentBinding,
        probes: &[Probed],
        resuming: &Resuming,
    ) -> Result<ConversationAgent, Absence> {
        match self.agent_probe(terminal, probes) {
            Ok(probe) => Ok(ConversationAgent::Runs(probe)),
            Err(Absence::NoAgent) => Ok(
                match self
                    .agent_return(terminal)
                    .or_else(|| self.resumed_session(presentation, resuming))
                    .or_else(|| self.settling_session(terminal))
                {
                    Some(session) => ConversationAgent::Returns(session),
                    None => match self.process_identity(terminal) {
                        AgentProcessIdentity::Unknown(_) => ConversationAgent::Unsettled,
                        AgentProcessIdentity::Agent { .. }
                        | AgentProcessIdentity::None
                        | AgentProcessIdentity::Unsupported(_) => ConversationAgent::Left,
                    },
                },
            ),
            Err(reason) => Err(reason),
        }
    }

    /// The conversation a restart left for `presentation`, while the Session is still to resume it.
    fn resumed_session(
        &self,
        presentation: &TerminalPresentationId,
        resuming: &Resuming,
    ) -> Option<RetainedAgentSession> {
        (resuming.expects(presentation))
            .then(|| self.pending_agent_session(presentation))
            .flatten()
    }

    /// The conversation of the Agent the replaced Server left in `terminal`, which still runs there
    /// and which the samples of this one have yet to settle on.
    fn settling_session(&self, terminal: &TerminalAgentBinding) -> Option<RetainedAgentSession> {
        let known = self.known_session(self.proven_run(terminal)?.anchor())?;
        Some(known.session.clone())
    }

    /// The exact Terminal generation `presentation` names, while it is registered.
    fn conversation_terminal(
        &self,
        presentation: &TerminalPresentationId,
    ) -> Option<TerminalAgentBinding> {
        self.agent_registration_snapshot()
            .ok()?
            .into_iter()
            .find(|fact| fact.presentation_id().as_str() == presentation.as_str())
            .map(|fact| TerminalAgentBinding {
                binding: fact.binding().clone(),
                worker_generation: fact.worker_generation(),
                identity: fact.identity(),
            })
    }
}

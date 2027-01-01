//! Who is given the last answer of an Agent: the Agent that started it, while both run. `agent
//! start` tells the Session of a start, and this names the run whose record holds the answer; the
//! machine of that run reads the record outside the Session lock.

use super::{
    SessionCoordinator,
    agent_resume::{named_conversation, same_directory},
    process_observation::{Selected, key},
};
use crate::binding_record::RecordedStart;
use orchbee_files_protocol::{AgentRun, RunProcess};
use orchbee_server::{AgentResumeProvider, TerminalAgentBinding};
use orchbee_workbench_protocol::{
    AgentLastAnswerAbsence as Absence, PanelAgentFailure as Failure, PresentationBinding,
    TerminalPresentationId,
};
use std::time::Instant;

impl SessionCoordinator {
    /// Records that the Agent in `starter`'s terminal started the one in the terminal `presentation`
    /// shows, which must still be `expected`. That Agent may not be seen there yet.
    pub(crate) fn record_agent_starter(
        &mut self,
        presentation: &TerminalPresentationId,
        expected: &PresentationBinding,
        starter: &TerminalPresentationId,
        now: Instant,
    ) -> Result<(), Failure> {
        let started = self.shown_terminal(presentation).ok_or(Failure::Unbound)?;
        if started.binding != *expected {
            return Err(Failure::BindingChanged);
        }
        let starter = self.shown_terminal(starter).ok_or(Failure::NotFound)?;
        let starting = self.published_run(&starter).ok_or(Failure::NotFound)?;
        let run = self.published_run(&started).map(Selected::anchor);
        let starter = (key(&starter.binding), starting.anchor());
        self.agent_starts
            .record(key(&started.binding), run, starter, now);
        Ok(())
    }

    /// Takes up the starts a binding record kept for the terminals this Server adopted from it.
    pub(crate) fn carry_agent_starts(&mut self, recorded: &[RecordedStart]) {
        self.agent_starts.carry(recorded);
    }

    /// The run of the Agent in the terminal `presentation` shows, as that terminal's machine finds
    /// the run's own record, for the Agent in `starter`'s terminal; or why that Agent is given no
    /// answer.
    pub(crate) fn started_agent_run(
        &self,
        presentation: &TerminalPresentationId,
        starter: &TerminalPresentationId,
    ) -> Result<AgentRun, Absence> {
        let (started, run) = self.shown_agent(presentation).ok_or(Absence::NotStarter)?;
        let (starter, starting) = self.shown_agent(starter).ok_or(Absence::NotStarter)?;
        let terminal = key(&started.binding);
        let starter = (&key(&starter.binding), starting.anchor());
        if !self.agent_starts.names(&terminal, run.anchor(), starter) {
            return Err(Absence::NotStarter);
        }
        let provider = run.provider.native_provider_id();
        let agent = orchbee_agent_records::Agent::from_id(provider);
        if agent
            .and_then(orchbee_agent_records::Agent::recorded)
            .is_none()
        {
            return Err(Absence::UnsupportedAgent);
        }
        let machine = &started.binding.worker_id;
        let here = !self.nodes().contains_key(machine.as_str());
        let samples = || self.machine_run_processes(machine.as_str());
        let (processes, directory) = samples()
            .find(|(sampled, ..)| **sampled == terminal)
            .and_then(|(_, _, processes)| processes)
            .filter(|processes| processes.run == run.anchor())
            .map_or_else(
                || (vec![run.anchor()], None),
                |own| (own.processes.clone(), own.directory.clone()),
            );
        let shared_directory = directory.as_deref().is_some_and(|directory| {
            samples().any(|(other, sampled, processes)| {
                *other != terminal
                    && sampled.provider == run.provider
                    && processes
                        .and_then(|processes| processes.directory.as_deref())
                        .is_some_and(|other| same_directory(here, other, directory))
            })
        });
        let named = AgentResumeProvider::from_provider_id(provider).and_then(|provider| {
            let (_, arguments) = self.published_command_line(&started)?;
            named_conversation(provider, arguments)
        });
        Ok(AgentRun {
            provider: provider.to_owned(),
            processes: processes
                .into_iter()
                .map(|process| RunProcess {
                    process_id: process.pid,
                    created: process.created,
                })
                .collect(),
            directory,
            named,
            shared_directory,
        })
    }

    /// The terminal `presentation` shows with the run of the Agent in it.
    fn shown_agent(
        &self,
        presentation: &TerminalPresentationId,
    ) -> Option<(TerminalAgentBinding, Selected)> {
        let terminal = self.shown_terminal(presentation)?;
        let run = self.published_run(&terminal)?;
        Some((terminal, run))
    }

    /// The terminal `presentation` shows, as it is registered now.
    pub(super) fn shown_terminal(
        &self,
        presentation: &TerminalPresentationId,
    ) -> Option<TerminalAgentBinding> {
        let facts = self.agent_registration_snapshot().ok()?;
        facts
            .iter()
            .find(|fact| fact.presentation_id().as_str() == presentation.as_str())
            .map(|fact| TerminalAgentBinding {
                binding: fact.binding().clone(),
                worker_generation: fact.worker_generation(),
                identity: fact.identity(),
            })
    }
}

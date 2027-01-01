//! Selects the live Agent session reference each checkpoint retains for a Presentation: the one a
//! line typed here opened, while its run names no other; else Agent candidates joined to the exact
//! Terminal generation, refuted by that generation's command and process evidence, and admitted
//! only when exactly one remains; else, when none remains, the session the published run's own
//! processes name: the one they told their terminal they come back to, else the one they registered
//! in their Agent's run table, else the one that holds what was last sent from the run's terminal,
//! else the one the run's command line binds, else the sole one their Agent's session store holds for
//! the run's directory since the run was alone there. The one a run was last known in stands while
//! nothing can be read of it. A reference carries the options the run was started with and the
//! configuration directory it uses. Panel reports, process names and screen detection never grant a
//! reference. It does not persist, deduplicate across Presentations or deliver a resume.

use super::{
    conversation_ids::{self, Reported},
    process_observation::RunAnchor,
};
use crate::{
    agent_files::SeenRuns, agent_service::AgentResumeCandidate, terminal_titles::TerminalTitles,
};
use orchbee_agent_observation_protocol::{
    AgentIdentityUnknownReason, AgentProcessIdentity, AgentReportProvider,
};
use orchbee_agent_records::{Agent, Entered, SessionSource};
use orchbee_capability_node_protocol::{HostTerminalIdentity, WorkerGeneration};
use orchbee_server::{AgentResumeProvider, RetainedAgentSession};
use orchbee_workbench_protocol::{
    AgentConversationName, AgentConversationProvider, WorkbenchMachineId, WorkbenchPlacement,
    same_directory_spelling,
};
use std::collections::{BTreeMap, BTreeSet};

mod found;
mod known_sessions;
mod process_sources;
mod returning;
#[cfg(test)]
mod tests;

pub(super) use found::FoundConversations;
use known_sessions::Source;
pub(super) use known_sessions::{CarriedSessions, Departures, KnownSessions};
pub(crate) use orchbee_agent_records::{Found as FoundConversation, RunProbe, comes_back};
pub(crate) use process_sources::{antigravity_open, opens, qoder_program};
pub(super) use returning::Returns;
pub(crate) use returning::{ConversationAgent, ConversationHolder, Resuming};

/// The shell command evidence of one exact Terminal generation.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum CommandEvidence {
    /// The latest shell-echoed command, still running, with its command id.
    Open([u8; 16]),
    /// The latest shell-echoed command completed and none is open.
    Closed,
    /// The shell never echoed a command, as in an unmarked shell such as cmd.
    Unmarked,
}

impl CommandEvidence {
    /// The evidence a generation's latest shell-echoed command gives; none means unmarked.
    pub(crate) fn of(latest: Option<orchbee_terminal_protocol::TerminalObservedCommand>) -> Self {
        match latest {
            Some(command) if !command.completed => Self::Open(command.id),
            Some(_) => Self::Closed,
            None => Self::Unmarked,
        }
    }
}

/// What one published run's own files say of the session it holds, read outside every lock before
/// a capture, and the run they were read for.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct ProcessSourceEntry {
    pub(crate) anchor: RunAnchor,
    /// When they were read, by the clock of the run's machine in Unix milliseconds.
    pub(crate) read: u64,
    /// The session and where it is named, or none where they name none.
    pub(crate) session: Option<(SessionSource, RetainedAgentSession)>,
}

/// A probe of a published run, and where the run is.
struct Probed {
    /// The Worker of its terminal, so its machine.
    worker: String,
    /// Its terminal and the Worker generation that serves it.
    terminal: (WorkerGeneration, HostTerminalIdentity),
    machine: WorkbenchPlacement,
    /// Whether its Agent is there for certain, so that its files may tell its session.
    held: bool,
    /// When Enter was pressed in its terminal.
    entered: Entered,
    /// Whether its command line may have given it a first message.
    prompted: bool,
    probe: RunProbe,
}

impl Probed {
    /// Whether two folders of the run's machine are the same as that machine spells them.
    fn same_directory(&self, left: &str, right: &str) -> bool {
        same_directory(self.machine == WorkbenchPlacement::Local, left, right)
    }
}

/// Whether two folders of one machine are the same: as the files of this computer tell where that is
/// `here`, and else as they are spelled.
pub(super) fn same_directory(here: bool, left: &str, right: &str) -> bool {
    if here {
        orchbee_agent_records::same_directory(left, right)
    } else {
        same_directory_spelling(left, right)
    }
}

/// The conversation a retained `session` is, where this build locates its Agent's records.
pub(crate) fn conversation_name(session: &RetainedAgentSession) -> Option<AgentConversationName> {
    Some(AgentConversationName {
        provider: recorded(session.provider())?,
        conversation_id: session.session_id().to_owned(),
    })
}

/// The Agent whose records those of `provider` are, where this build locates them.
fn recorded(provider: AgentResumeProvider) -> Option<AgentConversationProvider> {
    Agent::from_id(provider.provider_id())?.recorded()
}

/// The provider whose Agent a generation holds for certain under its latest sample's `identity`:
/// that of an `Agent`, and of its run `published` as one while only its arguments are unknown, as
/// those of a newer release, or its command line cannot be read, as once the Agent wrote a title
/// over it, or while samples fail, as once its machine is out of reach: none of these says anything
/// against the run.
fn held_provider(
    identity: &AgentProcessIdentity,
    published: Option<AgentReportProvider>,
) -> Option<AgentReportProvider> {
    match identity {
        AgentProcessIdentity::Agent { provider, .. } => Some(*provider),
        AgentProcessIdentity::Unknown(
            AgentIdentityUnknownReason::UnclassifiedArguments
            | AgentIdentityUnknownReason::CommandLineUnreadable
            | AgentIdentityUnknownReason::SampleFailed,
        ) => published,
        AgentProcessIdentity::None
        | AgentProcessIdentity::Unknown(_)
        | AgentProcessIdentity::Unsupported(_) => None,
    }
}

/// One Presentation's reference as its Agent tells it now, if any. An open command keeps the
/// candidates its run token names, else the tokenless ones; a completed command keeps only
/// tokenless ones; an unmarked shell keeps all. A [held provider](held_provider) keeps its own,
/// an identity `None` drops every candidate, and any other refutes nothing. Exactly one distinct
/// `(provider, native key)` that is also a valid id gives the reference; several give none. When
/// none remains, the process source decides while there is a held provider: the session the
/// generation's published `run` of that provider itself `reported`; else the run table entry read
/// for that run gives its session; else the `command_line` sampled from that same run, the arguments
/// after its program, gives the one id it binds for that provider; else the session store entry read
/// for that run. The report and the run table win because they follow the conversation the process
/// holds now, while the command line names the one it started in; a session store entry rests only
/// on the directory and the time, so it comes last. Both of these stay out once the run reported to
/// hold no conversation. Anything else gives none.
pub(crate) fn select(
    candidates: &[AgentResumeCandidate],
    evidence: CommandEvidence,
    identity: &AgentProcessIdentity,
    run: Option<(RunAnchor, AgentReportProvider)>,
    reported: Option<&Reported>,
    entries: &[ProcessSourceEntry],
    command_line: Option<(RunAnchor, &[String])>,
) -> Option<RetainedAgentSession> {
    let tokenless = || candidates.iter().filter(|c| c.run_token.is_none());
    let kept: Vec<&AgentResumeCandidate> = match evidence {
        CommandEvidence::Open(id) => {
            let open = format!("{:032x}", u128::from_be_bytes(id));
            let named: Vec<_> = candidates
                .iter()
                .filter(|c| c.run_token.as_ref().is_some_and(|t| t.as_str() == open))
                .collect();
            if named.is_empty() {
                tokenless().collect()
            } else {
                named
            }
        }
        CommandEvidence::Closed => tokenless().collect(),
        CommandEvidence::Unmarked => candidates.iter().collect(),
    };
    if *identity == AgentProcessIdentity::None {
        return None;
    }
    let provider = held_provider(identity, run.map(|(_, published)| published))
        .map(AgentReportProvider::native_provider_id);
    let mut distinct = kept
        .into_iter()
        .filter(|c| provider.is_none_or(|provider| c.provider.provider_id() == provider))
        .map(|c| (c.provider, c.native_key.as_str()))
        .collect::<BTreeSet<_>>()
        .into_iter();
    match (distinct.next(), distinct.next()) {
        (Some((provider, key)), None) => RetainedAgentSession::new(provider, key),
        (Some(_), Some(_)) => None,
        // No hook session of this run remains: only its own process can name one.
        (None, _) => {
            let (provider, (run, _)) = (provider?, run?);
            let entry = |kind| {
                entries
                    .iter()
                    .filter(|entry| entry.anchor == run)
                    .filter_map(|entry| entry.session.as_ref())
                    .find(|(named, session)| {
                        *named == kind && session.provider().provider_id() == provider
                    })
                    .map(|(_, session)| session.clone())
            };
            match reported {
                Some(Reported::Conversation(session)) => {
                    (session.provider().provider_id() == provider).then(|| session.clone())
                }
                Some(Reported::Nothing) => entry(SessionSource::RunTable),
                None => entry(SessionSource::RunTable)
                    .or_else(|| entry(SessionSource::Message))
                    .or_else(|| {
                        let (_, arguments) = command_line.filter(|(sampled, _)| *sampled == run)?;
                        conversation_ids::command_line_session(
                            AgentResumeProvider::from_provider_id(provider)?,
                            arguments,
                        )
                    })
                    .or_else(|| entry(SessionSource::SessionStore)),
            }
        }
    }
}

/// The conversation the command line of a run of `provider` names, given the arguments after its
/// program.
pub(super) fn named_conversation(
    provider: AgentResumeProvider,
    arguments: &[String],
) -> Option<String> {
    conversation_ids::command_line_session(provider, arguments)
        .map(|session| session.session_id().to_owned())
}

impl super::SessionCoordinator {
    /// A probe of every tracked generation's published run whose files may tell its session, with
    /// what the Session saw of it, for the read that precedes a capture: those of one Agent on one
    /// machine together, by which its files tell them apart. `titles` holds what their terminals
    /// are called. Capture checks each entry against the generation's published run again, so a run
    /// that changed after this read gains nothing.
    pub(crate) fn process_source_probes(
        &self,
        titles: &TerminalTitles,
    ) -> Vec<(WorkbenchPlacement, SeenRuns)> {
        let mut runs: BTreeMap<(WorkbenchPlacement, &str), SeenRuns> = BTreeMap::new();
        for probed in self.run_probes().into_iter().filter(|probed| probed.held) {
            let seen = self.seen(&probed, titles);
            let of = (probed.machine, probed.probe.agent.id());
            runs.entry(of).or_default().push((probed.probe, seen));
        }
        (runs.into_iter())
            .map(|((machine, _), runs)| (machine, runs))
            .collect()
    }

    /// Whether the terminal `binding` names runs on this computer.
    pub(crate) fn runs_here(
        &self,
        binding: &orchbee_workbench_protocol::PresentationBinding,
    ) -> bool {
        !self.nodes().contains_key(binding.worker_id.as_str())
    }

    /// The machine of each node on another one, by the Worker id its terminals are bound with.
    pub(super) fn nodes(&self) -> BTreeMap<String, WorkbenchMachineId> {
        let machines = (self.workbench.as_ref())
            .map(orchbee_server::WorkbenchAuthority::node_machines)
            .unwrap_or_default();
        (machines.into_iter())
            .map(|(node, machine)| (node.as_str().to_owned(), machine))
            .collect()
    }

    /// A probe of every tracked generation's published run that is of a provider with a process
    /// source, each told of the runs beside it on its own machine alone. A run stands until a
    /// sample misses its process, so an Agent that samples cannot name for a while, as while it
    /// runs more processes than one holds, still has its conversation and its neighbours see it.
    fn run_probes(&self) -> Vec<Probed> {
        let nodes = self.nodes();
        let mut probes: Vec<Probed> = self
            .published_run_processes()
            .filter_map(|sampled| {
                let run = sampled.run;
                let agent = Agent::from_id(run.provider.native_provider_id())?;
                let anchor = RunAnchor {
                    pid: run.pid(),
                    created: run.created(),
                };
                let processes = (sampled.processes).filter(|processes| processes.run == anchor);
                let probe = RunProbe {
                    agent,
                    anchor,
                    processes: processes.map_or_else(|| vec![anchor], |p| p.processes.clone()),
                    parent: processes.and_then(|p| p.parent),
                    directory: processes.and_then(|p| p.directory.clone()),
                    named: AgentResumeProvider::from_provider_id(agent.id())
                        .zip(sampled.arguments)
                        .and_then(|(provider, arguments)| named_conversation(provider, arguments)),
                    returns: None,
                    found: self.found_conversation(anchor).cloned(),
                    shared_directory: false,
                    others: Vec::new(),
                };
                Some(Probed {
                    machine: (nodes.get(sampled.worker).cloned())
                        .map_or(WorkbenchPlacement::Local, WorkbenchPlacement::Machine),
                    worker: sampled.worker.to_owned(),
                    terminal: (
                        sampled.terminal.worker_generation,
                        sampled.terminal.identity,
                    ),
                    held: held_provider(&sampled.identity, Some(run.provider))
                        == Some(run.provider),
                    entered: sampled.entered.clone(),
                    prompted: sampled.arguments.is_none_or(|own| !own.is_empty()),
                    probe,
                })
            })
            .collect();
        let beside: Vec<(bool, Vec<RunAnchor>)> = probes
            .iter()
            .map(|probed| {
                let probe = &probed.probe;
                let others = probes
                    .iter()
                    .filter(|other| other.worker == probed.worker)
                    .map(|other| &other.probe)
                    .filter(|other| other.anchor != probe.anchor && other.agent == probe.agent);
                let shared = others.clone().any(|other| {
                    matches!((&other.directory, &probe.directory),
                        (Some(left), Some(right)) if probed.same_directory(left, right))
                });
                let processes = others.flat_map(|other| other.processes.iter().copied());
                (shared, processes.collect())
            })
            .collect();
        for (probed, (shared, others)) in probes.iter_mut().zip(beside) {
            probed.probe.shared_directory = shared;
            probed.probe.others = others;
        }
        probes
    }

    /// The probe, among `probes`, of the run the Agent in the terminal `physical` names is.
    fn agent_probe(
        &self,
        physical: &orchbee_server::TerminalAgentBinding,
        probes: &[Probed],
    ) -> Result<RunProbe, orchbee_workbench_protocol::AgentConversationAbsence> {
        use orchbee_workbench_protocol::AgentConversationAbsence as Absence;
        let run = self.published_run(physical).ok_or(Absence::NoAgent)?;
        let agent = Agent::from_id(run.provider.native_provider_id())
            .filter(|agent| agent.recorded().is_some())
            .ok_or(Absence::UnsupportedAgent)?;
        let anchor = RunAnchor {
            pid: run.pid(),
            created: run.created(),
        };
        probes
            .iter()
            .filter(|probed| probed.worker == physical.binding.worker_id.as_str())
            .map(|probed| &probed.probe)
            .find(|probe| probe.agent == agent && probe.anchor == anchor)
            .map(|probe| RunProbe {
                returns: self
                    .agent_return(physical)
                    .as_ref()
                    .and_then(conversation_name),
                ..probe.clone()
            })
            .ok_or(Absence::NotFound)
    }

    /// The live reference of every checkpoint target that has one, keyed by its binding, as
    /// [`Self::capture_agent_session`] gives it from `entries`, the process sources read for
    /// published runs before this capture. Targets join their Presentation through current
    /// registration at the exact generation they name; a stale target, an unreadable registration
    /// or an unavailable Agent cell contributes nothing, so pending restart references still carry
    /// over. Capture owns cross-Presentation deduplication in its own order.
    pub(crate) fn checkpoint_agent_sessions(
        &mut self,
        targets: &[super::ProcessObservationTarget],
        entries: &[ProcessSourceEntry],
    ) -> Vec<(
        orchbee_workbench_protocol::PresentationBinding,
        RetainedAgentSession,
    )> {
        let Some(agents) = self.agents.as_ref().and_then(std::sync::Weak::upgrade) else {
            return Vec::new();
        };
        let bindings: Vec<_> = targets.iter().map(|t| t.binding.clone()).collect();
        let Ok(facts) = self.agent_registration_for_bindings(&bindings) else {
            return Vec::new();
        };
        let physical: Vec<_> = facts
            .into_iter()
            .filter(|fact| {
                targets.iter().any(|t| {
                    t.binding == *fact.binding()
                        && t.target.worker.generation == fact.worker_generation()
                        && t.target.identity == fact.identity()
                })
            })
            .map(|fact| {
                (
                    fact.presentation_id().clone(),
                    orchbee_server::TerminalAgentBinding {
                        binding: fact.binding().clone(),
                        worker_generation: fact.worker_generation(),
                        identity: fact.identity(),
                    },
                )
            })
            .collect();
        let identities: Vec<_> = physical
            .iter()
            .map(|(presentation, terminal)| (presentation.clone(), terminal.identity))
            .collect();
        let Ok(candidates) = agents.resume_candidates(&identities) else {
            return Vec::new();
        };
        let mut live = Vec::new();
        for (presentation, terminal) in physical {
            let own: Vec<_> = candidates
                .iter()
                .filter(|c| c.presentation == presentation)
                .cloned()
                .collect();
            if let Some(session) = self.capture_agent_session(&terminal, &own, entries) {
                live.push((terminal.binding, session));
            }
        }
        self.forget_ended_runs();
        live
    }

    /// The session of the Agent that ended in each of `targets` only just before that terminal was
    /// last seen, as it was known in it. Where `just_ended` takes that for an end, it does only for
    /// a terminal [out of reach](Self::out_of_reach).
    pub(crate) fn just_left_agent_sessions(
        &self,
        targets: &[super::ProcessObservationTarget],
        just_ended: super::JustEnded,
    ) -> Vec<(
        orchbee_workbench_protocol::PresentationBinding,
        RetainedAgentSession,
    )> {
        (targets.iter())
            .filter_map(|target| {
                let physical = target.physical();
                if just_ended == super::JustEnded::Ended && !self.out_of_reach(&physical) {
                    return None;
                }
                let run = self.just_left_run(&physical)?;
                let known = self.known_session(run.anchor())?;
                Some((physical.binding, known.session.clone()))
            })
            .collect()
    }

    /// The reference the Agent in `terminal` gives a capture, noted as what its run is known in.
    /// The session a typed line opened stands until a hook candidate, the run's own report or its
    /// table names one, and so does any it was known in while its files could not be asked, as
    /// before another machine told of them, while samples cannot name the run or before its first
    /// sample here settles. Otherwise the run tells it by [`select`], with the options of its
    /// command line, or where that cannot be read those it was known with, else those its report
    /// keeps, and with the configuration directory its files tell, or where those name no session
    /// the one it was known in. A run that tells none although it was asked has none, unless it is
    /// [out of reach](Self::out_of_reach): once its machine started again, the files there name no
    /// process of before.
    fn capture_agent_session(
        &mut self,
        terminal: &orchbee_server::TerminalAgentBinding,
        candidates: &[AgentResumeCandidate],
        entries: &[ProcessSourceEntry],
    ) -> Option<RetainedAgentSession> {
        let run = self.proven_run(terminal);
        let known = run
            .and_then(|run| self.known_session(run.anchor()))
            .cloned();
        let entry = run
            .and_then(|run| entries.iter().find(|entry| entry.anchor == run.anchor()))
            .filter(|entry| entry.session.is_some() || !self.out_of_reach(terminal));
        let (source, filed) = entry
            .and_then(|entry| entry.session.as_ref())
            .map(|(source, session)| (*source, session.session_id()))
            .unzip();
        let reported = self.published_report(terminal);
        let named = !candidates.is_empty()
            || reported.is_some()
            || source.is_some_and(|source| source != SessionSource::SessionStore);
        if let Some(known) = &known
            && !named
            && (known.source == Source::Line || entry.is_none())
        {
            return Some(known.session.clone());
        }
        let command_line = self.published_command_line(terminal);
        let told = select(
            candidates,
            CommandEvidence::of(self.latest_command(terminal)),
            &self.process_identity(terminal),
            self.published_run(terminal)
                .map(|run| (run.anchor(), run.provider)),
            reported,
            entries,
            command_line.map(|(run, arguments)| (run.anchor(), arguments)),
        )
        .map(|session| match (&known, command_line) {
            (Some(known), None)
                if known.session.provider() == session.provider()
                    && !known.session.arguments().is_empty() =>
            {
                session.with_arguments(known.session.arguments().to_vec())
            }
            _ => carry_options(session, command_line),
        })
        .map(|session| {
            // A run stays in one directory, whoever names its session.
            let of = (entry.and_then(|entry| entry.session.as_ref()))
                .map(|(_, filed)| filed)
                .or_else(|| known.as_ref().map(|known| &known.session))
                .filter(|of| of.provider() == session.provider());
            let directory = of.and_then(RetainedAgentSession::config_directory).cloned();
            session.in_config_directory(directory)
        });
        let Some(run) = run else {
            return told;
        };
        let own = told.as_ref().filter(|session| {
            session.provider().provider_id() == run.provider.native_provider_id()
        });
        let stored = entry.filter(|_| {
            source == Some(SessionSource::SessionStore)
                && own.map(RetainedAgentSession::session_id) == filed
        });
        self.know_session(run.anchor(), own, stored.map(|entry| entry.read));
        told
    }
}

/// `session` carrying the options of the published run's sampled `command_line`, when that run is
/// of the session's provider; otherwise `session` as it is.
fn carry_options(
    session: RetainedAgentSession,
    command_line: Option<(super::process_observation::Selected, &[String])>,
) -> RetainedAgentSession {
    match command_line {
        Some((run, arguments))
            if AgentResumeProvider::from_provider_id(run.provider.native_provider_id())
                == Some(session.provider()) =>
        {
            let carried = conversation_ids::carried_options(session.provider(), arguments);
            session.with_arguments(carried)
        }
        _ => session,
    }
}

impl super::SessionCoordinator {
    /// The options `provider`'s last run in the exact Terminal generation `physical` was started
    /// with, as a resume carries them; none where the run there last was another Agent's or its
    /// command line was never read.
    pub(crate) fn last_run_options(
        &self,
        physical: &orchbee_server::TerminalAgentBinding,
        provider: AgentResumeProvider,
    ) -> Vec<String> {
        self.last_command_line(physical)
            .filter(|(run, _)| {
                AgentResumeProvider::from_provider_id(run.provider.native_provider_id())
                    == Some(provider)
            })
            .map(|(_, arguments)| conversation_ids::carried_options(provider, arguments))
            .unwrap_or_default()
    }

    /// Whether a restart reference still waits for delivery in this Presentation.
    pub(crate) fn has_pending_agent_session(
        &self,
        presentation: &orchbee_workbench_protocol::TerminalPresentationId,
    ) -> bool {
        self.pending_agent_session(presentation).is_some()
    }

    /// The restart reference still pending for this Presentation, if any.
    pub(crate) fn pending_agent_session(
        &self,
        presentation: &orchbee_workbench_protocol::TerminalPresentationId,
    ) -> Option<RetainedAgentSession> {
        self.workbench
            .as_ref()?
            .pending_agent_session(presentation)
            .cloned()
    }

    /// The Agent reference a restart in place carries from the terminal `binding` names to the one
    /// that replaces it: the session its Agent holds now, captured as a checkpoint captures it,
    /// else the reference still pending for `presentation`, the Presentation that shows it.
    pub(crate) fn replaced_agent_session(
        &mut self,
        binding: &orchbee_workbench_protocol::PresentationBinding,
        presentation: &orchbee_workbench_protocol::TerminalPresentationId,
        entries: &[ProcessSourceEntry],
    ) -> Option<RetainedAgentSession> {
        let target = self.agent_target(binding);
        target
            .and_then(|target| {
                self.checkpoint_agent_sessions(std::slice::from_ref(&target), entries)
                    .into_iter()
                    .next()
            })
            .map(|(_, session)| session)
            .or_else(|| self.pending_agent_session(presentation))
    }

    /// The Agent reference that the terminal a remote node starts again in the place of `gone`,
    /// which it no longer runs, carries: the session of the Agent that was there as the node was
    /// last seen, or that ended only just before.
    pub(crate) fn gone_agent_session(
        &mut self,
        gone: &orchbee_workbench_protocol::PresentationBinding,
        entries: &[ProcessSourceEntry],
    ) -> Option<RetainedAgentSession> {
        let target = self.agent_target(gone)?;
        let target = std::slice::from_ref(&target);
        let left = super::JustEnded::Ended;
        (self.checkpoint_agent_sessions(target, entries).pop())
            .or_else(|| self.just_left_agent_sessions(target, left).pop())
            .map(|(_, session)| session)
    }

    /// Consumes the pending restart reference, so no later attempt or capture carries it.
    pub(crate) fn take_pending_agent_session(
        &mut self,
        presentation: &orchbee_workbench_protocol::TerminalPresentationId,
    ) -> Option<RetainedAgentSession> {
        self.workbench
            .as_mut()?
            .take_pending_agent_session(presentation)
    }

    /// Undoes one admitted delivery the Host then refused with nothing typed: the reference is
    /// pending again for the next attempt or capture, and `target` no longer carries it. Never
    /// changes the Workbench revision.
    pub(crate) fn return_agent_session(
        &mut self,
        presentation: &orchbee_workbench_protocol::TerminalPresentationId,
        target: &super::ProcessObservationTarget,
        session: RetainedAgentSession,
    ) {
        let key = target.key();
        if self
            .carried_agent_sessions
            .get(&key)
            .is_some_and(|(_, carried)| carried.session == session)
        {
            self.carried_agent_sessions.remove(&key);
        }
        self.drop_agent_return(target);
        if let Some(workbench) = self.workbench.as_mut() {
            workbench.return_pending_agent_session(presentation, session);
        }
    }

    /// Consumes the pending reference of a resume that typed nothing and, when `at` is known,
    /// publishes that on the Presentation still bound as `binding`, in one Workbench revision.
    pub(crate) fn give_up_agent_resume(
        &mut self,
        presentation: &orchbee_workbench_protocol::TerminalPresentationId,
        binding: Option<&orchbee_workbench_protocol::PresentationBinding>,
        reason: orchbee_workbench_protocol::AgentNotResumedReason,
        at: Option<u64>,
    ) {
        let Some(workbench) = self.workbench.as_mut() else {
            return;
        };
        match at {
            Some(at) => {
                workbench.give_up_agent_resume(presentation, binding, reason, at);
            }
            None => {
                workbench.take_pending_agent_session(presentation);
            }
        }
    }
}

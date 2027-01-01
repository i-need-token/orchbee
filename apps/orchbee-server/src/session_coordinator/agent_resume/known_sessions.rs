//! What the Session knows of each Agent run's session besides what the run's process and files tell
//! at a capture: the one a line typed here opened, or the one the run was last found in. Some Agents
//! write a title over their command line on macOS and Linux, and an Agent's session store tells the
//! sessions of one directory apart only by time, so neither tells a run's for as long as it runs. It
//! also keeps when a run of each Agent last left each directory of its machine, since a session
//! written there before may be that run's.

use super::{CommandEvidence, Probed, RunAnchor, conversation_ids};
use crate::{
    session_coordinator::{
        ProcessObservationTarget, SessionCoordinator, agent_start,
        process_observation::{Selected, key},
    },
    terminal_titles::TerminalTitles,
};
use orchbee_agent_observation_protocol::AgentReportProvider;
use orchbee_agent_records::{Known, Seen, unix_milliseconds};
use orchbee_server::{AgentResumeProvider, RetainedAgentSession, TerminalAgentBinding};
use orchbee_terminal_protocol::{TerminalObservedCommand, TerminalProcess, TerminalProcessInfo};
use orchbee_workbench_protocol::{PresentationBinding, PresentationTitle};
use std::collections::{BTreeMap, BTreeSet};

/// The session a typed line opens, until the first run published in its terminal decides whether it
/// is that run's.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct Carried {
    pub(crate) session: RetainedAgentSession,
    /// The argument tokens typed after the program.
    pub(crate) arguments: Vec<String>,
    /// The id the shell marks the line's command with, where it marks one.
    pub(crate) line: Option<[u8; 16]>,
    /// The latest command read of that shell before the line's.
    pub(crate) before: Option<[u8; 16]>,
}

impl Carried {
    /// Whether the line started the run of `provider` whose own row holds the arguments `argv`, if
    /// they can be read, while `latest` is the latest command read of its shell. A run a person
    /// started there by hand is never the line's. None as long as only the shell's marks can tell
    /// and none of its commands was read since: an Agent that starts drawing at once is seen before
    /// the mark of its own line.
    pub(crate) fn started(
        &self,
        provider: AgentReportProvider,
        argv: Option<&[String]>,
        latest: Option<TerminalObservedCommand>,
    ) -> Option<bool> {
        let typed = |argv: &[String]| !self.arguments.is_empty() && argv.ends_with(&self.arguments);
        if provider.native_provider_id() != self.session.provider().provider_id() {
            return Some(false);
        }
        if argv.is_some_and(typed) {
            return Some(true);
        }
        let Some(line) = self.line else {
            return Some(false);
        };
        if latest.map(|command| command.id) == self.before {
            return None;
        }
        Some(CommandEvidence::of(latest) == CommandEvidence::Open(line))
    }
}

/// Carried sessions keyed like process samples, each with the exact Terminal generation its line
/// went into.
pub(in crate::session_coordinator) type CarriedSessions =
    BTreeMap<(String, String), (TerminalAgentBinding, Carried)>;

/// How the Session knows a run's session.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(in crate::session_coordinator) enum Source {
    /// A line typed here opened it, so only a hook or the run's own table tells of another.
    Line,
    /// The run told it, or the reference the replaced Server left did.
    Told,
    /// Only its Agent's session store told it, first at this time by the clock of the run's
    /// machine, in Unix milliseconds.
    Store(u64),
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(in crate::session_coordinator) struct KnownSession {
    pub(super) session: RetainedAgentSession,
    pub(super) source: Source,
}

/// Each run's known session, by the run's process id and creation time.
pub(in crate::session_coordinator) type KnownSessions = BTreeMap<(u32, u64), KnownSession>;

/// When a run of an Agent last left a directory, by the Worker of its terminal and both, in Unix
/// milliseconds by this computer's clock.
pub(in crate::session_coordinator) type Departures = BTreeMap<(String, &'static str, String), u64>;

impl SessionCoordinator {
    /// Records that a line typed into `target`'s exact Terminal generation opens `session` there:
    /// with the tokens `arguments`, and marked by its shell as the command `line`. At most one such
    /// line waits for its Agent in a terminal, so the later one counts.
    pub(crate) fn carry_agent_session(
        &mut self,
        target: &ProcessObservationTarget,
        session: RetainedAgentSession,
        arguments: Vec<String>,
        line: Option<[u8; 16]>,
    ) {
        let physical = target.physical();
        let before = (self.latest_command(&physical))
            .map(|command| command.id)
            .filter(|id| Some(*id) != line);
        let carried = Carried {
            session,
            arguments,
            line,
            before,
        };
        self.carried_agent_sessions
            .insert(target.key(), (physical, carried));
    }

    /// Records the session that the Agent start whose command `target`'s shell marked as `line`
    /// opens there, when the `arguments` it gives `provider`'s program name one.
    pub(crate) fn carry_agent_start(
        &mut self,
        target: &ProcessObservationTarget,
        provider: &str,
        arguments: &[String],
        line: [u8; 16],
    ) {
        let session = AgentResumeProvider::from_provider_id(provider).and_then(|provider| {
            let session = conversation_ids::command_line_session(provider, arguments)?;
            Some(session.with_arguments(conversation_ids::carried_options(provider, arguments)))
        });
        if let Some(session) = session {
            self.carry_agent_session(target, session, arguments.to_vec(), Some(line));
        }
    }

    /// Applies one committed sample of `physical` to the session a line opens there: the first
    /// published `run` is in it or drops it, as soon as that can be told, and another generation
    /// drops it.
    pub(in crate::session_coordinator) fn bind_carried_agent_session(
        &mut self,
        physical: &TerminalAgentBinding,
        run: Option<Selected>,
        sample: &TerminalProcessInfo,
    ) {
        let key = key(&physical.binding);
        let Some((into, carried)) = self.carried_agent_sessions.get(&key) else {
            return;
        };
        let started = match run {
            _ if into != physical => None,
            None => return,
            Some(run) => {
                let argv = (sample.processes.iter())
                    .find(|p| p.pid == run.pid() && p.creation_time == run.created())
                    .and_then(TerminalProcess::arguments);
                let latest = self.latest_command(physical);
                let Some(started) = carried.started(run.provider, argv.as_deref(), latest) else {
                    return;
                };
                started.then(|| (run.anchor(), carried.session.clone()))
            }
        };
        self.carried_agent_sessions.remove(&key);
        if let Some((run, session)) = started {
            let source = Source::Line;
            self.known_sessions
                .insert((run.pid, run.created), KnownSession { session, source });
        }
    }

    /// Drops every carried session whose exact Terminal generation is no longer registered: a
    /// binding or generation change, or a Presentation that went away.
    pub(in crate::session_coordinator) fn retain_carried_agent_sessions(
        &mut self,
        registered: &[TerminalAgentBinding],
    ) {
        self.carried_agent_sessions
            .retain(|_, (physical, _)| registered.contains(physical));
    }

    /// Consumes the reference the replaced Server left for the terminal `binding` names, whose Agent
    /// it had recognised: it is the session of `run`, that Agent while its process is still there,
    /// and nobody's once it left.
    pub(in crate::session_coordinator) fn take_up_agent_session(
        &mut self,
        binding: &PresentationBinding,
        run: Option<Selected>,
    ) {
        for (shown, presentation) in self.checkpoint_presentations() {
            if shown != *binding {
                continue;
            }
            if let Some(session) = self.take_pending_agent_session(&presentation)
                && let Some(run) = run
                && run.provider.native_provider_id() == session.provider().provider_id()
            {
                let source = Source::Told;
                self.known_sessions
                    .insert((run.pid(), run.created()), KnownSession { session, source });
            }
        }
    }

    pub(super) fn known_session(&self, run: RunAnchor) -> Option<&KnownSession> {
        self.known_sessions.get(&(run.pid, run.created))
    }

    /// Notes that a capture found `run` in `session`, or in none. Where only its Agent's session
    /// store may have told it, `stored` is when that was read, by the clock of the run's machine in
    /// Unix milliseconds.
    pub(super) fn know_session(
        &mut self,
        run: RunAnchor,
        session: Option<&RetainedAgentSession>,
        stored: Option<u64>,
    ) {
        let Some(session) = session else {
            self.known_sessions.remove(&(run.pid, run.created));
            return;
        };
        let source = match (stored, self.known_session(run)) {
            (None, _) => Source::Told,
            // The store gives the known one back where it tells none.
            (Some(_), Some(known)) if known.session.session_id() == session.session_id() => {
                known.source
            }
            (Some(read), _) => Source::Store(read),
        };
        let session = session.clone();
        self.known_sessions
            .insert((run.pid, run.created), KnownSession { session, source });
    }

    /// Forgets what only a session store told of the runs of `run`'s Agent on the same machine,
    /// that of the Worker `worker`, since the process of `run` started, which is published only
    /// now: the session it told may be that of `run`.
    pub(in crate::session_coordinator) fn doubt_stored_sessions(
        &mut self,
        worker: &str,
        run: Selected,
    ) {
        let started = unix_milliseconds(run.created()).unwrap_or(0);
        let elsewhere = self.known_runs(|machine| machine != worker);
        self.known_sessions.retain(|known_run, known| {
            known.session.provider().provider_id() != run.provider.native_provider_id()
                || !matches!(known.source, Source::Store(since) if since >= started)
                || elsewhere.contains(known_run)
        });
    }

    /// Forgets the sessions of the runs that ended.
    pub(super) fn forget_ended_runs(&mut self) {
        let runs = self.known_runs(|_| true);
        self.known_sessions.retain(|run, _| runs.contains(run));
    }

    /// The process id and creation time of each run whose session may be known, in the terminals of
    /// the Workers that `of` names.
    fn known_runs(&self, of: impl Fn(&str) -> bool) -> BTreeSet<(u32, u64)> {
        (self.proven_runs())
            .filter(|(worker, _)| of(worker))
            .map(|(_, run)| (run.pid(), run.created()))
            .collect()
    }

    /// Notes that `run`, in a terminal of the Worker `worker`, left `directory` or can no longer be
    /// seen there.
    pub(in crate::session_coordinator) fn note_agent_departure(
        &mut self,
        worker: &str,
        run: Selected,
        directory: Option<String>,
    ) {
        if let Some(directory) = directory
            && let Some(now) = agent_start::unix_milliseconds()
        {
            let agent = run.provider.native_provider_id();
            self.agent_departures
                .insert((worker.to_owned(), agent, directory), now);
        }
    }

    /// What the Session saw of the run `probed` is of, for the read of its files.
    pub(super) fn seen(&self, probed: &Probed, titles: &TerminalTitles) -> Seen {
        let probe = &probed.probe;
        let known = self.known_session(probe.anchor).map(|known| Known {
            session: known.session.session_id().to_owned(),
            stored: matches!(known.source, Source::Store(_)),
        });
        let neighbour_left = probe.directory.as_deref().and_then(|directory| {
            self.agent_departures
                .iter()
                .filter(|((worker, agent, left), _)| {
                    *worker == probed.worker
                        && *agent == probe.agent.id()
                        && probed.same_directory(left, directory)
                })
                .map(|(_, at)| *at)
                .max()
        });
        let (generation, identity) = probed.terminal;
        let title = match titles.title(generation, identity) {
            PresentationTitle::Observed { title } => title,
            PresentationTitle::Unavailable {} => None,
        };
        Seen {
            known,
            neighbour_left,
            watched: (self.watched_since(&probed.worker)).and_then(unix_milliseconds),
            entered: probed.entered.clone(),
            title,
            prompted: probed.prompted,
        }
    }
}

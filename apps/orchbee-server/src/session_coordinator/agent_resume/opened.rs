//! The conversation each line this Server composed opens, for the run that line started. An Agent
//! that writes its title over its arguments, as Pi does on macOS and Linux, leaves no command line
//! that names its conversation, so the id the Server put on the line is kept for it here. It
//! belongs to one process: the run published in that exact Terminal incarnation while the shell's
//! latest command, still open, is that line. It ends with that process, so an Agent a person starts
//! there afterwards never inherits it. The binding record hands the process and a digest of the
//! conversation, never its id, to the Server that takes the Session over, which reads the id from
//! the checkpoint's own reference. It decides no capture: the capture rule orders it among the
//! process sources.

use super::super::{
    ProcessObservationTarget, SessionCoordinator,
    process_observation::{Selected, key, runs_in},
};
use super::{ProcessSourceEntry, ProcessSourceKind, RunAnchor, conversation_ids};
use crate::binding_record::{RecordedConversation, RecordedRun};
use orchbee_agent_observation_protocol::{AgentInvocationMode, AgentReportProvider};
use orchbee_capability_node_protocol::HostTerminalIdentity;
use orchbee_server::{AgentResumeProvider, RetainedAgentSession, TerminalAgentBinding};
use orchbee_terminal_protocol::{TerminalObservedCommand, TerminalProcessInfo};
use std::collections::BTreeMap;

/// Each terminal's opened conversation, keyed like process samples.
pub(in crate::session_coordinator) type OpenedConversations = BTreeMap<(String, String), Opened>;

#[derive(Clone, Debug, Eq, PartialEq)]
pub(in crate::session_coordinator) enum Opened {
    /// A line opens it in this Terminal incarnation, and no run is seen in it yet. `command` is the
    /// id the shell marks that line with, once known.
    Line {
        terminal: HostTerminalIdentity,
        command: Option<[u8; 16]>,
        session: RetainedAgentSession,
    },
    /// This run, which the line started, was started in it.
    Run {
        run: RunAnchor,
        session: RetainedAgentSession,
    },
    /// The Server this one replaced recorded this run in the conversation with this digest, and no
    /// sample has shown the terminal here yet.
    Recorded {
        run: RunAnchor,
        conversation: [u8; 32],
    },
}

/// The conversation the arguments of a line that starts `provider` open, read by the rules a
/// sampled command line is read by: only when they start an interactive run and bind exactly one
/// valid id.
pub(in crate::session_coordinator) fn opened_by(
    provider: &str,
    arguments: &[String],
) -> Option<RetainedAgentSession> {
    let mode =
        AgentReportProvider::from_native_provider_id(provider)?.classify_invocation(arguments);
    (mode == AgentInvocationMode::Interactive)
        .then(|| {
            conversation_ids::command_line_session(
                AgentResumeProvider::from_provider_id(provider)?,
                arguments,
            )
        })
        .flatten()
}

/// The digest a binding record names `session` by.
fn digest(session: &RetainedAgentSession) -> [u8; 32] {
    use sha2::Digest as _;
    let named = format!(
        "{}\n{}",
        session.provider().provider_id(),
        session.session_id()
    );
    sha2::Sha256::digest(named.as_bytes()).into()
}

/// Whether `latest`, the shell's latest command, is the line marked `own` and still open.
fn holds(own: [u8; 16], latest: TerminalObservedCommand) -> bool {
    latest.id == own && !latest.completed
}

impl SessionCoordinator {
    /// Notes that a line this Server types, or a new shell's first command, opens `session` in
    /// `target`'s exact Terminal incarnation, in place of whatever was noted there. `command` is the
    /// run token the line carries; [`Self::mark_opening_line`] gives a first command's later.
    pub(crate) fn open_conversation(
        &mut self,
        target: &ProcessObservationTarget,
        session: RetainedAgentSession,
        command: Option<[u8; 16]>,
    ) {
        self.opened_conversations.insert(
            target.key(),
            Opened::Line {
                terminal: target.target.identity,
                command,
                session,
            },
        );
    }

    /// Notes that the shell marked the first command of `target`'s terminal, which opens a
    /// conversation, with the id `own`.
    pub(crate) fn mark_opening_line(&mut self, target: &ProcessObservationTarget, own: [u8; 16]) {
        if let Some(Opened::Line {
            terminal, command, ..
        }) = self.opened_conversations.get_mut(&target.key())
            && *terminal == target.target.identity
        {
            command.get_or_insert(own);
        }
    }

    /// Follows `physical`'s opened conversation through one committed sample: `run` is the run
    /// published there and `latest` the shell's latest command, where a frame read with this very
    /// sample names it.
    pub(in crate::session_coordinator) fn follow_opened_conversation(
        &mut self,
        physical: &TerminalAgentBinding,
        run: Option<Selected>,
        latest: Option<TerminalObservedCommand>,
        sample: &TerminalProcessInfo,
    ) {
        let key = key(&physical.binding);
        let Some(opened) = self.opened_conversations.remove(&key) else {
            return;
        };
        let next = match opened {
            Opened::Line { terminal, .. } if terminal != physical.identity => None,
            Opened::Line {
                command: Some(own),
                session,
                terminal,
            } => match (run, latest) {
                // The shell names only its latest command, so once that is another one, or this one
                // ended, a run that is there may be anyone's.
                (Some(run), Some(latest)) => (holds(own, latest)
                    && run.provider.native_provider_id() == session.provider().provider_id())
                .then(|| Opened::Run {
                    run: run.anchor(),
                    session,
                }),
                _ => Some(Opened::Line {
                    command: Some(own),
                    session,
                    terminal,
                }),
            },
            // From here the reference lives and ends with that run. One it was not opened in, as an
            // older checkpoint may hold, is not its conversation.
            Opened::Recorded { run, conversation } => {
                let own = |session: &RetainedAgentSession| digest(session) == conversation;
                self.take_shown_agent_session(physical, |session| {
                    runs_in(run, sample) || own(session)
                })
                .filter(own)
                .map(|session| Opened::Run { run, session })
            }
            opened @ (Opened::Line { command: None, .. } | Opened::Run { .. }) => Some(opened),
        };
        // The process that holds it is still there, and no other run took its place.
        let stands =
            |held: RunAnchor| run.is_none_or(|run| run.anchor() == held) && runs_in(held, sample);
        if let Some(next) = next
            && match &next {
                Opened::Run { run, .. } => stands(*run),
                Opened::Line { .. } | Opened::Recorded { .. } => true,
            }
        {
            self.opened_conversations.insert(key, next);
        }
    }

    /// Each run an opened conversation is held for, as the process source it is.
    pub(super) fn opened_entries(&self) -> impl Iterator<Item = ProcessSourceEntry> + '_ {
        self.opened_conversations
            .values()
            .filter_map(|opened| match opened {
                Opened::Run { run, session } => Some(ProcessSourceEntry {
                    anchor: *run,
                    session: session.clone(),
                    kind: ProcessSourceKind::OpenedLine,
                }),
                Opened::Line { .. } | Opened::Recorded { .. } => None,
            })
    }

    /// The conversation held for a run in `physical`'s terminal that no sample has settled again
    /// since a Server or a Worker took the terminal over; the last sample still showed its process.
    pub(super) fn unsettled_opened_conversation(
        &self,
        physical: &TerminalAgentBinding,
    ) -> Option<RetainedAgentSession> {
        match self.opened_conversations.get(&key(&physical.binding))? {
            Opened::Run { session, .. } if self.published_run(physical).is_none() => {
                Some(session.clone())
            }
            Opened::Run { .. } | Opened::Line { .. } | Opened::Recorded { .. } => None,
        }
    }

    /// Every run in a conversation a line opened, as the binding record keeps them.
    pub(in crate::session_coordinator) fn recorded_conversations(
        &self,
    ) -> Vec<RecordedConversation> {
        self.opened_conversations
            .iter()
            .filter_map(|((worker_id, terminal_id), opened)| {
                let (run, conversation) = match opened {
                    Opened::Run { run, session } => (*run, digest(session)),
                    Opened::Recorded { run, conversation } => (*run, *conversation),
                    Opened::Line { .. } => return None,
                };
                Some(RecordedConversation {
                    run: RecordedRun {
                        worker_id: worker_id.clone(),
                        terminal_id: terminal_id.clone(),
                        run,
                    },
                    conversation,
                })
            })
            .collect()
    }

    /// Takes up the runs a binding record kept in the conversations their lines opened, for the
    /// terminals a takeover bound here. A terminal this Server started anew can have the id one of
    /// the record's had: no run of the record is in it, and its reference is for its own resume.
    pub(crate) fn carry_opened_conversations(&mut self, recorded: &[RecordedConversation]) {
        for recorded in recorded {
            let RecordedRun {
                worker_id,
                terminal_id,
                run,
            } = &recorded.run;
            let terminal = (worker_id.clone(), terminal_id.clone());
            if self.known_conversations.took_over(&terminal) {
                self.opened_conversations.insert(
                    terminal,
                    Opened::Recorded {
                        run: *run,
                        conversation: recorded.conversation,
                    },
                );
            }
        }
    }
}

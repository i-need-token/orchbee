//! The conversation the Agent in a terminal is in, comes back to or left, for a Client that shows
//! it, whichever machine runs the terminal. The Session lock is held only to name the Agent's run;
//! what the Agent's files say of it is read outside it, for a terminal of another machine as that
//! machine told last.

use super::{InterfaceStream, LocalTerminalService};
use crate::{
    agent_files::Unsaid,
    session_coordinator::{ConversationAgent, comes_back, conversation_name},
};
use orchbee_agent_records::{Location, RunProbe, SideExchange, WrittenAnswer};
use orchbee_workbench_protocol::{
    AgentConversation, AgentConversationAbsence as Absence, AgentConversationName,
    AgentConversationPlace, AgentConversationPresence as Presence, TerminalPresentationId,
    WorkbenchPlacement,
};
use std::time::{Duration, Instant};

/// How long the Session may take to see whether an Agent runs in a terminal, as after its Server
/// started, before one that it cannot tell counts as none.
const SETTLES: Duration = Duration::from_secs(5);
/// How long what this computer's files said stands before they are read again.
const READ_AGAIN_AFTER: Duration = Duration::from_secs(1);
/// The same for what another machine told, which reads no file here.
const TOLD_AGAIN_AFTER: Duration = Duration::from_millis(250);

/// What one conversation stream keeps between two looks.
#[derive(Debug, Default)]
pub(crate) struct ConversationMemory {
    /// The conversation a run was last found in, once it had a record.
    last: Option<AgentConversationName>,
    /// Since when the Session has not told whether an Agent runs in the terminal.
    unsettled: Option<Instant>,
    /// Whether the terminal runs on another machine.
    far: bool,
}

impl ConversationMemory {
    /// The conversation a run was last found in.
    pub(crate) const fn last(&self) -> Option<&AgentConversationName> {
        self.last.as_ref()
    }

    /// How long what was found stands before the next look.
    pub(crate) const fn stands(&self) -> Duration {
        if self.far {
            TOLD_AGAIN_AFTER
        } else {
            READ_AGAIN_AFTER
        }
    }

    /// Whether to wait at `now` for the Session to see whether an Agent runs in the terminal, which
    /// it has when `settled`.
    fn settles(&mut self, settled: bool, now: Instant) -> bool {
        if settled {
            self.unsettled = None;
            return false;
        }
        let since = *self.unsettled.get_or_insert(now);
        now.saturating_duration_since(since) < SETTLES
    }
}

const fn absent(reason: Absence) -> AgentConversation {
    AgentConversation::Absent { reason }
}

impl LocalTerminalService {
    /// Whether the Session saw last that no Agent runs in `presentation`'s terminal.
    pub(crate) fn agent_exited(&self, presentation: &TerminalPresentationId) -> bool {
        self.coordinator
            .lock()
            .is_ok_and(|coordinator| coordinator.agent_exited(presentation.as_str()))
    }

    /// The run of the Agent in `presentation`'s terminal and the machine it is on, for who asks what
    /// its files say.
    pub(crate) fn agent_run(
        &self,
        presentation: &TerminalPresentationId,
    ) -> Option<(WorkbenchPlacement, RunProbe)> {
        let coordinator = self.coordinator.lock().ok()?;
        coordinator.conversation_probe(presentation).ok()
    }

    /// The question that the screen of the run `probe` on `machine` shows as `shown` beside the
    /// conversation it has open, which may have no record yet, as the Agent's record holds it.
    pub(crate) fn agent_side_question(
        &self,
        (machine, probe): &(WorkbenchPlacement, RunProbe),
        shown: &str,
    ) -> Option<SideExchange> {
        self.agent_files.side(machine, probe, shown)
    }

    /// The answer the Agent in the terminal of `stream` writes now in `conversation`; none while it
    /// writes none, and where its files cannot be read this time.
    pub(crate) fn agent_written_answer(
        &self,
        stream: &InterfaceStream,
        conversation: &AgentConversationName,
    ) -> Option<WrittenAnswer> {
        self.agent_files.written(stream.machine()?, conversation)
    }

    /// The record of the conversation the Agent in `presentation`'s terminal is in, comes back to or
    /// left, or that of the conversation's subagent `subagent`. `last` is the conversation the Client
    /// knew there before `memory` held any, and `machines` says whether that Client shows those of
    /// other machines.
    pub(crate) fn agent_conversation(
        &self,
        presentation: &TerminalPresentationId,
        subagent: Option<&str>,
        last: Option<&AgentConversationName>,
        machines: bool,
        memory: &mut ConversationMemory,
    ) -> AgentConversation {
        let resuming = self.agent_resume.resuming();
        let agent = match self.coordinator.lock() {
            Ok(coordinator) => coordinator.conversation_agent(presentation, &resuming),
            Err(_) => Err(Absence::NotFound),
        };
        let (machine, agent) = match agent {
            Ok(found) => found,
            Err(reason) => return absent(reason),
        };
        memory.far = machine != WorkbenchPlacement::Local;
        if memory.far && !machines {
            return absent(Absence::OtherMachine);
        }
        let settled = !matches!(agent, ConversationAgent::Unsettled);
        let settles = memory.settles(settled, Instant::now());
        let (known, presence, absence) = match agent {
            ConversationAgent::Runs(probe) => {
                let returns = probe.returns.clone();
                let (probe, location) = match self.agent_files.record(&machine, probe, subagent) {
                    Ok(told) => told,
                    Err(unsaid) => return absent(unsaid.into()),
                };
                let Location {
                    mut conversation,
                    found,
                    recorded,
                } = location;
                if let Some(found) = found.as_ref().filter(|_| recorded) {
                    memory.last = Some(found.conversation.clone());
                }
                let returned =
                    returns.is_some() && probe.returns == returns && !comes_back(&conversation);
                let moved = found
                    .as_ref()
                    .filter(|found| probe.found.as_ref() != Some(*found));
                if (returned || moved.is_some())
                    && let Ok(mut coordinator) = self.coordinator.lock()
                {
                    if returned {
                        coordinator.agent_returned(presentation);
                    }
                    if let Some(found) = moved {
                        coordinator.find_conversation(
                            probe.anchor,
                            probe.found.as_ref(),
                            found.clone(),
                        );
                    }
                }
                // The Agent's own files tell only whether another run holds it, not in which terminal.
                if let (None, Some(found), AgentConversation::Located { also_open_in, .. }) =
                    (subagent, &found, &mut conversation)
                    && found.shared
                    && let Some(presentation_id) = self
                        .open_conversations(&machine)
                        .terminal_of(&found.conversation, Some(presentation))
                {
                    *also_open_in = Some(AgentConversationPlace::Presentation { presentation_id });
                }
                return conversation;
            }
            ConversationAgent::Returns(session) => {
                self.note_conversation_view(presentation);
                let Some(known) = conversation_name(&session) else {
                    return absent(Absence::UnsupportedAgent);
                };
                (Some(known), Presence::Returning, Absence::Returning)
            }
            ConversationAgent::Left | ConversationAgent::Unsettled => {
                let known = memory.last().or(last).cloned();
                if settles {
                    (known, Presence::Unsettled, Absence::Unsettled)
                } else {
                    (known, Presence::Left, Absence::NoAgent)
                }
            }
        };
        let conversation = known
            .map(|known| self.agent_files.known(&machine, known, presence, subagent))
            .transpose();
        match conversation {
            Ok(conversation) => conversation.flatten().unwrap_or(absent(absence)),
            // What cannot be told of the conversation it left leaves the terminal without one.
            Err(Unsaid::Failed) => absent(absence),
            Err(unsaid) => absent(unsaid.into()),
        }
    }
}

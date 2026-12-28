//! The Agent conversations one Client connection shows. Each `conversation` stream of the Panel
//! Agent protocol holds a lease while it stays open: the record it last named, located again at
//! most once a second while the stream is evaluated, and released when the stream closes or fails.
//! Before there is an Agent to read of, each evaluation looks whether one came, and what a lease
//! names stands no longer once the Session sees that the Agent has exited.
//! The connection's File Bar relays `fs.follow` only for a record, or a file in a folder, that a
//! lease of the same Presentation names now, and ends a follow once none does; so an Agent's
//! files are read for a Client only while it shows that conversation, and only for that Client's
//! connection. The leases name files and hold no content; nothing here reads a file.

use crate::file_bar::FollowAdmission;
use crate::session_coordinator::RecordMemory;
use orchbee_workbench_protocol::{
    AgentConversation, AgentConversationAbsence, AgentConversationName, AgentConversationPresence,
    TerminalPresentationId, WorkbenchRequestId,
};
use std::{
    collections::HashMap,
    path::{Component, Path},
    sync::{Mutex, MutexGuard, PoisonError},
    time::{Duration, Instant},
};

/// How long a located record stands before a stream's evaluation locates it again.
const RELOCATE_AFTER: Duration = Duration::from_secs(1);

/// The open conversation streams of one Client connection, by request.
#[derive(Default)]
pub(crate) struct AgentConversations {
    leases: Mutex<HashMap<WorkbenchRequestId, Lease>>,
}

struct Lease {
    presentation: TerminalPresentationId,
    /// Whether it names a subagent's record.
    subagent: bool,
    /// Whether no Agent ran in the terminal any more as the record was located.
    exited: bool,
    conversation: AgentConversation,
    located: Instant,
    memory: RecordMemory,
}

impl Lease {
    /// Whether what it names stands at `now` without another look: for a second after one that read
    /// an Agent's files. One that found no Agent, with no conversation `known` that one left there,
    /// read none, so that the next evaluation looks again and an Agent that comes back to its
    /// conversation shows in it at once.
    fn stands(&self, known: bool, now: Instant) -> bool {
        let nobody = matches!(
            self.conversation,
            AgentConversation::Absent {
                reason: AgentConversationAbsence::NoAgent | AgentConversationAbsence::Unsettled
            }
        );
        (!nobody || known || self.memory.last().is_some())
            && now.duration_since(self.located) < RELOCATE_AFTER
    }
}

impl AgentConversations {
    fn leases(&self) -> MutexGuard<'_, HashMap<WorkbenchRequestId, Lease>> {
        self.leases.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// The conversation this connection shows `presentation`'s Agent in now, unless it shows only
    /// one of a subagent.
    pub(crate) fn shown(
        &self,
        presentation: &TerminalPresentationId,
    ) -> Option<AgentConversationName> {
        self.leases()
            .values()
            .filter(|lease| lease.presentation == *presentation && !lease.subagent)
            .find_map(|lease| match &lease.conversation {
                AgentConversation::Located {
                    provider,
                    conversation_id,
                    agent: AgentConversationPresence::Here,
                    ..
                } => Some(AgentConversationName {
                    provider: *provider,
                    conversation_id: conversation_id.clone(),
                }),
                AgentConversation::Located { .. } | AgentConversation::Absent { .. } => None,
            })
    }

    /// The record the stream `request` of `presentation` names now, a `subagent`'s or the
    /// conversation's: the one it named while that stands and its Agent has not `exited`, else what
    /// `locate` finds, which runs without the lock. `known` says whether the Client named a
    /// conversation it knew there, and `moved` hears when what was found is of another conversation
    /// than the stream named last.
    pub(crate) fn answer(
        &self,
        request: &WorkbenchRequestId,
        presentation: &TerminalPresentationId,
        (subagent, known): (bool, bool),
        exited: impl Fn() -> bool,
        locate: impl FnOnce(&mut RecordMemory) -> AgentConversation,
        moved: impl FnOnce(),
    ) -> AgentConversation {
        let now = Instant::now();
        let held = self
            .leases()
            .remove(request)
            .filter(|lease| lease.presentation == *presentation);
        let mut lease = match held {
            Some(lease) if lease.stands(known, now) && (lease.exited || !exited()) => lease,
            held => {
                let (last, mut memory) = held
                    .map(|lease| (Some(lease.conversation), lease.memory))
                    .unwrap_or_default();
                let exited = exited();
                let conversation = locate(&mut memory);
                if last.is_some_and(|last| identity(&last) != identity(&conversation)) {
                    moved();
                }
                Lease {
                    presentation: presentation.clone(),
                    subagent,
                    exited,
                    conversation,
                    located: now,
                    memory,
                }
            }
        };
        let conversation = lease.conversation.clone();
        lease.presentation = presentation.clone();
        self.leases().insert(request.clone(), lease);
        conversation
    }

    /// Releases the lease of the stream `request`, which closed.
    pub(crate) fn end(&self, request: &WorkbenchRequestId) {
        self.leases().remove(request);
    }
}

impl FollowAdmission for AgentConversations {
    fn admits(&self, presentation: &str, path: &str) -> bool {
        self.leases().values().any(|lease| {
            lease.presentation.as_str() == presentation
                && match &lease.conversation {
                    AgentConversation::Located {
                        record,
                        directory,
                        earlier,
                        ..
                    } => {
                        record.as_deref() == Some(path)
                            || directory.as_deref().is_some_and(|d| inside(d, path))
                            || earlier
                                .iter()
                                .any(|part| part.record == path || inside(&part.directory, path))
                    }
                    AgentConversation::Absent { .. } => false,
                }
        })
    }
}

/// Which conversation `conversation` names; none for one without a record.
fn identity(conversation: &AgentConversation) -> Option<&str> {
    match conversation {
        AgentConversation::Located {
            conversation_id, ..
        } => Some(conversation_id),
        AgentConversation::Absent { .. } => None,
    }
}

/// Whether `path` names a file beneath `directory`, spelled as `directory` is, without a step out.
fn inside(directory: &str, path: &str) -> bool {
    Path::new(path).strip_prefix(directory).is_ok_and(|rest| {
        rest.components().next().is_some()
            && rest
                .components()
                .all(|component| matches!(component, Component::Normal(_)))
    })
}

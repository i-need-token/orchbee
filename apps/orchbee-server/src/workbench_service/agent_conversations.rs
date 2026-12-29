//! The Agent conversations one Client connection shows. Each `conversation` stream of the Panel
//! Agent protocol holds a lease while it stays open: the record it last named, located again at
//! most once a second while the stream is evaluated, or as soon as another machine that runs the
//! terminal told of it, and released when the stream closes or fails.
//! Before there is an Agent to read of, each evaluation looks whether one came, and what a lease
//! names stands no longer once the Session sees that the Agent has exited.
//! The connection's File Bar relays `fs.follow` only for a record, or a file in a folder, that a
//! lease of the same Presentation names now, and ends a follow once none does; so an Agent's
//! files are read for a Client only while it shows that conversation, and only for that Client's
//! connection. The leases name files and hold no content; nothing here reads a file.

use crate::{file_bar::FollowAdmission, local_terminal_service::ConversationMemory};
use orchbee_workbench_protocol::{
    AgentConversation, AgentConversationAbsence, AgentConversationName, AgentConversationPresence,
    TerminalPresentationId, WorkbenchRequestId,
};
use std::{
    collections::HashMap,
    sync::{Mutex, MutexGuard, PoisonError},
    time::Instant,
};

#[cfg(test)]
mod tests;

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
    memory: ConversationMemory,
}

impl Lease {
    /// Whether what it names stands at `now` without another look, as it does for a while after one
    /// that asked an Agent's files. One that found no Agent, with no conversation `known` that one
    /// left there, asked none, so that the next evaluation looks again and an Agent that comes back
    /// to its conversation shows in it at once.
    fn stands(&self, known: bool, now: Instant) -> bool {
        let nobody = matches!(
            self.conversation,
            AgentConversation::Absent {
                reason: AgentConversationAbsence::NoAgent | AgentConversationAbsence::Unsettled
            }
        );
        (!nobody || known || self.memory.last().is_some())
            && now.duration_since(self.located) < self.memory.stands()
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
        locate: impl FnOnce(&mut ConversationMemory) -> AgentConversation,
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
/// Both are of the machine that runs the terminal, whose rules the spelling of `directory` tells: a
/// rooted path is a POSIX one, where only `/` separates, and any other is a Windows one, where a
/// colon would name another drive or stream and a name's trailing dots and spaces do not count.
fn inside(directory: &str, path: &str) -> bool {
    let posix = directory.starts_with('/');
    let separates = |character: char| character == '/' || (!posix && character == '\\');
    let directory = directory.trim_end_matches(separates);
    let plain = |part: &str| {
        !matches!(part, "" | "." | "..")
            && (posix || !(part.contains(':') || part.ends_with(['.', ' '])))
    };
    path.strip_prefix(directory)
        .and_then(|rest| rest.strip_prefix(separates))
        .is_some_and(|rest| rest.split(separates).all(plain))
}

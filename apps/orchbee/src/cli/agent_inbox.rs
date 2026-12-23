//! The messages that come to the Agent which runs a wait. Most Agents read one only once the wait
//! has ended, so the wait ends for it: two Agents that wait for each other, or a child that waits
//! for an answer of the Agent that waits for it, would otherwise do so for good. The Session tells
//! the wait of each such message once, and never what it says.

use super::{agent_answer::request, caller_context::CallerTerminal};
use crate::local_client::LocalClient;
use orchbee_connection_handshake::AGENT_ORCHESTRATION;
use orchbee_local_ipc::LocalIo;
use orchbee_workbench_protocol::{
    PanelAgentAction, PanelAgentOutcome, SessionId, Snapshot, TerminalPresentationId,
};
use std::time::{Duration, Instant};

/// How long a wait still goes on once a message came. An Agent often ends its turn right after one,
/// which ends a wait for it with all it said.
const GOES_ON: Duration = Duration::from_secs(6);

/// What came to the Agent that runs a wait since the wait began; nothing where no Agent does.
#[derive(Default)]
pub(super) struct Inbox {
    own: Option<(SessionId, TerminalPresentationId)>,
    came: Option<Instant>,
}

impl Inbox {
    /// That of the Agent in `caller`'s terminal, as `snapshot` shows it.
    pub(super) fn of(caller: Option<&CallerTerminal>, snapshot: &Snapshot) -> Self {
        let own = caller
            .and_then(|caller| caller.presentation(snapshot))
            .and_then(|own| TerminalPresentationId::parse(&own).ok())
            .map(|own| (snapshot.session_id.clone(), own));
        Self { own, came: None }
    }

    /// Asks over `client` whether a message came, and tells whether the wait ends for one. A Session
    /// that does not say lets the wait go on.
    pub(super) fn ends_wait(
        &mut self,
        client: &mut LocalClient,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> bool {
        if self.came.is_none()
            && let Some((session, own)) = &self.own
            && arrived(client, session, own, deadline, wake)
        {
            self.came = Some(Instant::now());
        }
        self.came.is_some_and(|came| came.elapsed() >= GOES_ON)
    }
}

fn arrived(
    client: &mut LocalClient,
    session: &SessionId,
    own: &TerminalPresentationId,
    deadline: Instant,
    wake: Option<LocalIo<'_>>,
) -> bool {
    if !client.server_serves(AGENT_ORCHESTRATION) {
        return false;
    }
    let action = PanelAgentAction::MessageArrived {
        presentation_id: own.clone(),
    };
    request(session, action)
        .and_then(|request| client.panel_agent(request, deadline, wake).ok())
        .is_some_and(|reply| {
            matches!(
                reply.outcome,
                PanelAgentOutcome::MessageArrived { arrived: true, .. }
            )
        })
}

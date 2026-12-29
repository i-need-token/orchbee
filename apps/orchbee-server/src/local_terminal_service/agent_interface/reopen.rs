//! Opens Antigravity CLI again in the terminal it exited in, for a person who goes on with its
//! conversation: one line typed into the shell it ran in, as a managed restart types an Agent's
//! resume, through the Host's prompt gate, so nothing goes in beside what a person typed there or
//! into another program. `../../../docs/agent-interface.md#opening-an-agent-again` owns the rules.
use std::time::{Duration, Instant};

use orchbee_agent_observation_protocol::AgentReportProvider;
use orchbee_client_server_protocol::SendPromptState;
use orchbee_server::{AgentResumeProvider, RetainedAgentSession};
use orchbee_workbench_protocol::{
    AgentConversationProvider, AgentInterfaceResult, AgentInterfaceStatus as Status,
    AgentInterfaceStop as Reason, PanelAgentFailure as Failure, PresentationBinding, SessionId,
    TerminalPresentationId, WorkbenchPlacement,
};

use super::super::{
    LocalTerminalService,
    agent_line::reopening,
    prompt_line::{self, Answer},
    prompt_readiness::{MarkedShell, Readiness, Refusal, readiness},
};
use super::{CLAIM_TIME, Place};

/// How long the shell may take to wait for a line, as after the Agent only just exited.
const PROMPT_TIME: Duration = Duration::from_secs(8);
/// How long the Agent may take to run once its line went in.
const START_TIME: Duration = Duration::from_secs(20);
/// The time between two reads of the terminal.
const POLL: Duration = Duration::from_millis(250);
/// How long the shell must wait for the next line with no Agent running before the line counts as
/// one that opened none: identification names a new process only after it saw it twice.
const BACK: Duration = Duration::from_secs(3);

/// What one try to type the line came to.
enum Try {
    Typed,
    /// Nothing went in, and the shell may take the line later.
    Later(Reason),
    Never(AgentInterfaceResult),
}

const fn refused(reason: Reason) -> AgentInterfaceResult {
    AgentInterfaceResult {
        status: Status::Refused,
        reason: Some(reason),
    }
}

const fn unknown(reason: Reason) -> AgentInterfaceResult {
    AgentInterfaceResult {
        status: Status::Unknown,
        reason: Some(reason),
    }
}

/// What the Agent that runs at `place` makes of opening Antigravity CLI there: nothing where none
/// runs, done where it already is.
fn running(place: &Place) -> Option<AgentInterfaceResult> {
    place.run.map(|run| {
        if run.provider == AgentReportProvider::Antigravity {
            AgentInterfaceResult {
                status: Status::Confirmed,
                reason: None,
            }
        } else {
            refused(Reason::StateChanged)
        }
    })
}

impl LocalTerminalService {
    /// Opens Antigravity CLI, the one Agent it opens, again in the Presentation's terminal while it
    /// shows `expected`: in `conversation`, or in a new one without it. Confirmed once it runs there.
    pub(super) fn reopen_agent(
        &self,
        session: &SessionId,
        presentation_id: &TerminalPresentationId,
        expected: &PresentationBinding,
        (provider, conversation): (AgentConversationProvider, Option<&str>),
    ) -> Result<AgentInterfaceResult, Failure> {
        self.require_session(session)?;
        if provider != AgentConversationProvider::Antigravity {
            return Ok(refused(Reason::Unsupported));
        }
        let place = || self.interface_place(session, presentation_id, expected);
        let first = place()?;
        if first.machine != WorkbenchPlacement::Local {
            return Ok(refused(Reason::Unsupported));
        }
        let terminal_id = first.target.target.terminal_id.as_bytes();
        let Some(_claim) = self.agent_interfaces.claim(terminal_id, CLAIM_TIME) else {
            return Ok(refused(Reason::Busy));
        };
        let until = Instant::now() + PROMPT_TIME;
        loop {
            let now = place()?;
            if let Some(result) = running(&now) {
                return Ok(result);
            }
            match self.type_reopening(&now, conversation) {
                Try::Typed => break,
                Try::Never(result) => return Ok(result),
                Try::Later(reason) if Instant::now() + POLL >= until => return Ok(refused(reason)),
                Try::Later(_) => std::thread::sleep(POLL),
            }
        }
        let until = Instant::now() + START_TIME;
        let mut back: Option<Instant> = None;
        while Instant::now() < until {
            std::thread::sleep(POLL);
            let now = place()?;
            if let Some(result) = running(&now) {
                return Ok(result);
            }
            let facts = self
                .request_resume_facts(now.target.clone())
                .unwrap_or_default();
            if !matches!(readiness(&facts, None), Readiness::Try(_)) {
                back = None;
            } else if back.get_or_insert_with(Instant::now).elapsed() >= BACK {
                return Ok(refused(Reason::NoEffect));
            }
        }
        Ok(unknown(Reason::NoEffect))
    }

    /// Types the line once where the shell at `place` waits for one now.
    fn type_reopening(&self, place: &Place, conversation: Option<&str>) -> Try {
        let facts = self
            .request_resume_facts(place.target.clone())
            .unwrap_or_default();
        let shell = match readiness(&facts, None) {
            Readiness::Try(shell) | Readiness::Silent(shell) => shell,
            Readiness::Wait => return Try::Later(Reason::NotDelivered),
            // What the Agent started may outlive it for a moment.
            Readiness::Refuse(Refusal::NotIdle) => return Try::Later(Reason::StateChanged),
            Readiness::Refuse(_) => return Try::Never(refused(Reason::Unsupported)),
        };
        let provider = AgentResumeProvider::Antigravity;
        let Ok(options) = self
            .coordinator
            .lock()
            .map(|coordinator| coordinator.last_run_options(&place.physical, provider))
        else {
            return Try::Later(Reason::NotDelivered);
        };
        let powershell = shell == MarkedShell::ManagedPowerShell;
        let Some(request) = reopening(provider, conversation, options, shell)
            .and_then(|line| prompt_line::request(&place.target, &line, powershell))
        else {
            return Try::Never(refused(Reason::NotDelivered));
        };
        let message = self.deliver_send(&request, |coordinator, sent| {
            let admitted = *sent == place.target.target;
            if admitted
                && let Some(session) =
                    conversation.and_then(|id| RetainedAgentSession::new(provider, id))
            {
                coordinator.expect_agent_return(&place.target, session);
            }
            admitted
        });
        let answer = prompt_line::answer(&message);
        if !matches!(answer, Answer::Accepted)
            && let Ok(mut coordinator) = self.coordinator.lock()
        {
            coordinator.drop_agent_return(&place.target);
        }
        match answer {
            Answer::Accepted => Try::Typed,
            // Only the person can say what becomes of what they typed there.
            Answer::Refused(SendPromptState::InputPending) => Try::Later(Reason::DraftPresent),
            Answer::Refused(SendPromptState::Unmarked) => Try::Later(Reason::Unsupported),
            Answer::Refused(_) => Try::Later(Reason::NotDelivered),
            Answer::GateUnsupported => Try::Never(refused(Reason::Unsupported)),
            Answer::Failed => Try::Never(unknown(Reason::NotDelivered)),
        }
    }
}

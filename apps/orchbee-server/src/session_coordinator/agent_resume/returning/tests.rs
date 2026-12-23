use super::Return;
use orchbee_agent_observation_protocol::AgentReportProvider;
use orchbee_capability_node_protocol::{
    HostCreationId, HostEpoch, HostTerminalId, HostTerminalIdentity, WorkerGeneration,
};
use orchbee_server::{AgentResumeProvider, RetainedAgentSession, TerminalAgentBinding};
use orchbee_terminal_protocol::TerminalObservedCommand;
use orchbee_workbench_protocol::{PresentationBinding, TerminalId, WorkerId};
use std::{
    num::NonZeroU64,
    time::{Duration, Instant},
};

const BEFORE: [u8; 16] = [1; 16];
const LINE: [u8; 16] = [2; 16];

fn opened(typed: Instant) -> Return {
    Return {
        terminal: TerminalAgentBinding {
            binding: PresentationBinding {
                terminal_id: TerminalId::parse(&format!("{:032x}", 1)).unwrap(),
                worker_id: WorkerId::parse(&format!("{:032x}", 2)).unwrap(),
            },
            worker_generation: WorkerGeneration::new(NonZeroU64::MIN),
            identity: HostTerminalIdentity::new(
                HostCreationId::from_bytes([1; 16]).unwrap(),
                HostEpoch::from_bytes([2; 16]).unwrap(),
                HostTerminalId::from_bytes([3; 16]).unwrap(),
            ),
        },
        session: RetainedAgentSession::new(
            AgentResumeProvider::Antigravity,
            "0f8fad5b-d9cb-469f-a165-70867728950e",
        )
        .unwrap(),
        typed,
        before: Some(BEFORE),
    }
}

fn completed(id: [u8; 16]) -> Option<TerminalObservedCommand> {
    Some(TerminalObservedCommand {
        id,
        completed: true,
        exit_code: 0,
        start_row: 0,
        start_column: 0,
        end_row: 0,
        end_column: 0,
        generation: NonZeroU64::MIN,
        output_epoch: NonZeroU64::MIN,
        started_at: None,
    })
}

/// A view that waits for an Agent goes on waiting only while that one can still come: neither a
/// line that ended, another Agent nor one that hangs before its conversation holds it.
#[test]
fn an_agent_comes_back_until_its_line_ends_another_runs_or_its_time_is_over() {
    let typed = Instant::now();
    let back = opened(typed);
    let comes =
        |run, latest, seconds| back.comes(run, latest, typed + Duration::from_secs(seconds));
    let own = Some(AgentReportProvider::Antigravity);
    assert!(comes(None, None, 1));
    assert!(comes(None, completed(BEFORE), 1));
    assert!(!comes(None, completed(LINE), 1));
    assert!(!comes(None, None, 30));
    assert!(comes(own, None, 30));
    assert!(!comes(own, None, 90));
    assert!(!comes(Some(AgentReportProvider::Codex), None, 1));
}

use super::*;
use orchbee_workbench_protocol::{TerminalId, WorkerId};

fn held(now: Instant) -> Held {
    Held {
        session: SessionId::parse(&format!("{:032x}", 1)).unwrap(),
        presentation: TerminalPresentationId::parse(&format!("{:032x}", 2)).unwrap(),
        binding: PresentationBinding {
            worker_id: WorkerId::parse(&format!("{:032x}", 3)).unwrap(),
            terminal_id: TerminalId::parse(&format!("{:032x}", 4)).unwrap(),
        },
        provider: "antigravity",
        kind: AgentMessageKind::Send,
        text: Some("text".to_owned()),
        state: State::Starting,
        reason: None,
        began: now,
        ended: None,
        seen: true,
        ready: None,
        unread: None,
        gone: None,
        attempts: 0,
        due: now,
        stream: None,
    }
}

const NO_AGENT: AgentInterface = AgentInterface::Absent {
    reason: AgentInterfaceAbsence::NoAgent,
};

/// Live agy runs helpers whose parent ends before them and that read as another Agent, so no run
/// is named for seconds while agy runs: that is no exit, however long it lasts.
#[test]
fn no_named_run_while_the_agents_process_runs_is_no_exit() {
    let start = Instant::now();
    let mut held = held(start);
    for step in 0..20 {
        let now = start + PAUSE * step;
        assert!(matches!(
            next(&mut held, &NO_AGENT, Some(true), now),
            Next::Wait(State::Starting)
        ));
    }
    // Unknown process facts never end it either.
    let later = start + GONE * 4;
    assert!(matches!(
        next(&mut held, &NO_AGENT, None, later),
        Next::Wait(_)
    ));
    assert!(matches!(
        next(&mut held, &NO_AGENT, None, later + GONE),
        Next::Wait(_)
    ));
}

#[test]
fn an_agent_whose_processes_are_gone_for_the_whole_window_exited() {
    let start = Instant::now();
    let mut held = held(start);
    assert!(matches!(
        next(&mut held, &NO_AGENT, Some(false), start),
        Next::Wait(_)
    ));
    // A process of it back within the window restarts the wait, as a release starting itself
    // again in its place does.
    let back = start + GONE / 2;
    assert!(matches!(
        next(&mut held, &NO_AGENT, Some(true), back),
        Next::Wait(_)
    ));
    assert!(matches!(
        next(&mut held, &NO_AGENT, Some(false), back + PAUSE),
        Next::Wait(_)
    ));
    assert!(matches!(
        next(&mut held, &NO_AGENT, Some(false), back + PAUSE + GONE),
        Next::End(Reason::Exited)
    ));
}

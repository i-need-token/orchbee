//! Who is given the last answer of an Agent, as process samples of both Agents' terminals decide it.

use super::tab_create::pending_first_tab;
use super::*;
use crate::{
    binding_record::{BindingRecord, decode, encode},
    session_coordinator::PROCESS_IDENTITY_SETTLE as SETTLE,
    terminal_coordinator::BindingViewerTarget,
};
use orchbee_capability_node_protocol::TerminalLaunchMode;
use orchbee_files_protocol::{AgentRun, RunProcess};
use orchbee_terminal_protocol::{
    AttachmentId, TerminalId, TerminalProcess, TerminalProcessConsole, TerminalProcessInfo,
};
use orchbee_workbench_protocol::{
    AgentLastAnswerAbsence as Absence, PanelAgentFailure, TerminalPresentationId,
};
use std::time::{Duration, Instant};

/// A terminal of the Session.
struct Member {
    presentation: TerminalPresentationId,
    binding: PresentationBinding,
    target: BindingViewerTarget,
}

/// A process by its pid and creation time.
type Process = (u32, u64);

/// A Session with two terminals, in which nothing runs yet.
fn members() -> (SessionCoordinator, Member, Member) {
    let mut session = session();
    for (request, reference, host) in [(1, 101, 5), (2, 102, 6)] {
        let pending = pending_first_tab(&mut session, request, reference);
        let CapabilityNodeMessage::AuthorizedTerminalLaunch(launch) = pending.command() else {
            panic!("launch")
        };
        let TerminalLaunchMode::Immediate(geometry) = launch.mode() else {
            panic!("immediate launch")
        };
        let identity = HostTerminalIdentity::new(
            HostCreationId::from_bytes([host; 16]).unwrap(),
            HostEpoch::from_bytes([4; 16]).unwrap(),
            HostTerminalId::from_bytes([host; 16]).unwrap(),
        );
        let accepted = HostLaunchAccepted::new(identity, HostLaunchState::Started(geometry));
        let completion = Completion::Launch(
            TerminalLaunchResult::new(
                launch.authorization(),
                TerminalLaunchOutcome::HostAccepted(accepted),
            )
            .unwrap(),
        );
        session
            .complete_terminal_tab_create(pending, completion, Some(worker(1)))
            .unwrap();
    }
    let mut members = session
        .agent_registration_snapshot()
        .unwrap()
        .into_iter()
        .map(|fact| Member {
            presentation: fact.presentation_id().clone(),
            binding: fact.binding().clone(),
            target: BindingViewerTarget {
                terminal_id: orchbee_capability_node_protocol::TerminalId::from_bytes(
                    u128::from_str_radix(fact.binding().terminal_id.as_str(), 16)
                        .unwrap()
                        .to_be_bytes(),
                )
                .unwrap(),
                identity: fact.identity(),
                worker: worker(1),
            },
        });
    let (Some(lead), Some(child), None) = (members.next(), members.next(), members.next()) else {
        panic!("two terminals")
    };
    drop(members);
    (session, lead, child)
}

const SHELL: Process = (10, 100);

/// Samples `member`'s terminal at `at` and again once a run settled: its shell, and the processes
/// `agent` of a Claude Code below it, each the child of the one before.
fn sampled(session: &mut SessionCoordinator, member: &Member, agent: &[Process], at: Instant) {
    sampled_below(session, member, SHELL.0, agent, at);
}

/// The same where `parent`, which may have ended, started the first of `agent`.
fn sampled_below(
    session: &mut SessionCoordinator,
    member: &Member,
    mut parent: u32,
    agent: &[Process],
    at: Instant,
) {
    let row = |(pid, creation_time), parent_pid, program: &str| TerminalProcess {
        pid,
        parent_pid,
        creation_time,
        console: TerminalProcessConsole::Attached,
        image: Some(format!("C:/tools/{program}")),
        command_line: Some(program.into()),
        current_directory: None,
    };
    let mut processes = vec![row(SHELL, None, "cmd.exe")];
    for process in agent {
        processes.push(row(*process, Some(parent), "claude.exe"));
        parent = process.0;
    }
    let sample = TerminalProcessInfo {
        attachment_id: AttachmentId::from_bytes([1; 16]).unwrap(),
        terminal_id: TerminalId::from_bytes(member.target.identity.terminal_id().as_bytes())
            .unwrap(),
        root_pid: SHELL.0,
        processes,
        launch_kind: None,
    };
    for at in [at, at + SETTLE] {
        assert!(session.observe_host_process(member.target, &sample, at, at));
    }
}

/// The run whose answer `reader`'s Agent is given of the one in `of`'s terminal.
fn given(session: &SessionCoordinator, of: &Member, reader: &Member) -> Result<Process, Absence> {
    session
        .started_agent_run(&of.presentation, &reader.presentation)
        .map(|AgentRun { processes, .. }| {
            let RunProcess {
                process_id,
                created,
            } = processes[0];
            (process_id, created)
        })
}

/// An Agent's last answer goes to the Agent that started it, for as long as both run: to no other,
/// to neither one's successor in its terminal, and not the other way round.
#[test]
fn only_the_agent_that_started_another_is_given_its_answer_while_both_run() {
    const LEAD: Process = (20, 200);
    const CHILD: Process = (30, 300);
    let now = Instant::now();
    let after = |seconds| now + Duration::from_secs(seconds);
    let start = |session: &mut SessionCoordinator, lead: &Member, child: &Member, at| {
        session.record_agent_starter(&child.presentation, &child.binding, &lead.presentation, at)
    };
    // Started, and seen only afterwards.
    let begun = || {
        let (mut session, lead, child) = members();
        let refused = start(&mut session, &lead, &child, now);
        assert_eq!(refused, Err(PanelAgentFailure::NotFound), "no Agent runs");
        sampled(&mut session, &lead, &[LEAD], now);
        assert_eq!(start(&mut session, &lead, &child, after(1)), Ok(()));
        assert_eq!(given(&session, &child, &lead), Err(Absence::NotStarter));
        (session, lead, child)
    };

    let (mut session, lead, child) = begun();
    sampled(&mut session, &child, &[CHILD], after(5));
    assert_eq!(given(&session, &child, &lead), Ok(CHILD));
    assert_eq!(given(&session, &lead, &child), Err(Absence::NotStarter));
    // It goes on as a process of its own, and stays the same Agent.
    let own = (31, 310);
    sampled(&mut session, &child, &[CHILD, own], after(10));
    sampled_below(&mut session, &child, CHILD.0, &[own], after(15));
    assert_eq!(given(&session, &child, &lead), Ok(own));
    // Another one in its terminal was started by nobody.
    let next = (32, 320);
    sampled(&mut session, &child, &[], after(20));
    sampled(&mut session, &child, &[next], after(25));
    assert_eq!(given(&session, &child, &lead), Err(Absence::NotStarter));

    // Another one in the starter's terminal started nobody.
    let (mut session, lead, child) = begun();
    sampled(&mut session, &child, &[CHILD], after(5));
    sampled(&mut session, &lead, &[(21, 210)], after(10));
    assert_eq!(given(&session, &child, &lead), Err(Absence::NotStarter));

    // The Agent never came, and the one a person starts there later is theirs.
    let (mut session, lead, child) = begun();
    sampled(&mut session, &child, &[], after(90));
    sampled(&mut session, &child, &[CHILD], after(95));
    assert_eq!(given(&session, &child, &lead), Err(Absence::NotStarter));
}

/// An update puts another Server in the place of this one while both Agents run on.
#[test]
fn an_adopting_server_still_knows_which_agent_started_which() {
    const LEAD: Process = (20, 200);
    const CHILD: Process = (30, 300);
    let now = Instant::now();
    let (mut first, lead, child) = members();
    sampled(&mut first, &lead, &[LEAD], now);
    sampled(&mut first, &child, &[CHILD], now);
    first
        .record_agent_starter(&child.presentation, &child.binding, &lead.presentation, now)
        .unwrap();
    let capture = first.binding_capture(lead.target.worker.worker_id, Vec::new());
    let record = BindingRecord::assemble([7; 16], capture, &[], false, serde_json::Map::new()).0;
    let record = decode(&encode(&record).unwrap()).unwrap();

    let later = now + Duration::from_secs(5);
    let adopted = |running: Process| {
        let (mut second, lead, child) = members();
        second.carry_agent_starts(&record.starts);
        sampled(&mut second, &child, &[running], later);
        sampled(&mut second, &lead, &[LEAD], later);
        given(&second, &child, &lead)
    };
    assert_eq!(adopted(CHILD), Ok(CHILD));
    assert_eq!(adopted((30, 301)), Err(Absence::NotStarter));
}

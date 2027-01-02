//! Which session comes back in a terminal whose Agent wrote a title over its command line, as process
//! samples, the marks of its shell and its Agent's session store tell it.

use super::*;
use crate::{
    agent_service::{AgentPolicy, AgentService},
    binding_record::RecordedAgent,
    session_coordinator::process_observation::now_as_creation,
    terminal_titles::TerminalTitles,
};
use orchbee_agent_observation_protocol::StartableAgent;
use orchbee_agent_records::{RunProbe, Seen, SessionSource, unix_milliseconds};
use orchbee_server::{AgentResumeProvider, RetainedAgentSession, WorkbenchCheckpoint};
use orchbee_terminal_protocol::{
    AttachmentId, TerminalId, TerminalObservedCommand, TerminalProcess, TerminalProcessConsole,
    TerminalProcessInfo, TerminalResumeCommand, TerminalResumeEvidence, TerminalResumeReport,
};
use orchbee_workbench_protocol::{TerminalPresentationId, WorkbenchDirectoryPath};
use std::{
    sync::Arc,
    time::{Duration, Instant},
};

const FIRST: &str = "0f8fad5b-d9cb-469f-a165-70867728950e";
const SECOND: &str = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const FOLDER: &str = "/home/u/project";

/// A process by its pid and creation time.
type Process = (u32, u64);

const SHELL: Process = (10, 100);
/// The ids a shell marks the command of the line that started an Agent with, and a later one.
const LINE: [u8; 16] = [1; 16];
const LATER_LINE: [u8; 16] = [2; 16];
const SECOND_IN_ROW_UNITS: u64 = 10_000_000;

/// A Session with two terminals in one folder, and the time its samples count from.
struct Fixture {
    session: SessionCoordinator,
    terminals: [ProcessObservationTarget; 2],
    now: Instant,
    /// A Pi that is only the launcher of another, with that one.
    launcher: Option<(Process, Process)>,
    /// What the processes told their terminals about coming back.
    reports: Vec<TerminalResumeReport>,
    _agents: Arc<AgentService>,
}

fn pi(id: &str) -> RetainedAgentSession {
    RetainedAgentSession::new(AgentResumeProvider::Pi, id).unwrap()
}

/// What a Pi with the process id `pid` says of the session `id`, or of one that is still empty.
fn report(pid: u32, id: Option<&str>) -> TerminalResumeReport {
    let command = id.map(|id| TerminalResumeCommand {
        arguments: ["pi", "--session", id].map(str::to_owned).to_vec(),
        directory: None,
    });
    TerminalResumeReport { pid, command }
}

impl Fixture {
    fn new() -> Self {
        Self::succeeding(&[], true)
    }

    /// The Session of a Server that succeeds the one which `recorded` these Agents: it took its
    /// terminals over, or else launches its own, whose ids are the same.
    fn succeeding(recorded: &[RecordedAgent], adopts: bool) -> Self {
        let mut session = session();
        if !adopts {
            session.carry_agent_recognitions(recorded);
        }
        start_two_terminals(&mut session);
        if adopts {
            session.carry_agent_recognitions(recorded);
        }
        let agents = Arc::new(
            AgentService::open(AgentPolicy {
                read: true,
                manage: false,
            })
            .unwrap(),
        );
        session.bind_agent_names(&agents).unwrap();
        let terminals = session.process_observation_targets().unwrap();
        Self {
            session,
            terminals: terminals.try_into().unwrap(),
            now: Instant::now(),
            launcher: None,
            reports: Vec::new(),
            _agents: agents,
        }
    }

    fn presentation(&self, at: usize) -> TerminalPresentationId {
        self.session
            .agent_registration_for_bindings(std::slice::from_ref(&self.terminals[at].binding))
            .unwrap()[0]
            .presentation_id()
            .clone()
    }

    /// Has a line start a Pi in the session `id` in terminal `at`, as an Agent start composes it.
    fn start(&mut self, at: usize, id: &str) {
        let arguments = StartableAgent::parse("pi")
            .unwrap()
            .start_arguments(Some(id));
        self.session
            .carry_agent_start(&self.terminals[at], "pi", &arguments, LINE);
    }

    /// Samples terminal `at` once: its shell, `agent`, a Pi, and the command its shell runs, or
    /// none where its screen could not be read.
    fn sample_once(
        &mut self,
        at: usize,
        agent: Option<Process>,
        command: impl Into<Option<[u8; 16]>>,
    ) {
        self.now += Duration::from_millis(500);
        let (now, target) = (self.now, self.terminals[at].target);
        let one = NonZeroU64::MIN;
        if let Some(id) = command.into() {
            let command = TerminalObservedCommand {
                id,
                completed: agent.is_none(),
                exit_code: 0,
                start_row: 0,
                start_column: 0,
                end_row: 0,
                end_column: 0,
                generation: one,
                output_epoch: one,
                started_at: None,
            };
            let frame = Some((1, 1));
            assert!((self.session).observe_terminal_projection(
                target,
                frame,
                Some(command),
                None,
                now,
                now
            ));
        }
        let row = |(pid, creation_time), parent_pid, image: &str, line: &str| TerminalProcess {
            pid,
            parent_pid,
            creation_time,
            console: TerminalProcessConsole::Attached,
            image: Some(image.into()),
            command_line: Some(line.into()),
            current_directory: Some(FOLDER.into()),
        };
        let launched = self
            .launcher
            .filter(|(launcher, _)| Some(*launcher) == agent);
        let agents = (agent.map(|agent| (agent, SHELL.0)).into_iter())
            .chain(launched.map(|(launcher, launched)| (launched, launcher.0)))
            .map(|(agent, parent)| row(agent, Some(parent), "/usr/bin/node", "pi"));
        let processes: Vec<_> = std::iter::once(row(SHELL, None, "/bin/bash", "bash"))
            .chain(agents)
            .collect();
        let sampled = |report: &&TerminalResumeReport| {
            processes.iter().any(|process| process.pid == report.pid)
        };
        let sample = TerminalProcessInfo {
            attachment_id: AttachmentId::from_bytes([1; 16]).unwrap(),
            terminal_id: TerminalId::from_bytes(target.identity.terminal_id().as_bytes()).unwrap(),
            root_pid: SHELL.0,
            resume_evidence: TerminalResumeEvidence {
                reports: self.reports.iter().filter(sampled).cloned().collect(),
                enter_times: Vec::new(),
            },
            processes,
            launch_kind: None,
        };
        let screen = crate::agent_screen::ScreenEvidence::new(None, agent.is_some());
        let folder = WorkbenchDirectoryPath::parse(FOLDER).ok();
        assert!(
            (self.session)
                .observe_host_screen_with_directory(target, &sample, screen, folder, now, now)
        );
    }

    /// Samples terminal `at` until a run there has settled.
    fn sample(
        &mut self,
        at: usize,
        agent: Option<Process>,
        command: impl Into<Option<[u8; 16]>> + Copy,
    ) {
        for _ in 0..2 {
            self.sample_once(at, agent, command);
        }
    }

    /// The probe of the run whose process has the id `pid`, with what the Session saw of it.
    fn probe(&self, pid: u32) -> (RunProbe, Seen) {
        let probes = self
            .session
            .process_source_probes(&TerminalTitles::default())
            .into_iter();
        let mut probes = probes.flat_map(|(_, runs)| runs);
        probes.find(|(probe, _)| probe.anchor.pid == pid).unwrap()
    }

    /// The session that comes back in terminal `at` after a restart now, while the session store
    /// tells that of the run with one process id, `told`, and no other.
    fn comes_back(&mut self, at: usize, told: Option<(u32, &str)>) -> Option<String> {
        let entries: Vec<_> = self
            .session
            .process_source_probes(&TerminalTitles::default())
            .into_iter()
            .flat_map(|(_, runs)| runs)
            .map(|(probe, seen)| {
                let stored = told.filter(|(pid, _)| *pid == probe.anchor.pid);
                let id = stored
                    .map(|(_, id)| id.to_owned())
                    .or(seen.known.map(|known| known.session));
                ProcessSourceEntry {
                    anchor: probe.anchor,
                    read: now_as_creation().and_then(unix_milliseconds).unwrap(),
                    session: id.map(|id| (SessionSource::SessionStore, pi(&id))),
                }
            })
            .collect();
        let presentation = self.presentation(at);
        self.session
            .replaced_agent_session(&self.terminals[at].binding, &presentation, &entries)
            .map(|session| session.session_id().to_owned())
    }

    /// The session of the Agent that ended in terminal `at` only just before it was last seen.
    fn just_left(&self, at: usize) -> Option<String> {
        let target = std::slice::from_ref(&self.terminals[at]);
        let left = (self.session)
            .just_left_agent_sessions(target, JustEnded::StillThere)
            .pop();
        left.map(|(_, session)| session.session_id().to_owned())
    }
}

/// Pis in one folder each come back in their own session, which only the lines that started them
/// tell, and the next one in a terminal never in that of the last.
#[test]
fn a_run_stays_in_the_session_its_line_opened_and_leaves_it_to_no_other() {
    let mut fixture = Fixture::new();
    fixture.start(0, FIRST);
    fixture.start(1, SECOND);
    assert_eq!(fixture.comes_back(0, None), None, "nothing runs yet");
    fixture.sample(0, Some((20, 200)), LINE);
    fixture.sample(1, Some((30, 300)), LINE);
    for _ in 0..2 {
        assert_eq!(fixture.comes_back(0, None).as_deref(), Some(FIRST));
        assert_eq!(fixture.comes_back(1, None).as_deref(), Some(SECOND));
    }
    // The person leaves the first and starts one by hand at once.
    fixture.sample(0, Some((21, 210)), LATER_LINE);
    assert_eq!(fixture.comes_back(0, None), None);
    assert_eq!(fixture.comes_back(1, None).as_deref(), Some(SECOND));
    // The started one failed before it was seen.
    let mut fixture = Fixture::new();
    fixture.start(0, FIRST);
    fixture.sample(0, Some((21, 210)), LATER_LINE);
    assert_eq!(fixture.comes_back(0, None), None);
}

/// The regression: of two Pis started at once in one folder, neither came back where their drawing
/// kept the screen from being read until they were seen.
#[test]
fn a_run_seen_before_the_mark_of_its_line_waits_for_it() {
    let mut fixture = Fixture::new();
    fixture.start(0, FIRST);
    fixture.start(1, SECOND);
    fixture.sample(0, Some((20, 200)), None);
    fixture.sample(1, Some((30, 300)), None);
    assert_eq!(fixture.comes_back(0, None), None);
    fixture.sample(0, Some((20, 200)), LINE);
    assert_eq!(fixture.comes_back(0, None).as_deref(), Some(FIRST));
    // The line's own failed, and this is one started by hand.
    fixture.sample(1, Some((30, 300)), LATER_LINE);
    assert_eq!(fixture.comes_back(1, None), None);
}

/// The regression: an Agent a person left after an update came back at the next restart.
#[test]
fn a_session_the_replaced_server_left_goes_with_its_agent() {
    const AGENT: Process = (20, 200);
    let mut before = Fixture::new();
    before.start(0, FIRST);
    before.sample(0, Some(AGENT), LINE);
    let recorded = before.session.agent_recognitions();
    let succeeding = |adopts| {
        let mut after = Fixture::succeeding(&recorded, adopts);
        let presentation = after.presentation(0);
        (after.session.workbench.as_mut().unwrap())
            .return_pending_agent_session(&presentation, pi(FIRST));
        after
    };

    let mut after = succeeding(true);
    assert_eq!(after.comes_back(0, None).as_deref(), Some(FIRST), "unseen");
    after.sample_once(0, Some(AGENT), LINE);
    assert_eq!(
        after.comes_back(0, None).as_deref(),
        Some(FIRST),
        "settling"
    );
    after.sample(0, Some(AGENT), LINE);
    assert_eq!(after.comes_back(0, None).as_deref(), Some(FIRST));
    after.sample(0, None, LINE);
    assert_eq!(after.comes_back(0, None), None);
    // It ended while no Server watched.
    let mut after = succeeding(true);
    after.sample_once(0, None, LINE);
    assert_eq!(after.comes_back(0, None), None);
    // In a terminal that was launched anew it waits for the line that opens it.
    let mut after = succeeding(false);
    after.sample(0, None, LATER_LINE);
    assert_eq!(after.comes_back(0, None).as_deref(), Some(FIRST));
}

/// A computer that goes down may end an Agent a while before it ends the Server, whose last save then
/// has it no more; one that a person left does not come back.
#[test]
fn an_agent_that_ended_with_its_computer_is_still_there_for_the_last_save() {
    const AGENT: Process = (20, 200);
    let mut fixture = Fixture::new();
    fixture.start(0, FIRST);
    fixture.sample(0, Some(AGENT), LINE);
    assert_eq!(fixture.just_left(0), None, "it runs");
    fixture.sample(0, None, LINE);
    assert_eq!(fixture.comes_back(0, None), None);
    assert_eq!(fixture.just_left(0).as_deref(), Some(FIRST));
    // Another one in its place is there for itself.
    fixture.sample(0, Some((21, 210)), LATER_LINE);
    assert_eq!(fixture.just_left(0), None);

    let mut fixture = Fixture::new();
    fixture.start(0, FIRST);
    fixture.sample(0, Some(AGENT), LINE);
    fixture.sample(0, None, LINE);
    fixture.now += Duration::from_secs(20);
    fixture.sample(0, None, LINE);
    assert_eq!(fixture.comes_back(0, None), None);
    assert_eq!(fixture.just_left(0), None, "the person left it");
}

/// The regression: of several Pis typed by hand in one folder, which its store cannot tell apart,
/// none came back.
#[test]
fn a_run_comes_back_in_what_it_told_its_terminal_last() {
    let mut fixture = Fixture::new();
    fixture.launcher = Some(((30, 300), (31, 310)));
    fixture.reports = vec![report(20, Some(FIRST)), report(31, Some(SECOND))];
    fixture.sample(0, Some((20, 200)), LINE);
    fixture.sample(1, Some((30, 300)), LINE);
    assert_eq!(fixture.comes_back(0, None).as_deref(), Some(FIRST));
    assert_eq!(fixture.comes_back(1, None).as_deref(), Some(SECOND));
    // The person began a new one in the first, whose store still names the one before.
    fixture.reports[0] = report(20, None);
    fixture.sample_once(0, Some((20, 200)), LINE);
    assert_eq!(fixture.comes_back(0, Some((20, FIRST))), None);
    assert_eq!(fixture.comes_back(1, None).as_deref(), Some(SECOND));
}

/// The directory a person gave it holds its account, and its own word about a session leaves that
/// out.
#[test]
fn a_run_stays_in_its_configuration_directory_whoever_names_its_session() {
    let mut fixture = Fixture::new();
    fixture.reports = vec![report(20, Some(FIRST))];
    fixture.sample(0, Some((20, 200)), LINE);
    let directory = WorkbenchDirectoryPath::parse("/home/u/.pi-work").ok();
    let filed = ProcessSourceEntry {
        anchor: fixture.probe(20).0.anchor,
        read: 0,
        session: Some((
            SessionSource::Message,
            pi(SECOND).in_config_directory(directory.clone()),
        )),
    };
    let (binding, presentation) = (
        fixture.terminals[0].binding.clone(),
        fixture.presentation(0),
    );
    let kept = Some(pi(FIRST).in_config_directory(directory));
    // The second time its files could not be read.
    for entries in [&[filed][..], &[]] {
        let session = (fixture.session).replaced_agent_session(&binding, &presentation, entries);
        assert_eq!(session, kept);
    }
}

/// A session store tells sessions apart only by folder and time.
#[test]
fn a_stored_session_stays_with_its_run_beside_a_later_one_but_not_what_that_one_may_have_written() {
    let started = now_as_creation().unwrap() + SECOND_IN_ROW_UNITS;
    let later = started + 60 * SECOND_IN_ROW_UNITS;
    let mut fixture = Fixture::new();
    fixture.sample(0, Some((20, started)), LINE);
    assert_eq!(
        fixture.comes_back(0, Some((20, FIRST))).as_deref(),
        Some(FIRST)
    );
    fixture.sample(1, Some((30, later)), LINE);
    let (probe, seen) = fixture.probe(20);
    assert!(probe.shared_directory);
    assert_eq!(seen.neighbour_left, None);
    assert_eq!(fixture.comes_back(0, None).as_deref(), Some(FIRST));
    assert_eq!(fixture.comes_back(1, None), None);
    // Its store is read again from when the other one left.
    fixture.sample(1, None, LINE);
    let (probe, seen) = fixture.probe(20);
    assert!(!probe.shared_directory && seen.neighbour_left.is_some());
    assert!(seen.known.is_some_and(|known| known.session == FIRST));

    // The other one ran already, and was yet to be seen, as the store told of the session.
    let mut fixture = Fixture::new();
    fixture.sample(0, Some((20, 200)), LINE);
    assert_eq!(
        fixture.comes_back(0, Some((20, SECOND))).as_deref(),
        Some(SECOND)
    );
    fixture.sample(1, Some((30, 300)), LINE);
    assert_eq!(fixture.comes_back(0, None), None);
}

/// A Host that goes takes its terminals along while the Session goes on with another, and no file
/// names their processes any more. The next start still brings back the Agent that was in one,
/// there.
#[test]
fn a_terminal_its_host_no_longer_runs_comes_back_with_its_agent() {
    let mut fixture = Fixture::new();
    fixture.sample(0, Some((20, 200)), LINE);
    assert_eq!(
        fixture.comes_back(0, Some((20, FIRST))).as_deref(),
        Some(FIRST)
    );
    let unnamed = [ProcessSourceEntry {
        anchor: fixture.probe(20).0.anchor,
        read: now_as_creation().and_then(unix_milliseconds).unwrap(),
        session: None,
    }];
    let gone = [fixture.terminals[0].target.terminal_id];
    let session = &mut fixture.session;
    session.import_adopted(worker(1), worker(2), &gone, &gone);

    let targets = session.other_agent_targets().unwrap();
    let agents = session.checkpoint_agent_sessions(&targets, &unnamed);
    let owner = fixture.terminals[0].binding.worker_id.clone();
    let saved = session
        .checkpoint_with_observations(&owner, &[], Some(&agents), None, JustEnded::Ended)
        .unwrap();
    let restored = WorkbenchCheckpoint::parse(&saved)
        .unwrap()
        .reconstruct(SessionId::parse(&format!("{:032x}", 2000)).unwrap(), &owner)
        .unwrap();
    let comes_back: Vec<_> = (restored.restoration_targets(&owner).unwrap().iter())
        .filter_map(|target| {
            let agent = restored.pending_agent_session(target.presentation_id())?;
            let folder = target
                .restored_directory()
                .map(|path| path.as_str().to_owned());
            Some((agent.session_id().to_owned(), folder))
        })
        .collect();
    assert_eq!(comes_back, [(FIRST.to_owned(), Some(FOLDER.to_owned()))]);
}

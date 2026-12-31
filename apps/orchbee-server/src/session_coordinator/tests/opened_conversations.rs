//! The conversation a restart resumes of an Agent whose command line cannot be read, as process
//! samples of its terminal and the shell's own command marks decide it.

use super::tab_create::pending_first_tab;
use super::*;
use crate::{
    agent_service::{AgentPolicy, AgentService},
    binding_record::{BindingRecord, RecordedConversation, decode, encode},
    session_coordinator::{
        agent_resume::{opened_by, read_process_sources_in},
        process_observation::now_as_creation,
    },
    terminal_coordinator::BindingViewerTarget,
};
use orchbee_agent_observation_protocol::StartableAgent;
use orchbee_capability_node_protocol::TerminalLaunchMode;
use orchbee_server::{AgentResumeProvider, RetainedAgentSession};
use orchbee_terminal_protocol::{
    AttachmentId, TerminalId, TerminalObservedCommand, TerminalProcess, TerminalProcessConsole,
    TerminalProcessInfo,
};
use orchbee_workbench_protocol::TerminalPresentationId;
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
/// A Pi that wrote its title over its arguments, and a Kilo.
const PI: (&str, &str) = ("/usr/bin/node", "pi");
const MIMO: (&str, &str) = ("/usr/lib/node_modules/@mimo-ai/cli/bin/mimo", "mimo");
/// An Agent, and one that a person starts after it.
const AGENT: Process = (20, 200);
const LATER: Process = (21, 210);

/// A command as the shell marks it, and whether it ended.
type Marked = ([u8; 16], bool);

/// The mark of the line that started the Agent, still running, and of a later one of the person's.
const LINE: Marked = ([1; 16], false);
const LINE_ENDED: Marked = ([1; 16], true);
const PERSONS: Marked = ([2; 16], false);

/// A Session with two terminals whose shells just started, and the time samples count from.
struct Fixture {
    session: SessionCoordinator,
    terminals: [ProcessObservationTarget; 2],
    now: Instant,
    /// The image and the whole command line of an Agent's process.
    program: (&'static str, &'static str),
    _agents: Arc<AgentService>,
}

/// A home folder under the system temporary directory, removed on drop.
struct Home(std::path::PathBuf);

impl Home {
    fn new() -> Self {
        let mut nonce = [0; 16];
        getrandom::fill(&mut nonce).unwrap();
        let home = Self(std::env::temp_dir().join(format!(
            "orchbee-neighbours-{:032x}",
            u128::from_le_bytes(nonce)
        )));
        std::fs::create_dir_all(home.session(FIRST).parent().unwrap()).unwrap();
        home
    }

    fn session(&self, id: &str) -> std::path::PathBuf {
        let sessions = self.0.join(".pi").join("agent").join("sessions");
        sessions.join("project").join(format!("{id}.jsonl"))
    }

    /// Has a Pi in [`FOLDER`] write its session `id`, `later` than now.
    fn write(&self, id: &str, later: Duration) {
        let header = serde_json::json!({ "type": "session", "id": id, "cwd": FOLDER });
        std::fs::write(self.session(id), format!("{header}\n")).unwrap();
        let file = std::fs::File::options()
            .append(true)
            .open(self.session(id))
            .unwrap();
        file.set_modified(std::time::SystemTime::now() + later)
            .unwrap();
    }
}

impl Drop for Home {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn pi(id: &str) -> RetainedAgentSession {
    RetainedAgentSession::new(AgentResumeProvider::Pi, id).unwrap()
}

impl Fixture {
    fn new() -> Self {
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
        let agents = Arc::new(
            AgentService::open(AgentPolicy {
                read: true,
                manage: false,
            })
            .unwrap(),
        );
        session.bind_agent_names(&agents).unwrap();
        let terminals = session
            .process_observation_targets()
            .unwrap()
            .try_into()
            .unwrap();
        Self {
            session,
            terminals,
            now: Instant::now(),
            program: PI,
            _agents: agents,
        }
    }

    /// Has the start's own first command open `id` in terminal `at`, as an Agent start composes it,
    /// and its shell mark it.
    fn start(&mut self, at: usize, id: &str) {
        let arguments = StartableAgent::parse("pi")
            .unwrap()
            .start_arguments(Some(id));
        let opened = opened_by("pi", &arguments).unwrap();
        assert_eq!(opened, pi(id));
        self.session
            .open_conversation(&self.terminals[at], opened, None);
        self.session.mark_opening_line(&self.terminals[at], LINE.0);
    }

    /// Samples terminal `at` until a run there would settle: its shell, `agent`, a retitled Pi, and
    /// the shell's latest command `marked`, where a frame is read with the samples.
    fn sample(&mut self, at: usize, agent: Option<Process>, marked: Option<Marked>) {
        for _ in 0..2 {
            self.sample_once(at, agent, marked);
        }
    }

    fn sample_once(&mut self, at: usize, agent: Option<Process>, marked: Option<Marked>) {
        self.now += Duration::from_millis(500);
        let now = self.now;
        let target: BindingViewerTarget = self.terminals[at].target;
        if let Some((id, completed)) = marked {
            let one = NonZeroU64::MIN;
            let command = TerminalObservedCommand {
                id,
                completed,
                exit_code: 0,
                start_row: 0,
                start_column: 0,
                end_row: 0,
                end_column: 0,
                generation: one,
                output_epoch: one,
                started_at: None,
            };
            assert!(self.session.observe_terminal_projection(
                target,
                Some((1, 1)),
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
        let mut processes = vec![row(SHELL, None, "/bin/bash", "bash")];
        processes
            .extend(agent.map(|agent| row(agent, Some(SHELL.0), self.program.0, self.program.1)));
        let sample = TerminalProcessInfo {
            attachment_id: AttachmentId::from_bytes([1; 16]).unwrap(),
            terminal_id: TerminalId::from_bytes(target.identity.terminal_id().as_bytes()).unwrap(),
            root_pid: SHELL.0,
            processes,
            launch_kind: None,
        };
        assert!(
            self.session
                .observe_host_screen_with_directory(target, &sample, None, None, now, now)
        );
    }

    /// What a checkpoint captured now keeps of terminal `at`, its Agents' stores naming nothing.
    fn captured(&mut self, at: usize) -> Option<RetainedAgentSession> {
        let terminal = std::slice::from_ref(&self.terminals[at]);
        self.session
            .checkpoint_agent_sessions(terminal, &[])
            .into_iter()
            .next()
            .map(|(_, session)| session)
    }

    /// The conversations the session stores under `home` name for the published runs, as a capture
    /// reads and takes them.
    fn stored(&mut self, home: &Home) -> Vec<RetainedAgentSession> {
        let entries = read_process_sources_in(&home.0, &self.session.process_source_probes());
        self.session
            .checkpoint_agent_sessions(&self.terminals, &entries)
            .into_iter()
            .map(|(_, session)| session)
            .collect()
    }

    fn presentation(&self, at: usize) -> TerminalPresentationId {
        self.session
            .agent_registration_for_bindings(std::slice::from_ref(&self.terminals[at].binding))
            .unwrap()[0]
            .presentation_id()
            .clone()
    }

    /// The conversation a checkpoint written now names for terminal `at`, what a sample settled or
    /// the restored reference that stands in for it.
    fn written(&mut self, at: usize) -> Option<String> {
        let target = self.terminals[at].clone();
        let live = self
            .session
            .checkpoint_agent_sessions(std::slice::from_ref(&target), &[]);
        let folder = orchbee_workbench_protocol::WorkbenchDirectoryPath::parse(FOLDER).unwrap();
        let bytes = self
            .session
            .checkpoint_with_observations(
                &target.binding.worker_id,
                &[(target.binding.clone(), folder)],
                Some(&live),
                None,
            )
            .unwrap();
        let checkpoint: serde_json::Value = serde_json::from_slice(&bytes).unwrap();
        let rows = checkpoint["agentSessions"].as_array().unwrap();
        assert!(rows.len() <= 1);
        Some(rows.first()?["sessionId"].as_str().unwrap().to_owned())
    }

    /// Another Server's Session that took these terminals over with what this one recorded, whose
    /// checkpoint names `kept` for the first.
    fn taken_over(&self, kept: &RetainedAgentSession) -> Self {
        self.succeeded(kept, true)
    }

    /// Another Server's Session with this one's record, whose checkpoint names `kept` for the first
    /// terminal: it took these terminals over, or, not `adopted`, started its own, whose ids are the
    /// same.
    fn succeeded(&self, kept: &RetainedAgentSession, adopted: bool) -> Self {
        let record = self.record();
        let mut next = Self::new();
        let presentation = next.presentation(0);
        next.session
            .workbench
            .as_mut()
            .unwrap()
            .return_pending_agent_session(&presentation, kept.clone());
        for terminal in next.terminals.iter().filter(|_| adopted) {
            next.session.adopt_agent_reference(&terminal.binding);
        }
        next.session.carry_agent_recognitions(&record.agents);
        next.session
            .carry_opened_conversations(&record.conversations);
        next
    }

    /// The runs in a conversation a line opened, as the binding record written now holds them.
    fn recorded(&self) -> Vec<RecordedConversation> {
        self.record().conversations
    }

    /// The binding record written now, read back.
    fn record(&self) -> BindingRecord {
        let capture = self
            .session
            .binding_capture(self.terminals[0].target.worker.worker_id, Vec::new());
        let record = BindingRecord::assemble([7; 16], capture, &[], false, Default::default()).0;
        let bytes = encode(&record).unwrap();
        assert!(!String::from_utf8(bytes.clone()).unwrap().contains(FIRST));
        decode(&bytes).unwrap()
    }
}

/// Several Pi in one folder each come back in their own conversation, although neither a command
/// line nor the session store tells them apart, and what one left is never the next one's.
#[test]
fn each_started_agent_keeps_the_conversation_its_line_opened_until_its_process_ends() {
    let mut fixture = Fixture::new();
    fixture.start(0, FIRST);
    fixture.start(1, SECOND);
    assert_eq!(fixture.captured(0), None, "nothing runs yet");
    fixture.sample(0, Some((20, 200)), Some(LINE));
    fixture.sample(1, Some((30, 300)), Some(LINE));
    let probes = fixture.session.process_source_probes();
    assert_eq!(probes.len(), 2);
    assert!(probes.iter().all(|probe| probe.shared_directory));
    assert_eq!(fixture.captured(0), Some(pi(FIRST)));
    assert_eq!(fixture.captured(1), Some(pi(SECOND)));

    // The person leaves the first and starts another by hand, at once or with a shell in between.
    for between in [false, true] {
        let mut fixture = Fixture::new();
        fixture.start(0, FIRST);
        fixture.sample(0, Some((20, 200)), Some(LINE));
        if between {
            fixture.sample(0, None, Some(LINE_ENDED));
            assert_eq!(fixture.captured(0), None);
        }
        fixture.sample(0, Some((21, 210)), Some(PERSONS));
        assert_eq!(fixture.captured(0), None, "{between}");
        assert_eq!(fixture.recorded(), [], "{between}");
    }
}

/// Only the shell's own word that the line still runs gives its conversation to a run.
#[test]
fn a_run_the_line_is_not_seen_running_with_inherits_nothing() {
    // The started Agent failed before it was seen, and a later one is the person's.
    for marked in [LINE_ENDED, PERSONS] {
        let mut fixture = Fixture::new();
        fixture.start(0, FIRST);
        fixture.sample(0, Some(LATER), Some(marked));
        fixture.sample(0, Some(LATER), Some(LINE));
        assert_eq!(fixture.captured(0), None, "{marked:?}");
    }
    // A sample without a frame says nothing of the shell, and the next one with a frame decides.
    for (marked, expected) in [(PERSONS, None), (LINE, Some(pi(FIRST)))] {
        let mut fixture = Fixture::new();
        fixture.start(0, FIRST);
        fixture.sample_once(0, None, Some(LINE));
        fixture.sample(0, Some(LATER), None);
        assert_eq!(fixture.captured(0), None);
        fixture.sample_once(0, Some(LATER), Some(marked));
        assert_eq!(fixture.captured(0), expected, "{marked:?}");
    }
    // Its shell never told which command the line was.
    let mut fixture = Fixture::new();
    let target = fixture.terminals[0].clone();
    fixture.session.open_conversation(&target, pi(FIRST), None);
    fixture.sample(0, Some(LATER), Some(LINE));
    assert_eq!(fixture.captured(0), None);
}

/// An update puts another Server in this one's place while the Agent runs on. The reference its
/// checkpoint kept then lives as long as that process, and no longer.
#[test]
fn an_adopting_server_keeps_the_conversation_for_the_same_process_alone() {
    let first = || Some(FIRST.to_owned());
    let mut before = Fixture::new();
    before.start(0, FIRST);
    before.sample(0, Some(AGENT), Some(LINE));
    let recorded = before.recorded();
    assert_eq!(recorded.len(), 1);

    let mut after = before.taken_over(&pi(FIRST));
    assert_eq!(
        after.recorded(),
        recorded,
        "a Server replaced at once hands it on"
    );
    assert_eq!(after.written(0), first(), "before its first sample");
    after.sample_once(0, Some(AGENT), None);
    assert_eq!(after.written(0), first(), "before its run settles");
    after.sample(0, Some(AGENT), None);
    assert_eq!(after.written(0), first());
    assert_eq!(after.recorded(), recorded);
    after.sample(0, Some(LATER), Some(PERSONS));
    assert_eq!(after.written(0), None);

    // It ended while no Server watched.
    let mut after = before.taken_over(&pi(FIRST));
    after.sample_once(0, Some(LATER), Some(PERSONS));
    assert_eq!(after.written(0), None);

    // The checkpoint is older than the record and names an earlier conversation of the terminal.
    let mut after = before.taken_over(&pi(SECOND));
    for agent in [Some(AGENT), None] {
        after.sample(0, agent, None);
        assert_eq!(after.written(0), None, "{agent:?}");
    }
}

/// The computer went down with the Agent and its terminal, so the next Server starts a new terminal,
/// which can get the id the old one had. The Agent is not running there yet: the reference waits for
/// the line that opens it.
#[test]
fn a_restarted_server_keeps_the_conversation_until_it_opens_it() {
    let mut before = Fixture::new();
    before.start(0, FIRST);
    before.sample(0, Some(AGENT), Some(LINE));

    let mut after = before.succeeded(&pi(FIRST), false);
    after.sample(0, None, None);
    assert_eq!(after.written(0), Some(FIRST.to_owned()));
}

/// The checkpoint an adopting Server restored may name a conversation that no line of its
/// predecessor's opened, as one from the Agent's session store. No later save may carry it past the
/// process it was kept for.
#[test]
fn an_adopting_server_lets_go_of_a_conversation_whose_agent_left() {
    let mimo =
        RetainedAgentSession::new(AgentResumeProvider::Mimo, "ses_0123456789abABCDEFGHIJKLMN");
    for (program, kept) in [(PI, pi(FIRST)), (MIMO, mimo.unwrap())] {
        let mut before = Fixture::new();
        before.program = program;
        before.sample(0, Some(AGENT), None);
        let kept_id = Some(kept.session_id().to_owned());
        let adopted = || {
            let mut after = before.taken_over(&kept);
            after.program = program;
            assert_eq!(after.written(0), kept_id, "{program:?}: no sample yet");
            after
        };
        // It ends, at once or once its run settled here, and the person may start another.
        for (settled, next) in [
            (false, None),
            (false, Some(LATER)),
            (true, None),
            (true, Some(LATER)),
        ] {
            let mut after = adopted();
            if settled {
                after.sample(0, Some(AGENT), None);
                // Only a hook names a MiMo Code conversation, and none reported to this Server yet.
                let stands = kept_id.clone().filter(|_| program == MIMO);
                assert_eq!(after.written(0), stands, "{program:?}");
            }
            after.sample(0, next, None);
            assert_eq!(after.written(0), None, "{program:?}: {settled}, {next:?}");
        }
    }
}

/// What a program outside this Session's terminals may have written until it was last seen is not a
/// run's conversation either.
#[test]
fn a_session_a_program_beside_the_session_wrote_is_not_the_run_s() {
    let home = Home::new();
    let mut fixture = Fixture::new();
    fixture.sample(0, Some((20, now_as_creation().unwrap())), None);
    fixture
        .session
        .note_programs_beside(&[AgentResumeProvider::Pi]);
    home.write(FIRST, Duration::ZERO);
    assert_eq!(fixture.stored(&home), []);
    for _ in 0..2 {
        fixture.session.note_programs_beside(&[]);
        assert_eq!(fixture.stored(&home), []);
    }
    home.write(SECOND, Duration::from_secs(5));
    assert_eq!(fixture.stored(&home), [pi(SECOND)]);
}

/// Two Pi of the person's in one folder: the one that stays is not given the conversation the one
/// that left wrote, whichever Server saw it leave, and keeps its own.
#[test]
fn a_session_a_neighbour_left_in_the_folder_is_not_the_run_s() {
    let home = Home::new();
    // Process samples count time from here on, as the sampled processes' creation times do.
    let mut fixture = Fixture::new();
    fixture.sample_once(1, None, None);
    let started = now_as_creation().unwrap();
    let (left, stays) = ((20, started + 1), (30, started + 2));
    fixture.sample(0, Some(left), None);
    fixture.sample(1, Some(stays), None);
    home.write(FIRST, Duration::ZERO);
    assert_eq!(fixture.stored(&home), []);
    let before = fixture.taken_over(&pi(FIRST));
    fixture.sample(0, None, None);
    assert_eq!(fixture.stored(&home), []);

    // A closed terminal's Agent is never seen gone, and a Server that took over saw none leave.
    let mut after = before;
    after.sample(1, Some(stays), None);
    assert_eq!(after.stored(&home), []);

    // What it writes itself is its own, also once another one came and went.
    home.write(SECOND, Duration::from_secs(5));
    std::fs::remove_file(home.session(FIRST)).unwrap();
    assert_eq!(fixture.stored(&home), [pi(SECOND)]);
    fixture.sample(0, Some((21, started + 3)), None);
    assert_eq!(fixture.stored(&home), []);
    fixture.sample(0, None, None);
    // Later than the millisecond the other one was seen gone in, which could still be its own.
    let since = Duration::from_secs(1);
    home.write(SECOND, since);
    assert_eq!(fixture.stored(&home), [pi(SECOND)]);
    // A conversation the other one left there makes two.
    home.write(FIRST, since);
    assert_eq!(fixture.stored(&home), []);

    // One that starts as another ends in its own terminal is no more given what that one wrote last.
    let mut fixture = Fixture::new();
    fixture.sample(0, Some((20, now_as_creation().unwrap())), None);
    std::fs::remove_file(home.session(SECOND)).unwrap();
    home.write(FIRST, Duration::ZERO);
    fixture.sample(0, None, None);
    fixture.sample(0, Some((21, now_as_creation().unwrap())), None);
    assert_eq!(fixture.stored(&home), []);
}

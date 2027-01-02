//! An Agent in a terminal on a remote node comes back there in its own conversation, also in one it
//! began after the last save: once its machine started again, and once a Server starts from what
//! its predecessor saved. The files of a machine that started again name no process of before,
//! which takes back nothing they told earlier. An Agent a person left stays away, and one whose
//! folder the machine does not find, or cannot tell about, waits with it until the terminal is
//! taken elsewhere.
use super::*;
use crate::{
    agent_files::Exchange,
    agent_service::{AgentPolicy, AgentService},
    file_bar::{Heard, Hears},
    terminal_coordinator::BindingViewerTarget,
};
use TerminalCwdValidationOutcome::{DirectoryAvailable, DirectoryMissing, WorkerUnavailable};
use orchbee_agent_records::{Answer, Ask, HeldSession, Question, SessionSource};
use orchbee_files_protocol::CallId;
use orchbee_terminal_protocol::{TerminalProcess, TerminalProcessConsole, TerminalProcessInfo};
use orchbee_workbench_protocol::{
    PresentationTerminalEnd, WorkbenchDirectoryPath, WorkbenchPlacement,
};

const FOLDER: &str = "/home/remote/code/pages";
const FIRST: &str = "0f8fad5b-d9cb-469f-a165-70867728950e";
const SECOND: &str = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

/// The conversation the files of the machine's Agents name for each run they are asked about, if
/// any.
#[derive(Default)]
struct Files(Mutex<Option<&'static str>>);

impl Exchange for Arc<Files> {
    fn ask(&self, _: &WorkbenchPlacement, ask: Vec<u8>, hears: Arc<Hears>) -> Option<CallId> {
        let ask: Ask = serde_json::from_slice(&ask).unwrap();
        let Question::Sessions { runs, .. } = ask.question else {
            return None;
        };
        let named = (self.0.lock().unwrap()).map(|id| HeldSession {
            source: SessionSource::Message,
            id: id.to_owned(),
            config_directory: None,
        });
        let answer = Answer::Sessions {
            read: 1,
            sessions: vec![named; runs.len()],
        };
        hears(Heard::Parts(serde_json::to_vec(&answer).unwrap()));
        CallId::new(1)
    }

    fn end(&self, _: &WorkbenchPlacement, _: CallId) {}
}

/// A Session with one terminal on `MACHINE`.
struct Remote {
    registry: Arc<Mutex<WorkerRegistry>>,
    local: Wire,
    node: Wire,
    service: Arc<LocalTerminalService>,
    files: Arc<Files>,
    /// When the terminal was sampled last.
    now: Instant,
    _agents: Arc<AgentService>,
}

impl Remote {
    fn running(program: Option<(&str, &[&str])>) -> Self {
        let registry = Arc::new(Mutex::new(WorkerRegistry::new()));
        let local = local_wire(&registry);
        let mut node = node_wire(&registry, true);
        let service = node_service(Arc::clone(&registry));
        restores(&service);
        let policy = AgentPolicy {
            read: true,
            manage: false,
        };
        let agents = Arc::new(AgentService::open(policy).unwrap());
        (service.coordinator.lock().unwrap())
            .bind_agent_names(&agents)
            .unwrap();
        let files = Arc::new(Files::default());
        service.agent_files.connect(Box::new(Arc::clone(&files)));
        let _close = create_tab_running(&service, &mut node.peer, program);
        Self {
            registry,
            local,
            node,
            service,
            files,
            now: Instant::now(),
            _agents: agents,
        }
    }

    fn target(&self) -> BindingViewerTarget {
        let mut coordinator = self.service.coordinator.lock().unwrap();
        let targets = coordinator.process_observation_targets().unwrap();
        targets[0].target
    }

    /// Commits a sample of the terminal, `after` the one before, that finds its shell in [`FOLDER`]
    /// and there the Pi that is the process `agent`, if any, with its interface.
    fn sample(&mut self, after: Duration, agent: Option<u32>) {
        self.now += after;
        let target = self.target();
        let row = |pid, parent_pid, image: &str, line: &str| TerminalProcess {
            pid,
            parent_pid,
            creation_time: u64::from(pid) * 100,
            console: TerminalProcessConsole::Attached,
            image: Some(image.to_owned()),
            command_line: Some(line.to_owned()),
            current_directory: Some(FOLDER.to_owned()),
        };
        let sample = TerminalProcessInfo {
            attachment_id: orchbee_terminal_protocol::AttachmentId::from_bytes([1; 16]).unwrap(),
            terminal_id: orchbee_terminal_protocol::TerminalId::from_bytes(
                target.identity.terminal_id().as_bytes(),
            )
            .unwrap(),
            launch_kind: None,
            resume_evidence: Default::default(),
            root_pid: 10,
            processes: std::iter::once(row(10, None, "/bin/bash", "bash"))
                .chain(agent.map(|agent| row(agent, Some(10), "/usr/bin/node", "pi")))
                .collect(),
        };
        let folder = WorkbenchDirectoryPath::parse(FOLDER).unwrap();
        let screen = crate::agent_screen::ScreenEvidence::new(None, agent.is_some());
        let mut coordinator = self.service.coordinator.lock().unwrap();
        assert!(coordinator.observe_host_screen_with_directory(
            target,
            &sample,
            screen,
            Some(folder),
            self.now,
            self.now
        ));
    }

    /// Has the Pi that is the process `agent` run in the terminal, and the files there tell that it
    /// is in `conversation`, which a save names then.
    fn runs(&mut self, agent: u32, conversation: &'static str) {
        *self.files.0.lock().unwrap() = Some(conversation);
        // The machine was not asked for so long that it is asked again.
        let later = Instant::now() + Duration::from_secs(3600);
        self.service.agent_files.settle(later);
        for _ in 0..2 {
            self.sample(Duration::from_secs(1), Some(agent));
        }
        // The machine is asked as the first save is made, which waits for nothing.
        saved_conversation(&self.service);
        assert_eq!(
            saved_conversation(&self.service).as_deref(),
            Some(conversation)
        );
    }

    /// Has the machine start again, which the Session lost `after` now, with nothing of its node.
    fn machine_starts_again(mut self, after: Duration) -> Self {
        let lost = node_placement(self.node.generation);
        (self.service.coordinator.lock().unwrap()).note_node_loss(lost, Instant::now() + after);
        self.node = started_again(&self.service, &self.registry, self.node);
        self
    }

    /// Has the terminal start again on its machine, which has its folder; the conversation that is
    /// to be opened in it.
    fn comes_back(&mut self) -> Option<String> {
        let has_it = [DirectoryAvailable];
        let (asked, launch) = reopened(&self.service, &self.registry, &mut self.node, &has_it);
        assert_eq!(asked, [FOLDER]);
        assert_eq!(launch.cwd().map(|cwd| cwd.as_str()), Some(FOLDER));
        typed(&self.service)
    }

    fn end(self) {
        self.node.end();
        self.local.end();
    }
}

/// Has the service know the settings a person never changed, by which Agents come back.
fn restores(service: &LocalTerminalService) {
    let settings = orchbee_local_runtime::UserSettings::default();
    service.configuration.initialize(&settings).unwrap();
}

/// The conversation that is to be opened in the Session's one terminal, as if it was typed now.
fn typed(service: &LocalTerminalService) -> Option<String> {
    let mut coordinator = service.coordinator.lock().unwrap();
    let (_, shown) = coordinator.checkpoint_presentations().remove(0);
    let session = coordinator.take_pending_agent_session(&shown)?;
    Some(session.session_id().to_owned())
}

/// The conversation a save names for the Session's one terminal.
fn saved_conversation(service: &LocalTerminalService) -> Option<String> {
    let (checkpoint, _) = kept(service, None);
    let checkpoint: serde_json::Value = serde_json::from_slice(&checkpoint).unwrap();
    let row = &checkpoint["agentSessions"][0]["sessionId"];
    row.as_str().map(str::to_owned)
}

/// The regression: no Agent in a terminal on another machine came back once that machine had
/// started again.
#[test]
fn an_agent_comes_back_in_its_conversation_once_its_machine_started_again() {
    const SECOND_LATER: Duration = Duration::from_secs(1);
    let mut remote = Remote::running(None);
    remote.runs(20, FIRST);
    // It began another conversation after the last save.
    *remote.files.0.lock().unwrap() = Some(SECOND);
    let mut remote = remote.machine_starts_again(Duration::ZERO);
    assert_eq!(remote.comes_back().as_deref(), Some(SECOND));

    // Nothing there names a process of before any more.
    remote.runs(21, FIRST);
    *remote.files.0.lock().unwrap() = None;
    let mut remote = remote.machine_starts_again(Duration::ZERO);
    assert_eq!(saved_conversation(&remote.service).as_deref(), Some(FIRST));
    assert_eq!(remote.comes_back().as_deref(), Some(FIRST));

    // The machine ended it, and its shell, before it was lost.
    remote.runs(22, SECOND);
    remote.sample(SECOND_LATER, None);
    let ended = remote.target();
    (remote.service.coordinator.lock().unwrap())
        .note_terminal_end(ended, PresentationTerminalEnd::Exited { code: 143 });
    let mut remote = remote.machine_starts_again(SECOND_LATER);
    assert_eq!(remote.comes_back().as_deref(), Some(SECOND));

    // A person left it.
    remote.runs(23, FIRST);
    for after in [SECOND_LATER, Duration::from_secs(20)] {
        remote.sample(after, None);
    }
    let mut remote = remote.machine_starts_again(SECOND_LATER);
    assert_eq!(remote.comes_back(), None);

    // A person closed its shell.
    remote.runs(24, FIRST);
    let ended = remote.target();
    (remote.service.coordinator.lock().unwrap())
        .note_terminal_end(ended, PresentationTerminalEnd::Exited { code: 0 });
    let remote = remote.machine_starts_again(Duration::from_secs(20));
    let machine = orchbee_machine_protocol::MachineId::new(MACHINE).unwrap();
    let handle = remote
        .registry
        .lock()
        .unwrap()
        .node_handle(&machine)
        .unwrap();
    assert_eq!(
        remote.service.reopen_node_terminals(&machine_id(), &handle),
        0
    );
    assert_eq!(saved_conversation(&remote.service), None);
    remote.end();
}

#[test]
fn an_agent_on_a_node_comes_back_once_a_server_starts_from_what_was_saved() {
    // A command never runs again, yet the Agent that was in it comes back in a shell.
    let command: Option<(&str, &[&str])> = Some(("/bin/sh", &["-c", "pi"]));
    for program in [None, command] {
        let mut remote = Remote::running(program);
        remote.runs(20, FIRST);
        let terminal = remote.target().terminal_id;
        for outcomes in [
            &[DirectoryAvailable][..],
            &[DirectoryMissing],
            &[WorkerUnavailable; 2],
        ] {
            // The Session stops while no Worker serves the node, and once more before one does.
            let once = Restarted::from(kept(&remote.service, Some(&[])));
            restores(&once.service);
            let twice = Restarted::from(kept(&once.service, Some(&[])));
            restores(&twice.service);
            once.local.end();
            let mut node =
                ends_the_stop_before_serving(&twice.service, &twice.registry, twice.held, terminal);
            let (_, launch) = reopened(&twice.service, &twice.registry, &mut node, outcomes);
            assert_eq!(launch.launch(), None);
            let there = outcomes == [DirectoryAvailable];
            let starts_in = launch.cwd().map(|cwd| cwd.as_str());
            assert_eq!(starts_in, there.then_some(FOLDER));
            if there {
                assert_eq!(typed(&twice.service).as_deref(), Some(FIRST));
            } else {
                for (folder, waits) in [("/home/remote", true), ("/home/remote/new", false)] {
                    found_in(&twice.service, folder);
                    assert_eq!(
                        saved_conversation(&twice.service).as_deref(),
                        waits.then_some(FIRST)
                    );
                }
            }
            node.end();
            twice.local.end();
        }
        remote.end();
    }
}

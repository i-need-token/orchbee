//! A person's typed start of an Agent in a terminal that already runs, against a real shell: this
//! build's Server, Worker and Terminal Host, and zsh as a new terminal starts it on macOS, which
//! the Host gives its prompt marks. These witnesses prove what only that shell can: at an idle
//! prompt the composed line is typed once and runs the Agent's command with the person's launch
//! arguments, and a shell that runs a program or holds a half-typed line is typed nothing.
//!
//! A script stands in for the Agent. Each witness makes its own home, settings and search path
//! and gives its processes no other environment, so none reads the account's own startup files
//! or settings and none can start a real Agent.

use super::super::TestDirectory;
use super::tab_close::{
    acquire, attach, current_command, input, open_workspace, snapshot, tabs, workbench_id,
};
use super::*;
use orchbee_client_server_protocol::{ControllerId, ViewerId};
use orchbee_workbench_protocol::{
    AgentStartFailureReason, AgentStartSelector, PanelAgentAction, PanelAgentFailure,
    PanelAgentOutcome, PanelAgentRequest, PanelNode, Presentation, PresentationBinding,
    ProtocolVersion, SessionId, Tab, TerminalPresentationId, WorkbenchAction,
    WorkbenchCommandOutcome, WorkbenchLabel, WorkbenchRequest, WorkbenchResponse,
    WorkbenchTerminalGeometry, WorkbenchTerminalOutcome, read_workbench_response,
    write_workbench_request,
};
use std::{ffi::OsString, fs, path::PathBuf};

/// The shell a new terminal starts on macOS.
const SHELL: &str = "/bin/zsh";
/// The startup file of the home that shell reads after the system's own.
const STARTUP_FILE: &str = ".zshrc";
/// The provider whose command the stand-in takes.
const PROVIDER: &str = "claude-code";
/// The person's launch arguments for it, as the settings file holds them and as its command
/// receives them.
const LAUNCH_SETTING: &str = r#"--witness "two words""#;
const LAUNCH_ARGUMENTS: [&str; 2] = ["--witness", "two words"];
/// How long a witness waits for one thing to happen. The Server waits ten seconds for a shell to
/// confirm its prompt before it tells the failure.
const STEP: Duration = Duration::from_secs(30);
/// Longer than the Server watches a typed line before a start is over: three seconds, and the
/// reads around them.
const WATCH: Duration = Duration::from_secs(10);
/// The time between two looks at a file or at the Workbench.
const POLL: Duration = Duration::from_millis(20);

/// `path` as one single-quoted word of a POSIX shell.
fn quoted(path: &Path) -> String {
    format!("'{}'", path.display().to_string().replace('\'', "'\\''"))
}

fn wait_for(path: &Path, what: &str) -> TestResult {
    let deadline = Instant::now() + STEP;
    while !path.exists() {
        if Instant::now() >= deadline {
            return Err(format!("timed out waiting for {what}").into());
        }
        thread::sleep(POLL);
    }
    Ok(())
}

/// The Presentation `id` names among `tabs`, each of which holds one terminal.
fn presentation<'a>(tabs: &'a [Tab], id: &TerminalPresentationId) -> Option<&'a Presentation> {
    tabs.iter().find_map(|tab| match &tab.root {
        PanelNode::Panel(panel) => panel
            .sole_terminal()
            .map(|terminal| &terminal.primary_presentation)
            .filter(|presentation| presentation.presentation_id == *id),
        PanelNode::Split { .. } => None,
    })
}

/// What one witness starts its processes in, removed with it: a home whose startup file sets the
/// search path, an Orchbee data root whose settings hold the launch arguments, and the stand-in
/// under the Agent's command name.
struct Scratch {
    directory: TestDirectory,
    provider: AgentStartSelector,
}

impl Scratch {
    fn new() -> TestResult<Self> {
        let provider =
            AgentStartSelector::parse(PROVIDER).ok_or("the provider is not startable")?;
        let scratch = Self {
            directory: TestDirectory::new("typed-start")?,
            provider,
        };
        for folder in ["home", "orchbee", "bin", "starts"] {
            fs::create_dir(scratch.path(folder))?;
        }
        fs::write(
            scratch.path("orchbee").join("config.toml"),
            format!(
                "[agents.launch.{}]\narguments = '{LAUNCH_SETTING}'\n",
                provider.settings_id()
            ),
        )?;
        // One file a run, named by the run's process and complete once it has that name, with the
        // run's arguments one a line. The stand-in then leaves.
        let stand_in = scratch.stand_in();
        fs::write(
            &stand_in,
            format!(
                "#!/bin/sh\nrun={}/$$\nfor argument in \"$@\"; do printf '%s\\n' \"$argument\"; done > \"$run.partial\"\nmv \"$run.partial\" \"$run\"\n",
                quoted(&scratch.path("starts"))
            ),
        )?;
        fs::set_permissions(&stand_in, fs::Permissions::from_mode(0o755))?;
        // The startup file sets the search path after the system's own files have. Before each
        // prompt the shell then records what the Agent's command name means to it there, and that
        // it is about to draw the prompt.
        fs::write(
            scratch.path("home").join(STARTUP_FILE),
            format!(
                "PATH={}\nunset HISTFILE\nprecmd() {{\n\tcommand -v {} >> {}\n\t: >> {}\n}}\n",
                quoted(Path::new(&scratch.search_path())),
                provider.agent().executable(),
                quoted(&scratch.path("resolved")),
                quoted(&scratch.path("prompt")),
            ),
        )?;
        Ok(scratch)
    }

    fn path(&self, name: &str) -> PathBuf {
        self.directory.path().join(name)
    }

    fn stand_in(&self) -> PathBuf {
        self.path("bin").join(self.provider.agent().executable())
    }

    fn search_path(&self) -> OsString {
        let mut search = self.path("bin").into_os_string();
        search.push(":/usr/bin:/bin");
        search
    }

    /// Gives `command` this scratch as its whole environment. A terminal's shell starts with the
    /// Host's, so nothing of the account's own home, settings or search path reaches it.
    fn enter(&self, command: &mut Command) {
        command.env_clear().envs([
            ("HOME", self.path("home").into_os_string()),
            ("ORCHBEE_HOME", self.path("orchbee").into_os_string()),
            ("PATH", self.search_path()),
            ("SHELL", SHELL.into()),
        ]);
    }

    /// Fails unless the shell took the Agent's command name to be the stand-in at every prompt so
    /// far: no witness may start a real Agent.
    fn require_stand_in(&self) -> TestResult {
        let resolved = fs::read_to_string(self.path("resolved")).unwrap_or_default();
        let stand_in = self.stand_in().display().to_string();
        if resolved.is_empty() || resolved.lines().any(|line| line != stand_in) {
            return Err(format!("the shell takes the Agent's command to be {resolved:?}").into());
        }
        Ok(())
    }

    /// The arguments of each complete run of the stand-in.
    fn starts(&self) -> TestResult<Vec<Vec<String>>> {
        let mut starts = Vec::new();
        for entry in fs::read_dir(self.path("starts"))? {
            let run = entry?.path();
            if run.extension().is_none() {
                starts.push(
                    fs::read_to_string(run)?
                        .lines()
                        .map(str::to_owned)
                        .collect(),
                );
            }
        }
        Ok(starts)
    }
}

/// One real Session with one terminal whose shell is about to draw its first prompt, viewed and
/// controlled by this Client as a window views and controls it.
struct Witness {
    client: UnixStream,
    session: SessionId,
    presentation: TerminalPresentationId,
    binding: PresentationBinding,
    attachment: ViewerId,
    controller: ControllerId,
    /// The last request id taken; a helper uses up to five from it.
    request: u128,
    /// The sequence of the last input typed.
    typed: u64,
    runtime: RealTerminalRuntime,
    _server: RunningServer,
    scratch: Scratch,
}

impl Witness {
    fn start() -> TestResult<Self> {
        let scratch = Scratch::new()?;
        let server = RunningServer::start_with(|server| scratch.enter(server))?;
        let runtime = RealTerminalRuntime::start_with(
            &server,
            |host| scratch.enter(host),
            |worker| scratch.enter(worker),
        )?;
        let (mut client, _) = connect_bounded_client(server.client_endpoint())?;
        open_workspace(&mut client, 0x100)?;
        let (_, _, created) = current_command(&mut client, 0x200, |before| {
            Ok(WorkbenchAction::TabCreate {
                automatic_label: false,
                placement: None,
                terminal_context_id: before.navigation.workspaces[0].terminal_context_id.clone(),
                label: WorkbenchLabel::parse("typed start")?,
                geometry: WorkbenchTerminalGeometry::new(80, 24, 8, 16)?,
                launch: None,
                profile: None,
                options: Default::default(),
            })
        })?;
        let WorkbenchCommandOutcome::TabCreated {
            tab_id,
            presentation_id,
            terminal_outcome: WorkbenchTerminalOutcome::Started { .. },
            ..
        } = created.outcome
        else {
            return Err(format!("the terminal did not start: {:?}", created.outcome).into());
        };
        let current = snapshot(&mut client, 0x300)?;
        let tab = tabs(&current)?
            .iter()
            .find(|tab| tab.tab_id == tab_id)
            .ok_or("the created Tab is missing")?;
        let binding = presentation(tabs(&current)?, &presentation_id)
            .and_then(|presentation| presentation.binding.clone())
            .ok_or("the terminal is not bound")?;
        let attachment = attach(&mut client, &current, tab, 0x400)?;
        let controller = acquire(&mut client, &attachment, 0x401)?;
        // Past its prompt hooks the shell runs no program of its own, so from here on only what a
        // witness types can make it busy.
        wait_for(&scratch.path("prompt"), "the shell's first prompt")?;
        scratch.require_stand_in()?;
        Ok(Self {
            client,
            session: current.session_id.clone(),
            presentation: presentation_id,
            binding,
            attachment,
            controller,
            request: 0x1000,
            typed: 0,
            runtime,
            _server: server,
            scratch,
        })
    }

    /// A request id no earlier request of this witness used.
    fn request(&mut self) -> u128 {
        self.request += 0x10;
        self.request
    }

    /// Asks the Server to start the Agent in the terminal and returns its answer.
    fn typed_start(&mut self) -> TestResult<PanelAgentOutcome> {
        let request_id = workbench_id(self.request())?;
        write_workbench_request(
            &mut self.client,
            &WorkbenchRequest::PanelAgent(PanelAgentRequest {
                protocol_version: ProtocolVersion,
                request_id: request_id.clone(),
                session_id: self.session.clone(),
                action: PanelAgentAction::TypedStart {
                    presentation_id: self.presentation.clone(),
                    expected_binding: self.binding.clone(),
                    provider_id: self.scratch.provider,
                },
            }),
        )?;
        let WorkbenchResponse::PanelAgent(result) = read_workbench_response(&mut self.client)?
        else {
            return Err("the typed start was not answered".into());
        };
        assert_eq!(result.request_id, request_id);
        Ok(result.outcome)
    }

    /// The answer that says the Server took the start. It comes before anything is typed; why
    /// nothing was typed, when nothing is, follows as the start failure.
    fn taken(&self) -> PanelAgentOutcome {
        PanelAgentOutcome::TypedStartAccepted {
            presentation_id: self.presentation.clone(),
            binding: self.binding.clone(),
        }
    }

    /// The start failure the Server tells for the terminal now.
    fn failure(&mut self) -> TestResult<Option<AgentStartFailureReason>> {
        let value = self.request();
        let current = snapshot(&mut self.client, value)?;
        let shown = presentation(tabs(&current)?, &self.presentation)
            .ok_or("the terminal's Presentation left")?;
        Ok(shown
            .agent_start_failure
            .as_ref()
            .map(|failure| failure.reason))
    }

    /// Waits for the start failure the Server tells for the terminal.
    fn told_failure(&mut self) -> TestResult<AgentStartFailureReason> {
        let deadline = Instant::now() + STEP;
        loop {
            if let Some(reason) = self.failure()? {
                return Ok(reason);
            }
            if Instant::now() >= deadline {
                return Err("the Server told no start failure".into());
            }
            thread::sleep(POLL);
        }
    }

    /// Waits for the stand-in's first run and returns every run so far. A start failure told
    /// while none ran ends the wait, since nothing is typed after it.
    fn first_start(&mut self) -> TestResult<Vec<Vec<String>>> {
        let deadline = Instant::now() + STEP;
        loop {
            let failure = self.failure()?;
            let starts = self.scratch.starts()?;
            if !starts.is_empty() {
                return Ok(starts);
            }
            if let Some(reason) = failure {
                return Err(format!("the Agent's command did not run: {reason:?}").into());
            }
            if Instant::now() >= deadline {
                return Err("the Agent's command did not run".into());
            }
            thread::sleep(POLL);
        }
    }

    /// Types `text` into the terminal, as the person at the window does.
    fn type_text(&mut self, text: &str) -> TestResult {
        self.typed += 1;
        let value = self.request();
        input(
            &mut self.client,
            &self.attachment,
            &self.controller,
            value,
            self.typed,
            text.as_bytes().to_vec(),
        )
    }

    /// Types a line that makes a file and waits for the file. The shell reads what is typed into
    /// it in order, so every line typed before this one has run by then.
    fn drain(&mut self) -> TestResult {
        let drained = self.scratch.path("drained");
        self.type_text(&format!(": > {}\n", quoted(&drained)))?;
        wait_for(&drained, "the shell to read what was typed")
    }

    /// The stand-in's runs once the start is over and the shell has read everything typed, so
    /// none can follow. The stand-in left without an Agent appearing, which the Server tells as
    /// the start's failure when its watch of the typed line ends; a watch whose last read showed
    /// nothing ends without telling one, and no later than `WATCH`.
    fn starts_in_all(&mut self) -> TestResult<Vec<Vec<String>>> {
        let deadline = Instant::now() + WATCH;
        while self.failure()?.is_none() && Instant::now() < deadline {
            thread::sleep(POLL);
        }
        self.drain()?;
        self.scratch.starts()
    }

    /// Ends the terminal through its Host, as its neighbours end theirs, so the shell is gone
    /// before the Host is. The terminal still ran: no witness ends it.
    fn finish(mut self) -> TestResult {
        drop(self.runtime.worker.take());
        assert_eq!(running_inventory(&self.runtime.endpoint)?, 1);
        Ok(())
    }
}

#[test]
fn real_typed_start_runs_the_agent_once_with_the_launch_arguments() -> TestResult {
    let mut witness = Witness::start()?;
    assert_eq!(witness.typed_start()?, witness.taken());
    let starts = witness.first_start()?;
    assert!(
        starts[0]
            .windows(LAUNCH_ARGUMENTS.len())
            .any(|words| *words == LAUNCH_ARGUMENTS),
        "the Agent's command received {:?}",
        starts[0]
    );
    assert_eq!(witness.starts_in_all()?.len(), 1);
    witness.finish()
}

#[test]
fn real_typed_start_types_nothing_while_a_program_runs() -> TestResult {
    let mut witness = Witness::start()?;
    let running = witness.scratch.path("running");
    // The program outlasts a read that stalls as long as these process witnesses allow any step,
    // so a line typed at the prompt after it would be the Server's fault, not a slow machine's.
    witness.type_text(&format!(": > {}; sleep 5\n", quoted(&running)))?;
    wait_for(&running, "the program to run")?;
    assert_eq!(witness.typed_start()?, witness.taken());
    assert_eq!(
        witness.told_failure()?,
        AgentStartFailureReason::PromptUnconfirmed
    );
    // The program does not read the terminal, so a line typed while it ran would run after it,
    // before the line the drain types.
    witness.drain()?;
    assert_eq!(witness.scratch.starts()?, Vec::<Vec<String>>::new());
    witness.finish()
}

#[test]
fn real_typed_start_types_nothing_into_a_half_typed_line() -> TestResult {
    let mut witness = Witness::start()?;
    let written = witness.scratch.path("written");
    witness.type_text(&format!("printf half > {}", quoted(&written)))?;
    assert_eq!(witness.typed_start()?, witness.taken());
    assert_eq!(
        witness.told_failure()?,
        AgentStartFailureReason::PromptUnconfirmed
    );
    // The person finishes the line, which runs as they typed it.
    witness.type_text("\n")?;
    witness.drain()?;
    assert_eq!(fs::read_to_string(&written)?, "half");
    assert_eq!(witness.scratch.starts()?, Vec::<Vec<String>>::new());
    witness.finish()
}

#[test]
fn real_typed_start_asked_twice_runs_the_agent_once() -> TestResult {
    let mut witness = Witness::start()?;
    assert_eq!(witness.typed_start()?, witness.taken());
    assert_eq!(
        witness.typed_start()?,
        PanelAgentOutcome::Failed {
            reason: PanelAgentFailure::Unavailable
        }
    );
    witness.first_start()?;
    assert_eq!(witness.starts_in_all()?.len(), 1);
    witness.finish()
}

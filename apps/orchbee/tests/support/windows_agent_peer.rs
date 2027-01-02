//! Shared Windows CLI/cohort and named-pipe peer fixtures for Agent process evidence.

use orchbee_agent_observation_protocol::{
    AgentRequest, AgentResult, read_agent_request, write_agent_result,
};
use orchbee_local_client_protocol::{LocalClientMessage, read_message, write_message};
use orchbee_local_ipc::{LocalListener, LocalStream};
use orchbee_local_runtime::{ModeCheckedLocalSessionRendezvous, SessionScope};
use serde_json::{Value, json};
use std::{
    collections::HashMap,
    fs,
    io::Read,
    path::{Path, PathBuf},
    process::{Command, Output},
    sync::{
        Arc, Mutex, OnceLock,
        atomic::{AtomicBool, Ordering},
        mpsc,
    },
    thread,
    time::{Duration, Instant},
};

#[path = "windows_cli_cohort.rs"]
mod cohort;
#[path = "windows_agent_peer/process.rs"]
pub(super) mod process;
use process::Failure as ProcessFailure;

pub(super) struct Fixture(
    pub(super) PathBuf,
    Mutex<Option<PendingPeer>>,
    Arc<cohort::Cohort>,
);
struct PendingPeer {
    launched: mpsc::Sender<Instant>,
    state: Arc<PeerState>,
}
#[derive(Default)]
struct PeerState {
    cancelled: AtomicBool,
    diagnostic: Mutex<Option<String>>,
}

pub(super) struct PeerGuard<'fixture> {
    fixture: &'fixture Fixture,
    state: Arc<PeerState>,
    thread: Option<thread::JoinHandle<()>>,
}
impl PeerGuard<'_> {
    pub(super) fn join(mut self) -> thread::Result<()> {
        self.thread.take().expect("peer joined once").join()
    }
}
impl Drop for PeerGuard<'_> {
    fn drop(&mut self) {
        if let Some(handle) = self.thread.take() {
            self.state.cancelled.store(true, Ordering::Release);
            // A cancelled pre-launch peer must not poison a later invocation.
            let mut pending = self.fixture.1.lock().unwrap_or_else(|e| e.into_inner());
            if pending
                .as_ref()
                .is_some_and(|p| Arc::ptr_eq(&p.state, &self.state))
            {
                pending.take();
            }
            drop(pending);
            let _ = handle.join(); // Never panic a second time while unwinding.
        }
    }
}
struct CancelOnFailure(Arc<PeerState>);
impl Drop for CancelOnFailure {
    fn drop(&mut self) {
        if thread::panicking() {
            self.0.cancelled.store(true, Ordering::Release);
        }
    }
}

impl Fixture {
    pub(super) fn new() -> Self {
        Self::with_cohort(cohort::Cohort::shared())
    }

    #[allow(
        dead_code,
        reason = "Only cohort-corruption suites need private artifact copies."
    )]
    pub(super) fn private_cohort() -> Self {
        Self::with_cohort(Arc::new(cohort::Cohort::private()))
    }

    fn with_cohort(cohort: Arc<cohort::Cohort>) -> Self {
        let mut nonce = [0; 16];
        getrandom::fill(&mut nonce).unwrap();
        let root = std::env::temp_dir().join(format!(
            "orchbee-cli-names-{:032x}",
            u128::from_le_bytes(nonce)
        ));
        fs::create_dir(&root).unwrap();
        Self(root, Mutex::new(None), cohort)
    }

    #[allow(
        dead_code,
        reason = "Only cohort admission and relay suites inspect artifact paths."
    )]
    pub(super) fn cohort_directory(&self) -> &Path {
        self.2.directory()
    }

    pub(super) fn executable(&self) -> PathBuf {
        self.2.executable()
    }

    /// The profile the CLI under test receives as both `USERPROFILE` and `APPDATA`; a development
    /// or test build keeps its state below it and resolves `~` to it.
    pub(super) fn profile(&self) -> PathBuf {
        self.0.join("appdata")
    }

    /// The data root the CLI under test resolves from this fixture's profile.
    #[allow(
        dead_code,
        reason = "Only configuration, machine and plugin suites seed the data root."
    )]
    pub(super) fn data_root(&self) -> orchbee_local_runtime::DataRoot {
        orchbee_local_runtime::DataRoot::under_home(&self.profile())
    }

    /// A data root outside the profile, for `ORCHBEE_HOME`, so a test can give the CLI an invalid
    /// profile that only home expansion sees: configuration, the machine and plugin catalogs, and a
    /// test build's Session state no longer depend on that profile. The CLI creates it on first
    /// write.
    #[allow(
        dead_code,
        reason = "Only suites that pass an invalid profile need a data root outside it."
    )]
    pub(super) fn separate_data_root(&self) -> PathBuf {
        self.0.join("data")
    }

    pub(super) fn rendezvous(&self) -> ModeCheckedLocalSessionRendezvous {
        let base = self.0.join("runtime");
        fs::create_dir_all(&base).unwrap();
        // The default Session's runtime folder takes the Session's name.
        ModeCheckedLocalSessionRendezvous::prepare_mode_checked(
            &base,
            SessionScope::parse("default").unwrap(),
        )
        .unwrap()
    }

    pub(super) fn run(&self, arguments: &[&str]) -> Output {
        self.run_with_caller(arguments, None, None)
    }

    pub(super) fn run_with_caller(
        &self,
        arguments: &[&str],
        terminal: Option<&str>,
        worker: Option<&str>,
    ) -> Output {
        self.run_with_env(arguments, terminal, worker, &[])
    }

    pub(super) fn run_with_env(
        &self,
        arguments: &[&str],
        terminal: Option<&str>,
        worker: Option<&str>,
        environment: &[(&str, &std::ffi::OsStr)],
    ) -> Output {
        self.run_process(arguments, terminal, worker, environment, None)
    }

    pub(super) fn command(
        &self,
        arguments: &[&str],
        terminal: Option<&str>,
        worker: Option<&str>,
        environment: &[(&str, &std::ffi::OsStr)],
    ) -> Command {
        let mut command = crate::inherited_environment::orchbee_command(self.executable());
        command
            .args(arguments)
            .env("ORCHBEE_RUNTIME_BASE", self.0.join("runtime"))
            .env("LC_ALL", "en_US.UTF-8")
            .env("APPDATA", self.profile())
            // A development or test build keeps its state under the profile, not APPDATA.
            .env("USERPROFILE", self.profile());
        if let Some(value) = terminal {
            command.env("ORCHBEE_TERMINAL_ID", value);
        }
        if let Some(value) = worker {
            command.env("ORCHBEE_WORKER_ID", value);
        }
        command.envs(environment.iter().copied());
        command
    }

    pub(super) fn run_process(
        &self,
        arguments: &[&str],
        terminal: Option<&str>,
        worker: Option<&str>,
        environment: &[(&str, &std::ffi::OsStr)],
        input: Option<&[u8]>,
    ) -> Output {
        self.run_command(
            self.command(arguments, terminal, worker, environment),
            input,
            // Match the generic process fixture backstop and combined output cap.
            Duration::from_secs(45),
            8 * 1024 * 1024,
        )
    }

    pub(super) fn run_command(
        &self,
        command: Command,
        input: Option<&[u8]>,
        budget: Duration,
        output_limit: usize,
    ) -> Output {
        self.try_run_command(command, input, budget, output_limit)
            .unwrap_or_else(|error| panic!("Windows CLI fixture command: {error}"))
    }

    pub(super) fn try_run_command(
        &self,
        command: Command,
        input: Option<&[u8]>,
        budget: Duration,
        output_limit: usize,
    ) -> Result<Output, ProcessFailure> {
        let pending_peer = self.1.lock().unwrap().take();
        let no_peer_cancel = AtomicBool::new(false);
        let cancelled = pending_peer
            .as_ref()
            .map_or(&no_peer_cancel, |peer| &peer.state.cancelled);
        let result = process::run(command, input, budget, output_limit, cancelled, |started| {
            if let Some(peer) = &pending_peer {
                // The peer may have accepted before CreateProcess returned.
                let _ = peer.launched.send(started);
            }
        });
        if let Some(peer) = pending_peer {
            *peer.state.diagnostic.lock().unwrap() = Some(match &result {
                Ok(output) => {
                    process::diagnostic(Some(output.status), &output.stdout, &output.stderr)
                }
                Err(error) => error.to_string(),
            });
        }
        result
    }
}
impl Drop for Fixture {
    fn drop(&mut self) {
        if let Some(peer) = self.1.lock().unwrap_or_else(|e| e.into_inner()).take() {
            peer.state.cancelled.store(true, Ordering::Release);
        }
        remove_fixture_directory(&self.0, "orchbee-cli-names-");
    }
}

fn remove_fixture_directory(path: &Path, prefix: &str) {
    if let Err(diagnostic) = release_fixture_directory(path, prefix) {
        if thread::panicking() {
            use std::io::Write;
            let _ = writeln!(std::io::stderr().lock(), "{diagnostic}");
        } else {
            panic!("{diagnostic}");
        }
    }
}

/// Removes a fixture's own temporary directory, or says why it stays.
fn release_fixture_directory(path: &Path, prefix: &str) -> Result<(), String> {
    (|| {
        let target = path.canonicalize()?;
        if !target.starts_with(std::env::temp_dir().canonicalize()?)
            || !target
                .file_name()
                .and_then(|name| name.to_str())
                .is_some_and(|name| name.starts_with(prefix))
        {
            return Err(std::io::Error::other(
                "fixture cleanup path escaped its owned temporary root",
            ));
        }
        fs::remove_dir_all(target)
    })()
    .map_err(|error| {
        format!(
            "fixture owner could not release {} after peer/command cleanup attempts: {error}; the test runner retains cleanup responsibility",
            path.display()
        )
    })
}

pub(super) fn peer(
    fixture: &Fixture,
    listener: LocalListener,
    script: impl FnOnce(LocalStream) + Send + 'static,
) -> PeerGuard<'_> {
    peer_with_budget(fixture, listener, Duration::from_secs(15), script)
}

pub(super) fn peer_with_budget(
    fixture: &Fixture,
    listener: LocalListener,
    admission_budget: Duration,
    script: impl FnOnce(LocalStream) + Send + 'static,
) -> PeerGuard<'_> {
    peer_answering(
        fixture,
        listener,
        admission_budget,
        orchbee_workbench_client::test_support::local_client::handshake::answer_offer,
        script,
    )
}

/// A peer whose handshake answer is `answer`'s, such as one from a Session that lists no
/// capability.
pub(super) fn peer_answering(
    fixture: &Fixture,
    listener: LocalListener,
    admission_budget: Duration,
    answer: fn(&mut LocalStream) -> std::io::Result<()>,
    script: impl FnOnce(LocalStream) + Send + 'static,
) -> PeerGuard<'_> {
    serve(fixture, listener, admission_budget, answer, false, script)
}

/// A peer for a creating command that declares activation: its start finds this peer already
/// running, so one admitted probe closes before the command's own connection reaches `script`.
#[allow(
    dead_code,
    reason = "Shared integration fixture helpers are consumed by separate test crate owners."
)]
pub(super) fn activating_peer(
    fixture: &Fixture,
    listener: LocalListener,
    script: impl FnOnce(LocalStream) + Send + 'static,
) -> PeerGuard<'_> {
    serve(
        fixture,
        listener,
        Duration::from_secs(15),
        orchbee_workbench_client::test_support::local_client::handshake::answer_offer,
        true,
        script,
    )
}

/// Whether `words` name a creating command that declares activation as its first phase.
#[allow(
    dead_code,
    reason = "Shared integration fixture helpers are consumed by separate test crate owners."
)]
fn declares_activation(words: &[&str]) -> bool {
    matches!(
        words,
        ["workspace" | "project", "create", ..] | ["worktree", "create" | "open", ..]
    )
}

/// The peer the command `words` needs: [`activating_peer`] for a creating command that declares
/// activation, [`peer`] for any other.
#[allow(
    dead_code,
    reason = "Shared integration fixture helpers are consumed by separate test crate owners."
)]
pub(super) fn peer_for<'fixture>(
    fixture: &'fixture Fixture,
    listener: LocalListener,
    words: &[&str],
    script: impl FnOnce(LocalStream) + Send + 'static,
) -> PeerGuard<'fixture> {
    peer_for_answering(
        fixture,
        listener,
        words,
        orchbee_workbench_client::test_support::local_client::handshake::answer_offer,
        script,
    )
}

/// [`peer_for`] with a handshake answer of its own, as [`peer_answering`] has.
#[allow(
    dead_code,
    reason = "Shared integration fixture helpers are consumed by separate test crate owners."
)]
pub(super) fn peer_for_answering<'fixture>(
    fixture: &'fixture Fixture,
    listener: LocalListener,
    words: &[&str],
    answer: fn(&mut LocalStream) -> std::io::Result<()>,
    script: impl FnOnce(LocalStream) + Send + 'static,
) -> PeerGuard<'fixture> {
    serve(
        fixture,
        listener,
        Duration::from_secs(15),
        answer,
        declares_activation(words),
        script,
    )
}

fn serve(
    fixture: &Fixture,
    listener: LocalListener,
    admission_budget: Duration,
    answer: fn(&mut LocalStream) -> std::io::Result<()>,
    probe: bool,
    script: impl FnOnce(LocalStream) + Send + 'static,
) -> PeerGuard<'_> {
    listener.set_nonblocking(true).unwrap();
    let (launched, launch) = mpsc::channel();
    let state = Arc::new(PeerState::default());
    let pending = PendingPeer {
        launched,
        state: Arc::clone(&state),
    };
    assert!(fixture.1.lock().unwrap().replace(pending).is_none());
    let peer_state = Arc::clone(&state);
    let handle = thread::spawn(move || {
        let _cancel_on_failure = CancelOnFailure(Arc::clone(&peer_state));
        // OS process creation is fixture setup, not the CLI admission interval.
        let mut deadline = None;
        let mut admit = || -> Option<LocalStream> {
            let mut stream = loop {
                if peer_state.cancelled.load(Ordering::Acquire) {
                    return None;
                }
                match listener.accept() {
                    Ok((stream, _)) => break stream,
                    Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                        if deadline.is_none() {
                            match launch.try_recv() {
                                Ok(started) => deadline = Some(started + admission_budget),
                                Err(mpsc::TryRecvError::Empty) => {}
                                Err(mpsc::TryRecvError::Disconnected) => {
                                    panic!("CLI launch cancelled before admission");
                                }
                            }
                        }
                        if deadline.is_some_and(|until| Instant::now() >= until) {
                            let diagnostic = peer_state
                                .diagnostic
                                .lock()
                                .unwrap()
                                .clone()
                                .unwrap_or_else(|| {
                                    "child output has not been collected; cancelling its Job"
                                        .to_owned()
                                });
                            // Release the diagnostic lock before unwinding the peer.
                            panic!("CLI admission timeout: {diagnostic}");
                        }
                        thread::sleep(Duration::from_millis(5));
                    }
                    Err(error) => panic!("named-pipe accept: {error}"),
                }
            };
            stream
                .set_read_timeout(Some(Duration::from_secs(10)))
                .unwrap();
            stream
                .set_write_timeout(Some(Duration::from_secs(10)))
                .unwrap();
            answer(&mut stream).unwrap();
            assert!(matches!(
                read_message(&mut stream).unwrap(),
                LocalClientMessage::ClientHello
            ));
            write_message(
                &mut stream,
                &LocalClientMessage::ClientAccepted {
                    generation: std::num::NonZeroU64::new(1).unwrap(),
                },
            )
            .unwrap();
            Some(stream)
        };
        if probe {
            let Some(mut probe) = admit() else { return };
            assert_closed_for(&mut probe, "activation probe");
        }
        if let Some(stream) = admit() {
            script(stream);
        }
    });
    PeerGuard {
        fixture,
        state,
        thread: Some(handle),
    }
}

pub(super) fn validate(document: &Value, source: &'static str) {
    static VALIDATORS: OnceLock<Mutex<HashMap<&'static str, Arc<jsonschema::Validator>>>> =
        OnceLock::new();
    let validator = {
        let mut validators = VALIDATORS.get_or_init(Mutex::default).lock().unwrap();
        Arc::clone(validators.entry(source).or_insert_with(|| {
            let schema: Value = serde_json::from_str(source).unwrap();
            Arc::new(jsonschema::validator_for(&schema).unwrap())
        }))
    };
    let errors: Vec<_> = validator
        .iter_errors(document)
        .map(|error| error.to_string())
        .collect();
    assert!(errors.is_empty(), "{document}: {errors:?}");
}

pub(super) fn session_detail(session_id: &str) -> serde_json::Value {
    serde_json::json!({
        "snapshot": {
            "sessionId": session_id,
            "providerId": "claude-code",
            "lifecycle": "live",
            "executionLocation": {"executionLocationId": "host:7"},
            "observation": {
                "fidelity": "rich",
                "freshness": "fresh",
                "generation": 3,
                "sequence": 11,
                "source": "native"
            },
            "parentSessionId": null,
            "activityHint": null,
            "capabilities": ["questions", "activity"],
            "lastOutcome": null,
            "pendingRequests": [{
                "actionPath": "navigate-only",
                "kind": "question",
                "requestId": "req-42",
                "turnId": "turn-9"
            }],
            "presentationAttachments": [{
                "generation": "gen-2",
                "navigable": true,
                "presentationId": "11111111111111111111111111111111",
                "visibility": "visible"
            }],
            "turn": {"kind": "active", "activity": "tool", "phase": "working", "turnId": "turn-9"}
        },
        "status": {"kind": "needs-attention", "count": 1}
    })
}

#[allow(
    dead_code,
    reason = "Shared integration fixture helpers are consumed by separate test crate owners."
)]
pub(super) fn with_attachment_generation(
    mut detail: Value,
    presentation_id: &str,
    generation: &str,
) -> Value {
    let attachments = detail["snapshot"]["presentationAttachments"]
        .as_array_mut()
        .expect("canonical fixture attachments");
    let mut matched = 0;
    for attachment in attachments {
        if attachment["presentationId"].as_str() == Some(presentation_id) {
            attachment["generation"] = json!(generation);
            matched += 1;
        }
    }
    assert_eq!(
        matched, 1,
        "generation fixture needs one canonical attachment"
    );
    detail
}

pub(super) fn session_summary(detail: &Value) -> Value {
    let snapshot = &detail["snapshot"];
    let mut summary = json!({});
    for key in [
        "executionLocation",
        "lifecycle",
        "observation",
        "parentSessionId",
        "presentationAttachments",
        "providerId",
        "sessionId",
    ] {
        summary[key] = snapshot[key].clone();
    }
    summary["pendingRequestCount"] =
        json!(snapshot["pendingRequests"].as_array().map_or(0, Vec::len));
    summary["status"] = detail["status"].clone();
    summary
}

/// A strict unified-Agent source script. Every call consumes exactly the canonical list, physical
/// state, last report, and fence requests owned by one read span.
#[allow(
    dead_code,
    reason = "Shared integration fixture methods are consumed by separate test crate owners."
)]
#[derive(Clone)]
pub(super) struct AgentProjectionFixture {
    snapshot: orchbee_workbench_protocol::Snapshot,
    canonical_revision: u64,
    report_revision: u64,
    summaries: Vec<Value>,
    states: HashMap<String, Option<Value>>,
}

#[allow(
    dead_code,
    reason = "Shared integration fixture methods are consumed by separate test crate owners."
)]
impl AgentProjectionFixture {
    pub(super) fn canonical(
        snapshot: orchbee_workbench_protocol::Snapshot,
        canonical_revision: u64,
        details: &[Value],
    ) -> Self {
        Self {
            snapshot,
            canonical_revision,
            report_revision: 7,
            summaries: details.iter().map(session_summary).collect(),
            states: HashMap::new(),
        }
    }

    pub(super) fn summaries(
        snapshot: orchbee_workbench_protocol::Snapshot,
        canonical_revision: u64,
        summaries: Vec<Value>,
    ) -> Self {
        Self {
            snapshot,
            canonical_revision,
            report_revision: 7,
            summaries,
            states: HashMap::new(),
        }
    }

    /// Give one canonical attachment a current terminal incarnation without
    /// claiming that the terminal report currently identifies an Agent.
    pub(super) fn canonical_with_current_incarnation(
        snapshot: orchbee_workbench_protocol::Snapshot,
        canonical_revision: u64,
        details: &[Value],
        presentation_id: &str,
        generation: &str,
        host_epoch: &str,
        host_terminal_id: &str,
    ) -> Self {
        let mut matched = 0;
        for detail in details {
            let attachments = detail["snapshot"]["presentationAttachments"]
                .as_array()
                .expect("canonical fixture attachments");
            for attachment in attachments {
                if attachment["presentationId"].as_str() == Some(presentation_id) {
                    assert_eq!(
                        attachment["generation"].as_str(),
                        Some(generation),
                        "current incarnation must match the canonical attachment"
                    );
                    matched += 1;
                }
            }
        }
        assert_eq!(
            matched, 1,
            "current-incarnation fixture needs one canonical attachment"
        );
        Self::canonical(snapshot, canonical_revision, details).with_state(
            presentation_id,
            Some(terminal_agent_state(
                presentation_id,
                generation,
                host_epoch,
                host_terminal_id,
                None,
                "unknown",
            )),
        )
    }

    pub(super) fn with_state(mut self, presentation_id: &str, state: Option<Value>) -> Self {
        assert!(
            self.states
                .insert(presentation_id.to_owned(), state)
                .is_none()
        );
        self
    }

    pub(super) fn read(&self, stream: &mut LocalStream, include_ended: bool) {
        self.list(stream, include_ended);
        self.states(stream, false);
        self.last_reports(stream);
        self.list(stream, include_ended);
        self.states(stream, true);
        self.snapshot(stream);
    }

    pub(super) fn confirm(&self, stream: &mut LocalStream, include_ended: bool) {
        self.list(stream, include_ended);
        self.states(stream, true);
        self.snapshot(stream);
    }

    pub(super) fn canonical_drift(
        &self,
        stream: &mut LocalStream,
        include_ended: bool,
        revision: u64,
        details: &[Value],
    ) {
        let changed = Self::canonical(self.snapshot.clone(), revision, details);
        changed.list(stream, include_ended);
    }

    pub(super) fn workbench_drift(
        &self,
        stream: &mut LocalStream,
        include_ended: bool,
        revision: u64,
    ) {
        self.list(stream, include_ended);
        self.states(stream, true);
        let changed = Self {
            snapshot: orchbee_workbench_protocol::Snapshot {
                revision: orchbee_workbench_protocol::WorkbenchRevision::new(revision),
                ..self.snapshot.clone()
            },
            ..self.clone()
        };
        changed.snapshot(stream);
    }

    fn list(&self, stream: &mut LocalStream, include_ended: bool) {
        let AgentRequest::Read(request) = read_agent_request(stream).unwrap() else {
            panic!("unified projection canonical list")
        };
        assert_eq!(json!(request)["kind"], "agent.session.list.request");
        assert_eq!(json!(request)["includeEnded"], include_ended);
        assert_eq!(json!(request)["limit"], 100);
        assert!(json!(request)["cursor"].is_null());
        write_agent_result(
            stream,
            &AgentResult::Read(
                serde_json::from_value(json!({
                    "kind":"agent.session.list.result",
                    "requestId":request.request_id(),
                    "result":{"outcome":{"kind":"listed",
                        "revision":self.canonical_revision,
                        "nextCursor":null,
                        "items":self.summaries}}
                }))
                .unwrap(),
            ),
        )
        .unwrap();
    }

    fn states(&self, stream: &mut LocalStream, fence: bool) {
        use orchbee_workbench_protocol::*;
        let WorkbenchRequest::PanelAgent(request) = read_workbench_request(stream).unwrap() else {
            panic!("unified projection physical states")
        };
        let PanelAgentAction::States { presentation_ids } = request.action else {
            panic!("unified projection never performs a Panel Agent effect")
        };
        // A fence names no terminal; a read names every terminal, so none in a Workbench without one.
        assert!(!fence || presentation_ids.is_empty());
        if !fence {
            /// Every member that holds a terminal.
            fn collect(node: &PanelNode, result: &mut Vec<TerminalPresentationId>) {
                match node {
                    PanelNode::Panel(panel) => result.extend(
                        panel
                            .presentations()
                            .filter(|member| member.binding.is_some())
                            .map(|member| member.presentation_id.clone()),
                    ),
                    PanelNode::Split { children, .. } => {
                        for child in children.iter() {
                            collect(&child.node, result);
                        }
                    }
                }
            }
            // Area by Area, as the CLI reads them; the snapshot lists its contexts by ID.
            let contexts = &self.snapshot.terminal_contexts;
            let mut expected = Vec::new();
            for tab in (self.snapshot.navigation.workspaces.iter())
                .flat_map(|workspace| workspace.terminal_contexts())
                .filter_map(|id| (contexts.iter()).find(|area| &area.terminal_context_id == id))
                .flat_map(|area| &area.tabs)
            {
                collect(&tab.root, &mut expected);
            }
            assert_eq!(presentation_ids, expected);
        }
        let presentations = presentation_ids
            .into_iter()
            .map(|presentation_id| TerminalAgentStateRow {
                snapshot: self
                    .states
                    .get(presentation_id.as_str())
                    .cloned()
                    .flatten()
                    .map(serde_json::from_value)
                    .transpose()
                    .unwrap(),
                presentation_id,
            })
            .collect();
        write_workbench_response(
            stream,
            &WorkbenchResponse::PanelAgent(PanelAgentResult {
                protocol_version: ProtocolVersion,
                request_id: request.request_id,
                session_id: request.session_id,
                outcome: PanelAgentOutcome::States {
                    workbench_revision: self.snapshot.revision,
                    report_revision: WorkbenchRevision::new(self.report_revision),
                    presentations,
                },
            }),
        )
        .unwrap();
    }

    /// The last reports of the terminals whose Worker has none with a state here, which a read asks
    /// for only then. None of them ran an Agent.
    fn last_reports(&self, stream: &mut LocalStream) {
        use orchbee_workbench_protocol::*;
        let bound = (self.snapshot.terminal_contexts.iter())
            .flat_map(|area| &area.tabs)
            .flat_map(|tab| tab.root.panels())
            .flat_map(|panel| panel.presentations().map(move |member| (panel, member)))
            .filter_map(|(panel, member)| Some((panel, member, member.binding.clone()?)))
            .collect::<Vec<_>>();
        let serves = |worker: &WorkerId| {
            bound.iter().any(|(_, member, binding)| {
                binding.worker_id == *worker
                    && matches!(
                        self.states.get(member.presentation_id.as_str()),
                        Some(Some(_))
                    )
            })
        };
        let mut unserved = bound
            .iter()
            .filter(|(_, _, binding)| !serves(&binding.worker_id))
            .map(|(panel, member, binding)| {
                let row = PresentationAgentRow {
                    presentation_id: member.presentation_id.clone(),
                    panel: PanelAgentRow {
                        panel_id: panel.panel_id.clone(),
                        binding: Some(binding.clone()),
                        report: Some(PanelAgentView::default()),
                    },
                };
                (member.presentation_id.clone(), row)
            })
            .collect::<HashMap<_, _>>();
        while !unserved.is_empty() {
            let WorkbenchRequest::PanelAgent(request) = read_workbench_request(stream).unwrap()
            else {
                panic!("unified projection last reports")
            };
            let PanelAgentAction::ReadPresentations { presentation_ids } = request.action else {
                panic!("unified projection never performs a Panel Agent effect")
            };
            assert!(!presentation_ids.is_empty());
            let presentations = presentation_ids
                .iter()
                .map(|id| unserved.remove(id).expect("an unserved terminal, once"))
                .collect();
            write_workbench_response(
                stream,
                &WorkbenchResponse::PanelAgent(PanelAgentResult {
                    protocol_version: ProtocolVersion,
                    request_id: request.request_id,
                    session_id: request.session_id,
                    outcome: PanelAgentOutcome::PresentationsRead {
                        workbench_revision: self.snapshot.revision,
                        report_revision: WorkbenchRevision::new(self.report_revision),
                        presentations,
                    },
                }),
            )
            .unwrap();
        }
    }

    fn snapshot(&self, stream: &mut LocalStream) {
        use orchbee_workbench_protocol::*;
        let WorkbenchRequest::SnapshotRead(request) = read_workbench_request(stream).unwrap()
        else {
            panic!("unified projection final Workbench fence")
        };
        write_workbench_response(
            stream,
            &WorkbenchResponse::Snapshot(WorkbenchSnapshotResult {
                protocol_version: ProtocolVersion,
                request_id: request.request_id,
                outcome: WorkbenchSnapshotOutcome::Available {
                    snapshot: self.snapshot.clone(),
                },
            }),
        )
        .unwrap();
    }
}

#[allow(
    dead_code,
    reason = "Shared integration fixture helpers are consumed by separate test crate owners."
)]
pub(super) fn terminal_agent_state(
    presentation_id: &str,
    generation: &str,
    host_epoch: &str,
    host_terminal_id: &str,
    provider: Option<&str>,
    state: &str,
) -> Value {
    json!({
        "binding": {
            "presentationId": presentation_id,
            "generation": generation,
            "hostEpoch": host_epoch,
            "hostTerminalId": host_terminal_id,
        },
        "sequence": "4",
        "agent": provider,
        "state": state,
    })
}

/// Answers the read of the primary terminal's Agent that precedes a submitted line: `shown` is the
/// program and the state the Server shows there, `None` for a terminal without an Agent.
#[allow(
    dead_code,
    reason = "Shared integration fixture helpers are consumed by separate test crate owners."
)]
pub(super) fn submitted_line_agent_reply(stream: &mut LocalStream, shown: Option<(&str, &str)>) {
    use orchbee_workbench_protocol::*;
    const PRESENTATION: &str = "11111111111111111111111111111111";
    let WorkbenchRequest::PanelAgent(request) = read_workbench_request(stream).unwrap() else {
        panic!("the terminal's Agent is read before a line is submitted")
    };
    let presentation_id = TerminalPresentationId::parse(PRESENTATION).unwrap();
    assert!(matches!(
        &request.action,
        PanelAgentAction::States { presentation_ids } if presentation_ids[..] == [presentation_id.clone()]
    ));
    let snapshot = shown.map(|(program, state)| {
        serde_json::from_value(terminal_agent_state(
            PRESENTATION,
            "33333333333333333333333333333333",
            "66666666666666666666666666666666",
            "77777777777777777777777777777777",
            Some(program),
            state,
        ))
        .unwrap()
    });
    write_workbench_response(
        stream,
        &WorkbenchResponse::PanelAgent(PanelAgentResult {
            protocol_version: ProtocolVersion,
            request_id: request.request_id,
            session_id: request.session_id,
            outcome: PanelAgentOutcome::States {
                workbench_revision: WorkbenchRevision::new(9),
                report_revision: WorkbenchRevision::new(7),
                presentations: vec![TerminalAgentStateRow {
                    presentation_id,
                    snapshot,
                }],
            },
        }),
    )
    .unwrap();
}

pub(super) fn resolve_reply(stream: &mut LocalStream, outcome: Value) -> String {
    let AgentRequest::Names(request) = read_agent_request(stream).unwrap() else {
        panic!("resolve first");
    };
    assert_eq!(json!(request)["kind"], "agent.session.resolve.request");
    let id = request.request_id().as_str().to_owned();
    let reply = AgentResult::Names(serde_json::from_value(json!({"kind":"agent.session.resolve.result", "requestId":id, "result":{"outcome":outcome}})).unwrap());
    write_agent_result(stream, &reply).unwrap();
    id
}

pub(super) fn read_reply(stream: &mut LocalStream, verb: &str, outcome: Value) -> String {
    let AgentRequest::Read(request) = read_agent_request(stream).unwrap() else {
        panic!("read only after resolution; never retarget a waiter");
    };
    assert_eq!(
        json!(request)["kind"],
        format!("agent.session.{verb}.request")
    );
    assert_eq!(json!(request)["sessionId"], "sess-alpha");
    let id = request.request_id().as_str().to_owned();
    let reply = AgentResult::Read(serde_json::from_value(json!({"kind":format!("agent.session.{verb}.result"), "requestId":id, "result":{"outcome":outcome}})).unwrap());
    write_agent_result(stream, &reply).unwrap();
    id
}

/// A machine-document `agent get` of a canonical session ends its reads with the session's
/// Explain read; this answers it with a derived explanation of `sess-alpha`.
pub(super) fn explain_reply(stream: &mut LocalStream) -> String {
    read_reply(
        stream,
        "explain",
        json!({
            "kind": "found",
            "revision": 7,
            "session": session_detail("sess-alpha"),
            "explanation": {
                "actionPath": "navigate-only",
                "capabilityCeiling": ["questions", "activity"],
                "contentAvailable": false,
                "fidelity": "rich",
                "freshness": "fresh",
                "freshnessMeaning": "current-observation",
                "generation": 3,
                "sequence": 11,
                "source": "native",
                "status": {"kind": "needs-attention", "count": 1},
                "statusBasis": "attention-request"
            }
        }),
    )
}

pub(super) fn assert_closed(stream: &mut LocalStream) {
    assert_closed_for(stream, "peer");
}

pub(super) fn assert_closed_for(stream: &mut LocalStream, context: &str) {
    assert_eq!(
        stream.read(&mut [0]).unwrap(),
        0,
        "{context}: no extra exchange or replay"
    );
}

/// Asserts that a read which a change of the workbench outran showed nothing and began again. A
/// peer serves one connection, so the second read finds no Session.
#[allow(
    dead_code,
    reason = "Shared integration fixture helpers are consumed by separate test crate owners."
)]
pub(super) fn assert_read_again(output: &Output) {
    let document: Value = serde_json::from_slice(&output.stdout).unwrap();
    assert!(document.get("result").is_none(), "{document}");
    assert!(
        matches!(output.status.code(), Some(4 | 5)),
        "{output:?}: {document}"
    );
}

pub(super) fn bound_snapshot_reply(stream: &mut LocalStream) {
    bound_snapshot_at(stream, 9);
}
/// Answers the Session configuration read that precedes creation with an omitted directory.
#[allow(
    dead_code,
    reason = "Shared integration fixture helpers are consumed by separate test crate owners."
)]
pub(super) fn configuration_reply(stream: &mut LocalStream, new_cwd: &str) {
    use orchbee_workbench_protocol::*;
    let WorkbenchRequest::Configuration(request) = read_workbench_request(stream).unwrap() else {
        panic!("Session configuration read");
    };
    assert_eq!(request.action, ConfigurationAction::Current);
    write_workbench_response(
        stream,
        &WorkbenchResponse::Configuration(ConfigurationResult {
            protocol_version: ProtocolVersion,
            request_id: request.request_id,
            session_id: request.session_id,
            outcome: ConfigurationOutcome::Current {
                snapshot: ConfigurationSnapshot {
                    revision: WorkbenchRevision::new(0),
                    diagnostics: ConfigurationDiagnostics::default(),
                    keys_profile: "[keys]".into(),
                    window_title: String::new(),
                    notification_profile: "[notifications]\ncli_delivery='off'\n".into(),
                    agent_sidebar_profile: "{}".into(),
                    spaces_sidebar_profile: "{}".into(),
                    worktrees: orchbee_workbench_protocol::WorktreeLocation::Rule(
                        DEFAULT_WORKTREE_PATH.into(),
                    ),
                    new_cwd: new_cwd.into(),
                },
            },
        }),
    )
    .unwrap();
}
pub(super) fn bound_snapshot(revision: u64) -> orchbee_workbench_protocol::Snapshot {
    use orchbee_workbench_protocol::parse_snapshot;
    let document = bound_document(revision);
    parse_snapshot(&serde_json::to_vec(&document).unwrap()).unwrap()
}

/// The bound document the Workbench serves at `revision`: one Panel bound to one terminal.
fn bound_document(revision: u64) -> Value {
    json!({
        "kind":"workbench.snapshot", "protocolVersion":1, "revision":revision.to_string(), "sessionId":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "navigation":{"projects":[], "directories":[], "workspaces":[{"workspaceId":"00000000000000000000000000000001","terminalContextId":"00000000000000000000000000000001","projectId":null,"primaryDirectoryId":null,"label":"Workspace"}]},
        "terminalContexts":[{"terminalContextId":"00000000000000000000000000000001", "groups":[], "tabs":[{
            "tabId":"00000000000000000000000000000002", "label":"tab", "pinned":false, "groupId":null,
            "root":{"kind":"panel", "panelId":"22222222222222222222222222222222",
                "primaryPresentation":{"customLabel":null,"presentationId":"11111111111111111111111111111111", "label":"primary",
                    "binding":{"terminalId":"33333333333333333333333333333333", "workerId":"6f7263686265652d6c6f63616c2d7631"}},
                "childPresentations":[{"customLabel":null,"presentationId":"44444444444444444444444444444444", "label":"child",
                    "binding":{"terminalId":"55555555555555555555555555555555", "workerId":"6f7263686265652d6c6f63616c2d7631"}}]
            }
        }]}]
    })
}

/// The bound document after `new_panel` was split beside the original Panel, committed at
/// `revision`. The confirmation reads the snapshot after the split, so the new Panel is in it,
/// bound to its own terminal.
#[allow(
    dead_code,
    reason = "Shared integration fixture helpers are consumed by separate test crate owners."
)]
fn bound_split_document(revision: u64, new_panel: &str, new_terminal: &str) -> Value {
    let mut document = bound_document(revision);
    let original = document["terminalContexts"][0]["tabs"][0]["root"].take();
    document["terminalContexts"][0]["tabs"][0]["root"] = json!({
        "kind": "split",
        "splitId": "00000000000000000000000000000030",
        "orientation": "horizontal",
        "children": [
            {"slotId": "00000000000000000000000000000031", "node": original},
            {"slotId": "00000000000000000000000000000032", "node": {
                "kind": "panel",
                "panelId": new_panel,
                "primaryPresentation": {
                    "customLabel": null,
                    "presentationId": "88888888888888888888888888888888",
                    "label": "shell",
                    "binding": {"terminalId": new_terminal, "workerId": "6f7263686265652d6c6f63616c2d7631"}
                },
                "childPresentations": []
            }}
        ]
    });
    document
}

#[allow(
    dead_code,
    reason = "Shared integration fixture helpers are consumed by separate test crate owners."
)]
fn bound_split_snapshot(
    revision: u64,
    new_panel: &str,
    new_terminal: &str,
) -> orchbee_workbench_protocol::Snapshot {
    use orchbee_workbench_protocol::parse_snapshot;
    let document = bound_split_document(revision, new_panel, new_terminal);
    parse_snapshot(&serde_json::to_vec(&document).unwrap()).unwrap()
}

pub(super) fn bound_snapshot_at(stream: &mut LocalStream, revision: u64) {
    answer_snapshot(stream, &bound_snapshot(9), bound_snapshot(revision));
}

/// Answers the snapshot read after the split committed at `revision`, with `new_panel` beside the
/// original Panel and bound to `new_terminal`.
#[allow(
    dead_code,
    reason = "Shared integration fixture helpers are consumed by separate test crate owners."
)]
pub(super) fn bound_split_snapshot_reply(
    stream: &mut LocalStream,
    revision: u64,
    new_panel: &str,
    new_terminal: &str,
) {
    answer_snapshot(
        stream,
        &bound_split_snapshot(revision, new_panel, new_terminal),
        bound_split_snapshot(revision, new_panel, new_terminal),
    );
}

/// Answers the snapshot read with `snapshot`. `metadata` answers the read's panel metadata, so it
/// must hold every member the confirmation asks about.
pub(super) fn answer_snapshot(
    stream: &mut LocalStream,
    metadata: &orchbee_workbench_protocol::Snapshot,
    snapshot: orchbee_workbench_protocol::Snapshot,
) {
    use orchbee_workbench_protocol::*;
    let intent = snapshot_after_metadata(stream, metadata);
    write_workbench_response(
        stream,
        &WorkbenchResponse::Snapshot(WorkbenchSnapshotResult {
            protocol_version: ProtocolVersion,
            request_id: intent.request_id,
            outcome: WorkbenchSnapshotOutcome::Available { snapshot },
        }),
    )
    .unwrap();
}

pub(super) fn bound_agent_reply(stream: &mut LocalStream, detail: Value) {
    bound_snapshot_reply(stream);
    resolve_reply(
        stream,
        json!({"kind":"resolved", "sessionId":"sess-alpha", "resolvedBy":"name"}),
    );
    read_reply(
        stream,
        "get",
        json!({"kind":"found", "revision":1, "session":detail}),
    );
}

pub(super) fn management_reply(stream: &mut LocalStream, revision: u64, management: Value) {
    let AgentRequest::Launch(request) = read_agent_request(stream).unwrap() else {
        panic!("startup status read")
    };
    assert_eq!(json!(request)["kind"], "agent.launch.status.request");
    assert_eq!(json!(request)["sessionId"], "sess-alpha");
    write_agent_result(stream,&AgentResult::Launch(serde_json::from_value(json!({"kind":"agent.launch.status.result","requestId":request.request_id(),"result":{"outcome":{
        "kind":"status","sessionId":"sess-alpha","revision":revision,"management":management
    }}})).unwrap())).unwrap();
}
pub(super) fn runtime_preflight(stream: &mut LocalStream, detail: Value) {
    // Processes are recognized by installed executable names, not canonical provider IDs.
    let executable = match detail["snapshot"]["providerId"].as_str().unwrap() {
        "claude-code" => "claude",
        provider => provider,
    };
    process_reply_identified(
        stream,
        vec![process(10, None, &format!("{executable}.exe"))],
    );
    read_reply(
        stream,
        "get",
        json!({"kind":"found","revision":2,"session":detail}),
    );
}

pub(super) fn process(
    pid: u32,
    parent_pid: Option<u32>,
    image: &str,
) -> orchbee_terminal_protocol::TerminalProcess {
    orchbee_terminal_protocol::TerminalProcess {
        pid,
        parent_pid,
        creation_time: u64::from(pid),
        console: orchbee_terminal_protocol::TerminalProcessConsole::Attached,
        image: Some(image.into()),
        command_line: Some(image.into()),
        current_directory: Some("C:\\工作 😀".into()),
    }
}

/// The launch record a prompt-gated Host reports for the sampled root (PID 10): it started an
/// interactive cmd or PowerShell with prompt marks, or something else.
fn launch_kind(
    processes: &[orchbee_terminal_protocol::TerminalProcess],
) -> orchbee_terminal_protocol::TerminalLaunchKind {
    use orchbee_terminal_protocol::TerminalLaunchKind;
    let root = processes
        .iter()
        .find(|process| process.pid == 10)
        .and_then(|process| process.image.as_deref());
    match root {
        Some("cmd.exe") => TerminalLaunchKind::Cmd,
        Some("powershell.exe" | "pwsh.exe") => TerminalLaunchKind::ManagedPowershell,
        _ => TerminalLaunchKind::Other,
    }
}

pub(super) fn process_reply(
    stream: &mut LocalStream,
    processes: Vec<orchbee_terminal_protocol::TerminalProcess>,
) {
    process_sample_reply(stream, Ok(processes));
}

/// A CLI process read: the sample, then the Server identity read that follows it.
pub(super) fn process_reply_identified(
    stream: &mut LocalStream,
    processes: Vec<orchbee_terminal_protocol::TerminalProcess>,
) {
    let host_terminal = orchbee_terminal_protocol::TerminalId::from_bytes([7; 16])
        .unwrap()
        .to_text();
    process_reply(stream, processes.clone());
    identify_reply(stream, &processes, &host_terminal);
}

pub(super) fn process_sample_reply(
    stream: &mut LocalStream,
    sample: Result<Vec<orchbee_terminal_protocol::TerminalProcess>, &str>,
) {
    process_sample_for(stream, sample, "33333333333333333333333333333333");
}
pub(super) fn process_sample_for(
    stream: &mut LocalStream,
    sample: Result<Vec<orchbee_terminal_protocol::TerminalProcess>, &str>,
    expected_terminal: &str,
) {
    assert!(
        try_process_sample_for(stream, sample, expected_terminal),
        "the CLI closed the connection before the process sample completed"
    );
}

/// Whether a connection read or write failed because the CLI closed its end.
pub(super) fn peer_closed(error: &std::io::Error) -> bool {
    matches!(
        error.kind(),
        std::io::ErrorKind::UnexpectedEof
            | std::io::ErrorKind::BrokenPipe
            | std::io::ErrorKind::ConnectionReset
    )
}

/// Answers one process sample as the Host would: attach, read, detach. Returns `false` if the CLI
/// closes its end first, and `true` once the whole sample is answered.
pub(super) fn try_process_sample_for(
    stream: &mut LocalStream,
    sample: Result<Vec<orchbee_terminal_protocol::TerminalProcess>, &str>,
    expected_terminal: &str,
) -> bool {
    use orchbee_client_server_protocol::{
        ClientMessage, ReadMessageError, ServerMessage, TerminalViewerAction,
        TerminalViewerOutcome, TerminalViewerResult, ViewerId, WriteMessageError,
        read_client_message, write_server_message,
    };
    use orchbee_terminal_protocol::{
        AttachmentId, CURRENT_PROTOCOL_VERSION, CorrelationId, Envelope, HostEpoch, MessageRole,
        PayloadEncoding, ProcessInfoControl, TerminalId, TerminalProcessInfo,
        encode_process_info_control, encode_transport_envelope,
    };
    let attachment = AttachmentId::from_bytes([8; 16]).unwrap();
    let viewer = ViewerId::parse(&attachment.to_text()).unwrap();
    let epoch = HostEpoch::from_bytes([6; 16]).unwrap();
    let host_terminal = TerminalId::from_bytes([7; 16]).unwrap();
    let (kind, payload) = match sample {
        Ok(processes) => {
            let launch_kind = launch_kind(&processes);
            let control = encode_process_info_control(&ProcessInfoControl::ProcessInfo(
                TerminalProcessInfo {
                    attachment_id: attachment,
                    terminal_id: host_terminal,
                    root_pid: 10,
                    processes,
                    launch_kind: Some(launch_kind),
                    resume_evidence: Default::default(),
                },
            ))
            .unwrap();
            (control.kind, control.payload)
        }
        Err(code) => {
            let control = orchbee_terminal_protocol::encode_connection_control(
                &orchbee_terminal_protocol::ConnectionControl::TypedFailure(
                    orchbee_terminal_protocol::TypedFailure {
                        code: code.into(),
                        message: "untrusted diagnostic".into(),
                        retryable: false,
                        reason: None,
                    },
                ),
            )
            .unwrap();
            (control.kind, control.payload)
        }
    };
    let record = encode_transport_envelope(&Envelope {
        protocol: CURRENT_PROTOCOL_VERSION,
        role: MessageRole::Response,
        kind,
        optional_message: false,
        payload_encoding: PayloadEncoding::ControlJson,
        correlation_id: Some(CorrelationId::from_bytes([9; 16]).unwrap()),
        host_epoch: Some(epoch),
        payload: &payload,
    })
    .unwrap();
    for (stage, outcome) in [
        (
            "attach",
            TerminalViewerOutcome::Attached {
                creation_id: orchbee_client_server_protocol::HostCreationId::parse(&"c".repeat(32))
                    .unwrap(),
                attachment_id: viewer.clone(),
                host_terminal_id: orchbee_client_server_protocol::HostTerminalId::parse(
                    &epoch.to_text(),
                )
                .unwrap(),
                host_epoch: orchbee_client_server_protocol::HostEpoch::parse(&epoch.to_text())
                    .unwrap(),
            },
        ),
        ("query", TerminalViewerOutcome::Record(record)),
        ("detach", TerminalViewerOutcome::Detached {}),
    ] {
        let request = match read_client_message(stream) {
            Ok(ClientMessage::TerminalViewer(request)) => request,
            Ok(_) => panic!("read-only process {stage} before any input"),
            Err(ReadMessageError::Io(error)) if peer_closed(&error) => return false,
            Err(error) => panic!("read-only process {stage}: {error}"),
        };
        match (stage, request.action()) {
            ("attach", TerminalViewerAction::AttachBinding { terminal_id, .. }) => {
                assert_eq!(terminal_id.as_str(), expected_terminal)
            }
            ("query", TerminalViewerAction::ReadProcessInfo { attachment_id })
            | ("detach", TerminalViewerAction::Detach { attachment_id }) => {
                assert_eq!(attachment_id, &viewer)
            }
            _ => panic!("unexpected preflight operation"),
        }
        match write_server_message(
            stream,
            &ServerMessage::TerminalViewerResult(TerminalViewerResult::new(
                request.request_id().clone(),
                outcome,
            )),
        ) {
            Err(WriteMessageError::Io(error)) if peer_closed(&error) => return false,
            written => written.unwrap(),
        }
    }
    true
}

/// Answer the `identify` that follows a successful process sample as a settled Server would: the
/// sample's own verdict, with the run it publishes as the anchor. The reply's Workbench revision
/// is not a fence; only the Host Terminal must match the sample.
pub(super) fn identify_reply(
    stream: &mut LocalStream,
    processes: &[orchbee_terminal_protocol::TerminalProcess],
    host_terminal: &str,
) {
    use orchbee_agent_observation_protocol::{
        AgentIdentityUnknownReason as Reason, AgentIdentityUnsupportedReason, AgentProcessAnchor,
        AgentProcessIdentity as Identity, AgentProcessRow, AgentSampleVerdict,
        classify_agent_process, evaluate_agent_sample,
    };
    let rows: Vec<_> = processes
        .iter()
        .map(|process| {
            let argv: Option<Vec<String>> = process
                .command_line
                .as_deref()
                .map(|command| command.split_whitespace().map(str::to_owned).collect());
            AgentProcessRow {
                pid: process.pid,
                parent_pid: process.parent_pid,
                creation_time: process.creation_time,
                opaque: process.image.is_none(),
                detached: false,
                recognition: classify_agent_process(process.image.as_deref(), argv.as_deref()),
            }
        })
        .collect();
    let (identity, candidate) = match evaluate_agent_sample(&rows, false) {
        AgentSampleVerdict::Anchor(anchor) => (anchor.result(), Some(anchor)),
        AgentSampleVerdict::Unresolved { anchor, reason } => (Identity::Unknown(reason), anchor),
        AgentSampleVerdict::None => (Identity::None, None),
        AgentSampleVerdict::Remote => (
            Identity::Unsupported(AgentIdentityUnsupportedReason::RemoteExecution),
            None,
        ),
    };
    let anchor = candidate
        .filter(|_| {
            matches!(
                identity,
                Identity::Agent { .. }
                    | Identity::Unknown(
                        Reason::UnclassifiedArguments | Reason::CommandLineUnreadable
                    )
            )
        })
        .map(|anchor| AgentProcessAnchor {
            pid: anchor.pid,
            provider: anchor.provider,
        });
    identified_reply(stream, identity, anchor, host_terminal);
}

/// Answer the `identify` that follows a process sample with the given result and run anchor, as
/// a Server answers from its own samples, which need not match the CLI's.
pub(super) fn identified_reply(
    stream: &mut LocalStream,
    identity: orchbee_agent_observation_protocol::AgentProcessIdentity,
    anchor: Option<orchbee_agent_observation_protocol::AgentProcessAnchor>,
    host_terminal: &str,
) {
    use orchbee_workbench_protocol::{
        PanelAgentAction, PanelAgentOutcome, PanelAgentResult, ProtocolVersion, WorkbenchRequest,
        WorkbenchResponse, WorkbenchRevision, read_workbench_request, write_workbench_response,
    };
    let WorkbenchRequest::PanelAgent(request) = read_workbench_request(stream).unwrap() else {
        panic!("one Identify after the process sample")
    };
    let PanelAgentAction::Identify { presentation_id } = &request.action else {
        panic!("one Identify after the process sample")
    };
    let binding = serde_json::from_value(serde_json::json!({
        "presentationId": presentation_id,
        "generation": "4".repeat(32),
        "hostEpoch": "6".repeat(32),
        "hostTerminalId": host_terminal,
    }))
    .unwrap();
    write_workbench_response(
        stream,
        &WorkbenchResponse::PanelAgent(PanelAgentResult {
            protocol_version: ProtocolVersion,
            request_id: request.request_id,
            session_id: request.session_id,
            outcome: PanelAgentOutcome::Identified {
                workbench_revision: WorkbenchRevision::new(1),
                binding,
                identity,
                anchor,
            },
        }),
    )
    .unwrap();
}

/// Only correlated read batches, then a final empty revision fence; writes always fail this fixture.
pub(super) fn snapshot_after_metadata(
    stream: &mut LocalStream,
    snapshot: &orchbee_workbench_protocol::Snapshot,
) -> orchbee_workbench_protocol::SnapshotReadIntent {
    use orchbee_workbench_protocol::*;
    fn binding(node: &PanelNode, id: &WorkbenchPanelId) -> Option<Option<PresentationBinding>> {
        match node {
            PanelNode::Panel(panel) if &panel.panel_id == id => Some(
                panel
                    .sole_terminal()
                    .and_then(|terminal| terminal.primary_presentation.binding.clone()),
            ),
            PanelNode::Panel(_) => None,
            PanelNode::Split { children, .. } => {
                children.iter().find_map(|child| binding(&child.node, id))
            }
        }
    }
    fn presentation(
        node: &PanelNode,
        id: &TerminalPresentationId,
    ) -> Option<(WorkbenchPanelId, Option<PresentationBinding>)> {
        match node {
            PanelNode::Panel(panel) => panel
                .presentations()
                .find(|member| &member.presentation_id == id)
                .map(|member| (panel.panel_id.clone(), member.binding.clone())),
            PanelNode::Split { children, .. } => children
                .iter()
                .find_map(|slot| presentation(&slot.node, id)),
        }
    }
    let exact = |id: &TerminalPresentationId| {
        snapshot
            .terminal_contexts
            .iter()
            .flat_map(|context| &context.tabs)
            .find_map(|tab| presentation(&tab.root, id))
            .expect("known member")
    };
    let mut reads = 0;
    let mut fenced = false;
    let mut report_reads = 0;
    let mut report_fenced = false;
    loop {
        match read_workbench_request(stream).unwrap() {
            WorkbenchRequest::SnapshotRead(request) => {
                assert!(
                    reads == 0 || (fenced && report_fenced),
                    "missing metadata/report fence"
                );
                return request;
            }
            WorkbenchRequest::PanelMetadata(request) => {
                assert!(!fenced, "no reads after metadata fence");
                assert_eq!(request.session_id, snapshot.session_id);
                if let PanelMetadataAction::ReadPresentations { presentation_ids } = &request.action
                {
                    assert!(!presentation_ids.is_empty());
                    reads += 1;
                    let presentations = presentation_ids
                        .iter()
                        .map(|id| {
                            let (panel_id, binding) = exact(id);
                            PresentationMetadataRow {
                                presentation_id: id.clone(),
                                panel: PanelMetadataRow {
                                    panel_id,
                                    binding,
                                    tokens: Default::default(),
                                    presentations: vec![],
                                },
                            }
                        })
                        .collect();
                    write_workbench_response(
                        stream,
                        &WorkbenchResponse::PanelMetadata(PanelMetadataResult {
                            protocol_version: ProtocolVersion,
                            request_id: request.request_id,
                            session_id: request.session_id,
                            outcome: PanelMetadataOutcome::PresentationsRead {
                                workbench_revision: snapshot.revision,
                                metadata_revision: WorkbenchRevision::new(0),
                                presentations,
                            },
                        }),
                    )
                    .unwrap();
                    continue;
                }
                let PanelMetadataAction::Read { panel_ids } = &request.action else {
                    panic!("query must never report metadata")
                };
                fenced = panel_ids.is_empty();
                reads += 1;
                let panels = panel_ids
                    .iter()
                    .map(|id| PanelMetadataRow {
                        panel_id: id.clone(),
                        binding: snapshot
                            .terminal_contexts
                            .iter()
                            .flat_map(|context| &context.tabs)
                            .find_map(|tab| binding(&tab.root, id))
                            .expect("known panel"),
                        tokens: Default::default(),
                        presentations: vec![],
                    })
                    .collect();
                write_workbench_response(
                    stream,
                    &WorkbenchResponse::PanelMetadata(PanelMetadataResult {
                        protocol_version: ProtocolVersion,
                        request_id: request.request_id,
                        session_id: request.session_id,
                        outcome: PanelMetadataOutcome::Read {
                            workbench_revision: snapshot.revision,
                            metadata_revision: WorkbenchRevision::new(0),
                            panels,
                        },
                    }),
                )
                .unwrap();
            }
            WorkbenchRequest::PanelAgent(request) => {
                assert!(!report_fenced, "no reads after report fence");
                assert_eq!(request.session_id, snapshot.session_id);
                if let PanelAgentAction::ReadPresentations { presentation_ids } = &request.action {
                    assert!(!presentation_ids.is_empty());
                    report_reads += 1;
                    let presentations = presentation_ids
                        .iter()
                        .map(|id| {
                            let (panel_id, binding) = exact(id);
                            let report = binding.as_ref().map(|_| PanelAgentView {
                                completion: Default::default(),
                                agent: None,
                                state: PanelAgentState::Unknown,
                                authority_source: None,
                                message: None,
                            });
                            PresentationAgentRow {
                                presentation_id: id.clone(),
                                panel: PanelAgentRow {
                                    panel_id,
                                    binding,
                                    report,
                                },
                            }
                        })
                        .collect();
                    write_workbench_response(
                        stream,
                        &WorkbenchResponse::PanelAgent(PanelAgentResult {
                            protocol_version: ProtocolVersion,
                            request_id: request.request_id,
                            session_id: request.session_id,
                            outcome: PanelAgentOutcome::PresentationsRead {
                                workbench_revision: snapshot.revision,
                                report_revision: WorkbenchRevision::new(0),
                                presentations,
                            },
                        }),
                    )
                    .unwrap();
                    continue;
                }
                let PanelAgentAction::Read { panel_ids } = &request.action else {
                    panic!("query must never report Agent state")
                };
                report_fenced = report_reads > 0 && panel_ids.is_empty();
                report_reads += 1;
                let panels = panel_ids
                    .iter()
                    .map(|id| {
                        let binding = snapshot
                            .terminal_contexts
                            .iter()
                            .flat_map(|context| &context.tabs)
                            .find_map(|tab| binding(&tab.root, id))
                            .expect("known panel");
                        let report = binding.as_ref().map(|_| PanelAgentView {
                            completion: Default::default(),
                            agent: None,
                            state: PanelAgentState::Unknown,
                            authority_source: None,
                            message: None,
                        });
                        PanelAgentRow {
                            panel_id: id.clone(),
                            binding,
                            report,
                        }
                    })
                    .collect();
                write_workbench_response(
                    stream,
                    &WorkbenchResponse::PanelAgent(PanelAgentResult {
                        protocol_version: ProtocolVersion,
                        request_id: request.request_id,
                        session_id: request.session_id,
                        outcome: PanelAgentOutcome::Read {
                            workbench_revision: snapshot.revision,
                            report_revision: WorkbenchRevision::new(0),
                            panels,
                        },
                    }),
                )
                .unwrap();
            }
            _ => panic!("snapshot or read-only Panel metadata"),
        }
    }
}

//! The remote helper `--machine-link` started as a child process with pipes against the real
//! scratch runtime: this test speaks the hub's end with the codec, on this computer only. Real CLI
//! control attachments reach the default Session through `session` channels, a Session endpoint
//! that floods while its channel is left unread holds no routed command back, `ensure-session`
//! finds one Session and starts another, and a link ends by `bye` or by its pipe closing while the
//! Sessions keep running. A console on the helper's standard input or output refuses its start.
//! Started inside a Job like the one Win32-OpenSSH runs each connection in, the helper starts a
//! Session that outlives the Job, and the next link joins it. A `node` channel starts a remote
//! node's Worker outside that Job, whose connection it carries, and a later one for the same node
//! replaces that Worker. Every Session and endpoint the helper opens is one the helper or its Session started, so
//! an elevated run, whose helper relaunches with a standard token, reaches them as a run at Medium
//! does. An `install` channel publishes and activates a release signed with the test key in the
//! scratch store, answers `present` for it again, and leaves no version for a tampered file or
//! another key's signature.
#![cfg(windows)]

#[allow(dead_code)]
#[path = "support/windows_tui_session.rs"]
mod session;

use base64::{Engine as _, engine::general_purpose::STANDARD};
use ed25519_dalek::{Signer, SigningKey};
use orchbee_connection_handshake::{
    AcceptorMessage, Build, ConnectionKind, InitiatorMessage, Offer, ProductVersion, SourceCommit,
    encode_initiator_frame, read_acceptor_message,
};
use orchbee_local_ipc::{LocalListener, LocalStream};
use orchbee_local_runtime::{
    CohortArtifact, DataRoot, ModeCheckedLocalSessionRendezvous, SessionScope,
};
use orchbee_local_worker_protocol::{LocalWorkerMessage, WorkerHello, read_message, write_message};
use orchbee_machine_protocol::{
    ByeReason, Connection, Count, Delivery, FrameDecoder, Gates, INITIAL_CREDIT, InstallationId,
    Message, Node, ResetReason, SessionId, SessionName, Token, WorkerId, link,
};
use process_wrap::std::{AllowBreakaway, ChildWrapper, CommandWrap, JobObject, KillOnJobClose};
use serde_json::{Value, json};
use session::Fixture;
use sha2::{Digest, Sha256};
use std::{
    collections::BTreeMap,
    fs,
    io::{self, BufRead, BufReader, Read, Write},
    net::Shutdown,
    num::NonZeroU64,
    path::{Path, PathBuf},
    process::{Child, ChildStdin, ChildStdout, Command, Stdio},
    sync::{
        Arc, Condvar, Mutex, MutexGuard,
        atomic::{AtomicBool, Ordering},
        mpsc,
    },
    thread,
    time::{Duration, Instant},
};

/// Bounds each wait for the helper or a Session.
const WAIT: Duration = Duration::from_secs(20);
/// The Worker ID a `node` open names, as a Session's Server chooses it.
const WORKER: &str = "9b2c4e6f8a1d3b5c7e9f0a2b4c6d8e1f";
/// Bounds a Session start through `ensure-session`, past the helper's own 30 seconds.
const START: Duration = Duration::from_secs(40);
/// What the flooding endpoint offers its channel.
const FLOOD_BYTES: usize = 4 * 1024 * 1024;
/// Bounds one install: the transfer, publication's copy and checks, and the Client's version check.
const INSTALL: Duration = Duration::from_secs(120);
/// The checked-in test key, which only development and test builds trust.
const TEST_KEY: &str = include_str!("../src/cli/update/tests/fixtures/test-only-signing-key.pem");

#[test]
fn one_link_carries_sessions_a_route_past_a_stalled_stream_and_session_starts() {
    let fixture = Fixture::new("ml3-link-", &[]);
    // The helper serves with a standard token, so on an elevated run it cannot open a Session this
    // test starts: the default Session the link carries is the one the helper starts.
    let stopped = fixture.run(&["server", "stop", "--confirm", "--session", "default"]);
    assert_eq!(stopped.code, Some(0), "{stopped}");

    let mut hub = Hub::start(&fixture);
    let facts = hub.until(WAIT, "facts", |hub| hub.facts.clone());
    assert_eq!(facts.platform.as_str(), "windows");
    assert_eq!(facts.architecture.as_str(), std::env::consts::ARCH);
    assert!(
        facts
            .executable
            .as_str()
            .ends_with(&CohortArtifact::Client.file_name()),
        "{}",
        facts.executable.as_str()
    );
    assert!(facts.store_root.is_some(), "the store root resolves");
    let start = hub.open(link::Channel::EnsureSession {
        session: SessionName::new("default").unwrap(),
    });
    let made = hub.until(START, "the default Session", |hub| {
        hub.lanes[&start].outcome
    });
    assert_eq!(made, link::Outcome::Ready { started: true });
    let alpha = terminal_of(&fixture, &fixture.workspace_in("alpha", "work"));
    let beta = terminal_of(&fixture, &fixture.workspace_in("beta", "work"));

    // Two real control attachments reach the default Session, each through its own channel.
    let proxy = Proxy::start(&fixture, &hub);
    let mut first = Attachment::start(&fixture, &proxy.base, &alpha);
    let mut second = Attachment::start(&fixture, &proxy.base, &beta);
    first.expect_echo("LINK-ALPHA-7");
    second.expect_echo("LINK-BETA-9");
    let relayed = proxy.channels();
    assert_eq!(relayed.len(), 2, "one channel per attachment");

    // An endpoint that floods while the hub never takes its bytes holds exactly one window.
    let flood = Flood::start(&fixture);
    let flooded = hub.open(link::Channel::Session {
        session: SessionName::new("flood").unwrap(),
    });
    let window = usize::try_from(INITIAL_CREDIT).unwrap();
    hub.until(WAIT, "the flood's window", |hub| {
        (hub.lanes[&flooded].received.len() == window).then_some(())
    });
    thread::sleep(Duration::from_millis(500));
    let route_started = Instant::now();
    let route = hub.open(link::Channel::Route);
    let packet = json!({"version": 1, "session": "default",
        "arguments": ["workspace", "list", "--format=json"], "input": null,
        "locale": "en_US.UTF-8"});
    hub.send(route, &serde_json::to_vec(&packet).unwrap());
    hub.end(route);
    let outcome = hub.until(WAIT, "the route's close", |hub| hub.lanes[&route].outcome);
    let route_elapsed = route_started.elapsed();
    assert_eq!(outcome, link::Outcome::Replied);
    let reply: Value = serde_json::from_slice(&hub.received(route)).unwrap();
    assert_eq!(reply["outcome"], "completed", "{reply}");
    assert_eq!(reply["status"], 0, "{reply}");
    let listed =
        String::from_utf8(STANDARD.decode(reply["stdout"].as_str().unwrap()).unwrap()).unwrap();
    assert!(
        listed.contains("\"alpha\"") && listed.contains("\"beta\""),
        "{listed}"
    );
    let held = hub.lock().lanes[&flooded].received.len();
    let offered = flood.written();
    assert_eq!(held, window, "the unread channel stays at its window");
    assert!(offered < FLOOD_BYTES, "the flood is held back: {offered}");
    eprintln!(
        "stall: unread channel held {held} bytes, endpoint wrote {offered} of {FLOOD_BYTES}; \
         route reply {} bytes after {route_elapsed:?}",
        hub.received(route).len()
    );
    // The attachments still exchange bytes while the flood stays stalled.
    first.expect_echo("LINK-ALPHA-11");

    // A Session that is not running, and a name the platform refuses.
    let absent = hub.open(link::Channel::Session {
        session: SessionName::new("absent").unwrap(),
    });
    let reset = hub.until(WAIT, "the absent Session's reset", |hub| {
        hub.lanes[&absent].reset
    });
    assert_eq!(reset, ResetReason::SessionNotRunning);

    // `ensure-session` finds the running default Session and starts a fresh one.
    let started = Instant::now();
    let existing = hub.open(link::Channel::EnsureSession {
        session: SessionName::new("default").unwrap(),
    });
    let found = hub.until(WAIT, "the existing Session", |hub| {
        hub.lanes[&existing].outcome
    });
    assert_eq!(found, link::Outcome::Ready { started: false });
    let found_after = started.elapsed();
    let started = Instant::now();
    let fresh = hub.open(link::Channel::EnsureSession {
        session: SessionName::new("fresh").unwrap(),
    });
    let made = hub.until(START, "the fresh Session", |hub| hub.lanes[&fresh].outcome);
    assert_eq!(made, link::Outcome::Ready { started: true });
    eprintln!(
        "ensure-session: existing after {found_after:?}, started after {:?}",
        started.elapsed()
    );

    // `bye` ends the link: the helper answers `done` and exits 0.
    hub.bye();
    let (status, farewell) = hub.finish(WAIT);
    assert_eq!(status, Some(0));
    assert_eq!(farewell, Some(ByeReason::Done));
    drop(first);
    drop(second);
    drop(proxy);

    // A second link whose pipe closes with a Session channel open: the helper exits and the
    // Session, its Worker and terminals keep running.
    let mut hub = Hub::start(&fixture);
    hub.until(WAIT, "facts", |hub| hub.facts.clone());
    let open = hub.open(link::Channel::Session {
        session: SessionName::new("default").unwrap(),
    });
    hub.until(WAIT, "the accept", |hub| {
        hub.lanes[&open].accepted.then_some(())
    });
    let closed = Instant::now();
    let (status, _) = hub.close(WAIT);
    assert_eq!(status, Some(0));
    eprintln!("pipe closed: helper exited after {:?}", closed.elapsed());
    let terminals = fixture.run(&["terminal", "list"]);
    assert_eq!(terminals.code, Some(0), "{terminals}");
    for terminal in [&alpha, &beta] {
        assert!(
            terminals.document["result"]["terminals"]
                .as_array()
                .unwrap()
                .iter()
                .any(|entry| entry["terminalId"] == terminal.as_str()),
            "{terminals}"
        );
    }
    let mut after = Attachment::start(&fixture, &fixture.path("runtime"), &alpha);
    after.expect_echo("LINK-AFTER-13");
    drop(after);

    let stopped = fixture.run(&["server", "stop", "--confirm", "--session", "fresh"]);
    assert_eq!(stopped.code, Some(0), "{stopped}");

    console_refuses(&fixture);
}

/// Win32-OpenSSH runs each connection's processes in one Job that ends every member when the
/// connection closes and lets a member create a child outside it on request. A Session the helper
/// starts there keeps its Server once that Job closes, and the next link's `ensure-session` joins
/// that Server instead of starting another.
#[test]
fn a_session_started_inside_a_connection_job_outlives_the_job() {
    let fixture = Fixture::new("rs1-job-", &[]);
    let kept = StopOnDrop {
        fixture: &fixture,
        session: "kept",
    };
    let mut hub = Hub::start_in_connection_job(&fixture);
    hub.until(WAIT, "facts", |hub| hub.facts.clone());
    let start = hub.open(link::Channel::EnsureSession {
        session: SessionName::new(kept.session).unwrap(),
    });
    let made = hub.until(START, "the Session start", |hub| hub.lanes[&start].outcome);
    assert_eq!(made, link::Outcome::Ready { started: true });
    let server = server_process(&fixture, kept.session);

    // The Job's last handle closes, as when `sshd` ends the connection's shell: the helper ends.
    hub.close_job(WAIT);
    thread::sleep(Duration::from_millis(500));
    assert_eq!(
        server_process(&fixture, kept.session),
        server,
        "the same Server answers after the Job closed"
    );

    let mut hub = Hub::start_in_connection_job(&fixture);
    hub.until(WAIT, "facts", |hub| hub.facts.clone());
    let join = hub.open(link::Channel::EnsureSession {
        session: SessionName::new(kept.session).unwrap(),
    });
    let joined = hub.until(START, "the second start", |hub| hub.lanes[&join].outcome);
    assert_eq!(joined, link::Outcome::Ready { started: false });
    assert_eq!(server_process(&fixture, kept.session), server);
    hub.close_job(WAIT);

    let stopped = fixture.run(&["server", "stop", "--confirm", "--session", kept.session]);
    assert_eq!(stopped.code, Some(0), "{stopped}");
}

/// A `node` channel of another release is reset before anything starts. One of this build's
/// release starts the node's Worker outside the connection's Job, as the helper records, and is
/// accepted once that Worker connected: its hello comes through the channel, and the answer a Server gives goes back, so the
/// Worker keeps serving past its own 2-second wait for that answer. A later channel for the same
/// node ends that Worker, so the earlier channel closes `ended`; both Workers connect with the ID
/// the opener chose. The node's record sits in its own folder, where none of the machine's
/// Sessions lists it.
#[test]
fn a_node_channel_starts_the_node_worker_and_a_later_one_replaces_it() {
    let fixture = Fixture::new("rn1-node-", &[]);
    let installation = "0123456789abcdef0123456789abcdef";
    let session = "fedcba9876543210fedcba9876543210";
    let node = |version: &str| {
        link::Channel::Node(Node {
            installation: InstallationId::new(installation).unwrap(),
            session: SessionId::new(session).unwrap(),
            worker: WorkerId::new(WORKER).unwrap(),
            version: ProductVersion::new(version).unwrap(),
            commit: option_env!("ORCHBEE_SOURCE_COMMIT")
                .and_then(|commit| SourceCommit::parse(commit).ok()),
            computer: None,
            label: None,
            reclaimed: false,
        })
    };
    let mut hub = Hub::start_in_connection_job(&fixture);
    hub.until(WAIT, "facts", |hub| hub.facts.clone());
    let other = hub.open(node("0.0.1-other"));
    let refused = hub.until(WAIT, "the release refusal", |hub| hub.lanes[&other].reset);
    assert_eq!(refused, ResetReason::VersionMismatch);

    let first = hub.open(node(env!("CARGO_PKG_VERSION")));
    let hello = hub.until(WAIT, "the first Worker's hello", |hub| {
        worker_hello(&hub.lanes[&first])
    });
    let mut answer = Vec::new();
    write_message(
        &mut answer,
        &LocalWorkerMessage::WorkerAccepted {
            generation: NonZeroU64::MIN,
        },
    )
    .unwrap();
    hub.send(first, &answer);
    thread::sleep(Duration::from_secs(3));
    assert_eq!(
        hub.lock().lanes[&first].outcome,
        None,
        "the answered Worker still serves its channel"
    );

    let second = hub.open(node(env!("CARGO_PKG_VERSION")));
    let replacement = hub.until(WAIT, "the second Worker's hello", |hub| {
        worker_hello(&hub.lanes[&second])
    });
    // Both Workers connect with the ID the opener chose, which its records of their terminals name.
    for hello in [&hello, &replacement] {
        assert_eq!(
            hello.worker_id().as_bytes(),
            u128::from_str_radix(WORKER, 16).unwrap().to_be_bytes()
        );
    }
    let ended = hub.until(WAIT, "the first channel's end", |hub| {
        hub.lanes[&first].outcome
    });
    assert_eq!(ended, link::Outcome::Ended);

    let root = DataRoot::resolve(fixture.state_environment()).unwrap();
    let record = root
        .internal()
        .join("nodes")
        .join(installation)
        .join(session)
        .join("session.json");
    assert!(record.is_file(), "the node's record is in its own folder");
    assert!(!root.sessions().join(session).exists());
    // The Job lets a member leave on request, as Win32-OpenSSH's does, so both Workers left it, and
    // the Host and terminals a Worker starts run where it runs: the Job's end, the connection's,
    // leaves them running. The release refusal started nothing.
    assert_eq!(node_job_outcomes(&root), ["outside", "outside"]);
    hub.close_job(WAIT);
}

/// The `outcome` of each `node-job` record in the far end's daily logs: where a helper created a
/// node's Worker, relative to the Job it ran in.
fn node_job_outcomes(root: &DataRoot) -> Vec<String> {
    let mut outcomes = Vec::new();
    for entry in fs::read_dir(root.logs()).unwrap() {
        let path = entry.unwrap().path();
        if path
            .extension()
            .is_some_and(|extension| extension == "jsonl")
        {
            outcomes.extend(
                fs::read_to_string(&path)
                    .unwrap()
                    .lines()
                    .filter_map(|line| serde_json::from_str::<Value>(line).ok())
                    .filter(|record| record["event"] == "node-job")
                    .map(|record| {
                        record["fields"]["outcome"]
                            .as_str()
                            .unwrap_or_default()
                            .to_owned()
                    }),
            );
        }
    }
    outcomes
}

/// The Worker hello an accepted `node` channel has received whole.
fn worker_hello(lane: &Lane) -> Option<WorkerHello> {
    if !lane.accepted {
        return None;
    }
    match read_message(&mut lane.received.as_slice()) {
        Ok(LocalWorkerMessage::WorkerHello(hello)) => Some(hello),
        _ => None,
    }
}

/// The helper serves `install` into its own environment's store, here the scratch local folder: a
/// tampered file and another key's signature each end the channel `verification-failed` with no
/// version published, a release signed with the test key becomes the active version, and the same
/// release again is `present` without its files.
#[test]
fn an_install_channel_publishes_only_a_release_signed_with_a_trusted_key() {
    let fixture = Fixture::new("ml4-install-", &[]);
    let release = Release::of(&fixture);
    let store = Path::new(&fixture.path("local"))
        .join("Programs")
        .join(orchbee_local_runtime::environment_stem());
    let mut hub = Hub::start(&fixture);
    let facts = hub.until(WAIT, "facts", |hub| hub.facts.clone());
    assert_eq!(facts.install, Some(link::InstallFact::Available));

    let tampered = release.records(&release.signature, Some("cohort.json"));
    assert_eq!(
        hub.install(&release, &tampered),
        link::Outcome::VerificationFailed
    );
    let stranger = signature(&SigningKey::from_bytes(&[7; 32]), &release.manifest);
    assert_eq!(
        hub.install(&release, &release.records(&stranger, None)),
        link::Outcome::VerificationFailed
    );
    assert!(
        !store.join("active.json").exists(),
        "nothing refused is activated"
    );

    let records = release.records(&release.signature, None);
    assert_eq!(hub.install(&release, &records), link::Outcome::Installed);
    let pointer: Value =
        serde_json::from_slice(&fs::read(store.join("active.json")).unwrap()).unwrap();
    assert_eq!(pointer["active"]["product"], env!("CARGO_PKG_VERSION"));
    let published = store.join("versions").join(env!("CARGO_PKG_VERSION"));
    assert_eq!(
        fs::read(published.join("release.json")).unwrap(),
        release.manifest
    );
    assert_eq!(hub.install(&release, &records), link::Outcome::Present);
    hub.bye();
    let (status, _) = hub.finish(WAIT);
    assert_eq!(status, Some(0));
}

/// A release as a development hub sends one: the staged Client under test, stand-ins for its
/// peers, which an install never runs, the shipped adapter capsule and `cohort.json`, each with its
/// bytes, in manifest order.
struct Release {
    manifest: Vec<u8>,
    signature: Vec<u8>,
    files: BTreeMap<String, Vec<u8>>,
}

impl Release {
    fn of(fixture: &Fixture) -> Self {
        let mut files = BTreeMap::new();
        let client = CohortArtifact::Client.file_name();
        let staged = Path::new(&fixture.path("cohort")).join(&client);
        files.insert(client.clone(), fs::read(staged).unwrap());
        let mut artifacts = serde_json::Map::new();
        artifacts.insert("orchbee".into(), json!(hex(&files[&client])));
        for (key, artifact) in [
            ("orchbee-server", CohortArtifact::Server),
            ("orchbee-worker", CohortArtifact::Worker),
            ("orchbee-terminal-host", CohortArtifact::TerminalHost),
        ] {
            let bytes = format!("{key} stand-in, never run").into_bytes();
            artifacts.insert(key.into(), json!(hex(&bytes)));
            files.insert(artifact.file_name(), bytes);
        }
        let capsule = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../crates/agent-integration-writer/agent-observation-adapters");
        collect(&capsule, "agent-observation-adapters", &mut files);
        let declared: Value =
            serde_json::from_slice(&files["agent-observation-adapters/capsule.json"]).unwrap();
        artifacts.insert(
            "agent-observation-adapters".into(),
            declared["payloadSha256"].clone(),
        );
        files.insert(
            "cohort.json".into(),
            serde_json::to_vec(&json!({"schemaVersion": 1, "artifacts": artifacts})).unwrap(),
        );
        let listed: Vec<Value> = files
            .iter()
            .map(|(path, bytes)| {
                json!({"path": path, "url": path, "sha256": hex(bytes), "size": bytes.len()})
            })
            .collect();
        let manifest = serde_json::to_vec(&json!({
            "schemaVersion": 2,
            "product": "orchbee",
            "channel": "preview",
            "platform": platform(),
            "version": env!("CARGO_PKG_VERSION"),
            "buildId": "link-install-test",
            "files": listed,
            "components": [],
        }))
        .unwrap();
        let signature = signature(&test_key(), &manifest);
        Self {
            manifest,
            signature,
            files,
        }
    }

    /// The channel's `open`.
    fn open(&self) -> link::Channel {
        let bytes = self.files.values().map(|bytes| bytes.len() as u64).sum();
        link::Channel::Install(link::InstallOpen {
            version: ProductVersion::new(env!("CARGO_PKG_VERSION")).unwrap(),
            platform: Token::new(platform()).unwrap(),
            files: Count::new(self.files.len() as u64).unwrap(),
            bytes: Count::new(bytes).unwrap(),
        })
    }

    /// Every record: the manifest, the signature document `signature`, then each listed file, the
    /// file `tampered` names with its first byte changed.
    fn records(&self, signature: &[u8], tampered: Option<&str>) -> Vec<u8> {
        let mut records = Vec::new();
        let documents = [
            ("release.json", self.manifest.as_slice()),
            ("release.json.sig", signature),
        ];
        let listed = self
            .files
            .iter()
            .map(|(path, bytes)| (path.as_str(), bytes.as_slice()));
        for (path, content) in documents.into_iter().chain(listed) {
            records.extend_from_slice(&u16::try_from(path.len()).unwrap().to_be_bytes());
            records.extend_from_slice(path.as_bytes());
            records.extend_from_slice(&(content.len() as u64).to_be_bytes());
            let start = records.len();
            records.extend_from_slice(content);
            if tampered == Some(path) {
                records[start] ^= 1;
            }
        }
        records
    }
}

/// Adds every file below `directory` to `files` under `prefix`, with `/` between parts.
fn collect(directory: &Path, prefix: &str, files: &mut BTreeMap<String, Vec<u8>>) {
    for entry in fs::read_dir(directory).unwrap() {
        let entry = entry.unwrap();
        let name = format!("{prefix}/{}", entry.file_name().to_str().unwrap());
        if entry.file_type().unwrap().is_dir() {
            collect(&entry.path(), &name, files);
        } else {
            files.insert(name, fs::read(entry.path()).unwrap());
        }
    }
}

/// This build's release platform name.
fn platform() -> String {
    format!("{}-{}", std::env::consts::OS, std::env::consts::ARCH)
}

fn hex(bytes: &[u8]) -> String {
    Sha256::digest(bytes)
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect()
}

/// The test signing key decoded from its PKCS #8 PEM, which wraps the Ed25519 seed in a fixed
/// 16-byte prefix.
fn test_key() -> SigningKey {
    let body: String = TEST_KEY
        .lines()
        .skip_while(|line| *line != "-----BEGIN PRIVATE KEY-----")
        .skip(1)
        .take_while(|line| *line != "-----END PRIVATE KEY-----")
        .collect();
    let der = STANDARD.decode(body).unwrap();
    let (_, seed) = der.split_at(16);
    SigningKey::from_bytes(&seed.try_into().unwrap())
}

/// A signature document with one signature by `key` over `manifest` under the release domain.
fn signature(key: &SigningKey, manifest: &[u8]) -> Vec<u8> {
    let signed = [b"orchbee-release-manifest-v2\n".as_slice(), manifest].concat();
    let key_id = hex(&key.verifying_key().to_bytes());
    serde_json::to_vec(&json!({"signatures": [{
        "keyId": &key_id[..16],
        "algorithm": "ed25519",
        "signature": STANDARD.encode(key.sign(&signed).to_bytes()),
    }]}))
    .unwrap()
}

/// The process ID of the running Server of the Session `session`.
fn server_process(fixture: &Fixture, session: &str) -> u64 {
    let status = fixture.run(&["status", "server", "--session", session]);
    assert_eq!(status.code, Some(0), "{status}");
    assert_eq!(
        status.document["result"]["server"]["state"], "running",
        "{status}"
    );
    status.document["result"]["server"]["processes"]
        .as_array()
        .and_then(|processes| processes.iter().find(|process| process["role"] == "server"))
        .and_then(|process| process["processId"].as_u64())
        .unwrap_or_else(|| panic!("{status}"))
}

/// Stops a Session a failed test left running: its Server runs outside every Job of the test.
struct StopOnDrop<'a> {
    fixture: &'a Fixture,
    session: &'static str,
}

impl Drop for StopOnDrop<'_> {
    fn drop(&mut self) {
        if thread::panicking() {
            let _stopped =
                self.fixture
                    .run(&["server", "stop", "--confirm", "--session", self.session]);
        }
    }
}

/// A console on standard input, on standard output, or on both refuses the start, writing nothing.
fn console_refuses(fixture: &Fixture) {
    let client = fixture.path(&format!("cohort/{}", CohortArtifact::Client.file_name()));
    let report = |case: &str| fixture.path(&format!("console-{case}.txt"));
    let output = fixture.path("console-output.bin");
    let launcher = PathBuf::from(fixture.path("console.cmd"));
    fs::write(
        &launcher,
        format!(
            // The redirection leads each `echo`: `echo 5>file` would redirect handle 5.
            "@echo off\r\n\"{client}\" --machine-link\r\n>\"{}\" echo %errorlevel%\r\n\
             echo x| \"{client}\" --machine-link\r\n>\"{}\" echo %errorlevel%\r\n\
             \"{client}\" --machine-link >\"{output}\"\r\n>\"{}\" echo %errorlevel%\r\n",
            report("both"),
            report("output"),
            report("input"),
        ),
    )
    .unwrap();
    let shell = session::system_program("cmd.exe");
    let work = fixture.path("work");
    let mut words = vec![
        "workspace",
        "create",
        "--label",
        "console",
        "--cwd",
        &work,
        "--no-focus",
        "--exec",
        &shell,
        "--arg",
        "/d",
        "--arg",
        "/c",
        "--arg",
        launcher.to_str().unwrap(),
    ];
    let environment = fixture.terminal_environment();
    words.extend(environment.iter().map(String::as_str));
    let created = fixture.run(&words);
    assert_eq!(created.code, Some(0), "{created}");
    let deadline = Instant::now() + WAIT;
    for case in ["both", "output", "input"] {
        let status = loop {
            if let Ok(text) = fs::read_to_string(report(case))
                && !text.trim().is_empty()
            {
                break text.trim().to_owned();
            }
            assert!(Instant::now() < deadline, "the {case} case never reported");
            thread::sleep(Duration::from_millis(100));
        };
        assert_eq!(status, "5", "a console on {case} refuses the start");
    }
    assert_eq!(
        fs::read(&output).unwrap(),
        b"",
        "nothing reaches standard output"
    );
}

/// The terminal bound to a creation result's Panel.
fn terminal_of(fixture: &Fixture, created: &Value) -> String {
    let listed = fixture.run(&["terminal", "list"]);
    listed.document["result"]["terminals"]
        .as_array()
        .and_then(|terminals| {
            terminals
                .iter()
                .find(|terminal| terminal["boundTo"]["panelId"] == created["panelId"])
        })
        .and_then(|terminal| terminal["terminalId"].as_str())
        .unwrap_or_else(|| panic!("{listed}"))
        .to_owned()
}

/// What the hub's end has seen of one channel.
#[derive(Default)]
struct Lane {
    accepted: bool,
    /// Bytes received and kept: never taken unless `take` is set.
    received: Vec<u8>,
    /// Received bytes are taken at once, as a reading consumer would.
    take: bool,
    /// A proxied Client connection the channel's bytes go to, taken once written.
    sink: Option<LocalStream>,
    outcome: Option<link::Outcome>,
    reset: Option<ResetReason>,
}

/// The hub's end of the link.
struct HubState {
    connection: Connection<link::Link>,
    facts: Option<link::Facts>,
    lanes: BTreeMap<u32, Lane>,
    farewell: Option<ByeReason>,
    /// The helper's standard output ended.
    output_closed: bool,
    /// The hub stops writing and closes the helper's standard input.
    input_closed: bool,
}

type Shared = Arc<(Mutex<HubState>, Condvar)>;

/// The helper process and the threads that speak the hub's end to it.
struct Hub {
    /// Gone once [`Hub::close_job`] closed the helper's Job.
    child: Option<Box<dyn ChildWrapper>>,
    shared: Shared,
    threads: Vec<thread::JoinHandle<()>>,
}

impl Hub {
    /// Starts the helper and completes the `OBHS` exchange.
    fn start(fixture: &Fixture) -> Self {
        Self::spawn(fixture, CommandWrap::from)
    }

    /// [`Hub::start`] inside a Job with the limits Win32-OpenSSH gives each connection's Job: it
    /// ends every member when its last handle closes, and a member may create a child outside it
    /// by asking for `CREATE_BREAKAWAY_FROM_JOB`. Only this Hub holds the Job's handle.
    fn start_in_connection_job(fixture: &Fixture) -> Self {
        Self::spawn(fixture, |command| {
            let mut wrapped = CommandWrap::from(command);
            wrapped
                .wrap(JobObject)
                .wrap(KillOnJobClose)
                .wrap(AllowBreakaway);
            wrapped
        })
    }

    fn spawn(fixture: &Fixture, wrap: impl FnOnce(Command) -> CommandWrap) -> Self {
        let mut command = fixture.command(&["--machine-link"]);
        command
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null());
        let mut child = wrap(command).spawn().unwrap();
        let mut stdin = child.stdin().take().unwrap();
        let mut stdout = child.stdout().take().unwrap();
        let offer = Offer::local(
            ConnectionKind::MachineLink,
            ProductVersion::new(env!("CARGO_PKG_VERSION")).unwrap(),
            Build::default(),
            orchbee_local_runtime::environment_name(),
        );
        stdin
            .write_all(&encode_initiator_frame(&InitiatorMessage::Offer(offer)).unwrap())
            .unwrap();
        stdin.flush().unwrap();
        let answer = read_acceptor_message(&mut stdout).unwrap();
        let AcceptorMessage::Answer(answer) = answer else {
            panic!("the helper answers the offer: {answer:?}");
        };
        let mut connection = Connection::<link::Link>::initiator();
        connection.set_gates(Gates::of(&answer.capabilities));
        let shared: Shared = Arc::new((
            Mutex::new(HubState {
                connection,
                facts: None,
                lanes: BTreeMap::new(),
                farewell: None,
                output_closed: false,
                input_closed: false,
            }),
            Condvar::new(),
        ));
        let reader = {
            let shared = shared.clone();
            thread::spawn(move || read_link(&shared, stdout))
        };
        let writer = {
            let shared = shared.clone();
            thread::spawn(move || write_link(&shared, stdin))
        };
        Self {
            child: Some(child),
            shared,
            threads: vec![reader, writer],
        }
    }

    /// Closes the helper's Job without asking anything of it, as `sshd` does when it ends a
    /// connection's shell, which holds the Job's last handle: every process in the Job ends. Waits
    /// for the helper's output to end, which only the helper holds.
    fn close_job(&mut self, within: Duration) {
        drop(self.child.take());
        self.until(within, "the helper's output to end", |hub| {
            hub.output_closed.then_some(())
        });
        self.lock().input_closed = true;
        self.shared.1.notify_all();
        for thread in self.threads.drain(..) {
            thread.join().unwrap();
        }
    }

    fn lock(&self) -> MutexGuard<'_, HubState> {
        self.shared.0.lock().unwrap()
    }

    /// Waits until `ready` returns a value. A wait that times out releases the state before it
    /// fails, so the threads and the helper still end and the fixture still stops its Sessions.
    fn until<T>(
        &self,
        within: Duration,
        what: &str,
        mut ready: impl FnMut(&HubState) -> Option<T>,
    ) -> T {
        let deadline = Instant::now() + within;
        let mut state = self.lock();
        loop {
            if let Some(value) = ready(&state) {
                return value;
            }
            if Instant::now() >= deadline {
                drop(state);
                panic!("timed out waiting for {what}");
            }
            state = self
                .shared
                .1
                .wait_timeout(state, deadline.saturating_duration_since(Instant::now()))
                .unwrap()
                .0;
        }
    }

    fn open(&self, channel: link::Channel) -> u32 {
        open_lane(&self.shared, channel, None)
    }

    /// Sends `bytes` on `channel` within the helper's credit.
    fn send(&self, channel: u32, bytes: &[u8]) {
        send_lane(&self.shared, channel, bytes);
    }

    fn end(&self, channel: u32) {
        self.lock().connection.end(channel).unwrap();
        self.shared.1.notify_all();
    }

    fn received(&self, channel: u32) -> Vec<u8> {
        self.lock().lanes[&channel].received.clone()
    }

    fn bye(&self) {
        self.lock().connection.bye(ByeReason::Done).unwrap();
        self.shared.1.notify_all();
    }

    /// Opens an `install` channel for `release`, sends `records` and `end` unless the helper closed
    /// the channel first, and returns its outcome.
    fn install(&self, release: &Release, records: &[u8]) -> link::Outcome {
        let channel = self.open(release.open());
        if send_lane(&self.shared, channel, records) {
            self.end(channel);
        }
        self.until(INSTALL, "the install's close", |hub| {
            let lane = &hub.lanes[&channel];
            assert_eq!(lane.reset, None, "the helper serves the channel");
            lane.outcome
        })
    }

    /// Waits for the helper to end the link and exit; then closes its input.
    fn finish(&mut self, within: Duration) -> (Option<i32>, Option<ByeReason>) {
        self.until(within, "the helper's output to end", |hub| {
            hub.output_closed.then_some(())
        });
        let status = self.exit(within);
        let farewell = self.lock().farewell;
        (status, farewell)
    }

    /// Closes the helper's input, then waits for it to exit.
    fn close(&mut self, within: Duration) -> (Option<i32>, Option<ByeReason>) {
        self.lock().input_closed = true;
        self.shared.1.notify_all();
        let status = self.exit(within);
        let farewell = self.lock().farewell;
        (status, farewell)
    }

    fn exit(&mut self, within: Duration) -> Option<i32> {
        let deadline = Instant::now() + within;
        let child = self.child.as_mut().expect("the helper's Job is open");
        let status = loop {
            if let Some(status) = child.try_wait().unwrap() {
                break status;
            }
            assert!(Instant::now() < deadline, "the helper did not exit");
            thread::sleep(Duration::from_millis(20));
        };
        self.lock().input_closed = true;
        self.shared.1.notify_all();
        for thread in self.threads.drain(..) {
            thread.join().unwrap();
        }
        status.code()
    }
}

impl Drop for Hub {
    fn drop(&mut self) {
        if !self.threads.is_empty() {
            let _closed = self.close(WAIT);
        }
    }
}

fn open_lane(shared: &Shared, channel: link::Channel, sink: Option<LocalStream>) -> u32 {
    let mut state = shared.0.lock().unwrap();
    let id = state.connection.open(channel).unwrap();
    state.lanes.insert(
        id,
        Lane {
            take: sink.is_some(),
            sink,
            ..Lane::default()
        },
    );
    shared.1.notify_all();
    id
}

fn send_lane(shared: &Shared, channel: u32, mut bytes: &[u8]) -> bool {
    let mut state = shared.0.lock().unwrap();
    while !bytes.is_empty() {
        let lane = state.lanes.get(&channel);
        if lane.is_none_or(|lane| lane.outcome.is_some() || lane.reset.is_some()) {
            return false;
        }
        match state.connection.write(channel, bytes) {
            Ok(0) => state = shared.1.wait(state).unwrap(),
            Ok(written) => {
                bytes = &bytes[written..];
                shared.1.notify_all();
            }
            Err(_) => return false,
        }
    }
    true
}

/// Reads the helper's standard output: every byte must belong to an `OBMX` frame.
fn read_link(shared: &Shared, mut stdout: ChildStdout) {
    let mut decoder = FrameDecoder::new();
    let mut buffer = vec![0; 65536];
    while let Ok(read) = stdout.read(&mut buffer)
        && read > 0
    {
        let mut offset = 0;
        while offset < read {
            let (consumed, frame) = decoder
                .decode(&buffer[offset..read])
                .expect("the helper writes only OBMX frames");
            offset += consumed;
            if let Some(frame) = frame {
                take_frame(shared, &frame);
            }
        }
    }
    shared.0.lock().unwrap().output_closed = true;
    shared.1.notify_all();
}

fn take_frame(shared: &Shared, frame: &orchbee_machine_protocol::Frame) {
    let mut state = shared.0.lock().unwrap();
    let receipt = state
        .connection
        .receive(frame)
        .expect("the helper keeps the contract");
    let mut forward = None;
    match receipt.delivery {
        Some(Delivery::Message(Message::Event {
            event: link::Event::Facts(facts),
            ..
        })) => state.facts = Some(facts),
        Some(Delivery::Message(Message::Bye { reason, .. })) => state.farewell = Some(reason),
        Some(Delivery::Accept { channel, .. }) => {
            if let Some(lane) = state.lanes.get_mut(&channel) {
                lane.accepted = true;
            }
        }
        Some(Delivery::Data { channel, bytes }) => {
            let length = bytes.len();
            let lane = state.lanes.get_mut(&channel).unwrap();
            if let Some(sink) = &lane.sink {
                forward = Some((channel, sink.try_clone().unwrap(), bytes));
            } else {
                lane.received.extend_from_slice(&bytes);
                if lane.take {
                    state.connection.take(channel, length).unwrap();
                }
            }
        }
        Some(Delivery::Close {
            channel, outcome, ..
        }) => {
            let lane = state.lanes.get_mut(&channel).unwrap();
            lane.outcome = Some(outcome);
            if let Some(sink) = lane.sink.take() {
                let _closed = sink.shutdown(Shutdown::Both);
            }
        }
        Some(Delivery::Reset {
            channel, reason, ..
        }) => {
            let lane = state.lanes.get_mut(&channel).unwrap();
            lane.reset = Some(reason);
            if let Some(sink) = lane.sink.take() {
                let _closed = sink.shutdown(Shutdown::Both);
            }
        }
        _ => {}
    }
    shared.1.notify_all();
    drop(state);
    if let Some((channel, sink, bytes)) = forward
        && (&sink).write_all(&bytes).is_ok()
    {
        let _taken = shared
            .0
            .lock()
            .unwrap()
            .connection
            .take(channel, bytes.len());
        shared.1.notify_all();
    }
}

/// Writes the hub's frames to the helper's standard input until the hub closes it.
fn write_link(shared: &Shared, mut stdin: ChildStdin) {
    loop {
        let frame = {
            let mut state = shared.0.lock().unwrap();
            loop {
                if state.input_closed {
                    return;
                }
                if let Some(frame) = state.connection.poll_transmit() {
                    break frame;
                }
                state = shared.1.wait(state).unwrap();
            }
        };
        if stdin
            .write_all(&frame.encode())
            .and_then(|()| stdin.flush())
            .is_err()
        {
            return;
        }
    }
}

/// A runtime base whose default Session endpoint relays each Client connection into its own
/// `session` channel of the link.
struct Proxy {
    base: String,
    stop: Arc<AtomicBool>,
    opened: Arc<Mutex<Vec<u32>>>,
    task: Option<thread::JoinHandle<()>>,
}

impl Proxy {
    fn start(fixture: &Fixture, hub: &Hub) -> Self {
        let base = fixture.path("proxy");
        fs::create_dir_all(&base).unwrap();
        let session = ModeCheckedLocalSessionRendezvous::prepare_mode_checked(
            Path::new(&base),
            SessionScope::parse("default").unwrap(),
        )
        .unwrap();
        let listener = LocalListener::bind(session.client_socket_path()).unwrap();
        listener.set_nonblocking(true).unwrap();
        let stop = Arc::new(AtomicBool::new(false));
        let opened = Arc::new(Mutex::new(Vec::new()));
        let task = {
            let (stop, opened, shared) = (stop.clone(), opened.clone(), hub.shared.clone());
            thread::spawn(move || {
                let _session = session;
                let mut pumps = Vec::new();
                while !stop.load(Ordering::Acquire) {
                    match listener.accept() {
                        Ok((stream, ())) => {
                            let channel = open_lane(
                                &shared,
                                link::Channel::Session {
                                    session: SessionName::new("default").unwrap(),
                                },
                                Some(stream.try_clone().unwrap()),
                            );
                            opened.lock().unwrap().push(channel);
                            let shared = shared.clone();
                            pumps.push(thread::spawn(move || pump(&shared, channel, &stream)));
                        }
                        Err(error) if error.kind() == io::ErrorKind::WouldBlock => {
                            thread::sleep(Duration::from_millis(5));
                        }
                        Err(error) => panic!("proxy accept: {error}"),
                    }
                }
                drop(pumps);
            })
        };
        Self {
            base,
            stop,
            opened,
            task: Some(task),
        }
    }

    fn channels(&self) -> Vec<u32> {
        self.opened.lock().unwrap().clone()
    }
}

impl Drop for Proxy {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::Release);
        if let Some(task) = self.task.take() {
            let _joined = task.join();
        }
    }
}

/// Sends a proxied Client's bytes into its channel, then `end` once the Client closes.
fn pump(shared: &Shared, channel: u32, stream: &LocalStream) {
    let mut buffer = vec![0; 32 * 1024];
    while let Ok(read) = (&*stream).read(&mut buffer)
        && read > 0
    {
        if !send_lane(shared, channel, &buffer[..read]) {
            return;
        }
    }
    let _ended = shared.0.lock().unwrap().connection.end(channel);
    shared.1.notify_all();
}

/// A fake Session endpoint in the real runtime base that writes as fast as it can. It runs as
/// [`flooding_endpoint`] in a terminal of the default Session, so it binds with the rights of the
/// Sessions the helper starts: a listener this test bound would carry an elevated run's High label,
/// which the standard helper cannot open.
struct Flood {
    /// The count of bytes the endpoint wrote, as it last reported.
    report: PathBuf,
}

impl Flood {
    /// Starts the endpoint and waits until it listens.
    fn start(fixture: &Fixture) -> Self {
        // A copy under the fixture root, which this user runs with any token, as the staged cohort.
        let program = fixture.path("flood.exe");
        fs::copy(std::env::current_exe().unwrap(), &program).unwrap();
        let report = PathBuf::from(fixture.path("flood-written.txt"));
        let work = fixture.path("work");
        let base = format!("{FLOOD_BASE}={}", fixture.path("runtime"));
        let written = format!("{FLOOD_REPORT}={}", report.display());
        let mut words = vec![
            "workspace",
            "create",
            "--label",
            "flood",
            "--cwd",
            &work,
            "--no-focus",
            "--exec",
            &program,
            "--arg",
            "flooding_endpoint",
            "--arg",
            "--exact",
            "--arg",
            "--ignored",
            "--env",
            &base,
            "--env",
            &written,
        ];
        let environment = fixture.terminal_environment();
        words.extend(environment.iter().map(String::as_str));
        let created = fixture.run(&words);
        assert_eq!(created.code, Some(0), "{created}");
        let flood = Self { report };
        let deadline = Instant::now() + WAIT;
        while flood.read().is_none() {
            assert!(Instant::now() < deadline, "the flood never listened");
            thread::sleep(Duration::from_millis(50));
        }
        flood
    }

    fn read(&self) -> Option<usize> {
        fs::read_to_string(&self.report).ok()?.trim().parse().ok()
    }

    /// The bytes the endpoint wrote. Read while it is held back, so no report is being written.
    fn written(&self) -> usize {
        self.read().expect("the flood reports what it wrote")
    }
}

/// Names the runtime base when this test program runs as the flooding endpoint.
const FLOOD_BASE: &str = "ML3_FLOOD_BASE";
/// Names the file the flooding endpoint reports its written bytes to.
const FLOOD_REPORT: &str = "ML3_FLOOD_REPORT";

/// The flooding endpoint of [`Flood`], when a terminal runs this test program with its variables:
/// it reports 0 once it listens and its total after each write. Without them it does nothing.
#[test]
#[ignore = "the endpoint the link test starts in a terminal of its Session"]
fn flooding_endpoint() {
    let (Some(base), Some(report)) = (std::env::var_os(FLOOD_BASE), std::env::var_os(FLOOD_REPORT))
    else {
        return;
    };
    let session = ModeCheckedLocalSessionRendezvous::prepare_mode_checked(
        Path::new(&base),
        SessionScope::parse("flood").unwrap(),
    )
    .unwrap();
    let listener = LocalListener::bind(session.client_socket_path()).unwrap();
    listener.set_nonblocking(true).unwrap();
    fs::write(&report, "0").unwrap();
    let deadline = Instant::now() + WAIT;
    let (stream, ()) = loop {
        match listener.accept() {
            Ok(stream) => break stream,
            Err(error) if error.kind() == io::ErrorKind::WouldBlock => {
                assert!(Instant::now() < deadline, "the helper never connected");
                thread::sleep(Duration::from_millis(5));
            }
            Err(error) => panic!("flood accept: {error}"),
        }
    };
    let piece = vec![0x5a; 16 * 1024];
    let mut written = 0;
    while written < FLOOD_BYTES {
        match (&stream).write(&piece) {
            Ok(count) => {
                written += count;
                fs::write(&report, written.to_string()).unwrap();
            }
            Err(_) => break,
        }
    }
}

/// A real `terminal session control` attachment to one terminal of the default Session, reached
/// through the Session endpoint under `base`.
struct Attachment {
    child: Child,
    output: mpsc::Receiver<Vec<u8>>,
    seen: Vec<u8>,
    task: Option<thread::JoinHandle<()>>,
}

impl Attachment {
    fn start(fixture: &Fixture, base: &str, terminal: &str) -> Self {
        let mut child = fixture
            .command(&[
                "terminal",
                "session",
                "control",
                terminal,
                "--takeover",
                "--cols",
                "100",
                "--rows",
                "30",
                "--timeout",
                "120000",
            ])
            .env("ORCHBEE_RUNTIME_BASE", base)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .unwrap();
        let stdout = child.stdout.take().unwrap();
        let (sender, output) = mpsc::channel();
        let task = thread::spawn(move || {
            let mut lines = BufReader::new(stdout);
            let mut line = Vec::new();
            while lines
                .read_until(b'\n', &mut line)
                .is_ok_and(|read| read > 0)
            {
                if let Ok(record) = serde_json::from_slice::<Value>(&line) {
                    let bytes = match record["kind"].as_str() {
                        Some("opened") => b"\0opened\0".to_vec(),
                        _ => record["result"]["bytes"]
                            .as_str()
                            .and_then(|text| STANDARD.decode(text).ok())
                            .unwrap_or_default(),
                    };
                    if sender.send(bytes).is_err() {
                        break;
                    }
                }
                line.clear();
            }
        });
        let mut attachment = Self {
            child,
            output,
            seen: Vec::new(),
            task: Some(task),
        };
        attachment.wait_for(b"\0opened\0", session::OPENING);
        attachment
    }

    /// Types `echo <marker>` and waits for the marker in the terminal's output.
    fn expect_echo(&mut self, marker: &str) {
        let input = json!({"type": "terminal.input",
            "bytes": STANDARD.encode(format!("echo {marker}\r"))});
        let stdin = self.child.stdin.as_mut().unwrap();
        writeln!(stdin, "{input}").unwrap();
        stdin.flush().unwrap();
        self.wait_for(marker.as_bytes(), WAIT);
    }

    fn wait_for(&mut self, needle: &[u8], within: Duration) {
        let deadline = Instant::now() + within;
        while !self
            .seen
            .windows(needle.len())
            .any(|window| window == needle)
        {
            let remaining = deadline.saturating_duration_since(Instant::now());
            match self.output.recv_timeout(remaining) {
                Ok(bytes) => self.seen.extend_from_slice(&bytes),
                Err(_) => panic!(
                    "never saw {:?} in {:?}",
                    String::from_utf8_lossy(needle),
                    String::from_utf8_lossy(&self.seen)
                ),
            }
        }
        self.seen.clear();
    }
}

impl Drop for Attachment {
    fn drop(&mut self) {
        // Closing the attachment's input detaches it without stopping the terminal.
        drop(self.child.stdin.take());
        let deadline = Instant::now() + WAIT;
        while matches!(self.child.try_wait(), Ok(None)) && Instant::now() < deadline {
            thread::sleep(Duration::from_millis(50));
        }
        if matches!(self.child.try_wait(), Ok(None)) {
            let _killed = self.child.kill();
            let _waited = self.child.wait();
        }
        if let Some(task) = self.task.take() {
            let _joined = task.join();
        }
    }
}

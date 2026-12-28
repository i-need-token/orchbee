//! The machine hub `--machine-hub` as real processes under scratch data roots, reached through the
//! client owner's diagnostic entries `--machine-hub-state` and `--machine-hub-hold` and through the
//! codec on its endpoint: eight attachments at once reach one hub; `presence` holds it, its leave
//! starts the expiry that a 20-second override ends with `closing` and `bye`, and the next
//! attachment starts a new hub; a hub killed by its process id after a start-time check is replaced
//! by its holder's re-attachment, which restores `presence`; a holder whose hub is asked to stop
//! starts no hub; an endpoint that stays closing fails an attachment as `closing`; a full hub is
//! retried and then reported; a catalog of two machines and its reload; each Session's clients
//! reach only that Session's machines through the one hub; a real Session holds the hub through its
//! stop and a new start; and uninstall's background step ends a hub a Session holds. Through the
//! `ssh` stand-in, the Client under test run as the far end against a real scratch Session,
//! `machine connect` brings a Machine online over one carrier child, which reconnects after it is
//! killed and ends with `machine disconnect` and with the hub; a child receives no `ORCHBEE_*` or
//! terminal variable but the askpass settings; and a far end that closes at once is the Machine's
//! state. A Session stream through the hub carries bytes both ways, and its client leaving keeps
//! the hub and the Machine; a `tcp` channel reaches a listener on the Machine by its name there,
//! each side ending on its own, and a port nobody listens on is refused by its reason; a port of
//! the Machine reaches a listener on this computer, each connection on its own, until its owner or
//! the Machine's link ends it; a `node`
//! channel through the hub reaches the node's Worker, which ends once its client leaves; a
//! Workspace created with the prefix runs in this
//! computer's Session on the machine's node, whose Host outlives its Worker's end, after which the
//! node's next Worker reattaches the terminal with its screen; a Server that ends without the
//! Session's stop leaves that terminal running, and the next Server binds it again from the binding
//! record and reaches the node with it; a disconnected machine refuses a terminal created there
//! with how to connect it, and its node returns once the machine connects; the Session's stop ends
//! the node's terminals with its own, and its next start keeps the Workspace; and a far computer of
//! its own without Orchbee receives this build through `machine connect --install`. Through a fake
//! `ssh` that asks its questions through the askpass helper, `questions` covers the login episode
//! and the answer path, and commands that wait for a person at the interfaces that ask. Every hub
//! runs a stand-in, so no test starts `ssh` or names a reachable machine.
#![cfg(windows)]

#[path = "cli_windows_machine_hub/questions.rs"]
mod questions;
#[allow(dead_code)]
#[path = "support/windows_tui_session.rs"]
mod session;

use orchbee_connection_handshake::{
    AcceptorMessage, AcceptorProfile, Build, CapabilityName, ConnectionKind, ControlRequest,
    Extensions, InitiatorMessage, Offer, ProductVersion, RejectionReason, RequestKind,
    SourceCommit, TCP, encode_acceptor_frame, encode_initiator_frame, read_acceptor_message,
    read_initiator_message,
};
use orchbee_local_ipc::{LocalListener, LocalStream};
use orchbee_local_runtime::{CohortArtifact, DataRoot, PrivateCache, machine_hub_endpoint};
use orchbee_local_worker_protocol::{LocalWorkerMessage, read_message, write_message};
use orchbee_machine_hub_client::{
    Attachment as HubAttachment, HubClient, MachinePort, MachinePortState, OpenCancel, Opening,
    Target as HubTarget,
};
use orchbee_machine_protocol::{
    ByeReason, Connection, Delivery, FrameDecoder, Gates, Id, InstallationId, MachineId, Message,
    Node, Relay, ResetReason, SessionId, SessionName, Target, TcpDestination, TcpHost, WorkerId,
    hub::{
        self, Attach, AttachOutcome, Channel, ClaimOutcome, Connect, ConnectFailure,
        ConnectOutcome, Draft, Event, HubState, MachineState, MachineStateName, Origin,
        ReloadOutcome, Reply, Request,
    },
    link,
};
use serde_json::{Value, json};
use std::{
    ffi::OsString,
    fs,
    io::{self, BufRead, BufReader, Read, Write},
    net::{Ipv4Addr, Shutdown, TcpListener, TcpStream},
    num::NonZeroU16,
    path::{Path, PathBuf},
    process::{ChildStdout, Command, Output, Stdio},
    sync::{
        Arc,
        atomic::{AtomicBool, AtomicUsize, Ordering},
        mpsc,
    },
    thread,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use winsafe::{HPROCESS, HPROCESSLIST, co, guard::CloseHandleGuard};

/// Bounds each wait for the hub.
const WAIT: Duration = Duration::from_secs(20);
/// Typed at `cmd.exe`'s prompt, prints `reopened-` and the name of the shell's folder, `work` in the
/// Workspace's folder. PowerShell, the System shell another machine would start instead, refuses it.
const FOLDER_ECHO: &str = "for %I in (.) do @echo reopened-%~nxI";
/// Bounds a Session start through `ensure-session`, past the helper's own 30 seconds.
const START: Duration = Duration::from_secs(40);
/// The expiry override of the expiry exercise.
const SHORT_EXPIRY: &str = "20000";
/// The shortest expiry override, which a hub without `presence` would outlive by little.
const SHORTEST_EXPIRY: &str = "1000";
/// The longest expiry override, which no exercise outlasts, for those whose hub must not close on
/// its own while it waits between attachments.
const LONGEST_EXPIRY: &str = "600000";
const FIRST: &str = "11111111111111111111111111111111";
/// The Worker ID a `node` open names, as a Session's Server chooses it.
const WORKER: &str = "9b2c4e6f8a1d3b5c7e9f0a2b4c6d8e1f";
const SECOND: &str = "22222222222222222222222222222222";
const ABSENT: &str = "33333333333333333333333333333333";
/// The one machine Session `work` saves.
const WORK: &str = "44444444444444444444444444444444";
/// The development and test program that replaces `ssh`.
const STAND_IN: &str = "ORCHBEE_MACHINE_HUB_SSH_STAND_IN";
/// What a carrier child must never receive beside `ORCHBEE_*`.
const TERMINAL: [&str; 6] = [
    "TERM",
    "COLORTERM",
    "TERM_PROGRAM",
    "TERM_PROGRAM_VERSION",
    "WT_SESSION",
    "WT_PROFILE_ID",
];

#[test]
fn eight_attachments_at_once_reach_one_hub() {
    let scratch = Scratch::new("mh4-eight-", LONGEST_EXPIRY);
    let started = Instant::now();
    let printers: Vec<_> = (0..8)
        .map(|_| {
            scratch
                .printer()
                .stdout(Stdio::piped())
                .stderr(Stdio::piped())
                .spawn()
                .unwrap()
        })
        .collect();
    // Every printer ends before any is judged, so a failure leaves none running; the scratch root
    // ends any hub they started.
    let outputs: Vec<Output> = printers
        .into_iter()
        .map(|printer| printer.wait_with_output().unwrap())
        .collect();
    let elapsed = started.elapsed();
    let states: Vec<State> = outputs.iter().map(State::parse).collect();
    let pid = states[0].pid;
    assert!(states.iter().all(|state| state.pid == pid), "{states:?}");
    assert_eq!(scratch.query_pid(), pid);
    let hub = Hub::observe(pid);
    assert!(
        hub.image().ends_with(&CohortArtifact::Client.file_name()),
        "the hub runs as the staged client"
    );
    eprintln!("eight attachments reached hub {pid} in {elapsed:?}");
    scratch.exit_hub();
    hub.wait_exit(WAIT);
}

#[test]
fn presence_holds_and_its_leave_expires_into_closing_and_a_new_hub() {
    let scratch = Scratch::new("mh4-expiry-", SHORT_EXPIRY);
    let first = scratch.print();
    // The printer holds nothing and no Session lives, so the new hub is already expiring.
    assert!(first.hub.starts_with("expiring"), "{first:?}");
    let hub = Hub::observe(first.pid);
    let mut watcher = Client::connect(&scratch.endpoint());
    let attached = watcher.attach(false, true);
    assert!(
        matches!(attached, HubState::Expiring { .. }),
        "{attached:?}"
    );

    let attaching = Instant::now();
    let mut holder = Client::connect(&scratch.endpoint());
    assert_eq!(holder.attach(true, false), HubState::Held);
    watcher.until(WAIT, "held", |client| {
        client.hub_event(|state| *state == HubState::Held)
    });
    let held = attaching.elapsed();
    thread::sleep(Duration::from_secs(1));
    drop(holder);
    let left = Instant::now();
    let expires_at = watcher.until(WAIT, "expiring", |client| {
        client.hub_event(|state| matches!(state, HubState::Expiring { .. }))
    });
    let learned = left.elapsed();
    let HubState::Expiring { expires_at } = expires_at else {
        unreachable!()
    };
    let remaining = expires_at.get().saturating_sub(wall_now());
    assert!(
        (18_000..=20_100).contains(&remaining),
        "expiresAt is the leave plus 20 s: {remaining} ms"
    );
    watcher.until(WAIT + WAIT, "closing", |client| {
        client.hub_event(|state| *state == HubState::Closing)
    });
    let closing = left.elapsed();
    watcher.until(WAIT, "bye", |client| {
        client.bye().filter(|reason| *reason == ByeReason::Stopping)
    });
    watcher.until(WAIT, "the end", |client| client.ended.then_some(()));
    assert_eq!(hub.wait_exit(WAIT), 0);
    let exited = left.elapsed();
    eprintln!(
        "held {held:?} after the attach; expiring {learned:?} after the leave with {remaining} ms \
         left; closing at {closing:?}; exited at {exited:?}"
    );

    let restarted = Instant::now();
    let second = scratch.print();
    assert_ne!(second.pid, first.pid);
    eprintln!(
        "a new hub {} answered in {:?}",
        second.pid,
        restarted.elapsed()
    );
    let next = Hub::observe(second.pid);
    scratch.exit_hub();
    next.wait_exit(WAIT);
}

#[test]
fn a_killed_hub_is_replaced_by_its_holder_whose_presence_returns() {
    let scratch = Scratch::new("mh4-reattach-", SHORTEST_EXPIRY);
    let mut hold = scratch
        .client("--machine-hub-hold")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    let lines = lines(hold.stdout.take().unwrap());
    let first = attachment(&lines, "attached");
    assert_eq!(first.state, "held", "{first:?}");
    let hub = Hub::observe(first.pid);
    let killed = Instant::now();
    // Stop only the process this test's holder started, and only while it is that process.
    hub.terminate_checked();
    assert_eq!(hub.wait_exit(WAIT), 1);
    let second = attachment(&lines, "reattached");
    let restored = killed.elapsed();
    assert_ne!(second.pid, first.pid);
    assert_eq!(second.state, "held", "{second:?}");
    let next = Hub::observe(second.pid);
    // Past the one-second expiry the new hub is still held: `presence` came back with the holder.
    thread::sleep(Duration::from_secs(2));
    let state = scratch.print();
    assert_eq!((state.hub.as_str(), state.pid), ("held", second.pid));
    eprintln!(
        "killed {}; the holder attached to hub {} with presence in {restored:?}",
        first.pid, second.pid
    );
    drop(hold.stdin.take());
    let held = hold.wait_with_output().unwrap();
    assert_eq!(
        held.status.code(),
        Some(0),
        "{}",
        String::from_utf8_lossy(&held.stderr)
    );
    // The holder's leave starts the expiry, which ends the hub on its own.
    assert_eq!(next.wait_exit(WAIT), 0);
}

#[test]
fn a_holder_whose_hub_is_asked_to_stop_starts_no_hub() {
    let scratch = Scratch::new("mh4-stopped-", LONGEST_EXPIRY);
    let mut hold = scratch
        .client("--machine-hub-hold")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    let lines = lines(hold.stdout.take().unwrap());
    let first = attachment(&lines, "attached");
    let hub = Hub::observe(first.pid);
    // As uninstall's `end` begins: the hub closes and sends `bye` `stopping` to its holder.
    assert!(matches!(
        request(&scratch.endpoint(), RequestKind::Drain).unwrap(),
        AcceptorMessage::DrainResult(_)
    ));
    assert_eq!(hub.wait_exit(WAIT), 0);
    let deadline = Instant::now() + WAIT + WAIT;
    let status = loop {
        if let Some(status) = hold.try_wait().unwrap() {
            break status;
        }
        assert!(Instant::now() < deadline, "the holder did not end");
        thread::sleep(Duration::from_millis(100));
    };
    let mut printed = Vec::new();
    while let Ok(line) = lines.recv_timeout(WAIT) {
        printed.push(line);
    }
    assert!(!status.success(), "{printed:?}");
    assert!(printed.iter().any(|line| line == "ended"), "{printed:?}");
    assert!(
        !printed.iter().any(|line| line.starts_with("reattached")),
        "{printed:?}"
    );
    assert!(
        !orchbee_local_ipc::endpoint_exists(&scratch.endpoint()).unwrap(),
        "a hub serves the root again"
    );
}

#[test]
fn an_endpoint_that_stays_closing_fails_the_attachment_as_closing() {
    let scratch = Scratch::new("mh4-closing-", LONGEST_EXPIRY);
    let listener = LocalListener::bind(scratch.endpoint()).unwrap();
    listener.set_nonblocking(true).unwrap();
    let stop = Arc::new(AtomicBool::new(false));
    let answers = Arc::new(AtomicUsize::new(0));
    // A stand-in for a hub in `closing`: it answers every offer `stopping`, as a closing hub does.
    let server = {
        let (stop, answers) = (stop.clone(), answers.clone());
        thread::spawn(move || {
            let profile = AcceptorProfile::local(
                ConnectionKind::MachineHub,
                ProductVersion::new(env!("CARGO_PKG_VERSION")).unwrap(),
                Build::default(),
                orchbee_local_runtime::environment_name(),
            );
            let refusal = encode_acceptor_frame(&AcceptorMessage::Rejection(
                profile.reject(RejectionReason::Stopping),
            ))
            .unwrap();
            while !stop.load(Ordering::Acquire) {
                let Ok((stream, ())) = listener.accept() else {
                    thread::sleep(Duration::from_millis(10));
                    continue;
                };
                stream.set_nonblocking(false).unwrap();
                stream.set_read_timeout(Some(WAIT)).unwrap();
                if matches!(
                    read_initiator_message(&mut &stream),
                    Ok(InitiatorMessage::Offer(_))
                ) && (&stream).write_all(&refusal).is_ok()
                {
                    answers.fetch_add(1, Ordering::Relaxed);
                }
            }
        })
    };
    let started = Instant::now();
    let output = scratch.printer().output().unwrap();
    let elapsed = started.elapsed();
    stop.store(true, Ordering::Release);
    server.join().unwrap();
    // The state printer's status for `closing`, which `timeout` does not share.
    assert_eq!(
        output.status.code(),
        Some(4),
        "{}",
        String::from_utf8_lossy(&output.stderr)
    );
    eprintln!(
        "closing after {elapsed:?} and {} stopping answers",
        answers.load(Ordering::Relaxed)
    );
}

#[test]
fn a_full_hub_is_retried_and_then_reported() {
    let scratch = Scratch::new("mh4-capacity-", LONGEST_EXPIRY);
    let first = scratch.print();
    let hub = Hub::observe(first.pid);
    let endpoint = scratch.endpoint();
    let mut held = Vec::new();
    while let Some(client) = Client::admitted(&endpoint) {
        held.push(client);
        assert!(held.len() < 4_096, "the hub never answered capacity");
    }
    // With every slot held past the retry, the printer gives up with the status of `unavailable`,
    // which `timeout` does not share.
    let started = Instant::now();
    let refused = scratch.printer().output().unwrap();
    let gave_up = started.elapsed();
    assert_eq!(
        refused.status.code(),
        Some(4),
        "{}",
        String::from_utf8_lossy(&refused.stderr)
    );
    // A slot freed while the next printer retries lets it attach to the same hub.
    let printer = scratch
        .printer()
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    let retrying = Instant::now();
    thread::sleep(Duration::from_millis(300));
    drop(held.pop());
    let state = State::parse(&printer.wait_with_output().unwrap());
    let attached = retrying.elapsed();
    assert_eq!(state.pid, first.pid);
    eprintln!("gave up after {gave_up:?}; attached {attached:?} into the retry");
    drop(held);
    scratch.exit_hub();
    hub.wait_exit(WAIT);
}

#[test]
fn the_catalog_of_two_machines_serves_events_requests_and_a_reload() {
    let scratch = Scratch::new("mh4-catalog-", LONGEST_EXPIRY);
    scratch.write_catalog(1, true);
    let state = scratch.print();
    assert_eq!(state.revision, 1);
    assert_eq!(
        state.machines,
        [
            (FIRST.to_owned(), "offline".to_owned()),
            (SECOND.to_owned(), "disabled".to_owned()),
        ]
    );
    let hub = Hub::observe(state.pid);
    let mut client = Client::connect(&scratch.endpoint());
    client.attach(false, true);
    let catalog = client.until(WAIT, "catalog", |client| {
        client.take(|delivery| match delivery {
            Delivery::Message(Message::Event {
                event: Event::Catalog(catalog),
                ..
            }) => Some(catalog.clone()),
            _ => None,
        })
    });
    assert_eq!(catalog.revision().get(), 1);
    assert_eq!(catalog.machines(), [machine(FIRST), machine(SECOND)]);
    assert_eq!(
        client.machine_state(WAIT, FIRST).name(),
        MachineStateName::Offline
    );
    assert_eq!(client.machine_state(WAIT, SECOND), MachineState::Disabled);

    // `draft` names the remote Session of a draft, which a saved id must match.
    let connect = |id: &str, draft: Option<&str>| {
        Request::Connect(Connect {
            machine: machine(id),
            origin: Origin::Command { answers: false },
            draft: draft.map(|session| Draft {
                target: Target::new("user@host.invalid".to_owned()).unwrap(),
                options: Vec::new(),
                session: SessionName::new(session.to_owned()).unwrap(),
            }),
            install: false,
        })
    };
    let not_online = |failure, state| {
        Answer::Reply(Reply::Connect(hub::ConnectResult {
            outcome: ConnectOutcome::NotOnline(failure),
            state,
            install: None,
            tried: Vec::new(),
        }))
    };
    for (request, expected) in [
        (
            connect(ABSENT, None),
            not_online(ConnectFailure::NotFound, None),
        ),
        (
            connect(FIRST, Some("other")),
            not_online(ConnectFailure::InvalidDraft, None),
        ),
        (
            connect(SECOND, None),
            not_online(
                ConnectFailure::DisabledMachine,
                Some(MachineStateName::Disabled),
            ),
        ),
        (
            Request::Disconnect {
                machine: machine(ABSENT),
            },
            Answer::Reply(Reply::Disconnect(hub::DisconnectOutcome::NotFound)),
        ),
        (
            Request::Claim { login: Id::MIN },
            Answer::Reply(Reply::Claim(ClaimOutcome::Ended)),
        ),
    ] {
        let id = client.send(request);
        assert_eq!(client.answer(WAIT, id), expected);
    }
    for (open, reason) in [
        (
            Channel::Session {
                machine: machine(FIRST),
            },
            ResetReason::NotOnline,
        ),
        (
            Channel::Route {
                machine: machine(ABSENT),
            },
            ResetReason::NotFound,
        ),
    ] {
        let channel = client.open(open);
        let reset = client.until(WAIT, "reset", |client| {
            client.take(|delivery| match delivery {
                Delivery::Reset {
                    channel: reset,
                    reason,
                    ..
                } if *reset == channel => Some(*reason),
                _ => None,
            })
        });
        assert_eq!(reset, reason);
    }

    // Revision 2 disables the first machine and keeps the second as it was.
    scratch.write_catalog(2, false);
    let reload = client.send(Request::Reload);
    assert_eq!(
        client.answer(WAIT, reload),
        Answer::Reply(Reply::Reload(ReloadOutcome::Reloaded {
            revision: orchbee_machine_protocol::Count::new(2).unwrap(),
        }))
    );
    let catalog = client.until(WAIT, "the new catalog", |client| {
        client.take(|delivery| match delivery {
            Delivery::Message(Message::Event {
                event: Event::Catalog(catalog),
                ..
            }) => Some(catalog.clone()),
            _ => None,
        })
    });
    assert_eq!(catalog.revision().get(), 2);
    assert_eq!(client.machine_state(WAIT, FIRST), MachineState::Disabled);
    thread::sleep(Duration::from_millis(300));
    client.pump_until(Instant::now() + Duration::from_millis(200));
    assert!(
        !client.deliveries.iter().any(|delivery| matches!(
            delivery,
            Delivery::Message(Message::Event { event: Event::Machine(event), .. })
                if event.machine.as_str() == SECOND
        )),
        "an unchanged machine sends no event"
    );
    assert_eq!(scratch.print().revision, 2);
    drop(client);
    scratch.exit_hub();
    hub.wait_exit(WAIT);
}

#[test]
fn each_session_reaches_only_its_own_machines_through_the_one_hub() {
    let scratch = Scratch::new("mh4-sessions-", LONGEST_EXPIRY);
    // `default` reads the device copy until it saves its own.
    scratch.write_catalog(1, true);
    scratch.write_session_catalog("work", 3, WORK);
    let default = scratch.print();
    let hub = Hub::observe(default.pid);
    let work = State::parse(
        &scratch
            .printer()
            .env("ORCHBEE_SESSION", "work")
            .output()
            .unwrap(),
    );
    assert_eq!(work.pid, default.pid, "one hub serves every Session");
    assert_eq!(default.revision, 1);
    assert_eq!(
        default.machines,
        [
            (FIRST.to_owned(), "offline".to_owned()),
            (SECOND.to_owned(), "disabled".to_owned()),
        ]
    );
    assert_eq!(work.revision, 3);
    assert_eq!(work.machines, [(WORK.to_owned(), "offline".to_owned())]);

    // Another Session's Machine is absent to a request, and the first `attach` fixes the Session.
    let mut client = Client::connect(&scratch.endpoint());
    client.attach_as(Some("work"), false, false);
    client.attach_as(None, false, false);
    let id = client.send(Request::Connect(Connect {
        machine: machine(FIRST),
        origin: Origin::Command { answers: false },
        draft: None,
        install: false,
    }));
    assert_eq!(
        client.answer(WAIT, id),
        Answer::Reply(Reply::Connect(hub::ConnectResult {
            outcome: ConnectOutcome::NotOnline(ConnectFailure::NotFound),
            state: None,
            install: None,
            tried: Vec::new(),
        }))
    );
    drop(client);
    scratch.exit_hub();
    hub.wait_exit(WAIT);
}

#[test]
fn a_live_session_holds_the_hub_through_its_stop_and_a_new_start() {
    let fixture = session::Fixture::new("mh4-session-", &[]);
    let printer = || {
        let output = fixture
            .command(&["--machine-hub-state"])
            .env("ORCHBEE_MACHINE_HUB_EXPIRY_MS", "120000")
            .output()
            .unwrap();
        State::parse(&output)
    };
    let root = DataRoot::resolve(fixture.state_environment()).unwrap();
    let state = printer();
    assert_eq!(state.hub, "held", "two live Sessions hold the new hub");
    let endpoint = machine_hub_endpoint(&root).unwrap();
    let guard = HubGuard {
        endpoint: endpoint.clone(),
        hub: Hub::observe(state.pid),
    };
    let mut watcher = Client::connect(&endpoint);
    assert_eq!(watcher.attach(false, true), HubState::Held);
    let mut holder = Client::connect(&endpoint);
    assert_eq!(holder.attach(true, false), HubState::Held);
    drop(holder);
    thread::sleep(Duration::from_secs(2));
    assert_eq!(
        watcher.attach(false, true),
        HubState::Held,
        "the Sessions still hold it"
    );

    let stopping = Instant::now();
    for name in ["host", "default"] {
        let stopped = fixture.run(&["server", "stop", "--confirm", "--session", name]);
        assert_eq!(stopped.code, Some(0), "{stopped}");
    }
    let stopped = stopping.elapsed();
    watcher.until(
        Duration::from_secs(40),
        "expiring after the stops",
        |client| client.hub_event(|state| matches!(state, HubState::Expiring { .. })),
    );
    let expiring = stopping.elapsed();
    let starting = Instant::now();
    let started = fixture.run(&["server", "start", "--session", "default"]);
    assert_eq!(started.code, Some(0), "{started}");
    watcher.until(Duration::from_secs(40), "held after the start", |client| {
        client.hub_event(|state| *state == HubState::Held)
    });
    let held = starting.elapsed();
    eprintln!(
        "stops took {stopped:?}; expiring {expiring:?} after the first stop; held {held:?} after \
         the start began"
    );
    // The fixture stops both Sessions when it drops.
    let started = fixture.run(&["server", "start", "--session", "host"]);
    assert_eq!(started.code, Some(0), "{started}");
    drop(watcher);
    drop(guard);
}

#[test]
fn uninstall_ends_the_hub_a_session_holds() {
    let fixture = session::Fixture::new("mh4-uninstall-", &["tmp"]);
    let output = fixture
        .command(&["--machine-hub-state"])
        .env("ORCHBEE_MACHINE_HUB_EXPIRY_MS", "120000")
        .output()
        .unwrap();
    let state = State::parse(&output);
    assert_eq!(state.hub, "held", "two live Sessions hold the new hub");
    let hub = Hub::observe(state.pid);
    let mut nonce = [0; 8];
    getrandom::fill(&mut nonce).unwrap();
    let key = format!(
        r"Software\ob-test-scratch\mh4-uninstall-{:016x}",
        u64::from_le_bytes(nonce)
    );
    // Only the fixture's own variables and the system's: no Agent program on `PATH` and no
    // Agent's configuration folder outside the fixture.
    let mut command = fixture.command(&["uninstall", "--confirm"]);
    let own: Vec<(OsString, OsString)> = command
        .get_envs()
        .filter_map(|(name, value)| Some((name.to_owned(), value?.to_owned())))
        .collect();
    command.env_clear().envs(own);
    for name in ["SystemRoot", "windir", "SystemDrive", "ComSpec", "PATHEXT"] {
        if let Some(value) = std::env::var_os(name) {
            command.env(name, value);
        }
    }
    let system = PathBuf::from(std::env::var_os("SystemRoot").unwrap()).join("System32");
    command
        .env("PATH", &system)
        .env("TEMP", fixture.path("tmp"))
        .env("TMP", fixture.path("tmp"))
        .env("ORCHBEE_INSTALL_DIR", fixture.path("store"))
        .env("ORCHBEE_TEST_REGISTRY_KEY", &key);
    let started = Instant::now();
    let output = command.output().unwrap();
    let elapsed = started.elapsed();
    let _ = Command::new(system.join("reg.exe"))
        .args(["delete", &format!(r"HKCU\{key}"), "/f"])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status();
    // The background step is the subject: whatever the later steps do (the fixture's cohort
    // declares no real Agent adapters), the hub has ended by the time the run returns.
    assert_eq!(
        hub.exited(Duration::ZERO),
        Some(0),
        "the hub ended: {}",
        String::from_utf8_lossy(&output.stderr)
    );
    eprintln!(
        "uninstall stopped two Sessions and ended hub {} in {elapsed:?}",
        state.pid
    );
    // The fixture stops both Sessions when it drops.
    for name in ["default", "host"] {
        let started = fixture.run(&["server", "start", "--session", name]);
        assert_eq!(started.code, Some(0), "{started}");
    }
}

#[test]
fn connect_carries_one_child_that_reconnects_and_ends_with_disconnect_and_the_hub() {
    let carried = Carried::new("mh4-carry-", false);
    let connected = carried.run(&["machine", "connect", FIRST]);
    assert_eq!(connected.code, Some(0), "{connected}");
    assert_eq!(
        connected.document["result"]["remote"], "ready",
        "{connected}"
    );
    assert!(
        connected.document["result"]["remoteVersion"].is_string(),
        "{connected}"
    );
    let endpoint = carried.endpoint();
    let hub = Hub::observe(query_pid(&endpoint));
    assert_eq!(
        carried.state().machines,
        [(FIRST.to_owned(), "online".to_owned())]
    );
    let first = one_child(&hub, None);
    assert!(
        first.image().ends_with(&CohortArtifact::Client.file_name()),
        "{}",
        first.image()
    );

    // A carrier that dies loses the link; the Machine reconnects by itself with one new child.
    let mut watcher = Client::connect(&endpoint);
    watcher.attach(false, true);
    assert_eq!(watcher.machine_state(WAIT, FIRST), MachineState::Online);
    first.terminate_checked();
    first.wait_exit(WAIT);
    let lost = watcher.machine_state(WAIT, FIRST);
    assert_eq!(lost.name(), MachineStateName::Reconnecting, "{lost:?}");
    let deadline = Instant::now() + WAIT;
    loop {
        let state =
            watcher.machine_state(deadline.saturating_duration_since(Instant::now()), FIRST);
        if state == MachineState::Online {
            break;
        }
        assert_eq!(state.name(), MachineStateName::Reconnecting, "{state:?}");
    }
    let second = one_child(&hub, Some(first.pid));
    assert_eq!(
        carried.state().machines,
        [(FIRST.to_owned(), "online".to_owned())]
    );
    drop(watcher);

    // Disconnect ends the carrier and saves the Machine disabled, as Settings' Disconnect does.
    let disconnected = carried.run(&["machine", "disconnect", FIRST]);
    assert_eq!(disconnected.code, Some(0), "{disconnected}");
    assert_eq!(
        disconnected.document["result"]["committed"], true,
        "{disconnected}"
    );
    second.wait_exit(WAIT);
    assert_eq!(
        carried.state().machines,
        [(FIRST.to_owned(), "disabled".to_owned())]
    );
    // Connect saves it enabled again and connects it; the hub's exit ends the carrier it holds.
    let connected = carried.run(&["machine", "connect", FIRST]);
    assert_eq!(connected.code, Some(0), "{connected}");
    assert_eq!(
        connected.document["result"]["committed"], true,
        "{connected}"
    );
    let third = one_child(&hub, None);
    exit_hub(&endpoint);
    hub.wait_exit(WAIT);
    assert!(third.exited(WAIT).is_some(), "the carrier outlived the hub");

    // With no hub there is no connection to end, and disconnect starts none.
    let disconnected = carried.run(&["machine", "disconnect", FIRST]);
    assert_eq!(disconnected.code, Some(0), "{disconnected}");
    assert_eq!(disconnected.document["result"]["remote"], "not-contacted");
    assert!(!orchbee_local_ipc::endpoint_exists(&endpoint).unwrap());
}

#[test]
fn a_draft_is_its_owners_alone_until_saved_and_saving_it_keeps_its_link() {
    let carried = Carried::new("mm1-draft-", false);
    let draft = |id: &str| {
        Request::Connect(Connect {
            machine: machine(id),
            origin: Origin::Command { answers: false },
            draft: Some(Draft {
                target: Target::new("user@host.invalid".to_owned()).unwrap(),
                options: Vec::new(),
                session: SessionName::new("far".to_owned()).unwrap(),
            }),
            install: false,
        })
    };
    // `machine add` connects a draft and saves the record once it is online; the link it made
    // outlives the command, which holds no presence, so nothing reconnected it silently.
    let added = carried.run(&["machine", "add", "user@host.invalid", "--label=Added"]);
    assert_eq!(added.code, Some(0), "{added}");
    assert_eq!(added.document["result"]["committed"], true, "{added}");
    assert_eq!(added.document["result"]["remote"], "ready", "{added}");
    let added_id = added.document["result"]["profileId"]
        .as_str()
        .unwrap()
        .to_owned();
    let endpoint = carried.endpoint();
    let hub = Hub::observe(query_pid(&endpoint));
    let state = carried.state();
    assert!(
        state
            .machines
            .contains(&(added_id.clone(), "online".to_owned())),
        "{:?}",
        state.machines
    );
    let kept = one_child(&hub, None);

    // A draft is seen by its owner alone, and a disconnect drops it with its link.
    let mut owner = Client::connect(&endpoint);
    owner.attach(false, true);
    let mut other = Client::connect(&endpoint);
    other.attach(false, true);
    let request = owner.send(draft(SECOND));
    assert!(
        matches!(
            owner.answer(WAIT, request),
            Answer::Reply(Reply::Connect(hub::ConnectResult {
                outcome: ConnectOutcome::Online { .. },
                ..
            }))
        ),
        "the draft did not come online"
    );
    let seen = owner.until(WAIT, "a draft event", |client| {
        client.take(|delivery| match delivery {
            Delivery::Message(Message::Event {
                event: Event::Machine(event),
                ..
            }) if event.machine.as_str() == SECOND => Some(event.draft),
            _ => None,
        })
    });
    assert!(seen, "the owner read the draft as an ordinary Machine");
    let id = other.send(Request::Disconnect {
        machine: machine(SECOND),
    });
    assert_eq!(
        other.answer(WAIT, id),
        Answer::Reply(Reply::Disconnect(hub::DisconnectOutcome::NotFound))
    );
    let drafted = another_child(&hub, &[kept.pid]);
    let id = owner.send(Request::Disconnect {
        machine: machine(SECOND),
    });
    assert_eq!(
        owner.answer(WAIT, id),
        Answer::Reply(Reply::Disconnect(hub::DisconnectOutcome::Disconnected))
    );
    assert!(
        drafted.exited(WAIT).is_some(),
        "the dropped draft kept its link"
    );

    // The owner leaving drops its draft; a catalog holding a draft's id as drafted keeps it.
    let request = owner.send(draft(SECOND));
    assert!(matches!(
        owner.answer(WAIT, request),
        Answer::Reply(Reply::Connect(hub::ConnectResult {
            outcome: ConnectOutcome::Online { .. },
            ..
        }))
    ));
    let saved = another_child(&hub, &[kept.pid]);
    // `machine add` saved `default`'s own catalog, which the hub reads from then on.
    let catalog = carried.root.sessions().join("default");
    let mut document: Value =
        serde_json::from_slice(&fs::read(catalog.join("machines.json")).unwrap()).unwrap();
    document["revision"] = json!(document["revision"].as_u64().unwrap() + 1);
    document["profiles"]
        .as_array_mut()
        .unwrap()
        .push(json!({"id": SECOND, "label": "Second",
        "connection": {"kind": "ssh", "target": "user@host.invalid"},
        "session": "far", "enabled": true, "remoteInstall": "manual"}));
    PrivateCache::acquire(&catalog, "machines")
        .unwrap()
        .replace("machines.json", &serde_json::to_vec(&document).unwrap())
        .unwrap();
    let reload = other.send(Request::Reload);
    assert!(matches!(
        other.answer(WAIT, reload),
        Answer::Reply(Reply::Reload(ReloadOutcome::Reloaded { .. }))
    ));
    assert_eq!(other.machine_state(WAIT, SECOND), MachineState::Online);
    drop(owner);
    thread::sleep(Duration::from_millis(500));
    assert!(
        saved.exited(Duration::ZERO).is_none(),
        "the saved draft lost its link"
    );
    assert!(
        kept.exited(Duration::ZERO).is_none(),
        "the added Machine lost its link"
    );
    drop(other);

    // Removing the added Machine ends its link; Orchbee stays there.
    let removed = carried.run(&["machine", "remove", &added_id, "--confirm"]);
    assert_eq!(removed.code, Some(0), "{removed}");
    assert_eq!(removed.document["result"]["committed"], true, "{removed}");
    assert!(
        kept.exited(WAIT).is_some(),
        "the removed Machine kept its carrier"
    );
    exit_hub(&endpoint);
    hub.wait_exit(WAIT);
}

#[test]
fn removing_a_connected_machine_ends_its_carrier_in_the_running_hub() {
    let carried = Carried::new("mh4-remove-", false);
    let connected = carried.run(&["machine", "connect", FIRST]);
    assert_eq!(connected.code, Some(0), "{connected}");
    let endpoint = carried.endpoint();
    let hub = Hub::observe(query_pid(&endpoint));
    let child = one_child(&hub, None);

    // The edit is committed in the file the hub does not watch; the command tells the hub.
    let removed = carried.run(&["machine", "remove", FIRST, "--confirm"]);
    assert_eq!(removed.code, Some(0), "{removed}");
    assert_eq!(removed.document["result"]["committed"], true, "{removed}");
    assert!(
        child.exited(WAIT).is_some(),
        "the removed Machine kept its carrier"
    );
    assert!(carried.state().machines.is_empty());
    assert_eq!(query_pid(&endpoint), hub.pid, "the edit replaced the hub");

    exit_hub(&endpoint);
    hub.wait_exit(WAIT);
}

#[test]
fn a_carrier_child_receives_no_orchbee_or_terminal_variable_but_the_askpass_settings() {
    let carried = Carried::new("mh4-environment-", true);
    // The client that starts the hub carries every excluded kind: the runtime base and the two hub
    // variables the hub's view keeps, an `ORCHBEE_*` variable it drops, and the terminal's own.
    let mut command = carried.command(&["machine", "connect", FIRST, "--format=json"]);
    for name in TERMINAL {
        command.env(name, "mh4");
    }
    command
        .env("ORCHBEE_TEST_CARRIER_MARK", "mh4")
        .env("MH4_CARRIER_MARK", "mh4");
    let output = command.output().unwrap();
    assert_eq!(
        output.status.code(),
        Some(0),
        "{}",
        String::from_utf8_lossy(&output.stderr)
    );
    let recorded = fs::read_to_string(carried.fixture.path("standin/environment.txt")).unwrap();
    let names: Vec<&str> = recorded
        .lines()
        .filter_map(|line| line.split_once('=').map(|(name, _)| name))
        .collect();
    assert!(names.iter().any(|name| name.eq_ignore_ascii_case("PATH")));
    assert!(names.contains(&"MH4_CARRIER_MARK"), "other variables pass");
    // The askpass settings make this program the only way a question reaches anyone.
    for name in [
        "SSH_ASKPASS",
        "SSH_ASKPASS_REQUIRE",
        "DISPLAY",
        "ORCHBEE_MACHINE_ASKPASS",
    ] {
        assert!(names.contains(&name), "the child lacks {name}");
    }
    let excluded: Vec<&&str> = names
        .iter()
        .filter(|name| {
            let name = name.to_ascii_uppercase();
            (name.starts_with("ORCHBEE_") && name != "ORCHBEE_MACHINE_ASKPASS")
                || TERMINAL.contains(&name.as_str())
        })
        .collect();
    assert!(excluded.is_empty(), "the child received {excluded:?}");
}

#[test]
fn a_far_end_that_closes_at_once_is_a_machine_state_not_a_hub_failure() {
    // The scratch stand-in exits at once with an error, as a far end that closes would.
    let scratch = Scratch::new("mh4-closes-", LONGEST_EXPIRY);
    scratch.write_catalog(1, true);
    let output = scratch
        .client("machine")
        .args(["connect", FIRST, "--format=json"])
        .output()
        .unwrap();
    let document: serde_json::Value = serde_json::from_slice(&output.stdout).unwrap();
    assert_ne!(output.status.code(), Some(0));
    assert_eq!(document["result"]["error"], "remote-protocol", "{document}");
    let state = scratch.print();
    let hub = Hub::observe(state.pid);
    let mut watcher = Client::connect(&scratch.endpoint());
    watcher.attach(false, true);
    let reported = watcher.machine_state(WAIT, FIRST);
    assert!(
        matches!(reported, MachineState::Offline { cause: Some(_), .. }),
        "{reported:?}"
    );
    drop(watcher);
    scratch.exit_hub();
    hub.wait_exit(WAIT);
}

#[test]
fn a_session_stream_through_the_hub_carries_both_ways_and_its_client_leaving_keeps_the_machine() {
    let carried = Carried::new("mr1-stream-", false);
    let connected = carried.run(&["machine", "connect", FIRST]);
    assert_eq!(connected.code, Some(0), "{connected}");
    let endpoint = carried.endpoint();
    let hub = Hub::observe(query_pid(&endpoint));
    let child = one_child(&hub, None);
    // Connecting starts no Session there, so the far Session, which lives in the default runtime
    // base, is started as a link helper starts one.
    carried.start_far_session();

    // The far Session's Client endpoint answers an offer sent through the hub and the link.
    let mut client = Client::connect(&endpoint);
    client.attach(false, false);
    let channel = client.open(Channel::Session {
        machine: machine(FIRST),
    });
    let offer = Offer::local(
        ConnectionKind::ClientServer,
        ProductVersion::new(env!("CARGO_PKG_VERSION")).unwrap(),
        Build::default(),
        orchbee_local_runtime::environment_name(),
    );
    let bytes = encode_initiator_frame(&InitiatorMessage::Offer(offer)).unwrap();
    assert_eq!(
        client.connection.write(channel, &bytes).unwrap(),
        bytes.len()
    );
    client.flush();
    let mut received = Vec::new();
    let answer = client.until(WAIT, "the Session's answer", |client| {
        while let Some(data) = client.take(|delivery| match delivery {
            Delivery::Data { channel: on, bytes } if *on == channel => Some(bytes.clone()),
            _ => None,
        }) {
            client.connection.take(channel, data.len()).unwrap();
            received.extend_from_slice(&data);
        }
        if let Some(reset) = client.take(|delivery| match delivery {
            Delivery::Reset {
                channel: on,
                reason,
                ..
            } if *on == channel => Some(*reason),
            _ => None,
        }) {
            panic!("the hub reset the stream: {reset:?}");
        }
        read_acceptor_message(&mut received.as_slice()).ok()
    });
    assert!(
        matches!(
            answer,
            AcceptorMessage::Answer(_) | AcceptorMessage::Rejection(_)
        ),
        "{answer:?}"
    );

    // The client goes away with the stream open: the hub and the Machine stay usable.
    drop(client);
    let connected = carried.run(&["machine", "connect", FIRST]);
    assert_eq!(connected.code, Some(0), "{connected}");
    assert_eq!(
        carried.state().machines,
        [(FIRST.to_owned(), "online".to_owned())]
    );
    assert_eq!(one_child(&hub, None).pid, child.pid);
    assert_eq!(query_pid(&endpoint), hub.pid);
}

/// A `tcp` channel through the hub and the link reaches a listener on the Machine, which in this
/// test is this computer, by the name `localhost` as the Machine resolves it. Each side ends on
/// its own: the listener's end of output arrives as the channel's `end` while the client still
/// sends, the client's `end` reaches the listener as its end of input, and only then does the
/// channel close `ended`. A port nobody listens on is reset `refused` before anything connects.
#[test]
fn a_tcp_channel_through_the_hub_reaches_a_listener_on_the_machine_and_each_side_ends_on_its_own() {
    let carried = Carried::new("tc1-tcp-", false);
    let connected = carried.run(&["machine", "connect", FIRST]);
    assert_eq!(connected.code, Some(0), "{connected}");
    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
    let destination = |port: u16| TcpDestination {
        host: TcpHost::new("localhost").unwrap(),
        port: NonZeroU16::new(port).unwrap(),
    };
    let mut client = Client::connect(&carried.endpoint());
    client.attach(false, false);

    let channel = client.open(Channel::Tcp {
        machine: machine(FIRST),
        destination: destination(listener.local_addr().unwrap().port()),
    });
    client.until(WAIT, "the channel's accept", |client| {
        if let Some(reason) = reset_of(client, channel) {
            panic!("the hub reset the channel: {reason:?}");
        }
        client.take(|delivery| match delivery {
            Delivery::Accept { channel: on, .. } if *on == channel => Some(()),
            _ => None,
        })
    });
    let (mut far, _) = listener.accept().unwrap();
    far.set_read_timeout(Some(WAIT)).unwrap();
    far.write_all(b"hello").unwrap();
    far.shutdown(Shutdown::Write).unwrap();
    let mut received = Vec::new();
    client.until(WAIT, "the listener's bytes and end", |client| {
        while let Some(data) = client.take(|delivery| match delivery {
            Delivery::Data { channel: on, bytes } if *on == channel => Some(bytes.clone()),
            _ => None,
        }) {
            client.connection.take(channel, data.len()).unwrap();
            received.extend_from_slice(&data);
        }
        client.take(|delivery| match delivery {
            Delivery::End { channel: on } if *on == channel => Some(()),
            _ => None,
        })
    });
    assert_eq!(received, b"hello");
    assert!(
        !client.deliveries.iter().any(
            |delivery| matches!(delivery, Delivery::Close { channel: on, .. } if *on == channel)
        ),
        "the channel stays open while the client may still send"
    );

    assert_eq!(client.connection.write(channel, b"ping").unwrap(), 4);
    client.connection.end(channel).unwrap();
    client.flush();
    let mut sent = Vec::new();
    far.read_to_end(&mut sent).unwrap();
    assert_eq!(sent, b"ping");
    let outcome = client.until(WAIT, "the channel's close", |client| {
        client.take(|delivery| match delivery {
            Delivery::Close {
                channel: on,
                outcome,
                ..
            } if *on == channel => Some(*outcome),
            _ => None,
        })
    });
    assert_eq!(outcome, hub::Outcome::Ended);

    let closed = {
        let nobody = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
        nobody.local_addr().unwrap().port()
    };
    let refused = client.open(Channel::Tcp {
        machine: machine(FIRST),
        destination: TcpDestination {
            host: TcpHost::new("127.0.0.1").unwrap(),
            port: NonZeroU16::new(closed).unwrap(),
        },
    });
    let reason = client.until(WAIT, "the refusal", |client| reset_of(client, refused));
    assert_eq!(reason, ResetReason::Refused);
}

/// A port of the Machine, which in this test is this computer, reaches a listener here, as a
/// program in a Machine's terminal reaches a page's debug connection. Two connections at once come
/// out at the listener on their own, and each side of one ends on its own. The port is gone once
/// its owner stops it, and once the Machine's link ends.
#[test]
fn a_port_of_the_machine_reaches_this_computer_until_its_owner_or_the_link_ends_it() {
    let carried = Carried::new("tc2-port-", false);
    let connected = carried.run(&["machine", "connect", FIRST]);
    assert_eq!(connected.code, Some(0), "{connected}");
    let hub = Hub::observe(query_pid(&carried.endpoint()));
    let (client, _) = HubClient::open_with(
        HubTarget {
            root: carried.root.clone(),
            session: orchbee_local_runtime::SessionName::default_session(),
            program: carried.stand_in.clone(),
        },
        HubAttachment::default(),
        Instant::now() + WAIT,
        Opening::Present,
        &OpenCancel::default(),
    )
    .unwrap();
    let client = Arc::new(client);
    let near = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
    let near_port = NonZeroU16::new(near.local_addr().unwrap().port()).unwrap();
    let open = || {
        let (changed, changes) = mpsc::channel();
        let port = MachinePort::open(client.clone(), machine(FIRST), near_port, move || {
            let _sent = changed.send(());
        })
        .unwrap();
        changes.recv_timeout(WAIT).unwrap();
        let MachinePortState::Open(number) = port.state() else {
            panic!("the Machine opened no port");
        };
        assert_ne!(number, near_port);
        (port, changes, number)
    };

    let (port, _changes, number) = open();
    let mut programs = [*b"one", *b"two"].map(|word| {
        let mut program = TcpStream::connect((Ipv4Addr::LOCALHOST, number.get())).unwrap();
        program.set_read_timeout(Some(WAIT)).unwrap();
        program.write_all(&word).unwrap();
        (word, program)
    });
    for _ in 0..2 {
        let (mut page, _) = near.accept().unwrap();
        page.set_read_timeout(Some(WAIT)).unwrap();
        let mut said = [0; 3];
        page.read_exact(&mut said).unwrap();
        let (_, program) = programs
            .iter_mut()
            .find(|(word, _)| *word == said)
            .expect("the listener reads what one program wrote");
        page.write_all(&said).unwrap();
        page.shutdown(Shutdown::Write).unwrap();
        let mut answer = Vec::new();
        program.read_to_end(&mut answer).unwrap();
        assert_eq!(answer, said);
        program.write_all(b" more").unwrap();
        program.shutdown(Shutdown::Write).unwrap();
        let mut rest = Vec::new();
        page.read_to_end(&mut rest).unwrap();
        assert_eq!(rest, b" more");
    }
    port.stop();
    await_unheard(number);

    let (port, changes, number) = open();
    let carrier = one_child(&hub, None);
    carrier.terminate_checked();
    changes.recv_timeout(WAIT).unwrap();
    assert_eq!(port.state(), MachinePortState::Ended);
    await_unheard(number);
}

/// Waits until nothing listens on the loopback port `port` any more.
fn await_unheard(port: NonZeroU16) {
    let deadline = Instant::now() + WAIT;
    while TcpStream::connect((Ipv4Addr::LOCALHOST, port.get())).is_ok() {
        assert!(Instant::now() < deadline, "port {port} is still open");
        thread::sleep(Duration::from_millis(50));
    }
}

/// The reason the hub reset `channel` with, once it did.
fn reset_of(client: &mut Client, channel: u32) -> Option<ResetReason> {
    client.take(|delivery| match delivery {
        Delivery::Reset {
            channel: on,
            reason,
            ..
        } if *on == channel => Some(*reason),
        _ => None,
    })
}

/// A `node` channel through the hub and the link reaches the node's Worker on the Machine: its
/// hello comes back through both, and the answer a Server gives goes the other way, so the Worker
/// keeps serving past its own 2-second wait for it. While it serves, a `files` channel answers the
/// address of an endpoint for the node's File Bar process and carries the one connection made
/// there both ways, closing `ended` once that connection does. Once the client leaves, the channel
/// ends at the helper, and the Worker its node's record names, by process ID and creation time,
/// exits.
#[test]
fn a_node_channel_through_the_hub_reaches_the_node_worker_and_its_files_endpoint_and_ends_once_its_client_leaves()
 {
    let carried = Carried::new("rn2-node-", false);
    let connected = carried.run(&["machine", "connect", FIRST]);
    assert_eq!(connected.code, Some(0), "{connected}");
    let installation = "0123456789abcdef0123456789abcdef";
    let session = "fedcba9876543210fedcba9876543210";
    let mut client = Client::connect(&carried.endpoint());
    client.attach(false, false);
    let channel = client.open(Channel::Node {
        machine: machine(FIRST),
        node: Node {
            installation: InstallationId::new(installation).unwrap(),
            session: SessionId::new(session).unwrap(),
            worker: WorkerId::new(WORKER).unwrap(),
            version: ProductVersion::new(env!("CARGO_PKG_VERSION")).unwrap(),
            commit: option_env!("ORCHBEE_SOURCE_COMMIT")
                .and_then(|commit| SourceCommit::parse(commit).ok()),
            computer: None,
            label: None,
            reclaimed: false,
        },
    });
    let mut received = Vec::new();
    client.until(WAIT, "the node Worker's hello", |client| {
        while let Some(data) = client.take(|delivery| match delivery {
            Delivery::Data { channel: on, bytes } if *on == channel => Some(bytes.clone()),
            _ => None,
        }) {
            client.connection.take(channel, data.len()).unwrap();
            received.extend_from_slice(&data);
        }
        if let Some(reset) = client.take(|delivery| match delivery {
            Delivery::Reset {
                channel: on,
                reason,
                ..
            } if *on == channel => Some(*reason),
            _ => None,
        }) {
            panic!("the hub reset the node channel: {reset:?}");
        }
        matches!(
            read_message(&mut received.as_slice()),
            Ok(LocalWorkerMessage::WorkerHello(_))
        )
        .then_some(())
    });
    let mut answer = Vec::new();
    write_message(
        &mut answer,
        &LocalWorkerMessage::WorkerAccepted {
            generation: std::num::NonZeroU64::MIN,
        },
    )
    .unwrap();
    assert_eq!(
        client.connection.write(channel, &answer).unwrap(),
        answer.len()
    );
    client.flush();

    let record: Value = serde_json::from_slice(
        &fs::read(
            carried
                .root
                .internal()
                .join("nodes")
                .join(installation)
                .join(session)
                .join("session.json"),
        )
        .unwrap(),
    )
    .unwrap();
    let identity = &record["processes"]["worker"]["identity"];
    let worker = Hub::observe(u32::try_from(identity["pid"].as_u64().unwrap()).unwrap());
    assert_eq!(
        Some(worker.created),
        identity["creation_time"].as_u64(),
        "the node's record names the Worker that runs"
    );
    assert_eq!(
        worker.exited(Duration::from_secs(3)),
        None,
        "the answered Worker still serves its channel"
    );

    let files = client.open(Channel::Files {
        machine: machine(FIRST),
        relay: Relay {
            installation: InstallationId::new(installation).unwrap(),
            session: SessionId::new(session).unwrap(),
        },
    });
    let mut answered = Vec::new();
    let address = client.until(WAIT, "the files endpoint's address", |client| {
        answered.extend(received_on(client, files));
        let end = answered.iter().position(|byte| *byte == 0)?;
        Some(String::from_utf8(answered[..end].to_vec()).unwrap())
    });
    assert_eq!(
        answered.len(),
        address.len() + 1,
        "nothing follows the address before a process connects"
    );
    let mut process = LocalStream::connect(Path::new(&address)).unwrap();
    process.write_all(b"hello").unwrap();
    let mut relayed = Vec::new();
    client.until(WAIT, "the process's bytes", |client| {
        relayed.extend(received_on(client, files));
        (relayed == b"hello").then_some(())
    });
    assert_eq!(client.connection.write(files, b"admitted").unwrap(), 8);
    client.flush();
    let mut back = [0; 8];
    process.read_exact(&mut back).unwrap();
    assert_eq!(&back, b"admitted");
    drop(process);
    let outcome = client.until(WAIT, "the files channel's close", |client| {
        client.take(|delivery| match delivery {
            Delivery::Close {
                channel: on,
                outcome,
                ..
            } if *on == files => Some(*outcome),
            Delivery::Reset {
                channel: on,
                reason,
                ..
            } if *on == files => panic!("the hub reset the files channel: {reason:?}"),
            _ => None,
        })
    });
    assert_eq!(outcome, hub::Outcome::Ended);
    drop(client);
    assert!(
        worker.exited(WAIT).is_some(),
        "the node's Worker ends once its client leaves"
    );
}

/// The bytes the hub delivered on `channel` so far, with their credit returned.
fn received_on(client: &mut Client, channel: u32) -> Vec<u8> {
    let mut received = Vec::new();
    while let Some(data) = client.take(|delivery| match delivery {
        Delivery::Data { channel: on, bytes } if *on == channel => Some(bytes.clone()),
        _ => None,
    }) {
        client.connection.take(channel, data.len()).unwrap();
        received.extend_from_slice(&data);
    }
    client.flush();
    received
}

/// A machine without this build reads `not-installed`, and `machine connect --install` copies this
/// computer's own cohort over the link into that machine's store for this environment, starts it
/// there and brings the Machine online, leaving this side's store alone; the release stays, so the
/// next connection needs no consent. The stand-in runs the real launch line, and the copy line in
/// this computer's own PowerShell, under a far profile of their own, so this computer is the remote.
#[test]
fn an_install_brings_a_machine_without_this_build_online_and_the_release_stays() {
    let mut carried = Carried::new("mi1-install-", false);
    let far = carried.far_computer();
    let missing = carried.run(&["machine", "connect", FIRST]);
    assert_eq!(missing.code, Some(4), "{missing}");
    assert_eq!(
        missing.document["result"]["error"], "remote-not-installed",
        "{missing}"
    );
    assert_eq!(
        missing.document["result"]["machineState"], "not-installed",
        "{missing}"
    );

    let installed = carried.run(&["machine", "connect", FIRST, "--install"]);
    assert_eq!(installed.code, Some(0), "{installed}");
    assert_eq!(
        installed.document["result"]["remote"], "ready",
        "{installed}"
    );
    let version = env!("CARGO_PKG_VERSION");
    assert_eq!(
        installed.document["result"]["remoteVersion"], version,
        "{installed}"
    );
    let stem = orchbee_local_runtime::environment_stem();
    let store = far.join("local\\Programs").join(stem);
    let pointer: Value =
        serde_json::from_slice(&fs::read(store.join("active.json")).unwrap()).unwrap();
    assert_eq!(pointer["active"]["product"], version, "{pointer}");
    assert!(
        store
            .join("versions")
            .join(version)
            .join(CohortArtifact::Server.file_name())
            .is_file()
    );
    assert!(
        !Path::new(&carried.fixture.path("local\\Programs"))
            .join(stem)
            .exists(),
        "the install reached this side's store"
    );

    let disconnected = carried.run(&["machine", "disconnect", FIRST]);
    assert_eq!(disconnected.code, Some(0), "{disconnected}");
    let again = carried.run(&["machine", "connect", FIRST]);
    assert_eq!(again.code, Some(0), "{again}");
    assert_eq!(
        again.document["result"]["remoteVersion"], version,
        "{again}"
    );
}

#[test]
fn a_workspace_created_on_a_machine_runs_in_this_session_on_the_machines_node() {
    let carried = Carried::new("rn3-place-", false);
    let node = NodeWorkspace::create_shell(&carried);

    // The Workspace is this Session's, and its Directory names the machine whose node serves it.
    let snapshot = carried.run(&["api", "snapshot"]);
    assert_eq!(snapshot.code, Some(0), "{snapshot}");
    let directories = &snapshot.document["result"]["snapshot"]["navigation"]["directories"];
    assert!(
        directories.as_array().is_some_and(|directories| directories
            .iter()
            .any(|directory| directory["machine"] == FIRST && directory["path"] == node.work)),
        "{snapshot}"
    );

    // Its Git is read on the machine, by the node's Worker.
    let git = Command::new("git")
        .args(["init", "--quiet", "--initial-branch=main"])
        .arg(&node.work)
        .output()
        .unwrap();
    assert!(git.status.success(), "{git:?}");
    let workspace = snapshot.document["result"]["snapshot"]["navigation"]["workspaces"]
        .as_array()
        .and_then(|workspaces| {
            workspaces
                .iter()
                .find(|workspace| workspace["label"] == "Remote")
        })
        .and_then(|workspace| workspace["workspaceId"].as_str())
        .unwrap_or_else(|| panic!("{snapshot}"))
        .to_owned();
    let listed = carried.run(&["worktree", "list", "--workspace", &workspace]);
    assert_eq!(listed.code, Some(0), "{listed}");
    assert_eq!(
        listed.document["result"]["outcome"]["kind"], "found",
        "{listed}"
    );

    // The Session's stop ends its terminals on the node with its own: the node's Worker disposes
    // them, stops its Host and ends. A background save kept the node's terminal's output first.
    await_kept_output(&carried, "node-terminal");
    let stopped = carried.run(&["server", "stop", "--confirm"]);
    assert_eq!(stopped.code, Some(0), "{stopped}");
    assert!(
        node.host.exited(WAIT).is_some(),
        "the Session's stop ends the node's Host"
    );
    assert!(
        node.worker.exited(WAIT).is_some(),
        "the node's Worker ends with the Session"
    );

    // The Session's next start keeps the Workspace and the machine its Directory names.
    let started = carried.run(&["server", "start"]);
    assert_eq!(started.code, Some(0), "{started}");
    let snapshot = carried.run(&["api", "snapshot"]);
    assert_eq!(snapshot.code, Some(0), "{snapshot}");
    let navigation = &snapshot.document["result"]["snapshot"]["navigation"];
    assert!(
        navigation["workspaces"]
            .as_array()
            .is_some_and(|workspaces| workspaces
                .iter()
                .any(|workspace| workspace["label"] == "Remote")),
        "{snapshot}"
    );
    assert!(
        navigation["directories"]
            .as_array()
            .is_some_and(|directories| directories
                .iter()
                .any(|directory| directory["machine"] == FIRST)),
        "{snapshot}"
    );

    // It starts the Panel's terminal again on the node with the program it was created with, run by
    // the node's next Worker in a Host of its own, in the Workspace's folder there, showing the
    // output kept before the stop.
    let reopened = await_bound_terminal(&carried, &node.panel, None);
    await_replayed(&carried, &reopened, "node-terminal");
    await_same_shell(&carried, &reopened);
    let worker = Hub::observe(node.worker_pid());
    assert_ne!(worker.pid, node.worker.pid, "the node runs a new Worker");
    let _host = node_host(&worker, &node.node);

    // Closing the Panel ends that terminal, so the Session's next start keeps nothing to start
    // on the node; the Session's stop ends the Server's hold on the hub, which would otherwise
    // start a hub again once the fixture ends this one.
    let closed = carried.run(&["panel", "close", &node.panel, "--confirm"]);
    assert_eq!(closed.code, Some(0), "{closed}");
    await_closed(&carried, &node.panel);
    let stopped = carried.run(&["server", "stop", "--confirm"]);
    assert_eq!(stopped.code, Some(0), "{stopped}");
    let started = carried.run(&["server", "start"]);
    assert_eq!(started.code, Some(0), "{started}");
}

#[test]
fn orchbee_in_a_node_terminal_reaches_this_session_and_never_starts_one_on_the_machine() {
    let mut carried = Carried::new("rn4-relay-", false);
    // `ssh` hands the far end none of this side's askpass pairing, with which every Client the
    // node's terminal starts would be a helper asking the hub a question.
    carried.far_environment(
        &[
            "ORCHBEE_MACHINE_ASKPASS",
            "SSH_ASKPASS",
            "SSH_ASKPASS_REQUIRE",
            "DISPLAY",
        ]
        .map(|name| (name, OsString::new())),
    );
    let node = NodeWorkspace::create(&carried, "cmd /d");
    let client =
        Path::new(&carried.fixture.path("cohort")).join(CohortArtifact::Client.file_name());
    let run_there = |words: &str, answer: &str| {
        let answer = PathBuf::from(carried.fixture.path(answer));
        let typed = carried.run(&[
            "terminal",
            "send",
            &session::terminal_handle(&node.terminal),
            "--text",
            &format!(
                "\"{}\" {words} --format=json > \"{}\" 2> \"{}.err\"",
                client.display(),
                answer.display(),
                answer.display()
            ),
            "--enter",
        ]);
        assert_eq!(typed.code, Some(0), "{typed}");
        let deadline = Instant::now() + WAIT;
        loop {
            if let Some(document) = fs::read(&answer)
                .ok()
                .and_then(|bytes| serde_json::from_slice::<Value>(&bytes).ok())
            {
                return document;
            }
            if Instant::now() >= deadline {
                let screen = carried.run(&[
                    "terminal",
                    "read",
                    &session::terminal_handle(&node.terminal),
                    "--source",
                    "visible",
                ]);
                panic!(
                    "{words}: {:?} {:?} {screen}",
                    fs::read_to_string(&answer),
                    fs::read_to_string(format!("{}.err", answer.display()))
                );
            }
            thread::sleep(Duration::from_millis(200));
        }
    };

    // A command the node's terminal runs reaches this Session, not the machine's own `far`, and
    // names the terminal it runs in.
    let listed = run_there("terminal list", "listed.json");
    let terminals = listed["result"]["terminals"].as_array();
    let caller = terminals
        .and_then(|terminals| {
            terminals
                .iter()
                .find(|terminal| terminal["terminalId"] == node.terminal.as_str())
        })
        .unwrap_or_else(|| panic!("{listed}"));
    assert_eq!(caller["caller"], true, "{listed}");

    // A creating command joins this Session too, and acts on the Panel it runs in, whose new
    // neighbour runs on the same node.
    let split = run_there("panel split --direction right", "split.json");
    assert_eq!(split["result"]["panelId"], node.panel.as_str(), "{split}");
    assert_eq!(split["result"]["terminal"]["outcome"], "started", "{split}");
    let neighbour = split["result"]["newPanelId"]
        .as_str()
        .unwrap_or_else(|| panic!("{split}"))
        .to_owned();
    let listed = carried.run(&["terminal", "list"]);
    assert!(
        listed.document["result"]["terminals"]
            .as_array()
            .is_some_and(|terminals| terminals.iter().any(|terminal| {
                terminal["boundTo"]["panelId"] == neighbour.as_str()
                    && terminal["workerId"] == caller["workerId"]
            })),
        "{listed}"
    );

    // A node no link serves, here one this Session never had, starts nothing in the machine's
    // folder of nodes: its Session runs on another computer.
    let nodes = node.node.parent().unwrap().to_owned();
    let unserved = "55555555555555555555555555555555";
    let refused = carried
        .command(&["server", "start", "--format=json"])
        .env("ORCHBEE_RUNTIME_BASE", &nodes)
        .env("ORCHBEE_RUNTIME_SCOPE", unserved)
        .output()
        .unwrap();
    let document: Value = serde_json::from_slice(&refused.stdout).unwrap_or_default();
    assert_ne!(refused.status.code(), Some(0), "{document}");
    assert_eq!(
        document["failure"]["details"]["reason"], "node-unreachable",
        "{document}"
    );
    assert!(!nodes.join(unserved).exists());

    let closed = carried.run(&["panel", "close", &neighbour, "--confirm"]);
    assert_eq!(closed.code, Some(0), "{closed}");
    end_with_nothing_on_the_node(&carried, &node, &node.worker);
}

#[test]
fn a_node_terminal_outlives_its_workers_end_and_reattaches_with_its_screen() {
    let carried = Carried::new("rn3-loss-", false);
    let node = NodeWorkspace::create(&carried, "ping -n 300 127.0.0.1 >nul");

    // The node's Worker ends while the link stays, which ends its channel as a dropped link does.
    node.worker.terminate_checked();
    node.worker.wait_exit(WAIT);

    // The Server reaches the node again; its next Worker adopts the Host, which kept running, and
    // the terminal reads the screen it kept.
    let returned = await_return(&carried, &node, &node.worker);

    // A person disconnects the machine: its carrier ends, and the node's Worker with the link,
    // while the node's Host keeps running, as when an `ssh` connection ends: the stand-in's Job
    // lets the node's Worker leave it, as the one Win32-OpenSSH gives each connection does.
    let hub = Hub::observe(query_pid(&carried.endpoint()));
    let carrier = one_child(&hub, None);
    let disconnected = carried.run(&["machine", "disconnect", FIRST]);
    assert_eq!(disconnected.code, Some(0), "{disconnected}");
    carrier.wait_exit(WAIT);
    returned.wait_exit(WAIT);
    assert_eq!(
        node.host.exited(Duration::ZERO),
        None,
        "the node's Host kept running"
    );

    // Connect brings the node back, and its next Worker adopts the Host again.
    let connected = carried.run(&["machine", "connect", FIRST]);
    assert_eq!(connected.code, Some(0), "{connected}");
    let again = await_return(&carried, &node, &returned);

    // The node's returned Worker serves the Session until its stop.
    end_with_nothing_on_the_node(&carried, &node, &again);
}

/// Waits until the node's record names a Worker other than `previous` and the terminal reads its
/// screen again through it, still bound to its Panel in its Host, which kept running; answers that
/// Worker.
fn await_return(carried: &Carried, node: &NodeWorkspace, previous: &Hub) -> Hub {
    let deadline = Instant::now() + WAIT;
    while recorded_worker(&node.node).is_none_or(|worker| worker == previous.pid) {
        assert!(Instant::now() < deadline, "the node did not return");
        thread::sleep(Duration::from_millis(200));
    }
    node.await_text(carried, "node-terminal");
    let returned = Hub::observe(node.worker_pid());
    assert_ne!(returned.pid, previous.pid, "the node runs a new Worker");
    assert_eq!(
        node.host.exited(Duration::ZERO),
        None,
        "the node's Host kept running"
    );
    let listed = carried.run(&["terminal", "list"]);
    assert!(
        listed.document["result"]["terminals"]
            .as_array()
            .is_some_and(|terminals| terminals
                .iter()
                .any(|terminal| terminal["terminalId"] == node.terminal.as_str()
                    && terminal["boundTo"]["panelId"] == node.panel.as_str())),
        "{listed}"
    );
    returned
}

#[test]
fn a_server_ended_without_its_stop_leaves_the_node_running_and_the_next_reaches_it_again() {
    let carried = Carried::new("rn7-restart-", false);
    let node = NodeWorkspace::create(&carried, "ping -n 300 127.0.0.1 >nul");

    // The Server ends without the Session's stop, as a crash ends it, once the checkpoint names the
    // node's Panel and the binding record its terminal. This computer runs no Host of the Session,
    // so the next Server adopts none here and binds the node's terminal from the record alone.
    await_saved(&carried, &[&node.panel], |record| {
        names_terminal(
            &record["extensions"]["nodes"][0]["terminals"],
            &node.terminal,
        )
    });
    let returned = crash_and_return(&carried, &node, &node.worker);

    // A terminal this computer starts afterwards gets an identity the node's terminal does not
    // hold, though the next Server issued none before.
    let work = carried.fixture.path("local");
    fs::create_dir_all(&work).unwrap();
    let panel = create_workspace(
        &carried,
        None,
        &work,
        "echo local-terminal& ping -n 300 127.0.0.1 >nul",
    );
    let local = bound_terminal(&carried, &panel);
    assert_ne!(local, node.terminal);
    await_terminal_text(&carried, &local, "local-terminal");

    // The same holds when the next Server adopts this computer's Host, which kept its terminal.
    await_saved(&carried, &[&node.panel, &panel], |record| {
        names_terminal(&record["terminals"], &local)
            && names_terminal(
                &record["extensions"]["nodes"][0]["terminals"],
                &node.terminal,
            )
    });
    let returned = crash_and_return(&carried, &node, &returned);
    await_terminal_text(&carried, &local, "local-terminal");
    assert_eq!(bound_terminal(&carried, &panel), local);

    // The node's returned Worker serves the Session until its stop.
    end_with_nothing_on_the_node(&carried, &node, &returned);
}

/// Closes `node`'s Panel, which ends its terminal through `worker`, the Worker that serves the
/// node, so the Session's next start keeps nothing to start there once the close is done; then
/// stops the Session, which ends that Worker and the node's Host, and the Server's hold on the
/// hub, which would otherwise start a hub again once the fixture ends this one; and starts it
/// again for the fixture's own stop.
fn end_with_nothing_on_the_node(carried: &Carried, node: &NodeWorkspace, worker: &Hub) {
    let closed = carried.run(&["panel", "close", &node.panel, "--confirm"]);
    assert_eq!(closed.code, Some(0), "{closed}");
    await_closed(carried, &node.panel);
    let stopped = carried.run(&["server", "stop", "--confirm"]);
    assert_eq!(stopped.code, Some(0), "{stopped}");
    node.host.wait_exit(WAIT);
    worker.wait_exit(WAIT);
    let started = carried.run(&["server", "start"]);
    assert_eq!(started.code, Some(0), "{started}");
}

/// Ends this computer's Server by force, as a crash ends it: its channel to `node` ends with it,
/// and `worker`, the node's Worker, with that channel, while the node's Host keeps the terminal.
/// Then starts the Session again, once crash recovery sees the Server's own Worker ended, and
/// answers the node's next Worker once the terminal reads its screen again through it, still bound
/// to its Panel.
fn crash_and_return(carried: &Carried, node: &NodeWorkspace, worker: &Hub) -> Hub {
    let status = carried.run(&["status", "server"]);
    assert_eq!(status.code, Some(0), "{status}");
    let [server, own] = ["server", "worker"].map(|role| {
        status.document["result"]["server"]["processes"]
            .as_array()
            .and_then(|processes| processes.iter().find(|process| process["role"] == role))
            .and_then(|process| process["processId"].as_u64())
            .and_then(|pid| u32::try_from(pid).ok())
            .map(Hub::observe)
            .unwrap_or_else(|| panic!("{status}"))
    });
    server.terminate_checked();
    server.wait_exit(WAIT);
    own.wait_exit(WAIT);
    worker.wait_exit(WAIT);
    let deadline = Instant::now() + WAIT;
    loop {
        let started = carried.run(&["server", "start"]);
        if started.code == Some(0) {
            break;
        }
        assert!(Instant::now() < deadline, "{started}");
        thread::sleep(Duration::from_millis(200));
    }
    node.await_text(carried, "node-terminal");
    let returned = Hub::observe(node.worker_pid());
    assert_ne!(returned.pid, worker.pid, "the node runs a new Worker");
    assert_eq!(
        node.host.exited(Duration::ZERO),
        None,
        "the node's Host kept running"
    );
    assert_eq!(bound_terminal(carried, &node.panel), node.terminal);
    returned
}

/// Waits until the Workbench no longer shows `panel`. The CLI answers a close once the Session
/// accepted it; the close ends only after the Worker that runs the Panel's terminal ended it, and a
/// Session stopped before then keeps the Panel, whose terminal its next start runs again.
fn await_closed(carried: &Carried, panel: &str) {
    let deadline = Instant::now() + WAIT;
    loop {
        let snapshot = carried.run(&["api", "snapshot"]);
        assert_eq!(snapshot.code, Some(0), "{snapshot}");
        let contexts = &snapshot.document["result"]["snapshot"]["terminalContexts"];
        assert!(contexts.is_array(), "{snapshot}");
        if !contexts.to_string().contains(panel) {
            return;
        }
        assert!(
            Instant::now() < deadline,
            "the Panel never closed: {contexts}"
        );
        thread::sleep(Duration::from_millis(200));
    }
}

/// Waits until this computer's Session saved what a crash must not lose: a checkpoint that names
/// each of `panels`, and a binding record that satisfies `names`. Each is saved apart, after its
/// own wait.
fn await_saved(carried: &Carried, panels: &[&str], names: impl Fn(&Value) -> bool) {
    let folder = carried.root.sessions().join("default");
    let deadline = Instant::now() + WAIT;
    loop {
        let checkpoint = newest_checkpoint(&folder);
        if panels.iter().all(|panel| checkpoint.contains(panel))
            && binding_record(carried).is_some_and(|record| names(&record))
        {
            return;
        }
        assert!(
            Instant::now() < deadline,
            "the checkpoint or binding record does not name the terminals"
        );
        thread::sleep(Duration::from_millis(200));
    }
}

/// This computer's Session's binding record, while it keeps one.
fn binding_record(carried: &Carried) -> Option<Value> {
    let bytes = PrivateCache::read_existing(
        &carried.root.sessions().join("default"),
        "bindings.json",
        orchbee_local_runtime::MAXIMUM_BINDING_RECORD_BYTES,
    )
    .ok()??;
    serde_json::from_slice(&bytes).ok()
}

/// The payload of the newest checkpoint frame in a Session's `folder`, or nothing before the first.
/// A frame is a five-byte magic, a little-endian generation and a digest before its payload.
fn newest_checkpoint(folder: &Path) -> String {
    const HEADER: usize = 45;
    [
        "checkpoint.json",
        "checkpoint.previous-1.json",
        "checkpoint.previous-2.json",
    ]
    .into_iter()
    .filter_map(|slot| {
        let bytes = fs::read(folder.join(slot)).ok()?;
        (bytes.len() > HEADER && bytes.starts_with(b"OBCK")).then(|| {
            (
                u64::from_le_bytes(bytes[5..13].try_into().unwrap()),
                String::from_utf8_lossy(&bytes[HEADER..]).into_owned(),
            )
        })
    })
    .max_by_key(|(generation, _)| *generation)
    .map(|(_, payload)| payload)
    .unwrap_or_default()
}

/// Whether `terminals`, entries of a binding record, name `terminal`.
fn names_terminal(terminals: &Value, terminal: &str) -> bool {
    terminals.as_array().is_some_and(|terminals| {
        terminals
            .iter()
            .any(|recorded| recorded["terminal_id"] == terminal)
    })
}

#[test]
fn a_disconnected_machine_refuses_its_terminals_and_its_node_returns_once_connected() {
    let carried = Carried::new("rn3-held-", false);
    let node = NodeWorkspace::create(&carried, "ping -n 300 127.0.0.1 >nul");
    let hub = Hub::observe(query_pid(&carried.endpoint()));
    let carrier = one_child(&hub, None);

    // A person disconnects the machine: its carrier ends, and the node's Worker with the link, while
    // the node's Host keeps the terminal running there.
    let disconnected = carried.run(&["machine", "disconnect", FIRST]);
    assert_eq!(disconnected.code, Some(0), "{disconnected}");
    carrier.wait_exit(WAIT);
    node.worker.wait_exit(WAIT);
    assert_eq!(
        node.host.exited(Duration::ZERO),
        None,
        "the node's Host kept running"
    );

    // The Server reaches the node again 1 second after the loss, and the hub refuses to connect the
    // machine for it. The claim concerns the Server's own schedule, so real time passes that
    // attempt: past it, the Server waits for the machine to come online.
    thread::sleep(Duration::from_secs(3));
    assert!(
        children(&hub).is_empty(),
        "the Server connected a disconnected machine"
    );
    // Meanwhile the Session's terminal runtime names the machine disconnected, by its saved label.
    let status = carried.run(&["status"]);
    assert_eq!(status.code, Some(0), "{status}");
    assert_eq!(
        status.document["result"]["terminalMachines"],
        json!([{"machine": FIRST, "label": "First", "state": "disconnected"}]),
        "{status}"
    );

    // A terminal created there is refused with how to connect the machine, and connects nothing.
    let split = carried.run(&["panel", "split", &node.panel, "--direction", "right"]);
    assert_ne!(split.code, Some(0), "{split}");
    assert_eq!(
        split.document["failure"]["details"]["reason"], "machine-disconnected",
        "{split}"
    );
    assert!(
        children(&hub).is_empty(),
        "a terminal created on a disconnected machine connected it"
    );

    // Closing the terminal's Panel takes effect at once, and its stop waits for the machine, so the
    // node is still reached once the machine connects to end the terminal its Host kept running.
    let closed = carried.run(&["panel", "close", &node.panel, "--confirm"]);
    assert_eq!(closed.code, Some(0), "{closed}");
    let listed = carried.run(&["terminal", "list"]);
    assert!(
        listed.document["result"]["terminals"]
            .as_array()
            .is_some_and(|terminals| terminals
                .iter()
                .all(|terminal| terminal["terminalId"] != node.terminal.as_str())),
        "{listed}"
    );

    // Connect brings the machine online, which ends that wait at once: the node begins a new
    // generation long before the 5 minutes the Server would otherwise wait, so the record shows the
    // return; a generation names its Worker only once that Worker starts. That Worker adopts the
    // Host the disconnect left running and ends the closed Panel's terminal there.
    let connected = carried.run(&["machine", "connect", FIRST]);
    assert_eq!(connected.code, Some(0), "{connected}");
    let deadline = Instant::now() + Duration::from_secs(15);
    while recorded_worker(&node.node).is_none_or(|worker| worker == node.worker.pid) {
        assert!(
            Instant::now() < deadline,
            "the node did not return once the machine connected"
        );
        thread::sleep(Duration::from_millis(200));
    }
    let returned = Hub::observe(node.worker_pid());
    // That return leaves the machine unnamed: its node keeps no terminal of the Session here.
    loop {
        let status = carried.run(&["status"]);
        assert_eq!(status.code, Some(0), "{status}");
        if status.document["result"]["terminalMachines"] == json!([]) {
            break;
        }
        assert!(
            Instant::now() < deadline,
            "the machine stayed named once its node returned: {status}"
        );
        thread::sleep(Duration::from_millis(200));
    }

    // The Session's stop ends the node's returned Worker and the Host it adopted, and the Server's
    // hold on the hub, which would otherwise start a hub again once the fixture ends this one.
    let stopped = carried.run(&["server", "stop", "--confirm"]);
    assert_eq!(stopped.code, Some(0), "{stopped}");
    node.host.wait_exit(WAIT);
    returned.wait_exit(WAIT);
    let started = carried.run(&["server", "start"]);
    assert_eq!(started.code, Some(0), "{started}");
}

#[test]
fn a_node_whose_host_ended_starts_its_terminal_there_again_in_a_fresh_presentation() {
    let carried = Carried::new("rn9-gone-", false);
    let node = NodeWorkspace::create_shell(&carried);
    let hub = Hub::observe(query_pid(&carried.endpoint()));
    let carrier = one_child(&hub, None);
    let command = create_workspace(
        &carried,
        Some(FIRST),
        &node.work,
        "ping -n 300 127.0.0.1 >nul",
    );
    let shown = presentation_of(&carried, &node.terminal);
    await_kept_output(&carried, "node-terminal");

    // A person disconnects the machine: its carrier ends, and the node's Worker with the link. The
    // machine then restarts, which ends the Host the disconnect left running.
    let disconnected = carried.run(&["machine", "disconnect", FIRST]);
    assert_eq!(disconnected.code, Some(0), "{disconnected}");
    carrier.wait_exit(WAIT);
    node.worker.wait_exit(WAIT);
    node.host.terminate_checked();
    node.host.wait_exit(WAIT);

    // Connect brings the node back. Its next Worker finds the Host gone, so a Worker with nothing to
    // adopt serves the node at once and starts the Panel's terminal there again with the program it
    // was created with, in the Workspace's folder, shown by a fresh Presentation in the same Panel
    // with the output a save kept. The terminal that ran a command is held ended instead.
    let connected = carried.run(&["machine", "connect", FIRST]);
    assert_eq!(connected.code, Some(0), "{connected}");
    let reopened = await_bound_terminal(&carried, &node.panel, Some(&node.terminal));
    assert_ne!(
        presentation_of(&carried, &reopened),
        shown,
        "a fresh Presentation shows the new terminal"
    );
    await_replayed(&carried, &reopened, "node-terminal");
    await_same_shell(&carried, &reopened);
    let held = carried.run(&["panel", "get", &command]);
    assert_eq!(
        held.document["result"]["panel"]["content"]["primaryPresentation"]["endedBeforeRestart"]["kind"],
        "unknown",
        "{held}"
    );
    let listed = carried.run(&["terminal", "list"]);
    assert!(
        listed.document["result"]["terminals"]
            .as_array()
            .is_some_and(|terminals| terminals
                .iter()
                .all(|terminal| terminal["terminalId"] != node.terminal.as_str())),
        "the ended terminal is gone: {listed}"
    );
    await_terminal_machines(&carried, &json!([]));
    let worker = Hub::observe(node.worker_pid());
    assert_ne!(worker.pid, node.worker.pid, "the node runs a new Worker");
    let reopened = NodeWorkspace {
        terminal: reopened,
        host: node_host(&worker, &node.node),
        ..node
    };
    end_with_nothing_on_the_node(&carried, &reopened, &worker);
}

/// A node's terminals are sampled as this computer's are, each sample one request to the node's
/// Worker: the folder a node terminal moved to becomes its Workspace's terminal folder.
#[test]
fn the_folder_a_node_terminal_moved_to_becomes_its_workspaces() {
    let carried = Carried::new("rn11-sample-", false);
    fs::create_dir_all(Path::new(&carried.fixture.path("work")).join("moved")).unwrap();
    let node = NodeWorkspace::create(&carried, "cd moved& ping -n 300 127.0.0.1 >nul");
    let deadline = Instant::now() + WAIT;
    loop {
        let snapshot = carried.run(&["api", "snapshot"]);
        assert_eq!(snapshot.code, Some(0), "{snapshot}");
        if snapshot.document["result"]["snapshot"]["navigation"]["workspaces"]
            .as_array()
            .is_some_and(|workspaces| {
                workspaces.iter().any(|workspace| {
                    workspace["terminalDirectory"]
                        .as_str()
                        .is_some_and(|folder| folder.ends_with(r"\work\moved"))
                })
            })
        {
            break;
        }
        assert!(Instant::now() < deadline, "{snapshot}");
        thread::sleep(Duration::from_millis(200));
    }
    end_with_nothing_on_the_node(&carried, &node, &node.worker);
}

/// A node's Host that ends on its own while the node's Keeper holds its terminal leaves the program
/// running there: the node's next Worker takes it back from that Keeper into a recovery Host, as a
/// local Session's replacement does, so the Panel goes on showing the same terminal, still
/// counting, held by the same Keeper. A Host offers `recovery`, and so gets a Keeper, only on the
/// product's ConPTY.
#[test]
#[ignore = "needs the product's ConPTY in ORCHBEE_TEST_CONPTY_DIR; run explicitly"]
fn a_node_host_that_ended_gives_its_program_back_from_the_nodes_keeper() {
    assert!(
        std::env::var_os("ORCHBEE_TEST_CONPTY_DIR").is_some(),
        "ORCHBEE_TEST_CONPTY_DIR must name a verified ConPTY bundle"
    );
    let carried = Carried::new("rn10-kept-", false);
    let node = NodeWorkspace::create(
        &carried,
        "for /l %i in (1,1,100000) do @(echo tick %i& ping -n 2 127.0.0.1 >nul)",
    );
    // The Keeper starts once the terminal's start is answered; a few counts later it holds the
    // terminal.
    let shown = await_count(&carried, &node.terminal, 3);
    let keeper = Hub::observe(
        recorded_process(&node.node, "keeper").expect("the node's record names its Keeper"),
    );

    // The Host ends as a crashed one does, and its Worker with it.
    node.host.terminate_checked();
    node.host.wait_exit(WAIT);
    node.worker.wait_exit(WAIT);

    // The node's next Worker recovers the terminal into a recovery Host, and it counts on.
    await_count(&carried, &node.terminal, shown + 1);
    assert_eq!(bound_terminal(&carried, &node.panel), node.terminal);
    assert_eq!(
        keeper.exited(Duration::ZERO),
        None,
        "the node's Keeper still runs"
    );
    let worker = Hub::observe(node.worker_pid());
    let recovered = NodeWorkspace {
        host: node_host(&worker, &node.node),
        ..node
    };
    end_with_nothing_on_the_node(&carried, &recovered, &worker);
    keeper.wait_exit(WAIT);
}

/// Reads `terminal`'s visible screen until the highest count a `tick` line shows is at least
/// `least`; answers that count.
fn await_count(carried: &Carried, terminal: &str, least: u64) -> u64 {
    let handle = session::terminal_handle(terminal);
    let deadline = Instant::now() + WAIT * 4;
    loop {
        let read = carried.run(&["terminal", "read", &handle, "--source", "visible"]);
        let count = read.document["result"]["content"]["text"]
            .as_str()
            .and_then(|screen| {
                screen
                    .lines()
                    .filter_map(|line| {
                        let rest = &line[line.find("tick ")? + "tick ".len()..];
                        let digits: String =
                            rest.chars().take_while(char::is_ascii_digit).collect();
                        digits.parse::<u64>().ok()
                    })
                    .max()
            });
        if let Some(count) = count.filter(|count| *count >= least) {
            return count;
        }
        assert!(
            Instant::now() < deadline,
            "the terminal did not count to {least}: {read}"
        );
        thread::sleep(Duration::from_millis(250));
    }
}

#[test]
fn a_session_stop_while_its_machine_is_disconnected_leaves_its_terminal_there_for_the_next_start() {
    let carried = Carried::new("rn8-stop-", false);
    let node = NodeWorkspace::create_shell(&carried);
    let hub = Hub::observe(query_pid(&carried.endpoint()));
    let carrier = one_child(&hub, None);

    // A person disconnects the machine: its carrier ends, and the node's Worker with the link, while
    // the node's Host keeps the terminal running there.
    let disconnected = carried.run(&["machine", "disconnect", FIRST]);
    assert_eq!(disconnected.code, Some(0), "{disconnected}");
    carrier.wait_exit(WAIT);
    node.worker.wait_exit(WAIT);
    assert_eq!(
        node.host.exited(Duration::ZERO),
        None,
        "the node's Host kept running"
    );
    let named = json!([{"machine": FIRST, "label": "First", "state": "disconnected"}]);
    await_terminal_machines(&carried, &named);

    // The Session stops while no Worker of the node serves, so its terminal there may still run:
    // the binding record keeps it as a stop for the next start, and nothing of this computer.
    let stopped = carried.run(&["server", "stop", "--confirm"]);
    assert_eq!(stopped.code, Some(0), "{stopped}");
    let record = binding_record(&carried).expect("the stop keeps the node's terminal");
    let kept = &record["extensions"]["nodes"][0];
    assert!(names_terminal(&kept["stops"], &node.terminal), "{record}");
    assert_eq!(kept["terminals"], json!([]), "{record}");
    assert_eq!(record["terminals"], json!([]), "{record}");

    // The next start reaches for the node to end it, and keeps the machine named while the
    // disconnect holds.
    let started = carried.run(&["server", "start"]);
    assert_eq!(started.code, Some(0), "{started}");
    await_terminal_machines(&carried, &named);

    // Connect brings the node back; its Worker adopts the Host the disconnect left running and
    // carries out the stop, which ends the terminal there and leaves the machine unnamed. It starts
    // the Panel's terminal again in that Host, as a new terminal of the same program.
    let connected = carried.run(&["machine", "connect", FIRST]);
    assert_eq!(connected.code, Some(0), "{connected}");
    await_terminal_machines(&carried, &json!([]));
    let reopened = await_bound_terminal(&carried, &node.panel, None);
    await_same_shell(&carried, &reopened);
    let worker = Hub::observe(node.worker_pid());
    assert_ne!(worker.pid, node.worker.pid, "the node runs a new Worker");
    assert_eq!(
        node.host.exited(Duration::ZERO),
        None,
        "the adopted Host runs the new terminal"
    );
    let reopened = NodeWorkspace {
        terminal: reopened,
        ..node
    };
    end_with_nothing_on_the_node(&carried, &reopened, &worker);
}

/// Waits until `orchbee status` names `machines` as the machines whose node serves none of the
/// Session's terminals there.
fn await_terminal_machines(carried: &Carried, machines: &Value) {
    let deadline = Instant::now() + WAIT;
    loop {
        let status = carried.run(&["status"]);
        assert_eq!(status.code, Some(0), "{status}");
        if &status.document["result"]["terminalMachines"] == machines {
            return;
        }
        assert!(Instant::now() < deadline, "{status}");
        thread::sleep(Duration::from_millis(200));
    }
}

/// A Workspace created in this computer's Session on `FIRST`'s node, whose one terminal printed
/// `node-terminal`.
struct NodeWorkspace {
    work: String,
    panel: String,
    terminal: String,
    /// The node's record folder.
    node: PathBuf,
    worker: Hub,
    host: Hub,
}

impl NodeWorkspace {
    /// Its terminal prints `node-terminal` and then runs `command`, all as one command line, which a
    /// restart never runs again.
    fn create(carried: &Carried, command: &str) -> Self {
        let script = format!("echo node-terminal& {command}");
        let created = Self::open(carried, &["/d", "/c", &script]);
        created.await_text(carried, "node-terminal");
        created
    }

    /// Its terminal is a shell given nothing to run, which a restart starts again, into which
    /// `node-terminal` was typed to be printed.
    fn create_shell(carried: &Carried) -> Self {
        let created = Self::open(carried, &["/d"]);
        // The caret keeps the typed line apart from what it prints.
        type_line(carried, &created.terminal, "echo node-^terminal");
        created.await_text(carried, "node-terminal");
        created
    }

    /// The Workspace whose terminal runs `cmd.exe` with `arguments`.
    fn open(carried: &Carried, arguments: &[&str]) -> Self {
        let connected = carried.run(&["machine", "connect", FIRST]);
        assert_eq!(connected.code, Some(0), "{connected}");
        let work = carried.fixture.path("work");
        fs::create_dir_all(&work).unwrap();
        let panel = open_workspace(carried, Some(FIRST), &work, arguments);

        // The node is named by this root's installation ID and the Session's ID, and its Worker
        // runs the terminal's Host.
        let version: Value = serde_json::from_slice(
            &fs::read(carried.root.internal().join("version.json")).unwrap(),
        )
        .unwrap();
        let installation = version["installation"].as_str().unwrap().to_owned();
        let sessions = carried.root.internal().join("nodes").join(&installation);
        let named: Vec<_> = fs::read_dir(&sessions)
            .unwrap()
            .map(|entry| entry.unwrap().path())
            .collect();
        let [node] = <[PathBuf; 1]>::try_from(named)
            .unwrap_or_else(|named| panic!("one node per Session: {named:?}"));
        let worker = Hub::observe(record_worker(&node));
        let host = node_host(&worker, &node);

        let terminal = bound_terminal(carried, &panel);
        Self {
            work,
            panel,
            terminal,
            node,
            worker,
            host,
        }
    }

    /// Reads the terminal's visible screen until it shows `text`.
    fn await_text(&self, carried: &Carried, text: &str) {
        await_terminal_text(carried, &self.terminal, text);
    }

    /// The process the node's record names as its Worker now.
    fn worker_pid(&self) -> u32 {
        record_worker(&self.node)
    }
}

/// Creates a Workspace in this computer's Session, `Remote` on `machine`'s node or else `Local` on
/// this computer, whose one terminal starts in `work` and runs `script` in `cmd.exe`; answers its
/// Panel.
fn create_workspace(carried: &Carried, machine: Option<&str>, work: &str, script: &str) -> String {
    open_workspace(carried, machine, work, &["/d", "/c", script])
}

/// Creates that Workspace with a terminal that runs `cmd.exe` with `arguments`; answers its Panel.
fn open_workspace(
    carried: &Carried,
    machine: Option<&str>,
    work: &str,
    arguments: &[&str],
) -> String {
    let shell = session::system_program("cmd.exe");
    let mut words = machine.map_or_else(Vec::new, |machine| vec!["--machine", machine]);
    words.extend([
        "workspace",
        "create",
        "--label",
        if machine.is_some() { "Remote" } else { "Local" },
        "--cwd",
        work,
        "--no-focus",
        "--exec",
        &shell,
    ]);
    words.extend(arguments.iter().flat_map(|argument| ["--arg", *argument]));
    let environment = carried.fixture.terminal_environment();
    words.extend(environment.iter().map(String::as_str));
    let created = carried.run(&words);
    assert_eq!(created.code, Some(0), "{created}");
    created.document["result"]["workspace"]["result"]["panelId"]
        .as_str()
        .unwrap_or_else(|| panic!("{created}"))
        .to_owned()
}

/// The terminal `panel` shows, as `terminal list` names it.
fn bound_terminal(carried: &Carried, panel: &str) -> String {
    let listed = carried.run(&["terminal", "list"]);
    listed.document["result"]["terminals"]
        .as_array()
        .and_then(|terminals| {
            terminals
                .iter()
                .find(|terminal| terminal["boundTo"]["panelId"] == panel)
        })
        .and_then(|terminal| terminal["terminalId"].as_str())
        .unwrap_or_else(|| panic!("{listed}"))
        .to_owned()
}

/// Waits until `panel` shows a terminal other than `not`, as `terminal list` names it; that
/// terminal.
fn await_bound_terminal(carried: &Carried, panel: &str, not: Option<&str>) -> String {
    let deadline = Instant::now() + WAIT * 2;
    loop {
        let listed = carried.run(&["terminal", "list"]);
        if let Some(terminal) = listed.document["result"]["terminals"]
            .as_array()
            .and_then(|terminals| {
                terminals
                    .iter()
                    .find(|terminal| terminal["boundTo"]["panelId"] == panel)
            })
            .and_then(|terminal| terminal["terminalId"].as_str())
            .filter(|terminal| Some(*terminal) != not)
        {
            return terminal.to_owned();
        }
        assert!(Instant::now() < deadline, "{listed}");
        thread::sleep(Duration::from_millis(200));
    }
}

/// Waits, past the 30 s periodic save, until a terminal's kept output holds `text`.
fn await_kept_output(carried: &Carried, text: &str) {
    let deadline = Instant::now() + Duration::from_secs(45);
    while !kept_output(carried).iter().any(|kept| {
        kept.windows(text.len())
            .any(|window| window == text.as_bytes())
    }) {
        assert!(Instant::now() < deadline, "no kept output holds {text}");
        thread::sleep(Duration::from_millis(250));
    }
}

/// The bytes of every kept terminal output file the fixture's Session wrote.
fn kept_output(carried: &Carried) -> Vec<Vec<u8>> {
    let mut kept = Vec::new();
    let mut directories = vec![PathBuf::from(carried.fixture.path(""))];
    while let Some(directory) = directories.pop() {
        let Ok(entries) = fs::read_dir(&directory) else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() {
                directories.push(path);
            } else if path.parent().and_then(Path::file_name) == Some("terminal-output".as_ref())
                && path.extension() == Some("bin".as_ref())
                && let Ok(bytes) = fs::read(&path)
            {
                kept.push(bytes);
            }
        }
    }
    kept
}

/// Waits until `terminal`'s recent output holds the output kept before, `text`, and the divider a
/// replay draws below it; without the bundled ConPTY the Host pushes both into history.
fn await_replayed(carried: &Carried, terminal: &str, text: &str) {
    let terminal = session::terminal_handle(terminal);
    let deadline = Instant::now() + WAIT * 3;
    loop {
        let read = carried.run(&["terminal", "read", &terminal, "--source", "recent"]);
        if read.document["result"]["content"]["text"]
            .as_str()
            .and_then(|recent| {
                recent
                    .find(text)
                    .zip(recent.find("Output before restart ("))
            })
            .is_some_and(|(kept, divider)| kept < divider)
        {
            return;
        }
        assert!(Instant::now() < deadline, "the terminal's output: {read}");
        thread::sleep(Duration::from_millis(200));
    }
}

/// The Presentation that shows `terminal`, as `terminal list` names it.
fn presentation_of(carried: &Carried, terminal: &str) -> String {
    let listed = carried.run(&["terminal", "list"]);
    listed.document["result"]["terminals"]
        .as_array()
        .and_then(|terminals| {
            terminals
                .iter()
                .find(|listed| listed["terminalId"] == terminal)
        })
        .and_then(|listed| listed["boundTo"]["presentationId"].as_str())
        .unwrap_or_else(|| panic!("{listed}"))
        .to_owned()
}

/// Types `line` into `terminal` and presses Enter.
fn type_line(carried: &Carried, terminal: &str, line: &str) {
    let terminal = session::terminal_handle(terminal);
    let typed = carried.run(&["terminal", "send", &terminal, "--text", line, "--enter"]);
    assert_eq!(typed.code, Some(0), "{typed}");
}

/// Waits until `terminal`, started again, answers what is typed as the program and in the folder a
/// Workspace of [`NodeWorkspace::create_shell`] was created with.
fn await_same_shell(carried: &Carried, terminal: &str) {
    await_terminal_text(carried, terminal, ">");
    type_line(carried, terminal, FOLDER_ECHO);
    await_terminal_text(carried, terminal, "reopened-work");
}

/// Reads `terminal`'s visible screen until it shows `text`.
fn await_terminal_text(carried: &Carried, terminal: &str, text: &str) {
    let terminal = session::terminal_handle(terminal);
    let deadline = Instant::now() + WAIT * 3;
    loop {
        let read = carried.run(&["terminal", "read", &terminal, "--source", "visible"]);
        if read.document["result"]["content"]["text"]
            .as_str()
            .is_some_and(|screen| screen.contains(text))
        {
            return;
        }
        assert!(Instant::now() < deadline, "the terminal's output: {read}");
        thread::sleep(Duration::from_millis(200));
    }
}

/// The Worker process a node's record names.
fn record_worker(node: &Path) -> u32 {
    recorded_worker(node).expect("the node's record names its Worker")
}

/// The Worker process a node's record names, or `None` while the generation it records has not
/// started its Worker yet.
fn recorded_worker(node: &Path) -> Option<u32> {
    recorded_process(node, "worker")
}

/// The process a node's record names in `role`: `worker`, `host` for the first Host slot, or
/// `keeper` for the first Keeper slot; `None` while it names none there.
fn recorded_process(node: &Path, role: &str) -> Option<u32> {
    let record: Value =
        serde_json::from_slice(&fs::read(node.join("session.json")).unwrap()).unwrap();
    record["processes"][role]["identity"]["pid"]
        .as_u64()
        .map(|pid| u32::try_from(pid).unwrap())
}

/// A real local runtime whose saved machine `FIRST`, named `user@host.invalid` with the remote
/// Session `far`, the hub carries through the stand-in: the Client under test as the far end, so no
/// `ssh` starts and nothing is contacted. The stand-in receives no `ORCHBEE_*` variable, so the far
/// Session runs in the data root's default runtime base, apart from the fixture's own Sessions.
struct Carried {
    fixture: session::Fixture,
    root: DataRoot,
    stand_in: PathBuf,
    /// Variables every command of this test sets, so a hub one starts carries them in its view.
    variables: Vec<(&'static str, OsString)>,
    /// The far computer's own profile, once the far end runs under one.
    far: Option<PathBuf>,
}

impl Carried {
    /// With `record`, the stand-in is a script that records its environment and then runs the
    /// Client.
    fn new(prefix: &'static str, record: bool) -> Self {
        assert!(
            !orchbee_local_runtime::is_release(),
            "a release build reads no stand-in and would run ssh"
        );
        let fixture = session::Fixture::new(prefix, &["standin"]);
        let root = DataRoot::resolve(fixture.state_environment()).unwrap();
        let client = Path::new(&fixture.path("cohort")).join(CohortArtifact::Client.file_name());
        let stand_in = if record {
            let script = PathBuf::from(fixture.path("standin/record.cmd"));
            fs::write(
                &script,
                format!(
                    "@echo off\r\nset > \"{}\"\r\n\"{}\" %*\r\n",
                    fixture.path("standin/environment.txt"),
                    client.display()
                ),
            )
            .unwrap();
            script
        } else {
            client
        };
        let document = json!({"version": 1, "revision": 1, "profiles": [{
            "id": FIRST, "label": "First",
            "connection": {"kind": "ssh", "target": "user@host.invalid"},
            "session": "far", "enabled": true, "remoteInstall": "manual"}]});
        PrivateCache::acquire(&root.state(), "machines")
            .unwrap()
            .replace("machines.json", &serde_json::to_vec(&document).unwrap())
            .unwrap();
        Self {
            fixture,
            root,
            stand_in,
            variables: Vec::new(),
            far: None,
        }
    }

    /// Makes the far end another computer that holds no Orchbee yet: the stand-in runs the real
    /// launch line, and a copy's command, under a profile of its own, whose store is that
    /// computer's. The fixture's cohort gains the shipped adapter capsule, as a development build
    /// stages it, so it is a release the hub can install. Returns the profile. Takes effect for a
    /// hub started afterwards.
    fn far_computer(&mut self) -> PathBuf {
        let cohort = PathBuf::from(self.fixture.path("cohort"));
        let capsule = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../crates/agent-integration-writer/agent-observation-adapters");
        copy_folder(&capsule, &cohort.join("agent-observation-adapters"));
        let declared: Value =
            serde_json::from_slice(&fs::read(capsule.join("capsule.json")).unwrap()).unwrap();
        let manifest = cohort.join("cohort.json");
        let mut document: Value = serde_json::from_slice(&fs::read(&manifest).unwrap()).unwrap();
        document["artifacts"]["agent-observation-adapters"] = declared["payloadSha256"].clone();
        fs::write(&manifest, serde_json::to_vec(&document).unwrap()).unwrap();
        let far = PathBuf::from(self.fixture.path("farcomputer"));
        for folder in ["home", "roaming", "local"] {
            fs::create_dir_all(far.join(folder)).unwrap();
        }
        let line = orchbee_workbench_client::application::machine_ssh::link_program(env!(
            "CARGO_PKG_VERSION"
        ));
        let encoded = line
            .split("-EncodedCommand ")
            .nth(1)
            .and_then(|rest| rest.split_whitespace().next())
            .unwrap();
        let script = PathBuf::from(self.fixture.path("standin\\computer.cmd"));
        // `ssh` hands the far end none of this side's askpass pairing, which would make every
        // Client the far end starts with arguments, such as an install's version check, a helper.
        let mut text = String::from(
            "@echo off\r\nset \"ORCHBEE_MACHINE_ASKPASS=\"\r\nset \"SSH_ASKPASS=\"\r\n\
            set \"SSH_ASKPASS_REQUIRE=\"\r\nset \"DISPLAY=\"\r\n",
        );
        for (name, folder) in [
            ("USERPROFILE", "home"),
            ("HOME", "home"),
            ("APPDATA", "roaming"),
            ("LOCALAPPDATA", "local"),
        ] {
            text.push_str(&format!(
                "set \"{name}={}\"\r\n",
                far.join(folder).display()
            ));
        }
        // `ssh` would run the launch line for `--machine-link`, and a copy's command as given.
        text.push_str(&format!(
            "if \"%~1\"==\"--machine-link\" goto link\r\n%*\r\nexit /b %errorlevel%\r\n\
            :link\r\n\"{}\" -NoLogo -NoProfile -NonInteractive -EncodedCommand {encoded}\r\n\
            exit /b %errorlevel%\r\n",
            session::system_program("WindowsPowerShell\\v1.0\\powershell.exe")
        ));
        fs::write(&script, text).unwrap();
        self.stand_in = script;
        self.far = Some(far.clone());
        far
    }

    /// Runs the far end through a script that sets `far` first, as a far machine whose own
    /// environment differs from this side's. Takes effect for a hub started afterwards.
    fn far_environment(&mut self, far: &[(&str, OsString)]) {
        let client =
            Path::new(&self.fixture.path("cohort")).join(CohortArtifact::Client.file_name());
        let script = PathBuf::from(self.fixture.path("standin/far.cmd"));
        let mut text = String::from("@echo off\r\n");
        for (name, value) in far {
            text.push_str(&format!("set \"{name}={}\"\r\n", value.to_string_lossy()));
        }
        text.push_str(&format!("\"{}\" %*\r\n", client.display()));
        fs::write(&script, text).unwrap();
        self.stand_in = script;
    }

    /// The CLI under test with the stand-in set, so a hub it starts runs no `ssh`.
    fn command(&self, words: &[&str]) -> Command {
        let mut command = self.fixture.command(words);
        command
            .env(STAND_IN, &self.stand_in)
            .env("ORCHBEE_MACHINE_HUB_EXPIRY_MS", "120000")
            .envs(self.variables.iter().map(|(name, value)| (name, value)));
        command
    }

    fn run(&self, words: &[&str]) -> session::Run {
        let started = Instant::now();
        let output = self.command(words).arg("--format=json").output().unwrap();
        session::Run {
            words: words.join(" "),
            code: output.status.code(),
            elapsed: started.elapsed(),
            document: serde_json::from_slice(&output.stdout).unwrap_or_default(),
            stderr: String::from_utf8_lossy(&output.stderr).into_owned(),
        }
    }

    fn state(&self) -> State {
        State::parse(&self.command(&["--machine-hub-state"]).output().unwrap())
    }

    fn endpoint(&self) -> PathBuf {
        machine_hub_endpoint(&self.root).unwrap()
    }

    /// Starts the far Session through a link helper's `ensure-session`, with the rights the far
    /// end serves with. On an elevated run the helper relaunches with a standard token, which
    /// cannot open a Session this test starts: that Session's endpoint carries the run's High
    /// label, so its stream would be reset `unavailable`.
    fn start_far_session(&self) {
        let mut helper = self
            .fixture
            .command(&["--machine-link"])
            .env_remove("ORCHBEE_RUNTIME_BASE")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .unwrap();
        let mut input = helper.stdin.take().unwrap();
        let mut output = helper.stdout.take().unwrap();
        let offer = Offer::local(
            ConnectionKind::MachineLink,
            ProductVersion::new(env!("CARGO_PKG_VERSION")).unwrap(),
            Build::default(),
            orchbee_local_runtime::environment_name(),
        );
        input
            .write_all(&encode_initiator_frame(&InitiatorMessage::Offer(offer)).unwrap())
            .unwrap();
        let AcceptorMessage::Answer(answer) = read_acceptor_message(&mut output).unwrap() else {
            panic!("the helper answers the offer");
        };
        let mut connection = Connection::<link::Link>::initiator();
        connection.set_gates(Gates::of(&answer.capabilities));
        // The helper's frames arrive on a thread of their own, so each wait below has a bound.
        let (frames, received) = mpsc::channel();
        let reader = thread::spawn(move || {
            let mut decoder = FrameDecoder::new();
            let mut buffer = vec![0; 65536];
            while let Ok(read) = output.read(&mut buffer)
                && read > 0
            {
                let mut offset = 0;
                while offset < read {
                    let (consumed, frame) = decoder
                        .decode(&buffer[offset..read])
                        .expect("the helper writes only OBMX frames");
                    offset += consumed;
                    if let Some(frame) = frame
                        && frames.send(frame).is_err()
                    {
                        return;
                    }
                }
            }
        });
        let deadline = Instant::now() + START;
        let mut start = None;
        let outcome = loop {
            while let Some(frame) = connection.poll_transmit() {
                input.write_all(&frame.encode()).unwrap();
            }
            let frame = received
                .recv_timeout(deadline.saturating_duration_since(Instant::now()))
                .expect("the helper starts the far Session within its bound");
            let delivery = connection
                .receive(&frame)
                .expect("the helper keeps the contract")
                .delivery;
            match delivery {
                // As a hub does, the start is asked for once the helper's facts arrive.
                Some(Delivery::Message(Message::Event {
                    event: link::Event::Facts(_),
                    ..
                })) if start.is_none() => {
                    let channel = link::Channel::EnsureSession {
                        session: SessionName::new("far").unwrap(),
                    };
                    start = Some(connection.open(channel).unwrap());
                }
                Some(Delivery::Close {
                    channel, outcome, ..
                }) if Some(channel) == start => break outcome,
                Some(Delivery::Reset {
                    channel, reason, ..
                }) if Some(channel) == start => panic!("the helper reset the start: {reason:?}"),
                _ => {}
            }
        };
        assert_eq!(outcome, link::Outcome::Ready { started: true });
        // Its input closing ends the link; the Session it started keeps running.
        drop(input);
        let deadline = Instant::now() + WAIT;
        let status = loop {
            if let Some(status) = helper.try_wait().unwrap() {
                break status;
            }
            assert!(Instant::now() < deadline, "the helper did not exit");
            thread::sleep(Duration::from_millis(20));
        };
        assert!(status.success(), "{status}");
        reader.join().unwrap();
    }
}

impl Drop for Carried {
    fn drop(&mut self) {
        self.quiesce();
    }
}

impl Carried {
    /// Ends the hub and the far Session. The hub runs from the fixture's cohort and the far Session
    /// lives in its root, so both end before the fixture stops its own Sessions and removes the
    /// root.
    fn quiesce(&self) {
        let endpoint = self.endpoint();
        if orchbee_local_ipc::endpoint_exists(&endpoint).unwrap_or(false)
            && let Ok(AcceptorMessage::QueryResult(result)) = request(&endpoint, RequestKind::Query)
            && let Some(process) = result.processes().first()
            && let Ok(hub) =
                HPROCESS::OpenProcess(co::PROCESS::SYNCHRONIZE, false, process.pid.get())
        {
            let _ = request(&endpoint, RequestKind::Exit);
            let _ = hub.WaitForSingleObject(Some(u32::try_from(WAIT.as_millis()).unwrap()));
        }
        let _ = self
            .fixture
            .command(&["server", "stop", "--confirm", "--session", "far"])
            .env_remove("ORCHBEE_RUNTIME_BASE")
            .output();
        // A far computer's Session lives in its own profile.
        if let Some(far) = &self.far {
            let _ = self
                .fixture
                .command(&["server", "stop", "--confirm", "--session", "far"])
                .env_remove("ORCHBEE_RUNTIME_BASE")
                .env("USERPROFILE", far.join("home"))
                .env("HOME", far.join("home"))
                .env("APPDATA", far.join("roaming"))
                .env("LOCALAPPDATA", far.join("local"))
                .output();
        }
    }
}

/// Copies every file below `from` to the same place below `to`.
fn copy_folder(from: &Path, to: &Path) {
    fs::create_dir_all(to).unwrap();
    for entry in fs::read_dir(from).unwrap() {
        let entry = entry.unwrap();
        let target = to.join(entry.file_name());
        if entry.file_type().unwrap().is_dir() {
            copy_folder(&entry.path(), &target);
        } else {
            fs::copy(entry.path(), target).unwrap();
        }
    }
}

/// The live processes `hub` started: those whose parent id is the hub's and which started after
/// it, so a process whose earlier parent had the same id never counts.
fn children(hub: &Hub) -> Vec<Hub> {
    let mut list = HPROCESSLIST::CreateToolhelp32Snapshot(co::TH32CS::SNAPPROCESS, None).unwrap();
    let ids: Vec<u32> = list
        .iter_processes()
        .filter_map(Result::ok)
        .filter(|entry| entry.th32ParentProcessID == hub.pid)
        .map(|entry| entry.th32ProcessID)
        .collect();
    ids.into_iter()
        .filter_map(|pid| {
            let process = HPROCESS::OpenProcess(
                co::PROCESS::QUERY_LIMITED_INFORMATION
                    | co::PROCESS::SYNCHRONIZE
                    | co::PROCESS::TERMINATE,
                false,
                pid,
            )
            .ok()?;
            let created = creation(&process);
            let child = Hub {
                pid,
                process,
                created,
            };
            (created >= hub.created && child.exited(Duration::ZERO).is_none()).then_some(child)
        })
        .collect()
}

/// The one live child of `hub`, other than `old`, once it has exactly one.
fn one_child(hub: &Hub, old: Option<u32>) -> Hub {
    let deadline = Instant::now() + WAIT;
    loop {
        let mut live = children(hub);
        if live.len() == 1 && Some(live[0].pid) != old {
            return live.remove(0);
        }
        assert!(
            Instant::now() < deadline,
            "the hub has {} live children",
            live.len()
        );
        thread::sleep(Duration::from_millis(100));
    }
}

/// The one live child of `hub` that is not among `known`, once it has exactly one.
fn another_child(hub: &Hub, known: &[u32]) -> Hub {
    let deadline = Instant::now() + WAIT;
    loop {
        let mut live: Vec<Hub> = children(hub)
            .into_iter()
            .filter(|child| !known.contains(&child.pid))
            .collect();
        if live.len() == 1 {
            return live.remove(0);
        }
        assert!(
            Instant::now() < deadline,
            "the hub has {} new live children",
            live.len()
        );
        thread::sleep(Duration::from_millis(100));
    }
}

/// A scratch data root with its own staged client, whose hub the test ends before the root goes.
struct Scratch {
    root: PathBuf,
    expiry: &'static str,
}

impl Scratch {
    fn new(prefix: &str, expiry: &'static str) -> Self {
        let mut nonce = [0; 8];
        getrandom::fill(&mut nonce).unwrap();
        let root = std::env::temp_dir().join(format!("{prefix}{:016x}", u64::from_le_bytes(nonce)));
        for folder in ["cohort", "home", "profile", "local", "roaming"] {
            fs::create_dir_all(root.join(folder)).unwrap();
        }
        fs::copy(
            env!("CARGO_BIN_EXE_orchbee"),
            root.join("cohort").join(CohortArtifact::Client.file_name()),
        )
        .unwrap();
        Self { root, expiry }
    }

    fn home(&self) -> PathBuf {
        self.root.join("home")
    }

    fn data_root(&self) -> DataRoot {
        self.resolved().unwrap()
    }

    /// The data root without panicking, for the drop.
    fn resolved(&self) -> Option<DataRoot> {
        let home = self.home().into_os_string();
        DataRoot::resolve(|name| (name == "ORCHBEE_HOME").then(|| home.clone())).ok()
    }

    fn endpoint(&self) -> PathBuf {
        machine_hub_endpoint(&self.data_root()).unwrap()
    }

    fn printer(&self) -> Command {
        self.client("--machine-hub-state")
    }

    /// The staged client's `entry` in this root only.
    fn client(&self, entry: &str) -> Command {
        let mut command = Command::new(
            self.root
                .join("cohort")
                .join(CohortArtifact::Client.file_name()),
        );
        // No `ORCHBEE_*` variable of the shell that runs Cargo reaches the hub.
        for (name, _) in std::env::vars_os() {
            if name
                .to_str()
                .and_then(|name| name.get(.."ORCHBEE_".len()))
                .is_some_and(|prefix| prefix.eq_ignore_ascii_case("ORCHBEE_"))
            {
                command.env_remove(name);
            }
        }
        command
            .arg(entry)
            // Every hub of these roots runs a stand-in that exits at once, so no test can run `ssh`.
            .env(STAND_IN, session::system_program("where.exe"))
            .env("ORCHBEE_HOME", self.home())
            .env("USERPROFILE", self.root.join("profile"))
            .env("HOME", self.root.join("profile"))
            .env("APPDATA", self.root.join("roaming"))
            .env("LOCALAPPDATA", self.root.join("local"))
            .env("LC_ALL", "en-US")
            .current_dir(&self.root)
            .stdin(Stdio::null())
            .env("ORCHBEE_MACHINE_HUB_EXPIRY_MS", self.expiry);
        command
    }

    fn print(&self) -> State {
        State::parse(&self.printer().output().unwrap())
    }

    fn query_pid(&self) -> u32 {
        query_pid(&self.endpoint())
    }

    fn exit_hub(&self) {
        exit_hub(&self.endpoint());
    }

    /// Writes `machines.json` at `revision` with two `user@host.invalid` machines, the first
    /// enabled as `first_enabled` says and the second disabled.
    fn write_catalog(&self, revision: u64, first_enabled: bool) {
        let profile = |id: &str, label: &str, enabled: bool| {
            json!({"id": id, "label": label,
                "connection": {"kind": "ssh", "target": "user@host.invalid"},
                "session": "default", "enabled": enabled, "remoteInstall": "manual"})
        };
        let document = json!({"version": 1, "revision": revision, "profiles": [
            profile(FIRST, "First", first_enabled),
            profile(SECOND, "Second", false),
        ]});
        let mut cache = PrivateCache::acquire(&self.data_root().state(), "machines").unwrap();
        cache
            .replace("machines.json", &serde_json::to_vec(&document).unwrap())
            .unwrap();
    }

    /// Writes Session `session`'s own `machines.json` at `revision` with the one enabled
    /// `user@host.invalid` machine `id`.
    fn write_session_catalog(&self, session: &str, revision: u64, id: &str) {
        let document = json!({"version": 1, "revision": revision, "profiles": [
            {"id": id, "label": "Work",
                "connection": {"kind": "ssh", "target": "user@host.invalid"},
                "session": "default", "enabled": true, "remoteInstall": "manual"},
        ]});
        let folder = self.data_root().sessions().join(session);
        let mut cache = PrivateCache::acquire(&folder, "machines").unwrap();
        cache
            .replace("machines.json", &serde_json::to_vec(&document).unwrap())
            .unwrap();
    }
}

impl Drop for Scratch {
    fn drop(&mut self) {
        let endpoint = self
            .resolved()
            .and_then(|root| machine_hub_endpoint(&root).ok());
        let deadline = Instant::now() + WAIT;
        loop {
            // A hub of this root runs from the staged client, so the root cannot go while one runs,
            // and one a failed client started may bind after the first look.
            if let Some(endpoint) = &endpoint
                && orchbee_local_ipc::endpoint_exists(endpoint).unwrap_or(false)
            {
                let _ = request(endpoint, RequestKind::Exit);
            }
            let Err(error) = fs::remove_dir_all(&self.root) else {
                return;
            };
            if Instant::now() >= deadline {
                if !thread::panicking() {
                    panic!("remove {}: {error}", self.root.display());
                }
                return;
            }
            thread::sleep(Duration::from_millis(100));
        }
    }
}

/// Ends the fixture's hub before the fixture stops its Sessions and removes its root.
struct HubGuard {
    endpoint: PathBuf,
    hub: Hub,
}

impl Drop for HubGuard {
    fn drop(&mut self) {
        let _ = request(&self.endpoint, RequestKind::Exit);
        if self.hub.exited(WAIT).is_none() && !thread::panicking() {
            panic!("hub {} did not exit", self.hub.pid);
        }
    }
}

/// One `attached` or `reattached` line of the hold entry.
#[derive(Debug)]
struct Attachment {
    pid: u32,
    state: String,
}

/// The lines `output` prints, as they arrive.
fn lines(output: ChildStdout) -> mpsc::Receiver<String> {
    let (sender, receiver) = mpsc::channel();
    thread::spawn(move || {
        for line in BufReader::new(output).lines() {
            let Ok(line) = line else { return };
            if sender.send(line).is_err() {
                return;
            }
        }
    });
    receiver
}

/// The next line that begins with `word`, skipping events.
fn attachment(lines: &mpsc::Receiver<String>, word: &str) -> Attachment {
    let deadline = Instant::now() + WAIT;
    loop {
        let line = lines
            .recv_timeout(deadline.saturating_duration_since(Instant::now()))
            .unwrap_or_else(|_| panic!("no {word} line within {WAIT:?}"));
        let fields: Vec<&str> = line.split(' ').collect();
        if let [first, pid, _starts, state] = fields[..]
            && first == word
        {
            return Attachment {
                pid: pid.parse().unwrap(),
                state: state.to_owned(),
            };
        }
    }
}

/// What the state printer printed.
#[derive(Debug)]
struct State {
    hub: String,
    pid: u32,
    revision: u64,
    machines: Vec<(String, String)>,
}

impl State {
    fn parse(output: &Output) -> Self {
        let stdout = String::from_utf8_lossy(&output.stdout);
        assert!(
            output.status.success(),
            "the printer failed: {:?} {stdout} {}",
            output.status.code(),
            String::from_utf8_lossy(&output.stderr)
        );
        let field = |name: &str| {
            stdout
                .lines()
                .find_map(|line| line.strip_prefix(name))
                .unwrap_or_else(|| panic!("no {name} in {stdout}"))
                .to_owned()
        };
        Self {
            hub: field("Machine hub: "),
            pid: field("Process ID: ").parse().unwrap(),
            revision: field("Catalog revision: ").parse().unwrap(),
            machines: stdout
                .lines()
                .filter_map(|line| line.split_once("  "))
                .map(|(id, state)| (id.to_owned(), state.to_owned()))
                .collect(),
        }
    }
}

/// A process this test observes through its own handle, so a later process with the same id can
/// never be mistaken for it: a hub, a carrier child, or a node's Worker.
struct Hub {
    pid: u32,
    process: CloseHandleGuard<HPROCESS>,
    created: u64,
}

impl Hub {
    fn observe(pid: u32) -> Self {
        let process = HPROCESS::OpenProcess(
            co::PROCESS::QUERY_LIMITED_INFORMATION
                | co::PROCESS::SYNCHRONIZE
                | co::PROCESS::TERMINATE,
            false,
            pid,
        )
        .unwrap();
        let created = creation(&process);
        Self {
            pid,
            process,
            created,
        }
    }

    fn image(&self) -> String {
        self.process
            .QueryFullProcessImageName(co::PROCESS_NAME::WIN32)
            .unwrap()
    }

    /// Terminates the hub after checking that the id still names the process observed, by its
    /// creation time through a fresh handle.
    fn terminate_checked(&self) {
        let fresh =
            HPROCESS::OpenProcess(co::PROCESS::QUERY_LIMITED_INFORMATION, false, self.pid).unwrap();
        assert_eq!(
            creation(&fresh),
            self.created,
            "process {} was replaced",
            self.pid
        );
        self.process.TerminateProcess(1).unwrap();
    }

    /// Waits for the hub to exit and returns its status.
    fn wait_exit(&self, bound: Duration) -> u32 {
        self.exited(bound)
            .unwrap_or_else(|| panic!("hub {} did not exit within {bound:?}", self.pid))
    }

    fn exited(&self, bound: Duration) -> Option<u32> {
        let waited = self
            .process
            .WaitForSingleObject(Some(u32::try_from(bound.as_millis()).unwrap_or(u32::MAX)))
            .ok()?;
        (waited == co::WAIT::OBJECT_0)
            .then(|| self.process.GetExitCodeProcess().ok())
            .flatten()
    }
}

/// The Terminal Host the live node Worker `worker` started, which the node's record at `node` names
/// in its first slot: a Host process whose parent is that Worker and which started after it, and
/// not the Keeper the Worker starts beside it on the product's ConPTY.
fn node_host(worker: &Hub, node: &Path) -> Hub {
    let recorded = recorded_process(node, "host").expect("the node's record names its Host");
    let mut list = HPROCESSLIST::CreateToolhelp32Snapshot(co::TH32CS::SNAPPROCESS, None).unwrap();
    let hosts: Vec<Hub> = list
        .iter_processes()
        .filter_map(Result::ok)
        .filter(|entry| {
            entry.th32ProcessID == recorded
                && entry.th32ParentProcessID == worker.pid
                && entry
                    .szExeFile()
                    .to_ascii_lowercase()
                    .ends_with("terminal-host.exe")
        })
        .map(|entry| Hub::observe(entry.th32ProcessID))
        .filter(|host| host.created >= worker.created)
        .collect();
    let [host] = <[Hub; 1]>::try_from(hosts).unwrap_or_else(|_| {
        panic!(
            "the node's Worker {} did not start its recorded Host {recorded}",
            worker.pid
        )
    });
    host
}

fn creation(process: &HPROCESS) -> u64 {
    let (created, ..) = process.GetProcessTimes().unwrap();
    (u64::from(created.dwHighDateTime) << 32) | u64::from(created.dwLowDateTime)
}

fn wall_now() -> u64 {
    u64::try_from(
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_millis(),
    )
    .unwrap()
}

fn machine(id: &str) -> MachineId {
    MachineId::new(id.to_owned()).unwrap()
}

fn request(endpoint: &Path, kind: RequestKind) -> io::Result<AcceptorMessage> {
    let mut stream = LocalStream::connect_before(endpoint, Instant::now() + WAIT)?;
    stream.set_read_timeout(Some(WAIT))?;
    let message = InitiatorMessage::Request(ControlRequest {
        kind,
        environment: orchbee_local_runtime::environment_name(),
        extensions: Extensions::new(),
    });
    stream.write_all(&encode_initiator_frame(&message).unwrap())?;
    read_acceptor_message(&mut stream).map_err(io::Error::other)
}

fn query_pid(endpoint: &Path) -> u32 {
    match request(endpoint, RequestKind::Query).unwrap() {
        AcceptorMessage::QueryResult(result) => result.processes()[0].pid.get(),
        other => panic!("query answered {other:?}"),
    }
}

fn exit_hub(endpoint: &Path) {
    assert!(matches!(
        request(endpoint, RequestKind::Exit).unwrap(),
        AcceptorMessage::ExitResult(_)
    ));
}

/// What a request was answered with.
#[derive(Debug, PartialEq)]
enum Answer {
    Reply(Reply),
    Unsupported,
}

/// A `machine-hub` client speaking the codec on the hub's endpoint.
struct Client {
    stream: LocalStream,
    connection: Connection<hub::Hub>,
    decoder: FrameDecoder,
    deliveries: Vec<Delivery<hub::Hub>>,
    ended: bool,
}

impl Client {
    fn connect(endpoint: &Path) -> Self {
        Self::admitted(endpoint).expect("the hub answered capacity")
    }

    /// Connects and offers `machine-hub`; `None` when the hub answers `capacity`.
    fn admitted(endpoint: &Path) -> Option<Self> {
        let mut stream = LocalStream::connect_before(endpoint, Instant::now() + WAIT).unwrap();
        stream.set_read_timeout(Some(WAIT)).unwrap();
        let mut offer = Offer::local(
            ConnectionKind::MachineHub,
            ProductVersion::new(env!("CARGO_PKG_VERSION")).unwrap(),
            Build::default(),
            orchbee_local_runtime::environment_name(),
        );
        // A test build's hub client offers `tcp`, as pages are live there.
        offer.capabilities = offer
            .capabilities
            .with(CapabilityName::new(TCP).unwrap())
            .unwrap();
        stream
            .write_all(&encode_initiator_frame(&InitiatorMessage::Offer(offer)).unwrap())
            .unwrap();
        match read_acceptor_message(&mut stream).unwrap() {
            AcceptorMessage::Answer(_) => {}
            AcceptorMessage::Rejection(rejection)
                if rejection.reason == RejectionReason::Capacity =>
            {
                return None;
            }
            other => panic!("the offer was answered {other:?}"),
        }
        stream
            .set_read_timeout(Some(Duration::from_millis(50)))
            .unwrap();
        Some(Self {
            stream,
            connection: Connection::<hub::Hub>::initiator(),
            decoder: FrameDecoder::new(),
            deliveries: Vec::new(),
            ended: false,
        })
    }

    fn flush(&mut self) {
        while let Some(frame) = self.connection.poll_transmit() {
            (&self.stream).write_all(&frame.encode()).unwrap();
        }
    }

    fn send(&mut self, request: Request) -> Id {
        let id = self.connection.request(request).unwrap();
        self.flush();
        id
    }

    fn open(&mut self, channel: Channel) -> u32 {
        let channel = self.connection.open(channel).unwrap();
        self.flush();
        channel
    }

    /// Sends `attach` and returns the state its reply carries.
    fn attach(&mut self, presence: bool, watch: bool) -> HubState {
        self.attach_as(None, presence, watch)
    }

    /// Sends `attach` naming `session` and returns the state its reply carries.
    fn attach_as(&mut self, session: Option<&str>, presence: bool, watch: bool) -> HubState {
        let id = self.send(Request::Attach(Attach {
            presence,
            asks: false,
            watch,
            session: session.map(|session| SessionName::new(session.to_owned()).unwrap()),
        }));
        match self.answer(WAIT, id) {
            Answer::Reply(Reply::Attach(AttachOutcome::Attached { hub })) => hub,
            other => panic!("attach answered {other:?}"),
        }
    }

    /// Reads until `deadline` or the end, keeping every delivery.
    fn pump_until(&mut self, deadline: Instant) {
        let mut buffer = [0; 16 * 1024];
        while !self.ended && Instant::now() < deadline {
            let read = match (&self.stream).read(&mut buffer) {
                Ok(read) => read,
                Err(error)
                    if matches!(
                        error.kind(),
                        io::ErrorKind::TimedOut | io::ErrorKind::WouldBlock
                    ) =>
                {
                    return;
                }
                Err(_) => 0,
            };
            if read == 0 {
                self.ended = true;
                return;
            }
            let mut offset = 0;
            while offset < read {
                let (consumed, frame) = self.decoder.decode(&buffer[offset..read]).unwrap();
                offset += consumed;
                if let Some(frame) = frame {
                    let receipt = self.connection.receive(&frame).unwrap();
                    self.deliveries.extend(receipt.delivery);
                }
                if consumed == 0 {
                    break;
                }
            }
            self.flush();
        }
    }

    fn until<T>(
        &mut self,
        bound: Duration,
        what: &str,
        mut found: impl FnMut(&mut Self) -> Option<T>,
    ) -> T {
        let deadline = Instant::now() + bound;
        loop {
            if let Some(value) = found(self) {
                return value;
            }
            assert!(Instant::now() < deadline, "no {what} within {bound:?}");
            self.pump_until(deadline);
        }
    }

    /// Removes and returns the first delivery `pick` accepts.
    fn take<T>(&mut self, mut pick: impl FnMut(&Delivery<hub::Hub>) -> Option<T>) -> Option<T> {
        let (index, value) = self
            .deliveries
            .iter()
            .enumerate()
            .find_map(|(index, delivery)| pick(delivery).map(|value| (index, value)))?;
        self.deliveries.remove(index);
        Some(value)
    }

    fn answer(&mut self, bound: Duration, id: Id) -> Answer {
        self.until(bound, "answer", |client| {
            client.take(|delivery| match delivery {
                Delivery::Message(Message::Reply {
                    id: answered,
                    reply,
                    ..
                }) if *answered == id => Some(Answer::Reply(reply.clone())),
                Delivery::Message(Message::Unsupported { id: answered, .. }) if *answered == id => {
                    Some(Answer::Unsupported)
                }
                _ => None,
            })
        })
    }

    fn hub_event(&mut self, accept: impl Fn(&HubState) -> bool) -> Option<HubState> {
        self.take(|delivery| match delivery {
            Delivery::Message(Message::Event {
                event: Event::Hub(state),
                ..
            }) if accept(state) => Some(*state),
            _ => None,
        })
    }

    fn machine_state(&mut self, bound: Duration, id: &str) -> MachineState {
        self.until(bound, "machine", |client| {
            client.take(|delivery| match delivery {
                Delivery::Message(Message::Event {
                    event: Event::Machine(event),
                    ..
                }) if event.machine.as_str() == id => Some(event.state.clone()),
                _ => None,
            })
        })
    }

    fn bye(&mut self) -> Option<ByeReason> {
        self.take(|delivery| match delivery {
            Delivery::Message(Message::Bye { reason, .. }) => Some(*reason),
            _ => None,
        })
    }
}

//! Remembered answers through real processes: the askpass helper reads the store of this test
//! build's environment, which the tests write with test words only, under Machine ids no other test
//! or test process uses. A silent attempt with the right remembered answer reaches `online` without
//! a question; a remembered answer the fake `ssh` refuses is tried once, deleted, and followed by
//! the claimant's question marked `remembered: rejected`; with nobody to ask the attempt ends
//! `remembered-rejected`; removing the Machine deletes its items. A server that drops the
//! connection after the remembered answer receives it once however often the hub retries; an `ssh`
//! older than OpenSSH 8.5 is never given one; a second key's passphrase question deletes nothing;
//! a connection the server closed while a person had the question ends the login as no refusal
//! and deletes nothing. The store items are deleted on every path.

use super::*;
use orchbee_workbench_client::application::machine_credentials::{
    Item, SecretKind, Store, readable_label,
};

/// This module's Machines, one per test, by the last digit of [`id`].
const MINE: u8 = 2;
const DROPPED: u8 = 3;
const OLD_SSH: u8 = 4;
const TWO_KEYS: u8 = 5;
const VANISHED: u8 = 6;

/// The id of this module's Machine `test` in this process: the store is shared by every test and
/// every checkout testing at once, so no other test or run may name it.
fn id(test: u8) -> String {
    format!("2e4e4be4{:08x}e4be4e4be4e4be4{test:x}", std::process::id())
}

/// One kind's item of a Machine of this module, deleted, with the other kind's item, before and
/// after the test.
struct Remembered(Item, String);

impl Remembered {
    fn new() -> Self {
        Self::of(MINE, SecretKind::Password)
    }

    fn of(test: u8, kind: SecretKind) -> Self {
        let id = id(test);
        let remembered = Self(Item::new(machine(&id), kind), id);
        remembered.clear();
        remembered
    }

    fn write(&self, word: &str) {
        Store::select()
            .write(&self.0, word.as_bytes(), &readable_label("test machine"))
            .unwrap();
    }

    fn held(&self) -> bool {
        Store::select().read(&self.0).unwrap().is_some()
    }

    /// Waits until the hub's deletion has run.
    fn gone(&self) -> bool {
        let deadline = Instant::now() + WAIT;
        while Instant::now() < deadline {
            if !self.held() {
                return true;
            }
            thread::sleep(Duration::from_millis(50));
        }
        false
    }

    fn clear(&self) {
        let _forgotten = Store::select().forget(&machine(&self.1));
    }
}

impl Drop for Remembered {
    fn drop(&mut self) {
        self.clear();
    }
}

/// Makes `MINE` the only Machine of `default`, for the hub that starts next.
fn adopt(carried: &Carried) {
    adopt_as(carried, &id(MINE));
}

/// Makes `id` the only Machine of `default`, the Session these tests' clients and commands use,
/// for the hub that starts next. It goes in that Session's own catalog: the copy in
/// `internal/state/` is also the catalog of the fixture's `host` Session, which `session create`
/// did not make, so a Machine there stays saved, with its answers, after `default` removes it.
fn adopt_as(carried: &Carried, id: &str) {
    exit_hub(&carried.endpoint());
    let document = json!({"version": 1, "revision": 2, "profiles": [{
        "id": id, "label": "Mine",
        "connection": {"kind": "ssh", "target": "user@host.invalid"},
        "session": "far", "enabled": true, "remoteInstall": "manual"}]});
    PrivateCache::acquire(&carried.root.sessions().join("default"), "machines")
        .unwrap()
        .replace("machines.json", &serde_json::to_vec(&document).unwrap())
        .unwrap();
}

/// A client that holds the hub, so it attempts the kept Machine by itself, and watches it until
/// its state reads as `until` says.
fn keep_until(carried: &Carried, until: impl Fn(&MachineState) -> bool) -> (Client, MachineState) {
    keep_until_as(carried, &id(MINE), until)
}

/// [`keep_until`] for the Machine `id`.
fn keep_until_as(
    carried: &Carried,
    id: &str,
    until: impl Fn(&MachineState) -> bool,
) -> (Client, MachineState) {
    let mut keeper = Client::connect(&carried.endpoint());
    attach(&mut keeper, true, true, true);
    let deadline = Instant::now() + WAIT;
    loop {
        let state = keeper.machine_state(deadline.saturating_duration_since(Instant::now()), id);
        if until(&state) {
            return (keeper, state);
        }
    }
}

/// How many answers the fake `ssh` received, right or wrong.
fn received(transcript: &str) -> usize {
    transcript
        .lines()
        .filter(|line| line.starts_with("right ") || line.starts_with("wrong "))
        .count()
}

#[test]
fn a_dropped_connection_after_a_remembered_answer_is_not_answered_again_by_the_hub() {
    let mut dropping = step(PASSWORD, RIGHT_PASSWORD, 1, false);
    dropping["drop"] = json!(true);
    let (carried, fake) = Carried::faking("mq1-dropped-", &json!({"questions": [dropping]}), &[]);
    let remembered = Remembered::of(DROPPED, SecretKind::Password);
    adopt_as(&carried, &remembered.1);
    remembered.write(WRONG);
    carried.state();
    // The server closes the connection after the remembered answer, which reads as no refusal;
    // the hub retries by itself, asks nobody on that retry, and the Machine needs a login.
    let (mut keeper, state) = keep_until_as(&carried, &remembered.1, |state| {
        state.name() == MachineStateName::NeedsLogin
    });
    assert_eq!(
        state,
        MachineState::NeedsLogin {
            cause: Some(NeedsLoginCause::AuthRequired)
        }
    );
    assert!(no_question(&mut keeper));
    let transcript = fake.transcript();
    assert_eq!(transcript.matches("started").count(), 2, "{transcript}");
    assert_eq!(received(&transcript), 1, "{transcript}");
    assert!(remembered.held(), "no refusal deletes nothing");
    drop(keeper);
    let printed = carried.command(&["--machine-hub-state"]).output().unwrap();
    search(&carried, &[&printed.stdout, &printed.stderr]);
}

#[test]
fn an_ssh_older_than_8_5_is_never_given_a_remembered_answer() {
    let (carried, fake) = Carried::faking(
        "mq1-oldssh-",
        &json!({
            "version": "OpenSSH_for_Windows_8.1p1, LibreSSL 3.0.2",
            "questions": [step(PASSWORD, RIGHT_PASSWORD, 1, false)],
        }),
        &[],
    );
    let remembered = Remembered::of(OLD_SSH, SecretKind::Password);
    adopt_as(&carried, &remembered.1);
    remembered.write(RIGHT_PASSWORD);
    carried.state();
    // A silent attempt meets the password question and asks nobody, with the answer remembered.
    let (mut keeper, state) = keep_until_as(&carried, &remembered.1, |state| {
        state.name() == MachineStateName::NeedsLogin
    });
    assert_eq!(
        state,
        MachineState::NeedsLogin {
            cause: Some(NeedsLoginCause::AuthRequired)
        }
    );
    assert!(no_question(&mut keeper));
    let transcript = fake.transcript();
    assert_eq!(received(&transcript), 0, "{transcript}");
    assert!(remembered.held());
    drop(keeper);

    // A person's login on that `ssh` works as without remembering.
    let mut client = claimant(&carried);
    let id = client.send(Request::Connect(Connect {
        machine: machine(&remembered.1),
        origin: Origin::User,
        draft: None,
        install: false,
    }));
    let asked = question(&mut client);
    assert!(!asked.remembered_rejected);
    deliver(&asked.answer, RIGHT_PASSWORD.as_bytes()).unwrap();
    let result = connect_reply(&mut client, id);
    assert!(
        matches!(result.outcome, ConnectOutcome::Online { .. }),
        "{result:?}"
    );
    drop(client);
    let printed = carried.command(&["--machine-hub-state"]).output().unwrap();
    search(&carried, &[&printed.stdout, &printed.stderr]);
}

#[test]
fn a_second_key_asking_for_its_passphrase_deletes_nothing() {
    const SECOND: &str = "Enter passphrase for key 'C:\\Users\\someone/.ssh/id_rsa': ";
    let (carried, fake) = Carried::faking(
        "mq1-twokeys-",
        &json!({"questions": [
            step(PASSPHRASE, RIGHT_PASSPHRASE, 1, false),
            step(SECOND, RIGHT_CODE, 1, false),
        ]}),
        &[],
    );
    let remembered = Remembered::of(TWO_KEYS, SecretKind::KeyPassphrase);
    adopt_as(&carried, &remembered.1);
    remembered.write(RIGHT_PASSPHRASE);
    carried.state();
    let mut client = claimant(&carried);
    let id = client.send(Request::Connect(Connect {
        machine: machine(&remembered.1),
        origin: Origin::User,
        draft: None,
        install: false,
    }));
    // The first key's passphrase came from the store; the second key is asked as any question.
    let asked = question(&mut client);
    assert_eq!(asked.kind, QuestionKind::KeyPassphrase);
    assert!(!asked.remembered_rejected, "{asked:?}");
    assert_eq!(asked.prompt.as_str(), SECOND);
    deliver(&asked.answer, RIGHT_CODE.as_bytes()).unwrap();
    let result = connect_reply(&mut client, id);
    assert!(
        matches!(result.outcome, ConnectOutcome::Online { .. }),
        "{result:?}"
    );
    assert_eq!(
        fake.transcript(),
        "started\nasked 1\nright 1\nasked 2\nright 2\nlinked\n"
    );
    assert!(remembered.held(), "the first key's passphrase stays");
    drop(client);
    let printed = carried.command(&["--machine-hub-state"]).output().unwrap();
    search(&carried, &[&printed.stdout, &printed.stderr]);
}

#[test]
fn a_connection_the_server_closed_at_an_open_question_ends_the_login_as_no_refusal() {
    let mut vanishing = step(PASSWORD, RIGHT_PASSWORD, 1, false);
    vanishing["vanish"] = json!(3000);
    // An `ssh` older than 8.5 is never given the remembered answer, so a person has the question.
    let (carried, fake) = Carried::faking(
        "mw2-vanish-",
        &json!({
            "version": "OpenSSH_for_Windows_8.1p1, LibreSSL 3.0.2",
            "questions": [vanishing],
        }),
        &[],
    );
    let remembered = Remembered::of(VANISHED, SecretKind::Password);
    adopt_as(&carried, &remembered.1);
    remembered.write(RIGHT_PASSWORD);
    carried.state();
    let mut person = asker(&carried);
    let mut command =
        carried.command(&["machine", "connect", remembered.1.as_str(), "--format=json"]);
    thread::scope(|scope| {
        let ran = scope.spawn(move || {
            let started = Instant::now();
            (command.output().unwrap(), started.elapsed())
        });
        let login = offered(&mut person, 1).login;
        assert_eq!(claim(&mut person, login), ClaimOutcome::Claimed);
        question(&mut person);
        // `ssh` ended on a connection the server closed while the person had the question: the
        // login ended, and nothing reads as a refused answer. The hub ends the carrier's job, so it
        // may see the helper leave before `ssh`'s own end; both read as no refusal.
        phase(
            &mut person,
            login,
            LoginPhase::Ended {
                end: LoginEnd::Unavailable,
            },
        );
        let ran = finished(ran.join().unwrap());
        let error = ran.document["result"]["error"].as_str().unwrap_or_default();
        assert!(matches!(error, "auth-required" | "ssh-failed"), "{ran}");
        search(&carried, &[ran.stderr.as_bytes()]);
    });
    assert_eq!(fake.transcript(), "started\nasked 1\nvanished 1\n");
    assert!(remembered.held(), "a closed connection deletes nothing");
}

#[test]
fn a_remembered_password_is_tried_once_per_attempt_and_a_refused_one_is_deleted() {
    let (carried, fake) = Carried::faking(
        "mq1-remember-",
        &json!({"questions": [step(PASSWORD, RIGHT_PASSWORD, 1, false)]}),
        &[],
    );
    let remembered = Remembered::new();
    adopt(&carried);

    // A silent attempt finds the right answer remembered: `online`, and nobody is asked.
    remembered.write(RIGHT_PASSWORD);
    carried.state();
    let (mut keeper, _) = keep_until(&carried, |state| *state == MachineState::Online);
    assert!(no_question(&mut keeper));
    assert_eq!(
        fake.transcript(),
        "started\nasked 1\nright 1\nlinked\n",
        "one remembered try"
    );
    assert!(remembered.held(), "an answer that worked stays");
    drop(keeper);
    exit_hub(&carried.endpoint());

    // The password changed: the remembered one is tried once, deleted, and the claimant is asked.
    fs::write(&fake.transcript, "").unwrap();
    fake.plan(&json!({"questions": [step(PASSWORD, RIGHT_CODE, 2, false)]}));
    carried.state();
    let mut client = claimant(&carried);
    let id = client.send(Request::Connect(Connect {
        machine: machine(&remembered.1),
        origin: Origin::User,
        draft: None,
        install: false,
    }));
    let asked = question(&mut client);
    assert!(asked.remembered_rejected, "{asked:?}");
    assert!(remembered.gone(), "a refused remembered answer is deleted");
    deliver(&asked.answer, RIGHT_CODE.as_bytes()).unwrap();
    let result = connect_reply(&mut client, id);
    assert!(
        matches!(result.outcome, ConnectOutcome::Online { .. }),
        "{result:?}"
    );
    assert_eq!(
        fake.transcript(),
        "started\nasked 1\nwrong 1\nasked 2\nright 2\nlinked\n"
    );
    drop(client);
    exit_hub(&carried.endpoint());

    // With nobody to ask, a refused remembered answer ends the attempt as `remembered-rejected`.
    fs::write(&fake.transcript, "").unwrap();
    fake.plan(&json!({"questions": [step(PASSWORD, RIGHT_PASSWORD, 1, false)]}));
    remembered.write(WRONG);
    carried.state();
    let (mut keeper, state) = keep_until(&carried, |state| {
        state.name() == MachineStateName::NeedsLogin
    });
    assert_eq!(
        state,
        MachineState::NeedsLogin {
            cause: Some(NeedsLoginCause::RememberedRejected)
        }
    );
    assert!(no_question(&mut keeper));
    assert!(remembered.gone());
    let transcript = fake.transcript();
    assert_eq!(transcript.matches("asked").count(), 1, "{transcript}");
    drop(keeper);

    // Removing the Machine forgets what was remembered for it.
    remembered.write(RIGHT_PASSWORD);
    let removed = carried.run(&["machine", "remove", remembered.1.as_str(), "--confirm"]);
    assert_eq!(removed.code, Some(0), "{removed}");
    assert!(!remembered.held(), "a removed Machine's answer stays");

    let printed = carried.command(&["--machine-hub-state"]).output().unwrap();
    search(&carried, &[&printed.stdout, &printed.stderr]);
}

//! The holder decision of the incompatible-hub check: what holds a hub older than this client,
//! which processes named like the hub's program may be clients attached to any other, and what a
//! Session read that cannot finish means.

use super::{Carrier, Holder, Hub, Scan, clients, decide};
use crate::{control::NodeSession, sessions::SessionRead};

const STORE: &str = r"C:\Users\person\AppData\Local\Programs\Orchbee";
const HUB: u32 = 100;
const CALLER: u32 = 200;
const LAUNCHER: u32 = 199;
const SHELL: u32 = 150;

fn program(version: &str) -> String {
    format!(r"{STORE}\versions\{version}\orchbee.exe")
}

/// An installed release: the hub of version 0.1.0, and this client of version 0.2.0 started by the
/// store's launcher from a shell, with `others` named like the hub's program besides them.
fn release(others: &[(u32, Option<String>)]) -> Scan {
    let mut named = vec![
        (HUB, Some(program("0.1.0"))),
        (CALLER, Some(program("0.2.0"))),
        (LAUNCHER, Some(format!(r"{STORE}\bin\orchbee.exe"))),
    ];
    named.extend_from_slice(others);
    Scan {
        hub: HUB,
        hub_image: program("0.1.0"),
        caller: CALLER,
        caller_image: Some(program("0.2.0")),
        ancestors: vec![LAUNCHER, SHELL],
        named,
    }
}

#[test]
fn the_launcher_ancestors_and_this_version_never_hold() {
    let scan = release(&[
        // Another window of this version, and its own launcher, which is no ancestor of this one.
        (300, Some(program("0.2.0"))),
        (299, Some(format!(r"{STORE}\BIN\ORCHBEE.EXE"))),
        // An ancestor named like the hub's program, whatever it runs.
        (SHELL, Some(program("0.1.0"))),
    ]);
    assert!(!clients(SessionRead::NoneLive, Some(&scan)));
}

#[test]
fn a_run_of_another_version_holds() {
    for version in ["0.1.0", "0.1.5"] {
        let scan = release(&[(300, Some(program(version)))]);
        assert!(clients(SessionRead::NoneLive, Some(&scan)), "{version}");
    }
}

#[test]
fn a_process_that_cannot_be_classified_holds() {
    assert!(clients(
        SessionRead::NoneLive,
        Some(&release(&[(300, None)]))
    ));
    let mut unknown_self = release(&[(300, Some(program("0.2.0")))]);
    unknown_self.caller_image = None;
    assert!(clients(SessionRead::NoneLive, Some(&unknown_self)));
    assert!(clients(SessionRead::NoneLive, None));
}

#[test]
fn a_live_session_or_a_read_that_cannot_finish_holds_a_hub_not_older() {
    let scan = release(&[]);
    assert!(!clients(SessionRead::NoneLive, Some(&scan)));
    assert!(clients(SessionRead::Live, Some(&scan)));
    assert!(clients(SessionRead::Unknown, Some(&scan)));
}

fn node(session: &str, version: &str) -> NodeSession {
    NodeSession {
        session: session.to_owned(),
        version: version.to_owned(),
    }
}

/// An older hub meets a newer TUI or Desktop helper of Session `default` and that Session's newer
/// Server, while a TUI of the hub's version and a Desktop helper of the newer version run beside
/// live Sessions. No client process holds the hub. A Session of an older version whose remote
/// nodes it carries does, so does its sign-in question, and, from a hub that cannot say, a live
/// Session whose Server is older, does not answer, or cannot be read: for the client that holds
/// even when that Session is its own, while the Server skips its own Session, which it has just
/// become. Two Sessions that both updated never keep the hub for each other.
#[test]
fn an_older_hub_is_held_by_its_sign_in_question_and_older_sessions_but_the_servers_own() {
    let clients = || {
        let mut scan = release(&[(300, Some(program("0.1.0"))), (301, Some(program("0.2.0")))]);
        scan.caller_image = Some(format!(r"{STORE}\versions\0.2.0\orchbee-server.exe"));
        (SessionRead::Live, Some(scan))
    };
    let (server, client) = (Some("default"), None);
    let version = |version: &str| Some(version.to_owned());
    // Each live Session as the Session read finds it, with its Server's answer.
    let decide_older = |server_of,
                        login_question,
                        node_sessions: Option<&[NodeSession]>,
                        live: Option<&[(&str, Option<String>)]>| {
        decide(
            Hub::Older {
                server_of,
                login_question,
                node_sessions,
            },
            |skip| {
                live.map(|live| {
                    live.iter()
                        .filter(|(session, _)| Some(*session) != skip)
                        .map(|(session, version)| ((*session).to_owned(), version.clone()))
                        .collect()
                })
            },
            |_| clients(),
        )
    };
    let own = [node("default", "0.0.1")];
    let newer = [node("default", "0.0.1"), node("work", "999.0.0")];
    let older = [node("default", "0.0.1"), node("work", "0.0.1")];
    let own_older = [("default", version("0.0.1"))];
    let updated = [
        ("default", version("999.0.0")),
        ("work", version("999.0.0")),
    ];
    for reported in [&[][..], &own[..], &newer[..]] {
        assert_eq!(decide_older(server, false, Some(reported), None), None);
    }
    for live in [&[][..], &own_older[..], &updated[..]] {
        assert_eq!(decide_older(server, false, None, Some(live)), None);
    }
    // The Session named is the first one found older; one that does not answer, or a read that
    // cannot finish, holds the hub without being named.
    let carrier = |session: &str| {
        Some(Holder::Session(Some(Carrier {
            session: session.to_owned(),
            version: "0.0.1".to_owned(),
        })))
    };
    assert_eq!(
        decide_older(client, false, Some(&newer[..1]), None),
        carrier("default")
    );
    assert_eq!(decide_older(client, false, Some(&[][..]), None), None);
    assert_eq!(
        decide_older(client, false, None, Some(&own_older[..])),
        carrier("default")
    );
    assert_eq!(decide_older(client, false, None, Some(&updated[..])), None);
    for hub_of in [server, client] {
        assert_eq!(
            decide_older(hub_of, false, Some(&older[..]), None),
            carrier(if hub_of == server { "work" } else { "default" })
        );
        assert_eq!(
            decide_older(hub_of, false, None, Some(&[("work", version("0.0.1"))][..])),
            carrier("work")
        );
        for live in [
            None,
            Some(&[("work", version("999.0.0")), ("other", None)][..]),
        ] {
            assert_eq!(
                decide_older(hub_of, false, None, live),
                Some(Holder::Session(None))
            );
        }
        assert_eq!(
            decide_older(hub_of, true, Some(&[][..]), Some(&[][..])),
            Some(Holder::LoginQuestion)
        );
    }
    assert_eq!(
        decide(Hub::NotOlder(HUB), |_| Some(vec![]), |_| clients()),
        Some(Holder::Client)
    );
}

#[test]
fn outside_a_release_store_no_process_is_a_launcher() {
    let development = |image: &str| Scan {
        hub: HUB,
        hub_image: r"C:\checkout\cohort\ob-dev-client.exe".to_owned(),
        caller: CALLER,
        caller_image: Some(r"D:\other\cohort\ob-dev-client.exe".to_owned()),
        ancestors: Vec::new(),
        named: vec![(300, Some(image.to_owned()))],
    };
    assert!(clients(
        SessionRead::NoneLive,
        Some(&development(r"C:\checkout\bin\ob-dev-client.exe"))
    ));
    assert!(!clients(
        SessionRead::NoneLive,
        Some(&development(r"D:\other\cohort\ob-dev-client.exe"))
    ));
}

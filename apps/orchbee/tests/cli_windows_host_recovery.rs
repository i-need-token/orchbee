//! Host recovery across a real managed Session (`proposals/platform/host-handover.md`, H2 and B1
//! acceptance): the CLI, Server, Worker and Zig Host under test, and a terminal that counts once a
//! second. A Host ended by its process ID, or whose dispatch thread stops, is replaced by a recovery
//! Host that takes the terminal back from the Session's Keeper with its program still running.
//! Past the cap the Server gives up and the program runs on in the Keeper; the confirmed stop then
//! ends it. A configured `shell` command the Host runs keeps running through a Server and Worker
//! restart and through its Host's end, and completes. A restart from a second installation
//! (`proposals/platform/versioning-and-upgrade.md`, P1c acceptance) starts new terminals and new
//! programs on that installation's own Host while the old terminal goes on, and the old Host ends
//! once it runs nothing. With moves on, as in a test build (H3 acceptance), such a restart moves an
//! idle terminal to the new installation's Host with its program running, keys typed meanwhile
//! arrive once and in order, the old Host ends once its last terminal moved, and a Server ended
//! right after a move adopts the terminal from the new Host. Before that first move the Keeper is
//! updated (H4 acceptance): a Keeper started from the new installation's Host program takes over and
//! the old Keeper ends, and a new Host ended right after its move brings the program back on screen.
//! The oracle is what the CLI reads and lists, the diagnostic log, the Session record's Keepers as
//! the local runtime reads them, and the programs' own processes; nothing imports Server internals.
//!
//! A Host offers `recovery`, and so starts a Keeper, only on the product's ConPTY, so these
//! witnesses run only when asked for, with `ORCHBEE_TEST_CONPTY_DIR` naming a verified bundle.
#![cfg(windows)]

#[allow(dead_code)]
#[path = "support/windows_tui_session.rs"]
mod session;

use session::{Fixture, system_program};
use std::{
    fs,
    process::Command,
    thread,
    time::{Duration, Instant},
};
use winsafe::{HPROCESS, HPROCESSLIST, co, guard::CloseHandleGuard};

const LABEL: &str = "ticker";
/// The folder of the second installation a rollover restarts into.
const SECOND: &str = "cohort-next";
/// How long an older Host may take to end once it runs nothing: a drain check every two seconds,
/// the Host's own end, and the Worker's wait for its exit.
const DRAINED: Duration = Duration::from_secs(20);
/// Longer than the Worker's two-second drain check, so an older Host still holding a terminal
/// would have been drained by mistake.
const NOT_DRAINED: Duration = Duration::from_secs(3);
/// Bounds a recovery from the Host's end until a new Worker serves: the lost Worker's exit, up to
/// 7 s proving it gone, 20 s admission and one 20 s response window, though a healthy one takes a
/// few seconds.
const RECOVERED: Duration = Duration::from_secs(45);
/// Bounds a hung Host's recovery: 10 s without dispatch progress, the next two-second probe, its
/// end, and then a recovery.
const HANG_RECOVERED: Duration = Duration::from_secs(70);
/// Bounds the count's return in the recovered terminal.
const RETURNED: Duration = Duration::from_secs(20);
/// How long a Session past the cap is watched for a Worker it must not start.
const GIVEN_UP: Duration = Duration::from_secs(10);
/// Bounds the confirmed stop's end of the program the Keeper kept.
const STOPPED: Duration = Duration::from_secs(60);
const POLL: Duration = Duration::from_millis(250);
/// Replacement attempts allowed in ten minutes.
const CAP: usize = 3;
/// Bounds the configured command's start in the Host, and its end once released.
const COMMAND: Duration = Duration::from_secs(20);
/// The folder of the third installation a second rollover restarts into.
const THIRD: &str = "cohort-third";
/// Bounds a move once a restart's Worker serves. Keys typed a little over two seconds apart hold it
/// off until a Server turn, every two seconds, finds the terminal idle in a gap.
const MOVED: Duration = Duration::from_secs(180);
/// The pause between keys: just past the two seconds a terminal stays idle before it is due, so a
/// move a turn starts in a gap is under way when the next key arrives, or ended just before.
const KEY_GAP: Duration = Duration::from_millis(2050);
/// How long a terminal stays without input before it is due to move.
const IDLE_MILLISECONDS: u64 = 2000;
/// Bounds the Worker's end once its Server was ended.
const WORKER_ENDED: Duration = Duration::from_secs(15);

#[test]
#[ignore = "needs the product's ConPTY in ORCHBEE_TEST_CONPTY_DIR and four recoveries; run explicitly"]
fn a_killed_host_is_recovered_until_the_cap_and_a_confirmed_stop_ends_the_program() {
    require_product_conpty();
    let fixture = Fixture::new("orchbee-host-recovery-", &[]);
    let _logs = Logs(&fixture);
    let (terminal, mut shown) = ticker(&fixture);
    let host = host_of(worker(&fixture).expect("a Worker serves"));
    let program = program_of(&host);

    for kill in 1..=CAP {
        let lost = worker(&fixture).unwrap_or_else(|| panic!("kill {kill}: no Worker serves"));
        let host = host_of(lost);
        let killed = Instant::now();
        host.TerminateProcess(1).unwrap();
        assert!(
            signaled(&host, Duration::from_secs(10)),
            "kill {kill}: the Host did not end"
        );
        until(
            &format!("kill {kill}: a new Worker serves"),
            RECOVERED,
            || worker(&fixture).filter(|serving| *serving != lost),
        );
        assert!(
            !signaled(&program, Duration::ZERO),
            "kill {kill}: the program ended with its Host"
        );
        shown = until(&format!("kill {kill}: the count goes on"), RETURNED, || {
            last_tick(&read_terminal(&fixture, &terminal)).filter(|tick| *tick > shown)
        });
        eprintln!("kill {kill}: recovered in {:?}", killed.elapsed());
    }

    // A fourth loss inside ten minutes: the Server gives up, and the program runs on in the Keeper.
    let lost = worker(&fixture).expect("the last recovery serves");
    let host = host_of(lost);
    host.TerminateProcess(1).unwrap();
    assert!(
        signaled(&host, Duration::from_secs(10)),
        "the last Host did not end"
    );
    let watched = Instant::now();
    while watched.elapsed() < GIVEN_UP {
        assert_eq!(
            worker(&fixture).filter(|serving| *serving != lost),
            None,
            "a Worker was started past the cap"
        );
        thread::sleep(POLL);
    }
    assert!(
        !signaled(&program, Duration::ZERO),
        "the program ended when the Server gave up"
    );

    // The confirmed stop ends the Keeper, and the program with it.
    let stopped = fixture.run(&["server", "stop", "--confirm", "--session", "default"]);
    assert_eq!(stopped.code, Some(0), "{stopped}");
    assert!(
        signaled(&program, STOPPED),
        "the confirmed stop left the program running"
    );
    // The Session starts again from what the stop left, and the fixture stops it at its end.
    let started = fixture.run(&["server", "start", "--session", "default"]);
    assert_eq!(started.code, Some(0), "{started}");
}

#[test]
#[ignore = "needs the product's ConPTY in ORCHBEE_TEST_CONPTY_DIR and a hung Host; run explicitly"]
fn a_host_whose_dispatch_stops_is_ended_and_recovered() {
    require_product_conpty();
    let fixture = Fixture::new("orchbee-host-hang-", &[]);
    let _logs = Logs(&fixture);
    let (terminal, shown) = ticker(&fixture);
    let lost = worker(&fixture).expect("a Worker serves");
    let host = host_of(lost);
    let program = program_of(&host);
    let stopped = Instant::now();
    suspend_dispatch_thread(&host);
    // Nothing here asks the Host anything until the Worker has replaced it; the attached TUI's
    // viewer requests may meet the hung Host before the Worker's own check does.
    until("a new Worker serves", HANG_RECOVERED, || {
        worker(&fixture).filter(|serving| *serving != lost)
    });
    assert!(
        signaled(&host, Duration::ZERO),
        "the hung Host still runs after its recovery"
    );
    assert!(
        !signaled(&program, Duration::ZERO),
        "the program ended with its hung Host"
    );
    until("the count goes on", RETURNED, || {
        last_tick(&read_terminal(&fixture, &terminal)).filter(|tick| *tick > shown)
    });
    eprintln!("hang: recovered in {:?}", stopped.elapsed());
}

#[test]
#[ignore = "needs the product's ConPTY in ORCHBEE_TEST_CONPTY_DIR, a restart and a recovery; run explicitly"]
fn a_configured_shell_command_runs_through_a_restart_and_its_hosts_end_and_completes() {
    require_product_conpty();
    let fixture = Fixture::new("orchbee-program-recovery-", &[]);
    let _logs = Logs(&fixture);
    // The terminal starts the Host and its Keeper; a command before any Host runs in the Worker.
    let (terminal, shown) = ticker(&fixture);
    let first = worker(&fixture).expect("a Worker serves");
    let host = host_of(first);
    let release = fixture.path("work\\release.txt");
    let done = fixture.path("work\\done.txt");
    let id = configure_waiting_command(&fixture, &release, &done);
    let invoked = fixture.run(&["command", "invoke", &id, "--session", "default"]);
    assert_eq!(invoked.code, Some(0), "{invoked}");
    // The ticker's cmd came first; the command's is the Host's newest.
    let command = until("the Host starts the command", COMMAND, || {
        let mut programs = children(&host, "cmd.exe");
        (programs.len() >= 2).then(|| programs.pop()).flatten()
    });

    let restarted = fixture.run(&["server", "restart", "--session", "default"]);
    assert_eq!(restarted.code, Some(0), "{restarted}");
    let second = until("a new Worker serves after the restart", RECOVERED, || {
        worker(&fixture).filter(|serving| *serving != first)
    });
    assert!(
        !signaled(&host, Duration::ZERO),
        "the Host ended with the restart"
    );
    assert!(
        !signaled(&command, Duration::ZERO),
        "the command ended with the restart"
    );

    let killed = Instant::now();
    host.TerminateProcess(1).unwrap();
    assert!(
        signaled(&host, Duration::from_secs(10)),
        "the Host did not end"
    );
    until("a Worker recovers the Host", RECOVERED, || {
        worker(&fixture).filter(|serving| *serving != second)
    });
    assert!(
        !signaled(&command, Duration::ZERO),
        "the command ended with its Host"
    );
    until("the count goes on", RETURNED, || {
        last_tick(&read_terminal(&fixture, &terminal)).filter(|tick| *tick > shown)
    });
    eprintln!("program: recovered in {:?}", killed.elapsed());

    fs::write(&release, "go").unwrap();
    until("the command completes", COMMAND, || {
        fs::metadata(&done).is_ok().then_some(())
    });
    assert!(
        signaled(&command, COMMAND),
        "the command's process did not end after it completed"
    );
}

#[test]
fn a_restart_into_another_installation_runs_new_work_on_its_host_and_drains_the_old_one() {
    // Without a Keeper the old terminal stays in its Host, as in a release before moves.
    let fixture = Fixture::with_system_console("orchbee-host-rollover-", &[]);
    let _logs = Logs(&fixture);
    let (terminal, panel, shown) = labeled_ticker(&fixture, LABEL);
    let first = worker(&fixture).expect("a Worker serves");
    let old = host_of(first);
    fixture.install_again(SECOND);

    let restarted = fixture.run_from(SECOND, &["server", "restart", "--session", "default"]);
    assert_eq!(restarted.code, Some(0), "{restarted}");
    let second = until("a new Worker serves after the restart", RECOVERED, || {
        worker(&fixture).filter(|serving| *serving != first)
    });
    assert!(
        !signaled(&old, Duration::ZERO),
        "the old Host ended with the restart"
    );

    // A new terminal starts the second installation's own Host beside the adopted one.
    let (fresh, _, fresh_shown) = labeled_ticker(&fixture, "fresh");
    let new = host_of(second);
    let image = new
        .QueryFullProcessImageName(co::PROCESS_NAME::WIN32)
        .unwrap();
    assert!(
        fs::canonicalize(&image)
            .unwrap()
            .starts_with(fs::canonicalize(fixture.path(SECOND)).unwrap()),
        "the new terminal's Host runs {image}, not the second installation's Host"
    );
    drop(program_of(&new));
    drop(program_of(&old));

    // A new program starts on the new Host too.
    let release = fixture.path("work\\release.txt");
    let done = fixture.path("work\\done.txt");
    let id = configure_waiting_command(&fixture, &release, &done);
    let invoked = fixture.run(&["command", "invoke", &id, "--session", "default"]);
    assert_eq!(invoked.code, Some(0), "{invoked}");
    let command = until("the new Host starts the command", COMMAND, || {
        let mut programs = children(&new, "cmd.exe");
        (programs.len() >= 2).then(|| programs.pop()).flatten()
    });
    assert_eq!(
        children(&old, "cmd.exe").len(),
        1,
        "the old Host started the command"
    );

    // The old terminal goes on, and its Host is kept while it holds that terminal.
    until("the old terminal counts on", RETURNED, || {
        last_tick(&read_terminal(&fixture, &terminal)).filter(|tick| *tick > shown)
    });
    assert!(
        !signaled(&old, NOT_DRAINED),
        "the old Host ended while it held a terminal"
    );

    let closed = fixture.run(&["panel", "close", &panel, "--confirm"]);
    assert_eq!(closed.code, Some(0), "{closed}");
    assert!(
        signaled(&old, DRAINED),
        "the old Host did not end once it ran nothing"
    );
    let drained = until("the Worker records the drained Host", RETURNED, || {
        logged(&fixture, "host-drained")
    });
    assert_eq!(drained["fields"]["released"], true, "{drained}");

    assert!(
        !signaled(&new, Duration::ZERO),
        "the new Host ended with the old one"
    );
    until("the new terminal counts on", RETURNED, || {
        last_tick(&read_terminal(&fixture, &fresh)).filter(|tick| *tick > fresh_shown)
    });
    fs::write(&release, "go").unwrap();
    until("the command completes", COMMAND, || {
        fs::metadata(&done).is_ok().then_some(())
    });
    assert!(
        signaled(&command, COMMAND),
        "the command's process did not end after it completed"
    );
}

#[test]
#[ignore = "needs the product's ConPTY in ORCHBEE_TEST_CONPTY_DIR; run explicitly"]
fn restarts_into_other_installations_move_the_terminal_and_a_server_ended_after_a_move_adopts_it() {
    require_product_conpty();
    let fixture = Fixture::new("orchbee-host-move-", &[]);
    let _logs = Logs(&fixture);
    let terminal = echoing_ticker(&fixture);
    let first = worker(&fixture).expect("a Worker serves");
    let old = host_of(first);
    let program = program_of(&old);
    let mut old_keepers = keepers(&fixture);
    assert_eq!(old_keepers.len(), 1, "the Session runs one Keeper");
    let old_keeper = old_keepers.remove(0);

    // A restart into a second installation moves the terminal to that installation's Host once it
    // is idle, while keys go on arriving.
    fixture.install_again(SECOND);
    let second = restart_from(&fixture, SECOND, first);
    let mut typed = String::new();
    let mut sends: Vec<(u64, u64)> = Vec::new();
    let deadline = Instant::now() + MOVED;
    let moved = 'typing: loop {
        let text = format!("{},", sends.len());
        let began = time_of_day_milliseconds();
        let sent = fixture.run(&["terminal", "send", &terminal, "--text", &text]);
        assert_eq!(sent.code, Some(0), "{sent}");
        sends.push((began, time_of_day_milliseconds()));
        typed.push_str(&text);
        let gap = Instant::now() + KEY_GAP;
        while Instant::now() < gap {
            if let Some(moved) = moves(&fixture).into_iter().next() {
                break 'typing moved;
            }
            assert!(
                Instant::now() < deadline,
                "the terminal did not move within {MOVED:?}"
            );
            thread::sleep(POLL);
        }
    };
    assert_eq!(moved["fields"]["settled"], false, "{moved}");
    let elapsed = moved["fields"]["elapsedMs"].as_u64().unwrap();
    let claimed = time_of_day(&moved);
    let quiesced = claimed - elapsed;
    // The Keeper the first installation started was replaced before the move, holding the terminal.
    let updated = logged(&fixture, "keeper-updated").expect("the Keeper was updated");
    assert!(
        time_of_day(&updated) <= quiesced,
        "the Keeper was updated after the move began: {updated}"
    );
    assert_eq!(updated["fields"]["terminals"], 1, "{updated}");
    // The restart's successor Worker waits for its Server's commit before it starts the Keeper, so
    // the update does not fail first and wait out its 30-second spacing.
    if let Some(failed) = logged(&fixture, "keeper-update-failed") {
        panic!("the Keeper update failed before it passed: {failed}");
    }
    // Input reached the Worker after its send began and before it ended, and a move starts only
    // two seconds after the last input it relayed.
    let (relayed, _) = sends
        .iter()
        .rev()
        .find(|(_, ended)| *ended < quiesced)
        .copied()
        .expect("a key was sent before the move");
    assert!(
        quiesced + 20 >= relayed + IDLE_MILLISECONDS,
        "the move began {} ms after the last key before it",
        quiesced.saturating_sub(relayed)
    );
    let during = sends
        .iter()
        .filter(|(began, ended)| *began <= claimed && *ended >= quiesced)
        .count();
    eprintln!(
        "moved in {elapsed} ms; {during} of {} keys were typed while it ran",
        sends.len()
    );
    let sent = fixture.run(&["terminal", "send", &terminal, "--text", "end,"]);
    assert_eq!(sent.code, Some(0), "{sent}");
    typed.push_str("end,");

    // Its last terminal gone, the old Host ends; the program runs on under the new Host.
    assert!(
        signaled(&old, DRAINED),
        "the old Host did not end once its last terminal moved"
    );
    assert!(
        !signaled(&program, Duration::ZERO),
        "the program ended with the move"
    );
    assert!(
        signaled(&old_keeper, DRAINED),
        "the old Keeper did not end once the new one took over"
    );
    let new_keepers = keepers(&fixture);
    assert_eq!(
        new_keepers.len(),
        1,
        "the Session runs one Keeper after the update"
    );
    assert_runs_from(&fixture, &new_keepers[0], SECOND);
    let new_host = serving_host(&fixture, second);
    assert_runs_from(&fixture, &new_host, SECOND);
    expect_keys(&fixture, &terminal, &typed);
    expect_counts_once(&recent(&fixture, &terminal));

    // The new Host ended right after the move: the new Keeper gives the terminal to a recovery Host,
    // and the program counts on screen again.
    let shown = last_tick(&read_terminal(&fixture, &terminal)).expect("the terminal counts");
    new_host.TerminateProcess(1).unwrap();
    until(
        "the terminal counts after its new Host ended",
        RECOVERED,
        || last_tick(&read_terminal(&fixture, &terminal)).filter(|tick| *tick > shown),
    );
    assert!(
        !signaled(&program, Duration::ZERO),
        "the program ended with its new Host"
    );
    // A recovery Host starts a new screen, so the keys read from here on are the ones typed since.
    let sent = fixture.run(&["terminal", "send", &terminal, "--text", "recovered,"]);
    assert_eq!(sent.code, Some(0), "{sent}");
    typed = String::from("recovered,");
    expect_keys(&fixture, &terminal, &typed);

    // A restart into a third installation moves it again, and a Server ended right after that move
    // adopts it from the third installation's Host.
    fixture.install_again(THIRD);
    let before = moves(&fixture).len();
    let third = restart_from(&fixture, THIRD, second);
    let server = server_of(&fixture);
    let third_worker =
        HPROCESS::OpenProcess(co::PROCESS::SYNCHRONIZE, false, third).expect("open the Worker");
    until("the terminal moves again", MOVED, || {
        (moves(&fixture).len() > before).then_some(())
    });
    server.TerminateProcess(1).unwrap();
    assert!(
        signaled(&third_worker, WORKER_ENDED),
        "the Worker outlived its Server"
    );
    until("the Session starts again", RECOVERED, || {
        let started = fixture.run_from(THIRD, &["server", "start", "--session", "default"]);
        (started.code == Some(0)).then_some(())
    });
    let shown = until("the adopted terminal counts", RETURNED, || {
        last_tick(&read_terminal(&fixture, &terminal))
    });
    until("the adopted terminal counts on", RETURNED, || {
        last_tick(&read_terminal(&fixture, &terminal)).filter(|tick| *tick > shown)
    });
    assert!(
        !signaled(&program, Duration::ZERO),
        "the program ended with the Server"
    );
    let sent = fixture.run(&["terminal", "send", &terminal, "--text", "adopted,"]);
    assert_eq!(sent.code, Some(0), "{sent}");
    typed.push_str("adopted,");
    expect_keys(&fixture, &terminal, &typed);
    expect_counts_once(&recent(&fixture, &terminal));
}

/// Restarts the default Session from the installation in `folder` and answers the Worker that
/// serves once `previous` no longer does.
fn restart_from(fixture: &Fixture, folder: &str, previous: u32) -> u32 {
    let restarted = fixture.run_from(folder, &["server", "restart", "--session", "default"]);
    assert_eq!(restarted.code, Some(0), "{restarted}");
    until("a new Worker serves after the restart", RECOVERED, || {
        worker(fixture).filter(|serving| *serving != previous)
    })
}

/// The default Session's Server, opened to be ended and waited on, as `status server` lists it.
fn server_of(fixture: &Fixture) -> CloseHandleGuard<HPROCESS> {
    let status = fixture.run(&["status", "server", "--session", "default"]);
    assert_eq!(status.code, Some(0), "{status}");
    let pid = status.document["result"]["server"]["processes"]
        .as_array()
        .and_then(|processes| processes.iter().find(|process| process["role"] == "server"))
        .and_then(|process| process["processId"].as_u64())
        .and_then(|pid| u32::try_from(pid).ok())
        .unwrap_or_else(|| panic!("{status}"));
    HPROCESS::OpenProcess(
        co::PROCESS::TERMINATE | co::PROCESS::SYNCHRONIZE,
        false,
        pid,
    )
    .unwrap_or_else(|error| panic!("open Server {pid}: {error}"))
}

fn assert_runs_from(fixture: &Fixture, process: &HPROCESS, folder: &str) {
    let image = process
        .QueryFullProcessImageName(co::PROCESS_NAME::WIN32)
        .unwrap();
    assert!(
        fs::canonicalize(&image)
            .unwrap()
            .starts_with(fs::canonicalize(fixture.path(folder)).unwrap()),
        "the process runs {image}, not the {folder} installation's Host program"
    );
}

/// The default Session's live Keepers, as the local runtime reads them from its record, each opened
/// to query, wait and end.
fn keepers(fixture: &Fixture) -> Vec<CloseHandleGuard<HPROCESS>> {
    let status = fixture.run(&["status", "server", "--session", "default"]);
    assert_eq!(status.code, Some(0), "{status}");
    let runtime = &status.document["result"]["runtimeDirectory"];
    let runtime = runtime["path"]
        .as_str()
        .or_else(|| runtime.as_str())
        .unwrap_or_else(|| panic!("{status}"));
    let root = orchbee_local_runtime::DataRoot::resolve(fixture.state_environment()).unwrap();
    let recorded =
        orchbee_local_runtime::recorded_keepers(&root, std::path::Path::new(runtime)).unwrap();
    recorded
        .live
        .iter()
        .map(|(_, process)| {
            let (pid, created) = process.identity();
            let keeper = HPROCESS::OpenProcess(
                co::PROCESS::QUERY_LIMITED_INFORMATION
                    | co::PROCESS::SYNCHRONIZE
                    | co::PROCESS::TERMINATE,
                false,
                pid,
            )
            .unwrap_or_else(|error| panic!("open Keeper {pid}: {error}"));
            assert_eq!(
                creation(&keeper),
                created,
                "Keeper {pid} is another process now"
            );
            keeper
        })
        .collect()
}

/// The Host `worker` serves, the oldest Terminal Host process it started that is no Keeper the
/// Session records: a Worker that updates the Keeper starts it from the same program.
fn serving_host(fixture: &Fixture, worker: u32) -> CloseHandleGuard<HPROCESS> {
    let keepers: Vec<u32> = keepers(fixture)
        .iter()
        .map(|keeper| keeper.GetProcessId().unwrap())
        .collect();
    let parent = HPROCESS::OpenProcess(co::PROCESS::QUERY_LIMITED_INFORMATION, false, worker)
        .unwrap_or_else(|error| panic!("open Worker {worker}: {error}"));
    children(&parent, "terminal-host.exe")
        .into_iter()
        .find(|host| !keepers.contains(&host.GetProcessId().unwrap()))
        .unwrap_or_else(|| panic!("Worker {worker} started no Host"))
}

/// Every `terminal-moved` record the fixture's Workers wrote.
fn moves(fixture: &Fixture) -> Vec<serde_json::Value> {
    logs(fixture)
        .into_iter()
        .flat_map(|(_, text)| {
            text.lines()
                .filter_map(|line| serde_json::from_str::<serde_json::Value>(line).ok())
                .filter(|record| record["event"] == "terminal-moved")
                .collect::<Vec<_>>()
        })
        .collect()
}

/// The UTC time of day of `record`, in milliseconds, which the log writes as
/// `YYYY-MM-DDTHH:MM:SS.mmmZ`.
fn time_of_day(record: &serde_json::Value) -> u64 {
    let time = record["time"]
        .as_str()
        .unwrap_or_else(|| panic!("{record}"));
    let field = |range: std::ops::Range<usize>| time[range].parse::<u64>().unwrap();
    ((field(11..13) * 60 + field(14..16)) * 60 + field(17..19)) * 1000 + field(20..23)
}

fn time_of_day_milliseconds() -> u64 {
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap();
    u64::try_from(now.as_millis()).unwrap() % 86_400_000
}

/// Waits until the probe has written every key of `typed`, once and in order.
fn expect_keys(fixture: &Fixture, terminal: &str, typed: &str) {
    let deadline = Instant::now() + RETURNED;
    loop {
        let read = keys(&recent(fixture, terminal));
        if read == typed {
            return;
        }
        assert!(
            Instant::now() < deadline && typed.starts_with(&read),
            "keys arrived as {read:?}, typed {typed:?}"
        );
        thread::sleep(POLL);
    }
}

/// The keys the probe read, in its order.
fn keys(text: &str) -> String {
    text.lines()
        .filter_map(|line| line.strip_prefix("key ")?.chars().next())
        .collect()
}

/// Every count `text` shows follows the one before it by one.
fn expect_counts_once(text: &str) {
    let counts: Vec<u64> = text.lines().filter_map(tick).collect();
    assert!(counts.len() > 2, "no counts: {text}");
    for pair in counts.windows(2) {
        assert_eq!(
            pair[1],
            pair[0] + 1,
            "a count was lost or repeated: {counts:?}"
        );
    }
}

/// The recent lines of `terminal`, history included.
fn recent(fixture: &Fixture, terminal: &str) -> String {
    let read = fixture.run(&[
        "terminal", "read", terminal, "--source", "recent", "--lines", "1000",
    ]);
    assert_eq!(read.code, Some(0), "{read}");
    read.document["result"]["content"]["text"]
        .as_str()
        .unwrap_or_default()
        .to_owned()
}

/// Adds a `shell` command that waits until `release` exists, then writes `done` and exits, has the
/// default Session reload, and answers the command's catalog ID.
fn configure_waiting_command(fixture: &Fixture, release: &str, done: &str) -> String {
    let path = orchbee_local_runtime::user_settings_path(fixture.state_environment())
        .unwrap()
        .expect("the fixture has a settings location");
    let mut settings = fs::read_to_string(&path).unwrap_or_default();
    settings.push_str(&format!(
        "\n[[keys.command]]\ntype = \"shell\"\ncommand = 'for /l %i in (1,1,900) do @if exist \"{release}\" (echo done>\"{done}\"& exit 0) else ping -n 2 127.0.0.1 >nul'\n"
    ));
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).unwrap();
    }
    fs::write(&path, settings).unwrap();
    let reloaded = fixture.run(&["config", "reload", "--session", "default"]);
    assert_eq!(reloaded.code, Some(0), "{reloaded}");
    let listed = fixture.run(&["command", "list", "--session", "default"]);
    assert_eq!(listed.code, Some(0), "{listed}");
    shell_command_id(&listed.document).unwrap_or_else(|| panic!("no shell command in {listed}"))
}

/// The ID of the first `shell` entry anywhere in a `command list` document.
fn shell_command_id(value: &serde_json::Value) -> Option<String> {
    match value {
        serde_json::Value::Object(object) => {
            if object.get("action").and_then(serde_json::Value::as_str) == Some("shell")
                && let Some(id) = object.get("id").and_then(serde_json::Value::as_str)
            {
                return Some(id.to_owned());
            }
            object.values().find_map(shell_command_id)
        }
        serde_json::Value::Array(items) => items.iter().find_map(shell_command_id),
        _ => None,
    }
}

/// Prints the fixture's diagnostic logs when its test fails, before the fixture removes them.
struct Logs<'a>(&'a Fixture);

impl Drop for Logs<'_> {
    fn drop(&mut self) {
        if !thread::panicking() {
            return;
        }
        for (path, text) in logs(self.0) {
            eprintln!("log {}:\n{text}", path.display());
        }
    }
}

/// The fixture's diagnostic log files and their text. The data root, and with it `logs/`, sits in
/// the fixture's home folder.
fn logs(fixture: &Fixture) -> Vec<(std::path::PathBuf, String)> {
    let mut found = Vec::new();
    let mut folders = vec![std::path::PathBuf::from(fixture.path("home"))];
    while let Some(folder) = folders.pop() {
        for entry in fs::read_dir(&folder).into_iter().flatten().flatten() {
            let path = entry.path();
            if path.is_dir() {
                folders.push(path);
            } else if path
                .extension()
                .is_some_and(|extension| extension == "jsonl")
                && path.parent().and_then(|parent| parent.file_name()) == Some("logs".as_ref())
                && let Ok(text) = fs::read_to_string(&path)
            {
                found.push((path, text));
            }
        }
    }
    found
}

/// The first diagnostic record of `event` any process of the fixture wrote.
fn logged(fixture: &Fixture, event: &str) -> Option<serde_json::Value> {
    logs(fixture).into_iter().find_map(|(_, text)| {
        text.lines()
            .filter_map(|line| serde_json::from_str::<serde_json::Value>(line).ok())
            .find(|record| record["event"] == event)
    })
}

/// The system ConHost's terminals stay unheld, so without the product's ConPTY nothing recovers.
fn require_product_conpty() {
    assert!(
        std::env::var_os("ORCHBEE_TEST_CONPTY_DIR").is_some(),
        "ORCHBEE_TEST_CONPTY_DIR must name a verified ConPTY bundle"
    );
}

/// Opens the only Workspace of the default Session, running a script that counts once a second
/// through cmd, and returns its terminal and a count it showed once the Keeper holds it.
fn ticker(fixture: &Fixture) -> (String, u64) {
    let (terminal, _, shown) = labeled_ticker(fixture, LABEL);
    (terminal, shown)
}

/// Opens a Workspace labeled `label` in the default Session, running a script that counts once a
/// second through cmd, and returns its terminal, its Panel and a count it showed once the Keeper
/// holds it.
fn labeled_ticker(fixture: &Fixture, label: &str) -> (String, String, u64) {
    let script = fixture.path("ticker.cmd");
    fs::write(
        &script,
        "@echo off\r\nfor /l %%i in (1,1,1000000) do (\r\n  echo tick %%i\r\n  ping -n 2 127.0.0.1 >nul\r\n)\r\n",
    )
    .unwrap();
    let (terminal, panel) = open_script(fixture, label, &script);
    // The Keeper starts once the Launch is answered; a few counts later it holds the terminal.
    let shown = until("the terminal counts", RETURNED, || {
        last_tick(&read_terminal(fixture, &terminal)).filter(|tick| *tick >= 3)
    });
    (terminal, panel, shown)
}

/// Opens the default Session's Workspace running, through cmd, a Windows PowerShell probe that
/// counts twice a second and writes each key it reads on a line of its own, and returns its
/// terminal once the Keeper holds it.
fn echoing_ticker(fixture: &Fixture) -> String {
    let probe = fixture.path("probe.ps1");
    fs::write(
        &probe,
        "$i = 0\r\nwhile ($true) {\r\n  while ([Console]::KeyAvailable) { [Console]::WriteLine('key ' + [Console]::ReadKey($true).KeyChar) }\r\n  $i += 1\r\n  [Console]::WriteLine('tick ' + $i)\r\n  Start-Sleep -Milliseconds 500\r\n}\r\n",
    )
    .unwrap();
    let script = fixture.path("probe.cmd");
    let shell = system_program("WindowsPowerShell\\v1.0\\powershell.exe");
    fs::write(
        &script,
        format!(
            "@echo off\r\n\"{shell}\" -NoProfile -ExecutionPolicy Bypass -File \"{probe}\"\r\n"
        ),
    )
    .unwrap();
    let (terminal, _) = open_script(fixture, LABEL, &script);
    until("the probe counts", RETURNED, || {
        last_tick(&read_terminal(fixture, &terminal)).filter(|tick| *tick >= 8)
    });
    terminal
}

/// Opens a Workspace labeled `label` in the default Session running `script` through cmd, and
/// returns its terminal's typed handle and its Panel.
fn open_script(fixture: &Fixture, label: &str, script: &str) -> (String, String) {
    let shell = system_program("cmd.exe");
    let work = fixture.path("work");
    let mut words = vec![
        "workspace",
        "create",
        "--label",
        label,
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
        script,
    ];
    let environment = fixture.terminal_environment();
    words.extend(environment.iter().map(String::as_str));
    let created = fixture.run(&words);
    assert_eq!(created.code, Some(0), "{created}");
    let panel = created.document["result"]["workspace"]["result"]["panelId"]
        .as_str()
        .unwrap_or_else(|| panic!("{created}"))
        .to_owned();
    let listed = fixture.run(&["terminal", "list"]);
    let terminal = listed.document["result"]["terminals"]
        .as_array()
        .and_then(|terminals| {
            terminals
                .iter()
                .find(|terminal| terminal["boundTo"]["panelId"] == panel.as_str())
        })
        .and_then(|terminal| terminal["terminalId"].as_str())
        .map(session::terminal_handle)
        .unwrap_or_else(|| panic!("{listed}"));
    (terminal, panel)
}

/// The default Session's serving Worker, by process ID, as `status server` lists it.
fn worker(fixture: &Fixture) -> Option<u32> {
    let status = fixture.run(&["status", "server", "--session", "default"]);
    assert_eq!(status.code, Some(0), "{status}");
    status.document["result"]["server"]["processes"]
        .as_array()?
        .iter()
        .find(|process| process["role"] == "worker")
        .and_then(|process| process["processId"].as_u64())
        .and_then(|pid| u32::try_from(pid).ok())
}

/// The Host `worker` serves, which `status server` does not list: the first Terminal Host process
/// `worker` started. A first Worker starts the Keeper from the same program after its Host, and a
/// recovering Worker starts only its recovery Host.
fn host_of(worker: u32) -> CloseHandleGuard<HPROCESS> {
    let parent = HPROCESS::OpenProcess(co::PROCESS::QUERY_LIMITED_INFORMATION, false, worker)
        .unwrap_or_else(|error| panic!("open Worker {worker}: {error}"));
    children(&parent, "terminal-host.exe")
        .into_iter()
        .next()
        .unwrap_or_else(|| panic!("Worker {worker} started no Host"))
}

/// The ticker's cmd process, which `host` started.
fn program_of(host: &HPROCESS) -> CloseHandleGuard<HPROCESS> {
    let mut programs = children(host, "cmd.exe").into_iter();
    let program = programs.next().expect("the Host started no program");
    assert!(programs.next().is_none(), "the Host started two programs");
    program
}

/// The live child processes of `parent` whose program file ends with `program`, oldest first, each
/// opened to query and wait. A child that started before `parent` belongs to an earlier process
/// with the same ID.
fn children(parent: &HPROCESS, program: &str) -> Vec<CloseHandleGuard<HPROCESS>> {
    let pid = parent.GetProcessId().unwrap();
    let after = creation(parent);
    let mut list = HPROCESSLIST::CreateToolhelp32Snapshot(co::TH32CS::SNAPPROCESS, None).unwrap();
    let ids: Vec<u32> = list
        .iter_processes()
        .filter_map(Result::ok)
        .filter(|entry| {
            entry.th32ParentProcessID == pid
                && entry.szExeFile().to_ascii_lowercase().ends_with(program)
        })
        .map(|entry| entry.th32ProcessID)
        .collect();
    let mut found: Vec<_> = ids
        .into_iter()
        .filter_map(|id| {
            let child = HPROCESS::OpenProcess(
                co::PROCESS::QUERY_LIMITED_INFORMATION
                    | co::PROCESS::SYNCHRONIZE
                    | co::PROCESS::TERMINATE,
                false,
                id,
            )
            .ok()?;
            (creation(&child) >= after).then_some(child)
        })
        .collect();
    found.sort_by_key(|child| creation(child));
    found
}

fn creation(process: &HPROCESS) -> u64 {
    let (created, ..) = process.GetProcessTimes().unwrap();
    (u64::from(created.dwHighDateTime) << 32) | u64::from(created.dwLowDateTime)
}

/// Suspends the first thread of `host`, which runs its dispatch loop, through Windows PowerShell:
/// the open handle pins the process, so its ID names no other.
fn suspend_dispatch_thread(host: &HPROCESS) {
    let pid = host.GetProcessId().unwrap();
    let script = format!(
        "$ErrorActionPreference = 'Stop'\n\
         Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; \
         public static class DispatchThread {{ \
         [DllImport(\"kernel32.dll\", SetLastError = true)] public static extern IntPtr OpenThread(int access, bool inherit, int id); \
         [DllImport(\"kernel32.dll\", SetLastError = true)] public static extern int SuspendThread(IntPtr thread); }}'\n\
         $thread = (Get-Process -Id {pid}).Threads | Sort-Object StartTime | Select-Object -First 1\n\
         $handle = [DispatchThread]::OpenThread(2, $false, $thread.Id)\n\
         if ($handle -eq [IntPtr]::Zero) {{ exit 2 }}\n\
         if ([DispatchThread]::SuspendThread($handle) -lt 0) {{ exit 3 }}\n"
    );
    let shell = system_program("WindowsPowerShell\\v1.0\\powershell.exe");
    let output = Command::new(shell)
        .args(["-NoProfile", "-NonInteractive", "-Command", &script])
        .output()
        .unwrap();
    assert!(
        output.status.success(),
        "suspend the Host's dispatch thread: {}\n{}",
        output.status,
        String::from_utf8_lossy(&output.stderr)
    );
}

fn signaled(process: &HPROCESS, within: Duration) -> bool {
    let milliseconds = u32::try_from(within.as_millis()).unwrap_or(u32::MAX);
    process
        .WaitForSingleObject(Some(milliseconds))
        .is_ok_and(|event| event == co::WAIT::OBJECT_0)
}

fn read_terminal(fixture: &Fixture, terminal: &str) -> String {
    let read = fixture.run(&["terminal", "read", terminal, "--source", "visible"]);
    read.document["result"]["content"]["text"]
        .as_str()
        .unwrap_or_default()
        .to_owned()
}

/// The highest count `text` shows.
fn last_tick(text: &str) -> Option<u64> {
    text.lines().filter_map(tick).max()
}

/// The count `line` shows.
fn tick(line: &str) -> Option<u64> {
    let rest = &line[line.find("tick ")? + "tick ".len()..];
    let digits: String = rest.chars().take_while(char::is_ascii_digit).collect();
    digits.parse().ok()
}

fn until<T>(what: &str, within: Duration, mut probe: impl FnMut() -> Option<T>) -> T {
    let deadline = Instant::now() + within;
    loop {
        if let Some(value) = probe() {
            return value;
        }
        assert!(Instant::now() < deadline, "{what}: not within {within:?}");
        thread::sleep(POLL);
    }
}

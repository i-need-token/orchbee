//! Which session each run of an Agent is in, told by when Enter was pressed in its terminal and by
//! when the Agent dated the messages of its sessions.
use super::{Entered, Message, Runner, told};

const MINUTE: u64 = 60_000;

/// The session told of each run. A run started at 0 in `/work`: it is given by the session it was
/// known in, when Enter was pressed in its terminal, and whether its command line held a prompt.
fn sessions(runs: &[(Option<&str>, &[u64], bool)], sent: &[(u64, &str)]) -> Vec<Option<String>> {
    let sent = sent
        .iter()
        .map(|(at, session)| message(*at, session, "/work"));
    sessions_of(runs, sent.collect())
}

fn sessions_of(
    runs: &[(Option<&str>, &[u64], bool)],
    messages: Vec<Message>,
) -> Vec<Option<String>> {
    let entered: Vec<Entered> = (runs.iter())
        .map(|(_, times, _)| Entered {
            times: times.to_vec(),
            since: 0,
        })
        .collect();
    let runs: Vec<Runner<'_>> = (runs.iter().zip(&entered))
        .map(|((known, _, prompted), entered)| Runner {
            started: 0,
            directory: Some("/work"),
            known: *known,
            answered: None,
            prompted: *prompted,
            entered,
        })
        .collect();
    told(&runs, messages)
}

fn message(at: u64, session: &str, directory: &str) -> Message {
    Message {
        at,
        session: session.to_owned(),
        directory: Some(directory.to_owned()),
    }
}

fn some(session: &str) -> Option<String> {
    Some(session.to_owned())
}

#[test]
fn several_runs_in_one_directory_are_each_where_their_last_message_stands() {
    let runs: [(_, &[u64], _); 3] = [
        (None, &[1_000, MINUTE], false),
        (None, &[1_100], false),
        (None, &[], false),
    ];
    // The first one went on to another session, and the second was sent its message soon after it.
    let sent = [(1_015, "first"), (1_130, "second"), (MINUTE + 200, "third")];
    assert_eq!(
        sessions(&runs, &sent),
        [some("third"), some("second"), None]
    );
}

/// Some Agents date what was typed while they worked when they get to it.
#[test]
fn a_message_dated_late_takes_no_session_from_its_run() {
    let pressed = [4_900, 5_900];
    let runs: [(_, &[u64], _); 2] = [
        (Some("one"), &[1_000], false),
        (Some("two"), &pressed, false),
    ];
    assert_eq!(sessions(&runs, &[(5_000, "one")]), [None, None]);
    // Who opened the session of the other run sends more than once there.
    let sent = [(5_000, "one"), (6_000, "one")];
    assert_eq!(sessions(&runs, &sent), [None, some("one")]);
}

#[test]
fn the_messages_copied_into_a_session_made_from_another_tell_of_no_change() {
    let runs: [(_, &[u64], _); 1] = [(Some("one"), &[1_000, MINUTE], false)];
    let copied = [(1_010, "fork"), (1_010, "one")];
    assert_eq!(sessions(&runs, &copied), [some("one")]);
    let sent = [copied[0], copied[1], (MINUTE + 10, "fork")];
    assert_eq!(sessions(&runs, &sent), [some("fork")]);
}

/// A run may have been sent a message elsewhere before it was seen to show an answer.
#[test]
fn an_answer_that_a_run_showed_tells_more_than_the_messages_before_it() {
    let entered = Entered {
        times: vec![1_000, MINUTE],
        since: 0,
    };
    let run = Runner {
        started: 0,
        directory: Some("/work"),
        known: Some("shown"),
        answered: Some(5_000),
        prompted: false,
        entered: &entered,
    };
    let (earlier, later) = (
        message(1_010, "earlier", "/work"),
        message(MINUTE + 10, "later", "/work"),
    );
    let runs = [run];
    assert_eq!(told(&runs, vec![earlier.clone()]), [some("shown")]);
    assert_eq!(told(&runs, vec![earlier, later]), [some("later")]);
}

#[test]
fn a_message_without_enter_is_that_of_the_one_command_line_that_held_it() {
    let sent = [(3_000, "one")];
    let (bare, prompted): ((_, &[u64], _), (_, &[u64], _)) =
        ((None, &[], false), (None, &[], true));
    assert_eq!(sessions(&[prompted, bare], &sent), [some("one"), None]);
    assert_eq!(sessions(&[prompted, prompted], &sent), [None, None]);
    // An Agent in another terminal application was sent it.
    assert_eq!(sessions(&[bare], &sent), [None]);
    assert_eq!(sessions(&[prompted], &[(MINUTE, "one")]), [None]);
}

#[test]
fn a_message_in_the_directory_of_the_run_goes_before_one_elsewhere() {
    let runs: [(_, &[u64], _); 1] = [(None, &[1_000], false)];
    let elsewhere = message(1_040, "elsewhere", "/other");
    let own = message(1_180, "own", "/work");
    let both = vec![elsewhere.clone(), own];
    assert_eq!(sessions_of(&runs, both), [some("own")]);
    // A session of another directory was opened in the Agent's list.
    assert_eq!(sessions_of(&runs, vec![elsewhere]), [some("elsewhere")]);
}

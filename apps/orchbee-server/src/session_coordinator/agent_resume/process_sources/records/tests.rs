//! Windows names an Antigravity conversation for a run only when nothing else may hold its lock.
use super::super::super::{RunAnchor, RunProbe};
use super::{ConversationRun, held_conversation};
use orchbee_server::AgentResumeProvider;
use orchbee_workbench_protocol::AgentConversationAbsence as Absence;

const MINE: &str = "0f8fad5b-d9cb-469f-a165-70867728950e";
const SUBAGENT: &str = "1f8fad5b-d9cb-469f-a165-70867728950e";
const THEIRS: &str = "2f8fad5b-d9cb-469f-a165-70867728950e";

fn probe(pid: u32, directory: &str) -> RunProbe {
    let anchor = RunAnchor {
        pid,
        created: u64::from(pid) * 10,
    };
    RunProbe {
        provider: AgentResumeProvider::Antigravity,
        anchor,
        processes: vec![anchor],
        directory: Some(directory.to_owned()),
        shared_directory: false,
    }
}

fn process(probe: &RunProbe) -> (u32, Option<u64>) {
    (probe.anchor.pid, Some(probe.anchor.created))
}

fn held(locks: &[(u64, &str)]) -> Vec<(u64, String)> {
    locks
        .iter()
        .map(|(created, id)| (*created, (*id).to_owned()))
        .collect()
}

/// The session store's conversation for each directory, as `stored` reads it.
fn store(entries: &'static [(&'static str, &'static str)]) -> impl Fn(&RunProbe) -> Option<String> {
    move |probe| {
        entries
            .iter()
            .find(|(directory, _)| probe.directory.as_deref() == Some(*directory))
            .map(|(_, id)| (*id).to_owned())
    }
}

#[test]
fn a_lock_an_agy_outside_the_published_runs_holds_is_never_named() {
    // A fresh run, the only one this Server published, while an agy of another Session or of a
    // plain terminal holds its own conversation's lock.
    let run = ConversationRun {
        probe: probe(10, "C:/work/new"),
        others: Vec::new(),
    };
    let outside = (99, Some(990));
    let running = [process(&run.probe), outside];
    let none = store(&[]);
    assert_eq!(
        held_conversation(&run, &held(&[(5, THEIRS)]), Some(&running), &none),
        Err(Absence::NotFound)
    );
    // Once the run holds one too, neither is told from the other.
    assert_eq!(
        held_conversation(
            &run,
            &held(&[(5, THEIRS), (7, MINE)]),
            Some(&running),
            &none
        ),
        Err(Absence::NotFound)
    );
    // The store naming the run's directory does not decide while the outsider may work there.
    let named = store(&[("C:/work/new", MINE)]);
    assert_eq!(
        held_conversation(
            &run,
            &held(&[(5, THEIRS), (7, MINE)]),
            Some(&running),
            &named
        ),
        Err(Absence::NotFound)
    );
    // An unread process list names nothing either, nor one with an agy this account cannot open.
    assert_eq!(
        held_conversation(&run, &held(&[(7, MINE)]), None, &none),
        Err(Absence::NotFound)
    );
    let unopened = [process(&run.probe), (99, None)];
    assert_eq!(
        held_conversation(&run, &held(&[(7, MINE)]), Some(&unopened), &none),
        Err(Absence::NotFound)
    );
    // No lock held anywhere means no run has started a conversation.
    assert_eq!(
        held_conversation(&run, &[], Some(&running), &none),
        Err(Absence::NotStarted)
    );
}

#[test]
fn a_lone_run_holds_the_lock_created_first() {
    let run = ConversationRun {
        probe: probe(10, "C:/work/a"),
        others: Vec::new(),
    };
    let running = [process(&run.probe)];
    let none = store(&[]);
    assert_eq!(
        held_conversation(
            &run,
            &held(&[(9, SUBAGENT), (7, MINE)]),
            Some(&running),
            &none
        ),
        Ok(MINE.to_owned())
    );
}

#[test]
fn among_published_runs_a_lock_goes_only_where_the_store_ties_it() {
    let other = probe(20, "C:/work/b");
    let run = ConversationRun {
        probe: probe(10, "C:/work/a"),
        others: vec![other.clone()],
    };
    let running = [process(&run.probe), process(&other)];
    // The other run's conversation, in its own folder, is never this run's.
    let theirs = store(&[("C:/work/b", THEIRS)]);
    assert_eq!(
        held_conversation(&run, &held(&[(5, THEIRS)]), Some(&running), &theirs),
        Err(Absence::NotStarted)
    );
    // A lock nothing ties may be one this run took again with `/resume`.
    assert_eq!(
        held_conversation(
            &run,
            &held(&[(5, THEIRS), (3, MINE)]),
            Some(&running),
            &theirs
        ),
        Err(Absence::NotFound)
    );
    let both = store(&[("C:/work/b", THEIRS), ("C:/work/a", MINE)]);
    assert_eq!(
        held_conversation(
            &run,
            &held(&[(5, THEIRS), (7, MINE)]),
            Some(&running),
            &both
        ),
        Ok(MINE.to_owned())
    );
    // A store entry whose lock no process holds names nothing.
    assert_eq!(
        held_conversation(&run, &held(&[(5, THEIRS)]), Some(&running), &both),
        Err(Absence::NotStarted)
    );
}

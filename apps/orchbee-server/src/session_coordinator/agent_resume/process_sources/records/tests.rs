//! Windows names an Antigravity conversation for a run only when nothing else may hold its lock,
//! and a subagent's record goes only with the conversation that notes the subagent as its own.
use super::super::super::{RunAnchor, RunProbe};
use super::{ConversationRun, antigravity_subagent, held_conversation};
use orchbee_server::AgentResumeProvider;
use orchbee_workbench_protocol::{AgentConversation, AgentConversationAbsence as Absence};
use std::{fs, path::PathBuf};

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

/// A home folder under the system temporary directory, removed on drop.
struct Home(PathBuf);

impl Home {
    fn new() -> Self {
        let mut nonce = [0; 16];
        getrandom::fill(&mut nonce).unwrap();
        Self(std::env::temp_dir().join(format!(
            "orchbee-antigravity-subagent-{:032x}",
            u128::from_le_bytes(nonce)
        )))
    }

    fn brain(&self) -> PathBuf {
        self.0.join(".gemini").join("antigravity-cli").join("brain")
    }

    /// Notes `subagent` in `parent`'s folder, as Antigravity does when the subagent starts.
    fn note(&self, parent: &str, subagent: &str) {
        let notes = self
            .brain()
            .join(parent)
            .join(".system_generated")
            .join("subagents");
        fs::create_dir_all(&notes).unwrap();
        fs::write(notes.join(format!("{subagent}.json")), "{}").unwrap();
    }

    /// Writes the transcript of the conversation `id`.
    fn transcript(&self, id: &str) -> PathBuf {
        let logs = self.brain().join(id).join(".system_generated").join("logs");
        fs::create_dir_all(&logs).unwrap();
        let record = logs.join("transcript_full.jsonl");
        fs::write(&record, "{}\n").unwrap();
        record
    }
}

impl Drop for Home {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

#[test]
fn a_subagent_record_goes_only_with_the_conversation_that_notes_it() {
    let home = Home::new();
    // Another conversation's subagent, with a record of its own, is not this conversation's.
    home.transcript(MINE);
    home.note(THEIRS, SUBAGENT);
    let record = home.transcript(SUBAGENT);
    assert_eq!(
        antigravity_subagent(&home.0, MINE, SUBAGENT),
        AgentConversation::Absent {
            reason: Absence::NotFound
        }
    );
    // Noted by this conversation, it is named with its own folder.
    home.note(MINE, SUBAGENT);
    assert_eq!(
        antigravity_subagent(&home.0, MINE, SUBAGENT),
        AgentConversation::Located {
            provider: orchbee_workbench_protocol::AgentConversationProvider::Antigravity,
            conversation_id: SUBAGENT.to_owned(),
            record: record.to_str().unwrap().to_owned(),
            directory: Some(home.brain().join(SUBAGENT).to_str().unwrap().to_owned()),
        }
    );
    // A noted subagent that has written nothing yet has not started.
    home.note(MINE, THEIRS);
    assert_eq!(
        antigravity_subagent(&home.0, MINE, THEIRS),
        AgentConversation::Absent {
            reason: Absence::NotStarted
        }
    );
    // Neither the conversation itself nor a name that steps out of the folder is a subagent.
    home.note(MINE, MINE);
    for subagent in [MINE, "..", r"..\brain", "../brain"] {
        assert_eq!(
            antigravity_subagent(&home.0, MINE, subagent),
            AgentConversation::Absent {
                reason: Absence::NotFound
            },
            "{subagent}"
        );
    }
}

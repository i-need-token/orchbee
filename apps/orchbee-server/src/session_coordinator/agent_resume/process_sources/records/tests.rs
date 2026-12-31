//! A subagent's record goes only with the conversation the Agent's own files tie it to, and an
//! Antigravity run stays in its conversation while it exits, and in one that another has open.
use super::super::super::{RunAnchor, RunProbe};
use super::{Found, LEAVING, LetGo, Stand, antigravity_subagent, deleted, stand};
use orchbee_server::AgentResumeProvider;
use orchbee_workbench_protocol::{
    AgentConversation, AgentConversationAbsence as Absence, AgentConversationPresence as Presence,
    AgentConversationProvider as Provider,
};
use std::{fs, path::PathBuf, time::Instant};

const MINE: &str = "0f8fad5b-d9cb-469f-a165-70867728950e";
const SUBAGENT: &str = "1f8fad5b-d9cb-469f-a165-70867728950e";
const THEIRS: &str = "2f8fad5b-d9cb-469f-a165-70867728950e";
/// A subagent that `SUBAGENT` started itself.
const NESTED: &str = "3f8fad5b-d9cb-469f-a165-70867728950e";
const NOT_FOUND: AgentConversation = AgentConversation::Absent {
    reason: Absence::NotFound,
};

/// A home folder under the system temporary directory, removed on drop.
struct Home(PathBuf);

impl Home {
    fn new() -> Self {
        let mut nonce = [0; 16];
        getrandom::fill(&mut nonce).unwrap();
        Self(std::env::temp_dir().join(format!(
            "orchbee-subagent-records-{:032x}",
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
fn an_antigravity_subagent_record_goes_only_with_the_conversation_whose_notes_lead_to_it() {
    let home = Home::new();
    let located = |id: &str, record: PathBuf| AgentConversation::Located {
        provider: Provider::Antigravity,
        conversation_id: id.to_owned(),
        agent: Presence::Here,
        record: Some(record.to_str().unwrap().to_owned()),
        directory: Some(home.brain().join(id).to_str().unwrap().to_owned()),
        agent_started_at: None,
        earlier: Vec::new(),
        also_open_in: None,
        ends_at: None,
    };
    // Another conversation's subagents, with records of their own, are not this conversation's.
    home.transcript(MINE);
    home.note(THEIRS, SUBAGENT);
    home.note(SUBAGENT, NESTED);
    let (record, nested) = (home.transcript(SUBAGENT), home.transcript(NESTED));
    for subagent in [SUBAGENT, NESTED] {
        assert_eq!(antigravity_subagent(&home.0, &[MINE], subagent), NOT_FOUND);
    }
    // Once this conversation notes the one, both are named with their own folders.
    home.note(MINE, SUBAGENT);
    assert_eq!(
        antigravity_subagent(&home.0, &[MINE], SUBAGENT),
        located(SUBAGENT, record)
    );
    assert_eq!(
        antigravity_subagent(&home.0, &[MINE], NESTED),
        located(NESTED, nested)
    );
    // Notes that lead back to a conversation already read end.
    home.note(NESTED, SUBAGENT);
    assert_eq!(antigravity_subagent(&home.0, &[MINE], THEIRS), NOT_FOUND);
    // A noted subagent that has written nothing yet has not started.
    home.note(MINE, THEIRS);
    assert_eq!(
        antigravity_subagent(&home.0, &[MINE], THEIRS),
        AgentConversation::Absent {
            reason: Absence::NotStarted
        }
    );
    // Neither the conversation itself nor a name that steps out of the folder is a subagent.
    home.note(MINE, MINE);
    for subagent in [MINE, "..", r"..\brain", "../brain"] {
        assert_eq!(
            antigravity_subagent(&home.0, &[MINE], subagent),
            NOT_FOUND,
            "{subagent}"
        );
    }
}

#[test]
fn an_antigravity_conversation_is_deleted_only_with_its_lock_left_and_all_else_gone() {
    let home = Home::new();
    let brain = home.brain();
    let root = brain.parent().unwrap();
    let lock = root.join("presence").join(format!("{MINE}.lock"));
    let database = root.join("conversations").join(format!("{MINE}.db"));
    for kept in [&database, &brain.join(MINE)] {
        fs::create_dir_all(kept).unwrap();
        fs::create_dir_all(&lock).unwrap();
        assert!(!deleted(root, MINE), "{}", kept.display());
        fs::remove_dir(kept).unwrap();
        assert!(deleted(root, MINE));
        // One that never was open here is not known to be deleted.
        fs::remove_dir(&lock).unwrap();
        assert!(!deleted(root, MINE));
    }
}

#[test]
fn an_antigravity_run_is_where_its_lock_says_else_where_it_was_found() {
    let run = RunAnchor { pid: 7, created: 1 };
    let own = Found {
        shared: false,
        ..Found::shared(MINE)
    };
    let is = |found: Option<&Found>, named: Option<&str>, held, taken| {
        let probe = RunProbe {
            provider: AgentResumeProvider::Antigravity,
            anchor: run,
            processes: vec![run],
            directory: None,
            named: named.map(str::to_owned),
            returns: None,
            found: found.cloned(),
            shared_directory: false,
            neighbour_left: None,
            known: None,
            others: Vec::new(),
        };
        stand(&probe, held, taken)
    };
    let shares = |id: &str| Stand::In {
        id: id.to_owned(),
        shared: true,
    };
    let shared = Found::shared(MINE);
    let (none, held) = (|| Ok(None), || Ok(Some(THEIRS.to_owned())));
    // Its own lock tells, whatever was found of it before.
    for found in [None, Some(&own), Some(&shared)] {
        let holds = Stand::In {
            id: THEIRS.to_owned(),
            shared: false,
        };
        assert_eq!(is(found, Some(MINE), held(), Some(true)), holds);
    }
    // Without one it shares the conversation it was started on with the one that holds its lock,
    // also once that one has left, or it has yet to open it.
    assert_eq!(is(None, Some(MINE), none(), Some(true)), shares(MINE));
    for taken in [Some(true), Some(false), None] {
        assert_eq!(is(Some(&shared), Some(THEIRS), none(), taken), shares(MINE));
    }
    assert_eq!(
        is(None, Some(MINE), none(), Some(false)),
        Stand::Opens(MINE.to_owned())
    );
    // One that is not there it does not open, and one started on none is in none.
    assert_eq!(is(None, Some(MINE), none(), None), Stand::Nowhere);
    assert_eq!(is(None, None, none(), None), Stand::Nowhere);
    // It let go of the lock it had.
    assert_eq!(
        is(Some(&own), Some(MINE), none(), Some(true)),
        Stand::LetGo(MINE.to_owned())
    );
    assert_eq!(
        is(Some(&shared), None, Err(Absence::NotFound), None),
        Stand::Untold
    );
}

#[test]
fn an_antigravity_run_that_let_go_of_its_lock_may_exit_for_a_while() {
    let run = RunAnchor { pid: 7, created: 1 };
    let gone = Instant::now();
    let mut let_go = LetGo::default();
    for (at, leaves) in [
        (gone, true),
        (gone + LEAVING / 2, true),
        (gone + LEAVING, false),
    ] {
        assert_eq!(let_go.leaves(run, at), leaves);
    }
    // Another run in its terminal has a while of its own.
    let next = RunAnchor { pid: 8, created: 2 };
    assert!(let_go.leaves(next, gone + LEAVING));
}

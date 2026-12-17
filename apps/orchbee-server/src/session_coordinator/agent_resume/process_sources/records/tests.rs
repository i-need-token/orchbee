//! A subagent's record goes only with the conversation that notes the subagent as its own.
use super::antigravity_subagent;
use orchbee_workbench_protocol::{AgentConversation, AgentConversationAbsence as Absence};
use std::{fs, path::PathBuf};

const MINE: &str = "0f8fad5b-d9cb-469f-a165-70867728950e";
const SUBAGENT: &str = "1f8fad5b-d9cb-469f-a165-70867728950e";
const THEIRS: &str = "2f8fad5b-d9cb-469f-a165-70867728950e";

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

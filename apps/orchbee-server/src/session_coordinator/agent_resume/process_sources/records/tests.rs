//! A subagent's record goes only with the conversation the Agent's own files tie it to.
use super::{RecordMemory, antigravity_subagent, codex_subagent};
use orchbee_workbench_protocol::{
    AgentConversation, AgentConversationAbsence as Absence, AgentConversationProvider as Provider,
};
use std::{fs, path::PathBuf};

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

    /// Files the record of the Codex thread `id`, started on `day`, with `header` as its line.
    fn rollout(&self, day: &str, id: &str, header: &str) -> PathBuf {
        let folder = day
            .split('-')
            .fold(self.0.join(".codex").join("sessions"), |path, part| {
                path.join(part)
            });
        fs::create_dir_all(&folder).unwrap();
        let record = folder.join(format!("rollout-{day}T10-00-00-{id}.jsonl"));
        fs::write(&record, header).unwrap();
        record
    }
}

/// The leading line Codex writes for the thread `id` of `source`, which the user thread `session`
/// is at the top of.
fn header(id: &str, source: &str, session: &str) -> String {
    format!(
        r#"{{"type":"session_meta","payload":{{"id":"{id}","session_id":"{session}","cwd":"/work","thread_source":"{source}"}}}}"#
    ) + "\n"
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
        record: record.to_str().unwrap().to_owned(),
        directory: Some(home.brain().join(id).to_str().unwrap().to_owned()),
        agent_started_at: None,
    };
    // Another conversation's subagents, with records of their own, are not this conversation's.
    home.transcript(MINE);
    home.note(THEIRS, SUBAGENT);
    home.note(SUBAGENT, NESTED);
    let (record, nested) = (home.transcript(SUBAGENT), home.transcript(NESTED));
    for subagent in [SUBAGENT, NESTED] {
        assert_eq!(antigravity_subagent(&home.0, MINE, subagent), NOT_FOUND);
    }
    // Once this conversation notes the one, both are named with their own folders.
    home.note(MINE, SUBAGENT);
    assert_eq!(
        antigravity_subagent(&home.0, MINE, SUBAGENT),
        located(SUBAGENT, record)
    );
    assert_eq!(
        antigravity_subagent(&home.0, MINE, NESTED),
        located(NESTED, nested)
    );
    // Notes that lead back to a conversation already read end.
    home.note(NESTED, SUBAGENT);
    assert_eq!(antigravity_subagent(&home.0, MINE, THEIRS), NOT_FOUND);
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
            NOT_FOUND,
            "{subagent}"
        );
    }
}

#[test]
fn a_codex_subagent_record_goes_only_with_the_conversation_its_own_line_names() {
    let home = Home::new();
    let mine = home.rollout("2026-11-30", MINE, &header(MINE, "user", MINE));
    let mut memory = RecordMemory::default();
    let mut ask = |subagent: &str| codex_subagent(&home.0, MINE, &mine, subagent, &mut memory);
    let located = |id: &str, record: PathBuf| AgentConversation::Located {
        provider: Provider::Codex,
        conversation_id: id.to_owned(),
        record: record.to_str().unwrap().to_owned(),
        directory: None,
        agent_started_at: None,
    };
    let record = home.rollout("2026-11-30", SUBAGENT, &header(SUBAGENT, "subagent", MINE));
    assert_eq!(ask(SUBAGENT), located(SUBAGENT, record));
    // A subagent of a subagent, started a month later, still names the conversation at the top.
    // Its line may not be written yet when it is first asked for.
    home.rollout("2027-01-02", NESTED, "");
    assert_eq!(ask(NESTED), NOT_FOUND);
    let nested = home.rollout("2027-01-02", NESTED, &header(NESTED, "subagent", MINE));
    assert_eq!(ask(NESTED), located(NESTED, nested));
    // Another conversation's subagent, a person's own thread and part of a name are none.
    home.rollout("2026-11-30", THEIRS, &header(THEIRS, "subagent", THEIRS));
    for subagent in [THEIRS, MINE, "70867728950e", "../2026"] {
        assert_eq!(ask(subagent), NOT_FOUND, "{subagent}");
    }
}

//! Each provider's rules, read from records written as the Agents write them: a conversation's
//! title is the one the Agent gave it, else the first line of the person's first message that is
//! more than a slash command; a folder's list holds the conversations the Agent's own files place
//! there, newest first, without a subagent's, an internal one, another folder's or one of agy's
//! that holds nothing the person said, and tells what was said last in agy's newest while it keeps
//! its budget; and agy's side question beside a conversation is the one its title file names.
use super::{
    antigravity::{Antigravity, SideReader},
    claude_code::ClaudeCode,
    codex::Codex,
    earlier_in,
};
use crate::claude;
use orchbee_workbench_protocol::{
    AgentConversationList, AgentConversationProvider as Provider, PresentationConversationTitle,
};
use serde_json::{Value, json};
use std::{
    fs,
    io::{self, Write},
    path::{Path, PathBuf},
    time::{Duration, SystemTime},
};

const THREAD: &str = "019a8b6e-5f0e-7c11-9d3e-2b4f6a8c0d1e";

/// A home folder under the system temporary directory, removed on drop.
struct Home(PathBuf);

impl Home {
    fn new() -> Self {
        let mut nonce = [0; 16];
        getrandom::fill(&mut nonce).unwrap();
        let home = std::env::temp_dir().join(format!(
            "orchbee-conversation-titles-{:032x}",
            u128::from_le_bytes(nonce)
        ));
        fs::create_dir_all(&home).unwrap();
        Self(home)
    }

    /// Appends `lines` to the file `name` below the home folder.
    fn append(&self, name: &str, lines: &[&str]) -> PathBuf {
        let path = self.0.join(name);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        let mut file = fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(&path)
            .unwrap();
        for line in lines {
            writeln!(file, "{line}").unwrap();
        }
        path
    }
}

impl Drop for Home {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

/// The title a read that reached the end gave.
fn title(read: io::Result<Option<Option<PresentationConversationTitle>>>) -> Option<String> {
    read.unwrap()
        .expect("a read to the end")
        .map(|title| title.as_str().to_owned())
}

fn claude_user(text: &str) -> String {
    serde_json::json!({"type": "user", "message": {"role": "user", "content": text}}).to_string()
}

#[test]
fn claude_code_names_by_the_given_title_over_the_first_message() {
    let home = Home::new();
    let record = home.append(
        "transcript.jsonl",
        &[
            r#"{"type":"user","isMeta":true,"message":{"content":"<local-command-caveat>Caveat</local-command-caveat>"}}"#,
            &claude_user("<command-message>init</command-message>"),
            &claude_user("Fix the flaky login test\nIt fails on CI only."),
            &claude_user("A later message"),
        ],
    );
    let mut reader = ClaudeCode::default();
    assert_eq!(
        title(reader.read(&record)),
        Some("Fix the flaky login test".into())
    );
    home.append(
        "transcript.jsonl",
        &[r#"{"type":"ai-title","aiTitle":"Flaky login test on CI"}"#],
    );
    assert_eq!(
        title(reader.read(&record)),
        Some("Flaky login test on CI".into())
    );
    home.append(
        "transcript.jsonl",
        &[
            r#"{"type":"custom-title","customTitle":"Login \u202efix"}"#,
            r#"{"type":"ai-title","aiTitle":"A newer made title"}"#,
        ],
    );
    assert_eq!(title(reader.read(&record)), Some("Login fix".into()));
}

#[test]
fn claude_code_names_by_a_message_past_commands_and_cuts_a_long_first_line() {
    let home = Home::new();
    // A command names nothing, bare or with arguments, and neither does what it printed; a message
    // that starts with a path is no command.
    let commands = home.append(
        "commands.jsonl",
        &[
            &claude_user(
                "<command-name>/model</command-name>\n<command-message>model</command-message>\n<command-args></command-args>",
            ),
            &claude_user("<local-command-stdout>Set model to Example</local-command-stdout>"),
            &claude_user(
                "<command-message>review is running…</command-message>\n<command-name>/review</command-name>\n<command-args>the parser</command-args>",
            ),
            &claude_user("/compact"),
            &claude_user("/etc/hosts lists the test names\nCheck it"),
        ],
    );
    assert_eq!(
        title(ClaudeCode::default().read(&commands)),
        Some("/etc/hosts lists the test names".into())
    );
    // Nor does the last prompt Claude Code noted for a command it marked.
    let only = home.append(
        "only.jsonl",
        &[
            &claude_user("<command-name>/effort</command-name>\n<command-args>high</command-args>"),
            r#"{"type":"last-prompt","lastPrompt":"/effort high"}"#,
        ],
    );
    assert_eq!(title(ClaudeCode::default().read(&only)), None);
    let long = "字".repeat(130);
    let record = home.append("long.jsonl", &[&claude_user(&long)]);
    assert_eq!(
        title(ClaudeCode::default().read(&record)),
        Some("字".repeat(120))
    );
}

#[test]
fn codex_names_by_the_thread_name_over_the_first_message() {
    let home = Home::new();
    let record = home.append(
        ".codex/sessions/2026/12/01/rollout.jsonl",
        &[
            &serde_json::json!({"type": "session_meta", "payload": {"id": THREAD}}).to_string(),
            &serde_json::json!({"type": "response_item", "payload": {"type": "message", "role": "user", "content": [{"type": "input_text", "text": "<environment_context>\n  <cwd>/work</cwd>\n</environment_context>"}]}}).to_string(),
            &serde_json::json!({"type": "response_item", "payload": {"type": "message", "role": "user", "content": [{"type": "input_text", "text": "  Add a retry to the uploader  \nwith backoff"}]}}).to_string(),
        ],
    );
    let mut reader = Codex::default();
    assert_eq!(
        title(reader.read(THREAD, &record)),
        Some("Add a retry to the uploader".into())
    );
    home.append(
        ".codex/session_index.jsonl",
        &[
            &serde_json::json!({"id": THREAD, "thread_name": "Uploader retries"}).to_string(),
            &serde_json::json!({"id": "another", "thread_name": "Another thread"}).to_string(),
        ],
    );
    assert_eq!(
        title(reader.read(THREAD, &record)),
        Some("Uploader retries".into())
    );
}

#[test]
fn antigravity_names_by_its_title_file_over_the_first_request() {
    let home = Home::new();
    let conversation = "4f8fad5b-d9cb-469f-a165-70867728950e";
    let request = "<USER_REQUEST>\n/plan Draft the <USER_REQUEST> notes\nfor beta 35\n</USER_REQUEST>\n<ADDITIONAL_METADATA>time</ADDITIONAL_METADATA>\n<PLAN>\n</PLAN>";
    // A request that is only a slash command names nothing.
    let command = "<USER_REQUEST>\n/compact\n</USER_REQUEST>";
    let record = home.append(
        "transcript_full.jsonl",
        &[
            &serde_json::json!({"step_index": 0, "type": "USER_INPUT", "content": command})
                .to_string(),
            &serde_json::json!({"step_index": 1, "type": "USER_INPUT", "content": request})
                .to_string(),
            &serde_json::json!({"step_index": 2, "type": "PLANNER_RESPONSE", "content": "Sure"})
                .to_string(),
        ],
    );
    let mut reader = Antigravity::default();
    assert_eq!(
        title(reader.read(&home.0, conversation, &record)),
        Some("Draft the <USER_REQUEST> notes".into())
    );
    let annotation = format!(".gemini/antigravity-cli/annotations/{conversation}.pbtxt");
    // agy escapes the UTF-8 bytes of a title one by one.
    home.append(
        &annotation,
        &[r#"title: "Release notes \"beta\" \345\217\221\345\270\203""#],
    );
    assert_eq!(
        title(reader.read(&home.0, conversation, &record)),
        Some("Release notes \"beta\" 发布".into())
    );
}

#[test]
fn antigravity_reads_the_side_question_its_title_file_names() {
    let home = Home::new();
    let conversation = "4f8fad5b-d9cb-469f-a165-70867728950e";
    let (earlier, side) = (
        "0c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f",
        "9b2e7c1d-3a4f-4e8b-9c0d-1e2f3a4b5c6d",
    );
    let root = ".gemini/antigravity-cli";
    let transcript =
        |id: &str| format!("{root}/brain/{id}/.system_generated/logs/transcript_full.jsonl");
    let asked = |question: &str| {
        let request = format!("<USER_REQUEST>\n{question}\n</USER_REQUEST>");
        json!({"type": "USER_INPUT", "status": "DONE", "content": request}).to_string()
    };
    home.append(&transcript(earlier), &[&asked("Which planet is blue?")]);
    home.append(&transcript(side), &[&asked("Which planet is red?")]);
    // agy writes the file as one line, the side question last; a title that spells the field names
    // none.
    home.append(
        &format!("{root}/annotations/{conversation}.pbtxt"),
        &[&format!(
            r#"title:"Ask side_question_cascade_ids:\"{earlier}\"" last_user_view_time:{{seconds:1766080000 nanos:5}} marked_as_unread:false side_question_cascade_ids:"{side}""#
        )],
    );
    let mut reader = SideReader::default();
    let read = reader
        .read(&home.0, conversation)
        .expect("the side question");
    assert_eq!(
        (read.question.as_str(), read.answer),
        ("Which planet is red?", None)
    );
    // The answer is agy's Markdown once it finished it.
    let answer = "**Mars** is red.\n";
    let answer = json!({"type": "PLANNER_RESPONSE", "status": "DONE", "content": answer});
    home.append(&transcript(side), &[&answer.to_string()]);
    let read = reader
        .read(&home.0, conversation)
        .expect("the side question");
    assert_eq!(read.answer.as_deref(), Some("**Mars** is red."));
}

#[test]
fn a_record_written_again_from_its_start_is_read_again() {
    let home = Home::new();
    let record = home.append(
        "transcript.jsonl",
        &[&claude_user(
            "The first conversation's long opening message",
        )],
    );
    let mut reader = ClaudeCode::default();
    assert!(title(reader.read(&record)).is_some());
    fs::write(&record, format!("{}\n", claude_user("Second"))).unwrap();
    assert_eq!(title(reader.read(&record)), Some("Second".into()));
}

#[test]
fn a_record_without_a_message_names_nothing() {
    let home = Home::new();
    let record = home.append(
        "transcript.jsonl",
        &[r#"{"type":"summary","summary":"   "}"#],
    );
    assert_eq!(title(ClaudeCode::default().read(&record)), None);
}

/// Writes `lines` as the file at `path`, one JSON value a line.
fn write(path: &Path, lines: &[Value]) {
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    let text: String = lines.iter().map(|line| format!("{line}\n")).collect();
    fs::write(path, text).unwrap();
}

/// The ids and titles of a list, in its order.
fn rows(list: &AgentConversationList) -> Vec<(&str, Option<&str>)> {
    list.conversations
        .iter()
        .map(|row| (row.id.as_str(), row.title.as_deref()))
        .collect()
}

#[test]
fn a_claude_code_list_holds_the_folders_own_conversations_newest_first() {
    let home = Home::new();
    let folder = home.0.join("pro-ject").display().to_string();
    // Claude Code keeps this folder's transcripts where it keeps the one above's.
    let elsewhere = home.0.join("pro").join("ject").display().to_string();
    let root = home.0.join(".claude");
    let projects = claude::transcript_folders(&root.join("projects"), &folder).remove(0);
    let user = |cwd: &str, at: &str, text: &str| json!({"type": "user", "cwd": cwd, "timestamp": at, "message": {"role": "user", "content": text}});
    write(
        &projects.join("older.jsonl"),
        &[
            user(&folder, "2026-12-01T10:00:00.000Z", "Earlier work"),
            json!({"type": "custom-title", "customTitle": "Named by the person"}),
        ],
    );
    write(
        &projects.join("newer.jsonl"),
        &[user(
            &folder,
            "2026-12-02T10:00:00.000Z",
            "Later work\nin detail",
        )],
    );
    let mut sidechain = user(&folder, "2026-12-03T10:00:00.000Z", "A subagent's task");
    sidechain["isSidechain"] = json!(true);
    write(&projects.join("subagent.jsonl"), &[sidechain]);
    write(
        &projects.join("elsewhere.jsonl"),
        &[user(
            &elsewhere,
            "2026-12-04T10:00:00.000Z",
            "Another folder's work",
        )],
    );
    let list = earlier_in(Provider::ClaudeCode, &home.0, &[root], &folder);
    assert_eq!(
        rows(&list),
        [
            ("newer", Some("Later work")),
            ("older", Some("Named by the person"))
        ]
    );
    assert!(!list.more);
}

#[test]
fn a_codex_list_leaves_out_other_folders_and_subagents_and_tells_of_compressed_records() {
    let home = Home::new();
    let folder = home.0.join("app").display().to_string();
    let day = home.0.join(".codex/sessions/2026/12/17");
    let meta = |id: &str, cwd: &str| json!({"timestamp": "2026-12-17T10:00:00.000Z", "type": "session_meta", "payload": {"id": id, "cwd": cwd}});
    let user = |at: &str, text: &str| json!({"timestamp": at, "type": "response_item", "payload": {"type": "message", "role": "user", "content": [{"type": "input_text", "text": text}]}});
    write(
        &day.join("rollout-a.jsonl"),
        &[
            meta("thread-a", &folder),
            user(
                "2026-12-17T10:00:05.000Z",
                "<environment_context>\n</environment_context>",
            ),
            user("2026-12-17T10:00:06.000Z", "Port the parser\nto Rust"),
        ],
    );
    write(
        &day.join("rollout-b.jsonl"),
        &[
            meta("thread-b", &folder),
            user("2026-12-17T10:00:01.000Z", "Second thread"),
        ],
    );
    let mut subagent = meta("thread-c", &folder);
    subagent["payload"]["parent_thread_id"] = json!("thread-a");
    write(
        &day.join("rollout-c.jsonl"),
        &[
            subagent,
            user("2026-12-17T11:00:00.000Z", "A subagent's task"),
        ],
    );
    let other = home.0.join("other").display().to_string();
    write(
        &day.join("rollout-d.jsonl"),
        &[
            meta("thread-d", &other),
            user("2026-12-17T12:00:00.000Z", "Elsewhere"),
        ],
    );
    write(
        &home
            .0
            .join(".codex/sessions/2026/12/01/rollout-old.jsonl.zst"),
        &[json!(0)],
    );
    write(
        &home.0.join(".codex/session_index.jsonl"),
        &[
            json!({"id": "thread-b", "thread_name": "Named thread", "updated_at": "2026-12-17T13:00:00Z"}),
        ],
    );
    let list = earlier_in(Provider::Codex, &home.0, &[], &folder);
    assert_eq!(
        rows(&list),
        [
            ("thread-b", Some("Named thread")),
            ("thread-a", Some("Port the parser"))
        ]
    );
    assert!(list.more);
}

#[test]
fn an_antigravity_list_holds_what_its_files_place_in_the_folder_without_internal_or_empty_ones() {
    let home = Home::new();
    let folder = home.0.join("app").display().to_string();
    let other = home.0.join("other").display().to_string();
    let root = home.0.join(".gemini/antigravity-cli");
    let placed = |id: &str, workspace: &str| json!({"conversationId": id, "display": "request", "timestamp": 1, "workspace": workspace});
    // The last line that names a conversation places it.
    write(
        &root.join("history.jsonl"),
        &[
            placed("titled", &folder),
            placed("moved", &other),
            placed("moved", &folder),
            placed("internal", &folder),
            placed("left", &folder),
            placed("left", &other),
            placed("unkept", &folder),
            placed("commands", &folder),
        ],
    );
    write(
        &root.join("cache/last_conversations.json"),
        &[json!({ folder.clone(): "latest" })],
    );
    let noted =
        |internal: bool, at: &str| json!({"is_internal": internal, "last_modified_time": at});
    write(
        &root.join("cache/conversation_metadata.json"),
        &[json!({"conversations": {
            "titled": noted(false, "2026-12-10T10:00:00+08:00"),
            "moved": noted(false, "2026-12-11T10:00:00Z"),
            "internal": noted(true, "2026-12-12T10:00:00Z"),
            "left": noted(false, "2026-12-12T00:00:00Z"),
            "latest": noted(false, "2026-12-09T00:00:00Z"),
            "commands": noted(false, "2026-12-13T00:00:00Z"),
        }})],
    );
    // agy keeps a folder and a database file even for a conversation in which the person only ran
    // commands, which writes no transcript.
    for id in ["titled", "internal", "left", "commands"] {
        fs::create_dir_all(root.join("brain").join(id)).unwrap();
        write(&root.join(format!("conversations/{id}.db")), &[json!(0)]);
    }
    write(
        &root.join("brain/moved/.system_generated/logs/transcript_full.jsonl"),
        &[
            json!({"step_index": 0, "type": "USER_INPUT", "content": "<USER_REQUEST>\nMove the config\n</USER_REQUEST>"}),
        ],
    );
    // agy noted a later change of its database, which nobody's words made.
    let said_at = SystemTime::UNIX_EPOCH + Duration::from_secs(1_796_817_600);
    fs::File::options()
        .write(true)
        .open(root.join("brain/moved/.system_generated/logs/transcript_full.jsonl"))
        .and_then(|transcript| transcript.set_modified(said_at))
        .unwrap();
    // A transcript whose one request is a slash command names nothing.
    write(
        &root.join("brain/latest/.system_generated/logs/transcript.jsonl"),
        &[
            json!({"step_index": 0, "type": "USER_INPUT", "content": "<USER_REQUEST>\n/compact\n</USER_REQUEST>"}),
        ],
    );
    fs::create_dir_all(root.join("annotations")).unwrap();
    fs::write(
        root.join("annotations/titled.pbtxt"),
        "title: \"Plan the release\"\n",
    )
    .unwrap();
    let list = earlier_in(Provider::Antigravity, &home.0, &[], &folder);
    assert_eq!(
        rows(&list),
        [
            ("titled", Some("Plan the release")),
            ("moved", Some("Move the config")),
            ("latest", None)
        ]
    );
    assert!(!list.more);
}

#[test]
fn an_antigravity_list_tells_the_last_exchange_of_each_only_while_it_keeps_its_budget() {
    let home = Home::new();
    let folder = home.0.join("app").display().to_string();
    let root = home.0.join(".gemini/antigravity-cli");
    let asked = |text: &str| {
        let request = format!("<USER_REQUEST>\n{text}\n</USER_REQUEST>");
        json!({"type": "USER_INPUT", "status": "DONE", "content": request})
    };
    let said = |status: &str, text: &str| json!({"type": "PLANNER_RESPONSE", "status": status, "content": text});
    // Encoded, a quotation mark takes two bytes: fifty such rows are more than a list may hold.
    let quotes = "\"".repeat(4096);
    let mut transcripts = vec![
        vec![
            asked("Which planet is blue?"),
            said("DONE", "Earth"),
            asked("Which planet is red?\nIn a word"),
            said("DONE", "Let me look it up."),
            said("DONE", "**Mars**"),
            said("DONE", " "),
            said("RUNNING", "It is"),
            asked("/compact"),
        ],
        vec![said("DONE", "To an earlier one"), asked("And its moons?")],
        // The person's message lies before what is read of the record.
        vec![
            asked("Read the log"),
            json!({"type": "GENERIC", "content": "x".repeat(300 * 1024)}),
            said("DONE", "It is long."),
        ],
    ];
    transcripts.extend((0..47).map(|_| vec![asked(&quotes), said("DONE", &quotes)]));
    let ids: Vec<String> = (10..10 + transcripts.len())
        .map(|at| format!("conversation-{at}"))
        .collect();
    let placed: Vec<Value> = ids
        .iter()
        .map(|id| json!({"conversationId": id, "workspace": folder}))
        .collect();
    write(&root.join("history.jsonl"), &placed);
    // All were active at one time, when their ids order them.
    let noted: serde_json::Map<String, Value> = ids
        .iter()
        .map(|id| {
            (
                id.clone(),
                json!({"last_modified_time": "2026-12-10T10:00:00Z"}),
            )
        })
        .collect();
    write(
        &root.join("cache/conversation_metadata.json"),
        &[json!({"conversations": noted})],
    );
    for (id, lines) in ids.iter().zip(&transcripts) {
        let logs = root.join("brain").join(id).join(".system_generated/logs");
        write(&logs.join("transcript_full.jsonl"), lines);
    }
    let list = earlier_in(Provider::Antigravity, &home.0, &[], &folder);
    assert_eq!(list.conversations.len(), transcripts.len());
    let last = |at: usize| {
        let last = list.conversations[at].last.as_ref()?;
        Some((last.message.as_deref(), last.answer.as_deref()))
    };
    assert_eq!(
        last(0),
        Some((Some("Which planet is red?\nIn a word"), Some("**Mars**")))
    );
    assert_eq!(last(1), Some((Some("And its moons?"), None)));
    assert_eq!(last(2), Some((None, Some("It is long."))));
    assert_eq!(
        last(3),
        Some((Some(&quotes[..1024]), Some(&quotes[..3072])))
    );
    let told = (0..transcripts.len())
        .take_while(|at| last(*at).is_some())
        .count();
    assert!(told < transcripts.len() && (told..transcripts.len()).all(|at| last(at).is_none()));
    let encoded = serde_json::to_vec(&list).unwrap().len();
    assert!((230 * 1024..240 * 1024).contains(&encoded), "{encoded}");
}

use std::{
    fs,
    path::{Path, PathBuf},
};

use orchbee_files_protocol::{LinkSide, decode_link_message};

use super::*;

/// A conversation of an Antigravity, as its files name it.
const MINE: &str = "0f8fad5b-d9cb-469f-a165-70867728950e";

/// A home folder under the system temporary directory, removed on drop.
struct Home(PathBuf);

impl Home {
    fn new() -> Self {
        let mut nonce = [0; 16];
        getrandom::fill(&mut nonce).unwrap();
        Self(std::env::temp_dir().join(format!(
            "orchbee-agent-files-{:032x}",
            u128::from_le_bytes(nonce)
        )))
    }

    /// Writes the first line of the transcript of [`MINE`].
    fn begin(&self) {
        let logs = Path::new(".gemini/antigravity-cli/brain")
            .join(MINE)
            .join(".system_generated/logs");
        let logs = self.0.join(logs);
        fs::create_dir_all(&logs).unwrap();
        fs::write(logs.join("transcript_full.jsonl"), "{}\n").unwrap();
    }
}

impl Drop for Home {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

/// Asks for the record of [`MINE`], and for each change of it for `lasts` milliseconds.
fn ask(lasts: u32) -> Vec<u8> {
    let question = serde_json::json!({
        "kind": "known",
        "conversation": { "provider": "antigravity", "conversationId": MINE },
    });
    serde_json::to_vec(&serde_json::json!({ "question": question, "lasts": lasts })).unwrap()
}

#[test]
fn an_ask_is_told_each_change_of_its_answer_until_it_ends() {
    let home = Home::new();
    let outbound = Arc::new(Outbound::new());
    let reader = Reader::new(Some(home.0.clone()));
    let files = AgentFiles::reading(reader, Arc::clone(&outbound));
    let call = |id| CallId::new(id).unwrap();
    let told = || match decode_link_message(&outbound.next().unwrap(), LinkSide::Files).unwrap() {
        LinkMessage::Told {
            call,
            follows,
            part,
        } => {
            let known = (!part.is_empty()).then(|| {
                match serde_json::from_slice::<Answer>(&part).unwrap() {
                    Answer::Known { conversation } => conversation.is_some(),
                    answer @ Answer::Record { .. } => panic!("{answer:?} answers nothing asked"),
                }
            });
            (call, follows, known)
        }
        message => panic!("{message:?} is no answer"),
    };

    files.ask(call(1), &ask(60_000));
    assert_eq!(told(), (call(1), Follows::Newer, Some(false)));
    home.begin();
    assert_eq!(told(), (call(1), Follows::Newer, Some(true)));
    assert!(files.cancel(call(1)));
    assert!(!files.cancel(call(1)));

    files.ask(call(2), &ask(0));
    assert_eq!(told(), (call(2), Follows::Nothing, Some(true)));
    files.ask(call(3), b"{}");
    assert_eq!(told(), (call(3), Follows::Nothing, None));
    files.drain();
    files.ask(call(4), &ask(0));
    assert_eq!(told(), (call(4), Follows::Nothing, None));
}

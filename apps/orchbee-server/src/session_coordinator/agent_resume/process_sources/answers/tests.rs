//! An answer is read on while its model writes it, by what SQLite 3 wrote in agy's table with pages
//! of 512 bytes. `samples` holds a conversation of eight whole steps whose log then took the ninth,
//! an answer, in three transactions as it grew over several pages; and the same one after a
//! checkpoint, whose log started anew over what the old one leaves and holds the ninth step whole
//! and then the start of the next.
use super::{AnswerReader, WrittenAnswer};
use std::{fs, path::PathBuf};

const ID: &str = "0a1b2c3d-1111-4aaa-8bbb-000000000001";
const ANSWER: &[u8] = include_bytes!("tests/samples/answer.db");
const ANSWER_LOG: &[u8] = include_bytes!("tests/samples/answer.db-wal");
const NEXT: &[u8] = include_bytes!("tests/samples/next.db");
const NEXT_LOG: &[u8] = include_bytes!("tests/samples/next.db-wal");
/// How many bytes of each log the transactions before its last one take.
const ANSWER_BEFORE: usize = 4320;
const NEXT_BEFORE: usize = 4856;

/// A home folder under the system temporary directory, removed on drop.
struct Home(PathBuf);

impl Home {
    fn new() -> Self {
        let mut nonce = [0; 16];
        getrandom::fill(&mut nonce).unwrap();
        let home = std::env::temp_dir().join(format!(
            "orchbee-answers-{:032x}",
            u128::from_le_bytes(nonce)
        ));
        fs::create_dir_all(home.join(".gemini/antigravity-cli/conversations")).unwrap();
        Self(home)
    }

    fn keep(&self, database: &[u8], log: &[u8]) {
        let conversations = self.0.join(".gemini/antigravity-cli/conversations");
        fs::write(conversations.join(format!("{ID}.db")), database).unwrap();
        fs::write(conversations.join(format!("{ID}.db-wal")), log).unwrap();
    }
}

impl Drop for Home {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

fn rounding(sentences: usize) -> Option<WrittenAnswer> {
    let sentence =
        "The total adds each line before it rounds, so a long order can end one cent off. ";
    Some(WrittenAnswer {
        step: 8,
        text: format!("## Rounding\n\n{}", sentence.repeat(sentences)),
    })
}

#[test]
fn an_answer_is_read_on_while_its_model_writes_it() {
    let home = Home::new();
    let mut reader = AnswerReader::default();
    let mut read = || reader.read(&home.0, ID).unwrap();

    home.keep(ANSWER, &ANSWER_LOG[..ANSWER_BEFORE]);
    assert_eq!(read(), rounding(1));
    // Part of a transaction says nothing yet.
    home.keep(ANSWER, &ANSWER_LOG[..ANSWER_LOG.len() - 1]);
    assert_eq!(read(), rounding(1));
    home.keep(ANSWER, ANSWER_LOG);
    assert_eq!(read(), rounding(12));

    // The answer is whole, and the model begins the next one.
    home.keep(NEXT, &NEXT_LOG[..NEXT_BEFORE]);
    assert_eq!(read(), None);
    home.keep(NEXT, NEXT_LOG);
    let tax = Some(WrittenAnswer {
        step: 9,
        text: "Then the tax: 税 is added last.".to_owned(),
    });
    assert_eq!(read(), tax);
    // One that reads the conversation for the first time finds the same.
    assert_eq!(AnswerReader::default().read(&home.0, ID).unwrap(), tax);
}

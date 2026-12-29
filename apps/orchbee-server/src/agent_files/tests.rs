use super::*;
use orchbee_workbench_protocol::{AgentConversationProvider, WorkbenchMachineId};
use std::{
    fs,
    path::Path,
    sync::atomic::{AtomicBool, AtomicU64, Ordering},
};

/// A conversation of an Antigravity, as its files name it.
const MINE: &str = "0f8fad5b-d9cb-469f-a165-70867728950e";
/// Longer than any pause before a machine is asked again.
const LATER: Duration = Duration::from_secs(120);

/// Another machine: the files its Agents keep, and what its process is asked.
struct Machine {
    home: PathBuf,
    reader: Reader,
    serves: AtomicBool,
    asked: AtomicU64,
    asks: Mutex<Vec<(CallId, Question, Arc<Hears>)>>,
}

impl Machine {
    fn new() -> Arc<Self> {
        let mut nonce = [0; 16];
        getrandom::fill(&mut nonce).unwrap();
        let home = std::env::temp_dir().join(format!(
            "orchbee-other-machine-{:032x}",
            u128::from_le_bytes(nonce)
        ));
        Arc::new(Self {
            reader: Reader::new(Some(home.clone())),
            home,
            serves: AtomicBool::new(true),
            asked: AtomicU64::new(0),
            asks: Mutex::default(),
        })
    }

    /// Writes the first line of the transcript of [`MINE`].
    fn begin(&self) {
        let logs = Path::new(".gemini/antigravity-cli/brain")
            .join(MINE)
            .join(".system_generated/logs");
        let logs = self.home.join(logs);
        fs::create_dir_all(&logs).unwrap();
        fs::write(logs.join("transcript_full.jsonl"), "{}\n").unwrap();
    }

    fn open(&self) -> usize {
        self.asks.lock().unwrap().len()
    }

    /// Tells every open ask what the files say now.
    fn tells(&self) {
        let asks: Vec<_> = (self.asks.lock().unwrap().iter())
            .map(|(_, question, hears)| (question.clone(), Arc::clone(hears)))
            .collect();
        for (question, hears) in asks {
            let answer = self.reader.answer(&question);
            hears(Heard::Parts(serde_json::to_vec(&answer).unwrap()));
        }
    }

    /// Loses its process, or the way to it.
    fn fails(&self) {
        let lost = std::mem::take(&mut *self.asks.lock().unwrap());
        drop(lost);
    }
}

impl Exchange for Arc<Machine> {
    fn ask(&self, _: &WorkbenchPlacement, ask: Vec<u8>, hears: Arc<Hears>) -> Option<CallId> {
        if !self.serves.load(Ordering::Relaxed) {
            return None;
        }
        let call = CallId::new(self.asked.fetch_add(1, Ordering::Relaxed) + 1).unwrap();
        let Ask { question, .. } = serde_json::from_slice(&ask).unwrap();
        self.asks.lock().unwrap().push((call, question, hears));
        Some(call)
    }

    fn end(&self, _: &WorkbenchPlacement, call: CallId) {
        let ended = {
            let mut asks = self.asks.lock().unwrap();
            let at = asks.iter().position(|(open, ..)| *open == call);
            at.map(|at| asks.swap_remove(at))
        };
        drop(ended);
    }
}

impl Drop for Machine {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.home);
    }
}

fn elsewhere() -> WorkbenchPlacement {
    let machine = WorkbenchMachineId::parse("00000000000000000000000000000009");
    WorkbenchPlacement::Machine(machine.unwrap())
}

fn question(subagent: Option<&str>) -> Question {
    Question::Known {
        conversation: AgentConversationName {
            provider: AgentConversationProvider::Antigravity,
            conversation_id: MINE.to_owned(),
        },
        subagent: subagent.map(str::to_owned),
    }
}

#[test]
fn what_a_machine_told_last_stands_until_it_tells_more() {
    let machine = Machine::new();
    machine.begin();
    let files = AgentFiles::new(None);
    files.connect(Box::new(Arc::clone(&machine)));
    let there = elsewhere();
    let now = Instant::now();
    let kept = |at| {
        files
            .kept(&there, question(None), at)
            .map(|(_, answer)| answer)
    };

    // Nobody waits for the machine, and however often it is wanted, it is asked once.
    assert_eq!(kept(now), Err(Unsaid::Yet));
    assert_eq!(kept(now), Err(Unsaid::Yet));
    assert_eq!(machine.open(), 1);
    machine.tells();
    let told = kept(now).unwrap();
    assert!(matches!(
        &told,
        Answer::Known {
            conversation: Some(_)
        }
    ));

    // It goes away, is asked nothing meanwhile, and goes on by itself when it is back.
    machine.serves.store(false, Ordering::Relaxed);
    machine.fails();
    assert_eq!(kept(now), Ok(told.clone()));
    assert_eq!(kept(now + LATER), Ok(told.clone()));
    assert_eq!(machine.open(), 0);
    machine.serves.store(true, Ordering::Relaxed);
    assert_eq!(kept(now + 2 * LATER), Ok(told));
    assert_eq!(machine.open(), 1);

    // Once nobody wants it any more, the ask ends and nothing is left of what it told.
    files.settle(now + 3 * LATER);
    assert_eq!(machine.open(), 0);
    assert_eq!(kept(now + 3 * LATER), Err(Unsaid::Yet));
}

#[test]
fn a_machine_whose_process_fails_is_asked_again_ever_later() {
    let machine = Machine::new();
    let files = AgentFiles::new(None);
    files.connect(Box::new(Arc::clone(&machine)));
    let there = elsewhere();
    let now = Instant::now();
    let kept = |at| {
        files
            .kept(&there, question(None), at)
            .map(|(_, answer)| answer)
    };

    for failures in 1..=FAILURES {
        assert_eq!(kept(now + failures * LATER), Err(Unsaid::Yet));
        assert_eq!(machine.open(), 1);
        machine.fails();
        // Not at once, as a process that ends right away would then start in a loop.
        assert!(kept(now).is_err());
        assert_eq!(machine.open(), 0);
    }
    assert_eq!(kept(now), Err(Unsaid::Failed));
    assert_eq!(kept(now + (FAILURES + 1) * LATER), Err(Unsaid::Failed));
    machine.tells();
    assert_eq!(kept(now), Ok(Answer::Known { conversation: None }));
}

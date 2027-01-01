use super::*;
use orchbee_workbench_protocol::{AgentConversationProvider, WorkbenchMachineId};
use std::{
    fs,
    path::Path,
    sync::atomic::{AtomicBool, AtomicU64, Ordering},
    thread,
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
    asks: Mutex<Vec<(CallId, Ask, Arc<Hears>)>>,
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
        self.tell(|question| self.reader.answer(question));
    }

    /// Tells every open ask `answer`.
    fn says(&self, answer: &Answer) {
        self.tell(|_| answer.clone());
    }

    /// Tells every open ask what `answer` says to it, which ends those for how it is this moment.
    fn tell(&self, answer: impl Fn(&Question) -> Answer) {
        let asks = std::mem::take(&mut *self.asks.lock().unwrap());
        for (_, ask, hears) in &asks {
            let answer = answer(&ask.question);
            hears(Heard::Parts(serde_json::to_vec(&answer).unwrap()));
        }
        let lasting = asks.into_iter().filter(|(_, ask, _)| ask.lasts > 0);
        self.asks.lock().unwrap().extend(lasting);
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
        let ask = serde_json::from_slice(&ask).unwrap();
        self.asks.lock().unwrap().push((call, ask, hears));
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

fn mine() -> AgentConversationName {
    AgentConversationName {
        provider: AgentConversationProvider::Antigravity,
        conversation_id: MINE.to_owned(),
    }
}

fn question(subagent: Option<&str>) -> Question {
    Question::Known {
        conversation: mine(),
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

#[test]
fn an_answer_under_way_grows_by_what_its_machine_tells_of_it() {
    let machine = Machine::new();
    let files = AgentFiles::new(None);
    files.connect(Box::new(Arc::clone(&machine)));
    let there = elsewhere();
    let written = || {
        let answer = files.written(&there, &mine());
        answer.map(|answer| (answer.step, answer.text))
    };
    let answer = |step, text: &str| Answer::Written {
        answer: Some(WrittenAnswer {
            step,
            text: text.to_owned(),
        }),
    };

    assert_eq!(written(), None);
    machine.says(&answer(7, "Mars is"));
    machine.says(&Answer::Gained {
        from: 7,
        text: " red".to_owned(),
    });
    assert_eq!(written(), Some((7, "Mars is red".to_owned())));

    // An ask that comes after it hears the whole again, and never goes on from what another was told.
    machine.fails();
    assert_eq!(written(), Some((7, "Mars is red".to_owned())));
    machine.says(&Answer::Gained {
        from: 11,
        text: " and cold".to_owned(),
    });
    assert_eq!(written(), Some((7, "Mars is red".to_owned())));
    machine.says(&answer(7, "Mars is red and dry"));
    assert_eq!(written(), Some((7, "Mars is red and dry".to_owned())));
}

/// The run that is the process `pid`, and what the Session saw of it, known in `known`.
fn run(pid: u32, known: Option<&str>) -> (RunProbe, Seen) {
    let anchor = RunAnchor {
        pid,
        created: u64::MAX,
    };
    let probe = RunProbe {
        agent: Agent::Pi,
        anchor,
        processes: vec![anchor],
        parent: None,
        directory: None,
        named: None,
        returns: None,
        found: None,
        shared_directory: false,
        others: Vec::new(),
    };
    let known = known.map(|session| orchbee_agent_records::Known {
        session: session.to_owned(),
        stored: true,
    });
    let seen = Seen {
        known,
        ..Seen::default()
    };
    (probe, seen)
}

/// A store tells the sessions of one folder apart only by which runs there are, and the machine is
/// not asked anew for every save.
#[test]
fn what_a_store_told_of_runs_counts_while_they_are_the_same_and_a_message_always() {
    let machine = Machine::new();
    let files = AgentFiles::new(None);
    files.connect(Box::new(Arc::clone(&machine)));
    let there = elsewhere();
    let held = |runs: &[(RunProbe, Seen)]| -> Vec<(u32, Option<String>)> {
        (files.sessions(&there, runs.to_vec()).into_iter())
            .map(|told| (told.run.pid, told.session.map(|held| held.id)))
            .collect()
    };
    let told = |sessions: &[Option<(SessionSource, &str)>]| Answer::Sessions {
        read: 1,
        sessions: (sessions.iter())
            .map(|session| {
                session.map(|(source, id)| HeldSession {
                    source,
                    id: id.to_owned(),
                    config_directory: None,
                })
            })
            .collect(),
    };
    let (stored, sent) = (SessionSource::SessionStore, SessionSource::Message);

    let first = run(1, None);
    assert_eq!(held(std::slice::from_ref(&first)), []);
    machine.says(&told(&[Some((stored, "a"))]));
    assert_eq!(
        held(std::slice::from_ref(&first)),
        [(1, Some("a".to_owned()))]
    );
    assert_eq!(files.sessions_told(), 1);

    // Another run may have written that one, and so says nothing of it until the machine is asked
    // about both.
    let both = [first, run(2, None)];
    assert_eq!(held(&both), []);
    files.hear_sessions(vec![(there.clone(), both.to_vec())], Duration::ZERO);
    assert_eq!(held(&both), []);
    thread::scope(|scope| {
        scope.spawn(|| files.hear_sessions(vec![(there.clone(), both.to_vec())], LATER));
        while machine.open() == 0 {
            thread::yield_now();
        }
        machine.says(&told(&[Some((sent, "a")), Some((stored, "b"))]));
    });
    let both_held = [(1, Some("a".to_owned())), (2, Some("b".to_owned()))];
    assert_eq!(held(&both), both_held);
    assert_eq!(files.sessions_told(), 2);

    // The second is known in another one by now, which the store was not told.
    let [first, _] = both;
    assert_eq!(held(&[first, run(2, Some("c"))]), both_held[..1]);
}

#[test]
fn an_action_waits_for_the_machine_no_longer_than_it_says() {
    let machine = Machine::new();
    let files = AgentFiles::new(None);
    files.connect(Box::new(Arc::clone(&machine)));
    let there = elsewhere();
    let anchor = RunAnchor {
        pid: 7,
        created: u64::MAX,
    };
    let probe = RunProbe {
        agent: Agent::Antigravity,
        anchor,
        processes: vec![anchor],
        parent: None,
        directory: None,
        named: None,
        returns: None,
        found: None,
        shared_directory: false,
        others: Vec::new(),
    };
    let open = |within| files.open(&there, &probe, Some(MINE), within);
    let untold = (OpenConversation::Untold, false);

    assert_eq!(open(Duration::ZERO), untold);
    assert_eq!(machine.asked.load(Ordering::Relaxed), 0, "nobody waits");
    assert_eq!(open(Duration::from_millis(10)), untold);
    assert_eq!(machine.asked.load(Ordering::Relaxed), 1);
    assert_eq!(machine.open(), 0, "an ask nobody waits for any more ends");

    let told = Answer::Open {
        open: OpenConversation::Conversation(MINE.to_owned()),
        deleted: true,
    };
    let heard = thread::scope(|scope| {
        let waits = scope.spawn(|| open(LATER));
        while machine.open() == 0 {
            thread::yield_now();
        }
        machine.says(&told);
        waits.join().unwrap()
    });
    assert_eq!(
        heard,
        (OpenConversation::Conversation(MINE.to_owned()), true)
    );

    // One whose process fails meanwhile keeps nobody waiting either.
    let lost = thread::scope(|scope| {
        let waits = scope.spawn(|| open(LATER));
        while machine.open() == 0 {
            thread::yield_now();
        }
        machine.fails();
        waits.join().unwrap()
    });
    assert_eq!(lost, untold);
}

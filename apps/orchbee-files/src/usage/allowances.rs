//! What the accounts of this machine may still use, known without the ledger and within
//! milliseconds, so that a Client may ask whenever an Agent did something: from the ends of the
//! records Codex wrote last, from what Claude Code and Antigravity handed over, and from a small file
//! of what was known before, which a look at all records brings up to date too. Nobody but this
//! machine is asked, unless a Client has an Agent ask (`press`).

use std::{
    collections::BTreeSet,
    path::{Path, PathBuf},
    sync::{Arc, Mutex, MutexGuard, PoisonError, mpsc},
    thread,
    time::Duration,
};

use orchbee_agent_records::usage::{
    HandedOver, Record, UsageAgent, homes, last_used, named_home, newest_codex_records,
};
use orchbee_files_protocol::{
    UsageAllowances, UsageAnswer, UsageLimits, UsageRefusal, UsageWindow,
};
use orchbee_local_runtime::{DataRoot, LogLevel, LogValue, PrivateCache, log_event};

use super::{
    accounts::{Accounts, IN_USE},
    known::{Known, Register},
    press::{self, Refusal},
    programs::Programs,
    stamp::{digest, now},
};

/// Names the lock and the staging file of the register's file.
const RECORD: &str = "limits";
/// A build that lays the register out anew gives it a new name, so that an older one beside it
/// does not replace what it cannot read.
const FILE: &str = "limits-1";
const MAXIMUM_BYTES: usize = 4 * 1024 * 1024;
/// The Agents whose providers tell them how much their account may use.
const TOLD: [UsageAgent; 3] = [
    UsageAgent::ClaudeCode,
    UsageAgent::Codex,
    UsageAgent::Antigravity,
];
/// How long a press waits for its run, a little less than the Server waits for the press.
const PRESSED: Duration = Duration::from_secs(100);

/// What is known, shared by every question of one process.
pub(super) struct Allowances {
    /// Where the register is kept; without it every process starts from nothing.
    folder: Option<PathBuf>,
    /// Where Agents hand over what they were told.
    told: Option<PathBuf>,
    /// Where an Agent's own command runs.
    empty: Option<PathBuf>,
    programs: Programs,
    state: Mutex<State>,
}

#[derive(Default)]
struct State {
    register: Register,
    handed_over: HandedOver,
    /// The file as it was last read or written, and the accounts it holds.
    stored: Vec<u8>,
    stored_accounts: Vec<Known>,
    /// The folders of Agents whose own command answered when it was asked last.
    answered: BTreeSet<(UsageAgent, String)>,
    /// Whether the log says already that the file cannot be written.
    failed: bool,
}

impl Allowances {
    /// Reads nothing until it is asked.
    pub(super) fn new(root: Option<&DataRoot>) -> Self {
        Self {
            folder: root.map(DataRoot::usage),
            told: root.map(DataRoot::told_limits),
            empty: root.map(DataRoot::asked_limits),
            programs: Programs::default(),
            state: Mutex::default(),
        }
    }

    /// What the providers still allow, unless that is still the state `known` names.
    pub(super) fn answer(&self, known: Option<&str>) -> UsageAnswer {
        let limits = self.standing();
        if known == Some(&limits.version) {
            UsageAnswer::Unchanged {}
        } else {
            UsageAnswer::Limits { limits }
        }
    }

    /// Has `agent` itself ask what the account that an answer calls `name`, with the key `id`, may
    /// still use, and tells what is known then.
    pub(super) fn press(
        self: &Arc<Self>,
        agent: &str,
        name: &str,
        id: Option<&str>,
    ) -> UsageAnswer {
        match self.run(agent, name, id) {
            Ok(()) => UsageAnswer::Asked {
                limits: self.standing(),
            },
            Err(Refusal { reason, until }) => UsageAnswer::Refused { reason, until },
        }
    }

    /// Has a thread of its own ask, and waits for it. A run that takes too long goes on, and what it
    /// finds is there for the next question.
    fn run(self: &Arc<Self>, agent: &str, name: &str, id: Option<&str>) -> Result<(), Refusal> {
        let named = |known: &&Known| {
            known.agent.id() == agent
                && match (known.id(), id) {
                    (Some(own), Some(id)) => own == id,
                    _ => known.name == name,
                }
        };
        let pressed = self.look().register.accounts.iter().find(named).cloned();
        let pressed = pressed.ok_or(UsageRefusal::Failed)?;
        let allowances = Arc::clone(self);
        let (ended, end) = mpsc::channel();
        thread::Builder::new()
            .name("orchbee-files-press".into())
            .spawn(move || {
                // Nobody waits any longer when it took too long.
                let _ = ended.send(allowances.ask(&pressed));
            })
            .map_err(|_| UsageRefusal::Failed)?;
        end.recv_timeout(PRESSED)
            .map_err(|_| UsageRefusal::Failed)?
    }

    /// Asks, and takes up what the provider said.
    fn ask(&self, pressed: &Known) -> Result<(), Refusal> {
        let (Some(folder), Some(empty)) = (&self.folder, &self.empty) else {
            return Err(UsageRefusal::Failed.into());
        };
        let home = Path::new(&pressed.home);
        let named = self.lock().handed_over.named(home).map(Path::to_owned);
        let named = named.or_else(|| named_home(pressed.agent, home));
        let named = named.ok_or(UsageRefusal::SignedOut)?;
        let own = (pressed.agent, pressed.home.clone());
        let answered = self.lock().answered.remove(&own);
        let told = press::ask(
            pressed.agent,
            &pressed.home,
            &named,
            folder,
            empty,
            answered,
        )?;
        let mut state = self.look();
        state.answered.insert(own);
        let own = state.register.told_all(pressed, told);
        self.save(&mut state);
        if own {
            Ok(())
        } else {
            Err(UsageRefusal::SignedOut.into())
        }
    }

    /// Each account with what is known of it now, and a number that rises with every change.
    pub(super) fn known(&self) -> (Vec<Known>, u64) {
        let state = self.look();
        (state.register.accounts.clone(), state.register.changes())
    }

    /// Takes up `named`, the accounts as a look at all records calls them, and has `records`, those
    /// Codex wrote last, looked at from now on.
    pub(super) fn learn(&self, mut named: Vec<Known>, records: Vec<Record>) {
        named.retain(|known| TOLD.contains(&known.agent));
        let mut state = self.lock();
        self.load(&mut state);
        state.register.name(named);
        state.register.follow(records);
        self.save(&mut state);
    }

    fn standing(&self) -> UsageAllowances {
        let asks = self.programs.found(&TOLD);
        let now = now();
        let mut known = self.look().register.accounts.clone();
        known.retain(|known| !known.told.is_empty() || known.used + IN_USE > now);
        // In an order that does not change with what is learned.
        known.sort_by(|one, other| (one.agent, &one.name).cmp(&(other.agent, &other.name)));
        let accounts = Accounts::told(&known);
        let mut limits = accounts.limits(now);
        let moved = moved(&known, &limits);
        limits.extend(moved);
        let mut allowances = UsageAllowances {
            version: String::new(),
            accounts: accounts.named(),
            limits,
            asks: asks.iter().map(|agent| agent.id().to_owned()).collect(),
        };
        allowances.fit();
        allowances.version = version(&allowances);
        allowances
    }

    /// Brings what is known up to date.
    fn look(&self) -> MutexGuard<'_, State> {
        let now = now();
        let mut state = self.lock();
        self.load(&mut state);
        let State {
            register,
            handed_over,
            ..
        } = &mut *state;
        for agent in TOLD {
            for home in homes(agent) {
                if let Some(name) = home.to_str() {
                    register.meet(agent, name, || last_used(&home));
                }
            }
        }
        let words = self
            .told
            .iter()
            .flat_map(|told| handed_over.news(told, now));
        for word in words {
            let at = word.limits.first().map(|limits| limits.at);
            if let Some((home, at)) = word.home.to_str().zip(at) {
                let whose = (word.agent, word.account, home);
                register.hear(whose, at, word.limits);
                if let Some(model) = word.model {
                    register.work(whose, at, model);
                }
            }
        }
        register.read_ends(newest_codex_records());
        register.let_go(now);
        self.save(&mut state);
        state
    }

    /// Takes up what another process stored since.
    fn load(&self, state: &mut State) {
        let Some(folder) = &self.folder else {
            return;
        };
        // What cannot be read now is read by the next look.
        if let Ok(Some(bytes)) = PrivateCache::read_existing(folder, FILE, MAXIMUM_BYTES) {
            state.take(bytes);
        }
    }

    /// Stores the register when it knows of the accounts what the file does not.
    fn save(&self, state: &mut State) {
        let Some(folder) = &self.folder else {
            return;
        };
        if state.register.accounts == state.stored_accounts {
            return;
        }
        let saved = PrivateCache::acquire(folder, RECORD).and_then(|mut cache| {
            if let Some(bytes) = cache.read(FILE, MAXIMUM_BYTES)? {
                state.take(bytes);
            }
            let bytes = serde_json::to_vec(&state.register)?;
            cache.replace(FILE, &bytes)?;
            state.stored = bytes;
            state.stored_accounts.clone_from(&state.register.accounts);
            Ok(())
        });
        // While another process writes, the next look tries again.
        if let Err(error) = saved
            && error.kind() != std::io::ErrorKind::WouldBlock
            && !std::mem::replace(&mut state.failed, true)
        {
            log_event(
                LogLevel::Warning,
                "usage-limits-not-saved",
                &[("error", LogValue::from(error.kind()))],
            );
        }
    }

    /// A panic ends the process, so a poisoned lock is never observed.
    fn lock(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

impl State {
    /// Takes up `bytes`, the file, unless they are known. A damaged one is replaced by the next save.
    fn take(&mut self, bytes: Vec<u8>) {
        if bytes == self.stored {
            return;
        }
        if let Ok(stored) = serde_json::from_slice::<Register>(&bytes) {
            self.stored_accounts.clone_from(&stored.accounts);
            self.register.join(stored);
        }
        self.stored = bytes;
    }
}

/// What stands beside `limits` for those of single models that were used since: the same windows,
/// without how much of them is used. An Agent is told that by the answer to a question alone, and a
/// Client knows by this that it is worth one.
fn moved(known: &[Known], limits: &[UsageLimits]) -> Vec<UsageLimits> {
    let moved = limits.iter().filter_map(|told| {
        let models = told.windows.first()?.models.as_deref()?;
        let at = known[told.account].used_at(models)?;
        let windows = told.windows.iter().map(|window| UsageWindow {
            used: None,
            reached: Vec::new(),
            ..window.clone()
        });
        (at > told.at).then(|| UsageLimits {
            account: told.account,
            plan: told.plan.clone(),
            at,
            windows: windows.collect(),
        })
    });
    moved.collect()
}

/// Names what `allowances` say, the same in every process.
fn version(allowances: &UsageAllowances) -> String {
    digest(&serde_json::to_vec(allowances).unwrap_or_default())
}

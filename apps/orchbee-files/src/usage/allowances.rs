//! What the accounts of this machine may still use, known without the ledger and within
//! milliseconds, so that a Client may ask whenever an Agent did something: from the ends of the
//! records Codex wrote last, from what Claude Code handed over, and from a small file of what was
//! known before, which a look at all records brings up to date too. Nobody but this machine is
//! asked.

use std::{
    path::PathBuf,
    sync::{Mutex, MutexGuard, PoisonError},
    time::SystemTime,
};

use orchbee_agent_records::{
    system_milliseconds,
    usage::{HandedOver, Record, UsageAgent, homes, last_used, newest_codex_records},
};
use orchbee_files_protocol::{UsageAllowances, UsageAnswer};
use orchbee_local_runtime::{DataRoot, LogLevel, LogValue, PrivateCache, log_event};
use sha2::{Digest, Sha256};

use super::{
    accounts::Accounts,
    known::{Known, Register},
    ledger::DAY,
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
/// How long an account of which nothing is told stays in an answer after its last use, in
/// milliseconds: a plan is paid by the month.
const LISTED: u64 = 30 * DAY;

/// What is known, shared by every question of one process.
pub(super) struct Allowances {
    /// Where the register is kept; without it every process starts from nothing.
    folder: Option<PathBuf>,
    /// Where Agents hand over what they were told.
    told: Option<PathBuf>,
    state: Mutex<State>,
}

#[derive(Default)]
struct State {
    register: Register,
    handed_over: HandedOver,
    /// The file as it was last read or written, and the accounts it holds.
    stored: Vec<u8>,
    stored_accounts: Vec<Known>,
    /// Whether the log says already that the file cannot be written.
    failed: bool,
}

impl Allowances {
    /// Reads nothing until it is asked.
    pub(super) fn new(root: Option<&DataRoot>) -> Self {
        Self {
            folder: root.map(DataRoot::usage),
            told: root.map(DataRoot::told_limits),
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
        let now = now();
        let mut known = self.look().register.accounts.clone();
        known.retain(|known| !known.told.is_empty() || known.used + LISTED > now);
        // In an order that does not change with what is learned.
        known.sort_by(|one, other| (one.agent, &one.name).cmp(&(other.agent, &other.name)));
        let accounts = Accounts::told(&known);
        let mut allowances = UsageAllowances {
            version: String::new(),
            accounts: accounts.named(),
            limits: accounts.limits(now),
            asks: Vec::new(),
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
            if let Some(home) = word.home.to_str() {
                let who = (UsageAgent::ClaudeCode, word.account, home);
                register.hear(who, word.limits.at, vec![word.limits]);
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

/// Names what `allowances` say, the same in every process.
fn version(allowances: &UsageAllowances) -> String {
    let told = serde_json::to_vec(allowances).unwrap_or_default();
    let digest = Sha256::digest(told);
    digest[..8]
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect()
}

/// The time in Unix milliseconds.
fn now() -> u64 {
    system_milliseconds(Ok(SystemTime::now())).unwrap_or(0)
}

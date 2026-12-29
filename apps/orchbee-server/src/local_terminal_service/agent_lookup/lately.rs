//! What was read lately, by what was asked, for readings that take a while: who asks the same while it
//! is being read waits for that reading, and a reading stands a minute. One that failed stands only
//! for those who waited for it.
use std::{
    sync::{Arc, Mutex, PoisonError},
    time::{Duration, Instant},
};

/// How long a reading stands.
const KEEP: Duration = Duration::from_secs(60);
/// How long a failed one does.
const KEEP_FAILED: Duration = Duration::from_secs(1);
/// How many readings are kept, the oldest going first.
const MOST: usize = 8;

/// One reading, locked while it is made.
type Reading<Value> = Arc<Mutex<Option<Read<Value>>>>;

struct Read<Value> {
    at: Instant,
    /// None where it failed.
    value: Option<Value>,
}

pub(super) struct Lately<Key, Value>(Mutex<Vec<(Key, Reading<Value>)>>);

impl<Key, Value> Default for Lately<Key, Value> {
    fn default() -> Self {
        Self(Mutex::default())
    }
}

impl<Key: PartialEq, Value: Clone> Lately<Key, Value> {
    /// What was read for `key` lately, or what `read` reads now. It may wait as long as `read` takes.
    pub(super) fn read(&self, key: Key, read: impl FnOnce() -> Option<Value>) -> Option<Value> {
        let reading = {
            let mut all = self.0.lock().unwrap_or_else(PoisonError::into_inner);
            let known = all.iter().position(|(of, _)| *of == key);
            let (key, reading) =
                known.map_or_else(|| (key, Reading::default()), |at| all.remove(at));
            if all.len() == MOST {
                all.remove(0);
            }
            all.push((key, Arc::clone(&reading)));
            reading
        };
        let mut reading = reading.lock().unwrap_or_else(PoisonError::into_inner);
        if let Some(Read { at, value }) = &*reading {
            let stands = if value.is_some() { KEEP } else { KEEP_FAILED };
            if at.elapsed() < stands {
                return value.clone();
            }
        }
        let value = read();
        *reading = Some(Read {
            at: Instant::now(),
            value: value.clone(),
        });
        value
    }
}

//! When the Client reads a machine's checkpoints again: how long one read may take, how long a
//! sampled checkpoint stays valid, how often sampled facts refresh, and how failed reads back off.

// module-layer: values

use std::time::Duration;

/// The longest one checkpoint read may take.
pub const READ_TIMEOUT: Duration = Duration::from_secs(5);
/// A sampled observation stays valid this long after its read completed, through failed refreshes,
/// reset subscriptions and carrier blips; only sustained loss withdraws it.
pub const FRESH_FOR: Duration = Duration::from_secs(10);
/// Host process titles and optional external Git observations have no committed notification
/// source. Only collectors requesting those observations sample; canonical metadata follows
/// invalidations.
pub const SAMPLE_INTERVAL: Duration = Duration::from_secs(2);
/// A sampled read shares the carrier with the terminals. Its cooldown stretches to this many times
/// the read, so Workspaces reporting Git normally take at most a quarter of the carrier. The cap
/// lets the next five-second read complete before the last checkpoint ages out.
const SAMPLE_DUTY: u32 = 3;
const MAXIMUM_SAMPLE_COOLDOWN: Duration = Duration::from_secs(4);

/// The wait before the next sampled read, after a sampled read that took `took`.
#[must_use]
pub fn sample_cooldown(took: Duration) -> Duration {
    took.saturating_mul(SAMPLE_DUTY)
        .clamp(SAMPLE_INTERVAL, MAXIMUM_SAMPLE_COOLDOWN)
}

/// The wait before the next attempt after `failures` failed ones, which it counts up. Failed
/// admission and reads retry independently of successful state subscriptions: this is bounded
/// recovery backoff, never a periodic read of a successful canonical checkpoint.
pub fn retry_after(failures: &mut u8) -> Duration {
    let delay = Duration::from_millis((500_u64 << (*failures).min(6)).min(30_000));
    *failures = failures.saturating_add(1);
    delay
}

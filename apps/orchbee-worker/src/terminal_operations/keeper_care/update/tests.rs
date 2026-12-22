use std::time::{Duration, Instant};

use super::{BLOCKED, KeeperUpdate, PATIENCE};
use crate::diagnostic_events;
use orchbee_local_runtime::LogValue;

/// A due update that cannot begin counts as a failed attempt once it could not for the bound in a
/// row, naming what it waited at, so after a few of them the moves go on under the old Keeper
/// instead of waiting for it forever.
#[test]
fn an_update_that_cannot_begin_fails_after_the_bound() {
    let _ = diagnostic_events::take_noted();
    let mut update = KeeperUpdate::new(Instant::now());
    let mut began = Instant::now();
    for attempt in 1..=PATIENCE {
        update.blocked("wait-attach", began);
        update.blocked(
            "wait-attach",
            began + BLOCKED.saturating_sub(Duration::from_millis(1)),
        );
        assert_eq!(update.attempts.failures(), attempt - 1);
        update.blocked("wait-attach", began + BLOCKED);
        assert_eq!(update.attempts.failures(), attempt);
        began += BLOCKED + Duration::from_secs(1);
    }
    let noted = diagnostic_events::take_noted();
    assert_eq!(noted.len(), usize::try_from(PATIENCE).unwrap());
    for (event, fields) in noted {
        assert_eq!(event, "keeper-update-failed");
        assert!(
            fields
                .iter()
                .any(|(name, value)| *name == "step" && *value == LogValue::Token("wait-attach"))
        );
    }
}

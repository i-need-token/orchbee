//! A refusal the successor names in its exit code reaches the `orchbee.server.restart` document
//! under its own reason. Folding one into another hides why a restart was refused, as
//! `not-recorded` once read as `busy`.
use orchbee_local_runtime::RestartRefusal;

use super::{Restart, reply, workflow};
use crate::{invocation::OutputFormat, localization::Locale};

#[test]
fn every_successor_refusal_is_reported_under_its_own_name() -> Result<(), Box<dyn std::error::Error>>
{
    let mut reported = 0;
    for code in 0..=u32::from(u8::MAX) {
        let Some(refusal) = RestartRefusal::from_code(code) else {
            continue;
        };
        let Some(restart @ Restart::Refused(_)) = workflow::reported(refusal) else {
            continue;
        };
        let output = reply::render(restart, None, false, OutputFormat::Json, Locale::EnUs);
        let document: serde_json::Value = serde_json::from_slice(&output.stdout)?;
        assert_eq!(
            document["result"]["outcome"],
            "refused",
            "{}",
            refusal.name()
        );
        assert_eq!(document["result"]["reason"], refusal.name());
        assert_eq!(output.status, 3, "{}", refusal.name());
        reported += 1;
    }
    assert!(reported > 0);
    let not_recorded = workflow::reported(RestartRefusal::NotRecorded)
        .ok_or("a not-recorded refusal reports an outcome")?;
    let output = reply::render(not_recorded, None, false, OutputFormat::Json, Locale::EnUs);
    let document: serde_json::Value = serde_json::from_slice(&output.stdout)?;
    assert_eq!(document["result"]["reason"], "not-recorded");
    Ok(())
}

/// The restart waits for managed machines only while some are queued or installing, and never
/// past five minutes from the wait's start, so an unreachable machine cannot hold the Session.
#[test]
fn the_machines_wait_goes_on_once_none_is_pending_or_five_minutes_passed() {
    use std::time::{Duration, Instant};
    let began = Instant::now();
    let at = |seconds| began + Duration::from_secs(seconds);
    assert!(workflow::waits_for_machines(2, began, at(0)));
    assert!(workflow::waits_for_machines(1, began, at(299)));
    assert!(!workflow::waits_for_machines(1, began, at(300)));
    assert!(!workflow::waits_for_machines(0, began, at(1)));
}

/// The receipt says how many managed machines were still installing when the wait for them ended,
/// or null when the restart did not wait, in every outcome its schema admits.
#[test]
fn the_receipt_reports_the_machines_still_pending_or_null() -> Result<(), Box<dyn std::error::Error>>
{
    let schema: serde_json::Value =
        serde_json::from_str(include_str!("../schemas/orchbee.server.restart.json"))?;
    let validator = jsonschema::draft202012::new(&schema)?;
    for (restart, pending) in [
        (Restart::Restarted, Some(2)),
        (Restart::TimedOut, None),
        (Restart::Failed(super::FailedPhase::Takeover), Some(0)),
    ] {
        let output = reply::render(restart, pending, false, OutputFormat::Json, Locale::EnUs);
        let document: serde_json::Value = serde_json::from_slice(&output.stdout)?;
        validator
            .validate(&document)
            .map_err(|error| error.to_string())?;
        assert_eq!(
            document["result"]["machinesPending"],
            serde_json::json!(pending)
        );
    }
    Ok(())
}

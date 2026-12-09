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
        let output = reply::render(restart, false, OutputFormat::Json, Locale::EnUs);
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
    let output = reply::render(not_recorded, false, OutputFormat::Json, Locale::EnUs);
    let document: serde_json::Value = serde_json::from_slice(&output.stdout)?;
    assert_eq!(document["result"]["reason"], "not-recorded");
    Ok(())
}

//! `browser profile list`: the Session's named profiles, beside Default and Temporary, which every
//! Session has and its catalog never lists. The catalog holds no logins, yet the command answers
//! `agent-pages-disabled` as every browser command does while Agents may not use web pages.

use super::{answer, registry};
use crate::{
    cli::{Output, console_interrupt::SignalWatch, execution, query, results},
    invocation::OutputFormat,
    localization::Locale,
};
use serde_json::json;
use std::time::Duration;

pub(super) fn list(format: OutputFormat, locale: Locale) -> Output {
    answer(
        execution::Capability::WorkbenchInspection,
        Duration::from_secs(5),
        (format, locale),
        |deadline, signals| {
            signals.check_before(deadline)?;
            let connected = query::stream_snapshot(deadline, signals.poll_fd());
            signals.check_before(deadline)?;
            let (mut client, snapshot) = connected?;
            registry(&mut client, &snapshot, deadline, signals)?;
            drop(client);
            Ok(json!({
                "schema": "orchbee.browser.profile.list",
                "version": 1,
                "source": results::snapshot_source(&snapshot),
                "result": {
                    "profiles": snapshot
                        .navigation
                        .browser_profiles
                        .iter()
                        .map(|profile| json!({
                            "profileId": profile.profile_id.as_str(),
                            "name": profile.name.as_str(),
                            "deleting": profile.deleting,
                        }))
                        .collect::<Vec<_>>(),
                },
            }))
        },
        |text, document| text.cli_browser_profiles(document),
    )
}

//! `--star-hint`: the hidden helper Desktop Main runs through its bundled Client for the one-time
//! hint that asks for a star on GitHub, so the window counts its days of use and claims the hint in
//! the record the TUI uses, under the same lock.

use super::Output;
use orchbee_local_runtime::{DataRoot, OneTimeHint, claim_one_time_hint, count_day_of_use};

/// Counts today, on which the person used the window, and prints whether the hint is due; or claims
/// the hint, and prints whether the window is the one Client that shows it.
pub(crate) fn run(claim: bool) -> Output {
    let answer = DataRoot::resolve(|name| std::env::var_os(name)).is_ok_and(|root| {
        if claim {
            claim_one_time_hint(&root, OneTimeHint::Star)
        } else {
            // Whoever uses the window has the desktop app.
            count_day_of_use(&root, false) == Some(OneTimeHint::Star)
        }
    });
    Output {
        status: 0,
        stdout: format!("{answer}\n").into_bytes(),
        stderr: String::new(),
        finalization: None,
    }
}

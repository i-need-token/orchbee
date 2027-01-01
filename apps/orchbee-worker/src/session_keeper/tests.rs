//! What a request that waited for the Keeper still has time for.
use super::{BETWEEN_REQUESTS_BUDGET, REQUEST_SHARE};
use crate::host_connection::Pacing;
use std::time::Instant;

/// However late the Keeper is and however long the Host then takes to attach it, the request can
/// still ask that Host for its terminal; with the five seconds the care has, it no longer could.
#[test]
fn a_request_that_waited_for_the_keeper_still_opens_its_terminal() {
    let pacing = Pacing::default();
    let readable = Instant::now();
    pacing.begin_request_at(readable);
    let waited = readable + REQUEST_SHARE + BETWEEN_REQUESTS_BUDGET;
    assert!(pacing.start(waited, pacing.exchange_bound()).is_ok());
}

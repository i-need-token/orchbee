//! What a Session generation that adopts its predecessor's Hosts does with a Host slot the Session
//! record shows gone: the adoption at start, the replacement of a lost Worker and a restart's check
//! share this rule.

use std::time::Duration;

use orchbee_capability_node_protocol::HostEpoch;

/// How long freeing a gone Host's slot waits for the Session record's writer lock.
pub(super) const RECORD_WAIT: Duration = Duration::from_secs(2);

/// What an adoption does with a Host slot the Session record shows gone.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum GoneHost {
    /// The Host ended holding nothing a person can reach, as an empty Host ends with its Worker:
    /// its slot is freed.
    Free,
    /// The Session's Keeper may keep its programs: the adopting Worker recovers them, or frees the
    /// slot once the Keeper shows it keeps nothing of that Host.
    Recover,
    /// Its terminals ended with it.
    Lost,
}

/// The rule for a gone Host: `bound` when a settled binding names a terminal of its epoch, and
/// `keeper` while the Session's Keeper runs. A Windows Keeper also keeps background programs, which
/// no binding names, so there only the adopting Worker, which reads the Keeper, tells such a Host
/// empty; a macOS or Linux Keeper keeps terminals only.
pub(super) fn gone_host(bound: bool, keeper: bool) -> GoneHost {
    if keeper && (bound || cfg!(windows)) {
        GoneHost::Recover
    } else if bound {
        GoneHost::Lost
    } else {
        GoneHost::Free
    }
}

/// Whether one of `bound`, the Host epochs of settled bindings, is `epoch`, the one a Host's Worker
/// recorded; with none recorded, any binding might be that Host's.
pub(super) fn bound_in(
    epoch: Option<[u8; 16]>,
    bound: impl IntoIterator<Item = HostEpoch>,
) -> bool {
    let mut bound = bound.into_iter();
    match epoch {
        Some(epoch) => bound.any(|bound| bound.as_bytes() == epoch),
        None => bound.next().is_some(),
    }
}

#[cfg(test)]
mod tests;

//! What the next Worker of a Session takes over of its Host slots: the running Hosts it adopts, the
//! ended ones whose programs the Session's Keeper may have kept, which it recovers, and the slots
//! that are freed. The adoption at start, the replacement of a lost Worker and a restart's check
//! share these rules, so none of them ends or strands a program another would have kept.

use std::time::Duration;

use orchbee_capability_node_protocol::{AdoptHostKind, AdoptHostProcess, AdoptHostSlot, HostEpoch};
use orchbee_local_runtime::{HostPresence, HostSlot, HostSlotPresence, RetainedSessionRecord};

/// How long freeing a gone Host's slot waits for the Session record's writer lock.
pub(super) const RECORD_WAIT: Duration = Duration::from_secs(2);

/// The Session's Keeper as its record and its process show it.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum KeeperSeen {
    /// None runs, so a Host that ended took its programs with it.
    None,
    Running(AdoptHostProcess),
    /// One may run: it cannot be observed.
    Unknown,
}

/// The Keeper `record` names now. One still starting never ran: its creator, a Worker, is gone.
pub(super) fn session_keeper(record: &RetainedSessionRecord) -> KeeperSeen {
    match record.keeper_presence() {
        Ok(HostPresence::Running(Some(process))) => {
            crate::binding_record::registered_process(process)
                .map_or(KeeperSeen::Unknown, KeeperSeen::Running)
        }
        Ok(HostPresence::NotStarted | HostPresence::Spawning | HostPresence::Gone) => {
            KeeperSeen::None
        }
        Ok(HostPresence::Running(None) | HostPresence::Unknown) | Err(_) => KeeperSeen::Unknown,
    }
}

/// What the next Worker takes over of a Session's Host slots.
#[derive(Debug, Eq, PartialEq)]
pub(super) struct Found {
    /// The Hosts to adopt and those to recover, in slot order.
    pub(super) slots: Vec<AdoptHostSlot>,
    /// The Keeper the recoveries read, present exactly when a slot is one.
    pub(super) keeper: Option<AdoptHostProcess>,
    /// The slots of Hosts that ended and leave nothing to recover.
    pub(super) ended: Vec<HostSlot>,
    /// Whether one of those ended with terminals a person could reach.
    pub(super) lost: bool,
}

/// Decides over `hosts`, what the Session record says of each slot once the Session's last Worker
/// is gone; `bound` are the Host epochs of its settled bindings. `None` when a Host, or the Keeper
/// of one that ended, cannot be observed, so nothing may be decided yet.
///
/// A slot still spawning holds no Host: its creator was the Worker that is gone. When that Worker
/// was about to recover a Host there, the slot no longer names that Host, so while a Keeper runs
/// every epoch that a binding names and no slot does is recovered in a free slot.
pub(super) fn found(
    hosts: &[HostSlotPresence],
    bound: &[HostEpoch],
    keeper: KeeperSeen,
) -> Option<Found> {
    let mut found = Found {
        slots: Vec::new(),
        keeper: None,
        ended: Vec::new(),
        lost: false,
    };
    for host in hosts {
        let kind = match host.presence {
            HostPresence::NotStarted | HostPresence::Spawning => continue,
            HostPresence::Unknown => return None,
            HostPresence::Running(process) => AdoptHostKind::Host {
                process: process.and_then(crate::binding_record::registered_process),
            },
            HostPresence::Gone => {
                let bound = served_one(host, hosts, bound);
                match gone_host(bound, keeper != KeeperSeen::None) {
                    GoneHost::Recover => AdoptHostKind::Recovery,
                    ended => {
                        found.lost |= ended == GoneHost::Lost;
                        found.ended.push(host.slot);
                        continue;
                    }
                }
            }
        };
        found.slots.push(AdoptHostSlot {
            slot: host.slot.index(),
            kind,
            epoch: host
                .epoch
                .and_then(|epoch| HostEpoch::from_bytes(epoch).ok()),
        });
    }
    if keeper != KeeperSeen::None && found.slots.iter().all(|slot| slot.epoch.is_some()) {
        for epoch in bound {
            if found.slots.iter().any(|slot| slot.epoch == Some(*epoch)) {
                continue;
            }
            let Some(free) = HostSlot::ALL
                .into_iter()
                .map(HostSlot::index)
                .find(|free| found.slots.iter().all(|slot| slot.slot != *free))
            else {
                break;
            };
            found.slots.push(AdoptHostSlot {
                slot: free,
                kind: AdoptHostKind::Recovery,
                epoch: Some(*epoch),
            });
        }
        found.slots.sort_by_key(|slot| slot.slot);
    }
    if found
        .slots
        .iter()
        .any(|slot| slot.kind == AdoptHostKind::Recovery)
    {
        let KeeperSeen::Running(process) = keeper else {
            return None;
        };
        found.keeper = Some(process);
    }
    Some(found)
}

/// What an adoption does with a Host slot the Session record shows gone.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum GoneHost {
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
fn gone_host(bound: bool, keeper: bool) -> GoneHost {
    if keeper && (bound || cfg!(windows)) {
        GoneHost::Recover
    } else if bound {
        GoneHost::Lost
    } else {
        GoneHost::Free
    }
}

/// Whether `host`, one of the Session's `hosts`, served one of `bound`, the Host epochs of settled
/// bindings: the epoch its Worker recorded or, with none recorded, maybe any that no other Host
/// did. A start that failed before its Host served leaves a slot without an epoch, and such a slot
/// must not hold up the Hosts beside it for good.
pub(super) fn served_one(
    host: &HostSlotPresence,
    hosts: &[HostSlotPresence],
    bound: &[HostEpoch],
) -> bool {
    bound.iter().any(|bound| {
        let served = |host: &HostSlotPresence| host.epoch == Some(bound.as_bytes());
        served(host) || (host.epoch.is_none() && !hosts.iter().any(served))
    })
}

#[cfg(test)]
mod tests;

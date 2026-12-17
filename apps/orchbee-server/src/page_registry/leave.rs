//! The leave checks of a command that unloads pages, and the loads of the pages it unloaded once it
//! does not commit after all. A command checks its loaded pages one at a time, those known to ask
//! before they are left first, and is refused at the first page that asks or whose check the page
//! host leaves unanswered for [`CHECK_ANSWER`]. One check runs per page at a time, and the inbox
//! hands over at most [`MAXIMUM_PAGE_HOST_UNLOADS`]. A page a running command unloaded passes
//! another command's check and stays unloaded for both; once the last of them ends without
//! committing, the page host loads it again, while a commit lets it leave with the layout or load
//! as its new instance. A page host that leaves takes its pages along, so their checks pass and
//! nothing it unloaded loads again: the next one loads every page.

use super::{At, Host, Instance, MAXIMUM_OPERATIONS, Registry, Ticket};
use orchbee_workbench_protocol::{
    MAXIMUM_PAGE_HOST_RELOADS, MAXIMUM_PAGE_HOST_UNLOADS, PageHostFailure, PageHostReload,
    PageHostUnload, PageState, WorkbenchContentId, WorkbenchRequestId,
};
use std::{
    collections::{BTreeSet, VecDeque},
    num::NonZeroU64,
    time::{Duration, Instant},
};

/// How long the page host has to answer one leave check.
const CHECK_ANSWER: Duration = Duration::from_secs(10);
/// How many unloads that left the inbox unanswered the registry remembers, so that a late answer
/// that the page unloaded still loads it again.
const MAXIMUM_WITHDRAWN: usize = 64;

/// How a command's leave checks stand.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum LeaveTurn {
    /// A check runs or waits for its turn.
    Waiting,
    /// A page asks before it is left, or its check went unanswered: the command is refused.
    Refused,
    /// Each page passed: the command may run.
    Cleared,
}

/// The loaded pages a command may not leave before their checks pass, and those of them its scope
/// holds, once it looked.
#[derive(Debug)]
pub(crate) struct LeaveGate {
    unchecked: BTreeSet<WorkbenchContentId>,
    found: Vec<WorkbenchContentId>,
    continuing: bool,
}

impl LeaveGate {
    /// The gate of a command that may not leave `unchecked` unchecked. With `continuing`, its
    /// checks passed already, and it runs at the revision current then.
    pub(crate) const fn new(unchecked: BTreeSet<WorkbenchContentId>, continuing: bool) -> Self {
        Self {
            unchecked,
            found: Vec::new(),
            continuing,
        }
    }

    /// Whether the command may leave `pages`, those its scope holds, now; the ones it may not are
    /// kept for their checks, in order.
    pub(crate) fn admits(&mut self, pages: Vec<WorkbenchContentId>) -> bool {
        self.found = pages
            .into_iter()
            .filter(|page| self.unchecked.contains(page))
            .collect();
        self.found.is_empty()
    }

    /// Whether the command's checks passed already, so that it runs at the revision current now.
    pub(crate) const fn continuing(&self) -> bool {
        self.continuing
    }

    /// Whether the command found pages to check, and so ran nothing.
    pub(crate) fn found_any(&self) -> bool {
        !self.found.is_empty()
    }

    /// The pages the command found to check.
    pub(crate) fn into_found(self) -> Vec<WorkbenchContentId> {
        self.found
    }
}

/// A command's leave checks.
#[derive(Debug, Default)]
pub(super) struct Leave {
    /// The pages still to check, in turn.
    queue: VecDeque<WorkbenchContentId>,
    /// The check that runs now.
    asking: Option<Check>,
    /// The pages it unloaded, each with the instance it had.
    unloaded: Vec<(WorkbenchContentId, Instance)>,
    /// A page asks before it is left, or its check went unanswered.
    refused: bool,
}

/// One page's check: its unload for the instance the page had, and when the page host was handed
/// it, which waits while the inbox is full.
#[derive(Debug)]
struct Check {
    content_id: WorkbenchContentId,
    unload_id: WorkbenchRequestId,
    instance: Instance,
    handed: Option<Instant>,
}

/// A page a command unloaded and did not commit, which the page host loads again.
#[derive(Debug)]
pub(super) struct Reload {
    reload_id: WorkbenchRequestId,
    content_id: WorkbenchContentId,
}

/// An unload that left the inbox unanswered, for the instance its page had.
#[derive(Debug)]
pub(super) struct Withdrawn {
    unload_id: WorkbenchRequestId,
    content_id: WorkbenchContentId,
    instance: Instance,
}

impl Registry {
    /// The loaded pages no command unloaded: those a command may not leave before their checks
    /// pass. With `confirmed`, a person in a window confirmed leaving the pages known to ask, which
    /// are left out.
    pub(crate) fn unchecked(&self, confirmed: bool) -> BTreeSet<WorkbenchContentId> {
        self.live
            .keys()
            .filter(|content_id| {
                self.loaded(content_id)
                    && self.held_unloaded(content_id).is_none()
                    && !(confirmed && self.known_to_ask(content_id))
            })
            .cloned()
            .collect()
    }

    /// Starts the checks of `pages`, those known to ask first; none once the Server holds as many
    /// commands' checks as it may.
    pub(crate) fn leave(&mut self, pages: Vec<WorkbenchContentId>, at: At) -> Option<Ticket> {
        if self.leaves.len() >= MAXIMUM_OPERATIONS {
            return None;
        }
        let ticket = self.next_ticket;
        self.next_ticket += 1;
        self.leaves.insert(ticket, Leave::default());
        self.leave_more(ticket, pages, at);
        Some(ticket)
    }

    /// Adds `pages`, which the command `ticket` found since, to its checks.
    pub(crate) fn leave_more(
        &mut self,
        ticket: Ticket,
        mut pages: Vec<WorkbenchContentId>,
        at: At,
    ) {
        pages.sort_by_key(|content_id| !self.known_to_ask(content_id));
        if let Some(leave) = self.leaves.get_mut(&ticket) {
            for content_id in pages {
                let held = leave.queue.contains(&content_id)
                    || leave
                        .asking
                        .as_ref()
                        .is_some_and(|check| check.content_id == content_id);
                if !held {
                    leave.queue.push_back(content_id);
                }
            }
        }
        // The command asks again for its turn even when nothing is left to check.
        self.changed = true;
        self.settle(at);
    }

    /// How the checks of `ticket` stand at `at`; a command the registry no longer holds is refused.
    pub(crate) fn leave_turn(&mut self, ticket: Ticket, at: At) -> LeaveTurn {
        self.settle(at);
        match self.leaves.get(&ticket) {
            None => LeaveTurn::Refused,
            Some(leave) if leave.refused => LeaveTurn::Refused,
            Some(leave) if leave.asking.is_some() || !leave.queue.is_empty() => LeaveTurn::Waiting,
            Some(_) => LeaveTurn::Cleared,
        }
    }

    /// Ends the checks of `ticket`; a check that runs is withdrawn. Unless the command `committed`,
    /// each page it unloaded that is still live as the same instance, and that no other running
    /// command holds unloaded, loads again.
    pub(crate) fn end_leave(&mut self, ticket: Ticket, committed: bool, at: At) {
        let Some(leave) = self.leaves.remove(&ticket) else {
            return;
        };
        if let Some(check) = leave.asking
            && check.handed.is_some()
        {
            self.withdraw(check);
        }
        if !committed {
            for (content_id, instance) in leave.unloaded {
                if self
                    .live
                    .get(&content_id)
                    .is_some_and(|live| live.instance == instance)
                    && self.held_unloaded(&content_id).is_none()
                {
                    self.reload(content_id);
                }
            }
        }
        self.settle(at);
    }

    /// The page host of `connection` answers the unload `unload_id`: whether its page `unloaded`,
    /// or asks before it is left. A page whose unload the inbox withdrew and which unloaded all the
    /// same loads again, unless a command holds it unloaded or checks it now.
    pub(crate) fn unloaded(
        &mut self,
        connection: NonZeroU64,
        unload_id: &WorkbenchRequestId,
        unloaded: bool,
        at: At,
    ) -> Result<(), PageHostFailure> {
        if !self.hosts(connection) {
            return Err(PageHostFailure::NotAttached);
        }
        if let Some(leave) = self.leaves.values_mut().find(|leave| {
            leave
                .asking
                .as_ref()
                .is_some_and(|check| check.handed.is_some() && check.unload_id == *unload_id)
        }) && let Some(check) = leave.asking.take()
        {
            if unloaded {
                leave.unloaded.push((check.content_id, check.instance));
            } else {
                leave.refused = true;
            }
            self.inbox_revision += 1;
            self.changed = true;
            self.settle(at);
            return Ok(());
        }
        let index = self
            .withdrawn
            .iter()
            .position(|withdrawn| withdrawn.unload_id == *unload_id)
            .ok_or(PageHostFailure::EntryUnavailable)?;
        if let Some(withdrawn) = self.withdrawn.remove(index)
            && unloaded
            && self
                .live
                .get(&withdrawn.content_id)
                .is_some_and(|live| live.instance == withdrawn.instance)
            && self.held_unloaded(&withdrawn.content_id).is_none()
            && !self.checking(&withdrawn.content_id)
        {
            self.reload(withdrawn.content_id);
        }
        Ok(())
    }

    /// The page host of `connection` loaded the page of `reload_id` again.
    pub(crate) fn reloaded(
        &mut self,
        connection: NonZeroU64,
        reload_id: &WorkbenchRequestId,
    ) -> Result<(), PageHostFailure> {
        if !self.hosts(connection) {
            return Err(PageHostFailure::NotAttached);
        }
        let index = self
            .reloads
            .iter()
            .take(MAXIMUM_PAGE_HOST_RELOADS)
            .position(|reload| reload.reload_id == *reload_id)
            .ok_or(PageHostFailure::EntryUnavailable)?;
        self.reloads.remove(index);
        self.inbox_revision += 1;
        self.changed = true;
        Ok(())
    }

    /// The unloads the page host runs now, in the order their commands came.
    pub(super) fn inbox_unloads(&self) -> Vec<PageHostUnload> {
        self.leaves
            .values()
            .filter_map(|leave| leave.asking.as_ref())
            .filter(|check| check.handed.is_some())
            .map(|check| PageHostUnload {
                unload_id: check.unload_id.clone(),
                content_id: check.content_id.clone(),
            })
            .collect()
    }

    /// The pages the page host loads again, in the order their commands ended.
    pub(super) fn inbox_reloads(&self) -> Vec<PageHostReload> {
        self.reloads
            .iter()
            .take(MAXIMUM_PAGE_HOST_RELOADS)
            .map(|reload| PageHostReload {
                reload_id: reload.reload_id.clone(),
                content_id: reload.content_id.clone(),
            })
            .collect()
    }

    /// When the check the page host was handed first goes unanswered.
    pub(super) fn leave_deadline(&self) -> Option<Instant> {
        self.leaves
            .values()
            .filter_map(|leave| leave.asking.as_ref()?.handed)
            .min()
            .map(|handed| handed + CHECK_ANSWER)
    }

    /// The page host left, taking its pages along: their checks pass, and nothing it unloaded
    /// loads again, since the next page host loads every page.
    pub(super) fn leave_host_left(&mut self) {
        for leave in self.leaves.values_mut() {
            leave.asking = None;
            leave.unloaded.clear();
        }
        self.reloads.clear();
        self.withdrawn.clear();
    }

    /// Ends each check that can no longer run, starts each command's next, and hands the page host
    /// those that wait, within the inbox's bound.
    pub(super) fn settle_leaves(&mut self, now: Instant) {
        let tickets = self.leaves.keys().copied().collect::<Vec<_>>();
        for ticket in tickets {
            // A check ends once its page left or loads as another instance, once its time ran out,
            // or, before the page host was handed it, once its page no longer loads.
            let ended = self
                .leaves
                .get(&ticket)
                .and_then(|leave| leave.asking.as_ref())
                .and_then(|check| {
                    let gone = self
                        .live
                        .get(&check.content_id)
                        .is_none_or(|live| live.instance != check.instance);
                    let unanswered = check
                        .handed
                        .is_some_and(|handed| now >= handed + CHECK_ANSWER);
                    let passed = check.handed.is_none() && !self.loaded(&check.content_id);
                    (gone || unanswered || passed).then_some(unanswered && !gone)
                });
            if let Some(refused) = ended
                && let Some(leave) = self.leaves.get_mut(&ticket)
                && let Some(check) = leave.asking.take()
            {
                leave.refused |= refused;
                self.changed = true;
                if check.handed.is_some() {
                    self.withdraw(check);
                }
            }
            // A page that no longer loads passes, as does one another running command unloaded,
            // which this one then holds unloaded too; one another command checks now waits for
            // that check.
            while let Some(leave) = self.leaves.get(&ticket)
                && !leave.refused
                && leave.asking.is_none()
                && let Some(content_id) = leave.queue.front().cloned()
            {
                let held = self.held_unloaded(&content_id);
                let passes = held.is_some() || !self.loaded(&content_id);
                if !passes && self.checking(&content_id) {
                    break;
                }
                let check = if passes {
                    None
                } else {
                    let instance = self.live.get(&content_id).map(|live| live.instance.clone());
                    let Some((instance, unload_id)) = instance.zip(self.next_id()) else {
                        break;
                    };
                    Some(Check {
                        content_id: content_id.clone(),
                        unload_id,
                        instance,
                        handed: None,
                    })
                };
                if let Some(leave) = self.leaves.get_mut(&ticket) {
                    leave.queue.pop_front();
                    if let Some(instance) = held {
                        let page = (content_id, instance);
                        if !leave.unloaded.contains(&page) {
                            leave.unloaded.push(page);
                        }
                    }
                    leave.asking = check;
                }
                self.changed = true;
            }
        }
        if matches!(self.host, Host::Attached { .. }) {
            let mut handed = self
                .leaves
                .values()
                .filter(|leave| {
                    leave
                        .asking
                        .as_ref()
                        .is_some_and(|check| check.handed.is_some())
                })
                .count();
            for leave in self.leaves.values_mut() {
                if handed >= MAXIMUM_PAGE_HOST_UNLOADS {
                    break;
                }
                if let Some(check) = &mut leave.asking
                    && check.handed.is_none()
                {
                    check.handed = Some(now);
                    handed += 1;
                    self.inbox_revision += 1;
                    self.changed = true;
                }
            }
        }
        // A page that left loads no more.
        let live = &self.live;
        let mut index = 0;
        let mut dropped = false;
        self.reloads.retain(|reload| {
            let keep = live.contains_key(&reload.content_id);
            dropped |= !keep && index < MAXIMUM_PAGE_HOST_RELOADS;
            index += 1;
            keep
        });
        if dropped {
            self.inbox_revision += 1;
            self.changed = true;
        }
    }

    /// Whether the page `content_id` is loaded: the page host reports it loading or ready as the
    /// instance it loads as now.
    fn loaded(&self, content_id: &WorkbenchContentId) -> bool {
        matches!(self.host, Host::Attached { .. })
            && self.reported_now(content_id).is_some_and(|reported| {
                matches!(
                    reported.state,
                    PageState::Loading { .. } | PageState::Ready { .. }
                )
            })
    }

    /// Whether the page host reports that the page `content_id` asks before it is left.
    fn known_to_ask(&self, content_id: &WorkbenchContentId) -> bool {
        self.reported_now(content_id)
            .is_some_and(|reported| reported.confirms_leaving)
    }

    /// What the page host reported of the page `content_id`, as the instance it loads as now.
    fn reported_now(&self, content_id: &WorkbenchContentId) -> Option<&super::Reported> {
        let live = self.live.get(content_id)?;
        self.pages
            .get(content_id)?
            .reported
            .as_ref()
            .filter(|reported| reported.instance == live.instance)
    }

    /// The instance the page `content_id` is live as, when a command that still runs unloaded it
    /// as that instance.
    fn held_unloaded(&self, content_id: &WorkbenchContentId) -> Option<Instance> {
        let live = &self.live.get(content_id)?.instance;
        self.leaves
            .values()
            .flat_map(|leave| &leave.unloaded)
            .any(|(unloaded, instance)| unloaded == content_id && instance == live)
            .then(|| live.clone())
    }

    /// Whether a command checks the page `content_id` now.
    fn checking(&self, content_id: &WorkbenchContentId) -> bool {
        self.leaves.values().any(|leave| {
            leave
                .asking
                .as_ref()
                .is_some_and(|check| check.content_id == *content_id)
        })
    }

    /// A check the inbox handed over leaves it unanswered; a late answer that its page unloaded
    /// still loads the page again.
    fn withdraw(&mut self, check: Check) {
        if self.withdrawn.len() >= MAXIMUM_WITHDRAWN {
            self.withdrawn.pop_front();
        }
        self.withdrawn.push_back(Withdrawn {
            unload_id: check.unload_id,
            content_id: check.content_id,
            instance: check.instance,
        });
        self.inbox_revision += 1;
        self.changed = true;
    }

    /// The page host loads the page `content_id` again, once.
    fn reload(&mut self, content_id: WorkbenchContentId) {
        if self
            .reloads
            .iter()
            .any(|reload| reload.content_id == content_id)
        {
            return;
        }
        let Some(reload_id) = self.next_id() else {
            return;
        };
        self.reloads.push_back(Reload {
            reload_id,
            content_id,
        });
        if self.reloads.len() <= MAXIMUM_PAGE_HOST_RELOADS {
            self.inbox_revision += 1;
        }
        self.changed = true;
    }
}

#[cfg(test)]
mod tests;

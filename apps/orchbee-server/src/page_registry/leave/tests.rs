//! Leave checks in their harmful orders: a command checks one page at a time, those known to ask
//! first, and stops at the first that asks; a page whose check goes unanswered refuses, and loads
//! again when it unloaded late; a page one command checks waits for it and stays unloaded while any
//! command that unloaded it runs; a page that moves or a page host that leaves ends its check; and
//! the inbox hands over its bound of unloads, each with its own time from when it was handed.

use super::*;
use crate::page_registry::{HostStream, LivePage, LivePages};
use orchbee_workbench_protocol::{
    PageLoadId, WebContentProfile, WorkbenchMachineId, WorkbenchPlacement,
};

const HOST: NonZeroU64 = NonZeroU64::MIN;

fn identity(value: u128) -> String {
    format!("{value:032x}")
}

fn content(value: u128) -> WorkbenchContentId {
    WorkbenchContentId::parse(&identity(value)).unwrap()
}

fn local() -> Instance {
    (WorkbenchPlacement::Local, WebContentProfile::Default {})
}

fn remote() -> Instance {
    (
        WorkbenchPlacement::Machine(WorkbenchMachineId::parse(&identity(77)).unwrap()),
        WebContentProfile::Default {},
    )
}

fn live(entries: &[(u128, Instance)]) -> LivePages {
    entries
        .iter()
        .map(|(id, instance)| {
            (
                content(*id),
                LivePage {
                    instance: instance.clone(),
                    peek: None,
                },
            )
        })
        .collect()
}

fn at(now: Instant) -> At {
    At {
        now,
        agent_pages: true,
    }
}

/// A registry whose page host reports each of `pages` ready, with whether it asks before it is
/// left.
fn hosting(pages: &[(u128, bool)], now: Instant) -> Registry {
    let mut registry = Registry::new(9);
    let entries = pages
        .iter()
        .map(|(page, _)| (*page, local()))
        .collect::<Vec<_>>();
    registry.live(live(&entries), None, at(now));
    registry
        .attach(
            HostStream {
                connection: HOST,
                request_id: WorkbenchRequestId::parse(&identity(10)).unwrap(),
                local_pages: true,
            },
            None,
            at(now),
        )
        .unwrap();
    for (page, asks) in pages {
        let ready = PageState::Ready {
            load_id: PageLoadId::new(NonZeroU64::MIN),
        };
        registry
            .report(HOST, &content(*page), ready, *asks, false)
            .unwrap();
    }
    registry
}

fn unloads(registry: &Registry) -> Vec<PageHostUnload> {
    registry.inbox().unloads
}

/// The unload the inbox hands over for `page`.
fn unload(registry: &Registry, page: u128) -> WorkbenchRequestId {
    unloads(registry)
        .into_iter()
        .find(|unload| unload.content_id == content(page))
        .unwrap()
        .unload_id
}

fn reloads(registry: &Registry) -> Vec<WorkbenchContentId> {
    registry
        .inbox()
        .reloads
        .into_iter()
        .map(|reload| reload.content_id)
        .collect()
}

#[test]
fn a_command_checks_one_page_at_a_time_those_that_ask_first_and_stops_at_the_first_that_asks() {
    let now = Instant::now();
    let mut registry = hosting(&[(1, false), (2, true), (3, false)], now);
    assert_eq!(
        registry.unchecked(false),
        BTreeSet::from([content(1), content(2), content(3)])
    );
    // A person confirmed leaving the pages known to ask: those skip their check.
    assert_eq!(
        registry.unchecked(true),
        BTreeSet::from([content(1), content(3)])
    );

    let ticket = registry
        .leave(vec![content(1), content(2), content(3)], at(now))
        .unwrap();
    assert_eq!(
        unloads(&registry)
            .into_iter()
            .map(|unload| unload.content_id)
            .collect::<Vec<_>>(),
        vec![content(2)]
    );
    registry
        .unloaded(HOST, &unload(&registry, 2), true, at(now))
        .unwrap();
    // An unloaded page counts as checked for every command while this one runs.
    assert!(!registry.unchecked(false).contains(&content(2)));
    assert_eq!(registry.leave_turn(ticket, at(now)), LeaveTurn::Waiting);
    registry
        .unloaded(HOST, &unload(&registry, 1), false, at(now))
        .unwrap();

    // Page 1 asks: the command is refused, and page 3 is never unloaded.
    assert_eq!(registry.leave_turn(ticket, at(now)), LeaveTurn::Refused);
    assert!(unloads(&registry).is_empty());
    // Without a commit, only the page it unloaded loads again, once.
    registry.end_leave(ticket, false, at(now));
    assert_eq!(reloads(&registry), vec![content(2)]);
    let reload_id = registry.inbox().reloads[0].reload_id.clone();
    registry.reloaded(HOST, &reload_id).unwrap();
    assert!(reloads(&registry).is_empty());
    assert_eq!(
        registry.reloaded(HOST, &reload_id),
        Err(PageHostFailure::EntryUnavailable)
    );

    // A command that commits leaves its unloaded pages as they are.
    let ticket = registry.leave(vec![content(3)], at(now)).unwrap();
    registry
        .unloaded(HOST, &unload(&registry, 3), true, at(now))
        .unwrap();
    assert_eq!(registry.leave_turn(ticket, at(now)), LeaveTurn::Cleared);
    registry.end_leave(ticket, true, at(now));
    assert!(reloads(&registry).is_empty());
}

#[test]
fn an_unanswered_check_refuses_after_its_time_and_a_late_unload_loads_the_page_again() {
    let now = Instant::now();
    let mut registry = hosting(&[(1, false)], now);
    let ticket = registry.leave(vec![content(1)], at(now)).unwrap();
    let unload_id = unload(&registry, 1);
    assert_eq!(registry.maintain(at(now)), Some(now + CHECK_ANSWER));

    let late = now + CHECK_ANSWER;
    assert_eq!(
        registry.leave_turn(ticket, at(late - Duration::from_millis(1))),
        LeaveTurn::Waiting
    );
    assert_eq!(registry.leave_turn(ticket, at(late)), LeaveTurn::Refused);
    assert!(unloads(&registry).is_empty());
    registry.end_leave(ticket, false, at(late));
    assert!(reloads(&registry).is_empty());

    // The page unloaded after all: it loads again, and the answer counts once.
    registry.unloaded(HOST, &unload_id, true, at(late)).unwrap();
    assert_eq!(reloads(&registry), vec![content(1)]);
    assert_eq!(
        registry.unloaded(HOST, &unload_id, true, at(late)),
        Err(PageHostFailure::EntryUnavailable)
    );
}

#[test]
fn a_page_one_command_checks_waits_for_it_and_stays_unloaded_while_any_command_holds_it() {
    let now = Instant::now();
    let mut registry = hosting(&[(1, false)], now);
    let first = registry.leave(vec![content(1)], at(now)).unwrap();
    let second = registry.leave(vec![content(1)], at(now)).unwrap();
    // One unload per page at a time.
    assert_eq!(unloads(&registry).len(), 1);
    assert_eq!(registry.leave_turn(second, at(now)), LeaveTurn::Waiting);

    registry
        .unloaded(HOST, &unload(&registry, 1), true, at(now))
        .unwrap();
    // The page the first unloaded passes the second's check without another unload.
    assert_eq!(registry.leave_turn(first, at(now)), LeaveTurn::Cleared);
    assert_eq!(registry.leave_turn(second, at(now)), LeaveTurn::Cleared);
    assert!(unloads(&registry).is_empty());

    registry.end_leave(first, false, at(now));
    assert!(reloads(&registry).is_empty());
    registry.end_leave(second, false, at(now));
    assert_eq!(reloads(&registry), vec![content(1)]);
}

#[test]
fn a_page_that_moves_or_a_page_host_that_leaves_ends_its_check_without_a_refusal() {
    let now = Instant::now();
    let mut registry = hosting(&[(1, false), (2, false)], now);
    let ticket = registry
        .leave(vec![content(1), content(2)], at(now))
        .unwrap();
    let moved = unload(&registry, 1);

    // Page 1 runs as another instance: its check ends, and page 2's runs.
    registry.live(live(&[(1, remote()), (2, local())]), None, at(now));
    assert_eq!(
        unloads(&registry)
            .into_iter()
            .map(|unload| unload.content_id)
            .collect::<Vec<_>>(),
        vec![content(2)]
    );
    // The earlier instance's late answer loads nothing.
    registry.unloaded(HOST, &moved, true, at(now)).unwrap();
    assert!(reloads(&registry).is_empty());

    // The page host leaves and takes its pages along: nothing is left to check or load again.
    assert!(registry.detach(HOST, None, at(now)));
    assert_eq!(registry.leave_turn(ticket, at(now)), LeaveTurn::Cleared);
    assert!(unloads(&registry).is_empty());
    registry.end_leave(ticket, false, at(now));
    assert!(reloads(&registry).is_empty());
}

#[test]
fn the_inbox_hands_over_its_bound_of_unloads_each_timed_from_when_it_was_handed() {
    let now = Instant::now();
    let count = MAXIMUM_PAGE_HOST_UNLOADS as u128 + 1;
    let pages = (1..=count).map(|page| (page, false)).collect::<Vec<_>>();
    let mut registry = hosting(&pages, now);
    let tickets = (1..=count)
        .map(|page| registry.leave(vec![content(page)], at(now)).unwrap())
        .collect::<Vec<_>>();
    assert_eq!(unloads(&registry).len(), MAXIMUM_PAGE_HOST_UNLOADS);
    assert!(
        !unloads(&registry)
            .iter()
            .any(|unload| unload.content_id == content(count))
    );

    // One answer makes room for the last, which is handed over now.
    let later = now + Duration::from_secs(5);
    registry
        .unloaded(HOST, &unload(&registry, 1), true, at(later))
        .unwrap();
    assert!(
        unloads(&registry)
            .iter()
            .any(|unload| unload.content_id == content(count))
    );
    let expired = now + CHECK_ANSWER;
    assert_eq!(
        registry.leave_turn(tickets[1], at(expired)),
        LeaveTurn::Refused
    );
    let last = tickets[usize::try_from(count - 1).unwrap()];
    assert_eq!(registry.leave_turn(last, at(expired)), LeaveTurn::Waiting);
}

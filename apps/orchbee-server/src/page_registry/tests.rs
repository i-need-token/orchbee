//! The page instance lifecycle and the page host's life in their harmful orders: an action handed
//! over is never run twice and ends unknown when its page host or instance goes, a read runs again
//! where the page now is, an operation waits only while a Desktop can run it, one runs per page at
//! a time within its timeout, the Agent switch ends an Agent's operations, the inbox advances once
//! for each change of the profiles being deleted or of the switch, a Desktop that left for another
//! Session counts only while that same process runs, and a page host that reads no address of a file
//! is handed none.

use super::*;
use orchbee_workbench_protocol::{
    PageLoadId, PageNavigation, PageReadSource, PageReadText, TerminalPresentationId,
    WebContentFileUrl, WorkbenchMachineId,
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

fn pages(entries: &[(u128, Instance)]) -> LivePages {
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

fn stream(request: u128) -> HostStream {
    HostStream {
        connection: HOST,
        request_id: WorkbenchRequestId::parse(&identity(request)).unwrap(),
        local_pages: true,
    }
}

fn at(now: Instant) -> At {
    At {
        now,
        agent_pages: true,
    }
}

fn read() -> PageOperation {
    PageOperation::Read {
        source: PageReadSource::Text,
    }
}

fn reload() -> PageOperation {
    PageOperation::Navigate {
        to: PageNavigation::Reload {},
    }
}

fn agent() -> PageOperator {
    PageOperator::Terminal {
        presentation_id: TerminalPresentationId::parse(&identity(5)).unwrap(),
        name: orchbee_workbench_protocol::PageOperatorName::parse("claude").unwrap(),
        machine: None,
    }
}

fn submit(
    registry: &mut Registry,
    page: u128,
    operation: PageOperation,
    timeout: Duration,
    now: Instant,
) -> Ticket {
    registry
        .submit(
            Submission {
                content_id: content(page),
                operator: agent(),
                operation,
                agent: true,
                deadline: now + timeout,
            },
            at(now),
        )
        .unwrap()
}

fn failure(ended: Option<Ended>) -> Option<PageOperationFailure> {
    match ended {
        Some((PageOperationOutcome::Failed { reason, .. }, _)) => Some(reason),
        _ => None,
    }
}

/// The operation the inbox hands over for `page`.
fn handed(registry: &Registry, page: u128) -> Option<PageHostOperation> {
    registry
        .inbox()
        .operations
        .into_iter()
        .find(|operation| operation.content_id == content(page))
}

fn done() -> PageOperationOutcome {
    PageOperationOutcome::Done {}
}

fn text() -> PageOperationOutcome {
    PageOperationOutcome::Text {
        load_id: PageLoadId::new(NonZeroU64::MIN),
        text: PageReadText::parse("page").unwrap(),
    }
}

#[test]
fn a_new_instance_ends_its_pages_action_unknown_and_runs_its_read_again() {
    let now = Instant::now();
    let mut registry = Registry::new(9);
    registry.live(pages(&[(1, local()), (2, local())]), None, at(now));
    registry.attach(stream(10), None, at(now)).unwrap();
    let ready = PageState::Ready {
        load_id: PageLoadId::new(NonZeroU64::MIN),
    };
    registry
        .report(HOST, &content(1), ready.clone(), true, false)
        .unwrap();
    let action = submit(&mut registry, 1, reload(), Duration::from_secs(5), now);
    let first_read = submit(&mut registry, 2, read(), Duration::from_secs(5), now);
    let earlier = handed(&registry, 2).unwrap();

    // Page 1 moves to another machine and page 2 too, while both operations run there.
    registry.live(pages(&[(1, remote()), (2, remote())]), None, at(now));
    assert_eq!(
        failure(registry.poll(action, at(now))),
        Some(PageOperationFailure::OutcomeUnknown)
    );
    let published = registry.publish(now);
    assert_eq!(published.pages[0].state, PageState::Placed {});
    assert!(!published.pages[0].confirms_leaving);
    // The read runs again for the new instance under another identity, and the earlier
    // identity's late answer reaches nothing.
    let again = handed(&registry, 2).unwrap();
    assert_ne!(again.operation_id, earlier.operation_id);
    assert_eq!(
        registry.answer(HOST, &earlier.operation_id, text(), Vec::new(), at(now)),
        Err(PageHostFailure::EntryUnavailable)
    );
    registry
        .answer(HOST, &again.operation_id, text(), Vec::new(), at(now))
        .unwrap();
    assert!(matches!(
        registry.poll(first_read, at(now)),
        Some((PageOperationOutcome::Text { .. }, _))
    ));

    // A page that left ends what waits for it.
    let waiting = submit(&mut registry, 2, read(), Duration::from_secs(5), now);
    let queued = submit(&mut registry, 2, read(), Duration::from_secs(5), now);
    registry.live(pages(&[(1, remote())]), None, at(now));
    for ticket in [waiting, queued] {
        assert_eq!(
            failure(registry.poll(ticket, at(now))),
            Some(PageOperationFailure::ContentUnavailable)
        );
    }
}

#[test]
fn an_operation_waits_only_while_a_desktop_can_run_it_and_an_action_never_runs_twice() {
    let now = Instant::now();
    let mut registry = Registry::new(9);
    registry.live(pages(&[(1, local())]), None, at(now));

    // No Desktop shows the Session.
    let ticket = submit(&mut registry, 1, read(), Duration::from_secs(5), now);
    assert_eq!(
        failure(registry.poll(ticket, at(now))),
        Some(PageOperationFailure::DesktopNotRunning)
    );

    // A Desktop shows it, and its page host has not attached yet: operations wait.
    registry.desktop_views(true);
    let action = submit(&mut registry, 1, reload(), Duration::from_secs(5), now);
    let later = submit(&mut registry, 1, read(), Duration::from_secs(5), now);
    assert_eq!(registry.poll(action, at(now)), None);
    assert!(registry.inbox().operations.is_empty());

    // One operation runs per page at a time, with what remained of its timeout.
    let one_second = now + Duration::from_secs(1);
    registry.attach(stream(10), None, at(one_second)).unwrap();
    let handed_action = handed(&registry, 1).unwrap();
    assert_eq!(handed_action.operation, reload());
    assert_eq!(handed_action.timeout_ms, 4000);
    assert_eq!(registry.inbox().operations.len(), 1);
    assert_eq!(
        registry.publish(one_second).pages[0].operator,
        Some(agent())
    );

    // The page host goes while the action runs: it ends unknown and never runs again, while the
    // read waits for the next page host.
    assert!(registry.detach(HOST, None, at(one_second)));
    assert_eq!(
        failure(registry.poll(action, at(one_second))),
        Some(PageOperationFailure::OutcomeUnknown)
    );
    registry.attach(stream(11), None, at(one_second)).unwrap();
    let handed_read = handed(&registry, 1).unwrap();
    assert_eq!(handed_read.operation, read());
    assert_ne!(handed_read.operation_id, handed_action.operation_id);
    assert_eq!(
        registry.answer(
            HOST,
            &handed_action.operation_id,
            done(),
            Vec::new(),
            at(one_second)
        ),
        Err(PageHostFailure::EntryUnavailable)
    );

    // The page host's answer past the timeout's grace no longer counts.
    let late = now + Duration::from_secs(6);
    assert_eq!(
        failure(registry.poll(later, at(late))),
        Some(PageOperationFailure::TimedOut)
    );
    // The operator shows until a few seconds after the last operation.
    assert_eq!(registry.publish(late).pages[0].operator, Some(agent()));
    let gone = late + OPERATOR_LINGER;
    registry.maintain(at(gone));
    assert_eq!(registry.publish(gone).pages[0].operator, None);

    // Only the stream that is the page host attaches; the one that left attaches no more.
    assert_eq!(
        registry.attach(stream(12), None, at(gone)),
        Err(PageHostFailure::Busy)
    );
    assert!(registry.detach(HOST, Some(PageHostDeparture::Quitting), at(gone)));
    assert_eq!(
        registry.attach(stream(11), None, at(gone)),
        Err(PageHostFailure::NotAttached)
    );
    assert_eq!(
        registry.report(HOST, &content(1), PageState::Placed {}, false, false),
        Err(PageHostFailure::NotAttached)
    );
}

#[test]
fn a_page_host_that_reads_no_address_of_a_file_is_handed_none() {
    let now = Instant::now();
    let timeout = Duration::from_secs(5);
    let to_a_file = PageOperation::Navigate {
        to: PageNavigation::File {
            file_url: WebContentFileUrl::parse("file:///home/me/index.html").unwrap(),
        },
    };
    let mut registry = Registry::new(9);
    registry.live(pages(&[(1, local())]), None, at(now));
    registry.desktop_views(true);
    let waiting = submit(&mut registry, 1, to_a_file.clone(), timeout, now);
    let host = HostStream {
        local_pages: false,
        ..stream(10)
    };
    registry.attach(host, None, at(now)).unwrap();
    let new = submit(&mut registry, 1, to_a_file, timeout, now);
    assert!(registry.inbox().operations.is_empty());
    for ticket in [waiting, new] {
        assert_eq!(
            failure(registry.poll(ticket, at(now))),
            Some(PageOperationFailure::Unavailable)
        );
    }
    submit(&mut registry, 1, reload(), timeout, now);
    assert_eq!(handed(&registry, 1).unwrap().operation, reload());
}

#[test]
fn a_desktop_that_left_for_another_session_counts_while_that_process_runs() {
    let now = Instant::now();
    let mut registry = Registry::new(9);
    registry.live(pages(&[(1, local())]), None, at(now));
    let desktop = DesktopProcess {
        pid: 4242,
        started: 1,
    };
    registry.attach(stream(10), Some(desktop), at(now)).unwrap();
    assert!(registry.detach(HOST, Some(PageHostDeparture::SessionSwitched), at(now)));
    assert_eq!(registry.publish(now).desktop, DesktopPresence::Elsewhere);
    assert_eq!(
        registry.publish(now).pages[0].state,
        PageState::WaitingForDesktop {}
    );
    let ticket = submit(&mut registry, 1, read(), Duration::from_secs(5), now);
    assert_eq!(
        failure(registry.poll(ticket, at(now))),
        Some(PageOperationFailure::DesktopElsewhere)
    );

    // The process is asked about again in a while; another process holding its ID is not it.
    assert_eq!(registry.departed_due(now), None);
    let later = now + DEPARTED_RECHECK;
    assert_eq!(registry.departed_due(later), Some(desktop));
    registry.departed_checked(desktop, false, at(later));
    assert_eq!(registry.publish(later).desktop, DesktopPresence::NotRunning);
    let ticket = submit(&mut registry, 1, read(), Duration::from_secs(5), later);
    assert_eq!(
        failure(registry.poll(ticket, at(later))),
        Some(PageOperationFailure::DesktopNotRunning)
    );

    // A Desktop that attaches ends the departure, as one that quits leaves none.
    registry
        .attach(stream(11), Some(desktop), at(later))
        .unwrap();
    assert_eq!(registry.publish(later).desktop, DesktopPresence::Running);
    assert!(registry.detach(HOST, Some(PageHostDeparture::Quitting), at(later)));
    assert_eq!(registry.publish(later).desktop, DesktopPresence::NotRunning);
}

#[test]
fn turning_the_agent_switch_off_ends_an_agents_operations_alone() {
    let now = Instant::now();
    let mut registry = Registry::new(9);
    registry.live(pages(&[(1, local()), (2, local())]), None, at(now));
    registry.attach(stream(10), None, at(now)).unwrap();
    let running = submit(&mut registry, 1, reload(), Duration::from_secs(5), now);
    let waiting = submit(&mut registry, 1, read(), Duration::from_secs(5), now);
    let persons = registry
        .submit(
            Submission {
                content_id: content(2),
                operator: PageOperator::External {},
                operation: read(),
                agent: false,
                deadline: now + Duration::from_secs(5),
            },
            at(now),
        )
        .unwrap();
    let off = At {
        now,
        agent_pages: false,
    };
    registry.maintain(off);
    for ticket in [running, waiting] {
        assert_eq!(
            failure(registry.poll(ticket, off)),
            Some(PageOperationFailure::AgentPagesDisabled)
        );
    }
    assert_eq!(registry.poll(persons, off), None);
    assert!(handed(&registry, 1).is_none());
    assert!(handed(&registry, 2).is_some());
}

#[test]
fn the_inbox_advances_once_for_each_change_of_the_profiles_being_deleted_or_the_switch() {
    let now = Instant::now();
    let mut registry = Registry::new(9);
    registry.attach(stream(10), None, at(now)).unwrap();
    let first = registry.inbox();
    assert!(first.agent_pages && first.profile_clears.is_empty());
    let profile = WorkbenchBrowserProfileId::parse(&identity(30)).unwrap();
    registry.profile_clears(vec![profile.clone()]);
    let clearing = registry.inbox();
    assert_eq!(clearing.profile_clears, std::slice::from_ref(&profile));
    assert!(clearing.revision > first.revision);
    let off = At {
        now,
        agent_pages: false,
    };
    registry.maintain(off);
    let disabled = registry.inbox();
    assert!(!disabled.agent_pages);
    assert!(disabled.revision > clearing.revision);
    // Every connection maintains the registry on each wake: the same facts change nothing.
    let _ = registry.take_changed();
    registry.profile_clears(vec![profile]);
    registry.maintain(off);
    assert_eq!(registry.inbox(), disabled);
    assert!(!registry.take_changed());
    registry.profile_clears(Vec::new());
    assert!(registry.inbox().profile_clears.is_empty());
    assert!(registry.take_changed());
}

#[test]
fn what_a_page_shows_is_committed_at_most_once_a_second() {
    let now = Instant::now();
    let mut registry = Registry::new(9);
    registry.live(pages(&[(1, local())]), None, at(now));
    let address = |path: &str| WebContentAddress::parse(&format!("https://example.com/{path}"));
    let update = |path: &str| PageUpdate {
        address: address(path),
        title: None,
    };
    assert_eq!(
        registry.page_update(&content(1), update("a"), now),
        UpdateTurn::Now(update("a"))
    );
    assert_eq!(
        registry.page_update(&content(2), update("a"), now),
        UpdateTurn::NoPage
    );
    let soon = now + Duration::from_millis(300);
    assert_eq!(
        registry.page_update(&content(1), update("b"), soon),
        UpdateTurn::Held
    );
    let title = PageUpdate {
        address: None,
        title: Some(WebContentTitle::default()),
    };
    assert_eq!(
        registry.page_update(&content(1), title, soon),
        UpdateTurn::Held
    );
    assert!(registry.due_updates(soon).is_empty());
    let due = now + UPDATE_INTERVAL;
    assert_eq!(
        registry.due_updates(due),
        vec![(
            content(1),
            PageUpdate {
                address: address("b"),
                title: Some(WebContentTitle::default()),
            }
        )]
    );
    assert!(registry.due_updates(due + UPDATE_INTERVAL).is_empty());
}

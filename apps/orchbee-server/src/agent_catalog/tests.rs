use super::{
    AgentCatalog, AgentCatalogSnapshot, AgentRowState, LOOK_AGAIN, LOOKUP_DEADLINE, LookupStatus,
    POLL_INTERVAL, REFRESH_FLOOR, Step, Ticket,
};
use orchbee_agent_observation_protocol::{STARTABLE_AGENT_PROVIDER_IDS, StartableAgent};
use orchbee_capability_node_protocol::{
    AgentProbeJobAction as Action, AgentProbeJobOutcome as Outcome,
    AgentProbeJobPollOutcome as Poll, AgentProbeJobResult, AgentProbeJobStartOutcome as Start,
    AgentProbeResult, OperationId, WorkerId,
};
use std::{
    num::NonZeroU64,
    time::{Duration, Instant},
};

const UNIX_MS: u64 = 1_794_300_000_000;

fn job() -> OperationId {
    OperationId::from_bytes([1; 16]).unwrap()
}

fn generation(value: u64) -> NonZeroU64 {
    NonZeroU64::new(value).unwrap()
}

fn begin(catalog: &AgentCatalog, value: u64) {
    catalog.begin(WorkerId::from_bytes([7; 16]).unwrap(), generation(value));
}

/// The exchange the pump takes at `now`, which must be due.
fn exchange(catalog: &AgentCatalog, now: Instant) -> (Ticket, Action) {
    match catalog.next(now) {
        Step::Exchange { ticket, action, .. } => (ticket, action),
        step => panic!("no exchange is due: {step:?}"),
    }
}

fn answer(
    catalog: &AgentCatalog,
    ticket: Ticket,
    outcome: Option<Outcome>,
    now: Instant,
) -> AgentCatalogSnapshot {
    let result = outcome.map(|outcome| AgentProbeJobResult {
        operation_id: job(),
        job_id: job(),
        outcome,
    });
    catalog.apply(ticket, result, now, UNIX_MS);
    catalog.read().unwrap()
}

fn state(snapshot: &AgentCatalogSnapshot, id: &str) -> AgentRowState {
    snapshot
        .agents
        .iter()
        .find(|row| row.provider_id == id)
        .unwrap()
        .state
}

#[test]
fn a_first_lookup_absorbs_refreshes_and_a_failed_later_one_keeps_its_rows() {
    let catalog = AgentCatalog::default();
    let start = Instant::now();
    assert_eq!(catalog.read(), None, "no Worker yet");
    assert_eq!(catalog.next(start), Step::Wait(None));

    // First lookup: once the Worker registers, with only checkable commands.
    begin(&catalog, 1);
    let first = catalog.read().unwrap();
    assert_eq!(
        (first.revision.get(), first.status, first.checked_at),
        (1, LookupStatus::Running, None)
    );
    assert!(first.recent.is_empty());
    let ids: Vec<_> = first.agents.iter().map(|row| row.provider_id).collect();
    assert_eq!(ids, STARTABLE_AGENT_PROVIDER_IDS);
    assert_eq!(state(&first, "codex"), AgentRowState::Checking);
    assert_eq!(state(&first, "cursor"), AgentRowState::Checking);
    assert_eq!(state(&first, "snow"), AgentRowState::CantCheck);
    let openclaw = first
        .agents
        .iter()
        .find(|row| row.provider_id == "openclaw");
    assert_eq!(openclaw.unwrap().command, "openclaw chat");
    let (ticket, Action::Start { commands }) = exchange(&catalog, start) else {
        panic!("a lookup opens with a Start");
    };
    // Every provider's own command but the generic one, and Qoder CLI's other edition.
    assert_eq!(commands.len(), STARTABLE_AGENT_PROVIDER_IDS.len());
    assert!(commands.iter().any(|command| command == "claude"));
    for generic in ["agent", "snow"] {
        assert!(
            !commands.iter().any(|command| command == generic),
            "{generic}"
        );
    }

    // Refresh absorbed while running: nothing changes and no second lookup follows.
    assert_eq!(catalog.refresh(start), Some(first.clone()));
    assert_eq!(
        catalog.next(start),
        Step::Wait(Some(start + LOOKUP_DEADLINE))
    );
    answer(
        &catalog,
        ticket,
        Some(Outcome::Start(Start::Accepted)),
        start,
    );
    let mut now = start + POLL_INTERVAL;
    assert_eq!(catalog.next(start), Step::Wait(Some(now)));
    let (ticket, poll) = exchange(&catalog, now);
    assert_eq!(poll, Action::Poll { job_id: job() });
    answer(&catalog, ticket, Some(Outcome::Poll(Poll::Pending)), now);
    now += POLL_INTERVAL;
    let (ticket, _) = exchange(&catalog, now);
    let mut results = vec![AgentProbeResult::Missing; commands.len()];
    let position = |name: &str| commands.iter().position(|command| command == name).unwrap();
    results[position("codex")] = AgentProbeResult::Found;
    results[position("claude")] = AgentProbeResult::Unavailable;
    results[position("cursor-agent")] = AgentProbeResult::Found;
    let completed = answer(
        &catalog,
        ticket,
        Some(Outcome::Poll(Poll::Completed { results })),
        now,
    );
    assert_eq!(
        (
            completed.revision.get(),
            completed.status,
            completed.checked_at
        ),
        (2, LookupStatus::Complete, Some(UNIX_MS))
    );
    assert_eq!(state(&completed, "codex"), AgentRowState::Found);
    assert_eq!(state(&completed, "claude-code"), AgentRowState::Unknown);
    assert_eq!(state(&completed, "gemini"), AgentRowState::NotFound);
    assert_eq!(state(&completed, "cursor"), AgentRowState::Found);

    // 2 s floor: a refresh sooner is ignored; one at the floor starts a later lookup, during
    // which rows keep their states.
    let soon = now + REFRESH_FLOOR - Duration::from_millis(1);
    assert_eq!(catalog.refresh(soon), Some(completed.clone()));
    assert!(matches!(catalog.next(soon), Step::Wait(_)));
    now += REFRESH_FLOOR;
    let running = catalog.refresh(now).unwrap();
    assert_eq!(
        (running.revision.get(), running.status),
        (3, LookupStatus::Running)
    );
    assert_eq!(running.agents, completed.agents);

    // Failed later lookup keeps the last completed rows.
    let (ticket, _) = exchange(&catalog, now);
    let failed = answer(&catalog, ticket, Some(Outcome::Start(Start::Busy)), now);
    assert_eq!(
        (failed.revision.get(), failed.status, failed.checked_at),
        (4, LookupStatus::Failed, Some(UNIX_MS))
    );
    assert_eq!(failed.agents, completed.agents);

    // Found mark: a published run outranks the lookup that missed it, and a later one that still
    // misses it, until another Worker generation registers.
    catalog.mark_found(StartableAgent::parse("gemini").unwrap());
    let marked = catalog.read().unwrap();
    assert_eq!(
        (marked.revision.get(), state(&marked, "gemini")),
        (5, AgentRowState::Found)
    );
    now += REFRESH_FLOOR;
    catalog.refresh(now);
    let (ticket, _) = exchange(&catalog, now);
    answer(&catalog, ticket, Some(Outcome::Start(Start::Accepted)), now);
    now += POLL_INTERVAL;
    let (ticket, _) = exchange(&catalog, now);
    let results = vec![AgentProbeResult::Missing; commands.len()];
    let missed = answer(
        &catalog,
        ticket,
        Some(Outcome::Poll(Poll::Completed { results })),
        now,
    );
    assert_eq!(state(&missed, "gemini"), AgentRowState::Found);
    begin(&catalog, 2);
    let replaced = catalog.read().unwrap();
    assert_eq!(state(&replaced, "gemini"), AgentRowState::NotFound);
}

/// Qoder CLI has an edition for China whose install brings no `qoder`: a start has to run what the
/// lookup found on that machine, not the command its row would name anywhere else.
#[test]
fn a_start_runs_the_edition_the_last_lookup_found() {
    let catalog = AgentCatalog::default();
    let qoder = StartableAgent::parse("qodercli").unwrap();
    let (here, elsewhere) = (
        WorkerId::from_bytes([7; 16]).unwrap(),
        WorkerId::from_bytes([8; 16]).unwrap(),
    );
    let mut now = Instant::now();
    begin(&catalog, 1);
    let mut look_up = |found: &[&str]| {
        catalog.refresh(now);
        let (ticket, Action::Start { commands }) = exchange(&catalog, now) else {
            panic!("a lookup opens with a Start");
        };
        answer(&catalog, ticket, Some(Outcome::Start(Start::Accepted)), now);
        now += POLL_INTERVAL;
        let (ticket, _) = exchange(&catalog, now);
        let results = commands
            .iter()
            .map(|command| {
                if found.contains(&command.as_str()) {
                    AgentProbeResult::Found
                } else {
                    AgentProbeResult::Missing
                }
            })
            .collect();
        let done = Some(Outcome::Poll(Poll::Completed { results }));
        let shown = answer(&catalog, ticket, done, now);
        now += REFRESH_FLOOR;
        let row = shown
            .agents
            .iter()
            .find(|row| row.provider_id == "qodercli")
            .unwrap();
        (row.state, row.command.clone())
    };
    let found = |command: &str| (AgentRowState::Found, command.to_owned());
    assert_eq!(
        catalog.program(qoder, here),
        "qoder",
        "nothing is known yet"
    );
    assert_eq!(look_up(&["qoderclicn"]), found("qoderclicn"));
    assert_eq!(catalog.program(qoder, here), "qoderclicn");
    assert_eq!(catalog.program(qoder, elsewhere), "qoder", "not looked up");
    assert_eq!(look_up(&["qoder", "qoderclicn"]), found("qoder"));
    // The person removed the first one since: the next start runs the other.
    catalog.mark_not_found(qoder);
    assert_eq!(catalog.program(qoder, here), "qoderclicn");
    catalog.mark_not_found(qoder);
    let gone = catalog.read().unwrap();
    assert_eq!(state(&gone, "qodercli"), AgentRowState::NotFound);
    assert_eq!(look_up(&[]), (AgentRowState::NotFound, "qoder".to_owned()));
}

/// A computer that has just started, or scans programs it has never run, may answer for none of the
/// commands in time: its Agents have to come into the list without anybody asking again, and a busy
/// moment later must not take them out of it.
#[test]
fn unchecked_commands_are_looked_up_again_and_keep_the_answer_before() {
    let catalog = AgentCatalog::default();
    let look_up = |result: AgentProbeResult, now: Instant| {
        let (ticket, Action::Start { commands }) = exchange(&catalog, now) else {
            panic!("a lookup opens with a Start");
        };
        answer(&catalog, ticket, Some(Outcome::Start(Start::Accepted)), now);
        let (ticket, _) = exchange(&catalog, now + POLL_INTERVAL);
        let results = vec![result; commands.len()];
        let done = Some(Outcome::Poll(Poll::Completed { results }));
        state(&answer(&catalog, ticket, done, now), "codex")
    };
    let mut now = Instant::now();
    begin(&catalog, 1);
    for pause in LOOK_AGAIN {
        let shown = look_up(AgentProbeResult::Unavailable, now);
        assert_eq!(shown, AgentRowState::Unknown);
        assert_eq!(catalog.next(now), Step::Wait(Some(now + pause)));
        now += pause;
    }
    look_up(AgentProbeResult::Unavailable, now);
    assert_eq!(catalog.next(now), Step::Wait(None), "only a refresh looks");
    now += REFRESH_FLOOR;
    catalog.refresh(now);
    assert_eq!(look_up(AgentProbeResult::Found, now), AgentRowState::Found);
    assert_eq!(catalog.next(now), Step::Wait(None), "all are checked");
    now += REFRESH_FLOOR;
    catalog.refresh(now);
    let busy = look_up(AgentProbeResult::Unavailable, now);
    assert_eq!(busy, AgentRowState::Found);
    let again = Step::Wait(Some(now + LOOK_AGAIN[0]));
    assert_eq!(catalog.next(now), again, "the pauses start over");
}

#[test]
fn generation_changes_worker_loss_and_failed_first_lookups_end_as_the_model_says() {
    let catalog = AgentCatalog::default();
    let now = Instant::now();

    // A failed first lookup leaves checkable rows unknown.
    begin(&catalog, 1);
    let (first, _) = exchange(&catalog, now);
    let failed = answer(&catalog, first, None, now);
    assert_eq!(
        (failed.status, failed.checked_at),
        (LookupStatus::Failed, None)
    );
    assert_eq!(state(&failed, "codex"), AgentRowState::Unknown);
    assert_eq!(state(&failed, "snow"), AgentRowState::CantCheck);

    // Generation change: the new Worker is looked up at once, and the older lookup's answer is
    // ignored.
    begin(&catalog, 2);
    let (second, _) = exchange(&catalog, now);
    let fenced = answer(&catalog, first, Some(Outcome::Start(Start::Accepted)), now);
    assert_eq!(fenced.status, LookupStatus::Running);
    assert_eq!(state(&fenced, "codex"), AgentRowState::Checking);
    assert_eq!(catalog.next(now), Step::Wait(Some(now + LOOKUP_DEADLINE)));

    // Losing the Worker ends its lookup failed; without a Worker nothing starts.
    catalog.retire(generation(2));
    let lost = catalog.read().unwrap();
    assert_eq!(lost.status, LookupStatus::Failed);
    assert_eq!(state(&lost, "codex"), AgentRowState::Unknown);
    let late = answer(&catalog, second, Some(Outcome::Start(Start::Accepted)), now);
    assert_eq!(late, lost);
    assert_eq!(catalog.refresh(now + REFRESH_FLOOR), Some(lost));
    assert_eq!(catalog.next(now + REFRESH_FLOOR), Step::Wait(None));

    // An accepted lookup that outlives its deadline fails and cancels its Worker job once.
    begin(&catalog, 3);
    let (third, _) = exchange(&catalog, now);
    answer(&catalog, third, Some(Outcome::Start(Start::Accepted)), now);
    let (_, cancel) = exchange(&catalog, now + LOOKUP_DEADLINE);
    assert_eq!(cancel, Action::Cancel { job_id: job() });
    assert_eq!(catalog.read().unwrap().status, LookupStatus::Failed);
    assert!(matches!(catalog.next(now + LOOKUP_DEADLINE), Step::Wait(_)));

    // A Worker without a lookup answers Unsupported, which leaves checkable rows unknown.
    begin(&catalog, 4);
    let (fourth, _) = exchange(&catalog, now);
    let unsupported = answer(
        &catalog,
        fourth,
        Some(Outcome::Start(Start::Unsupported)),
        now,
    );
    assert_eq!(unsupported.status, LookupStatus::Unsupported);
    assert_eq!(state(&unsupported, "codex"), AgentRowState::Unknown);
}

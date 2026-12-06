use super::super::*;
use super::*;

fn panel(value: u8) -> WorkbenchPanelId {
    WorkbenchPanelId::parse(&format!("{value:032x}")).unwrap()
}

fn operation(generation: u64, panel: WorkbenchPanelId, phase: Phase) -> Operation {
    Operation {
        generation,
        panel,
        provider: "codex",
        phase,
        fallback: false,
        held_until: Some(Instant::now() + START_DEADLINE),
    }
}

#[test]
fn completion_requires_the_exact_generation_and_panel() {
    let mut state = State::new(true);
    let target = panel(1);
    state.operations = vec![operation(7, target.clone(), Phase::Starting)];
    assert!(!state.apply_completion(6, &target, Phase::Started));
    assert!(!state.apply_completion(7, &panel(2), Phase::Started));
    assert_eq!(state.operations[0].phase, Phase::Starting);
    assert!(state.apply_completion(7, &target, Phase::Started));
    assert_eq!(state.operations[0].phase, Phase::Started);
}

/// A workflow whose thread already ended; only its report channel says how it ended.
struct EndedRun;

impl StartRun for EndedRun {
    fn cancel(&mut self) {}

    fn join(&mut self) {}

    fn join_before(&mut self, _: Instant) -> std::io::Result<()> {
        Ok(())
    }
}

#[test]
fn completion_waits_for_channel_authority_and_reports_started_once() {
    let mut state = State::new(true);
    let mut jobs = Jobs::default();
    let target = panel(1);
    state.operations = vec![operation(7, target.clone(), Phase::Starting)];
    let (sender, outcomes) = mpsc::sync_channel(1);
    jobs.start.push(StartTask {
        generation: 7,
        panel: target.clone(),
        progress: Arc::new(Mutex::new(None)),
        outcomes,
        run: Box::new(EndedRun),
    });

    // Empty is not worker loss. The sender may publish immediately after this
    // observation, including after its worker handle has become finished.
    assert_eq!(jobs.drain(&mut state), Drain::default());
    sender.send(Phase::Started).unwrap();
    drop(sender);
    assert_eq!(jobs.drain(&mut state), Drain { changed: true });
    assert_eq!(jobs.drain(&mut state), Drain::default());
}

#[test]
fn disconnected_start_worker_preserves_recovery() {
    for phase in [Phase::Starting, Phase::WaitingInput] {
        let mut state = State::new(true);
        let mut jobs = Jobs::default();
        state.operations = vec![operation(7, panel(1), phase)];
        let (sender, outcomes) = mpsc::sync_channel::<Phase>(1);
        drop(sender);
        jobs.start.push(StartTask {
            generation: 7,
            panel: panel(1),
            progress: Arc::new(Mutex::new(None)),
            outcomes,
            run: Box::new(EndedRun),
        });
        assert_eq!(jobs.drain(&mut state), Drain { changed: true });
        assert_eq!(state.phase(7), Some(Phase::Unknown));
        assert!(
            state.guards(&panel(1)),
            "an unknown result still holds its Panel"
        );
    }
}

/// A start guards only its own Panel: another Panel starts while it runs. The same Panel starts
/// again once observation showed its shell prompt, or once an unknown result reached the
/// workflow deadline.
#[test]
fn a_start_guards_only_its_own_panel_until_the_prompt_returns_or_the_deadline_passes() {
    let mut state = State::new(true);
    state.install_catalog(&["codex"]);
    let deadline = Instant::now() + START_DEADLINE;
    let first = state
        .begin_start("codex", panel(1), true, deadline)
        .unwrap();
    assert!(state.guards(&panel(1)));
    assert!(
        state
            .begin_start("codex", panel(1), true, deadline)
            .is_none()
    );
    assert!(
        !state.guards(&panel(2)),
        "another Panel's start never locks this one"
    );
    let second = state
        .begin_start("codex", panel(2), true, deadline)
        .unwrap();

    let exited = Phase::Exited("Codex");
    assert!(state.apply_completion(first.generation, &panel(1), exited));
    assert!(!state.guards(&panel(1)), "the shell prompt returned");
    assert!(
        state
            .begin_start("codex", panel(1), true, deadline)
            .is_some()
    );

    assert!(state.apply_completion(second.generation, &panel(2), Phase::Unknown));
    assert_eq!(state.phase(second.generation), Some(Phase::Unknown));
    assert!(!state.expire(deadline - Duration::from_millis(1)));
    assert!(
        state
            .begin_start("codex", panel(2), true, deadline)
            .is_none()
    );
    assert!(state.expire(deadline));
    assert!(!state.guards(&panel(2)));
    assert!(
        state
            .begin_start("codex", panel(2), true, deadline)
            .is_some()
    );
}

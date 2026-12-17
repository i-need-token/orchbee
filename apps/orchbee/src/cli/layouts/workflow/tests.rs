use super::*;

struct Trace {
    events: Vec<String>,
    fail: Option<usize>,
    kind: FailureKind,
    reason: &'static str,
}
impl Trace {
    fn event(&mut self, event: String) -> Result<(), Failure> {
        self.events.push(event);
        if self.fail == Some(self.events.len() - 1) {
            Err(super::super::apply::error(self.kind, self.reason))
        } else {
            Ok(())
        }
    }
}
impl Port for Trace {
    fn create(&mut self) -> Result<(), Failure> {
        self.event("create".into())
    }
    fn launch(&mut self, tab: usize, panel: usize, member: usize) -> Result<(), Failure> {
        self.event(format!("launch{tab}.{panel}.{member}"))
    }
    fn settle(&mut self, tab: usize, panel: usize, member: usize) -> Result<(), Failure> {
        self.event(format!("started{tab}.{panel}.{member}"))
    }
    fn ratio(&mut self, tab: usize, index: usize) -> Result<(), Failure> {
        self.event(format!("ratio{tab}.{index}"))
    }
    fn ready(&mut self) -> Result<(), Failure> {
        self.event("ready".into())
    }
    fn focus(&mut self) -> Result<(), Failure> {
        self.event("focus".into())
    }
    fn replace(&mut self) -> Result<(), Failure> {
        self.event("closed".into())
    }
    fn observe(&mut self) -> Result<(), Failure> {
        self.event("observe".into())
    }
    fn rollback(&mut self) {
        self.events.push("rollback".into());
    }
}
fn plan() -> Plan {
    super::super::template::parse(br#"{"type":"split","direction":"right","ratio":0.3,"first":{"type":"panel"},"second":{"type":"panel"}}"#).expect("fixture").plan()
}

#[test]
fn replacement_requires_all_started_leaves_labels_ratios_and_a_ready_tree() {
    let mut trace = Trace {
        events: vec![],
        fail: None,
        kind: FailureKind::Rejected,
        reason: "launch-failed",
    };
    open_tab(&plan(), &mut trace).expect("complete");
    assert_eq!(
        trace.events,
        [
            "create",
            "launch0.0.0",
            "started0.0.0",
            "launch0.1.0",
            "started0.1.0",
            "ratio0.0",
            "ready",
            "focus",
            "closed",
            "observe"
        ]
    );
}

#[test]
fn every_phase_failure_stops_later_effects_and_only_definite_pre_ready_failure_compensates() {
    let expected = [
        "create",
        "launch0.0.0",
        "started0.0.0",
        "launch0.1.0",
        "started0.1.0",
        "ratio0.0",
        "ready",
        "focus",
        "closed",
        "observe",
    ];
    for index in 0..expected.len() {
        for kind in [
            FailureKind::Rejected,
            FailureKind::Cancelled,
            FailureKind::Timeout,
            FailureKind::OutcomeUnknown,
        ] {
            let mut trace = Trace {
                events: vec![],
                fail: Some(index),
                kind,
                reason: "launch-failed",
            };
            assert_eq!(open_tab(&plan(), &mut trace).expect_err("fault").kind, kind);
            let mut prefix = expected[..=index]
                .iter()
                .map(|value| (*value).to_owned())
                .collect::<Vec<_>>();
            if index <= 6 && kind != FailureKind::OutcomeUnknown {
                prefix.push("rollback".into());
            }
            assert_eq!(trace.events, prefix, "{kind:?} at {index}");
        }
    }
}

#[test]
fn unbound_members_never_launch_and_later_child_failure_stops_replacement() {
    let plan = super::super::template::parse(br#"{"type":"panel","primary":{"name":"Empty","start":false},"children":[{"name":"First","start":true},{"name":"Empty child","start":false},{"name":"Second","start":true}]}"#).unwrap().plan();
    let mut trace = Trace {
        events: vec![],
        fail: None,
        kind: FailureKind::Rejected,
        reason: "launch-failed",
    };
    open_tab(&plan, &mut trace).unwrap();
    assert_eq!(
        trace.events,
        [
            "create",
            "launch0.0.1",
            "started0.0.1",
            "launch0.0.3",
            "started0.0.3",
            "ready",
            "focus",
            "closed",
            "observe"
        ]
    );
    trace.events.clear();
    trace.fail = Some(4);
    assert!(open_tab(&plan, &mut trace).is_err());
    assert_eq!(
        trace.events,
        [
            "create",
            "launch0.0.1",
            "started0.0.1",
            "launch0.0.3",
            "started0.0.3",
            "rollback"
        ]
    );
}

/// Replacing a Workspace finishes the structure before any terminal starts, and takes nothing back.
/// A terminal that definitely did not start leaves the others their turn before its failure ends the
/// workflow; every other failure ends it at once.
#[test]
fn a_workspace_replacement_starts_every_terminal_it_can_and_takes_nothing_back() {
    let even = super::super::template::parse(br#"{"type":"split","direction":"right","ratio":0.5,"first":{"type":"panel"},"second":{"type":"panel"}}"#).expect("fixture").plan();
    let plans = [even, plan()];
    let run = |fail: Option<usize>, kind: FailureKind, reason: &'static str| {
        let mut trace = Trace {
            events: vec![],
            fail,
            kind,
            reason,
        };
        let result = replace_workspace(&plans, &mut trace).map_err(|failure| failure.kind);
        (trace.events, result)
    };
    let complete = [
        "create",
        "ratio1.0",
        "launch0.0.0",
        "started0.0.0",
        "launch0.1.0",
        "started0.1.0",
        "launch1.0.0",
        "started1.0.0",
        "launch1.1.0",
        "started1.1.0",
        "ready",
        "observe",
    ];
    let (events, result) = run(None, FailureKind::Rejected, "");
    assert_eq!(
        (events, result),
        (complete.map(String::from).to_vec(), Ok(()))
    );
    for (kind, reason) in [
        (FailureKind::Rejected, "launch-failed"),
        (FailureKind::ServiceUnavailable, "launch-unavailable"),
    ] {
        let mut others = complete[..10].to_vec();
        others.remove(5);
        assert_eq!(
            run(Some(4), kind, reason),
            (others.into_iter().map(String::from).collect(), Err(kind))
        );
    }
    for (index, kind, reason) in [
        (0, FailureKind::Rejected, "content-unsaved"),
        (1, FailureKind::Rejected, "destination-unavailable"),
        (4, FailureKind::Denied, "layout-changed"),
        (4, FailureKind::OutcomeUnknown, "launch-unavailable"),
        (5, FailureKind::Cancelled, "interrupted"),
        (11, FailureKind::Denied, "layout-changed"),
    ] {
        assert_eq!(
            run(Some(index), kind, reason),
            (
                complete[..=index]
                    .iter()
                    .copied()
                    .map(String::from)
                    .collect(),
                Err(kind)
            ),
            "{index}"
        );
    }
}

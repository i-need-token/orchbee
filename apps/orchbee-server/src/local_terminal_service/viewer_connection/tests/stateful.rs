use super::super::{Action, MAXIMUM_CONNECTION_VIEWERS, Outcome};
use super::fixture::{Effect, Fixture, client_id};
use orchbee_client_server_protocol::{
    ClientMessage, ControlInput, ControllerId, Geometry, ServerMessage,
    TerminalControlAction as Control, TerminalControlOutcome as ControlOutcome,
    TerminalControlRequest, TerminalViewerRequest, ViewerId,
};
use std::collections::{BTreeMap, BTreeSet};
use std::num::NonZeroU64;

mod oracle;
mod replay;
use oracle::run;
use replay::{decode, encode, shrink};

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Kind {
    Attach,
    Acquire,
    Control,
    Poll,
    Feedback,
    Detach,
    Drop,
    Dispose,
    ReplaceWorker,
}
#[derive(Clone, Debug, Eq, PartialEq)]
struct Step {
    kind: Kind,
    connection: usize,
    viewer: usize,
    target: usize,
    grant: usize,
    value: u64,
    alternate: bool,
}
impl Step {
    fn new(kind: Kind) -> Self {
        Self {
            kind,
            connection: 0,
            viewer: 0,
            target: 0,
            grant: 0,
            value: 1,
            alternate: false,
        }
    }
}
#[derive(Clone, Debug, Eq, PartialEq)]
struct Failure {
    fingerprint: (&'static str, String),
    detail: String,
}
type Coverage = BTreeSet<&'static str>;
/// One Connection's full set of viewers, plus a target for a duplicate and one past the bound.
const TARGETS: usize = MAXIMUM_CONNECTION_VIEWERS + 2;
/// Generated steps after the explicit prefix and before the Worker replacement tail.
const RANDOM_STEPS: usize = 76;
/// Frontier viewers whose grants, controls and polls the prefix correlates.
const CORRELATED_SLOTS: usize = 8;
const REQUIRED: &[&str] = &[
    "two-live",
    "duplicate",
    "full-duplicate",
    "local-capacity",
    "worker-capacity",
    "wrong-scope",
    "stale-viewer",
    "wrong-grant",
    "equal-sequence",
    "gap",
    "stale-grant",
    "equal-frame",
    "bad-feedback",
    "detach-sibling",
    "absent-detach",
    "disposed-sibling",
    "drop-multiple",
    "worker-loss",
    "worker-generation-control",
    "worker-generation-poll",
    "worker-generation-detach",
    "rejected-candidate",
];

#[test]
fn generated_connections_match_independent_routing_oracle_with_shrinking_and_replay() {
    let mut coverage = Coverage::new();
    let mut interleaved = 0;
    for seed in 1..=64 {
        let trace = generate(seed);
        let steps = trace.len();
        let serialized = encode(&trace);
        let decoded = decode(&serialized).expect("valid serialized trace");
        assert_eq!(encode(&decoded), serialized, "seed={seed}");
        let first = run(&decoded);
        let observed = match first {
            Ok(c) => c,
            Err(failure) => {
                if failure.fingerprint.0 == "fixture" || failure.fingerprint.1 == "fixture:barrier"
                {
                    panic!(
                        "routing-v2 fixture failure; xorshift64 seed={seed} steps={steps}; original={serialized}; failure={failure:?}"
                    );
                }
                let reduced = shrink(decoded, &failure.fingerprint, |steps| {
                    run(steps).err().map(|error| error.fingerprint)
                });
                panic!(
                    "routing-v2 xorshift64 seed={seed} steps={steps}; original={serialized}; failure={failure:?}; reduced={}; reduced_failure={:?}",
                    encode(&reduced),
                    run(&reduced)
                );
            }
        };
        // One fresh-fixture replay proves the replay path. The other seeds add distinct
        // routing traces, rather than repeating every successful IPC exchange twice.
        if seed == 1 {
            assert_eq!(
                run(&trace),
                Ok(observed.clone()),
                "seed={seed}; replay={serialized}"
            );
        }
        if observed.contains("interleaved") {
            interleaved += 1;
        }
        coverage.extend(observed);
    }
    for class in REQUIRED {
        assert!(
            coverage.contains(class),
            "missing generated coverage {class}; reached={coverage:?}"
        );
    }
    assert!(
        interleaved >= 8,
        "two-live interleaving seeds={interleaved}"
    );
}

fn random(state: &mut u64) -> u64 {
    *state ^= *state << 13;
    *state ^= *state >> 7;
    *state ^= *state << 17;
    *state
}
fn generate(seed: u64) -> Vec<Step> {
    let mut rng = seed;
    let mut trace = Vec::new();
    let mut slots: Vec<(usize, usize, usize)> = Vec::new();
    let mut grants = Vec::new();
    let owner = (random(&mut rng) % 2) as usize;
    let mut targets: Vec<_> = (0..TARGETS).collect();
    for i in (1..TARGETS).rev() {
        let j = (random(&mut rng) % (i + 1) as u64) as usize;
        targets.swap(i, j);
    }
    // Generate a capacity frontier with randomized targets and Connection distribution.
    for (i, target) in targets.iter().take(MAXIMUM_CONNECTION_VIEWERS).enumerate() {
        let s = if seed.is_multiple_of(2) { owner } else { i % 2 };
        let step = Step {
            kind: Kind::Attach,
            connection: s,
            viewer: i,
            target: *target,
            alternate: random(&mut rng).is_multiple_of(2),
            ..Step::new(Kind::Attach)
        };
        trace.push(step);
        slots.push((i, s, *target));
    }
    trace.push(Step {
        kind: Kind::Attach,
        connection: owner,
        viewer: MAXIMUM_CONNECTION_VIEWERS,
        target: targets[0],
        alternate: true,
        ..Step::new(Kind::Attach)
    });
    trace.push(Step {
        kind: Kind::Attach,
        connection: 1 - owner,
        viewer: MAXIMUM_CONNECTION_VIEWERS + 1,
        target: targets[MAXIMUM_CONNECTION_VIEWERS],
        ..Step::new(Kind::Attach)
    });
    // Correlated generated commands exercise independent live grants and frame routes.
    for &(viewer, connection, target) in slots.iter().take(CORRELATED_SLOTS) {
        let grant = 1000 + viewer;
        grants.push(grant);
        trace.push(Step {
            kind: Kind::Acquire,
            connection,
            viewer,
            target,
            grant,
            ..Step::new(Kind::Acquire)
        });
        trace.push(Step {
            kind: Kind::Control,
            connection,
            viewer,
            target,
            grant,
            value: 1,
            alternate: random(&mut rng).is_multiple_of(2),
        });
        trace.push(Step {
            kind: Kind::Poll,
            connection,
            viewer,
            target,
            ..Step::new(Kind::Poll)
        });
    }
    let (first, first_session, first_target) = slots[0];
    let (second, second_session, second_target) = slots[1];
    trace.push(Step {
        kind: Kind::Feedback,
        connection: first_session,
        viewer: first,
        value: 2,
        ..Step::new(Kind::Feedback)
    });
    trace.push(Step {
        kind: Kind::Feedback,
        connection: second_session,
        viewer: second,
        value: 1,
        alternate: random(&mut rng).is_multiple_of(2),
        ..Step::new(Kind::Feedback)
    });
    trace.push(Step {
        kind: Kind::Control,
        connection: first_session,
        viewer: first,
        grant: 1000 + first,
        value: 4,
        ..Step::new(Kind::Control)
    });
    trace.push(Step {
        kind: Kind::Control,
        connection: 1 - first_session,
        viewer: first,
        grant: 1000 + first,
        ..Step::new(Kind::Control)
    });
    trace.push(Step {
        kind: Kind::Dispose,
        target: first_target,
        ..Step::new(Kind::Dispose)
    });
    trace.push(Step {
        kind: Kind::Detach,
        connection: second_session,
        viewer: second,
        ..Step::new(Kind::Detach)
    });
    trace.push(Step {
        kind: Kind::Detach,
        connection: second_session,
        viewer: second,
        ..Step::new(Kind::Detach)
    });
    let fresh = MAXIMUM_CONNECTION_VIEWERS + 8;
    trace.push(Step {
        kind: Kind::Attach,
        connection: second_session,
        viewer: fresh,
        target: second_target,
        alternate: true,
        ..Step::new(Kind::Attach)
    });
    slots.push((fresh, second_session, second_target));
    trace.push(Step {
        kind: Kind::Acquire,
        connection: second_session,
        viewer: fresh,
        grant: 1000 + fresh,
        ..Step::new(Kind::Acquire)
    });
    grants.push(1000 + fresh);
    trace.push(Step {
        kind: Kind::Control,
        connection: second_session,
        viewer: fresh,
        grant: 1000 + second,
        ..Step::new(Kind::Control)
    });
    let end = trace.len() + RANDOM_STEPS;
    for index in trace.len()..end {
        let roll = random(&mut rng) % 100;
        let (viewer, connection, target) = slots[(random(&mut rng) % slots.len() as u64) as usize];
        let mut step = Step {
            connection,
            viewer,
            target,
            grant: grants.last().copied().unwrap_or(999),
            value: 1 + random(&mut rng) % 5,
            alternate: random(&mut rng).is_multiple_of(2),
            ..Step::new(Kind::Poll)
        };
        step.kind = match roll {
            0..=12 => Kind::Attach,
            13..=28 => Kind::Acquire,
            29..=48 => Kind::Control,
            49..=66 => Kind::Poll,
            67..=81 => Kind::Feedback,
            82..=93 => Kind::Detach,
            _ => Kind::Drop,
        };
        if random(&mut rng).is_multiple_of(5) {
            step.connection = 1 - step.connection;
        }
        match step.kind {
            Kind::Attach => {
                step.viewer = index;
                step.target = targets[(random(&mut rng) % TARGETS as u64) as usize];
                slots.push((index, step.connection, step.target));
            }
            Kind::Acquire => {
                step.grant = index;
                grants.push(index);
            }
            Kind::Control if !grants.is_empty() => {
                step.grant = grants[(random(&mut rng) % grants.len() as u64) as usize];
            }
            _ => {}
        }
        trace.push(step);
    }
    // Guarantee a live, unDisposed old-generation route at the actual replacement cut.
    trace.push(Step {
        kind: Kind::Drop,
        connection: 0,
        ..Step::new(Kind::Drop)
    });
    trace.push(Step {
        kind: Kind::Drop,
        connection: 1,
        ..Step::new(Kind::Drop)
    });
    let (controlled, detached) = (end + 2, end + 3);
    trace.push(Step {
        kind: Kind::Attach,
        connection: 0,
        viewer: controlled,
        target: targets[MAXIMUM_CONNECTION_VIEWERS + 1],
        ..Step::new(Kind::Attach)
    });
    trace.push(Step {
        kind: Kind::Acquire,
        connection: 0,
        viewer: controlled,
        grant: 1000 + detached,
        ..Step::new(Kind::Acquire)
    });
    trace.push(Step {
        kind: Kind::Attach,
        connection: 0,
        viewer: detached,
        target: targets[MAXIMUM_CONNECTION_VIEWERS],
        ..Step::new(Kind::Attach)
    });
    trace.push(Step::new(Kind::ReplaceWorker));
    trace.push(Step {
        kind: Kind::Detach,
        connection: 0,
        viewer: detached,
        ..Step::new(Kind::Detach)
    });
    trace.push(Step {
        kind: Kind::Control,
        connection: 0,
        viewer: controlled,
        grant: 1000 + detached,
        value: 2,
        ..Step::new(Kind::Control)
    });
    trace.push(Step {
        kind: Kind::Poll,
        connection: 0,
        viewer: controlled,
        ..Step::new(Kind::Poll)
    });
    trace.push(Step {
        kind: Kind::Detach,
        connection: 0,
        viewer: controlled,
        ..Step::new(Kind::Detach)
    });
    trace
}

#[test]
fn semantic_shrinker_preserves_failure_fingerprint_and_parseable_replay() {
    let mut bad = Step::new(Kind::Control);
    bad.value = 9;
    let trace = vec![
        Step::new(Kind::Attach),
        Step::new(Kind::Poll),
        bad,
        Step::new(Kind::Detach),
    ];
    let failure = ("control", "route".to_owned());
    let classify = |steps: &[Step]| {
        steps
            .iter()
            .any(|step| step.kind == Kind::Control && step.value >= 1)
            .then(|| failure.clone())
    };
    let reduced = shrink(trace.clone(), &failure, classify);
    assert!(reduced.len() < trace.len());
    assert_eq!(reduced.len(), 1);
    assert_eq!(reduced[0].value, 1);
    assert_eq!(decode(&encode(&reduced)).unwrap(), reduced);
    let unchanged = shrink(trace.clone(), &failure, |_| {
        Some(("poll", "unrelated".to_owned()))
    });
    assert_eq!(unchanged, trace);
}

#[test]
fn explicit_detach_compound_worker_cleanup_replays_server_registry_release_afterward() {
    // Minimized oracle discovery: OBCN Detach includes Host Release before Host Detach;
    // subsequent OBCN Release settles the Server grant. Only Connection Drop orders the
    // two distinct OBCN messages Release before Detach.
    let trace = decode(
        r#"{"version":2,"steps":[[0,1,1,0,0,1,false],[1,1,1,0,0,1,false],[5,1,1,0,0,1,false]]}"#,
    )
    .unwrap();
    assert!(run(&trace).is_ok());
}
#[test]
fn worker_generation_coverage_requires_a_live_old_route_not_just_an_environment_event() {
    let replacement = Step::new(Kind::ReplaceWorker);
    assert!(
        !run(std::slice::from_ref(&replacement))
            .unwrap()
            .contains("worker-loss")
    );
    let attach = Step::new(Kind::Attach);
    let dispose = Step::new(Kind::Dispose);
    let poll = Step::new(Kind::Poll);
    assert!(
        !run(&[attach.clone(), dispose, replacement.clone(), poll.clone()])
            .unwrap()
            .contains("worker-loss")
    );
    assert!(
        run(&[attach, replacement, poll])
            .unwrap()
            .contains("worker-generation-poll")
    );
}
#[test]
fn a_detach_after_a_worker_generation_change_answers_detached() {
    // The Server releases the old-generation slot either way, so a Client that is
    // cleaning up a pane must read the same settled answer a retry would get.
    let trace = [
        Step::new(Kind::Attach),
        Step::new(Kind::ReplaceWorker),
        Step::new(Kind::Detach),
        Step::new(Kind::Detach),
    ];
    let coverage = run(&trace).unwrap();
    assert!(coverage.contains("worker-generation-detach"));
    assert!(coverage.contains("absent-detach"));
}
#[test]
fn sibling_interleaving_requires_distinct_viewers_in_one_continuous_connection_window() {
    let attach = Step::new(Kind::Attach);
    let sibling = Step {
        viewer: 1,
        target: 1,
        ..attach.clone()
    };
    let poll = Step::new(Kind::Poll);
    let mut trace = vec![attach.clone(), sibling.clone(), poll.clone(), poll.clone()];
    assert!(!run(&trace).unwrap().contains("interleaved"));
    trace.push(Step {
        viewer: 1,
        ..poll.clone()
    });
    assert!(run(&trace).unwrap().contains("interleaved"));

    let detach = Step {
        viewer: 1,
        ..Step::new(Kind::Detach)
    };
    let replacement = Step {
        viewer: 2,
        target: 2,
        ..attach.clone()
    };
    let trace = vec![
        attach.clone(),
        sibling.clone(),
        poll.clone(),
        detach,
        replacement.clone(),
        Step {
            viewer: 2,
            ..poll.clone()
        },
    ];
    assert!(
        !run(&trace).unwrap().contains("interleaved"),
        "a one-viewer interval ends the earlier window"
    );

    let next_sibling = Step {
        viewer: 3,
        target: 3,
        ..attach.clone()
    };
    let trace = vec![
        attach.clone(),
        sibling.clone(),
        poll.clone(),
        Step::new(Kind::Drop),
        replacement,
        next_sibling,
        Step {
            viewer: 2,
            ..poll.clone()
        },
    ];
    assert!(
        !run(&trace).unwrap().contains("interleaved"),
        "Connection Drop ends the earlier window"
    );

    let trace = vec![
        attach.clone(),
        sibling,
        Step {
            connection: 1,
            viewer: 2,
            target: 2,
            ..attach.clone()
        },
        Step {
            connection: 1,
            viewer: 3,
            target: 3,
            ..attach
        },
        poll.clone(),
        Step {
            connection: 1,
            viewer: 2,
            ..poll
        },
    ];
    assert!(
        !run(&trace).unwrap().contains("interleaved"),
        "different Connections cannot share a window"
    );
}
#[test]
fn stale_grant_coverage_requires_same_target_replacement_with_a_new_grant() {
    let attach = Step::new(Kind::Attach);
    let acquire = Step::new(Kind::Acquire);
    let control = Step {
        viewer: 1,
        ..Step::new(Kind::Control)
    };
    let sibling = Step {
        viewer: 1,
        target: 1,
        ..attach.clone()
    };
    let new_grant = Step {
        viewer: 1,
        grant: 1,
        ..acquire.clone()
    };
    let trace = vec![
        attach.clone(),
        acquire.clone(),
        sibling.clone(),
        new_grant.clone(),
        control.clone(),
    ];
    let coverage = run(&trace).unwrap();
    assert!(coverage.contains("wrong-grant"));
    assert!(
        !coverage.contains("stale-grant"),
        "a live sibling grant is not a retired replacement grant"
    );

    let detach = Step::new(Kind::Detach);
    let trace = vec![
        attach.clone(),
        acquire.clone(),
        detach.clone(),
        sibling,
        new_grant.clone(),
        control.clone(),
    ];
    assert!(
        !run(&trace).unwrap().contains("stale-grant"),
        "a retired grant from another target is not a replacement grant"
    );
    let replacement = Step {
        viewer: 1,
        ..attach.clone()
    };
    let mut trace = vec![attach, acquire, detach, replacement, control.clone()];
    assert!(
        !run(&trace).unwrap().contains("stale-grant"),
        "replacement must have acquired its new grant"
    );
    trace.pop();
    trace.push(new_grant);
    trace.push(control);
    assert!(run(&trace).unwrap().contains("stale-grant"));
}

#[test]
fn coverage_distinguishes_unknown_ids_and_live_same_connection_siblings() {
    let attach = Step::new(Kind::Attach);
    let acquire = Step::new(Kind::Acquire);
    let control = Step::new(Kind::Control);
    let poll = Step::new(Kind::Poll);
    assert!(
        !run(std::slice::from_ref(&poll))
            .unwrap()
            .contains("stale-viewer")
    );
    assert!(
        run(&[attach.clone(), Step::new(Kind::Detach), poll.clone()])
            .unwrap()
            .contains("stale-viewer")
    );

    for other_session in 0..2 {
        let sibling = Step {
            connection: other_session,
            viewer: 1,
            target: 1,
            ..attach.clone()
        };
        let sibling_acquire = Step {
            connection: other_session,
            viewer: 1,
            grant: 1,
            ..acquire.clone()
        };
        let sibling_control = Step {
            connection: other_session,
            viewer: 1,
            grant: 1,
            ..control.clone()
        };
        let sibling_poll = Step {
            connection: other_session,
            viewer: 1,
            ..poll.clone()
        };
        let sibling_feedback = Step {
            connection: other_session,
            viewer: 1,
            ..Step::new(Kind::Feedback)
        };
        let prefix = vec![
            attach.clone(),
            acquire.clone(),
            control.clone(),
            poll.clone(),
            sibling,
            sibling_acquire,
            sibling_poll,
        ];
        let mut live = prefix.clone();
        live.push(sibling_control.clone());
        live.push(sibling_feedback.clone());
        let coverage = run(&live).unwrap();
        assert_eq!(coverage.contains("equal-sequence"), other_session == 0);
        assert_eq!(coverage.contains("equal-frame"), other_session == 0);

        let mut disposed = prefix;
        disposed.push(Step::new(Kind::Dispose));
        disposed.push(sibling_control);
        disposed.push(sibling_feedback);
        disposed.push(Step::new(Kind::Drop));
        let coverage = run(&disposed).unwrap();
        assert!(
            !coverage.contains("equal-sequence"),
            "disposed grant cannot provide live equal-sequence evidence"
        );
        assert!(
            !coverage.contains("equal-frame"),
            "disposed projection cannot provide live equal-frame evidence"
        );
        assert!(
            !coverage.contains("drop-multiple"),
            "one live and one disposed entry are not two live cleanups"
        );
        assert_eq!(coverage.contains("disposed-sibling"), other_session == 0);
    }
}
#[test]
fn alias_and_feedback_coverage_require_the_declared_boundary() {
    let attach = Step::new(Kind::Attach);
    let same_form = Step {
        viewer: 1,
        ..attach.clone()
    };
    assert!(
        !run(&[attach.clone(), same_form.clone()])
            .unwrap()
            .contains("duplicate")
    );
    let alias = Step {
        alternate: true,
        ..same_form
    };
    assert!(run(&[attach.clone(), alias]).unwrap().contains("duplicate"));

    let feedback = Step {
        value: 2,
        ..Step::new(Kind::Feedback)
    };
    assert!(
        !run(&[attach.clone(), feedback.clone()])
            .unwrap()
            .contains("bad-feedback")
    );
    assert!(
        run(&[attach, Step::new(Kind::Poll), feedback])
            .unwrap()
            .contains("bad-feedback")
    );
}

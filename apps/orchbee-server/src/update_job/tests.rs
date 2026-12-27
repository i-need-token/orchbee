use super::{Reach, Request, Stage, UpdateJob, Wake};
use orchbee_workbench_protocol::{
    UpdateCheckAction::{self, Check, Read, Start},
    UpdateCheckFinish, UpdateCheckOutcome,
};
use std::time::{Duration, Instant};

/// The outcome a Client reads that does not ask for a version left on the feed.
fn outcome(job: &UpdateJob, action: UpdateCheckAction, phases: bool) -> UpdateCheckOutcome {
    let (outcome, available) = job.answer(action, phases, false);
    assert_eq!(available, None);
    outcome
}

/// A request made before the schedule starts waits for it, a run serves every request queued
/// before it, and a request during a run adds no second run.
#[test]
fn requests_join_the_queued_or_running_run_and_never_add_another() {
    let job = UpdateJob::default();
    assert_eq!(outcome(&job, Read, false), UpdateCheckOutcome::Idle {});
    assert_eq!(outcome(&job, Start, false), UpdateCheckOutcome::Checking {});
    assert_eq!(outcome(&job, Check, false), UpdateCheckOutcome::Checking {});
    let later = Instant::now() + Duration::from_secs(3600);
    assert_eq!(
        job.wait_until(later),
        Some(Wake::Requested(Request::Install))
    );
    job.begin(Reach::Install);
    assert_eq!(outcome(&job, Start, false), UpdateCheckOutcome::Checking {});
    job.finish(UpdateCheckFinish::UpToDate, None);
    assert_eq!(
        outcome(&job, Read, false),
        UpdateCheckOutcome::Finished {
            result: UpdateCheckFinish::UpToDate
        }
    );
    // The schedule's next wait sees no request: the run served every one.
    assert_eq!(job.wait_until(Instant::now()), Some(Wake::Due));
}

/// A press on Update while a run only checks is not lost in that run: the install follows it, and
/// the Client reads one check under way until it does.
#[test]
fn an_install_asked_for_during_a_check_follows_it() {
    let job = UpdateJob::default();
    outcome(&job, Check, false);
    assert_eq!(
        job.wait_until(Instant::now()),
        Some(Wake::Requested(Request::AsScheduled))
    );
    job.begin(Reach::Check);
    outcome(&job, Check, false);
    outcome(&job, Start, false);
    let found = "0.1.0-beta.38".to_owned();
    job.finish(UpdateCheckFinish::Available, Some(found.clone()));
    assert_eq!(
        job.answer(Read, true, true),
        (UpdateCheckOutcome::Checking {}, Some(found))
    );
    assert_eq!(
        job.wait_until(Instant::now()),
        Some(Wake::Requested(Request::Install))
    );
    job.begin(Reach::Install);
    assert_eq!(job.wait_until(Instant::now()), Some(Wake::Due));
}

/// The version a check found stays while a later run fails and goes once a run brings it or finds
/// nothing newer; a Client that does not ask for it hears neither of it nor of the run that found
/// it, rather than that the store is up to date.
#[test]
fn a_version_left_on_the_feed_is_told_until_a_run_settles_it() {
    let job = UpdateJob::default();
    let found = || Some("0.1.0-beta.38".to_owned());
    job.begin(Reach::Check);
    job.finish(UpdateCheckFinish::Available, found());
    let available = UpdateCheckOutcome::Finished {
        result: UpdateCheckFinish::Available,
    };
    assert_eq!(job.answer(Read, true, true), (available, found()));
    assert_eq!(outcome(&job, Read, true), UpdateCheckOutcome::Idle {});
    job.begin(Reach::Install);
    assert_eq!(job.answer(Read, true, true).1, found());
    job.finish(UpdateCheckFinish::DownloadFailed, None);
    assert_eq!(job.answer(Read, true, true).1, found());
    job.finish(UpdateCheckFinish::Installed, None);
    assert_eq!(job.answer(Read, true, true).1, None);
}

#[test]
fn an_ended_job_answers_unavailable_and_drops_what_was_queued() {
    let job = UpdateJob::default();
    assert_eq!(outcome(&job, Start, false), UpdateCheckOutcome::Checking {});
    job.end();
    assert!(job.stopped());
    for action in [Read, Start] {
        assert_eq!(
            outcome(&job, action, false),
            UpdateCheckOutcome::Unavailable {}
        );
    }
    assert_eq!(job.wait_until(Instant::now()), None);
}

/// A Client that does not ask for phases reads a running run as Checking and every failure as
/// `failed`, as a Client of `update-check` alone always did; one that asks reads where the run
/// stands and the phase its failure ended in. A report while no run runs changes nothing.
#[test]
fn only_a_client_that_asks_for_phases_reads_them() {
    let job = UpdateJob::default();
    job.advance(Stage::Installing {
        version: "0.1.0-beta.26".into(),
    });
    assert_eq!(outcome(&job, Read, true), UpdateCheckOutcome::Idle {});
    assert_eq!(outcome(&job, Start, true), UpdateCheckOutcome::Checking {});
    job.begin(Reach::Install);
    assert_eq!(outcome(&job, Read, true), UpdateCheckOutcome::Checking {});
    job.advance(Stage::Downloading {
        version: "0.1.0-beta.26".into(),
        received_bytes: 1,
        total_bytes: 2,
    });
    assert_eq!(outcome(&job, Read, false), UpdateCheckOutcome::Checking {});
    assert_eq!(
        outcome(&job, Read, true),
        UpdateCheckOutcome::Downloading {
            version: "0.1.0-beta.26".into(),
            received_bytes: 1,
            total_bytes: 2,
        }
    );
    job.finish(UpdateCheckFinish::DownloadFailed, None);
    assert_eq!(
        outcome(&job, Read, false),
        UpdateCheckOutcome::Finished {
            result: UpdateCheckFinish::Failed
        }
    );
    assert_eq!(
        outcome(&job, Read, true),
        UpdateCheckOutcome::Finished {
            result: UpdateCheckFinish::DownloadFailed
        }
    );
}

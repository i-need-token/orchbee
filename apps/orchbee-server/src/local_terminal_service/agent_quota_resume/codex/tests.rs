use super::*;
use orchbee_terminal_protocol::{COLOR_DEFAULT, COLOR_NONE, COLOR_PALETTE, TerminalTextStyle};

fn row(text: &str, foreground: u32, flags: u16) -> TerminalTextRow {
    TerminalTextRow {
        index: 0,
        flags: 0,
        prompt_class: 0,
        cells: text
            .chars()
            .map(|character| TerminalTextCell {
                text: character.to_string().into(),
                width: 0,
                style: TerminalTextStyle {
                    foreground,
                    background: COLOR_DEFAULT,
                    underline_color: COLOR_NONE,
                    flags,
                    underline: 0,
                },
            })
            .collect(),
    }
}

#[test]
fn timed_error_has_to_end_the_transcript_at_a_live_composer() {
    let red = COLOR_PALETTE | 1;
    let mut history = vec![
        row("• Earlier progress", COLOR_DEFAULT, 0),
        row("", COLOR_DEFAULT, 0),
        row(
            "■ You’ve hit your usage limit. Visit https://chatgpt.com/settings/usage to",
            red,
            0,
        ),
        row("purchase more credits or try again", red, 0),
        row("at Nov 22nd, 2026 2:23 AM.", red, 0),
        row("", COLOR_DEFAULT, 0),
    ];
    let input = row("› Ask Codex to do anything", COLOR_DEFAULT, FAINT);
    let footer = [
        row("", COLOR_DEFAULT, 0),
        row(
            "  GPT-5.6-Sol default · Context 54% used · 5h 0% left",
            COLOR_DEFAULT,
            0,
        ),
        row("  weekly 22% left", COLOR_DEFAULT, 0),
        row("  ← for agents · ? for shortcuts", COLOR_DEFAULT, 0),
    ];
    assert!(matches!(
        composer_rows(&history, &input, &footer),
        Some(Composer::Quota {
            retry: RetryTime {
                date: Some((2026, 11, 22)),
                hour: 2,
                minute: 23
            },
            input: Input::Empty,
        })
    ));
    let collapsed = [row("  ? for shortcuts", COLOR_DEFAULT, 0)];
    assert!(matches!(
        composer_rows(&history, &input, &collapsed),
        Some(Composer::Quota { .. })
    ));
    let with_warnings = [
        row(
            "  GPT-6.2-Sol max · Context 54% used · 5h 0% left · weekly 22% left · Standard",
            COLOR_DEFAULT,
            0,
        ),
        row(
            "  ← for agents · ? for shortcuts                ⚠ 7 warnings · f2 to view",
            COLOR_DEFAULT,
            0,
        ),
    ];
    assert!(matches!(
        composer_rows(&history, &input, &with_warnings),
        Some(Composer::Quota { .. })
    ));
    for overlay in [
        "  Enter to confirm",
        "  Enter to confirm · Esc to cancel",
        "  ? for shortcuts                Enter to confirm",
    ] {
        assert!(composer_rows(&history, &input, &[row(overlay, COLOR_DEFAULT, 0)]).is_none());
    }
    let separate_overlay = [
        row(
            "  GPT-5.6-Sol default · repo                                        ",
            COLOR_DEFAULT,
            0,
        ),
        row("  Enter to confirm · Esc", COLOR_DEFAULT, 0),
    ];
    assert!(composer_rows(&history, &input, &separate_overlay).is_none());
    // Codex can flush a generated image after the error that ends its turn.
    let mut flushed = history.clone();
    flushed.extend([
        row("  Generated image", COLOR_DEFAULT, 0),
        row("", COLOR_DEFAULT, 0),
    ]);
    assert!(matches!(
        composer_rows(&flushed, &input, &footer),
        Some(Composer::Quota { .. })
    ));
    flushed.extend([
        row("› Next prompt", COLOR_DEFAULT, 0),
        row("", COLOR_DEFAULT, 0),
        row("  Generated image", COLOR_DEFAULT, 0),
    ]);
    assert!(matches!(
        composer_rows(&flushed, &input, &footer),
        Some(Composer::Clear)
    ));
    history[2].cells[0].style.foreground = COLOR_DEFAULT;
    assert!(composer_rows(&history, &input, &footer).is_none());
    history[2].cells[0].style.foreground = red;
    assert!(composer_rows(&history[3..], &input, &footer).is_none());
    history[4] = row("at 5:00 P", red, 0);
    assert!(composer_rows(&history, &input, &footer).is_none());
    history.push(row("• Started a new turn", COLOR_DEFAULT, 0));
    assert!(matches!(
        composer_rows(&history, &input, &footer),
        Some(Composer::Clear)
    ));
}

#[test]
fn footer_labels_follow_the_catalog_not_a_fixed_list() {
    let red = COLOR_PALETTE | 1;
    let history = [row(
        "■ You’ve hit your usage limit. Try again at 8:39 PM.",
        red,
        0,
    )];
    let input = row("› Ask Codex to do anything", COLOR_DEFAULT, FAINT);
    for footer in [
        // An effort the catalog can give a model, here persistent.
        "  GPT-6.3-Astra persistent · Context 92% used · 5h 100% left · weekly 84%",
        // A catalog display name can hold more than one word.
        "  GPT-6.1 Terra low · Context 54% used · 5h 0% left",
        // A label this client does not know yet.
        "  GPT-6.2-Sol turbo fast · Context 54% used",
    ] {
        assert!(
            matches!(
                composer_rows(&history, &input, &[row(footer, COLOR_DEFAULT, 0)]),
                Some(Composer::Quota { .. })
            ),
            "{footer}"
        );
    }
}

#[test]
fn reset_time_uses_the_host_date_and_waits_through_the_displayed_minute() {
    let at = |day, hour, minute| {
        unix_milliseconds_at_local(LocalClock {
            year: 2026,
            month: 11,
            day,
            hour,
            minute,
        })
        .expect("fixture uses unambiguous dates and times")
    };
    let now = at(23, 8, 0);
    let today = retry_time("■ You've hit your usage limit. Try again at 12:03 PM.").unwrap();
    assert_eq!(today.deadline(now, now), Some(at(23, 12, 4)));
    assert_eq!(today.deadline(now, at(22, 8, 0)), None);
    assert_eq!(today.deadline(at(23, 12, 4), now), None);
    let week = retry_time("■ You’ve hit your usage limit for Example. Switch to another model now, or try again at Nov 30th, 2026 12:01 AM.").unwrap();
    assert_eq!(week.deadline(now, now), Some(at(30, 0, 2)));
    for message in [
        "■ You've hit your usage limit. Try again later.",
        "■ Your workspace is out of credits. Try again at 10:30 AM.",
        "■ You've hit your usage limit. Try again at 00:00 AM.",
        "■ You've hit your usage limit. Try again at 10:62 PM.",
        "■ You've hit your usage limit. Try again at Nov 23rd, 2026 10:30 AM. Trailing text",
    ] {
        assert!(retry_time(message).is_none(), "{message}");
    }
}

#[test]
fn a_draft_in_the_composer_is_recognized_on_one_line_or_several() {
    let red = COLOR_PALETTE | 1;
    let history = [row(
        "■ You’ve hit your usage limit. Try again at 8:39 PM.",
        red,
        0,
    )];
    let footer = [
        row(
            "  GPT-6.3-Astra persistent · Context 92% used · 5h 100% left · weekly 84%",
            COLOR_DEFAULT,
            0,
        ),
        row("  ← for agents · ? for shortcuts", COLOR_DEFAULT, 0),
    ];
    let placeholder = row("› Ask Codex to do anything", COLOR_DEFAULT, FAINT);
    assert!(matches!(
        composer_rows(&history, &placeholder, &footer),
        Some(Composer::Quota {
            input: Input::Empty,
            ..
        })
    ));
    let line = row("› [Image #1] fix the failing build", COLOR_DEFAULT, 0);
    assert!(matches!(
        composer_rows(&history, &line, &footer),
        Some(Composer::Quota {
            input: Input::Draft,
            ..
        })
    ));
    // A draft of several lines has the cursor on its last line, and a blank line may sit inside it.
    let mut above = history.to_vec();
    above.extend([
        row("", COLOR_DEFAULT, 0),
        row("› fix the failing build", COLOR_DEFAULT, 0),
        row("", COLOR_DEFAULT, 0),
    ]);
    let last = row("  then run the tests", COLOR_DEFAULT, 0);
    assert!(matches!(
        composer_rows(&above, &last, &footer),
        Some(Composer::Quota {
            input: Input::Draft,
            ..
        })
    ));
}

use super::super::state::{Run, Screen, Step};
use crate::session_coordinator::{HostAgentRun, identify_host_agent};
use orchbee_capability_node_protocol::{
    HostCreationId, HostEpoch, HostTerminalId, HostTerminalIdentity, SendScreenGate,
};
use orchbee_terminal_protocol::{
    AttachmentId, SCREEN_GATE_QUIET_MILLISECONDS, TerminalFrameRoute, TerminalId, TerminalProcess,
    TerminalProcessConsole, TerminalProcessInfo,
};
use std::{
    num::NonZeroU64,
    time::{Duration, Instant},
};

struct Timeline {
    run: Run,
    attachment_id: AttachmentId,
    epoch: [u8; 16],
    tick: Instant,
}

impl Timeline {
    fn new(born: Option<u64>) -> Self {
        let attachment_id = AttachmentId::from_bytes([1; 16]).unwrap();
        let terminal = [2; 16];
        let epoch = [3; 16];
        let process = TerminalProcessInfo {
            attachment_id,
            terminal_id: TerminalId::from_bytes(terminal).unwrap(),
            root_pid: 4,
            processes: vec![TerminalProcess {
                pid: 4,
                parent_pid: None,
                creation_time: 134_116_992_000_000_000,
                console: TerminalProcessConsole::Attached,
                image: Some("C:/fixtures/codex.exe".into()),
                command_line: Some("codex".into()),
                current_directory: None,
            }],
            launch_kind: None,
        };
        let agent: HostAgentRun = identify_host_agent(&process, None).unwrap();
        let identity = HostTerminalIdentity::new(
            HostCreationId::from_bytes([7; 16]).unwrap(),
            HostEpoch::from_bytes(epoch).unwrap(),
            HostTerminalId::from_bytes(terminal).unwrap(),
        );
        Self {
            run: Run::new(identity, agent, born),
            attachment_id,
            epoch,
            tick: Instant::now(),
        }
    }

    fn see(
        &mut self,
        generation: u64,
        revision: u64,
        screen: Screen,
        now: u64,
        enabled: bool,
    ) -> Option<SendScreenGate> {
        let frame = TerminalFrameRoute {
            attachment_id: self.attachment_id,
            host_epoch: orchbee_terminal_protocol::HostEpoch::from_bytes(self.epoch).unwrap(),
            sequence: NonZeroU64::MIN,
            generation: NonZeroU64::new(generation).unwrap(),
            revision,
            base_revision: None,
        };
        match self.run.observe(
            frame,
            screen,
            now,
            self.tick + Duration::from_millis(now.saturating_sub(local_at(22, 0, 0))),
            || enabled,
        ) {
            Step::Send(gate, _) => Some(gate),
            Step::Quiet | Step::Notice(_) | Step::Expired(_) => None,
        }
    }
}

fn local_at(day: u16, hour: u16, minute: u16) -> u64 {
    unix_milliseconds_at_local(LocalClock {
        year: 2026,
        month: 11,
        day,
        hour,
        minute,
    })
    .unwrap()
}

fn same_time_quota() -> Screen {
    Screen::Quota {
        retry: retry_time("■ You've hit your usage limit. Try again at 5:00 PM.").unwrap(),
        input: Input::Empty,
    }
}

#[test]
fn a_restart_does_not_arm_an_existing_notice() {
    let due = local_at(23, 17, 1);
    let quota = same_time_quota();
    let mut timeline = Timeline::new(None);
    assert!(timeline.see(1, 10, quota, due - MINUTE_MS, true).is_none());
    assert!(timeline.see(1, 12, quota, due, true).is_none());
    assert!(timeline.see(2, 13, quota, due + 1, true).is_none());

    let explicit = Screen::Quota {
        retry: retry_time("■ You've hit your usage limit. Try again at Nov 23rd, 2026 5:00 PM.")
            .unwrap(),
        input: Input::Empty,
    };
    let mut timeline = Timeline::new(None);
    assert!(
        timeline
            .see(1, 10, explicit, due - MINUTE_MS, true)
            .is_none()
    );
    assert!(timeline.see(1, 11, explicit, due, true).is_none());
}

#[test]
fn an_old_time_only_notice_keeps_its_date_across_unreadable_frames() {
    let mut timeline = Timeline::new(None);
    let due = local_at(22, 17, 1);
    let quota = same_time_quota();
    assert!(
        timeline
            .see(1, 1, Screen::Clear, due - 2 * MINUTE_MS, true)
            .is_none()
    );
    assert!(timeline.see(1, 2, quota, due - MINUTE_MS, true).is_none());
    // Samples without a complete composer or readable notice do not enter the
    // state machine. A new generation cannot manufacture a new occurrence.
    let tomorrow = local_at(23, 17, 1);
    assert!(
        timeline
            .see(2, 5, Screen::Clear, tomorrow - MINUTE_MS, true)
            .is_none()
    );
    let gate = timeline
        .see(3, 6, quota, tomorrow - MINUTE_MS, true)
        .expect("the first deadline has passed");
    assert_eq!(gate.first_revision, 2);
    timeline.run.finish();
    assert!(timeline.see(3, 7, quota, tomorrow, true).is_none());
}

#[test]
fn resizing_and_switching_off_preserve_the_original_input_floor() {
    let due = local_at(23, 17, 1);
    let quota = same_time_quota();
    let mut timeline = Timeline::new(None);
    assert!(
        timeline
            .see(1, 10, Screen::Clear, due - 2 * MINUTE_MS, false)
            .is_none()
    );
    assert!(timeline.see(1, 11, quota, due - MINUTE_MS, false).is_none());
    assert!(timeline.see(2, 15, quota, due, false).is_none());
    let gate = timeline.see(3, 21, quota, due + 1, true).unwrap();
    assert_eq!(
        (gate.generation.get(), gate.revision, gate.first_revision),
        (3, 21, 11)
    );
    timeline.run.finish();
    assert!(timeline.see(3, 22, quota, due + 4_000, false).is_none());
    assert!(timeline.see(3, 23, quota, due + 5_000, true).is_none());
}

#[test]
fn a_new_observed_turn_can_hit_the_same_reset_time() {
    let due = local_at(23, 17, 1);
    let quota = same_time_quota();
    let mut timeline = Timeline::new(Some(due - 3 * MINUTE_MS));
    assert!(
        timeline
            .see(1, 10, quota, due - 2 * MINUTE_MS, true)
            .is_none()
    );
    assert!(
        timeline
            .see(1, 12, Screen::Working, due - MINUTE_MS, true)
            .is_none()
    );
    assert!(
        timeline
            .see(1, 13, Screen::Working, due - 5000, true)
            .is_none()
    );
    assert!(timeline.see(1, 14, quota, due - 1000, true).is_none());
    let gate = timeline.see(1, 15, quota, due, true).unwrap();
    assert_eq!((gate.pid.get(), gate.revision), (4, 15));
    assert!(
        (13..=14).contains(&gate.first_revision),
        "the floor lies between the turn's last working screen and the notice: {}",
        gate.first_revision
    );
}

#[test]
fn input_that_a_working_turn_took_does_not_take_over_its_notice() {
    let due = local_at(23, 17, 1);
    let quota = same_time_quota();
    let mut timeline = Timeline::new(None);
    let start = due - 30 * MINUTE_MS;
    assert!(timeline.see(1, 10, Screen::Working, start, true).is_none());
    // A person's follow-up lands between these frames, and Codex takes it while the turn works.
    assert!(
        timeline
            .see(1, 40, Screen::Working, start + MINUTE_MS, true)
            .is_none()
    );
    assert!(timeline.see(1, 41, quota, due - MINUTE_MS, true).is_none());
    let gate = timeline.see(1, 41, quota, due, true).unwrap();
    assert!(
        (40..=41).contains(&gate.first_revision),
        "input before the turn's last working screen took over the notice: floor {}",
        gate.first_revision
    );
}

#[test]
fn each_observed_turn_has_its_own_input_floor() {
    let due = local_at(23, 17, 1);
    let quota = same_time_quota();
    let mut timeline = Timeline::new(None);
    let start = due - 10 * MINUTE_MS;
    assert!(timeline.see(1, 10, Screen::Working, start, true).is_none());
    assert!(
        timeline
            .see(1, 20, Screen::Clear, start + 1000, true)
            .is_none()
    );
    // The person's key that submits the second turn lands between these frames.
    assert!(
        timeline
            .see(1, 30, Screen::Working, start + 2000, true)
            .is_none()
    );
    assert!(timeline.see(1, 31, quota, due - 1000, true).is_none());
    let gate = timeline.see(1, 31, quota, due, true).unwrap();
    assert_eq!(gate.first_revision, 30);
}

#[test]
fn a_machine_that_slept_through_the_deadline_resumes_on_waking() {
    let due = local_at(23, 17, 1);
    let quota = same_time_quota();
    let mut timeline = Timeline::new(None);
    assert!(
        timeline
            .see(1, 10, Screen::Clear, due - 2 * MINUTE_MS, true)
            .is_none()
    );
    assert!(timeline.see(1, 11, quota, due - MINUTE_MS, true).is_none());
    let wake = due + 6 * 60 * MINUTE_MS;
    assert!(timeline.see(1, 11, quota, wake, true).is_some());
    assert!(
        timeline
            .see(1, 12, quota, wake + 5 * MINUTE_MS, true)
            .is_none()
    );
}

#[test]
fn safe_retries_outlast_redraws_and_reconnections_but_expire() {
    let due = local_at(23, 17, 1);
    let quota = same_time_quota();
    let mut timeline = Timeline::new(Some(due - 2 * MINUTE_MS));
    assert!(timeline.see(1, 10, quota, due - MINUTE_MS, true).is_none());
    let gate = timeline.see(1, 10, quota, due, true).unwrap();
    assert_eq!(
        gate.first_revision, 0,
        "a launch without a prior observation requires a terminal untouched by a person"
    );
    for round in 1..=6 {
        let retry = due + round * SCREEN_GATE_QUIET_MILLISECONDS;
        assert!(
            timeline
                .see(2, 10 + round, quota, retry - 1, true)
                .is_none()
        );
        assert!(timeline.see(2, 10 + round, quota, retry, true).is_some());
    }
    assert!(
        timeline
            .see(3, 24, quota, due + 4 * MINUTE_MS, true)
            .is_some()
    );
    assert!(
        timeline
            .see(3, 25, quota, due + 5 * MINUTE_MS, true)
            .is_none()
    );
}

#[test]
fn a_delivery_failure_is_retryable_only_below_the_input_frontier() {
    use super::super::{Delivery, WorkerOperationResult, WorkerRequestError, delivery};
    use crate::worker_obcn_carrier::{WorkerResponseFailure, WorkerTransportFailure};
    use orchbee_capability_node_protocol::{
        OperationId, SendCleanupStatus, SendProgress, SendRejection, SendScreenState,
        SendUnavailable, TerminalSendOutcome, TerminalSendResult,
    };

    assert!(matches!(
        delivery(Err(WorkerRequestError::NotDelivered(
            WorkerTransportFailure::Closed
        ))),
        Delivery::Retry(_)
    ));
    assert_eq!(
        delivery(Err(WorkerRequestError::PostDeliveryOutcomeUnknown(
            WorkerResponseFailure::Disconnected
        ))),
        Delivery::Unknown
    );
    let result = |outcome| {
        Ok(WorkerOperationResult::Send(
            TerminalSendResult::new(OperationId::from_bytes([4; 16]).unwrap(), outcome).unwrap(),
        ))
    };
    assert!(matches!(
        delivery(result(TerminalSendOutcome::Unavailable {
            reason: SendUnavailable::HostUnavailable,
            progress: SendProgress::none(),
            cleanup: SendCleanupStatus::Confirmed,
        })),
        Delivery::Retry(_),
    ));
    assert!(matches!(
        delivery(result(TerminalSendOutcome::Rejected {
            reason: SendRejection::ScreenRefused(SendScreenState::PersonInput),
            progress: SendProgress::none(),
            cleanup: SendCleanupStatus::Confirmed,
        })),
        Delivery::Refused(_),
    ));
}

#[test]
fn a_draft_present_at_the_reset_is_sent_under_the_frame_that_shows_it() {
    let due = local_at(23, 17, 1);
    let retry = retry_time("■ You've hit your usage limit. Try again at 5:00 PM.").unwrap();
    let empty = Screen::Quota {
        retry,
        input: Input::Empty,
    };
    let draft = Screen::Quota {
        retry,
        input: Input::Draft,
    };
    let mut timeline = Timeline::new(None);
    assert!(
        timeline
            .see(1, 10, Screen::Clear, due - 2 * MINUTE_MS, true)
            .is_none()
    );
    assert!(timeline.see(1, 11, empty, due - MINUTE_MS, true).is_none());
    // A person types a draft after the notice has appeared.
    assert!(timeline.see(1, 13, draft, due - 1000, true).is_none());
    let gate = timeline
        .see(1, 13, draft, due, true)
        .expect("the draft is due");
    assert_eq!((gate.revision, gate.first_revision), (13, 13));
}

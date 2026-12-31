//! The status line's width rule for the line about a usage limit.
use super::*;
use crate::localization::QuotaResumeTime;
use orchbee_user_settings::local_clock::LocalClock;
use orchbee_workbench_protocol::{
    PresentationBinding, QuotaResumePhase as P, QuotaResumeStop as S, QuotaResumeView, TerminalId,
    TerminalPresentationId, WorkerId,
};

/// At 60 columns, the status line's Compact minimum, every phase and reason says something beside
/// its action in every language, whatever the date and the prompt.
#[test]
fn every_line_has_a_form_beside_its_action_at_60_columns() {
    let row = Rect::new(1, 23, 58, 1);
    let theme = Theme::orchbee_light();
    let time = Some(QuotaResumeTime {
        at: LocalClock {
            year: 2026,
            month: 12,
            day: 28,
            hour: 23,
            minute: 59,
        },
        today: false,
    });
    let id = "1".repeat(32);
    let seen = SeenQuotaNotice {
        presentation: TerminalPresentationId::parse(&id).unwrap(),
        binding: PresentationBinding {
            terminal_id: TerminalId::parse(&id).unwrap(),
            worker_id: WorkerId::parse(&id).unwrap(),
        },
        notice: 1,
    };
    let stops = [
        S::MayBeOld,
        S::NoTime,
        S::TooFar,
        S::ClockChange,
        S::NoTimeZone,
        S::PromptRemoved,
        S::PersonInput,
        S::PersonBusy,
        S::ScrolledAway,
        S::NotSent,
        S::Unconfirmed,
        S::HostTooOld,
        S::NotReady,
        S::Unknown,
    ];
    let phases = [P::Offered, P::Waiting, P::Held, P::CalledOff]
        .map(|phase| (phase, None))
        .into_iter()
        .chain([(P::Offered, Some(S::MayBeOld))])
        .chain(stops.map(|stop| (P::Stopped, Some(stop))));
    for (phase, stop) in phases {
        for (due, draft) in [(false, false), (false, true), (true, false)] {
            for locale in [Locale::EnUs, Locale::ZhCn] {
                let resume = QuotaResumeView {
                    notice: 1,
                    phase,
                    stop,
                    at: Some(1),
                    due,
                    draft,
                    prompt: "继续 and go on ".repeat(16),
                };
                let ask = !matches!(phase, P::Waiting | P::Held);
                let shown = QuotaResumeLine {
                    resume: &resume,
                    time,
                    choice: Some(ask),
                };
                let forms = locale.quota_resume_forms(shown, "…");
                let words: Vec<&str> = forms.iter().map(String::as_str).collect();
                let action = locale.quota_resume_action(shown, ask);
                let line = ClosableLine {
                    words: &words,
                    action: Some((&action, GlobalChromeAction::QuotaResume(seen.clone(), ask))),
                    close: GlobalChromeAction::CloseQuotaResume(seen.clone()),
                };
                assert!(
                    closable_line::fits(Rect::new(0, 0, 60, 24), row, None, &line, &theme),
                    "{phase:?} {stop:?} {locale:?}: {words:?} [{action}]"
                );
            }
        }
    }
}

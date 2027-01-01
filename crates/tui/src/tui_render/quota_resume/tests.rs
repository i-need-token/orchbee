//! What gives way first on a short row.
use super::*;
use crate::usage_page::count::MINUTES_A_DAY;
use orchbee_workbench_protocol::{QuotaResumeState as S, QuotaResumeView};
use ratatui::{Terminal, backend::TestBackend};

const AT: i64 = 20_815 * MINUTES_A_DAY + 23 * 60 + 59;

fn painted(width: u16, locale: Locale, now: i64, state: S, sends: Option<&str>) -> String {
    let resume = QuotaResumeView {
        state,
        resumes_at: 1,
        sends: sends.map(str::to_owned),
    };
    let line = QuotaResumeLine {
        resume: &resume,
        at: AT,
        now,
    };
    let mut terminal = Terminal::new(TestBackend::new(width, 1)).unwrap();
    terminal
        .draw(|frame| {
            let row = frame.area();
            let theme = Theme::orchbee_light();
            let hits = &mut HitMapBuilder::new();
            render(frame, row, None, line, locale, &theme, hits);
        })
        .unwrap();
    let cells = terminal.backend().buffer().content();
    // The second cell of a wide character is blank.
    cells
        .iter()
        .map(|cell| cell.symbol().trim())
        .collect::<String>()
}

/// A person must not be surprised by what is typed for them: on a short row the line gives up its
/// button, which the action menu has too, before it stops saying what will be sent.
#[test]
fn what_will_be_sent_outlasts_the_button() {
    let long = "继续 and go on ".repeat(16);
    for (locale, sends, prompt) in [
        (Locale::EnUs, "sends", "sends:继续and"),
        (Locale::ZhCn, "会发送", "会发送：继续and"),
    ] {
        let button = |state| locale.quota_resume_action(state).replace(' ', "");
        for state in [S::Waiting, S::Held] {
            let wide = painted(100, locale, AT - 1, state, None);
            assert!(wide.contains(&button(state)), "{wide}");
            // The narrowest content beside a docked sidebar, and the longest time.
            for now in [AT - 1, AT - 2 * MINUTES_A_DAY] {
                let line = painted(58, locale, now, state, None);
                assert!(line.contains(sends), "{line}");
                let line = painted(58, locale, now, state, Some(&long));
                assert!(line.contains(prompt), "{line}");
            }
        }
        // The others only ask, so they stand with their button or not at all.
        for state in [S::Offered, S::InUse, S::Failed] {
            let line = painted(58, locale, AT - 2 * MINUTES_A_DAY, state, None);
            assert!(line.contains(&button(state)), "{line}");
            assert_eq!(painted(16, locale, AT - 1, state, None), "");
        }
    }
}

//! How agy says that the next Ctrl+C ends it, put into the recorded screens as agy 1.6.4 draws it: in
//! the place of what its footer says on the left, whatever stands above.
use orchbee_workbench_protocol::{AgentInterface, AgentInterfaceSurface};

use super::super::{ControlC, Exit, Pressed, Recognizers, Step, ended, interface};
use super::screens::MODEL;
use super::status_line::{is_footer, without_footer};
use super::{Capture, EARLIER, RECORDED, capture, recording, screen};
use orchbee_capability_node_protocol::SendRegionKey;

const HINT: &str = "press ctrl+c again to exit";

/// `recorded` once a Ctrl+C went in, with its footer on row `foot`, and whether the footer's right
/// part, the mode and the model, still has room.
pub(super) fn armed(recorded: &Capture, foot: usize) -> (Capture, bool) {
    let mut shown = recorded.clone();
    let row = &mut shown.rows[foot];
    let badge = if row.starts_with("-- ") {
        "-- INSERT -- "
    } else {
        ""
    };
    let left = format!("{badge}{HINT}");
    let setup = (row.rsplit_once("  "))
        .map(|(_, setup)| setup.to_owned())
        .filter(|setup| setup.contains(MODEL));
    let room = usize::from(recorded.columns).saturating_sub(left.len());
    let fits = (setup.as_ref()).is_some_and(|setup| setup.chars().count() + 2 <= room);
    *row = match setup.filter(|_| fits) {
        Some(setup) => format!("{left}{setup:>room$}"),
        None => left,
    };
    (shown, fits)
}

fn arm(given: &mut AgentInterface) {
    match given {
        AgentInterface::Read { exit_armed, .. } | AgentInterface::Unknown { exit_armed, .. } => {
            *exit_armed = true;
        }
        AgentInterface::Pending {} | AgentInterface::Absent { .. } => {}
    }
}

/// Whatever agy shows reads as it did before, with the hint: a person's own status line under it, too.
/// The key that takes the hint back rests on its row alone and is none that the screen names.
#[test]
fn the_hint_changes_nothing_else_a_screen_says() {
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    let mut other = Vec::new();
    let mut read = 0;
    for (name, text) in RECORDED {
        let recorded = capture(text);
        let last = (recorded.rows.iter()).rposition(|row| !row.is_empty());
        let Some(foot) = last.filter(|&foot| is_footer(&recorded.rows[foot])) else {
            continue;
        };
        let before = recognizers.read(&screen(&recorded), None);
        let mut expected = interface(before.as_ref(), &recorded.rows);
        // A turn at work takes the first Ctrl+C itself.
        if let AgentInterface::Read {
            surface: AgentInterfaceSurface::Main { busy: true, .. },
            ..
        } = expected
        {
            continue;
        }
        arm(&mut expected);
        let (shown, whole) = armed(&recorded, foot);
        let mut lined = shown.clone();
        let said = shown.rows[foot].find(HINT).expect("hint") + HINT.len();
        lined.rows[foot].truncate(said);
        (lined.rows).insert(foot + 1, "● READY ╱ main* │ ctx 42.5%".into());
        lined.looks.insert(foot + 1, Vec::new());
        for (shown, whole) in [(shown, whole), (lined, false)] {
            let reading = recognizers.read(&screen(&shown), None);
            let mut found = interface(reading.as_ref(), &shown.rows);
            let mut expected = expected.clone();
            if !whole {
                (found, expected) = (without_footer(found), without_footer(expected));
            }
            // Beside the hint agy may have no room left for what it counts at work.
            if let (
                AgentInterface::Read {
                    surface: AgentInterfaceSurface::Main { at_work: None, .. },
                    ..
                },
                AgentInterface::Read {
                    surface: AgentInterfaceSurface::Main { at_work, .. },
                    ..
                },
            ) = (&found, &mut expected)
            {
                *at_work = None;
            }
            if found != expected {
                other.push((name, shown.rows[foot..].join("\n"), found, expected));
            }
            let Some(reading) = reading else { continue };
            read += 1;
            let mut flow = ControlC::new(Pressed::Other, Exit::Far);
            let Step::Press(key, rows) = flow.next(Some(&reading), &shown.rows) else {
                panic!("{name}: no key takes the hint back");
            };
            assert_eq!(rows, foot..foot + 1, "{name}");
            if key == SendRegionKey::Right {
                let above = &shown.rows[foot.saturating_sub(4)..foot];
                assert!(!above.iter().any(|row| row.contains("→")), "{name}");
            }
            flow.typed(true);
            let next = flow.next(Some(&reading), &shown.rows);
            assert_eq!(next, Step::Wait, "{name}");
            let next = flow.next(before.as_ref(), &recorded.rows);
            assert_eq!(next, Step::Done, "{name}");
        }
    }
    let some: Vec<_> = other.iter().take(6).collect();
    assert!(other.is_empty(), "{} other: {some:#?}", other.len());
    assert!(read > 300, "{read}");
}

/// agy leaves its last screen above what it says as it ends. The same words in an answer end nothing.
#[test]
fn what_agy_leaves_is_its_end() {
    let mut rows = recording("idle-80-full").rows;
    let foot = rows.len() - 1;
    let resume = "Resume with -c (or command below):";
    let opens = format!("agy --conversation={EARLIER}");
    let left = |last: &[&str]| -> Vec<String> {
        let said = [resume].into_iter().chain(last.iter().copied());
        (rows.iter().cloned())
            .chain(said.map(str::to_owned))
            .collect()
    };
    assert!(!ended(&rows));
    assert!(ended(&left(&[&opens, "", ""])));
    assert!(ended(&left(&[&opens[..40], &opens[40..]])));
    assert!(ended(&left(&[&opens, "$ "])));
    rows[foot - 6] = resume.into();
    rows[foot - 5] = opens;
    assert!(!ended(&rows));
}

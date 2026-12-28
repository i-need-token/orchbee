//! What the person's Ctrl+C does to agy 1.6.4 from the conversation view, where what else they do
//! may never reach agy, beside what it does in the terminal, where all of it does.
use std::collections::BTreeMap;

use super::super::{ControlC, Exit, Pressed, Reading, Recognizers, Step, Typed, interface};
use super::exit::armed;
use super::status_line::is_footer;
use super::{Capture, RECORDED, capture, recording};
use orchbee_capability_node_protocol::SendRegionKey;
use orchbee_workbench_protocol::AgentInterface;

/// agy as far as a Ctrl+C goes.
#[derive(Clone, Copy, Debug, Default, Eq, Ord, PartialEq, PartialOrd)]
struct Agy {
    works: bool,
    /// The last turn was interrupted.
    stopped: bool,
    armed: bool,
    ended: bool,
    /// What is open over its main screen, by its recording: a list or a page that does not say that
    /// the next one ends agy.
    open: Option<&'static str>,
    /// The person's status line stands in the footer's place.
    lined: bool,
}

impl Agy {
    fn takes(&mut self, key: SendRegionKey) {
        let armed = self.armed;
        self.armed = false;
        if key != SendRegionKey::ControlC {
        } else if self.works && self.open.is_none() {
            (self.works, self.stopped) = (false, true);
        } else if armed {
            self.ended = true;
        } else {
            self.armed = true;
        }
    }

    fn shows(self) -> Capture {
        if let Some(open) = self.open {
            return recording(open);
        }
        let recorded = recording(match self {
            Self { works: true, .. } => "working-80-full",
            Self { stopped: true, .. } => "interrupted-80-full",
            _ => "idle-80-full",
        });
        let last = (recorded.rows.iter()).rposition(|row| !row.is_empty());
        let foot = last.filter(|&foot| is_footer(&recorded.rows[foot]));
        let foot = foot.expect("a footer");
        if self.lined {
            let mut lined = recorded;
            lined.rows[foot] = "● READY ╱ main* │ ctx 42.5%".into();
            lined
        } else if self.armed {
            armed(&recorded, foot).0
        } else {
            recorded
        }
    }
}

/// The conversation view's way to one agy: what the keys left it at, and whether agy has drawn
/// anything since the last one, which the gate waits for.
struct View<'a> {
    /// Every screen agy may show, and what it reads as.
    screens: &'a BTreeMap<Agy, (Capture, Reading)>,
    agy: Agy,
    exit: Exit,
    drawn: bool,
}

impl View<'_> {
    fn shown(&self) -> &(Capture, Reading) {
        &self.screens[&self.agy]
    }

    fn pressed(&mut self, pressed: Pressed) {
        let mut flow = ControlC::new(pressed, self.exit);
        for _ in 0..4 {
            let (shown, reading) = self.shown().clone();
            let Step::Press(mut key, _) = flow.next(Some(&reading), &shown.rows) else {
                self.exit = flow.exit();
                return;
            };
            if !self.drawn {
                let plain = flow.plain(Some(Typed::Early), false);
                key = plain.unwrap_or_else(|| panic!("{key:?} waits for {:?}", self.agy));
            }
            self.agy.takes(key);
            self.drawn = self.agy.works || self.agy.ended || self.shown().0 != shown;
            if flow.typed(true) {
                self.exit = flow.exit();
                return;
            }
        }
        panic!("{:?} takes no {pressed:?}", self.agy);
    }

    /// Whether the conversation view says that the next Ctrl+C ends agy.
    fn says(&mut self) -> bool {
        let (shown, mut reading) = self.shown().clone();
        self.exit.tell(&mut reading);
        matches!(
            interface(Some(&reading), &shown.rows),
            AgentInterface::Read {
                exit_armed: true,
                ..
            }
        )
    }
}

/// What the person does next in the conversation view.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Does {
    Presses,
    /// Anything else, for which the last Ctrl+C is taken back.
    Else,
    /// Anything else, for which it is not, as where the view lost its connection.
    ElseUnheard,
}

/// The lists and pages of agy's under which its footer does not say it, whatever goes on under them.
const OPEN: [&str; 2] = ["models-80-full", "own-config-120-normal"];

/// Every screen agy may show before it ends, and what it reads as.
fn screens() -> BTreeMap<Agy, (Capture, Reading)> {
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    let open = [None].into_iter().chain(OPEN.map(Some));
    (open.flat_map(|open| (0..16).map(move |states| (open, states))))
        .map(|(open, states)| {
            let agy = Agy {
                works: states & 1 != 0,
                stopped: states & 2 != 0,
                armed: states & 4 != 0,
                ended: false,
                open,
                lined: states & 8 != 0,
            };
            let shown = agy.shows();
            let reading = recognizers.read(&shown.screen(), None);
            (agy, (shown, reading.expect("a reading")))
        })
        .collect()
}

/// Whatever they do and in whatever order, a Ctrl+C ends agy exactly where it would in the terminal:
/// right after another one that stopped nothing. The view says that the next one does while it does,
/// though agy itself may say nothing of it, unless nobody can tell what went in before.
#[test]
fn a_ctrl_c_ends_agy_where_it_does_in_the_terminal() {
    let screens = screens();
    let does = [Does::Presses, Does::Else, Does::ElseUnheard];
    let agys = [false, true].into_iter().flat_map(|lined| {
        let agy = Agy {
            lined,
            ..Agy::default()
        };
        [
            (agy, Exit::Far),
            (Agy { works: true, ..agy }, Exit::Far),
            (Agy { works: true, ..agy }, Exit::Unsure),
            // As a Server finds one that starts anew.
            (Agy { armed: true, ..agy }, Exit::Unsure),
        ]
    });
    let under = OPEN.into_iter().flat_map(|open| {
        [false, true].map(|works| {
            let agy = Agy {
                works,
                open: Some(open),
                ..Agy::default()
            };
            (agy, Exit::Far)
        })
    });
    for (agy, exit) in agys.chain(under) {
        for order in 0..3_usize.pow(5) {
            let mut view = View {
                screens: &screens,
                agy,
                exit,
                drawn: true,
            };
            let mut terminal = Agy {
                armed: false,
                ..agy
            };
            let mut before = None;
            for step in 0..5 {
                let next = does[order / 3_usize.pow(step) % 3];
                match next {
                    Does::Presses if before == Some(Does::Presses) => {
                        view.pressed(Pressed::Again);
                    }
                    Does::Presses => view.pressed(Pressed::First),
                    Does::Else => view.pressed(Pressed::Other),
                    Does::ElseUnheard => {}
                }
                terminal.takes(if next == Does::Presses {
                    SendRegionKey::ControlC
                } else {
                    SendRegionKey::Space
                });
                before = Some(next);
                let case = format!("{agy:?} at {exit:?}, step {step} of {order}");
                assert_eq!(view.agy.ended, terminal.ended, "{case}");
                if terminal.ended {
                    break;
                }
                assert_eq!(view.agy.works, terminal.works, "{case}");
                let says = view.says();
                assert!(!says || view.agy.armed, "{case}");
                if exit == Exit::Far || next == Does::Presses {
                    assert_eq!(says, view.agy.armed, "{case}");
                }
            }
        }
    }
}

/// Past the gate the person's own key goes only where that refuses it or holds it up, and never as a
/// first one that may end agy.
#[test]
fn a_first_ctrl_c_that_may_end_agy_never_passes_the_gate() {
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    let refusals = [
        None,
        Some(Typed::Changed),
        Some(Typed::Early),
        Some(Typed::Person),
        Some(Typed::TooOld),
        Some(Typed::Gone),
        Some(Typed::NotSent),
    ];
    let passes = |pressed: Pressed, exit: Exit, agy: Option<Agy>| -> Vec<bool> {
        let mut flow = ControlC::new(pressed, exit);
        if let Some(agy) = agy {
            let shown = agy.shows();
            let reading = recognizers.read(&shown.screen(), None);
            flow.next(reading.as_ref(), &shown.rows);
        }
        (refusals.iter())
            .map(|refused| flow.plain(*refused, true) == Some(SendRegionKey::ControlC))
            .collect()
    };
    let armed = Agy {
        armed: true,
        ..Agy::default()
    };
    for agy in [
        armed,
        Agy {
            lined: true,
            ..armed
        },
    ] {
        let first = passes(Pressed::First, Exit::Unsure, Some(agy));
        assert_eq!(first, [false; 7], "{agy:?}");
        let again = passes(Pressed::Again, Exit::Unsure, Some(agy));
        assert_eq!(
            again,
            [true, true, true, true, true, false, true],
            "{agy:?}"
        );
    }
    // With no screen to read, the keys before tell.
    assert_eq!(passes(Pressed::First, Exit::Unsure, None), [false; 7]);
    assert_eq!(passes(Pressed::First, Exit::Far, None), [true; 7]);
    assert_eq!(passes(Pressed::Again, Exit::Unsure, None), [true; 7]);
}

/// The key goes in whatever agy shows, on rows of the screen that agy draws.
#[test]
fn a_ctrl_c_goes_in_on_every_screen() {
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    for (name, text) in RECORDED {
        let recorded = capture(text);
        let reading = recognizers.read(&recorded.screen(), None);
        for reading in [reading.as_ref(), None] {
            let step = ControlC::new(Pressed::Again, Exit::Far).next(reading, &recorded.rows);
            let Step::Press(SendRegionKey::ControlC, rows) = step else {
                panic!("{name}: {step:?}");
            };
            let drawn = (recorded.rows[rows].iter()).any(|row| !row.trim().is_empty());
            assert!(drawn, "{name}");
        }
    }
}

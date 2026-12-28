//! The scripts that answer what agy shows, or act in a list it has open, carried out against a
//! simulated agy that moves between the recorded screens, at 48, 80, 120 and 200 columns in both
//! render modes, with a status line that tells the usage under agy's footer and, where recorded,
//! without it. On many seeded runs agy redraws late, its spinners, timers and status line turn, other
//! screens replace the expected one
//! between a read and a key, and a person types; the Host's gate is simulated as it compares rows.
//! No key may reach a screen it was not decided for, so the settling key is typed at most once, and
//! a run left alone ends confirmed with exactly the planned keys. A script may tidy up after its
//! settling key had its effect; whatever stops it there, it is confirmed. `prompt.rs` has the
//! scripts that go through the prompt box.
use std::ops::Range;

use orchbee_capability_node_protocol::SendRegionKey;
use orchbee_workbench_protocol::{AgentInterface, AgentInterfaceMode, AgentInterfaceSurface};

use super::super::{
    Capture, DialogKind, Intent, Main, Mode, Next, Open, Outcome, Reading, Recognizers, Room,
    Script, StepKey, Stop, Surface, Terminal, Typed, drive, interface,
};
use super::agent_view::{Keys, viewed};
use super::screens::MODEL;
use super::{RECORDED, VIEWS, capture, long_answer, recording, screen};

/// A small deterministic generator, so a failing run replays from its seed.
pub(super) struct Rng(u64);

impl Rng {
    pub(super) fn new(seed: u64) -> Self {
        Self(seed.wrapping_mul(0x9E37_79B9_7F4A_7C15) | 1)
    }

    fn next(&mut self) -> u64 {
        self.0 ^= self.0 >> 12;
        self.0 ^= self.0 << 25;
        self.0 ^= self.0 >> 27;
        self.0.wrapping_mul(0x2545_F491_4F6C_DD1D)
    }

    pub(super) fn below(&mut self, bound: u64) -> u64 {
        self.next() % bound
    }

    pub(super) fn chance(&mut self, percent: u64) -> bool {
        self.below(100) < percent
    }
}

/// The arrow keys to a model in agy's list, each with the list it leads to.
type Way = Vec<(SendRegionKey, Capture)>;

/// The screens of one scenario: keys move between them, some screens redraw into the next by
/// themselves, and intruders are screens agy may show instead at any moment, where no key of
/// the script may land.
struct World {
    screens: Vec<(String, Capture)>,
    keys: Vec<(usize, StepKey, usize)>,
    redraws: Vec<(usize, usize)>,
    intruders: Vec<usize>,
}

impl World {
    fn new(start: (String, Capture)) -> Self {
        Self {
            screens: vec![start],
            keys: Vec::new(),
            redraws: Vec::new(),
            intruders: Vec::new(),
        }
    }

    fn screen(&mut self, name: impl Into<String>, capture: Capture) -> usize {
        self.screens.push((name.into(), capture));
        self.screens.len() - 1
    }

    fn key(&mut self, from: usize, key: StepKey, to: usize) {
        self.keys.push((from, key, to));
    }

    fn intruder(&mut self, name: &str, capture: Capture) {
        let at = self.screen(format!("intruder {name}"), capture);
        self.intruders.push(at);
    }
}

const SPINNER: [char; 8] = ['⣾', '⣽', '⣻', '⢿', '⡿', '⣟', '⣯', '⣷'];

/// agy's own animation: the spinner turns with its counter many times a second, and the counters
/// of the status rows below the prompt box and of the status line move once a second.
fn animate(capture: &mut Capture, spin: u32, tick: u32) {
    let turn = |text: &str, by: u32| -> String {
        text.chars()
            .map(|c| match c.to_digit(10) {
                Some(digit) => char::from_digit((digit + by) % 10, 10).unwrap_or(c),
                None => c,
            })
            .collect()
    };
    for row in &mut capture.rows {
        if row.starts_with(SPINNER) {
            let rest: String = row.chars().skip(1).collect();
            *row = format!(
                "{}{}",
                SPINNER[spin as usize % SPINNER.len()],
                turn(&rest, spin)
            );
        } else if row.starts_with("  ● ") || row.starts_with("Ctx: ") {
            *row = turn(row, tick);
        }
    }
}

/// A simulated agy behind a simulated Host gate.
struct Agy<'w> {
    world: &'w World,
    rng: Rng,
    state: usize,
    revision: u64,
    spin: u32,
    tick: u32,
    /// The screen agy is about to show after a key, and how many reads it takes.
    pending: Option<(usize, u64)>,
    /// The revision at which the last key was typed.
    typed_revision: Option<u64>,
    typed: Vec<StepKey>,
    reads: u32,
    /// The read at which a person types into the terminal.
    person_at: Option<u32>,
    person: bool,
    /// The chance in percent that an intruder replaces the screen at a read or before a key.
    intrusion: u64,
    ticks: u32,
}

impl<'w> Agy<'w> {
    fn new(world: &'w World, seed: u64, intrusion: u64, person_at: Option<u32>) -> Self {
        Self {
            world,
            rng: Rng::new(seed),
            state: 0,
            revision: 1,
            spin: 0,
            tick: 0,
            pending: None,
            typed_revision: None,
            typed: Vec::new(),
            reads: 0,
            person_at,
            person: false,
            intrusion,
            ticks: 0,
        }
    }

    /// How many keys went in for the intent itself, besides those that leave agy's Agent View.
    fn counted(&self) -> usize {
        let own = |typed: &&StepKey| **typed != key(SendRegionKey::AltRightBracket);
        self.typed.iter().filter(own).count()
    }

    fn shown(&self) -> Capture {
        let mut capture = self.world.screens[self.state].1.clone();
        animate(&mut capture, self.spin, self.tick);
        capture.revision = self.revision;
        capture
    }

    fn intrude(&mut self) {
        let intruders = &self.world.intruders;
        if self.pending.is_none()
            && !intruders.is_empty()
            && !intruders.contains(&self.state)
            && self.rng.chance(self.intrusion)
        {
            let pick = usize::try_from(self.rng.below(intruders.len() as u64)).unwrap_or(0);
            self.state = intruders[pick];
            self.revision += 1;
        }
    }

    /// agy redraws its spinner within `spin` percent of the moments the simulation looks, and its
    /// timers within `tick` percent.
    fn animate(&mut self, spin: u64, tick: u64) {
        if self.rng.chance(spin) {
            self.spin += 1;
            self.revision += 1;
        }
        if self.rng.chance(tick) {
            self.tick += 1;
            self.revision += 1;
        }
    }
}

impl Terminal for Agy<'_> {
    fn read(&mut self) -> Result<Option<Capture>, Stop> {
        self.reads += 1;
        if self.person_at == Some(self.reads) {
            self.person = true;
        }
        if let Some((to, left)) = self.pending {
            self.pending = (left > 0).then(|| (to, left - 1));
            if left == 0 {
                self.state = to;
                self.revision += 1;
            }
        } else if let Some(&(_, to)) = self
            .world
            .redraws
            .iter()
            .find(|(from, _)| *from == self.state)
        {
            self.state = to;
            self.revision += 1;
        }
        self.animate(40, 10);
        self.intrude();
        Ok(Some(self.shown()))
    }

    fn press(&mut self, key: &StepKey, capture: &Capture, rows: Range<usize>) -> Typed {
        // Between the read and the Host's check agy may redraw, or show something else.
        self.animate(30, 5);
        self.intrude();
        if self.person {
            return Typed::Person;
        }
        let now = self.shown();
        if now.columns != capture.columns
            || capture.revision > now.revision
            || now.rows.get(rows.clone()) != capture.rows.get(rows.clone())
            || self
                .typed_revision
                .is_some_and(|typed| typed >= capture.revision)
        {
            return Typed::Changed;
        }
        let Some(&(_, _, to)) = self
            .world
            .keys
            .iter()
            .find(|(from, expected, _)| *from == self.state && expected == key)
        else {
            panic!(
                "mis-press: {key:?} reached {} at rows {rows:?}",
                self.world.screens[self.state].0
            );
        };
        self.typed.push(key.clone());
        self.typed_revision = Some(self.revision);
        self.pending = Some((to, self.rng.below(4)));
        self.ticks = 0;
        Typed::Written
    }

    fn inputs(&self) -> usize {
        usize::from(self.person)
    }

    fn quiet(&mut self) -> bool {
        false
    }

    fn open(&mut self, _wanted: Option<&str>) -> Open {
        Open::Untold
    }

    fn pause(&mut self) -> bool {
        self.ticks += 1;
        self.ticks < 30
    }
}

/// The prompt box's row: a row starting with `>` between two rules as wide as the screen.
fn composer_row(capture: &Capture) -> usize {
    let rule = |row: &String| {
        row.chars().count() == usize::from(capture.columns) && row.chars().all(|c| c == '─')
    };
    (1..capture.rows.len() - 1)
        .rev()
        .find(|&at| {
            capture.rows[at].starts_with('>')
                && rule(&capture.rows[at - 1])
                && rule(&capture.rows[at + 1])
        })
        .expect("prompt row")
}

/// `capture` with `text` in its prompt box, as agy draws a short draft.
fn with_draft(capture: &Capture, text: &str) -> Capture {
    let mut capture = capture.clone();
    let at = composer_row(&capture);
    capture.rows[at] = format!("> {text}");
    let column = u16::try_from(text.chars().count() + 2).expect("width");
    capture.cursor = Some((column, u16::try_from(at).expect("row")));
    capture
}

/// A question form's answer field holding `text`.
fn with_answer(capture: &Capture, text: &str) -> Capture {
    let mut capture = capture.clone();
    let at = capture
        .rows
        .iter()
        .position(|row| row == "  Your answer:")
        .expect("answer field")
        + 1;
    capture.rows[at] = format!("  {text}");
    capture
}

const USAGE: &str = "Ctx: 3.25% │ Gemini 5h: - Wk: - │ 3P 5h: - Wk: -";

/// `capture` with a status line that tells the usage under its footer; on a full screen every row above
/// moves up one, which a sub-agent's page takes from its blank rows.
fn with_usage(capture: &Capture) -> Capture {
    let mut capture = capture.clone();
    let last = capture
        .rows
        .iter()
        .rposition(|row| !row.trim_end().is_empty())
        .expect("footer");
    if last + 1 < capture.rows.len() {
        capture.rows[last + 1] = USAGE.into();
        return capture;
    }
    let page = capture.rows[0].starts_with("  main › ");
    let spare = capture
        .rows
        .iter()
        .rposition(String::is_empty)
        .filter(|_| page);
    capture.rows.remove(spare.unwrap_or_default());
    capture.rows.push(USAGE.into());
    if let Some((column, row)) = capture.cursor {
        capture.cursor = Some((column, row.saturating_sub(1)));
    }
    capture
}

/// `capture` with a short side question framed above its prompt box and any message waiting, as
/// agy draws one it still answers or one it answered; every row above moves up.
fn with_side(capture: &Capture, question: &str, answered: bool) -> Capture {
    let top = composer_row(capture) - 1;
    let at = (0..top)
        .rev()
        .take_while(|at| capture.rows[*at].starts_with("▸ "))
        .last()
        .unwrap_or(top);
    side_above(capture, at, question, answered)
}

/// `capture` with a short side question agy answered framed right on its question.
fn with_side_on_question(capture: &Capture, question: &str) -> Capture {
    let at = (capture.rows.iter())
        .rposition(|row| row == "Question")
        .expect("question");
    side_above(capture, at, question, true)
}

/// `capture` with a short side question framed right above its row `at`, with the blank row agy
/// keeps above it; every row above moves up.
fn side_above(capture: &Capture, at: usize, question: &str, answered: bool) -> Capture {
    let mut capture = capture.clone();
    let mut side = vec![
        String::new(),
        format!(" ┃ /btw {question}"),
        " ┃".to_owned(),
    ];
    if answered {
        side.push(" ┃   Banana".to_owned());
        side.push(" ┃ Tab to expand · Enter/Esc to dismiss".to_owned());
    } else {
        side.push(" ┃ ⣯  Working... (Enter/Esc to cancel)".to_owned());
    }
    let mut rows = capture.rows[side.len()..at].to_vec();
    rows.extend(side);
    rows.extend_from_slice(&capture.rows[at..]);
    capture.rows = rows;
    capture
}

/// agy's main screen as `capture` shows it.
fn main_screen(recognizers: &Recognizers, capture: &Capture) -> Main {
    match recognizers
        .read(&screen(capture), None)
        .map(|reading| reading.surface)
    {
        Some(Surface::Main(main)) => main,
        other => panic!("reads {other:?}"),
    }
}

/// What the dialog of `capture` is, with its title and what it is about.
fn dialog(capture: &Capture) -> (DialogKind, String, Vec<String>) {
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    match recognizers
        .read(&screen(capture), None)
        .map(|reading| reading.surface)
    {
        Some(Surface::Dialog(dialog)) => (dialog.kind, dialog.title, dialog.subject),
        other => panic!("reads {other:?}"),
    }
}

/// The call a sub-agent asks to make, as a conversation view is given it.
fn requested(capture: &Capture) -> String {
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    let request = match interface(
        recognizers.read(&screen(capture), None).as_ref(),
        &capture.rows,
    ) {
        AgentInterface::Read {
            surface: AgentInterfaceSurface::Main { subagent, .. },
            ..
        } => subagent.map(|request| *request),
        AgentInterface::Read {
            surface: AgentInterfaceSurface::Subagent { request, .. },
            ..
        } => request,
        _ => None,
    };
    request.expect("a sub-agent's request").call
}

/// A sub-agent's page whose request is to run `command`.
fn asking(capture: &Capture, command: &str) -> Capture {
    let mut capture = capture.clone();
    let at = capture
        .rows
        .iter()
        .position(|row| row == "    > Bash")
        .expect("request")
        + 1;
    capture.rows[at] = format!("      {command}");
    capture
}

/// A sub-agent's page as `capture` shows it, with the options of its request put away.
fn put_away(capture: &Capture) -> Capture {
    let mut capture = capture.clone();
    let rows = &mut capture.rows;
    let at = rows.iter().position(|row| row == "    > Bash");
    rows[at.expect("request")] = "    Bash".into();
    rows.retain(|row| !row.ends_with("1. Yes, approve") && !row.ends_with("2. No, deny"));
    let hint = (rows.iter()).rposition(|row| row.starts_with("  ↑/↓ navigate"));
    let hint = hint.expect("key hints");
    // A narrow page breaks its hints.
    if rows[hint + 1].ends_with(" cancel") {
        rows.remove(hint + 1);
    }
    rows[hint] = "  ↑/↓ scroll · a respond · esc back".into();
    let gone = capture.looks.len() - rows.len();
    rows.splice(hint..hint, vec![String::new(); gone]);
    capture
}

/// The row of agy's open list that shows the model `label`.
fn model_row(list: &Capture, label: &str) -> usize {
    (list.rows.iter())
        .rposition(|row| row.get(2..).is_some_and(|row| row.starts_with(label)))
        .unwrap_or_else(|| panic!("no model {label}"))
}

/// agy's open list with the model `label` marked and the effort at `level`, counted from the
/// least, where the list draws efforts.
fn marking(list: &Capture, label: &str, level: usize) -> Capture {
    let mut list = list.clone();
    let to = model_row(&list, label);
    let from = (list.rows.iter())
        .rposition(|row| row.starts_with("> "))
        .expect("marked model");
    for (at, mark) in [(from, "  "), (to, "> ")] {
        list.rows[at].replace_range(..2, mark);
    }
    if let Some(gauge) = (list.rows.iter_mut()).find(|row| row.starts_with("  Effort")) {
        let mut place = 0;
        *gauge = (gauge.chars())
            .map(|c| match c {
                '●' | '◉' | '○' => {
                    place += 1;
                    match (place - 1).cmp(&level) {
                        std::cmp::Ordering::Less => '●',
                        std::cmp::Ordering::Equal => '◉',
                        std::cmp::Ordering::Greater => '○',
                    }
                }
                '━' | '─' if place > level => '─',
                '━' | '─' => '━',
                other => other,
            })
            .collect();
    }
    list
}

/// `capture` with the footer naming `model` at its right edge.
fn with_model(capture: &Capture, model: &str) -> Capture {
    let mut capture = capture.clone();
    let footer = (capture.rows.iter_mut())
        .rfind(|row| row.ends_with(MODEL))
        .expect("footer");
    let left = footer.trim_end_matches(MODEL).trim_end().to_owned();
    let room = footer.chars().count() - left.chars().count();
    *footer = format!("{left}{model:>room$}");
    capture
}

/// A picker no recognizer knows, drawn where the prompt box was.
fn picker(capture: &Capture) -> Capture {
    let mut capture = capture.clone();
    let footer = capture.rows.len() - 1;
    let last = capture
        .rows
        .iter()
        .rposition(|row| !row.trim_end().is_empty())
        .unwrap_or(footer);
    capture.rows[last - 3] = "Select model".into();
    capture.rows[last - 2] = "> example/model-flash-01".into();
    capture.rows[last - 1] = "  example/model-pro-02".into();
    capture
}

const DRAFT: &str = "a short draft about the harbor";
const ANSWER: &str = "green tea please";

fn key(key: SendRegionKey) -> StepKey {
    StepKey::Key(key)
}

fn digit(number: u8) -> SendRegionKey {
    SendRegionKey::digit(number).expect("digit")
}

fn paste(text: &str) -> StepKey {
    StepKey::Paste(text.to_owned())
}

fn recorded(name: &str) -> bool {
    RECORDED.iter().any(|(found, _)| *found == name)
}

/// Whether `named` finds a recording of `surface` at this width and mode.
fn has(surface: &str, columns: u16, mode: &str, usage: bool) -> bool {
    let plain = format!("{surface}-{columns}-{mode}");
    recorded(&plain) || (usage && recorded(&format!("usage-{plain}")))
}

/// The recording of `surface` at this width and mode. With `usage`, the one recorded with a status
/// line that tells it, else the plain one with that line drawn under its footer.
fn named(surface: &str, columns: u16, mode: &str, usage: bool) -> (String, Capture) {
    let plain = format!("{surface}-{columns}-{mode}");
    if !usage {
        return (plain.clone(), recording(&plain));
    }
    let usage_name = format!("usage-{plain}");
    if recorded(&usage_name) {
        return (usage_name.clone(), recording(&usage_name));
    }
    (
        format!("{plain} with usage"),
        with_usage(&recording(&plain)),
    )
}

/// agy's modes as Shift+Tab goes round them, from the recording `modes` starts with.
fn ring(modes: [&str; 3], columns: u16, mode: &str, usage: bool) -> World {
    let [first, second, third] = modes.map(|shown| named(shown, columns, mode, usage));
    let mut world = World::new(first);
    let second = world.screen(second.0, second.1);
    let third = world.screen(third.0, third.1);
    for (from, to) in [(0, second), (second, third), (third, 0)] {
        world.key(from, key(SendRegionKey::ShiftTab), to);
    }
    world.intruder("question", named("question", columns, mode, usage).1);
    world.intruder("command", named("command", columns, mode, usage).1);
    world.intruder("picker", picker(&named("idle", columns, mode, usage).1));
    world
}

/// One scenario at one width and mode: its world, the intent and the keys it must type, of which
/// the key `settles`, counted from one, settles the intent.
struct Case {
    name: String,
    world: World,
    intent: Intent,
    keys: Vec<StepKey>,
    settles: usize,
}

/// `case` in agy's Agent View, with its keys going to the list of the person's conversations.
fn in_view(case: Case) -> Case {
    let on = key(SendRegionKey::AltRightBracket);
    let start = &case.world.screens[0].1;
    let mut world = World::new(("the list".into(), viewed(start, Keys::List, true)));
    let open = world.screen("the view", viewed(start, Keys::Open, true));
    let first = world.screens.len();
    world.key(0, on.clone(), open);
    world.key(open, on.clone(), first);
    world.screens.extend(case.world.screens);
    let moved = |(from, key, to)| (from + first, key, to + first);
    world.keys.extend(case.world.keys.into_iter().map(moved));
    let moved = |(from, to)| (from + first, to + first);
    world.redraws = case.world.redraws.into_iter().map(moved).collect();
    let intruders = case.world.intruders.into_iter();
    world.intruders = intruders.map(|at| at + first).collect();
    Case {
        name: format!("{}, in the view", case.name),
        world,
        keys: [on.clone(), on].into_iter().chain(case.keys).collect(),
        ..case
    }
}

/// The world that leads to `after`, with the key each screen on the way takes.
fn along(steps: Vec<(Capture, StepKey)>, after: Capture) -> (World, Vec<StepKey>) {
    let mut keys = Vec::new();
    let mut screens = Vec::new();
    for (at, (shown, typed)) in steps.into_iter().enumerate() {
        screens.push((format!("step {at}"), shown));
        keys.push(typed);
    }
    screens.push(("after".to_owned(), after));
    let world = World {
        screens,
        keys: (keys.iter().enumerate())
            .map(|(at, typed)| (at, typed.clone(), at + 1))
            .collect(),
        redraws: Vec::new(),
        intruders: Vec::new(),
    };
    (world, keys)
}

/// The recording `name` of a question with several choices, with the options at `on` checked and
/// the one at `mark` marked.
fn boxes(name: &str, on: &[usize], mark: usize) -> Capture {
    let mut capture = recording(name);
    let first = (capture.rows.iter())
        .rposition(|row| row.get(2..).is_some_and(|row| row.starts_with("1. [")))
        .expect("options");
    for (at, label) in ["Apple", "Pear", "Plum"].into_iter().enumerate() {
        let mark = if at == mark { '>' } else { ' ' };
        let check = if on.contains(&at) { 'x' } else { ' ' };
        capture.rows[first + at] = format!("{mark} {}. [{check}] {label}", at + 1);
    }
    capture
}

/// Answers to a question with several choices: agy sends what is checked along with a person's own
/// words, and the open field for those takes every key.
fn several() -> Vec<Case> {
    const FRUITS: &str = "Which fruits do you like?";
    // agy's hints say what Enter does on the marked option.
    let shown = |on: &[usize], mark: usize| {
        let marked = if mark == 3 { "-marked" } else { "" };
        boxes(&format!("several{marked}-110-full"), on, mark)
    };
    let field =
        |on: &[usize], text: &str| with_answer(&boxes("several-write-in-110-full", on, 3), text);
    let escape = || key(SendRegionKey::Escape);
    let enter = || key(SendRegionKey::Enter);
    let choose = |chosen: &[(u8, &str)]| Intent::AnswerMany {
        question: FRUITS.into(),
        chosen: (chosen.iter())
            .map(|(number, label)| (*number, (*label).to_owned()))
            .collect(),
    };
    let own = || Intent::WriteIn {
        question: FRUITS.into(),
        text: ANSWER.into(),
    };
    let skip = Intent::Skip {
        question: FRUITS.into(),
    };
    let ways = [
        (
            "choose several",
            choose(&[(2, "Pear"), (3, "Plum")]),
            vec![
                (shown(&[], 0), key(digit(2))),
                (shown(&[1], 1), key(digit(3))),
                (shown(&[1, 2], 2), enter()),
            ],
        ),
        (
            "choose another with the field open",
            choose(&[(2, "Pear")]),
            vec![
                (field(&[0], "mango"), escape()),
                (shown(&[0], 3), key(digit(1))),
                (shown(&[], 0), key(digit(2))),
                (shown(&[1], 1), enter()),
            ],
        ),
        (
            "choose what is checked with the field open",
            choose(&[(1, "Apple")]),
            vec![
                (field(&[0], ""), escape()),
                (shown(&[0], 3), key(SendRegionKey::Up)),
                (shown(&[0], 2), enter()),
            ],
        ),
        (
            "write in where options are checked",
            own(),
            vec![
                (shown(&[0, 2], 2), key(digit(1))),
                (shown(&[2], 0), key(digit(3))),
                (shown(&[], 2), key(digit(4))),
                (field(&[], ""), paste(ANSWER)),
                (field(&[], ANSWER), enter()),
            ],
        ),
        (
            "write in over other words beside a check",
            own(),
            vec![
                (field(&[0], "mango"), escape()),
                (shown(&[0], 3), key(digit(1))),
                (shown(&[], 0), key(digit(4))),
                (field(&[], ""), paste(ANSWER)),
                (field(&[], ANSWER), enter()),
            ],
        ),
        (
            "skip with the field open",
            skip,
            vec![(field(&[0], "mango"), escape()), (shown(&[0], 3), escape())],
        ),
    ];
    let mut next = shown(&[], 0);
    let asked = (next.rows.iter())
        .rposition(|row| row.ends_with(FRUITS))
        .expect("question");
    next.rows[asked] = "Question 3/3: Which vegetables do you like?".into();
    (ways.into_iter())
        .map(|(name, intent, steps)| {
            let (mut world, keys) = along(steps, next.clone());
            world.intruder("answered elsewhere", next.clone());
            world.intruder("a page", recording("page-request-left-110-full"));
            Case {
                name: name.to_owned(),
                world,
                intent,
                settles: keys.len(),
                keys,
            }
        })
        .collect()
}

/// Answers to what a page asks about one of its choices, as whether to delete a conversation: they
/// are about the choice the person saw it ask about and about no other.
fn asked() -> Vec<Case> {
    const NAME: &str = "Reply with the one word ok.";
    const ASK: &str = " [Delete? (y/n)]";
    let asks = recording("conversations-delete-110-full");
    let listed = (asks.rows.iter())
        .position(|row| row.contains(ASK))
        .expect("question");
    let mut rests = asks.clone();
    rests.rows[listed] = rests.rows[listed].replace(ASK, &" ".repeat(ASK.len()));
    let mut deleted = rests.clone();
    deleted.rows.remove(listed);
    deleted.rows[listed].replace_range(..1, ">");
    deleted.rows.push(String::new());
    let mut other = rests.clone();
    other.rows[listed].replace_range(..1, " ");
    other.rows[listed + 1] = format!("> Another conversation{ASK}");
    let answer = |answer: &str| Intent::PressKey {
        page: "Conversations".into(),
        key: answer.into(),
        row: Some((NAME.into(), 0)),
    };
    let letter = |letter: char| key(SendRegionKey::character(letter).expect("letter"));
    [
        ("delete a conversation", 'y', &deleted),
        ("keep a conversation", 'n', &rests),
    ]
    .into_iter()
    .map(|(name, typed, after)| {
        let (mut world, keys) = along(vec![(asks.clone(), letter(typed))], after.clone());
        world.intruder("the question taken back", rests.clone());
        world.intruder("the question about another", other.clone());
        Case {
            name: name.to_owned(),
            world,
            intent: answer(&typed.to_string()),
            settles: keys.len(),
            keys,
        }
    })
    .collect()
}

/// What a person does in a window too low for a question, where it reads as a page, and with a file
/// on agy's list of those to review, whose row agy draws with more on it once the mark is there.
fn crowded() -> Vec<Case> {
    const LIST: &str = "Action required (2 left)";
    let files = |marked: usize| {
        let mut capture = recording("own-reviews-160-full");
        let title = (capture.rows.iter())
            .position(|row| row.starts_with("Action required"))
            .expect("title");
        LIST.clone_into(&mut capture.rows[title]);
        for (at, name) in ["alpha_plan.md", "beta_plan.md"].into_iter().enumerate() {
            capture.rows[title + 1 + at] = if at == marked {
                format!("› □ new {name}   open  approve reject")
            } else {
                format!("  □ new {name}")
            };
        }
        // Nothing is decided yet.
        capture.rows[title + 4].clear();
        capture
    };
    let approve = SendRegionKey::character('y').expect("letter");
    let escape = || key(SendRegionKey::Escape);
    [
        (
            "stop at a question with more options",
            Intent::Stop,
            vec![
                (recording("question-more-100-full"), escape()),
                (recording("working-120-full"), escape()),
            ],
            recording("interrupted-120-normal"),
        ),
        (
            "approve a file the mark is not on",
            Intent::PressKey {
                page: LIST.into(),
                key: "y".into(),
                row: Some(("□ new beta_plan.md".into(), 0)),
            },
            vec![
                (files(0), key(SendRegionKey::Down)),
                (files(1), key(approve)),
            ],
            recording("own-reviews-160-full"),
        ),
    ]
    .into_iter()
    .map(|(name, intent, steps, after)| {
        let (world, keys) = along(steps, after);
        Case {
            name: name.to_owned(),
            world,
            intent,
            settles: keys.len(),
            keys,
        }
    })
    .collect()
}

/// A name for a field that shows an example nothing tells from a text, and that no key takes away.
fn filled() -> Vec<Case> {
    const NAME: &str = "weekend errands";
    let mut empty = recording("own-project-name-80-full");
    empty.looks.iter_mut().for_each(Vec::clear);
    let mut after = empty.clone();
    let field = (after.rows.iter_mut())
        .find(|row| row.contains("└─"))
        .expect("field");
    *field = format!("    └─ {NAME}");
    let clear = || key(SendRegionKey::ControlU);
    let (world, keys) = along(
        vec![
            (empty.clone(), clear()),
            (empty.clone(), clear()),
            (empty, StepKey::Paste(NAME.into())),
        ],
        after,
    );
    vec![Case {
        name: "fill a field that shows an example".to_owned(),
        world,
        intent: Intent::FillField {
            field: None,
            page: "Projects › errands".into(),
            text: NAME.into(),
        },
        settles: keys.len(),
        keys,
    }]
}

/// The pages of agy's plugins: a value for a field of the form that the mark is not on, over the one
/// it holds, where the marked field shows the last row of a long one; and a key on another plugin
/// while the mark stands on what the open one offers, which lets it go on by itself.
fn plugins() -> Vec<Case> {
    const ADDRESS: &str = "https://notes.example.com/of/another/person";
    let first = recording("own-plugin-form-160-full");
    let row = |capture: &Capture, words: &str| -> usize {
        (capture.rows.iter().position(|row| row.contains(words))).expect("row")
    };
    let (address, token) = (
        row(&first, "  Notes address *"),
        row(&first, "> Notes API token *"),
    );
    let held = row(&first, "└─ https://");
    let mut there = first.clone();
    there.rows[address] = "> Notes address *".into();
    there.rows[token] = "  Notes API token * required".into();
    let holding = |text: &str| {
        let mut capture = there.clone();
        capture.rows[held] = format!("    └─ {text}");
        capture
    };
    let offered = recording("own-plugin-offer-80-full");
    let (offer, other) = (
        row(&offered, "> Configure MCP servers..."),
        row(&offered, "swarm (built-in)"),
    );
    let mut passed = offered.clone();
    passed.rows[offer] = "      Configure MCP servers...".into();
    passed.rows[other] = passed.rows[other].replacen("  [", "> [", 1);
    let mut off = passed.clone();
    off.rows[other] = off.rows[other].replace("[enabled] ", "[disabled]");
    [
        (
            "fill a field of a form the mark is not on",
            Intent::FillField {
                page: "Configure sample-kit".into(),
                field: Some(("Notes address".into(), 0)),
                text: ADDRESS.into(),
            },
            vec![
                (first, key(SendRegionKey::Up)),
                (holding("until=the-end"), key(SendRegionKey::ControlU)),
                (
                    holding(" Enter Notes address"),
                    StepKey::Paste(ADDRESS.into()),
                ),
            ],
            holding("another/person"),
        ),
        (
            "turn off a plugin below an open one",
            Intent::PressKey {
                page: "Plugins".into(),
                key: "space".into(),
                row: Some(("swarm".into(), 0)),
            },
            vec![
                (offered, key(SendRegionKey::Down)),
                (passed, key(SendRegionKey::Space)),
            ],
            off,
        ),
    ]
    .into_iter()
    .map(|(name, intent, steps, after)| {
        let (world, keys) = along(steps, after);
        Case {
            name: name.to_owned(),
            world,
            intent,
            settles: keys.len(),
            keys,
        }
    })
    .collect()
}

/// agy's page of agents with 70 messages between the sub-agents at work and the Agents to choose, and
/// its mark on the row with `marked`.
fn many_agents(marked: &str) -> Capture {
    let mut capture = recording("own-agents-busy-110-full");
    let row = |capture: &Capture, text: &str| {
        (capture.rows.iter())
            .position(|row| row.contains(text))
            .expect("row")
    };
    let between = row(&capture, "Find out which shops")..row(&capture, "Available Agents");
    let messages: Vec<String> = (0..70)
        .flat_map(|at| [format!("  ▸ Write note {at}.  (1 done)"), String::new()])
        .collect();
    let plain = vec![Vec::new(); messages.len()];
    capture.rows.splice(between.clone(), messages);
    capture.looks.splice(between, plain);
    let at = row(&capture, marked);
    capture.rows[at].replace_range(..1, ">");
    capture
}

/// Several arrow keys at once, whose steps agy draws one after another: the next key waits until the
/// mark is where they take it, also where that is halfway to a far row, and a list is turned only
/// once all of them are drawn.
fn stepped() -> Vec<Case> {
    const LISTED: &str = "Say the word harbor.";
    let listed = |marked: usize| {
        let mut capture = recording("conversations-80-normal");
        let first = (capture.rows.iter())
            .position(|row| row.starts_with("> Write the numbers"))
            .expect("list");
        capture.rows[first].replace_range(..1, " ");
        capture.rows[first + marked].replace_range(..1, ">");
        capture
    };
    // The window has room for three of the six options.
    let asked = |first: usize, marked: usize| {
        let mut capture = recording("question-more-100-full");
        let height = capture.rows.len();
        let options = (capture.rows.iter())
            .position(|row| row.starts_with("> 1. "))
            .expect("options");
        let hints = (capture.rows.iter())
            .position(|row| row.starts_with("  ↑/↓ Navigate"))
            .expect("hints");
        let mut rows = Vec::new();
        rows.extend((first > 1).then(|| format!("  ↑ {} more", first - 1)));
        rows.extend((first..first + 3).map(|option| {
            let mark = if option == marked { '>' } else { ' ' };
            format!("{mark} {option}. Rebuild it in {option} steps")
        }));
        rows.extend((first < 4).then(|| format!("  ↓ {} more", 4 - first)));
        rows.push(String::new());
        capture.rows.splice(options..hints, rows);
        let missing = height - capture.rows.len();
        (capture.rows).splice(0..0, std::iter::repeat_n(String::new(), missing));
        capture
    };
    let times = |key, times: u8| StepKey::Times(key, times.try_into().expect("times"));
    let down = |steps| times(SendRegionKey::Down, steps);
    let up = |steps| times(SendRegionKey::Up, steps);
    let press = |page: &str, key: &str, row: Option<(String, usize)>| Intent::PressKey {
        page: page.into(),
        key: key.into(),
        row,
    };
    let answered = recording("idle-80-normal");
    let mut stopped = many_agents("Work note");
    for row in &mut stopped.rows {
        if row.contains("Work note") {
            *row = row.replace("Working · 12s", "Killed");
        }
    }
    let kill = SendRegionKey::character('k').expect("key");
    [
        (
            "open the third of three alike below the mark",
            press("Conversations", "enter", Some((LISTED.into(), 2))),
            vec![(listed(0), down(3)), (listed(3), key(SendRegionKey::Enter))],
            answered,
            // agy may stand still for a moment on the way.
            [vec![listed(1); 6], vec![listed(2)]].concat(),
        ),
        (
            "show the options below",
            press("Question", "pgdown", None),
            vec![(asked(1, 1), down(5))],
            asked(4, 6),
            vec![asked(1, 2), asked(1, 3), asked(2, 4), asked(3, 5)],
        ),
        (
            "stop a sub-agent farther up than the mark goes at once",
            press(
                "Create New Agents",
                "k",
                Some(("self: Work note".into(), 0)),
            ),
            vec![
                (many_agents("default  Default agent"), up(64)),
                (many_agents("Write note 6."), up(7)),
                (many_agents("Work note"), key(kill)),
            ],
            stopped,
            (1..7)
                .rev()
                .map(|tens| many_agents(&format!("Write note {tens}0.")))
                .collect(),
        ),
    ]
    .into_iter()
    .map(|(name, intent, steps, after, passed)| {
        let (mut world, keys) = along(steps, after);
        let on = world.keys[0].2;
        // The first key leads to the first of the screens on the way, and each to the next.
        let between: Vec<usize> = (passed.into_iter().enumerate())
            .map(|(at, capture)| world.screen(format!("passing {at}"), capture))
            .collect();
        world.keys[0].2 = between[0];
        for (at, &from) in between.iter().enumerate() {
            let to = between.get(at + 1).copied().unwrap_or(on);
            world.redraws.push((from, to));
        }
        Case {
            name: name.to_owned(),
            world,
            intent,
            settles: keys.len(),
            keys,
        }
    })
    .collect()
}

/// The buttons under agy's first pages, which Enter presses whatever the hints say of the row the
/// focus stands on.
fn buttons() -> Vec<Case> {
    const FIRST: &str = "own-setup-colors-160-full";
    const BOX: &str = "[ ] Import extensions from Gemini CLI (1 found: notes)";
    let drawn = |name: &str, rows: &[(&str, &str)]| {
        let mut capture = recording(name);
        for (from, to) in rows {
            let at = (capture.rows.iter())
                .position(|row| row.contains(from))
                .expect("row");
            capture.rows[at] = capture.rows[at].replace(from, to);
        }
        capture
    };
    let confirm = ("enter Toggle", "enter Confirm");
    let toggle = ("enter Confirm", "enter Toggle");
    let left = format!("  > {BOX}");
    let away = format!("    {BOX}");
    let color = drawn(
        FIRST,
        &[("  * terminal", "  > terminal"), (&left, &away), confirm],
    );
    let import = recording(FIRST);
    let next = drawn(
        FIRST,
        &[(&left, &away), ("    [Next]", "  >  Next "), confirm],
    );
    let previous = recording("own-setup-terms-80-full");
    let terms = drawn(
        "own-setup-terms-80-full",
        &[
            ("    [ ] Yes", "  > [ ] Yes"),
            ("  >  Previous ", "    [Previous]"),
            toggle,
        ],
    );
    let done = drawn(
        "own-setup-terms-80-full",
        &[("  >  Previous       [Done]", "    [Previous]    >  Done ")],
    );
    let press = |page: &str, button: &str| Intent::PressKey {
        page: page.into(),
        key: "enter".into(),
        row: Some((button.into(), 0)),
    };
    // The arrow keys would leave the last color chosen on their way to the button.
    let on = vec![
        (color.clone(), key(SendRegionKey::Tab)),
        (import, key(SendRegionKey::Down)),
        (next, key(SendRegionKey::Enter)),
    ];
    let through = vec![
        (terms.clone(), key(SendRegionKey::Down)),
        (previous, key(SendRegionKey::Right)),
        (done, key(SendRegionKey::Enter)),
    ];
    [
        (
            "go on from a color",
            press("Welcome to Antigravity CLI!", "Next"),
            on,
            terms,
        ),
        (
            "accept the terms",
            press("Terms of Service & Data Use", "Done"),
            through,
            recording("trust-80-full"),
        ),
    ]
    .into_iter()
    .map(|(name, intent, steps, after)| {
        let (mut world, keys) = along(steps, after);
        world.intruder("a list", recording("conversations-80-normal"));
        Case {
            name: name.to_owned(),
            world,
            intent,
            settles: keys.len(),
            keys,
        }
    })
    .collect()
}

#[allow(clippy::too_many_lines)]
fn cases(columns: u16, mode: &str, usage: bool) -> Vec<Case> {
    let full = mode == "full";
    let at = |surface: &str| named(surface, columns, mode, usage);
    let usage_name = if usage { " with usage" } else { "" };
    let (question, label) = if full {
        ("Which color do you prefer?", "Red")
    } else {
        ("Which drink do you prefer?", "Tea")
    };
    let mut cases = Vec::new();
    let mut add = |name: &str, world: World, intent: Intent, keys: Vec<StepKey>| {
        cases.push(Case {
            name: format!("{name} at {columns} {mode}{usage_name}"),
            world,
            // What follows an answer on a sub-agent's page only leaves it.
            settles: match intent {
                Intent::Deny { .. } => keys.len() - 1,
                Intent::Approve { .. } => 1,
                _ => keys.len(),
            },
            intent,
            keys,
        });
    };

    // Close a side question, one agy answered or one it still answers, beside a draft and beside a
    // turn at work, which goes on. Once it is gone, the Esc that would stop the turn or start a
    // rewind never goes in.
    const ASKED: &str = "Name a fruit that is yellow.";
    let mut sides = vec![
        ("an answered side question", at("idle").1, true),
        ("a side question agy answers", at("idle").1, false),
        (
            "a side question beside a draft",
            with_draft(&at("idle").1, DRAFT),
            true,
        ),
    ];
    if has("working", columns, mode, usage) {
        sides.push(("a side question beside a turn", at("working").1, false));
    }
    for (name, beside, answered) in sides {
        let mut world = World::new((name.into(), with_side(&beside, ASKED, answered)));
        let closed = world.screen("closed", beside.clone());
        world.key(0, key(SendRegionKey::Escape), closed);
        world.intruder("closed in the terminal", beside.clone());
        world.intruder("question", at("question").1);
        add(
            &format!("close {name}"),
            world,
            Intent::CloseSideQuestion,
            vec![key(SendRegionKey::Escape)],
        );
    }

    // Beside a side question above a question, a digit answers the question and leaves the side
    // question; it takes Esc and Enter, so a skip and an answer in one's own words close it first.
    let beside = with_side_on_question(&at("question").1, ASKED);
    let mut world = World::new(("question beside a side question".into(), beside.clone()));
    let working = world.screen("working", with_side(&at("working").1, ASKED, true));
    world.key(0, key(digit(1)), working);
    world.intruder("answered elsewhere", at("working").1);
    world.intruder("command", at("command").1);
    add(
        "answer beside a side question",
        world,
        Intent::Answer {
            question: question.into(),
            number: 1,
            label: label.into(),
        },
        vec![key(digit(1))],
    );
    let mut world = World::new(("question beside a side question".into(), beside.clone()));
    let closed = world.screen("side question closed", at("question").1);
    world.key(0, key(SendRegionKey::Escape), closed);
    world.intruder("answered elsewhere", at("working").1);
    world.intruder("command", at("command").1);
    add(
        "close a side question above a question",
        world,
        Intent::CloseSideQuestion,
        vec![key(SendRegionKey::Escape)],
    );
    let mut world = World::new(("question beside a side question".into(), beside.clone()));
    let closed = world.screen("side question closed", at("question").1);
    let working = world.screen("working", at("working").1);
    world.key(0, key(SendRegionKey::Escape), closed);
    world.key(closed, key(SendRegionKey::Escape), working);
    world.intruder("answered elsewhere", at("working").1);
    world.intruder("command", at("command").1);
    add(
        "skip beside a side question",
        world,
        Intent::Skip {
            question: question.into(),
        },
        vec![key(SendRegionKey::Escape), key(SendRegionKey::Escape)],
    );
    if has("write-in", columns, mode, usage) {
        let mut world = World::new(("question beside a side question".into(), beside));
        let closed = world.screen("side question closed", at("question").1);
        let field = world.screen("answer field", at("write-in").1);
        let typed = world.screen("answer typed", with_answer(&at("write-in").1, ANSWER));
        let working = world.screen("working", at("working").1);
        world.key(0, key(SendRegionKey::Escape), closed);
        world.key(closed, key(digit(3)), field);
        world.key(field, paste(ANSWER), typed);
        world.key(typed, key(SendRegionKey::Enter), working);
        world.intruder("answered elsewhere", at("working").1);
        world.intruder("command", at("command").1);
        add(
            "write in beside a side question",
            world,
            Intent::WriteIn {
                question: question.into(),
                text: ANSWER.into(),
            },
            vec![
                key(SendRegionKey::Escape),
                key(digit(3)),
                paste(ANSWER),
                key(SendRegionKey::Enter),
            ],
        );
    }

    // Answer, skip, or answer in one's own words.
    for (asked, name, question, label) in [
        ("question", "answer", question, label),
        (
            "question-marked",
            "answer with one's own marked",
            "Which color do you prefer?",
            "Red",
        ),
    ] {
        if !has(asked, columns, mode, usage) {
            continue;
        }
        let mut world = World::new(at(asked));
        let working = world.screen("working", at("working").1);
        world.key(0, key(digit(1)), working);
        world.intruder("answered elsewhere", at("working").1);
        world.intruder("command", at("command").1);
        add(
            name,
            world,
            Intent::Answer {
                question: question.into(),
                number: 1,
                label: label.into(),
            },
            vec![key(digit(1))],
        );
    }
    let mut world = World::new(at("question"));
    let working = world.screen("working", at("working").1);
    world.key(0, key(SendRegionKey::Escape), working);
    world.intruder("answered elsewhere", at("working").1);
    world.intruder("command", at("command").1);
    add(
        "skip",
        world,
        Intent::Skip {
            question: question.into(),
        },
        vec![key(SendRegionKey::Escape)],
    );
    if has("write-in", columns, mode, usage) {
        let mut world = World::new(at("question"));
        let field = world.screen("answer field", at("write-in").1);
        let typed = if has("write-in-typed", columns, mode, usage) {
            at("write-in-typed").1
        } else {
            with_answer(&at("write-in").1, ANSWER)
        };
        let typed = world.screen("answer typed", typed);
        let working = world.screen("working", at("working").1);
        world.key(0, key(digit(3)), field);
        world.key(field, paste(ANSWER), typed);
        world.key(typed, key(SendRegionKey::Enter), working);
        world.intruder("answered elsewhere", at("working").1);
        world.intruder("command", at("command").1);
        add(
            "write in",
            world,
            Intent::WriteIn {
                question: question.into(),
                text: ANSWER.into(),
            },
            vec![key(digit(3)), paste(ANSWER), key(SendRegionKey::Enter)],
        );
    }

    // The field for one's own words stands open, as a person left it in the terminal.
    if has("write-in", columns, mode, usage) {
        let field = |text: &str| with_answer(&at("write-in").1, text);
        let asked = || at("question").1;
        let escape = || key(SendRegionKey::Escape);
        let enter = || key(SendRegionKey::Enter);
        let own = || Intent::WriteIn {
            question: question.into(),
            text: ANSWER.into(),
        };
        for (name, intent, steps) in [
            (
                "answer with the field open",
                Intent::Answer {
                    question: question.into(),
                    number: 1,
                    label: label.into(),
                },
                vec![(field("mint"), escape()), (asked(), key(digit(1)))],
            ),
            (
                "skip with the field open",
                Intent::Skip {
                    question: question.into(),
                },
                vec![(field("mint"), escape()), (asked(), escape())],
            ),
            (
                "write in over other words",
                own(),
                vec![
                    (field("mint"), escape()),
                    (asked(), key(digit(3))),
                    (field(""), paste(ANSWER)),
                    (field(ANSWER), enter()),
                ],
            ),
            (
                "write in an open field",
                own(),
                vec![(field(""), paste(ANSWER)), (field(ANSWER), enter())],
            ),
            (
                "write in what is written",
                own(),
                vec![(field(ANSWER), enter())],
            ),
        ] {
            let (mut world, keys) = along(steps, at("working").1);
            world.intruder("answered elsewhere", at("working").1);
            world.intruder("command", at("command").1);
            add(name, world, intent, keys);
        }
    }

    // Answer in one's own words in the lowest window that holds the question with its field, and
    // with more words than the field shows.
    if has("question-low", columns, mode, false) && !usage {
        let mut world = World::new(at("question-low"));
        let field = world.screen("answer field", at("write-in-low").1);
        let typed = world.screen("answer typed", with_answer(&at("write-in-low").1, ANSWER));
        let working = world.screen("working", at("working").1);
        world.key(0, key(digit(3)), field);
        world.key(field, paste(ANSWER), typed);
        world.key(typed, key(SendRegionKey::Enter), working);
        world.intruder("answered elsewhere", at("working").1);
        add(
            "write in a low window",
            world,
            Intent::WriteIn {
                question: question.into(),
                text: ANSWER.into(),
            },
            vec![key(digit(3)), paste(ANSWER), key(SendRegionKey::Enter)],
        );
    }
    let long = "form-last-write-in-long";
    if has(long, columns, mode, usage) && has("form-last-write-in", columns, mode, usage) {
        let answer = long_answer();
        let empty = at("form-last-write-in").1;
        let mut world = World::new(at("form-last"));
        let field = world.screen("answer field", empty.clone());
        let half = world.screen("half a paste", with_answer(&empty, "a quiet parrot that"));
        let whole = world.screen("answer typed", at(long).1);
        let working = world.screen("working", at("working").1);
        world.key(0, key(digit(3)), field);
        world.key(field, paste(&answer), half);
        world.redraws.push((half, whole));
        world.key(whole, key(SendRegionKey::Enter), working);
        world.intruder("command", at("command").1);
        add(
            "write in a long answer",
            world,
            Intent::WriteIn {
                question: "Which pet do you prefer?".into(),
                // agy draws no row for what ends in a line break.
                text: format!("{answer}\n"),
            },
            vec![key(digit(3)), paste(&answer), key(SendRegionKey::Enter)],
        );
    }

    // Questions asked together: a digit goes on to the next one and submits the form on the last,
    // and Esc skips only the one shown.
    if has("form-first", columns, mode, usage) {
        let season = "Which season do you prefer?";
        let pet = "Which pet do you prefer?";
        let answer = |question: &str, number: u8, label: &str| Intent::Answer {
            question: question.into(),
            number,
            label: label.into(),
        };
        let moves = [
            (
                "form-first",
                answer(season, 2, "Autumn"),
                digit(2),
                "form-middle",
            ),
            (
                "form-answered",
                answer(season, 1, "Spring"),
                digit(1),
                "form-middle",
            ),
            ("form-last", answer(pet, 1, "Cat"), digit(1), "working"),
            (
                "form-middle",
                Intent::Skip {
                    question: "Which meal do you prefer?".into(),
                },
                SendRegionKey::Escape,
                "form-last",
            ),
            (
                "form-last",
                Intent::Skip {
                    question: pet.into(),
                },
                SendRegionKey::Escape,
                "working",
            ),
        ];
        for (shown, intent, typed, after) in moves {
            let mut world = World::new(at(shown));
            let next = world.screen(after, at(after).1);
            world.key(0, key(typed), next);
            world.intruder("another question of the form", at(after).1);
            world.intruder("a question alone", at("question").1);
            world.intruder("command", at("command").1);
            add(
                &format!("{typed:?} in {shown}"),
                world,
                intent,
                vec![key(typed)],
            );
        }
        if has("form-last-write-in", columns, mode, usage) {
            let mut world = World::new(at("form-last"));
            let field = world.screen("answer field", at("form-last-write-in").1);
            let typed = world.screen(
                "answer typed",
                with_answer(&at("form-last-write-in").1, ANSWER),
            );
            let working = world.screen("working", at("working").1);
            world.key(0, key(digit(3)), field);
            world.key(field, paste(ANSWER), typed);
            world.key(typed, key(SendRegionKey::Enter), working);
            world.intruder("another question of the form", at("form-middle").1);
            world.intruder("command", at("command").1);
            add(
                "write in the form's last question",
                world,
                Intent::WriteIn {
                    question: pet.into(),
                    text: ANSWER.into(),
                },
                vec![key(digit(3)), paste(ANSWER), key(SendRegionKey::Enter)],
            );
        }
    }

    // Choose in a dialog: run or cancel a command, or allow a file.
    for (asked, number, choice, after) in [
        ("command", 1, "Yes, run command", "working"),
        ("command", 4, "No, cancel", "interrupted"),
        ("command-strict", 2, "No, cancel", "interrupted"),
        ("create-file", 1, "Yes, allow creation", "working"),
    ] {
        let mut world = World::new(at(asked));
        let next = world.screen(after, at(after).1);
        world.key(0, key(digit(number)), next);
        world.intruder("answered elsewhere", at("working").1);
        world.intruder("question", at("question").1);
        let (kind, title, subject) = dialog(&at(asked).1);
        add(
            &format!("choose {number} in {asked}"),
            world,
            Intent::Choose {
                kind,
                title,
                subject,
                number,
                label: choice.into(),
            },
            vec![key(digit(number))],
        );
    }

    // Approve a sub-agent's call.
    let mut world = World::new(at("subagent"));
    let working = world.screen("working", at("working").1);
    world.key(0, key(SendRegionKey::ControlK), working);
    world.intruder("approved elsewhere", at("working").1);
    world.intruder("turn ended", at("idle").1);
    add(
        "approve",
        world,
        Intent::Approve {
            name: "self".into(),
            call: requested(&at("subagent").1),
        },
        vec![key(SendRegionKey::ControlK)],
    );

    // Refuse a sub-agent's call on its own page, which agy draws the same in both modes, and go
    // back. A narrow page cuts a long call, and words it another way than the prompt box.
    for (request, page) in [
        ("subagent", "page-request"),
        ("subagent-wrapped", "page-request-cut"),
        ("subagent-file", "page-request-file"),
        ("subagent-lines", "page-request-lines"),
        ("subagent-script", "page-request-script"),
    ] {
        if !has(request, columns, mode, usage) || !has(page, columns, "full", usage) {
            continue;
        }
        let on_page = |surface: &str| named(surface, columns, "full", usage).1;
        let call = requested(&at(request).1);
        let mut world = World::new(at(request));
        let asked = match request {
            "subagent" => {
                let command = call
                    .strip_prefix("Bash(")
                    .and_then(|call| call.strip_suffix(')'))
                    .expect("command");
                asking(&on_page(page), command)
            }
            _ => on_page(page),
        };
        let asked = world.screen("its page", asked);
        let refused = world.screen("refused", on_page("page-refused"));
        let working = world.screen("working", at("working").1);
        // Of a page longer than the terminal the options show once a person's Client makes it higher.
        let opened = if request == "subagent" && has("page-folded", columns, "full", usage) {
            let folded = world.screen("its first rows", on_page("page-folded"));
            world.redraws.push((folded, asked));
            folded
        } else {
            asked
        };
        world.key(0, key(SendRegionKey::AltJ), opened);
        world.key(asked, key(digit(2)), refused);
        world.key(refused, key(SendRegionKey::Escape), working);
        world.intruder("approved elsewhere", at("working").1);
        world.intruder("turn ended", at("idle").1);
        world.intruder(
            "a page with another request",
            asking(&on_page("page-request"), "echo another"),
        );
        add(
            &format!("refuse {request}"),
            world,
            Intent::Deny {
                name: "self".into(),
                call,
            },
            vec![
                key(SendRegionKey::AltJ),
                key(digit(2)),
                key(SendRegionKey::Escape),
            ],
        );
    }

    // Its page shows nothing but the tool's name for a call an MCP server takes.
    if has("subagent", columns, mode, usage) && has("page-refused", columns, "full", usage) {
        const TOOL: &str = "notes/add_note";
        let on_page = |surface: &str| named(surface, columns, "full", usage).1;
        let change = |capture: &mut Capture, start: &str, row: String| {
            let at = capture.rows.iter().position(|row| row.starts_with(start));
            capture.rows[at.expect("request")] = row;
        };
        let call = format!(r#"{TOOL}({{"title":"list"}})"#);
        let mut start = at("subagent").1;
        let heading = " ┃ self needs approval for ";
        change(&mut start, heading, format!("{heading}{TOOL}"));
        change(&mut start, " ┃ ● ", format!(" ┃ ● {call}"));
        let mut page = asking(&on_page("page-request"), TOOL);
        change(&mut page, "    > Bash", format!("    > {TOOL}"));
        let mut world = World::new(("asked".into(), start));
        let asked = world.screen("its page", page);
        let refused = world.screen("refused", on_page("page-refused"));
        let working = world.screen("working", at("working").1);
        world.key(0, key(SendRegionKey::AltJ), asked);
        world.key(asked, key(digit(2)), refused);
        world.key(refused, key(SendRegionKey::Escape), working);
        add(
            "refuse an MCP call",
            world,
            Intent::Deny {
                name: "self".into(),
                call,
            },
            vec![
                key(SendRegionKey::AltJ),
                key(digit(2)),
                key(SendRegionKey::Escape),
            ],
        );
    }

    // Approve a call on the sub-agent's own page, which lets go of it and is left.
    for page in ["page-request", "page-request-file"] {
        if !has(page, columns, "full", usage) || !has("page-refused", columns, "full", usage) {
            continue;
        }
        let on_page = |surface: &str| named(surface, columns, "full", usage).1;
        let mut world = World::new(("its page".into(), on_page(page)));
        let let_go = world.screen("approved", on_page("page-refused"));
        let working = world.screen("working", at("working").1);
        world.key(0, key(digit(1)), let_go);
        world.key(let_go, key(SendRegionKey::Escape), working);
        world.intruder("turn ended", at("idle").1);
        world.intruder(
            "a page with another request",
            asking(&on_page("page-request"), "echo another"),
        );
        add(
            &format!("approve on the page {page}"),
            world,
            Intent::Approve {
                name: "self".into(),
                call: requested(&on_page(page)),
            },
            vec![key(digit(1)), key(SendRegionKey::Escape)],
        );
    }

    // Its options may be put away: one key brings them back for an answer, and without them the
    // page is left with the request still waiting.
    if has("page-request", columns, "full", usage) && has("page-refused", columns, "full", usage) {
        let on_page = |surface: &str| named(surface, columns, "full", usage).1;
        let respond = SendRegionKey::character('a').expect("letter");
        let away = put_away(&on_page("page-request"));
        let mut world = World::new(("its options away".into(), away.clone()));
        let asked = world.screen("its options", on_page("page-request"));
        let let_go = world.screen("refused", on_page("page-refused"));
        let working = world.screen("working", at("working").1);
        world.key(0, key(respond), asked);
        world.key(asked, key(digit(2)), let_go);
        world.key(let_go, key(SendRegionKey::Escape), working);
        world.intruder("turn ended", at("idle").1);
        add(
            "refuse with the options away",
            world,
            Intent::Deny {
                name: "self".into(),
                call: "Bash(echo lantern)".into(),
            },
            vec![key(respond), key(digit(2)), key(SendRegionKey::Escape)],
        );
        let mut world = World::new(("its page".into(), on_page("page-request")));
        let away = world.screen("its options away", away);
        let working = world.screen("working", at("working").1);
        world.key(0, key(SendRegionKey::Escape), away);
        world.key(away, key(SendRegionKey::Escape), working);
        add(
            "close its page",
            world,
            Intent::ClosePage,
            vec![key(SendRegionKey::Escape); 2],
        );
    }

    // Go back from a sub-agent's page to agy's list of agents, or to the conversation.
    if has("page-refused", columns, "full", usage) {
        let page = named("page-refused", columns, "full", usage).1;
        for (name, below) in [
            ("the list of agents", Some("own-agents-110-full")),
            ("the conversation", None),
        ] {
            let mut world = World::new(("its page".into(), page.clone()));
            let below = below.map_or_else(|| at("idle").1, recording);
            let back = world.screen("back", below);
            world.key(0, key(SendRegionKey::Escape), back);
            world.intruder("question", at("question").1);
            add(
                &format!("go back from a sub-agent's page to {name}"),
                world,
                Intent::PressKey {
                    page: "self".into(),
                    key: "back".into(),
                    row: None,
                },
                vec![key(SendRegionKey::Escape)],
            );
        }
    }

    let shown = if matches!(columns, 48 | 120) {
        "full"
    } else {
        "normal"
    };
    let list = named("conversations", columns, shown, usage).1;
    // Leave agy's list of earlier conversations, a sub-agent's page, or one of agy's own, with
    // the key it names.
    let mut pages = vec![("the list", list.clone())];
    if has("page-refused", columns, mode, usage) {
        pages.push(("a sub-agent's page", at("page-refused").1));
    }
    for own in [
        "own-config",
        "own-context",
        "own-credits",
        "own-help",
        "own-mcp",
        "own-plugin",
        "own-usage",
    ] {
        if has(own, columns, mode, usage) {
            pages.push((own, at(own).1));
        }
    }
    // agy draws the prompt box for a moment as it goes from one page back to another.
    if let [(_, below), .., (_, above)] = &pages[..] {
        let mut world = World::new(("a page over another".into(), above.clone()));
        let between = world.screen("the box between them", at("idle").1);
        let below = world.screen("the page below", below.clone());
        let left = world.screen("left", at("idle").1);
        world.key(0, key(SendRegionKey::Escape), between);
        world.redraws.push((between, below));
        world.key(below, key(SendRegionKey::Escape), left);
        add(
            "close a page over another",
            world,
            Intent::ClosePage,
            vec![key(SendRegionKey::Escape); 2],
        );
    }
    for (name, page) in pages {
        let mut world = World::new(("page".into(), page));
        let left = world.screen("left", at("idle").1);
        world.key(0, key(SendRegionKey::Escape), left);
        world.intruder("question", at("question").1);
        add(
            &format!("close {name}"),
            world,
            Intent::ClosePage,
            vec![key(SendRegionKey::Escape)],
        );
    }

    // Switch the mode: each key goes on to agy's next one, with a message waiting too.
    let default = ["idle", "accept-edits", "plan"];
    for (name, modes, target, presses) in [
        ("accept edits", default, Mode::AcceptEdits, 1),
        ("plan", default, Mode::Plan, 2),
        (
            "go back to the default mode",
            ["accept-edits", "plan", "idle"],
            Mode::Default,
            2,
        ),
    ] {
        add(
            name,
            ring(modes, columns, mode, usage),
            Intent::Mode { mode: target },
            vec![key(SendRegionKey::ShiftTab); presses],
        );
    }
    if has("accept-edits-queued", columns, mode, usage) {
        // 48 columns show no mode beside a waiting message, and no switch begins from an unknown
        // one while agy works.
        let waiting = (
            "accept edits with a message waiting",
            "queued",
            Mode::AcceptEdits,
            1,
        );
        // Once under way, a switch does not stay in a mode it only passes.
        let begun = ("plan, with a turn begun on the way", "idle", Mode::Plan, 2);
        for (name, start, target, presses) in
            (columns > 48).then_some(waiting).into_iter().chain([begun])
        {
            add(
                name,
                ring([start, "accept-edits-queued", "plan"], columns, mode, usage),
                Intent::Mode { mode: target },
                vec![key(SendRegionKey::ShiftTab); presses],
            );
        }
    }

    let listed = |surface: &str| named(surface, columns, "full", usage).1;
    let mut closing = vec![("models", "idle")];
    if has("models-queued", columns, "full", usage) {
        closing.push(("models-queued", "queued"));
    }

    // Close the list: where it is already gone, the key would cancel the turn or arm a rewind.
    for (list, after) in closing {
        let mut world = World::new((list.into(), listed(list)));
        let closed = world.screen("closed", at(after).1);
        world.key(0, key(SendRegionKey::Escape), closed);
        world.intruder("closed elsewhere", at(after).1);
        world.intruder("question", at("question").1);
        add(
            &format!("close the {list}"),
            world,
            Intent::CloseModels,
            vec![key(SendRegionKey::Escape)],
        );
    }

    // Choose a model: the mark goes to it row by row and, where an effort is asked for, along its
    // efforts, each key only once the last one had its effect.
    let (up, down) = (SendRegionKey::Up, SendRegionKey::Down);
    let (left, right) = (SendRegionKey::Left, SendRegionKey::Right);
    let (custom, family) = (listed("models"), listed("models-family"));
    let walks: [(&str, &Capture, Option<&str>, Way, &str); 5] = [
        (
            "example/model-pro-02",
            &custom,
            None,
            vec![
                (down, marking(&custom, "example/model-lite-03", 0)),
                (down, marking(&custom, "example/model-pro-02", 0)),
            ],
            "example/model-pro-02",
        ),
        (
            "Sample 3.1 Pro",
            &custom,
            Some("high"),
            vec![
                (up, marking(&family, "Sample 3.1 Pro", 1)),
                (right, marking(&family, "Sample 3.1 Pro", 2)),
            ],
            "Sample 3.1 Pro · high",
        ),
        (
            "Sample 4 Neon",
            &family,
            Some("low"),
            vec![
                (up, marking(&family, "Sample 4 Neon", 1)),
                (left, marking(&family, "Sample 4 Neon", 0)),
            ],
            "Sample 4 Neon · low",
        ),
        (
            "Sample 4 Argon",
            &family,
            None,
            vec![
                (down, marking(&family, "Sample 4 Hydrogen", 1)),
                (down, marking(&family, "Sample 4 Argon", 1)),
            ],
            "Sample 4 Argon · medium",
        ),
        (
            "Sample 4 Carbon",
            &family,
            Some("medium"),
            Vec::new(),
            "Sample 4 Carbon · medium",
        ),
    ];
    for (label, start, effort, way, footer) in walks {
        let mut world = World::new(("the list".into(), start.clone()));
        let mut keys = Vec::new();
        let mut here = 0;
        for (arrow, shown) in way {
            let next = world.screen(format!("after {arrow:?}"), shown);
            world.key(here, key(arrow), next);
            keys.push(key(arrow));
            here = next;
        }
        let chosen = world.screen("chosen", with_model(&at("idle").1, footer));
        world.key(here, key(SendRegionKey::Enter), chosen);
        keys.push(key(SendRegionKey::Enter));
        let mut without = start.clone();
        let row = model_row(&without, label);
        without.rows[row] = "  Sample 5".into();
        if !start.rows[row].starts_with('>') {
            world.intruder("a list without the model", without);
        }
        world.intruder("closed elsewhere", at("idle").1);
        world.intruder("question", at("question").1);
        add(
            &format!("choose {footer}"),
            world,
            Intent::ChooseModel {
                label: label.into(),
                effort: effort.map(str::to_owned),
            },
            keys,
        );
    }

    // In a low window agy shows fewer models once efforts take their rows: the way is known from
    // the list as it stood.
    if has("models-low", columns, "full", false) && !usage {
        let mut world = World::new(("the list".into(), listed("models-low")));
        let alone = |label: &str, place: usize| {
            let mut list = listed("models-low-family");
            let at = model_row(&list, "Sample 4 Carbon");
            list.rows[at] = format!("> {label}");
            let count = (list.rows.iter()).position(|row| row == "  [2-2 of 11 items]");
            list.rows[count.expect("count")] = format!("  [{place}-{place} of 11 items]");
            list
        };
        let mut here = 0;
        for (label, place) in [("Sample 3.1 Pro", 8), ("Sample 3.6 Flash", 7)] {
            let next = world.screen(label, alone(label, place));
            world.key(here, key(up), next);
            here = next;
        }
        let chosen = world.screen(
            "chosen",
            with_model(&at("idle").1, "Sample 3.6 Flash · medium"),
        );
        world.key(here, key(SendRegionKey::Enter), chosen);
        world.intruder("closed elsewhere", at("idle").1);
        add(
            "choose beyond a low window",
            world,
            Intent::ChooseModel {
                label: "Sample 3.6 Flash".into(),
                effort: None,
            },
            vec![key(up), key(up), key(SendRegionKey::Enter)],
        );
    }
    cases
}

const WIDTHS: [u16; 4] = [48, 80, 120, 200];
const MODES: [&str; 2] = ["full", "normal"];
const SEEDS: u64 = 6;

/// Every width and mode with a status line, and without one where the screens were recorded so.
fn screens() -> impl Iterator<Item = (u16, &'static str, bool)> {
    WIDTHS.into_iter().flat_map(|columns| {
        MODES.into_iter().flat_map(move |mode| {
            [false, true]
                .into_iter()
                .filter(move |usage| has("idle", columns, mode, *usage))
                .map(move |usage| (columns, mode, usage))
        })
    })
}

fn every_case(run: impl Fn(&Recognizers, &Case)) {
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    for (columns, mode, usage) in screens() {
        for case in cases(columns, mode, usage) {
            run(&recognizers, &case);
        }
    }
    for case in cases(120, "full", false) {
        run(&recognizers, &in_view(case));
    }
    let others = [
        several(),
        asked(),
        buttons(),
        crowded(),
        filled(),
        plugins(),
        stepped(),
    ];
    for case in others.into_iter().flatten() {
        run(&recognizers, &case);
    }
}

/// Carries `intent` out on `agy`, and says how it ended.
fn carried(recognizers: &Recognizers, intent: &Intent, agy: &mut Agy<'_>) -> Outcome {
    let mut script = Script::new(intent.clone(), Room::Keep);
    drive(&mut script, recognizers, None, agy)
}

#[test]
fn a_script_left_alone_types_exactly_its_keys_and_confirms() {
    every_case(|recognizers, case| {
        for seed in 0..SEEDS {
            let mut agy = Agy::new(&case.world, seed, 0, None);
            let outcome = carried(recognizers, &case.intent, &mut agy);
            assert_eq!(outcome, Outcome::Confirmed, "{} seed {seed}", case.name);
            assert_eq!(agy.typed, case.keys, "{} seed {seed}", case.name);
            // It ends only once agy has drawn all that the keys do.
            let drawn = !(case.world.redraws.iter()).any(|(from, _)| *from == agy.state);
            assert!(drawn, "{} seed {seed}", case.name);
        }
    });
}

#[test]
fn a_screen_changing_on_its_own_never_takes_a_key() {
    every_case(|recognizers, case| {
        for seed in 0..SEEDS {
            // Any key reaching an intruder fails the run inside the simulated agy.
            let mut agy = Agy::new(&case.world, seed, 25, None);
            let outcome = carried(recognizers, &case.intent, &mut agy);
            let named = format!("{} seed {seed}: {outcome:?}", case.name);
            assert!(case.keys.starts_with(&agy.typed), "{named}");
            match outcome {
                // What another screen shows may be what the person wanted.
                Outcome::Confirmed => {
                    let there = matches!(
                        case.intent,
                        Intent::ClosePage | Intent::CloseModels | Intent::Mode { .. }
                    );
                    assert!(there || agy.counted() >= case.settles, "{named}");
                }
                Outcome::Refused { typed, .. } => {
                    assert_eq!(typed, agy.counted(), "{named}");
                    // Any key of a mode switch can be the one that reaches the mode.
                    let mode = matches!(case.intent, Intent::Mode { .. });
                    assert!(mode || typed < case.settles, "{named}");
                }
                Outcome::Unknown { .. } => assert!(agy.counted() > 0, "{named}"),
            }
        }
    });
}

#[test]
fn a_person_typing_stops_the_script_where_it_stands() {
    every_case(|recognizers, case| {
        for seed in 0..SEEDS {
            let person_at = 1 + u32::try_from(seed % 6).expect("read");
            let mut agy = Agy::new(&case.world, seed, 0, Some(person_at));
            let outcome = carried(recognizers, &case.intent, &mut agy);
            let named = format!("{} seed {seed}: {outcome:?}", case.name);
            let typed = agy.counted();
            match outcome {
                // The person typed only once the intent was settled.
                Outcome::Confirmed => assert!(typed >= case.settles, "{named}"),
                Outcome::Refused {
                    typed: keys,
                    reason,
                } => assert_eq!((keys, reason), (typed, Stop::PersonTyped), "{named}"),
                // A mode switch cut short may have passed the wanted mode.
                Outcome::Unknown { reason } => {
                    assert_eq!(reason, Stop::PersonTyped, "{named}");
                    assert!(typed > 0, "{named}");
                }
            }
            assert!(case.keys.starts_with(&agy.typed), "{named}");
        }
    });
}

#[test]
fn an_unknown_screen_takes_only_an_esc_a_person_asks_for() {
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    let left = picker(&recording("idle-80-full"));
    let mut running = left.clone();
    let foot = running.rows.len() - 1;
    running.rows[foot] = "esc to cancel".into();
    for (screen, cancels) in [(left, false), (running, true)] {
        let mut world = World::new(("picker".into(), screen));
        world.key(0, key(SendRegionKey::Escape), 0);
        let mut intents: Vec<Intent> = (cases(80, "full", false).into_iter())
            .map(|case| case.intent)
            .collect();
        intents.extend([Intent::Stop, Intent::ClosePage]);
        for intent in intents {
            let mut agy = Agy::new(&world, 1, 0, None);
            let outcome = carried(&recognizers, &intent, &mut agy);
            let asked = match intent {
                Intent::Stop => cancels,
                Intent::ClosePage | Intent::CloseModels => !cancels,
                _ => false,
            };
            let refused = matches!(outcome, Outcome::Refused { .. });
            assert!(refused, "{intent:?} ends as {outcome:?}");
            assert_eq!(agy.typed.len(), usize::from(asked), "{intent:?}");
        }
    }
}

/// The field shows other words than those that went in, as when someone else writes there.
#[test]
fn an_answer_of_other_words_is_not_sent() {
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    for (columns, mode, usage) in screens() {
        if !has("form-last-write-in", columns, mode, usage) {
            continue;
        }
        let empty = named("form-last-write-in", columns, mode, usage).1;
        let steps = vec![
            (named("form-last", columns, mode, usage).1, key(digit(3))),
            (empty.clone(), paste(ANSWER)),
        ];
        let (world, keys) = along(steps, with_answer(&empty, "a loud parrot"));
        let mut agy = Agy::new(&world, 3, 0, None);
        let own = Intent::WriteIn {
            question: "Which pet do you prefer?".into(),
            text: ANSWER.into(),
        };
        let expected = Outcome::Refused {
            typed: 2,
            reason: Stop::StateChanged,
        };
        assert_eq!(carried(&recognizers, &own, &mut agy), expected, "{columns}");
        assert_eq!(agy.typed, keys, "{columns} {mode}");
    }
}

#[test]
fn a_mode_agy_does_not_offer_ends_where_it_began() {
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    for (columns, mode, usage) in screens() {
        let world = ring(["idle", "accept-edits", "plan"], columns, mode, usage);
        let switch = |target, presses, expected| {
            let mut agy = Agy::new(&world, 3, 0, None);
            let intent = Intent::Mode { mode: target };
            let outcome = carried(&recognizers, &intent, &mut agy);
            assert_eq!(outcome, expected, "{columns} {mode}");
            assert_eq!(agy.typed, vec![key(SendRegionKey::ShiftTab); presses]);
            assert_eq!(agy.state, 0, "{columns} {mode}");
        };
        let refused = Outcome::Refused {
            typed: 3,
            reason: Stop::Unsupported,
        };
        switch(Mode::Auto, 3, refused);
        // Already there.
        switch(Mode::Default, 0, Outcome::Confirmed);
    }
}

/// Whatever an arrow key does other than what it should, Enter does not follow it.
#[test]
fn a_list_of_models_that_moves_otherwise_is_left_alone() {
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    for (columns, mode, usage) in screens() {
        let idle = named("idle", columns, mode, usage).1;
        let custom = named("models", columns, "full", usage).1;
        let family = named("models-family", columns, "full", usage).1;
        let choose = |start: &Capture, effort: Option<&str>, first, shown: Capture| {
            let mut world = World::new(("the list".into(), start.clone()));
            let next = world.screen("after the first key", shown);
            world.key(0, key(first), next);
            let mut agy = Agy::new(&world, 3, 0, None);
            let intent = Intent::ChooseModel {
                label: if first == SendRegionKey::Enter {
                    "Sample 4 Carbon".into()
                } else {
                    "Sample 4 Argon".into()
                },
                effort: effort.map(str::to_owned),
            };
            let outcome = carried(&recognizers, &intent, &mut agy);
            assert_eq!(agy.typed, [key(first)], "{columns} {mode}");
            outcome
        };
        let refused = |reason| Outcome::Refused { typed: 1, reason };
        // The mark skips a model, stays, or leaves the list.
        let skipped = marking(&family, "Sample 4 Argon", 1);
        for (shown, reason) in [
            (skipped, Stop::StateChanged),
            (family.clone(), Stop::NoEffect),
            (idle.clone(), Stop::StateChanged),
        ] {
            let outcome = choose(&family, None, SendRegionKey::Down, shown);
            assert_eq!(outcome, refused(reason), "{columns} {mode}");
        }
        let wrapped = marking(&custom, "example/model-pro-02", 0);
        let outcome = choose(&custom, None, SendRegionKey::Up, wrapped);
        assert_eq!(outcome, refused(Stop::StateChanged), "{columns} {mode}");
        // The list closed on Enter, and the footer names another model than the one chosen.
        let other = with_model(&idle, "Sample 3.8 Flash · low");
        let outcome = choose(&family, None, SendRegionKey::Enter, other);
        let unseen = Outcome::Unknown {
            reason: Stop::NoEffect,
        };
        assert_eq!(outcome, unseen, "{columns} {mode}");
    }
}

/// agy may apply each mode its key passes to the work under way.
#[test]
fn no_switch_begins_through_a_freer_mode_while_agy_works() {
    use Mode::{AcceptEdits, Auto, Default, Plan};
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    let freer = [
        (Some(Default), Plan),
        (Some(AcceptEdits), Default),
        (Some(AcceptEdits), Plan),
        // From a mode the screen does not tell, the way may lead through any other.
        (None, Default),
        (None, AcceptEdits),
        (None, Plan),
    ];
    for (name, works) in [
        ("idle-80-full", false),
        ("working-80-full", true),
        ("subagent-working-120-full", true),
    ] {
        let reading = recognizers
            .read(&screen(&recording(name)), None)
            .expect("the main screen");
        let main = main_screen(&recognizers, &recording(name));
        for from in [
            None,
            Some(Default),
            Some(AcceptEdits),
            Some(Auto),
            Some(Plan),
        ] {
            for to in [Default, AcceptEdits, Auto, Plan] {
                if from == Some(to) {
                    continue;
                }
                let shown = Reading {
                    surface: Surface::Main(Main {
                        mode: from,
                        ..main.clone()
                    }),
                    ..reading.clone()
                };
                let next = Script::new(Intent::Mode { mode: to }, Room::Keep).next(&shown);
                let waits = Next::Done(Outcome::Refused {
                    typed: 0,
                    reason: Stop::TurnRunning,
                });
                assert_eq!(
                    next == waits,
                    works && freer.contains(&(from, to)),
                    "{name}: {from:?} to {to:?}"
                );
            }
        }
    }
}

#[test]
fn a_switch_stopped_in_a_freer_mode_shows_a_view_that_mode() {
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    for (columns, mode, usage) in screens() {
        let world = ring(["idle", "accept-edits", "plan"], columns, mode, usage);
        // A person types once the first key on the way to the plan mode went in.
        let mut agy = Agy::new(&world, 3, 0, Some(2));
        let outcome = carried(&recognizers, &Intent::Mode { mode: Mode::Plan }, &mut agy);
        let expected = Outcome::Unknown {
            reason: Stop::PersonTyped,
        };
        assert_eq!(outcome, expected, "{columns} {mode}");
        let left = agy.shown();
        let told = |capture: &Capture| match interface(
            recognizers.read(&screen(capture), None).as_ref(),
            &capture.rows,
        ) {
            AgentInterface::Read {
                surface: AgentInterfaceSurface::Main { mode, .. },
                ..
            } => mode,
            other => panic!("{columns} {mode}: {other:?}"),
        };
        assert_eq!(told(&left), Some(AgentInterfaceMode::AcceptEdits));
        // A narrow footer has no room for the mode, which then only the empty box tells.
        assert_eq!(
            told(&with_draft(&left, "wait")),
            (columns >= 80).then_some(AgentInterfaceMode::AcceptEdits),
            "{columns} {mode}"
        );
    }
}

/// Where the options of a sub-agent's request never come into sight, no key answers it, and the
/// page the script opened to refuse it does not stay open.
#[test]
fn a_request_below_the_screen_stays_unanswered() {
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    for (columns, usage) in [(48, false), (48, true), (80, false), (80, true)] {
        if !has("subagent", columns, "full", usage) {
            continue;
        }
        let of = |surface: &str| named(surface, columns, "full", usage).1;
        let call = requested(&of("subagent"));
        let deny = Intent::Deny {
            name: "self".into(),
            call,
        };
        let mut world = World::new(("asked".into(), of("subagent")));
        let page = world.screen("its first rows", of("page-folded"));
        let away = world.screen("its options away", put_away(&of("page-request")));
        world.key(0, key(SendRegionKey::AltJ), page);
        world.key(page, key(SendRegionKey::Escape), away);
        world.key(away, key(SendRegionKey::Escape), 0);
        let mut agy = Agy::new(&world, 5, 0, None);
        let expected = Outcome::Refused {
            typed: 3,
            reason: Stop::UnknownScreen,
        };
        assert_eq!(carried(&recognizers, &deny, &mut agy), expected);
        assert_eq!(agy.state, 0, "{columns}");
        // One the person has open stays, and closes as they ask for it.
        agy = Agy::new(&world, 5, 0, None);
        agy.state = page;
        let expected = Outcome::Refused {
            typed: 0,
            reason: Stop::UnknownScreen,
        };
        assert_eq!(carried(&recognizers, &deny, &mut agy), expected);
        let closed = carried(&recognizers, &Intent::ClosePage, &mut agy);
        assert_eq!((closed, agy.state), (Outcome::Confirmed, 0), "{columns}");
    }
}

#[test]
fn a_page_opened_for_a_request_that_is_gone_is_left() {
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    let of = |surface: &str| named(surface, 80, "full", false).1;
    let deny = Intent::Deny {
        name: "self".into(),
        call: requested(&of("subagent")),
    };
    let mut world = World::new(("asked".into(), of("subagent")));
    let page = world.screen("nothing asked", of("page-refused"));
    let main = world.screen("the prompt box", of("idle"));
    world.key(0, key(SendRegionKey::AltJ), page);
    world.key(page, key(SendRegionKey::Escape), main);
    let mut agy = Agy::new(&world, 5, 0, None);
    let expected = Outcome::Refused {
        typed: 2,
        reason: Stop::StateChanged,
    };
    assert_eq!(carried(&recognizers, &deny, &mut agy), expected);
    assert_eq!(agy.state, main);
}

/// Beside a sub-agent's request a status line of the person's leaves open whether a turn runs: the
/// Esc of a stop tells, and none follows the one that armed a rewind.
#[test]
fn a_stop_beside_a_request_begins_no_rewind() {
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    let mut stopped = recording("subagent-stopped-160-full");
    let foot = (stopped.rows.iter())
        .rposition(|row| !row.is_empty())
        .expect("footer");
    stopped.rows[foot] = "my own line".into();
    let mut asked = stopped.clone();
    let told = (asked.rows.iter())
        .rposition(|row| row.starts_with("  ⎿  Interrupted"))
        .expect("what agy says of a stopped turn");
    asked.rows[..=told].rotate_right(1);
    asked.rows[0].clear();
    let mut armed = asked.clone();
    armed.rows[..foot].rotate_left(1);
    armed.rows[foot - 1] = "  press esc again to browse or rewind".into();
    armed.cursor = armed.cursor.map(|(column, row)| (column, row - 1));
    for (name, after) in [("a turn", stopped), ("no turn", armed)] {
        let mut world = World::new(("asked".into(), asked.clone()));
        let after = world.screen("after the key", after);
        world.key(0, key(SendRegionKey::Escape), after);
        for seed in 0..SEEDS {
            let mut agy = Agy::new(&world, seed, 0, None);
            let outcome = carried(&recognizers, &Intent::Stop, &mut agy);
            let expected = (Outcome::Confirmed, after, 1);
            let got = (outcome, agy.state, agy.typed.len());
            assert_eq!(got, expected, "{name}, seed {seed}");
        }
    }
}

/// The Server leaves agy's survey with nobody having asked for it, so that key goes in on nothing
/// else, nor on a survey while a turn runs, which it would stop.
#[test]
fn only_the_survey_at_rest_takes_the_key_that_skips_it() {
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    let esc = || key(SendRegionKey::Escape);
    let skipped = |start: Capture| {
        let mut world = World::new(("start".into(), start));
        let after = world.screen("after", recording("idle-120-full"));
        world.key(0, esc(), after);
        let mut agy = Agy::new(&world, 3, 0, None);
        let outcome = carried(&recognizers, &Intent::SkipSurvey, &mut agy);
        (outcome, agy.typed)
    };
    for (name, text) in RECORDED.iter().chain(VIEWS) {
        let (outcome, typed) = skipped(capture(text));
        if name.starts_with("survey") {
            assert_eq!(
                (outcome, typed),
                (Outcome::Confirmed, vec![esc()]),
                "{name}"
            );
        } else {
            assert!(
                matches!(outcome, Outcome::Refused { typed: 0, .. }),
                "{name}"
            );
            assert!(typed.is_empty(), "{name}");
        }
    }
    let survey = recording("survey-120-full");
    let foot = survey.rows.len() - 1;
    // A status line of the person's in the footer's place leaves only the turning mark to tell.
    for (turns, foot_says, busy) in [
        (false, "esc to cancel", true),
        (true, "main, 3 files changed", true),
        (false, "main, 3 files changed", false),
    ] {
        let mut shown = survey.clone();
        shown.rows[foot] = foot_says.into();
        if turns {
            shown.rows[foot - 4] = "⣾  Generating...".into();
        }
        let refused = Outcome::Refused {
            typed: 0,
            reason: Stop::TurnRunning,
        };
        let expected = if busy {
            (refused, Vec::new())
        } else {
            (Outcome::Confirmed, vec![esc()])
        };
        assert_eq!(skipped(shown), expected, "{foot_says}");
    }
}

#[test]
fn an_intent_the_screen_does_not_match_takes_no_key() {
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    let refused = |start: Capture, intent: Intent, reason: Stop| {
        let world = World::new(("start".into(), start));
        let mut agy = Agy::new(&world, 3, 0, None);
        let outcome = carried(&recognizers, &intent, &mut agy);
        let expected = Outcome::Refused { typed: 0, reason };
        assert_eq!(outcome, expected, "{intent:?}");
        assert!(agy.typed.is_empty(), "{intent:?}");
    };
    let answer = |question: &str, number: u8, label: &str| Intent::Answer {
        question: question.into(),
        number,
        label: label.into(),
    };
    // Of a sub-agent's request higher than the window neither the keys show nor the footer, which
    // says that Esc stops the turn.
    for intent in [Intent::ClosePage, Intent::Stop] {
        let high = recording("subagent-high-160-full");
        refused(high, intent, Stop::UnknownScreen);
    }
    // The form went on to its next question.
    refused(
        recording("usage-form-middle-120-full"),
        answer("Which season do you prefer?", 2, "Autumn"),
        Stop::StateChanged,
    );
    refused(
        recording("question-80-full"),
        answer("Which color do you prefer?", 3, "Write-in..."),
        Stop::StateChanged,
    );
    refused(
        recording("command-80-normal"),
        Intent::Choose {
            kind: DialogKind::Command,
            title: "Command".into(),
            subject: vec!["echo maple".into()],
            number: 1,
            label: "Yes, run command".into(),
        },
        Stop::StateChanged,
    );
    refused(
        recording("trust-120-full"),
        Intent::Choose {
            kind: DialogKind::Trust,
            title: String::new(),
            subject: vec!["anything".into()],
            number: 1,
            label: "Yes, I trust this folder".into(),
        },
        Stop::Unsupported,
    );
    // One row fewer than the question needs with its answer field open, where no side question
    // above it closes for the answer either.
    let mut low = recording("question-low-80-full");
    low.rows.remove(0);
    low.looks.remove(0);
    let beside = with_side_on_question(&low, "Name a fruit that is yellow.");
    for low in [low, beside] {
        refused(
            low,
            Intent::WriteIn {
                question: "Which color do you prefer?".into(),
                text: ANSWER.into(),
            },
            Stop::Unsupported,
        );
    }
    // agy sends nothing into a wait for a command, though it names the key.
    refused(
        recording("shell-held-120-full"),
        Intent::SendNow,
        Stop::StateChanged,
    );
    // A sub-agent's request could take the key.
    let mode = Intent::Mode {
        mode: Mode::AcceptEdits,
    };
    refused(recording("subagent-80-full"), mode, Stop::TurnRunning);
    refused(
        recording("subagent-beside-160-full"),
        Intent::CloseSideQuestion,
        Stop::TurnRunning,
    );
    refused(
        recording("idle-80-full"),
        Intent::CloseSideQuestion,
        Stop::StateChanged,
    );
    let list = || recording("models-family-80-full");
    let choose = |label: &str, effort: Option<&str>| Intent::ChooseModel {
        label: label.into(),
        effort: effort.map(str::to_owned),
    };
    refused(
        recording("idle-80-full"),
        choose("Sample 4 Argon", None),
        Stop::StateChanged,
    );
    // A model or an effort the list does not offer.
    refused(list(), choose("Sample 5", None), Stop::StateChanged);
    refused(
        list(),
        choose("Sample 4 Carbon", Some("xhigh")),
        Stop::StateChanged,
    );
    refused(
        recording("models-80-full"),
        choose(MODEL, Some("high")),
        Stop::StateChanged,
    );
    // What the marked model offers is drawn in a way no one has read.
    let mut unread = list();
    let gauge = model_row(&unread, "Effort  ◂");
    unread.rows[gauge] = "  Planner  Sample 4 Neon".into();
    refused(unread, choose("Sample 4 Carbon", None), Stop::Unsupported);
    // One row fewer than the list needs for a model with efforts.
    let mut low = recording("models-low-80-full");
    low.rows.remove(0);
    low.looks.remove(0);
    refused(low, choose("Sample 3.1 Pro", None), Stop::Unsupported);
    // agy drew the request without what the tool is to do, so no one has seen it.
    refused(
        recording("subagent-unnamed-120-full"),
        Intent::Approve {
            name: "self".into(),
            call: "RunCommand()".into(),
        },
        Stop::Unsupported,
    );
}

//! Every script carried out against a simulated agy that moves between the recorded screens, at
//! 48, 80, 120 and 200 columns in both render modes, with agy's usage row and, where recorded,
//! without it. On many seeded runs agy redraws late, its spinners, timers and usage row turn, other
//! screens replace the expected one between a read and a key, and a person types; the Host's gate
//! is simulated as it compares rows. No key may reach a screen it was not decided for, so the
//! settling key is typed at most once, and a run left alone ends confirmed with exactly the planned
//! keys. A script may tidy up after its settling key had its effect; whatever stops it there, it is
//! confirmed.
use std::ops::Range;

use orchbee_capability_node_protocol::SendRegionKey;
use orchbee_workbench_protocol::{AgentInterface, AgentInterfaceMode, AgentInterfaceSurface};

use super::super::{
    Capture, Composer, DialogKind, Intent, Main, Mode, Next, Open, Outcome, Recognizers, Screen,
    Script, StepKey, Stop, Surface, Terminal, Typed, drive, interface,
};
use super::screens::MODEL;
use super::{EARLIER, RECORDED, STOP_LINE, long_answer, recording, tall_message};

/// A small deterministic generator, so a failing run replays from its seed.
struct Rng(u64);

impl Rng {
    fn new(seed: u64) -> Self {
        Self(seed.wrapping_mul(0x9E37_79B9_7F4A_7C15) | 1)
    }

    fn next(&mut self) -> u64 {
        self.0 ^= self.0 >> 12;
        self.0 ^= self.0 << 25;
        self.0 ^= self.0 >> 27;
        self.0.wrapping_mul(0x2545_F491_4F6C_DD1D)
    }

    fn below(&mut self, bound: u64) -> u64 {
        self.next() % bound
    }

    fn chance(&mut self, percent: u64) -> bool {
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
    /// The conversation agy has open at a screen; at every other the one it had before.
    opens: Vec<(usize, Open)>,
}

impl World {
    fn new(start: (String, Capture)) -> Self {
        Self {
            screens: vec![start],
            keys: Vec::new(),
            redraws: Vec::new(),
            intruders: Vec::new(),
            opens: Vec::new(),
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
/// of the status rows below the prompt box and of the usage row move once a second.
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
    /// The conversation agy's files name, and for how many reads they still do once another is
    /// open.
    open: Open,
    stale: u64,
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
            open: Open::Nothing,
            stale: 0,
        }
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
    fn read(&mut self) -> Result<Capture, Stop> {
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
        Ok(self.shown())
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

    fn open(&mut self) -> Open {
        if let Some((_, now)) = (self.world.opens.iter()).find(|(screen, _)| *screen == self.state)
            && *now != self.open
        {
            if self.stale > 0 {
                self.stale -= 1;
                // Both are held while agy goes from one to the other.
                if self.rng.chance(30) {
                    return Open::Untold;
                }
            } else {
                self.open = now.clone();
                self.stale = self.rng.below(4);
            }
        }
        self.open.clone()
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

/// `capture` with the draft `drawn` in its prompt box, a row each, and the cursor after the last:
/// the box grows down, and every row above it moves up one for each row beyond the first.
fn with_rows(capture: &Capture, drawn: &[&str]) -> Capture {
    let mut capture = capture.clone();
    let at = composer_row(&capture);
    let extra = drawn.len() - 1;
    let boxed = drawn.iter().enumerate().map(|(index, row)| match index {
        0 => format!("> {row}"),
        _ if row.is_empty() => String::new(),
        _ => format!("  {row}"),
    });
    let mut rows = capture.rows[extra..at].to_vec();
    rows.extend(boxed);
    rows.extend_from_slice(&capture.rows[at + 1..]);
    capture.rows = rows;
    let column = 2 + drawn.last().map_or(0, |row| row.chars().count());
    capture.cursor = Some((
        u16::try_from(column).expect("width"),
        u16::try_from(at).expect("row"),
    ));
    capture
}

/// `capture`'s prompt box after agy's runtime printed its stop line into it while it was empty
/// and agy drew `text` over the line's start, with the cursor after `text`.
fn with_stop_line(capture: &Capture, text: &str) -> Capture {
    let mut capture = with_draft(capture, text);
    let at = composer_row(&capture);
    let rest = STOP_LINE.get(text.len()..).unwrap_or_default();
    capture.rows[at] = format!("> {text}{rest}");
    capture
}

/// `capture`'s scrolled prompt box with `above` rows counted above those shown, the last of which
/// goes on with `more`.
fn with_scrolled(capture: &Capture, above: usize, more: &str) -> Capture {
    let mut capture = capture.clone();
    let at = |capture: &Capture, start: &str| {
        (capture.rows.iter())
            .rposition(|row| row.starts_with(start))
            .expect("scrolled prompt box")
    };
    let (first, rule) = (at(&capture, "> ↑ "), at(&capture, "─"));
    capture.rows[first] = format!("> ↑ {above} more lines");
    capture.rows[rule - 1].push_str(more);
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

/// `capture` with a status row drawn between the prompt box and the footer, as agy draws a
/// running timer; every row above moves up one.
fn with_status(capture: &Capture) -> Capture {
    let mut capture = capture.clone();
    let footer = capture
        .rows
        .iter()
        .rposition(|row| !row.trim_end().is_empty() && !row.starts_with("Ctx: "))
        .expect("footer");
    capture.rows.remove(0);
    capture
        .rows
        .insert(footer - 1, "  ● [10:00:00] 30s timer running".into());
    if let Some((column, row)) = capture.cursor {
        capture.cursor = Some((column, row.saturating_sub(1)));
    }
    capture
}

const USAGE: &str = "Ctx: 3.25% │ Gemini 5h: - Wk: - │ 3P 5h: - Wk: -";

/// `capture` with agy's usage row drawn under its footer; on a full screen every row above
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

/// What the one waiting message reads as: agy shortens it on a narrow screen.
fn waiting(capture: &Capture) -> String {
    let row = capture
        .rows
        .iter()
        .rev()
        .find_map(|row| row.strip_prefix("▸ "))
        .expect("waiting message");
    row.split(" (").next().unwrap_or_default().to_owned()
}

fn screen(capture: &Capture) -> Screen<'_> {
    Screen {
        rows: &capture.rows,
        columns: capture.columns,
        cursor: capture.cursor,
    }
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

/// The call a sub-agent asks to make, as a conversation view is given it.
fn requested(capture: &Capture) -> String {
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    let main = main_screen(&recognizers, capture);
    main.subagent.expect("a sub-agent's request").call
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

/// The `/` menu with another command marked than the one typed.
fn other_command_marked(capture: &Capture) -> Capture {
    let mut capture = capture.clone();
    let at = capture
        .rows
        .iter()
        .rposition(|row| row.starts_with("> /compact  "))
        .expect("marked command");
    capture.rows[at] = "> /context  Show what fills the context window.".into();
    capture
}

/// The `/` menu with `command` pasted and marked in place of the one recorded, whose description
/// agy cuts at the edge.
fn menu_for(capture: &Capture, command: &str, said: &str) -> Capture {
    let mut capture = with_draft(capture, command);
    let at = composer_row(&capture) + 2;
    let width = usize::from(capture.columns) - 2;
    let row = format!("{command}  {said}");
    let drawn = if row.len() > width {
        format!("{}...", &row[..width - 3])
    } else {
        row
    };
    capture.rows[at] = format!("> {drawn}");
    capture
}

/// `capture` with `command` in its prompt box, which takes an argument: agy then draws neither a
/// menu nor the left part of the footer.
fn with_command(capture: &Capture, command: &str) -> Capture {
    let mut capture = with_draft(capture, command);
    let hint = "? for shortcuts";
    let footer = (capture.rows.iter_mut())
        .rfind(|row| row.starts_with(hint))
        .expect("footer");
    *footer = footer.replace(hint, &" ".repeat(hint.len()));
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
const WAITING: &str = "then say the word done";
const ANSWER: &str = "green tea please";
const FOLDER: &str = r"C:\work\demo-workspace\sample-application\documentation\drafts\weekend";

fn key(key: SendRegionKey) -> StepKey {
    StepKey::Key(key)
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

/// The recording of `surface` at this width and mode. With `usage`, the one recorded with agy's
/// usage row, else the plain one with that row drawn under its footer.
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
    let start = first.1.clone();
    let mut world = World::new(first);
    let second = world.screen(second.0, second.1);
    let third = world.screen(third.0, third.1);
    for (from, to) in [(0, second), (second, third), (third, 0)] {
        world.key(from, key(SendRegionKey::ShiftTab), to);
    }
    world.intruder("a draft", with_draft(&start, "a short draft"));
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
            settles: match intent {
                Intent::Deny { .. } => 2,
                _ => keys.len(),
            },
            intent,
            keys,
        });
    };

    // Send while idle: the paste may show in two frames before the box holds it all.
    let mut world = World::new(at("idle"));
    let half = world.screen("half a paste", with_draft(&at("idle").1, "a short draft"));
    let whole = world.screen("pasted", at("draft").1);
    let working = world.screen("working", at("working").1);
    world.key(0, paste(DRAFT), half);
    world.redraws.push((half, whole));
    world.key(whole, key(SendRegionKey::Enter), working);
    world.intruder("question", at("question").1);
    world.intruder("picker", picker(&at("idle").1));
    add(
        "send",
        world,
        Intent::Send { text: DRAFT.into() },
        vec![paste(DRAFT), key(SendRegionKey::Enter)],
    );

    // Send a message taller than the prompt box grows, which shows its last rows and counts those
    // above them: with fewer rows than the message has, the paste is not all there yet.
    for (tall, paragraph) in [("draft-long", false), ("draft-long-words", true)] {
        if !has(tall, columns, mode, usage) {
            continue;
        }
        let message = tall_message(paragraph);
        let shown = at(tall).1;
        let mut world = World::new(at("idle"));
        let half = world.screen("half a paste", with_scrolled(&shown, 1, ""));
        let whole = world.screen("pasted", shown.clone());
        let working = world.screen("working", at("working").1);
        world.key(0, paste(&message), if paragraph { whole } else { half });
        world.redraws.push((half, whole));
        world.key(whole, key(SendRegionKey::Enter), working);
        world.intruder("a longer draft", with_scrolled(&shown, 30, " and more"));
        world.intruder("question", at("question").1);
        add(
            &format!("send {tall}"),
            world,
            Intent::Send {
                text: message.clone(),
            },
            vec![paste(&message), key(SendRegionKey::Enter)],
        );
    }

    // Send a message agy folds into a mark that gives its size; a mark of another size stands for
    // another text.
    for (message, mark, other) in [
        (
            format!("{}\n", ["Say only ok."; 20].join("\n")),
            "[Pasted text #1 +20 lines]",
            "[Pasted text #1 +21 lines]",
        ),
        (
            "Say only ok. ".repeat(90),
            "[Pasted text #12 1170 chars]",
            "[Pasted text #12 1171 chars]",
        ),
    ] {
        let mut world = World::new(at("idle"));
        let folded = world.screen("folded", with_draft(&at("idle").1, mark));
        let working = world.screen("working", at("working").1);
        world.key(0, paste(&message), folded);
        world.key(folded, key(SendRegionKey::Enter), working);
        world.intruder("another paste", with_draft(&at("idle").1, other));
        add(
            &format!("send {mark}"),
            world,
            Intent::Send {
                text: message.clone(),
            },
            vec![paste(&message), key(SendRegionKey::Enter)],
        );
    }

    // Send while a turn runs, which queues the message.
    let mut world = World::new(at("working"));
    let pasted = world.screen(
        "pasted while working",
        with_draft(&at("working").1, WAITING),
    );
    let queued = world.screen("queued", at("queued").1);
    world.key(0, paste(WAITING), pasted);
    world.key(pasted, key(SendRegionKey::Enter), queued);
    world.intruder("question", at("question").1);
    world.intruder("command", at("command").1);
    add(
        "send while busy",
        world,
        Intent::Send {
            text: WAITING.into(),
        },
        vec![paste(WAITING), key(SendRegionKey::Enter)],
    );

    // Send the waiting message into the running turn now.
    let mut world = World::new(at("queued"));
    let working = world.screen("working", at("working").1);
    world.key(0, key(SendRegionKey::AltM), working);
    world.intruder("queue drained", at("working").1);
    world.intruder("question", at("question").1);
    add(
        "send now",
        world,
        Intent::SendNow {
            text: waiting(&at("queued").1),
        },
        vec![key(SendRegionKey::AltM)],
    );

    // Send after a stop whose log line agy's runtime printed into the empty box: the message
    // takes the line's first columns, and the rest of the line stays behind it.
    let mut world = World::new((
        "stopped with its log line".into(),
        with_stop_line(&at("interrupted").1, ""),
    ));
    let pasted = world.screen(
        "pasted over the line",
        with_stop_line(&at("interrupted").1, DRAFT),
    );
    let working = world.screen("working", at("working").1);
    world.key(0, paste(DRAFT), pasted);
    world.key(pasted, key(SendRegionKey::Enter), working);
    world.intruder("question", at("question").1);
    add(
        "send over the stop line",
        world,
        Intent::Send { text: DRAFT.into() },
        vec![paste(DRAFT), key(SendRegionKey::Enter)],
    );

    // Stop a turn, or a compaction.
    for (busy, after) in [("working", "interrupted"), ("compacting", "idle")] {
        if !has(busy, columns, mode, usage) {
            continue;
        }
        let mut world = World::new(at(busy));
        let stopped = world.screen(after, at(after).1);
        world.key(0, key(SendRegionKey::Escape), stopped);
        world.intruder("turn ended", at("idle").1);
        world.intruder("question", at("question").1);
        world.intruder("command", at("command").1);
        add(
            &format!("stop {busy}"),
            world,
            Intent::Stop,
            vec![key(SendRegionKey::Escape)],
        );
    }

    // Stop with a timer drawn between the prompt box and the footer: the footer's hint is what
    // says a turn runs, so it stays in the gated rows across the timer.
    let mut world = World::new(("working with a timer".into(), with_status(&at("working").1)));
    let stopped = world.screen("stopped", with_status(&at("interrupted").1));
    world.key(0, key(SendRegionKey::Escape), stopped);
    world.intruder("turn ended", with_status(&at("idle").1));
    add(
        "stop with a timer",
        world,
        Intent::Stop,
        vec![key(SendRegionKey::Escape)],
    );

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

    // Ask a side question beside a turn at work and a message waiting for it: agy answers it at
    // once, outside the turn, and as well once the turn ended.
    for beside in ["working", "queued"] {
        if !has(beside, columns, mode, usage) {
            continue;
        }
        let line = format!("/btw {ASKED}");
        let shown = at(beside).1;
        let mut world = World::new(at(beside));
        let pasted = world.screen("pasted", with_draft(&shown, &line));
        let asked = world.screen("asked", with_side(&shown, ASKED, false));
        world.key(0, paste(&line), pasted);
        world.key(pasted, key(SendRegionKey::Enter), asked);
        world.intruder("question", at("question").1);
        add(
            &format!("ask a side question beside {beside}"),
            world,
            Intent::SideQuestion {
                question: ASKED.into(),
            },
            vec![paste(&line), key(SendRegionKey::Enter)],
        );
    }

    // Beside a side question above a question, a digit answers the question and leaves the side
    // question; it takes Esc and Enter, so a skip and an answer in one's own words close it first.
    let beside = with_side_on_question(&at("question").1, ASKED);
    let mut world = World::new(("question beside a side question".into(), beside.clone()));
    let working = world.screen("working", with_side(&at("working").1, ASKED, true));
    world.key(0, key(SendRegionKey::Digit1), working);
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
        vec![key(SendRegionKey::Digit1)],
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
        world.key(closed, key(SendRegionKey::Digit3), field);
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
                key(SendRegionKey::Digit3),
                paste(ANSWER),
                key(SendRegionKey::Enter),
            ],
        );
    }

    // Stop a turn beside a side question, which would take the stop's Esc: it closes first.
    if has("working", columns, mode, usage) {
        let working = at("working").1;
        let mut world = World::new((
            "working beside a side question".into(),
            with_side(&working, ASKED, true),
        ));
        let closed = world.screen("side question closed", working);
        let stopped = world.screen("stopped", at("interrupted").1);
        world.key(0, key(SendRegionKey::Escape), closed);
        world.key(closed, key(SendRegionKey::Escape), stopped);
        world.intruder("turn ended", at("idle").1);
        world.intruder("question", at("question").1);
        add(
            "stop beside a side question",
            world,
            Intent::Stop,
            vec![key(SendRegionKey::Escape), key(SendRegionKey::Escape)],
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
        world.key(0, key(SendRegionKey::Digit1), working);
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
            vec![key(SendRegionKey::Digit1)],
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
        world.key(0, key(SendRegionKey::Digit3), field);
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
            vec![
                key(SendRegionKey::Digit3),
                paste(ANSWER),
                key(SendRegionKey::Enter),
            ],
        );
    }

    // Answer in one's own words in the lowest window that holds the question with its field, and
    // with more words than the field shows.
    if has("question-low", columns, mode, false) && !usage {
        let mut world = World::new(at("question-low"));
        let field = world.screen("answer field", at("write-in-low").1);
        let typed = world.screen("answer typed", with_answer(&at("write-in-low").1, ANSWER));
        let working = world.screen("working", at("working").1);
        world.key(0, key(SendRegionKey::Digit3), field);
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
            vec![
                key(SendRegionKey::Digit3),
                paste(ANSWER),
                key(SendRegionKey::Enter),
            ],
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
        world.key(0, key(SendRegionKey::Digit3), field);
        world.key(field, paste(&answer), half);
        world.redraws.push((half, whole));
        world.key(whole, key(SendRegionKey::Enter), working);
        world.intruder("another answer", with_answer(&empty, "a loud parrot"));
        world.intruder("command", at("command").1);
        add(
            "write in a long answer",
            world,
            Intent::WriteIn {
                question: "Which pet do you prefer?".into(),
                // agy draws no row for what ends in a line break.
                text: format!("{answer}\n"),
            },
            vec![
                key(SendRegionKey::Digit3),
                paste(&answer),
                key(SendRegionKey::Enter),
            ],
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
                SendRegionKey::Digit2,
                "form-middle",
            ),
            (
                "form-answered",
                answer(season, 1, "Spring"),
                SendRegionKey::Digit1,
                "form-middle",
            ),
            (
                "form-last",
                answer(pet, 1, "Cat"),
                SendRegionKey::Digit1,
                "working",
            ),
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
            world.key(0, key(SendRegionKey::Digit3), field);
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
                vec![
                    key(SendRegionKey::Digit3),
                    paste(ANSWER),
                    key(SendRegionKey::Enter),
                ],
            );
        }
    }

    // Choose in a dialog: run or cancel a command, or allow a file.
    // The recordings in each mode asked about their own command and file.
    let (strict, file) = if full {
        ("echo maple", format!(r"{FOLDER}\plan.txt"))
    } else {
        ("echo cedar", format!(r"{FOLDER}\list.txt"))
    };
    // agy cuts the path at the screen's width.
    let file: String = file.chars().take(columns.into()).collect();
    let dialogs: [(&str, DialogKind, &str, u8, &str, &str); 4] = [
        (
            "command",
            DialogKind::Command,
            "echo hi",
            1,
            "Yes, run command",
            "working",
        ),
        (
            "command",
            DialogKind::Command,
            "echo hi",
            4,
            "No, cancel",
            "interrupted",
        ),
        (
            "command-strict",
            DialogKind::Command,
            strict,
            2,
            "No, cancel",
            "interrupted",
        ),
        (
            "create-file",
            DialogKind::FileWrite,
            &file,
            1,
            "Yes, allow creation",
            "working",
        ),
    ];
    for (dialog, kind, subject, number, choice, after) in dialogs {
        let digit = SendRegionKey::digit(number).expect("digit");
        let mut world = World::new(at(dialog));
        let next = world.screen(after, at(after).1);
        world.key(0, key(digit), next);
        world.intruder("answered elsewhere", at("working").1);
        world.intruder("question", at("question").1);
        add(
            &format!("choose {number} in {dialog}"),
            world,
            Intent::Choose {
                kind,
                subject: vec![subject.into()],
                number,
                label: choice.into(),
            },
            vec![key(digit)],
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
        world.key(0, key(SendRegionKey::AltJ), asked);
        world.key(asked, key(SendRegionKey::Digit2), refused);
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
                key(SendRegionKey::Digit2),
                key(SendRegionKey::Escape),
            ],
        );
    }

    // Compact: the pasted command opens agy's `/` menu with it marked, and Enter runs it.
    let after = if has("compacting", columns, mode, usage) {
        "compacting"
    } else {
        "idle"
    };
    // A command left running in the background is no turn to wait for.
    for (start, name) in [
        ("idle", "compact"),
        ("background", "compact beside a background command"),
    ] {
        if !has(start, columns, mode, usage) {
            continue;
        }
        let mut world = World::new(at(start));
        let menu = world.screen("menu", at("slash-menu").1);
        let compacting = world.screen(after, at(after).1);
        world.key(0, paste("/compact"), menu);
        world.key(menu, key(SendRegionKey::Enter), compacting);
        world.intruder(
            "another command marked",
            other_command_marked(&at("slash-menu").1),
        );
        world.intruder("working", at("working").1);
        world.intruder("question", at("question").1);
        add(
            name,
            world,
            Intent::Compact,
            vec![paste("/compact"), key(SendRegionKey::Enter)],
        );
    }

    // Leave the conversation for a new one or an earlier one, or open agy's list of them, also while
    // a command it started still runs. The files of agy's run name the other one some time after the
    // box let the command go.
    let open = |id: &str| Open::Conversation(id.into());
    let shown = if matches!(columns, 48 | 120) {
        "full"
    } else {
        "normal"
    };
    let list = named("conversations", columns, shown, usage).1;
    for (intent, name, command, said, to) in [
        (
            Intent::NewConversation,
            "new conversation",
            "/clear".to_owned(),
            Some("Clear conversation and start a new one"),
            Some("another"),
        ),
        (
            Intent::OpenConversations,
            "open the conversations",
            "/resume".to_owned(),
            Some("Browse and resume past conversations"),
            None,
        ),
        (
            Intent::Resume {
                conversation: EARLIER.into(),
            },
            "resume",
            format!("/resume {EARLIER}"),
            None,
            Some(EARLIER),
        ),
    ] {
        for (start, beside) in [("idle", ""), ("background", " beside a background command")] {
            if !has(start, columns, mode, usage) {
                continue;
            }
            let mut world = World::new(at(start));
            let typed = match said {
                Some(said) => menu_for(&at("slash-menu").1, &command, said),
                None => with_command(&at("idle").1, &command),
            };
            let typed = world.screen("typed", typed);
            let left = match to {
                Some(_) => world.screen("left", at("idle").1),
                None => world.screen("list", list.clone()),
            };
            world.key(0, paste(&command), typed);
            world.key(typed, key(SendRegionKey::Enter), left);
            world.opens.push((0, open("the first")));
            if let Some(to) = to {
                world.opens.push((left, open(to)));
            }
            world.intruder(
                "another command marked",
                other_command_marked(&at("slash-menu").1),
            );
            world.intruder("working", at("working").1);
            world.intruder("question", at("question").1);
            add(
                &format!("{name}{beside}"),
                world,
                intent.clone(),
                vec![paste(&command), key(SendRegionKey::Enter)],
            );
        }
    }

    // Resume an earlier conversation from agy's own list, which the key it names leaves first.
    let command = format!("/resume {EARLIER}");
    let mut world = World::new(("list".into(), list.clone()));
    let left = world.screen("left the list", at("idle").1);
    let typed = world.screen("typed", with_command(&at("idle").1, &command));
    let resumed = world.screen("resumed", at("idle").1);
    world.key(0, key(SendRegionKey::Escape), left);
    world.key(left, paste(&command), typed);
    world.key(typed, key(SendRegionKey::Enter), resumed);
    world.opens.push((0, open("the first")));
    world.opens.push((resumed, open(EARLIER)));
    world.intruder("working", at("working").1);
    world.intruder("question", at("question").1);
    add(
        "resume from the list",
        world,
        Intent::Resume {
            conversation: EARLIER.into(),
        },
        vec![
            key(SendRegionKey::Escape),
            paste(&command),
            key(SendRegionKey::Enter),
        ],
    );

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

    // Clear the draft the person saw: a line at a time, each emptied line joined to the one above,
    // and a command with its menu open at once.
    let idle = at("idle").1;
    let lines = ["first line of a draft", "second line"];
    let clears: [(&str, Vec<Capture>); 3] = [
        ("a draft", vec![with_draft(&idle, DRAFT)]),
        (
            "a draft of two lines",
            vec![
                with_rows(&idle, &lines),
                with_rows(&idle, &[lines[0], ""]),
                with_draft(&idle, lines[0]),
            ],
        ),
        ("a command with its menu open", vec![at("slash-menu").1]),
    ];
    for ((name, drawn), text) in
        clears
            .into_iter()
            .zip([DRAFT.to_owned(), lines.join("\n"), "/compact".to_owned()])
    {
        let mut world = World::new(("drawn".into(), drawn[0].clone()));
        let mut from = 0;
        for (index, shorter) in drawn.iter().enumerate().skip(1) {
            let to = world.screen(format!("shortened {index}"), shorter.clone());
            world.key(from, key(SendRegionKey::ControlU), to);
            from = to;
        }
        let cleared = world.screen("cleared", idle.clone());
        world.key(from, key(SendRegionKey::ControlU), cleared);
        world.intruder("another draft", with_draft(&idle, "a short draft"));
        world.intruder("question", at("question").1);
        add(
            &format!("clear {name}"),
            world,
            Intent::ClearInput { text },
            vec![key(SendRegionKey::ControlU); drawn.len()],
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

    // Open agy's list of models, beside a turn and a message waiting for it too.
    let listed = |surface: &str| named(surface, columns, "full", usage).1;
    let mut world = World::new(at("idle"));
    let said = "Set a model, or run a single prompt on another model";
    let menu = world.screen("menu", menu_for(&at("slash-menu").1, "/model", said));
    let open = world.screen("list", listed("models"));
    world.key(0, paste("/model"), menu);
    world.key(menu, key(SendRegionKey::Enter), open);
    world.intruder("another command", at("slash-menu").1);
    world.intruder("question", at("question").1);
    add(
        "open the models",
        world,
        Intent::OpenModels,
        vec![paste("/model"), key(SendRegionKey::Enter)],
    );
    let mut closing = vec![("models", "idle")];
    if has("models-queued", columns, "full", usage) {
        let mut world = World::new(at("queued"));
        let pasted = world.screen("pasted", with_draft(&at("queued").1, "/model"));
        let open = world.screen("list", listed("models-queued"));
        world.key(0, paste("/model"), pasted);
        world.key(pasted, key(SendRegionKey::Enter), open);
        world.intruder("question", at("question").1);
        add(
            "open the models beside a turn",
            world,
            Intent::OpenModels,
            vec![paste("/model"), key(SendRegionKey::Enter)],
        );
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
const SEEDS: u64 = 24;

/// Every width and mode with agy's usage row, and without it where the screens were recorded so.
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
}

#[test]
fn a_script_left_alone_types_exactly_its_keys_and_confirms() {
    every_case(|recognizers, case| {
        for seed in 0..SEEDS {
            let mut agy = Agy::new(&case.world, seed, 0, None);
            let mut script = Script::new(case.intent.clone());
            let outcome = drive(&mut script, recognizers, None, &mut agy);
            let steps = case.keys.len();
            assert_eq!(
                (outcome, script.steps()),
                (Outcome::Confirmed { steps }, steps),
                "{} seed {seed}",
                case.name
            );
            assert_eq!(agy.typed, case.keys, "{} seed {seed}", case.name);
        }
    });
}

#[test]
fn a_screen_changing_on_its_own_never_takes_a_key() {
    every_case(|recognizers, case| {
        for seed in 0..SEEDS {
            // Any key reaching an intruder fails the run inside the simulated agy.
            let mut agy = Agy::new(&case.world, seed, 25, None);
            let outcome = drive(
                &mut Script::new(case.intent.clone()),
                recognizers,
                None,
                &mut agy,
            );
            assert!(
                case.keys.starts_with(&agy.typed),
                "{} seed {seed}",
                case.name
            );
            match outcome {
                Outcome::Confirmed { steps } => {
                    assert_eq!(steps, agy.typed.len(), "{} seed {seed}", case.name);
                    assert!(steps >= case.settles, "{} seed {seed}", case.name);
                }
                Outcome::Refused { step, typed, .. } => {
                    assert_eq!(typed, agy.typed.len(), "{} seed {seed}", case.name);
                    assert!(
                        step == typed || step == typed + 1,
                        "{} seed {seed}",
                        case.name
                    );
                    assert!(typed < case.settles, "{} seed {seed}", case.name);
                }
                Outcome::Unknown { step, .. } => {
                    assert_eq!(step, agy.typed.len(), "{} seed {seed}", case.name);
                    // Any key of a mode switch can be the one that reaches the mode, and any
                    // key that clears a draft takes some of it.
                    if matches!(case.intent, Intent::Mode { .. } | Intent::ClearInput { .. }) {
                        assert!(step <= case.settles, "{} seed {seed}", case.name);
                    } else {
                        assert_eq!(step, case.settles, "{} seed {seed}", case.name);
                    }
                }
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
            let outcome = drive(
                &mut Script::new(case.intent.clone()),
                recognizers,
                None,
                &mut agy,
            );
            let typed = agy.typed.len();
            match outcome {
                // The person typed only once the intent was settled.
                Outcome::Confirmed { steps } => {
                    assert_eq!(steps, typed, "{} seed {seed}", case.name);
                    assert!(typed >= case.settles, "{} seed {seed}", case.name);
                }
                Outcome::Refused {
                    step,
                    typed: keys,
                    reason,
                } => {
                    assert_eq!(reason, Stop::PersonTyped, "{} seed {seed}", case.name);
                    assert_eq!(
                        (step, keys),
                        (typed + 1, typed),
                        "{} seed {seed}",
                        case.name
                    );
                }
                Outcome::Unknown { .. } => panic!("{} seed {seed}: {outcome:?}", case.name),
            }
            assert!(
                case.keys.starts_with(&agy.typed),
                "{} seed {seed}",
                case.name
            );
        }
    });
}

#[test]
fn an_unknown_screen_takes_no_key() {
    every_case(|recognizers, case| {
        let mut world = World::new(("picker".into(), picker(&case.world.screens[0].1)));
        world.intruders.clear();
        let mut agy = Agy::new(&world, 1, 0, None);
        let outcome = drive(
            &mut Script::new(case.intent.clone()),
            recognizers,
            None,
            &mut agy,
        );
        assert_eq!(
            outcome,
            Outcome::Refused {
                step: 1,
                typed: 0,
                reason: Stop::UnknownScreen
            },
            "{}",
            case.name
        );
        assert!(agy.typed.is_empty(), "{}", case.name);
    });
}

#[test]
fn a_settling_key_without_its_effect_is_never_typed_again() {
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    for (columns, mode, usage) in screens() {
        // agy ignores Enter: the box keeps the text.
        let mut world = World::new(named("idle", columns, mode, usage));
        let pasted = world.screen("pasted", named("draft", columns, mode, usage).1);
        world.key(0, paste(DRAFT), pasted);
        world.key(pasted, key(SendRegionKey::Enter), pasted);
        let mut agy = Agy::new(&world, 7, 0, None);
        let outcome = drive(
            &mut Script::new(Intent::Send { text: DRAFT.into() }),
            &recognizers,
            None,
            &mut agy,
        );
        assert_eq!(
            outcome,
            Outcome::Unknown {
                step: 2,
                reason: Stop::NoEffect
            }
        );
        assert_eq!(agy.typed, [paste(DRAFT), key(SendRegionKey::Enter)]);
        // agy knows no such conversation: it says so and stays in the one it has open.
        let mut world = World::new(named("idle", columns, mode, usage));
        let command = format!("/resume {EARLIER}");
        let idle = world.screens[0].1.clone();
        let typed = world.screen("typed", with_command(&idle, &command));
        world.key(0, paste(&command), typed);
        world.key(typed, key(SendRegionKey::Enter), 0);
        world
            .opens
            .push((0, Open::Conversation("the first".into())));
        let mut agy = Agy::new(&world, 7, 0, None);
        let resume = Intent::Resume {
            conversation: EARLIER.into(),
        };
        let outcome = drive(&mut Script::new(resume), &recognizers, None, &mut agy);
        assert_eq!(
            outcome,
            Outcome::Unknown {
                step: 2,
                reason: Stop::NoEffect
            }
        );
        assert_eq!(agy.typed, [paste(&command), key(SendRegionKey::Enter)]);
    }
}

/// agy leaves a conversation only while it is at rest, and only for another one.
#[test]
fn a_conversation_is_left_only_at_rest_and_for_another() {
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    let resume = Intent::Resume {
        conversation: EARLIER.into(),
    };
    let mut refusals = vec![
        (
            "idle-80-full",
            &resume,
            Open::Conversation(EARLIER.into()),
            Stop::StateChanged,
        ),
        (
            "idle-80-full",
            &Intent::NewConversation,
            Open::Untold,
            Stop::Unsupported,
        ),
    ];
    for intent in [
        &resume,
        &Intent::NewConversation,
        &Intent::OpenConversations,
    ] {
        let first = Open::Conversation("the first".into());
        refusals.push(("draft-80-full", intent, first.clone(), Stop::DraftPresent));
        // In the last a sub-agent works in the background while the prompt box is idle.
        for start in [
            "working-80-full",
            "queued-80-full",
            "subagent-working-120-full",
        ] {
            refusals.push((start, intent, first.clone(), Stop::TurnRunning));
        }
    }
    for (start, intent, open, reason) in refusals {
        let mut world = World::new((start.into(), recording(start)));
        world.opens.push((0, open));
        let mut agy = Agy::new(&world, 3, 0, None);
        let outcome = drive(
            &mut Script::new(intent.clone()),
            &recognizers,
            None,
            &mut agy,
        );
        let expected = Outcome::Refused {
            step: 1,
            typed: 0,
            reason,
        };
        assert_eq!(outcome, expected, "{intent:?} at {start}");
    }
}

#[test]
fn a_mode_agy_does_not_offer_ends_where_it_began() {
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    for (columns, mode, usage) in screens() {
        let world = ring(["idle", "accept-edits", "plan"], columns, mode, usage);
        let switch = |target, presses, reason| {
            let mut agy = Agy::new(&world, 3, 0, None);
            let intent = Intent::Mode { mode: target };
            let outcome = drive(&mut Script::new(intent), &recognizers, None, &mut agy);
            assert_eq!(
                outcome,
                Outcome::Refused {
                    step: presses + 1,
                    typed: presses,
                    reason
                },
                "{columns} {mode}"
            );
            assert_eq!(agy.typed, vec![key(SendRegionKey::ShiftTab); presses]);
            assert_eq!(agy.state, 0, "{columns} {mode}");
        };
        switch(Mode::Auto, 3, Stop::Unsupported);
        // Already there: the screen is not the one the person decided on.
        switch(Mode::Default, 0, Stop::StateChanged);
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
            let mut script = Script::new(intent);
            let outcome = drive(&mut script, &recognizers, None, &mut agy);
            assert_eq!(agy.typed, [key(first)], "{columns} {mode}");
            (outcome, script.steps())
        };
        let refused = |reason| Outcome::Refused {
            step: 1,
            typed: 1,
            reason,
        };
        // The mark skips a model, stays, or leaves the list.
        let skipped = marking(&family, "Sample 4 Argon", 1);
        for (shown, reason) in [
            (skipped, Stop::StateChanged),
            (family.clone(), Stop::NoEffect),
            (idle.clone(), Stop::StateChanged),
        ] {
            let (outcome, steps) = choose(&family, None, SendRegionKey::Down, shown);
            assert_eq!((outcome, steps), (refused(reason), 3), "{columns} {mode}");
        }
        let wrapped = marking(&custom, "example/model-pro-02", 0);
        let (outcome, _) = choose(&custom, None, SendRegionKey::Up, wrapped);
        assert_eq!(outcome, refused(Stop::StateChanged), "{columns} {mode}");
        // The list closed on Enter, and the footer names another model than the one chosen.
        let other = with_model(&idle, "Sample 3.8 Flash · low");
        let (outcome, steps) = choose(&family, None, SendRegionKey::Enter, other);
        let unseen = Outcome::Unknown {
            step: 1,
            reason: Stop::NoEffect,
        };
        assert_eq!((outcome, steps), (unseen, 1), "{columns} {mode}");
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
                let surface = Surface::Main(Main {
                    mode: from,
                    ..main.clone()
                });
                let next = Script::new(Intent::Mode { mode: to }).next(Some(&surface));
                let waits = Next::Done(Outcome::Refused {
                    step: 1,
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
        let outcome = drive(
            &mut Script::new(Intent::Mode { mode: Mode::Plan }),
            &recognizers,
            None,
            &mut agy,
        );
        assert_eq!(
            outcome,
            Outcome::Refused {
                step: 2,
                typed: 1,
                reason: Stop::PersonTyped
            },
            "{columns} {mode}"
        );
        let left = agy.shown();
        let told = |capture: &Capture| match interface(&recognizers, &screen(capture), None) {
            AgentInterface::Read {
                surface: AgentInterfaceSurface::Main { mode, .. },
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

#[test]
fn a_request_below_the_screen_is_left_to_the_terminal() {
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    for columns in [48, 80] {
        for usage in [false, true] {
            if !has("subagent", columns, "full", usage) {
                continue;
            }
            let mut world = World::new(named("subagent", columns, "full", usage));
            let call = requested(&world.screens[0].1);
            let page = world.screen("its page", named("page-folded", columns, "full", usage).1);
            world.key(0, key(SendRegionKey::AltJ), page);
            let mut agy = Agy::new(&world, 5, 0, None);
            let outcome = drive(
                &mut Script::new(Intent::Deny {
                    name: "self".into(),
                    call,
                }),
                &recognizers,
                None,
                &mut agy,
            );
            assert_eq!(
                outcome,
                Outcome::Refused {
                    step: 2,
                    typed: 1,
                    reason: Stop::UnknownScreen
                }
            );
        }
    }
}

#[test]
fn an_intent_the_screen_does_not_match_takes_no_key() {
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    let refused = |start: Capture, intent: Intent, reason: Stop| {
        let world = World::new(("start".into(), start));
        let mut agy = Agy::new(&world, 3, 0, None);
        let mut script = Script::new(intent.clone());
        let outcome = drive(&mut script, &recognizers, None, &mut agy);
        let expected = Outcome::Refused {
            step: 1,
            typed: 0,
            reason,
        };
        assert_eq!(outcome, expected, "{intent:?}");
        assert!(agy.typed.is_empty(), "{intent:?}");
    };
    // The form went on to its next question.
    refused(
        recording("usage-form-middle-120-full"),
        Intent::Answer {
            question: "Which season do you prefer?".into(),
            number: 2,
            label: "Autumn".into(),
        },
        Stop::StateChanged,
    );
    refused(
        recording("command-80-normal"),
        Intent::Choose {
            kind: DialogKind::Command,
            subject: vec!["echo maple".into()],
            number: 1,
            label: "Yes, run command".into(),
        },
        Stop::StateChanged,
    );
    refused(
        recording("question-80-full"),
        Intent::Answer {
            question: "Which color do you prefer?".into(),
            number: 3,
            label: "Write-in...".into(),
        },
        Stop::StateChanged,
    );
    // One row fewer than the question needs with its answer field open, where no side question
    // above it closes for the answer either.
    let mut low = recording("question-low-80-full");
    low.rows.remove(0);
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
    refused(
        recording("draft-200-full"),
        Intent::Send {
            text: "another message".into(),
        },
        Stop::DraftPresent,
    );
    refused(
        recording("idle-200-normal"),
        Intent::Send {
            text: "/compact".into(),
        },
        Stop::Unsupported,
    );
    refused(
        recording("working-80-normal"),
        Intent::Compact,
        Stop::TurnRunning,
    );
    refused(
        recording("subagent-80-full"),
        Intent::Mode {
            mode: Mode::AcceptEdits,
        },
        Stop::TurnRunning,
    );
    refused(
        recording("usage-draft-120-full"),
        Intent::Compact,
        Stop::DraftPresent,
    );
    refused(
        recording("usage-stop-line-120-full"),
        Intent::Send {
            text: "another message".into(),
        },
        Stop::DraftPresent,
    );
    // agy's open list of models takes every key, and gives way only to a choice or a close.
    let list = || recording("models-family-80-full");
    for intent in [
        Intent::Send {
            text: "another message".into(),
        },
        Intent::Stop,
        Intent::Compact,
        Intent::OpenModels,
        Intent::Mode { mode: Mode::Plan },
    ] {
        refused(list(), intent, Stop::StateChanged);
    }
    let choose = |label: &str, effort: Option<&str>| Intent::ChooseModel {
        label: label.into(),
        effort: effort.map(str::to_owned),
    };
    refused(
        recording("idle-80-full"),
        choose("Sample 4 Argon", None),
        Stop::StateChanged,
    );
    refused(
        recording("idle-80-full"),
        Intent::CloseModels,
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
    refused(low, choose("Sample 3.1 Pro", None), Stop::Unsupported);
    refused(
        recording("subagent-80-full"),
        Intent::OpenModels,
        Stop::TurnRunning,
    );
    refused(
        recording("usage-draft-120-full"),
        Intent::OpenModels,
        Stop::DraftPresent,
    );
    // With a message waiting, agy's footer names no key that cancels the turn.
    refused(recording("queued-80-full"), Intent::Stop, Stop::Unsupported);
    refused(recording("idle-80-full"), Intent::Stop, Stop::StateChanged);
    // A side question closes for a stop only where the stop can follow, and only where no
    // sub-agent's request could take the key.
    let side = |name: &str| with_side(&recording(name), "Name a fruit that is yellow.", true);
    refused(side("queued-80-full"), Intent::Stop, Stop::Unsupported);
    refused(side("idle-80-full"), Intent::Stop, Stop::StateChanged);
    refused(
        recording("idle-80-full"),
        Intent::CloseSideQuestion,
        Stop::StateChanged,
    );
    refused(
        side("subagent-80-full"),
        Intent::CloseSideQuestion,
        Stop::TurnRunning,
    );
    refused(
        recording("usage-idle-80-full"),
        Intent::Stop,
        Stop::StateChanged,
    );
    // agy drew the request without what the tool is to do.
    for intent in [
        Intent::Approve {
            name: "self".into(),
            call: "RunCommand()".into(),
        },
        Intent::Deny {
            name: "self".into(),
            call: "RunCommand()".into(),
        },
    ] {
        refused(
            recording("subagent-unnamed-120-full"),
            intent,
            Stop::Unsupported,
        );
    }
    refused(
        recording("trust-120-full"),
        Intent::Choose {
            kind: DialogKind::Trust,
            subject: vec!["anything".into()],
            number: 1,
            label: "Yes, I trust this folder".into(),
        },
        Stop::Unsupported,
    );
    // A draft other than the one the person saw, one shown only in part, one with the cursor
    // inside it, one beside a sub-agent's request, and none at all.
    let clear = |text: &str| Intent::ClearInput { text: text.into() };
    let idle = recording("idle-80-full");
    refused(
        with_draft(&idle, "another draft"),
        clear(DRAFT),
        Stop::StateChanged,
    );
    let long = recording("draft-long-80-full");
    let shown = match main_screen(&recognizers, &long).composer {
        Composer::Draft(draft) => draft.rows.join("\n"),
        other => panic!("reads {other:?}"),
    };
    refused(long, clear(&shown), Stop::StateChanged);
    let mut inside = with_draft(&idle, DRAFT);
    inside.cursor = inside.cursor.map(|(column, row)| (column - 5, row));
    refused(inside, clear(DRAFT), Stop::Unsupported);
    refused(
        with_draft(&recording("subagent-80-full"), DRAFT),
        clear(DRAFT),
        Stop::TurnRunning,
    );
    refused(idle.clone(), clear(DRAFT), Stop::StateChanged);
    // Only a page that names Esc for going back is left, and only with it.
    refused(idle, Intent::ClosePage, Stop::StateChanged);
    refused(
        recording("page-request-80-full"),
        Intent::ClosePage,
        Stop::Unsupported,
    );
    let low = || recording("conversations-low-80-full");
    refused(low(), Intent::ClosePage, Stop::Unsupported);
    // A page of agy's own whose hint names another key for closing it.
    let mut other = recording("own-mcp-80-full");
    let hint = other
        .rows
        .iter()
        .position(|row| row.starts_with("Keyboard: "))
        .expect("hint");
    other.rows[hint] = other.rows[hint].replace("esc Exit", "q Exit");
    refused(other, Intent::ClosePage, Stop::Unsupported);
    refused(
        low(),
        Intent::Resume {
            conversation: EARLIER.into(),
        },
        Stop::Unsupported,
    );
}

/// A draft that stands in the way of an intent is named as the prompt box draws it, a `/` alone
/// that opens the command menu too.
#[test]
fn a_draft_in_the_way_is_named_as_drawn() {
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    let idle = recording("idle-80-full");
    let lines = ["first line of a draft", "second line"];
    for (start, drawn) in [
        (with_draft(&idle, "/"), vec!["/"]),
        (recording("slash-menu-80-full"), vec!["/compact"]),
        (with_rows(&idle, &lines), lines.to_vec()),
    ] {
        let world = World::new(("start".into(), start));
        let mut agy = Agy::new(&world, 3, 0, None);
        let mut script = Script::new(Intent::Send { text: DRAFT.into() });
        let outcome = drive(&mut script, &recognizers, None, &mut agy);
        let expected = Outcome::Refused {
            step: 1,
            typed: 0,
            reason: Stop::DraftPresent,
        };
        assert_eq!(outcome, expected, "{drawn:?}");
        let named = script
            .draft()
            .map(|draft| (draft.above, draft.rows.clone()));
        assert_eq!(
            named,
            Some((0, drawn.iter().map(|row| (*row).to_owned()).collect()))
        );
        assert!(agy.typed.is_empty(), "{drawn:?}");
    }
}

/// The key that leaves agy's list of earlier conversations goes in once. A search the list does
/// not draw takes it and leaves the list open, and another key could reach the prompt box.
#[test]
fn a_list_that_stays_open_takes_one_key() {
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    let mut world = World::new(("list".into(), recording("conversations-none-80-full")));
    world.key(0, key(SendRegionKey::Escape), 0);
    world
        .opens
        .push((0, Open::Conversation("the first".into())));
    for (intent, expected) in [
        (
            Intent::ClosePage,
            Outcome::Unknown {
                step: 1,
                reason: Stop::NoEffect,
            },
        ),
        (
            Intent::Resume {
                conversation: EARLIER.into(),
            },
            Outcome::Refused {
                step: 1,
                typed: 1,
                reason: Stop::NoEffect,
            },
        ),
    ] {
        let mut agy = Agy::new(&world, 5, 0, None);
        let outcome = drive(
            &mut Script::new(intent.clone()),
            &recognizers,
            None,
            &mut agy,
        );
        assert_eq!(outcome, expected, "{intent:?}");
        assert_eq!(agy.typed, [key(SendRegionKey::Escape)], "{intent:?}");
    }
    // So does a page of agy's own, such as its settings, where Esc clears a search first.
    let mut world = World::new(("page".into(), recording("own-config-120-normal")));
    world.key(0, key(SendRegionKey::Escape), 0);
    let mut agy = Agy::new(&world, 5, 0, None);
    let outcome = drive(
        &mut Script::new(Intent::ClosePage),
        &recognizers,
        None,
        &mut agy,
    );
    let expected = Outcome::Unknown {
        step: 1,
        reason: Stop::NoEffect,
    };
    assert_eq!(outcome, expected);
    assert_eq!(agy.typed, [key(SendRegionKey::Escape)]);
}

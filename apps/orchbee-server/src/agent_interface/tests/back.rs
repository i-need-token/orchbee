//! The way back to one of the person's messages, against a simulated agy that draws its transcript
//! mode or its list of the messages as agy 1.6.2 does. What goes back does not come back, so on many
//! seeded conversations, with messages that read alike, are taller than the window or cut in the
//! list, and screens that show late, exactly the message chosen and what came after it may go, or
//! nothing at all.
use std::ops::Range;

use orchbee_capability_node_protocol::SendRegionKey;
use orchbee_terminal_protocol::TerminalTextStyle;

use super::super::{
    Capture, Intent, Open, Outcome, Recognizers, Room, Script, StepKey, Stop, Target, Terminal,
    Typed, drive,
};
use super::scripts::Rng;

const COLUMNS: usize = 100;
/// How the marked message of the transcript mode is drawn.
const MARKED: TerminalTextStyle = TerminalTextStyle {
    foreground: 0x0300_000f,
    background: 0x0300_0004,
    underline_color: 0x0100_0000,
    flags: 0,
    underline: 0,
};
/// For how many reads the Host refuses a key where the last one changed nothing on the screen.
const REFUSED: u32 = 50;
/// How many of its rows the list shows, and the cells it cuts a message at.
const LISTED: usize = 5;
const CELLS: usize = 40;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Showing {
    Box,
    Armed,
    /// The marked message, by its place.
    Transcript(Option<usize>),
    /// The marked row, by its place; the one after the last message is where agy is now.
    List(usize),
}

struct Agy {
    full: bool,
    height: usize,
    messages: Vec<String>,
    draft: String,
    showing: Showing,
    /// What the screen still shows, and for how many reads.
    late: Option<(Capture, u64)>,
    revision: u64,
    typed_revision: Option<u64>,
    rng: Rng,
    ticks: u32,
}

impl Agy {
    /// The rows of the conversation, and which of them the message `marked` takes.
    fn conversation(&self, marked: Option<usize>) -> (Vec<String>, Range<usize>) {
        let mut rows = Vec::new();
        let mut taken = 0..0;
        for (at, message) in self.messages.iter().enumerate() {
            rows.push("─".repeat(COLUMNS));
            let first = rows.len();
            for (line, text) in message.split('\n').enumerate() {
                let start = if line == 0 { "> " } else { "  " };
                rows.push(format!("{start}{text}").trim_end().to_owned());
            }
            if marked == Some(at) {
                taken = first..rows.len();
            }
            rows.extend(["", "  ok", ""].map(str::to_owned));
        }
        (rows, taken)
    }

    fn draw(&self) -> Capture {
        let rule = "─".repeat(COLUMNS);
        let marked = match self.showing {
            Showing::Transcript(marked) => marked,
            _ => None,
        };
        let (all, taken) = self.conversation(marked);
        let mut under = vec![
            rule.clone(),
            format!("> {}", self.draft).trim_end().to_owned(),
            rule,
        ];
        under.extend(match self.showing {
            Showing::Box => vec!["? for shortcuts".to_owned()],
            Showing::Armed if self.full => vec![
                "  press esc again to browse or rewind".to_owned(),
                "? for shortcuts".to_owned(),
            ],
            Showing::Armed => vec![
                "  press esc again to rewind".to_owned(),
                "? for shortcuts".to_owned(),
            ],
            // The lines it counts are put in below.
            Showing::Transcript(_) => vec![String::new(), "? for shortcuts".to_owned()],
            Showing::List(marked) => self.list(marked),
        });
        let room = self.height - under.len();
        let end = all.len();
        let first = if taken.is_empty() || taken.start >= end.saturating_sub(room) {
            end.saturating_sub(room)
        } else {
            taken.start - 1
        };
        let mut rows: Vec<String> = all[first..(first + room).min(end)].to_vec();
        let mut looks = vec![Vec::new(); self.height];
        for row in taken.filter(|row| (first..first + room).contains(row)) {
            if !all[row].is_empty() {
                looks[row - first].push((0..all[row].chars().count(), MARKED));
            }
        }
        rows.resize(room, String::new());
        if matches!(self.showing, Showing::Transcript(_)) {
            under[3] = format!(
                "  transcript · ({}–{} of {end} lines)  [ ] prompts · r rewind · esc close",
                first + 1,
                (first + room).min(end)
            );
        }
        let row = u16::try_from(room + 1).expect("row");
        let column = u16::try_from(self.draft.len() + 2).expect("column");
        // agy hides it while a page stands under the box.
        let boxed = matches!(self.showing, Showing::Box | Showing::Armed);
        rows.extend(under);
        Capture {
            generation: 1,
            revision: self.revision,
            columns: u16::try_from(COLUMNS).expect("columns"),
            rows,
            looks,
            cursor: boxed.then_some((column, row)),
        }
    }

    fn list(&self, marked: usize) -> Vec<String> {
        let total = self.messages.len() + 1;
        let first = marked.saturating_sub(LISTED - 1);
        let last = (first + LISTED).min(total);
        let mut rows = vec![
            "Rewind Conversation (chat only)".to_owned(),
            "Workspace and artifact files are left untouched.".to_owned(),
            String::new(),
        ];
        for at in first..last {
            let mark = if at == marked { "> " } else { "  " };
            let Some(message) = self.messages.get(at) else {
                rows.push(format!("{mark}(current)"));
                continue;
            };
            let line = message.replace('\n', " ");
            let shown: String = line.chars().take(CELLS).collect();
            let cut = if shown == line { "" } else { "..." };
            rows.extend([
                format!("{mark}{shown}{cut}"),
                "    (5m ago)".to_owned(),
                String::new(),
            ]);
        }
        rows.push(format!("  [{}-{last} of {total} items]", first + 1));
        rows.push("Keyboard: ↑/↓ Navigate  enter Select  esc Cancel".to_owned());
        rows
    }

    /// Goes back to before the message at `at`.
    fn rewind(&mut self, at: usize) -> Showing {
        // The box shows the message in one row here.
        self.draft = self.messages[at]
            .replace('\n', " ")
            .chars()
            .take(60)
            .collect();
        self.messages.truncate(at);
        Showing::Box
    }
}

impl Terminal for Agy {
    fn read(&mut self) -> Result<Option<Capture>, Stop> {
        Ok(Some(match &mut self.late {
            Some((shown, left)) if *left > 0 => {
                *left -= 1;
                shown.clone()
            }
            _ => {
                self.late = None;
                self.draw()
            }
        }))
    }

    fn press(&mut self, key: &StepKey, capture: &Capture, rows: Range<usize>) -> Typed {
        let now = self.draw();
        if now.rows.get(rows.clone()) != capture.rows.get(rows)
            || (self.ticks < REFUSED
                && (self.typed_revision).is_some_and(|typed| typed >= capture.revision))
        {
            return Typed::Changed;
        }
        let bracket = SendRegionKey::character('[').expect("a key of the gate's");
        let back = SendRegionKey::character('r').expect("a key of the gate's");
        let StepKey::Key(key) = *key else {
            panic!("{key:?} on {:?}", self.showing)
        };
        let last = self.messages.len() - 1;
        let next = match (self.showing, key) {
            (Showing::Box, SendRegionKey::Escape) => Showing::Armed,
            (Showing::Armed, SendRegionKey::Escape) if self.full => Showing::Transcript(None),
            (Showing::Armed, SendRegionKey::Escape) => Showing::List(last + 1),
            (Showing::Transcript(_) | Showing::List(_), SendRegionKey::Escape) => Showing::Box,
            (Showing::Transcript(None), key) if key == back => Showing::Transcript(Some(last)),
            (Showing::Transcript(Some(at)), key) if key == back => self.rewind(at),
            (Showing::Transcript(Some(at)), key) if key == bracket => {
                Showing::Transcript(Some(at.saturating_sub(1)))
            }
            (Showing::List(at), SendRegionKey::Up) => Showing::List(at.saturating_sub(1)),
            (Showing::List(at), SendRegionKey::Enter) if at <= last => self.rewind(at),
            (showing, key) => panic!("{key:?} on {showing:?}"),
        };
        self.typed_revision = Some(self.revision);
        if next != self.showing {
            self.late = Some((now, self.rng.below(4)));
            self.revision += 1;
        }
        self.showing = next;
        self.ticks = 0;
        Typed::Written
    }

    fn inputs(&self) -> usize {
        0
    }

    fn quiet(&mut self) -> bool {
        false
    }

    fn open(&mut self, _wanted: Option<&str>) -> Open {
        Open::Untold
    }

    fn pause(&mut self) -> bool {
        self.ticks += 1;
        self.ticks < 80
    }
}

#[test]
fn only_the_message_chosen_and_what_came_after_it_go() {
    let recognizers = Recognizers::bundled().expect("recognizers");
    let start = "the same beginning of two messages, which the list";
    let tall = (0..40)
        .map(|line| format!("line {line}"))
        .collect::<Vec<_>>();
    let pool = [
        "go on".to_owned(),
        "go on with that".to_owned(),
        "two\n\nparts".to_owned(),
        "改一下标题".to_owned(),
        format!("{start} cuts"),
        format!("{start} shows as one"),
        tall.join("\n"),
        format!("{}\nother end", tall.join("\n")),
    ];
    let mut went = 0;
    for seed in 0..600_u64 {
        let mut rng = Rng::new(seed);
        let mut pick = |bound: usize| {
            usize::try_from(rng.below(u64::try_from(bound).expect("bound"))).expect("pick")
        };
        // Some go back by hundreds of messages.
        let far = seed % 100 == 0;
        let count = if far { 260 } else { pick(9) + 1 };
        let messages: Vec<String> = (0..count).map(|_| pool[pick(pool.len())].clone()).collect();
        let chosen = pick(if far { 40 } else { count });
        // Once in a while the conversation agy has open does not hold the message.
        let gone = pick(8) == 0;
        let text = if gone {
            "not there"
        } else {
            messages[chosen].as_str()
        };
        let same = messages[chosen + 1..]
            .iter()
            .filter(|later| later.as_str() == text)
            .count();
        let whole = pick(4) > 0;
        let target = Target {
            text: if whole {
                text.to_owned()
            } else {
                text.chars().take(30).collect()
            },
            whole,
            later: count - 1 - chosen,
            same,
        };
        let mut agy = Agy {
            full: pick(2) == 0,
            height: 30,
            messages: messages.clone(),
            draft: String::new(),
            showing: Showing::Box,
            late: None,
            revision: 1,
            typed_revision: None,
            rng: Rng::new(seed + 1),
            ticks: 0,
        };
        let room = Room::Make { known: Vec::new() };
        let mut script = Script::new(Intent::GoBack { target }, room);
        let outcome = drive(&mut script, &recognizers, None, &mut agy);
        if outcome == Outcome::Confirmed {
            assert!(!gone, "seed {seed}");
            went += 1;
            assert_eq!(agy.messages, messages[..chosen], "seed {seed}");
        } else {
            assert!(gone, "seed {seed}: {outcome:?}");
            assert_eq!(agy.messages, messages, "seed {seed}: {outcome:?}");
        }
        assert_eq!(agy.showing, Showing::Box, "seed {seed}: {outcome:?}");
    }
    assert!(went > 400, "{went}");
}

//! What a person asks for through agy's prompt box, against a simulated agy that does with each key
//! what agy 1.6.1 was recorded doing, and draws itself as it was recorded: whatever it shows as the
//! person asks, a message reaches it once and whole, a command runs once, a stop ends the turn, and
//! no text of the person's is lost on the way. It takes its keys late, turns its spinner, opens its
//! menus a moment after the text that opens them, and on some runs loses a key, ends its turn, asks
//! a question of its own or has a person typing into it.
use std::collections::VecDeque;
use std::ops::Range;

use orchbee_capability_node_protocol::SendRegionKey;

use super::super::{
    Capture, Intent, Mode, Open, Outcome, Recognizers, Room, SHELL, Script, StepKey, Stop,
    Terminal, ToldSettings, Typed, drive,
};
use super::agent_view::{Keys, viewed};
use super::screens::MODEL;
use super::scripts::Rng;
use super::{EARLIER, recording, screen};

const COLUMNS: u16 = 120;
const ROWS: usize = 40;
/// How many rows of a draft the prompt box shows at most.
const SHOWN: usize = 12;
/// How many reads the Host holds the next key back after one that changed nothing.
const HELD: u64 = 50;
const SPINNER: [char; 8] = ['⣾', '⣽', '⣻', '⢿', '⡿', '⣟', '⣯', '⣷'];

/// The modes of an agy without a sandbox, in the order its mode key goes round them, and how the
/// empty box names those it names.
const MODES: [Mode; 3] = [Mode::Default, Mode::AcceptEdits, Mode::Plan];
const ACCEPT_EDITS: &str = "Accept-edits mode: file edits auto-approved (shift+tab to cycle)";
const PLAN: &str = "Plan mode: research & plan only (shift+tab to cycle)";

/// The rows of a status line of the person's own.
const LINE: &[&str] = &["main, 3 files changed", "  12% used"];

const DRAFT: &str = "a short draft about the harbor";
const WAITING: &str = "then say the word done";
const ASKED: &str = "Name a fruit that is yellow.";

/// The commands the simulated agy knows, and what each says in its menu.
const COMMANDS: [(&str, &str); 10] = [
    (
        "/btw",
        "Ask a side question without interrupting the main conversation",
    ),
    ("/clear", "Clear conversation and start a new one"),
    ("/compact", "Compact the conversation now"),
    ("/config", "Open the settings"),
    ("/copy", "Copy the last response to the clipboard"),
    ("/effort", "Set how much the model thinks"),
    ("/exit", "Exit the CLI"),
    (
        "/model",
        "Set a model, or run a single prompt on another model",
    ),
    ("/resume", "Browse and resume past conversations"),
    ("/tasks", "Manage background tasks"),
];

/// A menu that completes the draft.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Menu {
    Command,
    File,
}

/// What agy shows in the prompt box's place or under it.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Over {
    /// Its settings, with a search that Esc clears first.
    Settings {
        searched: bool,
    },
    Conversations,
    Models,
    Tasks,
    /// The files to review, and once they are left with some undecided, whether the focus stands on
    /// the button that submits what was decided.
    Reviews {
        submits: Option<bool>,
    },
    Survey,
    Question,
    Command,
}

/// agy's Vim editing: whether its box is in Insert mode, and whether every send goes back there.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
struct Vim {
    inserts: bool,
    first: bool,
}

/// A background task: when it started, its command and whether it still runs.
type Task = (&'static str, &'static str, bool);

#[derive(Clone, Debug)]
struct Agy {
    text: String,
    /// The box takes a command for the shell, and shows its sign in the place of its usual one.
    shell: bool,
    /// How much of the text is one long paste, which agy draws as a mark.
    folded: usize,
    /// The cursor stands after the text, or this many rows further up, where the box shows the rows
    /// from `top` on.
    end: bool,
    up: usize,
    top: usize,
    /// The command the box says agy does not know.
    refused: Option<String>,
    menu: Option<Menu>,
    /// How many reads until the menu opens that the text asks for.
    opening: Option<u64>,
    busy: bool,
    /// What waits, a command for the shell with its sign.
    queued: Vec<String>,
    side: Option<bool>,
    over: Option<Over>,
    tasks: Vec<Task>,
    /// Each file on the list of those to review, and what is decided there.
    reviews: Vec<(&'static str, Option<bool>)>,
    /// What agy took of it.
    reviewed: Vec<(&'static str, bool)>,
    marked: usize,
    said: Option<(String, &'static str)>,
    /// The person deleted the conversation it is in, and how many messages it could not send there.
    deleted: bool,
    unsent: usize,
    conversation: String,
    /// Another agy has the earlier conversation open, and whether agy says so once it is there, which
    /// `said_so` tells.
    taken: Option<bool>,
    said_so: bool,
    /// The box edits like Vim.
    vim: Option<Vim>,
    /// The text before the letter went into it that begins Vim's Insert mode.
    spare: Option<String>,
    /// The mode it works in, whether the empty box names it, and the one it told last.
    mode: Mode,
    names: bool,
    told: Option<Mode>,
    /// Esc at rest has armed a rewind.
    armed: bool,
    /// The rows of the person's own status line, which stand in the footer's place.
    line: &'static [&'static str],
    /// Its Agent View is open, beside the conversation or over it.
    view: Option<(Keys, bool)>,
    /// agy ends, and prints how to go on.
    ended: bool,
    /// What agy got: the messages, the commands it ran, and the texts it lost.
    sent: Vec<String>,
    ran: Vec<String>,
    lost: Vec<String>,
}

impl Agy {
    fn idle() -> Self {
        Self {
            text: String::new(),
            shell: false,
            folded: 0,
            end: true,
            up: 0,
            top: 0,
            refused: None,
            menu: None,
            opening: None,
            busy: false,
            queued: Vec::new(),
            side: None,
            over: None,
            tasks: Vec::new(),
            reviews: Vec::new(),
            reviewed: Vec::new(),
            marked: 0,
            said: None,
            deleted: false,
            unsent: 0,
            conversation: "the first".to_owned(),
            taken: None,
            said_so: false,
            vim: None,
            spare: None,
            mode: Mode::Default,
            names: false,
            told: None,
            armed: false,
            line: &[],
            view: None,
            ended: false,
            sent: Vec::new(),
            ran: Vec::new(),
            lost: Vec::new(),
        }
    }

    /// The menu the text asks for.
    fn asks(&self) -> Option<Menu> {
        if self.folded > 0 || self.refused.is_some() || self.shell {
            None
        } else if self.text.starts_with('/') && !self.text.contains([' ', '\n']) {
            Some(Menu::Command)
        } else {
            let word = self.text.rsplit([' ', '\n']).next().unwrap_or_default();
            word.starts_with('@').then_some(Menu::File)
        }
    }

    /// The box's text changed: its menu opens after `late` reads.
    fn changed(&mut self, late: u64) {
        self.up = 0;
        self.menu = None;
        self.names = false;
        self.opening = self.asks().map(|_| late);
    }

    /// The person's letter, which a page, a request or the list of conversations takes for itself,
    /// and which is none in Normal mode.
    fn letter(&mut self, late: u64) {
        let listed = (self.view).is_some_and(|(keys, _)| keys == Keys::List);
        let types = (self.shell || self.vim.is_none_or(|vim| vim.inserts)) && !listed;
        if self.over.is_none() && self.refused.is_none() && types {
            self.text.push('x');
            self.end = true;
            self.changed(late);
        }
    }

    fn receive(&mut self, text: String) {
        let commands = (self.queued.iter())
            .take_while(|text| text.starts_with(SHELL))
            .count();
        if text.starts_with(SHELL) {
            if self.busy {
                // It goes before the messages.
                self.queued.insert(commands, text);
            } else {
                self.ran.push(text);
            }
        } else if self.deleted {
            self.unsent += 1;
        } else if self.busy {
            self.queued.push(text);
        } else {
            self.sent.push(text);
            self.busy = true;
        }
    }

    /// Puts everything that waits back into the box, as one command where one is among it.
    fn take_back(&mut self) {
        self.shell = self.queued.iter().any(|text| text.starts_with(SHELL));
        let texts: Vec<String> = (self.queued.drain(..))
            .map(|text| text.strip_prefix(SHELL).unwrap_or(&text).to_owned())
            .collect();
        self.text = texts.join("\n");
    }

    /// One press of the key that empties the cursor's line, or joins an empty one to the one above.
    fn clear_line(&mut self) {
        if self.refused.take().is_some() || self.folded > 0 {
            self.text.clear();
            self.folded = 0;
        } else if self.text.ends_with('\n') {
            self.text.pop();
        } else {
            let line = self.text.rfind('\n').map_or(0, |at| at + 1);
            self.text.truncate(line);
        }
    }

    fn enter(&mut self) {
        if self.menu != Some(Menu::File) && self.text.ends_with('\\') {
            // It begins another line in the backslash's place.
            self.text.pop();
            self.text.push('\n');
            return;
        }
        if self.shell {
            assert!(!self.text.is_empty(), "Enter would only leave the mode");
            let command = format!("{SHELL}{}", std::mem::take(&mut self.text).trim_end());
            (self.shell, self.folded) = (false, 0);
            self.insert(true);
            return self.receive(command);
        }
        assert!(
            !self.text.starts_with(SHELL),
            "the model would get the command"
        );
        if self.menu == Some(Menu::File) {
            // It completes the word the menu is for, and sends nothing.
            self.text.push_str("-the-first-match ");
            self.menu = None;
            return;
        }
        let command = self.command();
        let text = std::mem::take(&mut self.text);
        // It keeps no blank and no line break after a message.
        let text = text.trim_end().to_owned();
        self.menu = None;
        self.opening = None;
        assert!(
            !text.is_empty() && self.refused.is_none(),
            "Enter in an empty box"
        );
        self.folded = 0;
        match command {
            Some((_, false)) => self.refused = Some(text),
            Some((name, true)) => {
                self.insert(false);
                self.run(&name, text);
            }
            None => {
                self.insert(self.vim.is_some_and(|vim| vim.first));
                self.receive(text);
            }
        }
    }

    /// The command the text runs, or would with a name agy knows, and whether it knows this one.
    fn command(&self) -> Option<(String, bool)> {
        let name = self.text.split([' ', '\n']).next().unwrap_or_default();
        let known = COMMANDS.iter().any(|(command, _)| *command == name);
        (known || (name.starts_with('/') && name == self.text)).then(|| (name.to_owned(), known))
    }

    fn run(&mut self, name: &str, line: String) {
        let argument = line
            .split_once(' ')
            .map(|(_, argument)| argument.to_owned());
        match name {
            "/compact" if self.busy => self.queued.push(line.clone()),
            "/compact" => self.busy = true,
            "/clear" => "another".clone_into(&mut self.conversation),
            "/resume" => match argument {
                Some(conversation) => {
                    self.conversation = conversation;
                    self.said_so = self.taken == Some(true);
                }
                None => self.over = Some(Over::Conversations),
            },
            "/config" => self.over = Some(Over::Settings { searched: false }),
            "/model" => self.over = Some(Over::Models),
            "/tasks" => {
                self.over = Some(Over::Tasks);
                self.marked = 0;
            }
            "/btw" => self.side = Some(false),
            "/exit" => self.ended = true,
            // agy echoes this one without what followed it.
            "/effort" => self.said = Some((name.to_owned(), "Effort set to high.")),
            _ => self.said = Some((line.clone(), "Copied last response to clipboard.")),
        }
        self.ran.push(line);
    }

    fn escape(&mut self) {
        match self.over {
            Some(Over::Settings { searched: true }) => {
                self.over = Some(Over::Settings { searched: false });
            }
            // It cancels the turn with the dialog, and skips the question.
            Some(Over::Command) => {
                self.over = None;
                self.busy = false;
            }
            Some(Over::Reviews { submits: None })
                if self.reviews.iter().any(|(_, answer)| answer.is_some()) =>
            {
                self.over = Some(Over::Reviews {
                    submits: Some(true),
                });
            }
            Some(Over::Reviews { .. }) => {
                self.reviews
                    .iter_mut()
                    .for_each(|(_, answer)| *answer = None);
                self.over = None;
            }
            Some(_) => self.over = None,
            None if self.menu.is_some() => self.menu = None,
            None if self.side.is_some() => self.side = None,
            None if !self.queued.is_empty() => {
                if !self.text.is_empty() {
                    self.lost.push(std::mem::take(&mut self.text));
                }
                self.take_back();
                self.busy = false;
                self.end = true;
            }
            None if self.busy => self.busy = false,
            None if self.shell => {
                self.shell = false;
                self.lost.push(std::mem::take(&mut self.text));
            }
            None if !self.text.is_empty() => {}
            // Where no footer names Vim's mode, the script may have to try the key.
            None if !self.line.is_empty() && !self.armed => self.armed = true,
            None => panic!("Esc at rest, which would arm a rewind or begin one"),
        }
    }

    /// Presses the key of a page with choices.
    fn pick(&mut self, over: Over, key: SendRegionKey, times: usize) {
        let last = match over {
            Over::Tasks => self.tasks.len(),
            _ => self.reviews.len(),
        }
        .saturating_sub(1);
        let letter = |letter| SendRegionKey::character(letter) == Some(key);
        match (over, key) {
            (_, SendRegionKey::Down) => self.marked = (self.marked + times).min(last),
            (_, SendRegionKey::Up) => self.marked = self.marked.saturating_sub(times),
            (Over::Tasks, _) if letter('k') => self.tasks[self.marked].2 = false,
            (Over::Reviews { submits: None }, _) if letter('y') || letter('n') => {
                self.reviews[self.marked].1 = Some(letter('y'));
                match self.reviews.iter().position(|(_, answer)| answer.is_none()) {
                    Some(next) => self.marked = next,
                    None => self.submit(),
                }
            }
            (
                Over::Reviews {
                    submits: Some(true),
                },
                SendRegionKey::Enter,
            ) => self.submit(),
            (
                Over::Reviews {
                    submits: Some(false),
                },
                SendRegionKey::Left,
            ) => {
                self.over = Some(Over::Reviews {
                    submits: Some(true),
                });
            }
            _ => panic!("{key:?} on {over:?}"),
        }
    }

    /// Takes what was decided on the files, which starts a turn, and asks about no other.
    fn submit(&mut self) {
        let decided = |(name, answer): &(&'static str, Option<bool>)| Some((*name, (*answer)?));
        self.reviewed
            .extend(self.reviews.iter().filter_map(decided));
        self.reviews.retain(|(_, answer)| answer.is_none());
        self.busy = true;
        self.over = None;
    }

    fn inserts(&self) -> bool {
        self.over.is_none() && !self.shell && self.vim.is_some_and(|vim| vim.inserts)
    }

    fn insert(&mut self, inserts: bool) {
        if let Some(vim) = &mut self.vim {
            vim.inserts = inserts;
        }
    }

    /// What the box makes of `key` as it edits like Vim: true where the key does nothing else.
    fn edits(&mut self, key: SendRegionKey, late: u64) -> bool {
        let Some(vim) = self.vim.filter(|_| self.over.is_none() && !self.shell) else {
            return false;
        };
        let letter = |letter| SendRegionKey::character(letter) == Some(key);
        match key {
            SendRegionKey::Escape if vim.inserts && self.menu.is_none() && self.side.is_none() => {
                self.insert(false);
                self.changed(late);
            }
            SendRegionKey::ControlS => {
                assert_ne!(self.menu, Some(Menu::File), "no one recorded the key there");
                self.insert(false);
                self.enter();
            }
            // It leaves a line break behind a message, unless every send goes back into Insert mode.
            SendRegionKey::Enter
                if vim.inserts && !vim.first && self.menu.is_none() && self.command().is_none() =>
            {
                self.text.push('\n');
            }
            SendRegionKey::ShiftTab
            | SendRegionKey::ControlR
            | SendRegionKey::ControlK
            | SendRegionKey::AltJ => return vim.inserts,
            _ if vim.inserts => return false,
            SendRegionKey::ControlEnd => {}
            SendRegionKey::ControlU => {
                if let Some(command) = self.refused.take() {
                    self.text = command;
                    self.changed(late);
                }
            }
            _ if letter('i') => {
                self.insert(true);
                if let Some(command) = self.refused.take() {
                    self.text = command;
                    self.changed(late);
                }
            }
            _ => return false,
        }
        true
    }

    fn take(&mut self, key: &StepKey, late: u64) {
        if *key == StepKey::Key(SendRegionKey::AltRightBracket) {
            self.view = (self.view).and_then(|(keys, beside)| Some((keys.on()?, beside)));
            return;
        }
        assert_eq!(self.view, None, "{key:?} in the Agent View");
        let (key, times) = match key {
            StepKey::Paste(text) => {
                assert_eq!(self.over, None, "pasted into {:?}", self.over);
                assert!(self.refused.is_none(), "pasted over a refused command");
                self.text.push_str(text);
                self.folded = if text.lines().count() > 9 {
                    self.text.len()
                } else {
                    0
                };
                self.end = true;
                return self.changed(late);
            }
            StepKey::Key(key) => (*key, 1),
            StepKey::Times(key, times) => (*key, usize::from(times.get())),
        };
        if self.edits(key, late) {
            return;
        }
        if key == SendRegionKey::Escape {
            return self.escape();
        }
        if let Some(over) = self.over {
            return self.pick(over, key, times);
        }
        self.armed = false;
        match key {
            SendRegionKey::ShiftTab => {
                let at = MODES.iter().position(|mode| *mode == self.mode);
                self.mode = MODES[(at.expect("a mode") + 1) % MODES.len()];
                self.names = self.text.is_empty();
            }
            SendRegionKey::Enter => self.enter(),
            SendRegionKey::ControlEnd => (self.end, self.up) = (true, 0),
            SendRegionKey::ControlU if self.text.is_empty() && self.refused.is_none() => {}
            SendRegionKey::ControlU => {
                assert!(self.end, "the text after the cursor would stay");
                (0..times).for_each(|_| self.clear_line());
                self.changed(late);
            }
            SendRegionKey::ControlR => {
                self.over = Some(Over::Reviews { submits: None });
                self.marked = 0;
            }
            SendRegionKey::AltM => {
                assert!(
                    self.text.is_empty(),
                    "a draft would go with the waiting messages"
                );
                self.sent.append(&mut self.queued);
            }
            SendRegionKey::Up if self.text.is_empty() => self.take_back(),
            key if SendRegionKey::character('!') == Some(key) => {
                assert!(
                    self.text.is_empty() && !self.shell,
                    "the sign would go into the text"
                );
                self.shell = true;
            }
            SendRegionKey::Backspace if self.shell => {
                assert!(self.text.is_empty(), "the key would only take a letter");
                self.shell = false;
            }
            key if SendRegionKey::character('i') == Some(key) => {
                self.text.extend(self.refused.take());
                self.spare = Some(self.text.clone());
                let lines: Vec<&str> = self.text.split('\n').collect();
                let above = &lines[..lines.len() - 1 - self.up];
                let at = if self.end {
                    self.text.len()
                } else {
                    above.iter().map(|line| line.len() + 1).sum()
                };
                self.text.insert(at, 'i');
                (self.menu, self.opening) = (None, self.asks().map(|_| late));
            }
            SendRegionKey::Backspace => {
                self.text = self.spare.take().expect("the letter before it");
                (self.menu, self.opening) = (None, self.asks().map(|_| late));
            }
            SendRegionKey::Up => {
                (self.end, self.up) = (false, self.up + times);
                assert!(self.menu.is_none(), "the key would move the menu's mark");
                assert!(self.up < self.boxed().len(), "the key would leave the text");
            }
            key => panic!("{key:?} in the prompt box"),
        }
    }

    /// The rows of the prompt box, wrapped by words.
    fn boxed(&self) -> Vec<String> {
        if let Some(command) = &self.refused {
            return vec![format!("Unknown command: {command}")];
        }
        if self.folded > 0 {
            let (pasted, rest) = self.text.split_at(self.folded);
            let lines = pasted.lines().count();
            let rows = format!("[Pasted text #1 +{lines} lines]{rest}");
            return rows.split('\n').map(str::to_owned).collect();
        }
        let width = usize::from(COLUMNS) - 2;
        let mut rows = Vec::new();
        for line in self.text.split('\n') {
            let mut row = String::new();
            for word in line.split(' ') {
                if !row.is_empty() && row.len() + 1 + word.len() > width {
                    rows.push(std::mem::take(&mut row));
                } else if !row.is_empty() {
                    row.push(' ');
                }
                row.push_str(word);
            }
            rows.push(row);
        }
        rows
    }

    /// Keeps the cursor's row in the part of the draft that the prompt box shows.
    fn scroll(&mut self) {
        let rows = self.boxed().len();
        let cursor = rows - 1 - self.up;
        self.top = (self.top.clamp((cursor + 1).saturating_sub(SHOWN), cursor))
            .min(rows.saturating_sub(SHOWN));
    }

    /// The rows the prompt box draws, and the one among them that the cursor stands in.
    fn seen(&self) -> (Vec<String>, usize) {
        let rows = self.boxed();
        let end = rows.len().min(self.top + SHOWN);
        let above = (self.top > 0).then(|| format!("↑ {} more lines", self.top));
        let below = (end < rows.len()).then(|| format!("↓ {} more lines", rows.len() - end));
        let cursor = usize::from(above.is_some()) + rows.len() - 1 - self.up - self.top;
        let shown = rows[self.top..end].iter().cloned();
        (
            above.into_iter().chain(shown).chain(below).collect(),
            cursor,
        )
    }

    /// The screen in rows, with the cursor's place where it shows.
    fn draw(&self, spin: usize) -> (Vec<String>, Option<(u16, u16)>) {
        if self.ended {
            let resume = format!("agy --conversation={EARLIER}");
            let said = ["Resume with -c (or command below):".to_owned(), resume];
            return (filled(said.to_vec()), None);
        }
        let recorded = |name| {
            let capture = recording(name);
            (capture.rows, capture.cursor)
        };
        match self.over {
            Some(Over::Models) => return recorded("models-120-full"),
            Some(Over::Conversations) => return recorded("conversations-120-full"),
            Some(Over::Question) => return recorded("question-120-full"),
            Some(Over::Command) => return recorded("command-120-full"),
            _ => {}
        }
        let rule = "─".repeat(COLUMNS.into());
        let foot = |left: &str| {
            if !self.line.is_empty() {
                return self.line.iter().map(|row| (*row).to_owned()).collect();
            }
            let left = if self.shell && self.queued.is_empty() {
                " activated bash mode · esc to cancel"
            } else {
                left
            };
            let badge = if self.inserts() { "-- INSERT -- " } else { "" };
            let left = format!("{badge}{left}");
            let room = usize::from(COLUMNS) - left.len();
            let setup = match self.mode {
                Mode::AcceptEdits => format!("accept-edits · {MODEL}"),
                Mode::Plan => format!("plan · {MODEL}"),
                Mode::Default | Mode::Auto => MODEL.to_owned(),
            };
            vec![format!("{left}{setup:>room$}")]
        };
        let mut rows = vec!["  The first errand is to return two library books.".to_owned()];
        if let Some((command, text)) = &self.said {
            rows.extend([
                String::new(),
                format!("> {command}"),
                format!("  ⎿  {text}"),
            ]);
        }
        for _ in 0..self.unsent {
            rows.extend([
                String::new(),
                "⚠ Send Message Error".to_owned(),
                format!("  ⎿  Failed to send message: trajectory not found: {EARLIER}"),
            ]);
        }
        if self.said_so {
            rows.extend([
                String::new(),
                "⚠ Conversation already open".to_owned(),
                "  ⎿  When you opened this conversation it was already open in another CLI instance."
                    .to_owned(),
            ]);
        }
        rows.push(String::new());
        if self.busy {
            rows.push(format!("{}  Generating...", SPINNER[spin % SPINNER.len()]));
        }
        if self.over == Some(Over::Survey) {
            rows.extend([
                " How's the CLI experience so far? Help us improve:".to_owned(),
                " [1] Good  [2] Fine  [3] Bad  [0] Skip".to_owned(),
            ]);
            rows.extend(foot("? for shortcuts"));
            return (filled(rows), None);
        }
        if let Some(answered) = self.side {
            rows.extend([String::new(), format!(" ┃ /btw {ASKED}"), " ┃".to_owned()]);
            if answered {
                rows.push(" ┃   Banana".to_owned());
                rows.push(" ┃ Tab to expand · Enter/Esc to dismiss".to_owned());
            } else {
                rows.push(" ┃ ⣯  Working... (Enter/Esc to cancel)".to_owned());
            }
        }
        let sends = !self.queued.iter().any(|text| text.starts_with(SHELL));
        for (at, message) in self.queued.iter().enumerate() {
            let line = message.lines().next().unwrap_or_default();
            let line = line.strip_prefix(SHELL).unwrap_or(line);
            let more = if message.contains('\n') { "..." } else { "" };
            let hint = if sends && at + 1 == self.queued.len() {
                " (alt+m to send immediately)"
            } else {
                ""
            };
            rows.push(format!("▸ {line}{more}{hint}"));
        }
        let waiting = self.reviews.iter().filter(|(_, answer)| answer.is_none());
        let waiting = waiting.count();
        if waiting > 0 {
            let s = if waiting == 1 { "" } else { "s" };
            let count = format!("{waiting} artifact{s} · /artifact to review");
            let room = usize::from(COLUMNS);
            rows.push(format!("{count:>room$}"));
        }
        rows.push(rule.clone());
        let (mut drawn, at) = self.seen();
        let last = drawn.last().map_or(0, |row| row.chars().count());
        if self.names && self.text.is_empty() {
            drawn = match self.mode {
                Mode::AcceptEdits => vec![ACCEPT_EDITS.to_owned()],
                Mode::Plan => vec![PLAN.to_owned()],
                Mode::Default | Mode::Auto => drawn,
            };
        }
        let below = drawn.len() - at;
        let sign = if self.shell { SHELL } else { ">" };
        for (at, row) in drawn.iter().enumerate() {
            let mark = if at == 0 { sign } else { " " };
            rows.push(format!("{mark} {row}").trim_end().to_owned());
        }
        rows.push(rule);
        let under = rows.len();
        if self.armed {
            rows.push("  press esc again to browse or rewind".to_owned());
        }
        self.draw_under(&mut rows, &foot);
        let under = rows.len() - under + 1;
        let shown = self.over.is_none() && self.refused.is_none();
        let column = if self.end { 2 + last } else { 2 };
        let cursor = shown.then(|| {
            let row = ROWS - under - below;
            (
                u16::try_from(column).expect("column"),
                u16::try_from(row).expect("row"),
            )
        });
        (filled(rows), cursor)
    }

    /// The rows under the prompt box.
    fn draw_under(&self, rows: &mut Vec<String>, foot: &impl Fn(&str) -> Vec<String>) {
        let list = |hints: &str| [String::new(), format!("Keyboard: {hints}"), String::new()];
        let mark = |at: usize| if at == self.marked { ">" } else { " " };
        match self.over {
            Some(Over::Settings { searched }) => {
                let search = if searched { "zzz" } else { "type to filter..." };
                rows.extend([
                    "Settings".to_owned(),
                    String::new(),
                    format!("  Search: {search}"),
                    format!("          {}", "─".repeat(20)),
                    String::new(),
                    "> Agent Mode                   default".to_owned(),
                    "  Show Tips                    off".to_owned(),
                ]);
                rows.extend(list("↑/↓ Navigate  enter Select  esc Clear Search/Exit"));
                rows.extend(foot(""));
            }
            Some(Over::Tasks) => {
                rows.extend(["Tasks".to_owned(), "Agent Backgrounded".to_owned()]);
                for (at, (started, command, running)) in self.tasks.iter().enumerate() {
                    let state = if *running { "running" } else { "cancelled" };
                    let name = format!("{} ● [{started}] {command}", mark(at));
                    let room = usize::from(COLUMNS) - name.chars().count();
                    rows.push(format!("{name}{state:>room$}"));
                }
                rows.extend(list(
                    "↑/↓ Navigate  ←/→ Page  enter View output  k Kill Task  x Remove Task From List",
                ));
                rows.extend(foot(""));
            }
            Some(Over::Reviews { submits }) => {
                let left = self.reviews.iter().filter(|(_, answer)| answer.is_none());
                rows.push(format!("Action required ({} left)", left.count()));
                for (at, (name, answer)) in self.reviews.iter().enumerate() {
                    let mark = if at == self.marked { "›" } else { " " };
                    rows.push(match answer {
                        None => format!("{mark} □ new {name}   open  approve reject"),
                        Some(true) => format!("{mark} ✓ approved {name}"),
                        Some(false) => format!("{mark} ✗ rejected {name}"),
                    });
                }
                if let Some(submits) = submits {
                    let buttons = ["  Submit Dismiss", "   Submit  Dismiss"][usize::from(submits)];
                    rows.extend([String::new(), buttons.to_owned()]);
                }
                rows.extend(list(
                    "↑/↓ Navigate  y/n Approve/reject  shift+a Approve all  p Preview  esc Done",
                ));
                rows.extend(foot(""));
            }
            _ if self.menu.is_some() => {
                let known = COMMANDS.iter().find(|(command, _)| *command == self.text);
                match (self.menu, known) {
                    (Some(Menu::Command), Some((command, said))) => {
                        rows.push(format!("> {command}  {said}"));
                    }
                    (Some(Menu::Command), None) => rows.push("   No matches".to_owned()),
                    _ => rows.push("> list.txt  File        C:/work/demo/list.txt".to_owned()),
                }
                rows.extend([
                    String::new(),
                    "  ↑/↓ Navigate · enter Select · tab Complete".to_owned(),
                ]);
                rows.extend(foot(if self.busy { "esc to cancel" } else { "" }));
            }
            _ if !self.queued.is_empty() => {
                rows.extend(foot("  Press up to edit queued messages"));
            }
            _ if self.busy => rows.extend(foot("esc to cancel")),
            _ if self.text.is_empty() && self.refused.is_none() => {
                rows.extend(foot("? for shortcuts"));
            }
            _ => rows.extend(foot("")),
        }
    }
}

/// `rows` at the foot of a screen of its own.
fn filled(mut rows: Vec<String>) -> Vec<String> {
    let rest = ROWS.checked_sub(rows.len()).expect("rows");
    rows.splice(..0, vec![String::new(); rest]);
    rows
}

/// What else happens while a script runs.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Trouble {
    None,
    /// agy ends its turn, and then sends the first waiting message itself.
    Ends,
    /// agy asks a question.
    Asks,
    /// A person types a letter into the terminal.
    Person,
    /// agy, at work, loses the first key of the ones that carry the message.
    Loses,
}

/// The simulated agy behind the simulated Host's gate.
struct Host {
    agy: Agy,
    rng: Rng,
    trouble: Trouble,
    /// The read at which the trouble comes.
    at: u64,
    /// What went into the terminal and agy has not taken yet, in order: a key of the script's, or
    /// a letter of the person's.
    keys: VecDeque<(Option<StepKey>, u64)>,
    revision: u64,
    drawn: (Vec<String>, Option<(u16, u16)>),
    /// The revision and the read at which a key went in last.
    typed_at: Option<(u64, u64)>,
    spin: usize,
    reads: u64,
    waits: u32,
    inputs: usize,
    /// How many reads the Host still takes a person to be typing for.
    recent: u32,
    /// The process has ended.
    gone: bool,
}

impl Host {
    fn new(agy: Agy, seed: u64, trouble: Trouble) -> Self {
        let mut rng = Rng::new(seed);
        let at = rng.below(12);
        Self {
            agy,
            rng,
            trouble,
            at,
            keys: VecDeque::new(),
            revision: 1,
            drawn: (Vec::new(), None),
            typed_at: None,
            spin: 0,
            reads: 0,
            waits: 0,
            inputs: 0,
            recent: 0,
            gone: false,
        }
    }

    fn capture(&mut self) -> Capture {
        self.agy.scroll();
        let (rows, cursor) = self.agy.draw(self.spin);
        let mut shown = Capture {
            generation: 1,
            revision: self.revision,
            columns: COLUMNS,
            looks: vec![Vec::new(); rows.len()],
            rows,
            cursor,
        };
        if let Some((keys, beside)) = self.agy.view {
            shown = viewed(&shown, keys, beside);
        }
        if (&self.drawn.0, self.drawn.1) != (&shown.rows, shown.cursor) {
            self.revision += 1;
            shown.revision = self.revision;
            self.drawn = (shown.rows.clone(), shown.cursor);
        }
        shown
    }

    fn happens(&mut self) {
        match self.trouble {
            Trouble::Ends if self.agy.busy && self.agy.over.is_none() => {
                self.agy.busy = false;
                while !self.agy.busy && !self.agy.queued.is_empty() {
                    let next = self.agy.queued.remove(0);
                    self.agy.receive(next);
                }
            }
            // The keys that went in before come first.
            Trouble::Asks if !self.keys.is_empty() => self.at += 1,
            Trouble::Asks if self.agy.over.is_none() && self.agy.busy => {
                self.agy.over = Some(Over::Question);
            }
            Trouble::Person => {
                self.keys.push_back((None, 0));
                self.inputs += 1;
                self.recent = 3;
            }
            _ => {}
        }
    }
}

impl Terminal for Host {
    fn read(&mut self) -> Result<Option<Capture>, Stop> {
        self.reads += 1;
        self.recent = self.recent.saturating_sub(1);
        if let Some(opening) = &mut self.agy.opening {
            match opening.checked_sub(1) {
                Some(left) => *opening = left,
                None => {
                    self.agy.opening = None;
                    self.agy.menu = self.agy.asks();
                }
            }
        }
        while let Some((_, left)) = self.keys.front_mut() {
            if *left > 0 {
                *left -= 1;
                break;
            }
            let late = self.rng.below(4);
            match self.keys.pop_front() {
                Some((Some(key), _)) => self.agy.take(&key, late),
                _ => self.agy.letter(late),
            }
        }
        if self.reads == self.at {
            self.happens();
        }
        if self.agy.busy && self.rng.chance(50) {
            self.spin += 1;
        }
        self.gone |= self.agy.ended && self.rng.chance(20);
        Ok((!self.gone).then(|| self.capture()))
    }

    fn press(&mut self, key: &StepKey, capture: &Capture, rows: Range<usize>) -> Typed {
        if self.recent > 0 {
            return Typed::Person;
        }
        if self.agy.busy && self.rng.chance(30) {
            self.spin += 1;
        }
        let now = self.capture();
        if now.rows.get(rows.clone()) != capture.rows.get(rows)
            || self.typed_at.is_some_and(|(revision, read)| {
                revision >= capture.revision && self.reads < read + HELD
            })
        {
            return Typed::Changed;
        }
        self.typed_at = Some((self.revision, self.reads));
        self.waits = 0;
        let lost = self.trouble == Trouble::Loses
            && matches!(key, StepKey::Paste(_) | StepKey::Key(SendRegionKey::Enter))
            && self.rng.chance(50);
        if lost {
            self.trouble = Trouble::None;
        } else if let StepKey::Times(key, times) = key {
            // agy may draw what some of them did, and stand still, before it takes the others: no
            // longer than the Host holds a key back after one of a person's.
            let first = self.rng.below(u64::from(times.get()));
            let first = u8::try_from(first).expect("a part of the presses");
            let most = if self.trouble == Trouble::Person {
                2
            } else {
                8
            };
            for part in [first, times.get() - first] {
                if let Ok(part) = part.try_into() {
                    let late = self.rng.below(most);
                    self.keys
                        .push_back((Some(StepKey::Times(*key, part)), late));
                }
            }
        } else {
            self.keys.push_back((Some(key.clone()), self.rng.below(3)));
        }
        Typed::Written
    }

    fn inputs(&self) -> usize {
        self.inputs
    }

    fn quiet(&mut self) -> bool {
        true
    }

    fn open(&mut self, wanted: Option<&str>) -> Open {
        if self.agy.taken.is_some() && wanted.is_some() {
            return Open::Beside;
        }
        Open::Conversation(self.agy.conversation.clone())
    }

    fn pause(&mut self) -> bool {
        self.waits += 1;
        self.waits < 60
    }
}

/// How one run ended: with what outcome, what agy holds then, the texts handed back and what agy
/// printed.
struct End {
    outcome: Outcome,
    agy: Agy,
    displaced: Vec<String>,
    answer: Option<String>,
}

impl End {
    /// How often agy got `text`, as a message, waiting or not, or as a command.
    fn got(&self, text: &str) -> usize {
        let agy = &self.agy;
        (agy.sent.iter().chain(&agy.queued).chain(&agy.ran))
            .filter(|got| *got == text)
            .count()
    }

    /// Whether every line of `text` still is somewhere the person can find it: in the prompt box,
    /// with agy, or handed back.
    fn keeps(&self, text: &str) -> bool {
        let agy = &self.agy;
        let kept: Vec<&str> = (agy.sent.iter())
            .chain(&agy.ran)
            .chain(&agy.queued)
            .chain(&self.displaced)
            .chain([&agy.text])
            .flat_map(|text| text.split('\n'))
            .collect();
        (text.split('\n')).all(|line| kept.iter().any(|kept| kept.contains(line)))
    }
}

struct Bench(Recognizers);

impl Bench {
    fn new() -> Self {
        Self(Recognizers::bundled().expect("bundled recognizers"))
    }

    fn run(&self, agy: &Agy, intent: Intent, room: Room, seed: u64, trouble: Trouble) -> End {
        let mut host = Host::new(agy.clone(), seed, trouble);
        let mut script = Script::new(intent, room);
        // The person may have changed how the box edits since the Server last saw it.
        if seed % 2 == 1 {
            script.expect_vim();
        }
        script.expect_mode(agy.told);
        let outcome = drive(&mut script, &self.0, None, &mut host);
        // agy takes the last keys that went in.
        for _ in 0..8 {
            host.at = 0;
            host.read().expect("a read");
        }
        End {
            outcome,
            agy: host.agy,
            displaced: script.displaced().to_vec(),
            answer: script.answer().map(str::to_owned),
        }
    }
}

fn make() -> Room {
    Room::Make { known: Vec::new() }
}

/// Everything agy may show as a person sends a message, and whether it asks them something, with a
/// prompt box that edits as usual or like Vim, over agy's footer or the person's own status line,
/// and once each way in its Agent View.
fn starts() -> Vec<(String, Agy, bool)> {
    let vim = |inserts, first| Some(Vim { inserts, first });
    let edits = [None, vim(false, false), vim(true, false), vim(true, true)];
    let views = [
        (Keys::List, true),
        (Keys::Open, true),
        (Keys::List, false),
        (Keys::Open, false),
    ];
    let with = |(at, (name, agy, asks)): (usize, (&'static str, Agy, bool))| {
        let view = views[at % views.len()];
        let in_view = Agy {
            view: Some(view),
            ..agy.clone()
        };
        let in_view = (format!("{name}, in the view {view:?}"), in_view, asks);
        let alone = [&[], LINE].into_iter().flat_map(move |line| {
            let agy = Agy {
                line,
                ..agy.clone()
            };
            edits.map(|vim| {
                let agy = Agy { vim, ..agy.clone() };
                (format!("{name}, {vim:?}, over {line:?}"), agy, asks)
            })
        });
        alone.chain([in_view])
    };
    shown().into_iter().enumerate().flat_map(with).collect()
}

fn shown() -> Vec<(&'static str, Agy, bool)> {
    let idle = Agy::idle;
    let busy = || Agy {
        busy: true,
        ..idle()
    };
    let queued = |messages: &[&str]| Agy {
        queued: messages.iter().map(|text| (*text).to_owned()).collect(),
        ..busy()
    };
    let over = |over| Agy {
        over: Some(over),
        ..idle()
    };
    let draft = |agy: Agy, text: &str| {
        let mut agy = Agy {
            text: text.to_owned(),
            ..agy
        };
        agy.menu = agy.asks();
        agy
    };
    let long = "a draft of many words that agy wraps over some rows of its box ".repeat(4);
    let tall: Vec<_> = (1..=40)
        .map(|at| format!("line {at} of a tall draft"))
        .collect();
    vec![
        ("idle", idle(), false),
        ("busy", busy(), false),
        ("a message waiting", queued(&[WAITING]), false),
        (
            "two messages waiting",
            queued(&[WAITING, "one\ntwo"]),
            false,
        ),
        ("a draft", draft(idle(), DRAFT), false),
        ("a draft beside a turn", draft(busy(), DRAFT), false),
        (
            "a draft beside a waiting message",
            draft(queued(&[WAITING]), DRAFT),
            false,
        ),
        (
            "a draft of lines",
            draft(idle(), "one line\n\nand another\n"),
            false,
        ),
        ("nothing but line breaks", draft(busy(), "\n\n"), false),
        ("a long draft", draft(idle(), long.trim_end()), false),
        (
            "a draft taller than the box",
            draft(busy(), &tall.join("\n")),
            false,
        ),
        (
            "a draft with the cursor inside",
            Agy {
                end: false,
                ..draft(idle(), DRAFT)
            },
            false,
        ),
        ("a command with its menu", draft(idle(), "/compact"), false),
        (
            "a command agy has no match for",
            draft(idle(), "/nothing"),
            false,
        ),
        ("a slash", draft(idle(), "/"), false),
        (
            "a command for the shell",
            Agy {
                shell: true,
                ..draft(busy(), "git status\ncat @list")
            },
            false,
        ),
        (
            "a box ready for the shell",
            Agy {
                shell: true,
                ..idle()
            },
            false,
        ),
        (
            "a command for the shell waiting before a message",
            queued(&["!echo later", WAITING]),
            false,
        ),
        (
            "a file with its menu",
            draft(busy(), "look at @list"),
            false,
        ),
        (
            "a command agy refused",
            Agy {
                refused: Some("/nothing-here".into()),
                ..idle()
            },
            false,
        ),
        (
            "a side question",
            Agy {
                side: Some(true),
                ..idle()
            },
            false,
        ),
        (
            "a side question beside a turn",
            Agy {
                side: Some(false),
                ..busy()
            },
            false,
        ),
        (
            "the settings",
            over(Over::Settings { searched: false }),
            false,
        ),
        (
            "a search in the settings",
            over(Over::Settings { searched: true }),
            false,
        ),
        ("the conversations", over(Over::Conversations), false),
        ("the models", over(Over::Models), false),
        ("the survey", over(Over::Survey), false),
        (
            "a question",
            Agy {
                over: Some(Over::Question),
                ..busy()
            },
            true,
        ),
        (
            "a command to allow",
            Agy {
                over: Some(Over::Command),
                ..busy()
            },
            true,
        ),
    ]
}

/// What a person may send: a line, lines, one that ends in a file's name, a long paste, one that
/// only looks like a command, and commands for the shell; and what ends in a backslash.
fn messages() -> Vec<String> {
    vec![
        "say the word done".into(),
        "first\n\nsecond line".into(),
        "read @notes and @list".into(),
        ["Say only ok."; 20].join("\n"),
        "/not-a-command, but a message".into(),
        r"look into C:\work\".into(),
        "!git log @list".into(),
        r"!dir C:\work\".into(),
        format!("{SHELL}{}", ["echo ok"; 20].join("\n")),
    ]
}

/// The messages to send at the start `at`: every one into a box that edits as usual, and one of them
/// in turn where it edits like Vim.
fn tried(at: usize, agy: &Agy) -> Vec<String> {
    let mut messages = messages();
    if agy.vim.is_some() {
        messages = vec![messages.swap_remove(at % messages.len())];
    }
    messages
}

/// Whatever agy shows, a message reaches it once and whole, and a text that was in its box or
/// waited there is not lost. Only what agy asks the person holds a message back.
#[test]
fn a_message_reaches_agy_once_whatever_it_shows() {
    let bench = Bench::new();
    for (start, (name, agy, asks)) in starts().into_iter().enumerate() {
        for message in tried(start, &agy) {
            for seed in 0..3 {
                let intent = Intent::Send {
                    text: message.clone(),
                };
                let end = bench.run(&agy, intent, make(), seed, Trouble::None);
                let named = format!("{message:?} at {name}, seed {seed}: {:?}", end.outcome);
                if asks {
                    let expected = Outcome::Refused {
                        typed: 0,
                        reason: Stop::StateChanged,
                    };
                    assert_eq!(end.outcome, expected, "{named}");
                    assert_eq!(end.got(&message), 0, "{named}");
                } else {
                    assert_eq!(end.outcome, Outcome::Confirmed, "{named}");
                    assert_eq!(end.got(&message), 1, "{named}");
                    assert_eq!(
                        (end.agy.text.as_str(), end.agy.shell),
                        ("", false),
                        "{named}"
                    );
                }
                assert!(
                    end.keeps(&agy.text),
                    "{named} hands back {:?}",
                    end.displaced
                );
                assert!(agy.queued.iter().all(|text| end.got(text) == 1), "{named}");
                assert_eq!(end.agy.lost, [""; 0], "{named}");
            }
        }
    }
}

/// A message agy says it could not send is refused, whether or not it said so of one before.
#[test]
fn a_message_agy_could_not_send_does_not_count_as_sent() {
    let bench = Bench::new();
    for unsent in [0, 1] {
        let agy = Agy {
            deleted: true,
            unsent,
            ..Agy::idle()
        };
        for message in (messages().into_iter()).filter(|text| !text.starts_with(SHELL)) {
            for seed in 0..3 {
                let text = message.clone();
                let end = bench.run(&agy, Intent::Send { text }, make(), seed, Trouble::None);
                let refused = matches!(
                    end.outcome,
                    Outcome::Refused {
                        reason: Stop::NotDelivered,
                        ..
                    }
                );
                assert!(refused, "{message:?} after {unsent}: {:?}", end.outcome);
                assert_eq!(end.agy.unsent, unsent + 1, "{message:?} after {unsent}");
            }
        }
    }
}

/// While agy ends its turn, asks something, loses a key or has a person typing into it, a message
/// still reaches it at most once and only whole, no text is lost, and nothing else is sent.
#[test]
fn a_message_never_goes_twice_or_changed_whatever_happens() {
    let bench = Bench::new();
    let troubles = [
        Trouble::Ends,
        Trouble::Asks,
        Trouble::Person,
        Trouble::Loses,
    ];
    for (start, (name, agy, _)) in starts().into_iter().enumerate() {
        for (at, message) in tried(start, &agy).into_iter().enumerate() {
            for trouble in troubles {
                let seed = 10 + u64::try_from(start / 4 + at).expect("seed");
                let intent = Intent::Send {
                    text: message.clone(),
                };
                let end = bench.run(&agy, intent, make(), seed, trouble);
                let named = format!("{message:?} at {name}, {trouble:?}: {:?}", end.outcome);
                let got = end.got(&message);
                match end.outcome {
                    Outcome::Confirmed => assert_eq!(got, 1, "{named}"),
                    Outcome::Refused { .. } => assert_eq!(got, 0, "{named}"),
                    Outcome::Unknown { .. } => assert!(got <= 1, "{named}"),
                }
                assert!(
                    end.keeps(&agy.text),
                    "{named} hands back {:?}",
                    end.displaced
                );
                assert!(agy.queued.iter().all(|text| end.keeps(text)), "{named}");
                let others = (end.agy.sent.iter().chain(&end.agy.ran))
                    .filter(|sent| **sent != message && !agy.queued.contains(sent));
                assert_eq!(others.count(), 0, "{named}: {:?}", end.agy.sent);
                assert_eq!(end.agy.lost, [""; 0], "{named}");
            }
        }
    }
}

/// A draft no one could hand back stays in the box, whole: one for which no Client waits, and one
/// agy draws only as a mark that no Client knows.
#[test]
fn a_draft_no_one_can_hand_back_stays_whole() {
    let bench = Bench::new();
    let pasted = Agy {
        text: ["Say only ok."; 20].join("\n"),
        folded: 20 * "Say only ok.\n".len() - 1,
        ..Agy::idle()
    };
    let drafted = Agy {
        text: DRAFT.into(),
        ..Agy::idle()
    };
    let send = || Intent::Send {
        text: "another".into(),
    };
    for (agy, room) in [(&drafted, Room::Keep), (&pasted, make())] {
        let end = bench.run(agy, send(), room, 1, Trouble::None);
        let expected = Outcome::Refused {
            typed: 0,
            reason: Stop::DraftPresent,
        };
        assert_eq!((end.outcome, &end.agy.text), (expected, &agy.text));
    }
    // The Client that pasted it knows it.
    let room = Room::Make {
        known: vec![DRAFT.into(), pasted.text.clone()],
    };
    let end = bench.run(&pasted, send(), room, 1, Trouble::None);
    assert_eq!(end.outcome, Outcome::Confirmed);
    assert_eq!(end.displaced, [pasted.text]);
}

/// A stop ends the turn whatever stands in its way, and hands back what waited for its end.
#[test]
fn a_stop_ends_the_turn_and_loses_nothing() {
    let bench = Bench::new();
    for (name, agy, _) in starts() {
        for seed in 0..3 {
            let end = bench.run(&agy, Intent::Stop, make(), seed, Trouble::None);
            let named = format!("{name}, seed {seed}: {:?}", end.outcome);
            assert_eq!(end.outcome, Outcome::Confirmed, "{named}");
            assert!(!end.agy.busy, "{named}");
            assert_eq!(
                (&end.agy.sent, &end.agy.lost),
                (&vec![], &vec![]),
                "{named}"
            );
            assert!(end.keeps(&agy.text), "{named}");
            assert!(agy.queued.iter().all(|text| end.keeps(text)), "{named}");
            assert_eq!(end.agy.queued, [""; 0], "{named}");
        }
    }
}

#[test]
fn the_waiting_messages_go_at_once_or_come_back() {
    let bench = Bench::new();
    for (name, agy, asks) in starts() {
        if agy.queued.is_empty() || asks {
            continue;
        }
        let sent = bench.run(&agy, Intent::SendNow, make(), 1, Trouble::None);
        if agy.queued.iter().any(|text| text.starts_with(SHELL)) {
            // agy sends no message past a command that waits.
            let expected = Outcome::Refused {
                typed: 0,
                reason: Stop::StateChanged,
            };
            assert_eq!((sent.outcome, &sent.agy.queued), (expected, &agy.queued));
        } else {
            assert_eq!(sent.outcome, Outcome::Confirmed, "{name}");
            assert_eq!(sent.agy.sent, agy.queued, "{name}");
        }
        assert!(sent.keeps(&agy.text), "{name}");
        let back = bench.run(&agy, Intent::TakeBack, make(), 1, Trouble::None);
        assert_eq!(back.outcome, Outcome::Confirmed, "{name}");
        assert_eq!(
            (back.agy.sent.len(), back.agy.queued.len()),
            (0, 0),
            "{name}"
        );
        let taken = agy.queued.join("\n");
        assert!(
            back.displaced.contains(&taken),
            "{name}: {:?}",
            back.displaced
        );
        assert!(back.keeps(&agy.text), "{name}");
    }
}

/// agy's commands run once, whatever agy shows, and what one prints is handed on. The one that ends
/// agy is done as its screen goes away, and one agy does not know leaves nothing behind that would
/// stand in the way of the next message.
#[test]
fn a_command_runs_once_and_an_unknown_one_leaves_nothing() {
    let bench = Bench::new();
    let command = |line: &str| Intent::Command { line: line.into() };
    for (name, agy, asks) in starts().into_iter().filter(|(_, _, asks)| !asks) {
        let end = bench.run(&agy, command("/copy"), make(), 2, Trouble::None);
        assert_eq!(end.outcome, Outcome::Confirmed, "{name} {asks}");
        assert_eq!(end.got("/copy"), 1, "{name}");
        let printed = Some("Copied last response to clipboard.");
        assert_eq!(end.answer.as_deref(), printed, "{name}");
        let end = bench.run(&agy, command("/effort high"), make(), 2, Trouble::None);
        assert_eq!(end.outcome, Outcome::Confirmed, "{name}");
        assert_eq!(end.answer.as_deref(), Some("Effort set to high."), "{name}");
        let end = bench.run(&agy, command("/config"), make(), 2, Trouble::None);
        assert_eq!(end.outcome, Outcome::Confirmed, "{name}");
        assert_eq!(
            end.agy.over,
            Some(Over::Settings { searched: false }),
            "{name}"
        );
        let end = bench.run(&agy, command("/exit"), make(), 2, Trouble::None);
        assert_eq!(end.outcome, Outcome::Confirmed, "{name}");
        assert!(end.agy.ended && end.keeps(&agy.text), "{name}");
        let end = bench.run(&agy, command("/nothing"), make(), 2, Trouble::None);
        assert!(
            matches!(
                end.outcome,
                Outcome::Refused {
                    reason: Stop::UnknownCommand,
                    ..
                }
            ),
            "{name}: {:?}",
            end.outcome
        );
        assert_eq!(
            (end.agy.text.as_str(), &end.agy.refused),
            ("", &None),
            "{name}"
        );
        assert!(end.keeps(&agy.text) || agy.text == "/nothing", "{name}");
    }
}

/// A switch counts as done only in the mode the person chose, wherever agy names that, and passes
/// none that is freer than both while agy works. What was in the box comes back.
#[test]
fn a_switch_ends_in_the_mode_the_person_chose() {
    let bench = Bench::new();
    let ways = MODES.map(|from| MODES.map(|to| (from, to)));
    let ways: Vec<_> = (ways.as_flattened().iter())
        .filter(|(from, to)| from != to)
        .collect();
    for (at, (name, agy, asks)) in starts().into_iter().enumerate() {
        for (way, &&(from, to)) in ways.iter().enumerate() {
            let agy = Agy {
                mode: from,
                told: [None, Some(from), Some(MODES[at % MODES.len()])][(at / 4 + way) % 3],
                ..agy.clone()
            };
            let seed = u64::try_from(at + way).expect("seed");
            let intent = Intent::Mode { mode: to };
            let end = bench.run(&agy, intent, make(), seed, Trouble::None);
            let named = format!(
                "{from:?} to {to:?}, told {:?}, at {name}: {:?}",
                agy.told, end.outcome
            );
            let rests = !agy.busy && agy.side.is_none() && !asks;
            match end.outcome {
                Outcome::Confirmed => assert_eq!(end.agy.mode, to, "{named}"),
                outcome => {
                    assert!(matches!(outcome, Outcome::Refused { .. }), "{named}");
                    assert!(!rests, "{named}");
                    assert!([from, to].contains(&end.agy.mode), "{named}");
                }
            }
            assert!(end.keeps(&agy.text), "{named}");
            assert!(agy.queued.iter().all(|text| end.got(text) == 1), "{named}");
            assert_eq!(end.agy.busy, agy.busy, "{named}");
        }
    }
}

/// Whatever a person does in the terminal under a status line of their own, also between messages
/// Orchbee sends, the mode told last is the one agy works in, or none.
#[test]
fn the_mode_told_last_is_the_one_agy_works_in() {
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    let press = |agy: &mut Agy, key| agy.take(&StepKey::Key(key), 0);
    for seed in 0..60 {
        let mut rng = Rng::new(seed);
        let mode = MODES[usize::try_from(rng.below(3)).expect("a mode")];
        let agy = Agy {
            line: LINE,
            mode,
            names: mode != Mode::Default,
            ..Agy::idle()
        };
        let mut host = Host::new(agy, seed, Trouble::None);
        let opens = seed % 2 == 0;
        let mut told = if opens {
            ToldSettings::opening()
        } else {
            ToldSettings::default()
        };
        for step in 0..60 {
            let agy = &mut host.agy;
            let mut switched = step == 0 && opens;
            let mut acting = false;
            let next = rng.below(10);
            if !switched && next < 6 {
                told.typed();
            }
            match next {
                _ if switched => {}
                0..=2 if agy.over.is_none() => {
                    for _ in 0..=rng.below(2) {
                        press(agy, SendRegionKey::ShiftTab);
                    }
                    switched = agy.text.is_empty() && agy.mode != Mode::Default;
                }
                3 => agy.letter(0),
                4 if agy.over.is_none() => press(agy, SendRegionKey::ControlU),
                5 if agy.over.is_none() && !agy.text.is_empty() => {
                    press(agy, SendRegionKey::Enter);
                }
                6 if agy.queued.is_empty() => agy.busy = false,
                7 if agy.over.is_some() => {
                    agy.mode = MODES[usize::try_from(rng.below(3)).expect("a mode")];
                    (agy.over, agy.names) = (None, agy.text.is_empty());
                }
                7 if agy.text.is_empty() => agy.over = Some(Over::Settings { searched: false }),
                8 if agy.over.is_none() && agy.text.is_empty() => {
                    (agy.names, acting) = (false, true);
                }
                9 if agy.over.is_none() && agy.text.is_empty() && !agy.shell => {
                    press(agy, SendRegionKey::character('!').expect("a key"));
                }
                _ => {}
            }
            let works = agy.mode;
            let mut shown = recognizers.read(&screen(&host.capture()), None);
            told.follow(shown.as_mut(), acting);
            let last = told.mode();
            assert!(last.is_none_or(|last| last == works), "{seed}: {last:?}");
            assert!(!switched || last.is_some(), "{seed}: {works:?}");
        }
    }
}

/// agy leaves a conversation only at rest, and only for the one the person chose.
#[test]
fn a_conversation_is_left_only_at_rest() {
    let bench = Bench::new();
    let resume = Intent::Resume {
        conversation: EARLIER.into(),
    };
    for (name, agy, asks) in starts() {
        for (intent, to) in [(&resume, EARLIER), (&Intent::NewConversation, "another")] {
            let end = bench.run(&agy, intent.clone(), make(), 3, Trouble::None);
            if agy.busy || asks {
                let Outcome::Refused { reason, .. } = end.outcome else {
                    panic!("{name}: {:?}", end.outcome)
                };
                let expected = if asks {
                    Stop::StateChanged
                } else {
                    Stop::TurnRunning
                };
                assert_eq!(reason, expected, "{name}");
                assert_eq!(end.agy.conversation, "the first", "{name}");
            } else {
                assert_eq!(end.outcome, Outcome::Confirmed, "{name}");
                assert_eq!(end.agy.conversation, to, "{name}");
            }
            assert!(end.keeps(&agy.text), "{name}");
        }
    }
}

/// No file tells that agy opened a conversation another one has open: it says so itself, also where it
/// said it of the one it leaves, and has had the time to get there where it does not.
#[test]
fn a_conversation_that_another_has_open_is_opened_beside_it() {
    let bench = Bench::new();
    for (taken, said_so) in [(true, false), (true, true), (false, false)] {
        let agy = Agy {
            taken: Some(taken),
            said_so,
            ..Agy::idle()
        };
        let resume = Intent::Resume {
            conversation: EARLIER.into(),
        };
        let end = bench.run(&agy, resume, make(), 3, Trouble::None);
        assert_eq!(end.outcome, Outcome::Confirmed);
        assert_eq!(end.agy.conversation, EARLIER);
        assert_eq!(end.agy.ran.len(), 1);
    }
}

/// What agy does only on a page of its own is done there, and the page is left again: the task the
/// person chose is stopped, one of two with the same command too, and agy takes every decision on
/// the files they judged, also where others on its list still wait.
#[test]
fn a_task_stops_and_files_are_reviewed_without_a_page_left_open() {
    let bench = Bench::new();
    let tasks: Vec<Task> = vec![
        ("16:53:10", "ping -t 127.0.0.1", true),
        ("16:55:02", "npm run dev", true),
        ("16:56:41", "ping -t 127.0.0.1", false),
        ("16:58:00", "ping -t 127.0.0.1", true),
    ];
    let reviews = vec![("plan_two.md", None), ("plan_one.md", None)];
    for (name, agy, asks) in starts().into_iter().filter(|(_, _, asks)| !asks) {
        let agy = Agy {
            tasks: tasks.clone(),
            reviews: reviews.clone(),
            ..agy
        };
        for (command, above, stopped) in [
            ("npm run dev", 0, Some(1)),
            ("ping -t 127.0.0.1", 1, Some(3)),
            // It ended by itself.
            ("make", 0, None),
        ] {
            let intent = Intent::StopTask {
                command: command.into(),
                above,
            };
            let end = bench.run(&agy, intent, make(), 4, Trouble::None);
            assert_eq!(end.outcome, Outcome::Confirmed, "{name} {asks}");
            assert_eq!(end.agy.over, None, "{name}");
            let mut expected = tasks.clone();
            if let Some(stopped) = stopped {
                expected[stopped].2 = false;
            }
            assert_eq!(end.agy.tasks, expected, "{name}");
            assert!(end.keeps(&agy.text), "{name}");
        }
        for decisions in [
            vec![("plan_one.md", false)],
            vec![("plan_one.md", true), ("plan_two.md", false)],
        ] {
            let intent = review(&decisions);
            let end = bench.run(&agy, intent, make(), 4, Trouble::None);
            assert_eq!(end.outcome, Outcome::Confirmed, "{name}");
            let mut reviewed = end.agy.reviewed.clone();
            reviewed.sort_unstable();
            assert_eq!(reviewed, decisions, "{name}");
            assert_eq!(end.agy.over, None, "{name}");
            assert!(end.keeps(&agy.text), "{name}");
        }
    }
}

fn review(decisions: &[(&str, bool)]) -> Intent {
    let owned = |(name, approve): &(&str, bool)| ((*name).to_owned(), *approve);
    Intent::Review {
        decisions: decisions.iter().map(owned).collect(),
    }
}

/// A file that waits no more keeps the others from being decided behind the person's back, and what
/// they decided on the list by hand is submitted on every way out of it, wherever the focus stands.
#[test]
fn what_was_decided_on_files_is_never_forgotten() {
    let bench = Bench::new();
    let gone = review(&[("plan_one.md", true), ("plan_none.md", true)]);
    let left = Agy {
        reviews: vec![("plan_two.md", None), ("plan_one.md", None)],
        ..Agy::idle()
    };
    let end = bench.run(&left, gone, make(), 4, Trouble::None);
    let changed = Outcome::Refused {
        typed: 1,
        reason: Stop::StateChanged,
    };
    assert_eq!(end.outcome, changed);
    assert_eq!(end.agy.reviews, left.reviews);
    for submits in [None, Some(true), Some(false)] {
        let agy = Agy {
            reviews: vec![("plan_two.md", None), ("plan_one.md", Some(true))],
            over: Some(Over::Reviews { submits }),
            ..Agy::idle()
        };
        let send = Intent::Send {
            text: "go on".into(),
        };
        for intent in [Intent::ClosePage, send] {
            let end = bench.run(&agy, intent.clone(), make(), 4, Trouble::None);
            assert_eq!(end.outcome, Outcome::Confirmed, "{submits:?} {intent:?}");
            assert_eq!(end.agy.reviewed, [("plan_one.md", true)], "{intent:?}");
            assert_eq!(end.agy.over, None, "{intent:?}");
        }
    }
}

/// A message in agy's box that only starts like a command for the shell never comes back as one.
#[test]
fn a_message_that_starts_like_a_command_comes_back_as_a_message() {
    let agy = Agy {
        text: "!important: read the notes".into(),
        ..Agy::idle()
    };
    let send = Intent::Send {
        text: "say the word done".into(),
    };
    let end = Bench::new().run(&agy, send, make(), 4, Trouble::None);
    assert_eq!(end.outcome, Outcome::Confirmed);
    assert_eq!(end.displaced, [" !important: read the notes"]);
}

/// The end of a terminal's answer, which agy takes for typing as it starts, is nobody's to have back.
#[test]
fn what_a_terminal_answered_is_no_draft() {
    let bench = Bench::new();
    for answered in ["2$y", "160t"] {
        let agy = Agy {
            text: answered.into(),
            ..Agy::idle()
        };
        let text = "say the word done";
        let end = bench.run(
            &agy,
            Intent::Send { text: text.into() },
            make(),
            4,
            Trouble::None,
        );
        assert_eq!(end.outcome, Outcome::Confirmed, "{answered}");
        assert_eq!(
            (end.got(text), end.displaced),
            (1, Vec::new()),
            "{answered}"
        );
    }
}

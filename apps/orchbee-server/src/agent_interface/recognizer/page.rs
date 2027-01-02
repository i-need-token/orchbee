//! agy's own pages, such as its settings, its tool servers or its list of earlier conversations,
//! read into what a conversation view draws itself: a title, tabs, a field, rows and what the
//! page's keys do. agy draws them all alike, so every page reads, one that a later agy adds too: a
//! row whose part in the page nothing tells is a line of text, and an action is only what the page's
//! own key hints name.
//!
//! A page stands under the prompt box, from below the box's lower rule to its key hints, or takes
//! the whole screen. In a window too low for it agy leaves the hints out, and a page then ends in
//! the count of its rows, or at the window's last row. The pages of agy's first run and of its
//! sign-in stand under its logo: they end in a row of buttons, in key hints, in a sentence that names
//! the keys, or in nothing of the kind.
//!
//! Under a page stand agy's footer and the person's own status line, or that line alone, whose rows
//! may look like the page's: the footer tells where the page ends, or else the key hints right over
//! what looks like nothing of agy's.
use std::ops::Range;

use orchbee_terminal_protocol::TerminalTextStyle;
use orchbee_workbench_protocol::{
    AgentInterfaceField, AgentInterfaceFormField, AgentInterfacePage, AgentInterfacePageAction,
    AgentInterfacePageAsk, AgentInterfaceRow, AgentInterfaceRowKind as Kind, AgentInterfaceTab,
    AgentInterfaceWindow, MAXIMUM_AGENT_INTERFACE_FORM_FIELDS,
    MAXIMUM_AGENT_INTERFACE_PAGE_ACTIONS, MAXIMUM_AGENT_INTERFACE_PAGE_ROWS,
};

use super::super::script::hinted;
use super::super::{AgentPage, Paging, Runs, Turns};
use super::strays::{char_width, width};
use super::{bare, status_line};

/// Whether a character is one of the blocks agy draws its logo in.
pub(super) const BLOCK: fn(char) -> bool = |c| matches!(c, '\u{2580}'..='\u{259f}');
/// How the key hints of most pages start.
const HINTS: &str = "Keyboard: ";
/// The page whose rows a blank one sets apart, each of them a choice all the same.
const SPACED: &str = "Diff (git)";
/// The page of agy's plugins, which draws a bullet before each one on offer, green before one that is
/// installed.
const PLUGINS: &str = "Plugins";
const GREEN: u32 = 0x0300_0002;
/// The page of the agents: the sub-agents in groups, those of an open one under it, and the agents
/// to choose from.
const AGENTS: &str = "Create New Agents";
/// How the row of a sub-agent starts under its group, before its state's mark and its name in
/// `Agent(…)`.
const MEMBER: &str = "|_ ";
/// What a plugin offers whose tool servers take settings, under what the page tells of it.
const OFFERED: &str = "Configure MCP servers...";
/// How the titles start of the pages that list what the person wrote in a conversation.
const WRITTEN: &str = "Rewind Conversation";
/// The pages whose search takes typed letters only, not a text put in whole.
const TYPED: [&str; 2] = ["Settings", "Switch Model"];
/// The marks agy draws before a choice that has a state.
const BULLETS: [char; 8] = ['●', '○', '▸', '▾', '✓', '✗', '□', '+'];
/// The buttons under a list left with some of its files undecided: agy sets the one the focus stands
/// on apart by a space at either side.
const SUBMITS: [&str; 2] = ["Submit", "Dismiss"];
/// The states agy draws before a choice that is on or off.
const STATES: [(&str, bool); 4] = [
    ("[x] ", true),
    ("[enabled] ", true),
    ("[ ] ", false),
    ("[disabled] ", false),
];
/// How a row starts under a list that says what more its choices do.
const TIP: &str = "Tip: ";
/// The states agy draws before the name of a file to review.
const REVIEWED: [&str; 3] = ["□ new ", "✓ approved ", "✗ rejected "];
/// What agy tells of a list in rows like those of its choices.
const FACTS: [&str; 5] = ["Workspace", "Global", "Shared", "Path", "Description"];
/// What a form says of the keys that take the page's mark from one of its fields to another.
const BETWEEN: &str = "move between fields";
/// The key that has a form taken wherever its mark stands.
const TAKES: &str = "ctrl+s";
/// What a page says a key does that only moves about in it. The conversation view does that itself.
const MOVES: [&str; 16] = [
    BETWEEN,
    "next field",
    "navigate",
    "scroll",
    "page",
    "bottom",
    "top",
    "half page",
    "top/bottom",
    "prev/next shelf",
    "next/prev diff",
    "cycle tabs",
    "switch tab",
    "switch view",
    "change",
    "action",
];
/// What a page says of the key that closes it.
const CLOSES: [&str; 9] = [
    "close",
    "return",
    "exit",
    "cancel",
    "dismiss",
    "go back",
    "back",
    "done",
    "clear search",
];
/// What a page says of a key that lets the person type over its marked row: nothing on the screen
/// then tells that the page's other keys do something else.
const TYPES_OVER: [&str; 1] = ["rename"];
/// The examples agy draws in an empty field as if they were typed there. It draws them faint, which
/// tells any other one.
const EXAMPLES: [&str; 2] = ["~/path/to/plugin", "authorization code..."];
/// The flag of a faint cell's style.
const FAINT: u16 = 1 << 2;
/// What the label of the field says that takes the code a page on the web gives who signs in there.
const CODE: &str = "authorization code";
/// How the label of a key starts that acts on the page and not on its marked row.
const WHOLE: [&str; 15] = [
    "add", "new", "create", "save", "submit", "refresh", "next", "back", "switch", "confirm",
    "complete", "cancel", "keep", "enter", "retry",
];
/// What the keys do that answer a question of the agent's or say more to a request, and how the last
/// answer to a request starts, which no page of agy's own offers.
const ANSWERS: [&str; 4] = ["skip", "submit", "submit all", "amend"];
const NO: &str = "No, ";
/// How a question ends that agy asks in a row of its own.
const YES_OR_NO: &str = "[y/N]:";

/// The key hints of a page: each part names some keys and what they do.
struct Hint {
    keys: Vec<String>,
    label: String,
    /// The screen's edge may have cut the label.
    cut: bool,
}

impl Hint {
    fn says(&self, words: &[&str]) -> bool {
        words.contains(&self.label.to_ascii_lowercase().as_str())
    }

    fn names(&self, key: &str) -> bool {
        self.keys.iter().any(|named| named == key)
    }

    /// Whether the key closes the page.
    fn closes(&self) -> bool {
        let label = self.label.to_ascii_lowercase();
        CLOSES
            .iter()
            .any(|word| label.starts_with(word) || (self.cut && word.starts_with(&label)))
    }

    /// The keys that go from one tab to the next, where these are such ones.
    fn turns(&self) -> Option<Turns> {
        if !self.says(&["cycle tabs", "switch tab", "switch view", "next", "back"]) {
            None
        } else if self.names("→") || self.names("←") {
            Some(Turns::Arrows)
        } else {
            self.names("tab").then_some(Turns::Tab)
        }
    }
}

/// The hint among `hints` whose key says yes to all the page shows, which the person reads first, as
/// in `y / enter Install`, or in `y Install` beside keys that scroll, as agy draws it from 1.6.4 on.
/// Where the page only asks a question, it names no keys that scroll.
fn confirming(hints: &[Hint]) -> Option<&Hint> {
    let scrolls = hints.iter().any(|hint| hint.says(&["scroll"]));
    let alone = |hint: &Hint| scrolls && hint.keys.len() == 1;
    (hints.iter()).find(|hint| hint.names("y") && (hint.names("enter") || alone(hint)))
}

/// Whether `name` is a key as agy names it in a hint, and whether it is more than a character,
/// which a line of text may start with too.
fn key(name: &str) -> Option<bool> {
    let bare = ["ctrl+", "shift+", "alt+"]
        .iter()
        .fold(name, |rest, modifier| {
            rest.strip_prefix(modifier).unwrap_or(rest)
        });
    let character = bare.len() == 1 && bare.bytes().all(|b| b.is_ascii_graphic());
    let range =
        matches!(bare.as_bytes(), [from, b'-', to] if from.is_ascii_digit() && to.is_ascii_digit());
    let named = matches!(
        bare,
        "↑" | "↓"
            | "↑↓"
            | "←"
            | "→"
            | "⌫"
            | "enter"
            | "esc"
            | "tab"
            | "space"
            | "backspace"
            | "delete"
            | "home"
            | "end"
            | "pgup"
            | "pgdown"
            | "f1"
            | "f2"
            | "f3"
            | "f4"
            | "f5"
            | "f6"
            | "f7"
            | "f8"
            | "f9"
    );
    if named || (character && bare.len() < name.len()) {
        Some(true)
    } else {
        (character || range).then_some(false)
    }
}

/// One part of the hints, such as `enter / ctrl+s Install` or `y/n Approve/reject`.
fn part(text: &str) -> Option<Hint> {
    let mut words = text.split(' ').peekable();
    let first = words.next()?;
    let group = |word: &str| -> Option<Vec<String>> {
        if key(word).is_some() {
            return Some(vec![word.to_owned()]);
        }
        let names: Vec<String> = word.split('/').map(str::to_owned).collect();
        names
            .iter()
            .all(|name| key(name).is_some())
            .then_some(names)
    };
    let mut keys = group(first)?;
    while words.peek() == Some(&"/") {
        words.next();
        keys.extend(group(words.next()?)?);
    }
    let label: Vec<&str> = words.collect();
    // The footer says what its key is for: `esc to cancel`, `? for shortcuts`.
    if matches!(label.first(), Some(&("to" | "for" | "again"))) {
        return None;
    }
    Some(Hint {
        keys,
        label: label.join(" "),
        cut: false,
    })
}

/// The parts of a row of hints: every one names a key, and one of them more than a character.
fn parts(text: &str, columns: u16) -> Option<Vec<Hint>> {
    let mut hints = Vec::new();
    for stretch in text.split(" · ").flat_map(|part| part.split("  ")) {
        let stretch = stretch.trim();
        if !stretch.is_empty() {
            hints.push(part(stretch)?);
        }
    }
    let named = (hints.iter())
        .flat_map(|hint| &hint.keys)
        .any(|name| key(name) == Some(true));
    // A character two cells wide may leave the last one free.
    if let Some(last) = hints.last_mut() {
        last.cut = width(text) + 1 >= usize::from(columns);
    }
    named.then_some(hints)
}

/// The keys a sentence names in place of hints, as in `Press Enter to retry or Esc to close.`
fn sentence(text: &str) -> Option<Vec<Hint>> {
    let said = text.trim().strip_prefix("Press ")?;
    (said.trim_end_matches('.').split(" or "))
        .map(|named| {
            let (name, label) = named.split_once(" to ")?;
            let name = name.to_ascii_lowercase();
            (key(&name) == Some(true)).then(|| Hint {
                keys: vec![name],
                label: label.to_owned(),
                cut: false,
            })
        })
        .collect()
}

/// The parts of `row` where it says what its keys do. One such as `↑ 12k ↓ 3k` counts something.
fn hinted_row(row: &str, columns: u16) -> Option<Vec<Hint>> {
    let names = |hint: &Hint| hint.label.starts_with(char::is_alphabetic);
    parts(row, columns).filter(|hints| hints.iter().any(names))
}

/// Whether `row` says what the keys do, as the last row does that agy draws over its footer in a
/// page, a dialog or a menu.
pub(super) fn names_keys(row: &str, columns: u16) -> bool {
    row.starts_with(HINTS) || sentence(row).is_some() || hinted_row(row, columns).is_some()
}

/// Whether `row` looks like one of a menu that completes a draft: the marked choice, its key hints,
/// or the turning mark of one still looked up.
pub(super) fn of_menu(row: &str, columns: u16) -> bool {
    let line = Line::new(0, row);
    line.marked || still(line.text) != line.text || names_keys(row, columns)
}

/// Whether `row` is one that agy draws at the foot of a page or of a menu.
pub(super) fn draws(row: &str, columns: u16) -> bool {
    of_menu(row, columns) || ruled(row, columns)
}

/// What stands under a page on a screen of `rows`: agy's `footer`, the person's own status line,
/// both or neither.
struct Below<'a> {
    rows: &'a [&'a str],
    columns: u16,
    footer: &'a dyn Fn(&str) -> bool,
}

impl Below<'_> {
    /// Whether agy's footer stands right under the row before `end`, and under it no more than a
    /// status line.
    fn sealed(&self, end: usize) -> bool {
        let below = status_line::shown(self.rows, end);
        (self.rows.get(below.start)).is_some_and(|row| (self.footer)(row))
            && status_line::shown(self.rows, below.start + 1).len() <= status_line::ROWS
    }

    /// Whether a status line may be all that stands from `end` on, for a page that starts at the row
    /// `start`: under agy's footer stands nothing of the page.
    fn fits(&self, start: usize, end: usize) -> bool {
        status_line::shown(self.rows, end).len() <= status_line::ROWS
            && !(self.rows[start..end].iter()).any(|row| (self.footer)(row))
    }

    /// Whether nothing from `end` on is of the page that starts at the row `start`, as far as looks
    /// tell.
    fn unlike(&self, start: usize, end: usize) -> bool {
        let agys = |row: &&str| (self.footer)(row) || draws(row, self.columns);
        self.sealed(end) || self.fits(start, end) && !self.rows[end..].iter().any(agys)
    }
}

/// The rows of a page's key hints, from the row `start` on, and what they say. Where `known`, no row
/// of the conversation stands from there on.
fn hints(below: &Below<'_>, start: usize, known: bool) -> Option<(Range<usize>, Vec<Hint>)> {
    let (rows, columns) = (below.rows, below.columns);
    if let Some(first) = (start..rows.len()).rfind(|&row| rows[row].starts_with(HINTS)) {
        let mut text = rows[first][HINTS.len()..].to_owned();
        let mut end = first + 1;
        while let Some(row) = rows.get(end).filter(|row| !row.is_empty()) {
            let more = row.trim_start();
            if row.len() == more.len() {
                // A hint broken inside its label goes on in the first column.
                let word = more.split(' ').next().unwrap_or_default();
                if width(rows[end - 1]) + 1 + width(word) <= usize::from(columns) {
                    break;
                }
                text.push(' ');
            } else if parts(more, columns).is_some() {
                text.push_str("  ");
            } else {
                break;
            }
            text.push_str(more);
            end += 1;
        }
        let edge = rows[end - 1];
        let mut hints: Vec<Hint> = (text.split("  "))
            .filter_map(|stretch| part(stretch.trim()))
            .collect();
        if let Some(last) = hints.last_mut() {
            last.cut = width(edge) + 1 >= usize::from(columns);
        }
        return (below.sealed(end) || below.fits(first, end)).then_some((first..end, hints));
    }
    let hinted = |row: &usize| hinted_row(rows[*row], columns).is_some();
    let mut groups = Vec::new();
    let mut end = rows.len();
    while let Some(last) = (start..end).rfind(hinted) {
        end = (start..last)
            .rfind(|row| !hinted(row))
            .map_or(start, |row| row + 1);
        groups.push(end..last + 1);
    }
    let sealed = groups.iter().find(|group| below.sealed(group.end));
    let group = sealed.or_else(|| {
        let (lowest, above) = groups.split_first()?;
        let asked = || asked(rows, lowest.start, columns);
        // Without the footer nothing tells which of several in a page are agy's, as a status line may
        // name keys too.
        let whole = match known.then_some(start).or_else(asked) {
            Some(first) => {
                above.iter().all(|group| group.end <= first) && below.fits(first, lowest.end)
            }
            None => below.unlike(lowest.start, lowest.end),
        };
        whole.then_some(lowest)
    })?;
    let hints = (group.clone()).filter_map(|row| parts(rows[row], columns));
    Some((group.clone(), hints.flatten().collect()))
}

/// Whether `row` is a rule from its first column on.
fn rule(row: &str) -> bool {
    row.starts_with('─') && row.chars().all(|c| c == '─')
}

/// Whether `row` is a rule as wide as the screen.
fn ruled(row: &str, columns: u16) -> bool {
    rule(row) && width(row) == usize::from(columns)
}

/// The title of the request that stands above the row `end`, a rule under it, below the
/// conversation in which it asks.
fn asked(rows: &[&str], end: usize, columns: u16) -> Option<usize> {
    let rule = (1..end).rfind(|&row| ruled(rows[row], columns))?;
    (!rows[rule - 1].is_empty() && !rows[rule - 1].starts_with(' ')).then_some(rule - 1)
}

/// The first row under agy's prompt box, which stays above most of its pages.
fn under_box(rows: &[&str], columns: u16) -> Option<usize> {
    (0..rows.len()).rev().find_map(|top| {
        if !ruled(rows[top], columns) || !rows.get(top + 1)?.starts_with(['>', '!']) {
            return None;
        }
        let bottom = (top + 2..rows.len()).find(|&row| ruled(&bare(rows[row]), columns))?;
        rows[top + 2..bottom]
            .iter()
            .all(|row| row.is_empty() || row.starts_with("  "))
            .then_some(bottom + 1)
    })
}

/// The first row under agy's logo, over which no part of it stands beside a text, as on the main
/// screen.
fn under_logo(rows: &[&str]) -> Option<usize> {
    let logo = |row: usize| Line::new(row, rows[row]).logo();
    let last = (0..rows.len()).rfind(|&row| logo(row))?;
    let above = (0..last).rev().find(|&row| !logo(row));
    let alone = above.is_none_or(|row| !rows[row].contains(BLOCK));
    let apart = rows.get(last + 1).is_some_and(|row| row.is_empty());
    (alone && apart).then_some(last + 1)
}

/// A row of a page: where it stands on the screen, and its text with the column that starts in.
#[derive(Clone, Copy)]
struct Line<'a> {
    row: usize,
    drawn: &'a str,
    column: usize,
    text: &'a str,
    /// The page's mark stands before the text.
    marked: bool,
    /// It is the choice a list keeps, which shows a star once the mark left the list.
    kept: bool,
    /// It is the one in use of a list that draws a bullet before that one alone.
    used: bool,
    /// It is a plugin on offer that is installed.
    installed: bool,
}

impl<'a> Line<'a> {
    fn new(row: usize, drawn: &'a str) -> Self {
        let text = drawn.trim_start();
        let column = drawn.len() - text.len();
        let plain = Self {
            row,
            drawn,
            column,
            text,
            marked: false,
            kept: false,
            used: false,
            installed: false,
        };
        let Some(rest) = text.strip_prefix(['>', '›']) else {
            return plain;
        };
        let behind = rest.trim_start();
        let gap = rest.len() - behind.len();
        if rest.is_empty() {
            Self {
                column: column + 2,
                text: "",
                marked: true,
                ..plain
            }
        } else if gap > 0 {
            Self {
                column: column + 1 + gap,
                text: behind,
                marked: true,
                ..plain
            }
        } else {
            plain
        }
    }

    const fn blank(&self) -> bool {
        self.text.is_empty() && !self.marked
    }

    /// The spaces before the row, the page's mark counted as text.
    fn indent(&self) -> usize {
        self.drawn.len() - self.drawn.trim_start().len()
    }

    /// The row as it stands from the column `from` on, without a turning mark.
    fn shown(&self, from: usize) -> String {
        let (before, text) = self.drawn.split_at(self.indent());
        format!("{}{}", &before[from.min(before.len())..], still(text))
    }

    /// The row in a list of what the person wrote: the page's mark stands at the edge there, and one
    /// further in is a quote of theirs.
    fn written(self) -> Self {
        if !self.marked || self.indent() == 0 {
            return self;
        }
        Self {
            column: self.indent(),
            text: self.drawn.trim_start(),
            marked: false,
            ..self
        }
    }

    /// Whether the row starts with its number in a list.
    fn numbered(&self) -> bool {
        (self.text.split_once(". "))
            .is_some_and(|(number, _)| number.parse::<u8>().is_ok_and(|number| number < 100))
    }

    /// Whether the row is a part of agy's logo alone, drawn in blocks.
    fn logo(&self) -> bool {
        self.text.contains(BLOCK) && self.text.chars().all(|c| c == ' ' || BLOCK(c))
    }

    /// Whether the row tells something of the rows around it, and no one chooses it.
    fn tells(&self) -> bool {
        let named = |name: &&str| {
            self.text
                .strip_prefix(*name)
                .is_some_and(|rest| rest.starts_with(':'))
        };
        FACTS.iter().any(named) || self.text == "No hooks configured"
    }
}

/// `text` without the turning mark agy draws before what it is busy with, which would make each of
/// its drawings another text.
pub(super) fn still(text: &str) -> &str {
    let behind = text.strip_prefix(|c: char| matches!(c, '\u{2801}'..='\u{28ff}'));
    behind
        .filter(|behind| behind.starts_with(' '))
        .map_or(text, str::trim_start)
}

/// The stretches of `text` that two spaces or more set apart, each with the column it starts in.
pub(super) fn stretches(text: &str) -> Vec<(usize, &str)> {
    let mut found = Vec::new();
    let (mut rest, mut column) = (text, 0);
    while !rest.is_empty() {
        let (stretch, after) = rest.split_once("  ").unwrap_or((rest, ""));
        let shown = stretch.trim_start();
        if !shown.is_empty() {
            found.push((column + stretch.len() - shown.len(), shown));
        }
        column += width(stretch) + 2;
        rest = after;
    }
    found
}

/// The styles of a screen's cells.
struct Looks<'a>(&'a [Runs]);

impl Looks<'_> {
    /// The style of the cell at `column` of `row`, none where it is plain or not known.
    fn at(&self, row: usize, column: usize) -> Option<TerminalTextStyle> {
        (self.0.get(row)?.iter())
            .find(|(run, _)| run.contains(&column))
            .map(|(_, style)| *style)
    }
}

/// A row of tabs.
struct Tabs {
    /// The page's title, where the row starts with it.
    title: Option<String>,
    tabs: Vec<AgentInterfaceTab>,
    turns: Option<Turns>,
}

/// The tabs `line` shows: a row that names the key that goes on to the next one, or whose current
/// tab is underlined, or, as the page's first row, a title and the views `views` go through.
fn tabs(line: &Line<'_>, looks: &Looks<'_>, views: bool) -> Option<Tabs> {
    let (text, named) = match line.text.rsplit_once("   (") {
        Some((text, hint)) if hint.ends_with("to cycle)") || hint.ends_with("to switch)") => {
            (text.trim_end(), Some(hint))
        }
        _ => (line.text, None),
    };
    let mut found = stretches(text);
    let style = |column: usize| looks.at(line.row, line.column + column);
    let underlined = |(column, label): &(usize, &str)| {
        (*column..column + width(label))
            .any(|cell| style(cell).is_some_and(|style| style.underline != 0))
    };
    let gap = |found: &[(usize, &str)]| match found {
        [(first, title), (second, _), ..] => second - first - width(title),
        _ => 0,
    };
    let mut title = None;
    if named.is_some() {
        // Three spaces set a title apart from the tabs, four one tab from the next.
        if found.len() > 2 && gap(&found) == 3 {
            title = Some(found.remove(0).1.to_owned());
        }
    } else if views && found.len() > 2 && !line.marked && !found.iter().any(underlined) {
        title = Some(found.remove(0).1.to_owned());
    } else if found.len() < 2 || !found.iter().any(underlined) {
        return None;
    }
    let current = found.iter().position(underlined).or_else(|| {
        let mut set_apart = (0..found.len()).filter(|&tab| style(found[tab].0).is_some());
        set_apart.next().filter(|_| set_apart.next().is_none())
    });
    Some(Tabs {
        title,
        tabs: (found.iter().enumerate())
            .map(|(tab, (_, label))| AgentInterfaceTab {
                label: label.trim_start_matches("✓ ").to_owned(),
                current: current == Some(tab),
            })
            .collect(),
        turns: named.map(|hint| {
            if hint.contains('→') {
                Turns::Arrows
            } else {
                Turns::Tab
            }
        }),
    })
}

/// The part of its rows a page says it shows, as `[1-21 of 23 items]` or `(1–22 of 114 lines)`.
fn window(text: &str) -> Option<AgentInterfaceWindow> {
    let inner = (text
        .strip_prefix('[')
        .and_then(|text| text.strip_suffix(" items]")))
    .or_else(|| text.strip_prefix('(')?.strip_suffix(" lines)"))?;
    let (shown, total) = inner.split_once(" of ")?;
    let (first, last) = shown.split_once(['-', '–'])?;
    Some(AgentInterfaceWindow {
        first: first.parse().ok()?,
        last: last.parse().ok()?,
        total: total.parse().ok()?,
    })
}

/// How many choices `text` says stand above or below those shown, as `↑ 2 more` or `↓ 3 more`, and
/// whether it is below.
fn further(text: &str) -> Option<(bool, u32)> {
    let below = text.strip_prefix("↓ ");
    let count = below.or_else(|| text.strip_prefix("↑ "))?;
    Some((below.is_some(), count.strip_suffix(" more")?.parse().ok()?))
}

/// The search field `text` shows, and whether it looks only once Enter is pressed: agy says so
/// behind what is typed, where the row has room for it.
fn search(text: &str) -> Option<(AgentInterfaceField, bool)> {
    let field = |text: &str, hint: Option<&str>| AgentInterfaceField {
        text: text.to_owned(),
        hint: hint.map(str::to_owned),
        search: true,
        fillable: true,
    };
    if text.starts_with("Type to search ") {
        return Some((field("", Some(text)), false));
    }
    let shown = text.strip_prefix("Search:")?.trim_start();
    if shown == "type to filter..." {
        return Some((field("", Some(shown)), false));
    }
    let waits = shown.strip_suffix("(enter to search)");
    let looked = || shown.strip_suffix("(type to continue searching)");
    let typed = waits.or_else(looked).unwrap_or(shown).trim_end();
    Some((field(typed, None), waits.is_some()))
}

/// A field that takes a value, `label` over or beside it. Its text ends the row `line`.
fn value(label: &str, text: &str, line: &Line<'_>, looks: &Looks<'_>) -> AgentInterfaceField {
    let label = label.trim_end_matches(['*', ' ', ':']);
    let column = width(line.drawn) - width(text);
    let faint = (looks.at(line.row, column)).is_some_and(|style| style.flags & FAINT != 0);
    let text = if faint || EXAMPLES.contains(&text) {
        ""
    } else {
        text
    };
    AgentInterfaceField {
        text: text.to_owned(),
        hint: Some(label.to_owned()).filter(|label| !label.is_empty()),
        search: false,
        fillable: true,
    }
}

/// Takes the field that takes a value out of `lines`, with what agy says of its text: the text
/// behind the page's mark under a label, the one a branch leads to from the marked row, the one a
/// rule is typed in, the one for the code of a sign-in, or, where the marked row of a list takes
/// text, `adds`, the one behind its plus.
fn valued(
    lines: &mut Vec<Line<'_>>,
    looks: &Looks<'_>,
    adds: bool,
) -> Option<(AgentInterfaceField, Option<String>)> {
    let code = |line: &Line<'_>| line.text.contains(CODE) && line.text.ends_with(':');
    let code = lines.iter().position(code);
    let marked = lines.iter().position(|line| line.marked);
    if let Some(at) = marked.filter(|_| code.is_none()) {
        let line = lines[at];
        // The list stays drawn around the field and takes no key.
        if adds {
            let text = line.text.trim_start_matches('+').trim_start();
            let (label, text) = (text.split_once(": "))
                .or_else(|| Some((text.strip_suffix(':')?, "")))
                .filter(|(label, _)| !label.contains(['/', '\\']))
                .unwrap_or(("", text));
            let field = value(label, text.trim_start(), &line, looks);
            let said = (lines.get(at + 1))
                .filter(|below| below.column > line.column || below.text.starts_with("└─"))
                .map(|below| below.text.trim_start_matches(['└', '─', ' ', '✗', '✓']));
            let said = said.map(str::to_owned);
            lines.clear();
            return Some((field, said));
        }
        if at > 0 && lines[at - 1].text.ends_with(':') && !line.numbered() {
            let label = lines[at - 1].text;
            lines.drain(at - 1..=at);
            return Some((value(label, line.text, &line, looks), None));
        }
        let below = lines.get(at + 1).copied()?;
        let text = below.text.strip_prefix("└─")?.trim_start();
        lines.drain(at..=at + 1);
        return Some((value(line.text, text, &below, looks), None));
    }
    let at = code.or_else(|| {
        (lines.iter()).position(|line| {
            line.text.starts_with("Enter ") && line.text.ends_with(':') && !line.text.contains("  ")
        })
    })?;
    let label = lines[at];
    let next = (at + 1..lines.len()).find(|&line| !lines[line].blank());
    let typed = next.filter(|&line| !lines[line].text.starts_with("Format:"));
    let field = typed.map_or_else(
        || value(label.text, "", &label, looks),
        |line| value(label.text, lines[line].text, &lines[line], looks),
    );
    lines.drain(at..=typed.unwrap_or(at));
    Some((field, None))
}

/// Takes the fields of a form out of `lines`, each a label, what agy says of it and a branch to what
/// it holds, with the one the page's mark stands on and the row of the screen its label stands in.
fn form(
    lines: &mut Vec<Line<'_>>,
    looks: &Looks<'_>,
) -> (Vec<AgentInterfaceFormField>, Option<(usize, usize)>) {
    let (mut fields, mut mark) = (Vec::new(), None);
    while let Some(held) = lines.iter().position(|line| line.text.starts_with("└─")) {
        let branch = lines[held];
        let named = |line: &Line<'_>| !line.blank() && line.column < branch.column;
        let Some(at) = lines[..held].iter().rposition(named) else {
            lines.remove(held);
            continue;
        };
        let (label, required) = match lines[at].text.split_once(" *") {
            Some((label, "" | " required")) => (label, true),
            // The edge that cuts a label takes its star too, and so far agy requires every value.
            _ => (lines[at].text, lines[at].text.ends_with("...")),
        };
        let text = branch.text.trim_start_matches(['└', '─']).trim_start();
        // agy draws an example in an empty field alone.
        let shown = value(label, text, &branch, looks).text;
        let empty =
            !text.is_empty() && (shown.is_empty() || shown.strip_prefix("Enter ") == Some(label));
        let marked = lines[at].marked;
        if marked {
            mark = Some((fields.len(), lines[at].row));
        }
        let about: Vec<&str> = lines[at + 1..held].iter().map(|line| line.text).collect();
        fields.push(AgentInterfaceFormField {
            label: label.to_owned(),
            about: Some(about.join(" ")).filter(|about| !about.is_empty()),
            // Of what takes several rows the marked field shows the last one, and any other field
            // the beginning.
            cut: !empty && (marked || text.ends_with("...")),
            text: if empty { String::new() } else { shown },
            required,
        });
        lines.drain(at..=held);
    }
    fields.truncate(MAXIMUM_AGENT_INTERFACE_FORM_FIELDS);
    (
        fields,
        mark.filter(|(at, _)| *at < MAXIMUM_AGENT_INTERFACE_FORM_FIELDS),
    )
}

/// The key that has a form taken, as its hints name it.
fn takes(hints: &[Hint]) -> Vec<AgentInterfacePageAction> {
    (hints.iter())
        .find(|hint| hint.names(TAKES) && !hint.label.is_empty())
        .map(|hint| AgentInterfacePageAction {
            key: TAKES.to_owned(),
            label: hint.label.clone(),
            on_row: false,
        })
        .into_iter()
        .collect()
}

/// Takes the open field for an answer of one's own to a question out of `lines`, and the options
/// above it with it, which take no key meanwhile.
fn own_answer(lines: &mut Vec<Line<'_>>) -> Option<AgentInterfaceField> {
    let at = lines.iter().position(|line| line.text == "Your answer:")?;
    let shown: Vec<&str> = lines[at + 1..].iter().map(|line| line.text).collect();
    let field = AgentInterfaceField {
        text: shown.join(" ").trim_end().to_owned(),
        hint: None,
        search: false,
        fillable: true,
    };
    let options = lines[..at].iter().position(Line::numbered);
    lines.truncate(options.unwrap_or(at));
    Some(field)
}

/// The column of the screen in which most of the choices `lines` that have a value show it.
fn valued_at(lines: &[&Line<'_>]) -> Option<usize> {
    let columns: Vec<usize> = (lines.iter())
        .filter_map(|line| Some(line.column + stretches(line.text).get(1)?.0))
        .collect();
    let at = *columns
        .iter()
        .max_by_key(|at| columns.iter().filter(|other| other == at).count())?;
    let shared = columns.iter().filter(|column| **column == at).count();
    (shared > 1 && shared * 2 > columns.len()).then_some(at)
}

/// `text` in two before the character in the column `at` of it.
fn cells(text: &str, at: usize) -> Option<(&str, &str)> {
    let mut column = 0;
    let (byte, _) = text.char_indices().find(|(_, character)| {
        let here = column;
        column += char_width(*character);
        here >= at
    })?;
    Some(text.split_at(byte))
}

/// `text` in two at the column `at` of it, where a word starts there.
fn split_at_column(text: &str, at: usize) -> Option<(&str, &str)> {
    let (name, value) = cells(text, at)?;
    (name.ends_with(' ') && !value.starts_with(' ')).then(|| (name.trim_end(), value))
}

/// `rows` without what agy frames to the right of a list, an example of its marked choice.
fn unframed<'a>(rows: &[&'a str]) -> Vec<&'a str> {
    let mut frame = None;
    let mut unframed = |row: &'a str| {
        if let Some((beside, _)) = row.split_once("  ╭─") {
            frame = (!beside.trim().is_empty()).then(|| width(beside) + 2);
        }
        let (beside, framed) = cells(row, frame?)?;
        frame = frame.filter(|_| framed.starts_with(['╭', '│']));
        framed
            .starts_with(['╭', '│', '╰'])
            .then(|| beside.trim_end())
    };
    rows.iter()
        .map(|row| unframed(row).unwrap_or(row))
        .collect()
}

/// How a page lists its choices.
#[derive(Clone, Copy, PartialEq, Eq)]
enum List {
    /// One under the other, up to a blank row.
    Close,
    /// With blank rows between them.
    Spaced,
    /// Spaced too, each a message of the person's, which may look like anything else on a page.
    Written,
    /// Spaced too, all that stands further in than the page's headings, however far.
    Agents,
}

/// What a choice says: its name, what stands beside it, in the column `at` of the screen where it
/// shares one with the others of its list, and whether it is on.
fn choice(line: &Line<'_>, looks: &Looks<'_>, at: Option<usize>) -> AgentInterfaceRow {
    let (mut text, mut checked) = (line.text, None);
    if let Some((rest, on)) =
        (STATES.iter()).find_map(|(state, on)| Some((text.strip_prefix(state)?, *on)))
    {
        (text, checked) = (rest.trim_start(), Some(on));
    }
    let member = text.strip_prefix(MEMBER);
    let text = still(member.unwrap_or(text))
        .trim_start_matches(['●', '*'])
        .trim_start();
    let column = line.column + width(line.text) - width(text);
    let mut apart = stretches(text).into_iter().map(|(_, stretch)| stretch);
    let name = apart.next().unwrap_or(text);
    let beside: Vec<&str> = apart.collect();
    let shared = at.and_then(|at| split_at_column(name, at.checked_sub(column)?));
    let (name, beside) = match shared {
        _ if line.kept => (name, "current".to_owned()),
        _ if REVIEWED.iter().any(|state| name.starts_with(state)) => (name, beside.join(" · ")),
        Some((name, value)) if beside.is_empty() => (name, value.to_owned()),
        _ if beside.is_empty() => named(name, line.row, column, looks),
        _ => (name, beside.join(" · ")),
    };
    let name = match member.and_then(|_| name.strip_prefix("Agent(")) {
        // One with a model of its own names that behind.
        Some(called) => called.split_once(") · ").map_or_else(
            || called.strip_suffix(')').unwrap_or(called).to_owned(),
            |(name, model)| format!("{name} · {model}"),
        ),
        None => name.to_owned(),
    };
    AgentInterfaceRow {
        kind: Kind::Choice,
        text: if line.used {
            format!("{name} (current)")
        } else if line.installed {
            format!("✓ {name}")
        } else {
            name
        },
        value: Some(beside).filter(|beside| !beside.is_empty()),
        marked: line.marked,
        checked,
        nested: member.is_some(),
    }
}

/// The name `text` starts with and what follows it, where agy sets only the name apart by its
/// style: `text` starts at `column` of `row`.
fn named<'a>(text: &'a str, row: usize, column: usize, looks: &Looks<'_>) -> (&'a str, String) {
    let Some(style) = looks.at(row, column) else {
        return (text, String::new());
    };
    let mut at = column;
    let end = text.char_indices().find_map(|(byte, character)| {
        let here = at;
        at += width(character.encode_utf8(&mut [0; 4]));
        let apart = looks.at(row, here) != Some(style);
        (apart && matches!(character, ' ' | ':')).then_some(byte)
    });
    match end.map(|end| text.split_at(end)) {
        // A space inside the name may be plain too: what follows must be drawn otherwise.
        Some((name, rest)) => {
            let after = rest.trim_start_matches([':', ' ']);
            let starts = column + width(name) + width(rest) - width(after);
            if after.is_empty() || looks.at(row, starts) == Some(style) {
                (text, String::new())
            } else {
                (name, after.to_owned())
            }
        }
        None => (text, String::new()),
    }
}

/// The title of the rows under it that a rule is drawn around, as in `── Google Workspace ──`.
fn shelf(text: &str) -> Option<&str> {
    let title = text.strip_prefix("── ")?.trim_end_matches(['─', ' ']);
    (!title.is_empty()).then_some(title)
}

/// The rows of a page and the row of the screen each stands in.
#[derive(Default)]
struct Rows {
    shown: Vec<AgentInterfaceRow>,
    lines: Vec<usize>,
}

impl Rows {
    fn push(&mut self, line: &Line<'_>, row: AgentInterfaceRow) {
        self.shown.push(row);
        self.lines.push(line.row);
    }

    fn text(&mut self, line: &Line<'_>, kind: Kind, text: String) {
        let row = AgentInterfaceRow {
            marked: kind == Kind::Choice && line.marked,
            kind,
            text,
            value: None,
            checked: None,
            nested: false,
        };
        self.push(line, row);
    }

    /// Whether the last row belongs to a list.
    fn lists(&self) -> bool {
        (self.shown.last()).is_some_and(|row| matches!(row.kind, Kind::Choice | Kind::Detail))
    }

    /// Without the blank rows at either end, those that follow another, and those in a list.
    fn tidied(self) -> Self {
        let mut kept = Self::default();
        let blank = |row: &AgentInterfaceRow| row.text.is_empty();
        let mut waiting = None;
        for (row, line) in self.shown.into_iter().zip(self.lines) {
            if blank(&row) {
                waiting = Some((row, line));
                continue;
            }
            let listed = row.kind == Kind::Button || kept.lists() && row.kind == Kind::Choice;
            if let Some((gap, at)) = waiting.take().filter(|_| !kept.shown.is_empty() && !listed) {
                kept.shown.push(gap);
                kept.lines.push(at);
            }
            kept.shown.push(row);
            kept.lines.push(line);
        }
        kept.shown.truncate(MAXIMUM_AGENT_INTERFACE_PAGE_ROWS);
        kept.lines.truncate(MAXIMUM_AGENT_INTERFACE_PAGE_ROWS);
        kept
    }
}

/// Puts the choice in use of a list into the column of its others, where agy draws a bullet before
/// that one alone and leaves the bullet's cell free before the others.
fn bullet_apart(lines: &mut [Line<'_>]) {
    for run in lines.chunk_by_mut(|above, below| above.blank() == below.blank()) {
        let mut bulleted = (0..run.len()).filter(|&at| run[at].text.starts_with("● "));
        let (Some(at), None) = (bulleted.next(), bulleted.next()) else {
            continue;
        };
        let bullet = run[at].column;
        let stand = |column: usize| run.iter().filter(move |line| line.column == column);
        let listed = [bullet, bullet + 2]
            .iter()
            .any(|&column| stand(column).any(|line| line.marked));
        if listed && stand(bullet).count() == 1 && stand(bullet + 2).next().is_some() {
            let line = &mut run[at];
            line.text = line.text.trim_start_matches("● ");
            line.column = bullet + 2;
            line.used = true;
        }
    }
}

/// Sets the agent in use apart by a word: agy draws a bullet before that one alone, and the page's
/// mark may stand in another part of the page.
fn agent_in_use(lines: &mut [Line<'_>]) {
    let bulleted =
        (lines.iter_mut()).find_map(|line| Some((line.text.strip_prefix('●')?.trim_start(), line)));
    if let Some((name, line)) = bulleted {
        line.column += width(line.text) - width(name);
        (line.text, line.used) = (name, true);
    }
}

/// The rows `lines` show, one of which may show `buttons`. In a `list` the marked row and those that
/// start in the same column are choices.
fn rows(
    lines: &[Line<'_>],
    looks: &Looks<'_>,
    list: Option<List>,
    aside: bool,
    buttons: Option<&Buttons<'_>>,
) -> Rows {
    let mut out = Rows::default();
    let written = list == Some(List::Written);
    let agents = list == Some(List::Agents);
    let mut marks = lines.iter().filter(|line| line.marked);
    let mark = marks
        .next()
        .filter(|_| list.is_some() && marks.next().is_none());
    let base = (lines.iter().filter(|line| !line.blank()))
        .map(Line::indent)
        .min()
        .unwrap_or(0);
    // What a choice offers stands further in than the list it is part of.
    let column = mark.map_or(usize::MAX, |mark| {
        let around = (lines.iter())
            .filter(|line| mark.text == OFFERED && !line.blank())
            .map(|line| line.column);
        around.min().unwrap_or(mark.column)
    });
    for run in lines.chunk_by(|above, below| above.blank() == below.blank()) {
        let Some(first) = run.first().filter(|line| !line.blank()) else {
            out.text(&run[0], Kind::Text, String::new());
            continue;
        };
        let chosen = |line: &Line<'_>| {
            let stands = if agents {
                line.column > 0
            } else {
                line.column == column
            };
            line.marked || stands && (written || !line.tells())
        };
        let bulleted = |line: &Line<'_>| {
            line.text.starts_with(BULLETS)
                || STATES.iter().any(|(state, _)| line.text.starts_with(state))
        };
        let listed = mark.is_some()
            && (list != Some(List::Close)
                || run.iter().any(|line| line.marked || line.kept)
                || run
                    .iter()
                    .any(|line| line.column == column && bulleted(line))
                || (first.column < column && run.iter().any(chosen)));
        // An open choice stands above what it offers, among the others of its own list.
        let over = |at: usize| run[at].column < column && run.get(at + 1).is_some_and(chosen);
        let outer = (listed.then(|| (0..run.len()).filter(|&at| over(at))))
            .into_iter()
            .flatten()
            .collect::<Vec<_>>();
        let outer = match outer.as_slice() {
            [open] if !agents => (run.iter().enumerate())
                .any(|(at, line)| at != *open && line.column == run[*open].column)
                .then(|| run[*open].column),
            _ => None,
        };
        let siblings: Vec<&Line<'_>> = (run.iter())
            .filter(|line| line.column == outer.unwrap_or(column) && !line.tells())
            .collect();
        let values = valued_at(&siblings).filter(|_| !agents);
        for (at, line) in run.iter().enumerate() {
            if let Some(buttons) = buttons.filter(|buttons| buttons.row == line.row) {
                for (label, focused) in &buttons.labels {
                    let button = AgentInterfaceRow {
                        kind: Kind::Button,
                        text: (*label).to_owned(),
                        value: None,
                        marked: *focused,
                        checked: None,
                        nested: false,
                    };
                    out.push(line, button);
                }
            } else if written && listed && chosen(line) {
                out.text(line, Kind::Choice, line.text.to_owned());
            } else if listed && line.text == OFFERED {
                let mut row = choice(line, looks, None);
                row.nested = true;
                out.push(line, row);
            } else if let Some(title) = shelf(line.text) {
                out.text(line, Kind::Heading, title.to_owned());
            } else if listed && chosen(line) {
                let mut row = choice(line, looks, values.filter(|_| outer.is_none()));
                row.nested |= outer.is_some();
                out.push(line, row);
            } else if outer == Some(line.column) {
                out.push(line, choice(line, looks, values));
            } else if aside && listed && line.column > column && line.text.contains('[') {
                beside(&mut out, line);
            } else if listed && line.column > column && out.lists() {
                out.text(line, Kind::Detail, still(line.text).to_owned());
            } else if listed && line.column < column && run.get(at + 1).is_some_and(chosen) {
                out.text(line, Kind::Heading, line.text.to_owned());
            } else {
                out.text(line, Kind::Text, line.shown(base));
            }
        }
    }
    out.tidied()
}

/// What agy offers to do with the marked row on a row of its own, `[Restart]   Disable`, where the
/// left and right arrow keys move the brackets: a choice each, which the one above offers.
fn beside(out: &mut Rows, line: &Line<'_>) {
    out.shown.iter_mut().for_each(|row| row.marked = false);
    for (_, offered) in stretches(line.text) {
        let marked = offered.starts_with('[') && offered.ends_with(']');
        out.push(
            line,
            AgentInterfaceRow {
                kind: Kind::Choice,
                text: offered.trim_matches(['[', ']']).to_owned(),
                value: None,
                marked,
                checked: None,
                nested: true,
            },
        );
    }
}

/// The buttons a page ends in, all in one row of the screen, and whether each has the focus.
struct Buttons<'a> {
    row: usize,
    labels: Vec<(&'a str, bool)>,
}

/// The buttons `line` shows, as in `[Previous]      [Done]`, where agy draws the one with the focus
/// as `>  Done `, and the column the first one starts in.
fn buttons<'a>(line: &Line<'a>) -> Option<(Buttons<'a>, usize)> {
    let mut labels = Vec::new();
    let mut first = None;
    let mut focused = false;
    for (column, shown) in stretches(line.drawn) {
        if shown == ">" && !focused {
            focused = true;
            continue;
        }
        let label = if focused {
            shown
        } else {
            shown.strip_prefix('[')?.strip_suffix(']')?
        };
        let named = label.starts_with(|c: char| c.is_ascii_uppercase())
            && label.chars().all(|c| c.is_ascii_alphabetic() || c == ' ');
        named.then_some(())?;
        first.get_or_insert(column - usize::from(focused));
        labels.push((label, std::mem::take(&mut focused)));
    }
    let row = line.row;
    first.map(|column| (Buttons { row, labels }, column))
}

/// What the page's keys do, but for those that move about in it or close it. On a page without
/// `choices`, no key does anything to a row, and Enter takes what a field, `valued`, holds.
fn actions(hints: &[Hint], choices: bool, valued: bool) -> Vec<AgentInterfacePageAction> {
    let mut actions: Vec<AgentInterfacePageAction> = Vec::new();
    let mut add = |key: &str, label: &str, confirms: bool| {
        let known = hinted(key).is_some() && !label.is_empty();
        if !known || actions.iter().any(|action| action.key == key) {
            return;
        }
        let mut words = label.chars();
        let label: String = (words.next().into_iter())
            .flat_map(char::to_uppercase)
            .chain(words)
            .collect();
        let start = label.to_ascii_lowercase();
        let whole =
            confirms || start.ends_with(" all") || WHOLE.iter().any(|word| start.starts_with(word));
        if !choices && !whole && !(valued && key == "enter") {
            return;
        }
        actions.push(AgentInterfacePageAction {
            key: key.to_owned(),
            on_row: choices && (key == "enter" || !whole),
            label,
        });
    };
    for hint in hints {
        let left = hint.closes() || hint.says(&MOVES) || hint.says(&TYPES_OVER);
        if left || hint.cut && hint.label.len() < 3 {
            continue;
        }
        let labels: Vec<&str> = hint.label.split('/').collect();
        match hint.keys.as_slice() {
            // An editor outside agy, or agy's own, which takes every key.
            [key] if key == "ctrl+g" => {}
            [yes, no] if labels.len() == 2 && !hint.names("enter") => {
                add(yes, labels[0], false);
                add(no, labels[1], false);
            }
            keys => {
                let enter = keys.iter().find(|key| *key == "enter");
                if let Some(key) = enter.or_else(|| keys.iter().find(|key| hinted(key).is_some())) {
                    let confirms = confirming(hints).is_some_and(|yes| std::ptr::eq(yes, hint));
                    add(key, &hint.label, confirms);
                }
            }
        }
    }
    actions.truncate(MAXIMUM_AGENT_INTERFACE_PAGE_ACTIONS);
    actions
}

/// The key that leaves the page. One that takes the whole screen without naming such a key asks
/// something, so nothing leaves it unanswered.
fn back(hints: &[Hint], boxed: bool) -> Option<String> {
    let closing = |hint: &&Hint| hint.closes() && hint.turns().is_none();
    let esc = hints.iter().find(|hint| hint.names("esc") && hint.closes());
    (esc.or_else(|| hints.iter().find(closing)))
        .and_then(|hint| hint.keys.iter().find(|key| hinted(key).is_some()).cloned())
        .or_else(|| boxed.then(|| "esc".to_owned()))
}

/// What agy asks at the end of `text`, as in `name [Delete? (y/n)]`, with the text before it.
fn ask(text: &str) -> Option<(&str, AgentInterfacePageAsk)> {
    let (before, asked) = text.strip_suffix(")]")?.rsplit_once('[')?;
    let (question, keys) = asked.rsplit_once(" (")?;
    let (yes, no) = keys.split_once('/')?;
    let ask = AgentInterfacePageAsk {
        question: question.to_owned(),
        about: None,
        yes: yes.to_owned(),
        no: no.to_owned(),
    };
    let answered = question.contains('?') && hinted(yes).is_some() && hinted(no).is_some();
    answered.then(|| (before.trim_end(), ask))
}

/// Whether the focus stands on the first of the [`SUBMITS`], where the row of the screen `drawn`
/// shows these.
fn submit_focused(drawn: &str) -> Option<bool> {
    let shown = drawn.trim().split_ascii_whitespace();
    shown.eq(SUBMITS).then(|| drawn.contains("Submit  "))
}

/// Takes what agy asks about the choice `row` out of it.
fn ask_about(row: &mut AgentInterfaceRow) -> Option<AgentInterfacePageAsk> {
    let asked = if let Some((name, asked)) = ask(&row.text).filter(|(name, _)| !name.is_empty()) {
        row.text = name.to_owned();
        asked
    } else {
        let (beside, asked) = ask(row.value.as_deref()?)?;
        row.value = Some(beside.to_owned()).filter(|beside| !beside.is_empty());
        asked
    };
    Some(AgentInterfacePageAsk {
        about: Some(row.text.clone()),
        ..asked
    })
}

/// Joins the choices whose words agy wraps to the edge of the screen, in `shown` and in the `lines`
/// of the screen its rows stand in.
fn joined(shown: &mut Vec<AgentInterfaceRow>, lines: &mut Vec<usize>) {
    let mut at = 1;
    while at < shown.len() {
        let wraps = shown[at - 1].kind == Kind::Choice
            && shown[at].kind != Kind::Choice
            && !shown[at].text.trim().is_empty();
        if wraps {
            let rest = shown.remove(at).text;
            lines.remove(at);
            shown[at - 1].text.push(' ');
            shown[at - 1].text.push_str(rest.trim());
        } else {
            at += 1;
        }
    }
}

/// Takes a question out of `lines` that agy asks in a row of its own, under the choice it is about or
/// under what it tells of it.
fn asked_apart(lines: &mut Vec<Line<'_>>) -> Option<AgentInterfacePageAsk> {
    let at = lines
        .iter()
        .position(|line| line.text.ends_with(YES_OR_NO))?;
    let asked = lines.remove(at).text.trim_end_matches(YES_OR_NO);
    Some(yes_or_no(asked.trim_start_matches("└─").trim()))
}

/// The question `question`, which the keys y and n answer.
fn yes_or_no(question: &str) -> AgentInterfacePageAsk {
    AgentInterfacePageAsk {
        question: question.to_owned(),
        about: None,
        yes: "y".to_owned(),
        no: "n".to_owned(),
    }
}

/// The title of a page and what stands beside it in the same row `text`, whose cells are drawn as
/// `style` tells.
fn titled(
    text: &str,
    style: impl Fn(usize) -> Option<TerminalTextStyle>,
) -> (String, Option<String>) {
    let text = text.strip_prefix("└ ").unwrap_or(text);
    if let Some((title, asked)) = (text.strip_suffix(']')).and_then(|text| text.split_once(" [")) {
        return (title.trim_end().to_owned(), Some(asked.trim().to_owned()));
    }
    let mut apart = stretches(text).into_iter().map(|(_, stretch)| stretch);
    let title = apart.next().unwrap_or(text);
    // A status, as in `Plugins (updating...)`, looks otherwise than the title it stands behind.
    let status = title.char_indices().find(|&(at, c)| {
        let otherwise = || style(0).is_some_and(|look| style(width(&title[..at])) != Some(look));
        matches!(c, '(' | '[') && title[..at].ends_with(' ') && otherwise()
    });
    let (title, status) = status.map_or((title, None), |(at, _)| {
        let (title, status) = title.split_at(at);
        (title.trim_end(), Some(status))
    });
    // Of a question cut at the edge the page's hints tell more.
    let beside: Vec<&str> = (status.into_iter().chain(apart))
        .filter(|part| !part.starts_with('['))
        .map(|part| match part.strip_prefix('(') {
            Some(part) => part.strip_suffix(')').unwrap_or(part),
            None => part,
        })
        .collect();
    (
        title.to_owned(),
        Some(beside.join(" · ")).filter(|beside| !beside.is_empty()),
    )
}

/// Where the rows of a page end that only says what agy is busy with, `start` its first one: a
/// title, a field, and rows with a turning mark.
fn busy(below: &Below<'_>, start: usize) -> Option<usize> {
    let rows = below.rows;
    let turns = |row: &usize| {
        let text = rows[*row].trim_start();
        still(text).len() < text.len()
    };
    let mut filled = (start..rows.len())
        .filter(|&row| !rows[row].is_empty())
        .peekable();
    filled.next().filter(|title| !turns(title))?;
    filled.next_if(|&row| search(rows[row].trim_start()).is_some());
    let last = std::iter::from_fn(|| filled.next_if(turns)).last()?;
    below.unlike(start, last + 1).then_some(last + 1)
}

/// Where the rows of a page end that agy's prompt box stands above, `start` its first one, in a
/// window with no room for its key hints: at the count of its rows, or, where that has no room
/// either, at the last row of the window, whose rows are `full`. The list of agents says nothing of
/// the rows it has no room for, the marked one among them.
fn cut_off(below: &Below<'_>, start: usize, full: bool) -> Option<usize> {
    let rows = below.rows;
    if rows[start..].iter().any(|row| row.starts_with(HINTS)) {
        return None;
    }
    if let Some(counted) = (start..rows.len()).rfind(|&row| window(rows[row].trim()).is_some()) {
        return (below.unlike(start, counted + 1)).then_some(counted + 1);
    }
    let title = rows.get(start)?;
    let titled = title.starts_with(char::is_alphanumeric) && !title.starts_with(AGENTS);
    let last = rows.last()?;
    let of_page = last.starts_with(['>', ' ']) || last.starts_with(TIP);
    (full && titled && of_page).then_some(rows.len())
}

/// The page `rows` show on a screen `columns` wide, whose cells are drawn as `runs` tell, with the
/// rows it takes and those of its key hints; none where they show no page. They are `full` where the
/// last of them is the window's last, and `footer` tells agy's own.
pub(super) fn read(
    rows: &[&str],
    columns: u16,
    runs: &[Runs],
    full: bool,
    footer: &dyn Fn(&str) -> bool,
) -> Option<(AgentPage, Range<usize>, Range<usize>)> {
    let below = Below {
        rows,
        columns,
        footer,
    };
    let under = under_box(rows, columns);
    let logo = || under_logo(rows).filter(|_| under.is_none());
    let known = under.or_else(logo);
    let start = known.unwrap_or(0);
    let named = hints(&below, start, known.is_some()).or_else(|| {
        let first = known?;
        let last = (first..rows.len())
            .rfind(|&row| sentence(rows[row]).is_some() && below.unlike(first, row + 1))?;
        Some((last..last + 1, sentence(rows[last])?))
    });
    let busy = (under.filter(|_| named.is_none())).and_then(|under| busy(&below, under));
    let (hint, keys) = named.or_else(|| {
        let end = match under {
            Some(under) => busy.or_else(|| cut_off(&below, under, full))?,
            // Rows under the key hints are none of the page's.
            None => logo()
                .filter(|&top| !(rows[top..].iter()).any(|row| parts(row, columns).is_some()))
                .map(|_| rows.len())?,
        };
        Some((end..end, Vec::new()))
    })?;
    // A menu that completes the draft in the prompt box.
    if keys
        .iter()
        .any(|hint| hint.names("tab") && hint.says(&["complete"]))
    {
        return None;
    }
    let asks = (under.is_none())
        .then(|| asked(rows, hint.start, columns))
        .flatten();
    let start = under.or(asks).unwrap_or_else(|| {
        let logo = (0..hint.start).rfind(|&row| Line::new(row, rows[row]).logo());
        logo.map_or(0, |row| row + 1)
    });
    // agy drew the rows for a window of another width, and draws them again.
    if under.or(asks).is_none() && rows[start..hint.end].iter().any(|row| rule(row)) {
        return None;
    }
    // The rest of a request whose beginning is off the screen of a low window: no one is to answer
    // what they cannot read.
    let declines = |row: &&str| {
        let answer = Line::new(0, row);
        let said = (answer.text.split_once(". ")).filter(|_| answer.numbered());
        said.map_or(answer.text, |(_, said)| said).starts_with(NO)
    };
    if under.or(asks).is_none()
        && !(rows.get(hint.start)).is_some_and(|row| row.starts_with(HINTS))
        && (keys.iter().any(|hint| hint.says(&ANSWERS))
            || rows[start..hint.start].iter().any(declines))
    {
        return None;
    }
    let looks = Looks(runs);
    let mut lines: Vec<Line<'_>> = (start..)
        .zip(unframed(&rows[start..hint.start]))
        .map(|(row, drawn)| Line::new(row, drawn))
        .skip_while(Line::blank)
        .collect();
    let mut view = AgentInterfacePage::default();
    let views = keys.iter().any(|hint| hint.turns() == Some(Turns::Arrows));
    let mut turns = keys.iter().find_map(Hint::turns);
    let mut first = tabs(lines.first()?, &looks, views);
    if let Some(found) = &mut first {
        lines.remove(0);
        view.title = found.title.take().unwrap_or_default();
        while view.title.is_empty() && lines.first().is_some_and(Line::blank) {
            lines.remove(0);
        }
    }
    let mut top = None;
    if view.title.is_empty() {
        let row = lines.remove(0);
        let text = still(row.text);
        let from = row.column + width(row.text) - width(text);
        let style = |column: usize| looks.at(row.row, from + column);
        if let Some((title, asked)) = ask(text) {
            view.title = titled(title, style).0;
            view.ask = Some(asked);
        } else {
            (view.title, view.note) = titled(text, style);
        }
        top = Some(row);
        if let Some(found) = lines.first().and_then(|line| tabs(line, &looks, false)) {
            lines.remove(0);
            first = Some(found);
        }
    }
    let asks_values = keys.iter().any(|hint| hint.says(&[BETWEEN]));
    let tabbed = first.is_some();
    // The tabs take no key while the page waits for a yes or has a form filled in.
    if let Some(found) = first.filter(|_| !asks_values && confirming(&keys).is_none()) {
        turns = found.turns.or(turns);
        view.tabs = found.tabs;
        view.tabs.truncate(MAXIMUM_AGENT_INTERFACE_PAGE_ACTIONS);
    }
    let scrolled = (lines.iter().rev())
        .find_map(|line| window(line.text).filter(|_| line.text.ends_with(" lines)")))
        .is_some_and(|window| window.first > 1);
    // The rows shown may begin below the title, but not where the page's tabs stand under it.
    if scrolled
        && !tabbed
        && let Some(row) = top
    {
        view.title.clear();
        view.note = None;
        view.ask = None;
        lines.insert(0, row);
    }
    let submit = (lines.iter().enumerate())
        .find_map(|(at, line)| Some((at, submit_focused(line.drawn)?)))
        .filter(|_| view.ask.is_none());
    if let Some((at, _)) = submit {
        lines.remove(at);
        let [yes, no] = ["enter", "esc"].map(str::to_owned);
        view.ask = Some(AgentInterfacePageAsk {
            question: SUBMITS[0].to_owned(),
            about: None,
            yes,
            no,
        });
    }
    let written = view.title.starts_with(WRITTEN);
    if written {
        lines.iter_mut().for_each(|line| *line = line.written());
    }
    let mut submits = (keys.iter()).any(|hint| hint.names("enter") && hint.says(&["search"]));
    let typed = TYPED.contains(&view.title.as_str());
    let (mut above, mut below) = (0, 0);
    lines.retain_mut(|line| {
        let field = search(line.text).filter(|_| !written && view.field.is_none());
        if let Some((mut field, waits)) = field {
            field.fillable = !typed;
            submits |= waits;
            view.field = Some(field);
            return false;
        }
        if let Some(shown) = window(line.text) {
            view.window = Some(shown);
            return false;
        }
        if let Some((further_down, count)) = further(line.text) {
            *(if further_down { &mut below } else { &mut above }) = count;
            return false;
        }
        // A rule sets two parts of the page apart, or stands for a field.
        let dashes = line.text.len() > 2 && line.text.bytes().all(|b| b == b'-');
        if dashes || line.text.starts_with('─') && line.text.chars().all(|c| c == '─') {
            line.text = "";
        }
        // The line between two commits.
        line.text != "|"
    });
    let mut form_mark = None;
    if asks_values {
        (view.form, form_mark) = form(&mut lines, &looks);
        // The page a form opens on keeps its own title and tabs above the form's title.
        let named = (lines.iter()).position(|line| !line.blank());
        if let Some(row) = named.filter(|_| tabbed).map(|at| lines.remove(at)) {
            let style = |column: usize| looks.at(row.row, row.column + column);
            (view.title, view.note) = titled(row.text, style);
        }
    }
    let own = (asks.is_some() && view.field.is_none())
        .then(|| own_answer(&mut lines))
        .flatten();
    let answering = own.is_some();
    view.field = view.field.or(own);
    // While the page asks something its hints name the answers' keys alone.
    let answers = match keys.as_slice() {
        [yes, no] if yes.names("y") && no.names("n") => Some(&yes.label),
        _ => None,
    };
    let apart = (view.ask.is_none() && answers.is_some())
        .then(|| asked_apart(&mut lines))
        .flatten();
    let navigates = keys.iter().any(|hint| hint.says(&["navigate"]));
    let adds = !navigates
        && keys.iter().any(|hint| hint.names("enter"))
        && (lines.iter()).any(|line| line.marked && line.text.starts_with('+'));
    if (view.field.is_none() || adds)
        && !asks_values
        && let Some((mut field, said)) = valued(&mut lines, &looks, adds)
    {
        if adds {
            // The tabs take no key either; the current one names a field that says nothing itself.
            let tab = view.tabs.drain(..).find(|tab| tab.current);
            field.hint = field.hint.or(tab.map(|tab| tab.label));
            view.window = None;
        }
        // What agy says of the text tells more than how the last act went.
        view.note = said.or(view.note);
        view.field = Some(field);
    }
    if let [said, rest @ ..] = lines.as_slice()
        && view.note.is_none()
        && !asks_values
        && !(said.blank() || said.marked || said.tells())
        && !(said.text.starts_with("No ") || said.text.ends_with(':'))
        && rest.first().is_none_or(Line::blank)
        && !rest.is_empty()
    {
        view.note = Some(still(said.text).to_owned());
        lines.remove(0);
    }
    let aside = keys.iter().any(|hint| hint.says(&["action"]));
    let pressed = (lines.iter().rposition(|line| !line.blank()))
        .filter(|_| !aside && !written)
        .and_then(|at| {
            let (buttons, column) = buttons(&lines[at])?;
            // A choice of a list may look like the only button of a page.
            let listed = lines
                .iter()
                .any(|line| line.row != buttons.row && line.column == lines[at].column);
            let only = buttons.labels.len() == 1 && lines[at].marked;
            (!(only && listed)).then_some((at, buttons, column))
        });
    // The focus on a button leaves the choices above without a mark, in the column of the buttons.
    let focused = (pressed.as_ref())
        .is_some_and(|(_, buttons, _)| buttons.labels.iter().any(|(_, focused)| *focused));
    let pressed = pressed.map(|(at, buttons, column)| {
        lines[at].column = column;
        lines[at].marked = focused;
        buttons
    });
    // A list the mark left for another part of the page keeps a star before its choice.
    let mark = (lines.iter().find(|line| line.marked)).map(|line| line.column);
    for line in &mut lines {
        if let Some(name) = (line.text.strip_prefix("* ")).filter(|_| mark == Some(line.column + 2))
        {
            (line.column, line.text, line.kept) = (line.column + 2, name, true);
        }
    }
    let asks_now = view.ask.is_some() || answers.is_some();
    let lists = keys.is_empty()
        || navigates
        || (lines.iter()).any(|line| line.marked && (line.numbered() || asks_now));
    let list = lists.then_some(match view.title.as_str() {
        _ if written => List::Written,
        _ if focused => List::Spaced,
        SPACED => List::Spaced,
        AGENTS => List::Agents,
        _ => List::Close,
    });
    if list == Some(List::Agents) {
        agent_in_use(&mut lines);
    } else if lists && !written {
        bullet_apart(&mut lines);
    }
    if view.title == PLUGINS {
        for line in lines.iter_mut().filter(|line| line.text.starts_with("● ")) {
            let bullet = looks.at(line.row, line.column);
            line.installed = bullet.is_some_and(|style| style.foreground == GREEN);
        }
    }
    let Rows {
        mut shown,
        mut lines,
    } = self::rows(&lines, &looks, list, aside, pressed.as_ref());
    if asks.is_some() || list == Some(List::Agents) {
        joined(&mut shown, &mut lines);
    }
    let mut back_key = back(&keys, under.is_some());
    if submit.is_some() {
        // What was decided is not for the way out to forget.
        back_key = view.ask.as_ref().map(|ask| ask.yes.clone());
    } else if view.ask.is_none() {
        let marked = shown.iter_mut().find(|row| row.marked);
        view.ask = match apart {
            Some(ask) => Some(AgentInterfacePageAsk {
                about: marked.map(|row| row.text.clone()),
                ..ask
            }),
            None => marked.and_then(ask_about),
        };
        // What leaves the page answers this first.
        back_key = view.ask.as_ref().map(|ask| ask.no.clone()).or(back_key);
        // In a narrow window agy cuts its question, and its hints still say what each answer does.
        view.ask =
            (view.ask.take()).or_else(|| answers.map(|label| yes_or_no(&format!("{label}?"))));
    }
    let choices = shown.iter().filter(|row| row.kind == Kind::Choice).count();
    if above.max(below) > 0 && choices > 0 {
        let last = u32::try_from(choices).map_or(u32::MAX, |choices| above.saturating_add(choices));
        view.window = Some(AgentInterfaceWindow {
            first: above.saturating_add(1),
            last,
            total: last.saturating_add(below),
        });
    }
    view.rows = shown;
    let valued = view.field.as_ref().is_some_and(|field| !field.search);
    view.actions = if asks_values {
        takes(&keys)
    } else {
        actions(&keys, choices > 0, valued)
    };
    // A list that numbers its rows and the field for the code of a sign-in take Enter, named or not.
    let numbered = (view.rows.iter())
        .any(|row| row.kind == Kind::Choice && row.text.starts_with(|c: char| c.is_ascii_digit()));
    let code = (view.field.iter().flat_map(|field| &field.hint)).any(|hint| hint.contains(CODE));
    let taken = if numbered {
        Some("Select")
    } else {
        code.then_some("Submit")
    };
    if let Some(label) = taken.filter(|_| !view.actions.iter().any(|action| action.key == "enter"))
    {
        view.actions.insert(
            0,
            AgentInterfacePageAction {
                key: "enter".to_owned(),
                label: label.to_owned(),
                on_row: numbered,
            },
        );
        view.actions.truncate(MAXIMUM_AGENT_INTERFACE_PAGE_ACTIONS);
    }
    // Its key goes back to the options of the question, which stays.
    if answering && let Some(key) = back_key.take() {
        view.actions.push(AgentInterfacePageAction {
            key,
            label: "Back".to_owned(),
            on_row: false,
        });
    }
    // The page names its other keys on, and one of them, such as Enter, may answer too.
    if view.ask.is_some() {
        view.actions.clear();
    }
    // agy goes on by itself, and its page takes no key meanwhile.
    if busy.is_some() {
        view.field = None;
        back_key = None;
    }
    view.closable = back_key.is_some();
    let page = AgentPage {
        back_key,
        paging: if keys
            .iter()
            .any(|hint| hint.names("→") && hint.says(&["page"]))
        {
            Paging::Arrows
        } else if keys.iter().any(|hint| hint.names("pgdown")) {
            Paging::Keys
        } else {
            Paging::Rows
        },
        turns: turns.unwrap_or(Turns::Tab),
        asks: asks.is_some(),
        submits,
        submit_focused: submit.map(|(_, focused)| focused),
        lines,
        form_mark,
        confined: list != Some(List::Agents)
            && (view.rows.iter()).any(|row| row.nested && row.text != OFFERED),
        view,
    };
    let foot = status_line::shown(rows, hint.end).start;
    let end = match rows.get(foot) {
        Some(row) if footer(row) => foot + 1,
        _ => hint.end,
    };
    let hint = if hint.is_empty() {
        start..start + 1
    } else {
        hint
    };
    Some((page, start..end, hint))
}

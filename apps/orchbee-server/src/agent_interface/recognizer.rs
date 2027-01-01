//! Bundled surface recognizers. A surface describes one block of an Agent's screen exactly as the
//! Agent draws it, from its first row to its last row that is not blank; whatever it does not
//! describe is a mismatch, and a screen no surface matches whole, or two match, is unknown. A
//! fallback surface reads only a screen no other surface matches, and a page of the Agent's own,
//! which [`page`] reads by what all of them share, one that no surface matches at all.
//! A person's own status line at the screen's foot belongs to no surface: a screen that no surface
//! matches whole is matched without it.
//! Recognizers are compiled in and never read from a file a person or a download can change: a
//! rule a key may follow ships only inside a release.
mod agent_view;
mod at_work;
mod introduction;
mod page;
mod shells;
mod status_line;
mod strays;
mod transcript;

use std::borrow::Cow;
use std::collections::BTreeMap;
use std::ops::Range;
use std::sync::{Arc, Mutex};

use orchbee_workbench_protocol::MAXIMUM_AGENT_INTERFACE_FIELD_BYTES;
use regex::{Regex, RegexBuilder};
use serde::Deserialize;

use super::{
    AgentView, Answer, Choice, Composer, Dialog, DialogKind, Draft, Editing, Efforts, Ended,
    Failure, Foot, Main, Meaning, Menu, Mode, Model, ModelList, Offers, OptionMeaning, PageRequest,
    Question, Queued, Reading, Retry, SHELL, Said, Screen, Side, StatusLine, SubagentPage,
    SubagentRequest, Surface, Transcript,
};
use crate::agent_screen::Version;

const ANTIGRAVITY: &str = include_str!("../../resources/agent-interface/antigravity.toml");
const SCREEN_ROWS: usize = 512;
const SCREEN_BYTES: usize = 256 * 1024;
const PATTERN_BYTES: usize = 16 * 1024;
const COMPILED_BYTES: usize = 1 << 21;
/// Screen widths whose compiled patterns stay cached; a terminal rarely changes its width.
const CACHED_WIDTHS: usize = 4;
/// The row above a request on a sub-agent's page.
const REQUEST: &str = "  ⚠ Approval Required";
/// How the status row of a sub-agent that works starts.
const SUBAGENT: &str = "  ● Agent(";
/// How the first row of a side question starts, after the frame.
const SIDE_QUESTION: &str = "/btw ";
/// What agy draws in its footer while its Vim editing takes text.
const INSERT: &str = "-- INSERT --";
/// How what agy's footer says on its left ends.
const FOOTERS: [&str; 4] = [
    " for shortcuts",
    " to cancel",
    " to edit queued messages",
    " again to exit",
];
/// The key that cancels a turn, unless a person bound another one: nothing names it while their
/// status line stands in the footer's place.
const CANCEL: &str = "esc";
/// The frame agy draws a side question's rows in.
const SIDE_FRAME: &str = " ┃ ";
/// The cells agy keeps free of what it frames there: the frame, and as much on the right.
const FRAME_MARGIN: usize = 5;
/// What stands between a sub-agent and the tool it asks to use.
const ASKS: &str = " needs approval for ";
/// agy's names for its shell tool, whose calls are commands: its own, and its runtime's, which agy
/// draws for a request that still waits once the turn that started the sub-agent was stopped.
const SHELL_TOOLS: [&str; 2] = ["Bash", "RunCommand"];
/// What agy says in the prompt box, before the draft it keeps, when it knows no such command.
const UNKNOWN_COMMAND: &str = "Unknown command: ";
/// How the first row starts that agy prints for a command, and the ones that continue it.
const SAID: &str = "  ⎿  ";
const SAID_ON: &str = "     ";
/// How the row starts that agy prints for a turn the person stopped.
const INTERRUPTED: &str = "  ⎿  Interrupted · ";
/// How agy says under the prompt box, once Esc went in there, what the next one does: `browse or
/// rewind` in full mode, and `rewind` in normal mode.
const ARMED: &str = "  press esc again to ";
const REWINDS: &str = "rewind";
/// How an error starts that agy prints for a turn it ended, and the row that numbers it.
const ERROR: &str = "⚠ ";
const ERROR_NUMBER: &str = "Error ID: ";
/// The row over the one that says why agy could not send a message.
const UNSENT: &str = "⚠ Send Message Error";
/// The row over the one that says why a turn ended before agy asked its model: it could not tell
/// whether the account may use it.
const INELIGIBLE: &str = "⚠ Eligibility Check";
/// How agy begins what it says as it opens a conversation that another one has open.
const ELSEWHERE: &str = "⚠ Conversation already open";
/// The characters of a UUID.
const UUID: usize = 36;
/// How the row of a message starts that waits for the turn.
const QUEUED: &str = "▸ ";
/// How far from the screen's edge agy wraps what a dialog asks about.
const DIALOG_MARGIN: usize = 6;
/// What agy draws before each line of a command it asks to run.
const COMMAND_LINE: &str = "   ";
/// How agy starts to say why it asks, and what it draws before each further line of that.
const REASON: &str = "Reason: ";
const REASON_LINE: &str = "        ";
/// How the row of a request starts that names the file an Agent wants to get at.
const ACCESSES: [&str; 6] = ["Create:", "Edit:", "List:", "Read:", "Search:", "Write:"];
/// How the row starts and ends that counts the lines agy leaves out of a command or a reason.
const HIDDEN: [&str; 2] = ["⋯ (", " hidden)"];
/// The row under the messages agy is sending into the running turn.
const SENDING: &str = "  ⎿  Sending to agent...";
/// The rows agy's list of models takes from its first model on where the window has room for only
/// one, and that one offers efforts: the model, a blank row, three rows of efforts, the count of
/// models, a blank row and the key hints, with two more rows agy keeps above the prompt box or
/// under the hints: a blank one and its footer.
const LIST_ROWS: usize = 10;
const UNDER_LIST: usize = 2;
/// The rows of the field for an answer of one's own, which opens with its title and a blank row.
const FIELD_ROWS: usize = 3;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RawFile {
    #[serde(default)]
    placeholders: Vec<Placeholder>,
    /// The thinking efforts agy names after a model that has them.
    #[serde(default)]
    efforts: Vec<String>,
    #[serde(default)]
    fragments: BTreeMap<String, String>,
    /// Lines agy's runtime prints over the prompt box, which the box reads without.
    #[serde(default)]
    stray: Vec<strays::Stray>,
    surface: Vec<RawSurface>,
}

/// A hint agy draws in an empty prompt box, as the box shows it, and the mode it names.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Placeholder {
    text: String,
    mode: Mode,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RawSurface {
    name: String,
    versions: RawVersions,
    /// Matches the block's first row; absent, the block starts as high as the screen allows.
    #[serde(default)]
    top: Option<String>,
    /// Captures whose rows change on their own.
    #[serde(default)]
    volatile: Vec<String>,
    /// Reads only a screen that no surface without it matches.
    #[serde(default)]
    fallback: bool,
    /// What each option does, in the order drawn, for a list whose every option the pattern
    /// spells out.
    #[serde(default)]
    options: Vec<OptionMeaning>,
    /// What the last option does, for a list whose other options the Agent words.
    #[serde(default)]
    last_option: Option<OptionMeaning>,
    /// What an option does by its words, the first that fits, for a list no pattern spells out.
    #[serde(default)]
    worded: Vec<RawWorded>,
    /// The dialog each title names.
    #[serde(default)]
    titles: BTreeMap<String, DialogKind>,
    rows: Vec<String>,
}

/// The words of an option, whole, and what choosing it does.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RawWorded {
    label: String,
    meaning: Meaning,
    #[serde(default)]
    settings: bool,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RawVersions {
    from: String,
    #[serde(default)]
    before: Option<String>,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Kind {
    Main,
    SlashMenu,
    /// The prompt box with another menu that completes its draft.
    Completion,
    Survey,
    Models,
    Command,
    FileWrite,
    FileEdit,
    /// Any other permission agy asks for.
    Request,
    Question,
    WriteIn,
    Trust,
    SubagentPage,
    SubagentPageEnd,
}

struct SurfaceSpec {
    kind: Kind,
    from: Version,
    before: Option<Version>,
    top: Option<Regex>,
    /// The joined pattern with `{rule}` still in it.
    pattern: String,
    volatile: Vec<String>,
    fallback: bool,
    options: Vec<OptionMeaning>,
    last_option: Option<OptionMeaning>,
    worded: Vec<(Regex, OptionMeaning)>,
    titles: BTreeMap<String, DialogKind>,
}

/// More than one surface matches a screen, or one whose parts cannot be read.
struct Unsure;

/// Every pattern of one width, compiled.
struct Compiled {
    columns: u16,
    patterns: Vec<Regex>,
}

/// Every bundled recognizer, checked once and compiled per screen width on first use.
pub(crate) struct Recognizers {
    placeholders: Vec<Placeholder>,
    efforts: Vec<String>,
    strays: Vec<strays::Stray>,
    surfaces: Vec<SurfaceSpec>,
    compiled: Mutex<Vec<Arc<Compiled>>>,
}

fn build(pattern: &str) -> Result<Regex, String> {
    if pattern.len() > PATTERN_BYTES {
        return Err("Agent interface pattern exceeds bound".into());
    }
    RegexBuilder::new(pattern)
        .size_limit(COMPILED_BYTES)
        .build()
        .map_err(|error| format!("Agent interface pattern is invalid: {error}"))
}

/// `{name}` replaced by its fragment, which may name `{rule}` but no other fragment.
fn expand(row: &str, fragments: &BTreeMap<String, String>) -> Result<String, String> {
    let mut out = String::with_capacity(row.len());
    let mut rest = row;
    while let Some(open) = rest.find('{') {
        out.push_str(&rest[..open]);
        let after = &rest[open + 1..];
        let close = after.find('}').map_or(0, |close| close);
        let name = &after[..close];
        if close > 0 && name.bytes().all(|b| b.is_ascii_lowercase() || b == b'_') {
            if name == "rule" {
                out.push_str("{rule}");
            } else {
                let fragment = fragments
                    .get(name)
                    .ok_or_else(|| format!("Agent interface fragment {name} is missing"))?;
                if names_fragment(&fragment.replace("{rule}", "")) {
                    return Err(format!("Agent interface fragment {name} names a fragment"));
                }
                out.push_str(fragment);
            }
            rest = &after[close + 1..];
        } else {
            // A regex repetition such as `{2,}` stays as it is.
            out.push('{');
            rest = after;
        }
    }
    out.push_str(rest);
    Ok(out)
}

/// Whether `text` names a fragment, as `{name}` does; a repetition such as `{2,}` or a code point
/// such as `\x{2800}` names none.
fn names_fragment(text: &str) -> bool {
    text.split('{').skip(1).any(|after| {
        after.find('}').is_some_and(|close| {
            close > 0
                && after[..close]
                    .bytes()
                    .all(|b| b.is_ascii_lowercase() || b == b'_')
        })
    })
}

/// What one recognizer file declares, checked.
struct Parsed {
    placeholders: Vec<Placeholder>,
    efforts: Vec<String>,
    strays: Vec<strays::Stray>,
    surfaces: Vec<SurfaceSpec>,
}

fn parse(source: &str) -> Result<Parsed, String> {
    let raw: RawFile = toml::from_str(source)
        .map_err(|error| format!("Agent interface recognizer is invalid: {error}"))?;
    if let Some(reason) = raw.stray.iter().find_map(strays::Stray::invalid) {
        return Err(format!("Agent interface recognizer is invalid: {reason}"));
    }
    let mut surfaces = Vec::with_capacity(raw.surface.len());
    for surface in raw.surface {
        let kind = match surface.name.as_str() {
            "main" => Kind::Main,
            "slash-menu" => Kind::SlashMenu,
            "completion" => Kind::Completion,
            "survey" => Kind::Survey,
            "models" => Kind::Models,
            "command" => Kind::Command,
            "create-file" => Kind::FileWrite,
            "edit-file" => Kind::FileEdit,
            "request" => Kind::Request,
            "question" => Kind::Question,
            "question-write-in" => Kind::WriteIn,
            "trust" => Kind::Trust,
            "subagent-page" => Kind::SubagentPage,
            "subagent-page-end" => Kind::SubagentPageEnd,
            _ => {
                return Err(format!(
                    "Agent interface surface {} is unknown",
                    surface.name
                ));
            }
        };
        let version = |value: &str| {
            Version::parse(value).ok_or_else(|| {
                format!("Agent interface surface {} has a bad version", surface.name)
            })
        };
        let lists = matches!(
            kind,
            Kind::Command
                | Kind::FileWrite
                | Kind::FileEdit
                | Kind::Trust
                | Kind::Question
                | Kind::WriteIn
        );
        if (!surface.options.is_empty() || surface.last_option.is_some())
            && (!lists || (!surface.options.is_empty() && surface.last_option.is_some()))
        {
            return Err(format!(
                "Agent interface surface {} names option meanings it cannot hold",
                surface.name
            ));
        }
        let from = version(&surface.versions.from)?;
        let before = surface
            .versions
            .before
            .as_deref()
            .map(version)
            .transpose()?;
        if before.as_ref().is_some_and(|before| *before <= from) {
            return Err(format!(
                "Agent interface surface {} has an empty range",
                surface.name
            ));
        }
        let mut pattern = String::new();
        for row in &surface.rows {
            pattern.push_str(&expand(row, &raw.fragments)?);
        }
        let top = surface
            .top
            .as_deref()
            .map(|top| build(&format!("^(?:{top})$")))
            .transpose()?;
        let worded = surface
            .worded
            .iter()
            .map(|worded| {
                let known = OptionMeaning {
                    meaning: worded.meaning,
                    settings: worded.settings,
                };
                build(&format!("^(?:{})$", worded.label)).map(|label| (label, known))
            })
            .collect::<Result<_, _>>()?;
        // Every pattern must compile at some width before any screen meets it.
        let probe = build(&anchored(&pattern, 80))?;
        for name in &surface.volatile {
            if !probe
                .capture_names()
                .flatten()
                .any(|capture| capture == name)
            {
                return Err(format!(
                    "Agent interface surface {} names no capture {name}",
                    surface.name
                ));
            }
        }
        surfaces.push(SurfaceSpec {
            kind,
            from,
            before,
            top,
            pattern,
            volatile: surface.volatile,
            fallback: surface.fallback,
            options: surface.options,
            last_option: surface.last_option,
            worded,
            titles: surface.titles,
        });
    }
    Ok(Parsed {
        placeholders: raw.placeholders,
        efforts: raw.efforts,
        strays: raw.stray,
        surfaces,
    })
}

/// `pattern` at one screen width, matching whole: `{rule}` becomes a rule that wide, `{cut:text}`
/// that text as the Agent draws it in one row there, and `{wrap:text}` that text with any of its
/// spaces drawn as a line break.
fn anchored(pattern: &str, columns: u16) -> String {
    let mut out = String::from("\\A(?:");
    let mut rest = pattern;
    while let Some(open) = rest.find('{') {
        let (before, found) = rest.split_at(open);
        out.push_str(before);
        let literal = |name: &str| found.strip_prefix(name)?.split_once('}');
        if let Some((text, after)) = literal("{cut:") {
            let drawn = cut(text, columns).map(|drawn| regex::escape(drawn.trim_end()));
            out.push_str(&format!("(?:{})", drawn.join("|")));
            rest = after;
        } else if let Some((text, after)) = literal("{wrap:") {
            out.push_str(&regex::escape(text).replace(' ', "[ \\n]"));
            rest = after;
        } else if let Some(after) = found.strip_prefix("{rule}") {
            out.push_str(&format!("─{{{columns}}}"));
            rest = after;
        } else {
            out.push('{');
            rest = &found[1..];
        }
    }
    out.push_str(rest);
    out.push_str(")\\z");
    out
}

/// `row`, the rule below agy's prompt box, without the share of the model's context window it may
/// tell near its end.
fn bare(row: &str) -> Cow<'_, str> {
    let told = (row.strip_suffix(" ──"))
        .and_then(|row| row.rsplit_once(" ctx "))
        .filter(|(rule, share)| rule.ends_with('─') && !share.contains(' '));
    told.map_or(Cow::Borrowed(row), |(rule, _)| {
        let rest = strays::width(row) - strays::width(rule);
        Cow::Owned(format!("{rule}{}", "─".repeat(rest)))
    })
}

/// `text` as far as it fits `columns` cells. The Agent measures characters such as `·` and `↑` as
/// one cell or as two, by what it makes of its terminal, so the text is cut once for each.
fn cut(text: &str, columns: u16) -> [&str; 2] {
    [1, 2].map(|ambiguous| {
        let mut left = usize::from(columns);
        let end = text.char_indices().find_map(|(at, character)| {
            let cells = if character.is_ascii() { 1 } else { ambiguous };
            match left.checked_sub(cells) {
                Some(rest) => {
                    left = rest;
                    None
                }
                None => Some(at),
            }
        });
        end.map_or(text, |end| &text[..end])
    })
}

impl Recognizers {
    pub(crate) fn bundled() -> Result<Self, String> {
        let Parsed {
            placeholders,
            efforts,
            strays,
            surfaces,
        } = parse(ANTIGRAVITY)?;
        Ok(Self {
            placeholders,
            efforts,
            strays,
            surfaces,
            compiled: Mutex::new(Vec::new()),
        })
    }

    fn compiled(&self, columns: u16) -> Option<Arc<Compiled>> {
        let mut cache = self.compiled.lock().ok()?;
        if let Some(found) = cache.iter().find(|compiled| compiled.columns == columns) {
            return Some(Arc::clone(found));
        }
        let patterns = self
            .surfaces
            .iter()
            .map(|surface| build(&anchored(&surface.pattern, columns)).ok())
            .collect::<Option<Vec<_>>>()?;
        let compiled = Arc::new(Compiled { columns, patterns });
        if cache.len() >= CACHED_WIDTHS {
            cache.remove(0);
        }
        cache.push(Arc::clone(&compiled));
        Some(compiled)
    }

    /// The one surface `screen` shows whole, read for an agy of `version`, which is `None` when
    /// Orchbee cannot read it. A screen that matches more than one, or none and shows no page of
    /// agy's own, reads `None`; a fallback surface counts only where no other surface matches.
    pub(crate) fn read(&self, screen: &Screen<'_>, version: Option<&Version>) -> Option<Reading> {
        if screen.rows.len() > SCREEN_ROWS
            || screen.rows.iter().map(String::len).sum::<usize>() > SCREEN_BYTES
        {
            return None;
        }
        let Some(shown) = agent_view::shown(screen) else {
            return self.conversation(screen, version, false);
        };
        let open = (shown.open.as_ref())
            .and_then(|part| Some((part, self.conversation(&part.screen(), version, true)?)));
        let status_line = (open.as_ref()).map(|(part, open)| part.on_screen(&open.status_line));
        let foot = (open.as_ref()).map_or_else(
            || Foot::unread(screen.rows),
            |(part, open)| part.foot_on_screen(&open.foot),
        );
        Some(Reading {
            surface: Surface::AgentView(AgentView {
                keys: shown.keys,
                alone: shown.open.is_none(),
                open: open.map(|(_, open)| Box::new(open)),
            }),
            meanings: Vec::new(),
            block: 0..1,
            composer: None,
            subagent: None,
            hint: Some(0..1),
            side: None,
            foot,
            volatile: Vec::new(),
            status_line: status_line.unwrap_or_default(),
        })
    }

    /// What `screen` shows of a conversation: the whole screen, or a `part` of agy's Agent View,
    /// where the keys may go to the list instead.
    fn conversation(
        &self,
        screen: &Screen<'_>,
        version: Option<&Version>,
        part: bool,
    ) -> Option<Reading> {
        let rows: Vec<&str> = screen.rows.iter().map(|row| row.trim_end()).collect();
        let cleaned = strays::without(&self.strays, &rows, screen.columns, screen.cursor);
        let rows: Vec<&str> = match &cleaned {
            Some(cleaned) => cleaned.iter().map(String::as_str).collect(),
            None => rows,
        };
        let last = rows.iter().rposition(|row| !row.is_empty())?;
        let (rows, full) = (&rows[..=last], last + 1 == rows.len());
        let compiled = self.compiled(screen.columns)?;
        for end in status_line::ends(rows) {
            match self.surface(&rows[..end], rows.len() - end, screen, version, &compiled) {
                Ok(Some(mut reading)) if self.ends_there(&reading, rows, screen, part) => {
                    reading.status_line.rows = status_line::shown(rows, reading.block.end);
                    reading.foot = Foot::read(&reading, rows);
                    return Some(reading);
                }
                Err(Unsure) if self.unlike(&rows[end..], screen.columns) => return None,
                // What a row of the person's own completes to a surface of agy's may be none.
                Ok(_) | Err(Unsure) => {}
            }
        }
        let footer = |row: &str| self.footer(row, screen.columns);
        let (page, block, hint) = page::read(rows, screen.columns, screen.looks, full, &footer)?;
        // No page begins with agy's footer, whatever a row under it looks like.
        if footer(rows[block.start]) {
            return None;
        }
        let status_line = status_line::shown(rows, block.end);
        let mut reading = Reading {
            surface: Surface::AgentPage(Box::new(page)),
            meanings: Vec::new(),
            block,
            composer: None,
            subagent: None,
            hint: Some(hint),
            side: None,
            foot: Foot::default(),
            volatile: Vec::new(),
            status_line: StatusLine {
                rows: status_line,
                left: 0,
            },
        };
        reading.foot = Foot::read(&reading, rows);
        Some(reading)
    }

    /// Whether agy draws nothing under the block of `reading`, so that all of `rows` under it, the
    /// last ones of `screen`, are the person's own status line. agy draws its footer last, and the
    /// key hints of a menu, a dialog or a page right over it. Where the status line has the footer's
    /// place under the prompt box, the cursor tells: it stands in the box while the box takes what is
    /// typed, and never while a page stands under it. Only a menu that completes a draft leaves it
    /// there, and what stands under anything else may be agy's too, so neither may look like it.
    /// `part` is as in [`Self::conversation`].
    fn ends_there(
        &self,
        reading: &Reading,
        rows: &[&str],
        screen: &Screen<'_>,
        part: bool,
    ) -> bool {
        let end = reading.block.end;
        let (above, below) = (rows[end - 1], &rows[end..]);
        let cursor = screen.cursor.map(|(_, row)| usize::from(row));
        let boxed = cursor.zip(reading.composer.as_ref());
        // Rows under the box, read as another one for a rule of the person's under them.
        if boxed.is_some_and(|(row, composer)| row < composer.start) {
            return false;
        }
        if below.is_empty() || self.footer(above, screen.columns) {
            return true;
        }
        match &reading.surface {
            Surface::Main(main) if main.completing || main.armed => true,
            Surface::Main(main) => match boxed {
                Some((row, composer)) => {
                    let menu = |row: &&str| page::of_menu(row, screen.columns);
                    composer.contains(&row)
                        && !(main.composer.completes() && below.iter().any(menu))
                }
                // agy hides it while the box says something of agy's, such as that it knows no such
                // command, and where the keys go to the list of its Agent View.
                None => {
                    (part || main.composer != Composer::Empty) && self.unlike(below, screen.columns)
                }
            },
            // An open field under a dialog holds the cursor, which agy otherwise leaves hidden after
            // the last row it drew.
            _ if cursor.is_some_and(|row| (end..rows.len() - 1).contains(&row)) => false,
            Surface::Transcript(_) | Surface::Survey(_) => true,
            _ => page::names_keys(above, screen.columns) || self.unlike(below, screen.columns),
        }
    }

    /// Whether none of `rows` looks like one agy draws at the foot of a screen `columns` wide.
    fn unlike(&self, rows: &[&str], columns: u16) -> bool {
        !(rows.iter()).any(|row| self.footer(row, columns) || page::draws(row, columns))
    }

    /// The one surface `rows` match whole, those of `screen` above the last `foot` ones; none where
    /// they match none.
    fn surface(
        &self,
        rows: &[&str],
        foot: usize,
        screen: &Screen<'_>,
        version: Option<&Version>,
        compiled: &Compiled,
    ) -> Result<Option<Reading>, Unsure> {
        let block = Block::new(rows);
        let mut found = None;
        let mut fallback = None;
        for (surface, pattern) in self.surfaces.iter().zip(&compiled.patterns) {
            let covered = match version {
                Some(version) => {
                    *version >= surface.from
                        && surface
                            .before
                            .as_ref()
                            .is_none_or(|before| version < before)
                }
                None => surface.before.is_none(),
            };
            if !covered {
                continue;
            }
            let Some(start) = block_start(surface, pattern, &block) else {
                continue;
            };
            let reading = self
                .reading(surface, pattern, &block, start, foot, screen)
                .ok_or(Unsure)?;
            let slot = if surface.fallback {
                &mut fallback
            } else {
                &mut found
            };
            if slot.replace(reading).is_some() {
                return Err(Unsure);
            }
        }
        Ok(found.or(fallback))
    }

    /// Whether `row` is agy's own footer: what it says on the left, or on the right the mode and the
    /// model, which end at the edge of a screen `columns` wide. The rows of its pages start two cells
    /// from the left.
    fn footer(&self, row: &str, columns: u16) -> bool {
        says(row)
            || !matches!(row.len() - row.trim_start().len(), 0 | 2)
                && status_line::at_edge(row, columns)
                && self.setup(row.trim_start()).is_some()
    }

    fn reading(
        &self,
        surface: &SurfaceSpec,
        pattern: &Regex,
        block: &Block,
        start: usize,
        foot: usize,
        screen: &Screen<'_>,
    ) -> Option<Reading> {
        let captures = pattern.captures(block.from(start))?;
        let text = |name: &str| captures.name(name).map(|found| found.as_str());
        let lines = |name: &str| text(name).map_or_else(Vec::new, split_rows);
        let range = |name: &str| {
            captures
                .name(name)
                .map(|found| block.rows(start, found.range()))
        };
        // The row over the footer that says what the next key does is none, and may stand without one.
        let last = block.len() - 1;
        let footed = !range("keys").is_some_and(|keys| keys.contains(&last))
            && self.footer(block.row(last), screen.columns);
        // A row of the person's status line may start with spaces, as the footer's right part does.
        let end =
            (range("setup_alone").filter(|_| !footed)).map_or(block.len(), |drawn| drawn.start);
        let foot = foot + block.len() - end;
        let volatile = surface
            .volatile
            .iter()
            .filter_map(|name| range(name))
            .filter(|range| !range.is_empty())
            .collect();
        let side = match text("side") {
            Some(_) => Some(Side {
                question: side_question(&lines("side_question"), screen.columns)?,
                answered: text("side_hint").is_some(),
                close_keys: text("side_dismiss_key")
                    .or_else(|| text("side_cancel_key"))?
                    .to_owned(),
            }),
            None => None,
        };
        // The row that names the keys of the transcript mode.
        let keys = range("keys").filter(|keys| transcript::named(block.row(keys.start)));
        let surface_read = match surface.kind {
            Kind::Main | Kind::SlashMenu | Kind::Completion | Kind::Survey | Kind::Models => {
                let drawn = match surface.kind {
                    Kind::Survey => Drawn::empty(),
                    _ => self.composer(&lines("composer"), range("composer")?.start, screen)?,
                };
                let setup = (captures.name("setup"))
                    .or_else(|| captures.name("setup_alone"))
                    .filter(|_| footed);
                let (named, model) = setup.and_then(|drawn| self.setup(drawn.as_str())).unzip();
                let at_work = setup.and_then(|drawn| {
                    let before = &block.from(start)[..drawn.start()];
                    let free = before.len() - before.trim_end_matches(' ').len();
                    at_work::counted(drawn.as_str(), free, text("subagent").is_some())
                });
                let above: Vec<&str> = (0..start).map(|row| block.row(row)).collect();
                // A survey stands apart from what agy shows of a turn over it.
                let turns = surface.kind == Kind::Survey
                    && (above.iter().rev())
                        .find(|row| !row.is_empty() && !row.starts_with("└ "))
                        .is_some_and(|row| page::still(row) != *row);
                let works = turns
                    || text("activity").is_some()
                    || (text("subagent").is_some() && text("stopped").is_none());
                // What stands above the box in the transcript mode is any part of the conversation.
                let said = said(block, start, screen.columns).filter(|_| keys.is_none());
                let (shells, last) = match keys {
                    Some(_) => (Vec::new(), false),
                    None => shells::shells(&above, screen.looks, screen.columns, works),
                };
                let model = model.or_else(|| {
                    introduction::model(&above, said.as_ref(), screen.columns, &self.efforts)
                });
                let main = Main {
                    composer: drawn.composer,
                    refused: drawn.refused,
                    activity: text("activity").map(str::to_owned),
                    retry: match text("retry_attempt") {
                        Some(attempt) => Some(Retry {
                            attempt: attempt.parse().ok()?,
                            attempts: text("retry_attempts")?.parse().ok()?,
                            seconds: match text("retry_seconds") {
                                Some(seconds) => Some(seconds.parse().ok()?),
                                None => None,
                            },
                        }),
                        None => None,
                    },
                    // The key that leaves a shell command unrun cancels a turn too, while one runs.
                    cancel_key: text("cancel_key")
                        .or_else(|| text("shell_key").filter(|_| works))
                        .or_else(|| (works && !footed).then_some(CANCEL))
                        .map(str::to_owned),
                    queued: queued(&lines("queued"))?,
                    send_key: text("send_key").map(str::to_owned),
                    subagent: match text("subagent") {
                        Some(_) => {
                            let heading = framed(&lines("subagent_heading"), screen.columns)?;
                            let (name, tool) = heading.rsplit_once(ASKS)?;
                            Some(SubagentRequest {
                                name: name.to_owned(),
                                tool: tool.to_owned(),
                                call: call(&lines("subagent_call"), tool, screen.columns)?,
                                approve_key: text("approve_key")?.to_owned(),
                                manage_key: text("manage_key").map(str::to_owned),
                            })
                        }
                        None => None,
                    },
                    menu: match surface.kind {
                        Kind::SlashMenu => {
                            let (commands, marked) = options(&lines("menu"), screen.columns)?;
                            Some(Menu { commands, marked })
                        }
                        _ => None,
                    },
                    completing: matches!(surface.kind, Kind::SlashMenu | Kind::Completion),
                    artifacts: text("artifacts").map_or(Some(0), |count| count.parse().ok())?,
                    // What a command printed may read like such a line.
                    ended: ended(
                        block,
                        range("stopped").map_or(start, |rows| rows.end),
                        screen.columns,
                    )
                    .filter(|_| !last || range("stopped").is_some()),
                    said,
                    elsewhere: keys.is_none() && elsewhere(block, start),
                    shells,
                    // The footer and the hint agree, unless agy is between two drawings.
                    mode: named
                        .or(drawn.mode)
                        .filter(|mode| drawn.mode.is_none_or(|hinted| hinted == *mode)),
                    model,
                    background: lines("status").iter().any(|row| row.starts_with(SUBAGENT))
                        || at_work.is_some_and(|counted| counted.subagents > 0),
                    at_work,
                    side,
                    armed: text("keys").is_some_and(|row| {
                        row.starts_with(ARMED) && row.trim_end().ends_with(REWINDS)
                    }),
                    editing: text("badge").map(|badge| match badge {
                        INSERT => Editing::Insert,
                        _ => Editing::Visual,
                    }),
                    footed,
                };
                if surface.kind == Kind::Models {
                    let (models, marked) = models(&lines("models"), screen.columns)?;
                    let window = text("window_first").zip(text("window_last"));
                    if let Some((first, last)) = window {
                        let (first, last): (usize, usize) =
                            (first.parse().ok()?, last.parse().ok()?);
                        (last.checked_sub(first)? + 1 == models.len()).then_some(())?;
                    }
                    let keyed = text("effort_keys").is_some();
                    let above = range("models")?.start - start;
                    // The status line stands under the footer, or in its place.
                    let below = foot.saturating_sub(if footed { 0 } else { UNDER_LIST });
                    Surface::Models(ModelList {
                        main,
                        models,
                        marked,
                        more: window.is_some(),
                        roomy: above + LIST_ROWS + below <= screen.rows.len(),
                        efforts: self.offered(&lines("offered"), keyed),
                        close_key: text("close_key")?.to_owned(),
                    })
                } else if surface.kind == Kind::Survey {
                    Surface::Survey(main)
                } else if let Some(keys) = &keys {
                    let mut shown: Vec<&str> = (0..start).map(|row| block.row(row)).collect();
                    let marked = transcript::marked(&shown, screen.looks);
                    shown.push(block.row(keys.start));
                    Surface::Transcript(Box::new(Transcript {
                        main: Main {
                            ended: None,
                            ..main
                        },
                        marked,
                        shown: shown.into_iter().map(str::to_owned).collect(),
                    }))
                } else {
                    Surface::Main(main)
                }
            }
            Kind::Request => {
                let (options, marked) = options(&lines("options"), screen.columns)?;
                let title = text("title")?;
                let kind = surface.titles.get(title).copied();
                let kind = kind.unwrap_or(DialogKind::Other);
                let width = usize::from(screen.columns).saturating_sub(DIALOG_MARGIN);
                let mut subject = lines("subject");
                while subject.last().is_some_and(String::is_empty) {
                    subject.pop();
                }
                let reason = split_reason(kind, &mut subject, &options);
                // Under what the dialog is about stand the lines a file edit changes.
                let detail = match kind {
                    DialogKind::FileEdit if !subject.is_empty() => subject.split_off(1),
                    _ => Vec::new(),
                };
                if let (DialogKind::FileEdit, Some(path)) = (kind, subject.first_mut()) {
                    path.truncate(counted_path(path).len());
                } else if !subject.is_empty() {
                    subject = within_bounds(split_rows(&rejoined(&subject, width)), subject);
                }
                Surface::Dialog(Dialog {
                    kind,
                    title: title.to_owned(),
                    question: unwrapped(&lines("asked"), usize::from(screen.columns))?,
                    subject,
                    detail,
                    reason: reason_text(&reason, width),
                    options,
                    marked,
                })
            }
            Kind::Command | Kind::FileWrite | Kind::FileEdit | Kind::Trust => {
                let (options, marked) = options(&lines("options"), screen.columns)?;
                let subject = match surface.kind {
                    Kind::Command => command(&lines("subject"), screen.columns),
                    Kind::FileWrite | Kind::FileEdit => {
                        vec![counted_path(text("subject")?).to_owned()]
                    }
                    _ => lines("subject"),
                };
                let reason = match surface.kind {
                    // Each line is cut at the screen's edge, where a command's wraps.
                    Kind::FileWrite => {
                        let mut rows = lines("reason");
                        if rows.is_empty() {
                            rows = lines("reason_below");
                        }
                        // A character two cells wide may leave the last one free.
                        for row in &mut rows {
                            if strays::width(row) + 1 >= usize::from(screen.columns) {
                                row.push('…');
                            }
                        }
                        reason_text(&rows, usize::MAX)
                    }
                    _ => {
                        let width = usize::from(screen.columns).saturating_sub(DIALOG_MARGIN);
                        reason_text(&lines("reason"), width)
                    }
                };
                Surface::Dialog(Dialog {
                    kind: match surface.kind {
                        Kind::Command => DialogKind::Command,
                        Kind::FileWrite => DialogKind::FileWrite,
                        Kind::FileEdit => DialogKind::FileEdit,
                        _ => DialogKind::Trust,
                    },
                    // A low window may have scrolled past it.
                    title: match surface.kind {
                        Kind::Command => "Command",
                        Kind::FileWrite => "Create file",
                        Kind::FileEdit => "Pending edit",
                        _ => block.row(start),
                    }
                    .to_owned(),
                    question: lines("asked").join(" "),
                    subject,
                    detail: lines("diff"),
                    reason,
                    options,
                    marked,
                })
            }
            Kind::Question | Kind::WriteIn => {
                let (mut options, marked) = options(&lines("options"), screen.columns)?;
                // Every option but the one for one's own words has a box to check.
                let boxes = options.len().saturating_sub(1);
                let boxed = |option: &Choice| {
                    let (checked, label) = option.label.split_at_checked(4)?;
                    match checked {
                        "[x] " => Some((true, label.to_owned())),
                        "[ ] " => Some((false, label.to_owned())),
                        _ => None,
                    }
                };
                // The open field's hints leave out the key that checks.
                let multiple = text("toggles").is_some()
                    || (surface.kind == Kind::WriteIn
                        && boxes > 0
                        && options[..boxes]
                            .iter()
                            .all(|option| boxed(option).is_some()));
                for option in options.iter_mut().take(boxes).filter(|_| multiple) {
                    let (checked, label) = boxed(option)?;
                    option.label = label;
                    option.checked = Some(checked);
                }
                let answer = match surface.kind {
                    Kind::WriteIn => {
                        let rows = lines("answer");
                        let kept: Vec<&str> = rows
                            .iter()
                            .map(|row| row.strip_prefix("  ").unwrap_or(row))
                            .collect();
                        Some(Answer {
                            text: kept.join("\n").trim_end().to_owned(),
                            full: (kept.get(FIELD_ROWS - 1)).is_some_and(|row| !row.is_empty()),
                        })
                    }
                    _ => None,
                };
                // agy's full screen keeps the question it repeats above the form, and a blank row.
                // A side question above the form is closed before its field opens.
                let field = if answer.is_some() { 0 } else { FIELD_ROWS + 2 };
                let repeated = lines("question").len() + 1;
                let form = range("side").map_or(start, |side| side.end);
                Surface::Question(Question {
                    roomy: repeated + (block.len() - form) + field + foot <= screen.rows.len(),
                    index: text("index")?.parse().ok()?,
                    total: text("total")?.parse().ok()?,
                    text: unwrapped(&lines("question"), usize::from(screen.columns))?,
                    multiple,
                    options,
                    marked,
                    skip_key: text("skip_key")
                        .or_else(|| text("back_key"))
                        .map(str::to_owned),
                    answer,
                    side,
                })
            }
            Kind::SubagentPage | Kind::SubagentPageEnd => {
                let put_away = text("respond_key");
                let (tool, call) = if put_away.is_some() {
                    ("left_tool", "left_call")
                } else {
                    ("subagent_tool", "subagent_call")
                };
                let request = match (text("subagent"), text(tool)) {
                    (Some(_), Some(tool)) => Some(PageRequest {
                        tool: tool.to_owned(),
                        rows: lines(call)
                            .iter()
                            .map(|row| {
                                // A character two cells wide may leave the last one free.
                                let cut = strays::width(row) + 1 >= usize::from(screen.columns);
                                (unlabelled(row.trim_start(), tool).to_owned(), cut)
                            })
                            .collect(),
                        offers: match put_away {
                            Some(key) => Offers::Key(key.to_owned()),
                            None => Offers::Options {
                                deny: text("deny_number")?.parse().ok()?,
                            },
                        },
                    }),
                    _ => None,
                };
                // The sub-agent's prompt above the request could spell one too.
                let marks = (start..block.len())
                    .filter(|&row| block.row(row) == REQUEST)
                    .count();
                // Nothing answers a page that asks without its options in sight.
                let asks = text("cancel_key").is_some();
                if marks != usize::from(request.is_some()) && !(asks && request.is_none()) {
                    return None;
                }
                Surface::Page(SubagentPage {
                    name: text("page_name").map(str::to_owned),
                    request,
                    asks,
                    back_key: text("back_key")
                        .or_else(|| text("cancel_key"))
                        .map(str::to_owned),
                })
            }
        };
        // A side question shows only beside the prompt box or above a question, inside its block.
        // One above a block, drawn otherwise than the surface reads it or beside anything else,
        // leaves unseen which of the two a key reaches, so the screen is not read.
        if (0..start).any(|row| {
            block
                .row(row)
                .strip_prefix(SIDE_FRAME)
                .is_some_and(|row| row.starts_with(SIDE_QUESTION))
        }) {
            return None;
        }
        // Nor may a sub-agent's request the surface does not read pass for a prompt box nobody waits
        // at.
        if matches!(
            surface_read,
            Surface::Main(_) | Surface::Survey(_) | Surface::Models(_)
        ) && (0..start).any(|row| {
            let row = block.row(row);
            row.starts_with(SIDE_FRAME) && row.contains("approv")
        }) {
            return None;
        }
        let drawn = match &surface_read {
            Surface::Main(_)
            | Surface::Survey(_)
            | Surface::Transcript(_)
            | Surface::Models(_)
            | Surface::Page(_)
            | Surface::AgentPage(_)
            | Surface::AgentView(_) => 0,
            Surface::Dialog(dialog) => dialog.options.len(),
            Surface::Question(question) => question.options.len(),
        };
        let meanings = if !surface.options.is_empty() {
            // The pattern spells out every option, so a different count is a mismatch.
            if surface.options.len() != drawn {
                return None;
            }
            surface.options.iter().copied().map(Some).collect()
        } else if let (false, Surface::Dialog(dialog)) = (surface.worded.is_empty(), &surface_read)
        {
            let meaning = |label: &str| {
                (surface.worded.iter())
                    .find(|(words, _)| words.is_match(label))
                    .map(|(_, meaning)| *meaning)
            };
            (dialog.options.iter())
                .map(|option| meaning(&option.label))
                .collect()
        } else {
            let mut meanings = vec![None; drawn];
            if let (Some(last), Some(meaning)) = (meanings.last_mut(), surface.last_option) {
                *last = Some(meaning);
            }
            meanings
        };
        // agy's lists and pages may leave the hint out of a footer that shows.
        let tells = footed
            && matches!(
                surface_read,
                Surface::Main(_) | Surface::Question(_) | Surface::Dialog(_)
            );
        Some(Reading {
            surface: surface_read,
            meanings,
            block: start..end,
            composer: range("composer"),
            subagent: range("subagent").filter(|range| !range.is_empty()),
            hint: range("hint").or_else(|| range("lookup_hint")).or(keys),
            side: range("side_question"),
            foot: Foot {
                tells,
                ..Foot::default()
            },
            volatile,
            status_line: StatusLine::default(),
        })
    }

    /// The mode and the model the footer's right part names. A model spelled like a mode or an
    /// effort could be taken for one, so such a part tells neither.
    fn setup(&self, drawn: &str) -> Option<(Mode, String)> {
        let counts = |part: &str| {
            let number = |n: &str| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit());
            let counted = [
                " subagent(s)",
                " subagent",
                " subagents",
                " task(s)",
                " needs you",
                " need you",
            ];
            // How much is left of the model's quota, such as `▇ 82% (3h)`, and when it resets.
            let quota = part.split(" (").next().is_some_and(|left| {
                left.ends_with('%') && left.starts_with(|c| matches!(c, '▁'..='█' | '░'..='▓'))
            });
            matches!(part, "/tasks" | "/agents")
                || quota
                || part.starts_with("resets ")
                || part
                    .strip_suffix(" agents")
                    .is_some_and(|key| key.contains('+'))
                || counted.iter().any(|what| {
                    part.trim_start_matches("⚑ ")
                        .strip_suffix(what)
                        .is_some_and(number)
                })
        };
        let mode = |part: &str| match part {
            "accept-edits" => Some(Mode::AcceptEdits),
            "auto" => Some(Mode::Auto),
            "plan" => Some(Mode::Plan),
            _ => None,
        };
        let effort = |part: &str| self.efforts.iter().any(|effort| effort == part);
        // An Agent of the person's own stands before the model: `[mode · ]name (model)  /agents`.
        let other = drawn.split_once("  /agents").and_then(|(agent, counts)| {
            let (before, model) = agent.split_once(" (")?;
            let mode = before
                .rfind(" · ")
                .map_or("", |at| &before[..at + " · ".len()]);
            Some([mode, model.strip_suffix(')')?, counts].concat())
        });
        let drawn = other.as_deref().unwrap_or(drawn);
        // While agy goes over to an Agent of the person's own, it draws `model -> name...`.
        let drawn = drawn.split_once(" -> ").map_or(drawn, |(now, _)| now);
        let parts = drawn.split(" · ").filter(|part| !counts(part));
        let parts: Vec<&str> = parts.collect();
        let named = parts.first().copied().and_then(mode);
        let parts = &parts[usize::from(named.is_some())..];
        let model = match parts {
            [model] => model,
            [model, level] if effort(level) => model,
            _ => return None,
        };
        // A row of the person's status line may reach the screen's edge too, with marks between what
        // it tells that stand in no model's name.
        let marked = model.contains("  ") || model.contains(|c| "|%$".contains(c) || sign(c));
        (!marked && !model.is_empty() && !effort(model) && mode(model).is_none())
            .then(|| (named.unwrap_or(Mode::Default), parts.join(" · ")))
    }

    /// What the marked model of agy's list offers, from the `rows` under the list: the levels on a
    /// line filled up to the chosen one, their names in the next row and, where there is room, a
    /// word on the chosen one. They count only while the hints name the keys that move between
    /// them, `keyed`.
    fn offered(&self, rows: &[String], keyed: bool) -> Efforts {
        let rows: Vec<&str> = (rows.iter().map(String::as_str))
            .filter(|row| !row.is_empty())
            .collect();
        let (line, names) = match rows.as_slice() {
            [] if !keyed => return Efforts::Fixed,
            [line, names] | [line, names, _] if keyed => (line, names),
            _ => return Efforts::Unread,
        };
        let names: Vec<String> = names.split_whitespace().map(str::to_owned).collect();
        let levels: Vec<char> = line
            .strip_prefix("  Effort  ◂")
            .map(|line| line.trim_end_matches('▸'))
            .unwrap_or_default()
            .chars()
            .filter(|c| !matches!(c, ' ' | '━' | '─'))
            .collect();
        match levels.iter().position(|level| *level == '◉') {
            Some(chosen)
                if names.len() == levels.len()
                    && names.iter().all(|name| self.efforts.contains(name))
                    && levels[..chosen].iter().all(|level| *level == '●')
                    && levels[chosen + 1..].iter().all(|level| *level == '○') =>
            {
                Efforts::Levels { names, chosen }
            }
            _ => Efforts::Unread,
        }
    }

    /// The prompt box's rows read as empty, a placeholder or a draft, and the mode a placeholder
    /// names. A placeholder is one of agy's hints, whole or cut with `...`, with the cursor where
    /// the text would start. While the box says that agy knows no such command it shows no cursor,
    /// and holds the command still. One that takes a command for the person's shell is never empty:
    /// the sign it shows for that is a character of its text.
    fn composer(&self, raw: &[String], row: usize, screen: &Screen<'_>) -> Option<Drawn> {
        let (first, rest) = raw.split_first()?;
        let shell = first.starts_with(SHELL);
        let first = first.strip_prefix(if shell { SHELL } else { ">" })?;
        let width = usize::from(screen.columns).saturating_sub(2);
        let spaces = |count: usize| Draft {
            shell,
            above: 0,
            rows: vec![" ".repeat(count)],
            below: 0,
            width,
            end: true,
        };
        if rest.is_empty() && first.is_empty() {
            let typed = (screen.cursor)
                .filter(|(_, y)| usize::from(*y) == row)
                .map_or(0, |(x, _)| usize::from(x).saturating_sub(2));
            if typed == 0 && !shell {
                return Some(Drawn::empty());
            }
            // Only the cursor tells the spaces it stands behind.
            return Some(Drawn {
                composer: Composer::Draft(spaces(typed)),
                refused: false,
                mode: None,
            });
        }
        // A draft may start with a line break.
        let first = first
            .strip_prefix(' ')
            .or_else(|| first.is_empty().then_some(first))?;
        if screen.cursor.is_none()
            && let Some(command) = first.strip_prefix(UNKNOWN_COMMAND)
        {
            let rest = rest.iter().map(|row| row.trim_start().to_owned());
            return Some(Drawn {
                composer: Composer::Draft(Draft {
                    shell,
                    above: 0,
                    rows: std::iter::once(command.to_owned()).chain(rest).collect(),
                    below: 0,
                    width,
                    end: true,
                }),
                refused: true,
                mode: None,
            });
        }
        let cursor_at_start = screen
            .cursor
            .is_some_and(|(x, y)| x == 2 && usize::from(y) == row);
        let hint = |hint: &&Placeholder| {
            first == hint.text
                || first
                    .strip_suffix("...")
                    .is_some_and(|cut| !cut.is_empty() && hint.text.starts_with(cut))
        };
        let mut hinted = self.placeholders.iter().filter(hint).map(|hint| hint.mode);
        if rest.is_empty()
            && cursor_at_start
            && let Some(mode) = hinted.next()
        {
            // A hint cut so short that it could be another one names no mode.
            return Some(Drawn {
                composer: match shell {
                    true => Composer::Draft(spaces(0)),
                    false => Composer::Placeholder,
                },
                refused: false,
                mode: hinted.next().is_none().then_some(mode),
            });
        }
        let rest = rest
            .iter()
            .map(|row| row.strip_prefix("  ").unwrap_or(row).to_owned());
        let mut rows: Vec<String> = std::iter::once(first.to_owned()).chain(rest).collect();
        let below = more(&rows[rows.len() - 1], "↓ ").filter(|_| rows.len() > 1);
        rows.truncate(rows.len() - usize::from(below.is_some()));
        let above = more(first, "↑ ").filter(|_| rows.len() > 1);
        rows.drain(..usize::from(above.is_some()));
        // The cursor stands on the box's last row, after its text.
        let end = screen.cursor.is_some_and(|(x, y)| {
            usize::from(y) + 1 == row + raw.len()
                && raw
                    .last()
                    .is_some_and(|drawn| usize::from(x) >= strays::width(drawn))
        });
        Some(Drawn {
            composer: Composer::Draft(Draft {
                shell,
                above: above.unwrap_or(0),
                rows,
                below: below.unwrap_or(0),
                width,
                end,
            }),
            refused: false,
            mode: None,
        })
    }
}

/// Whether `row` is agy's own footer by what it says on the left.
fn says(row: &str) -> bool {
    let left = row.trim_start().split("  ").next().unwrap_or_default();
    left.starts_with("-- ") && left.ends_with(" --")
        || FOOTERS.iter().any(|said| left.ends_with(said))
}

/// Whether `c` is a sign to look at rather than one to write with: an arrow, a line, a block, a shape,
/// a picture, or one of a font's own.
fn sign(c: char) -> bool {
    matches!(c, '\u{2190}'..='\u{2bff}' | '\u{e000}'..='\u{f8ff}' | '\u{1f000}'..)
}

/// The prompt box as its rows read.
struct Drawn {
    composer: Composer,
    refused: bool,
    /// The mode a placeholder names.
    mode: Option<Mode>,
}

impl Drawn {
    const fn empty() -> Self {
        Self {
            composer: Composer::Empty,
            refused: false,
            mode: None,
        }
    }
}

/// How many more rows of the draft than the prompt box shows, as its first or last `row` counts them
/// behind the arrow `to` them.
fn more(row: &str, to: &str) -> Option<usize> {
    let count: u16 = row
        .strip_prefix(to)?
        .strip_suffix(" more lines")?
        .parse()
        .ok()?;
    (count > 0).then_some(usize::from(count))
}

/// The first row of `surface`'s block: with a `top`, the one row of that kind from which the
/// rest of the screen matches, or the first row where agy scrolled that one off; without one, the
/// highest row from which it does.
fn block_start(surface: &SurfaceSpec, pattern: &Regex, block: &Block) -> Option<usize> {
    let matches = |start: usize| pattern.is_match(block.from(start));
    match &surface.top {
        Some(top) => {
            let mut starts =
                (0..block.len()).filter(|&row| top.is_match(block.row(row)) && matches(row));
            match (starts.next(), starts.next()) {
                (None, _) => matches(0).then_some(0),
                (start, None) => start,
                _ => None,
            }
        }
        // A line of history over the rule of another block could pass for the title.
        None if surface.kind == Kind::Request => (0..block.len()).rfind(|&start| matches(start)),
        None => (0..block.len()).find(|&start| matches(start)),
    }
}

/// Rows joined, each ending in its line break, with where each row starts.
struct Block {
    text: String,
    starts: Vec<usize>,
}

impl Block {
    fn new(rows: &[&str]) -> Self {
        let mut text = String::new();
        let mut starts = Vec::with_capacity(rows.len());
        for row in rows {
            starts.push(text.len());
            text.push_str(row);
            text.push('\n');
        }
        Self { text, starts }
    }

    fn len(&self) -> usize {
        self.starts.len()
    }

    /// The text from the start of `row` to the end.
    fn from(&self, row: usize) -> &str {
        &self.text[self.starts[row]..]
    }

    /// One row without its line break.
    fn row(&self, row: usize) -> &str {
        let end = self
            .starts
            .get(row + 1)
            .map_or(self.text.len(), |&next| next);
        &self.text[self.starts[row]..end - 1]
    }

    /// The rows a byte range of `from(first)` covers.
    fn rows(&self, first: usize, bytes: Range<usize>) -> Range<usize> {
        let base = self.starts[first];
        let row = |offset: usize| self.starts.partition_point(|&start| start <= base + offset) - 1;
        if bytes.is_empty() {
            let at = row(bytes.start.min(self.text.len() - base - 1));
            return at..at;
        }
        row(bytes.start)..row(bytes.end - 1) + 1
    }
}

fn split_rows(text: &str) -> Vec<String> {
    text.strip_suffix('\n')
        .unwrap_or(text)
        .split('\n')
        .map(str::to_owned)
        .collect()
}

/// What a sub-agent asks to do with `tool`, as the tool with that in parentheses. agy frames it on a
/// screen `columns` wide and wraps it two cells short of the frame. A break where the next word still
/// had room is one of its own, and so is a blank row. A mark on the first row starts the whole call.
/// Without one, the rows hold a command, or a file's path after what is to become of the file.
fn call(rows: &[String], tool: &str, columns: u16) -> Option<String> {
    let width = usize::from(columns).checked_sub(FRAME_MARGIN)?;
    let (first, rest) = rows.split_first()?;
    let first = unframed(first)?;
    let marked = first.strip_prefix('●');
    let mut text = marked.unwrap_or(first).trim_start().to_owned();
    let mut above = text.clone();
    let mut room = if marked.is_some() {
        width.checked_sub(2)?
    } else {
        width
    };
    for row in rest {
        let row = unframed(row)?;
        let word = row.split(' ').next().unwrap_or_default();
        let fits = strays::width(&above) + 1 + strays::width(word) <= room;
        text.push_str(if text.is_empty() {
            // The word was longer than what the mark left of the first row.
            ""
        } else if above.is_empty() || row.is_empty() || fits {
            "\n"
        } else if broke_at_space(&above, row, room) {
            " "
        } else {
            ""
        });
        text.push_str(row);
        row.clone_into(&mut above);
        room = width;
    }
    if marked.is_some() {
        return (!text.is_empty()).then_some(text);
    }
    // The tool's name alone tells nothing of the call.
    let what = if text == tool { "" } else { &text };
    Some(format!("{tool}({})", unlabelled(what, tool)))
}

/// What `tool` is to do as agy draws it, without the word that says of a file what the tool's name does.
fn unlabelled<'a>(what: &'a str, tool: &str) -> &'a str {
    match what.split_once(": ") {
        Some(("Read" | "Write", path)) if !SHELL_TOOLS.contains(&tool) => path,
        _ => what,
    }
}

/// A row of what agy frames above its prompt box, without the frame.
fn unframed(row: &str) -> Option<&str> {
    let row = row.strip_prefix(SIDE_FRAME.trim_end())?;
    Some(row.strip_prefix(' ').unwrap_or(row))
}

/// A line agy frames above its prompt box and wraps on a screen `columns` wide.
fn framed(rows: &[String], columns: u16) -> Option<String> {
    let rows: Vec<String> = rows
        .iter()
        .map(|row| unframed(row).map(str::to_owned))
        .collect::<Option<_>>()?;
    unwrapped(&rows, usize::from(columns).checked_sub(FRAME_MARGIN)?)
}

/// The command agy asks to run, by its own lines. A command agy cuts ends in the `...` agy draws, or
/// in `…` for lines left out.
fn command(rows: &[String], columns: u16) -> Vec<String> {
    let width = usize::from(columns).saturating_sub(DIALOG_MARGIN);
    within_bounds(indented(rows, COMMAND_LINE, width), rows.to_vec())
}

/// Takes out of `subject`, the rows a dialog of `kind` shows above its question, the ones that say
/// why agy asks, and gives them back. That a file is outside the workspace stands below its path; any
/// other reason stands above what the dialog is about, which begins where a file's access is named,
/// or with the name of the tool that agy's `options` quote. Where that is not to be told, every row
/// stays.
fn split_reason(kind: DialogKind, subject: &mut Vec<String>, options: &[Choice]) -> Vec<String> {
    let says = |row: &String| row.starts_with(REASON);
    let below = if kind == DialogKind::FileAccess && subject.len() > 1 {
        subject.pop_if(|last| says(last))
    } else {
        None
    };
    let about = match kind {
        _ if !subject.first().is_some_and(says) => None,
        DialogKind::FileAccess => {
            (subject.iter()).position(|row| ACCESSES.iter().any(|access| row.starts_with(access)))
        }
        DialogKind::Tool => {
            let quoted = |option: &Choice| {
                let (_, name) = option.label.split_once('\'')?;
                Some(name.rsplit_once('\'')?.0.to_owned())
            };
            let name = options.iter().find_map(quoted);
            (1..subject.len()).find(|&at| Some(subject[at..].concat()) == name)
        }
        _ => None,
    };
    match about {
        Some(about) => {
            let rest = subject.split_off(about);
            std::mem::replace(subject, rest)
        }
        None => below.into_iter().collect(),
    }
}

/// Why agy asks, by the lines of the `rows` that say so and that agy wraps in `width` cells: none
/// where no row does. Lines left out read as `…`.
fn reason_text(rows: &[String], width: usize) -> Option<String> {
    let (first, rest) = rows.split_first()?;
    let first = first.strip_prefix(REASON)?;
    let mut rows = vec![format!("{REASON_LINE}{first}")];
    rows.extend_from_slice(rest);
    let text = indented(&rows, REASON_LINE, width).join("\n");
    let text = text.trim();
    (!text.is_empty()).then(|| text.to_owned())
}

/// The lines of a text agy draws in `rows`: it indents each by `indent`, and draws what it wraps of
/// one in `width` cells in the first column. The row that counts the lines left out reads as `…`.
fn indented(rows: &[String], indent: &str, width: usize) -> Vec<String> {
    let mut lines: Vec<String> = Vec::new();
    let (mut above, mut room) = ("", width);
    for row in rows {
        match (row.strip_prefix(indent), lines.last_mut()) {
            (None, Some(line)) if !row.is_empty() => {
                if broke_at_space(above, row, room) {
                    line.push(' ');
                }
                line.push_str(row);
                (above, room) = (row.as_str(), width);
            }
            (line, _) => {
                let line = line.unwrap_or(row);
                let hidden = line.starts_with(HIDDEN[0]) && line.ends_with(HIDDEN[1]);
                lines.push(if hidden { "…" } else { line }.to_owned());
                (above, room) = (line, width.saturating_sub(indent.len()));
            }
        }
    }
    lines
}

/// The `lines` of what a dialog asks about, or the `rows` that show them where a line is longer than
/// the contract carries.
fn within_bounds(lines: Vec<String>, rows: Vec<String>) -> Vec<String> {
    let fits = |line: &String| line.len() <= MAXIMUM_AGENT_INTERFACE_FIELD_BYTES;
    if lines.iter().all(fits) { lines } else { rows }
}

/// The side question agy frames in `rows` on a screen `columns` wide, without the command that
/// asked it.
fn side_question(rows: &[String], columns: u16) -> Option<String> {
    let question = framed(rows, columns)?;
    let question = question.strip_prefix(SIDE_QUESTION)?.trim();
    (!question.is_empty()).then(|| question.to_owned())
}

/// A text agy wrapped over `rows` in `width` cells, as it was: none when the rows hold no text.
fn unwrapped(rows: &[String], width: usize) -> Option<String> {
    let (first, rest) = rows.split_first()?;
    let mut text = first.trim_start().to_owned();
    let mut above = first;
    for row in rest {
        if !text.is_empty() && broke_at_space(above, row, width) {
            text.push(' ');
        }
        text.push_str(row);
        above = row;
    }
    (!text.is_empty()).then_some(text)
}

/// Whether agy wrapped a text in `width` cells between the rows `above` and `below` at a space,
/// which the break drops. The breaks that drop nothing are the one after a hyphen that ends a
/// word and the one inside a word too long for a row, which fills a row of its own.
fn broke_at_space(above: &str, below: &str, width: usize) -> bool {
    let after_hyphen = above
        .strip_suffix('-')
        .and_then(|word| word.chars().last())
        .is_some_and(|before| !before.is_whitespace());
    !after_hyphen && !inside_word(above, below, width)
}

/// The options of a list, each starting at a row marked `> ` or indented two spaces, with its
/// number when it has one; a row in the first column continues the option above it, in two cells
/// less than the screen's `columns`. Exactly one option is marked, and numbers, where drawn,
/// count up from one.
fn options(rows: &[String], columns: u16) -> Option<(Vec<Choice>, usize)> {
    let width = usize::from(columns).saturating_sub(2);
    let mut options: Vec<Choice> = Vec::new();
    let mut marked = None;
    let mut above = "";
    for row in rows {
        let over = std::mem::replace(&mut above, row);
        let (mark, rest) = if let Some(rest) = row.strip_prefix("> ") {
            (true, rest)
        } else if let Some(rest) = row.strip_prefix("  ") {
            (false, rest)
        } else {
            let last = options.last_mut()?;
            if !last.label.is_empty() && broke_at_space(over, row, width) {
                last.label.push(' ');
            }
            last.label.push_str(row);
            continue;
        };
        let digits = |text: &str| !text.is_empty() && text.bytes().all(|b| b.is_ascii_digit());
        let (number, label) = match rest.split_once(". ") {
            Some((number, label)) if digits(number) => (Some(number.parse::<u8>().ok()?), label),
            // The label starts on the next row.
            None => match rest.strip_suffix('.').filter(|number| digits(number)) {
                Some(number) => (Some(number.parse::<u8>().ok()?), ""),
                None => (None, rest),
            },
            Some(_) => (None, rest),
        };
        if mark && marked.replace(options.len()).is_some() {
            return None;
        }
        options.push(Choice {
            number,
            label: label.to_owned(),
            checked: None,
        });
    }
    let numbered = options.iter().all(|option| option.number.is_some());
    let unnumbered = options.iter().all(|option| option.number.is_none());
    let counted = options
        .iter()
        .zip(1..)
        .all(|(option, n)| option.number.is_none_or(|number| number == n));
    ((numbered || unnumbered) && counted && !options.is_empty())
        .then_some(())
        .and(marked.map(|marked| (options, marked)))
}

/// A file's path as the row `row` of a dialog names it, without the counts of the lines the change
/// adds and takes away, which follow it unless the width cut them off.
fn counted_path(row: &str) -> &str {
    let count = |part: &str| {
        part.strip_prefix(['+', '-'])
            .is_some_and(|n| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit()))
    };
    row.rsplit_once("  ")
        .filter(|(_, counts)| counts.split(' ').all(count))
        .map_or(row, |(path, _)| path)
}

/// The models of agy's list on a screen `columns` wide, and the index of the marked one. A row is
/// the model's name, `(current · …)` after the one agy answers with, and what agy says of the
/// model, each part in a column of its own, all cut at the screen's edge. None where the edge cuts
/// a name, or two models bear the same one.
fn models(rows: &[String], columns: u16) -> Option<(Vec<Model>, usize)> {
    let mut models: Vec<Model> = Vec::new();
    let mut marked = None;
    for row in rows {
        // A character two cells wide may leave the last one free.
        let cut = strays::width(row) + 1 >= usize::from(columns);
        let rest = match row.strip_prefix("> ") {
            Some(rest) => {
                if marked.replace(models.len()).is_some() {
                    return None;
                }
                rest
            }
            None => row.strip_prefix("  ")?,
        };
        let (label, current, said) = match rest.split_once(" (current") {
            Some((label, tag)) => match tag.split_once(')') {
                Some((_, said)) => (label.trim_end(), true, said),
                None if cut => (label.trim_end(), true, ""),
                None => return None,
            },
            None => match rest.split_once("  ") {
                Some((label, said)) => (label, false, said),
                None if cut => return None,
                None => (rest, false, ""),
            },
        };
        let said = Some(said.trim()).filter(|said| !said.is_empty() && !cut);
        if label.is_empty() || models.iter().any(|model| model.label == label) {
            return None;
        }
        models.push(Model {
            label: label.to_owned(),
            description: said.map(str::to_owned),
            current,
        });
    }
    let current = models.iter().filter(|model| model.current).count();
    marked
        .filter(|_| current <= 1)
        .map(|marked| (models, marked))
}

/// The queue's rows, a message or a shell command each: those waiting, the last of which may name the
/// key that sends them all, or those agy is sending, over the row that says so.
fn queued(rows: &[String]) -> Option<Vec<Queued>> {
    let mut out: Vec<Queued> = Vec::new();
    let mut waiting = 0;
    for row in rows.iter().filter(|row| !row.is_empty()) {
        if row == SENDING {
            out[waiting..]
                .iter_mut()
                .for_each(|sent| sent.sending = true);
            waiting = out.len();
            continue;
        }
        let row = row.strip_prefix(QUEUED)?;
        let (text, last) = match row.rsplit_once(" (") {
            Some((text, hint)) if hint.ends_with(" to send immediately)") => (text, true),
            _ => (row, false),
        };
        let (text, cut) = match text.strip_suffix("...") {
            Some(text) => (text.trim_end(), true),
            None => (text, false),
        };
        out.push(Queued {
            text: text.to_owned(),
            cut,
            sending: false,
        });
        if last {
            waiting = out.len();
        }
    }
    Some(out)
}

/// How agy says right above the block that starts at row `start` that its last turn ended without
/// finishing. An error starts in the first column and wraps at the screen's edge. The row with its
/// number closes it, whose last part, the step, stands in a second row on a narrow screen. One that
/// came before agy asked its model has a heading in place of a number. Any other such heading tells of
/// no turn, as that of a warning. Of a message it could not send, agy says in full mode that a turn was
/// interrupted too.
fn ended(block: &Block, start: usize, columns: u16) -> Option<Ended> {
    let above = |row: usize| (0..row).rposition(|row| !block.row(row).is_empty());
    let last = above(start)?;
    let interrupted = block.row(last).starts_with(INTERRUPTED);
    let said = if interrupted { above(last) } else { Some(last) };
    if said.is_some_and(|last| told(block, last, UNSENT).is_some()) {
        return Some(Ended::Unsent);
    }
    let refused = said.and_then(|last| told(block, last, INELIGIBLE));
    if let Some(text) = refused.and_then(|rows| unwrapped(&rows, said_width(columns))) {
        return Some(Ended::Failed(Failure { text, step: None }));
    }
    if interrupted {
        return Some(Ended::Interrupted);
    }
    let number = (last.saturating_sub(1)..=last)
        .rev()
        .find(|&row| block.row(row).starts_with(ERROR_NUMBER))?;
    // The start of one longer than the window has scrolled off.
    let first = (0..number)
        .rev()
        .find(|&row| block.row(row).starts_with(ERROR))
        .unwrap_or(0);
    let rows: Vec<String> = (first..number)
        .map(|row| block.row(row).to_owned())
        .collect();
    let error = rejoined(&rows, usize::from(columns));
    let error = error.strip_prefix(ERROR).unwrap_or(&error).trim();
    let number: String = (number..=last).map(|row| block.row(row)).collect();
    (!error.is_empty()).then(|| {
        Ended::Failed(Failure {
            text: error.to_owned(),
            step: failed_step(&number),
        })
    })
}

/// Whether agy says right above the block that starts at row `start` that another has the
/// conversation open.
fn elsewhere(block: &Block, start: usize) -> bool {
    let last = (0..start).rposition(|row| !block.row(row).is_empty());
    last.is_some_and(|last| told(block, last, ELSEWHERE).is_some())
}

/// What agy says under the line `heading` in the rows that end with row `last`, without what it draws
/// before each; none where they are nothing of the kind.
fn told(block: &Block, last: usize, heading: &str) -> Option<Vec<String>> {
    let first = (0..=last)
        .rev()
        .find(|&row| !block.row(row).starts_with(SAID_ON))?;
    let text = block.row(first).strip_prefix(SAID)?;
    if block.row(first.checked_sub(1)?) != heading {
        return None;
    }
    let on = (first + 1..=last).filter_map(|row| block.row(row).strip_prefix(SAID_ON));
    Some(std::iter::once(text).chain(on).map(str::to_owned).collect())
}

/// The step an error's number names, `Error ID: <UUID>-<step>`, after which agy 1.5.32 still names
/// a code of its own.
fn failed_step(number: &str) -> Option<u32> {
    let step = number.strip_prefix(ERROR_NUMBER)?.get(UUID..)?;
    step.strip_prefix('-')?.split('-').next()?.parse().ok()
}

/// What agy printed for a command right above the block that starts at row `start`: the command's
/// echo, and under it the text, whose rows are indented and wrap at the screen's edge. That a
/// command's page closed answers nothing.
fn said(block: &Block, start: usize, columns: u16) -> Option<Said> {
    let last = (0..start).rposition(|row| !block.row(row).is_empty())?;
    let first = (0..=last)
        .rev()
        .find(|&row| block.row(row).starts_with(SAID))
        .filter(|&row| !block.row(row).starts_with(INTERRUPTED))?;
    let command = block.row(first.checked_sub(1)?).strip_prefix("> ")?;
    if !command.starts_with('/') {
        return None;
    }
    let mut rows = vec![block.row(first).strip_prefix(SAID)?.to_owned()];
    for row in first + 1..=last {
        let row = block.row(row);
        rows.push(match row {
            "" => String::new(),
            row => row.strip_prefix(SAID_ON)?.to_owned(),
        });
    }
    let text = said_text(&rows, columns);
    let closed = (text.strip_prefix("Exited "))
        .and_then(|text| text.strip_suffix(" command"))
        .is_some_and(|name| command.split(' ').next() == Some(name));
    (!closed).then(|| Said {
        command: command.to_owned(),
        text,
    })
}

/// The cells agy fills of each row it prints after the mark that `SAID` holds: the last one of the
/// screen stays free.
fn said_width(columns: u16) -> usize {
    usize::from(columns).saturating_sub(strays::width(SAID) + 1)
}

/// What agy printed in `rows` after the mark that `SAID` holds, on a screen `columns` wide, as it was
/// written.
fn said_text(rows: &[String], columns: u16) -> String {
    let width = said_width(columns);
    joined(rows, width + 1, width)
}

/// Rows of a text agy wraps at spaces in `width` cells, as the text was written: a break stays one
/// where the next word still had room, or where either row is blank.
pub(super) fn rejoined(rows: &[String], width: usize) -> String {
    joined(rows, width, width)
}

/// `rows` as [`rejoined`] has them, where a word too long for a row fills `filled` cells of it.
fn joined(rows: &[String], width: usize, filled: usize) -> String {
    let mut text = String::new();
    let mut above: Option<&String> = None;
    for row in rows {
        if let Some(above) = above {
            let word = row.split(' ').next().unwrap_or_default();
            // A wrapped word takes its place with the space after it.
            let room = strays::width(above) + strays::width(word) + 2 <= width;
            if above.is_empty() || row.is_empty() || room {
                text.push('\n');
            } else if !inside_word(above, row, filled) {
                text.push(' ');
            }
        }
        text.push_str(row);
        above = Some(row);
    }
    text
}

/// Whether a text wrapped in `width` cells breaks between the rows `above` and `below` inside a
/// word too long for a row: such a word starts a row of its own and fills it.
fn inside_word(above: &str, below: &str, width: usize) -> bool {
    let next = below.chars().next().map_or(0, strays::char_width);
    !above.contains(' ') && strays::width(above) + next > width
}

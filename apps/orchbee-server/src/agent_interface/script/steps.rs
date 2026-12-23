//! Intents that answer what agy shows, or work in a list it has open: a fixed way of keys, each
//! with the surface it needs and the effect that must follow before the next.
use orchbee_capability_node_protocol::SendRegionKey;

use super::super::{
    Anchor, DialogKind, Offers, PageRequest, Question, SubagentPage, SubagentRequest, Surface,
};
use super::text::{Held, answered, compact};
use super::walk::{self, Walk};
use super::way::Leave;
use super::{
    DRAWN, Effect, Intent, LOST, Move, Ready, Seen, StepKey, Stop, close_main_side, close_side,
    digit, hint,
};

/// The question form's last option, which opens a field for one's own words.
pub(super) const WRITE_IN: &str = "Write-in...";

/// The number of the option that approves a request on a sub-agent's page.
const APPROVE: u8 = 1;

/// Whether the request `asked` is sub-agent `name`'s to make the call `call`, whose spacing may
/// read otherwise at another width.
fn requests(asked: &SubagentRequest, name: &str, call: &str) -> bool {
    asked.name == name && compact(&asked.call) == compact(call)
}

/// Whether agy drew the call `call` without what the tool is to do, as it at times does: only the
/// sub-agent's page then shows it.
fn bare(call: &str) -> bool {
    call.ends_with("()")
}

/// Whether a sub-agent's page asks to make the call `call`, the tool with what it is to do in
/// parentheses. The page draws a file's path with the system's own separators, cuts a line at the
/// screen's edge, and shows nothing but the tool's name for one an MCP server offers.
fn asks(request: &PageRequest, call: &str) -> bool {
    let Some((tool, what)) = call.strip_suffix(')').and_then(|call| call.split_once('(')) else {
        return false;
    };
    if request.tool != tool {
        return false;
    }
    if matches!(request.rows.as_slice(), [(row, _)] if *row == request.tool) {
        return true;
    }
    let plain = |text: &str| compact(text).replace('\\', "/");
    let lines: Vec<String> = what.split('\n').map(plain).collect();
    let drawn: Vec<(String, bool)> = (request.rows.iter())
        .map(|(row, cut)| (plain(row), *cut))
        .collect();
    if drawn.iter().any(|(_, cut)| *cut) {
        lines.len() == drawn.len()
            && lines
                .iter()
                .zip(&drawn)
                .all(|(line, (row, cut))| line == row || (*cut && line.starts_with(row)))
    } else {
        drawn
            .iter()
            .map(|(row, _)| row.as_str())
            .collect::<String>()
            == lines.concat()
    }
}

/// The key that chooses the option `number` of the request on a sub-agent's page.
fn choose(number: u8) -> Ready {
    SendRegionKey::digit(number).map_or(Ready::Refuse(Stop::Unsupported), |key| {
        Ready::Go(StepKey::Key(key), Anchor::Subagent)
    })
}

/// Whether `asked` is the question `question`, with no answer's field open.
fn stands(asked: &Question, question: &str) -> bool {
    asked.text == question && asked.answer.is_none()
}

/// The number of the first option checked in `asked`.
fn checked(asked: &Question) -> Option<u8> {
    let mut checked = (asked.options.iter()).filter(|option| option.checked == Some(true));
    checked.next()?.number
}

/// A key that only makes way for the first step. Each goes in once: agy may draw late what it did,
/// and a second Esc would skip the question.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Way {
    /// Closes the field for one's own words.
    Field,
    /// Unchecks the option with this number.
    Check(u8),
    /// Closes the side question above a question.
    Side,
    /// Brings back the options a person put away on a sub-agent's page.
    Options,
}

pub(super) struct Steps {
    intent: Intent,
    /// The step to take next, counted from zero.
    step: usize,
    /// Whether the current step's key may have been typed, and whether it settles the intent.
    typed: bool,
    settles: bool,
    /// What the key named last makes way of, and what those before it did.
    making: Option<Way>,
    made: Vec<Way>,
    /// The way to the model to choose in agy's list.
    walk: Walk,
    /// The option a trust answer's last arrow key moves the mark to; none once Enter was pressed.
    aim: Option<usize>,
    /// Whether the script opened the sub-agent's page itself, and its way out of one it cannot answer,
    /// with the reason it then refuses for.
    opened: bool,
    back: Option<(Leave, Stop)>,
}

impl Steps {
    pub(super) fn new(intent: Intent) -> Self {
        Self {
            intent,
            step: 0,
            typed: false,
            settles: false,
            making: None,
            made: Vec::new(),
            walk: Walk::default(),
            aim: None,
            opened: false,
            back: None,
        }
    }

    /// The key named last may have gone in.
    pub(super) fn typed(&mut self) {
        if let Some((back, _)) = &mut self.back {
            return back.typed();
        }
        match self.making.take() {
            Some(way) => self.made.push(way),
            None => self.typed = true,
        }
    }

    /// Whether the key that settles the intent had its effect, and what is left only tidies up.
    pub(super) const fn tidying(&self) -> bool {
        match self.intent {
            Intent::Deny { .. } => self.step >= 2,
            Intent::Approve { .. } => self.step >= 1,
            _ => false,
        }
    }

    pub(super) fn next(&mut self, seen: &Seen) -> Move {
        if let Some((back, reason)) = &mut self.back {
            return match back.next(seen) {
                key @ Move::Press { .. } => key,
                Move::Wait => Move::Wait,
                _ => Move::Refuse(*reason),
            };
        }
        self.making = None;
        // The sub-agent's page is open already.
        if let (Intent::Deny { .. }, Surface::Page(_)) = (&self.intent, seen.surface)
            && self.step == 0
            && !self.typed
        {
            self.step = 1;
        }
        // The field is open already, empty or with these words, and nothing is checked beside it.
        if let (Intent::WriteIn { question, text }, Surface::Question(asked)) =
            (&self.intent, seen.surface)
            && self.step == 0
            && !self.typed
            && asked.text == *question
            && checked(asked).is_none()
            && let Some(answer) = &asked.answer
        {
            self.step = match answered(answer, text) {
                Held::Nothing => 1,
                Held::Whole => 2,
                Held::Part | Held::Other => 0,
            };
        }
        if self.typed {
            match self.effect(seen.surface) {
                Effect::Pending => return Move::Wait,
                Effect::Broken if self.tidying() => return Move::Done,
                Effect::Broken if self.settles => return Move::Lose(Stop::StateChanged),
                Effect::Broken => return Move::Refuse(Stop::StateChanged),
                Effect::Met => {
                    self.typed = false;
                    self.opened |= matches!(self.intent, Intent::Deny { .. }) && self.step == 0;
                    self.step += 1;
                    if self.finished(seen.surface) {
                        return Move::Done;
                    }
                }
            }
        }
        if self.cut(seen.surface) {
            // A person's Client may make the terminal higher.
            if seen.reads < LOST {
                return Move::Wait;
            }
            return self.withdraw(Stop::UnknownScreen, seen);
        }
        if let Some((way, ready)) = self.way(seen.surface) {
            return self.make(way, ready, seen);
        }
        let ready = match (&self.intent, seen.surface) {
            (Intent::ChooseModel { label, effort }, Surface::Models(list)) => {
                let key = self.walk.key(self.step, label, effort.as_deref(), list);
                key.map_or_else(Ready::Refuse, |key| {
                    Ready::Go(StepKey::Key(key), Anchor::Composer)
                })
            }
            _ => self.ready(seen.surface),
        };
        match ready {
            Ready::Refuse(_) if self.tidying() => Move::Done,
            // agy shows the page before the request on it, and that one's tool by another name first.
            Ready::Refuse(_)
                if matches!(self.intent, Intent::Deny { .. })
                    && self.step == 1
                    && seen.reads < DRAWN =>
            {
                Move::Wait
            }
            Ready::Refuse(stop) => self.withdraw(stop, seen),
            Ready::Go(key, anchor) => {
                if let (Intent::Trust { .. }, Surface::Dialog(dialog)) =
                    (&self.intent, seen.surface)
                {
                    self.aim = match key {
                        StepKey::Key(SendRegionKey::Up) => dialog.marked.checked_sub(1),
                        StepKey::Key(SendRegionKey::Down) => Some(dialog.marked + 1),
                        _ => None,
                    };
                }
                self.settles = match self.intent {
                    Intent::Deny { .. } => self.step == 1,
                    Intent::WriteIn { .. } => self.step == 2,
                    Intent::Approve { .. } => self.step == 0,
                    Intent::Trust { .. } => self.aim.is_none(),
                    Intent::ChooseModel { .. } => self.step + 1 == self.walk.keys(),
                    _ => true,
                };
                Move::Press {
                    key,
                    anchor,
                    settles: self.settles,
                }
            }
        }
    }

    /// Refuses for `reason`, first out of the sub-agent's page where the script opened it.
    fn withdraw(&mut self, reason: Stop, seen: &Seen) -> Move {
        if !(self.opened && matches!(seen.surface, Surface::Page(_))) {
            return Move::Refuse(reason);
        }
        self.back = Some((Leave::new(), reason));
        self.next(seen)
    }

    /// Whether `surface` is the sub-agent's page, with the options of its request below the screen's
    /// last row.
    fn cut(&self, surface: &Surface) -> bool {
        matches!(self.intent, Intent::Approve { .. } | Intent::Deny { .. })
            && !self.tidying()
            && matches!(surface, Surface::Page(page) if page.asks && page.request.is_none())
    }

    /// What stands in the way of the first step on `surface`, with the key that makes way of it; none
    /// where nothing does, or where the step cannot follow.
    fn way(&self, surface: &Surface) -> Option<(Way, Ready)> {
        match (&self.intent, surface) {
            (
                Intent::Answer { question, .. }
                | Intent::Skip { question }
                | Intent::WriteIn { question, .. },
                Surface::Question(asked),
            ) if self.step == 0 && asked.text == *question => {
                let freed = Question {
                    answer: None,
                    side: None,
                    ..asked.clone()
                };
                if matches!(self.ready(&Surface::Question(freed)), Ready::Refuse(_)) {
                    return None;
                }
                let own = matches!(self.intent, Intent::WriteIn { .. });
                if asked.answer.is_some() {
                    // It would take every key.
                    let close = hint(asked.skip_key.as_deref(), Anchor::Block);
                    Some((Way::Field, close))
                } else if let Some(number) = checked(asked).filter(|_| own) {
                    // agy would send it along with the person's own words.
                    Some((Way::Check(number), digit(number)))
                } else if asked.side.is_some() && !matches!(self.intent, Intent::Answer { .. }) {
                    // It would take the Esc, or the field's Enter.
                    Some((Way::Side, close_side(asked.side.as_ref(), false)))
                } else {
                    None
                }
            }
            (
                Intent::Approve { name, call } | Intent::Deny { name, call },
                Surface::Page(SubagentPage {
                    name: Some(shown),
                    request: Some(request),
                    ..
                }),
            ) if !self.tidying() && shown == name && asks(request, call) => match &request.offers {
                Offers::Key(key) => Some((Way::Options, hint(Some(key), Anchor::Hint))),
                Offers::Options { .. } => None,
            },
            _ => None,
        }
    }

    /// Makes way of `way` with the key `ready`, or waits for the one that did to show.
    fn make(&mut self, way: Way, ready: Ready, seen: &Seen) -> Move {
        if self.made.contains(&way) {
            return if seen.reads < LOST {
                Move::Wait
            } else {
                Move::Refuse(Stop::StateChanged)
            };
        }
        match ready {
            Ready::Go(key, anchor) => {
                self.making = Some(way);
                Move::Press {
                    key,
                    anchor,
                    settles: false,
                }
            }
            Ready::Refuse(stop) => Move::Refuse(stop),
        }
    }

    /// Whether nothing is left to type once the step before `self.step` had its effect on
    /// `surface`.
    fn finished(&self, surface: &Surface) -> bool {
        match self.intent {
            Intent::Deny { .. } | Intent::Approve { .. } => {
                let answered = |page: &SubagentPage| page.request.is_none() && !page.asks;
                self.tidying() && !matches!(surface, Surface::Page(page) if answered(page))
            }
            Intent::Trust { .. } => {
                !matches!(surface, Surface::Dialog(dialog) if dialog.kind == DialogKind::Trust)
            }
            Intent::WriteIn { .. } => self.step == 3,
            Intent::ChooseModel { .. } => self.step == self.walk.keys(),
            _ => true,
        }
    }

    fn ready(&self, surface: &Surface) -> Ready {
        use Ready::{Go, Refuse};
        match (&self.intent, self.step, surface) {
            // Esc closes the side question while the prompt box holds a draft or its menu too,
            // and leaves both.
            (Intent::CloseSideQuestion, 0, Surface::Main(main)) => close_main_side(main),
            // And above a question, which keeps its digits and arrow keys.
            (Intent::CloseSideQuestion, 0, Surface::Question(asked)) => {
                close_side(asked.side.as_ref(), false)
            }
            (Intent::Trust { subject, label }, step, Surface::Dialog(dialog))
                if dialog.kind == DialogKind::Trust && dialog.subject == *subject =>
            {
                match dialog
                    .options
                    .iter()
                    .position(|option| option.label == *label)
                {
                    None => Refuse(Stop::StateChanged),
                    // Never more arrow keys than there are options to pass.
                    Some(_) if step > dialog.options.len() => Refuse(Stop::Unsupported),
                    Some(target) if target == dialog.marked => {
                        Go(StepKey::Key(SendRegionKey::Enter), Anchor::Block)
                    }
                    Some(target) if target < dialog.marked => {
                        Go(StepKey::Key(SendRegionKey::Up), Anchor::Block)
                    }
                    Some(_) => Go(StepKey::Key(SendRegionKey::Down), Anchor::Block),
                }
            }
            (
                Intent::Answer {
                    question,
                    number,
                    label,
                },
                0,
                Surface::Question(asked),
            ) if stands(asked, question) && !asked.multiple => {
                // The digit chooses at once: it goes on to the form's next question, and submits
                // the form on its last one.
                if asked.options.iter().any(|option| {
                    option.number == Some(*number) && option.label == *label && *label != WRITE_IN
                }) {
                    digit(*number)
                } else {
                    Refuse(Stop::StateChanged)
                }
            }
            (Intent::WriteIn { question, text }, 0, Surface::Question(asked))
                if stands(asked, question) =>
            {
                if compact(text).is_empty() || !asked.roomy {
                    return Refuse(Stop::Unsupported);
                }
                match asked.options.last() {
                    Some(option) if option.label == WRITE_IN => {
                        option.number.map_or(Refuse(Stop::StateChanged), digit)
                    }
                    _ => Refuse(Stop::StateChanged),
                }
            }
            (Intent::WriteIn { question, text }, 1, Surface::Question(asked))
                if asked.text == *question
                    && (asked.answer.as_ref()).is_some_and(|answer| answer.text.is_empty()) =>
            {
                // The field shows a last line without text as a row of its own.
                Go(StepKey::Paste(text.trim_end().to_owned()), Anchor::Block)
            }
            (Intent::WriteIn { question, text }, 2, Surface::Question(asked))
                if asked.text == *question
                    && (asked.answer.as_ref())
                        .is_some_and(|answer| matches!(answered(answer, text), Held::Whole)) =>
            {
                Go(StepKey::Key(SendRegionKey::Enter), Anchor::Block)
            }
            (Intent::Skip { question }, 0, Surface::Question(asked)) if stands(asked, question) => {
                hint(asked.skip_key.as_deref(), Anchor::Block)
            }
            // The trust prompt changes agy's own settings and has no numbers to choose by.
            (Intent::Choose { kind, .. }, 0, _) if *kind == DialogKind::Trust => {
                Refuse(Stop::Unsupported)
            }
            (
                Intent::Choose {
                    kind,
                    title,
                    subject,
                    number,
                    label,
                },
                0,
                Surface::Dialog(dialog),
            ) if dialog.kind == *kind && dialog.title == *title && dialog.subject == *subject => {
                if dialog
                    .options
                    .iter()
                    .any(|option| option.number == Some(*number) && option.label == *label)
                {
                    digit(*number)
                } else {
                    Refuse(Stop::StateChanged)
                }
            }
            // No one approves what they were not shown.
            (Intent::Approve { call, .. }, 0, _) if bare(call) => Refuse(Stop::Unsupported),
            (Intent::Approve { name, call }, 0, Surface::Main(main)) => match &main.subagent {
                Some(request) if requests(request, name, call) => {
                    hint(Some(&request.approve_key), Anchor::Subagent)
                }
                _ => Refuse(Stop::StateChanged),
            },
            (Intent::Approve { name, call }, 0, Surface::Page(page)) => match &page.request {
                Some(request) if page.name.as_ref() == Some(name) && asks(request, call) => {
                    choose(APPROVE)
                }
                _ => Refuse(Stop::StateChanged),
            },
            (
                Intent::Deny { name, call } | Intent::OpenRequest { name, call },
                0,
                Surface::Main(main),
            ) => match &main.subagent {
                Some(request) if requests(request, name, call) => {
                    hint(request.manage_key.as_deref(), Anchor::Subagent)
                }
                _ => Refuse(Stop::StateChanged),
            },
            (Intent::Deny { name, call }, 1, Surface::Page(page))
                if page.name.as_ref() == Some(name) =>
            {
                match &page.request {
                    Some(request) if bare(call) || asks(request, call) => match request.offers {
                        Offers::Options { deny } => choose(deny),
                        Offers::Key(_) => Refuse(Stop::StateChanged),
                    },
                    _ => Refuse(Stop::StateChanged),
                }
            }
            (Intent::Deny { .. }, 2, Surface::Page(page))
            | (Intent::Approve { .. }, 1, Surface::Page(page)) => {
                hint(page.back_key.as_deref(), Anchor::Hint)
            }
            _ => Refuse(Stop::StateChanged),
        }
    }

    /// Whether the effect of the current step's key shows on `surface`.
    fn effect(&self, surface: &Surface) -> Effect {
        let asked =
            |question: &str| matches!(surface, Surface::Question(asked) if asked.text == question);
        match (&self.intent, self.step) {
            (Intent::Trust { subject, .. }, _) => match surface {
                Surface::Dialog(dialog)
                    if dialog.kind == DialogKind::Trust && dialog.subject == *subject =>
                {
                    match self.aim {
                        Some(aim) if dialog.marked == aim => Effect::Met,
                        _ => Effect::Pending,
                    }
                }
                // Enter answered it: the prompt is gone.
                _ if self.aim.is_none() => Effect::Met,
                _ => Effect::Broken,
            },
            (Intent::ChooseModel { label, effort }, step) => match surface {
                Surface::Models(list) => self.walk.effect(step, list),
                // The list closed on the key that chooses, and agy, where the screen names its
                // model at all, shows the new one a moment later.
                Surface::Main(main) if step + 1 == self.walk.keys() => match &main.model {
                    Some(shown) if !walk::names(shown, label, effort.as_deref()) => Effect::Pending,
                    _ => Effect::Met,
                },
                _ => Effect::Broken,
            },
            (Intent::CloseSideQuestion, _) => match surface {
                Surface::Main(main) if main.side.is_some() => Effect::Pending,
                Surface::Question(asked) if asked.side.is_some() => Effect::Pending,
                Surface::Main(_) | Surface::Question(_) => Effect::Met,
                _ => Effect::Broken,
            },
            (Intent::Answer { question, .. } | Intent::Skip { question }, _)
            | (Intent::WriteIn { question, .. }, 2) => {
                if asked(question) {
                    Effect::Pending
                } else {
                    Effect::Met
                }
            }
            (Intent::WriteIn { question, .. }, 0) => match surface {
                Surface::Question(shown) if shown.text == *question => match &shown.answer {
                    Some(answer) if answer.text.is_empty() => Effect::Met,
                    None => Effect::Pending,
                    Some(_) => Effect::Broken,
                },
                _ => Effect::Broken,
            },
            (Intent::WriteIn { question, text }, _) => match surface {
                Surface::Question(shown) if shown.text == *question => {
                    match shown.answer.as_ref().map(|answer| answered(answer, text)) {
                        Some(Held::Whole) => Effect::Met,
                        // agy may draw a long paste in more than one frame.
                        Some(Held::Part | Held::Nothing) => Effect::Pending,
                        Some(Held::Other) | None => Effect::Broken,
                    }
                }
                _ => Effect::Broken,
            },
            (
                Intent::Choose {
                    kind,
                    title,
                    subject,
                    ..
                },
                _,
            ) => match surface {
                Surface::Dialog(dialog)
                    if dialog.kind == *kind
                        && dialog.title == *title
                        && dialog.subject == *subject =>
                {
                    Effect::Pending
                }
                _ => Effect::Met,
            },
            (Intent::Approve { name, call }, 0) => match surface {
                Surface::Main(main) => match &main.subagent {
                    Some(request) if requests(request, name, call) => Effect::Pending,
                    _ => Effect::Met,
                },
                Surface::Page(page) => match &page.request {
                    Some(request) if asks(request, call) => Effect::Pending,
                    _ => Effect::Met,
                },
                _ => Effect::Broken,
            },
            (Intent::Deny { name, call } | Intent::OpenRequest { name, call }, 0) => {
                match surface {
                    Surface::Page(page) if page.name.as_ref() == Some(name) => Effect::Met,
                    Surface::Main(main)
                        if main
                            .subagent
                            .as_ref()
                            .is_some_and(|request| requests(request, name, call)) =>
                    {
                        Effect::Pending
                    }
                    _ => Effect::Broken,
                }
            }
            // The page lets the request go: the sub-agent goes on without the call, or ends.
            (Intent::Deny { call, .. }, 1) => match surface {
                Surface::Page(page) => match &page.request {
                    Some(request) if bare(call) || asks(request, call) => Effect::Pending,
                    _ => Effect::Met,
                },
                _ => Effect::Broken,
            },
            (Intent::Deny { .. } | Intent::Approve { .. }, _) => match surface {
                Surface::Page(_) => Effect::Pending,
                _ => Effect::Met,
            },
            // Every other intent has a flow of its own.
            _ => Effect::Broken,
        }
    }
}

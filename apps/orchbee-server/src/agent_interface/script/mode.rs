//! The way to one of agy's modes with the key that goes on to the next one, which works beside a
//! draft, its menu and a running turn. agy's footer names the mode. Where a person's own status line
//! has the footer's place, only the empty prompt box does, from a switch until something is typed,
//! and it never names the default one.
use orchbee_capability_node_protocol::SendRegionKey;

use super::super::{Anchor, Composer, Mode, Surface};
use super::way::{Way, Whose};
use super::{DRAWN, LOST, Move, STEADY, Seen, StepKey, Stop};

/// agy's modes in the order its mode key goes round them. agy leaves out `Auto` where it has no
/// sandbox, which no screen tells.
const MODES: [Mode; 4] = [Mode::Default, Mode::AcceptEdits, Mode::Auto, Mode::Plan];

/// How much agy does in `mode` without asking, from least to most.
const fn freedom(mode: Mode) -> u8 {
    match mode {
        Mode::Plan => 0,
        Mode::Default => 1,
        Mode::AcceptEdits => 2,
        Mode::Auto => 3,
    }
}

/// Whether the mode key, pressed in the mode `from` until `to` shows, passes a mode in which agy
/// does more without asking than in both of them; with `from` unknown, whether it may.
fn passes_a_freer(from: Option<Mode>, to: Mode) -> bool {
    MODES
        .into_iter()
        .enumerate()
        .filter(|(_, mode)| from.is_none_or(|from| from == *mode))
        .any(|(at, from)| {
            let allowed = freedom(from).max(freedom(to));
            MODES
                .into_iter()
                .cycle()
                .skip(at + 1)
                .take_while(|passed| *passed != to)
                .any(|passed| freedom(passed) > allowed)
        })
}

/// After how many keys in a row without an effect that shows the mode key does nothing: one of them
/// may lead to the default mode, which nothing may name, and Vim's Insert mode may swallow two.
const VAIN: usize = 3;

/// One switch to the mode `to`.
pub(super) struct Switch {
    to: Mode,
    way: Way,
    /// The mode agy was in as each key went in, none where nothing told it, and as the key named
    /// last was decided.
    been: Vec<Option<Mode>>,
    from: Option<Option<Mode>>,
    /// The mode agy was in before the first key, as far as its screen told it last.
    known: Option<Mode>,
}

impl Switch {
    pub(super) const fn new(to: Mode, known: Vec<String>) -> Self {
        Self {
            to,
            way: Way::new(known),
            been: Vec::new(),
            from: None,
            known: None,
        }
    }

    /// agy was in `mode` when its screen told it last.
    pub(super) const fn expect(&mut self, mode: Option<Mode>) {
        self.known = mode;
    }

    /// The texts taken out of the prompt box, which are the person's to have back.
    pub(super) fn displaced(&self) -> &[String] {
        self.way.displaced()
    }

    /// The key named last may have gone in.
    pub(super) fn typed(&mut self) {
        match self.from.take() {
            Some(from) => self.been.push(from),
            None => self.way.typed(),
        }
    }

    pub(super) fn next(&mut self, seen: &Seen) -> Move {
        self.from = None;
        self.way.afresh();
        let main = match seen.surface {
            Surface::Main(main) => main,
            Surface::Dialog(_) | Surface::Question(_) => return Move::Refuse(Stop::StateChanged),
            surface => return self.way.leave(surface, seen),
        };
        let last = self.been.last().copied();
        let mode = main.mode.or_else(|| {
            // The default mode follows this one.
            let plan = last == Some(Some(Mode::Plan));
            let empty = matches!(main.composer, Composer::Empty);
            (plan && empty && seen.still >= STEADY).then_some(Mode::Default)
        });
        if mode == Some(self.to) {
            return Move::Done;
        }
        // The mode after the plan mode shows only where the plan mode did.
        let unseen = self.known == Some(Mode::Plan) && self.been == [None];
        let known = self.known.filter(|_| self.to != Mode::Default);
        match last {
            // The next mode does not show yet.
            Some(last)
                if (mode.is_none() || mode == last)
                    && seen.reads < if unseen { DRAWN } else { LOST } =>
            {
                return Move::Wait;
            }
            // agy may apply each mode it passes to the work under way, so no switch begins there
            // whose way leads through a freer mode. One that has begun goes on, which is the
            // shortest way out of such a mode.
            None if main.working() && passes_a_freer(mode.or(known), self.to) => {
                return Move::Refuse(Stop::TurnRunning);
            }
            _ => {}
        }
        // A sub-agent's request could take the key.
        if main.subagent.is_some() {
            return Move::Refuse(Stop::TurnRunning);
        }
        let vain = self.been.iter().rev().take_while(|been| **been == mode);
        if vain.count() >= VAIN {
            return Move::Refuse(Stop::NoEffect);
        }
        // Every mode agy offers has shown, and the wanted one was not among them.
        let been = self.been.iter().rev().skip(1);
        if mode.is_some() && been.clone().any(|been| *been == mode) {
            return Move::Refuse(Stop::Unsupported);
        }
        if let (None, Composer::Draft(draft)) = (mode, &main.composer) {
            // What the box holds is in the way of the mode's name.
            return self.way.clear(main, draft, Whose::Person, seen);
        }
        self.from = Some(mode);
        Move::Press {
            key: StepKey::Key(SendRegionKey::ShiftTab),
            anchor: Anchor::ComposerFooter,
            settles: true,
        }
    }
}

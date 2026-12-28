//! The person's Ctrl+C on its way into agy, which does with it what it always does, and the key that
//! takes back that their next one ends agy. Which of the two goes in rests on what the person did and
//! on the keys that went in before, never on how long ago that was, so that only their second Ctrl+C
//! in a row ends agy.
use std::ops::Range;

use orchbee_capability_node_protocol::SendRegionKey;

use super::exit::{Foot, Meets};
use super::{Exit, Reading, Typed};

/// What the person did in the conversation.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Pressed {
    /// They pressed Ctrl+C, the first one since they did anything else there.
    First,
    /// They pressed it again, right after the last one.
    Again,
    /// They went on with something else after it.
    Other,
}

/// What to do next.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum Step {
    /// Type the key, gated on these rows of the screen.
    Press(SendRegionKey, Range<usize>),
    /// agy has yet to draw that nothing stands any more.
    Wait,
    Done,
}

/// What a screen shows of what a key does there.
#[derive(Clone, Copy)]
struct Seen {
    meets: Meets,
    /// agy's footer tells whether the next Ctrl+C ends it.
    tells: bool,
}

pub(crate) struct ControlC {
    pressed: Pressed,
    exit: Exit,
    /// The key that takes back went in.
    back: bool,
    /// The key the last step named, and where it leaves agy.
    going: Option<(SendRegionKey, Exit)>,
    /// The last screen; none before the first one.
    seen: Option<Seen>,
}

impl ControlC {
    /// For an agy that the keys before have left at `exit`.
    pub(crate) const fn new(pressed: Pressed, exit: Exit) -> Self {
        Self {
            pressed,
            exit,
            back: false,
            going: None,
            seen: None,
        }
    }

    /// Decides on a screen of `rows` that reads as `reading`, none where no recognizer reads it.
    pub(crate) fn next(&mut self, reading: Option<&Reading>, rows: &[String]) -> Step {
        let foot = reading.map_or_else(|| Foot::unread(rows), |reading| reading.foot.clone());
        if let Some(reading) = reading {
            self.exit.follow(reading);
        }
        let meets = Meets::on(reading);
        self.seen = Some(Seen {
            meets,
            tells: foot.tells,
        });
        self.going = None;
        let stands = match self.pressed {
            Pressed::First => foot.armed || self.exit != Exit::Far,
            Pressed::Again => false,
            // While agy works, the next one ends it only once the work has ended by itself.
            Pressed::Other => foot.armed || (self.exit != Exit::Far && meets != Meets::Work),
        };
        let going = if !stands {
            if self.pressed == Pressed::Other {
                return Step::Done;
            }
            (SendRegionKey::ControlC, self.exit.after(meets))
        } else if self.back {
            return Step::Wait;
        } else if foot.arrows {
            (SendRegionKey::ControlEnd, Exit::Far)
        } else {
            (SendRegionKey::Right, Exit::Far)
        };
        self.going = Some(going);
        Step::Press(going.0, foot.rows)
    }

    /// The key to type past the gate now, as the person would in the terminal: none, or the one the
    /// last step named, which the gate refused for `refused`. The Host then takes them to type there,
    /// and holds back for a while what they do next in the conversation, so this is the way out where
    /// the gate cannot let their Ctrl+C in, or has held it up, as `late` says. The key that takes back
    /// goes that way only where nothing agy draws would tell that it went in.
    pub(crate) fn plain(&mut self, refused: Option<Typed>, late: bool) -> Option<SendRegionKey> {
        let Some(seen) = self.seen else {
            // With no screen to read, the keys before are all there is to go by.
            let goes = match self.pressed {
                Pressed::First => self.exit == Exit::Far,
                Pressed::Again => true,
                Pressed::Other => false,
            };
            self.going = (goes && late).then_some((SendRegionKey::ControlC, Exit::Unsure));
            return self.going.map(|(key, _)| key);
        };
        let (key, _) = self.going?;
        let goes = match refused {
            Some(Typed::Person) if !seen.tells => true,
            // agy draws nothing for either key at rest then, though the gate waits for it.
            Some(Typed::Early) if !seen.tells && seen.meets != Meets::Work => true,
            _ if key != SendRegionKey::ControlC => false,
            Some(Typed::TooOld | Typed::Person) => true,
            Some(Typed::Gone) => false,
            _ => late,
        };
        goes.then_some(key)
    }

    /// The key named last went in, or, without `surely`, may have. Tells whether it is the person's
    /// own, with which all is done.
    pub(crate) fn typed(&mut self, surely: bool) -> bool {
        let Some((key, exit)) = self.going else {
            return false;
        };
        let own = key == SendRegionKey::ControlC;
        if surely {
            self.exit = exit;
            self.back = !own;
        } else if own {
            self.exit = Exit::Unsure;
        }
        own
    }

    /// Where the keys have left agy by now.
    pub(crate) const fn exit(&self) -> Exit {
        self.exit
    }
}

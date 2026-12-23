//! The way out of agy's Agent View, which comes before anything else a script does: there, a key may
//! go to the list of the person's conversations instead of the open one. One key goes on from the
//! list to the open conversation, and from there to that one alone, where it does nothing: unlike
//! Esc, it never cancels a turn, however late agy takes it.
use orchbee_capability_node_protocol::SendRegionKey;

use super::super::{AgentView, Anchor};
use super::{LOST, Next, StepKey, Stop, hinted};

/// The key that goes on from the list, as agy sets it.
pub(super) const ON: SendRegionKey = SendRegionKey::AltRightBracket;
/// How often the key goes in at most; from a question about one of the list alone, it takes three.
const STEPS: usize = 6;

/// What the list says of its keys, and whether it stands alone.
type Stand = (String, bool);

#[derive(Default)]
pub(super) struct Alone {
    /// The key as the list named it last.
    named: Option<SendRegionKey>,
    /// The person has given agy's own key for it something else to do.
    rebound: bool,
    /// How the view stood as the key went in last, and as it is named on now.
    last: Option<Stand>,
    going: Option<Stand>,
    /// The reads since then.
    reads: usize,
    steps: usize,
}

impl Alone {
    pub(super) const fn rebinds(&mut self) {
        self.rebound = true;
    }

    /// The next step out of `view`.
    pub(super) fn next(&mut self, view: &AgentView) -> Result<Next, Stop> {
        let stand = (view.keys.clone(), view.alone);
        self.reads += 1;
        if self.last.as_ref() == Some(&stand) && self.reads <= LOST {
            return Ok(Next::Wait);
        }
        // The list names the key only while the others go to it.
        let named = (view.keys.split(" · "))
            .find_map(|hint| hint.strip_suffix(" chat").or(hint.strip_suffix(" split")));
        if let Some(name) = named {
            self.named = Some(hinted(name).ok_or(Stop::Unsupported)?);
        }
        let own = (!self.rebound).then_some(ON);
        let key = self.named.or(own).ok_or(Stop::Unsupported)?;
        if self.steps == STEPS {
            return Err(Stop::NoEffect);
        }
        self.going = Some(stand);
        Ok(Next::Press {
            key: StepKey::Key(key),
            anchor: Anchor::Hint,
        })
    }

    /// The open conversation stands alone.
    pub(super) fn reached(&mut self) {
        (self.last, self.going) = (None, None);
        (self.reads, self.steps) = (0, 0);
    }

    /// Whether the key named last, which may have gone in, was one of these.
    pub(super) fn typed(&mut self) -> bool {
        let own = self.going.is_some();
        if own {
            self.last = self.going.take();
            self.reads = 0;
            self.steps += 1;
        }
        own
    }
}

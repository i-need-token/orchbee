//! The way through agy's open list of models to the one a person chose: arrow keys, each seen to
//! do what it should before the next, then Enter. The list as it stands before the first key names
//! every model on the way, because agy may show fewer of them while the mark moves.
use orchbee_capability_node_protocol::SendRegionKey;

use super::super::{Efforts, ModelList};
use super::{Effect, Stop};

/// Where the list stands between two keys.
struct Stand {
    /// The key that leads here from the stand before.
    key: SendRegionKey,
    /// The model marked.
    label: String,
    /// Its effort, once the way goes along the efforts of the wanted model.
    effort: Option<String>,
}

impl Stand {
    fn shows(&self, list: &ModelList) -> bool {
        let effort = match &list.efforts {
            Efforts::Levels { names, chosen } => names.get(*chosen),
            Efforts::Fixed | Efforts::Unread => None,
        };
        (list.models.get(list.marked)).is_some_and(|model| model.label == self.label)
            && (self.effort.is_none() || self.effort.as_ref() == effort)
    }
}

/// Every stand from the one the list began at to the one Enter accepts.
#[derive(Default)]
pub(super) struct Walk(Vec<Stand>);

/// `names` from the one at `from` to the one at `to`, each with the key that leads to it: `back`
/// toward the first, `on` toward the last. The one at `from` comes first.
fn way<'a>(
    names: &'a [&'a str],
    from: usize,
    to: usize,
    [back, on]: [SendRegionKey; 2],
) -> Vec<(SendRegionKey, &'a str)> {
    let (key, places): (_, Vec<usize>) = if to < from {
        (back, (to..=from).rev().collect())
    } else {
        (on, (from..=to).collect())
    };
    places
        .into_iter()
        .filter_map(|place| Some((key, *names.get(place)?)))
        .collect()
}

impl Walk {
    /// The keys the whole way takes as far as it is known, Enter included.
    pub(super) fn keys(&self) -> usize {
        self.0.len().max(1)
    }

    /// The key of step `step` on the way to the model `label`, at `effort` where one is asked for,
    /// with the list standing as `list`.
    pub(super) fn key(
        &mut self,
        step: usize,
        label: &str,
        effort: Option<&str>,
        list: &ModelList,
    ) -> Result<SendRegionKey, Stop> {
        if step == 0 {
            let labels: Vec<&str> = list.models.iter().map(|m| m.label.as_str()).collect();
            let wanted = labels.iter().position(|shown| *shown == label);
            let keys = [SendRegionKey::Up, SendRegionKey::Down];
            self.0 = way(
                &labels,
                list.marked,
                wanted.ok_or(Stop::StateChanged)?,
                keys,
            )
            .into_iter()
            .map(|(key, label)| Stand {
                key,
                label: label.to_owned(),
                effort: None,
            })
            .collect();
            if self.0.len() > 1 && !list.roomy {
                return Err(Stop::Unsupported);
            }
        }
        let last = step + 1 == self.0.len();
        let here = (self.0.get_mut(step))
            .filter(|here| here.shows(list))
            .ok_or(Stop::StateChanged)?;
        if last && here.effort.is_none() {
            match (&list.efforts, effort) {
                // Enter would choose what no one has read.
                (Efforts::Unread, _) => return Err(Stop::Unsupported),
                (Efforts::Fixed, Some(_)) => return Err(Stop::StateChanged),
                (Efforts::Levels { names, chosen }, Some(effort)) => {
                    let names: Vec<&str> = names.iter().map(String::as_str).collect();
                    let wanted = names.iter().position(|name| *name == effort);
                    let keys = [SendRegionKey::Left, SendRegionKey::Right];
                    let mut levels =
                        way(&names, *chosen, wanted.ok_or(Stop::StateChanged)?, keys).into_iter();
                    here.effort = levels.next().map(|(_, level)| level.to_owned());
                    self.0.extend(levels.map(|(key, level)| Stand {
                        key,
                        label: label.to_owned(),
                        effort: Some(level.to_owned()),
                    }));
                }
                (Efforts::Fixed | Efforts::Levels { .. }, None) => {}
            }
        }
        Ok(self
            .0
            .get(step + 1)
            .map_or(SendRegionKey::Enter, |next| next.key))
    }

    /// What became of the key of step `step` while the list is still open, standing as `list`.
    pub(super) fn effect(&self, step: usize, list: &ModelList) -> Effect {
        let stands = |step: usize| self.0.get(step).is_some_and(|stand| stand.shows(list));
        if stands(step + 1) {
            Effect::Met
        } else if stands(step) {
            Effect::Pending
        } else {
            Effect::Broken
        }
    }
}

/// Whether `shown`, the model agy names on its screen, is `label`, at `effort` where one was asked for.
pub(in crate::agent_interface) fn names(shown: &str, label: &str, effort: Option<&str>) -> bool {
    match shown.strip_prefix(label) {
        Some("") => effort.is_none(),
        Some(rest) => (rest.strip_prefix(" · "))
            .is_some_and(|level| effort.is_none_or(|effort| effort == level)),
        None => false,
    }
}

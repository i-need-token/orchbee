//! Tells the runs of one Agent apart by what each was sent. The Agent's store dates every message of
//! the person, and the Host of a terminal notes when Enter was pressed there: a message dated just
//! after a press in one terminal alone was sent to the run there, so that run is in the session that
//! holds it. This also tells a session begun or opened again inside the Agent, and one of another
//! directory. A message that nothing tells apart leaves every run where it was.

use crate::files::same_directory;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[cfg(test)]
mod tests;

/// How long an Agent usually takes at most to date a message after Enter.
const USUAL_MILLISECONDS: u64 = 250;
/// The same for one that has only just started, or on a busy computer.
const LONGEST_MILLISECONDS: u64 = 2_500;
/// The longest an Agent takes to date the message its own command line gave it.
const STARTING_MILLISECONDS: u64 = 15_000;
/// How long after its start that message is looked for; by then the run is known in its session.
const YOUNG_MILLISECONDS: u64 = 600_000;

/// When Enter was pressed in the terminal of a run, by the clock of its machine.
#[derive(Clone, Debug, Default, Eq, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Entered {
    /// The last presses, in Unix milliseconds and in their order.
    pub times: Vec<u64>,
    /// The time before which some may be missing.
    pub since: u64,
}

/// A message of the person in a session, dated in Unix milliseconds.
#[derive(Clone, Debug, Eq, Ord, PartialEq, PartialOrd)]
pub(super) struct Message {
    pub(super) at: u64,
    pub(super) session: String,
    /// The directory of the session, where its store names it.
    pub(super) directory: Option<String>,
}

/// A run among those of its Agent.
pub(super) struct Runner<'a> {
    /// When it started, in Unix milliseconds.
    pub(super) started: u64,
    pub(super) directory: Option<&'a str>,
    /// The session it was known in.
    pub(super) known: Option<&'a str>,
    /// When it showed an answer of that session, which tells more than any message before.
    pub(super) answered: Option<u64>,
    /// Whether its command line may have given it a message.
    pub(super) prompted: bool,
    pub(super) entered: &'a Entered,
}

impl Runner<'_> {
    /// The earliest time of a message that can tell its session as of `now`, if any can.
    pub(super) fn since(&self, now: u64) -> Option<u64> {
        let young = self.prompted && now.saturating_sub(self.started) < YOUNG_MILLISECONDS;
        let begun = (self.known.is_none() && young).then_some(self.started);
        let pressed = self.entered.times.iter();
        begun.or(pressed.copied().find(|time| *time >= self.started))
    }

    /// Whether `message` stands in a session of its directory, or of one that is not told.
    fn beside(&self, message: &Message) -> bool {
        let pair = self.directory.zip(message.directory.as_deref());
        pair.is_none_or(|(own, its)| same_directory(own, its))
    }
}

/// The session the `messages` tell each of `runs` is in, if they tell one. `runs` are all there are of
/// the Agent on this computer.
pub(super) fn told(runs: &[Runner<'_>], mut messages: Vec<Message>) -> Vec<Option<String>> {
    messages.sort_unstable();
    messages.dedup();
    let sent: Vec<&[Message]> = (messages.chunk_by(|left, right| left.at == right.at)).collect();
    let mut held: Vec<Option<&str>> = runs.iter().map(|run| run.known).collect();
    let mut told: Vec<bool> = runs.iter().map(|run| run.answered.is_some()).collect();
    let mut claimed = BTreeMap::new();
    for (copies, sender) in sent.iter().zip(senders(runs, &sent)) {
        if sender.is_some_and(|run| runs[run].answered >= Some(copies[0].at)) {
            continue;
        }
        let [message] = copies else {
            // A session made from another one holds its messages too, which tell nothing of who is
            // in it.
            if let Some(run) = sender {
                told[run] |= copies.iter().any(|copy| held[run] == Some(&copy.session));
            }
            continue;
        };
        let session = message.session.as_str();
        let taken = held.contains(&Some(session));
        let begun = || begun(runs, message).filter(|run| !taken && held[*run].is_none());
        let Some(run) = sender.or_else(begun) else {
            continue;
        };
        // Some Agents date what was typed while they worked only when that is done, maybe just after
        // a press in another terminal. Two in a row are no such chance.
        if taken && held[run] != Some(session) && claimed.insert(session, run) != Some(run) {
            continue;
        }
        claimed.remove(session);
        held[run] = Some(session);
        told[run] = true;
    }
    (held.iter().zip(told))
        .map(|(session, told)| session.filter(|_| told).map(str::to_owned))
        .collect()
}

/// Which of `runs` each message of `sent` was sent to, where Enter tells it: one press sends one
/// message, which is dated later, and before any other one that stands in a session of the run's own
/// directory.
fn senders(runs: &[Runner<'_>], sent: &[&[Message]]) -> Vec<Option<usize>> {
    let complete = (runs.iter().map(|run| run.entered.since))
        .max()
        .unwrap_or(0);
    let mut presses: Vec<Vec<u64>> = (runs.iter())
        .map(|run| {
            let own = run
                .entered
                .times
                .iter()
                .filter(|time| **time >= run.started);
            own.copied().collect()
        })
        .collect();
    let mut senders = vec![None; sent.len()];
    let passes = [USUAL_MILLISECONDS, LONGEST_MILLISECONDS]
        .into_iter()
        .flat_map(|within| [(within, true), (within, false)]);
    for (within, beside) in passes {
        let mut settled = false;
        while !settled {
            settled = true;
            for (copies, sender) in sent.iter().zip(&mut senders) {
                let message = &copies[0];
                if sender.is_some() || message.at < complete {
                    continue;
                }
                let mut pressed = (runs.iter().zip(&presses).enumerate())
                    .filter(|(_, (run, _))| !beside || run.beside(message))
                    .filter_map(|(run, (_, times))| {
                        let press = times.iter().rposition(|time| *time <= message.at)?;
                        (message.at - times[press] <= within).then_some((run, press))
                    });
                if let (Some((run, press)), None) = (pressed.next(), pressed.next()) {
                    presses[run].remove(press);
                    *sender = Some(run);
                    settled = false;
                }
            }
        }
    }
    senders
}

/// The one of `runs` that started so shortly before `message` that its own command line may have given
/// it that.
fn begun(runs: &[Runner<'_>], message: &Message) -> Option<usize> {
    let mut started = runs.iter().enumerate().filter(|(_, run)| {
        let latest = run.started.saturating_add(STARTING_MILLISECONDS);
        run.prompted && run.beside(message) && (run.started..=latest).contains(&message.at)
    });
    let (run, _) = started.next()?;
    started.next().is_none().then_some(run)
}

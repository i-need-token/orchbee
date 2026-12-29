//! What several machines hold of the same conversations. People take the records of their Agents
//! along to another computer, and two systems can use one home folder, so all of them have the same
//! answers. The machine with the most of a day has them all, and it alone counts for that day.

use std::collections::{HashMap, HashSet};

use orchbee_files_protocol::{UsageConversation, UsageReport};

use super::periods::MINUTES_A_DAY;

/// Names a conversation on every machine that holds it: its Agent, and the id this gave it.
type Name<'a> = (&'a str, &'a str);

/// The report that holds the most answers of a day, by its place, and how many these are.
struct Most {
    report: usize,
    answers: u64,
}

/// The days of the conversations that several reports hold. Of long ago a report may say no more than
/// the day, so they are not told apart by hours.
pub(super) struct Copies<'a>(HashMap<(Name<'a>, i64), Most>);

impl<'a> Copies<'a> {
    pub(super) fn among(reports: &[&'a UsageReport]) -> Self {
        let mut holders = HashMap::new();
        let mut copied = HashSet::new();
        for (at, report) in reports.iter().enumerate() {
            for name in report.conversations.iter().filter_map(name) {
                if *holders.entry(name).or_insert(at) != at {
                    copied.insert(name);
                }
            }
        }
        let mut days = HashMap::new();
        if copied.is_empty() {
            return Self(days);
        }
        for (at, report) in reports.iter().enumerate() {
            let rows = &report.rows;
            let mut held: HashMap<_, u64> = HashMap::new();
            for (index, minute) in rows.minute.iter().enumerate() {
                let name = name(&report.conversations[rows.conversation[index]]);
                if let Some(name) = name.filter(|name| copied.contains(name)) {
                    *held.entry((name, day(i64::from(*minute)))).or_default() +=
                        rows.answers[index];
                }
            }
            for (day, answers) in held {
                let own = Most {
                    report: at,
                    answers,
                };
                match days.get_mut(&day) {
                    // Of two that hold as many, the first.
                    Some(Most { answers: most, .. }) if *most >= answers => {}
                    _ => {
                        days.insert(day, own);
                    }
                }
            }
        }
        Self(days)
    }

    /// Whether another report than the one at `at` counts for `conversation` in the minute `minute`.
    pub(super) fn count_elsewhere(
        &self,
        at: usize,
        conversation: &UsageConversation,
        minute: i64,
    ) -> bool {
        name(conversation)
            .and_then(|name| self.0.get(&(name, day(minute))))
            .is_some_and(|most| most.report != at)
    }
}

/// Several conversations that a report added up have no name.
fn name(conversation: &UsageConversation) -> Option<Name<'_>> {
    Some((&conversation.agent, conversation.id.as_deref()?))
}

const fn day(minute: i64) -> i64 {
    minute.div_euclid(MINUTES_A_DAY)
}

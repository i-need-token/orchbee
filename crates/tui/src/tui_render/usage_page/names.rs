//! What a person calls the members that a page counts by. Names the machines sent are cleaned here,
//! before any cell shows them.

use super::Shows;
use crate::agent_provider::product_name;
use crate::terminal_text::sanitize_terminal_text;
use crate::tui_render::machine_marks::Mark;
use crate::usage_page::count::{Account, Counted, Dimension, Member, Part, Split};
use orchbee_workbench_protocol::WorkbenchPlacement;

/// The model of an answer whose Agent did not write down which it was.
const NO_MODEL: &str = "unknown";

pub(super) fn clean(name: &str) -> String {
    sanitize_terminal_text(name).into_owned()
}

impl Shows<'_> {
    /// The name of the member `member` of `dimension`.
    pub(super) fn member(&self, dimension: Dimension, member: &Member) -> String {
        let recorded = match dimension {
            Dimension::Agent => product_name(&member.key),
            Dimension::Conversation => self.view.titles.of(&member.key).unwrap_or_default(),
            Dimension::Machine => match &member.machine {
                Some(machine) => return self.machine(machine),
                None => member.key.as_str(),
            },
            Dimension::Model if member.name == NO_MODEL => "",
            Dimension::Model | Dimension::Project | Dimension::Worktree | Dimension::Account => {
                member.name.as_str()
            }
            Dimension::Writer | Dimension::Speed => "",
        };
        let name = clean(recorded);
        if !name.trim().is_empty() {
            return name;
        }
        if dimension == Dimension::Conversation {
            return self
                .locale
                .usage_untitled(!member.name.is_empty())
                .to_owned();
        }
        self.locale
            .usage_unnamed(dimension, &member.key)
            .map_or_else(|| clean(&member.key), str::to_owned)
    }

    pub(super) fn machine(&self, machine: &WorkbenchPlacement) -> String {
        match machine.machine() {
            Some(_) => clean(Mark::of(self.client, machine).name()),
            None => self.locale.machine_change_here().to_owned(),
        }
    }

    /// What `account` is called: its Agent, or its folder where that has several.
    pub(super) fn account(&self, counted: &Counted, account: &Account) -> String {
        let of_agent = counted
            .accounts
            .iter()
            .filter(|other| other.agent == account.agent);
        clean(if of_agent.count() > 1 {
            &account.name
        } else {
            product_name(&account.agent)
        })
    }

    /// The name of the part `part` of the curve.
    pub(super) fn part(&self, counted: &Counted, part: Part) -> String {
        match (part, counted.series.split) {
            (Part::Member(place), Split::Members(dimension)) => {
                self.member(dimension, &counted.table.members[dimension][place])
            }
            (Part::Kind(kind), _) => self.locale.usage_kind(kind).to_owned(),
            (Part::Rest | Part::Member(_), _) => self.locale.usage_rest().to_owned(),
        }
    }
}

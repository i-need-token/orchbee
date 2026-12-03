//! The words of Settings › Machines' Lent group: who runs terminals here, how many and what they
//! use, and what reclaiming them does. The names come from the other computer, so they are shown
//! as plain text.

use super::Locale;
use super::machine_settings::plural;
use crate::machine_capacity::{UNKNOWN, held};
use crate::machine_settings::Lent;
use crate::terminal_text::sanitize_terminal_text;

impl Locale {
    /// A Lent row's name: the other computer's and its Session's, as `Luna-PC · Default`.
    pub(crate) fn lent_name(self, lent: &Lent) -> String {
        let computer = self.lent_computer(lent, true);
        format!("{computer} · {}", self.lent_session(lent))
    }

    /// The other computer's name, or its words for one that gave none, capitalized to start a
    /// line when `leading`.
    fn lent_computer(self, lent: &Lent, leading: bool) -> String {
        lent.computer.as_deref().map_or_else(
            || {
                match (self, leading) {
                    (Self::EnUs, true) => "Another computer",
                    (Self::EnUs, false) => "another computer",
                    (Self::ZhCn, _) => "另一台电脑",
                }
                .to_owned()
            },
            |computer| sanitize_terminal_text(computer).into_owned(),
        )
    }

    fn lent_session(self, lent: &Lent) -> String {
        lent.label.as_deref().map_or_else(
            || self.sessions_default_label().to_owned(),
            |label| sanitize_terminal_text(label).into_owned(),
        )
    }

    /// What the second Enter or press on a Lent row stops, in place of its numbers.
    pub(crate) fn lent_reclaim_confirmation(self, lent: &Lent) -> String {
        let computer = self.lent_computer(lent, false);
        let session = self.lent_session(lent);
        let terminals = lent.terminals;
        match (self, terminals) {
            (Self::EnUs, 1) => format!(
                "The terminal {computer}'s {session} Session runs here will stop, and the program in it will end."
            ),
            (Self::EnUs, _) => format!(
                "The {terminals} terminals {computer}'s {session} Session runs here will stop, and the programs in them will end."
            ),
            (Self::ZhCn, _) => format!(
                "{computer} 的 {session} 会话在这里的 {terminals} 个终端会停止，里面的程序会结束。"
            ),
        }
    }

    /// The page's line once a reclaim could not prove every terminal stopped.
    pub(crate) fn lent_reclaim_failed(self, lent: &Lent) -> String {
        let name = self.lent_name(lent);
        match self {
            Self::EnUs => format!("Not every terminal of {name} here could be stopped. Try again."),
            Self::ZhCn => format!("没能停止 {name} 在这里的全部终端，请再试一次。"),
        }
    }

    /// A Lent row's numbers, as `3 terminals · CPU 2% · memory 180 MB`; [`UNKNOWN`] stands for
    /// one not read yet. The processor share is of this whole computer.
    pub(crate) fn lent_summary(self, lent: &Lent) -> String {
        let processor = lent
            .processor
            .map_or_else(|| UNKNOWN.to_owned(), |percent| format!("{percent}%"));
        let memory = lent.memory.map_or_else(|| UNKNOWN.to_owned(), held);
        let terminals = usize::try_from(lent.terminals).unwrap_or(usize::MAX);
        match self {
            Self::EnUs => format!(
                "{} · CPU {processor} · memory {memory}",
                plural(terminals, "terminal")
            ),
            Self::ZhCn => format!("{terminals} 个终端 · CPU {processor} · 内存 {memory}"),
        }
    }
}

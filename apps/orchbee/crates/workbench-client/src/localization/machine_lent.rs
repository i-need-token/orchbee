//! The words of Settings › Machines' Lent group: who runs terminals here, and how many and what
//! they use. The names come from the other computer, so they are shown as plain text.

use super::Locale;
use super::machine_settings::plural;
use crate::machine_capacity::{UNKNOWN, held};
use crate::machine_settings::Lent;
use crate::terminal_text::sanitize_terminal_text;

impl Locale {
    /// A Lent row's name: the other computer's and its Session's, as `Luna-PC · Default`.
    pub(crate) fn lent_name(self, lent: &Lent) -> String {
        let computer = lent.computer.as_deref().map_or_else(
            || {
                match self {
                    Self::EnUs => "Another computer",
                    Self::ZhCn => "另一台电脑",
                }
                .to_owned()
            },
            |computer| sanitize_terminal_text(computer).into_owned(),
        );
        let session = lent.label.as_deref().map_or_else(
            || self.sessions_default_label().to_owned(),
            |label| sanitize_terminal_text(label).into_owned(),
        );
        format!("{computer} · {session}")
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

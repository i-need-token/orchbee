//! A Workspace's change of machine: the question whether what is open in it goes along, and the
//! notice of what stayed on its machine although the person was told that it goes. The desktop
//! window asks in the same words. An empty machine name stands for this computer.

use super::Locale;
use crate::terminal_text::{sanitize_terminal_text, truncate_display};
use std::collections::HashMap;

/// How many names a sentence says at most; where the room is short it says the first alone.
pub(crate) const MOVED_NAMES: usize = 3;
/// The cells one name takes at most.
const NAME: usize = 24;

/// What stayed on its machine although the person was told that it goes along, by name.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub(crate) struct StayedBehind {
    /// The terminals and web pages that could not be moved, for `reason`.
    pub(crate) failed: Vec<String>,
    pub(crate) reason: Option<StayedReason>,
    /// The terminals that started a program after the person was asked.
    pub(crate) running: Vec<String>,
    /// The web pages that ask before they are left, which only Desktop can ask.
    pub(crate) asking: Vec<String>,
}

/// Why nothing more could move to the new machine.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum StayedReason {
    /// That machine, by its name, is not connected.
    Disconnected(String),
    /// The Session holds as many terminals as it can.
    TerminalLimit,
}

impl Locale {
    pub(crate) fn workspace_move_title(self, to: &str) -> String {
        match (self, to.is_empty()) {
            (Self::EnUs, true) => "Move Workspace to This Computer?".to_owned(),
            (Self::EnUs, false) => format!("Move Workspace to {to}?"),
            (Self::ZhCn, true) => "把工作区移到这台电脑？".to_owned(),
            (Self::ZhCn, false) => format!("把工作区移到 {to}？"),
        }
    }

    /// What the change always does.
    pub(crate) const fn workspace_move_new_terminals(self) -> &'static str {
        match self {
            Self::EnUs => "New terminals will open there.",
            Self::ZhCn => "新终端会在那里打开。",
        }
    }

    /// The box: whether the `idle` terminals, `None` while nobody told which are, and the `pages`
    /// go along.
    pub(crate) fn workspace_move_along(self, idle: Option<usize>, pages: usize) -> String {
        let mut going = Vec::new();
        match (self, idle) {
            (Self::EnUs, None) => going.push("its idle terminals".to_owned()),
            (Self::ZhCn, None) => going.push("其中空闲的终端".to_owned()),
            (_, Some(0)) => {}
            (Self::EnUs, Some(1)) => going.push("1 idle terminal".to_owned()),
            (Self::EnUs, Some(count)) => going.push(format!("{count} idle terminals")),
            (Self::ZhCn, Some(count)) => going.push(format!(" {count} 个空闲终端")),
        }
        going.extend(self.moved_pages(pages));
        match self {
            Self::EnUs => format!("Also move {}", going.join(" and ")),
            Self::ZhCn => format!("同时移动{}", going.join("和")),
        }
    }

    fn moved_pages(self, count: usize) -> Option<String> {
        match (self, count) {
            (_, 0) => None,
            (Self::EnUs, 1) => Some("1 web page".to_owned()),
            (Self::EnUs, _) => Some(format!("{count} web pages")),
            (Self::ZhCn, _) => Some(format!(" {count} 个网页")),
        }
    }

    /// What going along means for the idle terminals `names`, of which it says at most `shown`, as
    /// the sentences after it do.
    pub(crate) fn workspace_move_terminals(self, names: &[String], shown: usize) -> String {
        let shown = self.moved_names(names, shown);
        match (self, names.len()) {
            (Self::EnUs, 1) => format!("{shown} starts again there, without its output so far."),
            (Self::EnUs, _) => format!("{shown} start again there, without their output so far."),
            (Self::ZhCn, _) => format!("{shown}会在那里重新打开，之前的输出不保留。"),
        }
    }

    /// What going along means for the web pages `names`.
    pub(crate) fn workspace_move_pages(self, names: &[String], shown: usize) -> String {
        let shown = self.moved_names(names, shown);
        match (self, names.len()) {
            (Self::EnUs, 1) => format!("{shown} loads again there."),
            (Self::EnUs, _) => format!("{shown} load again there."),
            (Self::ZhCn, _) => format!("{shown}会在那里重新加载。"),
        }
    }

    pub(crate) fn workspace_move_running(self, names: &[String], shown: usize) -> String {
        let shown = self.moved_names(names, shown);
        match (self, names.len()) {
            (Self::EnUs, 1) => {
                format!("{shown} is running something and stays where it is.")
            }
            (Self::EnUs, _) => {
                format!("{shown} are running something and stay where they are.")
            }
            (Self::ZhCn, _) => format!("{shown}正在运行程序，会留在原处。"),
        }
    }

    pub(crate) fn workspace_move_unknown(self, names: &[String], shown: usize) -> String {
        let shown = self.moved_names(names, shown);
        match (self, names.len()) {
            (Self::EnUs, 1) => {
                format!("Couldn't tell whether {shown} is idle, so it stays where it is.")
            }
            (Self::EnUs, _) => {
                format!("Couldn't tell whether {shown} are idle, so they stay where they are.")
            }
            (Self::ZhCn, _) => format!("没能确认{shown}是否空闲，因此会留在原处。"),
        }
    }

    /// The rule the terminals follow, while nobody told which of them are idle.
    pub(crate) const fn workspace_move_untold(self) -> &'static str {
        match self {
            Self::EnUs => {
                "Terminals that run something stay where they are; the others start again there, without their output so far."
            }
            Self::ZhCn => {
                "正在运行程序的终端会留在原处，其余的会在那里重新打开，之前的输出不保留。"
            }
        }
    }

    pub(crate) const fn workspace_move_reading(self) -> &'static str {
        match self {
            Self::EnUs => "Checking which terminals are idle…",
            Self::ZhCn => "正在检查哪些终端空闲…",
        }
    }

    pub(crate) const fn workspace_move_confirm(self) -> &'static str {
        match self {
            Self::EnUs => "Move",
            Self::ZhCn => "移动",
        }
    }

    /// The notice of what stayed behind, longest first: by name, by its first names, then counted.
    pub(crate) fn workspace_stayed_forms(
        self,
        stayed: &StayedBehind,
        (terminals, pages): (u16, u16),
    ) -> Vec<String> {
        vec![
            self.workspace_stayed(stayed, MOVED_NAMES),
            self.workspace_stayed(stayed, 1),
            self.workspace_stayed_counted(terminals, pages),
        ]
    }

    /// Each reason in its own sentence, with at most `shown` names.
    fn workspace_stayed(self, stayed: &StayedBehind, shown: usize) -> String {
        let StayedBehind {
            failed,
            reason,
            running,
            asking,
        } = stayed;
        let mut sentences = Vec::new();
        if !failed.is_empty() {
            let names = self.moved_names(failed, shown);
            let reason = match (self, reason) {
                (_, None) => String::new(),
                (Self::EnUs, Some(StayedReason::Disconnected(machine))) => {
                    format!("; {} is disconnected", sanitize_terminal_text(machine))
                }
                (Self::ZhCn, Some(StayedReason::Disconnected(machine))) => {
                    format!("，{} 已断开", sanitize_terminal_text(machine))
                }
                (Self::EnUs, Some(StayedReason::TerminalLimit)) => {
                    "; this session reached its terminal limit".to_owned()
                }
                (Self::ZhCn, Some(StayedReason::TerminalLimit)) => {
                    "，此会话已达到终端数量上限".to_owned()
                }
            };
            sentences.push(match self {
                Self::EnUs => format!("Couldn't move {names}{reason}."),
                Self::ZhCn => format!("没能移动{names}{reason}。"),
            });
        }
        if !running.is_empty() {
            let names = self.moved_names(running, shown);
            sentences.push(match (self, running.len()) {
                (Self::EnUs, 1) => {
                    format!("{names} is running something now, so it stays where it is.")
                }
                (Self::EnUs, _) => {
                    format!("{names} are running something now, so they stay where they are.")
                }
                (Self::ZhCn, _) => format!("{names}现在正在运行程序，因此留在原处。"),
            });
        }
        if !asking.is_empty() {
            let names = self.moved_names(asking, shown);
            sentences.push(match (self, asking.len()) {
                (Self::EnUs, 1) => {
                    format!("{names} asks before you leave it; move it in Desktop.")
                }
                (Self::EnUs, _) => {
                    format!("{names} ask before you leave them; move them in Desktop.")
                }
                (Self::ZhCn, _) => format!("{names}要求离开前确认，请在桌面端移动。"),
            });
        }
        match self {
            Self::EnUs => sentences.join(" "),
            Self::ZhCn => sentences.concat(),
        }
    }

    /// The notice's shortest form.
    pub(crate) fn workspace_stayed_counted(self, terminals: u16, pages: u16) -> String {
        let mut stayed = Vec::new();
        match (self, terminals) {
            (_, 0) => {}
            (Self::EnUs, 1) => stayed.push("1 terminal".to_owned()),
            (Self::EnUs, _) => stayed.push(format!("{terminals} terminals")),
            (Self::ZhCn, _) => stayed.push(format!("{terminals} 个终端")),
        }
        stayed.extend(
            self.moved_pages(usize::from(pages))
                .map(|pages| pages.trim_start().to_owned()),
        );
        match self {
            Self::EnUs => format!("{} didn't move.", stayed.join(" and ")),
            Self::ZhCn => format!("{}没有移动。", stayed.join("和 ")),
        }
    }

    /// Terminals or web pages by name in a sentence: each name once, with how many share it, as
    /// several idle terminals do; the first `shown`, then how many more there are.
    fn moved_names(self, names: &[String], shown: usize) -> String {
        let mut places = HashMap::new();
        let mut entries: Vec<(&str, usize)> = Vec::new();
        for name in names {
            let place = *places.entry(name.as_str()).or_insert(entries.len());
            match entries.get_mut(place) {
                Some((_, count)) => *count += 1,
                None => entries.push((name, 1)),
            }
        }
        let mut words: Vec<String> = entries
            .iter()
            .take(shown)
            .map(|(name, count)| {
                let name = truncate_display(&sanitize_terminal_text(name), NAME, "…");
                match (self, count) {
                    (_, 1) => format!("“{name}”"),
                    (Self::EnUs, _) => format!("“{name}” ({count})"),
                    (Self::ZhCn, _) => format!("“{name}”（{count} 个）"),
                }
            })
            .collect();
        let more: usize = entries.iter().skip(shown).map(|(_, count)| count).sum();
        match self {
            _ if more == 0 => self.listed(&words),
            Self::EnUs => {
                words.push(format!("{more} more"));
                self.listed(&words)
            }
            Self::ZhCn => format!("{}和另外 {more} 个", self.listed(&words)),
        }
    }
}

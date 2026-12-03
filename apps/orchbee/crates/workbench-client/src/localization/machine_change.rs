//! Change machine: the list's own words and the question a terminal's restart asks before it stops
//! a program. Names arrive sanitized; an empty machine name stands for this computer.

use super::Locale;

impl Locale {
    /// This computer's row in a list of machines.
    pub(crate) const fn machine_change_here(self) -> &'static str {
        match self {
            Self::EnUs => "This computer",
            Self::ZhCn => "这台电脑",
        }
    }

    /// The query row of a long list.
    pub(crate) const fn machine_change_find(self) -> &'static str {
        match self {
            Self::EnUs => "Find a machine",
            Self::ZhCn => "查找机器",
        }
    }

    pub(crate) const fn machine_change_no_match(self) -> &'static str {
        match self {
            Self::EnUs => "No machine matches.",
            Self::ZhCn => "没有匹配的机器。",
        }
    }

    pub(crate) const fn machine_move_files(self) -> &'static str {
        match self {
            Self::EnUs => "Files are not moved.",
            Self::ZhCn => "文件不会被移动。",
        }
    }

    /// How many of the Session's terminals run on a machine, after what it has free.
    pub(crate) fn machine_change_terminals(self, count: usize) -> String {
        match self {
            Self::EnUs if count == 1 => "1 terminal".to_owned(),
            Self::EnUs => format!("{count} terminals"),
            Self::ZhCn => format!("{count} 个终端"),
        }
    }

    /// The question before a terminal restarts on `to`, empty for this computer.
    pub(crate) fn machine_restart_title(self, to: &str) -> String {
        match (self, to.is_empty()) {
            (Self::EnUs, true) => "Restart this terminal on this computer?".to_owned(),
            (Self::EnUs, false) => format!("Restart this terminal on {to}?"),
            (Self::ZhCn, true) => "在这台电脑上重开这个终端？".to_owned(),
            (Self::ZhCn, false) => format!("在 {to} 上重开这个终端？"),
        }
    }

    /// What a terminal's restart stops: the program by `name` where one is known.
    pub(crate) fn machine_restart_sentence(self, name: Option<&str>) -> String {
        match (self, name) {
            (Self::EnUs, Some(name)) => format!("{name} will be stopped."),
            (Self::EnUs, None) => "The program running in it will be stopped.".to_owned(),
            (Self::ZhCn, Some(name)) => format!("{name} 会被停止。"),
            (Self::ZhCn, None) => "其中正在运行的程序会被停止。".to_owned(),
        }
    }

    pub(crate) const fn machine_restart_confirm(self) -> &'static str {
        match self {
            Self::EnUs => "Restart",
            Self::ZhCn => "重开",
        }
    }
}

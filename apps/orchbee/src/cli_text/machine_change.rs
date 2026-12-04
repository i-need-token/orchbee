//! What `set-machine` says: its help, and where a Workspace, a Tab or a terminal now runs. Every
//! line names the machines as the person knows them.
use super::{Locale, escape::unquoted};
use crate::invocation::CommandPath;

/// A machine as `set-machine` names it: this computer, or a saved machine's name.
#[derive(Clone, Copy)]
pub(crate) enum Place<'a> {
    Here,
    Saved(&'a str),
}

impl super::CliText {
    /// The help of `path`, one of the four `set-machine` commands.
    pub(crate) fn cli_set_machine_help(self, path: CommandPath) -> super::HelpDetails {
        match path {
            CommandPath::TabSetMachine => self.tab_machine_help(),
            CommandPath::PanelSetMachine => self.panel_machine_help(),
            CommandPath::TerminalSetMachine => self.terminal_machine_help(),
            _ => self.workspace_machine_help(),
        }
    }

    fn workspace_machine_help(self) -> super::HelpDetails {
        super::HelpDetails::new(
            "orchbee workspace set-machine <target> --to <machine> [--format text|json]",
            match self.locale {
                Locale::EnUs => {
                    "Choose the machine a workspace opens new terminals on. --to names a saved machine by its ID or exact name, or local for this computer. Terminals already running keep running where they are, and tabs and terminals that chose a machine of their own keep it. The workspace's folder becomes the folder it last used on that machine when that still exists, else the same folder relative to home when it exists there, otherwise home; files are not moved. A disconnected machine may be chosen; new terminals there are refused until it is connected. A workspace in a linked worktree stays with its repository. '--format json' emits orchbee.mutation.result."
                }
                Locale::ZhCn => {
                    "选择工作区的新终端开在哪台机器上。--to 用 ID 或完整名称指定一台已保存的机器，或用 local 表示这台电脑。已经在运行的终端留在原处继续运行，自己选了机器的标签页和终端保持不变。工作区的文件夹换成它上次在那台机器上用的文件夹（仍存在时），否则为那台机器上相对主目录的同一文件夹（存在时），再否则为主目录；文件不会被移动。可以选择已断开的机器；在它重新连接之前，在那里新建终端会被拒绝。链接工作树中的工作区跟着它的仓库，不能换机器。'--format json' 输出 orchbee.mutation.result。"
                }
            },
        )
    }

    fn tab_machine_help(self) -> super::HelpDetails {
        super::HelpDetails::new(
            "orchbee tab set-machine <target> --to <machine> [--format text|json]",
            match self.locale {
                Locale::EnUs => {
                    "Choose the machine a tab opens new terminals on. --to names a saved machine by its ID or exact name, or local for this computer; naming its workspace's machine makes the tab follow its workspace again. Terminals already running keep running where they are. A disconnected machine may be chosen; new terminals there are refused until it is connected. '--format json' emits orchbee.mutation.result."
                }
                Locale::ZhCn => {
                    "选择标签页的新终端开在哪台机器上。--to 用 ID 或完整名称指定一台已保存的机器，或用 local 表示这台电脑；指定工作区所在的机器时，标签页重新跟随工作区。已经在运行的终端留在原处继续运行。可以选择已断开的机器；在它重新连接之前，在那里新建终端会被拒绝。'--format json' 输出 orchbee.mutation.result。"
                }
            },
        )
    }

    fn panel_machine_help(self) -> super::HelpDetails {
        super::HelpDetails::new(
            "orchbee panel set-machine <panel> --to <machine> --confirm [--format text|json]",
            match self.locale {
                Locale::EnUs => {
                    "Start a panel's main terminal again on another machine. --to names a saved machine by its ID or exact name, or local for this computer. The new terminal starts in the same folder relative to home when it exists there, otherwise in home, and runs that machine's default shell; the old terminal and the processes and Agents running in it end, and files are not moved. The panel's other terminals keep running, and terminals created in the panel later follow its main terminal. A disconnected machine must be connected first. --confirm is required because the restart ends what the terminal runs. '--format json' emits orchbee.mutation.result."
                }
                Locale::ZhCn => {
                    "在另一台机器上重开面板的主终端。--to 用 ID 或完整名称指定一台已保存的机器，或用 local 表示这台电脑。新终端从那台机器上相对主目录的同一文件夹开始（存在时），否则从主目录开始，运行那台机器的默认 shell；原来的终端及其中运行的进程和智能体会结束，文件不会被移动。面板里的其他终端继续运行，之后在面板里新建的终端跟随主终端。已断开的机器要先连接。重开会结束终端里运行的内容，所以必须加 --confirm。'--format json' 输出 orchbee.mutation.result。"
                }
            },
        )
    }

    fn terminal_machine_help(self) -> super::HelpDetails {
        super::HelpDetails::new(
            "orchbee terminal set-machine <terminal> --to <machine> --confirm [--format text|json]",
            match self.locale {
                Locale::EnUs => {
                    "Start a terminal again on another machine. --to names a saved machine by its ID or exact name, or local for this computer. The new terminal takes the old one's place in its panel, starts in the same folder relative to home when it exists there, otherwise in home, and runs that machine's default shell; the old terminal and the processes and Agents running in it end, and files are not moved. A disconnected machine must be connected first. --confirm is required because the restart ends what the terminal runs. '--format json' emits orchbee.mutation.result."
                }
                Locale::ZhCn => {
                    "在另一台机器上重开一个终端。--to 用 ID 或完整名称指定一台已保存的机器，或用 local 表示这台电脑。新终端在面板里接替原来的终端，从那台机器上相对主目录的同一文件夹开始（存在时），否则从主目录开始，运行那台机器的默认 shell；原来的终端及其中运行的进程和智能体会结束，文件不会被移动。已断开的机器要先连接。重开会结束终端里运行的内容，所以必须加 --confirm。'--format json' 输出 orchbee.mutation.result。"
                }
            },
        )
    }

    /// The first line of a change of machine that changed it: where the terminals of `resource`,
    /// a `workspace`, `tab`, `panel` or `terminal`, run now.
    pub(crate) fn cli_set_machine_summary(self, resource: &str, to: Place<'_>) -> String {
        let text = match (self.locale, resource) {
            (Locale::EnUs, resource @ ("workspace" | "tab")) => {
                format!("New terminals in the {resource} now open on {}.\n", en(to))
            }
            (Locale::ZhCn, "workspace") => format!("工作区的新终端现在开在{}。\n", zh(to)),
            (Locale::ZhCn, "tab") => format!("标签页的新终端现在开在{}。\n", zh(to)),
            (Locale::EnUs, "panel") => {
                format!("Restarted the panel's main terminal on {}.\n", en(to))
            }
            (Locale::ZhCn, "panel") => format!("已在{}上重开面板的主终端。\n", zh(to)),
            (Locale::EnUs, _) => format!("Restarted the terminal on {}.\n", en(to)),
            (Locale::ZhCn, _) => format!("已在{}上重开这个终端。\n", zh(to)),
        };
        match self.locale {
            Locale::EnUs => text,
            Locale::ZhCn => tidy(&text),
        }
    }
}

fn en(place: Place<'_>) -> String {
    match place {
        Place::Here => "this computer".to_owned(),
        Place::Saved(label) => unquoted(label),
    }
}

/// A saved machine's name keeps a space on each side, which `tidy` drops before punctuation.
fn zh(place: Place<'_>) -> String {
    match place {
        Place::Here => "这台电脑".to_owned(),
        Place::Saved(label) => format!(" {} ", unquoted(label)),
    }
}

/// Drops the space a saved machine's name brings before Chinese punctuation.
fn tidy(text: &str) -> String {
    text.replace(" 。", "。").replace(" ，", "，")
}

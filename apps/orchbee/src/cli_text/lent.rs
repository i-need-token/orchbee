//! The words of the `lent` commands: their help, the text list and their failures.

use super::{CliText, HelpDetails};
use crate::localization::Locale;

impl CliText {
    pub(crate) const fn cli_lent_help(self) -> HelpDetails {
        HelpDetails::new(
            "orchbee lent list [--format text|json]",
            match self.locale {
                Locale::EnUs => {
                    "List the terminals other computers' Sessions run on this computer, one entry per Session: its ID, the names that computer gave itself and the Session, how many terminals run here, the share of this whole computer's processor time they used over about a second, and the memory their processes hold. Orchbee shows nothing of what runs in them. The list is read on this computer alone, so a Session whose computer is offline is still listed; the command takes about a second, starts nothing and connects to no machine. A value that cannot be read shows as — in text and \"unknown\" in JSON. Refused in a terminal another computer runs here. JSON emits orchbee.lent.list v1."
                }
                Locale::ZhCn => {
                    "列出其他电脑的会话在这台电脑上运行的终端，每个会话一条：它的 ID、那台电脑给自己和这个会话起的名字、在这里运行的终端数、它们在大约一秒内用掉的处理器时间占整台电脑的比例，以及它们的进程占用的内存。Orchbee 不显示其中的内容。列表只在这台电脑上读取，所以那台电脑离线时它的会话仍会列出；命令大约需要一秒，不启动任何进程，也不连接任何机器。读取不到的值在文本中显示为 —，在 JSON 中为 \"unknown\"。在其他电脑在这里运行的终端里使用会被拒绝。JSON 输出 orchbee.lent.list v1。"
                }
            },
        )
    }

    /// The heading row of `lent list`.
    pub(crate) const fn cli_lent_headers(self) -> [&'static str; 6] {
        match self.locale {
            Locale::EnUs => ["ID", "COMPUTER", "SESSION", "TERMINALS", "CPU", "MEMORY"],
            Locale::ZhCn => ["ID", "电脑", "会话", "终端", "CPU", "内存"],
        }
    }

    /// What `lent list` writes when no other computer runs terminals here.
    pub(crate) const fn cli_lent_empty(self) -> &'static str {
        match self.locale {
            Locale::EnUs => "No other computer runs terminals here.\n",
            Locale::ZhCn => "没有其他电脑在这里运行终端。\n",
        }
    }

    /// The computer column for a computer that gave no name.
    pub(crate) const fn cli_lent_unnamed_computer(self) -> &'static str {
        match self.locale {
            Locale::EnUs => "Another computer",
            Locale::ZhCn => "另一台电脑",
        }
    }

    /// The standard-error line for a `lent` failure's reason.
    pub(crate) fn cli_lent_failure(self, reason: &str) -> &'static str {
        match (self.locale, reason) {
            (Locale::EnUs, "node-terminal") => {
                "This terminal runs here for another computer. Only this computer's own terminals can list the terminals it runs for others.\n"
            }
            (Locale::ZhCn, "node-terminal") => {
                "这个终端是在为其他电脑运行的。只有这台电脑自己的终端才能列出它为其他电脑运行的终端。\n"
            }
            (Locale::EnUs, "unreadable") => {
                "The terminals other computers run here could not be read.\n"
            }
            (Locale::ZhCn, "unreadable") => "无法读取其他电脑在这里运行的终端。\n",
            (Locale::EnUs, "interrupted") => "Interrupted.\n",
            (Locale::ZhCn, "interrupted") => "已中断。\n",
            (Locale::EnUs, "output-too-large") => "The list is too large to write.\n",
            (Locale::ZhCn, "output-too-large") => "列表太大，无法写出。\n",
            (Locale::EnUs, _) => "Orchbee failed internally.\n",
            (Locale::ZhCn, _) => "Orchbee 内部出错。\n",
        }
    }
}

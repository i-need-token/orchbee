//! What the add forms and `machine add` say about an address or an `ssh` command: what they read
//! in it, what of it they do not keep, and why they cannot read it.

use super::Locale;
use crate::machine_address::{AddressError, LeftOut, Summary};
use crate::terminal_text::escape;

impl Locale {
    /// Why the text names no machine.
    #[must_use]
    pub fn machine_address_problem(self, problem: &AddressError) -> String {
        use AddressError as Error;
        let text = match (self, problem) {
            (Self::EnUs, Error::Address) => {
                "Enter an address such as user@10.0.0.8, an ssh command, or a host from your SSH config."
            }
            (Self::ZhCn, Error::Address) => {
                "请输入地址，例如 user@10.0.0.8、一条 ssh 命令，或 SSH 配置里的主机。"
            }
            (Self::EnUs, Error::NotSsh) => "Enter one address or an ssh command.",
            (Self::ZhCn, Error::NotSsh) => "请输入一个地址或一条 ssh 命令。",
            (Self::EnUs, Error::NoHost) => "The command names no host.",
            (Self::ZhCn, Error::NoHost) => "命令里没有主机。",
            (Self::EnUs, Error::Host) => "The host name holds characters ssh does not take.",
            (Self::ZhCn, Error::Host) => "主机名里有 ssh 不接受的字符。",
            (Self::EnUs, Error::User) => "The user name holds characters ssh does not take.",
            (Self::ZhCn, Error::User) => "用户名里有 ssh 不接受的字符。",
            (Self::EnUs, Error::Password) => {
                "Leave out the password. Orchbee asks for it when it connects."
            }
            (Self::ZhCn, Error::Password) => "请去掉密码，连接时会询问。",
            (Self::EnUs, Error::Port) => "The port is not a number from 1 to 65535.",
            (Self::ZhCn, Error::Port) => "端口不是 1 到 65535 之间的数字。",
            (Self::EnUs, Error::Quote) => "A quote is left open.",
            (Self::ZhCn, Error::Quote) => "有一个引号没有闭合。",
            (Self::EnUs, Error::TooLong) => "This is longer than Orchbee takes.",
            (Self::ZhCn, Error::TooLong) => "内容太长。",
            (Self::EnUs, Error::Unknown(option)) => {
                return format!("Orchbee does not know the option {}.", escape(option));
            }
            (Self::ZhCn, Error::Unknown(option)) => {
                return format!("无法识别选项 {}。", escape(option));
            }
            (Self::EnUs, Error::Value(option)) => {
                return format!("The option {} has no value it can take.", escape(option));
            }
            (Self::ZhCn, Error::Value(option)) => {
                return format!("选项 {} 的值缺失或无法使用。", escape(option));
            }
            (Self::EnUs, Error::RelativePath(option)) => {
                return format!(
                    "Give {} the file's full path, such as ~/.ssh/key.pem.",
                    escape(option)
                );
            }
            (Self::ZhCn, Error::RelativePath(option)) => {
                return format!("请给 {} 写完整路径，例如 ~/.ssh/key.pem。", escape(option));
            }
        };
        text.to_owned()
    }

    /// What was read, each part only if given.
    #[must_use]
    pub fn machine_address_summary(self, summary: &Summary) -> String {
        let names = match self {
            Self::EnUs => ["Host", "User", "Port", "Key", "Jump host"],
            Self::ZhCn => ["主机", "用户", "端口", "密钥", "跳板机"],
        };
        let values = [
            Some(&summary.host),
            summary.user.as_ref(),
            summary.port.as_ref(),
            summary.key.as_ref(),
            summary.jump.as_ref(),
        ];
        let parts: Vec<String> = names
            .iter()
            .zip(values)
            .filter_map(|(name, value)| value.map(|value| format!("{name} {}", escape(value))))
            .collect();
        parts.join(" · ")
    }

    /// The line on what of a command is not kept; none when everything is.
    #[must_use]
    pub fn machine_address_left_out(self, left_out: &[LeftOut]) -> Option<String> {
        if left_out.is_empty() {
            return None;
        }
        let parts: Vec<String> = left_out
            .iter()
            .map(|part| match part {
                LeftOut::Option(option) => escape(option).to_string(),
                LeftOut::Command => match self {
                    Self::EnUs => "the command after the address".to_owned(),
                    Self::ZhCn => "地址后面的命令".to_owned(),
                },
            })
            .collect();
        Some(match self {
            Self::EnUs => format!("Not kept: {}.", parts.join(", ")),
            Self::ZhCn => format!("不会保留：{}。", parts.join("、")),
        })
    }

    /// The card for an add that ended well while its form was away.
    #[must_use]
    pub fn machine_add_ready(self, label: &str) -> String {
        match self {
            Self::EnUs => format!("{} is ready.", escape(label)),
            Self::ZhCn => format!("{} 已就绪。", escape(label)),
        }
    }

    /// The card for an add that failed while its form was away; `why` is a whole sentence.
    #[must_use]
    pub fn machine_add_failed(self, label: &str, why: &str) -> String {
        match self {
            Self::EnUs => format!("Could not add {}. {why}", escape(label)),
            Self::ZhCn => format!("未能添加 {}。{why}", escape(label)),
        }
    }
}

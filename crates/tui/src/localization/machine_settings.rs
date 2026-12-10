//! The words of Settings › Machines besides its rows' names and descriptions, which
//! `native_settings::rows` declares: the page's description, a machine's state and Status
//! sentence, its button, what it has free, the stop's and the removal's confirmations and the
//! outcomes on the status line.

use super::{Locale, RememberText};
use crate::machine_capacity::{UNKNOWN, gigabyte_number};
use crate::machine_settings::{Action, Machine, Outcome, SessionTerminals, State};
use crate::machine_status::Here;
use crate::machine_updates::RemoteInstall;
use crate::terminal_text::sanitize_terminal_text;
use orchbee_machine_protocol::capacity::Capacity;

/// One fixed phrase of Settings › Machines.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum MachineText {
    /// The line under the category's title.
    Description,
    /// This computer's line while machines are saved: what its numbers are.
    ColumnNote,
    /// This computer's line while no machine is saved.
    NoMachine,
    Forget,
    Remove,
    /// A Lent row's button.
    Reclaim,
    /// A Lent row's line while its terminals are being stopped.
    Reclaiming,
    /// Remove's line while the Session releases the machine.
    Removing,
}

impl Locale {
    pub(crate) const fn machine_text(self, text: MachineText) -> &'static str {
        match (self, text) {
            (Self::EnUs, MachineText::Description) => "Other computers that run your Workspaces.",
            (Self::ZhCn, MachineText::Description) => "可以运行你的工作区的其他电脑。",
            (Self::EnUs, MachineText::ColumnNote) => "free CPU · memory · disk",
            (Self::ZhCn, MachineText::ColumnNote) => "空闲 CPU · 内存 · 磁盘",
            (Self::EnUs, MachineText::NoMachine) => "Add another computer to run Workspaces on it.",
            (Self::ZhCn, MachineText::NoMachine) => "添加另一台电脑，让工作区可以运行在它上面。",
            (Self::EnUs, MachineText::Forget) => "Forget",
            (Self::ZhCn, MachineText::Forget) => "忘记",
            (Self::EnUs, MachineText::Remove) => "Remove",
            (Self::ZhCn, MachineText::Remove) => "移除",
            (Self::EnUs, MachineText::Reclaim) => "Reclaim",
            (Self::ZhCn, MachineText::Reclaim) => "收回",
            (Self::EnUs, MachineText::Reclaiming) => "Reclaiming…",
            (Self::ZhCn, MachineText::Reclaiming) => "正在收回…",
            (Self::EnUs, MachineText::Removing) => "Removing…",
            (Self::ZhCn, MachineText::Removing) => "正在移除…",
        }
    }

    /// The label of a Status row's button.
    pub const fn machine_action(self, action: Action) -> &'static str {
        match (self, action) {
            (Self::EnUs, Action::Disconnect) => "Disconnect",
            (Self::ZhCn, Action::Disconnect) => "断开",
            (Self::EnUs, Action::Connect) => "Connect",
            (Self::ZhCn, Action::Connect) => "连接",
            (Self::EnUs, Action::Retry) => "Retry",
            (Self::ZhCn, Action::Retry) => "重试",
            (Self::EnUs, Action::RetryNow) => "Retry now",
            (Self::ZhCn, Action::RetryNow) => "立即重试",
            (Self::EnUs, Action::LogIn) => "Log in",
            (Self::ZhCn, Action::LogIn) => "登录",
            (Self::EnUs, Action::Install) => "Install",
            (Self::ZhCn, Action::Install) => "安装",
            (Self::EnUs, Action::Update) => "Update",
            (Self::ZhCn, Action::Update) => "更新",
            (Self::EnUs, Action::UpdateThisComputer) => "Update this computer",
            (Self::ZhCn, Action::UpdateThisComputer) => "更新这台电脑",
        }
    }

    /// A machine's state in one word, as the machine list says it; a disconnected one reads
    /// Offline.
    pub fn machine_state_word(self, machine: &Machine) -> &'static str {
        self.machine_picker_text(match machine.state {
            State::Online => "online",
            State::Connecting => "opening",
            State::Reconnecting => "reconnecting",
            State::Offline | State::Disabled => "offline",
            State::NeedsLogin => "needs-login",
            State::NeedsUpdate => "needs-update",
            State::LocalNeedsUpdate => "local-needs-update",
            State::Other(key) => key,
        })
    }

    /// The sentence under a machine's Status, as `here` reads it: its state's own, then how the
    /// install the person asked for went, way by way, or why nothing can be installed there.
    pub fn machine_status(self, machine: &Machine, here: Here) -> String {
        let state = self.machine_state_sentence(machine, here);
        let install = self.machine_install_lines(&machine.explanation, &machine.label, here);
        if install.is_empty() {
            return state;
        }
        self.paragraph(
            std::iter::once(state.as_str()).chain(install.iter().map(|line| line.trim())),
        )
    }

    /// `lines` as one paragraph, joined as this locale joins sentences.
    pub fn paragraph<'a>(self, lines: impl Iterator<Item = &'a str>) -> String {
        let separator = match self {
            Self::EnUs => " ",
            Self::ZhCn => "",
        };
        lines
            .filter(|line| !line.is_empty())
            .collect::<Vec<_>>()
            .join(separator)
    }

    fn machine_state_sentence(self, machine: &Machine, here: Here) -> String {
        let label = sanitize_terminal_text(&machine.label);
        // A host without a local clock shows no time rather than a wrong one.
        let clock = machine
            .last_attempt
            .and_then(here.clock)
            .map(|clock| format!("{:02}:{:02}", clock.hour, clock.minute));
        let version = machine.version().map(sanitize_terminal_text);
        match (self, machine.state) {
            (Self::EnUs, State::Online) => version.map_or_else(
                || "Connected.".to_owned(),
                |version| format!("Connected. Orchbee {version}."),
            ),
            (Self::ZhCn, State::Online) => version.map_or_else(
                || "已连接。".to_owned(),
                |version| format!("已连接。Orchbee {version}。"),
            ),
            (Self::EnUs, State::Offline) => clock.map_or_else(
                || "Not connected.".to_owned(),
                |clock| format!("It didn't answer at {clock}."),
            ),
            (Self::ZhCn, State::Offline) => clock.map_or_else(
                || "未连接。".to_owned(),
                |clock| format!("{clock} 没有应答。"),
            ),
            (Self::EnUs, State::Disabled) => "Not connected.".to_owned(),
            (Self::ZhCn, State::Disabled) => "未连接。".to_owned(),
            (Self::EnUs, State::NeedsLogin) => "ssh needs your password.".to_owned(),
            (Self::ZhCn, State::NeedsLogin) => "ssh 需要你的密码。".to_owned(),
            (Self::EnUs, State::Reconnecting) => "The connection dropped. Trying again.".to_owned(),
            (Self::ZhCn, State::Reconnecting) => "连接断了，正在重试。".to_owned(),
            (Self::EnUs, State::Connecting) => "Connecting…".to_owned(),
            (Self::ZhCn, State::Connecting) => "正在连接…".to_owned(),
            (Self::EnUs, State::NeedsUpdate)
                if matches!(machine.action(here.release), Some(Action::Update)) =>
            {
                format!("Orchbee on {label} is too old. Update it from this computer.")
            }
            (Self::ZhCn, State::NeedsUpdate)
                if matches!(machine.action(here.release), Some(Action::Update)) =>
            {
                format!("{label} 上的 Orchbee 太旧，可以从这台电脑更新它。")
            }
            (Self::EnUs, State::NeedsUpdate) => {
                format!("Orchbee on {label} is too old. Update it there.")
            }
            (Self::ZhCn, State::NeedsUpdate) => {
                format!("{label} 上的 Orchbee 太旧，请在那里更新。")
            }
            (Self::EnUs, State::LocalNeedsUpdate) => {
                format!("Orchbee here is too old for {label}. Update this computer.")
            }
            (Self::ZhCn, State::LocalNeedsUpdate) => {
                format!("这台电脑上的 Orchbee 比 {label} 上的旧，请先更新这台电脑。")
            }
            // Every interface's first detail line of the state, which names its cause, as one
            // sentence: a hub's explanation breaks where the picker's rows end.
            (_, State::Other(_)) => self
                .machine_status_lines(&machine.explanation, &machine.label, here)
                .into_iter()
                .map(|line| self.paragraph(line.lines().map(str::trim)))
                .find(|line| !line.is_empty())
                .unwrap_or_else(|| self.machine_state_word(machine).to_owned()),
        }
    }

    /// What a machine has free, written out, as its page's Free now says it.
    pub fn machine_capacity_long(self, capacity: Option<&Capacity>) -> String {
        let cpu = capacity.and_then(|capacity| capacity.cpu);
        let memory = capacity.and_then(|capacity| capacity.memory);
        let disk = capacity.and_then(|capacity| capacity.disk.as_ref());
        let cpu = cpu.map(|cpu| cpu.free_percent().to_string());
        let memory = memory.map(|memory| {
            (
                gigabyte_number(memory.free()),
                gigabyte_number(memory.total()),
            )
        });
        let disk = disk.map(|disk| {
            (
                gigabyte_number(disk.bytes.free()),
                gigabyte_number(disk.bytes.total()),
            )
        });
        let parts = match self {
            Self::EnUs => [
                cpu.map_or_else(
                    || format!("CPU {UNKNOWN}"),
                    |cpu| format!("{cpu}% CPU free"),
                ),
                memory.map_or_else(
                    || format!("memory {UNKNOWN}"),
                    |(free, total)| format!("{free} of {total} GB memory free"),
                ),
                disk.map_or_else(
                    || format!("disk {UNKNOWN}"),
                    |(free, total)| format!("{free} of {total} GB disk free"),
                ),
            ],
            Self::ZhCn => [
                cpu.map_or_else(
                    || format!("CPU {UNKNOWN}"),
                    |cpu| format!("CPU 空闲 {cpu}%"),
                ),
                memory.map_or_else(
                    || format!("内存 {UNKNOWN}"),
                    |(free, total)| format!("内存空闲 {free} / {total} GB"),
                ),
                disk.map_or_else(
                    || format!("磁盘 {UNKNOWN}"),
                    |(free, total)| format!("磁盘空闲 {free} / {total} GB"),
                ),
            ],
        };
        parts.join(" · ")
    }

    /// A saved machine's Updates value.
    pub(crate) const fn machine_updates(self, remote_install: RemoteInstall) -> &'static str {
        match (self, remote_install) {
            (Self::EnUs, RemoteInstall::Managed) => "Automatic",
            (Self::ZhCn, RemoteInstall::Managed) => "自动",
            (Self::EnUs, RemoteInstall::Manual) => "Manual",
            (Self::ZhCn, RemoteInstall::Manual) => "手动",
        }
    }

    /// What a saved machine's Updates value does, under the row.
    pub(crate) const fn machine_updates_description(
        self,
        remote_install: RemoteInstall,
    ) -> &'static str {
        match (self, remote_install) {
            (Self::EnUs, RemoteInstall::Managed) => {
                "Orchbee updates this machine to this computer's version before this computer moves to it."
            }
            (Self::ZhCn, RemoteInstall::Managed) => {
                "本机切换到新版本之前，Orchbee 会先把这台机器更新到同一版本。"
            }
            (Self::EnUs, RemoteInstall::Manual) => "Orchbee asks before it installs anything here.",
            (Self::ZhCn, RemoteInstall::Manual) => "Orchbee 在这里安装前会先询问。",
        }
    }

    /// What removing a machine leaves: this Session's terminals there stop and its Workspaces stay.
    pub const fn machine_remove_description(self) -> &'static str {
        match self {
            Self::EnUs => "Stops this Session's terminals there; its Workspaces stay.",
            Self::ZhCn => "这个会话在那里的终端会停止，工作区会留在侧边栏里。",
        }
    }

    /// What the first Enter on Remove asks where it stops this Session's terminals on `label`:
    /// how many stop, and, while the machine cannot be reached, that they keep running there.
    pub(crate) fn machine_remove_confirmation(
        self,
        label: &str,
        terminals: SessionTerminals,
    ) -> String {
        let label = sanitize_terminal_text(label);
        let count = terminals.count;
        let question = match (self, count) {
            (Self::EnUs, 1) => format!("Remove {label}? This Session's terminal there will stop."),
            (Self::EnUs, _) => {
                format!("Remove {label}? This Session's {count} terminals there will stop.")
            }
            (Self::ZhCn, _) => format!("移除 {label}？这个会话在那里的 {count} 个终端会停止。"),
        };
        if terminals.reachable {
            return question;
        }
        let kept = match (self, count) {
            (Self::EnUs, 1) => format!(
                "{label} can't be reached now, so it keeps running there until it is reclaimed on {label} or {label} restarts."
            ),
            (Self::EnUs, _) => format!(
                "{label} can't be reached now, so they keep running there until they are reclaimed on {label} or {label} restarts."
            ),
            (Self::ZhCn, 1) => format!(
                "{label} 现在连不上，这个终端会继续在那里运行，直到在 {label} 上被收回，或 {label} 重启。"
            ),
            (Self::ZhCn, _) => format!(
                "{label} 现在连不上，这些终端会继续在那里运行，直到在 {label} 上被收回，或 {label} 重启。"
            ),
        };
        match self {
            Self::EnUs => format!("{question} {kept}"),
            Self::ZhCn => format!("{question}{kept}"),
        }
    }

    /// The rule a machine's name follows, which a refused name shows.
    pub(crate) const fn machine_name_rule(self) -> &'static str {
        match self {
            Self::EnUs => {
                "A name has 1 to 128 characters, no control characters, and is not local, which always means this computer."
            }
            Self::ZhCn => {
                "名称为 1 到 128 个字符，不能含控制字符，也不能是 local（它始终指这台电脑）。"
            }
        }
    }

    pub(crate) const fn machine_save_failed(self) -> &'static str {
        match self {
            Self::EnUs => "The machine list couldn't be saved.",
            Self::ZhCn => "没能保存机器列表。",
        }
    }

    /// How a removal ended: `ended` is `None` without the Session's release, whose terminals there
    /// keep running; otherwise whether none of this Session's terminals runs there any more.
    fn machine_removed(self, label: &str, ended: Option<bool>) -> String {
        let label = sanitize_terminal_text(label);
        match (self, ended) {
            (Self::EnUs, None) => format!("Removed {label}. Its terminals keep running there."),
            (Self::ZhCn, None) => format!("已移除 {label}。它上面的终端会继续运行。"),
            (Self::EnUs, Some(true)) => format!("Removed {label}."),
            (Self::ZhCn, Some(true)) => format!("已移除 {label}。"),
            (Self::EnUs, Some(false)) => format!(
                "Removed {label}. This Session's terminals there keep running until they are reclaimed on {label} or {label} restarts."
            ),
            (Self::ZhCn, Some(false)) => format!(
                "已移除 {label}。这个会话在那里的终端会继续运行，直到在 {label} 上被收回，或 {label} 重启。"
            ),
        }
    }

    /// How the person's last request ended, for the page's status line.
    pub fn machine_outcome(self, outcome: &Outcome) -> String {
        match (self, outcome) {
            (_, Outcome::Removed { label, ended }) => self.machine_removed(label, *ended),
            (Self::EnUs, Outcome::RemoveFailed(label)) => format!(
                "{} wasn't removed: this Session didn't answer. Try again.",
                sanitize_terminal_text(label)
            ),
            (Self::ZhCn, Outcome::RemoveFailed(label)) => format!(
                "没有移除 {}：这个会话没有回应，请再试一次。",
                sanitize_terminal_text(label)
            ),
            (_, Outcome::NameRefused) => self.machine_name_rule().to_owned(),
            (_, Outcome::SaveFailed) => self.machine_save_failed().to_owned(),
            (_, Outcome::PasswordForgotten) => self
                .machine_remember_text(RememberText::Forgotten)
                .to_owned(),
            (_, Outcome::NoPasswordSaved) => self
                .machine_remember_text(RememberText::NothingSaved)
                .to_owned(),
            (_, Outcome::ForgetFailed) => self
                .machine_remember_text(RememberText::ForgetFailed)
                .to_owned(),
            (_, Outcome::ReclaimFailed(lent)) => self.lent_reclaim_failed(lent),
        }
    }
}

/// `count` of `noun`, English plural by `s`.
pub(super) fn plural(count: usize, noun: &str) -> String {
    if count == 1 {
        format!("1 {noun}")
    } else {
        format!("{count} {noun}s")
    }
}

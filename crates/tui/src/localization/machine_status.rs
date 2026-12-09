//! The words of a remote Machine's detail lines and its action, the same in every interface.
//! `machine_status` chooses the facts; each line fits the 70-column picker.

use super::Locale;
use crate::machine_status::{Action, Explanation, Here, Line, Unreachable};
use crate::terminal_text::sanitize_terminal_text;
use orchbee_machine_protocol::hub::{InstallFailure, InstallMethod, Tried};

impl Locale {
    /// The detail lines of `explanation` for the Machine named `label`, as `here` reads them.
    pub fn machine_status_lines(
        self,
        explanation: &Explanation,
        label: &str,
        here: Here,
    ) -> Vec<String> {
        let label = sanitize_terminal_text(label);
        explanation
            .lines
            .iter()
            .flat_map(|line| self.machine_status_line(line, &label, here))
            .collect()
    }

    /// The detail lines of `explanation` that say how an install went or why none can be made,
    /// for the Machine named `label`, as `here` reads them.
    pub(crate) fn machine_install_lines(
        self,
        explanation: &Explanation,
        label: &str,
        here: Here,
    ) -> Vec<String> {
        let label = sanitize_terminal_text(label);
        explanation
            .lines
            .iter()
            .filter(|line| line.reports_install())
            .flat_map(|line| self.machine_status_line(line, &label, here))
            .collect()
    }

    fn machine_status_line(self, line: &Line, label: &str, here: Here) -> Vec<String> {
        // A host without a local clock shows no time rather than a wrong one.
        let clock = |at: u64| {
            (here.clock)(at).map(|clock| format!("{:02}:{:02}", clock.hour, clock.minute))
        };
        let text = match (self, line) {
            (_, Line::Login(state)) => return self.machine_login_detail(state),
            (_, Line::Hub(status)) => return self.machine_hub_detail(status).into_iter().collect(),
            (Self::EnUs, Line::Version(version)) => {
                format!("Orchbee {}", sanitize_terminal_text(version))
            }
            (Self::ZhCn, Line::Version(version)) => {
                format!("Orchbee {}", sanitize_terminal_text(version))
            }
            (Self::EnUs, Line::Unreachable { host, why }) => {
                let host = sanitize_terminal_text(host);
                match why {
                    Unreachable::TimedOut => format!("Can't reach {host}: timed out."),
                    Unreachable::Refused => format!("Can't reach {host}: connection refused."),
                    Unreachable::Unresolved => {
                        format!("Can't reach {host}: the name does not resolve.")
                    }
                    Unreachable::Other => format!("Can't reach {host}."),
                }
            }
            (Self::ZhCn, Line::Unreachable { host, why }) => {
                let host = sanitize_terminal_text(host);
                match why {
                    Unreachable::TimedOut => format!("连不上 {host}：超时。"),
                    Unreachable::Refused => format!("连不上 {host}：被拒绝。"),
                    Unreachable::Unresolved => format!("连不上 {host}：域名解析不了。"),
                    Unreachable::Other => format!("连不上 {host}。"),
                }
            }
            (Self::EnUs, Line::NoSsh) => "This computer has no OpenSSH.".into(),
            (Self::ZhCn, Line::NoSsh) => "这台电脑没有 OpenSSH。".into(),
            (Self::EnUs, Line::InstallSsh) => install_ssh_en().into(),
            (Self::ZhCn, Line::InstallSsh) => install_ssh_zh().into(),
            (Self::EnUs, Line::SshFailed { host }) => {
                format!("ssh could not connect to {}.", sanitize_terminal_text(host))
            }
            (Self::ZhCn, Line::SshFailed { host }) => {
                format!("ssh 没能连上 {}。", sanitize_terminal_text(host))
            }
            (Self::EnUs, Line::RemoteProtocol) => {
                format!("Orchbee on {label} answered outside the protocol.")
            }
            (Self::ZhCn, Line::RemoteProtocol) => format!("{label} 上的 Orchbee 应答不符合协议。"),
            (Self::EnUs, Line::NotStarted) => format!("Orchbee on {label} didn't start."),
            (Self::ZhCn, Line::NotStarted) => format!("{label} 上的 Orchbee 没能启动。"),
            (Self::EnUs, Line::LinkLost) => "The connection was lost.".into(),
            (Self::ZhCn, Line::LinkLost) => "连接断开了。".into(),
            (_, Line::NextAttempt(at) | Line::LastAttempt(at)) => {
                let Some(clock) = clock(*at) else {
                    return Vec::new();
                };
                match (self, line) {
                    (Self::EnUs, Line::NextAttempt(_)) => format!("Next try at {clock}."),
                    (Self::ZhCn, Line::NextAttempt(_)) => format!("下次重试：{clock}。"),
                    (Self::EnUs, _) => format!("Last tried at {clock}."),
                    (Self::ZhCn, _) => format!("上次尝试：{clock}。"),
                }
            }
            (Self::EnUs, Line::Unresponsive) => {
                "The connection is still there, but the other side doesn't answer.".into()
            }
            (Self::ZhCn, Line::Unresponsive) => "连接还在，但对方没有回应。".into(),
            (Self::EnUs, Line::Installing) => format!("Copying Orchbee to {label}."),
            (Self::ZhCn, Line::Installing) => format!("正在把 Orchbee 复制到 {label}。"),
            (Self::EnUs, Line::Copying { done, total }) => format!(
                "Copying Orchbee to {label}: {} of {} MB.",
                done / MEGABYTE,
                total.div_ceil(MEGABYTE)
            ),
            (Self::ZhCn, Line::Copying { done, total }) => format!(
                "正在把 Orchbee 复制到 {label}：{} / {} MB。",
                done / MEGABYTE,
                total.div_ceil(MEGABYTE)
            ),
            (Self::EnUs, Line::StartingInstalled) => {
                format!("Starting the Orchbee just installed on {label}.")
            }
            (Self::ZhCn, Line::StartingInstalled) => {
                format!("正在启动刚装到 {label} 上的 Orchbee。")
            }
            (Self::EnUs, Line::InstallingItself) => {
                format!("{label} is downloading and installing Orchbee itself.")
            }
            (Self::ZhCn, Line::InstallingItself) => {
                format!("正在让 {label} 自己下载并安装 Orchbee。")
            }
            (
                Self::EnUs,
                Line::Downloading {
                    transfer: Some((done, total)),
                },
            ) => format!(
                "This computer is downloading Orchbee for {label}: {} of {} MB.",
                done / MEGABYTE,
                total.div_ceil(MEGABYTE)
            ),
            (
                Self::ZhCn,
                Line::Downloading {
                    transfer: Some((done, total)),
                },
            ) => format!(
                "这台电脑正在下载 {label} 要用的 Orchbee：{} / {} MB。",
                done / MEGABYTE,
                total.div_ceil(MEGABYTE)
            ),
            (Self::EnUs, Line::Downloading { .. }) => {
                format!("This computer is downloading Orchbee for {label}.")
            }
            (Self::ZhCn, Line::Downloading { .. }) => {
                format!("这台电脑正在下载 {label} 要用的 Orchbee。")
            }
            (
                Self::EnUs,
                Line::Offer {
                    version,
                    bytes: Some(bytes),
                },
            ) => format!(
                "This computer can install Orchbee {} there ({} MB).",
                sanitize_terminal_text(version),
                bytes.div_ceil(MEGABYTE)
            ),
            (
                Self::ZhCn,
                Line::Offer {
                    version,
                    bytes: Some(bytes),
                },
            ) => format!(
                "这台电脑可以把 Orchbee {} 装到那里（{} MB）。",
                sanitize_terminal_text(version),
                bytes.div_ceil(MEGABYTE)
            ),
            (Self::EnUs, Line::Offer { version, .. }) => format!(
                "This computer can install Orchbee {} there.",
                sanitize_terminal_text(version)
            ),
            (Self::ZhCn, Line::Offer { version, .. }) => format!(
                "这台电脑可以把 Orchbee {} 装到那里。",
                sanitize_terminal_text(version)
            ),
            (
                Self::EnUs,
                Line::NoRelease {
                    platform: Some(platform),
                    architecture: Some(architecture),
                },
            ) => format!(
                "This computer has no Orchbee for {} on {} to install there.",
                system(platform),
                sanitize_terminal_text(architecture)
            ),
            (
                Self::ZhCn,
                Line::NoRelease {
                    platform: Some(platform),
                    architecture: Some(architecture),
                },
            ) => format!(
                "这台电脑没有适用于 {}（{}）的 Orchbee 可以装过去。",
                system(platform),
                sanitize_terminal_text(architecture)
            ),
            (Self::EnUs, Line::NoRelease { .. }) => {
                "This computer has no Orchbee for that system to install there.".into()
            }
            (Self::ZhCn, Line::NoRelease { .. }) => {
                "这台电脑没有适用于那台机器的 Orchbee 可以装过去。".into()
            }
            (_, Line::InstallTried(tried)) => self.install_tried(*tried, label),
            (_, Line::InstallYourself { version, platform }) => {
                return self.install_yourself(version, platform.as_deref(), label, here.release);
            }
            (Self::EnUs, Line::NotInstalled) if here.release => {
                format!("Orchbee isn't on {label}.")
            }
            (Self::ZhCn, Line::NotInstalled) if here.release => {
                format!("{label} 上没有 Orchbee。")
            }
            // A development or test build runs only its own environment's Orchbee there.
            (Self::EnUs, Line::NotInstalled) => {
                format!("This environment's Orchbee isn't on {label}.")
            }
            (Self::ZhCn, Line::NotInstalled) => format!("{label} 上没有这个环境的 Orchbee。"),
            (
                Self::EnUs,
                Line::Unsupported {
                    platform: Some(platform),
                    architecture: Some(architecture),
                },
            ) => format!(
                "{label} is {} on {}; this Orchbee can't run there.",
                system(platform),
                sanitize_terminal_text(architecture)
            ),
            (
                Self::ZhCn,
                Line::Unsupported {
                    platform: Some(platform),
                    architecture: Some(architecture),
                },
            ) => format!(
                "{label} 是 {} 的 {}，这个版本的 Orchbee 还不能在它上面运行。",
                sanitize_terminal_text(architecture),
                system(platform)
            ),
            (Self::EnUs, Line::Unsupported { .. }) => {
                format!("The system on {label} can't run Orchbee.")
            }
            (Self::ZhCn, Line::Unsupported { .. }) => format!("{label} 的系统运行不了 Orchbee。"),
            (Self::EnUs, Line::Supported) => {
                "Supported: Windows, macOS and Linux (x64, ARM64).".into()
            }
            (Self::ZhCn, Line::Supported) => "支持：Windows、macOS 和 Linux（x64、ARM64）。".into(),
            (Self::EnUs, Line::RemoteTooOld { version: Some(v) }) => format!(
                "Orchbee {} on {label} is too old.",
                sanitize_terminal_text(v)
            ),
            (Self::ZhCn, Line::RemoteTooOld { version: Some(v) }) => {
                format!("{label} 上的 Orchbee {} 太旧。", sanitize_terminal_text(v))
            }
            (Self::EnUs, Line::RemoteTooOld { version: None }) => {
                format!("Orchbee on {label} is too old.")
            }
            (Self::ZhCn, Line::RemoteTooOld { version: None }) => {
                format!("{label} 上的 Orchbee 太旧。")
            }
            (Self::EnUs, Line::SessionTooOld) => {
                format!("The Session running on {label} is too old.")
            }
            (Self::ZhCn, Line::SessionTooOld) => format!("{label} 上运行的会话太旧。"),
            (Self::EnUs, Line::UpdateRemote) => {
                "Update Orchbee there, then run `orchbee server stop` there.".into()
            }
            (Self::ZhCn, Line::UpdateRemote) => {
                "请在远端更新 Orchbee，再在远端运行 `orchbee server stop`。".into()
            }
            (Self::EnUs, Line::LocalTooOld) => {
                format!("This computer's Orchbee is too old; {label} doesn't accept it.")
            }
            (Self::ZhCn, Line::LocalTooOld) => {
                format!("这台电脑的 Orchbee 太旧，{label} 不接受。")
            }
            (Self::EnUs, Line::UpdateLocal) => "Update Orchbee on this computer.".into(),
            (Self::ZhCn, Line::UpdateLocal) => "请更新这台电脑上的 Orchbee。".into(),
            (Self::EnUs, Line::UpdateLocalFirst) => {
                "Update Orchbee on this computer first, then add the machine again.".into()
            }
            (Self::ZhCn, Line::UpdateLocalFirst) => {
                "请先更新这台电脑上的 Orchbee，再重新添加这台机器。".into()
            }
            (Self::EnUs, Line::OtherEnvironment) => {
                "The remote is an Orchbee of another environment.".into()
            }
            (Self::ZhCn, Line::OtherEnvironment) => "远端是另一个环境的 Orchbee。".into(),
        };
        vec![text]
    }

    /// The label of the action a Machine's detail offers.
    pub const fn machine_status_action(self, action: Action) -> &'static str {
        match (self, action) {
            (Self::EnUs, Action::Open) => "Open",
            (Self::ZhCn, Action::Open) => "打开",
            (Self::EnUs, Action::Retry) => "Retry",
            (Self::ZhCn, Action::Retry) => "重试",
            (Self::EnUs, Action::RetryNow) => "Retry now",
            (Self::ZhCn, Action::RetryNow) => "立即重试",
            (Self::EnUs, Action::Reconnect) => "Reconnect",
            (Self::ZhCn, Action::Reconnect) => "重新连接",
            (Self::EnUs, Action::Enable) => "Enable",
            (Self::ZhCn, Action::Enable) => "启用",
            (Self::EnUs, Action::LogIn) => "Log in",
            (Self::ZhCn, Action::LogIn) => "登录",
            (Self::EnUs, Action::LogInAgain) => "Log in again",
            (Self::ZhCn, Action::LogInAgain) => "重新登录",
            (Self::EnUs, Action::Trust) => "Review and trust",
            (Self::ZhCn, Action::Trust) => "查看并信任",
            (Self::EnUs, Action::Install) => "Install",
            (Self::ZhCn, Action::Install) => "安装",
            (Self::EnUs, Action::Update) => "Update",
            (Self::ZhCn, Action::Update) => "更新",
        }
    }

    /// Why one way of the install the person asked for did not install, for the Machine `label`.
    fn install_tried(self, tried: Tried, label: &str) -> String {
        match (self, tried.method, tried.failure) {
            (Self::EnUs, InstallMethod::Remote, InstallFailure::Offline) => {
                format!("{label} couldn't download Orchbee: no connection, or the download failed.")
            }
            (Self::ZhCn, InstallMethod::Remote, InstallFailure::Offline) => {
                format!("{label} 下载不了 Orchbee：上不了网，或者下载失败。")
            }
            (Self::EnUs, InstallMethod::Download, InstallFailure::Offline) => {
                format!("This computer couldn't download Orchbee for {label}.")
            }
            (Self::ZhCn, InstallMethod::Download, InstallFailure::Offline) => {
                format!("这台电脑没能下载 {label} 要用的 Orchbee。")
            }
            (
                Self::EnUs,
                InstallMethod::Remote | InstallMethod::Download,
                InstallFailure::NoRelease,
            ) => {
                format!("This version of Orchbee isn't published for the system on {label}.")
            }
            (
                Self::ZhCn,
                InstallMethod::Remote | InstallMethod::Download,
                InstallFailure::NoRelease,
            ) => {
                format!("这个版本的 Orchbee 没有发布适用于 {label} 系统的版本。")
            }
            (Self::EnUs, InstallMethod::Download, InstallFailure::VerificationFailed) => {
                "The Orchbee this computer downloaded didn't match its signature.".to_owned()
            }
            (Self::ZhCn, InstallMethod::Download, InstallFailure::VerificationFailed) => {
                "这台电脑下载的 Orchbee 与签名不符。".to_owned()
            }
            (Self::EnUs, InstallMethod::Remote, InstallFailure::Unknown) => {
                format!("Orchbee may not have finished installing on {label}.")
            }
            (Self::ZhCn, InstallMethod::Remote, InstallFailure::Unknown) => {
                format!("{label} 上的 Orchbee 可能没有装完。")
            }
            (Self::EnUs, InstallMethod::Remote, _) => {
                format!("{label} couldn't install Orchbee itself.")
            }
            (Self::ZhCn, InstallMethod::Remote, _) => format!("{label} 自己没能装上 Orchbee。"),
            (_, _, failure) => self.install_failed(failure).to_owned(),
        }
    }

    /// How to install Orchbee `version` on the Machine `label` by hand once the ways failed: in a
    /// `release`, the official installer's command for its system; otherwise this build.
    fn install_yourself(
        self,
        version: &str,
        platform: Option<&str>,
        label: &str,
        release: bool,
    ) -> Vec<String> {
        let version = sanitize_terminal_text(version);
        if !release {
            return vec![match self {
                Self::EnUs => {
                    format!(
                        "Install this build of Orchbee on {label} yourself, then connect again."
                    )
                }
                Self::ZhCn => format!("请自己把这个构建的 Orchbee 装到 {label} 上，再连接。"),
            }];
        }
        let command = match platform {
            Some("windows") => format!(
                "& ([scriptblock]::Create((irm https://orchbee.com/install.ps1))) -Version {version}"
            ),
            Some("macos" | "darwin" | "linux") => {
                format!("curl -fsSL https://orchbee.com/install.sh | sh -s -- --version {version}")
            }
            _ => {
                return vec![match self {
                    Self::EnUs => {
                        format!("Install Orchbee {version} on {label} yourself, from orchbee.com.")
                    }
                    Self::ZhCn => {
                        format!("请自己在 {label} 上安装 Orchbee {version}，见 orchbee.com。")
                    }
                }];
            }
        };
        let shell = platform == Some("windows");
        vec![
            match (self, shell) {
                (Self::EnUs, true) => {
                    format!("Install it on {label} yourself, in PowerShell there:")
                }
                (Self::EnUs, false) => {
                    format!("Install it on {label} yourself, in a terminal there:")
                }
                (Self::ZhCn, true) => format!("请自己在 {label} 的 PowerShell 里安装："),
                (Self::ZhCn, false) => format!("请自己在 {label} 的终端里安装："),
            },
            format!("  {command}"),
        ]
    }

    /// Why the install the person asked for failed.
    const fn install_failed(self, failure: InstallFailure) -> &'static str {
        match (self, failure) {
            (Self::EnUs, InstallFailure::VerificationFailed) => {
                "The install failed: the files that arrived didn't match the signed list."
            }
            (Self::ZhCn, InstallFailure::VerificationFailed) => {
                "安装失败：收到的文件与签名的清单不符。"
            }
            (Self::EnUs, InstallFailure::PlatformMismatch) => {
                "The install failed: this computer has no Orchbee for that system."
            }
            (Self::ZhCn, InstallFailure::PlatformMismatch) => {
                "安装失败：这台电脑没有适用于那台机器系统的 Orchbee。"
            }
            (Self::EnUs, InstallFailure::ForeignArchitecture) => {
                "The install failed: Orchbee there is for another processor type."
            }
            (Self::ZhCn, InstallFailure::ForeignArchitecture) => {
                "安装失败：那里的 Orchbee 适用于另一种处理器。"
            }
            (Self::EnUs, InstallFailure::StoreUnwritable) => {
                "The install failed: Orchbee's folder there can't be written."
            }
            (Self::ZhCn, InstallFailure::StoreUnwritable) => {
                "安装失败：无法写入那里的 Orchbee 文件夹。"
            }
            (Self::EnUs, InstallFailure::DiskFull) => "The install failed: the disk there is full.",
            (Self::ZhCn, InstallFailure::DiskFull) => "安装失败：那里的磁盘已满。",
            (Self::EnUs, InstallFailure::InUse) => {
                "The install failed: another build of this version runs there. Quit it first."
            }
            (Self::ZhCn, InstallFailure::InUse) => {
                "安装失败：那里正在运行这个版本的另一个构建，请先退出它。"
            }
            (Self::EnUs, InstallFailure::Unknown) => {
                "The install may not have finished. Connect again to find out."
            }
            (Self::ZhCn, InstallFailure::Unknown) => "安装可能没有完成，请再连接一次查看。",
            (Self::EnUs, InstallFailure::Offline) => "The install failed: the download failed.",
            (Self::ZhCn, InstallFailure::Offline) => "安装失败：下载失败。",
            (Self::EnUs, InstallFailure::NoRelease) => {
                "The install failed: there is no Orchbee of this version for that system."
            }
            (Self::ZhCn, InstallFailure::NoRelease) => {
                "安装失败：没有适用于那个系统的这个版本的 Orchbee。"
            }
            (Self::EnUs, InstallFailure::Downgrade) => {
                "The install failed: that machine runs a newer Orchbee. Update this computer first."
            }
            (Self::ZhCn, InstallFailure::Downgrade) => {
                "安装失败：那台机器运行着更新的 Orchbee，请先更新本机。"
            }
            (Self::EnUs, InstallFailure::Busy) => {
                "The install didn't start: another install is under way there. Try again soon."
            }
            (Self::ZhCn, InstallFailure::Busy) => {
                "安装未开始：那里正有另一个安装在进行，请稍后再试。"
            }
            (Self::EnUs, InstallFailure::Failed) => "The install failed.",
            (Self::ZhCn, InstallFailure::Failed) => "安装失败。",
        }
    }
}

/// The bytes of a megabyte, as a copy's sizes are shown: what is copied rounds down and what the
/// copy takes rounds up, so a copy reads complete only once it is.
const MEGABYTE: u64 = 1_000_000;

/// The name of a remote system token, as the launch script reports it.
fn system(platform: &str) -> String {
    match platform {
        "windows" => "Windows".to_owned(),
        "macos" | "darwin" => "macOS".to_owned(),
        "linux" => "Linux".to_owned(),
        other => sanitize_terminal_text(other).into_owned(),
    }
}

/// How to install the OpenSSH client on this computer's system.
const fn install_ssh_en() -> &'static str {
    if cfg!(windows) {
        "Install OpenSSH Client in Settings > System > Optional features."
    } else if cfg!(target_os = "macos") {
        "macOS includes OpenSSH; Orchbee runs /usr/bin/ssh, so check that it is there."
    } else {
        "Install the openssh-client package with your package manager."
    }
}

const fn install_ssh_zh() -> &'static str {
    if cfg!(windows) {
        "在「设置 > 系统 > 可选功能」中安装 OpenSSH 客户端。"
    } else if cfg!(target_os = "macos") {
        "macOS 自带 OpenSSH；Orchbee 运行 /usr/bin/ssh，请确认它存在。"
    } else {
        "用系统的包管理器安装 openssh-client。"
    }
}

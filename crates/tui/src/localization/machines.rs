//! Localized machine and sidebar descriptions; navigation/filter/drop owners select the facts.

use super::Locale;
use crate::machine_overview::{Blocked, CarryingSession, HubStatus};
use crate::terminal_text::sanitize_terminal_text;
/// Description of one sidebar command selected by its navigation owner.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum SidebarActionLabel {
    MoveUp,
    MoveDown,
    NewWorkspace,
    Search,
    Previous,
    Next,
    First,
    Last,
    Expand,
    Collapse,
    Activate,
    OpenMenu,
    Exit,
}

/// Geometric drop description selected after the owning sidebar validates its candidate.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum SidebarPlacementLabel {
    Before,
    After,
    Into,
    End,
}

impl Locale {
    /// The bottom drop target of a Project drag; a Workspace drag has none.
    pub(crate) const fn sidebar_drop_zone(self) -> &'static str {
        match self {
            Self::EnUs => "End of projects",
            Self::ZhCn => "项目列表末尾",
        }
    }
    pub(crate) fn sidebar_reorder_hint(
        self,
        workspace: bool,
        destination: Option<(SidebarPlacementLabel, &str)>,
    ) -> String {
        use SidebarPlacementLabel::*;
        let Some((placement, label)) = destination else {
            return match (self, workspace) {
                (Self::EnUs, true) => "Drag to a row · Esc cancel".to_owned(),
                (Self::ZhCn, true) => "拖到目标行 · Esc 取消".to_owned(),
                (Self::EnUs, false) => {
                    "Drag to a row or the bottom drop area · Esc cancel".to_owned()
                }
                (Self::ZhCn, false) => "拖到目标行或底部放置区 · Esc 取消".to_owned(),
            };
        };
        match (self, placement) {
            (Self::EnUs, Before) => format!("Release to place before {label} · Esc cancel"),
            (Self::EnUs, After) => format!("Release to place after {label} · Esc cancel"),
            (Self::EnUs, Into) => format!("Release to move into {label} · Esc cancel"),
            (Self::EnUs, End) => "Release to place at end of Projects · Esc cancel".to_owned(),
            (Self::ZhCn, Before) => format!("释放后放到「{label}」前面 · Esc 取消"),
            (Self::ZhCn, After) => format!("释放后放到「{label}」后面 · Esc 取消"),
            (Self::ZhCn, Into) => format!("释放后移入「{label}」 · Esc 取消"),
            (Self::ZhCn, End) => "释放后放到项目列表末尾 · Esc 取消".to_owned(),
        }
    }

    pub(crate) fn sidebar_navigation_action(
        self,
        action: impl Into<SidebarActionLabel>,
    ) -> &'static str {
        use SidebarActionLabel as SidebarCommand;
        match (self, action.into()) {
            (Self::EnUs, SidebarCommand::NewWorkspace) => "New workspace",
            (Self::ZhCn, SidebarCommand::NewWorkspace) => "新建工作区",
            (Self::EnUs, SidebarCommand::Search) => "Search",
            (Self::ZhCn, SidebarCommand::Search) => "搜索",
            (Self::EnUs, SidebarCommand::MoveUp) => "Move row up",
            (Self::ZhCn, SidebarCommand::MoveUp) => "上移当前项",
            (Self::EnUs, SidebarCommand::MoveDown) => "Move row down",
            (Self::ZhCn, SidebarCommand::MoveDown) => "下移当前项",
            (Self::EnUs, SidebarCommand::Previous) => "Previous row",
            (Self::ZhCn, SidebarCommand::Previous) => "上一行",
            (Self::EnUs, SidebarCommand::Next) => "Next row",
            (Self::ZhCn, SidebarCommand::Next) => "下一行",
            (Self::EnUs, SidebarCommand::First) => "First row",
            (Self::ZhCn, SidebarCommand::First) => "首行",
            (Self::EnUs, SidebarCommand::Last) => "Last row",
            (Self::ZhCn, SidebarCommand::Last) => "末行",
            (Self::EnUs, SidebarCommand::Expand) => "Expand / child",
            (Self::ZhCn, SidebarCommand::Expand) => "展开／子项",
            (Self::EnUs, SidebarCommand::Collapse) => "Collapse / parent",
            (Self::ZhCn, SidebarCommand::Collapse) => "收起／父项",
            (Self::EnUs, SidebarCommand::Activate) => "Open / expand",
            (Self::ZhCn, SidebarCommand::Activate) => "打开／展开",
            (Self::EnUs, SidebarCommand::OpenMenu) => "Row menu",
            (Self::ZhCn, SidebarCommand::OpenMenu) => "行菜单",
            (Self::EnUs, SidebarCommand::Exit) => "Return to terminal",
            (Self::ZhCn, SidebarCommand::Exit) => "返回终端",
        }
    }
    pub fn machine_picker_text(self, key: &str) -> &'static str {
        match (self, key) {
            (Self::EnUs, "sidebar-navigation") => "Sidebar",
            (Self::ZhCn, "sidebar-navigation") => "边栏",
            (Self::EnUs, "local") => "Local",
            (Self::ZhCn, "local") => "本地",
            (Self::EnUs, "current") => "Current",
            (Self::ZhCn, "current") => "当前",
            // A remote row's one word: the hub's state of the Machine, the same in every interface.
            (Self::EnUs, "disabled") => "Disabled",
            (Self::ZhCn, "disabled") => "已停用",
            (Self::EnUs, "unsupported") => "Unsupported",
            (Self::ZhCn, "unsupported") => "不支持",
            (Self::EnUs, "opening") => "Connecting",
            (Self::ZhCn, "opening") => "连接中",
            (Self::EnUs, "online") => "Online",
            (Self::ZhCn, "online") => "在线",
            (Self::EnUs, "reconnecting") => "Reconnecting",
            (Self::ZhCn, "reconnecting") => "重连中",
            (Self::EnUs, "offline") => "Offline",
            (Self::ZhCn, "offline") => "离线",
            (Self::EnUs, "needs-login") => "Needs login",
            (Self::ZhCn, "needs-login") => "需要登录",
            (Self::EnUs, "unresponsive") => "Unresponsive",
            (Self::ZhCn, "unresponsive") => "无响应",
            (Self::EnUs, "untrusted") => "Untrusted",
            (Self::ZhCn, "untrusted") => "未信任",
            (Self::EnUs, "not-installed") => "Not installed",
            (Self::ZhCn, "not-installed") => "未安装",
            (Self::EnUs, "installing") => "Installing",
            (Self::ZhCn, "installing") => "安装中",
            (Self::EnUs, "needs-update") => "Needs update",
            (Self::ZhCn, "needs-update") => "需更新",
            (Self::EnUs, "local-needs-update") => "Local outdated",
            (Self::ZhCn, "local-needs-update") => "本机需更新",
            (Self::EnUs, "login-failed") => "Login failed",
            (Self::ZhCn, "login-failed") => "登录失败",
            (Self::EnUs, "key-changed") => "Key changed",
            (Self::ZhCn, "key-changed") => "密钥已变",
            (Self::EnUs, "incompatible") => "Incompatible",
            (Self::ZhCn, "incompatible") => "不兼容",
            (Self::EnUs, "unknown") => "Unknown",
            (Self::ZhCn, "unknown") => "未知",
            (Self::EnUs, "hub-unavailable") => "Unavailable",
            (Self::ZhCn, "hub-unavailable") => "不可用",
            // An Orchbee running as administrator keeps the machine connections: nothing changes
            // until it closes.
            (Self::EnUs, "hub-elevated") => "Blocked",
            (Self::ZhCn, "hub-elevated") => "被阻止",
            (Self::EnUs, "hub-stopped") => "Stopped",
            (Self::ZhCn, "hub-stopped") => "已停止",
            // A Workspace row whose machine is disconnected, in place of its changes.
            (Self::EnUs, "disconnected") => "Disconnected",
            (Self::ZhCn, "disconnected") => "已断开",
            // A Workspace row whose last checkpoint outlived its source.
            (Self::EnUs, "stale") => "Stale",
            (Self::ZhCn, "stale") => "状态已过期",
            (Self::EnUs, "capture-hint") => "Esc Close · ↑/↓ Choose · Enter Open · Tab Mode",
            (Self::ZhCn, "capture-hint") => "Esc 关闭 · ↑/↓ 选择 · Enter 打开 · 标签页切换",
            (Self::EnUs, "capture-short-hint") => "Esc Close",
            (Self::ZhCn, "capture-short-hint") => "Esc 关闭",
            (Self::EnUs, "picker-close-hint") => "Close",
            (Self::ZhCn, "picker-close-hint") => "关闭",
            (Self::EnUs, "picker-choose-hint") => "Choose",
            (Self::ZhCn, "picker-choose-hint") => "选择",
            (Self::EnUs, "picker-open-hint") => "Open",
            (Self::ZhCn, "picker-open-hint") => "打开",
            (Self::EnUs, "machines-mode") => "Machines",
            (Self::ZhCn, "machines-mode") => "机器",
            (Self::EnUs, "sidebar-create") => "Create",
            (Self::ZhCn, "sidebar-create") => "新建",
            (Self::EnUs, "sidebar-recents") => "Workspaces",
            (Self::ZhCn, "sidebar-recents") => "工作区",
            (Self::EnUs, "agent-sidebar-open") => "Filter",
            (Self::ZhCn, "agent-sidebar-open") => "筛选",
            (Self::EnUs, "no-agents") => "No agents",
            (Self::ZhCn, "no-agents") => "暂无 Agent",
            (Self::EnUs, "agents-no-matches") => "No matching agents",
            (Self::ZhCn, "agents-no-matches") => "暂无匹配的 Agent",
            (Self::EnUs, "agent-done") => "Done",
            (Self::ZhCn, "agent-done") => "完成",
            (Self::EnUs, "agent-error") => "Failed",
            (Self::ZhCn, "agent-error") => "失败",
            (Self::EnUs, "agents-loading") => "Reading agents",
            (Self::ZhCn, "agents-loading") => "读取 Agent 中",
            (Self::EnUs, "agents-unavailable") => "Agents unavailable",
            (Self::ZhCn, "agents-unavailable") => "Agent 不可用",
            (Self::EnUs, "agent-idle") => "Ready",
            (Self::ZhCn, "agent-idle") => "就绪",
            (Self::EnUs, "agent-working") => "Working",
            (Self::ZhCn, "agent-working") => "运行中",
            (Self::EnUs, "agent-starting") => "Starting",
            (Self::ZhCn, "agent-starting") => "启动中",
            (Self::EnUs, "agent-blocked") => "Needs attention",
            (Self::ZhCn, "agent-blocked") => "需要处理",
            (Self::EnUs, "agent-unknown") => "Status unknown",
            (Self::ZhCn, "agent-unknown") => "状态未知",
            (Self::EnUs, "connecting") => {
                "Switching… Esc cancels selection; background discovery continues."
            }
            (Self::ZhCn, "connecting") => "正在切换… Esc 取消选机，后台发现继续。",
            (Self::EnUs, "catalog") => "Machine catalog unavailable. Local remains available.",
            (Self::ZhCn, "catalog") => "机器目录不可用，仍可选择本地。",
            (Self::EnUs, "hub") => "Machine connections are unavailable. Local remains available.",
            (Self::ZhCn, "hub") => "机器连接不可用，仍可使用本地。",
            (Self::EnUs, "hub-message-stopped") => {
                "Machine connections stopped. Choose a machine to start them."
            }
            (Self::ZhCn, "hub-message-stopped") => "机器连接已停止，选择机器即可重新开始。",
            (Self::EnUs, "hub-message-blocked") => {
                "Machine connections cannot start; the machine's details say why."
            }
            (Self::ZhCn, "hub-message-blocked") => "机器连接无法开始，原因见机器详情。",
            (Self::EnUs, "hub-message-carrying") => {
                "Another Session still runs an older Orchbee and keeps the machine\nconnections. Once it updates, machines connect here by themselves."
            }
            (Self::ZhCn, "hub-message-carrying") => {
                "另一个会话仍在运行较旧的 Orchbee，并占用着机器连接。\n它更新后，机器会自动连接到这里。"
            }
            (Self::EnUs, "hub-message-elevated") => {
                "An Orchbee running as administrator on this computer keeps the\nmachine connections. Close it, and machines reconnect by themselves."
            }
            (Self::ZhCn, "hub-message-elevated") => {
                "本机上一个以管理员身份运行的 Orchbee 占用着机器连接。\n关闭它后，机器会自动重新连接。"
            }
            (Self::EnUs, "failed") => {
                "Connection failed. Check SSH readiness, then choose to retry."
            }
            (Self::ZhCn, "failed") => "连接失败。请检查 SSH 就绪状态，然后重新选择以重试。",
            (Self::EnUs, "login-failed-message") => {
                "Login failed. Choose the machine to try again."
            }
            (Self::ZhCn, "login-failed-message") => "登录失败。重新选择这台机器可再试一次。",
            (Self::EnUs, "login-key-changed-message") => {
                "The host key changed. The machine's details say how to resolve it."
            }
            (Self::ZhCn, "login-key-changed-message") => "主机密钥已变。处理方法见机器详情。",
            (Self::EnUs, "login-unanswered-message") => {
                "The login was not completed. Choose the machine to log in."
            }
            (Self::ZhCn, "login-unanswered-message") => "登录未完成。重新选择这台机器即可登录。",
            (_, "login-undelivered") => self.machine_answer_undelivered(false),
            (Self::EnUs, "removed") => {
                "Machine removed or disabled. Choose Local or another machine."
            }
            (Self::ZhCn, "removed") => "机器已删除或停用，请选择本地或其他机器。",
            // Refusals name the side that must change; each line fits the 70-column picker.
            (Self::EnUs, "refused-environment") => {
                "The remote Orchbee belongs to another environment.\nUse release on both, or builds from the same checkout path."
            }
            (Self::ZhCn, "refused-environment") => {
                "远端 Orchbee 属于另一个环境。\n请两端都用正式版，或都用同一检出路径的构建。"
            }
            (Self::EnUs, "refused-client-old") => {
                "This Orchbee is too old for the remote Session.\nUpdate Orchbee on this computer, then choose to retry."
            }
            (Self::ZhCn, "refused-client-old") => {
                "本机 Orchbee 版本过旧，远端会话不接受。\n请更新本机的 Orchbee，然后重新选择以重试。"
            }
            (Self::EnUs, "refused-session-old") => {
                "The remote Session is too old for this Orchbee.\nUpdate Orchbee there, then run `orchbee server stop` there."
            }
            (Self::ZhCn, "refused-session-old") => {
                "远端会话版本过旧，无法与本机 Orchbee 配合。\n请在远端更新 Orchbee，再运行 `orchbee server stop`。"
            }
            (Self::EnUs, "refused-build") => {
                "The remote Session runs a different development build.\nStop it there with `orchbee server stop`, then retry."
            }
            (Self::ZhCn, "refused-build") => {
                "远端会话运行的是另一个开发构建。\n请在远端运行 `orchbee server stop` 停止它，然后重试。"
            }
            _ => "",
        }
    }

    /// Why an older Session keeps the machine connections, naming it where the check could, and how
    /// that Session updates: a newer Orchbee that switches to it moves it onto its own version.
    fn machine_hub_carrying(self, version: &str, session: &CarryingSession) -> String {
        let version = sanitize_terminal_text(version);
        let named = |name: &str, label: &Option<String>| match label {
            Some(label) => sanitize_terminal_text(label).into_owned(),
            None if name.eq_ignore_ascii_case("default") => {
                self.sessions_default_label().to_owned()
            }
            None => sanitize_terminal_text(name).into_owned(),
        };
        match (self, session) {
            (Self::EnUs, CarryingSession::Other { name, label }) => format!(
                "The Session “{}” still runs Orchbee {version}\nand keeps the machine connections. Once it updates,\nmachines connect here by themselves. Switching to it updates it.",
                named(name, label)
            ),
            (Self::ZhCn, CarryingSession::Other { name, label }) => format!(
                "会话「{}」仍在运行 Orchbee {version}，\n并占用着机器连接。它更新后，机器会自动连接到这里。\n切换到该会话即可更新它。",
                named(name, label)
            ),
            (Self::EnUs, CarryingSession::This) => format!(
                "This Session still runs Orchbee {version}\nand keeps the machine connections. Once it updates,\nmachines connect here by themselves."
            ),
            (Self::ZhCn, CarryingSession::This) => format!(
                "这个会话仍在运行 Orchbee {version}，\n并占用着机器连接。它更新后，机器会自动连接到这里。"
            ),
            (Self::EnUs, CarryingSession::Unnamed) => format!(
                "Another Session still runs Orchbee {version}\nand keeps the machine connections. Once it updates,\nmachines connect here by themselves.\nSwitching to an older Session updates it."
            ),
            (Self::ZhCn, CarryingSession::Unnamed) => format!(
                "另一个会话仍在运行 Orchbee {version}，\n并占用着机器连接。它更新后，机器会自动连接到这里。\n切换到较旧的会话即可更新它。"
            ),
        }
    }

    /// The selected row's explanation while no hub state holds: what happened and what the person
    /// can do. Each line fits the 70-column picker; the row itself shows one word.
    pub(crate) fn machine_hub_detail(self, status: &HubStatus) -> Option<String> {
        let text = match (self, status) {
            (_, HubStatus::Unknown) => return None,
            (Self::EnUs, HubStatus::Stopped) => {
                "Machine connections were stopped.\nChoosing this machine starts them again.".into()
            }
            (Self::ZhCn, HubStatus::Stopped) => "机器连接已被停止。\n选择这台机器会重新开始。".into(),
            (Self::EnUs, HubStatus::Unavailable) => {
                "Machine connections could not start.\nOrchbee tries again by itself.".into()
            }
            (Self::ZhCn, HubStatus::Unavailable) => {
                "机器连接未能开始。\nOrchbee 会自动重试。".into()
            }
            (Self::EnUs, HubStatus::Blocked(Blocked::Held { version })) => format!(
                "Orchbee {version} runs machine connections here.\nUpdate this Orchbee to {version} to connect machines."
            ),
            (Self::ZhCn, HubStatus::Blocked(Blocked::Held { version })) => format!(
                "机器连接由 Orchbee {version} 运行。\n将此 Orchbee 更新到 {version} 后，这里才能连接机器。"
            ),
            (Self::EnUs, HubStatus::Blocked(Blocked::Asking { version })) => format!(
                "Orchbee {version} is waiting for a sign-in answer.\nAnswer or cancel it in Orchbee {version}; machines then connect."
            ),
            (Self::ZhCn, HubStatus::Blocked(Blocked::Asking { version })) => format!(
                "Orchbee {version} 正在等待登录回答。\n在 Orchbee {version} 中回答或取消后，这里即可连接机器。"
            ),
            (_, HubStatus::Blocked(Blocked::Carrying { version, session })) => {
                self.machine_hub_carrying(version, session)
            }
            (Self::EnUs, HubStatus::Blocked(Blocked::Environment { environment })) => format!(
                "Orchbee of another environment holds machine connections:\n{environment}. Close it to connect machines here."
            ),
            (Self::ZhCn, HubStatus::Blocked(Blocked::Environment { environment })) => format!(
                "另一个环境的 Orchbee 占用着机器连接：\n{environment}。关闭它后，这里才能连接机器。"
            ),
            (Self::EnUs, HubStatus::Blocked(Blocked::Denied)) => {
                "Another user's Orchbee holds machine connections here.\nMachines cannot connect here until it closes."
                    .into()
            }
            (Self::ZhCn, HubStatus::Blocked(Blocked::Denied)) => {
                "另一个用户的 Orchbee 占用着这里的机器连接。\n它关闭之前，这里无法连接机器。".into()
            }
            (Self::EnUs, HubStatus::Blocked(Blocked::Elevated)) => {
                "An Orchbee running as administrator on this computer, such as one\nopened over SSH or in an administrator terminal, keeps the machine\nconnections. Close it, and machines reconnect by themselves."
                    .into()
            }
            (Self::ZhCn, HubStatus::Blocked(Blocked::Elevated)) => {
                "本机上一个以管理员身份运行的 Orchbee\n（例如通过 SSH 或在管理员终端中打开的）占用着机器连接。\n关闭它后，机器会自动重新连接。"
                    .into()
            }
            (Self::EnUs, HubStatus::Blocked(Blocked::Protocol)) => {
                "Machine connections answered outside the protocol.\nChoose this machine to try again."
                    .into()
            }
            (Self::ZhCn, HubStatus::Blocked(Blocked::Protocol)) => {
                "机器连接的应答不符合协议。\n选择这台机器可再试一次。".into()
            }
            (Self::EnUs, HubStatus::Blocked(Blocked::DataRoot)) => {
                "The Orchbee data folder is unavailable.\nCheck it, then choose this machine again."
                    .into()
            }
            (Self::ZhCn, HubStatus::Blocked(Blocked::DataRoot)) => {
                "Orchbee 数据目录不可用。\n检查后，再选择这台机器。".into()
            }
        };
        Some(text)
    }
}

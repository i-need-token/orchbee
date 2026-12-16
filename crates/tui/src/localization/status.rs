//! Raw status-line copy. Binding owners provide separately formatted effective key labels.

use super::Locale;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct StatusText {
    pub(crate) prefix: &'static str,
    pub(crate) pointer_released: &'static str,
    pub(crate) zoomed: &'static str,
    pub(crate) area_maximized: &'static str,
    pub(crate) navigator: &'static str,
    pub(crate) sidebar: &'static str,
    pub(crate) focus_sidebar: &'static str,
    pub(crate) directory_missing: &'static str,
    pub(crate) disconnected: &'static str,
    /// The Server is replacing a lost Worker, or reaching a machine's node again.
    pub(crate) reconnecting: &'static str,
    /// A person disconnected the focused terminal's machine.
    pub(crate) machine_disconnected: &'static str,
    /// The Server gave up replacing a lost Worker, or reaching a machine's node.
    pub(crate) cant_reconnect: &'static str,
    /// Orchbee is being installed on the focused terminal's machine.
    pub(crate) updating_machine: &'static str,
    /// The focused terminal's machine runs an older Orchbee that nothing installs by itself.
    pub(crate) machine_needs_update: &'static str,
    /// The focused terminal's machine runs a newer Orchbee than this computer.
    pub(crate) local_needs_update: &'static str,
    /// An older Session keeps the machine connections of the focused terminal's machine.
    pub(crate) waiting_for_session: &'static str,
    /// An Orchbee running as administrator keeps the machine connections of the focused
    /// terminal's machine.
    pub(crate) hub_elevated: &'static str,
    pub(crate) terminal_exited: &'static str,
    pub(crate) resize_pending: &'static str,
    pub(crate) divider: &'static str,
    pub(crate) release_to_apply: &'static str,
    pub(crate) actions: &'static str,
    pub(crate) exit: &'static str,
    pub(crate) detach: &'static str,
    pub(crate) cancel: &'static str,
    pub(crate) restore: &'static str,
    /// Restores a maximized Panel: the Restore of Maximize / Restore.
    pub(crate) zoom_restore: &'static str,
    pub(crate) create_tab: &'static str,
    pub(crate) start_agent: &'static str,
    pub(crate) split: &'static str,
    pub(crate) create_workspace: &'static str,
    pub(crate) refresh: &'static str,
    pub(crate) check_again: &'static str,
    pub(crate) take_control: &'static str,
    pub(crate) retry_rename: &'static str,
    pub(crate) switch_panel: &'static str,
}

const EN_US: StatusText = StatusText {
    prefix: "PREFIX",
    pointer_released: "Mouse released",
    zoomed: "Maximized",
    area_maximized: "Area maximized",
    navigator: "Navigator",
    sidebar: "Sidebar",
    focus_sidebar: "sidebar",
    directory_missing: "Directory missing",
    disconnected: "Disconnected",
    reconnecting: "Reconnecting…",
    machine_disconnected: "Machine disconnected",
    cant_reconnect: "Can't reconnect",
    updating_machine: "Updating machine…",
    machine_needs_update: "Machine needs update",
    local_needs_update: "This computer needs update",
    waiting_for_session: "Waiting for another Session",
    hub_elevated: "Blocked by admin Orchbee",
    terminal_exited: "Terminal exited",
    resize_pending: "Resizing",
    divider: "Divider",
    release_to_apply: "release to apply",
    actions: "actions",
    exit: "exit",
    detach: "detach",
    cancel: "cancel",
    restore: "restore",
    zoom_restore: "restore",
    create_tab: "create Tab",
    start_agent: "start Agent",
    split: "split",
    create_workspace: "new Workspace",
    refresh: "refresh",
    check_again: "check again",
    take_control: "type here",
    retry_rename: "rename again",
    switch_panel: "switch",
};

const ZH_CN: StatusText = StatusText {
    prefix: "前缀",
    pointer_released: "鼠标已释放",
    zoomed: "已最大化",
    area_maximized: "区域已最大化",
    navigator: "导航器",
    sidebar: "边栏",
    focus_sidebar: "边栏",
    directory_missing: "目录不存在",
    disconnected: "已断开",
    reconnecting: "正在重新连接…",
    machine_disconnected: "机器已断开",
    cant_reconnect: "无法重新连接",
    updating_machine: "正在更新机器…",
    machine_needs_update: "机器需要更新",
    local_needs_update: "本机需要更新",
    waiting_for_session: "正在等待另一个会话",
    hub_elevated: "被管理员身份的 Orchbee 阻止",
    terminal_exited: "终端已退出",
    resize_pending: "正在调整",
    divider: "分隔线",
    release_to_apply: "松手应用",
    actions: "操作",
    exit: "退出",
    detach: "分离",
    cancel: "取消",
    restore: "恢复",
    zoom_restore: "还原",
    create_tab: "创建标签页",
    start_agent: "启动 Agent",
    split: "拆分",
    create_workspace: "新建工作区",
    refresh: "刷新",
    check_again: "再次查询",
    take_control: "在这里输入",
    retry_rename: "再次重命名",
    switch_panel: "切换",
};

impl Locale {
    pub(crate) const fn status(self) -> StatusText {
        match self {
            Self::EnUs => EN_US,
            Self::ZhCn => ZH_CN,
        }
    }

    /// Every connecting status, whatever it waits for.
    pub(crate) const fn connecting_status(self) -> &'static str {
        match self {
            Self::EnUs => "Connecting",
            Self::ZhCn => "连接中",
        }
    }

    /// What a pane shows while the Server had no room for its viewer. It comes back by itself once
    /// room frees up, so it asks nothing of the person.
    pub(crate) const fn not_shown_live(self) -> &'static str {
        match self {
            Self::EnUs => {
                "Not shown live: Orchbee's windows show too many terminals at once. It shows \
                 here again by itself once fewer are shown."
            }
            Self::ZhCn => {
                "未实时显示：Orchbee 各窗口同时显示的终端太多。少显示几个后，它会自动重新显示在这里。"
            }
        }
    }

    /// The one sentence for an action whose result is not known.
    pub(crate) const fn outcome_unknown(self) -> &'static str {
        match self {
            Self::EnUs => "Not sure it finished. Check, then try again.",
            Self::ZhCn => "不确定是否完成，请先看一下再重试。",
        }
    }

    /// The one sentence for terminal input that did not reach the terminal.
    pub(crate) const fn terminal_input_not_sent(self) -> &'static str {
        match self {
            Self::EnUs => "Couldn't send the input.",
            Self::ZhCn => "没能发送输入。",
        }
    }

    /// Names the shown Panel's position while a split Tab shows it alone.
    pub(crate) fn panel_position(self, position: usize, total: usize) -> String {
        match self {
            Self::EnUs => format!("Panel {position}/{total}"),
            Self::ZhCn => format!("面板 {position}/{total}"),
        }
    }
}

/// A lasting state the floating status names in a word or two beside the action that fixes it.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum PersistentStatus {
    DirectoryMissing,
    /// The focused Panel is held by a restore whose saved directory was unavailable; its
    /// placeholder offers the actions.
    DirectoryUnavailable,
    Disconnected,
    /// The Server is replacing a lost Worker, or reaching the focused terminal's machine again.
    Reconnecting,
    /// A person disconnected the focused terminal's machine, whose node serves none of the
    /// Session's terminals.
    MachineDisconnected,
    /// The Server stopped reaching the focused terminal's machine.
    MachineGivenUp,
    /// Orchbee is being installed on the focused terminal's machine, whose node serves none of the
    /// Session's terminals.
    MachineUpdating,
    /// The focused terminal's machine runs an older Orchbee that nothing installs there by itself.
    MachineNeedsUpdate,
    /// The focused terminal's machine runs a newer Orchbee than this computer.
    LocalNeedsUpdate,
    /// An older Session keeps the machine connections, so the focused terminal's machine waits for
    /// that Session's update.
    MachineHeld,
    /// An Orchbee running as administrator keeps the machine connections, so the focused
    /// terminal's machine waits until it closes.
    MachineHubElevated,
    TerminalEnded(super::TerminalEnd),
    /// The focused Panel is held by a restore because its terminal had ended before the restart;
    /// its placeholder offers the actions.
    EndedBeforeRestart(orchbee_workbench_protocol::PresentationTerminalEnd),
}

//! The Session switcher's copy in the TUI: its menu, a row's actions, the New Session, Rename, Stop
//! and Delete dialogs, and the page a stopped Session shows.

// module-layer: values

use super::Locale;

impl Locale {
    pub(crate) const fn sessions_title(self) -> &'static str {
        match self {
            Self::EnUs => "Sessions",
            Self::ZhCn => "会话",
        }
    }

    pub(crate) const fn sessions_search(self) -> &'static str {
        match self {
            Self::EnUs => "Search: ",
            Self::ZhCn => "搜索：",
        }
    }

    pub(crate) const fn sessions_new(self) -> &'static str {
        match self {
            Self::EnUs => "New Session…",
            Self::ZhCn => "新建会话…",
        }
    }

    /// What `default` shows without a display name.
    pub const fn sessions_default_label(self) -> &'static str {
        match self {
            Self::EnUs => "Default",
            Self::ZhCn => "默认",
        }
    }

    pub(crate) const fn sessions_no_match(self) -> &'static str {
        match self {
            Self::EnUs => "No matching Sessions",
            Self::ZhCn => "没有匹配的会话",
        }
    }

    pub(crate) const fn sessions_starting(self) -> &'static str {
        match self {
            Self::EnUs => "Starting…",
            Self::ZhCn => "正在启动…",
        }
    }

    pub(crate) const fn sessions_stopped(self) -> &'static str {
        match self {
            Self::EnUs => "Stopped",
            Self::ZhCn => "已停止",
        }
    }

    pub(crate) const fn sessions_stopping(self) -> &'static str {
        match self {
            Self::EnUs => "Stopping…",
            Self::ZhCn => "正在停止…",
        }
    }

    /// The word a row shows while the TUI switches to it.
    pub(crate) const fn sessions_opening(self) -> &'static str {
        match self {
            Self::EnUs => "Opening…",
            Self::ZhCn => "正在打开…",
        }
    }

    pub(crate) const fn sessions_rename_action(self) -> &'static str {
        match self {
            Self::EnUs => "Rename…",
            Self::ZhCn => "重命名…",
        }
    }

    pub(crate) const fn sessions_stop_action(self) -> &'static str {
        match self {
            Self::EnUs => "Stop Session…",
            Self::ZhCn => "停止会话…",
        }
    }

    pub(crate) const fn sessions_delete_action(self) -> &'static str {
        match self {
            Self::EnUs => "Delete Session…",
            Self::ZhCn => "删除会话…",
        }
    }

    pub(crate) const fn sessions_delete_running(self) -> &'static str {
        match self {
            Self::EnUs => "Stop it first to delete it",
            Self::ZhCn => "先停止才能删除",
        }
    }

    pub(crate) const fn sessions_cancel(self) -> &'static str {
        match self {
            Self::EnUs => "Cancel",
            Self::ZhCn => "取消",
        }
    }

    pub(crate) const fn sessions_new_title(self) -> &'static str {
        match self {
            Self::EnUs => "New Session",
            Self::ZhCn => "新建会话",
        }
    }

    pub(crate) const fn sessions_name(self) -> &'static str {
        match self {
            Self::EnUs => "Name",
            Self::ZhCn => "名称",
        }
    }

    pub(crate) const fn sessions_name_help(self) -> &'static str {
        match self {
            Self::EnUs => "1–64 letters, digits, ., _ and -; fixed once created.",
            Self::ZhCn => "1–64 个英文字母、数字、.、_ 和 -，建好后不能改。",
        }
    }

    pub(crate) const fn sessions_label(self) -> &'static str {
        match self {
            Self::EnUs => "Display Name (optional)",
            Self::ZhCn => "显示名称（可选）",
        }
    }

    /// The New Session form's button that shows the display name's field.
    pub(crate) const fn sessions_add_label(self) -> &'static str {
        match self {
            Self::EnUs => "Add a Display Name",
            Self::ZhCn => "添加显示名称",
        }
    }

    pub(crate) const fn sessions_label_help(self) -> &'static str {
        match self {
            Self::EnUs => "The switcher shows it, in any language.",
            Self::ZhCn => "切换器里显示它，可以用中文。",
        }
    }

    pub(crate) const fn sessions_label_too_long(self) -> &'static str {
        match self {
            Self::EnUs => "Use at most 64 characters.",
            Self::ZhCn => "显示名称最多 64 个字。",
        }
    }

    pub(crate) const fn sessions_from(self) -> &'static str {
        match self {
            Self::EnUs => "Starting Point",
            Self::ZhCn => "起点",
        }
    }

    pub(crate) const fn sessions_defaults(self) -> &'static str {
        match self {
            Self::EnUs => "Defaults",
            Self::ZhCn => "默认设置",
        }
    }

    pub(crate) fn sessions_copy_of(self, session: &str) -> String {
        match self {
            Self::EnUs => format!("Copy of “{session}”"),
            Self::ZhCn => format!("复制「{session}」"),
        }
    }

    pub(crate) const fn sessions_copy_help(self) -> &'static str {
        match self {
            Self::EnUs => {
                "Copies its Agent settings and saved machines, not its Projects, Workspaces or terminals."
            }
            Self::ZhCn => "复制它的 Agent 设置和已保存的机器，不复制项目、工作区和终端。",
        }
    }

    pub(crate) const fn sessions_name_required(self) -> &'static str {
        match self {
            Self::EnUs => "Enter a name.",
            Self::ZhCn => "请输入名称。",
        }
    }

    pub(crate) const fn sessions_name_characters(self) -> &'static str {
        match self {
            Self::EnUs => "Use only letters, digits, ., _ and -. A display name can hold any text.",
            Self::ZhCn => "只能使用英文字母、数字、.、_ 和 -。中文请写在显示名称里。",
        }
    }

    pub(crate) const fn sessions_name_too_long(self) -> &'static str {
        match self {
            Self::EnUs => "Use at most 64 characters.",
            Self::ZhCn => "最多使用 64 个字符。",
        }
    }

    pub(crate) const fn sessions_name_dot(self) -> &'static str {
        match self {
            Self::EnUs => "It can’t start or end with a dot.",
            Self::ZhCn => "不能以 . 开头或结尾。",
        }
    }

    pub(crate) fn sessions_name_reserved(self, name: &str) -> String {
        match self {
            Self::EnUs => format!("{name} is reserved on Windows; choose another."),
            Self::ZhCn => format!("{name} 是 Windows 的保留名，请换一个。"),
        }
    }

    pub(crate) fn sessions_name_taken(self, name: &str) -> String {
        match self {
            Self::EnUs => format!("A Session named {name} already exists."),
            Self::ZhCn => format!("已有名为 {name} 的会话。"),
        }
    }

    pub(crate) const fn sessions_create(self) -> &'static str {
        match self {
            Self::EnUs => "Create",
            Self::ZhCn => "创建",
        }
    }

    pub(crate) const fn sessions_create_failed(self) -> &'static str {
        match self {
            Self::EnUs => "Couldn’t create the Session.",
            Self::ZhCn => "没能创建会话。",
        }
    }

    pub(crate) const fn sessions_rename_title(self) -> &'static str {
        match self {
            Self::EnUs => "Rename Session",
            Self::ZhCn => "重命名会话",
        }
    }

    pub(crate) const fn sessions_rename_field(self) -> &'static str {
        match self {
            Self::EnUs => "Display Name",
            Self::ZhCn => "显示名称",
        }
    }

    pub(crate) fn sessions_rename_help(self, shown: &str, name: &str) -> String {
        match self {
            Self::EnUs => format!("Leave it empty to show {shown}; commands still use {name}."),
            Self::ZhCn => format!("留空则显示 {shown}；命令里仍叫 {name}。"),
        }
    }

    pub(crate) const fn sessions_rename(self) -> &'static str {
        match self {
            Self::EnUs => "Rename",
            Self::ZhCn => "重命名",
        }
    }

    pub(crate) const fn sessions_rename_failed(self) -> &'static str {
        match self {
            Self::EnUs => "Couldn’t rename the Session.",
            Self::ZhCn => "没能重命名会话。",
        }
    }

    pub(crate) const fn sessions_stop_title(self) -> &'static str {
        match self {
            Self::EnUs => "Stop Session?",
            Self::ZhCn => "停止会话？",
        }
    }

    /// How many of a Session's `running` terminals a stop ends, `stopping` of them; the others
    /// run on a machine that cannot be reached.
    pub(crate) fn sessions_stop_terminals(self, stopping: u32, running: u32) -> String {
        match (self, stopping, running) {
            (Self::EnUs, _, 0) => "It has no running terminals.".into(),
            (Self::EnUs, 0, _) => "None of its terminals will stop.".into(),
            (Self::EnUs, 1, _) => "1 terminal will stop.".into(),
            (Self::EnUs, count, _) => format!("{count} terminals will stop."),
            (Self::ZhCn, _, 0) => "它没有正在运行的终端。".into(),
            (Self::ZhCn, 0, _) => "它的终端都不会停止。".into(),
            (Self::ZhCn, count, _) => format!("{count} 个终端将停止。"),
        }
    }

    /// How many of a Session's terminals run on this computer, in a stop's per-machine count.
    pub(crate) fn sessions_stop_here(self, terminals: u32) -> String {
        match (self, terminals) {
            (Self::EnUs, 1) => "This computer: 1 terminal".into(),
            (Self::EnUs, count) => format!("This computer: {count} terminals"),
            (Self::ZhCn, count) => format!("这台电脑：{count} 个终端"),
        }
    }

    /// How many of a Session's terminals run on `machine`.
    pub(crate) fn sessions_machine(self, machine: &str, terminals: u32) -> String {
        match (self, terminals) {
            (Self::EnUs, 1) => format!("{machine}: 1 terminal"),
            (Self::EnUs, count) => format!("{machine}: {count} terminals"),
            (Self::ZhCn, count) => format!("{machine}：{count} 个终端"),
        }
    }

    /// How many of a Session's terminals run on `machine`, which its node cannot reach.
    pub(crate) fn sessions_machine_unreachable(self, machine: &str, terminals: u32) -> String {
        match (self, terminals) {
            (Self::EnUs, 1) => format!("{machine}: 1 terminal, can’t be reached"),
            (Self::EnUs, count) => format!("{machine}: {count} terminals, can’t be reached"),
            (Self::ZhCn, count) => format!("{machine}：{count} 个终端，连不上"),
        }
    }

    /// What becomes of the terminals a stop cannot reach.
    pub(crate) const fn sessions_stop_unreachable(self) -> &'static str {
        match self {
            Self::EnUs => {
                "Terminals on a machine that can’t be reached keep running until this Session starts again, they’re reclaimed on that machine, or it restarts."
            }
            Self::ZhCn => {
                "连不上的机器上的终端会继续运行，直到这个会话再次启动、在那台机器上被收回，或那台机器重启。"
            }
        }
    }

    /// What a stop keeps and what it does not, one sentence each, so each fits two dialog lines.
    pub(crate) const fn sessions_stop_kept(self) -> [&'static str; 2] {
        match self {
            Self::EnUs => [
                "The layout and working directories are kept.",
                "Screen contents and the Agents’ work in progress are not kept.",
            ],
            Self::ZhCn => [
                "布局和工作目录会保存。",
                "屏幕内容和 Agent 进行中的工作不会保存。",
            ],
        }
    }

    pub(crate) const fn sessions_stop(self) -> &'static str {
        match self {
            Self::EnUs => "Stop",
            Self::ZhCn => "停止",
        }
    }

    pub(crate) fn sessions_stop_failed(self, session: &str) -> String {
        match self {
            Self::EnUs => format!("Couldn’t stop {session}."),
            Self::ZhCn => format!("没能停止 {session}。"),
        }
    }

    pub(crate) const fn sessions_delete_title(self) -> &'static str {
        match self {
            Self::EnUs => "Delete Session?",
            Self::ZhCn => "删除会话？",
        }
    }

    pub(crate) const fn sessions_delete_what(self) -> &'static str {
        match self {
            Self::EnUs => "Its Agent settings, saved machines and Workspaces will be deleted.",
            Self::ZhCn => "将删除它的 Agent 设置、已保存的机器和工作区。",
        }
    }

    /// What becomes of the terminals a stopped Session still runs on other machines once it is
    /// deleted, since a deleted Session never reaches them again; each machine's count follows.
    pub(crate) const fn sessions_delete_machines(self) -> &'static str {
        match self {
            Self::EnUs => {
                "Its terminals on other machines keep running until they’re reclaimed there or that machine restarts:"
            }
            Self::ZhCn => {
                "它在其他机器上的终端会继续运行，直到在那台机器上被收回，或那台机器重启："
            }
        }
    }

    pub(crate) const fn sessions_delete_kept(self) -> &'static str {
        match self {
            Self::EnUs => "Project folders are kept.",
            Self::ZhCn => "项目文件夹会保留。",
        }
    }

    pub(crate) const fn sessions_delete(self) -> &'static str {
        match self {
            Self::EnUs => "Delete",
            Self::ZhCn => "删除",
        }
    }

    pub(crate) fn sessions_delete_failed(self, session: &str, running: bool) -> String {
        match (self, running) {
            (Self::EnUs, true) => format!("Couldn’t delete {session}. Stop it first."),
            (Self::EnUs, false) => format!("Couldn’t delete {session}."),
            (Self::ZhCn, true) => format!("没能删除 {session}，请先停止它。"),
            (Self::ZhCn, false) => format!("没能删除 {session}。"),
        }
    }

    pub(crate) const fn sessions_unknown(self) -> &'static str {
        match self {
            Self::EnUs => "Not sure it finished. Check, then try again.",
            Self::ZhCn => "不确定是否完成，请先看一下再重试。",
        }
    }

    pub(crate) const fn sessions_stopped_title(self) -> &'static str {
        match self {
            Self::EnUs => "This Session is stopped",
            Self::ZhCn => "这个会话已停止",
        }
    }

    pub(crate) const fn sessions_stopped_body(self) -> &'static str {
        match self {
            Self::EnUs => "Start it to open its Workspaces and terminals as they were.",
            Self::ZhCn => "启动后，工作区和终端按原来的布局打开。",
        }
    }

    pub(crate) const fn sessions_start(self) -> &'static str {
        match self {
            Self::EnUs => "Start",
            Self::ZhCn => "启动",
        }
    }

    /// What the stopped page shows while Start runs.
    pub(crate) fn sessions_starting_named(self, session: &str) -> String {
        match self {
            Self::EnUs => format!("Starting “{session}”…"),
            Self::ZhCn => format!("正在启动「{session}」…"),
        }
    }
}

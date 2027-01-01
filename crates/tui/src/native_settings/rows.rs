//! The page's rows: the common settings, the launch-profile editor and About.
use super::metadata::{
    SettingAvailability, SettingControl, SettingEffect, SettingMetadata, SettingUnit,
};
use crate::localization::{Locale, Words, words};
use crate::one_time_hint::OneTimeHint;
use orchbee_color_themes::Polarity;
use orchbee_user_settings::values::UserSettingsField;
use orchbee_workbench_protocol::{
    AgentStartSelector, MAXIMUM_AGENT_ARGUMENT_INPUT_BYTES, MAXIMUM_QUOTA_RESUME_PROMPT_BYTES,
    UserSettingsValues,
};

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Row {
    Language,
    Theme,
    /// The light slot's identity; the Themes category lists its themes as [`Row::ThemeOption`].
    LightTheme,
    DarkTheme,
    TerminalTheme,
    Foreground,
    Background,
    CopyOnSelect,
    /// Where a clicked web address in a terminal opens (`terminal.open_links`), from a list.
    OpenLinks,
    /// Whether closing a Tab or Panel asks before it ends what runs there
    /// (`terminal.confirm_close`).
    ConfirmClose,
    /// Whether a restart resumes Agents and replays other terminals' output
    /// (`terminal.restore_after_restart`).
    RestoreTerminals,
    /// Where new worktrees go (`worktrees.path`), shown with an example of where it puts one.
    WorktreePath,
    /// Where a new worktree's branch starts when its create names no base (`worktrees.base`).
    WorktreeBase,
    Reminders,
    CompletionReminders,
    CompletionThreshold,
    Sound,
    Scrollback,
    /// Whether the Server downloads new versions in the background, or only checks for them
    /// (`update.automatic`).
    AutomaticUpdates,
    /// Whether the Server answers Claude Code's routine confirmations
    /// (`agents.auto_allow.claude`).
    AutoAllowClaude,
    /// Whether the Server answers Codex's routine confirmations
    /// (`agents.auto_allow.codex`).
    AutoAllowCodex,
    /// Whether the Server answers Gemini CLI's routine confirmations
    /// (`agents.auto_allow.gemini`).
    AutoAllowGemini,
    /// Whether the Server answers OpenCode's routine confirmations
    /// (`agents.auto_allow.opencode`).
    AutoAllowOpenCode,
    QuotaResumeEnabled,
    QuotaResumePrompt,
    /// Whether the limits of Agents' plans are read, asked for and shown (`agents.plan_limits`).
    PlanLimits,
    /// Whether a window asks open Agents for them by the clock
    /// (`agents.plan_limits_auto_refresh`).
    PlanLimitsAutoRefresh,
    /// Whether programs that use the Session, such as Agents, may use web pages
    /// (`agents.web_pages`).
    AgentWebPages,
    /// Opens the settings for one provider, whose name is the row's label.
    AgentLaunchProvider(AgentStartSelector),
    AgentYolo(AgentStartSelector),
    AgentArguments(AgentStartSelector),
    AgentCommand(AgentStartSelector),
    LaunchProfiles,
    /// The key pressed before a command key (`keys.prefix`).
    PrefixKey,
    /// One shipped theme of a Themes list; activating it puts it in use.
    ThemeOption(ColorTheme),
    Profile,
    ProfileName,
    CommandType,
    Executable,
    Login,
    Argument,
    ArgumentValue,
    AddArgument,
    DeleteArgument,
    SetDefault,
    AddProfile,
    DeleteProfile,
    /// Leaves a child page; leaving the launch-profile editor applies its catalog.
    Back,
    /// About: this Client's version.
    Version,
    /// About: Check for updates, or the Update control while a newer version is offered.
    Updates,
    /// About: the page this hint leads to, which its button opens.
    HintPage(OneTimeHint),
    /// Settings › Machines: opens Add Machine.
    AddMachine,
    /// Settings › Machines: filters the list, past the threshold.
    FindMachine,
    /// Settings › Machines: what this computer has free.
    ThisComputer,
    /// Settings › Machines: the saved machine at this place in the facts' order, which opens its
    /// page; its name is the machine's.
    Machine(u16),
    MachineName,
    /// The color the machine's name is shown in, from a list.
    MachineColor,
    /// Whether Orchbee keeps the machine on this computer's version, from a list; its description
    /// follows the value.
    MachineUpdates,
    MachineAddress,
    /// A machine's state, its sentence, and the one action it offers now.
    MachineStatus,
    /// What the machine has free, while it is online.
    MachineFree,
    /// Forgets the password saved for the machine.
    MachinePassword,
    /// Removes the machine's record after the Session releases it.
    MachineRemove,
    /// Settings › Machines' Lent group: the terminals one Session of another computer runs here,
    /// at this place in the facts' order; its name is that computer's and the Session's.
    Lent(u16),
}

/// Reads and writes the on/off value of a row's setting.
#[derive(Clone, Copy)]
pub(crate) struct Flag {
    pub(crate) read: fn(&UserSettingsValues) -> bool,
    pub(crate) write: fn(&mut UserSettingsValues, bool),
}

/// The [`Flag`] of one boolean field of the common values.
macro_rules! flag {
    ($field:ident) => {
        Flag {
            read: |values| values.$field,
            write: |values, on| values.$field = on,
        }
    };
}

/// How a row edits a key the common values do not carry.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum KeyControl {
    /// One line of text; an empty one restores the default.
    Text,
    /// On or off, `default` while the file sets nothing.
    Flag { default: bool },
    /// One of the row's list, whose first entry is the default.
    Choice,
}

/// What one row is: its words in both locales and, when it edits a setting, that setting.
#[derive(Clone, Copy)]
pub(crate) struct Declaration {
    name: Words,
    description: Option<Words>,
    applies: Option<Words>,
    setting: Option<SettingMetadata>,
    flag: Option<Flag>,
    key: Option<(&'static str, KeyControl)>,
}

/// A change that reaches terminals opened after it.
const NEW_TERMINALS: Words = words("new terminals", "新终端生效");

const fn row(en_us: &'static str, zh_cn: &'static str) -> Declaration {
    Declaration {
        name: words(en_us, zh_cn),
        description: None,
        applies: None,
        setting: None,
        flag: None,
        key: None,
    }
}

impl Declaration {
    /// The line under the row's name.
    const fn described(mut self, en_us: &'static str, zh_cn: &'static str) -> Self {
        self.description = Some(words(en_us, zh_cn));
        self
    }

    /// When a change takes effect, shown after the name of a row that does not apply at once.
    const fn applies(mut self, when: Words) -> Self {
        self.applies = Some(when);
        self
    }

    /// The common setting the row edits, available always unless [`Self::when`] says otherwise.
    const fn setting(
        mut self,
        key: UserSettingsField,
        control: SettingControl,
        effect: SettingEffect,
    ) -> Self {
        self.setting = Some(SettingMetadata {
            key,
            control,
            availability: SettingAvailability::Always,
            effect,
        });
        self
    }

    const fn when(mut self, availability: SettingAvailability) -> Self {
        if let Some(setting) = &mut self.setting {
            setting.availability = availability;
        }
        self
    }

    /// An on/off setting; the flag is all the page needs to show, read and flip it.
    const fn flag(self, key: UserSettingsField, effect: SettingEffect, flag: Flag) -> Self {
        let mut declared = self.setting(key, SettingControl::Boolean, effect);
        declared.flag = Some(flag);
        declared
    }

    /// The one key the row edits, for a key the common values do not carry, and how.
    const fn key(mut self, key: &'static str, control: KeyControl) -> Self {
        self.key = Some((key, control));
        self
    }
}

impl Row {
    /// The one declaration of a row. A new row is a variant above, its arm here, and its place
    /// in a group's list in `catalog`.
    fn declaration(self) -> Declaration {
        use SettingAvailability as A;
        use SettingControl as C;
        use SettingEffect as E;
        use UserSettingsField as F;
        match self {
            // A theme line carries its list's words and edits through the list, not as a setting.
            Self::ThemeOption(_) => Declaration {
                setting: None,
                ..self.setting_row().declaration()
            },
            // The language and automatic updates belong to the computer, so their lines say they
            // reach every Session; every other row edits the Session on screen.
            Self::Language => row("Language", "语言")
                .described(
                    "Menus and messages in all Sessions.",
                    "菜单和提示的语言，对所有会话生效。",
                )
                .setting(F::Locale, C::FiniteChoice, E::CurrentApplication),
            Self::Theme => row("Application theme", "应用主题")
                .described(
                    "Light, dark, or follow the system. Pick each theme under Themes.",
                    "浅色、深色或跟随系统。浅色和深色各用哪套主题，在“主题”里选。",
                )
                .setting(F::ApplicationTheme, C::FiniteChoice, E::CurrentApplication),
            Self::LightTheme => row("Light theme", "浅色主题")
                .described(
                    "Colors for the interface and terminals when the appearance is light.",
                    "外观为浅色时，界面和终端使用的配色。",
                )
                .setting(F::LightTheme, C::FiniteChoice, E::CurrentApplication)
                .when(A::NamedThemes),
            Self::DarkTheme => row("Dark theme", "深色主题")
                .described(
                    "Colors for the interface and terminals when the appearance is dark.",
                    "外观为深色时，界面和终端使用的配色。",
                )
                .setting(F::DarkTheme, C::FiniteChoice, E::CurrentApplication)
                .when(A::NamedThemes),
            Self::TerminalTheme => row("Terminal colors", "终端配色")
                .described(
                    "Default text and background in terminals; program colors are kept.",
                    "终端默认的文字和背景颜色；程序自己指定的颜色不变。",
                )
                .setting(
                    F::TerminalDisplayTheme,
                    C::FiniteChoice,
                    E::CurrentTerminalPresentation,
                ),
            Self::Foreground => row("Text color", "文字颜色")
                .described(
                    "Terminal text color for Custom, as #RRGGBB.",
                    "“自定义”时终端的文字颜色，格式为 #RRGGBB。",
                )
                .setting(
                    F::CustomForeground,
                    C::Color,
                    E::CurrentTerminalPresentation,
                )
                .when(A::TerminalDisplayThemeCustom),
            Self::Background => row("Background color", "背景色")
                .described(
                    "Terminal background color for Custom, as #RRGGBB.",
                    "“自定义”时终端的背景色，格式为 #RRGGBB。",
                )
                .setting(
                    F::CustomBackground,
                    C::Color,
                    E::CurrentTerminalPresentation,
                )
                .when(A::TerminalDisplayThemeCustom),
            Self::CopyOnSelect => row("Copy on select", "选中即复制")
                .described(
                    "Copies text as soon as you finish selecting it.",
                    "选择完成后立即复制文字。",
                )
                .flag(
                    F::CopyOnSelect,
                    E::SubsequentSelection,
                    flag!(copy_on_select),
                ),
            Self::ConfirmClose => row("Ask before closing", "关闭前先询问")
                .described(
                    "When off, only unsaved changes and whole Workspaces still ask.",
                    "关掉这项后，只有未保存的更改和整个工作区仍会询问。",
                )
                .flag(F::ConfirmClose, E::SubsequentClose, flag!(confirm_close)),
            Self::RestoreTerminals => row("Restore terminals after restart", "重启后恢复终端")
                .described(
                    "Resumes Agents; other terminals show recent output. May hold secrets.",
                    "恢复 Agent 会话，其他终端再次显示最近的输出。可能包含密钥等敏感信息。",
                )
                .flag(
                    F::RestoreTerminals,
                    E::NextRestart,
                    flag!(restore_terminals),
                ),
            Self::Reminders => row("Agent status notifications", "Agent 状态通知")
                .described(
                    "Tells you when an Agent you can’t see finishes or needs you.",
                    "看不到的 Agent 完成或需要你时通知你。",
                )
                .setting(
                    F::AgentNotificationMode,
                    C::FiniteChoice,
                    E::FutureNotification,
                ),
            Self::CompletionReminders => row("Command completion reminders", "命令完成提醒")
                .described(
                    "Reminds you when a long command ends. Command text is never shown.",
                    "长命令结束时提醒你；不会显示命令内容。",
                )
                .setting(
                    F::CompletionReminderMode,
                    C::FiniteChoice,
                    E::FutureNotification,
                ),
            Self::CompletionThreshold => row("Minimum command duration", "最短命令时长")
                .described(
                    "Shorter commands don’t remind you.",
                    "比这更短的命令不提醒。",
                )
                .setting(
                    F::CompletionReminderMinimumSeconds,
                    C::BoundedInteger {
                        minimum: 1,
                        maximum: 3_600,
                        small_step: 1,
                        large_step: 10,
                        unit: SettingUnit::Seconds,
                    },
                    E::FutureNotification,
                ),
            Self::Sound => row("Notification sound", "通知声音")
                .described(
                    "Plays a sound with notifications and reminders.",
                    "通知和提醒时播放声音。",
                )
                .flag(F::SoundEnabled, E::FutureNotification, flag!(sound_enabled)),
            Self::Scrollback => row("Terminal history", "终端历史")
                .described(
                    "How much output each terminal keeps for scrolling back.",
                    "每个终端保留多少输出用于回看。",
                )
                .setting(
                    F::ScrollbackBytes,
                    C::BoundedInteger {
                        minimum: 0,
                        maximum: 1_000_000_000,
                        small_step: 1_000_000,
                        large_step: 10_000_000,
                        unit: SettingUnit::Bytes,
                    },
                    E::NewTerminal,
                )
                .applies(NEW_TERMINALS),
            Self::AutomaticUpdates => row("Download updates automatically", "自动下载更新")
                .described(
                    "A downloaded version installs when Orchbee next starts, or on Update.",
                    "下载好的新版本会在 Orchbee 下次启动时安装，也可点击“更新”。",
                )
                .flag(
                    F::AutomaticUpdates,
                    E::NextUpdateCheck,
                    flag!(automatic_updates),
                ),
            // The Agent's product name, the same in every language.
            Self::AutoAllowClaude => row("Claude Code", "Claude Code")
                .described(
                    "Commands are not checked: one that deletes or uploads files runs too.",
                    "不检查命令内容，删除、上传等命令同样会执行。",
                )
                .flag(
                    F::AutoAllowClaude,
                    E::AgentConfirmations,
                    flag!(auto_allow_claude),
                ),
            Self::AutoAllowCodex => row("Codex", "Codex")
                .described(
                    "Commands are not checked: one that deletes or uploads files runs too.",
                    "不检查命令内容，删除、上传等命令同样会执行。",
                )
                .flag(
                    F::AutoAllowCodex,
                    E::AgentConfirmations,
                    flag!(auto_allow_codex),
                ),
            Self::AutoAllowGemini => row("Gemini CLI", "Gemini CLI")
                .described(
                    "Commands are not checked: one that deletes or uploads files runs too.",
                    "不检查命令内容，删除、上传等命令同样会执行。",
                )
                .flag(
                    F::AutoAllowGemini,
                    E::AgentConfirmations,
                    flag!(auto_allow_gemini),
                ),
            Self::AutoAllowOpenCode => row("OpenCode", "OpenCode")
                .described(
                    "Commands are not checked: one that deletes or uploads files runs too.",
                    "不检查命令内容，删除、上传等命令同样会执行。",
                )
                .flag(
                    F::AutoAllowOpenCode,
                    E::AgentConfirmations,
                    flag!(auto_allow_opencode),
                ),
            Self::QuotaResumeEnabled => row("Resume automatically", "自动继续").flag(
                F::QuotaResumeEnabled,
                E::AgentQuotaResume,
                flag!(quota_resume_enabled),
            ),
            Self::OpenLinks => {
                row("Open links", "链接打开方式").key(crate::link_opening::KEY, KeyControl::Choice)
            }
            Self::PlanLimits => row("Read how much of your plans is left", "读取套餐额度")
                .described(
                    "When off, no Agent's limits are read, asked for or shown.",
                    "关闭后，不再读取、查询和显示任何 Agent 的额度。",
                )
                .key("agents.plan_limits", KeyControl::Flag { default: true }),
            Self::PlanLimitsAutoRefresh => row("Check automatically", "自动查询")
                .described(
                    "Checks again when an open Agent's numbers are 5 minutes old.",
                    "Agent 开着时，数字超过 5 分钟没有更新，就再查一次。",
                )
                .key(
                    "agents.plan_limits_auto_refresh",
                    KeyControl::Flag { default: true },
                ),
            Self::AgentWebPages => row("Allow Agents to use web pages", "允许 Agent 使用网页")
                .described(
                    "When off, command-line page commands and debug connections stop.",
                    "关闭后，从命令行发来的网页命令和调试连接都会被拒绝，进行中的会结束。",
                )
                .key("agents.web_pages", KeyControl::Flag { default: true }),
            Self::QuotaResumePrompt => row("Resume prompt", "继续提示词")
                .described(
                    "Enter one line of text, without a leading / or !.",
                    "输入一行提示词，开头不能是 / 或 !。",
                )
                .setting(
                    F::QuotaResumePrompt,
                    C::SingleLine {
                        maximum_bytes: MAXIMUM_QUOTA_RESUME_PROMPT_BYTES,
                    },
                    E::AgentQuotaResume,
                ),
            Self::LaunchProfiles => row("Default profile", "默认启动配置")
                .described(
                    "Edit profiles and choose the one new terminals use.",
                    "编辑启动配置，并选择新终端使用哪一个。",
                )
                .setting(F::LaunchProfiles, C::Catalog, E::NewDefaultLaunch)
                .applies(NEW_TERMINALS),
            // The page shows an example in place of this line; search still finds it.
            Self::WorktreePath => row("Worktree location", "工作树位置")
                .described(
                    "Where a new worktree goes; {repo} and {branch} fill in.",
                    "新工作树的位置，{repo} 和 {branch} 会被替换。",
                )
                .key("worktrees.path", KeyControl::Text),
            Self::WorktreeBase => row("Default base", "默认起点")
                .described(
                    "For example main. Repositories without it use HEAD.",
                    "例如 main。没有它的仓库使用 HEAD。",
                )
                .key("worktrees.base", KeyControl::Text),
            Self::PrefixKey => row("Prefix key", "前缀键")
                .described(
                    "Press it first, then a command key.",
                    "先按它，再按命令键。",
                )
                .key("keys.prefix", KeyControl::Text),
            Self::Profile => row("Profile", "启动配置"),
            Self::ProfileName => row("Name", "名称"),
            Self::CommandType => row("Command", "命令"),
            Self::Executable => row("Executable (absolute path)", "可执行文件（绝对路径）"),
            Self::Login => row("Login shell", "登录 Shell"),
            Self::Argument => row("Argument", "参数"),
            Self::ArgumentValue => row("Literal argument value", "参数原文"),
            Self::AddArgument => row("Add argument", "添加参数"),
            Self::DeleteArgument => row("Remove argument", "移除参数"),
            Self::SetDefault => row("Use as default", "设为默认"),
            Self::AddProfile => row("Add profile", "添加启动配置"),
            Self::DeleteProfile => row("Delete profile", "删除启动配置"),
            Self::Back => row("Back", "返回"),
            Self::Version => row("Version", "版本"),
            Self::Updates => row("Updates", "更新").described(
                "Orchbee also checks every hour.",
                "Orchbee 也会每小时检查一次。",
            ),
            Self::HintPage(OneTimeHint::DesktopApp) => row("Desktop app", "桌面端").described(
                "The same terminals, with files and Git.",
                "还是这些终端和 Agent，旁边多了文件和 Git。",
            ),
            Self::HintPage(OneTimeHint::Star) => row("GitHub", "GitHub").described(
                "A star helps others find Orchbee.",
                "点个 Star，能让更多人知道 Orchbee。",
            ),
            // Settings › Machines edits no setting; a machine's facts describe the other rows.
            Self::AgentLaunchProvider(_) => row("Launch options", "启动选项"),
            Self::AgentYolo(provider) => {
                let setting = row("YOLO mode", "YOLO 模式");
                match provider.agent().id() {
                    "claude-code" => setting.described(
                        "Skip Claude Code’s permission prompts at launch.",
                        "启动时跳过 Claude Code 的权限确认。",
                    ),
                    "codex" => setting.described(
                        "Start Codex without approval prompts or sandbox restrictions.",
                        "启动时跳过 Codex 的审批和沙箱限制。",
                    ),
                    "gemini" => setting.described(
                        "Start Gemini CLI with tool actions automatically approved.",
                        "启动时自动批准 Gemini CLI 的工具操作。",
                    ),
                    _ => setting.described(
                        "Start the Agent with its native automatic approval mode.",
                        "启动时使用该 Agent 自带的自动批准模式。",
                    ),
                }
            }
            Self::AgentArguments(_) => row("Custom launch arguments", "自定义启动参数").described(
                "Use quotes around argument values that contain spaces.",
                "用引号保留参数值中的空格。",
            ),
            Self::AgentCommand(_) => row("Launch command preview", "启动命令预览"),
            Self::AddMachine => row("Add machine…", "添加机器…"),
            Self::FindMachine => row("Find a machine", "查找机器"),
            Self::ThisComputer => row("This computer", "这台电脑"),
            Self::Machine(_) => row("Machine", "机器"),
            Self::MachineName => row("Name", "名称").described(
                "Shown on its Workspaces and in commands.",
                "显示在它的工作区上和命令里。",
            ),
            Self::MachineColor => row("Color", "颜色")
                .described("Its name is shown in this color.", "机器名称以该颜色显示。"),
            // The description is the value's, which the page draws.
            Self::MachineUpdates => row("Updates", "更新"),
            Self::MachineAddress => {
                row("Address", "地址").described("What ssh connects to.", "ssh 连接的目标。")
            }
            Self::MachineStatus => row("Status", "状态"),
            Self::MachineFree => row("Free now", "当前空闲"),
            Self::MachinePassword => row("Saved password", "已保存的密码").described(
                "Kept in the system password store.",
                "存放在系统的密码存放处。",
            ),
            Self::MachineRemove => row("Remove machine", "移除机器"),
            Self::Lent(_) => row("Lent terminals", "借出的终端"),
        }
    }

    /// The row whose setting this row belongs to: a theme line's list slot, else the row itself.
    pub(crate) fn setting_row(self) -> Self {
        match self {
            Self::ThemeOption(theme) => match theme.theme().polarity() {
                Polarity::Light => Self::LightTheme,
                Polarity::Dark => Self::DarkTheme,
            },
            row => row,
        }
    }

    pub(crate) fn name(self, locale: Locale) -> &'static str {
        if let Self::AgentLaunchProvider(provider) = self {
            return crate::agent_provider::product_name(provider.agent().id());
        }
        locale.words(self.declaration().name)
    }

    /// The line under the row's name; empty for a row without one.
    pub(crate) fn description(self, locale: Locale) -> &'static str {
        self.declaration()
            .description
            .map_or("", |description| locale.words(description))
    }

    /// When a change takes effect, for a row that does not take effect at once.
    pub(crate) fn applies(self, locale: Locale) -> Option<&'static str> {
        self.declaration()
            .applies
            .map(|applies| locale.words(applies))
    }

    /// The common setting this row edits.
    pub(crate) fn setting(self) -> Option<SettingMetadata> {
        self.declaration().setting
    }

    /// The on/off value this row edits.
    pub(crate) fn flag(self) -> Option<Flag> {
        self.declaration().flag
    }

    /// The key of a row that edits one text key the common values do not carry.
    pub(crate) fn text_key(self) -> Option<&'static str> {
        match self.declaration().key {
            Some((key, KeyControl::Text)) => Some(key),
            _ => None,
        }
    }

    /// The key of a row that edits one key the common values do not carry, of any kind.
    pub(crate) fn key(self) -> Option<&'static str> {
        self.declaration().key.map(|(key, _)| key)
    }

    /// How a row edits its key the common values do not carry.
    pub(crate) fn key_control(self) -> Option<KeyControl> {
        self.declaration().key.map(|(_, control)| control)
    }

    /// An earlier key this row's key replaces: the row's edits and restore clear it too.
    pub(crate) const fn replaced_key(self) -> Option<&'static str> {
        match self {
            Self::WorktreePath => Some("worktrees.directory"),
            _ => None,
        }
    }

    pub(super) fn agent_launch_key(self) -> Option<String> {
        match self {
            Self::AgentArguments(provider) => Some(provider.arguments_key()),
            Self::AgentYolo(provider) => Some(provider.yolo_key()),
            _ => None,
        }
    }

    /// The longest text draft this row admits: a setting control's own bound, or the editor
    /// bound of a launch-profile text row.
    pub(crate) fn text_limit(self) -> Option<usize> {
        if let Some(setting) = self.setting() {
            return match setting.control {
                SettingControl::Color => Some(7),
                SettingControl::SingleLine { maximum_bytes } => Some(maximum_bytes),
                SettingControl::BoundedInteger { maximum, .. } => Some(maximum.to_string().len()),
                _ => None,
            };
        }
        match self {
            Self::ProfileName => Some(512),
            Self::Executable | Self::ArgumentValue => Some(32 * 1024),
            Self::PrefixKey => Some(64),
            Self::WorktreePath => {
                Some(orchbee_workbench_protocol::MAXIMUM_WORKTREE_PATH_PATTERN_BYTES)
            }
            Self::WorktreeBase => Some(1024),
            Self::AgentArguments(_) => Some(MAXIMUM_AGENT_ARGUMENT_INPUT_BYTES),
            Self::MachineName => Some(crate::machines::LABEL_LIMIT),
            // A custom color's `#rrggbb`.
            Self::MachineColor => Some(7),
            // A filter of 128 characters, each up to four bytes.
            Self::FindMachine => Some(512),
            _ => None,
        }
    }
}

/// The categories, or a child page that opens from one of their rows and returns to it.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Page {
    General,
    Profiles,
    AgentLaunch(AgentStartSelector),
    /// One saved machine's page, opened from its row on Settings › Machines.
    Machine,
}

impl Page {
    /// A child page's rows in order; the categories list theirs through the catalog, and a
    /// machine's page through its facts.
    pub(crate) const fn rows(self) -> &'static [Row] {
        match self {
            Self::General | Self::Machine | Self::AgentLaunch(_) => &[],
            Self::Profiles => &[
                Row::Profile,
                Row::ProfileName,
                Row::CommandType,
                Row::Executable,
                Row::Login,
                Row::Argument,
                Row::ArgumentValue,
                Row::AddArgument,
                Row::DeleteArgument,
                Row::SetDefault,
                Row::AddProfile,
                Row::DeleteProfile,
                Row::Back,
            ],
        }
    }

    pub(crate) const fn is_child(self) -> bool {
        !matches!(self, Self::General)
    }

    /// A page of one-line rows, the launch-profile editor; the others frame two-line rows.
    pub(crate) const fn one_line_rows(self) -> bool {
        matches!(self, Self::Profiles)
    }

    /// The row that opened this child page, whose name titles it.
    pub(crate) const fn opener(self) -> Row {
        match self {
            Self::General | Self::Profiles => Row::LaunchProfiles,
            Self::AgentLaunch(provider) => Row::AgentLaunchProvider(provider),
            Self::Machine => Row::ThisComputer,
        }
    }
}

/// One shipped theme by its position in the build's fixed catalog, so a picker episode stays a
/// few bytes.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct ColorTheme(u8);

impl ColorTheme {
    /// Whether this theme is the one its slot's stored id resolves to.
    pub(crate) fn current(self, values: &UserSettingsValues) -> bool {
        let polarity = self.theme().polarity();
        Self::effective(
            polarity,
            match polarity {
                Polarity::Light => &values.light_theme,
                Polarity::Dark => &values.dark_theme,
            },
        ) == self
    }
}

impl ColorTheme {
    /// The slot's effective theme: an id this build does not ship, or one of the other
    /// polarity, resolves to the slot's Orchbee theme.
    pub(super) fn effective(polarity: Polarity, id: &str) -> Self {
        let theme = orchbee_color_themes::select(polarity, id);
        let position = orchbee_color_themes::shipped()
            .iter()
            .position(|shipped| std::ptr::eq(shipped, theme))
            .expect("select returns a shipped theme");
        Self(u8::try_from(position).expect("the shipped catalog stays small"))
    }

    pub(crate) fn theme(self) -> &'static orchbee_color_themes::Theme {
        &orchbee_color_themes::shipped()[usize::from(self.0)]
    }
}

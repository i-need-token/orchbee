//! The page's categories and groups in the Desktop page's order, and the entries a category, a
//! search, or a child page lists. Values only decide which dependent rows show.
use super::{Choice, Page, Row};
use crate::localization::{Locale, Words, words};
use crate::one_time_hint::OneTimeHint;
use crate::search_match::{SearchItem, SearchMatch, match_search_item, search_terms};
use orchbee_workbench_protocol::{
    AgentStartSelector, CompletionReminderMode, TerminalDisplayAppearance,
};

/// One entry of the page's left column.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Category {
    General,
    Appearance,
    Themes,
    Terminal,
    /// Where new worktrees go; each repository's creation defaults stay in the settings file.
    Worktrees,
    Notifications,
    Keyboard,
    Agents,
    /// The computers that run Workspaces: this one and the saved machines; it holds no setting.
    Machines,
    /// This Client's version, the update control, the download switch, and Orchbee's own web pages.
    About,
}

/// Every category, in the left column's order.
const EVERY: [Category; 10] = [
    Category::General,
    Category::Appearance,
    Category::Themes,
    Category::Terminal,
    Category::Worktrees,
    Category::Notifications,
    Category::Keyboard,
    Category::Agents,
    Category::Machines,
    Category::About,
];

/// The categories where the host saves no machines.
const WITHOUT_MACHINES: [Category; 9] = [
    Category::General,
    Category::Appearance,
    Category::Themes,
    Category::Terminal,
    Category::Worktrees,
    Category::Notifications,
    Category::Keyboard,
    Category::Agents,
    Category::About,
];

impl Category {
    /// The categories a host shows, in order: Machines only where the host saves machines.
    pub(crate) const fn all(saved_machines: bool) -> &'static [Self] {
        if saved_machines {
            &EVERY
        } else {
            &WITHOUT_MACHINES
        }
    }

    pub(crate) const fn groups(self) -> &'static [Group] {
        match self {
            Self::General => &[Group::Language],
            Self::Appearance => &[Group::AppAppearance, Group::TerminalColors],
            Self::Themes => &[Group::LightThemes, Group::DarkThemes],
            Self::Terminal => &[
                Group::SelectionKeys,
                Group::Output,
                Group::TabsAndPanels,
                Group::AfterRestart,
                Group::LaunchProfiles,
            ],
            Self::Worktrees => &[Group::Worktrees, Group::WorktreeBase],
            Self::Notifications => &[Group::WhenToNotify, Group::SoundDelivery],
            Self::Keyboard => &[Group::Prefix],
            // Launch options list every Agent, so they come last, as in the window's Settings.
            Self::Agents => &[
                Group::AgentConfirmations,
                Group::PlanLimits,
                Group::QuotaResume,
                Group::WebPages,
                Group::AgentLaunch,
            ],
            Self::Machines => &[Group::MachineList, Group::Lent],
            Self::About => &[Group::About],
        }
    }

    pub(crate) const fn name(self, locale: Locale) -> &'static str {
        locale.words(self.words())
    }

    /// The category's name in both languages.
    pub(crate) const fn words(self) -> Words {
        match self {
            Self::General => words("General", "通用"),
            Self::Appearance => words("Appearance", "外观"),
            Self::Themes => words("Themes", "主题"),
            Self::Terminal => words("Terminal", "终端"),
            Self::Worktrees => words("Worktrees", "Worktree"),
            Self::Notifications => words("Notifications", "通知"),
            Self::Keyboard => words("Keyboard", "快捷键"),
            Self::Agents => words("Agents", "Agent"),
            Self::Machines => words("Machines", "机器"),
            Self::About => words("About", "关于"),
        }
    }

    /// Every category of settings but Themes and Agents, whose settings a Session keeps in a file
    /// of its own, ends with the line that points to the settings file; Machines holds no setting
    /// and About's one setting needs no pointer.
    pub(crate) const fn config_file(self) -> bool {
        !matches!(
            self,
            Self::Themes | Self::Agents | Self::Machines | Self::About
        )
    }

    /// Search finds settings, so it skips Machines.
    pub(super) const fn searched(self) -> bool {
        !matches!(self, Self::Machines)
    }

    /// A word that people look its settings up by and its copy does not use.
    const fn also_called(self) -> Option<&'static str> {
        match self {
            Self::Worktrees => Some("工作树"),
            _ => None,
        }
    }
}

/// One framed group of rows under its heading; a few groups have no heading of their own.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Group {
    Language,
    AfterRestart,
    Worktrees,
    WorktreeBase,
    AppAppearance,
    TerminalColors,
    LightThemes,
    DarkThemes,
    SelectionKeys,
    Output,
    TabsAndPanels,
    LaunchProfiles,
    WhenToNotify,
    SoundDelivery,
    Prefix,
    AgentLaunch,
    /// One row for each Agent whose routine confirmations Orchbee can answer.
    AgentConfirmations,
    /// Where the quota of the Agents' plans is known from.
    PlanLimits,
    QuotaResume,
    /// Whether programs that use the Session, such as Agents, may use web pages.
    WebPages,
    /// About's version, update and download-switch rows; unnamed, since the category names it.
    About,
    /// Settings › Machines: this computer and one row per saved machine; unnamed, since the
    /// category names it.
    MachineList,
    /// A machine's page: what it is and how it is connected.
    Machine,
    /// A machine's page: what ends its terminals or its record.
    MachineEnd,
    /// Settings › Machines: the terminals other computers run here, one row per Session, while
    /// any runs.
    Lent,
}

/// A group's own lines: its heading, the line under the heading, and the line it ends with.
#[derive(Clone, Copy)]
struct GroupWords {
    heading: Option<Words>,
    description: Option<Words>,
    note: Option<Words>,
}

/// A group framed without a heading.
const UNNAMED: GroupWords = GroupWords {
    heading: None,
    description: None,
    note: None,
};

const fn titled(en_us: &'static str, zh_cn: &'static str) -> GroupWords {
    GroupWords {
        heading: Some(words(en_us, zh_cn)),
        ..UNNAMED
    }
}

impl GroupWords {
    const fn described(mut self, en_us: &'static str, zh_cn: &'static str) -> Self {
        self.description = Some(words(en_us, zh_cn));
        self
    }

    const fn noted(mut self, en_us: &'static str, zh_cn: &'static str) -> Self {
        self.note = Some(words(en_us, zh_cn));
        self
    }
}

impl Group {
    /// The one declaration of a group's words. A new group is a variant above, its arm here, its
    /// rows below, and its place in a category's list.
    const fn words(self) -> GroupWords {
        match self {
            Self::Language | Self::Prefix | Self::About | Self::Machine | Self::MachineEnd => {
                UNNAMED
            }
            Self::MachineList => UNNAMED.noted("No machine matches.", "没有匹配的机器。"),
            Self::Lent => titled("Lent", "借出").described(
                "Terminals other computers run here. Orchbee doesn’t show what’s in them, but people signed in to this computer can still see and end them like any other process.",
                "其他电脑在这里运行的终端。Orchbee 不显示其中的内容，但登录这台电脑的用户仍能像其他进程一样看到并结束它们。",
            ),
            Self::AfterRestart => titled("After a restart", "重启之后"),
            Self::PlanLimits => titled("Plan limits", "套餐额度"),
            Self::WebPages => titled("Web pages", "网页"),
            Self::Worktrees => titled("Location", "位置").described(
                "Use {repo} for the repository folder's name and {branch} for the branch. A relative path starts in the repository's folder, and ~ in your home folder.",
                "用 {repo} 表示仓库文件夹的名称，{branch} 表示分支。相对路径从仓库所在文件夹开始，~ 表示主文件夹。",
            ),
            Self::WorktreeBase => titled("Base", "起点").noted(
                "config.toml can set these for one repository.",
                "可在 config.toml 中为单个仓库单独设置。",
            ),
            Self::AppAppearance => titled("App appearance", "应用外观"),
            Self::TerminalColors => titled("Terminal colors", "终端颜色"),
            Self::LightThemes => titled("Light theme", "浅色主题").described(
                "Applies when the app appearance is Light.",
                "应用外观为浅色时才会使用。",
            ),
            Self::DarkThemes => titled("Dark theme", "深色主题").described(
                "Applies when the app appearance is Dark.",
                "应用外观为深色时才会使用。",
            ),
            Self::SelectionKeys => titled("Selection and keys", "选择与按键"),
            Self::Output => titled("Output", "输出"),
            Self::TabsAndPanels => titled("Tabs and Panels", "标签页与面板"),
            Self::LaunchProfiles => titled("Launch profiles", "启动配置").described(
                "Which shell a new terminal runs, plus your own profiles.",
                "新终端运行哪个 Shell，以及你自己的启动配置。",
            ),
            Self::WhenToNotify => titled("When to notify", "何时通知"),
            Self::SoundDelivery => titled("Sound and delivery", "声音与显示"),
            Self::AgentLaunch => titled("Launch options", "启动选项").described(
                "Applies to new conversations started by Orchbee.",
                "应用于之后通过 Orchbee 新建的会话。",
            ),
            Self::QuotaResume => titled("Resume after quota reset", "额度恢复后继续").described(
                "Sends a prompt to a live Codex session at its reported retry time.",
                "在 Codex 报告的可重试时间向当前会话发送提示词。",
            ),
            Self::AgentConfirmations => titled("Allow routine confirmations", "自动允许常规确认")
                .described(
                    "Presses the Agent's allow-once for you.",
                    "替你按下 Agent 的单次允许。",
                )
                .noted(
                    "Request more Agents in a GitHub issue.",
                    "可在 GitHub issue 中申请更多 Agent。",
                ),
        }
    }

    /// The group's heading; `None` for a group framed without one.
    pub(crate) fn heading(self, locale: Locale) -> Option<&'static str> {
        self.words().heading.map(|heading| locale.words(heading))
    }

    /// The line under a described group's heading.
    pub(crate) fn description(self, locale: Locale) -> Option<&'static str> {
        self.words()
            .description
            .map(|description| locale.words(description))
    }

    /// The line a noted group ends with, under its rows.
    pub(crate) fn note(self, locale: Locale) -> Option<&'static str> {
        self.words().note.map(|note| locale.words(note))
    }

    /// The rows this group can show, in order; theme lists come from the shipped catalog.
    pub(crate) fn rows(self) -> Vec<Row> {
        match self {
            Self::Language => vec![Row::Language],
            Self::AfterRestart => vec![Row::RestoreTerminals],
            Self::Worktrees => vec![Row::WorktreePath],
            Self::WorktreeBase => vec![Row::WorktreeBase],
            Self::AppAppearance => vec![Row::Theme],
            Self::TerminalColors => vec![Row::TerminalTheme, Row::Foreground, Row::Background],
            Self::LightThemes => theme_rows(Row::LightTheme),
            Self::DarkThemes => theme_rows(Row::DarkTheme),
            Self::SelectionKeys => vec![Row::CopyOnSelect, Row::OpenLinks],
            Self::Output => vec![Row::Scrollback],
            Self::TabsAndPanels => vec![Row::ConfirmClose],
            Self::LaunchProfiles => vec![Row::LaunchProfiles],
            Self::WhenToNotify => vec![
                Row::Reminders,
                Row::CompletionReminders,
                Row::CompletionThreshold,
            ],
            Self::SoundDelivery => vec![Row::Sound],
            Self::Prefix => vec![Row::PrefixKey],
            Self::AgentLaunch => {
                let mut providers: Vec<_> = AgentStartSelector::all().collect();
                providers.sort_by_cached_key(|provider| {
                    (
                        crate::agent_provider::popularity_rank(provider.agent().id()),
                        Row::AgentLaunchProvider(*provider)
                            .name(Locale::EnUs)
                            .to_ascii_lowercase(),
                    )
                });
                providers
                    .into_iter()
                    .map(Row::AgentLaunchProvider)
                    .collect()
            }
            Self::AgentConfirmations => vec![
                Row::AutoAllowClaude,
                Row::AutoAllowCodex,
                Row::AutoAllowGemini,
                Row::AutoAllowOpenCode,
            ],
            Self::QuotaResume => vec![Row::QuotaResumeEnabled, Row::QuotaResumePrompt],
            Self::PlanLimits => vec![Row::PlanLimits, Row::PlanLimitsAutoRefresh],
            Self::WebPages => vec![Row::AgentWebPages],
            Self::About => vec![
                Row::Version,
                Row::Updates,
                Row::AutomaticUpdates,
                Row::HintPage(OneTimeHint::DesktopApp),
                Row::HintPage(OneTimeHint::Star),
            ],
            // The saved machines' own rows come from the facts the TUI reports.
            Self::MachineList => vec![Row::AddMachine, Row::FindMachine, Row::ThisComputer],
            Self::Machine => vec![
                Row::MachineName,
                Row::MachineColor,
                Row::MachineUpdates,
                Row::MachineAddress,
                Row::MachineStatus,
                Row::MachineFree,
                Row::MachinePassword,
            ],
            Self::MachineEnd => vec![Row::MachineRemove],
            // Its rows come from the facts the TUI reports.
            Self::Lent => Vec::new(),
        }
    }

    /// A group whose description is longer than a line, which wraps over as many as it needs
    /// instead of being shortened.
    pub(crate) const fn wraps(self) -> bool {
        matches!(self, Self::Lent | Self::Worktrees)
    }

    pub(crate) const fn is_theme_list(self) -> bool {
        matches!(self, Self::LightThemes | Self::DarkThemes)
    }
}

fn theme_rows(slot: Row) -> Vec<Row> {
    Choice::options(slot)
        .iter()
        .filter_map(|choice| match choice {
            Choice::ColorTheme(theme) => Some(Row::ThemeOption(*theme)),
            _ => None,
        })
        .collect()
}

/// One line group of the right column. Headings and frame edges never take focus.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Entry {
    /// A group's heading: the top edge of its frame, with its title and description.
    Heading(Group),
    Setting(Row),
    /// One option of the open choice list, under its row.
    Option(Choice),
    /// The line a group ends with, under its rows.
    Note(Group),
    /// The bottom edge of a group's frame.
    End,
    /// The closing line that points to the settings file.
    ConfigFile,
    /// The search found nothing.
    NoResults,
}

/// The rows that show only while a fact outside the settings holds, each named by that fact.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub(super) struct Offers {
    /// Rows whose key the settings registry does not yet mark for the page show anyway; only
    /// tests set it.
    pub(super) unlisted: bool,
    /// The Session serves web pages, whose settings show only then.
    pub(super) web_pages: bool,
    /// This computer could run the desktop app and has none, so About offers it.
    pub(super) desktop_app: bool,
}

/// What decides which entries show: dependent rows hide until their setting applies.
#[derive(Clone, Copy)]
pub(super) struct Filter<'a> {
    pub(super) query: &'a str,
    /// The language the page shows, in which a query matches.
    pub(super) locale: Locale,
    pub(super) custom_colors: bool,
    pub(super) completion_reminders: bool,
    /// The limits of Agents' plans are read at all.
    pub(super) plan_limits: bool,
    /// The keys of rows the Server must publish to show that it does publish.
    pub(super) published: &'a [&'static str],
    pub(super) offers: Offers,
}

impl Filter<'_> {
    pub(super) fn of<'a>(
        query: &'a str,
        locale: Locale,
        values: &orchbee_workbench_protocol::UserSettingsValues,
        plan_limits: bool,
        offers: Offers,
        published: &'a [&'static str],
    ) -> Filter<'a> {
        Filter {
            query,
            locale,
            custom_colors: values.terminal_display_theme == TerminalDisplayAppearance::Custom,
            completion_reminders: values.completion_reminder_mode != CompletionReminderMode::Never,
            plan_limits,
            published,
            offers,
        }
    }

    fn publishes(self, key: &str) -> bool {
        self.published.contains(&key)
    }

    pub(super) fn shows(self, row: Row) -> bool {
        match row {
            Row::Foreground | Row::Background => self.custom_colors,
            Row::CompletionThreshold => self.completion_reminders,
            Row::ConfirmClose => self.publishes("terminal.confirm_close"),
            Row::WorktreePath => self.publishes("worktrees.path"),
            Row::WorktreeBase => self.publishes("worktrees.base"),
            Row::AutoAllowClaude => self.publishes("agents.auto_allow.claude"),
            Row::AutoAllowCodex => self.publishes("agents.auto_allow.codex"),
            Row::AutoAllowGemini => self.publishes("agents.auto_allow.gemini"),
            Row::AutoAllowOpenCode => self.publishes("agents.auto_allow.opencode"),
            Row::QuotaResumeEnabled | Row::QuotaResumePrompt => {
                self.publishes("agents.quota_resume.enabled")
                    && self.publishes("agents.quota_resume.prompt")
            }
            Row::PlanLimits => self.publishes("agents.plan_limits"),
            Row::PlanLimitsAutoRefresh => {
                self.plan_limits && self.publishes("agents.plan_limits_auto_refresh")
            }
            Row::AutomaticUpdates => self.offers.unlisted || on_page("update.automatic"),
            // As the Desktop shows them: only while the Session serves web pages.
            Row::OpenLinks | Row::AgentWebPages => {
                self.offers.web_pages
                    && row.key().is_some_and(|key| {
                        self.publishes(key) && (self.offers.unlisted || on_page(key))
                    })
            }
            Row::HintPage(OneTimeHint::DesktopApp) if !self.offers.desktop_app => false,
            // A search lists settings; About's version, update control and pages are information.
            Row::Version | Row::Updates | Row::HintPage(_) => {
                self.query.split_whitespace().next().is_none()
            }
            _ => true,
        }
    }
}

/// Whether the settings registry marks `path` for the settings page. A row that waits on its mark
/// stays hidden until the key's feature ships.
fn on_page(path: &str) -> bool {
    let segments: Vec<&str> = path.split('.').collect();
    orchbee_user_settings::registry::find_setting(&segments).is_some_and(|setting| setting.page)
}

/// The entries of a page: a category's framed groups, every matching row across categories
/// while a query is set, or a child page's rows.
pub(super) fn entries(
    page: Page,
    category: Category,
    filter: Filter<'_>,
    picker: Option<(Row, &'static [Choice])>,
    saved_machines: bool,
) -> Vec<Entry> {
    let mut entries = Vec::new();
    match page {
        Page::Profiles => {
            entries.extend(page.rows().iter().copied().map(Entry::Setting));
            return entries;
        }
        Page::AgentLaunch(provider) => {
            entries.push(Entry::Heading(Group::AgentLaunch));
            if provider.yolo_flag().is_some() {
                entries.push(Entry::Setting(Row::AgentYolo(provider)));
            }
            entries.extend([
                Entry::Setting(Row::AgentArguments(provider)),
                Entry::Setting(Row::AgentCommand(provider)),
                Entry::Setting(Row::Back),
                Entry::End,
            ]);
            return entries;
        }
        // A machine's page lists what the machine facts hold, which `machines` builds.
        Page::Machine => return entries,
        Page::General => {}
    }
    let terms = search_terms(filter.query);
    let categories: &[Category] = if terms.is_empty() {
        std::slice::from_ref(&category)
    } else {
        Category::all(saved_machines)
    };
    for category in categories
        .iter()
        .filter(|category| terms.is_empty() || category.searched())
    {
        for group in category.groups() {
            let rows: Vec<Row> = group
                .rows()
                .into_iter()
                .filter(|row| filter.shows(*row))
                .filter(|row| {
                    terms.is_empty()
                        || query_match(*row, *category, *group, &terms, filter.locale).is_some()
                })
                .collect();
            if rows.is_empty() {
                continue;
            }
            entries.push(Entry::Heading(*group));
            for row in rows {
                entries.push(Entry::Setting(row));
                if let Some((open, options)) = picker
                    && open == row
                {
                    entries.extend(options.iter().copied().map(Entry::Option));
                }
            }
            if group.words().note.is_some() {
                entries.push(Entry::Note(*group));
            }
            entries.push(Entry::End);
        }
    }
    if terms.is_empty() {
        if category.config_file() {
            entries.push(Entry::ConfigFile);
        }
    } else if entries.is_empty() {
        entries.push(Entry::NoResults);
    }
    entries
}

/// The name a row shows in `locale`: a theme line's theme, else the row's own.
pub(crate) fn shown_name(row: Row, locale: Locale) -> &'static str {
    match row {
        Row::ThemeOption(theme) => locale.settings_choice(Choice::ColorTheme(theme)),
        _ => row.name(locale),
    }
}

/// The texts besides its name that find `row` of `group` in `category`, in both languages and
/// each once: its description, its group's heading and what its category is called. `shown` is the
/// one its line shows, which matches as that line instead.
pub(super) fn found_by(
    row: Row,
    category: Category,
    group: Group,
    shown: &str,
) -> Vec<&'static str> {
    let mut texts: Vec<&'static str> = Vec::new();
    for locale in [Locale::EnUs, Locale::ZhCn] {
        let each = [
            Some(row.description(locale)),
            group.heading(locale),
            Some(category.name(locale)),
        ];
        for text in each.into_iter().flatten() {
            if !text.is_empty() && text != shown && !texts.contains(&text) {
                texts.push(text);
            }
        }
    }
    texts.extend(category.also_called());
    texts
}

/// How `row` of `group` in `category` matches a query's `terms` in `locale`, by the rule Search
/// matches by: its name in either language, then the texts that find it, with its description in
/// `locale` as the line under its name. None where a term finds nothing.
pub(super) fn query_match(
    row: Row,
    category: Category,
    group: Group,
    terms: &[Vec<char>],
    locale: Locale,
) -> Option<SearchMatch> {
    let name = shown_name(row, locale);
    let alternate = shown_name(row, locale.other());
    let description = row.description(locale);
    let aliases = found_by(row, category, group, description);
    match_search_item(
        &SearchItem {
            name,
            alternate: (alternate != name).then_some(alternate),
            aliases: &aliases,
            detail: Some(description).filter(|text| !text.is_empty()),
        },
        terms,
    )
}

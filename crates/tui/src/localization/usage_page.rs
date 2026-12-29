//! Copy for the usage page: the times, the five numbers and the curve, the quota, the lists, and what
//! the numbers are. The words are the ones the GUI uses. Beside them are the ways to write the page's
//! amounts, `numbers`, and its days and hours, `times`.

mod numbers;
mod times;

use super::{Locale, Words, words};
use crate::usage_page::count::{Dimension, Kind, ListKey, Metric, Preset};
use crate::usage_page::keys::{Act, HintLabel};
use crate::usage_page::quota::Column;
pub(crate) use numbers::Change;
use orchbee_workbench_protocol::UsageFailure;

const fn list_words(list: ListKey) -> Words {
    match list {
        ListKey::Members(Dimension::Agent) => words("Agents", "Agent"),
        ListKey::Members(Dimension::Model) => words("Models", "模型"),
        ListKey::Members(Dimension::Project) => words("Folders", "文件夹"),
        ListKey::Members(Dimension::Worktree) => words("Worktrees", "工作树"),
        ListKey::Members(Dimension::Conversation) => words("Conversations", "对话"),
        ListKey::Members(Dimension::Machine) => words("Machines", "机器"),
        ListKey::Members(Dimension::Account) => words("Accounts", "账号"),
        ListKey::Members(Dimension::Writer) => words("Main and sub-agents", "主 Agent 与子 Agent"),
        ListKey::Members(Dimension::Speed) => words("Speed", "速度"),
        ListKey::Kinds => words("Token kinds", "Token 类型"),
    }
}

/// What the page's menu calls `act`.
pub(crate) const fn usage_act(act: Act) -> Words {
    match act {
        Act::Divide(split) => list_words(ListKey::of(split)),
        Act::ShowInDesktop => words("Show in Desktop", "在桌面端显示"),
    }
}

/// How the usual times are called where there is room for so much.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Naming {
    Full,
    Short,
}

const fn preset_words(preset: Preset, naming: Naming) -> Words {
    match (preset, naming) {
        (Preset::OneHour, Naming::Full) => words("1 hour", "1 小时"),
        (Preset::OneHour, Naming::Short) => words("1h", "1小时"),
        (Preset::OneDay, Naming::Full) => words("24 hours", "24 小时"),
        (Preset::OneDay, Naming::Short) => words("24h", "24小时"),
        (Preset::SevenDays, Naming::Full) => words("7 days", "7 天"),
        (Preset::SevenDays, Naming::Short) => words("7d", "7天"),
        (Preset::ThirtyDays, Naming::Full) => words("30 days", "30 天"),
        (Preset::ThirtyDays, Naming::Short) => words("30d", "30天"),
        (Preset::ThreeMonths, Naming::Full) => words("3 months", "3 个月"),
        (Preset::ThreeMonths, Naming::Short) => words("3mo", "3个月"),
        (Preset::OneYear, Naming::Full) => words("1 year", "1 年"),
        (Preset::OneYear, Naming::Short) => words("1y", "1年"),
        (Preset::Today, _) => words("Today", "今天"),
        (Preset::Week, Naming::Full) => words("This week", "本周"),
        (Preset::Week, Naming::Short) => words("Week", "本周"),
        (Preset::Month, Naming::Full) => words("This month", "本月"),
        (Preset::Month, Naming::Short) => words("Month", "本月"),
        (Preset::Quarter, Naming::Full) => words("This quarter", "本季度"),
        (Preset::Quarter, Naming::Short) => words("Quarter", "本季"),
        (Preset::Year, Naming::Full) => words("This year", "今年"),
        (Preset::Year, Naming::Short) => words("Year", "今年"),
        (Preset::All, Naming::Full) => words("All time", "全部时间"),
        (Preset::All, Naming::Short) => words("All", "全部"),
    }
}

impl Locale {
    // What is looked at.

    pub(crate) const fn usage_preset(self, preset: Preset, naming: Naming) -> &'static str {
        self.words(preset_words(preset, naming))
    }

    /// Stands before the times up to now.
    pub(crate) const fn usage_last(self) -> &'static str {
        self.words(words("Last", "最近"))
    }

    /// The name of a list, and of what the curve is divided by.
    pub(crate) const fn usage_list(self, list: ListKey) -> &'static str {
        self.words(list_words(list))
    }

    /// The name of the list of the kinds, where it says what the money went to.
    pub(crate) const fn usage_cost_kinds(self) -> &'static str {
        self.words(words("Cost by token kind", "各类 Token 的费用"))
    }

    /// The control of a list that gives the curve its colors.
    pub(crate) const fn usage_colors(self) -> &'static str {
        self.words(words("Colors", "上色"))
    }

    pub(crate) const fn usage_kind(self, kind: Kind) -> &'static str {
        self.words(match kind {
            Kind::CacheRead => words("Cache reads", "缓存读取"),
            Kind::CacheWrite => words("Cache writes", "缓存写入"),
            Kind::Input => words("Input", "输入"),
            Kind::Output => words("Output", "输出"),
            Kind::Other => words("Searches and recorded costs", "搜索和 Agent 自记费用"),
        })
    }

    /// The part of the output that the model wrote for itself, below the output.
    pub(crate) const fn usage_thinking(self) -> &'static str {
        self.words(words("of it thinking", "其中思考"))
    }

    /// The part of a speed's cost beyond the usual one, below it.
    pub(crate) const fn usage_speed_extra(self) -> &'static str {
        self.words(words("of it for the speed", "其中为速度多付"))
    }

    /// What the curve shows together of all without a color of its own.
    pub(crate) const fn usage_rest(self) -> &'static str {
        self.words(words("Other", "其他"))
    }

    /// Takes back all that the page is narrowed to.
    /// What the page is narrowed to by `count` things, where they have no room for their names.
    pub(crate) fn usage_filters(self, count: usize) -> String {
        match self {
            Self::EnUs if count == 1 => "1 filter".to_owned(),
            Self::EnUs => format!("{count} filters"),
            Self::ZhCn => format!("{count} 项筛选"),
        }
    }

    pub(crate) const fn usage_clear(self) -> &'static str {
        self.words(words("Show all", "显示全部"))
    }

    pub(crate) const fn usage_nothing(self) -> &'static str {
        self.words(words("Nothing in this time", "这段时间没有用量"))
    }

    // The five numbers and the curve.

    pub(crate) const fn usage_metric(self, metric: Metric) -> &'static str {
        self.words(match metric {
            Metric::Tokens => words("Tokens", "Token"),
            Metric::CacheRate => words("Cache hit rate", "缓存命中率"),
            Metric::Requests => words("Requests", "请求"),
            Metric::Conversations => words("Conversations", "对话"),
            Metric::Cost => words("At API prices", "按 API 价格"),
        })
    }

    pub(crate) fn usage_cached(self, amount: &str) -> String {
        match self {
            Self::EnUs => format!("{amount} cached"),
            Self::ZhCn => format!("缓存 {amount}"),
        }
    }

    pub(crate) fn usage_each(self, amount: &str) -> String {
        match self {
            Self::EnUs => format!("{amount} each"),
            Self::ZhCn => format!("平均 {amount}"),
        }
    }

    /// Stands where an account used up its allowance.
    pub(crate) const fn usage_limit_reached(self) -> &'static str {
        self.words(words("Limit reached", "额度用完"))
    }

    // What the numbers are compared with, and what they leave out.

    /// While the time shown is `running`, only as much of the one before counts.
    pub(crate) fn usage_note_compared(self, time: &str, running: bool) -> String {
        match (self, running) {
            (Self::EnUs, false) => format!("Arrows compare with {time}."),
            (Self::EnUs, true) => format!("Arrows compare with {time}, up to the same time."),
            (Self::ZhCn, false) => format!("箭头是和 {time} 相比。"),
            (Self::ZhCn, true) => format!("箭头是和 {time} 的同一时刻相比。"),
        }
    }

    pub(crate) fn usage_note_first(self, day: &str) -> String {
        match self {
            Self::EnUs => format!("The first record is from {day}."),
            Self::ZhCn => format!("最早的记录在 {day}。"),
        }
    }

    pub(crate) fn usage_note_unpriced(self, models: &[String], amount: &str) -> String {
        let models = self.usage_names(models);
        match self {
            Self::EnUs => {
                format!("No price is known for {models} ({amount} tokens), hence the +.")
            }
            Self::ZhCn => format!("{models}（{amount} token）没有已知价格，所以带 +。"),
        }
    }

    pub(crate) fn usage_note_missing(self, agent: &str, day: &str) -> String {
        match self {
            Self::EnUs => format!(
                "Before {day}, some of {agent}'s use may be missing: it deletes its own records \
                 after a while. What Orchbee has counted stays."
            ),
            Self::ZhCn => format!(
                "{day} 以前的 {agent} 用量可能不全：它会删掉自己较早的记录。Orchbee 统计过的会保留。"
            ),
        }
    }

    /// What the kinds of tokens say of the cache.
    pub(crate) fn usage_saved(self, without: &str, cost: &str) -> String {
        match self {
            Self::EnUs => {
                format!("Without the cache, the cost would be {without} instead of {cost}.")
            }
            Self::ZhCn => format!("如果没有缓存，费用会是 {without}，而不是 {cost}。"),
        }
    }

    /// `names` in a sentence. Chinese parts them by "、": its "和" would stand right against a Latin
    /// name.
    pub(crate) fn usage_names(self, names: &[String]) -> String {
        match (self, names) {
            (Self::EnUs, [first, second]) => format!("{first} and {second}"),
            (Self::EnUs, [first @ .., last]) if !first.is_empty() => {
                format!("{}, and {last}", first.join(", "))
            }
            (Self::EnUs, _) => names.concat(),
            (Self::ZhCn, _) => names.join("、"),
        }
    }

    // The records.

    /// How far the older records are read, until when the amounts still grow.
    pub(crate) fn usage_reading(self, share: f64) -> String {
        let share = self.usage_share(share);
        match self {
            Self::EnUs => format!("Reading older records: {share}"),
            Self::ZhCn => format!("正在读取更早的记录：{share}"),
        }
    }

    pub(crate) const fn usage_looking(self) -> &'static str {
        self.words(words(
            "Looking for the records of your Agents…",
            "正在查找各个 Agent 的记录…",
        ))
    }

    /// The machines `names` did not answer yet.
    pub(crate) fn usage_waiting(self, names: &[String]) -> String {
        let names = self.usage_names(names);
        match self {
            Self::EnUs => format!("Waiting for {names}…"),
            Self::ZhCn => format!("正在等待 {names}…"),
        }
    }

    /// What a page without a row says, and how it fills.
    pub(crate) const fn usage_empty(self) -> (&'static str, &'static str) {
        (
            self.words(words("No usage yet", "还没有用量")),
            self.words(words(
                "What your Agents use will show here.",
                "你的 Agent 用了多少，会显示在这里。",
            )),
        )
    }

    /// Why the amounts leave a machine out, or show it as it was before; `None` is this computer.
    pub(crate) fn usage_unread(self, failure: UsageFailure, machine: Option<&str>) -> String {
        // A name stands apart from the Chinese around it; the words for this computer do not.
        let (leading, within) = match (self, machine) {
            (Self::EnUs, None) => ("This computer".to_owned(), "this computer".to_owned()),
            (Self::ZhCn, None) => ("这台电脑".to_owned(), "这台电脑".to_owned()),
            (Self::EnUs, Some(name)) => (name.to_owned(), name.to_owned()),
            (Self::ZhCn, Some(name)) => (format!("{name} "), format!(" {name} ")),
        };
        match (self, failure) {
            (Self::EnUs, UsageFailure::Denied) => {
                format!("{leading} did not allow reading its usage.")
            }
            (Self::ZhCn, UsageFailure::Denied) => format!("{leading}不允许读取用量。"),
            (Self::EnUs, UsageFailure::MachineUnreachable) => {
                format!("{leading} isn't connected.")
            }
            (Self::ZhCn, UsageFailure::MachineUnreachable) => format!("{leading}未连接。"),
            (Self::EnUs, UsageFailure::Unavailable) => {
                format!("The usage of {within} couldn't be read. Trying again.")
            }
            (Self::ZhCn, UsageFailure::Unavailable) => {
                format!("无法读取{within}的用量，正在重试。")
            }
            (Self::EnUs, UsageFailure::Unsupported) => {
                format!("The Orchbee on {within} is too old to add up usage. Update it first.")
            }
            (Self::ZhCn, UsageFailure::Unsupported) => {
                format!("{leading}上的 Orchbee 版本太旧，无法统计用量，请先更新。")
            }
        }
    }

    /// The records that `machine` could not read; `None` is this computer.
    pub(crate) fn usage_records_unread(self, count: u32, machine: Option<&str>) -> String {
        let written = self.usage_count(f64::from(count));
        match self {
            Self::EnUs => {
                let records = if count == 1 { "record" } else { "records" };
                let machine = machine.unwrap_or("this computer");
                format!(
                    "{written} {records} on {machine} couldn't be read, so some usage may be missing."
                )
            }
            Self::ZhCn => {
                let machine =
                    machine.map_or_else(|| "这台电脑".to_owned(), |name| format!("{name} "));
                format!("{machine}上有 {written} 份记录无法读取，用量可能不全。")
            }
        }
    }

    // The quota.

    pub(crate) const fn usage_quota(self) -> &'static str {
        self.words(words("Quota", "额度"))
    }

    /// The head of a column whose allowances last as long as its name does not say.
    pub(crate) const fn usage_quota_head(self, column: Column) -> &'static str {
        self.words(match column {
            Column::Account => words("Account", "账号"),
            Column::Short => words("Short", "短周期"),
            Column::Long => words("Used", "已用"),
            Column::ShortEnd | Column::LongEnd => words("Resets", "恢复时间"),
            Column::Tokens => words("Tokens", "Token"),
            Column::Told => words("As of", "读数时间"),
        })
    }

    /// The head of the long allowances where all last a week.
    pub(crate) const fn usage_quota_week(self) -> &'static str {
        self.words(words("Week", "一周"))
    }

    /// Stands where nobody told how much is used.
    pub(crate) const fn usage_quota_estimated(self) -> &'static str {
        self.words(words("estimated", "估算"))
    }

    /// What the mark on an allowance's bar says.
    pub(crate) const fn usage_quota_gone(self) -> &'static str {
        self.words(words(
            "How much of the time is gone.",
            "这段时间过去了多少。",
        ))
    }

    pub(crate) fn usage_quota_estimates(self, agents: &[String]) -> String {
        let agents = self.usage_names(agents);
        match self {
            Self::EnUs => format!(
                "{agents} records its share only once it is used up: ~ marks an estimate from the \
                 time before."
            ),
            Self::ZhCn => {
                format!("{agents} 只在额度用完时留下记录，带 ~ 的是按上次用完时的用量估算的。")
            }
        }
    }

    /// The Agents that show their limits and keep no record of them.
    pub(crate) fn usage_quota_unknown(self, agents: &[String]) -> String {
        let agents = self.usage_names(agents);
        match self {
            Self::EnUs => format!("Not recorded by {agents}: type /usage there to see it."),
            Self::ZhCn => format!("{agents} 不在本机记录额度，在其中输入 /usage 可以查看。"),
        }
    }

    // The lists.

    pub(crate) fn usage_show_all(self, count: usize) -> String {
        let count = self.usage_count(count as f64);
        match self {
            Self::EnUs => format!("Show all {count}"),
            Self::ZhCn => format!("显示全部 {count} 项"),
        }
    }

    pub(crate) const fn usage_show_fewer(self) -> &'static str {
        self.words(words("Show fewer", "收起"))
    }

    /// How many a list leaves out for good.
    pub(crate) fn usage_more(self, count: usize) -> String {
        let count = self.usage_count(count as f64);
        match self {
            Self::EnUs => format!("{count} more"),
            Self::ZhCn => format!("另有 {count} 项"),
        }
    }

    /// What the member `key` of `dimension` is called that the records give no name.
    pub(crate) fn usage_unnamed(self, dimension: Dimension, key: &str) -> Option<&'static str> {
        Some(self.words(match (dimension, key) {
            (Dimension::Model, _) => words("Unnamed model", "未注明的模型"),
            (Dimension::Project, _) => words("No folder", "没有文件夹"),
            (Dimension::Worktree, _) => words("Outside worktrees", "工作树以外"),
            (Dimension::Writer, "main") => words("Main Agent", "主 Agent"),
            (Dimension::Writer, _) => words("Sub-agents", "子 Agent"),
            (Dimension::Speed, "standard") => words("Standard", "标准"),
            (Dimension::Speed, "fast") => words("Fast", "快速"),
            (Dimension::Speed, "ultrafast") => words("Ultrafast", "极速"),
            (Dimension::Speed, "flex") => words("Flex", "Flex"),
            (Dimension::Account, _) => words("Unknown account", "未知账号"),
            _ => return None,
        }))
    }

    /// What stands for a conversation without a title, or for those whose records are gone.
    pub(crate) const fn usage_untitled(self, recorded: bool) -> &'static str {
        self.words(if recorded {
            words("Untitled conversation", "未命名对话")
        } else {
            words("Older conversations", "更早的对话")
        })
    }

    // What the numbers are.

    pub(crate) const fn usage_about(self) -> &'static str {
        self.words(words("About these numbers", "关于这些数字"))
    }

    /// Where the numbers come from and what they are not. `priced` is the day of the price list, as
    /// `YYYY-MM-DD`.
    pub(crate) fn usage_about_lines(self, priced: &str, agents: &[String]) -> [String; 3] {
        let priced = self.usage_long_date(priced);
        let agents = self.usage_names(agents);
        match self {
            Self::EnUs => [
                format!(
                    "The cost is an estimate at the API prices of {priced}. A subscription is \
                     billed differently."
                ),
                "Everything comes from the records the Agents keep on your machines. Requests an \
                 Agent makes for itself without writing them down, such as for a title, are \
                 missing."
                    .to_owned(),
                format!("Agents that are counted: {agents}."),
            ],
            Self::ZhCn => [
                format!("费用按 {priced} 的 API 价格估算，订阅的收费方式不同。"),
                "数据都来自各个 Agent 留在你机器上的记录。Agent 自己发出但没有记下的请求不在内，\
                 例如生成标题。"
                    .to_owned(),
                format!("统计的 Agent：{agents}。"),
            ],
        }
    }

    pub(crate) const fn usage_hint(self, label: HintLabel) -> &'static str {
        self.words(match label {
            HintLabel::Filter => words("Filter", "筛选"),
            HintLabel::Unfilter => words("Remove filter", "取消筛选"),
            HintLabel::ShowTime => words("Look closer", "细看这段时间"),
            HintLabel::Several => words("Extend", "连选"),
            HintLabel::Back => words("Back", "返回"),
            HintLabel::Time => words("Time", "时间"),
            HintLabel::Earlier => words("Earlier", "更早"),
            HintLabel::Metric => words("Number", "数字"),
            HintLabel::Split => words("Colors", "上色"),
            HintLabel::Sort => words("Sort", "排序"),
            HintLabel::ShowAll => words("Show all", "显示全部"),
            HintLabel::ShowFewer => words("Show fewer", "收起"),
            HintLabel::Menu => words("Menu", "菜单"),
        })
    }
}

#[cfg(test)]
mod tests;

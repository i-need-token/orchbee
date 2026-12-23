//! Declared closed values and discoverable key examples.

pub(crate) const ORDER_VALUES: &[&str] = &["previous", "next", "first", "last"];
pub(crate) const CWD_VALUES: &[&str] = &["follow", "home", "current", "workspace"];
pub(crate) const OUTPUT_SOURCES: &[&str] = &["visible", "recent", "recent-unwrapped", "detection"];
pub(crate) const CAPTURE_SHELLS: &[&str] = &["posix", "fish", "powershell", "cmd"];
pub(crate) const KEY_VALUES: &[&str] = &[
    "enter",
    "escape",
    "tab",
    "backspace",
    "delete",
    "up",
    "down",
    "left",
    "right",
    "home",
    "end",
    "page-up",
    "page-down",
    "ctrl+c",
    "ctrl+d",
    "space",
    "insert",
    "f1",
    "f2",
    "f3",
    "f4",
    "f5",
    "f6",
    "f7",
    "f8",
    "f9",
    "f10",
    "f11",
    "f12",
    "f13",
    "f14",
    "f15",
    "f16",
    "f17",
    "f18",
    "f19",
    "f20",
    "f21",
    "f22",
    "f23",
    "f24",
    "f25",
    "plus",
    "minus",
    "semicolon",
    "slash",
    "ctrl+shift+a",
    "super+c",
    "alt+enter",
];
macro_rules! wait_conditions {
    ($($variant:ident => $word:literal),+ $(,)?) => {
        #[derive(Clone, Copy, Debug, Eq, PartialEq)]
        pub(crate) enum AgentWaitCondition { $($variant),+ }
        impl AgentWaitCondition {
            pub(crate) const fn as_str(self) -> &'static str { match self { $(Self::$variant => $word),+ } }
            pub(crate) fn parse(value: &str) -> Option<Self> { match value { $($word => Some(Self::$variant),)+ _ => None } }
        }
        pub(crate) const UNTIL_VALUES: &[&str] = &[$($word),+];
    };
}
wait_conditions! {
    Blocked => "blocked",
    Done => "done",
    NeedsAttention => "needs-attention",
    Failed => "failed",
    Succeeded => "succeeded",
    Canceled => "canceled",
    Interrupted => "interrupted",
    Working => "working",
    Idle => "idle",
    Unknown => "unknown",
    Ended => "ended",
    Fresh => "fresh",
    Stale => "stale",
    Disconnected => "disconnected",
}
macro_rules! mapped_values {
    ($values:ident, $parse:ident, $type:ty, {$($word:literal => $value:expr),+ $(,)?}) => {
        pub(crate) const $values: &[&str] = &[$($word),+];
        pub(crate) fn $parse(value: &str) -> Option<$type> {
            match value { $($word => Some($value),)+ _ => None }
        }
    };
}
use orchbee_workbench_protocol::{NotificationPosition, NotificationSound, PanelAgentState};
mapped_values!(PANEL_AGENT_STATES, panel_agent_state, PanelAgentState, {
    "idle" => PanelAgentState::Idle, "working" => PanelAgentState::Working,
    "blocked" => PanelAgentState::Blocked, "done" => PanelAgentState::Done,
    "error" => PanelAgentState::Error, "unknown" => PanelAgentState::Unknown,
});
mapped_values!(NOTIFICATION_POSITIONS, notification_position, NotificationPosition, {
    "top-left" => NotificationPosition::TopLeft, "top-right" => NotificationPosition::TopRight,
    "bottom-left" => NotificationPosition::BottomLeft, "bottom-right" => NotificationPosition::BottomRight,
});
mapped_values!(NOTIFICATION_SOUNDS, notification_sound, NotificationSound, {
    "none" => NotificationSound::None, "done" => NotificationSound::Done, "request" => NotificationSound::Request,
});
/// What `process list` orders the terminals, and the processes of each, by.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub(crate) enum ProcessSort {
    Name,
    Cpu,
    #[default]
    Memory,
    /// How long each has run.
    Time,
}
mapped_values!(PROCESS_SORTS, process_sort, ProcessSort, {
    "name" => ProcessSort::Name, "cpu" => ProcessSort::Cpu,
    "memory" => ProcessSort::Memory, "time" => ProcessSort::Time,
});
/// `browser open --placement`: beside the Panel, in a new Tab, in the floating window, or in a Peek.
pub(crate) const BROWSER_PLACEMENTS: &[&str] = &["beside", "tab", "float", "peek"];
/// `browser read --source`: the elements with their references, the visible text, or the console.
pub(crate) const BROWSER_READ_SOURCES: &[&str] = &["snapshot", "text", "console"];
/// `browser wait --until`: the load, or text or an address after the colon.
pub(crate) const BROWSER_WAIT_CONDITIONS: &[&str] = &["load", "text:", "url:"];
/// `browser send --scroll`.
pub(crate) const BROWSER_SCROLL_DIRECTIONS: &[&str] = &["up", "down", "left", "right"];
/// `browser send --key`: common keys as browsers name them; any other such name is accepted.
pub(crate) const BROWSER_KEYS: &[&str] = &[
    "Enter",
    "Tab",
    "Escape",
    "Backspace",
    "Delete",
    "Space",
    "ArrowUp",
    "ArrowDown",
    "ArrowLeft",
    "ArrowRight",
    "Home",
    "End",
    "PageUp",
    "PageDown",
];
/// The presets, offered first; `--color` also takes `#rrggbb`.
pub(crate) const MACHINE_COLORS: &[&str] = &crate::machines::Preset::NAMES;
/// `machine set-updates --to`: kept on this computer's version, or asked before installing.
pub(crate) const MACHINE_UPDATES: &[&str] = &["managed", "manual"];
pub(crate) const SHELLS: &[&str] = &["bash", "elvish", "fish", "powershell", "zsh"];
pub(crate) const FORMAT_VALUES: &[&str] = &["text", "json"];

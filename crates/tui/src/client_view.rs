//! Owns Client-local chrome, prefix bindings, overlay decisions, and presentation preferences,
//! emitting explicit backend or shell actions. It does not own canonical Workbench membership,
//! physical terminal state, or Server command settlement.

// module-layer: state
// Binding resolution moves to `input`.

/// Wide hosts show the sidebar by default: the default width still docks beside usable content.
pub(crate) const WIDE_VIEWPORT_MINIMUM_COLUMNS: u16 =
    crate::sidebar_width::SidebarWidth::DEFAULT.docked_host_columns();

mod bindings;
mod copy;
use crate::terminal_events::keys;
pub mod navigator;
pub mod notifications;
pub mod one_time_hints;
pub mod sessions;
pub mod sidebar_rows;
pub(crate) mod tab_list;

pub use bindings::Bindings;
pub(crate) use bindings::{PrefixAction, PrefixDesc};
pub(crate) use copy::{
    CopyHintLabel, CopyModeKey, CopySearchCommand, decide as copy_mode_key,
    footer_bindings as copy_footer_bindings, key_label as copy_key_label,
    search_command as copy_search_command,
};
pub(crate) use keys::{
    Binding, KeyLabelGlyphs, KeyLabels, LabelStyle, format_binding_with_glyphs, join_key_labels,
};
pub use keys::{KeyCode, KeyEvent, KeyKind, Modifiers, format_configuration_binding};

/// Effective Client colors for controller queries. Defaults are complete; only unobserved outer
/// cursor and ANSI slots remain absent. All present channels originate in validated RGB sources.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct TerminalQueryColors {
    pub(crate) foreground: u32,
    pub(crate) background: u32,
    pub(crate) cursor: Option<u32>,
    pub(crate) palette: [Option<u32>; 16],
}

impl TerminalQueryColors {
    /// `foreground` on `background` with no cursor or palette color, as a test host reports them.
    #[cfg(any(test, feature = "test-support"))]
    pub const fn fixture(foreground: u32, background: u32) -> Self {
        Self {
            foreground,
            background,
            cursor: None,
            palette: [None; 16],
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum ViewportClass {
    /// Below the Compact minimum width: the sidebar opens as a list over the whole window.
    Mobile,
    Narrow,
    Wide,
}

impl ViewportClass {
    pub(crate) const fn from_width(width: u16) -> Self {
        if width >= WIDE_VIEWPORT_MINIMUM_COLUMNS {
            Self::Wide
        } else if width >= crate::sidebar_width::COMPACT_MINIMUM_COLUMNS {
            Self::Narrow
        } else {
            Self::Mobile
        }
    }

    /// Narrow and Mobile hosts show the sidebar only on request; Wide keeps a visibility choice.
    const fn on_demand(self) -> bool {
        matches!(self, Self::Mobile | Self::Narrow)
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Overlay {
    BusinessSidebar,
    /// The Mobile tier's Tab list over the whole window.
    TabList,
    WorkbenchNavigator,
}

impl Overlay {
    /// A chrome list whose rows keep the pointer's tooltips and drags, as the chrome beneath an
    /// overlay would: the sidebar's overlay and the Tab list.
    pub(crate) const fn keeps_chrome_pointer(self) -> bool {
        matches!(self, Self::BusinessSidebar | Self::TabList)
    }
}

pub(crate) use crate::localization::PanelDirection;

pub(crate) use crate::localization::BackendAction;

pub use crate::client_actions::ClientAction;

pub use crate::localization::Notice;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ClientKey {
    ControlB,
    Escape,
    Enter,
    Tab,
    Left,
    Right,
    /// An unmodified character, Space among them.
    Plain(char),
    Other,
}

/// What the decision layer consumes: one typed key event, or a non-key
/// complete sequence (`NonKey`, e.g. an unknown CSI run under an armed
/// prefix). Owners never see raw bytes.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum PrefixInput {
    Key(KeyEvent),
    NonKey,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum ShellCommand {
    Exit,
    ForwardTerminal,
    None,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ClientActionDisposition {
    KeepNavigator,
    DismissNavigator,
    /// The action changed the rendered pane layout — a zoom toggle, or a
    /// focus move while zoomed — so the dispatcher re-observes geometry
    /// and invalidates the pointer hit map. The navigator disposition
    /// stays unchanged (kept).
    LayoutChanged,
    /// Native admission redirected the no-Workspace landing to one fresh
    /// Workspace launch. Preserve its shell entry intent across control ticks.
    WorkspaceCreationStarted,
}

impl ClientActionDisposition {
    pub(crate) fn changes_layout(self) -> bool {
        match self {
            Self::LayoutChanged => true,
            Self::WorkspaceCreationStarted => true,
            Self::KeepNavigator | Self::DismissNavigator => false,
        }
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ClientTransition {
    next: ClientView,
    action: Option<ClientAction>,
    shell: ShellCommand,
    layout_changed: bool,
}

impl ClientTransition {
    pub(crate) const fn prefix_active(&self) -> bool {
        self.next.prefix_active
    }

    pub(crate) fn action(&self) -> Option<ClientAction> {
        self.action.clone()
    }

    pub(crate) fn shell(&self) -> ShellCommand {
        self.shell
    }

    pub(crate) fn layout_changed(&self) -> bool {
        self.layout_changed
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum SidebarSurface {
    Docked(crate::sidebar_width::SidebarWidth),
    Hidden,
    Overlay(crate::sidebar_width::SidebarWidth),
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ClientView {
    /// Compile-time host admission received once at construction; nothing writes it afterwards.
    capabilities: crate::tui_capabilities::Capabilities,
    /// The build environment the sidebar marks; `None` for release and in pure UI traces.
    environment_marker: Option<crate::environment_marker::EnvironmentMarker>,
    /// The person's home folder, which a local Workspace's location line shows as `~`; `None`
    /// in pure UI traces.
    home_folder: Option<String>,
    /// Confirmed common setting values. `apply_user_preferences` is the single writer;
    /// `WorkbenchClientUi` receives its copy from here in the same settlement.
    user_preferences: Option<orchbee_workbench_protocol::UserSettingsValues>,
    pub machines: crate::machine_picker::Picker,
    bindings: std::sync::Arc<Bindings>,
    theme_name: Option<crate::tui_theme::ThemeName>,
    theme: Option<crate::tui_theme::Theme>,
    host_appearance: crate::host_appearance::HostAppearance,
    host_colors: crate::host_appearance::HostColors,
    color_level: crate::tui_theme::ColorLevel,
    no_color: bool,
    pub notifications: notifications::State,
    /// The Session switcher; the shell reads and changes the Sessions it shows.
    pub sessions: sessions::Switcher,
    /// The one-time hint this window shows; the shell counts the days of use and claims one first.
    pub one_time_hints: one_time_hints::OneTimeHints,
    /// What an Agent's row shows at its end; the shell keeps the choice for the computer.
    pub sidebar_rows: sidebar_rows::SidebarRows,
    pub window_title: Option<orchbee_workbench_protocol::WindowTitleSnapshot>,
    notice: Option<Notice>,
    notice_timer: crate::transient_notice::NoticeTimer<Notice>,
    configuration_warning: bool,
    // The newest settings snapshot found the file unparsable or unreadable.
    settings_file_unusable: bool,
    overlay: Option<Overlay>,
    // Some(false) still tracks a launch opened without a compact sidebar;
    // None means a newer intent has retired that launch's return permission.
    project_quick_entry_eligible: Option<bool>,
    pub(crate) navigator: navigator::Navigator,
    prefix_active: bool,
    /// Mirror of the `WorkbenchClientUi` copy-mode owner, written only by `settle_copy_mode`
    /// from the owner's current answer; it detects the exit edge for discovery.
    copy_mode_active: bool,
    /// Mirror of whether the copy capture slot holds the Find bar rather than keyboard copy.
    find_bar_active: bool,
    pub resize_pending: bool,
    viewport: ViewportClass,
    wide_sidebar_visible: bool,
    tab_list: tab_list::State,
    /// The pointer-capture release flag: `Ctrl+B m` and `--mouse off`
    /// release host mouse reporting; while released the status line carries
    /// the persistent indicator and every Client pointer gesture is inert.
    /// The dispatcher settles it only after the terminal mode write
    /// succeeded, so it always mirrors the armed state.
    pointer_released: bool,
}

impl ClientView {
    pub fn new(width: u16) -> Self {
        Self::with_capabilities(width, crate::tui_capabilities::Capabilities::all())
    }
    pub fn with_capabilities(
        width: u16,
        capabilities: crate::tui_capabilities::Capabilities,
    ) -> Self {
        Self {
            capabilities,
            environment_marker: None,
            home_folder: None,
            user_preferences: None,
            machines: crate::machine_picker::Picker::on_host(capabilities),
            bindings: std::sync::Arc::new(Bindings::default()),
            theme_name: None,
            theme: None,
            host_appearance: crate::host_appearance::HostAppearance::Unknown,
            host_colors: crate::host_appearance::HostColors::default(),
            color_level: crate::tui_theme::ColorLevel::Ansi16,
            no_color: false,
            notifications: notifications::State::default(),
            sessions: sessions::Switcher::default(),
            one_time_hints: one_time_hints::OneTimeHints::default(),
            sidebar_rows: sidebar_rows::SidebarRows::default(),
            window_title: None,
            notice: None,
            notice_timer: Default::default(),
            configuration_warning: false,
            settings_file_unusable: false,
            overlay: None,
            project_quick_entry_eligible: None,
            navigator: navigator::Navigator::default(),
            prefix_active: false,
            copy_mode_active: false,
            find_bar_active: false,
            resize_pending: false,
            viewport: ViewportClass::from_width(width),
            wide_sidebar_visible: true,
            tab_list: tab_list::State::default(),
            pointer_released: false,
        }
    }

    pub fn expire_notice(&mut self, now: orchbee_client_exchange::time::Instant) -> bool {
        if self.notice_timer.expired(self.notice, now) {
            self.notice = None;
            true
        } else {
            false
        }
    }

    /// The navigation hold keeps the last flushed frame only while nothing new must be seen.
    /// A notification or a one-shot notice such as dropped input renders now.
    pub fn permits_navigation_hold(&self) -> bool {
        self.notifications.empty() && self.notice.is_none()
    }

    pub(crate) const fn notice(&self) -> Option<Notice> {
        if self.notice.is_some() {
            return self.notice;
        }
        // The settings snapshot keeps the last valid values while the file cannot be used, so
        // the notice stays until a snapshot finds the file usable again.
        if self.settings_file_unusable {
            return Some(Notice::SettingsFileUnusable);
        }
        if self.configuration_warning {
            return Some(Notice::ConfigurationWarning);
        }
        None
    }

    /// Marks the build environment in the sidebar, which the Shell samples once at startup;
    /// release passes none and stays unmarked.
    pub fn mark_build_environment(
        &mut self,
        marker: Option<crate::environment_marker::EnvironmentMarker>,
    ) {
        self.environment_marker = marker;
    }

    pub(crate) const fn environment_marker(
        &self,
    ) -> Option<crate::environment_marker::EnvironmentMarker> {
        self.environment_marker
    }

    /// Host facts are sampled by the Shell, never by a render consumer.
    pub fn configure_home_folder(&mut self, home_folder: Option<String>) {
        self.home_folder = home_folder;
    }

    pub fn home_folder(&self) -> Option<&str> {
        self.home_folder.as_deref()
    }

    /// Host capabilities are sampled by the Shell, never by a render consumer.
    pub fn configure_no_color(&mut self, no_color: bool) {
        self.no_color = no_color;
    }

    pub const fn no_color(&self) -> bool {
        self.no_color
    }

    /// Host capabilities are sampled by the Shell, never by a render consumer.
    pub fn configure_color_level(&mut self, level: crate::tui_theme::ColorLevel) {
        self.color_level = level;
        if let Some(values) = &self.user_preferences {
            self.theme = Some(self.resolve_theme(crate::tui_theme::ColorPreferences::from(values)));
            return;
        }
        if let Some(name) = self.theme_name {
            self.configure_theme(name);
        }
    }

    /// Whether this host can show a named theme; Settings presents theme choices as unavailable
    /// otherwise.
    pub const fn named_themes_available(&self) -> bool {
        crate::tui_theme::named_themes_available(self.color_level)
    }

    /// System follows the settled host appearance: the outer terminal's reported background, or
    /// the operating system's appearance once the probe expires unanswered, as the GUI follows
    /// the operating system. A named theme paints its own canvas, so the terminal's unreported
    /// colors need not match it.
    fn resolve_theme(
        &self,
        preferences: crate::tui_theme::ColorPreferences<'_>,
    ) -> crate::tui_theme::Theme {
        let host = crate::tui_theme::Polarity::of_host(self.host_appearance);
        let theme = crate::tui_theme::Theme::resolve(preferences, host, self.color_level);
        self.with_host_glyphs(theme)
            .with_outer_host_colors(self.host_colors)
    }

    const fn with_host_glyphs(&self, theme: crate::tui_theme::Theme) -> crate::tui_theme::Theme {
        if self.capabilities.text_console {
            theme.for_text_console()
        } else {
            theme
        }
    }

    /// Resolve once from the original palette so reload cannot accumulate quantization loss.
    pub fn configure_theme(&mut self, name: crate::tui_theme::ThemeName) {
        self.theme_name = Some(name);
        if self.user_preferences.is_none() {
            let theme = crate::tui_theme::Theme::selected(name, self.color_level);
            self.theme = Some(self.with_host_glyphs(theme));
        }
    }

    pub const fn configured_theme(&self) -> Option<crate::tui_theme::Theme> {
        self.theme
    }

    /// Updates the sampled host polarity and resolves a confirmed System preference if present.
    pub(crate) fn configure_host_appearance(
        &mut self,
        appearance: crate::host_appearance::HostAppearance,
    ) -> bool {
        self.configure_host_terminal(appearance, self.host_colors)
    }

    /// The colors painted by this Client, independent of the Worker's platform appearance.
    pub(crate) fn host_default_colors(&self) -> Option<(u32, u32)> {
        if let Some(colors) = self.theme.and_then(|theme| theme.terminal_rgb_defaults()) {
            return Some(colors);
        }
        match (self.host_colors.foreground, self.host_colors.background) {
            (Some(foreground), Some(background)) => Some((foreground, background)),
            _ => None,
        }
    }

    /// Known query colors accompany each controller grant; unobserved outer ANSI slots stay unknown.
    pub fn terminal_query_colors(&self) -> Option<TerminalQueryColors> {
        let (foreground, background) = self.host_default_colors()?;
        let (cursor, palette) = self.theme.map_or(
            (self.host_colors.cursor, self.host_colors.palette),
            |theme| theme.terminal_query_palette(self.host_colors),
        );
        Some(TerminalQueryColors {
            foreground,
            background,
            cursor,
            palette,
        })
    }

    pub(crate) fn configure_host_terminal(
        &mut self,
        appearance: crate::host_appearance::HostAppearance,
        colors: crate::host_appearance::HostColors,
    ) -> bool {
        if self.host_appearance == appearance && self.host_colors == colors {
            return false;
        }
        self.host_appearance = appearance;
        self.host_colors = colors;
        if let Some(values) = &self.user_preferences {
            self.theme = Some(self.resolve_theme(crate::tui_theme::ColorPreferences::from(values)));
            return values.application_theme
                == orchbee_workbench_protocol::ApplicationAppearance::System;
        }
        if let Some(name) = self.theme_name {
            self.configure_theme(name);
        }
        false
    }

    /// Resolves only chrome and terminal default colors from a reversible local draft.
    pub fn preview_theme(
        &self,
        preview: crate::native_settings::AppearancePreview<'_>,
    ) -> crate::tui_theme::Theme {
        self.resolve_theme(preview.into())
    }

    pub fn apply_user_preferences(
        &mut self,
        values: orchbee_workbench_protocol::UserSettingsValues,
    ) {
        self.theme = Some(self.resolve_theme(crate::tui_theme::ColorPreferences::from(&values)));
        self.user_preferences = Some(values);
    }

    /// The confirmed preferences that `WorkbenchClientUi` receives after each settlement.
    pub const fn user_preferences(
        &self,
    ) -> Option<&orchbee_workbench_protocol::UserSettingsValues> {
        self.user_preferences.as_ref()
    }

    pub const fn capabilities(&self) -> crate::tui_capabilities::Capabilities {
        self.capabilities
    }

    pub fn effective_locale(
        &self,
        fallback: crate::localization::Locale,
    ) -> crate::localization::Locale {
        self.presentation_locale(fallback, None)
    }

    /// Resolves authored copy only; terminal bytes and notification policy remain confirmed.
    pub fn presentation_locale(
        &self,
        fallback: crate::localization::Locale,
        preview: Option<orchbee_workbench_protocol::SettingsLocale>,
    ) -> crate::localization::Locale {
        use orchbee_workbench_protocol::NativeCopyLocale;
        match preview
            .or_else(|| self.user_preferences.as_ref().map(|values| values.locale))
            .map(orchbee_workbench_protocol::SettingsLocale::native_copy)
        {
            Some(NativeCopyLocale::EnUs) => crate::localization::Locale::EnUs,
            Some(NativeCopyLocale::ZhCn) => crate::localization::Locale::ZhCn,
            Some(NativeCopyLocale::System) | None => fallback,
        }
    }

    pub const fn overlay(&self) -> Option<Overlay> {
        self.overlay
    }

    fn replace_overlay(&mut self, overlay: Option<Overlay>) {
        if overlay != Some(Overlay::TabList) {
            self.tab_list = tab_list::State::default();
        }
        self.overlay = overlay;
    }

    /// Whether the Mobile tier's Tab list covers the window.
    pub(crate) fn tab_list_open(&self) -> bool {
        self.overlay == Some(Overlay::TabList)
    }

    /// Opens the Tab list in place of any other overlay, the sidebar list among them; only the
    /// Mobile tier has one.
    pub(crate) fn open_tab_list(&mut self) {
        // A stopped Session's page has no Tabs to list.
        if self.viewport != ViewportClass::Mobile || self.tab_list_open() || self.sessions.stopped()
        {
            return;
        }
        self.project_quick_entry_eligible = None;
        self.machines.leave_sidebar_navigation();
        if self.navigator_active() {
            self.close_navigator(None);
        }
        self.replace_overlay(Some(Overlay::TabList));
    }

    pub(crate) fn close_tab_list(&mut self) -> bool {
        if !self.tab_list_open() {
            return false;
        }
        self.replace_overlay(None);
        true
    }

    pub(crate) const fn tab_list(&self) -> &tab_list::State {
        &self.tab_list
    }

    pub(crate) fn tab_list_mut(&mut self) -> Option<&mut tab_list::State> {
        self.tab_list_open().then_some(&mut self.tab_list)
    }

    pub(crate) fn navigator_active(&self) -> bool {
        self.overlay == Some(Overlay::WorkbenchNavigator)
    }

    /// Whether a view surface owns the keyboard without a capture: the navigator, sidebar
    /// navigation or the Tab list. Bracketed paste stays on while one does, so a paste reaches it
    /// as paste rather than as keys.
    pub(crate) fn surface_owns_input(&self) -> bool {
        self.navigator_active() || self.machines.sidebar_navigation_active() || self.tab_list_open()
    }

    pub(crate) fn close_navigator(&mut self, notice: Option<Notice>) {
        if self.navigator_active() {
            self.replace_overlay(None);
            self.prefix_active = false;
            self.navigator.close();
            self.notice = notice;
        }
    }

    pub(crate) fn close_navigator_for_source(&mut self, source: &navigator::DrawSource) -> bool {
        if !self.navigator_active() || !self.navigator.accepts_source(source) {
            return false;
        }
        self.close_navigator(None);
        true
    }

    pub const fn prefix_active(&self) -> bool {
        self.prefix_active
    }

    pub(crate) fn cancel_prefix(&mut self) {
        self.prefix_active = false;
    }

    pub const fn copy_mode_active(&self) -> bool {
        self.copy_mode_active
    }

    pub fn settle_copy_mode(&mut self, active: bool) {
        self.copy_mode_active = active;
    }

    pub(crate) const fn find_bar_active(&self) -> bool {
        self.find_bar_active
    }

    /// Settles the Find bar mirror from the owner's current answer.
    pub fn settle_find_bar(&mut self, active: bool) {
        self.find_bar_active = active;
    }

    /// Whether the notice shown reports what became of the person's own resize input.
    pub(crate) const fn resize_notice_shown(&self) -> bool {
        matches!(
            self.notice,
            Some(
                Notice::ResizeBusy
                    | Notice::ResizeFailed
                    | Notice::ResizeUnknown
                    | Notice::ResizeContended
                    | Notice::ResizeNoSplit
                    | Notice::ResizeLimit
            )
        )
    }

    pub fn clear_resize_notice(&mut self) {
        if self.resize_notice_shown() {
            self.notice = None;
        }
    }

    pub fn sidebar_surface(&self) -> SidebarSurface {
        let width = self.machines.sidebar_width();

        match self.viewport {
            ViewportClass::Wide if self.wide_sidebar_visible => SidebarSurface::Docked(width),
            viewport
                if viewport.on_demand()
                    && matches!(self.overlay, Some(Overlay::BusinessSidebar)) =>
            {
                SidebarSurface::Overlay(width)
            }
            ViewportClass::Mobile | ViewportClass::Narrow | ViewportClass::Wide => {
                SidebarSurface::Hidden
            }
        }
    }

    /// Whether the sidebar shows as the Mobile tier's list over the whole window.
    pub(crate) fn sidebar_screen(&self) -> bool {
        self.viewport == ViewportClass::Mobile && self.sidebar_surface() != SidebarSurface::Hidden
    }

    /// Whether the on-demand sidebar, the Mobile list or the Narrow overlay, covers the terminal.
    /// Typed input would otherwise reach a Panel whose cursor it hides, so the sidebar takes the
    /// keyboard while it shows and closing it returns the keyboard to that Panel.
    pub(crate) fn sidebar_covers_terminal(&self) -> bool {
        self.viewport.on_demand() && self.overlay == Some(Overlay::BusinessSidebar)
    }

    /// Consumes the original sidebar intent before applying an exact Ready return.
    pub fn complete_project_quick_entry(&mut self) -> bool {
        let eligible = self.project_quick_entry_eligible.take();
        if eligible != Some(true)
            || !self.viewport.on_demand()
            || self.overlay != Some(Overlay::BusinessSidebar)
            || self.prefix_active
            || self.copy_mode_active
            || self.machines.captures()
        {
            return false;
        }
        self.replace_overlay(None);
        self.machines.leave_sidebar_navigation();
        true
    }

    /// Shows the sidebar where this window has it: beside the content, or over it in a narrow one.
    fn show_sidebar(&mut self) {
        match self.viewport {
            ViewportClass::Wide => self.wide_sidebar_visible = true,
            ViewportClass::Mobile | ViewportClass::Narrow => {
                self.replace_overlay(Some(Overlay::BusinessSidebar));
            }
        }
    }

    /// Takes the keyboard to where the Project the person just made gets its first Workspace, in a
    /// sidebar shown for it; false while the sidebar does not list that row.
    pub(crate) fn enter_created_project(
        &mut self,
        project: &orchbee_workbench_protocol::WorkbenchProjectId,
    ) -> bool {
        if self.prefix_active
            || self.copy_mode_active
            || self.machines.captures()
            || !self.machines.enter_first_workspace(project)
        {
            return false;
        }
        self.project_quick_entry_eligible = None;
        self.show_sidebar();
        true
    }

    pub fn project_quick_entry_pending(&self) -> bool {
        self.project_quick_entry_eligible.is_some()
    }

    fn arm_project_quick_entry(&mut self) {
        self.project_quick_entry_eligible =
            Some(self.viewport.on_demand() && self.overlay == Some(Overlay::BusinessSidebar));
        self.machines.leave_sidebar_navigation();
        self.machines.reveal_sidebar_current();
    }

    /// Row/disclosure presses acquire Picker focus without a ClientAction.
    /// Settle that newer intent before Ready, even if navigation exits later.
    pub fn settle_project_quick_entry_intent(&mut self) {
        if self.machines.sidebar_navigation_active() {
            self.project_quick_entry_eligible = None;
        }
    }

    /// Crossing 60 columns keeps an open on-demand sidebar open in the other form, the mobile list
    /// or the narrow overlay; crossing 90 columns closes it, so Wide returns to its kept visibility.
    /// Leaving the Mobile tier closes the Tab list.
    pub fn resize(&mut self, width: u16) {
        let next = ViewportClass::from_width(width);
        if next == self.viewport {
            return;
        }
        let crosses_wide = next == ViewportClass::Wide || self.viewport == ViewportClass::Wide;
        self.viewport = next;
        if crosses_wide && self.overlay == Some(Overlay::BusinessSidebar) {
            self.replace_overlay(None);
        }
        // Only the Mobile tier has a Tab list; wider hosts show the strip it stands for.
        if next != ViewportClass::Mobile && self.overlay == Some(Overlay::TabList) {
            self.replace_overlay(None);
        }
        // Navigation never outlives the sidebar it moves through.
        if self.sidebar_surface() == SidebarSurface::Hidden {
            self.machines.leave_sidebar_navigation();
        }
    }

    pub(crate) fn report_backend_unavailable(&mut self, action: BackendAction) {
        self.notice = Some(Notice::BackendUnavailable(action));
    }

    pub(crate) fn report_terminal_input_unavailable(&mut self) {
        self.notice = Some(Notice::TerminalInputUnavailable);
    }

    /// A requested navigation has not landed; the refused input was sent nowhere.
    pub(crate) fn report_input_held_for_navigation(&mut self) {
        self.notice = Some(Notice::NavigationInputHeld);
    }

    /// The outer terminal announced a paste and then did not hand over its text.
    pub(crate) fn report_paste_not_received(&mut self) {
        self.notice = Some(Notice::PasteNotReceived);
    }

    /// The pending-focus queue overflowed or expired — the queued pointer
    /// input was dropped and the user sees why.
    pub(crate) fn report_pointer_input_dropped(&mut self) {
        self.notice = Some(Notice::PointerInputDropped);
    }

    /// Whether host pointer reporting is currently released (`Ctrl+B m` or
    /// `--mouse off`). Read by the status line's persistent indicator.
    pub const fn pointer_released(&self) -> bool {
        self.pointer_released
    }

    /// Settles the released flag after the terminal mode write succeeded.
    pub fn settle_pointer_released(&mut self, released: bool) {
        self.pointer_released = released;
    }

    /// An outside click on an open overlay dismisses it without producing a
    /// semantic action — the gesture is consumed, never forwarded beneath.
    pub(crate) fn dismiss_overlay(&mut self) {
        {
            self.project_quick_entry_eligible = None;
        }
        if self.navigator_active() {
            self.close_navigator(None);
            return;
        }
        self.replace_overlay(None);
        if self.sidebar_surface() == SidebarSurface::Hidden {
            self.machines.leave_sidebar_navigation();
        }
    }

    pub fn dismiss_focus_modes(&mut self) {
        self.machines.leave_sidebar_navigation();
        self.dismiss_overlay();
        self.prefix_active = false;
    }

    /// Applies the navigator settlement of a pointer-issued action. Pointer
    /// intents carry no `ClientTransition`; this is the same disposition
    /// effect `commit` applies for keyboard-issued actions.
    pub(crate) fn commit_pointer(&mut self, disposition: ClientActionDisposition) {
        {
            self.project_quick_entry_eligible = None;
            if disposition == ClientActionDisposition::WorkspaceCreationStarted {
                self.arm_project_quick_entry();
            }
        }
        if disposition == ClientActionDisposition::DismissNavigator
            && self.overlay == Some(Overlay::WorkbenchNavigator)
        {
            self.replace_overlay(None);
        }
    }

    pub fn configuration_notice(&mut self, notice: Notice) {
        self.notice = Some(notice);
    }

    /// Whether an Agent this window knows of, in any Session of this computer, waits for the
    /// person's answer.
    pub(crate) fn agent_waits(&self) -> bool {
        self.machines.agent_waits() || self.sessions.agent_waits()
    }

    /// Follows the newest settings snapshot's file status.
    pub fn settings_file(&mut self, file: &orchbee_workbench_protocol::SettingsFile) {
        use orchbee_workbench_protocol::SettingsFile;
        self.settings_file_unusable = matches!(
            file,
            SettingsFile::SyntaxError { .. } | SettingsFile::Unreadable { .. }
        );
    }

    pub(crate) fn configuration_warning(&mut self, present: bool) {
        self.configuration_warning = present;
        if !present && self.notice == Some(Notice::ConfigurationWarning) {
            self.notice = None;
        }
    }

    pub fn startup_notice(&mut self, notice: Notice) {
        self.notice = Some(notice);
    }
    pub fn workspace_navigation_unavailable(&mut self) {
        self.notice = Some(Notice::WorkspaceNavigationUnavailable);
    }
    /// The view of another Session of this computer that the Session switcher moved to:
    /// `template`, the view this TUI started with, keeping what this view learned of the host
    /// terminal, the pointer release and the sidebar, with the switcher closed on `current`. The
    /// settings reach it from the Session's Server, as they reach a starting TUI.
    pub fn for_switched_session(&self, template: &Self, current: String) -> Self {
        let mut next = template.clone();
        next.notice = None;
        next.inherit_host_terminal(self);
        next.pointer_released = self.pointer_released;
        next.wide_sidebar_visible = self.wide_sidebar_visible;
        next.sessions = self.sessions.switched(current);
        next.one_time_hints = self.one_time_hints;
        next.sidebar_rows = self.sidebar_rows;
        next
    }
    /// Takes on what `older`, the view this one replaces, learned of the host terminal: the
    /// appearance and colors it settled, which System and the terminal colors follow.
    pub fn inherit_host_terminal(&mut self, older: &Self) {
        self.configure_host_terminal(older.host_appearance, older.host_colors);
    }
    /// The Session switcher's switch did not happen, for the reason `notice` names.
    pub fn session_switch_refused(&mut self, hosts_tui: bool) {
        self.notice = Some(if hosts_tui {
            Notice::SessionHostsTui
        } else {
            Notice::SessionSwitchFailed
        });
    }
    /// A remembered answer the person asked for was not saved.
    pub fn password_not_saved(&mut self) {
        self.notice = Some(Notice::PasswordNotSaved);
    }
    /// A click on Update that changed nothing says why, and an update says what it reached; a
    /// click whose decision is still to come says nothing yet.
    pub fn update_refused(&mut self, switch: crate::update_status::UpdateSwitch) {
        self.notice = Some(match switch {
            crate::update_status::UpdateSwitch::Started => return,
            crate::update_status::UpdateSwitch::SessionUpdated => {
                if matches!(
                    self.notice,
                    Some(
                        Notice::SessionUpdating
                            | Notice::SessionUpdateWaiting { .. }
                            | Notice::UpdatingMachines(_)
                    )
                ) {
                    self.notice = None;
                }
                return;
            }
            crate::update_status::UpdateSwitch::HostReplacementWithdrawn => {
                self.machines.withdraw_host_replacement();
                Notice::SessionUpdatedMeanwhile
            }
            crate::update_status::UpdateSwitch::SessionUpdating => Notice::SessionUpdating,
            crate::update_status::UpdateSwitch::SessionWaiting { wait, moves_itself } => {
                Notice::SessionUpdateWaiting { wait, moves_itself }
            }
            crate::update_status::UpdateSwitch::HostReplacement => {
                self.machines.ask_host_replacement();
                return;
            }
            crate::update_status::UpdateSwitch::Restarting => Notice::UpdateRestarting,
            crate::update_status::UpdateSwitch::UpdatingMachines(count) => {
                Notice::UpdatingMachines(count)
            }
            crate::update_status::UpdateSwitch::Installing => Notice::UpdateInstalling,
            crate::update_status::UpdateSwitch::InstallFailed => Notice::UpdateInstallFailed,
            crate::update_status::UpdateSwitch::Unavailable
            | crate::update_status::UpdateSwitch::Leave => Notice::UpdateUnavailable,
        });
    }
    pub fn clear_workspace_navigation_notice(&mut self) {
        if matches!(self.notice, Some(Notice::WorkspaceNavigationUnavailable)) {
            self.notice = None;
        }
    }

    pub fn notification_unavailable(&mut self, unsupported: bool) {
        self.notice.get_or_insert(if unsupported {
            Notice::NotificationUnsupported
        } else {
            Notice::NotificationUnavailable
        });
    }
    pub fn window_title_unavailable(&mut self, unsupported: bool) {
        self.notice.get_or_insert(if unsupported {
            Notice::WindowTitleUnsupported
        } else {
            Notice::WindowTitleUnavailable
        });
    }

    pub fn bindings(&self) -> &Bindings {
        &self.bindings
    }

    pub(crate) fn configure_keys(&mut self, keys: &orchbee_user_settings::keys::KeySettings) {
        self.bindings = std::sync::Arc::new(Bindings::configured(keys));
        self.prefix_active = false;
    }

    /// Takes each configured command's name from the Server's catalog; see
    /// [`Bindings::name_configured_commands`].
    pub(crate) fn name_configured_commands(
        &mut self,
        catalog: &[orchbee_workbench_protocol::ConfiguredCommandDescriptor],
    ) {
        std::sync::Arc::make_mut(&mut self.bindings).name_configured_commands(catalog);
    }

    pub(crate) fn decide(&self, input: PrefixInput) -> ClientTransition {
        let mut next = self.clone();
        if self.prefix_active {
            let (action, shell) = next.decide_prefix(input);
            return ClientTransition {
                action: Some(action),
                shell,
                layout_changed: matches!(self.sidebar_surface(), SidebarSurface::Docked(_))
                    != matches!(next.sidebar_surface(), SidebarSurface::Docked(_)),
                next,
            };
        }

        if let PrefixInput::Key(event) = input
            && self.bindings.prefix.matches(event)
        {
            next.prefix_active = true;
            return ClientTransition {
                next,
                action: None,
                shell: ShellCommand::None,
                layout_changed: false,
            };
        }

        if let PrefixInput::Key(event) = input
            && let Some(member) = self.bindings.find(event, false)
        {
            let (action, shell) = next.decide_member(input, Some(member));
            return ClientTransition {
                layout_changed: self.sidebar_surface() != next.sidebar_surface(),
                next,
                action: Some(action),
                shell,
            };
        }
        ClientTransition {
            next,
            action: None,
            shell: ShellCommand::ForwardTerminal,
            layout_changed: false,
        }
    }

    pub(crate) fn decide_agent_board_prefix(&self, input: PrefixInput) -> ClientTransition {
        let transition = self.decide(input);
        if matches!(
            transition.action(),
            Some(
                ClientAction::ForwardLiteralPrefix
                    | ClientAction::DismissPrefix
                    | ClientAction::UnknownPrefix
            )
        ) {
            // The Start Agent picker owns input while visible. Literal,
            // canceled, and unknown local prefix results stay in that owner;
            // only a recognized global binding leaves through its action.
            ClientTransition {
                next: transition.next,
                action: None,
                shell: ShellCommand::None,
                layout_changed: false,
            }
        } else {
            transition
        }
    }

    /// Search admits the prefix for its own key alone: that key shows All or closes Search, and
    /// any other key after the prefix only dismisses the prefix, so no other action runs under
    /// Search.
    pub(crate) fn decide_search_prefix(&self, input: PrefixInput) -> ClientTransition {
        let transition = self.decide(input);
        match transition.action() {
            Some(ClientAction::OpenSearch) => transition,
            None if transition.prefix_active() => transition,
            _ => {
                let mut next = self.clone();
                next.prefix_active = false;
                ClientTransition {
                    next,
                    action: None,
                    shell: ShellCommand::None,
                    layout_changed: false,
                }
            }
        }
    }

    /// Semantic entry shared by menu activation and the binding decision layer.
    pub(crate) fn decide_action(&self, action: ClientAction) -> ClientTransition {
        let mut next = self.clone();
        next.prefix_active = false;
        next.notice = None;
        let (action, shell) = next.apply_action_decision(action);
        ClientTransition {
            layout_changed: self.sidebar_surface() != next.sidebar_surface(),
            next,
            action: Some(action),
            shell,
        }
    }

    fn apply_action_decision(&mut self, action: ClientAction) -> (ClientAction, ShellCommand) {
        {
            self.project_quick_entry_eligible = None;
            if matches!(
                action,
                ClientAction::RequestWorkspaceCreate
                    | ClientAction::RequestWorkspaceAtDirectory
                    | ClientAction::RequestQuickWorkspace
                    | ClientAction::RequestProjectQuickWorkspace
                    | ClientAction::RequestFirstWorkspace(_)
                    | ClientAction::RequestProjectCreate
                    | ClientAction::LeftWorktrees(crate::localization::LeftWorktreesAnswer::Reopen)
            ) {
                // Creation takes keyboard intent from the sidebar. Preserve the
                // visible overlay until the exact native Ready receipt returns;
                // a later sidebar focus will cancel that pending return instead.
                self.arm_project_quick_entry();
            }
        }
        match action {
            ClientAction::EnterCopyMode | ClientAction::FindInTerminal => {
                self.dismiss_focus_modes();
                (action, ShellCommand::None)
            }
            ClientAction::ToggleBusinessSidebar => {
                self.machines.leave_sidebar_navigation();
                self.toggle_sidebar();
                if self.sidebar_covers_terminal() {
                    self.machines.enter_sidebar_navigation();
                }
                (action, ShellCommand::None)
            }
            ClientAction::ToggleSidebarRowEnd(part) => {
                self.sidebar_rows.toggle(part);
                (action, ShellCommand::None)
            }
            ClientAction::OpenSettings => {
                self.dismiss_focus_modes();
                (action, ShellCommand::None)
            }
            // Without a browser the page's address shows in Settings, which takes the keyboard.
            ClientAction::OpenHintPage(_)
                if !self
                    .capabilities
                    .supports(crate::tui_capabilities::Capability::Browser) =>
            {
                self.dismiss_focus_modes();
                (action, ShellCommand::None)
            }
            ClientAction::FocusBusinessSidebar => {
                let was_active = self.machines.sidebar_navigation_active();
                self.dismiss_focus_modes();
                if self.machines.available && !was_active {
                    self.show_sidebar();
                    self.machines.enter_sidebar_navigation();
                }
                (action, ShellCommand::None)
            }
            ClientAction::OpenWorkbenchNavigator => {
                if self.overlay == Some(Overlay::WorkbenchNavigator) {
                    self.replace_overlay(None);
                    self.navigator.close();
                    (ClientAction::CloseWorkbenchNavigator, ShellCommand::None)
                } else {
                    {
                        self.dismiss_focus_modes();
                        self.prefix_active = false;
                        if !self.navigator.open() {
                            self.notice = Some(Notice::NavigatorChanged);
                            return (ClientAction::CloseWorkbenchNavigator, ShellCommand::None);
                        }
                    }
                    self.replace_overlay(Some(Overlay::WorkbenchNavigator));
                    (action, ShellCommand::None)
                }
            }
            ClientAction::StartAgent => {
                self.replace_overlay(None);
                (action, ShellCommand::None)
            }
            ClientAction::OpenSessions => {
                self.dismiss_focus_modes();
                self.prefix_active = false;
                if self.overlay != Some(Overlay::BusinessSidebar) {
                    self.replace_overlay(None);
                }
                self.sessions.open();
                (action, ShellCommand::None)
            }
            // Opening a card's Agent hands the keyboard to its Panel, as a chosen sidebar row does.
            ClientAction::OpenNotificationTarget if self.notifications.agent_card().is_some() => {
                self.dismiss_focus_modes();
                (action, ShellCommand::None)
            }
            // A card that expired after its menu row was drawn, or none at all, opens nothing.
            ClientAction::OpenNotificationTarget => {
                self.notice = Some(Notice::NoNotificationTarget);
                (action, ShellCommand::None)
            }
            ClientAction::Exit => (action, ShellCommand::Exit),
            _ => (action, ShellCommand::None),
        }
    }

    pub(crate) fn commit(
        &mut self,
        transition: ClientTransition,
        disposition: ClientActionDisposition,
    ) {
        let mut next = transition.next;
        if transition.action == Some(ClientAction::CreateTab)
            && disposition == ClientActionDisposition::WorkspaceCreationStarted
        {
            next.arm_project_quick_entry();
        }
        // A new Tab becomes the current one, so the list closes on it as on a chosen row.
        if transition.action == Some(ClientAction::CreateTab) {
            next.close_tab_list();
        }
        // The prefix's own way out takes the hint away too, as it does the notices that stay.
        if transition.action == Some(ClientAction::DismissPrefix) {
            next.one_time_hints.close();
        }
        if disposition == ClientActionDisposition::DismissNavigator
            && next.overlay == Some(Overlay::WorkbenchNavigator)
        {
            next.replace_overlay(None);
            next.navigator.close();
        }
        *self = next;
    }

    fn decide_prefix(&mut self, input: PrefixInput) -> (ClientAction, ShellCommand) {
        self.prefix_active = false;
        self.notice = None;

        let member = match input {
            PrefixInput::Key(event) => self.bindings.find(event, true).cloned(),
            PrefixInput::NonKey => None,
        };
        // The Session switcher has no configurable binding: while a build offers it, `s` opens it
        // unless a configured binding takes `s`.
        if member.is_none()
            && let PrefixInput::Key(event) = input
            && self.sessions.offered()
            && Binding::new(KeyCode::Char('s'), Modifiers::NONE).matches(event)
        {
            return self.apply_action_decision(ClientAction::OpenSessions);
        }
        self.decide_member(input, member.as_ref())
    }

    pub(crate) fn decide_navigator_prefix(&self, input: PrefixInput) -> ClientTransition {
        debug_assert!(self.navigator_active() && self.navigator.prefix);
        let mut next = self.clone();
        next.navigator.prefix = false;
        let (action, shell) = next.decide_prefix(input);
        if action == ClientAction::ForwardLiteralPrefix {
            // The capturing Navigator never forwards a literal prefix to the
            // covered pane.
            next.notice = self.notice;
            return ClientTransition {
                next,
                action: None,
                shell: ShellCommand::None,
                layout_changed: false,
            };
        }
        if matches!(
            &action,
            ClientAction::DismissPrefix | ClientAction::UnknownPrefix
        ) {
            // The Navigator's local prefix preserves its prior behavior:
            // canceling or failing to complete it does not dispatch a shell
            // action or replace the visible owner.
            next.notice = self.notice;
            return ClientTransition {
                next,
                action: None,
                shell: ShellCommand::None,
                layout_changed: false,
            };
        }
        if next.navigator_active() {
            // Global prefix actions replace the capturing Navigator unless
            // they are merely dismissing an uncompleted prefix.
            next.close_navigator(None);
        }
        ClientTransition {
            layout_changed: self.sidebar_surface() != next.sidebar_surface(),
            next,
            action: Some(action),
            shell,
        }
    }

    fn decide_member(
        &mut self,
        input: PrefixInput,
        member: Option<&bindings::PrefixMember>,
    ) -> (ClientAction, ShellCommand) {
        self.notice = None;
        let Some(member) = member else {
            self.notice = Some(Notice::UnknownPrefix);
            return (ClientAction::UnknownPrefix, ShellCommand::None);
        };
        match &member.action {
            PrefixAction::Client(action) => {
                let (action, _) = self.apply_action_decision(action.clone());
                (action, member.shell)
            }
            PrefixAction::SelectAgentDigit => {
                // The binding owns its digit even when Shift changes the input symbol.
                let bindings::KeySet::One(Binding {
                    code: KeyCode::Char(digit @ '1'..='9'),
                    ..
                }) = member.keys
                else {
                    return (ClientAction::UnknownPrefix, ShellCommand::None);
                };
                (ClientAction::FocusAgent(digit as u8 - b'1'), member.shell)
            }
            PrefixAction::SelectTabDigit => {
                let number = match input {
                    PrefixInput::Key(event) => match event.normalized() {
                        (KeyCode::Char(c), _) => c as u8 - b'0',
                        _ => 1,
                    },
                    PrefixInput::NonKey => 1,
                };
                (ClientAction::SelectTab(number), member.shell)
            }
            PrefixAction::SidebarToggle => {
                self.apply_action_decision(ClientAction::ToggleBusinessSidebar)
            }
            PrefixAction::NavigatorToggle => {
                self.apply_action_decision(ClientAction::OpenWorkbenchNavigator)
            }
        }
    }

    fn toggle_sidebar(&mut self) {
        match self.viewport {
            ViewportClass::Wide => {
                self.wide_sidebar_visible = !self.wide_sidebar_visible;
                self.replace_overlay(None);
            }
            ViewportClass::Mobile | ViewportClass::Narrow => {
                let overlay = if self.overlay == Some(Overlay::BusinessSidebar) {
                    None
                } else {
                    Some(Overlay::BusinessSidebar)
                };
                self.replace_overlay(overlay);
            }
        }
    }
}

/// Crate-internal `ClientView` operations the application's tests drive.
#[cfg(any(test, feature = "test-support"))]
pub trait ClientViewTestAccess {
    fn notice(&self) -> Option<Notice>;
    fn decide(&self, input: PrefixInput) -> ClientTransition;
    fn decide_action(&self, action: ClientAction) -> ClientTransition;
    fn commit(&mut self, transition: ClientTransition, disposition: ClientActionDisposition);
    fn configure_host_appearance(
        &mut self,
        appearance: crate::host_appearance::HostAppearance,
    ) -> bool;
    fn host_appearance(&self) -> crate::host_appearance::HostAppearance;
}

#[cfg(any(test, feature = "test-support"))]
impl ClientViewTestAccess for ClientView {
    fn notice(&self) -> Option<Notice> {
        ClientView::notice(self)
    }
    fn decide(&self, input: PrefixInput) -> ClientTransition {
        ClientView::decide(self, input)
    }
    fn decide_action(&self, action: ClientAction) -> ClientTransition {
        ClientView::decide_action(self, action)
    }
    fn commit(&mut self, transition: ClientTransition, disposition: ClientActionDisposition) {
        ClientView::commit(self, transition, disposition)
    }
    fn configure_host_appearance(
        &mut self,
        appearance: crate::host_appearance::HostAppearance,
    ) -> bool {
        ClientView::configure_host_appearance(self, appearance)
    }
    fn host_appearance(&self) -> crate::host_appearance::HostAppearance {
        self.host_appearance
    }
}

#[cfg(test)]
mod tests;

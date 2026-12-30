//! What the page shows and what is in flight: the confirmed values, the changes the person asked
//! for in order, and where focus is. Drawing and key decoding stay outside.
pub(super) mod machines;

use super::{
    About, Adjustment, Category, Choice, ChoicePicker, Confirmed, Entry, FileState, Group, Page,
    Row, SettingAvailability, SettingControl, SettingsDraw, Token,
    catalog::{self, Filter, Offers},
    changes::Changes,
    rows::KeyControl,
};
use crate::link_opening::LinkOpening;
use crate::terminal_text::line_editor::LineEditor;
pub(crate) use machines::STATUS_LINES;
use machines::{Listing, Machines};
use orchbee_workbench_protocol::{
    AgentStartSelector, ApplicationAppearance, SettingChange, SettingScalar, UserLaunchCommand,
    UserLaunchField, UserLaunchProfile, UserSettingsValues, parse_agent_arguments,
};

pub(crate) fn agent_yolo_overridden(
    values: &UserSettingsValues,
    provider: AgentStartSelector,
) -> bool {
    values
        .agent_launch
        .get(&provider)
        .and_then(|launch| parse_agent_arguments(&launch.arguments).ok())
        .is_some_and(|arguments| provider.overrides_yolo(&arguments))
}

/// What a frame lays the right column out by: the cells one line of a group's description has, the
/// cells one line of a row's description has, and the language, which the lines of a wrapping
/// description follow.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct Measure {
    pub(crate) width: u16,
    pub(crate) row_width: u16,
    pub(crate) locale: crate::localization::Locale,
}

/// The column that holds keyboard focus.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Pane {
    Categories,
    Rows,
}

/// Where a child page returns.
#[derive(Clone, Copy)]
pub(super) struct Navigation {
    pub(super) page: Page,
    pub(super) row: Row,
    pub(super) viewport: usize,
}

pub(super) struct PageState {
    pub(super) login_shell_supported: bool,
    /// The host saves machines, so the page lists Machines.
    pub(super) saved_machines: bool,
    pub(super) reduced_color: bool,
    pub(super) offers: Offers,
    pub(super) token: Token,
    pub(super) confirmed: Confirmed,
    pub(super) file: FileState,
    /// What the rows show: the confirmed values with every change in flight or waiting laid over
    /// them, and the launch-profile editor's catalog while it is open.
    pub(super) values: UserSettingsValues,
    pub(super) changes: Changes,
    pub(super) category: Category,
    pub(super) pane: Pane,
    pub(super) row: Row,
    pub(super) page: Page,
    pub(super) parents: Vec<Navigation>,
    /// First line of the right column the last frame drew, or the one a scroll asked for.
    pub(super) viewport: usize,
    pub(super) visible_rows: usize,
    /// Keyboard movement reveals the focused row; a wheel scroll keeps the viewport it chose.
    pub(super) follow_selection: bool,
    pub(super) activation_ready: bool,
    /// The current frame was painted: a click, wheel turn or painted control acts on what it shows.
    pub(super) drawn: bool,
    /// The last frame showed one column at a time.
    pub(super) narrow: bool,
    /// The language the last frame showed, which names a profile Add profile makes.
    pub(super) locale: crate::localization::Locale,
    /// The cells a line of a group's description had in the last frame.
    pub(super) description_width: u16,
    /// The cells a line of a row's description had in the last frame.
    pub(super) row_width: u16,
    pub(super) profile: usize,
    pub(super) argument: usize,
    pub(super) text: Option<LineEditor>,
    pub(super) invalid: bool,
    pub(super) invalid_field: Option<(usize, UserLaunchField)>,
    pub(super) confirm_delete: bool,
    pub(super) filter: LineEditor,
    pub(super) searching: bool,
    pub(super) picker: Option<ChoicePicker>,
    /// What Settings › Machines lists, from the facts the TUI last reported.
    pub(super) machines: Listing,
}

impl PageState {
    pub(super) fn entries(&self) -> Vec<Entry> {
        if let Some(entries) = machines::entries(self) {
            return entries;
        }
        catalog::entries(
            self.page,
            self.category,
            Filter::of(
                self.filter.text(),
                self.locale,
                &self.values,
                self.offers,
                &self.confirmed.published,
                self.confirmed.repositories.as_ref().map(Vec::len),
            ),
            self.picker
                .map(|picker| (picker.row(), Choice::options(picker.row()))),
            self.saved_machines,
        )
    }

    /// The rows that take focus, in reading order.
    pub(super) fn rows(&self) -> Vec<Row> {
        self.entries()
            .into_iter()
            .filter_map(|entry| match entry {
                Entry::Setting(row) => Some(row),
                _ => None,
            })
            .collect()
    }

    /// Lines an entry takes in the right column. A described heading adds its description; a
    /// heading after another group, and the settings-file line, start with a blank line.
    pub(super) fn height(&self, entry: Entry, first: bool, measure: Measure) -> usize {
        let gap = usize::from(!first);
        if self.page.one_line_rows() {
            return match entry {
                Entry::Heading(_) => gap + 1,
                _ => 1,
            };
        }
        match entry {
            Entry::Heading(group) => gap + 1 + self.description_lines(group, measure),
            Entry::Setting(
                Row::ThemeOption(_)
                | Row::AddMachine
                | Row::FindMachine
                | Row::AgentLaunchProvider(_),
            ) => 1,
            // A confirmation, Remove's or a Lent row's, takes every line it needs under the row's
            // name.
            Entry::Setting(row @ (Row::MachineRemove | Row::Lent(_))) => {
                1 + self
                    .machines
                    .confirmation(row, measure.locale)
                    .map_or(1, |text| {
                        crate::terminal_text::wrap_str(&text, usize::from(measure.row_width))
                            .len()
                            .max(1)
                    })
            }
            // How the machine is and what to do about it wraps whole.
            Entry::Setting(Row::MachineStatus) => 1 + self.machines.status_lines(measure),
            Entry::Setting(_) => 2,
            Entry::Option(_) | Entry::Note(_) | Entry::End | Entry::NoResults => 1,
            Entry::ConfigFile => 2,
        }
    }

    /// A group whose heading carries a description.
    pub(super) fn described(&self, group: Group) -> bool {
        match group {
            Group::LaunchProfiles
            | Group::AgentConfirmations
            | Group::QuotaResume
            | Group::AgentLaunch
            | Group::Lent => true,
            Group::LightThemes => self.values.application_theme == ApplicationAppearance::Dark,
            Group::DarkThemes => self.values.application_theme == ApplicationAppearance::Light,
            _ => false,
        }
    }

    /// The lines a group's description takes under its heading: none where the page shows it
    /// without one, every line a wrapping description needs, or else one.
    pub(super) fn description_lines(&self, group: Group, measure: Measure) -> usize {
        if !self.described(group) {
            return 0;
        }
        match group.description(measure.locale) {
            Some(description) if group.wraps() => {
                crate::terminal_text::wrap_str(description, usize::from(measure.width))
                    .len()
                    .max(1)
            }
            _ => 1,
        }
    }

    /// How the last frame laid the right column out.
    const fn measure(&self) -> Measure {
        Measure {
            width: self.description_width,
            row_width: self.row_width,
            locale: self.locale,
        }
    }

    /// Each entry's first line and height.
    fn spans(&self, entries: &[Entry], measure: Measure) -> Vec<(usize, usize)> {
        let mut line = 0;
        entries
            .iter()
            .enumerate()
            .map(|(index, entry)| {
                let height = self.height(*entry, index == 0, measure);
                let span = (line, height);
                line += height;
                span
            })
            .collect()
    }

    /// The lines the focused row, or the open list's candidate, takes.
    fn focus_span(&self, entries: &[Entry], spans: &[(usize, usize)]) -> Option<(usize, usize)> {
        let index = match self.picker {
            Some(picker) => entries
                .iter()
                .position(|entry| *entry == Entry::Option(picker.candidate()))?,
            None => entries
                .iter()
                .position(|entry| *entry == Entry::Setting(self.row))?,
        };
        let (start, height) = spans[index];
        // Keep a heading beside its group's first row whenever both fit.
        let start = match index.checked_sub(1).map(|previous| entries[previous]) {
            Some(Entry::Heading(_)) => spans[index - 1].0,
            _ => start,
        };
        Some((start, spans[index].0 + height - start))
    }

    pub(super) fn total_lines(&self) -> usize {
        let entries = self.entries();
        self.spans(&entries, self.measure())
            .last()
            .map_or(0, |(start, height)| start + height)
    }

    pub(super) fn first_visible(&self, visible: usize, measure: Measure) -> usize {
        let visible = visible.max(1);
        let entries = self.entries();
        let spans = self.spans(&entries, measure);
        let total = spans.last().map_or(0, |(start, height)| start + height);
        let requested = self.viewport.min(total.saturating_sub(visible));
        if !self.follow_selection {
            return requested;
        }
        let Some((start, height)) = self.focus_span(&entries, &spans) else {
            return requested;
        };
        if start < requested {
            start
        } else if start + height > requested + visible {
            (start + height).saturating_sub(visible).min(start)
        } else {
            requested
        }
    }

    /// Whether the focused row is wholly inside the drawn lines.
    pub(super) fn focus_drawn(&self, first: usize, visible: usize) -> bool {
        let entries = self.entries();
        let spans = self.spans(&entries, self.measure());
        let index = match self.picker {
            Some(picker) => entries
                .iter()
                .position(|entry| *entry == Entry::Option(picker.candidate())),
            None => entries
                .iter()
                .position(|entry| *entry == Entry::Setting(self.row)),
        };
        index.is_some_and(|index| {
            let (start, height) = spans[index];
            start >= first && start + height <= first + visible
        })
    }

    pub(super) fn presentation(
        &self,
        visible: usize,
        narrow: bool,
        measure: Measure,
    ) -> SettingsDraw {
        SettingsDraw {
            token: self.token,
            lines: Some((self.first_visible(visible, measure), visible)),
            narrow,
            locale: measure.locale,
            description_width: measure.width,
            row_width: measure.row_width,
        }
    }

    /// Focus stays on a row the page still shows; otherwise it moves to the first one.
    pub(super) fn settle_focus(&mut self) {
        let rows = self.rows();
        if !rows.contains(&self.row) {
            match rows.first() {
                Some(row) => self.row = *row,
                None if !self.page.is_child() => self.pane = Pane::Categories,
                None => {}
            }
        }
        if let Some(picker) = self.picker
            && !rows.contains(&picker.row())
        {
            self.picker = None;
        }
    }

    pub(super) fn show_category(&mut self, category: Category) {
        self.category = category;
        self.filter.clear();
        self.searching = false;
        self.picker = None;
        self.viewport = 0;
        self.follow_selection = true;
        self.row = self.rows().first().copied().unwrap_or(Row::Back);
    }

    /// About's Updates row, from the machine page whose Status row asked to update this computer.
    pub(super) fn show_updates(&mut self) {
        while self.page.is_child() && self.page != Page::Profiles {
            self.return_to_parent();
        }
        if self.page == Page::General {
            self.show_category(Category::About);
            self.pane = Pane::Rows;
            if self.rows().contains(&Row::Updates) {
                self.row = Row::Updates;
            }
        }
    }

    pub(super) fn enter_page(&mut self, page: Page, row: Row) {
        self.parents.push(Navigation {
            page: self.page,
            row: self.row,
            viewport: self.viewport,
        });
        self.page = page;
        self.row = row;
        self.pane = Pane::Rows;
        self.picker = None;
        self.viewport = 0;
        self.visible_rows = 0;
        self.follow_selection = true;
        self.activation_ready = false;
    }

    pub(super) fn return_to_parent(&mut self) {
        let leaving_machine = self.page == Page::Machine;
        let navigation = self.parents.pop().unwrap_or(Navigation {
            page: Page::General,
            row: self.page.opener(),
            viewport: 0,
        });
        self.page = navigation.page;
        self.row = navigation.row;
        self.viewport = navigation.viewport;
        self.visible_rows = 0;
        self.follow_selection = true;
        self.activation_ready = false;
        self.invalid = false;
        self.invalid_field = None;
        self.confirm_delete = false;
        if leaving_machine {
            self.machines.leave_page(&mut self.row);
        }
        self.settle_focus();
    }

    /// Shown values follow the newest confirmed ones with the changes in flight or waiting laid
    /// over them; the open launch-profile editor keeps its catalog.
    pub(super) fn follow_confirmed(&mut self) {
        let catalog = (self.page == Page::Profiles).then(|| self.values.launch_profiles.clone());
        self.values = self.changes.shown(&self.confirmed.values);
        if let Some(catalog) = catalog {
            self.values.launch_profiles = catalog;
        }
        let profiles = self.values.launch_profiles.profiles.len();
        self.profile = self.profile.min(profiles.saturating_sub(1));
        self.settle_focus();
    }

    pub(super) fn current_profile(&self) -> &UserLaunchProfile {
        let profiles = &self.values.launch_profiles.profiles;
        &profiles[self.profile.min(profiles.len() - 1)]
    }

    /// The edit that puts a row's keys back to their defaults. A theme line restores the slot of
    /// its list, which picking a theme there set, and leaves the other slot alone.
    pub(super) fn restore_changes(&self, row: Row) -> Vec<SettingChange> {
        let row = row.setting_row();
        if let Some(key) = row.agent_launch_key() {
            return orchbee_workbench_protocol::SettingPath::parse(&key)
                .map(|key| vec![SettingChange::Restore { key }])
                .unwrap_or_default();
        }
        if let Some(key) = row.key() {
            return [Some(key), row.replaced_key()]
                .into_iter()
                .flatten()
                .filter_map(|key| orchbee_workbench_protocol::SettingPath::parse(key).ok())
                .map(|key| SettingChange::Restore { key })
                .collect();
        }
        let Some(field) = row.setting().map(|metadata| metadata.key) else {
            return Vec::new();
        };
        orchbee_user_settings::values::value_changes(&self.values, &self.values, &[field])
    }

    /// The file sets one of this row's keys, so the row shows as changed and can be restored.
    pub(super) fn changed(&self, row: Row) -> bool {
        (!self.page.is_child() || row.agent_launch_key().is_some())
            && self.restore_changes(row).iter().any(|change| match change {
                SettingChange::Restore { key } => self.confirmed.sets(key.as_str()),
                SettingChange::Set { .. } => false,
            })
    }

    /// The value a row of a key the common values do not carry shows: the last value asked for,
    /// else the file's.
    pub(super) fn key_value(&self, row: Row) -> Option<&SettingScalar> {
        if let Some(value) = self.changes.value(row) {
            return value;
        }
        self.confirmed.scalar(row.key()?)
    }

    /// The text a text-key row shows: the last text asked for, else the file's value.
    pub(super) fn text_value(&self, row: Row) -> Option<&str> {
        match self.key_value(row) {
            Some(SettingScalar::Text(text)) => Some(text),
            _ => None,
        }
    }

    /// The choice a finite row shows.
    pub(super) fn choice(&self, row: Row) -> Option<Choice> {
        if row == Row::OpenLinks {
            return Some(Choice::OpenLinks(LinkOpening::spelled(
                self.text_value(row),
            )));
        }
        Choice::from_values(row, &self.values)
    }

    /// The shown values with `row`'s field back at its default, as a restore asks.
    pub(super) fn restored_values(&self, row: Row) -> UserSettingsValues {
        if let Row::AgentYolo(provider) | Row::AgentArguments(provider) = row {
            let mut values = self.values.clone();
            if let Some(launch) = values.agent_launch.get_mut(&provider) {
                if matches!(row, Row::AgentYolo(_)) {
                    launch.yolo = false;
                } else {
                    launch.arguments.clear();
                }
            }
            return values;
        }
        let restored = self.restore_changes(row);
        let names = |changes: &[SettingChange], key: &str| {
            changes.iter().any(|change| match change {
                SettingChange::Set { key: changed, .. } => changed.as_str() == key,
                SettingChange::Restore { .. } => false,
            })
        };
        let (Ok(serde_json::Value::Object(shown)), Ok(serde_json::Value::Object(defaults))) = (
            serde_json::to_value(&self.values),
            serde_json::to_value(UserSettingsValues::default()),
        ) else {
            return self.values.clone();
        };
        let mut values = shown.clone();
        for (member, default) in defaults {
            if shown.get(&member) == Some(&default) {
                continue;
            }
            let mut candidate = shown.clone();
            candidate.insert(member.clone(), default.clone());
            let Ok(candidate) =
                serde_json::from_value::<UserSettingsValues>(serde_json::Value::Object(candidate))
            else {
                continue;
            };
            let moved = orchbee_user_settings::values::value_changes(&self.values, &candidate, &[]);
            if restored.iter().any(|change| {
                let key = match change {
                    SettingChange::Set { key, .. } | SettingChange::Restore { key } => key,
                };
                names(&moved, key.as_str())
            }) {
                values.insert(member, default);
            }
        }
        serde_json::from_value(serde_json::Value::Object(values))
            .unwrap_or_else(|_| self.values.clone())
    }

    pub(super) fn enabled(&self, about: &About, machines: &Machines, row: Row) -> bool {
        // Machines' rows act through the facts the TUI reports, About's through the update state,
        // both independently of the settings file.
        if let Some(enabled) = machines::enabled(self, machines, row) {
            return enabled;
        }
        match row {
            Row::Version | Row::HintPage(_) | Row::WorktreeRepository(_) => return true,
            Row::Updates => return about.enabled(),
            Row::Back | Row::LaunchProfiles => return true,
            Row::AgentCommand(_) => return false,
            Row::AgentYolo(provider) => return !agent_yolo_overridden(&self.values, provider),
            Row::ThemeOption(_) => return !self.reduced_color,
            _ => {}
        }
        let catalog = &self.values.launch_profiles;
        let profile = self.current_profile();
        let arguments = match &profile.command {
            UserLaunchCommand::CustomExecutable { arguments, .. } => Some(arguments),
            UserLaunchCommand::SystemShell { .. } => None,
        };
        match row {
            row if row.setting().is_some_and(|metadata| {
                metadata.availability == SettingAvailability::TerminalDisplayThemeCustom
            }) =>
            {
                self.values.terminal_display_theme
                    == orchbee_workbench_protocol::TerminalDisplayAppearance::Custom
            }
            row if row.setting().is_some_and(|metadata| {
                metadata.availability == SettingAvailability::NamedThemes
            }) =>
            {
                !self.reduced_color
            }
            Row::Profile => catalog.profiles.len() > 1,
            Row::Login => {
                self.login_shell_supported
                    && matches!(profile.command, UserLaunchCommand::SystemShell { .. })
            }
            Row::Executable => arguments.is_some(),
            Row::Argument | Row::ArgumentValue | Row::DeleteArgument => {
                arguments.is_some_and(|args| self.argument < args.len())
            }
            Row::AddArgument => arguments.is_some_and(|args| args.len() < 128),
            Row::SetDefault => profile.id != catalog.default_profile_id,
            Row::AddProfile => catalog.profiles.len() < 64,
            Row::DeleteProfile => catalog.profiles.len() > 1,
            _ => true,
        }
    }

    pub(super) fn checked(&self, row: Row) -> Option<bool> {
        if let Some(flag) = row.flag() {
            return Some((flag.read)(&self.values));
        }
        if let Some(KeyControl::Flag { default }) = row.key_control() {
            return Some(match self.key_value(row) {
                Some(SettingScalar::Boolean(on)) => *on,
                _ => default,
            });
        }
        match row {
            Row::AgentYolo(provider) => Some(
                !agent_yolo_overridden(&self.values, provider)
                    && self
                        .values
                        .agent_launch
                        .get(&provider)
                        .is_some_and(|launch| launch.yolo),
            ),
            Row::Login => match &self.current_profile().command {
                UserLaunchCommand::SystemShell { login } => Some(*login),
                UserLaunchCommand::CustomExecutable { .. } => None,
            },
            _ => None,
        }
    }

    pub(super) fn adjustment(&self, row: Row) -> Option<Adjustment> {
        let bounded = |current: u64| {
            let Some(SettingControl::BoundedInteger {
                minimum, maximum, ..
            }) = row.setting().map(|metadata| metadata.control)
            else {
                unreachable!("integer preference metadata")
            };
            Adjustment {
                backward: current > minimum,
                forward: current < maximum,
            }
        };
        let cycle = |index: usize, len: usize| Adjustment {
            backward: len > 1 && index < len,
            forward: len > 1 && index < len,
        };
        match row {
            Row::CompletionThreshold => Some(bounded(u64::from(
                self.values.completion_reminder_minimum_seconds,
            ))),
            Row::Scrollback => Some(bounded(u64::from(self.values.scrollback_bytes))),
            Row::Profile => Some(cycle(
                self.profile,
                self.values.launch_profiles.profiles.len(),
            )),
            Row::Argument => Some(match &self.current_profile().command {
                UserLaunchCommand::CustomExecutable { arguments, .. } => {
                    cycle(self.argument, arguments.len())
                }
                UserLaunchCommand::SystemShell { .. } => Adjustment {
                    backward: false,
                    forward: false,
                },
            }),
            _ => None,
        }
    }
}

/// The page as the renderer, the key map and the text projections read it.
#[derive(Clone, Copy)]
pub(crate) struct PageView<'a> {
    pub(super) state: &'a PageState,
    about: &'a About,
    pub(super) machines: &'a Machines,
}

impl<'a> PageView<'a> {
    pub(super) const fn new(
        state: &'a PageState,
        about: &'a About,
        machines: &'a Machines,
    ) -> Self {
        Self {
            state,
            about,
            machines,
        }
    }
    /// The update state About's rows show.
    pub(crate) const fn about(self) -> &'a About {
        self.about
    }
    pub(crate) const fn token(self) -> Token {
        self.state.token
    }
    pub(crate) const fn page(self) -> Page {
        self.state.page
    }
    pub(crate) const fn category(self) -> Category {
        self.state.category
    }
    /// The categories the page lists, in order.
    pub(crate) const fn categories(self) -> &'static [Category] {
        Category::all(self.state.saved_machines)
    }
    pub(crate) const fn pane(self) -> Pane {
        self.state.pane
    }
    pub(crate) const fn selected(self) -> Row {
        self.state.row
    }
    pub(crate) const fn narrow(self) -> bool {
        self.state.narrow
    }
    pub(crate) fn query(self) -> &'a str {
        self.state.filter.text()
    }
    /// What the query matched of `row`, listed under `group`, in `locale`; none while no query
    /// lists rows.
    pub(crate) fn query_match(
        self,
        row: Row,
        group: Group,
        locale: crate::localization::Locale,
    ) -> Option<crate::search_match::SearchMatch> {
        let terms = crate::search_match::search_terms(self.query());
        if self.state.page != Page::General || terms.is_empty() {
            return None;
        }
        let category = Category::all(self.state.saved_machines)
            .iter()
            .copied()
            .find(|category| category.groups().contains(&group))?;
        catalog::query_match(row, category, group, &terms, locale)
    }
    pub(crate) const fn searching(self) -> bool {
        self.state.searching
    }
    pub(crate) fn search_cursor(self) -> usize {
        self.state.filter.cursor()
    }
    pub(crate) const fn picker(self) -> Option<ChoicePicker> {
        self.state.picker
    }
    /// The open row editor's text and cursor.
    pub(crate) fn text(self) -> Option<(&'a str, usize)> {
        self.state
            .text
            .as_ref()
            .map(|text| (text.text(), text.cursor()))
    }
    pub(crate) const fn invalid(self) -> bool {
        self.state.invalid
    }
    pub(crate) const fn invalid_field(self) -> Option<(usize, UserLaunchField)> {
        self.state.invalid_field
    }
    pub(crate) const fn confirm_delete(self) -> bool {
        self.state.confirm_delete
    }
    /// A confirmation holds the keyboard: deleting a profile, stopping a machine's terminals, or
    /// reclaiming a Lent row's.
    pub(crate) const fn confirming(self) -> bool {
        self.state.confirm_delete || self.state.machines.confirming()
    }
    pub(crate) const fn file(self) -> &'a FileState {
        &self.state.file
    }
    pub(crate) fn file_path(self) -> Option<&'a str> {
        self.state.confirmed.file_path.as_deref()
    }
    pub(crate) const fn values(self) -> &'a UserSettingsValues {
        &self.state.values
    }
    /// The row has a change in flight or waiting its turn.
    pub(crate) fn waits(self, row: Row) -> bool {
        self.state.changes.waits(row)
    }
    pub(crate) const fn profile(self) -> usize {
        self.state.profile
    }
    pub(crate) const fn argument(self) -> usize {
        self.state.argument
    }
    pub(crate) const fn login_shell_supported(self) -> bool {
        self.state.login_shell_supported
    }
    pub(crate) const fn reduced_color(self) -> bool {
        self.state.reduced_color
    }
    pub(crate) fn entries(self) -> Vec<Entry> {
        self.state.entries()
    }
    pub(crate) fn height(self, entry: Entry, first: bool, measure: Measure) -> usize {
        self.state.height(entry, first, measure)
    }
    pub(crate) fn description_lines(self, group: Group, measure: Measure) -> usize {
        self.state.description_lines(group, measure)
    }
    pub(crate) fn enabled(self, row: Row) -> bool {
        self.state.enabled(self.about, self.machines, row)
    }
    pub(crate) fn checked(self, row: Row) -> Option<bool> {
        self.state.checked(row)
    }
    pub(crate) fn adjustment(self, row: Row) -> Option<Adjustment> {
        self.state.adjustment(row)
    }
    /// The file sets this row, so it shows as changed and `Delete` restores its default.
    pub(crate) fn changed(self, row: Row) -> bool {
        self.state.changed(row)
    }
    pub(super) fn key_value(self, row: Row) -> Option<&'a SettingScalar> {
        self.state.key_value(row)
    }
    /// Where the shown `worktrees.path` puts the page's example branch.
    pub(crate) fn worktree_example(self) -> Option<String> {
        self.state
            .confirmed
            .worktree_example(self.state.text_value(Row::WorktreePath)?)
    }
    /// The repository a row lists; none for every other row.
    pub(crate) fn worktree_repository(
        self,
        row: Row,
    ) -> Option<&'a orchbee_workbench_protocol::WorktreeRepositorySettings> {
        let Row::WorktreeRepository(index) = row else {
            return None;
        };
        self.state
            .confirmed
            .repositories
            .as_ref()?
            .get(usize::from(index))
    }
    /// The reader refuses the file's list of repositories, so none of it applies.
    pub(crate) const fn worktree_repositories_refused(self) -> bool {
        self.state.confirmed.repositories_refused
    }
    /// The theme list whose slot the app shows now: the slot Appearance fixes, or under System
    /// the one of the host's polarity.
    pub(crate) fn in_use(self, group: Group, system_dark: bool) -> bool {
        let dark = match self.state.values.application_theme {
            ApplicationAppearance::Light => false,
            ApplicationAppearance::Dark => true,
            ApplicationAppearance::System => system_dark,
        };
        match group {
            Group::LightThemes => !dark,
            Group::DarkThemes => dark,
            _ => false,
        }
    }
    pub(crate) fn first_visible(self, visible: usize, measure: Measure) -> usize {
        self.state.first_visible(visible, measure)
    }
    pub(crate) fn presentation(
        self,
        visible: usize,
        narrow: bool,
        measure: Measure,
    ) -> SettingsDraw {
        self.state.presentation(visible, narrow, measure)
    }
}

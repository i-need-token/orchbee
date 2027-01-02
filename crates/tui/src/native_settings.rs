//! The Settings page: every change is one edit the Server applies at once. Storage, transport
//! and live application remain separate owners.

// module-layer: state

use crate::one_time_hint::OneTimeHint;
use crate::terminal_text::line_editor::{LengthLimit, LineEditor, LineKey};
use crate::tui_presentation::{GeometrySettlement, PresentationPhase};
use orchbee_workbench_protocol::{
    SettingChange, SettingScalar, SettingsFile, SettingsOperation, SettingsPlatform,
    SettingsSnapshot, UserSettingsValues,
};
mod about;
use about::About;
pub(crate) use about::PageRoute;
mod appearance;
pub(crate) use appearance::AppearancePreview;
mod catalog;
use catalog::Offers;
pub(crate) use catalog::{Category, Entry, Group, shown_name};
mod changes;
mod choices;
pub use choices::detect_installed_shells;
pub(crate) use choices::{Choice, ChoicePicker};
mod editing;
mod input;
use page::machines::{self, Machines};
mod metadata;
mod page;
use page::PageState;
pub(crate) use page::{Measure, PageView, Pane, STATUS_LINES, agent_yolo_overridden};
mod rows;
mod search;
#[cfg(any(test, feature = "test-support"))]
mod test_support;
#[cfg(test)]
mod tests;
mod text;
mod values;
pub(crate) use input::{footer_bindings, key_edit, key_edit_for_view};
#[cfg(test)]
use metadata::SettingEffect;
#[cfg(test)]
use metadata::SettingUnit;
pub(crate) use metadata::{SettingAvailability, SettingControl};
pub(crate) use rows::{Page, Row};
pub(crate) use values::scrollback_megabytes;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct Token(u64);
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum SettingsInputReadiness {
    Recovery,
    Interactive,
}
/// Current Settings capture intent projected by the feature owner.
///
/// Pending and suspended surfaces retain recovery capture without claiming
/// ordinary controls. Interactive capture additionally requires proof that
/// the current whole surface completed a paint.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct SettingsInputContext {
    pub(crate) token: Token,
    pub(crate) phase: PresentationPhase,
    pub(crate) readiness: SettingsInputReadiness,
    pub(crate) remaining_text_bytes: usize,
}
/// Geometry evidence returned by the Settings renderer for one completed frame: the right
/// column's first line and line count, and whether it showed one column at a time.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct SettingsDraw {
    token: Token,
    lines: Option<(usize, usize)>,
    narrow: bool,
    locale: crate::localization::Locale,
    /// The cells a line of a group's description had.
    description_width: u16,
    /// The cells a line of a row's description had.
    row_width: u16,
}
impl SettingsDraw {
    pub(crate) const fn surface(token: Token) -> Self {
        Self {
            token,
            lines: None,
            narrow: false,
            locale: crate::localization::Locale::EnUs,
            description_width: 0,
            row_width: 0,
        }
    }
    pub(crate) const fn token(self) -> Token {
        self.token
    }
}
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct Adjustment {
    pub(crate) backward: bool,
    pub(crate) forward: bool,
}
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum AdjustmentStep {
    Small,
    Large,
}
/// Painted controls act with the same authority as keys.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Control {
    Adjust {
        row: Row,
        forward: bool,
    },
    Back,
    Close,
    Search,
    Category(Category),
    /// Restores one row's keys to their defaults.
    Restore(Row),
    Choose(Choice),
}
/// The newest settings the Server confirmed: the revision orders observations, `values` are the
/// common values the file gives, `set` names the keys the file sets.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub(crate) struct Confirmed {
    pub(crate) revision: u64,
    pub(crate) values: UserSettingsValues,
    file_path: Option<String>,
    set: Vec<String>,
    /// The values of the keys the common values do not carry, which rows edit one each.
    keys: Vec<(&'static str, Option<SettingScalar>)>,
    /// The [`PUBLISHED_ROWS`] keys the Server publishes.
    published: Vec<&'static str>,
    /// The platform of the Session's computer, whose paths an example on the page uses.
    platform: Option<SettingsPlatform>,
}
/// The keys whose rows show only while the Server publishes them, as an older Session's Server
/// does not.
const PUBLISHED_ROWS: [&str; 13] = [
    "worktrees.path",
    "worktrees.base",
    crate::link_opening::KEY,
    "terminal.confirm_close",
    "agents.web_pages",
    "agents.plan_limits",
    "agents.plan_limits_auto_refresh",
    "agents.auto_allow.claude",
    "agents.auto_allow.codex",
    "agents.auto_allow.gemini",
    "agents.auto_allow.opencode",
    "agents.quota_resume.enabled",
    "agents.quota_resume.prompt",
];
impl Confirmed {
    pub(crate) fn of(snapshot: &SettingsSnapshot) -> Self {
        let scalar = |key: &'static str| {
            orchbee_workbench_protocol::SettingPath::parse(key)
                .ok()
                .and_then(|path| snapshot.values.get(&path).cloned().flatten())
        };
        let text = |key: &'static str| {
            (
                key,
                match scalar(key) {
                    Some(SettingScalar::Text(text)) => Some(text),
                    _ => None,
                },
            )
        };
        Self {
            revision: snapshot.revision.value(),
            values: orchbee_user_settings::values::snapshot_values(snapshot),
            file_path: snapshot.file_path.clone(),
            set: snapshot
                .set
                .iter()
                .map(|key| key.as_str().to_owned())
                .collect(),
            keys: vec![
                ("keys.prefix", scalar("keys.prefix")),
                (
                    "worktrees.path",
                    worktree_path(snapshot, text).map(SettingScalar::Text),
                ),
                ("worktrees.base", scalar("worktrees.base")),
                (crate::link_opening::KEY, scalar(crate::link_opening::KEY)),
                ("agents.web_pages", scalar("agents.web_pages")),
                ("agents.plan_limits", scalar("agents.plan_limits")),
                (
                    "agents.plan_limits_auto_refresh",
                    scalar("agents.plan_limits_auto_refresh"),
                ),
            ],
            published: PUBLISHED_ROWS
                .into_iter()
                .filter(|key| snapshot.values.keys().any(|path| path.as_str() == *key))
                .collect(),
            platform: Some(snapshot.platform),
        }
    }
    fn sets(&self, key: &str) -> bool {
        self.set.iter().any(|set| set == key)
    }
    /// Where the shown `worktrees.path` puts a branch of an example repository on the Session's
    /// computer; `None` for text that is no pattern.
    pub(crate) fn worktree_example(&self, pattern: &str) -> Option<String> {
        let root = match self.platform? {
            SettingsPlatform::Windows => r"C:\code\my-app",
            SettingsPlatform::Macos => "/Users/me/code/my-app",
            SettingsPlatform::Linux => "/home/me/code/my-app",
        };
        orchbee_workbench_protocol::WorktreePathPattern::parse(pattern)
            .ok()?
            .example(
                &orchbee_workbench_protocol::WorkbenchDirectoryPath::parse(root).ok()?,
                Some(WORKTREE_EXAMPLE_BRANCH),
            )
    }
    /// Whether the limits of Agents' plans are read, asked for and shown.
    fn plan_limits(&self) -> bool {
        !matches!(
            self.scalar("agents.plan_limits"),
            Some(SettingScalar::Boolean(false))
        )
    }
    /// The value of a key the common values do not carry.
    fn scalar(&self, key: &str) -> Option<&SettingScalar> {
        self.keys
            .iter()
            .find(|(candidate, _)| *candidate == key)
            .and_then(|(_, value)| value.as_ref())
    }
}
/// Whether `snapshot` has the limits of Agents' plans read, asked for and shown.
pub(crate) fn shows_plan_limits(snapshot: &SettingsSnapshot) -> bool {
    let value = orchbee_workbench_protocol::SettingPath::parse("agents.plan_limits")
        .ok()
        .and_then(|path| snapshot.values.get(&path));
    !matches!(value, Some(Some(SettingScalar::Boolean(false))))
}

/// The branch the Worktrees page's example places.
pub(crate) const WORKTREE_EXAMPLE_BRANCH: &str = "feature/login";

/// `worktrees.path` as the page shows it: the file's value, else the pattern the earlier
/// `worktrees.directory` stands for, else the default the snapshot lists.
fn worktree_path(
    snapshot: &SettingsSnapshot,
    text: impl Fn(&'static str) -> (&'static str, Option<String>),
) -> Option<String> {
    let set = |key: &str| snapshot.set.iter().any(|path| path.as_str() == key);
    let (_, path) = text("worktrees.path");
    if set("worktrees.path") {
        return path;
    }
    text("worktrees.directory")
        .1
        .and_then(|folder| {
            orchbee_workbench_protocol::WorktreePathPattern::for_directory(
                &folder,
                snapshot.file_path.as_deref(),
            )
        })
        .map(|pattern| pattern.as_str().to_owned())
        .or(path)
}
/// What the newest snapshot says of the settings file, for the page's file line. The values the
/// page shows stay the last valid ones whatever the file holds.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub(crate) enum FileState {
    /// The file parses, or there is none and the defaults apply.
    #[default]
    Usable,
    /// The file does not parse at `line` and `column`, both from one.
    SyntaxError {
        path: Option<String>,
        line: u32,
        column: u32,
    },
    /// The file exists but cannot be read, or is not a regular file.
    Unreadable { path: Option<String> },
}
impl FileState {
    pub(crate) fn of(snapshot: &SettingsSnapshot) -> Self {
        let path = snapshot.file_path.clone();
        match snapshot.file {
            SettingsFile::SyntaxError { line, column, .. } => {
                Self::SyntaxError { path, line, column }
            }
            SettingsFile::Unreadable { .. } => Self::Unreadable { path },
            SettingsFile::Ok {} | SettingsFile::Missing {} => Self::Usable,
        }
    }
}
#[derive(Clone, Copy, Debug)]
pub(crate) enum Edit {
    Next,
    Previous,
    #[cfg(any(test, feature = "test-support"))]
    Select(Row),
    /// `←`/`→`: moves between the columns, cycles a selector, or moves a text cursor.
    Adjust(bool),
    /// `Tab`/`Shift+Tab`: moves focus to the rows or back to the categories.
    Pane(bool),
    Activate,
    Cancel,
    Insert(char),
    Backspace,
    /// Deletes after a text cursor; on a changed row, restores its default.
    Delete,
    Home,
    End,
    /// A shared readline key (`Ctrl+U`/`K`/`W`/`Y`, `Alt+B`/`F`/`D`) in a text field.
    Line(LineKey),
    Search,
    Page(bool),
}
pub(crate) struct Submission {
    pub(crate) token: Token,
    pub(crate) operation: SettingsOperation,
}
#[derive(Clone, Copy)]
pub(crate) enum View<'a> {
    Loading { token: Token },
    Page(PageView<'a>),
}
impl View<'_> {
    pub(crate) const fn token(self) -> Token {
        match self {
            Self::Loading { token } => token,
            Self::Page(page) => page.token(),
        }
    }
}
#[derive(Default)]
enum State {
    #[default]
    Closed,
    Loading {
        token: Token,
        visible: bool,
    },
    Open(Box<PageState>),
}
#[derive(Default)]
pub(crate) struct Editor {
    login_shell_supported: bool,
    /// The host saves machines, so the page lists Machines.
    saved_machines: bool,
    reduced_color: bool,
    offers: Offers,
    /// About's mirror of the update state, followed while Settings is closed.
    about: About,
    /// Settings › Machines' mirror of the TUI's machine facts and the request made there.
    machines: Machines,
    /// Followed while Settings is closed, so a page that opens names the file at once.
    file: FileState,
    next: u64,
    state: State,
    /// Changes asked for outside the page, such as "Don't ask again" in a close question. They
    /// share the page's order: one in flight at a time.
    outside: changes::Changes,
    presentation: PresentationPhase,
    surface_presented: bool,
    /// Why a change the person asked for was not kept, for the Settings notice.
    notice: Option<crate::localization::SettingsNotice>,
    /// The category the page opening now shows first, instead of General, and the row it starts
    /// on there.
    landing: Option<(Category, Option<Row>)>,
    /// The newest settings the Server confirmed, followed while Settings is closed, which Search
    /// lists.
    latest: Option<Confirmed>,
}
impl Editor {
    pub(crate) fn new(
        login_shell_supported: bool,
        saved_machines: bool,
        page_route: PageRoute,
    ) -> Self {
        Self {
            login_shell_supported,
            saved_machines,
            about: About::new(page_route),
            ..Self::default()
        }
    }
    /// Named themes are unavailable on a host below truecolor; an open list of one closes
    /// without applying its candidate. Returns whether a visible page needs a new paint.
    pub(crate) fn configure_reduced_color(&mut self, reduced_color: bool) -> bool {
        if self.reduced_color == reduced_color {
            return false;
        }
        self.reduced_color = reduced_color;
        if let State::Open(page) = &mut self.state {
            page.reduced_color = reduced_color;
            if reduced_color
                && page.picker.is_some_and(|picker| {
                    picker.row().setting().is_some_and(|metadata| {
                        metadata.availability == SettingAvailability::NamedThemes
                    })
                })
            {
                page.picker = None;
            }
        }
        self.redraw();
        self.visible()
    }
    /// The web page settings show only while the Session serves web pages. Returns whether a
    /// visible page needs a new paint.
    pub(crate) fn configure_web_pages(&mut self, offered: bool) -> bool {
        self.offer(Offers {
            web_pages: offered,
            ..self.offers
        })
    }
    /// About offers the desktop app only while this computer has none. Returns whether a visible
    /// page needs a new paint.
    pub(crate) fn configure_desktop_app(&mut self, missing: bool) -> bool {
        self.offer(Offers {
            desktop_app: missing,
            ..self.offers
        })
    }
    /// Whether About offers the desktop app, which this computer does not have.
    pub(crate) const fn desktop_app_offered(&self) -> bool {
        self.offers.desktop_app
    }
    fn offer(&mut self, offers: Offers) -> bool {
        if self.offers == offers {
            return false;
        }
        self.offers = offers;
        if let State::Open(page) = &mut self.state {
            page.offers = offers;
            page.settle_focus();
        }
        self.redraw();
        self.visible()
    }
    fn allocate(&mut self) -> Option<Token> {
        self.next = self.next.checked_add(1)?;
        Some(Token(self.next))
    }
    pub(crate) fn open(&mut self) -> Option<Token> {
        if !matches!(self.state, State::Closed) {
            return None;
        }
        self.landing = None;
        let token = self.allocate()?;
        self.presentation = PresentationPhase::Pending;
        self.surface_presented = false;
        self.state = State::Loading {
            token,
            visible: true,
        };
        Some(token)
    }
    /// Opens on `category`'s rows, as Manage machines… opens Machines.
    pub(crate) fn open_at(&mut self, category: Category) -> Option<Token> {
        let token = self.open()?;
        self.landing = Some((category, None));
        Some(token)
    }
    /// Opens on About with the row of the page `hint` leads to in focus.
    pub(crate) fn open_at_page(&mut self, hint: OneTimeHint) -> Option<Token> {
        let token = self.open()?;
        self.landing = Some((Category::About, Some(Row::HintPage(hint))));
        Some(token)
    }
    /// Opens on the setting Search lists at `place`, its row in focus: Search goes to a setting
    /// and changes nothing.
    pub(crate) fn open_at_setting(&mut self, place: u16) -> Option<Token> {
        let (category, row) = search::landing(place, self.saved_machines)?;
        let token = self.open()?;
        self.landing = Some((category, Some(row)));
        Some(token)
    }
    pub(crate) fn loaded(&mut self, token: Token, snapshot: &SettingsSnapshot) -> bool {
        if !matches!(self.state, State::Loading { token: current, .. } if current == token) {
            return false;
        }
        if matches!(self.state, State::Loading { visible: false, .. }) {
            self.state = State::Closed;
            self.surface_presented = false;
            return false;
        }
        self.surface_presented = false;
        let Some(token) = self.allocate() else {
            self.state = State::Closed;
            return false;
        };
        self.file = FileState::of(snapshot);
        let confirmed = Confirmed::of(snapshot);
        let mut page = PageState {
            login_shell_supported: self.login_shell_supported,
            saved_machines: self.saved_machines,
            reduced_color: self.reduced_color,
            offers: self.offers,
            token,
            values: confirmed.values.clone(),
            confirmed,
            file: self.file.clone(),
            changes: changes::Changes::default(),
            category: Category::General,
            pane: Pane::Categories,
            row: Row::Language,
            page: Page::General,
            parents: Vec::new(),
            viewport: 0,
            visible_rows: 0,
            follow_selection: true,
            activation_ready: false,
            drawn: false,
            narrow: false,
            locale: crate::localization::Locale::EnUs,
            description_width: 0,
            row_width: 0,
            profile: 0,
            argument: 0,
            text: None,
            invalid: false,
            invalid_field: None,
            confirm_delete: false,
            filter: LineEditor::new(String::new(), LengthLimit::Bytes(256)),
            searching: false,
            picker: None,
            machines: machines::Listing::default(),
        };
        page.follow_machines(self.machines.facts());
        if let Some((category, row)) = self
            .landing
            .take()
            .filter(|(category, _)| Category::all(self.saved_machines).contains(category))
        {
            page.show_category(category);
            page.pane = Pane::Rows;
            // A theme slot lands on the theme in use, which its list shows as a row of its own.
            let row = row.map(|row| match Choice::from_values(row, &page.values) {
                Some(Choice::ColorTheme(theme)) => Row::ThemeOption(theme),
                _ => row,
            });
            if let Some(row) = row.filter(|row| page.rows().contains(row)) {
                page.row = row;
            }
        }
        page.settle_focus();
        self.follow_latest(&page.confirmed);
        self.state = State::Open(Box::new(page));
        true
    }
    /// Follows a newer snapshot: its values show at once under the changes still in flight or
    /// waiting, and its file state names a file the page cannot use. A file that stops being usable
    /// drops the waiting changes, with its reason shown once. Returns whether a visible page changed.
    pub(crate) fn observe(&mut self, snapshot: &SettingsSnapshot) -> bool {
        if self
            .latest
            .as_ref()
            .is_none_or(|latest| snapshot.revision.value() > latest.revision)
        {
            self.latest = Some(Confirmed::of(snapshot));
        }
        let file = FileState::of(snapshot);
        let file_changed = self.file != file;
        self.file = file;
        let State::Open(page) = &mut self.state else {
            return false;
        };
        page.file = self.file.clone();
        let newer = snapshot.revision.value() > page.confirmed.revision;
        let unusable = match &self.file {
            FileState::Usable => None,
            FileState::SyntaxError { .. } => Some(crate::localization::SettingsNotice::SyntaxError),
            FileState::Unreadable { .. } => Some(crate::localization::SettingsNotice::Unreadable),
        };
        let dropped = unusable.is_some() && page.changes.clear_waiting();
        if dropped {
            self.notice = unusable;
        }
        if newer {
            page.confirmed = Confirmed::of(snapshot);
        }
        if newer || dropped {
            page.follow_confirmed();
        }
        if !newer && !file_changed && !dropped {
            return false;
        }
        self.redraw();
        self.visible()
    }
    /// The Server applied the edit `token` names; the page shows the confirmed values.
    pub(crate) fn edited(&mut self, token: Token) -> bool {
        self.settle(token, false)
    }
    /// A read or an edit failed. A failed read closes the page; a refused or unanswered edit
    /// puts its row back to the confirmed value and drops that row's waiting change, while the
    /// other rows' changes keep their turn.
    pub(crate) fn failed(&mut self, token: Token) -> bool {
        if matches!(self.state, State::Loading { token: current, .. } if current == token) {
            self.state = State::Closed;
            self.surface_presented = false;
            return true;
        }
        self.settle(token, true)
    }
    fn settle(&mut self, token: Token, refused: bool) -> bool {
        if self.outside.settle(token, refused) {
            return true;
        }
        let State::Open(page) = &mut self.state else {
            return false;
        };
        if !page.changes.settle(token, refused) {
            return false;
        }
        page.follow_confirmed();
        self.redraw();
        true
    }
    pub(crate) fn visible(&self) -> bool {
        self.view().is_some()
    }
    pub(crate) const fn presentation(&self) -> PresentationPhase {
        self.presentation
    }
    pub(crate) fn input_context(&self) -> Option<SettingsInputContext> {
        let token = self.view()?.token();
        let readiness = if self.presentation.interactive() && self.surface_presented {
            SettingsInputReadiness::Interactive
        } else {
            SettingsInputReadiness::Recovery
        };
        Some(SettingsInputContext {
            token,
            phase: self.presentation,
            readiness,
            remaining_text_bytes: if readiness == SettingsInputReadiness::Interactive {
                self.remaining_text_bytes()
            } else {
                0
            },
        })
    }
    /// An edit the Server has not answered.
    pub(crate) fn in_flight(&self) -> bool {
        self.outside.in_flight()
            || matches!(&self.state, State::Open(page) if page.changes.in_flight())
    }
    /// The oldest waiting change, once the one before it is answered: one edit for its row.
    pub(crate) fn next_submission(&mut self) -> Option<Submission> {
        let waits = self.outside.ready()
            || matches!(&self.state, State::Open(page) if page.changes.ready());
        if !waits || self.in_flight() {
            return None;
        }
        let token = self.allocate()?;
        let changes = match &mut self.state {
            _ if self.outside.ready() => &mut self.outside,
            State::Open(page) => &mut page.changes,
            _ => return None,
        };
        let changes = changes.send(token)?.changes().to_vec();
        Some(Submission {
            token,
            operation: SettingsOperation::Edit { changes },
        })
    }
    /// Whether "Don't ask again" in a close question could keep its word: the Session has Ask
    /// before closing, that is on, and its settings file can take the change.
    pub(crate) fn can_stop_asking(&self) -> bool {
        self.file == FileState::Usable
            && !self.outside.waits(Row::ConfirmClose)
            && self.latest.as_ref().is_some_and(|latest| {
                latest.published.contains(&"terminal.confirm_close") && latest.values.confirm_close
            })
    }
    /// Asks for Ask before closing to be off, without the page.
    pub(crate) fn stop_asking(&mut self) {
        let Some(latest) = &self.latest else {
            return;
        };
        let mut requested = latest.values.clone();
        requested.confirm_close = false;
        let changes = orchbee_user_settings::values::value_changes(&latest.values, &requested, &[]);
        // Another Client may have turned it off since the question opened.
        if !changes.is_empty() {
            self.outside.push(changes::Change::new(
                Row::ConfirmClose,
                changes,
                None,
                &latest.values,
                &requested,
            ));
        }
    }
    /// Asks for a `change` no row shows, such as one repository's own default base, without the
    /// page. It takes its turn as the `row` its value stands in for.
    pub(crate) fn change_outside(&mut self, row: Row, change: SettingChange) {
        self.outside.push(changes::Change::unshown(row, change));
    }
    /// Drops the changes asked for outside the page, whose answers can no longer arrive.
    pub(crate) fn forget_outside(&mut self) {
        self.outside = changes::Changes::default();
    }
    /// Why the last change was not kept, once.
    pub(crate) fn take_notice(&mut self) -> Option<crate::localization::SettingsNotice> {
        self.notice.take()
    }
    pub(crate) fn retire(&mut self) {
        self.state = State::Closed;
        self.surface_presented = false;
        self.latest = None;
        self.forget_outside();
    }
    /// Keeps `confirmed` as the newest settings where nothing newer was seen.
    fn follow_latest(&mut self, confirmed: &Confirmed) {
        if self
            .latest
            .as_ref()
            .is_none_or(|latest| confirmed.revision > latest.revision)
        {
            self.latest = Some(confirmed.clone());
        }
    }
    /// The settings Search lists, in `locale`, as the newest confirmed values set them; none
    /// before the first values arrive.
    pub(crate) fn search_settings(
        &self,
        locale: crate::localization::Locale,
    ) -> Vec<crate::client_actions::SearchEntry> {
        self.latest
            .as_ref()
            .map(|confirmed| search::entries(confirmed, self.offers, self.saved_machines, locale))
            .unwrap_or_default()
    }
    /// The appearance the page shows: the confirmed or requested values, with an open list's
    /// candidate, or a focused theme line not yet in use, previewed over them.
    pub(crate) fn appearance_preview(&self) -> Option<AppearancePreview<'_>> {
        let State::Open(page) = &self.state else {
            return None;
        };
        let mut preview = AppearancePreview::of(&page.values);
        if let Some(picker) = page.picker {
            picker.candidate().preview(&mut preview);
        } else if let Row::ThemeOption(theme) = page.row
            && page.pane == Pane::Rows
            && !page.searching
            && page.text.is_none()
            && !page.reduced_color
            && !theme.current(&page.values)
        {
            Choice::ColorTheme(theme).preview(&mut preview);
        }
        Some(preview)
    }
    pub(crate) fn view(&self) -> Option<View<'_>> {
        match &self.state {
            State::Loading {
                token,
                visible: true,
            } => Some(View::Loading { token: *token }),
            State::Open(page) => Some(View::Page(PageView::new(page, &self.about, &self.machines))),
            _ => None,
        }
    }

    pub(crate) fn presented(&mut self, draw: SettingsDraw) {
        if self.view().is_none_or(|view| view.token() != draw.token()) {
            return;
        }
        self.presentation.presented();
        self.surface_presented = true;
        if let State::Open(page) = &mut self.state {
            page.drawn = true;
            page.narrow = draw.narrow;
            page.locale = draw.locale;
            page.description_width = draw.description_width;
            page.row_width = draw.row_width;
            if let Some((first, visible)) = draw.lines {
                page.visible_rows = visible;
                page.viewport = first;
                page.activation_ready = page.focus_drawn(first, visible);
            } else {
                page.visible_rows = 0;
                page.activation_ready = false;
            }
        }
    }
    pub(crate) fn not_presented(&mut self) {
        self.surface_presented = false;
        if let State::Open(page) = &mut self.state {
            page.drawn = false;
            page.activation_ready = false;
            page.visible_rows = 0;
        }
    }
    /// Settles an evaluated geometry block for this Settings incarnation.
    ///
    /// A first blocked frame refuses the surface without cancelling an accepted read or edit.
    /// Once a frame has been admitted, the same block only suspends interaction.
    pub(crate) fn geometry_blocked(&mut self) -> Option<GeometrySettlement> {
        self.view()?;
        self.not_presented();
        let settlement = self.presentation.geometry_blocked();
        if settlement == GeometrySettlement::Refused {
            self.state = match std::mem::take(&mut self.state) {
                State::Loading { token, .. } => State::Loading {
                    token,
                    visible: false,
                },
                State::Open(_) => State::Closed,
                State::Closed => unreachable!("visible settings state"),
            };
        }
        Some(settlement)
    }
    pub(crate) fn paste(&mut self, text: &str) {
        if self.surface_presented
            && let State::Open(page) = &mut self.state
        {
            let searching = page.searching;
            let editor = if searching {
                Some(&mut page.filter)
            } else {
                page.text.as_mut()
            };
            let Some(editor) = editor else { return };
            page.invalid = text.contains('\0') || editor.insert(text).is_err();
            page.invalid_field = None;
            if searching {
                page.viewport = 0;
                page.follow_selection = true;
                page.settle_focus();
            }
            self.redraw();
        }
    }
    pub(crate) fn reject_paste(&mut self) {
        if self.surface_presented
            && let State::Open(page) = &mut self.state
            && (page.text.is_some() || page.searching)
        {
            page.invalid = true;
            page.invalid_field = None;
            self.redraw();
        }
    }
    pub(crate) fn remaining_text_bytes(&self) -> usize {
        match &self.state {
            State::Open(page) if page.searching => {
                256_usize.saturating_sub(page.filter.text().len())
            }
            State::Open(page) => page.text.as_ref().map_or(0, |text| {
                page.row
                    .text_limit()
                    .unwrap_or(0)
                    .saturating_sub(text.text().len())
            }),
            _ => 0,
        }
    }
    fn redraw(&mut self) {
        let Some(token) = self.allocate() else {
            self.state = State::Closed;
            self.surface_presented = false;
            return;
        };
        if let State::Open(page) = &mut self.state {
            page.token = token;
            page.drawn = false;
            page.activation_ready = page.follow_selection && self.surface_presented;
        }
    }

    /// Names this build's environment on About's Version row: none for a release build.
    pub(crate) const fn configure_environment(
        &mut self,
        environment: Option<crate::environment_marker::MarkedEnvironment>,
    ) {
        self.about.configure_environment(environment);
    }

    /// Follows the update state About shows; answers whether a visible page changed.
    pub(crate) fn observe_update(
        &mut self,
        update: Option<&str>,
        check: crate::update_status::UpdateCheck,
    ) -> bool {
        if !self.about.observe(update, check) {
            return false;
        }
        self.redraw();
        self.visible()
    }

    /// What the last press on About's Updates row asked for, once.
    pub(crate) fn take_update_request(&mut self) -> Option<crate::update_status::UpdateRequest> {
        self.about.take_request()
    }

    /// The page the last press on one of About's rows asked for, once.
    pub(crate) const fn take_page(&mut self) -> Option<OneTimeHint> {
        self.about.take_page()
    }

    /// Whether About shows: its category is open and no search replaces it.
    pub(crate) fn about_visible(&self) -> bool {
        matches!(
            &self.state,
            State::Open(page) if page.page == Page::General
                && page.category == Category::About
                && page.filter.text().is_empty()
        )
    }
}

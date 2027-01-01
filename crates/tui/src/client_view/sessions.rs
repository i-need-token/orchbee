//! The Session switcher's state: the Sessions the shell last read, the open menu with its search,
//! cursor and pages, and the one request the shell carries out at a time. It owns no I/O: the shell
//! reads and changes Sessions and hands every answer back. `Enter` switches to a row and `→` opens
//! its actions; `Esc` steps back one page.

// module-layer: state

mod notifications;

use super::{KeyCode, KeyEvent, KeyKind, Modifiers};
use crate::terminal_text::line_editor::{LengthLimit, LineEditor, LineKey};
use orchbee_agent_observation_protocol::AgentLaunchBinding;
use orchbee_workbench_protocol::{AgentCompletion, PanelAgentState};

/// The Session every environment starts when none is named.
pub const DEFAULT_SESSION: &str = "default";
/// The longest display name, in characters, as `session rename` takes it.
const LABEL_LIMIT: usize = 64;
/// The longest Session name: every character a name admits is one byte.
const NAME_LIMIT: usize = 64;
/// How far a field takes text past its rule, so the error row can say what is wrong.
const EDITOR_LIMIT: usize = 256;
/// Windows device names, refused in any letter case with or without an extension.
const DEVICES: [&str; 22] = [
    "con", "prn", "aux", "nul", "com1", "com2", "com3", "com4", "com5", "com6", "com7", "com8",
    "com9", "lpt1", "lpt2", "lpt3", "lpt4", "lpt5", "lpt6", "lpt7", "lpt8", "lpt9",
];

/// The state a switcher names; only the three that are not running show a word.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum RowState {
    Running,
    Starting,
    Stopping,
    Stopped,
}

/// One Session as the shell last read it.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Row {
    pub name: String,
    pub label: Option<String>,
    pub state: RowState,
    /// The terminals its Server runs, while one answers.
    pub terminals: Option<u32>,
    /// The Agents its Server lists; none while none answers or lists them.
    pub agents: Vec<Agent>,
    /// Its terminals on each remote machine; none while its Server does not say. For a stopped
    /// Session, those its binding record says still run there.
    pub machines: Vec<Machine>,
}

/// How many of a Session's terminals run on one machine other than this computer, and whether that
/// machine's remote node serves them.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Machine {
    pub machine: String,
    pub terminals: u32,
    pub reachable: bool,
}

/// One Agent a Session's Server lists, and where its terminal sits.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Agent {
    pub presentation_id: String,
    /// The terminal's incarnation, which a terminal that replaces it does not share.
    pub generation: String,
    /// Its Terminal Host's epoch and terminal, which opening the Agent checks the terminal against.
    pub host_epoch: String,
    pub host_terminal_id: String,
    /// Advances when the Agent's label or state changes.
    pub sequence: u64,
    pub agent: String,
    pub state: PanelAgentState,
    pub completion: AgentCompletion,
    pub workspace: String,
    pub tab: String,
    /// The Panel's place among its Tab's Panels, from 1.
    pub panel: u32,
    /// The terminal's place among its Panel's child terminals, from 1; none for the main one.
    pub child: Option<u32>,
}

impl Row {
    pub(crate) fn is_default(&self) -> bool {
        self.name == DEFAULT_SESSION
    }

    /// Whether `query`, trimmed and ignoring letter case, is part of the label or the name.
    fn matches(&self, label: &str, query: &str) -> bool {
        let wanted = query.trim().to_lowercase();
        wanted.is_empty()
            || label.to_lowercase().contains(&wanted)
            || self.name.to_lowercase().contains(&wanted)
    }
}

/// An Agent of a Session in the background that a notification announced, as its Server listed
/// it: opening it shows that Session and then the Agent, while the same terminal still hosts it.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AgentOpening {
    pub session: String,
    pub physical: AgentLaunchBinding,
    /// The Agent's label.
    pub agent: String,
}

/// One change the shell carries out.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Request {
    /// Show the Session `name`, starting it when it is stopped.
    Switch(String),
    /// Show the Session of an Agent a notification announced, then open that Agent.
    Open(Box<AgentOpening>),
    /// Start the Session this TUI shows again, from its stopped page.
    Start,
    Create {
        name: String,
        label: Option<String>,
        copy: Option<String>,
    },
    Rename {
        name: String,
        label: Option<String>,
    },
    Stop(String),
    Delete(String),
}

/// How a request ended.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Answer {
    Done,
    /// A Session of that name exists already.
    Taken,
    /// The Session runs, so it cannot be deleted.
    Running,
    Failed,
    /// It may or may not have finished.
    Unknown,
    /// The Session is the one whose terminal this TUI runs in.
    HostsThisTui,
}

/// One field of the New Session form.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum CreateField {
    Name,
    Label,
    From,
}

/// Why a typed Session name cannot name a new Session.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum NameProblem {
    Required,
    Characters,
    TooLong,
    Dot,
    Reserved,
    Taken,
}

/// The confirmations a row's actions open.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Confirm {
    Stop,
    Delete,
}

/// The entries of a row's actions menu.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum RowAction {
    Rename,
    Stop,
    Delete,
}

/// A row's actions: Rename always; Stop while it runs; Delete unless it is `default`, available
/// only once it is stopped.
pub(crate) fn row_actions(row: &Row) -> Vec<(RowAction, bool)> {
    let mut actions = vec![(RowAction::Rename, true)];
    if row.state == RowState::Running {
        actions.push((RowAction::Stop, true));
    }
    if !row.is_default() {
        actions.push((RowAction::Delete, row.state == RowState::Stopped));
    }
    actions
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct CreateForm {
    pub(crate) name: LineEditor,
    pub(crate) label: LineEditor,
    /// Whether the display name's field shows; until then the button that adds it has its place.
    pub(crate) label_shown: bool,
    /// The Session whose Agent settings and saved machines the new one copies; none takes defaults.
    pub(crate) copy: Option<String>,
    pub(crate) focus: CreateField,
    /// The name field was edited or submitted, so its error shows.
    pub(crate) touched: bool,
    pub(crate) failure: Option<Answer>,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum Page {
    List,
    /// The actions of the row `name`, with the cursor on one of them.
    Actions {
        name: String,
        cursor: usize,
    },
    Create(Box<CreateForm>),
    /// The starting point list the New Session form opened: Defaults, then every Session.
    StartingPoint {
        form: Box<CreateForm>,
        cursor: usize,
    },
    Rename {
        name: String,
        field: LineEditor,
        failure: Option<Answer>,
    },
    Confirm {
        kind: Confirm,
        name: String,
        failure: Option<Answer>,
    },
}

/// The row the menu's cursor is on: a Session, or New Session….
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum Cursor {
    Session(String),
    New,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct Menu {
    pub(crate) query: LineEditor,
    pub(crate) cursor: Cursor,
    pub(crate) page: Page,
    /// The request this menu waits for; while it runs only `Esc` acts.
    pub(crate) pending: Option<Request>,
    /// Changes with every page, so a pointer press never lands on a page it was not made on.
    pub(crate) token: u64,
}

/// A pointer target inside the switcher.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Control {
    /// The listed row at this index among the matching Sessions.
    Row(usize),
    /// The ▸ at that row's end.
    RowActions(usize),
    New,
    /// The entry at this index of the open actions menu or starting point list.
    Item(usize),
    /// The New Session form's Add a Display Name.
    AddLabel,
    /// A dialog's primary action.
    Submit,
    /// A dialog's Cancel, or a press outside the switcher.
    Back,
}

#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct Switcher {
    /// Whether this build offers the switcher; the shell decides once.
    offered: bool,
    /// The Session this TUI shows.
    current: String,
    rows: Vec<Row>,
    /// Whether the shell has read the Sessions at least once.
    read: bool,
    menu: Option<Menu>,
    request: Option<Request>,
    /// The Session this TUI shows was stopped and nothing serves it.
    stopped: bool,
    /// The request the stopped page's Start waits for.
    starting: bool,
    /// What `default` shows without a display name, in the language the TUI shows.
    default_label: &'static str,
    next_token: u64,
    /// Changes with every reading that changed the rows, so notifications observe each once.
    revision: u64,
    /// The opening a notification card asked for, while its switch runs.
    opening: Option<AgentOpening>,
    notifications: notifications::Notifications,
}

impl Switcher {
    /// The switcher for the Session `current`, offered as this build offers it.
    pub fn new(offered: bool, current: String) -> Self {
        Self {
            offered,
            current,
            ..Self::default()
        }
    }

    pub const fn offered(&self) -> bool {
        self.offered
    }

    pub fn current(&self) -> &str {
        &self.current
    }

    pub(crate) fn rows(&self) -> &[Row] {
        &self.rows
    }

    /// Whether an Agent of any Session of this computer waits for the person's answer.
    pub(crate) fn agent_waits(&self) -> bool {
        self.rows
            .iter()
            .flat_map(|row| &row.agents)
            .any(|agent| agent.state == PanelAgentState::Blocked)
    }

    pub(crate) fn current_row(&self) -> Option<&Row> {
        self.rows.iter().find(|row| row.name == self.current)
    }

    /// The label a notification names this TUI's Session by while two or more Sessions exist, as the
    /// switcher shows it; none with fewer, or before the first reading.
    pub fn notification_label(&self) -> Option<&str> {
        if self.rows.len() < 2 {
            return None;
        }
        self.current_row()
            .map(|row| Self::label(row, self.default_label))
    }

    /// The state the last reading found the Session this TUI shows in.
    pub fn current_state(&self) -> Option<RowState> {
        self.current_row().map(|row| row.state)
    }

    pub(crate) const fn menu(&self) -> Option<&Menu> {
        self.menu.as_ref()
    }

    /// Whether the switcher takes every key and press: its menu is open.
    pub const fn captures(&self) -> bool {
        self.menu.is_some()
    }

    /// Whether the shell should read the Sessions now and often: never read yet, or the menu is open.
    pub const fn wants_rows(&self) -> bool {
        self.offered && (!self.read || self.menu.is_some())
    }

    /// Whether the stopped page shows in place of the Session's Tabs and terminals.
    pub const fn stopped(&self) -> bool {
        self.stopped
    }

    /// Whether the stopped page's Start runs.
    pub(crate) const fn starting(&self) -> bool {
        self.starting
    }

    /// What `default` shows without a display name; true when it changed.
    pub fn set_default_label(&mut self, label: &'static str) -> bool {
        let changed = self.default_label != label;
        self.default_label = label;
        changed
    }

    /// Takes the newest Sessions the shell read; true when anything shown changed.
    pub fn replace_rows(&mut self, rows: Vec<Row>) -> bool {
        self.read = true;
        if rows == self.rows {
            return false;
        }
        self.revision = self.revision.wrapping_add(1);
        // A press armed on a row whose place another Session took no longer acts.
        let moved = rows.len() != self.rows.len()
            || rows
                .iter()
                .zip(&self.rows)
                .any(|(new, old)| new.name != old.name);
        self.rows = rows;
        // The Session this TUI shows takes the catalog's spelling: letter case tells no two apart.
        let spelled = self
            .rows
            .iter()
            .find(|row| row.name.eq_ignore_ascii_case(&self.current))
            .map(|row| row.name.clone());
        if let Some(name) = spelled {
            self.current = name;
        }
        if moved {
            let token = self.token();
            if let Some(menu) = &mut self.menu {
                menu.token = token;
            }
        }
        self.settle_cursor();
        true
    }

    /// The shell found the Session this TUI shows stopped while nothing serves it, or served
    /// again; true when it changed.
    pub fn set_stopped(&mut self, stopped: bool) -> bool {
        let changed = self.stopped != stopped;
        self.stopped = stopped;
        if !stopped {
            self.starting = false;
        }
        changed
    }

    /// What the switcher calls the Session `name`: the label of its row while it lists one, and
    /// otherwise the label a row without a display name shows.
    pub(crate) fn shown<'a>(&'a self, name: &'a str) -> &'a str {
        match self
            .rows
            .iter()
            .find(|row| row.name.eq_ignore_ascii_case(name))
        {
            Some(row) => Self::label(row, self.default_label),
            None if name.eq_ignore_ascii_case(DEFAULT_SESSION)
                && !self.default_label.is_empty() =>
            {
                self.default_label
            }
            None => name,
        }
    }

    /// The label a row shows: its display name, `Default` for an unnamed `default`, or its name.
    pub(crate) fn label<'a>(row: &'a Row, default_label: &'a str) -> &'a str {
        match &row.label {
            Some(label) => label,
            None if row.is_default() => default_label,
            None => &row.name,
        }
    }

    /// The matching rows, in the shell's order.
    pub(crate) fn listed(&self) -> Vec<&Row> {
        let query = self.menu.as_ref().map_or("", |menu| menu.query.text());
        self.rows
            .iter()
            .filter(|row| row.matches(Self::label(row, self.default_label), query))
            .collect()
    }

    fn listed_names(&self) -> Vec<String> {
        self.listed()
            .into_iter()
            .map(|row| row.name.clone())
            .collect()
    }

    fn row(&self, name: &str) -> Option<&Row> {
        self.rows.iter().find(|row| row.name == name)
    }

    fn token(&mut self) -> u64 {
        self.next_token = self.next_token.wrapping_add(1);
        self.next_token
    }

    /// Opens the menu with the cursor on the current Session; false when it is not offered.
    pub(crate) fn open(&mut self) -> bool {
        if !self.offered {
            return false;
        }
        if self.menu.is_none() {
            let token = self.token();
            self.menu = Some(Menu {
                query: LineEditor::new(String::new(), LengthLimit::Scalars(EDITOR_LIMIT)),
                cursor: Cursor::Session(self.current.clone()),
                page: Page::List,
                pending: None,
                token,
            });
            self.settle_cursor();
        }
        true
    }

    /// The request for the shell, once.
    pub fn take_request(&mut self) -> Option<Request> {
        self.request.take()
    }

    /// Whether the menu or the stopped page still waits for `request`: a switch that lands after
    /// the person left its menu is abandoned.
    pub fn awaits(&self, request: &Request) -> bool {
        match request {
            Request::Start => self.starting,
            Request::Open(opening) => self.opening.as_ref() == Some(&**opening),
            _ => self
                .menu
                .as_ref()
                .is_some_and(|menu| menu.pending.as_ref() == Some(request)),
        }
    }

    fn ask(&mut self, request: Request) {
        if let Some(menu) = &mut self.menu {
            menu.pending = Some(request.clone());
        }
        self.request = Some(request);
    }

    /// Opens the Agent a notification card about a Session in the background announced: asks the
    /// shell to show that Session, then the Agent. False while that Session is not listed or is
    /// the one on screen.
    pub(crate) fn open_agent(&mut self, opening: &AgentOpening) -> bool {
        if !self.offered || opening.session == self.current || self.row(&opening.session).is_none()
        {
            return false;
        }
        self.opening = Some(opening.clone());
        self.request = Some(Request::Open(Box::new(opening.clone())));
        true
    }

    /// The stopped page's Start; false while one runs.
    pub(crate) fn start(&mut self) -> bool {
        if !self.stopped || self.starting {
            return false;
        }
        self.starting = true;
        self.request = Some(Request::Start);
        true
    }

    /// How the request the shell carried out ended. A change that succeeded closes its page, and a
    /// new Session opens at once; a refusal or failure stays on its page.
    pub fn answer(&mut self, request: &Request, answer: Answer) {
        match request {
            Request::Start => {
                self.starting = false;
                return;
            }
            Request::Open(opening) => {
                if self.opening.as_ref() == Some(&**opening) {
                    self.opening = None;
                }
                return;
            }
            _ => {}
        }
        let Some(menu) = &mut self.menu else {
            return;
        };
        if menu.pending.as_ref() != Some(request) {
            return;
        }
        menu.pending = None;
        match (&mut menu.page, answer) {
            (Page::Create(form), Answer::Done) => {
                let name = form.name.text().to_owned();
                self.ask(Request::Switch(name));
            }
            (Page::Create(form), Answer::Taken) => {
                form.touched = true;
                form.focus = CreateField::Name;
                form.failure = Some(Answer::Taken);
            }
            (Page::Create(form), failure) => form.failure = Some(failure),
            (Page::Rename { failure, .. } | Page::Confirm { failure, .. }, Answer::Done) => {
                *failure = None;
                menu.page = Page::List;
            }
            (Page::Rename { failure, .. } | Page::Confirm { failure, .. }, answer) => {
                *failure = Some(answer);
            }
            // A switch that lands replaces this view; one that did not leaves the menu open.
            (Page::List | Page::Actions { .. } | Page::StartingPoint { .. }, _) => {}
        }
        if let Some(menu) = &mut self.menu {
            menu.token = menu.token.wrapping_add(1);
        }
    }

    /// The menu after the shell switched to the Session `current`: closed, with the rows kept.
    pub fn switched(&self, current: String) -> Self {
        Self {
            offered: self.offered,
            current,
            rows: self.rows.clone(),
            read: self.read,
            default_label: self.default_label,
            next_token: self.next_token,
            ..Self::default()
        }
    }

    /// Keeps the cursor on its Session while it is listed, else on the first listed row.
    fn settle_cursor(&mut self) {
        let listed = self.listed_names();
        let Some(menu) = &mut self.menu else {
            return;
        };
        let kept = match &menu.cursor {
            Cursor::Session(name) => listed.contains(name),
            Cursor::New => true,
        };
        if !kept {
            menu.cursor = listed
                .first()
                .map_or(Cursor::New, |name| Cursor::Session(name.clone()));
        }
    }

    /// One key while the menu is open; true when anything shown changed.
    pub(crate) fn key(&mut self, event: KeyEvent) -> bool {
        if event.kind == KeyKind::Release || self.menu.is_none() {
            return false;
        }
        let event = named(event);
        let plain = event.mods == Modifiers::NONE;
        if plain && event.code == KeyCode::Esc {
            self.back();
            return true;
        }
        if self
            .menu
            .as_ref()
            .is_some_and(|menu| menu.pending.is_some())
        {
            return false;
        }
        let page = self.menu.as_ref().map(|menu| menu.page.clone());
        match page {
            Some(Page::List) => self.list_key(event),
            Some(Page::Actions { .. } | Page::StartingPoint { .. }) => self.items_key(event),
            Some(Page::Create(_)) => self.create_key(event),
            Some(Page::Rename { .. }) => self.rename_key(event),
            Some(Page::Confirm { .. }) => {
                if plain && event.code == KeyCode::Enter {
                    self.submit();
                    return true;
                }
                false
            }
            None => false,
        }
    }

    /// Text pasted while the menu is open goes to the focused field.
    pub(crate) fn paste(&mut self, text: &str) -> bool {
        let Some(menu) = &mut self.menu else {
            return false;
        };
        if menu.pending.is_some() {
            return false;
        }
        let text = text.replace(['\r', '\n'], " ");
        let editor = match &mut menu.page {
            Page::List => &mut menu.query,
            Page::Create(form) => match form.focus {
                CreateField::Name => {
                    form.touched = true;
                    form.failure = None;
                    &mut form.name
                }
                CreateField::Label if form.label_shown => &mut form.label,
                CreateField::Label | CreateField::From => return false,
            },
            Page::Rename { field, failure, .. } => {
                *failure = None;
                field
            }
            _ => return false,
        };
        let changed = editor.insert(&text).is_ok();
        if changed {
            self.settle_cursor();
        }
        changed
    }

    /// `Esc`: a child page returns to the list, the list closes the menu.
    fn back(&mut self) {
        let Some(menu) = &mut self.menu else {
            return;
        };
        match &menu.page {
            Page::List => self.menu = None,
            Page::StartingPoint { form, .. } => {
                let mut form = form.clone();
                form.focus = CreateField::From;
                menu.page = Page::Create(form);
                menu.pending = None;
                menu.token = menu.token.wrapping_add(1);
            }
            _ => {
                menu.page = Page::List;
                menu.pending = None;
                menu.token = menu.token.wrapping_add(1);
            }
        }
    }

    fn list_key(&mut self, event: KeyEvent) -> bool {
        let listed = self.listed_names();
        let Some(menu) = &mut self.menu else {
            return false;
        };
        if let Some(key) = LineKey::for_key(event) {
            let changed = menu.query.apply(key) == Ok(true);
            if changed && key.edits_text() {
                self.settle_filtered();
            }
            return changed;
        }
        let plain = event.mods == Modifiers::NONE;
        match (event.mods, event.code) {
            (Modifiers::NONE, KeyCode::Backspace) => {
                let changed = menu.query.backspace();
                if changed {
                    self.settle_filtered();
                }
                changed
            }
            (mods, KeyCode::Char(character))
                if (mods == Modifiers::NONE || mods == Modifiers::NONE.with_shift())
                    && !character.is_control() =>
            {
                let changed = menu.query.insert(&character.to_string()).is_ok();
                if changed {
                    self.settle_filtered();
                }
                changed
            }
            (Modifiers::NONE, KeyCode::Space) => {
                let changed = menu.query.insert(" ").is_ok();
                if changed {
                    self.settle_filtered();
                }
                changed
            }
            (_, KeyCode::Up | KeyCode::Down) if plain => {
                let mut stops: Vec<Cursor> = listed.into_iter().map(Cursor::Session).collect();
                stops.push(Cursor::New);
                let at = stops
                    .iter()
                    .position(|stop| *stop == menu.cursor)
                    .unwrap_or(0);
                let next = if event.code == KeyCode::Up {
                    at.checked_sub(1).unwrap_or(stops.len() - 1)
                } else {
                    (at + 1) % stops.len()
                };
                menu.cursor = stops.swap_remove(next);
                true
            }
            (Modifiers::NONE, KeyCode::Right) => match menu.cursor.clone() {
                Cursor::Session(name) => self.open_actions(&name),
                Cursor::New => false,
            },
            (Modifiers::NONE, KeyCode::Enter) => match menu.cursor.clone() {
                Cursor::Session(name) => self.choose(&name),
                Cursor::New => self.open_create(),
            },
            _ => false,
        }
    }

    /// After the query changed: the cursor stays on its Session while it matches.
    fn settle_filtered(&mut self) {
        let listed = self.listed_names();
        if let Some(menu) = &mut self.menu {
            let kept = match &menu.cursor {
                Cursor::Session(name) => listed.contains(name),
                Cursor::New => listed.is_empty(),
            };
            if !kept {
                menu.cursor = listed
                    .first()
                    .map_or(Cursor::New, |name| Cursor::Session(name.clone()));
            }
        }
    }

    /// `Enter` on a row: the current Session closes the menu, any other one switches to it.
    fn choose(&mut self, name: &str) -> bool {
        if name == self.current {
            self.menu = None;
        } else {
            self.ask(Request::Switch(name.to_owned()));
        }
        true
    }

    fn open_actions(&mut self, name: &str) -> bool {
        if self.row(name).is_none() {
            return false;
        }
        let token = self.token();
        if let Some(menu) = &mut self.menu {
            menu.cursor = Cursor::Session(name.to_owned());
            menu.page = Page::Actions {
                name: name.to_owned(),
                cursor: 0,
            };
            menu.token = token;
        }
        true
    }

    fn open_create(&mut self) -> bool {
        let token = self.token();
        let Some(menu) = &mut self.menu else {
            return false;
        };
        menu.cursor = Cursor::New;
        menu.page = Page::Create(Box::new(CreateForm {
            name: LineEditor::new(String::new(), LengthLimit::Bytes(EDITOR_LIMIT)),
            label: LineEditor::new(String::new(), LengthLimit::Scalars(EDITOR_LIMIT)),
            label_shown: false,
            copy: None,
            focus: CreateField::Name,
            touched: false,
            failure: None,
        }));
        menu.token = token;
        true
    }

    /// The entries the open actions menu or starting point list holds, with their availability.
    pub(crate) fn items(&self) -> Vec<bool> {
        match self.menu.as_ref().map(|menu| &menu.page) {
            Some(Page::Actions { name, .. }) => self
                .row(name)
                .map(|row| row_actions(row).into_iter().map(|(_, on)| on).collect())
                .unwrap_or_default(),
            Some(Page::StartingPoint { .. }) => vec![true; self.rows.len() + 1],
            _ => Vec::new(),
        }
    }

    fn items_key(&mut self, event: KeyEvent) -> bool {
        if event.mods != Modifiers::NONE {
            return false;
        }
        let items = self.items();
        let Some(menu) = &mut self.menu else {
            return false;
        };
        let cursor = match &mut menu.page {
            Page::Actions { cursor, .. } | Page::StartingPoint { cursor, .. } => cursor,
            _ => return false,
        };
        match event.code {
            KeyCode::Up | KeyCode::Down => {
                let enabled: Vec<usize> = (0..items.len()).filter(|&i| items[i]).collect();
                if enabled.is_empty() {
                    return false;
                }
                let at = enabled.iter().position(|&i| i == *cursor).unwrap_or(0);
                let next = if event.code == KeyCode::Up {
                    at.checked_sub(1).unwrap_or(enabled.len() - 1)
                } else {
                    (at + 1) % enabled.len()
                };
                *cursor = enabled[next];
                true
            }
            KeyCode::Left => {
                self.back();
                true
            }
            KeyCode::Enter | KeyCode::Right => {
                let index = *cursor;
                self.activate_item(index)
            }
            _ => false,
        }
    }

    /// Opens the entry at `index` of the actions menu, or takes that starting point.
    fn activate_item(&mut self, index: usize) -> bool {
        let token = self.token();
        let Some(menu) = &mut self.menu else {
            return false;
        };
        match &menu.page {
            Page::Actions { name, .. } => {
                let Some(row) = self.rows.iter().find(|row| row.name == *name) else {
                    return false;
                };
                let Some(&(action, true)) = row_actions(row).get(index) else {
                    return false;
                };
                let name = name.clone();
                menu.page = match action {
                    RowAction::Rename => Page::Rename {
                        field: LineEditor::new(
                            row.label.clone().unwrap_or_default(),
                            LengthLimit::Scalars(EDITOR_LIMIT),
                        )
                        .select_all(),
                        name,
                        failure: None,
                    },
                    RowAction::Stop => Page::Confirm {
                        kind: Confirm::Stop,
                        name,
                        failure: None,
                    },
                    RowAction::Delete => Page::Confirm {
                        kind: Confirm::Delete,
                        name,
                        failure: None,
                    },
                };
            }
            // The starting point field opens its list, with the cursor on the current choice.
            Page::Create(form) => {
                let cursor = form
                    .copy
                    .as_ref()
                    .and_then(|copy| self.rows.iter().position(|row| row.name == *copy))
                    .map_or(0, |index| index + 1);
                menu.page = Page::StartingPoint {
                    form: form.clone(),
                    cursor,
                };
            }
            Page::StartingPoint { form, .. } => {
                let mut form = form.clone();
                form.copy = match index {
                    0 => None,
                    index => match self.rows.get(index - 1) {
                        Some(row) => Some(row.name.clone()),
                        None => return false,
                    },
                };
                form.focus = CreateField::From;
                menu.page = Page::Create(form);
            }
            _ => return false,
        }
        menu.token = token;
        true
    }

    fn create_key(&mut self, event: KeyEvent) -> bool {
        let token = self.token();
        let Some(menu) = &mut self.menu else {
            return false;
        };
        let Page::Create(form) = &mut menu.page else {
            return false;
        };
        let plain = event.mods == Modifiers::NONE;
        let shift_tab = event.code == KeyCode::Tab && event.mods == Modifiers::NONE.with_shift();
        let fields = [CreateField::Name, CreateField::Label, CreateField::From];
        let at = fields
            .iter()
            .position(|field| *field == form.focus)
            .unwrap_or(0);
        if shift_tab || (plain && event.code == KeyCode::Up) {
            form.focus = fields[at.checked_sub(1).unwrap_or(fields.len() - 1)];
            return true;
        }
        if plain && matches!(event.code, KeyCode::Tab | KeyCode::Down) {
            form.focus = fields[(at + 1) % fields.len()];
            return true;
        }
        if form.focus == CreateField::Label && !form.label_shown {
            return plain
                && matches!(event.code, KeyCode::Enter | KeyCode::Space)
                && self.show_label();
        }
        if plain && event.code == KeyCode::Enter {
            self.submit();
            return true;
        }
        if form.focus == CreateField::From {
            if plain && matches!(event.code, KeyCode::Space | KeyCode::Right) {
                let cursor = form
                    .copy
                    .as_ref()
                    .and_then(|copy| self.rows.iter().position(|row| row.name == *copy))
                    .map_or(0, |index| index + 1);
                menu.page = Page::StartingPoint {
                    form: form.clone(),
                    cursor,
                };
                menu.token = token;
                return true;
            }
            return false;
        }
        let name = form.focus == CreateField::Name;
        let editor = if name {
            &mut form.name
        } else {
            &mut form.label
        };
        let changed = edit(editor, event);
        if changed && name {
            form.touched = true;
            form.failure = None;
        }
        changed
    }

    /// Add a Display Name: its field takes the button's place, and the keyboard.
    fn show_label(&mut self) -> bool {
        let token = self.token();
        let Some(menu) = &mut self.menu else {
            return false;
        };
        let Page::Create(form) = &mut menu.page else {
            return false;
        };
        form.label_shown = true;
        form.focus = CreateField::Label;
        menu.token = token;
        true
    }

    fn rename_key(&mut self, event: KeyEvent) -> bool {
        if event.mods == Modifiers::NONE && event.code == KeyCode::Enter {
            self.submit();
            return true;
        }
        let Some(Menu {
            page: Page::Rename { field, failure, .. },
            ..
        }) = &mut self.menu
        else {
            return false;
        };
        let changed = edit(field, event);
        if changed {
            *failure = None;
        }
        changed
    }

    /// The problem with the New Session form's name, if any.
    pub(crate) fn name_problem(&self, name: &str) -> Option<NameProblem> {
        let stem = name.split('.').next().unwrap_or(name);
        if name.is_empty() {
            Some(NameProblem::Required)
        } else if !name
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'.' | b'_' | b'-'))
        {
            Some(NameProblem::Characters)
        } else if name.len() > NAME_LIMIT {
            Some(NameProblem::TooLong)
        } else if name.starts_with('.') || name.ends_with('.') {
            Some(NameProblem::Dot)
        } else if DEVICES
            .iter()
            .any(|device| stem.eq_ignore_ascii_case(device))
        {
            Some(NameProblem::Reserved)
        } else if self
            .rows
            .iter()
            .any(|row| row.name.eq_ignore_ascii_case(name))
        {
            Some(NameProblem::Taken)
        } else {
            None
        }
    }

    /// Whether a typed display name is longer than one may be; blank text clears it.
    pub(crate) fn label_too_long(label: &str) -> bool {
        label.chars().count() > LABEL_LIMIT
    }

    /// The open page's primary action, when its input is valid.
    fn submit(&mut self) {
        let Some(menu) = &self.menu else {
            return;
        };
        if menu.pending.is_some() {
            return;
        }
        let request = match &menu.page {
            Page::Create(form) => {
                let name = form.name.text().to_owned();
                let label = form.label.text().to_owned();
                let copy = form.copy.clone();
                let problem = self.name_problem(&name);
                let long = Self::label_too_long(&label);
                if let Some(Menu {
                    page: Page::Create(form),
                    ..
                }) = &mut self.menu
                {
                    form.touched = true;
                    if problem.is_some() || long {
                        form.focus = if problem.is_none() {
                            CreateField::Label
                        } else {
                            CreateField::Name
                        };
                        return;
                    }
                    form.failure = None;
                }
                Request::Create {
                    name,
                    label: typed_label(&label),
                    copy,
                }
            }
            Page::Rename { name, field, .. } => {
                if Self::label_too_long(field.text()) {
                    return;
                }
                Request::Rename {
                    name: name.clone(),
                    label: typed_label(field.text()),
                }
            }
            Page::Confirm { kind, name, .. } => match kind {
                Confirm::Stop => Request::Stop(name.clone()),
                Confirm::Delete => Request::Delete(name.clone()),
            },
            _ => return,
        };
        self.ask(request);
    }

    /// A press on `control` of the page painted with `token`; true when anything changed.
    pub(crate) fn control(&mut self, token: u64, control: Control) -> bool {
        let Some(menu) = &self.menu else {
            return false;
        };
        if control == Control::Back {
            self.back();
            return true;
        }
        if menu.token != token || menu.pending.is_some() {
            return false;
        }
        let listed = self.listed_names();
        match control {
            Control::Row(index) => listed.get(index).is_some_and(|name| {
                let name = name.clone();
                self.choose(&name)
            }),
            Control::RowActions(index) => listed.get(index).is_some_and(|name| {
                let name = name.clone();
                self.open_actions(&name)
            }),
            Control::New => self.open_create(),
            Control::Item(index) => self.activate_item(index),
            Control::AddLabel => self.show_label(),
            Control::Submit => {
                self.submit();
                true
            }
            Control::Back => false,
        }
    }
}

/// Plain editing of one single-line field; true when its text or caret moved.
/// The key as the menu reads it. A legacy terminal reports `Enter`, `Tab` and a space as the chords
/// they canonically are, `Ctrl+M`, `Ctrl+I` and a space character, so they are named again here.
fn named(event: KeyEvent) -> KeyEvent {
    let (code, mods) = match event.normalized() {
        (KeyCode::Char('m'), mods) if mods.ctrl => (
            KeyCode::Enter,
            Modifiers {
                ctrl: false,
                ..mods
            },
        ),
        (KeyCode::Char('i'), mods) if mods.ctrl => (
            KeyCode::Tab,
            Modifiers {
                ctrl: false,
                ..mods
            },
        ),
        (KeyCode::Char(' '), Modifiers::NONE) => (KeyCode::Space, Modifiers::NONE),
        _ => (event.code, event.mods),
    };
    KeyEvent {
        code,
        mods,
        ..event
    }
}

fn edit(editor: &mut LineEditor, event: KeyEvent) -> bool {
    if let Some(key) = LineKey::for_key(event) {
        return editor.apply(key) == Ok(true);
    }
    match (event.mods, event.code) {
        (Modifiers::NONE, KeyCode::Backspace) => editor.backspace(),
        (Modifiers::NONE, KeyCode::Delete) => editor.delete(),
        (Modifiers::NONE, KeyCode::Left) => editor.left(),
        (Modifiers::NONE, KeyCode::Right) => editor.right(),
        (Modifiers::NONE, KeyCode::Home) => editor.home(),
        (Modifiers::NONE, KeyCode::End) => editor.end(),
        (Modifiers::NONE, KeyCode::Space) => editor.insert(" ").is_ok(),
        (mods, KeyCode::Char(character))
            if (mods == Modifiers::NONE || mods == Modifiers::NONE.with_shift())
                && !character.is_control() =>
        {
            editor.insert(&character.to_string()).is_ok()
        }
        _ => false,
    }
}

/// The display name a field's text sets: none for blank text, else the text as typed.
fn typed_label(text: &str) -> Option<String> {
    (!text.trim().is_empty()).then(|| text.to_owned())
}

#[cfg(test)]
mod tests;

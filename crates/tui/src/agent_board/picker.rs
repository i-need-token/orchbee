//! The Start Agent picker: the task its modal owner holds while open.
//!
//! The picker lists the Session's Agent catalog in groups — recent, installed, then one folded
//! row for the providers its machine did not find or cannot check — filters them as the query changes, and hands
//! the chosen provider and its place to the composition. It never starts anything itself and
//! keeps no record: rows, their state and recency come from the catalog the Server sends.

use orchbee_connection_handshake::CapabilitySet;
use orchbee_workbench_protocol::{
    AgentCatalogEntryState, AgentCatalogLookup, AgentCatalogLookupStatus, WorkbenchAgentCatalog,
    WorkbenchPanelId,
};

use super::session_agents::SessionAgents;
use super::start::StartPlace;
use super::{AgentBoard, AgentBoardControl, AgentBoardControlTarget};
use crate::client_view::{Binding, KeyCode, KeyEvent, KeyKind, Modifiers};
use crate::localization::AgentStartStatus;
use crate::session_capabilities::SessionAction;
use crate::terminal_text::line_editor::{LengthLimit, LineEditor, LineKey};

mod place;
pub(crate) use place::{Elsewhere, Places, Unavailable};

#[cfg(test)]
mod tests;

const MAXIMUM_QUERY_BYTES: usize = 64;

/// At most this many providers lead the picker as recent.
const RECENT_LIMIT: usize = 3;

/// One listed group, in display order.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Group {
    Recent,
    Installed,
    NotFound,
    /// No lookup completed on the Session's machine, so nothing says what it has.
    NotChecked,
}

/// What a provider row shows on its right.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Meta {
    /// The line a start runs, such as `openclaw chat`.
    Command,
    /// The lookup, or an earlier start, found no command.
    NotFound,
    /// The command is generic or its check failed, so nothing says whether it is installed.
    CantCheck,
}

/// One list row.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Item {
    /// A group's heading; the Not found group's says which kinds the rows under it are.
    Heading {
        group: Group,
        /// `Some` exactly for [`Group::NotFound`].
        holds: Option<Holds>,
    },
    Provider {
        id: &'static str,
        group: Group,
        meta: Meta,
    },
    /// The folded Not found group, how many providers it holds and which kinds, which name it.
    Fold { count: usize, holds: Holds },
}

/// Which right-hand texts the Not found providers carry, so the fold row and the group's heading
/// say what they hold.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Holds {
    /// Every provider is [`Meta::NotFound`].
    NotFound,
    /// Every provider is [`Meta::CantCheck`].
    CantCheck,
    /// Some of each.
    Both,
}

impl Holds {
    /// The kinds a non-empty list of Not found group rows holds.
    fn of(rows: &[Row<'_>]) -> Self {
        let not_found = rows
            .iter()
            .filter(|row| row.state == AgentCatalogEntryState::NotFound)
            .count();
        match not_found {
            0 => Self::CantCheck,
            all if all == rows.len() => Self::NotFound,
            _ => Self::Both,
        }
    }
}

impl Item {
    const fn selectable(self) -> bool {
        !matches!(self, Self::Heading { .. })
    }

    const fn target(self) -> Option<Target> {
        match self {
            Self::Heading { .. } => None,
            Self::Provider { id, .. } => Some(Target::Provider(id)),
            Self::Fold { .. } => Some(Target::Fold),
        }
    }
}

/// What the status row reports about the catalog.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Status {
    /// The host or the Session's machine cannot start Agents.
    Unsupported,
    /// No catalog yet, or the first lookup is still running.
    Looking,
    /// No lookup completed and the last one failed or cannot run on that machine.
    CouldntCheck,
}

/// The cursor's identity, so it follows its row while the list changes.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Target {
    Provider(&'static str),
    Fold,
}

/// One catalog row as the picker lists it.
#[derive(Clone, Copy, Debug)]
struct Row<'a> {
    id: &'static str,
    product: &'a str,
    command: &'a str,
    state: AgentCatalogEntryState,
}

impl Row<'_> {
    /// Whether the query, already trimmed and lowercase, keeps this row: its product name, its
    /// command or its id contains it.
    fn matches(&self, query: &str) -> bool {
        query.is_empty()
            || self.product.to_lowercase().contains(query)
            || self.command.to_lowercase().contains(query)
            || self.id.contains(query)
    }
}

/// What the picker lists from: the Session's catalog, with each provider this Client's own start
/// found missing read as not found.
pub(crate) struct Sources<'a> {
    rows: Vec<Row<'a>>,
    /// Providers started most recently, newest first.
    recent: Vec<&'static str>,
    lookup: AgentCatalogLookup,
}

impl<'a> Sources<'a> {
    pub(crate) fn new(catalog: &'a WorkbenchAgentCatalog, missing: &[&'static str]) -> Self {
        Self {
            rows: catalog
                .agents
                .iter()
                .map(|entry| {
                    let id = entry.provider_id.agent().id();
                    Row {
                        id,
                        product: &entry.product_name,
                        command: &entry.command,
                        state: if missing.contains(&id) {
                            AgentCatalogEntryState::NotFound
                        } else {
                            entry.state
                        },
                    }
                })
                .collect(),
            recent: catalog
                .recent
                .iter()
                .map(|provider| provider.agent().id())
                .collect(),
            lookup: catalog.lookup,
        }
    }

    /// Whether no lookup has completed and the last one failed or cannot run: nothing says what
    /// the Session's machine has.
    fn unchecked(&self) -> bool {
        self.lookup.checked_at.is_none()
            && matches!(
                self.lookup.status,
                AgentCatalogLookupStatus::Failed | AgentCatalogLookupStatus::Unsupported
            )
    }

    fn checking(&self) -> bool {
        self.rows
            .iter()
            .any(|row| row.state == AgentCatalogEntryState::Checking)
    }
}

fn by_popularity(rows: &mut [Row<'_>]) {
    rows.sort_by_cached_key(|row| {
        (
            crate::agent_provider::popularity_rank(row.id),
            row.product.to_lowercase(),
        )
    });
}

/// The picker's rows: Recent (at most three that may start, most recent first), then the rest.
/// After a completed lookup the rest is Installed by popularity and a Not found group that stays folded into
/// one row, named by whether it holds not found rows, rows that can't be checked or both, until it
/// is opened or a query searches it; its heading is named the same way by the rows it lists. While
/// no lookup has completed and the last
/// one failed or cannot run, it is one Not checked group, then Not found. A provider whose check
/// is still running is never listed, and the fold waits for every check.
pub(crate) fn items(sources: &Sources<'_>, query: &str, expanded: bool) -> Vec<Item> {
    use AgentCatalogEntryState as State;
    let query = query.trim().to_lowercase();
    let unchecked = sources.unchecked();
    let startable = |row: &Row<'_>| {
        if unchecked {
            !matches!(row.state, State::NotFound | State::Checking)
        } else {
            row.state == State::Found
        }
    };
    let recent: Vec<Row<'_>> = sources
        .recent
        .iter()
        .filter_map(|id| sources.rows.iter().find(|row| row.id == *id))
        .copied()
        .filter(startable)
        .take(RECENT_LIMIT)
        .collect();
    let mut rest: Vec<Row<'_>> = sources
        .rows
        .iter()
        .copied()
        .filter(|row| startable(row) && !recent.iter().any(|listed| listed.id == row.id))
        .collect();
    by_popularity(&mut rest);
    let mut unavailable: Vec<Row<'_>> = sources
        .rows
        .iter()
        .copied()
        .filter(|row| !startable(row) && row.state != State::Checking)
        .collect();
    by_popularity(&mut unavailable);

    let mut rows = Vec::new();
    let group = |rows: &mut Vec<Item>, group: Group, listed: &[Row<'_>]| {
        let listed: Vec<Row<'_>> = listed
            .iter()
            .filter(|row| row.matches(&query))
            .copied()
            .collect();
        if listed.is_empty() {
            return;
        }
        rows.push(Item::Heading {
            group,
            holds: (group == Group::NotFound).then(|| Holds::of(&listed)),
        });
        for row in listed {
            let meta = match (group, row.state) {
                (Group::NotFound, State::NotFound) => Meta::NotFound,
                (Group::NotFound, _) => Meta::CantCheck,
                _ => Meta::Command,
            };
            rows.push(Item::Provider {
                id: row.id,
                group,
                meta,
            });
        }
    };
    group(&mut rows, Group::Recent, &recent);
    if unchecked {
        group(&mut rows, Group::NotChecked, &rest);
        group(&mut rows, Group::NotFound, &unavailable);
    } else {
        group(&mut rows, Group::Installed, &rest);
        if query.is_empty() && !expanded {
            // While a check runs the count is not known; the status row says so instead.
            if !unavailable.is_empty() && !sources.checking() {
                rows.push(Item::Fold {
                    count: unavailable.len(),
                    holds: Holds::of(&unavailable),
                });
            }
        } else {
            group(&mut rows, Group::NotFound, &unavailable);
        }
    }
    rows
}

/// What the status row says about a held catalog, if anything.
pub(crate) fn status(sources: &Sources<'_>) -> Option<Status> {
    if sources.unchecked() {
        Some(Status::CouldntCheck)
    } else if sources.checking() {
        Some(Status::Looking)
    } else {
        None
    }
}

/// How many Agents a menu lists itself before the others go into its More Agents ▸.
const LISTED_AGENTS: usize = 5;

/// The Agents a menu that starts one offers.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub(crate) struct MenuAgents {
    /// Those the menu lists itself, the most used ones.
    pub(crate) listed: Vec<&'static str>,
    /// The others, in its More Agents ▸.
    pub(crate) more: Vec<&'static str>,
}

impl MenuAgents {
    /// Every one of them, those a menu lists itself first.
    pub(crate) fn all(self) -> impl Iterator<Item = &'static str> {
        self.listed.into_iter().chain(self.more)
    }
}

/// The Agents the menus that start one offer: the picker's Recent and Installed rows. The first of
/// them are the most used ones, which a menu lists itself, each part by popularity, so that
/// starting an Agent moves no row. A provider still being checked, not found or not checked is
/// never listed.
pub(crate) fn menu_agents(sources: &Sources<'_>) -> MenuAgents {
    let mut listed: Vec<Row<'_>> = items(sources, "", false)
        .into_iter()
        .filter_map(|item| match item {
            Item::Provider {
                id,
                group: Group::Recent | Group::Installed,
                ..
            } => sources.rows.iter().find(|row| row.id == id).copied(),
            _ => None,
        })
        .collect();
    // A submenu that held a single Agent would take the row it saves.
    let mut more = if listed.len() > LISTED_AGENTS + 1 {
        listed.split_off(LISTED_AGENTS)
    } else {
        Vec::new()
    };
    by_popularity(&mut listed);
    by_popularity(&mut more);
    let ids = |rows: Vec<Row<'_>>| rows.into_iter().map(|row| row.id).collect();
    MenuAgents {
        listed: ids(listed),
        more: ids(more),
    }
}

/// A start the picker accepted; the composition runs it.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct PickedStart {
    pub(crate) provider: &'static str,
    pub(crate) place: StartPlace,
}

pub(crate) struct Picker {
    query: LineEditor,
    /// `None` rests on the first selectable row: the most recent provider, else the first
    /// installed one.
    cursor: Option<Target>,
    expanded: bool,
    scroll: usize,
    viewport: usize,
    places: Places,
    /// Holds while the picker stays open; a query change never resets it.
    place: StartPlace,
    revision: u64,
}

impl Picker {
    fn new(places: Places) -> Self {
        Self {
            query: LineEditor::new(String::new(), LengthLimit::Bytes(MAXIMUM_QUERY_BYTES)),
            cursor: None,
            expanded: false,
            scroll: 0,
            viewport: 0,
            place: places.automatic(),
            places,
            revision: 0,
        }
    }

    fn cycle_place(&mut self, forward: bool) {
        self.place = self.places.next(&self.place, forward);
        self.touch();
    }

    fn touch(&mut self) {
        self.revision = self.revision.wrapping_add(1);
    }

    pub(crate) fn query(&self) -> &str {
        self.query.text()
    }

    pub(crate) fn query_cursor(&self) -> usize {
        self.query.cursor()
    }

    pub(crate) const fn place(&self) -> &StartPlace {
        &self.place
    }

    /// Why the shown place starts nothing, if it does not.
    pub(crate) const fn place_unavailable(&self) -> Option<Unavailable> {
        self.places.unavailable(&self.place)
    }

    pub(crate) const fn scroll(&self) -> usize {
        self.scroll
    }

    /// The cursor's row index in `items`.
    pub(crate) fn cursor_index(&self, items: &[Item]) -> Option<usize> {
        self.cursor
            .and_then(|target| items.iter().position(|item| item.target() == Some(target)))
            .or_else(|| items.iter().position(|item| item.selectable()))
    }

    fn reveal(&mut self, items: &[Item]) {
        let visible = self.viewport.max(1);
        if let Some(index) = self.cursor_index(items) {
            if index < self.scroll {
                self.scroll = index;
            } else if index >= self.scroll + visible {
                self.scroll = index + 1 - visible;
            }
        }
        // A heading directly above the cursor scrolls in with it.
        if let Some(index) = self.cursor_index(items)
            && index > 0
            && index - 1 < self.scroll
            && matches!(items.get(index - 1), Some(Item::Heading { .. }))
            && index < self.scroll + visible
        {
            self.scroll = index - 1;
        }
        self.clamp(items.len());
    }

    fn clamp(&mut self, len: usize) {
        self.scroll = self.scroll.min(len.saturating_sub(self.viewport.max(1)));
    }

    fn move_cursor(&mut self, items: &[Item], delta: isize) {
        let selectable: Vec<usize> = (0..items.len())
            .filter(|index| items[*index].selectable())
            .collect();
        let Some(last) = selectable.len().checked_sub(1) else {
            return;
        };
        let current = self
            .cursor_index(items)
            .and_then(|index| selectable.iter().position(|candidate| *candidate == index))
            .unwrap_or(0);
        let next = current.saturating_add_signed(delta).min(last);
        self.cursor = items[selectable[next]].target();
        self.touch();
        self.reveal(items);
    }

    fn edit(&mut self, event: KeyEvent) -> bool {
        let changed = if let Some(key) = LineKey::for_key(event) {
            self.query.apply(key) == Ok(true)
        } else {
            match (event.code, event.mods) {
                (KeyCode::Char(character), modifiers)
                    if !modifiers.ctrl
                        && !modifiers.alt
                        && !modifiers.super_
                        && !character.is_control() =>
                {
                    self.query.insert(&character.to_string()).is_ok()
                }
                (KeyCode::Space, Modifiers::NONE) => self.query.insert(" ").is_ok(),
                (KeyCode::Backspace, Modifiers::NONE) => self.query.backspace(),
                (KeyCode::Delete, Modifiers::NONE) => self.query.delete(),
                (KeyCode::Left, Modifiers::NONE) => self.query.left(),
                (KeyCode::Right, Modifiers::NONE) => self.query.right(),
                (KeyCode::Home, Modifiers::NONE) => self.query.home(),
                (KeyCode::End, Modifiers::NONE) => self.query.end(),
                _ => false,
            }
        };
        if changed {
            // A changed query rests on its first match.
            self.cursor = None;
            self.scroll = 0;
            self.touch();
        }
        changed
    }
}

/// The picker's part of a draw: any change to what it lists or where its cursor rests.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) struct DrawSource {
    revision: u64,
    start: u64,
}

impl DrawSource {
    #[cfg(test)]
    pub(super) const fn for_test() -> Self {
        Self {
            revision: 0,
            start: 0,
        }
    }
}

/// What a key or click inside the picker did.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum PickerOutcome {
    Handled,
    Start(PickedStart),
}

impl AgentBoard {
    #[cfg(test)]
    pub(crate) const fn picker(&self) -> Option<&Picker> {
        self.picker.as_ref()
    }

    pub(super) fn picker_draw_source(&self) -> Option<DrawSource> {
        self.picker.as_ref().map(|picker| DrawSource {
            revision: picker.revision,
            start: self.start.revision(),
        })
    }

    /// The Session's Agents as last observed.
    pub(crate) fn observe_session_agents(&mut self, agents: SessionAgents) {
        self.session_agents = agents;
    }

    /// The Session's handshake answer as last observed; the next opened picker offers its places
    /// by it. `None` knows of nothing missing.
    pub(crate) fn observe_session_capabilities(&mut self, answer: Option<&CapabilitySet>) {
        self.typed_start =
            crate::session_capabilities::serves(answer, SessionAction::StartInThisPanel);
    }

    /// Where the open picker's places run now: one that has moved to another machine since the
    /// picker opened starts nothing, and one that has moved back starts again. The shown place
    /// stays, since it is the place Enter uses.
    pub(crate) fn observe_elsewhere(&mut self, elsewhere: Elsewhere) {
        let Some(picker) = self.picker.as_mut() else {
            return;
        };
        let places = picker.places.clone().with_elsewhere(elsewhere);
        if places != picker.places {
            picker.places = places;
            picker.touch();
        }
    }

    /// What the picker lists from, while a catalog is held.
    fn sources(&self) -> Option<Sources<'_>> {
        self.start
            .catalog()
            .map(|catalog| Sources::new(catalog, self.start.missing()))
    }

    /// The picker's current rows; none until the Session's catalog arrives, and none of this
    /// computer's Agents while the shown place runs on another machine.
    pub(crate) fn picker_items(&self) -> Vec<Item> {
        let Some(picker) = self.picker.as_ref() else {
            return Vec::new();
        };
        if picker.place_unavailable() == Some(Unavailable::OtherMachine) {
            return Vec::new();
        }
        self.sources().map_or_else(Vec::new, |sources| {
            items(&sources, picker.query(), picker.expanded)
        })
    }

    /// What the picker's status row reports, if anything.
    pub(crate) fn picker_status(&self) -> Option<Status> {
        if !self.start.startable() {
            return Some(Status::Unsupported);
        }
        self.sources()
            .map_or(Some(Status::Looking), |sources| status(&sources))
    }

    /// The product name and command line the catalog gives `id`.
    pub(crate) fn start_agent_text(&self, id: &str) -> Option<(&str, &str)> {
        self.start.catalog().and_then(|catalog| {
            catalog
                .agents
                .iter()
                .find(|entry| entry.provider_id.agent().id() == id)
                .map(|entry| (entry.product_name.as_str(), entry.command.as_str()))
        })
    }

    /// The Agents the menus offer now, from what the picker would list.
    pub(crate) fn menu_agents(&self) -> MenuAgents {
        self.sources()
            .map_or_else(MenuAgents::default, |sources| menu_agents(&sources))
    }

    /// Holds a resting cursor on the provider it rests on, so a later catalog that lists a
    /// provider above it never moves the cursor.
    pub(super) fn hold_picker_cursor(&mut self) {
        if self
            .picker
            .as_ref()
            .is_none_or(|picker| picker.cursor.is_some())
        {
            return;
        }
        let items = self.picker_items();
        if let Some(picker) = self.picker.as_mut() {
            picker.cursor = picker
                .cursor_index(&items)
                .and_then(|index| items[index].target());
        }
    }

    pub(crate) const fn can_start_agent(&self) -> bool {
        self.start.can_start()
    }

    fn places(
        &self,
        focus: Option<&WorkbenchPanelId>,
        worktree: bool,
        elsewhere: Elsewhere,
    ) -> Places {
        Places::new(focus, |panel| {
            self.session_agents.holds(panel) || self.start.guards(panel)
        })
        .with_worktree(worktree)
        .with_typed_start(self.typed_start)
        .with_elsewhere(elsewhere)
    }

    /// `Ctrl+B G`: opens the picker. `worktree` offers New Worktree, and `elsewhere` names the
    /// places whose terminal runs on another machine.
    pub(crate) fn open_picker(
        &mut self,
        focus: Option<&WorkbenchPanelId>,
        worktree: bool,
        elsewhere: Elsewhere,
    ) {
        let places = self.places(focus, worktree, elsewhere);
        self.open_with(Picker::new(places));
        self.request_catalog_refresh();
    }

    /// Asks the composition to have the Server look for installed Agents again, as the picker and
    /// the menus that list Agents do when they open.
    pub(crate) const fn request_catalog_refresh(&mut self) {
        self.catalog_refresh = true;
    }

    /// When the Session's last completed lookup ended, in the Server's Unix milliseconds.
    pub(crate) fn agents_checked_at(&self) -> Option<u64> {
        self.start.catalog()?.lookup.checked_at
    }

    /// Whether something that opened asked for a new lookup since the last call.
    pub(crate) fn take_catalog_refresh(&mut self) -> bool {
        std::mem::replace(&mut self.catalog_refresh, false)
    }

    /// Esc inside the picker: it clears a query first, otherwise closes. Returns whether the
    /// picker closed.
    pub(crate) fn picker_escape(&mut self) -> bool {
        let Some(picker) = self.picker.as_mut() else {
            return false;
        };
        if picker.query().is_empty() {
            self.close();
            return true;
        }
        picker.query.clear();
        picker.cursor = None;
        picker.scroll = 0;
        picker.touch();
        self.shown = None;
        false
    }

    /// One key the picker owns. Esc is the caller's, so its order stays in one place.
    pub(crate) fn picker_key(&mut self, event: KeyEvent) -> PickerOutcome {
        if event.kind == KeyKind::Release || self.picker.is_none() {
            return PickerOutcome::Handled;
        }
        let items = self.picker_items();
        let Some(picker) = self.picker.as_mut() else {
            return PickerOutcome::Handled;
        };
        let page = isize::try_from(picker.viewport.max(1)).unwrap_or(1);
        match (event.code, event.mods) {
            // A terminal sends Enter as a bare CR, which decodes to its canonical `Ctrl+M`.
            _ if Binding::new(KeyCode::Enter, Modifiers::NONE).matches(event) => {
                let target = picker
                    .cursor_index(&items)
                    .and_then(|index| items.get(index).copied());
                return self.activate(target);
            }
            // A terminal sends Tab as a bare HT and Shift+Tab as `CSI Z`.
            _ if Binding::new(KeyCode::Tab, Modifiers::NONE).matches(event) => {
                picker.cycle_place(true);
            }
            _ if Binding::new(KeyCode::Tab, Modifiers::NONE.with_shift()).matches(event) => {
                picker.cycle_place(false);
            }
            (KeyCode::Up, Modifiers::NONE) => picker.move_cursor(&items, -1),
            (KeyCode::Down, Modifiers::NONE) => picker.move_cursor(&items, 1),
            (KeyCode::PageUp, Modifiers::NONE) => picker.move_cursor(&items, -page),
            (KeyCode::PageDown, Modifiers::NONE) => picker.move_cursor(&items, page),
            _ => {
                picker.edit(event);
            }
        }
        self.shown = None;
        PickerOutcome::Handled
    }

    /// Whether `target` was painted by the current interactive draw.
    pub(crate) fn drawn(&self, target: &AgentBoardControlTarget) -> bool {
        self.interactive()
            && self
                .current_draw()
                .is_some_and(|draw| draw.token() == target.token())
    }

    /// A press released on one painted picker control, against the exact draw that painted it.
    pub(crate) fn picker_control(&mut self, target: &AgentBoardControlTarget) -> PickerOutcome {
        if !self.drawn(target) {
            return PickerOutcome::Handled;
        }
        match target.control() {
            AgentBoardControl::Pick(index) => {
                let item = self.picker_items().get(index).copied();
                self.activate(item)
            }
            AgentBoardControl::Place => {
                if let Some(picker) = self.picker.as_mut() {
                    picker.cycle_place(true);
                }
                self.shown = None;
                PickerOutcome::Handled
            }
            AgentBoardControl::Close => {
                // The close control closes the picker the way Esc does with an empty query.
                self.close();
                PickerOutcome::Handled
            }
        }
    }

    fn activate(&mut self, item: Option<Item>) -> PickerOutcome {
        match item {
            Some(Item::Provider { id, .. }) if self.start.can_start() => {
                let Some(picker) = self.picker.as_ref() else {
                    return PickerOutcome::Handled;
                };
                // An unavailable place starts nothing; the status row says why.
                if picker.place_unavailable().is_some() {
                    return PickerOutcome::Handled;
                }
                // The place shown is the place used, unless one of this Client's own starts
                // claimed the Panel meanwhile and a new Tab can take the start.
                let place = match &picker.place {
                    StartPlace::ThisPanel(panel)
                        if self.start.guards(panel)
                            && picker.places.unavailable(&StartPlace::NewTab).is_none() =>
                    {
                        StartPlace::NewTab
                    }
                    place => place.clone(),
                };
                // The New Worktree form opens over the picker, which keeps its query, cursor and
                // place for the form's cancellation; the form's submission closes it.
                if place != StartPlace::NewWorktree {
                    self.close();
                }
                PickerOutcome::Start(PickedStart {
                    provider: id,
                    place,
                })
            }
            Some(Item::Provider { .. }) => {
                // A host or Session that cannot start Agents says why in the status row; any
                // other refusal says it here.
                if self.start.startable() {
                    self.start.set_notice(AgentStartStatus::Failed);
                }
                PickerOutcome::Handled
            }
            Some(Item::Fold { .. }) => {
                if let Some(picker) = self.picker.as_mut() {
                    picker.expanded = true;
                    picker.cursor = None;
                    picker.touch();
                    let items = self.picker_items();
                    if let Some(picker) = self.picker.as_mut() {
                        // The cursor moves onto the first provider the fold held.
                        picker.cursor = items
                            .iter()
                            .find(|item| {
                                matches!(
                                    item,
                                    Item::Provider {
                                        group: Group::NotFound,
                                        ..
                                    }
                                )
                            })
                            .and_then(|item| item.target());
                        // The group the fold held closes the list: show all of it that fits,
                        // then keep the cursor in view.
                        picker.scroll = items.len().saturating_sub(picker.viewport.max(1));
                        picker.reveal(&items);
                    }
                }
                self.shown = None;
                PickerOutcome::Handled
            }
            _ => PickerOutcome::Handled,
        }
    }

    pub(super) fn picker_scroll_by(&mut self, delta: isize) {
        let len = self.picker_items().len();
        if let Some(picker) = self.picker.as_mut() {
            picker.scroll = picker.scroll.saturating_add_signed(delta);
            picker.clamp(len);
            picker.touch();
        }
        self.shown = None;
    }

    /// The first row a picker draw of `visible` rows shows.
    pub(super) fn picker_first_row(&self, visible: usize) -> usize {
        let len = self.picker_items().len();
        self.picker
            .as_ref()
            .map_or(0, |picker| picker.scroll.min(len.saturating_sub(visible)))
    }

    pub(super) fn settle_picker_viewport(&mut self, visible: usize, first: usize) {
        if let Some(picker) = self.picker.as_mut() {
            picker.viewport = visible;
            picker.scroll = first;
        }
    }
}

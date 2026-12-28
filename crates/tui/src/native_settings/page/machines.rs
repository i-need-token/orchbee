//! Settings › Machines on the page: the facts the TUI last reported, the request the person made,
//! and the entries both give. The page never reaches a machine itself: the TUI takes the request
//! and reports what came of it in the next facts.
use super::{PageState, PageView, Pane};
use crate::localization::Locale;
use crate::machine_color::MachineColor;
use crate::machine_settings::{
    Action, FILTER_THRESHOLD, Facts, Lent, Machine, Outcome, Release, Request, SessionTerminals,
    State as MachineState,
};
use crate::native_settings::{
    Category, Choice, ChoicePicker, Editor, Entry, Group, Page, Row, State,
};
use crate::terminal_text::line_editor::{LengthLimit, LineEditor};

/// What the TUI reported and what the person asked; kept while Settings is closed, as About's
/// update state is.
#[derive(Debug, Default)]
pub(crate) struct Machines {
    facts: Facts,
    request: Option<Request>,
    /// How the last request ended, until the next input clears it.
    outcome: Option<Outcome>,
    /// The machine the Session releases before its removal, while it does.
    removing: Option<String>,
}

/// What the open page lists of Settings › Machines; it follows the facts.
#[derive(Clone, Debug, Default)]
pub(in crate::native_settings) struct Listing {
    /// The machine whose page is open.
    machine: Option<String>,
    /// The list's filter, which applies past the threshold.
    query: String,
    /// Every saved machine's ID, in the facts' order.
    ids: Vec<String>,
    /// The places in that order of the machines the list shows.
    rows: Vec<u16>,
    /// The open page's machine is online, so its page shows Free now.
    online: bool,
    /// The system password store can be used, so a machine's page shows Saved password.
    passwords: bool,
    /// Every node the Lent group lists, in the facts' order.
    lent: Vec<orchbee_user_settings::node_name::NodeName>,
    /// The Lent row the first Enter asked to reclaim, as the facts last reported it; the second
    /// reclaims it.
    pub(in crate::native_settings) confirm_reclaim: Option<Lent>,
    /// What the first Enter on Remove asked; the second removes the machine.
    confirm_remove: Option<RemoveConfirmation>,
    /// The open page's machine as the facts last reported it, whose Status description sets that
    /// row's height.
    shown: Option<Machine>,
    /// What that description's words read from this computer, as the facts last reported it.
    here: crate::machine_status::Here,
}

/// The open page's machine and this Session's terminals there, which removing it stops, as Remove's
/// confirmation states them.
#[derive(Clone, Debug)]
struct RemoveConfirmation {
    label: String,
    terminals: SessionTerminals,
}

/// The most lines a machine's Status description takes; a longer one ends its last line with an
/// ellipsis.
pub(crate) const STATUS_LINES: usize = 8;

impl Listing {
    /// Whether a confirmation holds the keyboard: removing a machine, or reclaiming a Lent row's
    /// terminals.
    pub(in crate::native_settings) const fn confirming(&self) -> bool {
        self.confirm_reclaim.is_some() || self.confirm_remove.is_some()
    }

    /// Drops the confirmation the page shows.
    pub(in crate::native_settings) fn cancel_confirmation(&mut self) {
        self.confirm_reclaim = None;
        self.confirm_remove = None;
    }

    /// What `row` says in `locale` while the first Enter on it asks: what removing the machine, or
    /// reclaiming a Lent row's terminals, stops.
    pub(in crate::native_settings) fn confirmation(
        &self,
        row: Row,
        locale: Locale,
    ) -> Option<String> {
        match row {
            Row::MachineRemove => self
                .confirm_remove
                .as_ref()
                .map(|asked| locale.machine_remove_confirmation(&asked.label, asked.terminals)),
            Row::Lent(index) => self
                .confirm_reclaim
                .as_ref()
                .filter(|asked| self.lent.get(usize::from(index)) == Some(&asked.node))
                .map(|asked| locale.lent_reclaim_confirmation(asked)),
            _ => None,
        }
    }

    /// The lines the open page's Status description takes in `measure`: its sentence wrapped, at
    /// most [`STATUS_LINES`].
    pub(in crate::native_settings) fn status_lines(&self, measure: super::Measure) -> usize {
        self.shown.as_ref().map_or(1, |machine| {
            crate::terminal_text::wrap_str(
                &measure.locale.machine_status(machine, self.here),
                usize::from(measure.row_width),
            )
            .len()
            .clamp(1, STATUS_LINES)
        })
    }

    /// The list row of the machine `id`, while the list shows it.
    fn row_of(&self, id: &str) -> Option<Row> {
        let index = self.ids.iter().position(|candidate| candidate == id)?;
        let index = u16::try_from(index).ok()?;
        self.rows.contains(&index).then_some(Row::Machine(index))
    }

    /// Leaving a machine's page: the list focuses that machine's row wherever it now is.
    pub(in crate::native_settings) fn leave_page(&mut self, row: &mut Row) {
        self.confirm_remove = None;
        if let Some(id) = self.machine.take()
            && let Some(listed) = self.row_of(&id)
        {
            *row = listed;
        }
    }
}

/// The entries of the Machines list or of a machine's page; `None` for every other page.
pub(in crate::native_settings) fn entries(page: &PageState) -> Option<Vec<Entry>> {
    let listing = &page.machines;
    match page.page {
        Page::Machine => {
            let mut entries = vec![
                Entry::Heading(Group::Machine),
                Entry::Setting(Row::MachineName),
            ];
            // An open list sits under its row.
            for row in [Row::MachineColor, Row::MachineUpdates] {
                entries.push(Entry::Setting(row));
                if page.picker.is_some_and(|picker| picker.row() == row) {
                    entries.extend(Choice::options(row).iter().copied().map(Entry::Option));
                }
            }
            entries.extend([
                Entry::Setting(Row::MachineAddress),
                Entry::Setting(Row::MachineStatus),
            ]);
            if listing.online {
                entries.push(Entry::Setting(Row::MachineFree));
            }
            if listing.passwords {
                entries.push(Entry::Setting(Row::MachinePassword));
            }
            entries.extend([
                Entry::End,
                Entry::Heading(Group::MachineEnd),
                Entry::Setting(Row::MachineRemove),
                Entry::End,
            ]);
            Some(entries)
        }
        Page::General if page.category == Category::Machines && page.filter.text().is_empty() => {
            let mut entries = vec![Entry::Setting(Row::AddMachine)];
            if listing.ids.len() > FILTER_THRESHOLD {
                entries.push(Entry::Setting(Row::FindMachine));
            }
            entries.push(Entry::Heading(Group::MachineList));
            entries.push(Entry::Setting(Row::ThisComputer));
            entries.extend(
                listing
                    .rows
                    .iter()
                    .map(|index| Entry::Setting(Row::Machine(*index))),
            );
            if listing.rows.is_empty() && !listing.ids.is_empty() {
                entries.push(Entry::Note(Group::MachineList));
            }
            entries.push(Entry::End);
            // Shown only while another computer runs terminals here.
            if !listing.lent.is_empty() {
                entries.push(Entry::Heading(Group::Lent));
                entries.extend(
                    (0..listing.lent.len())
                        .filter_map(|index| u16::try_from(index).ok())
                        .map(|index| Entry::Setting(Row::Lent(index))),
                );
                entries.push(Entry::End);
            }
            Some(entries)
        }
        _ => None,
    }
}

/// Whether a row of Settings › Machines acts now; `None` for every other row. Status acts while
/// it offers an action, Saved password while the store can be used, nothing acts on a machine
/// that the Session releases for its removal, Remove waits while another machine's removal runs,
/// and a Lent row acts until its reclaim runs.
pub(in crate::native_settings) fn enabled(
    page: &PageState,
    machines: &Machines,
    row: Row,
) -> Option<bool> {
    let shown = machines.machine(page.machines.machine.as_deref());
    let idle =
        shown.is_some_and(|machine| machines.removing.as_deref() != Some(machine.id.as_str()));
    Some(match row {
        Row::AddMachine
        | Row::FindMachine
        | Row::ThisComputer
        | Row::Machine(_)
        | Row::MachineAddress
        | Row::MachineFree => true,
        Row::Lent(index) => machines
            .facts
            .lent
            .get(usize::from(index))
            .is_some_and(|lent| !lent.reclaiming),
        Row::MachineName | Row::MachineColor | Row::MachineUpdates => idle,
        Row::MachineRemove => idle && machines.removing.is_none(),
        Row::MachineStatus => {
            idle && shown
                .is_some_and(|machine| machine.action(machines.facts.here.release).is_some())
        }
        Row::MachinePassword => idle && machines.facts.passwords,
        _ => return None,
    })
}

impl Machines {
    pub(in crate::native_settings) const fn facts(&self) -> &Facts {
        &self.facts
    }

    /// The machine `id` names, while it is saved.
    fn machine(&self, id: Option<&str>) -> Option<&Machine> {
        let id = id?;
        self.facts.machines.iter().find(|machine| machine.id == id)
    }
}

impl PageState {
    /// What the editor of the shown machine's name or custom color opens on.
    pub(in crate::native_settings) fn machine_editor_text(
        &self,
        machines: &Machines,
        row: Row,
    ) -> Option<String> {
        let machine = machines.machine(self.machines.machine.as_deref())?;
        match (row, machine.color) {
            (Row::MachineName, _) => Some(machine.label.clone()),
            (Row::MachineColor, color @ MachineColor::Custom(_)) => Some(color.to_string()),
            (Row::MachineColor, MachineColor::Preset(_)) => Some("#".to_owned()),
            _ => None,
        }
    }

    /// Whether `Esc` clears the Machines list's filter: the list shows and the filter holds a
    /// query.
    pub(in crate::native_settings) fn machine_query_clears(&self) -> bool {
        self.page == Page::General
            && self.category == Category::Machines
            && self.pane == Pane::Rows
            && !self.machines.query.is_empty()
    }

    /// Clears the Machines list's filter.
    pub(in crate::native_settings) fn clear_machine_query(&mut self, facts: &Facts) {
        self.machines.query.clear();
        self.follow_machines(facts);
    }

    /// Follows `facts`: the list keeps the machines its filter admits and the focused machine
    /// wherever it now is, and a page whose machine went returns to the list.
    pub(in crate::native_settings) fn follow_machines(&mut self, facts: &Facts) {
        let focused = match self.row {
            Row::Machine(index) => self.machines.ids.get(usize::from(index)).cloned(),
            _ => None,
        };
        let focused_lent = match self.row {
            Row::Lent(index) => self
                .machines
                .lent
                .get(usize::from(index))
                .map(|node| (index, node.clone())),
            _ => None,
        };
        let query = match (&self.text, self.row) {
            (Some(text), Row::FindMachine) => text.text().to_owned(),
            _ => self.machines.query.clone(),
        };
        let listing = &mut self.machines;
        listing.ids = facts
            .machines
            .iter()
            .map(|machine| machine.id.clone())
            .collect();
        let filtered = facts.machines.len() > FILTER_THRESHOLD;
        listing.rows = facts
            .machines
            .iter()
            .enumerate()
            .filter(|(_, machine)| !filtered || machine.matches(&query))
            .filter_map(|(index, _)| u16::try_from(index).ok())
            .collect();
        listing.passwords = facts.passwords;
        listing.lent = facts.lent.iter().map(|lent| lent.node.clone()).collect();
        // A reclaim's confirmation states the Session's terminals here as they now are; once the
        // Session went, or its reclaim runs, it asks no more.
        if let Some(asked) = &mut listing.confirm_reclaim {
            match facts
                .lent
                .iter()
                .find(|lent| lent.node == asked.node && !lent.reclaiming)
            {
                Some(lent) => asked.clone_from(lent),
                None => listing.confirm_reclaim = None,
            }
        }
        let shown = listing
            .machine
            .as_ref()
            .and_then(|id| facts.machines.iter().find(|machine| &machine.id == id));
        listing.online = shown.is_some_and(|machine| machine.state == MachineState::Online);
        listing.shown = shown.cloned();
        listing.here = facts.here;
        // A removal's confirmation states this Session's terminals on the machine as they now
        // are; once none runs there, Remove asks no more.
        if let Some(asked) = &mut listing.confirm_remove {
            match shown.and_then(|machine| {
                machine
                    .session_terminals
                    .filter(|terminals| terminals.count > 0)
                    .map(|terminals| (machine, terminals))
            }) {
                Some((machine, terminals)) => {
                    asked.label.clone_from(&machine.label);
                    asked.terminals = terminals;
                }
                None => listing.confirm_remove = None,
            }
        }
        let gone = shown.is_none();
        if let Some(id) = focused
            && let Some(row) = listing.row_of(&id)
        {
            self.row = row;
        }
        // A focused Lent row stays on its Session's terminals wherever they now are; once they
        // ended here, focus takes the row that followed them, or else the last row before them.
        if let Some((was, node)) = focused_lent {
            let index = listing
                .lent
                .iter()
                .position(|listed| *listed == node)
                .or_else(|| {
                    listing
                        .lent
                        .len()
                        .checked_sub(1)
                        .map(|last| last.min(usize::from(was)))
                })
                .and_then(|index| u16::try_from(index).ok());
            self.row = match index {
                Some(index) => Row::Lent(index),
                None => listing
                    .rows
                    .last()
                    .map_or(Row::ThisComputer, |index| Row::Machine(*index)),
            };
        }
        if self.page == Page::Machine && gone {
            self.text = None;
            self.return_to_parent();
        }
        if self.text.is_some() && !self.rows().contains(&self.row) {
            self.text = None;
        }
        self.settle_focus();
    }

    /// Focuses the machine `id` on the Machines list, while the list shows it.
    fn focus_machine(&mut self, id: &str) {
        if self.page == Page::General
            && self.category == Category::Machines
            && let Some(row) = self.machines.row_of(id)
        {
            self.pane = Pane::Rows;
            self.row = row;
            self.follow_selection = true;
        }
    }
}

impl Editor {
    /// Follows the facts the TUI reports; answers whether a visible page changed.
    pub(crate) fn observe_machines(&mut self, mut facts: Facts) -> bool {
        let outcome = facts.outcome.take();
        let added = facts.added.take();
        if self.machines.facts == facts && outcome.is_none() && added.is_none() {
            return false;
        }
        if outcome.is_some() {
            self.machines.outcome = outcome;
        }
        self.machines.facts = facts;
        if let State::Open(page) = &mut self.state {
            page.follow_machines(&self.machines.facts);
            if let Some(added) = added {
                page.focus_machine(&added);
            }
        }
        self.redraw();
        self.visible()
    }

    /// The person's last request on Settings › Machines, once.
    pub(crate) fn take_machine_request(&mut self) -> Option<Request> {
        self.machines.request.take()
    }

    /// Follows the Session's release of a machine the person removes: `Some` names that machine
    /// while the release runs. Answers whether a visible page changed.
    pub(crate) fn observe_machine_release(&mut self, machine: Option<String>) -> bool {
        if self.machines.removing == machine {
            return false;
        }
        self.machines.removing = machine;
        self.redraw();
        self.visible()
    }

    /// The next input clears how the last request ended, as it clears the Settings notice.
    pub(crate) fn clear_machine_outcome(&mut self) {
        self.machines.outcome = None;
    }

    /// Whether Settings › Machines shows: its list without a search, or a machine's page.
    pub(crate) fn machines_visible(&self) -> bool {
        matches!(
            &self.state,
            State::Open(page) if page.page == Page::Machine
                || (page.page == Page::General
                    && page.category == Category::Machines
                    && page.filter.text().is_empty())
        )
    }

    /// `Enter` on a row of Settings › Machines; `true` when the row is one of them.
    pub(in crate::native_settings) fn activate_machine_row(&mut self, row: Row) -> bool {
        let State::Open(page) = &mut self.state else {
            return false;
        };
        let machines = &mut self.machines;
        let shown = machines.machine(page.machines.machine.as_deref()).cloned();
        match row {
            Row::AddMachine => machines.request = Some(Request::Add),
            Row::FindMachine => {
                if let Some(limit) = row.text_limit() {
                    page.text = Some(LineEditor::new(
                        page.machines.query.clone(),
                        LengthLimit::Bytes(limit),
                    ));
                }
            }
            Row::ThisComputer | Row::MachineAddress | Row::MachineFree => {}
            // The first Enter states what stops; the second reclaims it.
            Row::Lent(index) => {
                if let Some(lent) = machines
                    .facts
                    .lent
                    .get(usize::from(index))
                    .filter(|lent| !lent.reclaiming)
                {
                    if page
                        .machines
                        .confirm_reclaim
                        .as_ref()
                        .is_some_and(|asked| asked.node == lent.node)
                    {
                        page.machines.confirm_reclaim = None;
                        machines.request = Some(Request::Reclaim(lent.node.clone()));
                    } else {
                        page.machines.confirm_reclaim = Some(lent.clone());
                    }
                }
            }
            Row::Machine(index) => {
                let Some(machine) = machines.facts.machines.get(usize::from(index)) else {
                    return true;
                };
                page.machines.machine = Some(machine.id.clone());
                page.machines.confirm_remove = None;
                page.enter_page(Page::Machine, Row::MachineName);
                page.follow_machines(&machines.facts);
            }
            Row::MachineName => {
                if let Some(machine) = shown
                    && let Some(limit) = row.text_limit()
                {
                    page.text = Some(
                        LineEditor::new(machine.label, LengthLimit::Bytes(limit)).select_all(),
                    );
                }
            }
            // The list opens on the machine's color, Custom… for one of the person's own; choosing a
            // preset sets it at once.
            Row::MachineColor => {
                if let Some(machine) = shown {
                    let original = match machine.color {
                        MachineColor::Preset(_) => Choice::MachineColor(machine.color),
                        MachineColor::Custom(_) => Choice::MachineCustomColor,
                    };
                    page.picker = ChoicePicker::open(row, original);
                    page.follow_selection = true;
                }
            }
            // The list opens on the machine's value; choosing the other sets it at once.
            Row::MachineUpdates => {
                if let Some(machine) = shown {
                    page.picker =
                        ChoicePicker::open(row, Choice::MachineUpdates(machine.remote_install));
                    page.follow_selection = true;
                }
            }
            // This computer's update is About's: it opens there and checks, unless an update
            // already waits there for the person to take.
            Row::MachineStatus => {
                let release = machines.facts.here.release;
                match shown.and_then(|machine| Some((machine.action(release)?, machine.id))) {
                    Some((Action::UpdateThisComputer, _)) => {
                        page.show_updates();
                        if self.about.update().is_none() {
                            let _ = self.about.press();
                        }
                    }
                    Some((action, machine)) => {
                        machines.request = Some(Request::Act { machine, action })
                    }
                    None => {}
                }
            }
            Row::MachinePassword => {
                if let Some(machine) = shown {
                    machines.request = Some(Request::ForgetPassword(machine.id));
                }
            }
            // Where removing the machine stops this Session's terminals, the first Enter states how
            // many; the second removes it, as the first does where none runs there.
            Row::MachineRemove => {
                if let Some(machine) = shown {
                    let terminals = machine
                        .session_terminals
                        .filter(|terminals| terminals.count > 0);
                    match (page.machines.confirm_remove.take(), terminals) {
                        (None, Some(terminals)) => {
                            page.machines.confirm_remove = Some(RemoveConfirmation {
                                label: machine.label,
                                terminals,
                            });
                        }
                        _ => {
                            machines.request = Some(Request::Remove {
                                machine: machine.id,
                                release: Release::Unasked,
                            });
                        }
                    }
                }
            }
            _ => return false,
        }
        self.redraw();
        true
    }

    /// Choosing `color` in the open machine's color list asks for it when it differs.
    pub(in crate::native_settings) fn choose_machine_color(&mut self, color: MachineColor) {
        let State::Open(page) = &self.state else {
            return;
        };
        if let Some(machine) = self.machines.machine(page.machines.machine.as_deref())
            && machine.color != color
        {
            self.machines.request = Some(Request::SetColor {
                machine: machine.id.clone(),
                color,
            });
        }
        self.redraw();
    }

    /// Choosing `remote_install` in the open machine's Updates list asks for it when it differs.
    pub(in crate::native_settings) fn choose_machine_updates(
        &mut self,
        remote_install: crate::machine_updates::RemoteInstall,
    ) {
        let State::Open(page) = &self.state else {
            return;
        };
        if let Some(machine) = self.machines.machine(page.machines.machine.as_deref())
            && machine.remote_install != remote_install
        {
            self.machines.request = Some(Request::SetRemoteInstall {
                machine: machine.id.clone(),
                remote_install,
            });
        }
        self.redraw();
    }

    /// Custom… in the open machine's color list: the row's editor opens on its custom color, or on
    /// `#` for a preset's machine.
    pub(in crate::native_settings) fn edit_machine_custom_color(&mut self) {
        let State::Open(page) = &mut self.state else {
            return;
        };
        let start = page
            .machine_editor_text(&self.machines, Row::MachineColor)
            .unwrap_or_default();
        if let Some(limit) = Row::MachineColor.text_limit() {
            page.text = Some(LineEditor::new(start, LengthLimit::Bytes(limit)));
            page.invalid = false;
        }
        self.redraw();
    }

    /// `Enter` in the editor of a Machines row; `true` when it was one.
    pub(in crate::native_settings) fn accept_machine_text(&mut self) -> bool {
        let State::Open(page) = &mut self.state else {
            return false;
        };
        match page.row {
            Row::FindMachine => {
                page.machines.query = page
                    .text
                    .take()
                    .map(|text| text.text().to_owned())
                    .unwrap_or_default();
                page.follow_machines(&self.machines.facts);
            }
            Row::MachineName => {
                let label = page
                    .text
                    .take()
                    .map(|text| text.text().trim().to_owned())
                    .unwrap_or_default();
                if let Some(machine) = self.machines.machine(page.machines.machine.as_deref())
                    && machine.label != label
                {
                    self.machines.request = Some(Request::Rename {
                        machine: machine.id.clone(),
                        label,
                    });
                }
            }
            // A custom color: one that does not read as `#rrggbb` keeps the editor open.
            Row::MachineColor => {
                let typed = page.text.as_ref().map(|text| text.text().trim().to_owned());
                let Some(color @ MachineColor::Custom(_)) =
                    typed.as_deref().and_then(MachineColor::parse)
                else {
                    page.invalid = true;
                    self.redraw();
                    return true;
                };
                page.text = None;
                if let Some(machine) = self.machines.machine(page.machines.machine.as_deref())
                    && machine.color != color
                {
                    self.machines.request = Some(Request::SetColor {
                        machine: machine.id.clone(),
                        color,
                    });
                }
            }
            _ => return false,
        }
        self.redraw();
        true
    }

    /// The list follows the filter's draft as it is typed, and its committed filter again when
    /// the draft is dropped.
    pub(in crate::native_settings) fn follow_machine_query(&mut self) {
        if let State::Open(page) = &mut self.state
            && page.row == Row::FindMachine
        {
            page.follow_machines(&self.machines.facts);
        }
    }
}

impl<'a> PageView<'a> {
    pub(crate) fn machine_facts(self) -> &'a Facts {
        &self.machines.facts
    }

    /// The machine the open machine page shows.
    pub(crate) fn shown_machine(self) -> Option<&'a Machine> {
        self.machines
            .machine(self.state.machines.machine.as_deref())
    }

    /// The saved machine at `index` in the facts' order.
    pub(crate) fn listed_machine(self, index: u16) -> Option<&'a Machine> {
        self.machines.facts.machines.get(usize::from(index))
    }

    /// The Lent group's Session at `index` in the facts' order.
    pub(crate) fn listed_lent(self, index: u16) -> Option<&'a Lent> {
        self.machines.facts.lent.get(usize::from(index))
    }

    /// What `row` says in `locale` while the first Enter on it asks: Remove's confirmation, or a
    /// Lent row's.
    pub(crate) fn confirmation(self, row: Row, locale: Locale) -> Option<String> {
        self.state.machines.confirmation(row, locale)
    }

    /// Whether the Session releases `machine` for its removal now.
    pub(crate) fn removing(self, machine: &Machine) -> bool {
        self.machines.removing.as_deref() == Some(machine.id.as_str())
    }

    /// The list's committed filter.
    pub(crate) fn machine_query(self) -> &'a str {
        &self.state.machines.query
    }

    /// How the person's last request on Settings › Machines ended, until the next input.
    pub(crate) const fn machine_outcome(self) -> Option<&'a Outcome> {
        self.machines.outcome.as_ref()
    }
}

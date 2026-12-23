//! Keys and pointer presses on a page. The focused Panel's page has every key no binding took, as a
//! terminal in its place would, and a press on any page acts on what it reaches and moves the focus
//! there. After each, the page is listed again, so the next key of the same read meets the rows it
//! left.

use super::super::held_intent::StructureAction;
use super::super::{ClientActionDisposition, WorkbenchClientUi};
use crate::client_view::KeyEvent;
use crate::processes_page::values::{Act, Body, RowKey};
use crate::processes_page::{Command, command};
use crate::tui_hit_map::{FloatingAreaControl, ProcessesPageTarget, ProcessesPart};
use crate::workbench_client::input::{ProcessesGesture, TextEntry};
use crate::workbench_projection::ShownContent;
use orchbee_workbench_protocol::{ProcessesView, WorkbenchContentId};

/// How far one notch of the wheel turns the list, as it turns every other.
const WHEEL_ROWS: usize = 3;

impl WorkbenchClientUi {
    /// The page the focused Panel shows.
    pub(in crate::workbench_client::ui) fn focused_processes_page(
        &self,
    ) -> Option<WorkbenchContentId> {
        let state = self.state.as_ref()?;
        let active = state.active()?;
        let tab = state.cache().tabs().get(active.index())?;
        match state.shown_content(tab.panel(active.panel_index())?)? {
            ShownContent::Processes(page) => Some(page.content_id().clone()),
            _ => None,
        }
    }

    /// A key or a paste for the page the focused Panel shows, which has them all; false without
    /// one, and while the focus is on its way somewhere else.
    pub(in crate::workbench_client::ui) fn processes_entry(
        &mut self,
        entry: TextEntry<'_>,
    ) -> bool {
        if self.navigation_pending() || self.modal_owns_input() || self.retirement_failure.is_some()
        {
            return false;
        }
        let Some(content) = self.focused_processes_page() else {
            return false;
        };
        self.observe_keyboard();
        match entry {
            TextEntry::Key(event) => self.processes_key(&content, event),
            TextEntry::Paste(text) => {
                if let (Some(text), Some(page)) = (text, self.processes.pages.get_mut(&content)) {
                    page.paste(text);
                }
            }
        }
        self.touch_processes_page(&content);
        self.relist_processes(&content);
        true
    }

    fn processes_key(&mut self, content: &WorkbenchContentId, event: KeyEvent) {
        let Some(page) = self.processes.pages.get_mut(content) else {
            return;
        };
        let command = command(event);
        if page.draft().is_some() {
            match command {
                Some(Command::Activate) => page.keep_filter(),
                Some(Command::Back) => {
                    page.clear_filter();
                }
                // The list begins below the line.
                Some(Command::Next | Command::PageNext) => page.enter_found(),
                Some(Command::Category) => self.processes_command(content, Command::Category),
                _ => page.type_key(event),
            }
        } else if let Some(command) = command {
            self.processes_command(content, command);
        }
    }

    fn processes_command(&mut self, content: &WorkbenchContentId, command: Command) {
        let Some(page) = self.processes.pages.get_mut(content) else {
            return;
        };
        let selected = page
            .selected()
            .map(|row| (row.key.clone(), command.act(row)));
        match command {
            Command::Previous => page.step(-1),
            Command::Next => page.step(1),
            Command::PagePrevious => page.step(-page.page_step()),
            Command::PageNext => page.step(page.page_step()),
            Command::First => page.first(),
            Command::Last => page.last(),
            Command::Filter => page.edit_filter(),
            Command::Sort | Command::Reverse if page.view() == ProcessesView::Ports => {}
            Command::Sort => page.sort_next(),
            Command::Reverse => page.reverse(),
            Command::Connect => {
                let drawn = self.processes.drawn.iter();
                let offered = drawn
                    .filter(|page| page.content == *content)
                    .find_map(|page| page.connect.clone());
                if let Some(connect) = offered {
                    self.connect_from_processes(connect);
                }
            }
            Command::Back => {
                page.clear_filter();
            }
            Command::Category => {
                let view = match page.view() {
                    ProcessesView::Ports => ProcessesView::Processes,
                    ProcessesView::Processes => ProcessesView::Ports,
                };
                self.switch_processes_category(content, view);
            }
            Command::Activate => {
                if let Some((key, _)) = selected {
                    self.press_processes_row(content, &key);
                }
            }
            Command::Expand => {
                if let Some((key, _)) = selected {
                    match page.fold(&key) {
                        Some(true) => page.step(1),
                        Some(false) => {
                            page.set_fold(&key, true);
                        }
                        None => self.open_processes_row_menu(content, &key),
                    }
                }
            }
            Command::Collapse => {
                if let Some((key, _)) = selected
                    && !page.set_fold(&key, false)
                    && let Some(parent) = page.enclosing(&key)
                {
                    page.select(&parent);
                }
            }
            Command::Menu => {
                if let Some((key, _)) = selected {
                    self.open_processes_row_menu(content, &key);
                }
            }
            Command::SystemBrowser
            | Command::Copy
            | Command::GoToTerminal
            | Command::Forward
            | Command::End => {
                if let Some((key, Some((act, true)))) = selected {
                    self.act_on_processes_row(content, &key, act);
                }
            }
        }
    }

    /// What `Enter` and a press do with the row `key`: they open a service, go to the terminal a
    /// program runs in, open or close a fold, and show the actions of a row that has no one thing
    /// to do.
    fn press_processes_row(&mut self, content: &WorkbenchContentId, key: &RowKey) {
        let Some(page) = self.processes.pages.get_mut(content) else {
            return;
        };
        if let Some(open) = page.fold(key) {
            page.set_fold(key, !open);
            return;
        }
        let Some(row) = page.row(key).filter(|row| row.presses()) else {
            return;
        };
        match &row.body {
            Body::Service(_) => self.act_on_processes_row(content, key, Act::Open),
            Body::Other(_) => self.act_on_processes_row(content, key, Act::GoToTerminal),
            Body::Process(_) | Body::Forward { .. } => self.open_processes_row_menu(content, key),
            _ => {}
        }
    }

    /// What the pointer does over one part of a page. Only a press moves the focus and the cursor.
    pub(in crate::workbench_client::ui) fn processes_gesture(
        &mut self,
        target: &ProcessesPageTarget,
        gesture: ProcessesGesture,
    ) -> ClientActionDisposition {
        let page = self
            .processes
            .pages
            .iter_mut()
            .find(|(content, _)| content.as_str() == target.page.content);
        let Some((content, page)) = page else {
            return ClientActionDisposition::KeepNavigator;
        };
        page.touch(self.clock.now());
        match gesture {
            ProcessesGesture::Move => return ClientActionDisposition::KeepNavigator,
            ProcessesGesture::Scroll { up } => {
                self.processes.changed |= page.scroll(up, WHEEL_ROWS);
                return ClientActionDisposition::KeepNavigator;
            }
            ProcessesGesture::Press => {}
        }
        let content = content.clone();
        if self.modal_owns_input() || self.retirement_failure.is_some() {
            return ClientActionDisposition::KeepNavigator;
        }
        let disposition = self.focus_processes_page(target);
        match &target.part {
            ProcessesPart::Category(view) => self.switch_processes_category(&content, *view),
            ProcessesPart::Filter => self.with_processes_page(&content, |page| page.edit_filter()),
            ProcessesPart::Sort(sort) => {
                self.with_processes_page(&content, |page| page.sort_by(*sort));
            }
            ProcessesPart::Row(key) => {
                let mut there = false;
                self.with_processes_page(&content, |page| {
                    page.keep_filter();
                    there = page.select(key);
                });
                if there {
                    self.press_processes_row(&content, key);
                }
            }
            ProcessesPart::Connect(connect) => self.connect_from_processes(connect.clone()),
            ProcessesPart::Body => {}
        }
        self.relist_processes(&content);
        disposition
    }

    fn touch_processes_page(&mut self, content: &WorkbenchContentId) {
        let now = self.clock.now();
        self.with_processes_page(content, |page| page.touch(now));
    }

    fn with_processes_page(
        &mut self,
        content: &WorkbenchContentId,
        change: impl FnOnce(&mut crate::processes_page::Page),
    ) {
        if let Some(page) = self.processes.pages.get_mut(content) {
            change(page);
        }
    }

    /// Gives the pressed page's Panel the keyboard, and its Area of Tabs with it.
    fn focus_processes_page(&mut self, target: &ProcessesPageTarget) -> ClientActionDisposition {
        let panel = &target.page.panel;
        if let Some(area) = &target.area {
            return self.activate_floating_area(&FloatingAreaControl::FocusPanel {
                area: area.clone(),
                tab: target.page.tab.clone(),
                panel: panel.clone(),
            });
        }
        if self.focused_panel_id().as_ref() == Some(panel) {
            return ClientActionDisposition::KeepNavigator;
        }
        self.structure_action(StructureAction::FocusPanel(panel.clone()))
    }
}

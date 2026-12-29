//! The Ports & Processes pages of this window. What the last frame painted of them decides what is
//! read: a category has a stream only while a page that shows it is on screen. Each page lists the
//! last report under the names this window's sidebar and Tabs show, and keeps its own part of
//! itself, the cursor, folds and filter, for as long as the Session holds the content. Beside it
//! are what a person does with a page, `input`, `menu` and `actions`, and what goes to the Server
//! for it, `content` and `requests`.

mod actions;
mod content;
mod input;
mod menu;
mod names;
mod requests;

use super::{WorkbenchClientUi, WorkbenchClientView};
use crate::localization::DisplayPhase;
use crate::processes_page::values::{Act, Names, lists};
use crate::processes_page::{Connect, Drawn, Page, QuestionToken, Source};
use crate::workbench_client::lane_origin::LaneOrigin;
use crate::workbench_client::processes::{Kept, Lane, Wanted};
use crate::workbench_port::WorkbenchPort;
use crate::workbench_projection::{ClientProcesses, ShownContent};
use orchbee_client_exchange::time::Instant;
use orchbee_workbench_protocol::{
    ProcessesContent, ProcessesView, SessionId, Snapshot, WorkbenchContentId, WorkbenchRevision,
    WorkbenchTerminalContextId, WorkbenchWorkspaceId,
};
use std::collections::HashMap;
use std::rc::Rc;
use std::time::Duration;

/// How often a painted page is listed again without news, for its running times.
const LISTED_AGAIN: Duration = Duration::from_secs(1);

pub(super) struct ProcessesPages {
    ports: Lane,
    processes: Lane,
    pages: HashMap<WorkbenchContentId, Page>,
    /// The pages the last frame painted.
    drawn: Vec<Drawn>,
    names: Names,
    /// The publication the pages were last listed at.
    revision: Option<WorkbenchRevision>,
    list_at: Option<Instant>,
    /// A page changed here since the last tick.
    changed: bool,
    origin: Option<Rc<dyn WorkbenchPort>>,
    commands: content::Commands,
    /// The requests on their way.
    asked: Vec<requests::Asked>,
    /// The question before something ends.
    asking: Option<actions::Asking>,
    /// The machine a person asked a page to connect, until the machine manager takes it.
    connect: Option<Connect>,
    /// The last question's token.
    token: QuestionToken,
}

/// What a Client that replaces this one goes on from: each page's own part and the last reports.
#[derive(Clone, Default)]
pub(super) struct Bank {
    session: Option<SessionId>,
    pages: HashMap<WorkbenchContentId, Page>,
    ports: Option<Kept>,
    processes: Option<Kept>,
}

/// A painted page the Session still holds.
struct Painted {
    content: WorkbenchContentId,
    view: ProcessesView,
    /// The Workspace it sits in.
    home: Option<WorkbenchWorkspaceId>,
}

impl Default for ProcessesPages {
    fn default() -> Self {
        Self {
            ports: Lane::new(ProcessesView::Ports),
            processes: Lane::new(ProcessesView::Processes),
            pages: HashMap::new(),
            drawn: Vec::new(),
            names: Names::default(),
            revision: None,
            list_at: None,
            changed: false,
            origin: None,
            commands: content::Commands::default(),
            asked: Vec::new(),
            asking: None,
            connect: None,
            token: QuestionToken::default(),
        }
    }
}

impl ProcessesPages {
    pub(super) fn set_origin(&mut self, lanes: Rc<dyn LaneOrigin>) {
        self.ports.set_origin(lanes.clone());
        self.processes.set_origin(lanes.clone());
        self.origin = Some(lanes);
    }

    /// Closes the streams; the connection ended, and with it what is on its way.
    pub(super) fn close(&mut self) {
        self.ports.close();
        self.processes.close();
        self.origin = None;
    }

    const fn lane(&self, view: ProcessesView) -> &Lane {
        match view {
            ProcessesView::Ports => &self.ports,
            ProcessesView::Processes => &self.processes,
        }
    }

    /// What the painted pages of `view` want; `None` when none shows it.
    fn wanted(&self, painted: &[Painted], view: ProcessesView) -> Option<Wanted> {
        painted
            .iter()
            .filter(|page| page.view == view)
            .map(|page| {
                self.pages
                    .get(&page.content)
                    .is_some_and(Page::wants_others)
            })
            .reduce(|one, other| one | other)
            .map(|others| Wanted { others })
    }

    /// The page `page` in the Area `context` of `snapshot`, as this window shows it.
    fn painted(
        &self,
        snapshot: &Snapshot,
        (context, page): (&WorkbenchTerminalContextId, &ProcessesContent),
    ) -> Painted {
        Painted {
            content: page.content_id.clone(),
            view: self.shown_view(&page.content_id, page.view),
            home: snapshot
                .navigation
                .context_workspace(context)
                .map(|workspace| workspace.workspace_id.clone()),
        }
    }

    /// When a painted page is next listed again without news, or a request runs out of time.
    pub(super) fn wake(&self) -> Option<Instant> {
        self.list_at
            .filter(|_| !self.drawn.is_empty())
            .into_iter()
            .chain(self.commands.wake())
            .chain(self.asked.iter().map(|asked| asked.deadline))
            .min()
    }
}

/// Each page of ports and processes the Session holds, with the Area of Tabs it is in.
fn contents(
    snapshot: &Snapshot,
) -> impl Iterator<Item = (&WorkbenchTerminalContextId, &ProcessesContent)> {
    snapshot.terminal_contexts.iter().flat_map(|context| {
        context
            .tabs
            .iter()
            .flat_map(|tab| tab.root.panels())
            .filter_map(|panel| panel.content.processes())
            .map(|content| (&context.terminal_context_id, content))
    })
}

impl WorkbenchClientUi {
    /// Reads what the painted pages show and lists it, and settles what was asked for; true when
    /// something this window shows changed.
    pub(super) fn drive_processes_pages(&mut self) -> bool {
        if self.retirement.is_some() {
            return false;
        }
        let Some(state) = self.state.as_ref() else {
            return false;
        };
        let session = state.cache().session_id().clone();
        let mut changed = self.settle_switches();
        self.settle_processes_requests();
        let painted = self.painted_processes();
        let ports = self.processes.wanted(&painted, ProcessesView::Ports);
        let processes = self.processes.wanted(&painted, ProcessesView::Processes);
        let reported = self
            .processes
            .ports
            .poll(Some(&session), ports, &self.clock)
            | self
                .processes
                .processes
                .poll(Some(&session), processes, &self.clock);
        changed |= self.withdraw_end_question();
        let touched = std::mem::take(&mut self.processes.changed);
        changed |= touched;
        if painted.is_empty() {
            self.processes.list_at = None;
            return changed;
        }
        let now = self.clock.now();
        let revision = self.state.as_ref().map(|state| state.cache().revision());
        if !(touched
            || reported
            || self.processes.revision != revision
            || self.processes.list_at.is_none_or(|at| now >= at))
        {
            return changed;
        }
        self.processes.revision = revision;
        self.processes.names = self.processes_names();
        let mut again = now + LISTED_AGAIN;
        for page in painted {
            let (listed, next) = self.list_processes_page(page);
            changed |= listed;
            again = next.map_or(again, |next| again.min(next));
        }
        self.processes.list_at = Some(again);
        changed
    }

    /// Lists `page` from the last report of its category: whether that changed it, and when it
    /// next changes by itself.
    fn list_processes_page(&mut self, page: Painted) -> (bool, Option<Instant>) {
        let report = self.processes.lane(page.view).report().cloned();
        let asked = self.processes.asking.as_ref();
        let engaged = asked.is_some_and(|asking| *asking.content() == page.content)
            || self
                .view()
                .processes_menu_row(page.content.as_str())
                .is_some();
        let source = Source {
            report: report.as_deref(),
            names: &self.processes.names,
            home: page.home.as_ref(),
            engaged,
            now: self.clock.now(),
            unix: self.clock.unix_millis(),
        };
        let listed = self.processes.pages.entry(page.content).or_default();
        (
            listed.refresh(page.view, source),
            listed.deadline(source.now),
        )
    }

    /// Lists the page `content` again now that a person changed something on it.
    fn relist_processes(&mut self, content: &WorkbenchContentId) {
        self.processes.changed = true;
        let page = self.state.as_ref().and_then(|state| {
            let snapshot = state.cache().canonical_snapshot();
            let found = contents(snapshot).find(|(_, page)| page.content_id == *content)?;
            Some(self.processes.painted(snapshot, found))
        });
        if let Some(page) = page {
            let (_changed, _next) = self.list_processes_page(page);
        }
    }

    /// Withdraws the question once what it names left the list: there is nothing left to end.
    fn withdraw_end_question(&mut self) -> bool {
        let Some(asking) = &self.processes.asking else {
            return false;
        };
        let view = match asking.act() {
            Act::EndProcess => ProcessesView::Processes,
            _ => ProcessesView::Ports,
        };
        let gone = self
            .processes
            .lane(view)
            .report()
            .is_some_and(|report| !lists(report, asking.row()));
        if gone {
            self.processes.asking = None;
        }
        gone
    }

    /// The painted pages the Session still holds. This window's part of the pages it does not
    /// hold goes.
    fn painted_processes(&mut self) -> Vec<Painted> {
        if self.processes.pages.is_empty() && self.processes.drawn.is_empty() {
            return Vec::new();
        }
        let Some(state) = self.state.as_ref() else {
            return Vec::new();
        };
        let snapshot = state.cache().canonical_snapshot();
        let held: Vec<_> = contents(snapshot).collect();
        self.processes
            .pages
            .retain(|id, _| held.iter().any(|(_, page)| page.content_id == *id));
        self.processes
            .drawn
            .iter()
            .filter_map(|drawn| {
                held.iter()
                    .find(|(_, page)| page.content_id == drawn.content)
                    .map(|found| self.processes.painted(snapshot, *found))
            })
            .collect()
    }

    /// Takes which pages the frame painted, and how.
    pub(super) fn after_processes_draw(&mut self, drawn: Vec<Drawn>) {
        for page in &drawn {
            self.processes.changed |= self
                .processes
                .pages
                .entry(page.content.clone())
                .or_default()
                .note_shown(page.list);
        }
        self.processes.changed |= drawn.iter().any(|new| {
            !self
                .processes
                .drawn
                .iter()
                .any(|old| old.content == new.content)
        });
        self.processes.drawn = drawn;
    }

    /// Whether the last frame said of a machine that it cannot be reached, which goes on with how
    /// the machine stands now.
    pub(super) fn paints_unreachable_machines(&self) -> bool {
        self.processes.drawn.iter().any(|drawn| {
            let page = self.processes.pages.get(&drawn.content);
            page.is_some_and(|page| page.listed().unreachable())
        })
    }

    /// Whether the last frame painted a page, which names the Agents as the sidebar does.
    pub(in crate::workbench_client) fn paints_processes(&self) -> bool {
        !self.processes.drawn.is_empty()
    }

    pub(super) fn processes_bank(&self) -> Bank {
        Bank {
            session: self
                .state
                .as_ref()
                .map(|state| state.cache().session_id().clone()),
            pages: self.processes.pages.clone(),
            ports: self.processes.ports.kept(),
            processes: self.processes.processes.kept(),
        }
    }

    pub(super) fn inherit_processes_bank(&mut self, older: Bank) {
        let session = self
            .state
            .as_ref()
            .map(|state| state.cache().session_id().clone());
        if older.session.is_none() || older.session != session {
            return;
        }
        let now = self.clock.now();
        self.processes.ports.inherit(older.ports);
        self.processes.processes.inherit(older.processes);
        for (content, mut page) in older.pages {
            page.connection_replaced(now);
            self.processes.pages.entry(content).or_insert(page);
        }
        self.processes.changed = true;
    }
}

impl<'a> WorkbenchClientView<'a> {
    /// This window's part of the page `content`; `None` before it was first listed.
    pub(crate) fn processes_page(&self, content: &ClientProcesses) -> Option<&'a Page> {
        let view = self.processes_view(content);
        self.processes?
            .pages
            .get(content.content_id())
            .filter(|page| page.view() == view)
    }

    /// Whether the focused Panel shows a page, so that no terminal is missing from it.
    pub(crate) fn rests_on_page(&self) -> bool {
        let shown = || {
            let tab = self.tab(self.active_position()?.checked_sub(1)?)?;
            self.shown_content(tab.panel(tab.active_panel()?)?)
        };
        self.phase() == DisplayPhase::SelectedWithoutAttachment
            && matches!(
                shown(),
                Some(ShownContent::Processes(_) | ShownContent::Usage(_))
            )
    }

    /// How the saved machines stand; `None` until the machine manager said it.
    pub(crate) const fn machine_facts(&self) -> Option<&'a crate::machine_change::Facts> {
        self.machine_facts
    }

    /// The category this window shows of the page `content`: the one a person switched to here,
    /// also before every window has it.
    pub(crate) fn processes_view(&self, content: &ClientProcesses) -> ProcessesView {
        self.processes.map_or(content.view(), |pages| {
            pages.shown_view(content.content_id(), content.view())
        })
    }
}

#[cfg(test)]
mod tests;

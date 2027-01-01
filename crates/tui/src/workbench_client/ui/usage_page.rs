//! The usage pages of this window. The machines are asked, and what they said is added up, only
//! while a frame of this window shows a page. Each page keeps its own part of itself, what a person
//! narrowed it to, the cursor and the scroll, for as long as the Session holds the content. Beside it
//! are what a person does with a page, `input` and `menu`.

mod input;
mod menu;

use super::page_commands::WorkspacePage;
use super::{WorkbenchClientUi, WorkbenchClientView};
use crate::usage_page::count::{Member, TimeOfDay, minute_on_clock};
use crate::usage_page::{Drawn, Page, View};
use crate::workbench_client::lane_origin::LaneOrigin;
use crate::workbench_client::usage::{Kept, Now, Usage};
use crate::workbench_state::DrawnContentTarget;
use orchbee_client_exchange::time::Instant;
use orchbee_workbench_protocol::{
    PanelContent, SessionId, Snapshot, WorkbenchAction, WorkbenchContentId, WorkbenchWorkspaceId,
};
use std::collections::HashMap;
use std::rc::Rc;
use std::sync::Arc;
use std::time::Duration;

/// Most machines answer before anyone could read that they are waited for.
const SAYS_WAITING: Duration = Duration::from_millis(800);

/// How long a page in sight waits for its first amount, or for the first word of a machine.
#[derive(Clone, Copy, Debug, Default)]
enum Wait {
    #[default]
    No,
    /// It says nothing until then.
    Until(Instant),
    /// So long that it says so.
    Told,
}

pub(super) struct UsagePages {
    usage: Usage,
    pages: HashMap<WorkbenchContentId, Page>,
    /// The pages the last frame painted.
    drawn: Vec<Drawn>,
    local: TimeOfDay,
    /// The Session's settings let Orchbee show the limits of Agents' plans.
    limits: bool,
    wait: Wait,
    /// A page changed here since the last tick.
    changed: bool,
}

/// What a Client that replaces this one goes on from: each page's own part and what the machines
/// said.
#[derive(Clone, Default)]
pub(super) struct Bank {
    session: Option<SessionId>,
    pages: HashMap<WorkbenchContentId, Page>,
    usage: Kept,
}

impl Default for UsagePages {
    fn default() -> Self {
        Self {
            usage: Usage::default(),
            pages: HashMap::new(),
            drawn: Vec::new(),
            local: |_| None,
            limits: true,
            wait: Wait::No,
            changed: false,
        }
    }
}

impl UsagePages {
    pub(super) fn set_origin(
        &mut self,
        lanes: Rc<dyn LaneOrigin>,
        wake: Arc<dyn Fn() + Send + Sync>,
    ) {
        self.usage.set_origin(lanes, wake);
    }

    /// Ends what is asked; the connection ended.
    pub(super) fn close(&mut self) {
        self.usage.close();
    }

    /// When a machine is asked again for the painted pages, or one of them says that it waits.
    pub(super) fn wake(&self) -> Option<Instant> {
        let told = match self.wait {
            Wait::Until(at) => Some(at),
            Wait::No | Wait::Told => None,
        };
        let next = self.usage.wake().into_iter().chain(told).min();
        next.filter(|_| !self.drawn.is_empty())
    }

    /// This window's part of the painted page `drawn`.
    fn page(&self, drawn: &DrawnContentTarget) -> Option<&Page> {
        self.pages
            .iter()
            .find(|(content, _)| content.as_str() == drawn.content)
            .map(|(_, page)| page)
    }

    fn page_mut(&mut self, drawn: &DrawnContentTarget) -> Option<&mut Page> {
        self.pages
            .iter_mut()
            .find(|(content, _)| content.as_str() == drawn.content)
            .map(|(_, page)| page)
    }

    pub(super) fn request_stop(&mut self) {
        self.usage.request_stop();
    }

    pub(super) fn stop_before(&mut self, deadline: Instant) -> std::io::Result<()> {
        self.usage.stop_before(deadline)
    }
}

/// Each usage page the Session holds.
fn contents(snapshot: &Snapshot) -> impl Iterator<Item = &WorkbenchContentId> {
    snapshot
        .terminal_contexts
        .iter()
        .flat_map(|context| &context.tabs)
        .flat_map(|tab| tab.root.panels())
        .filter_map(|panel| match &panel.content {
            PanelContent::Usage(page) => Some(&page.content_id),
            _ => None,
        })
}

impl WorkbenchClientUi {
    /// Whether the Session serves the page.
    pub(super) fn serves_usage(&self) -> bool {
        crate::session_capabilities::serves_usage(self.start_jobs.session_capabilities().as_ref())
    }

    /// Shows the page of the Workspace `workspace_id`.
    pub(super) fn open_usage_page(&mut self, workspace_id: WorkbenchWorkspaceId) {
        let action = self
            .serves_usage()
            .then_some(WorkbenchAction::UsageContentOpen {
                workspace_id,
                raised: false,
            });
        self.open_page(WorkspacePage::Usage, action);
    }

    /// Takes how this computer tells the time of day.
    pub(in crate::workbench_client) fn observe_local_clock(&mut self, local: TimeOfDay) {
        self.usage.local = local;
    }

    /// The minute of `instant`, in Unix milliseconds, on the person's clock.
    pub(super) fn minute_here(&self, instant: u64) -> i64 {
        minute_on_clock(&self.usage.local, instant)
    }

    /// Takes whether the limits of Agents' plans show, and has the painted pages counted anew when
    /// that changed.
    pub(in crate::workbench_client) fn show_plan_limits(&mut self, shown: bool) {
        if self.usage.limits != shown {
            self.usage.limits = shown;
            self.drive_usage_pages();
        }
    }

    /// Asks the machines for what the painted pages show, and has it added up; true when something
    /// this window shows changed.
    pub(super) fn drive_usage_pages(&mut self) -> bool {
        if self.retirement.is_some() {
            return false;
        }
        let Some(state) = self.state.as_ref() else {
            return false;
        };
        let UsagePages {
            usage,
            pages,
            drawn,
            local,
            limits,
            wait,
            changed,
        } = &mut self.usage;
        let mut changed = std::mem::take(changed);
        let waited = std::mem::take(wait);
        if pages.is_empty() && drawn.is_empty() {
            return changed;
        }
        let held: Vec<_> = contents(state.cache().canonical_snapshot()).collect();
        pages.retain(|content, _| held.contains(&content));
        if held.is_empty() {
            usage.forget();
            return changed;
        }
        let painted: Vec<_> = drawn
            .iter()
            .map(|page| &page.content)
            .filter(|content| held.contains(content))
            .collect();
        if painted.is_empty() {
            usage.rest();
            return changed;
        }
        let now = Now {
            clock: &self.clock,
            local: &*local,
            unix: self.clock.unix_millis().unwrap_or_default(),
        };
        let shown: Vec<&Member> = painted
            .iter()
            .filter_map(|content| pages.get(*content))
            .flat_map(Page::conversations)
            .collect();
        changed |= usage.ask(state.cache().session_id(), &shown, now);
        let instant = self.clock.now();
        if let Some((content, counted)) = usage.counted(instant)
            && let Some(page) = pages.get_mut(&content)
        {
            page.take(counted);
            changed = true;
        }
        for content in &painted {
            let Some(page) = pages.get(*content) else {
                continue;
            };
            let question = usage.question(now, *local, *limits, page.choice().clone());
            // Until the new amounts are there, the page shows the ones it has.
            if page.owes(&question) {
                usage.count(content, question, instant);
            }
        }
        let is_blank = |content: &&WorkbenchContentId| {
            let page = pages.get(*content);
            page.is_none_or(Page::is_blank)
        };
        if painted.iter().any(is_blank) || usage.reports().unheard().next().is_some() {
            *wait = match waited {
                Wait::No => Wait::Until(instant + SAYS_WAITING),
                Wait::Until(at) if instant >= at => {
                    changed = true;
                    Wait::Told
                }
                still => still,
            };
        }
        changed
    }

    /// Takes which pages the frame painted, and how.
    pub(super) fn after_usage_draw(&mut self, drawn: Vec<Drawn>) {
        for page in &drawn {
            self.usage
                .pages
                .entry(page.content.clone())
                .or_default()
                .note_shown(page.shape);
        }
        self.usage.drawn = drawn;
    }

    pub(super) fn usage_bank(&self) -> Bank {
        Bank {
            session: self
                .state
                .as_ref()
                .map(|state| state.cache().session_id().clone()),
            pages: self.usage.pages.clone(),
            usage: self.usage.usage.kept(),
        }
    }

    pub(super) fn inherit_usage_bank(&mut self, older: Bank) {
        let session = self
            .state
            .as_ref()
            .map(|state| state.cache().session_id().clone());
        let Some(session) = session.filter(|session| older.session.as_ref() == Some(session))
        else {
            return;
        };
        self.usage.usage.inherit(session, older.usage);
        for (content, page) in older.pages {
            self.usage.pages.entry(content).or_insert(page);
        }
        self.usage.changed = true;
    }
}

impl<'a> WorkbenchClientView<'a> {
    /// What the page `content` is painted with.
    pub(crate) fn usage_page(&self, content: &WorkbenchContentId) -> Option<View<'a>> {
        let pages = self.usage?;
        Some(View {
            page: pages.pages.get(content),
            reports: pages.usage.reports(),
            titles: pages.usage.titles(),
            waited: matches!(pages.wait, Wait::Told),
        })
    }
}

#[cfg(test)]
mod tests;

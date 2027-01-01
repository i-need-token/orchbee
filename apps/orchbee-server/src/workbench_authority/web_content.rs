//! Opens a web page as a Panel content of its Workspace, moves one to another machine or browser
//! profile, and records what one shows as its page host reports it. A page's web address must name
//! a host a page can load. `beside` places a page by the layout's split structure around the
//! caller's Panel and falls back to a new Tab after the caller's when the Server refuses the new
//! Area or split. A page of the Area a new one would join with the same address, machine and
//! profile is the same page, so opening it again names it and opens nothing. A window's Peek page
//! enters the layout under its own identity, with the title it showed, on its machine and with its
//! profile.

use orchbee_workbench_protocol::{
    AreaNode, MAXIMUM_AREAS_PER_WORKSPACE, MAXIMUM_REGISTERED_PAGES, Panel, PanelContent,
    PanelNode, PanelOrientation, Snapshot, Tab, TerminalContext, WebContent, WebContentAddress,
    WebContentOpener, WebContentPlacement, WebContentPlacementFallback, WebContentProfile,
    WebContentProfileChoice, WebContentTitle, WorkbenchCommandOutcome, WorkbenchContentId,
    WorkbenchPanelId, WorkbenchPanelSlotId, WorkbenchPanelSplitDirection, WorkbenchPlacement,
    WorkbenchRejectionReason, WorkbenchRevision, WorkbenchSplitId, WorkbenchTabId,
    WorkbenchTemporaryProfileId, WorkbenchTerminalContextId, WorkbenchWebOpenDestination,
    WorkbenchWorkspaceId, Workspace,
};

use super::docked_area::{self, Beside};
use super::new_tab::NewTabPlace;
use super::page_address::names_host;
use super::terminal_panel_relocate::{Minted, insert_at_root};
use super::{
    PlanFailure, WorkbenchAuthority, allocate, browser_profiles, floating_area, identity, panel_mut,
};
use crate::workbench_projection::exceeds_shape_limits;

/// A `content.web.open` request.
pub(super) struct WebOpen {
    pub(super) workspace_id: WorkbenchWorkspaceId,
    pub(super) machine: WorkbenchPlacement,
    pub(super) profile: WebContentProfileChoice,
    pub(super) address: Option<WebContentAddress>,
    pub(super) opener: Option<WebContentOpener>,
    pub(super) adopt: Option<WorkbenchContentId>,
    pub(super) destination: WorkbenchWebOpenDestination,
}

pub(super) enum WebOpenPlan {
    /// The candidate holds the new page here.
    Opened(PagePlace),
    /// The Area the page would join already shows it here, so nothing opens.
    Existing(PagePlace),
    /// An open Close covers where the page would go.
    Busy,
}

/// Where a page sits, and how a new one was shown.
pub(super) struct PagePlace {
    content_id: WorkbenchContentId,
    terminal_context_id: WorkbenchTerminalContextId,
    tab_id: WorkbenchTabId,
    panel_id: WorkbenchPanelId,
    /// How a new page was shown, and why `beside` fell back to a new Tab; none for a page that
    /// was already there.
    shown: Option<(WebContentPlacement, Option<WebContentPlacementFallback>)>,
}

impl PagePlace {
    pub(super) fn opened(self, revision: WorkbenchRevision) -> WorkbenchCommandOutcome {
        let (placed, fallback) = self
            .shown
            .map_or((None, None), |(placed, fallback)| (Some(placed), fallback));
        WorkbenchCommandOutcome::WebContentOpened {
            revision,
            content_id: self.content_id,
            terminal_context_id: self.terminal_context_id,
            tab_id: self.tab_id,
            panel_id: self.panel_id,
            existing: placed.is_none(),
            placed,
            fallback,
        }
    }
}

/// Where a new page goes.
enum Landing {
    /// A new Tab of the existing Area of Tabs `terminal_context_id`, at `place`.
    Tab {
        terminal_context_id: WorkbenchTerminalContextId,
        place: NewTabPlace,
        /// Whether the page floats, into the floating window the Workspace has.
        floats: bool,
    },
    /// A new Area of Tabs docked right of the docked Area of Tabs `beside`.
    Area { beside: WorkbenchTerminalContextId },
    /// A new Panel on the side `direction` of the Panel `panel_id` of the Tab `tab_id`.
    Split {
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        direction: WorkbenchPanelSplitDirection,
    },
    /// The floating window, which the Workspace lacks, `raised` in every window when a command asks
    /// for that.
    Float { raised: bool },
}

impl Landing {
    /// The existing Area of Tabs the page joins; a new Area or floating window joins none.
    const fn joins(&self) -> Option<&WorkbenchTerminalContextId> {
        match self {
            Self::Tab {
                terminal_context_id,
                ..
            }
            | Self::Split {
                terminal_context_id,
                ..
            } => Some(terminal_context_id),
            Self::Area { .. } | Self::Float { .. } => None,
        }
    }

    const fn placement(&self) -> WebContentPlacement {
        match self {
            Self::Tab { floats: false, .. } => WebContentPlacement::NewTab,
            Self::Area { .. } => WebContentPlacement::NewArea,
            Self::Split { .. } => WebContentPlacement::Split,
            Self::Tab { floats: true, .. } | Self::Float { .. } => WebContentPlacement::Float,
        }
    }
}

/// Where a new page goes, and the new Tab after the caller's that takes over, with the reason,
/// when the Server refuses that new Area or split.
struct Route {
    landing: Landing,
    fallback: Option<(Landing, WebContentPlacementFallback)>,
}

impl WorkbenchAuthority {
    /// Plans `content.web.open` into `candidate`, advancing `last_identity` past the identities it
    /// mints. Typed refusals come before the same page, and the same page before `Busy`.
    pub(super) fn plan_web_open(
        &self,
        candidate: &mut Snapshot,
        last_identity: &mut u128,
        open: &WebOpen,
    ) -> Result<WebOpenPlan, PlanFailure> {
        if let Some(WebContentAddress::Web(url)) = &open.address
            && !names_host(url)
        {
            return Err(PlanFailure::Rejected(WorkbenchRejectionReason::UrlInvalid));
        }
        let snapshot = self.projection.snapshot();
        let workspace = snapshot
            .navigation
            .workspaces
            .iter()
            .find(|workspace| workspace.workspace_id == open.workspace_id)
            .ok_or(PlanFailure::Rejected(
                WorkbenchRejectionReason::WorkspaceUnavailable,
            ))?;
        let (machine, profile) = match &open.adopt {
            // Only a window's Peek page enters the layout under its identity. It moves there as
            // the same instance, so it keeps the machine it runs on and the profile it uses, its
            // Temporary instance included, whatever the request names.
            Some(adopted) => {
                let peek = self.peeks.get(adopted).ok_or(PlanFailure::Rejected(
                    WorkbenchRejectionReason::ContentUnavailable,
                ))?;
                (&peek.machine, Some(peek.profile.clone()))
            }
            // The Session holds no more pages than its registry lists, its Peek pages included.
            None if self.web_pages().count() + self.peek_pages().count()
                >= MAXIMUM_REGISTERED_PAGES =>
            {
                return Err(PlanFailure::Rejected(
                    WorkbenchRejectionReason::ResourceLimit,
                ));
            }
            None => (
                &open.machine,
                browser_profiles::page_profile(snapshot, self.peeks.profiles(), &open.profile)?,
            ),
        };
        // Desktop shows the files of its own computer alone.
        if matches!(open.address, Some(WebContentAddress::File(_)))
            && *machine != WorkbenchPlacement::Local
        {
            return Err(PlanFailure::Rejected(WorkbenchRejectionReason::UrlInvalid));
        }
        let route = route(snapshot, workspace, &open.destination)?;
        let page = Page {
            open,
            machine,
            profile: profile.as_ref(),
        };
        let Some((fallback, reason)) = route.fallback else {
            return self.land(
                candidate,
                last_identity,
                workspace,
                &route.landing,
                None,
                &page,
            );
        };
        let mut attempt = candidate.clone();
        let mut attempt_identity = *last_identity;
        match self.land(
            &mut attempt,
            &mut attempt_identity,
            workspace,
            &route.landing,
            None,
            &page,
        ) {
            Err(PlanFailure::Rejected(WorkbenchRejectionReason::ResourceLimit)) => self.land(
                candidate,
                last_identity,
                workspace,
                &fallback,
                Some(reason),
                &page,
            ),
            Ok(plan) => {
                *candidate = attempt;
                *last_identity = attempt_identity;
                Ok(plan)
            }
            Err(failure) => Err(failure),
        }
    }

    /// Opens `page` at `landing` in `candidate`, unless the Area it joins already shows it or an
    /// open Close covers where it goes. One that another page opens, as a link there does, is a page
    /// of its own even so, as in a browser.
    fn land(
        &self,
        candidate: &mut Snapshot,
        last_identity: &mut u128,
        workspace: &Workspace,
        landing: &Landing,
        fallback: Option<WebContentPlacementFallback>,
        page: &Page<'_>,
    ) -> Result<WebOpenPlan, PlanFailure> {
        if let Some(joined) = landing.joins()
            && page.open.adopt.is_none()
            && !matches!(page.open.opener, Some(WebContentOpener::Page { .. }))
            && let Some(place) = same_page(self.projection.snapshot(), joined, page)
        {
            return Ok(WebOpenPlan::Existing(place));
        }
        if self.landing_busy(workspace, landing) {
            return Ok(WebOpenPlan::Busy);
        }
        // The page takes the top identity, which an adopted Peek page leaves unused, and its Panel
        // the one below; a new Tab, split, Area or float mints its own below those, and a new
        // Temporary instance takes the lowest.
        let shape = match landing {
            Landing::Tab { .. } => 3,
            Landing::Split { .. } => 5,
            Landing::Area { .. } => {
                if workspace.terminal_contexts().len() >= MAXIMUM_AREAS_PER_WORKSPACE {
                    return Err(PlanFailure::Rejected(
                        WorkbenchRejectionReason::ResourceLimit,
                    ));
                }
                docked_area::explicit_identity_count(workspace) + 7
            }
            Landing::Float { .. } => floating_area::identity_count(workspace)? + 2,
        };
        let count = shape + u128::from(page.profile.is_none());
        let top = allocate(*last_identity, count)?;
        let profile = match page.profile {
            Some(profile) => profile.clone(),
            None => WebContentProfile::Temporary {
                temporary_id: parse(WorkbenchTemporaryProfileId::parse, top - count + 1)?,
            },
        };
        let (content_id, title) = match &page.open.adopt {
            Some(adopted) => (
                adopted.clone(),
                self.peeks.title(adopted).cloned().unwrap_or_default(),
            ),
            None => (
                parse(WorkbenchContentId::parse, top)?,
                WebContentTitle::default(),
            ),
        };
        let panel_id = parse(WorkbenchPanelId::parse, top - 1)?;
        let root = PanelNode::Panel(Panel {
            content: PanelContent::Web(WebContent {
                address: page.open.address.clone(),
                content_id: content_id.clone(),
                machine: page.machine.clone(),
                opener: page.open.opener.clone(),
                profile,
                title,
            }),
            panel_id: panel_id.clone(),
        });
        let (terminal_context_id, tab_id) = match landing {
            Landing::Tab {
                terminal_context_id,
                place,
                ..
            } => {
                let tab_id = parse(WorkbenchTabId::parse, top - 2)?;
                place.open(
                    context_mut(candidate, terminal_context_id)?,
                    tab_id.clone(),
                    None,
                    root,
                )?;
                (terminal_context_id.clone(), tab_id)
            }
            Landing::Split {
                terminal_context_id,
                tab_id,
                panel_id: beside,
                direction,
            } => {
                let minted = Minted::Split {
                    split_id: parse(WorkbenchSplitId::parse, top - 4)?,
                    first_slot_id: parse(WorkbenchPanelSlotId::parse, top - 3)?,
                    second_slot_id: parse(WorkbenchPanelSlotId::parse, top - 2)?,
                };
                let tab = context_mut(candidate, terminal_context_id)?
                    .tabs
                    .iter_mut()
                    .find(|tab| &tab.tab_id == tab_id)
                    .ok_or(PlanFailure::Internal)?;
                let leaf = panel_mut(&mut tab.root, beside).ok_or(PlanFailure::Internal)?;
                insert_at_root(leaf, root, *direction, &minted);
                (terminal_context_id.clone(), tab_id.clone())
            }
            Landing::Area { beside } => {
                let tab_id = parse(WorkbenchTabId::parse, top - 2)?;
                let terminal_context_id = parse(WorkbenchTerminalContextId::parse, top - 3)?;
                let workspace = candidate
                    .navigation
                    .workspaces
                    .iter_mut()
                    .find(|held| held.workspace_id == workspace.workspace_id)
                    .ok_or(PlanFailure::Internal)?;
                docked_area::dock(
                    docked_area::explicit(workspace, top - 7)?,
                    &Beside::Tabs(beside.clone()),
                    AreaNode::Tabs {
                        terminal_context_id: terminal_context_id.clone(),
                    },
                    WorkbenchPanelSplitDirection::Right,
                    top - 4,
                )?;
                candidate.terminal_contexts.push(TerminalContext {
                    groups: Vec::new(),
                    tabs: vec![first_tab(tab_id.clone(), root)],
                    terminal_context_id: terminal_context_id.clone(),
                });
                (terminal_context_id, tab_id)
            }
            Landing::Float { raised } => {
                let tab_id = parse(WorkbenchTabId::parse, top - 2)?;
                let terminal_context_id = floating_area::open(
                    candidate,
                    &workspace.terminal_context_id,
                    top - 2,
                    *raised,
                )?;
                context_mut(candidate, &terminal_context_id)?
                    .tabs
                    .push(first_tab(tab_id.clone(), root));
                (terminal_context_id, tab_id)
            }
        };
        if exceeds_shape_limits(candidate) {
            return Err(PlanFailure::Rejected(
                WorkbenchRejectionReason::ResourceLimit,
            ));
        }
        *last_identity = top;
        Ok(WebOpenPlan::Opened(PagePlace {
            content_id,
            terminal_context_id,
            tab_id,
            panel_id,
            shown: Some((landing.placement(), fallback)),
        }))
    }

    /// An open Close over where the page goes, or a Close or terminal still settling over the Tab
    /// its split divides, would no longer find what it captured.
    fn landing_busy(&self, workspace: &Workspace, landing: &Landing) -> bool {
        match landing {
            Landing::Tab {
                terminal_context_id,
                ..
            } => self.open_close_fences_context(terminal_context_id),
            Landing::Split {
                terminal_context_id,
                tab_id,
                ..
            } => {
                self.open_close_fences_context(terminal_context_id)
                    || self.aggregate_close_fences_tab(terminal_context_id, tab_id)
                    || self.pending_terminal_covers_tab(terminal_context_id, tab_id)
            }
            Landing::Area { beside } => {
                self.open_close_fences_context(&workspace.terminal_context_id)
                    || self.open_close_fences_context(beside)
            }
            Landing::Float { .. } => self.open_close_fences_context(&workspace.terminal_context_id),
        }
    }
}

/// What a new page shows: the request's address and opener, on the machine it runs on, with the
/// profile it takes, none for a new Temporary instance.
struct Page<'a> {
    open: &'a WebOpen,
    machine: &'a WorkbenchPlacement,
    profile: Option<&'a WebContentProfile>,
}

/// Resolves `destination` within `workspace` to where a new page goes.
fn route(
    snapshot: &Snapshot,
    workspace: &Workspace,
    destination: &WorkbenchWebOpenDestination,
) -> Result<Route, PlanFailure> {
    let (terminal_context_id, tab_id, panel_id) = match destination {
        WorkbenchWebOpenDestination::NewTab {
            terminal_context_id,
            index,
        } => {
            let context = area_of(snapshot, workspace, terminal_context_id)?;
            return Ok(Route {
                landing: Landing::Tab {
                    terminal_context_id: terminal_context_id.clone(),
                    place: NewTabPlace::resolve(context, *index, None)?,
                    floats: false,
                },
                fallback: None,
            });
        }
        WorkbenchWebOpenDestination::Split {
            terminal_context_id,
            tab_id,
            panel_id,
            direction,
        } => {
            let context = area_of(snapshot, workspace, terminal_context_id)?;
            tab_holding(context, tab_id, panel_id)?;
            return Ok(Route {
                landing: Landing::Split {
                    terminal_context_id: terminal_context_id.clone(),
                    tab_id: tab_id.clone(),
                    panel_id: panel_id.clone(),
                    direction: *direction,
                },
                fallback: None,
            });
        }
        WorkbenchWebOpenDestination::Float { raised } => {
            return Ok(Route {
                landing: match floating_area::held(workspace) {
                    Some(window) => Landing::Tab {
                        terminal_context_id: window.clone(),
                        place: NewTabPlace::default(),
                        floats: true,
                    },
                    None => Landing::Float { raised: *raised },
                },
                fallback: None,
            });
        }
        WorkbenchWebOpenDestination::Beside {
            terminal_context_id,
            tab_id,
            panel_id,
        } => (terminal_context_id, tab_id, panel_id),
    };
    let context = area_of(snapshot, workspace, terminal_context_id)?;
    let position = tab_holding(context, tab_id, panel_id)?;
    let root = &context.tabs[position].root;
    let after = Landing::Tab {
        terminal_context_id: terminal_context_id.clone(),
        place: NewTabPlace::after(context, position),
        floats: false,
    };
    let floats = workspace
        .layout
        .as_ref()
        .is_some_and(|layout| layout.floats(terminal_context_id));
    if floats {
        if stands_left(root, panel_id) {
            return Ok(Route {
                landing: after,
                fallback: None,
            });
        }
        return Ok(Route {
            landing: Landing::Split {
                terminal_context_id: terminal_context_id.clone(),
                tab_id: tab_id.clone(),
                panel_id: panel_id.clone(),
                direction: WorkbenchPanelSplitDirection::Right,
            },
            fallback: Some((after, WebContentPlacementFallback::SplitLimit)),
        });
    }
    // A Workspace without a layout docks its one Area beside the File Bar alone.
    let right = workspace
        .layout
        .as_ref()
        .and_then(|layout| right_area(&layout.root, terminal_context_id));
    Ok(match right {
        Some(right) => Route {
            landing: Landing::Tab {
                terminal_context_id: right.clone(),
                place: NewTabPlace::default(),
                floats: false,
            },
            fallback: None,
        },
        None => Route {
            landing: Landing::Area {
                beside: terminal_context_id.clone(),
            },
            fallback: Some((after, WebContentPlacementFallback::AreaLimit)),
        },
    })
}

/// The Area of Tabs `terminal_context_id` of `workspace`: one no Workspace holds is
/// `terminal-context-unavailable`, and one of another Workspace `area-unavailable`.
pub(super) fn area_of<'a>(
    snapshot: &'a Snapshot,
    workspace: &Workspace,
    terminal_context_id: &WorkbenchTerminalContextId,
) -> Result<&'a TerminalContext, PlanFailure> {
    let context = snapshot
        .terminal_contexts
        .iter()
        .find(|context| &context.terminal_context_id == terminal_context_id)
        .ok_or(PlanFailure::Rejected(
            WorkbenchRejectionReason::TerminalContextUnavailable,
        ))?;
    if !workspace.holds_terminal_context(terminal_context_id) {
        return Err(PlanFailure::Rejected(
            WorkbenchRejectionReason::AreaUnavailable,
        ));
    }
    Ok(context)
}

/// The place among `context`'s Tabs of the Tab `tab_id`, which must hold the Panel `panel_id`.
pub(super) fn tab_holding(
    context: &TerminalContext,
    tab_id: &WorkbenchTabId,
    panel_id: &WorkbenchPanelId,
) -> Result<usize, PlanFailure> {
    let position = context
        .tabs
        .iter()
        .position(|tab| &tab.tab_id == tab_id)
        .ok_or(PlanFailure::Rejected(
            WorkbenchRejectionReason::TabUnavailable,
        ))?;
    if context.tabs[position].root.panel(panel_id).is_none() {
        return Err(PlanFailure::Rejected(
            WorkbenchRejectionReason::PanelUnavailable,
        ));
    }
    Ok(position)
}

/// The first Area of Tabs, in reading order, of the right side of the nearest left-right split
/// that holds the docked Area of Tabs `terminal_context_id` on its left, past the splits above it
/// that hold it on their right, above or below; none when that side holds only the File Bar or no
/// split holds it on its left. Nothing above that split counts.
fn right_area<'a>(
    root: &'a AreaNode,
    terminal_context_id: &WorkbenchTerminalContextId,
) -> Option<&'a WorkbenchTerminalContextId> {
    /// What a subtree says about the Area.
    enum Found<'a> {
        Elsewhere,
        /// The subtree holds it, with no split yet that has it on the left.
        Here,
        /// The nearest such split answered.
        Right(Option<&'a WorkbenchTerminalContextId>),
    }
    fn search<'a>(node: &'a AreaNode, target: &WorkbenchTerminalContextId) -> Found<'a> {
        match node {
            AreaNode::Tabs {
                terminal_context_id,
            } if terminal_context_id == target => Found::Here,
            AreaNode::Tabs { .. } | AreaNode::FileBar { .. } => Found::Elsewhere,
            AreaNode::Split {
                children,
                orientation,
                ..
            } => match (search(&children[0].node, target), orientation) {
                (Found::Here, PanelOrientation::Horizontal) => {
                    Found::Right(children[1].node.first_terminal_context())
                }
                (Found::Elsewhere, _) => search(&children[1].node, target),
                (found, _) => found,
            },
        }
    }
    match search(root, terminal_context_id) {
        Found::Right(right) => right,
        Found::Elsewhere | Found::Here => None,
    }
}

/// Whether a left-right split of `root` holds the Panel `panel_id` on its left, so that something
/// stands right of it.
fn stands_left(root: &PanelNode, panel_id: &WorkbenchPanelId) -> bool {
    /// Whether the subtree holds the Panel, and whether something stands right of it there.
    fn search(node: &PanelNode, panel_id: &WorkbenchPanelId) -> Option<bool> {
        match node {
            PanelNode::Panel(panel) => (&panel.panel_id == panel_id).then_some(false),
            PanelNode::Split {
                children,
                orientation,
                ..
            } => children.iter().enumerate().find_map(|(index, child)| {
                search(&child.node, panel_id).map(|right| {
                    right || (index == 0 && *orientation == PanelOrientation::Horizontal)
                })
            }),
        }
    }
    search(root, panel_id).unwrap_or(false)
}

/// The page of the Area of Tabs `terminal_context_id` that shows `page`'s address on its machine
/// with its profile; a blank page or a new Temporary instance never matches one.
fn same_page(
    snapshot: &Snapshot,
    terminal_context_id: &WorkbenchTerminalContextId,
    page: &Page<'_>,
) -> Option<PagePlace> {
    let address = page.open.address.as_ref()?;
    let profile = page.profile?;
    let context = snapshot
        .terminal_contexts
        .iter()
        .find(|context| &context.terminal_context_id == terminal_context_id)?;
    context.tabs.iter().find_map(|tab| {
        tab.root.panels().into_iter().find_map(|panel| {
            panel
                .content
                .web()
                .filter(|web| {
                    web.address.as_ref() == Some(address)
                        && &web.machine == page.machine
                        && &web.profile == profile
                })
                .map(|web| PagePlace {
                    content_id: web.content_id.clone(),
                    terminal_context_id: terminal_context_id.clone(),
                    tab_id: tab.tab_id.clone(),
                    panel_id: panel.panel_id.clone(),
                    shown: None,
                })
        })
    })
}

impl WorkbenchAuthority {
    /// Commits what the page `content_id` of the layout shows now, as its page host reports it; an
    /// absent field stays. No ledger keeps the report. Answers `content-unavailable` for an
    /// identity no page of the layout holds, and none once the authority retired or the commit
    /// failed.
    pub fn update_web_content(
        &mut self,
        content_id: &WorkbenchContentId,
        address: Option<WebContentAddress>,
        title: Option<WebContentTitle>,
    ) -> Option<WorkbenchCommandOutcome> {
        if self.retired {
            return None;
        }
        let current = self.projection.snapshot().revision;
        let mut candidate = self.projection.snapshot().clone();
        let Ok(page) = page_mut(&mut candidate, content_id) else {
            return Some(WorkbenchCommandOutcome::Rejected {
                revision: current,
                reason: WorkbenchRejectionReason::ContentUnavailable,
            });
        };
        let address = address.filter(|address| page.address.as_ref() != Some(address));
        let title = title.filter(|title| &page.title != title);
        if address.is_none() && title.is_none() {
            return Some(WorkbenchCommandOutcome::Unchanged { revision: current });
        }
        if let Some(address) = address {
            page.address = Some(address);
        }
        if let Some(title) = title {
            page.title = title;
        }
        let revision = WorkbenchRevision::new(current.value().checked_add(1)?);
        candidate.revision = revision;
        let prepared = self.projection.prepare_candidate(candidate).ok()?;
        self.projection.commit_prepared(prepared);
        Some(WorkbenchCommandOutcome::WebContentUpdated { revision })
    }
}

/// Moves the page `content_id` of `candidate` to `machine`; `false` when it already runs there.
pub(super) fn set_machine(
    candidate: &mut Snapshot,
    content_id: &WorkbenchContentId,
    machine: &WorkbenchPlacement,
) -> Result<bool, PlanFailure> {
    let page = page_mut(candidate, content_id)?;
    if &page.machine == machine {
        return Ok(false);
    }
    page.machine = machine.clone();
    Ok(true)
}

/// Gives the page `content_id` of `candidate` the profile `choice` names, a new Temporary instance
/// taking the identity after `last_identity`; `false` when it already uses that profile.
pub(super) fn set_profile<'a>(
    candidate: &mut Snapshot,
    peeks: impl IntoIterator<Item = &'a WebContentProfile>,
    last_identity: &mut u128,
    content_id: &WorkbenchContentId,
    choice: &WebContentProfileChoice,
) -> Result<bool, PlanFailure> {
    page_mut(candidate, content_id)?;
    let profile = match browser_profiles::page_profile(candidate, peeks, choice)? {
        Some(profile) => profile,
        None => {
            *last_identity = allocate(*last_identity, 1)?;
            WebContentProfile::Temporary {
                temporary_id: parse(WorkbenchTemporaryProfileId::parse, *last_identity)?,
            }
        }
    };
    let page = page_mut(candidate, content_id)?;
    if page.profile == profile {
        return Ok(false);
    }
    page.profile = profile;
    Ok(true)
}

/// The page `content_id` of `candidate`'s layout; a terminal or file content, or an identity no
/// content holds, is `content-unavailable`.
fn page_mut<'a>(
    candidate: &'a mut Snapshot,
    content_id: &WorkbenchContentId,
) -> Result<&'a mut WebContent, PlanFailure> {
    let (context_index, tab_index, panel_id) = candidate
        .terminal_contexts
        .iter()
        .enumerate()
        .find_map(|(context_index, context)| {
            context
                .tabs
                .iter()
                .enumerate()
                .find_map(|(tab_index, tab)| {
                    tab.root
                        .panels()
                        .into_iter()
                        .find(|panel| {
                            panel
                                .content
                                .web()
                                .is_some_and(|web| &web.content_id == content_id)
                        })
                        .map(|panel| (context_index, tab_index, panel.panel_id.clone()))
                })
        })
        .ok_or(PlanFailure::Rejected(
            WorkbenchRejectionReason::ContentUnavailable,
        ))?;
    candidate.terminal_contexts[context_index].tabs[tab_index]
        .root
        .panel_mut(&panel_id)
        .and_then(|panel| match &mut panel.content {
            PanelContent::Web(web) => Some(web),
            _ => None,
        })
        .ok_or(PlanFailure::Internal)
}

/// The only Tab of a new Area, labeled by its position.
fn first_tab(tab_id: WorkbenchTabId, root: PanelNode) -> Tab {
    Tab {
        machine: None,
        automatic_label: true,
        label: "1".to_owned(),
        tab_id,
        group_id: None,
        pinned: false,
        root,
    }
}

fn context_mut<'a>(
    candidate: &'a mut Snapshot,
    terminal_context_id: &WorkbenchTerminalContextId,
) -> Result<&'a mut TerminalContext, PlanFailure> {
    candidate
        .terminal_contexts
        .iter_mut()
        .find(|context| &context.terminal_context_id == terminal_context_id)
        .ok_or(PlanFailure::Internal)
}

fn parse<T, E>(parse: impl FnOnce(&str) -> Result<T, E>, value: u128) -> Result<T, PlanFailure> {
    parse(&identity(value)).map_err(|_| PlanFailure::Internal)
}

#[cfg(test)]
mod tests;

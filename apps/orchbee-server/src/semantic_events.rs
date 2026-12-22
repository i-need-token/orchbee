//! Session-lifetime semantic history. Actual owners publish; readers never infer lost commits.
use crate::publication_reader::PublicationReader;
use orchbee_workbench_protocol::{
    MAXIMUM_EVENT_PAGE, MAXIMUM_EVENTS_BYTES, SemanticEvent, SemanticEventCursor,
    SemanticEventData, SemanticEventFilter, SemanticEventGap, SemanticEventKind,
    SemanticEventPosition, SemanticEventsFailure as Failure, SemanticPane, Snapshot,
    TerminalPresentationId, WorkbenchPanelId, WorkbenchRequestId, WorkbenchRevision,
    WorkbenchTabId, WorkbenchTerminalContextId, WorkbenchWorkspaceId, WorkspaceLayout,
};
use std::{
    collections::{BTreeMap, BTreeSet, VecDeque},
    sync::{Arc, Mutex},
};
mod changes;
mod projection;
mod source;
pub use changes::{SessionChangeSignal, SessionChangeSource};
pub use source::{semantic_pane, semantic_panes_for_binding};
const RETAINED_EVENTS: usize = 512;
const RETAINED_BYTES: usize = 8 * 1024 * 1024;
/// How many Agent completions the journal keeps for the readers that act on them.
const RETAINED_COMPLETIONS: usize = 256;

#[derive(Clone, Debug)]
pub struct SessionEventJournal(Arc<Mutex<State>>, Arc<SessionChangeSource>);
#[derive(Debug)]
struct State {
    epoch: WorkbenchRequestId,
    head: u64,
    lost_through: u64,
    bytes: usize,
    exhausted: bool,
    events: VecDeque<(SemanticEvent, usize, Audience)>,
    workspaces: BTreeMap<WorkbenchTerminalContextId, WorkbenchWorkspaceId>,
    /// What each partial reader reads of the committed projection, while that differs from the
    /// projection itself.
    readable: Vec<Readable>,
    /// The Workspaces of the latest Agent completions, oldest first, each with its position.
    completions: VecDeque<(u64, WorkbenchWorkspaceId)>,
    /// The position of the latest Agent completion.
    completed: u64,
}
/// The readers of one retained event. Every reader reads one sequence, so one cursor serves each;
/// each skips the events of the others as it skips those its filters leave out.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
struct Audience(u8);
impl Audience {
    const EVERY: Self = Self(u8::MAX);
    const fn of(reader: PublicationReader) -> Self {
        Self(1 << reader as u8)
    }
    const fn with(self, reader: PublicationReader) -> Self {
        Self(self.0 | Self::of(reader).0)
    }
    const fn without(self, reader: PublicationReader) -> Self {
        Self(self.0 & !Self::of(reader).0)
    }
    const fn reads(self, reader: PublicationReader) -> bool {
        self.0 & Self::of(reader).0 != 0
    }
}
/// The identities a partial reader reads: those its projection keeps.
#[derive(Debug)]
struct Readable {
    reader: PublicationReader,
    contexts: BTreeSet<WorkbenchTerminalContextId>,
    tabs: BTreeSet<WorkbenchTabId>,
    panels: BTreeSet<WorkbenchPanelId>,
    presentations: BTreeSet<TerminalPresentationId>,
    /// Each Workspace's layout as the reader reads it.
    layouts: BTreeMap<WorkbenchWorkspaceId, Option<WorkspaceLayout>>,
}
impl Readable {
    fn of(reader: PublicationReader, projection: &Snapshot) -> Self {
        let mut readable = Self {
            reader,
            contexts: BTreeSet::new(),
            tabs: BTreeSet::new(),
            panels: BTreeSet::new(),
            presentations: BTreeSet::new(),
            layouts: projection
                .navigation
                .workspaces
                .iter()
                .map(|workspace| (workspace.workspace_id.clone(), workspace.layout.clone()))
                .collect(),
        };
        for context in &projection.terminal_contexts {
            readable
                .contexts
                .insert(context.terminal_context_id.clone());
            for tab in &context.tabs {
                readable.tabs.insert(tab.tab_id.clone());
                for panel in tab.root.panels() {
                    readable.panels.insert(panel.panel_id.clone());
                    readable.presentations.extend(
                        panel
                            .presentations()
                            .map(|presentation| presentation.presentation_id.clone()),
                    );
                }
            }
        }
        readable
    }
    /// Whether the reader reads an event with `data` published outside a commit.
    fn reads(&self, data: &SemanticEventData) -> bool {
        use SemanticEventData as D;
        match data {
            D::Workspace { workspace } => self
                .layouts
                .get(&workspace.workspace_id)
                .is_some_and(|layout| *layout == workspace.layout),
            D::WorkspaceOrder { .. } | D::WorkspaceMetadata { .. } | D::Worktree { .. } => true,
            D::Tab { tab_id, .. } => self.tabs.contains(tab_id),
            // A reader without `workbench-areas` reads no Panel tree of its own; one without
            // `workbench-web-pages` reads one that holds no page.
            D::Layout { tab_id, root, .. } => {
                self.reader == PublicationReader::WithoutPages
                    && self.tabs.contains(tab_id)
                    && root
                        .panels()
                        .into_iter()
                        .all(|panel| panel.content.web().is_none())
            }
            D::Pane { pane }
            | D::Agent { pane, .. }
            | D::Output { pane, .. }
            | D::Exited { pane, .. }
            | D::Scroll { pane, .. } => self.presentations.contains(&pane.presentation_id),
            D::Client { view, .. } => view.selection.as_ref().is_none_or(|selection| {
                self.contexts.contains(&selection.terminal_context_id)
                    && selection
                        .tab_id
                        .as_ref()
                        .is_none_or(|tab| self.tabs.contains(tab))
                    && selection
                        .panel_id
                        .as_ref()
                        .is_none_or(|panel| self.panels.contains(panel))
            }),
        }
    }
}
pub struct SessionEventPage {
    pub cursor: SemanticEventCursor,
    pub events: Vec<SemanticEvent>,
    pub gap: Option<SemanticEventGap>,
    pub more: bool,
}
impl SessionEventJournal {
    /// A journal over `snapshot`; `partial` holds what each partial reader reads of it, while that
    /// differs.
    pub(crate) fn new(
        snapshot: &Snapshot,
        partial: &[(PublicationReader, Snapshot)],
    ) -> Result<Self, orchbee_workbench_protocol::ContractError> {
        let mut bytes = [0u8; 16];
        getrandom::fill(&mut bytes)
            .map_err(|_| orchbee_workbench_protocol::ContractError::InvalidDocument)?;
        let journal = Self::with_epoch(
            snapshot,
            WorkbenchRequestId::parse(&format!("{:032x}", u128::from_be_bytes(bytes)))
                .map_err(|_| orchbee_workbench_protocol::ContractError::InvalidDocument)?,
        );
        if let Ok(mut state) = journal.0.lock() {
            state.readable = partial
                .iter()
                .map(|(reader, projection)| Readable::of(*reader, projection))
                .collect();
        }
        Ok(journal)
    }
    fn with_epoch(snapshot: &Snapshot, epoch: WorkbenchRequestId) -> Self {
        Self(
            Arc::new(Mutex::new(State {
                epoch,
                head: 0,
                lost_through: 0,
                bytes: 0,
                exhausted: false,
                events: VecDeque::new(),
                workspaces: workspace_index(snapshot),
                readable: Vec::new(),
                completions: VecDeque::new(),
                completed: 0,
            })),
            Arc::new(SessionChangeSource::default()),
        )
    }
    pub fn head(&self) -> Result<SemanticEventCursor, Failure> {
        let state = self.0.lock().map_err(|_| Failure::Unavailable)?;
        if state.exhausted {
            return Err(Failure::RevisionExhausted);
        }
        Ok(state.cursor())
    }
    pub fn validate_cursor(&self, cursor: &SemanticEventCursor) -> Result<(), Failure> {
        self.0
            .lock()
            .map_err(|_| Failure::Unavailable)?
            .validate_cursor(cursor)
    }
    pub fn workspace_for_context(
        &self,
        id: &WorkbenchTerminalContextId,
    ) -> Option<WorkbenchWorkspaceId> {
        self.0.lock().ok()?.workspaces.get(id).cloned()
    }
    /// Records that an Agent in `workspace` finished a turn: its completion began to await input.
    /// The publication of the Agent's changed state that follows wakes every watcher.
    pub fn agent_completed(&self, workspace: WorkbenchWorkspaceId) {
        if let Ok(mut state) = self.0.lock() {
            state.completed = state.completed.saturating_add(1);
            let position = state.completed;
            state.completions.push_back((position, workspace));
            if state.completions.len() > RETAINED_COMPLETIONS {
                state.completions.pop_front();
            }
        }
    }
    /// The Workspaces of the Agent completions after position `after`, oldest first, and the
    /// position of the latest; completions past the retained bound are gone.
    pub fn agent_completions(&self, after: u64) -> (u64, Vec<WorkbenchWorkspaceId>) {
        let Ok(state) = self.0.lock() else {
            return (after, Vec::new());
        };
        let workspaces = state
            .completions
            .iter()
            .filter(|(position, _)| *position > after)
            .map(|(_, workspace)| workspace.clone())
            .collect();
        (state.completed, workspaces)
    }
    pub fn publish(
        &self,
        revision: WorkbenchRevision,
        workspace: Option<WorkbenchWorkspaceId>,
        kind: SemanticEventKind,
        data: SemanticEventData,
    ) -> bool {
        let published = self.0.lock().is_ok_and(|mut state| {
            let audience = state
                .readable
                .iter()
                .filter(|readable| !readable.reads(&data))
                .fold(Audience::EVERY, |audience, readable| {
                    audience.without(readable.reader)
                });
            state.publish(revision, (workspace, kind, data), audience)
        });
        if kind == SemanticEventKind::PaneOutputChanged {
            self.1.notify_output();
        } else {
            self.1.notify();
        }
        published
    }
    /// Publishes the events of the commit from `before` to `after`. `partial` holds what each
    /// partial reader reads of each while either differs; that reader then reads the events
    /// between those instead.
    pub(crate) fn projection_committed(
        &self,
        before: &Snapshot,
        after: &Snapshot,
        partial: &[(PublicationReader, &Snapshot, &Snapshot)],
    ) {
        if let Ok(mut state) = self.0.lock() {
            // Readers that read the same events share them.
            let mut groups = vec![(
                projection::changes(before, after),
                Audience::of(PublicationReader::Full),
            )];
            for reader in PublicationReader::PARTIAL {
                let read = partial
                    .iter()
                    .find(|(partial, ..)| *partial == reader)
                    .map_or_else(
                        || groups[0].0.clone(),
                        |(_, current, candidate)| projection::changes(current, candidate),
                    );
                match groups.iter_mut().find(|(changes, _)| *changes == read) {
                    Some((_, audience)) => *audience = audience.with(reader),
                    None => groups.push((read, Audience::of(reader))),
                }
            }
            let shared = groups.len() == 1;
            for (changes, audience) in groups {
                let audience = if shared { Audience::EVERY } else { audience };
                for change in changes {
                    state.publish(after.revision, change, audience);
                }
            }
            state.readable = partial
                .iter()
                .map(|(reader, _, candidate)| Readable::of(*reader, candidate))
                .collect();
            state.workspaces = workspace_index(after);
        }
        self.1.notify();
    }
    /// Whether `reader` cannot read `pane`.
    pub fn withholds(&self, pane: &SemanticPane, reader: PublicationReader) -> bool {
        self.0.lock().is_ok_and(|state| {
            state.readable.iter().any(|readable| {
                readable.reader == reader && !readable.presentations.contains(&pane.presentation_id)
            })
        })
    }
    /// Terminals run on under other physical identities, which no commit records: every state
    /// reader reads them again.
    pub fn terminals_followed(&self) {
        self.1.notify();
    }
    /// A terminal's sampled working directory changed, which no commit records.
    pub fn terminal_directory_moved(&self) {
        self.1.notify_terminal_directories();
    }
    pub fn watch(&self, signal: &Arc<SessionChangeSignal>) {
        self.1.watch(signal);
    }
    /// Reads the events after `after` that match `filters` as `reader` reads them.
    pub fn read(
        &self,
        after: &SemanticEventCursor,
        filters: &[SemanticEventFilter],
        limit: usize,
        reader: PublicationReader,
    ) -> Result<SessionEventPage, Failure> {
        if limit == 0 || limit > MAXIMUM_EVENT_PAGE || filters.is_empty() || filters.len() > 32 {
            return Err(Failure::InvalidIntent);
        }
        let state = self.0.lock().map_err(|_| Failure::Unavailable)?;
        state.validate_cursor(after)?;
        let gap = (after.sequence.value() < state.lost_through).then(|| SemanticEventGap {
            after: after.sequence,
            through: WorkbenchRevision::new(state.lost_through),
        });
        let mut scanned = after.sequence.value().max(state.lost_through);
        let mut events = Vec::new();
        let mut bytes = 0usize;
        let mut more = false;
        for (event, length, audience) in &state.events {
            let SemanticEventPosition::Journal { cursor } = &event.position else {
                unreachable!()
            };
            if cursor.sequence.value() <= scanned {
                continue;
            }
            let selected = audience.reads(reader)
                && filters.iter().any(|filter| matches_filter(event, filter));
            if selected
                && (events.len() >= limit
                    || bytes.saturating_add(*length) > MAXIMUM_EVENTS_BYTES - 4096)
            {
                more = true;
                break;
            }
            scanned = cursor.sequence.value();
            if selected {
                bytes += *length;
                let mut event = event.clone();
                // A view names the Tabs of other Areas only to a reader of `workbench-areas`.
                if reader == PublicationReader::WithoutAreas
                    && let SemanticEventData::Client { view, .. } = &mut event.data
                {
                    view.shown_tab_ids = None;
                }
                events.push(event);
            }
        }
        if !more {
            scanned = state.head;
        }
        Ok(SessionEventPage {
            cursor: SemanticEventCursor {
                epoch: state.epoch.clone(),
                sequence: WorkbenchRevision::new(scanned),
            },
            events,
            gap,
            more,
        })
    }
}
impl State {
    fn cursor(&self) -> SemanticEventCursor {
        SemanticEventCursor {
            epoch: self.epoch.clone(),
            sequence: WorkbenchRevision::new(self.head),
        }
    }
    fn validate_cursor(&self, cursor: &SemanticEventCursor) -> Result<(), Failure> {
        if self.exhausted {
            return Err(Failure::RevisionExhausted);
        }
        if cursor.epoch != self.epoch {
            return Err(Failure::CursorEpoch);
        }
        if cursor.sequence.value() > self.head {
            return Err(Failure::CursorAhead);
        }
        Ok(())
    }
    fn publish(
        &mut self,
        revision: WorkbenchRevision,
        (workspace, event, data): projection::Change,
        audience: Audience,
    ) -> bool {
        let Some(next) = self.head.checked_add(1) else {
            self.exhausted = true;
            return false;
        };
        self.head = next;
        let event = SemanticEvent {
            workspace_id: workspace,
            position: SemanticEventPosition::Journal {
                cursor: self.cursor(),
            },
            workbench_revision: revision,
            event,
            data,
        };
        let length = event
            .validate()
            .ok()
            .and_then(|()| serde_json::to_vec(&event).ok())
            .map(|bytes| bytes.len());
        let Some(length) = length.filter(|length| *length <= MAXIMUM_EVENTS_BYTES - 4096) else {
            self.events.clear();
            self.bytes = 0;
            self.lost_through = self.head;
            return false;
        };
        self.bytes += length;
        self.events.push_back((event, length, audience));
        while self.events.len() > RETAINED_EVENTS || self.bytes > RETAINED_BYTES {
            if let Some((event, length, _)) = self.events.pop_front() {
                self.bytes -= length;
                if let SemanticEventPosition::Journal { cursor } = event.position {
                    self.lost_through = cursor.sequence.value();
                }
            }
        }
        true
    }
}
fn workspace_index(
    snapshot: &Snapshot,
) -> BTreeMap<WorkbenchTerminalContextId, WorkbenchWorkspaceId> {
    snapshot
        .navigation
        .workspaces
        .iter()
        .flat_map(|workspace| {
            workspace
                .terminal_contexts()
                .into_iter()
                .map(|context| (context.clone(), workspace.workspace_id.clone()))
        })
        .collect()
}

#[must_use]
pub fn matches_filter(event: &SemanticEvent, filter: &SemanticEventFilter) -> bool {
    orchbee_workbench_protocol::matches_semantic_filter(event, filter)
}

#[cfg(test)]
mod tests;

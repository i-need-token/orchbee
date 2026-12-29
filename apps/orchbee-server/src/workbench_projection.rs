//! Owns the current validated snapshot and bounded publication journal, preparing complete
//! advances before atomic publication. It projects already-admitted state without authorizing
//! commands or executing terminal effects. Beside each publication the journal keeps the one of each
//! partial reading, derived from what its readers read before and after.

use std::{collections::VecDeque, fmt};

use orchbee_workbench_protocol::{
    AreaNode, ContractError, Delta, DeltaChange, MAXIMUM_DELTA_CHANGES,
    MAXIMUM_RESULT_PUBLICATIONS, Snapshot, WorkbenchProtocolDocument, WorkbenchRevision,
    WorkbenchTerminalContextId, apply_workbench_delta, parse_snapshot, serialize_document,
};

use crate::publication_reader::{
    PartialReading, PublicationReader, PublicationReaders, partial_readings,
};
pub(crate) use shape_limits::exceeds_shape_limits;
pub(crate) use unread_contents::drop_contents;

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum WorkbenchPublication {
    Delta(Delta),
    Snapshot(Snapshot),
}

impl WorkbenchPublication {
    fn revision(&self) -> WorkbenchRevision {
        match self {
            Self::Delta(delta) => delta.revision,
            Self::Snapshot(snapshot) => snapshot.revision,
        }
    }
}

/// What `reader` reads of `snapshot`, when that differs from `snapshot`.
fn read_as(reader: PublicationReader, snapshot: &Snapshot) -> Option<Snapshot> {
    let projected = (!reader.reads_kinds(unread_contents::kinds(snapshot)))
        .then(|| unread_contents::project(snapshot, reader));
    if reader != PublicationReader::WithoutAreas {
        return projected;
    }
    match projected {
        Some(projected) => Some(without_areas::project(&projected)),
        None => without_areas::holds_areas(snapshot).then(|| without_areas::project(snapshot)),
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum ProjectionAdvanceError {
    Contract(ContractError),
    /// The candidate holds more, or nests deeper, than a Session may.
    ShapeLimit,
    SessionMismatch,
    NonIncreasingRevision,
    PublicationInvariant,
}

impl fmt::Display for ProjectionAdvanceError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Contract(error) => error.fmt(formatter),
            Self::ShapeLimit => formatter.write_str("Workbench projection exceeds a shape bound"),
            Self::SessionMismatch => formatter.write_str("Workbench projection Session mismatch"),
            Self::NonIncreasingRevision => {
                formatter.write_str("Workbench projection revision must increase")
            }
            Self::PublicationInvariant => {
                formatter.write_str("Workbench publication invariant failed")
            }
        }
    }
}

impl std::error::Error for ProjectionAdvanceError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::Contract(error) => Some(error),
            Self::ShapeLimit
            | Self::SessionMismatch
            | Self::NonIncreasingRevision
            | Self::PublicationInvariant => None,
        }
    }
}

impl From<ContractError> for ProjectionAdvanceError {
    fn from(error: ContractError) -> Self {
        Self::Contract(error)
    }
}

#[derive(Clone, Debug)]
pub(crate) struct WorkbenchProjectionStore {
    events: crate::semantic_events::SessionEventJournal,
    graphics: std::sync::Arc<std::sync::Mutex<crate::PaneGraphicsAuthority>>,
    snapshot: Snapshot,
    /// Bounded journal of committed publications, in revision order. A retained Snapshot entry is a
    /// replay boundary: everything committed before it is subsumed, so it is stored alone at the
    /// front of the post-commit history.
    publications: VecDeque<Journaled>,
}

#[derive(Clone, Debug)]
struct Journaled {
    publication: WorkbenchPublication,
    /// What the readers of each partial reading read for the same commit, when that differs.
    partial: Vec<(PublicationReaders, WorkbenchPublication)>,
}

impl Journaled {
    fn read(&self, reader: PublicationReader) -> &WorkbenchPublication {
        self.partial
            .iter()
            .find_map(|(readers, publication)| readers.contains(reader).then_some(publication))
            .unwrap_or(&self.publication)
    }
}

pub(crate) struct PreparedProjectionAdvance {
    candidate: Snapshot,
    publication: WorkbenchPublication,
    partial: Vec<PartialAdvance>,
}

/// What a partial reading reads of an advance while either side holds what its readers cannot
/// read: its projections of both sides and the publication between them.
struct PartialAdvance {
    reading: PartialReading,
    current: Snapshot,
    candidate: Snapshot,
    publication: WorkbenchPublication,
}

impl WorkbenchProjectionStore {
    pub(crate) fn load(encoded_snapshot: &[u8]) -> Result<Self, ContractError> {
        let snapshot = parse_snapshot(encoded_snapshot)?;
        let partial: Vec<_> = partial_readings(unread_contents::kinds(&snapshot))
            .into_iter()
            .filter_map(|reading| Some((reading, read_as(reading.reader, &snapshot)?)))
            .collect();
        Ok(Self {
            events: crate::semantic_events::SessionEventJournal::new(&snapshot, &partial)?,
            graphics: std::sync::Arc::default(),
            snapshot,
            publications: VecDeque::new(),
        })
    }

    pub(crate) fn snapshot(&self) -> &Snapshot {
        &self.snapshot
    }

    /// The current snapshot as `reader` reads it.
    pub(crate) fn snapshot_for(&self, reader: PublicationReader) -> Snapshot {
        read_as(reader, &self.snapshot).unwrap_or_else(|| self.snapshot.clone())
    }
    pub(crate) fn graphics(
        &self,
    ) -> std::sync::Arc<std::sync::Mutex<crate::PaneGraphicsAuthority>> {
        self.graphics.clone()
    }
    pub(crate) fn events(&self) -> crate::semantic_events::SessionEventJournal {
        self.events.clone()
    }

    #[cfg(test)]
    pub(crate) fn advance_projection(
        &mut self,
        encoded_candidate: &[u8],
    ) -> Result<WorkbenchPublication, ProjectionAdvanceError> {
        let prepared = self.prepare_advance(encoded_candidate)?;
        Ok(self.commit_prepared(prepared))
    }

    /// Prepares the advance to `candidate` once its Areas settle. Every commit passes here, so no
    /// committed projection keeps a floating Area of Tabs that holds no Tab, and no Workspace keeps
    /// a layout that shows what it shows without one. A candidate past a bound of its shape fails
    /// with [`ProjectionAdvanceError::ShapeLimit`], and an encoded one over the projection bound
    /// with [`ContractError::EncodedValueTooLarge`].
    pub(crate) fn prepare_candidate(
        &self,
        mut candidate: Snapshot,
    ) -> Result<PreparedProjectionAdvance, ProjectionAdvanceError> {
        settle_areas(&mut candidate);
        if exceeds_shape_limits(&candidate) {
            return Err(ProjectionAdvanceError::ShapeLimit);
        }
        let encoded = serialize_document(&WorkbenchProtocolDocument::Snapshot(candidate))?;
        self.prepare_advance(&encoded)
    }

    fn prepare_advance(
        &self,
        encoded_candidate: &[u8],
    ) -> Result<PreparedProjectionAdvance, ProjectionAdvanceError> {
        let candidate = parse_snapshot(encoded_candidate)?;
        if candidate.session_id != self.snapshot.session_id {
            return Err(ProjectionAdvanceError::SessionMismatch);
        }
        if candidate.revision <= self.snapshot.revision {
            return Err(ProjectionAdvanceError::NonIncreasingRevision);
        }

        let changes = derive_changes(&self.snapshot, &candidate);
        let publication = if changes.len() > MAXIMUM_DELTA_CHANGES {
            preflight_snapshot_publication(&candidate)?
        } else {
            let delta = Delta {
                base_revision: self.snapshot.revision,
                changes,
                protocol_version: candidate.protocol_version,
                revision: candidate.revision,
                session_id: candidate.session_id.clone(),
            };
            match serialize_document(&WorkbenchProtocolDocument::Delta(delta.clone())) {
                Ok(_encoded_delta) => {
                    let applied = apply_workbench_delta(&self.snapshot, &delta)
                        .map_err(|_reason| ProjectionAdvanceError::PublicationInvariant)?;
                    if applied != candidate {
                        return Err(ProjectionAdvanceError::PublicationInvariant);
                    }
                    WorkbenchPublication::Delta(delta)
                }
                Err(ContractError::EncodedValueTooLarge {
                    actual: _actual,
                    maximum: _maximum,
                }) => preflight_snapshot_publication(&candidate)?,
                Err(ContractError::InvalidDocument | ContractError::WrongDocumentKind) => {
                    return Err(ProjectionAdvanceError::PublicationInvariant);
                }
            }
        };

        // A partial reader reads the same publication while neither side holds anything it
        // cannot read.
        let held = unread_contents::kinds(&self.snapshot).with(unread_contents::kinds(&candidate));
        let mut partial = Vec::new();
        for reading in partial_readings(held) {
            let (current, projected) = match (
                read_as(reading.reader, &self.snapshot),
                read_as(reading.reader, &candidate),
            ) {
                (None, None) => continue,
                (current, projected) => (
                    current.unwrap_or_else(|| self.snapshot.clone()),
                    projected.unwrap_or_else(|| candidate.clone()),
                ),
            };
            let publication = partial_publication(&current, &projected)?;
            partial.push(PartialAdvance {
                reading,
                current,
                candidate: projected,
                publication,
            });
        }
        Ok(PreparedProjectionAdvance {
            candidate,
            publication,
            partial,
        })
    }

    pub(crate) fn commit_prepared(
        &mut self,
        prepared: PreparedProjectionAdvance,
    ) -> WorkbenchPublication {
        let before = std::mem::replace(&mut self.snapshot, prepared.candidate);
        // Canonical owner always precedes the layer lock. Retirement cannot await a future graphics read.
        let _ = self
            .graphics
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
            .retain(&self.snapshot);
        let partial = prepared
            .partial
            .iter()
            .map(|read| (read.reading, &read.current, &read.candidate))
            .collect::<Vec<_>>();
        self.events
            .projection_committed(&before, &self.snapshot, &partial);
        if matches!(prepared.publication, WorkbenchPublication::Snapshot(_)) {
            self.publications.clear();
        }
        self.publications.push_back(Journaled {
            publication: prepared.publication.clone(),
            partial: prepared
                .partial
                .into_iter()
                .map(|read| (read.reading.readers, read.publication))
                .collect(),
        });
        while self.publications.len() > MAXIMUM_RESULT_PUBLICATIONS {
            self.publications.pop_front();
        }
        prepared.publication
    }

    /// Returns the committed publications `reader` at `known_revision` must apply to reach the
    /// current revision. An empty batch means the reader is already current. When the retained
    /// journal can no longer connect `known_revision` to the head — because entries were evicted,
    /// the revision was never committed, or it is ahead of the store — the batch is a single
    /// current Snapshot that replaces the reader's projection outright.
    pub(crate) fn publications_since(
        &self,
        known_revision: WorkbenchRevision,
        reader: PublicationReader,
    ) -> Vec<WorkbenchPublication> {
        if known_revision == self.snapshot.revision {
            return Vec::new();
        }
        let Some(start) = self
            .publications
            .iter()
            .position(|entry| entry.read(reader).revision() > known_revision)
        else {
            return vec![WorkbenchPublication::Snapshot(self.snapshot_for(reader))];
        };
        let connected = match self.publications[start].read(reader) {
            WorkbenchPublication::Delta(delta) => delta.base_revision == known_revision,
            WorkbenchPublication::Snapshot(_) => true,
        };
        if connected {
            self.publications
                .iter()
                .skip(start)
                .map(|entry| entry.read(reader).clone())
                .collect()
        } else {
            vec![WorkbenchPublication::Snapshot(self.snapshot_for(reader))]
        }
    }
}

/// An Area of Tabs whose Terminal Context holds no Tab leaves its Workspace's layout with its
/// context: a floating one disappears, and a docked one leaves the split tree, the other side of its
/// split taking the split's place, unless it is the tree's last Area of Tabs, which stays empty, or
/// every docked one is empty, when the first stays. The Workspace then names its first docked Area
/// of Tabs, and a layout equal to the implicit one reverts to none, so a checkpoint keeps its
/// earlier version while nothing needs a later one.
fn settle_areas(snapshot: &mut Snapshot) {
    let Snapshot {
        navigation,
        terminal_contexts,
        ..
    } = snapshot;
    let holds_tabs = |identity: &WorkbenchTerminalContextId| {
        terminal_contexts
            .iter()
            .find(|context| &context.terminal_context_id == identity)
            .is_some_and(|context| !context.tabs.is_empty())
    };
    let mut emptied = Vec::new();
    for workspace in &mut navigation.workspaces {
        let Some(layout) = &mut workspace.layout else {
            continue;
        };
        layout.floating.retain(|area| {
            let Some(identity) = area.terminal_context_id() else {
                return true;
            };
            let holds = holds_tabs(identity);
            if !holds {
                emptied.push(identity.clone());
            }
            holds
        });
        let docked: Vec<_> = layout
            .docked_terminal_contexts()
            .into_iter()
            .cloned()
            .collect();
        // The tree keeps an Area of Tabs: the first, when every docked one is empty.
        let kept = if docked.iter().any(&holds_tabs) {
            None
        } else {
            docked.first().cloned()
        };
        for identity in docked {
            if holds_tabs(&identity) || kept.as_ref() == Some(&identity) {
                continue;
            }
            let area = AreaNode::Tabs {
                terminal_context_id: identity.clone(),
            };
            if layout.root.take(&area).is_some() {
                emptied.push(identity);
            }
        }
        if let Some(first) = layout.first_terminal_context() {
            workspace.terminal_context_id = first.clone();
        }
        if layout.is_implicit(&workspace.terminal_context_id) {
            workspace.layout = None;
        }
    }
    if !emptied.is_empty() {
        terminal_contexts.retain(|context| !emptied.contains(&context.terminal_context_id));
    }
}

fn derive_changes(current: &Snapshot, candidate: &Snapshot) -> Vec<DeltaChange> {
    let mut changes = Vec::new();
    if current.navigation != candidate.navigation {
        changes.push(DeltaChange::NavigationReplaced {
            navigation: candidate.navigation.clone(),
        });
    }

    let mut current_index = 0;
    let mut candidate_index = 0;
    while current_index < current.terminal_contexts.len()
        && candidate_index < candidate.terminal_contexts.len()
    {
        let current_context = &current.terminal_contexts[current_index];
        let candidate_context = &candidate.terminal_contexts[candidate_index];
        match current_context
            .terminal_context_id
            .cmp(&candidate_context.terminal_context_id)
        {
            std::cmp::Ordering::Less => {
                changes.push(DeltaChange::TerminalContextRemoved {
                    terminal_context_id: current_context.terminal_context_id.clone(),
                });
                current_index += 1;
            }
            std::cmp::Ordering::Equal => {
                if current_context != candidate_context {
                    changes.push(DeltaChange::TerminalContextUpserted {
                        terminal_context: candidate_context.clone(),
                    });
                }
                current_index += 1;
                candidate_index += 1;
            }
            std::cmp::Ordering::Greater => {
                changes.push(DeltaChange::TerminalContextUpserted {
                    terminal_context: candidate_context.clone(),
                });
                candidate_index += 1;
            }
        }
    }
    for current_context in &current.terminal_contexts[current_index..] {
        changes.push(DeltaChange::TerminalContextRemoved {
            terminal_context_id: current_context.terminal_context_id.clone(),
        });
    }
    for candidate_context in &candidate.terminal_contexts[candidate_index..] {
        changes.push(DeltaChange::TerminalContextUpserted {
            terminal_context: candidate_context.clone(),
        });
    }
    changes
}

/// The publication a partial reader reads for the advance between its projections `current` and
/// `candidate`: the changes between them, else `candidate`.
fn partial_publication(
    current: &Snapshot,
    candidate: &Snapshot,
) -> Result<WorkbenchPublication, ProjectionAdvanceError> {
    let changes = derive_changes(current, candidate);
    if changes.len() <= MAXIMUM_DELTA_CHANGES {
        let delta = Delta {
            base_revision: current.revision,
            changes,
            protocol_version: candidate.protocol_version,
            revision: candidate.revision,
            session_id: candidate.session_id.clone(),
        };
        if serialize_document(&WorkbenchProtocolDocument::Delta(delta.clone())).is_ok()
            && apply_workbench_delta(current, &delta).is_ok_and(|applied| applied == *candidate)
        {
            return Ok(WorkbenchPublication::Delta(delta));
        }
    }
    preflight_snapshot_publication(candidate)
}

fn preflight_snapshot_publication(
    snapshot: &Snapshot,
) -> Result<WorkbenchPublication, ProjectionAdvanceError> {
    serialize_document(&WorkbenchProtocolDocument::Snapshot(snapshot.clone()))
        .map_err(|_error| ProjectionAdvanceError::PublicationInvariant)?;
    Ok(WorkbenchPublication::Snapshot(snapshot.clone()))
}

mod shape_limits;
mod unread_contents;
mod without_areas;

#[cfg(test)]
mod tests;

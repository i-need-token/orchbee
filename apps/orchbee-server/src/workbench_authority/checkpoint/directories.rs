//! Retained per-Presentation directory intent and kept output; physical observation admission
//! belongs to the Session. A Presentation whose terminal runs on a remote machine keeps the folder
//! that terminal was last in, else the one it retained. One with neither keeps its output alone, in
//! its Workspace's folder when its Workspace is on that machine, and otherwise keeps nothing.
use super::super::terminal_membership::visit_panel_presentations;
use super::{TerminalFacts, WorkbenchAuthority, WorkbenchCheckpointError as Error};
use orchbee_workbench_protocol::{
    Directory, PresentationBinding, Snapshot, TerminalPresentationId, WorkbenchDirectoryPath,
    WorkbenchPlacement, WorkbenchTerminalContextId, WorkerId,
};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct StoredDirectory {
    pub(super) presentation_id: TerminalPresentationId,
    pub(super) path: WorkbenchDirectoryPath,
    /// The kept recent output this Presentation replays after a restart; omitted when none.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(super) output: Option<OutputToken>,
}

/// Names one kept terminal output file: a nonzero token written as 16 lowercase hex digits.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) struct OutputToken(pub(super) u64);
impl Serialize for OutputToken {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&format!("{:016x}", self.0))
    }
}
impl<'de> Deserialize<'de> for OutputToken {
    fn deserialize<D: serde::Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let text = String::deserialize(deserializer)?;
        if text.len() != 16
            || !text
                .bytes()
                .all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte))
        {
            return Err(serde::de::Error::custom("invalid output token"));
        }
        match u64::from_str_radix(&text, 16) {
            Ok(value) if value != 0 => Ok(Self(value)),
            _ => Err(serde::de::Error::custom("invalid output token")),
        }
    }
}
pub(super) fn validate(rows: &[StoredDirectory], snapshot: &Snapshot) -> Result<(), Error> {
    let mut retained = members(snapshot);
    for row in rows {
        if retained.remove(&row.presentation_id).is_none() {
            return Err(Error::InvalidTerminalDirectory);
        }
    }
    Ok(())
}
/// `outputs = None` means replay is off: no row names output, not even a held one's. `terminals`
/// names the folders of a remote node's terminals, which `observed` never does.
pub(super) fn capture(
    authority: &WorkbenchAuthority,
    worker: &WorkerId,
    observed: &[(PresentationBinding, WorkbenchDirectoryPath)],
    outputs: Option<&[(PresentationBinding, u64)]>,
    terminals: &TerminalFacts,
) -> Result<Vec<StoredDirectory>, Error> {
    let retained = members(authority.snapshot());
    let mut paths = BTreeMap::new();
    for (binding, path) in observed {
        if &binding.worker_id != worker
            || !retained.values().any(|b| b.as_ref() == Some(binding))
            || paths.insert(binding.terminal_id.clone(), path).is_some()
        {
            return Err(Error::InvalidTerminalDirectory);
        }
    }
    let nodes = node_folders(authority.snapshot());
    Ok(retained
        .into_iter()
        .filter_map(|(id, binding)| {
            if let Some(folder) = nodes.get(&id) {
                // A node's terminal names the output captured from it, else the output its
                // Presentation was restored with, which that terminal shows while no capture
                // reached it: a node kept it running, or its node no longer runs it.
                let output = outputs.and_then(|outputs| {
                    binding
                        .as_ref()
                        .and_then(|binding| captured(outputs, binding))
                        .or_else(|| authority.restart_outputs.get(&id).copied().map(OutputToken))
                });
                let path = binding
                    .as_ref()
                    .and_then(|binding| terminals.node_directory(binding))
                    .or_else(|| authority.restart_directories.get(&id))
                    .or_else(|| output.and(folder.as_ref()))?
                    .clone();
                return Some(StoredDirectory {
                    path,
                    presentation_id: id,
                    output,
                });
            }
            let path = binding
                .as_ref()
                .and_then(|b| paths.get(&b.terminal_id).copied())
                .or_else(|| authority.restart_directories.get(&id))?
                .clone();
            // A bound terminal names only output captured from it; an unbound one keeps the
            // output it was restored with until it starts.
            let output = outputs.and_then(|outputs| match &binding {
                Some(binding) => captured(outputs, binding),
                None => authority.restart_outputs.get(&id).copied().map(OutputToken),
            });
            Some(StoredDirectory {
                presentation_id: id,
                path,
                output,
            })
        })
        .collect())
}

/// The token captured from the terminal `binding` names, if any.
pub(super) fn captured(
    outputs: &[(PresentationBinding, u64)],
    binding: &PresentationBinding,
) -> Option<OutputToken> {
    outputs
        .iter()
        .find(|(observed, _)| observed == binding)
        .and_then(|(_, token)| (*token != 0).then_some(OutputToken(*token)))
}

/// Each Presentation whose terminal runs on a remote machine, with its Workspace's folder there
/// when its Workspace is on that machine.
fn node_folders(
    snapshot: &Snapshot,
) -> BTreeMap<TerminalPresentationId, Option<WorkbenchDirectoryPath>> {
    let mut folders = BTreeMap::new();
    for context in &snapshot.terminal_contexts {
        let workspace = snapshot
            .navigation
            .context_placement(&context.terminal_context_id);
        let directory = node_directory(snapshot, &context.terminal_context_id);
        for tab in &context.tabs {
            visit_panel_presentations(&tab.root, &mut |_, presentation| {
                if let WorkbenchPlacement::Machine(machine) = presentation.placement(&workspace) {
                    let folder = directory
                        .filter(|directory| directory.machine.as_ref() == Some(&machine))
                        .map(|directory| directory.path.clone());
                    folders.insert(presentation.presentation_id.clone(), folder);
                }
            });
        }
    }
    folders
}

impl WorkbenchAuthority {
    /// Complete checkpoint membership, without the canonical Agent registration read quota.
    pub fn terminal_restart_bindings(&self) -> Vec<PresentationBinding> {
        members(self.snapshot()).into_values().flatten().collect()
    }

    /// Every bound checkpoint member and the Presentation it shows.
    pub fn terminal_restart_presentations(
        &self,
    ) -> Vec<(PresentationBinding, TerminalPresentationId)> {
        members(self.snapshot())
            .into_iter()
            .filter_map(|(id, binding)| Some((binding?, id)))
            .collect()
    }

    /// Every bound member with the Presentation it shows and the program its binding launched, as
    /// the binding record keeps them.
    pub fn bound_presentations(
        &self,
    ) -> Vec<(
        PresentationBinding,
        TerminalPresentationId,
        Option<orchbee_workbench_protocol::PresentationLaunchProgram>,
    )> {
        let mut bound = Vec::new();
        for context in &self.snapshot().terminal_contexts {
            for tab in &context.tabs {
                visit_panel_presentations(&tab.root, &mut |_, presentation| {
                    if let Some(binding) = &presentation.binding {
                        bound.push((
                            binding.clone(),
                            presentation.presentation_id.clone(),
                            presentation.launch_program.clone(),
                        ));
                    }
                });
            }
        }
        bound
    }

    /// The kept output token a restored, still unbound Presentation would replay.
    #[must_use]
    pub fn restart_output(&self, presentation_id: &TerminalPresentationId) -> Option<u64> {
        self.restart_outputs.get(presentation_id).copied()
    }
}

/// The primary Directory of `context`'s Workspace when a remote node serves it, which names that
/// node's Worker and the Workspace's folder on the machine; none for a context this computer
/// serves.
pub(super) fn node_directory<'snapshot>(
    snapshot: &'snapshot Snapshot,
    context: &WorkbenchTerminalContextId,
) -> Option<&'snapshot Directory> {
    snapshot
        .navigation
        .context_workspace(context)
        .and_then(|workspace| workspace.primary_directory_id.as_ref())
        .and_then(|id| snapshot.navigation.directory(id))
        .filter(|directory| directory.machine.is_some())
}

/// Every member Presentation and its current binding, in capture order.
pub(super) fn members(
    snapshot: &Snapshot,
) -> BTreeMap<TerminalPresentationId, Option<PresentationBinding>> {
    let mut members = BTreeMap::new();
    for context in &snapshot.terminal_contexts {
        for tab in &context.tabs {
            visit_panel_presentations(&tab.root, &mut |_, p| {
                members.insert(p.presentation_id.clone(), p.binding.clone());
            });
        }
    }
    members
}

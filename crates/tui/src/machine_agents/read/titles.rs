//! Compact title reads join only the already-observed exact physical Agent bindings.
use super::{
    Instant, MAXIMUM_BYTES, ObservationPort, PanelAgentAction, PanelAgentRequest, ProtocolVersion,
    Snapshot, TerminalAgentStateSnapshot, TerminalPresentationId,
};
use orchbee_workbench_protocol::{
    MAXIMUM_TERMINAL_TITLE_ROWS, PanelAgentOutcome, TerminalTitleObservation,
};
use std::collections::BTreeMap;
pub(super) fn read(
    port: &mut impl ObservationPort,
    snapshot: &Snapshot,
    states: &BTreeMap<TerminalPresentationId, Option<TerminalAgentStateSnapshot>>,
    deadline: Instant,
    bytes: &mut usize,
) -> Result<BTreeMap<TerminalPresentationId, TerminalTitleObservation>, ()> {
    let bindings: Vec<_> = states
        .values()
        .flatten()
        .filter(|s| s.agent.is_some())
        .map(|s| s.binding.clone())
        .collect();
    let mut titles = BTreeMap::new();
    for chunk in bindings.chunks(MAXIMUM_TERMINAL_TITLE_ROWS) {
        port.check(deadline)?;
        let request_id = port.request_id()?;
        let result = port
            .exchanges()
            .panel_agent(
                PanelAgentRequest {
                    protocol_version: ProtocolVersion,
                    request_id,
                    session_id: snapshot.session_id.clone(),
                    action: PanelAgentAction::Titles {
                        bindings: chunk.to_vec(),
                    },
                },
                deadline,
            )
            .map_err(|_| ())?;
        let PanelAgentOutcome::Titles {
            workbench_revision,
            presentations,
        } = result.outcome
        else {
            return Err(());
        };
        if workbench_revision != snapshot.revision || presentations.len() != chunk.len() {
            return Err(());
        }
        for (expected, row) in chunk.iter().zip(presentations) {
            *bytes = bytes
                .checked_add(serde_json::to_vec(&row).map_err(|_| ())?.len())
                .ok_or(())?;
            if &row.binding != expected || *bytes > MAXIMUM_BYTES {
                return Err(());
            }
            let id = TerminalPresentationId::parse(row.binding.presentation_id.as_str())
                .map_err(|_| ())?;
            if titles.insert(id, row.observation).is_some() {
                return Err(());
            }
        }
    }
    port.check(deadline)?;
    Ok(titles)
}

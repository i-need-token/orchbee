//! Read display aliases once within the physical observation's deadline and byte budget.
use super::{Instant, MAXIMUM_BYTES, ObservationPort};
use orchbee_agent_observation_protocol::{
    AgentNameTarget, AgentNamedTarget, AgentNamesListOutcome, AgentNamesRequest, AgentNamesResult,
    MAXIMUM_NAME_BINDINGS, ObapRequestId,
};

/// Lists bound names and launch reservations. The contract keeps their targets disjoint, so a
/// terminal shows its chosen name while its startup is still pending.
pub(super) fn read(
    port: &mut impl ObservationPort,
    deadline: Instant,
    bytes: &mut usize,
) -> Result<Vec<AgentNamedTarget>, ()> {
    port.check(deadline)?;
    let request_id = ObapRequestId::parse(port.request_id()?.as_str()).map_err(|_| ())?;
    let reply = port
        .exchanges()
        .submit_agent_names_before(AgentNamesRequest::NamesList { request_id }, deadline)
        .map_err(|_| ())?;
    *bytes = bytes
        .checked_add(serde_json::to_vec(&reply).map_err(|_| ())?.len())
        .ok_or(())?;
    if *bytes > MAXIMUM_BYTES {
        return Err(());
    }
    port.check(deadline)?;
    let AgentNamesResult::NamesList { result, .. } = reply else {
        return Err(());
    };
    match result.outcome {
        AgentNamesListOutcome::ListedTargets { bindings, pending }
            if bindings.len().saturating_add(pending.len()) <= MAXIMUM_NAME_BINDINGS =>
        {
            Ok(bindings
                .into_iter()
                .chain(pending.into_iter().map(|reservation| AgentNamedTarget {
                    name: reservation.name,
                    target: AgentNameTarget::Terminal {
                        binding: reservation.binding,
                    },
                }))
                .collect())
        }
        AgentNamesListOutcome::Listed { .. }
        | AgentNamesListOutcome::Rejected { .. }
        | AgentNamesListOutcome::Unavailable { .. } => Ok(Vec::new()),
        AgentNamesListOutcome::ListedTargets { .. } => Err(()),
    }
}

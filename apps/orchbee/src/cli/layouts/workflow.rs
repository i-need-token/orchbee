//! Phase order and the compensation boundary, independent of Windows effects.
use super::template::Plan;
use crate::cli::{Failure, FailureKind};

/// Steps name a Tab by its plan, a Panel by its leaf there and a member by its place in that Panel.
pub(super) trait Port {
    /// Creates every Tab of the layout with its members unbound: one new Tab, or a Workspace's
    /// whole layout in place of its current one.
    fn create(&mut self) -> Result<(), Failure>;
    fn launch(&mut self, tab: usize, panel: usize, member: usize) -> Result<(), Failure>;
    fn settle(&mut self, tab: usize, panel: usize, member: usize) -> Result<(), Failure>;
    fn ratio(&mut self, tab: usize, split: usize) -> Result<(), Failure>;
    fn ready(&mut self) -> Result<(), Failure>;
    fn focus(&mut self) -> Result<(), Failure>;
    fn replace(&mut self) -> Result<(), Failure>;
    fn observe(&mut self) -> Result<(), Failure>;
    /// The adapter must fence owned identity, preserve uncertainty and use the original budget.
    fn rollback(&mut self);
}

/// The members of `plan` that start, by Panel and place, each Panel's primary first.
fn started(plan: &Plan) -> impl Iterator<Item = (usize, usize)> {
    plan.leaves.iter().enumerate().flat_map(|(panel, leaf)| {
        leaf.members()
            .enumerate()
            .filter(|(_, intent)| intent.start)
            .map(move |(member, _)| (panel, member))
    })
}

/// Opens one new Tab, which replaces another only once it is ready.
pub(super) fn open_tab(plan: &Plan, port: &mut impl Port) -> Result<(), Failure> {
    let before_ready = (|| {
        port.create()?;
        for (panel, member) in started(plan) {
            port.launch(0, panel, member)?;
            port.settle(0, panel, member)?;
        }
        for split in 0..plan.splits.len() {
            port.ratio(0, split)?;
        }
        port.ready()
    })();
    if let Err(error) = before_ready {
        if error.kind != FailureKind::OutcomeUnknown {
            port.rollback();
        }
        return Err(error);
    }
    // A usable complete new layout is preserved once ready, including on later Close failure.
    port.focus()?;
    port.replace()?;
    port.observe()
}

/// Replaces a Workspace's whole layout. Its Tabs close in the step that creates the new ones, so
/// nothing after it is taken back: the structure is finished first, and a terminal that does not
/// start leaves the others to start before its failure ends the workflow.
pub(super) fn replace_workspace(plans: &[Plan], port: &mut impl Port) -> Result<(), Failure> {
    port.create()?;
    for (tab, plan) in plans.iter().enumerate() {
        for (index, split) in plan.splits.iter().enumerate() {
            // A new split starts at even shares.
            if !split.ratio.is_half() {
                port.ratio(tab, index)?;
            }
        }
    }
    let mut failed = None;
    for (tab, plan) in plans.iter().enumerate() {
        for (panel, member) in started(plan) {
            let launched = port
                .launch(tab, panel, member)
                .and_then(|()| port.settle(tab, panel, member));
            match launched {
                Err(failure) if not_started(&failure) => {
                    failed.get_or_insert(failure);
                }
                launched => launched?,
            }
        }
    }
    if let Some(failure) = failed {
        return Err(failure);
    }
    port.ready()?;
    port.observe()
}

/// Whether `failure` is a definite one of the terminal it launched, and of nothing else.
fn not_started(failure: &Failure) -> bool {
    matches!(
        failure.kind,
        FailureKind::Rejected | FailureKind::ServiceUnavailable
    ) && failure
        .details
        .as_ref()
        .and_then(|details| details.get("reason"))
        .and_then(serde_json::Value::as_str)
        .is_some_and(|reason| matches!(reason, "launch-failed" | "launch-unavailable"))
}

#[cfg(test)]
mod tests;

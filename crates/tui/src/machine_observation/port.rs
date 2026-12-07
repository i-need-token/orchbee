//! What a bounded read needs of one machine's Session, for a machine checkpoint and for the
//! Client's own Agent reads alike: the typed exchanges over a connection to it, an identity for
//! each request, and whether the read may go on. The native Client reads over connections of its
//! own, which the read's cancellation interrupts; the browser host reads the Session that its page
//! plays.

// module-layer: workflow

use orchbee_client_exchange::time::Instant;
use orchbee_client_exchange::{Exchange, Exchanges};
use orchbee_workbench_protocol::{
    ProtocolVersion, Snapshot, SnapshotReadIntent, WorkbenchRequestId, WorkbenchSnapshotOutcome,
};

/// One machine's Session as a checkpoint read reaches it.
pub trait ObservationPort {
    /// The typed exchanges over the connection, for the read's next request.
    fn exchanges(&mut self) -> Exchanges<impl Exchange + '_>;

    /// An identity for the read's next request.
    ///
    /// # Errors
    /// When no identity can be minted.
    #[expect(
        clippy::result_unit_err,
        reason = "application-private boundary whose callers only branch on failure"
    )]
    fn request_id(&mut self) -> Result<WorkbenchRequestId, ()>;

    /// Whether the read may go on.
    ///
    /// # Errors
    /// Once `deadline` passed or the read was cancelled.
    #[expect(
        clippy::result_unit_err,
        reason = "application-private boundary whose callers only branch on failure"
    )]
    fn check(&self, deadline: Instant) -> Result<(), ()>;
}

/// The Session's current Snapshot.
///
/// # Errors
/// When the read must stop, or the Session serves no Snapshot.
#[expect(
    clippy::result_unit_err,
    reason = "application-private boundary whose callers only branch on failure"
)]
pub fn snapshot(port: &mut impl ObservationPort, deadline: Instant) -> Result<Snapshot, ()> {
    port.check(deadline)?;
    let request_id = port.request_id()?;
    match port
        .exchanges()
        .submit_workbench_snapshot_read_before(
            SnapshotReadIntent {
                protocol_version: ProtocolVersion,
                request_id,
            },
            deadline,
        )
        .map_err(|_| ())?
        .outcome
    {
        WorkbenchSnapshotOutcome::Available { snapshot } => Ok(snapshot),
        WorkbenchSnapshotOutcome::Denied { .. } | WorkbenchSnapshotOutcome::Unavailable { .. } => {
            Err(())
        }
    }
}

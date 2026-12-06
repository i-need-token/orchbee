//! No-deadline entry points that the local client's transport fixtures drive: each exchange is
//! bounded only by the request timeout and the startup ceiling.
use super::{
    Exchange, Exchanges, PublicationReadError, PublicationReadIntent, SnapshotReadError,
    SnapshotReadIntent, WorkbenchPublicationResult, WorkbenchSnapshotResult,
};

impl<X: Exchange> Exchanges<X> {
    /// One snapshot read with no deadline of its caller.
    ///
    /// # Errors
    ///
    /// As `submit_workbench_snapshot_read_before`.
    pub fn submit_workbench_snapshot_read(
        &mut self,
        request: SnapshotReadIntent,
    ) -> Result<WorkbenchSnapshotResult, SnapshotReadError> {
        self.submit_workbench_snapshot_read_with_deadline(request, None)
    }

    /// One publication read with no deadline of its caller.
    ///
    /// # Errors
    ///
    /// As `submit_workbench_publication_read_before`.
    pub fn submit_workbench_publication_read(
        &mut self,
        request: PublicationReadIntent,
    ) -> Result<WorkbenchPublicationResult, PublicationReadError> {
        self.submit_workbench_publication_read_with_deadline(request, None)
    }
}

//! Local Runtime's records that this process cannot use, named as the interface's own
//! `versioned_records` values for the messages that word them.

// module-layer: values

use crate::versioned_records::{RecordProblem, VersionedRecord};

/// How the messages name a record of Local Runtime's stores.
pub(crate) const fn named_record(
    record: orchbee_local_runtime::VersionedRecord,
) -> VersionedRecord {
    match record {
        orchbee_local_runtime::VersionedRecord::Machines => VersionedRecord::Machines,
        orchbee_local_runtime::VersionedRecord::GitParentRepositories => {
            VersionedRecord::GitParentRepositories
        }
        orchbee_local_runtime::VersionedRecord::PluginRegistry => VersionedRecord::PluginRegistry,
        orchbee_local_runtime::VersionedRecord::SessionLifecycle => {
            VersionedRecord::SessionLifecycle
        }
        orchbee_local_runtime::VersionedRecord::TuiPosition => VersionedRecord::TuiPosition,
        orchbee_local_runtime::VersionedRecord::SessionDetails => VersionedRecord::SessionDetails,
        orchbee_local_runtime::VersionedRecord::SessionPlugins => VersionedRecord::SessionPlugins,
    }
}

/// How the messages name why a record of Local Runtime's stores cannot be used.
pub(crate) const fn named_problem(problem: orchbee_local_runtime::RecordProblem) -> RecordProblem {
    match problem {
        orchbee_local_runtime::RecordProblem::NotUpdated => RecordProblem::NotUpdated,
        orchbee_local_runtime::RecordProblem::Newer => RecordProblem::Newer,
    }
}

//! Serves retained close reads and admits generation-fenced explicit resumes with correlated
//! receipts for Tab and Workspace scopes. It does not restart physical work implicitly or
//! decide that an unknown step succeeded.

use std::time::Instant;

use orchbee_workbench_protocol::{
    ProtocolVersion, WorkbenchRequestId, WorkbenchTabCloseAttemptGeneration, WorkbenchTabCloseRead,
    WorkbenchTabCloseReadOutcome, WorkbenchTabCloseReadResult, WorkbenchTabCloseResume,
    WorkbenchTabCloseResumeOutcome, WorkbenchTabCloseResumeRejectionReason,
    WorkbenchTabCloseResumeResult, WorkbenchTabCloseStatus, WorkbenchTabCloseUnavailableReason,
    WorkbenchTabId, WorkbenchTerminalContextId, WorkbenchWorkspaceCloseCounts,
    WorkbenchWorkspaceCloseMember, WorkbenchWorkspaceCloseMemberStatus,
    WorkbenchWorkspaceCloseRead, WorkbenchWorkspaceCloseReadOutcome,
    WorkbenchWorkspaceCloseReadResult, WorkbenchWorkspaceCloseResume,
    WorkbenchWorkspaceCloseResumeOutcome, WorkbenchWorkspaceCloseResumeResult,
};

use super::super::{RetainedRequest, WorkbenchAuthority, WorkbenchGrant};
use super::nesting::PreparedCloseRenewal;
use super::{AcceptedResumeReceipt, CloseRecord, CloseScope, WorkbenchTabCloseTarget};

pub enum WorkbenchTabCloseResumeBegin<'a> {
    Ready(WorkbenchTabCloseResumeResult),
    Admitted(Box<WorkbenchTabCloseResumeAdmission<'a>>),
}

pub struct WorkbenchTabCloseResumeAdmission<'a> {
    stopped: StoppedClose<'a>,
    request: WorkbenchTabCloseResume,
}

pub enum WorkbenchWorkspaceCloseResumeBegin<'a> {
    Ready(WorkbenchWorkspaceCloseResumeResult),
    Admitted(Box<WorkbenchWorkspaceCloseResumeAdmission<'a>>),
}

pub struct WorkbenchWorkspaceCloseResumeAdmission<'a> {
    stopped: StoppedClose<'a>,
    request: WorkbenchWorkspaceCloseResume,
}

pub enum WorkbenchWorkspaceCloseResumePreparation<'a> {
    Ready(WorkbenchWorkspaceCloseResumeResult),
    Prepared(Box<PreparedWorkbenchWorkspaceCloseResume<'a>>),
}

pub struct PreparedWorkbenchWorkspaceCloseResume<'a> {
    resume: PreparedResume<'a>,
    response: WorkbenchWorkspaceCloseResumeResult,
}

pub enum WorkbenchTabCloseResumePreparation<'a> {
    Ready(WorkbenchTabCloseResumeResult),
    Prepared(Box<PreparedWorkbenchTabCloseResume<'a>>),
}

pub struct PreparedWorkbenchTabCloseResume<'a> {
    resume: PreparedResume<'a>,
    response: WorkbenchTabCloseResumeResult,
}

/// The Close a Resume continues, with the stopped Closes inside it.
struct StoppedClose<'a> {
    authority: &'a mut WorkbenchAuthority,
    close: WorkbenchRequestId,
}

/// Why an admitted Resume cannot start a new attempt after all.
enum ResumeFailure {
    GenerationExhausted,
    Busy,
}

/// A Resume's new attempt and the receipt that retains its answer.
struct PreparedResume<'a> {
    stopped: StoppedClose<'a>,
    renewal: PreparedCloseRenewal,
    receipt: AcceptedResumeReceipt,
}

impl<'a> StoppedClose<'a> {
    fn renewed(&self) -> impl Iterator<Item = &CloseRecord> {
        self.authority
            .close_record(&self.close)
            .into_iter()
            .flat_map(|record| self.authority.closes_to_renew(record))
    }

    fn runtime_targets(&self) -> Vec<WorkbenchTabCloseTarget> {
        self.renewed()
            .flat_map(|record| {
                record
                    .targets()
                    .enumerate()
                    .filter(|(index, _target)| record.target_requires_runtime(*index))
                    .map(|(_index, target)| target.clone())
            })
            .collect()
    }

    fn needs_local_cleanup(&self) -> bool {
        self.renewed().any(CloseRecord::has_target_cleanup_pending)
    }

    /// The attempt a Resume starts, unless the Close has none left.
    fn next_generation(&mut self) -> Result<WorkbenchTabCloseAttemptGeneration, ResumeFailure> {
        let record = self
            .authority
            .close_record_mut(&self.close)
            .ok_or(ResumeFailure::Busy)?;
        record.generation.checked_next().ok_or_else(|| {
            record.generation_exhausted();
            ResumeFailure::GenerationExhausted
        })
    }

    fn prepare(
        self,
        now: Instant,
        receipt: AcceptedResumeReceipt,
    ) -> Result<PreparedResume<'a>, ResumeFailure> {
        let record = self
            .authority
            .close_record(&self.close)
            .ok_or(ResumeFailure::Busy)?;
        let renewal = self
            .authority
            .prepare_close_renewal(record, now)
            .filter(|_| super::reservation::admits_receipt(record, &receipt))
            .ok_or(ResumeFailure::Busy)?;
        Ok(PreparedResume {
            stopped: self,
            renewal,
            receipt,
        })
    }
}

impl PreparedResume<'_> {
    fn commit(self) {
        let StoppedClose { authority, close } = self.stopped;
        authority.commit_close_renewal(self.renewal, false);
        if let Some(record) = authority.close_record_mut(&close) {
            record.resume_receipt = Some(self.receipt);
        }
    }
}

impl<'a> WorkbenchTabCloseResumeAdmission<'a> {
    /// Every terminal whose lifecycle the Resume continues, those of the stopped Closes inside
    /// this one included.
    #[must_use]
    pub fn runtime_targets(&self) -> Vec<WorkbenchTabCloseTarget> {
        self.stopped.runtime_targets()
    }

    #[must_use]
    pub fn needs_local_cleanup(&self) -> bool {
        self.stopped.needs_local_cleanup()
    }

    #[must_use]
    pub fn runtime_unavailable(self) -> WorkbenchTabCloseResumeResult {
        resume_result(&self.request, busy())
    }

    /// The Session first validates the exact dependencies required by the retained phase.
    #[must_use]
    pub fn finish(self, now: Instant) -> WorkbenchTabCloseResumePreparation<'a> {
        let Self {
            mut stopped,
            request,
        } = self;
        let prepared = stopped.next_generation().and_then(|attempt_generation| {
            let response = resume_result(
                &request,
                WorkbenchTabCloseResumeOutcome::Resumed { attempt_generation },
            );
            let receipt = AcceptedResumeReceipt::Tab {
                request: request.clone(),
                result: response.clone(),
            };
            let resume = stopped.prepare(now, receipt)?;
            Ok(PreparedWorkbenchTabCloseResume { resume, response })
        });
        match prepared {
            Ok(prepared) => WorkbenchTabCloseResumePreparation::Prepared(Box::new(prepared)),
            Err(failure) => WorkbenchTabCloseResumePreparation::Ready(resume_result(
                &request,
                match failure {
                    ResumeFailure::GenerationExhausted => {
                        rejected(WorkbenchTabCloseResumeRejectionReason::GenerationExhausted)
                    }
                    ResumeFailure::Busy => busy(),
                },
            )),
        }
    }
}

impl PreparedWorkbenchTabCloseResume<'_> {
    #[must_use]
    pub fn result(&self) -> &WorkbenchTabCloseResumeResult {
        &self.response
    }

    #[must_use]
    pub fn commit(self) -> WorkbenchTabCloseResumeResult {
        self.resume.commit();
        self.response
    }
}

impl<'a> WorkbenchWorkspaceCloseResumeAdmission<'a> {
    /// Every terminal whose lifecycle the Resume continues, those of the stopped Closes inside
    /// this one included.
    #[must_use]
    pub fn runtime_targets(&self) -> Vec<WorkbenchTabCloseTarget> {
        self.stopped.runtime_targets()
    }

    #[must_use]
    pub fn needs_local_cleanup(&self) -> bool {
        self.stopped.needs_local_cleanup()
    }

    #[must_use]
    pub fn runtime_unavailable(self) -> WorkbenchWorkspaceCloseResumeResult {
        workspace_resume_result(&self.request, workspace_busy())
    }

    /// The Session first validates the exact dependencies required by the retained phase.
    #[must_use]
    pub fn finish(self, now: Instant) -> WorkbenchWorkspaceCloseResumePreparation<'a> {
        let Self {
            mut stopped,
            request,
        } = self;
        let prepared = stopped.next_generation().and_then(|attempt_generation| {
            let response = workspace_resume_result(
                &request,
                WorkbenchWorkspaceCloseResumeOutcome::Resumed { attempt_generation },
            );
            let receipt = AcceptedResumeReceipt::Workspace {
                request: request.clone(),
                result: response.clone(),
            };
            let resume = stopped.prepare(now, receipt)?;
            Ok(PreparedWorkbenchWorkspaceCloseResume { resume, response })
        });
        match prepared {
            Ok(prepared) => WorkbenchWorkspaceCloseResumePreparation::Prepared(Box::new(prepared)),
            Err(failure) => {
                WorkbenchWorkspaceCloseResumePreparation::Ready(workspace_resume_result(
                    &request,
                    match failure {
                        ResumeFailure::GenerationExhausted => workspace_rejected(
                            WorkbenchTabCloseResumeRejectionReason::GenerationExhausted,
                        ),
                        ResumeFailure::Busy => workspace_busy(),
                    },
                ))
            }
        }
    }
}

impl PreparedWorkbenchWorkspaceCloseResume<'_> {
    #[must_use]
    pub fn result(&self) -> &WorkbenchWorkspaceCloseResumeResult {
        &self.response
    }

    #[must_use]
    pub fn commit(self) -> WorkbenchWorkspaceCloseResumeResult {
        self.resume.commit();
        self.response
    }
}

impl WorkbenchAuthority {
    /// Whether a Tab's address names `record`, a Close of the Tab or inside it: the Area of Tabs
    /// the Close was accepted in, or the one a move has put the Tab in since.
    fn tab_address_names(
        &self,
        record: &CloseRecord,
        context_id: &WorkbenchTerminalContextId,
        tab_id: &WorkbenchTabId,
    ) -> bool {
        !record.workspace_retained
            && record.tab_id() == Some(tab_id)
            && (record.terminal_context_id == *context_id
                || self.snapshot().terminal_contexts.iter().any(|context| {
                    context.terminal_context_id == *context_id
                        && context.tabs.iter().any(|tab| tab.tab_id == *tab_id)
                }))
    }

    /// The status of the close of the addressed Tab, closed tombstones included. Only a close of
    /// the whole Tab answers; a leaf-scoped Panel close of the Tab is read by its operation. A Tab
    /// retains one such close, because a later close joins an open one and a closed Tab never
    /// returns under its monotonic ID; should several be retained, the open one answers, else the
    /// one admitted at the newest revision.
    #[must_use]
    pub fn read_terminal_tab_close(
        &self,
        grant: Option<&WorkbenchGrant>,
        request: WorkbenchTabCloseRead,
    ) -> WorkbenchTabCloseReadResult {
        let authorized = grant.is_some_and(|grant| {
            grant.session_id == *self.session_id() && request.session_id == *self.session_id()
        });
        let outcome = if !authorized {
            WorkbenchTabCloseReadOutcome::Denied {}
        } else {
            self.ledger
                .requests()
                .filter_map(|entry| match entry {
                    RetainedRequest::TabClose(record)
                        if record.scope == CloseScope::Tab
                            && self.tab_address_names(
                                record,
                                &request.terminal_context_id,
                                &request.tab_id,
                            ) =>
                    {
                        Some(record)
                    }
                    _ => None,
                })
                .max_by_key(|record| (!record.is_closed(), record.command.expected_revision))
                .map_or(WorkbenchTabCloseReadOutcome::NotClosing {}, |record| {
                    WorkbenchTabCloseReadOutcome::Available {
                        close_request_id: record.command.request_id.clone(),
                        terminal_context_id: request.terminal_context_id.clone(),
                        tab_id: request.tab_id.clone(),
                        attempt_generation: record.generation,
                        status: self.shown_close_status(record),
                    }
                })
        };
        WorkbenchTabCloseReadResult {
            protocol_version: ProtocolVersion,
            request_id: request.request_id,
            outcome,
        }
    }

    pub fn begin_terminal_tab_close_resume(
        &mut self,
        grant: Option<&WorkbenchGrant>,
        request: WorkbenchTabCloseResume,
    ) -> WorkbenchTabCloseResumeBegin<'_> {
        let authorized = grant
            .is_some_and(|grant| grant.session_id == *self.session_id() && grant.close_terminal);
        if !authorized {
            return WorkbenchTabCloseResumeBegin::Ready(resume_result(
                &request,
                WorkbenchTabCloseResumeOutcome::Denied {},
            ));
        }
        let Some(record) = self.close_record(&request.close_request_id) else {
            return WorkbenchTabCloseResumeBegin::Ready(resume_result(
                &request,
                rejected(WorkbenchTabCloseResumeRejectionReason::OperationUnavailable),
            ));
        };
        if request.session_id != record.command.session_id
            || !self.tab_address_names(record, &request.terminal_context_id, &request.tab_id)
        {
            return WorkbenchTabCloseResumeBegin::Ready(resume_result(
                &request,
                rejected(WorkbenchTabCloseResumeRejectionReason::OperationMismatch),
            ));
        }
        if let Some(AcceptedResumeReceipt::Tab {
            request: receipt_request,
            result: receipt_result,
        }) = &record.resume_receipt
            && receipt_request.request_id == request.request_id
        {
            return WorkbenchTabCloseResumeBegin::Ready(if *receipt_request == request {
                receipt_result.clone()
            } else {
                resume_result(
                    &request,
                    rejected(WorkbenchTabCloseResumeRejectionReason::RequestIdentityConflict),
                )
            });
        }
        if request.expected_attempt_generation < record.generation {
            return WorkbenchTabCloseResumeBegin::Ready(resume_result(
                &request,
                WorkbenchTabCloseResumeOutcome::Stale {
                    attempt_generation: record.generation,
                },
            ));
        }
        if request.expected_attempt_generation > record.generation {
            return WorkbenchTabCloseResumeBegin::Ready(resume_result(
                &request,
                rejected(WorkbenchTabCloseResumeRejectionReason::GenerationMismatch),
            ));
        }
        if !self.close_is_resumable(record) {
            return WorkbenchTabCloseResumeBegin::Ready(resume_result(
                &request,
                rejected(WorkbenchTabCloseResumeRejectionReason::NotResumable),
            ));
        }
        WorkbenchTabCloseResumeBegin::Admitted(Box::new(WorkbenchTabCloseResumeAdmission {
            stopped: StoppedClose {
                authority: self,
                close: request.close_request_id.clone(),
            },
            request,
        }))
    }

    /// `workspace-close.resume` admission: identical judgment order to the
    /// Tab-scoped resume — operation, scope, receipt replay, generation,
    /// resumability — keyed on the scope's `(project, workspace)` pair.
    pub fn begin_workspace_close_resume(
        &mut self,
        grant: Option<&WorkbenchGrant>,
        request: WorkbenchWorkspaceCloseResume,
    ) -> WorkbenchWorkspaceCloseResumeBegin<'_> {
        let authorized = grant
            .is_some_and(|grant| grant.session_id == *self.session_id() && grant.close_terminal);
        if !authorized {
            return WorkbenchWorkspaceCloseResumeBegin::Ready(workspace_resume_result(
                &request,
                WorkbenchWorkspaceCloseResumeOutcome::Denied {},
            ));
        }
        let Some(record) = self.close_record(&request.close_request_id) else {
            return WorkbenchWorkspaceCloseResumeBegin::Ready(workspace_resume_result(
                &request,
                workspace_rejected(WorkbenchTabCloseResumeRejectionReason::OperationUnavailable),
            ));
        };
        if request.session_id != record.command.session_id
            || !record.matches_context_scope(&request.workspace_id)
        {
            return WorkbenchWorkspaceCloseResumeBegin::Ready(workspace_resume_result(
                &request,
                workspace_rejected(WorkbenchTabCloseResumeRejectionReason::OperationMismatch),
            ));
        }
        if let Some(AcceptedResumeReceipt::Workspace {
            request: receipt_request,
            result: receipt_result,
        }) = &record.resume_receipt
            && receipt_request.request_id == request.request_id
        {
            return WorkbenchWorkspaceCloseResumeBegin::Ready(if *receipt_request == request {
                receipt_result.clone()
            } else {
                workspace_resume_result(
                    &request,
                    workspace_rejected(
                        WorkbenchTabCloseResumeRejectionReason::RequestIdentityConflict,
                    ),
                )
            });
        }
        if request.expected_attempt_generation < record.generation {
            return WorkbenchWorkspaceCloseResumeBegin::Ready(workspace_resume_result(
                &request,
                WorkbenchWorkspaceCloseResumeOutcome::Stale {
                    attempt_generation: record.generation,
                },
            ));
        }
        if request.expected_attempt_generation > record.generation {
            return WorkbenchWorkspaceCloseResumeBegin::Ready(workspace_resume_result(
                &request,
                workspace_rejected(WorkbenchTabCloseResumeRejectionReason::GenerationMismatch),
            ));
        }
        if !self.close_is_resumable(record) {
            return WorkbenchWorkspaceCloseResumeBegin::Ready(workspace_resume_result(
                &request,
                workspace_rejected(WorkbenchTabCloseResumeRejectionReason::NotResumable),
            ));
        }
        WorkbenchWorkspaceCloseResumeBegin::Admitted(Box::new(
            WorkbenchWorkspaceCloseResumeAdmission {
                stopped: StoppedClose {
                    authority: self,
                    close: request.close_request_id.clone(),
                },
                request,
            },
        ))
    }

    /// Read the retained Workspace Close for the named `(project, workspace)`
    /// scope. The scope triple is the lookup identity — never the member set —
    /// so an empty Workspace reports exactly like a populated one. The members
    /// are its own; the Closes inside it show in its status.
    #[must_use]
    pub fn read_workspace_close(
        &self,
        grant: Option<&WorkbenchGrant>,
        request: WorkbenchWorkspaceCloseRead,
    ) -> WorkbenchWorkspaceCloseReadResult {
        let authorized = grant.is_some_and(|grant| {
            grant.session_id == *self.session_id() && request.session_id == *self.session_id()
        });
        let outcome = if !authorized {
            WorkbenchWorkspaceCloseReadOutcome::Denied {}
        } else {
            self.ledger
                .requests()
                .find_map(|entry| match entry {
                    RetainedRequest::TabClose(record)
                        if record.matches_context_scope(&request.workspace_id) =>
                    {
                        Some(record)
                    }
                    _ => None,
                })
                .map_or(
                    WorkbenchWorkspaceCloseReadOutcome::NotClosing {},
                    |record| {
                        let mut counts = WorkbenchWorkspaceCloseCounts::default();
                        let members: Vec<_> = (0..record.target_count())
                            .filter_map(|index| {
                                let target = record.target(index)?;
                                let status = member_status(record.continuation(index)?.status());
                                match &status {
                                WorkbenchWorkspaceCloseMemberStatus::Closing { .. } => {
                                    counts.closing += 1;
                                }
                                WorkbenchWorkspaceCloseMemberStatus::CleanupBlocked {
                                    ..
                                } => counts.cleanup_blocked += 1,
                                WorkbenchWorkspaceCloseMemberStatus::OutcomeUnknown {
                                    ..
                                } => counts.outcome_unknown += 1,
                                WorkbenchWorkspaceCloseMemberStatus::DisposedAwaitingPublication {
                                    ..
                                } => {
                                    counts.disposed_awaiting_publication += 1;
                                }
                            }
                                Some(WorkbenchWorkspaceCloseMember {
                                    tab_id: target.member.tab_id().clone(),
                                    panel_id: target.member.panel_id().clone(),
                                    presentation_id: target.member.presentation_id().clone(),
                                    status,
                                })
                            })
                            .collect();
                        WorkbenchWorkspaceCloseReadOutcome::Available {
                            close_request_id: record.command.request_id.clone(),
                            workspace_id: request.workspace_id.clone(),
                            terminal_context_id: record.terminal_context_id.clone(),
                            attempt_generation: record.generation,
                            status: self.shown_close_status(record),
                            counts,
                            members,
                        }
                    },
                )
        };
        WorkbenchWorkspaceCloseReadResult {
            protocol_version: ProtocolVersion,
            request_id: request.request_id,
            outcome,
        }
    }
}

pub(super) fn resume_result(
    request: &WorkbenchTabCloseResume,
    outcome: WorkbenchTabCloseResumeOutcome,
) -> WorkbenchTabCloseResumeResult {
    WorkbenchTabCloseResumeResult {
        protocol_version: ProtocolVersion,
        request_id: request.request_id.clone(),
        session_id: request.session_id.clone(),
        terminal_context_id: request.terminal_context_id.clone(),
        tab_id: request.tab_id.clone(),
        close_request_id: request.close_request_id.clone(),
        outcome,
    }
}

pub(super) fn workspace_resume_result(
    request: &WorkbenchWorkspaceCloseResume,
    outcome: WorkbenchWorkspaceCloseResumeOutcome,
) -> WorkbenchWorkspaceCloseResumeResult {
    WorkbenchWorkspaceCloseResumeResult {
        protocol_version: ProtocolVersion,
        request_id: request.request_id.clone(),
        session_id: request.session_id.clone(),
        workspace_id: request.workspace_id.clone(),
        close_request_id: request.close_request_id.clone(),
        outcome,
    }
}

/// Member truth excludes the close revision — that lives solely in the
/// scope-level status. A member continuation marked `Closed` still reports
/// its terminal disposition: it is disposed; the scope commit already owns
/// the publication outcome.
fn member_status(status: WorkbenchTabCloseStatus) -> WorkbenchWorkspaceCloseMemberStatus {
    match status {
        WorkbenchTabCloseStatus::Closing { phase } => {
            WorkbenchWorkspaceCloseMemberStatus::Closing { phase }
        }
        WorkbenchTabCloseStatus::CleanupBlocked { reason, resumable } => {
            WorkbenchWorkspaceCloseMemberStatus::CleanupBlocked { reason, resumable }
        }
        WorkbenchTabCloseStatus::OutcomeUnknown { phase, reason } => {
            WorkbenchWorkspaceCloseMemberStatus::OutcomeUnknown { phase, reason }
        }
        WorkbenchTabCloseStatus::DisposedAwaitingPublication { reason, resumable } => {
            WorkbenchWorkspaceCloseMemberStatus::DisposedAwaitingPublication { reason, resumable }
        }
        WorkbenchTabCloseStatus::Closed { .. } => {
            WorkbenchWorkspaceCloseMemberStatus::DisposedAwaitingPublication {
                reason: orchbee_workbench_protocol::WorkbenchTabClosePublicationReason::Preparing,
                resumable: false,
            }
        }
    }
}

fn rejected(reason: WorkbenchTabCloseResumeRejectionReason) -> WorkbenchTabCloseResumeOutcome {
    WorkbenchTabCloseResumeOutcome::Rejected { reason }
}

fn workspace_rejected(
    reason: WorkbenchTabCloseResumeRejectionReason,
) -> WorkbenchWorkspaceCloseResumeOutcome {
    WorkbenchWorkspaceCloseResumeOutcome::Rejected { reason }
}

fn busy() -> WorkbenchTabCloseResumeOutcome {
    WorkbenchTabCloseResumeOutcome::Unavailable {
        reason: WorkbenchTabCloseUnavailableReason::ServerBusy,
    }
}

fn workspace_busy() -> WorkbenchWorkspaceCloseResumeOutcome {
    WorkbenchWorkspaceCloseResumeOutcome::Unavailable {
        reason: WorkbenchTabCloseUnavailableReason::ServerBusy,
    }
}

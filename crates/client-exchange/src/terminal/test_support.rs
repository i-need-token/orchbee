//! Terminal create and start exchanges that only the local client's transport fixtures send, each
//! correlated and classified as the product's terminal exchanges are.
use orchbee_client_server_protocol::{
    ClientMessage, ServerMessage, TerminalCreateRequest, TerminalCreateResult,
    TerminalStartRequest, TerminalStartResult,
};

use super::{Exchange, Exchanges, OutcomeUnknownReason, ResultKind, SubmissionError, result_kind};

impl<X: Exchange> Exchanges<X> {
    /// One `terminal.create` exchange with no deadline of its caller.
    ///
    /// # Errors
    ///
    /// As the product's terminal exchanges.
    pub fn submit_terminal_create(
        &mut self,
        request: TerminalCreateRequest,
    ) -> Result<TerminalCreateResult, SubmissionError> {
        let request_id = request.request_id().clone();
        let result =
            self.exchange_message(ClientMessage::TerminalCreate(request), &request_id, None)?;
        let ServerMessage::TerminalCreateResult(result) = result else {
            return self.retire_with_unknown(
                request_id,
                OutcomeUnknownReason::UnexpectedResult {
                    expected: ResultKind::Create,
                    received: result_kind(&result),
                },
            );
        };
        if result.request_id() != &request_id {
            let received = result.request_id().clone();
            return self.retire_with_unknown(
                request_id.clone(),
                OutcomeUnknownReason::CorrelationMismatch {
                    expected: request_id,
                    received,
                },
            );
        }
        Ok(result)
    }

    /// One `terminal.start` exchange with no deadline of its caller.
    ///
    /// # Errors
    ///
    /// As the product's terminal exchanges.
    pub fn submit_terminal_start(
        &mut self,
        request: TerminalStartRequest,
    ) -> Result<TerminalStartResult, SubmissionError> {
        let request_id = request.request_id().clone();
        let result =
            self.exchange_message(ClientMessage::TerminalStart(request), &request_id, None)?;
        let ServerMessage::TerminalStartResult(result) = result else {
            return self.retire_with_unknown(
                request_id,
                OutcomeUnknownReason::UnexpectedResult {
                    expected: ResultKind::Start,
                    received: result_kind(&result),
                },
            );
        };
        if result.request_id() != &request_id {
            let received = result.request_id().clone();
            return self.retire_with_unknown(
                request_id.clone(),
                OutcomeUnknownReason::CorrelationMismatch {
                    expected: request_id,
                    received,
                },
            );
        }
        Ok(result)
    }
}

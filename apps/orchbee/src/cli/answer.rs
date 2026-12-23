//! One command's answer: its body under one cancellable deadline, with the interrupt settled
//! before anything is written, then its result in the format asked for or its failure.

use super::{
    Failure, FailureKind, Output,
    command_interrupt::{ArmedSignals, Finish},
    execution, failure_output,
    output::TooLarge,
};
use crate::{invocation::OutputFormat, localization::Locale};
use std::time::{Duration, Instant};

/// Runs `body` within `budget` once `capability` is admitted, and answers with what `encode` makes
/// of its result.
pub(super) fn run<T>(
    capability: execution::Capability,
    budget: Duration,
    (format, locale): (OutputFormat, Locale),
    body: impl FnOnce(Instant, &mut ArmedSignals) -> Result<T, Failure>,
    encode: impl FnOnce(&T) -> Result<Vec<u8>, TooLarge>,
) -> Output {
    if let Err(failure) = execution::admit(capability) {
        return failure_output(failure, Some(format), locale);
    }
    let deadline = Instant::now() + budget;
    let Ok(mut signals) = ArmedSignals::arm_interrupts() else {
        return failure_output(
            Failure::new(FailureKind::InternalFailure),
            Some(format),
            locale,
        );
    };
    let result = body(deadline, &mut signals);
    let mut finalization = None;
    let result = match signals.finish() {
        Ok(Finish::Clear) => result,
        // What finished before the interrupt is reported: what it opened stays open.
        Ok(Finish::Cancelled {
            finalization: owed, ..
        }) => {
            finalization = Some(owed);
            result.map_err(|_| Failure::new(FailureKind::Cancelled))
        }
        Err(_) => Err(Failure::new(FailureKind::InternalFailure)),
    };
    let mut answer = match result.map(|result| encode(&result)) {
        Ok(Ok(stdout)) => Output {
            status: 0,
            stdout,
            stderr: String::new(),
            finalization: None,
        },
        Ok(Err(TooLarge)) => failure_output(
            Failure::new(FailureKind::OutputTooLarge),
            Some(format),
            locale,
        ),
        Err(failure) => failure_output(failure, Some(format), locale),
    };
    answer.finalization = finalization;
    answer
}

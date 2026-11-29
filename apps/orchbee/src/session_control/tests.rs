use super::*;

#[test]
fn absent_endpoint_never_turns_unknown_lifecycle_into_stopped() {
    assert_eq!(
        inactive_state(ActivationState::Active, SessionLifetimeObservation::Free),
        SessionState::RecoveryRequired
    );
    assert_eq!(
        inactive_state(ActivationState::Active, SessionLifetimeObservation::Held),
        SessionState::Starting
    );
    assert_eq!(
        inactive_state(
            ActivationState::Stopped {
                request_id: [1; 16]
            },
            SessionLifetimeObservation::Free
        ),
        SessionState::Stopped
    );
    for lifetime in [
        SessionLifetimeObservation::Held,
        SessionLifetimeObservation::Unsafe,
        SessionLifetimeObservation::Absent,
    ] {
        assert_eq!(
            inactive_state(
                ActivationState::Stopped {
                    request_id: [1; 16]
                },
                lifetime
            ),
            SessionState::RecoveryRequired
        );
    }
}

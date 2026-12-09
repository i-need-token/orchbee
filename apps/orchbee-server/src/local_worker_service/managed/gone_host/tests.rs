//! The rule for a Host slot the Session record shows gone when a Session generation adopts its
//! Hosts. A wrong answer either fails every restart after an empty Host ended with the Worker
//! before (`host-gone`, `host-unreachable`), or frees a slot whose terminals a Keeper still keeps.
use orchbee_capability_node_protocol::HostEpoch;

use super::{GoneHost, bound_in, gone_host};

type TestResult = Result<(), Box<dyn std::error::Error>>;

#[test]
fn a_gone_host_no_binding_names_is_freed_unless_a_windows_keeper_may_keep_its_programs()
-> TestResult {
    let gone = [3; 16];
    let others = [
        HostEpoch::from_bytes([4; 16])?,
        HostEpoch::from_bytes([5; 16])?,
    ];
    let bound = bound_in(Some(gone), others);
    assert!(!bound);
    assert_eq!(gone_host(bound, false), GoneHost::Free);
    let with_keeper = if cfg!(windows) {
        GoneHost::Recover
    } else {
        GoneHost::Free
    };
    assert_eq!(gone_host(bound, true), with_keeper);
    Ok(())
}

#[test]
fn a_gone_host_a_binding_names_is_never_freed() -> TestResult {
    let gone = [3; 16];
    let bindings = [
        HostEpoch::from_bytes([4; 16])?,
        HostEpoch::from_bytes(gone)?,
    ];
    let bound = bound_in(Some(gone), bindings);
    assert!(bound);
    assert_eq!(gone_host(bound, false), GoneHost::Lost);
    assert_eq!(gone_host(bound, true), GoneHost::Recover);
    // A Host whose epoch was never recorded may own any binding.
    assert!(bound_in(None, bindings));
    assert!(!bound_in(None, []));
    Ok(())
}

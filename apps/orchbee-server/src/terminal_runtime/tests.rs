use super::{TerminalRuntime, TerminalRuntimeState};
use orchbee_server::SessionChangeSignal;
use std::sync::Arc;

/// A State stream resends only when the revision moved, so every change must move it and a repeat
/// must not, and a watching stream must be woken by the change.
#[test]
fn each_change_advances_the_revision_and_wakes_watchers_and_a_repeat_does_neither() {
    let runtime = TerminalRuntime::default();
    let signal = Arc::new(SessionChangeSignal::default());
    runtime.watch(&signal);
    let first = runtime.current();
    assert_eq!(first.state, TerminalRuntimeState::Serving);
    assert_eq!(first.revision.get(), 1);

    runtime.set(TerminalRuntimeState::Serving);
    assert_eq!(runtime.current(), first);
    assert_eq!(signal.terminal_runtime_revision(), 0);

    let mut revision = first.revision;
    for state in [
        TerminalRuntimeState::Reconnecting,
        TerminalRuntimeState::Serving,
        TerminalRuntimeState::Reconnecting,
        TerminalRuntimeState::GivenUp,
    ] {
        let woken = signal.terminal_runtime_revision();
        runtime.set(state);
        let current = runtime.current();
        assert_eq!(current.state, state);
        assert!(current.revision > revision);
        assert_ne!(signal.terminal_runtime_revision(), woken);
        revision = current.revision;
    }
}

/// A Client takes a later serving revision to mean its Worker was replaced, so a change of the
/// machines alone must wake watchers and keep the revision, and the runtime never names more
/// machines than its document admits.
#[test]
fn a_machine_change_wakes_watchers_and_keeps_the_revision() {
    use super::MachineRuntimeState::{Disconnected, GivenUp, Reconnecting};
    use orchbee_workbench_protocol::{TERMINAL_RUNTIME_MACHINES_MAX, WorkbenchMachineId};
    let runtime = TerminalRuntime::default();
    let signal = Arc::new(SessionChangeSignal::default());
    runtime.watch(&signal);
    let machine = |index: usize| WorkbenchMachineId::parse(&format!("{index:032x}")).unwrap();
    for state in [Some(Reconnecting), Some(Disconnected), Some(GivenUp), None] {
        let woken = signal.terminal_runtime_revision();
        runtime.set_machine(&machine(1), state.clone());
        assert_eq!(runtime.machine(&machine(1)), state);
        assert_eq!(runtime.current().revision.get(), 1);
        assert_ne!(signal.terminal_runtime_revision(), woken);
    }
    let woken = signal.terminal_runtime_revision();
    runtime.set_machine(&machine(1), None);
    assert_eq!(signal.terminal_runtime_revision(), woken);
    for index in 1..=TERMINAL_RUNTIME_MACHINES_MAX + 1 {
        runtime.set_machine(&machine(index), Some(Reconnecting));
    }
    assert_eq!(
        runtime.current().machines.len(),
        TERMINAL_RUNTIME_MACHINES_MAX
    );
}

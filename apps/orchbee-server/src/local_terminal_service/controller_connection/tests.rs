use super::*;
use orchbee_local_ipc::LocalStream as UnixStream;

#[test]
fn controller_cleanup_preserves_replacements_and_requires_both_transfer_receipts() {
    use crate::{worker_obcn_carrier::create_worker_carrier, worker_registry::WorkerRegistry};
    use orchbee_capability_node_protocol::{
        CapabilityNodeMessage, TerminalControlResult, WorkerGeneration,
        WorkerId as CapabilityWorkerId, read_message, write_message,
    };
    use std::{
        num::NonZeroU64,
        sync::{Arc, Mutex},
        thread,
    };

    let worker_id = orchbee_local_worker_protocol::WorkerId::from_bytes([7; 16]);
    let old_id = OperationId::from_bytes([8; 16]).unwrap();
    let new_id = OperationId::from_bytes([9; 16]).unwrap();
    for (current_owner, has_previous, previous_refused, armed) in [
        (None, false, false, true),
        (Some(new_id), false, false, true),
        (Some(old_id), false, false, true),
        (Some(old_id), true, false, false),
        (Some(old_id), true, false, true),
        (Some(old_id), true, true, true),
    ] {
        let service = LocalTerminalService::from_identity(
            Arc::new(Mutex::new(WorkerRegistry::new())),
            Err(std::io::ErrorKind::PermissionDenied.into()),
        );
        let target = ControlTarget {
            worker: worker_id.as_bytes(),
            generation: 1,
            host_epoch: [2; 16],
            terminal: [3; 16],
        };
        if let Some(id) = current_owner {
            assert!(
                reserve(
                    &mut service.controllers.lock().unwrap(),
                    target,
                    reservation(id),
                    false
                )
                .is_ok()
            );
        }
        let sibling = ControlTarget {
            terminal: [4; 16],
            ..target
        };
        assert!(
            reserve(
                &mut service.controllers.lock().unwrap(),
                sibling,
                reservation(new_id),
                false
            )
            .is_ok()
        );
        let cleanup = WorkerRequest {
            request_id: OperationId::from_bytes([10; 16]).unwrap(),
            controller_id: old_id,
            viewer_id: OperationId::from_bytes([11; 16]).unwrap(),
            worker_id: CapabilityWorkerId::from_bytes(worker_id.as_bytes()).unwrap(),
            worker_generation: WorkerGeneration::new(NonZeroU64::MIN),
            action: WorkerAction::Release,
        };
        let previous = has_previous.then(|| WorkerRequest {
            request_id: OperationId::from_bytes([14; 16]).unwrap(),
            controller_id: OperationId::from_bytes([13; 16]).unwrap(),
            viewer_id: OperationId::from_bytes([15; 16]).unwrap(),
            ..cleanup.clone()
        });
        let previous_id = OperationId::from_bytes([14; 16]).unwrap();
        let marker = WorkerRequest {
            request_id: OperationId::from_bytes([12; 16]).unwrap(),
            ..cleanup.clone()
        };
        let marker_id = marker.request_id;
        let carrier = create_worker_carrier(worker_id, NonZeroU64::MIN);
        let (handle, shutdown, owner) = carrier.into_parts();
        let (server, mut peer) = UnixStream::pair().unwrap();
        peer.set_read_timeout(Some(std::time::Duration::from_secs(2)))
            .unwrap();
        let owner_thread = thread::spawn(move || owner.run(server));
        let peer_thread = thread::spawn(move || {
            let mut observed = Vec::new();
            loop {
                let CapabilityNodeMessage::TerminalControlRequest(request) =
                    read_message(&mut peer).unwrap()
                else {
                    panic!("expected control request")
                };
                observed.push(request.request_id);
                write_message(
                    &mut peer,
                    &CapabilityNodeMessage::TerminalControlResult(TerminalControlResult {
                        request_id: request.request_id,
                        viewer_id: request.viewer_id,
                        controller_id: request.controller_id,
                        outcome: if request.request_id == previous_id && previous_refused {
                            WorkerOutcome::Rejected(ControlRejection::ControllerBusy)
                        } else {
                            WorkerOutcome::Released
                        },
                    }),
                )
                .unwrap();
                if request.request_id == marker_id {
                    return observed;
                }
            }
        });
        let cleanup_id = cleanup.request_id;
        drop(ControllerLease {
            geometry: None,
            ahead: Default::default(),
            service: &service,
            handle: handle.clone(),
            target: BindingViewerTarget {
                terminal_id: orchbee_capability_node_protocol::TerminalId::from_bytes([1; 16])
                    .unwrap(),
                worker: crate::terminal_coordinator::WorkerPlacement {
                    worker_id: CapabilityWorkerId::from_bytes(target.worker).unwrap(),
                    generation: WorkerGeneration::new(NonZeroU64::MIN),
                },
                identity: orchbee_capability_node_protocol::HostTerminalIdentity::new(
                    orchbee_capability_node_protocol::HostCreationId::from_bytes([1; 16]).unwrap(),
                    orchbee_capability_node_protocol::HostEpoch::from_bytes(target.host_epoch)
                        .unwrap(),
                    orchbee_capability_node_protocol::HostTerminalId::from_bytes(target.terminal)
                        .unwrap(),
                ),
            },
            cleanup,
            armed,
            superseded: previous,
            sequence: 0,
        });
        assert!(
            matches!(handle.request(WorkerOperationRequest::Control(marker)),
            Ok(WorkerOperationResult::Control(result)) if result.outcome == WorkerOutcome::Released)
        );
        let observed = peer_thread.join().unwrap();
        drop(shutdown);
        let _exit = owner_thread.join().unwrap();
        let mut expected = Vec::new();
        if current_owner == Some(old_id) {
            if has_previous {
                expected.push(previous_id);
            }
            if armed {
                expected.push(cleanup_id);
            }
        }
        expected.push(marker_id);
        assert_eq!(observed, expected, "reservation {current_owner:?}");
        let owners = service.controllers.lock().unwrap();
        assert_eq!(
            owners.get(&target).map(|owner| owner.controller_id),
            current_owner.filter(|id| *id != old_id || previous_refused)
        );
        assert_eq!(owners.get(&sibling), Some(&reservation(new_id)));
    }
}

#[test]
fn inputs_answered_ahead_hold_their_places_and_keep_the_refusal_that_ends_the_grant() {
    use crate::worker_obcn_carrier::create_worker_carrier;
    use inputs_ahead::{INPUTS_AHEAD, Refusal};
    use orchbee_capability_node_protocol::{
        CapabilityNodeMessage, ControlInput, TerminalControlResult, WorkerGeneration,
        WorkerId as CapabilityWorkerId, read_message, write_message,
    };
    use std::{
        num::NonZeroU64,
        sync::{Arc, mpsc},
        thread,
        time::{Duration, Instant},
    };

    let worker_id = orchbee_local_worker_protocol::WorkerId::from_bytes([7; 16]);
    let carrier = create_worker_carrier(worker_id, NonZeroU64::MIN);
    let (handle, shutdown, owner) = carrier.into_parts();
    let (server, mut peer) = UnixStream::pair().unwrap();
    let owner_thread = thread::spawn(move || owner.run(server));
    // The Worker answers each Input, in the order it reads them, once the test names the outcome.
    let (answer, outcomes) = mpsc::channel::<WorkerOutcome>();
    let peer_thread = thread::spawn(move || {
        let mut read = Vec::new();
        for outcome in outcomes {
            let CapabilityNodeMessage::TerminalControlRequest(request) =
                read_message(&mut peer).unwrap()
            else {
                panic!("expected control request")
            };
            read.push(request.request_id);
            write_message(
                &mut peer,
                &CapabilityNodeMessage::TerminalControlResult(TerminalControlResult {
                    request_id: request.request_id,
                    viewer_id: request.viewer_id,
                    controller_id: request.controller_id,
                    outcome,
                }),
            )
            .unwrap();
        }
        read
    });
    let input = |index: u8| WorkerRequest {
        request_id: OperationId::from_bytes([index; 16]).unwrap(),
        controller_id: OperationId::from_bytes([9; 16]).unwrap(),
        viewer_id: OperationId::from_bytes([11; 16]).unwrap(),
        worker_id: CapabilityWorkerId::from_bytes(worker_id.as_bytes()).unwrap(),
        worker_generation: WorkerGeneration::new(NonZeroU64::MIN),
        action: WorkerAction::Input {
            sequence: NonZeroU64::new(u64::from(index)).unwrap(),
            bytes: ControlInput::new(vec![b'a' + index]).unwrap(),
        },
    };
    let soon = || Instant::now() + Duration::from_secs(5);
    let ahead = Arc::new(InputsAhead::default());
    let inputs = u8::try_from(INPUTS_AHEAD).unwrap();

    for index in 1..=inputs {
        let place = ahead.reserve(soon()).unwrap();
        handle
            .request_in_background(
                WorkerOperationRequest::Control(input(index)),
                place.effect(),
            )
            .unwrap();
    }
    // One more Input waits for an answer and gives up at its deadline.
    assert!(
        ahead
            .reserve(Instant::now() + Duration::from_millis(50))
            .is_none()
    );
    answer.send(WorkerOutcome::InputAccepted).unwrap();
    // The answer frees a place; an Input that never goes, or whose request is never admitted, frees
    // it again.
    drop(ahead.reserve(soon()).unwrap());
    drop(ahead.reserve(soon()).unwrap().effect());
    assert_eq!(ahead.take_refusal(), None);

    answer
        .send(WorkerOutcome::Rejected(ControlRejection::HostRejected))
        .unwrap();
    answer
        .send(WorkerOutcome::Rejected(ControlRejection::NotController))
        .unwrap();
    answer
        .send(WorkerOutcome::Rejected(ControlRejection::HostInputInvalid))
        .unwrap();
    for _index in 4..inputs {
        answer.send(WorkerOutcome::InputAccepted).unwrap();
    }
    // Every place frees again only once every answer has settled.
    let places: Vec<_> = (0..INPUTS_AHEAD)
        .map(|_| ahead.reserve(soon()).unwrap())
        .collect();
    assert_eq!(
        ahead.take_refusal(),
        Some(Refusal::Rejected(ControlRejection::NotController))
    );
    assert_eq!(ahead.take_refusal(), None);
    drop(places);

    drop(answer);
    let read = peer_thread.join().unwrap();
    assert_eq!(
        read,
        (1..=inputs)
            .map(|index| OperationId::from_bytes([index; 16]).unwrap())
            .collect::<Vec<_>>()
    );
    drop(handle);
    drop(shutdown);
    let _exit = owner_thread.join().unwrap();
}

#[test]
fn reservation_excludes_competitors_and_stale_cleanup_cannot_release_a_new_grant()
-> Result<(), Box<dyn std::error::Error>> {
    let mut owners = BTreeMap::new();
    let target = ControlTarget {
        worker: [1; 16],
        generation: 1,
        host_epoch: [2; 16],
        terminal: [3; 16],
    };
    let first = OperationId::from_bytes([4; 16])?;
    let next = OperationId::from_bytes([5; 16])?;
    assert!(reserve(&mut owners, target, reservation(first), false).is_ok());
    assert!(!reserve(&mut owners, target, reservation(next), false).is_ok());
    remove_exact(&mut owners, target, next);
    assert_eq!(owners.get(&target), Some(&reservation(first)));
    remove_exact(&mut owners, target, first);
    assert!(reserve(&mut owners, target, reservation(next), false).is_ok());
    remove_exact(&mut owners, target, first);
    assert_eq!(owners.get(&target), Some(&reservation(next)));
    assert!(
        reserve(
            &mut owners,
            ControlTarget {
                terminal: [6; 16],
                ..target
            },
            reservation(first),
            false
        )
        .is_ok()
    );
    Ok(())
}

#[test]
fn each_worker_keeps_its_own_reservations() -> Result<(), Box<dyn std::error::Error>> {
    let local = ControlTarget {
        worker: [1; 16],
        generation: 1,
        host_epoch: [2; 16],
        terminal: [3; 16],
    };
    let node = ControlTarget {
        worker: [7; 16],
        ..local
    };
    let mut owners = BTreeMap::new();
    let node_grant = reservation(OperationId::from_bytes([4; 16])?);
    assert_eq!(reserve(&mut owners, node, node_grant, false), Ok(None));
    assert_eq!(
        reserve(
            &mut owners,
            local,
            reservation(OperationId::from_bytes([5; 16])?),
            false
        ),
        Ok(None)
    );
    // A controller of this computer's Worker's next generation keeps the node's reservation and
    // drops only the one of the generation that ended.
    let replaced = ControlTarget {
        generation: 2,
        ..local
    };
    drop_ended_generations(&mut owners, replaced);
    assert_eq!(owners.get(&node), Some(&node_grant));
    assert_eq!(owners.get(&local), None);
    // A full set of reservations on the node leaves room on this computer's Worker.
    let full = u8::try_from(MAXIMUM_CONTROLLER_GRANTS)?;
    for terminal in 10..9 + full {
        let target = ControlTarget {
            terminal: [terminal; 16],
            ..node
        };
        assert!(
            reserve(
                &mut owners,
                target,
                reservation(OperationId::from_bytes([terminal + 40; 16])?),
                false
            )
            .is_ok()
        );
    }
    let past_bound = ControlTarget {
        terminal: [9; 16],
        ..node
    };
    assert_eq!(
        reserve(
            &mut owners,
            past_bound,
            reservation(OperationId::from_bytes([30; 16])?),
            false
        ),
        Err(())
    );
    assert_eq!(
        reserve(
            &mut owners,
            replaced,
            reservation(OperationId::from_bytes([31; 16])?),
            false
        ),
        Ok(None)
    );
    Ok(())
}

fn reservation(controller_id: OperationId) -> ControllerReservation {
    ControllerReservation {
        controller_id,
        viewer_id: OperationId::from_bytes([11; 16]).unwrap(),
        phase: ReservationPhase::Active,
    }
}

#[test]
fn takeover_fences_incumbent_and_pending_reservations_cannot_be_stolen() {
    let target = ControlTarget {
        worker: [1; 16],
        generation: 1,
        host_epoch: [2; 16],
        terminal: [3; 16],
    };
    let old = reservation(OperationId::from_bytes([4; 16]).unwrap());
    let new = ControllerReservation {
        controller_id: OperationId::from_bytes([5; 16]).unwrap(),
        viewer_id: OperationId::from_bytes([6; 16]).unwrap(),
        phase: ReservationPhase::Pending,
    };
    let mut owners = BTreeMap::new();
    assert_eq!(reserve(&mut owners, target, old, false), Ok(None));
    assert_eq!(reserve(&mut owners, target, new, false), Err(()));
    assert_eq!(reserve(&mut owners, target, new, true), Ok(Some(old)));
    assert_eq!(owners.get(&target), Some(&new));
    assert_eq!(reserve(&mut owners, target, old, true), Err(()));
    remove_exact(&mut owners, target, old.controller_id);
    assert_eq!(owners.get(&target), Some(&new));
    remove_exact(&mut owners, target, new.controller_id);
    assert_eq!(reserve(&mut owners, target, new, true), Ok(None));
}

#[test]
fn focus_and_mouse_reports_do_not_acknowledge_a_completed_turn() {
    for bytes in [
        b"\x1b[I".as_slice(),
        b"\x1b[O",
        b"\x1b[I\x1b[O",
        b"\x1b[<0;4;9M",
        b"\x1b[<0;4;9m",
        b"\x1b[M !!",
    ] {
        let action = Action::Input {
            attachment_id: orchbee_client_server_protocol::ViewerId::parse(&"1".repeat(32))
                .unwrap(),
            controller_id: orchbee_client_server_protocol::ControllerId::parse(&"2".repeat(32))
                .unwrap(),
            sequence: std::num::NonZeroU64::new(1).unwrap(),
            bytes: orchbee_client_server_protocol::ControlInput::new(bytes.to_vec()).unwrap(),
        };
        assert!(
            !acknowledges_input(&action),
            "report {bytes:?} is not typing"
        );
    }
}

#[test]
fn report_batches_preserve_done_but_real_keys_text_and_mixed_input_acknowledge() {
    for bytes in [
        b"\x1b[<64;4;9M\x1b[O".as_slice(),
        b"\x1b[32;4;9M",
        b"\x1b[M \xc3\xa9",
        b"\x9bI",
        b"\x9b<0;4;9m",
        b"\x1b[M \xc4\x80\xc4\x81",
    ] {
        assert!(!contains_typed_input(bytes), "report {bytes:?}");
    }
    for bytes in [
        b"x".as_slice(),
        b"\r",
        b"\x1b",
        b"\x1b[A",
        b"\x1b[1;5C",
        b"\x1b[Ihi\x1b[O",
        b"\x1b[<0;4;9Mx",
        b"\x1b[200~paste\x1b[201~",
    ] {
        assert!(contains_typed_input(bytes), "typed input {bytes:?}");
    }
    for (kind, expected) in [
        (
            orchbee_client_server_protocol::SemanticInputKind::Focus,
            false,
        ),
        (
            orchbee_client_server_protocol::SemanticInputKind::Mouse,
            false,
        ),
        (orchbee_client_server_protocol::SemanticInputKind::Key, true),
        (
            orchbee_client_server_protocol::SemanticInputKind::CheckedPaste,
            true,
        ),
        (
            orchbee_client_server_protocol::SemanticInputKind::Text,
            true,
        ),
    ] {
        assert_eq!(
            acknowledges_input(&Action::SemanticInput {
                attachment_id: orchbee_client_server_protocol::ViewerId::parse(&"1".repeat(32))
                    .unwrap(),
                controller_id: orchbee_client_server_protocol::ControllerId::parse(&"2".repeat(32))
                    .unwrap(),
                sequence: std::num::NonZeroU64::new(1).unwrap(),
                input_kind: kind,
                payload: orchbee_client_server_protocol::SemanticInputPayload::new(vec![1])
                    .unwrap(),
            }),
            expected
        );
    }
}

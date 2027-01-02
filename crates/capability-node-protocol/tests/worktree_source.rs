use orchbee_capability_node_protocol::{
    AbsoluteCwd, CapabilityNodeMessage, GitObjectId, GitReference, MAXIMUM_SURVEYED_BRANCHES,
    MAXIMUM_WORKTREE_JOB_RESULT_FIELDS_BYTES, OperationId, WorkerGeneration, WorkerId,
    WorktreeJobAction, WorktreeJobOutcome, WorktreeJobPollOutcome, WorktreeJobRequest,
    WorktreeJobResult, WorktreeJobStartOutcome, WorktreeLineChanges, WorktreeMemberStatus,
    WorktreeRemovalBranch, WorktreeRemovalFacts, WorktreeSurvey, WorktreeSurveyBranch,
    WorktreeSurveyCheckout, WorktreeSurveyRepository, WorktreeSurveyScope,
    WorktreeUncommittedFiles, decode_message, encode_message,
};
use std::num::NonZeroU64;

fn operation() -> OperationId {
    OperationId::from_bytes([1; 16]).unwrap()
}
fn request(action: WorktreeJobAction) -> CapabilityNodeMessage {
    CapabilityNodeMessage::WorktreeJobRequest(WorktreeJobRequest {
        operation_id: operation(),
        worker_id: WorkerId::from_bytes([2; 16]).unwrap(),
        worker_generation: WorkerGeneration::new(NonZeroU64::new(3).unwrap()),
        action,
    })
}
fn result(outcome: WorktreeJobOutcome) -> CapabilityNodeMessage {
    CapabilityNodeMessage::WorktreeJobResult(WorktreeJobResult {
        operation_id: operation(),
        job_id: operation(),
        outcome,
    })
}
fn frame(payload: &[u8]) -> Vec<u8> {
    let mut bytes = b"OBCN\0\x01".to_vec();
    bytes.extend(u16::try_from(payload.len()).unwrap().to_be_bytes());
    bytes.extend(payload);
    bytes
}
fn conformance(message: CapabilityNodeMessage) -> Vec<u8> {
    let encoded = encode_message(&message).unwrap();
    assert_eq!(decode_message(&encoded).unwrap(), message);
    for length in 0..encoded.len() - 8 {
        assert!(decode_message(&frame(&encoded[8..8 + length])).is_err());
    }
    let mut extended = encoded[8..].to_vec();
    extended.push(0);
    assert!(decode_message(&frame(&extended)).is_err());
    encoded
}

#[test]
fn start_has_one_tag_and_strict_optional_trust() {
    for (trust, tag) in [(None, 0), (Some(false), 1), (Some(true), 2)] {
        let encoded = conformance(request(
            WorktreeJobAction::start(b"C:/r".to_vec(), trust).unwrap(),
        ));
        assert_eq!(&encoded[49..], &[1, tag, 0, 4, b'C', b':', b'/', b'r']);
        let mut malformed = encoded;
        malformed[50] = 3;
        assert!(decode_message(&malformed).is_err());
    }
    for directory in [
        b"relative".to_vec(),
        b"C:/r\0bad".to_vec(),
        vec![b'/'; 4097],
    ] {
        assert!(WorktreeJobAction::start(directory, Some(false)).is_err());
    }
}

#[test]
fn source_results_bound_all_four_fields_and_keep_unsupported_typed() {
    let completed = WorktreeJobPollOutcome::source_completed(
        b"C:/r/.git\n".to_vec(),
        b"C:/r/subtree\n".to_vec(),
        b"worktree C:/r\0bare\0\0".to_vec(),
        vec![0, 255],
    )
    .unwrap();
    let bytes = conformance(result(WorktreeJobOutcome::Poll(completed)));
    assert_eq!(bytes[42], 13);
    conformance(result(WorktreeJobOutcome::Start(
        WorktreeJobStartOutcome::Unsupported,
    )));
    let cap = MAXIMUM_WORKTREE_JOB_RESULT_FIELDS_BYTES;
    let at_limit =
        WorktreeJobPollOutcome::source_completed(vec![1; cap], vec![], vec![], vec![]).unwrap();
    let encoded = encode_message(&result(WorktreeJobOutcome::Poll(at_limit))).unwrap();
    assert!(decode_message(&encoded).is_ok());
    assert!(
        WorktreeJobPollOutcome::source_completed(vec![1; cap], vec![2], vec![], vec![]).is_err()
    );
}

#[test]
fn status_action_and_terminal_receipt_are_separate_bounded_and_closed() {
    let start = conformance(request(
        WorktreeJobAction::start_status(b"C:/r".to_vec()).unwrap(),
    ));
    assert_eq!(&start[49..], b"\x05\x00\x04C:/r");
    assert!(WorktreeJobAction::start_status(b"relative".to_vec()).is_err());
    let completed =
        WorktreeJobPollOutcome::status_completed(b"# branch.head main\n".to_vec(), vec![]).unwrap();
    let frame = conformance(result(WorktreeJobOutcome::Poll(completed)));
    assert_eq!(frame[42], 14);
    assert!(
        WorktreeJobPollOutcome::status_completed(
            vec![0; MAXIMUM_WORKTREE_JOB_RESULT_FIELDS_BYTES],
            vec![1]
        )
        .is_err()
    );
}

#[test]
fn counted_status_has_its_own_tags_and_an_optional_closed_count() {
    let start = conformance(request(
        WorktreeJobAction::start_status_with_changes(b"C:/r".to_vec()).unwrap(),
    ));
    assert_eq!(&start[49..], b"\x06\x00\x04C:/r");
    assert!(WorktreeJobAction::start_status_with_changes(b"relative".to_vec()).is_err());
    let counted = WorktreeJobPollOutcome::status_with_changes_completed(
        b"# branch.head main\n".to_vec(),
        vec![],
        Some(WorktreeLineChanges {
            added: 0x0102_0304,
            removed: u32::MAX,
        }),
    )
    .unwrap();
    let frame = conformance(result(WorktreeJobOutcome::Poll(counted)));
    assert_eq!(frame[42], 15);
    assert_eq!(
        &frame[frame.len() - 9..],
        &[1, 1, 2, 3, 4, 255, 255, 255, 255]
    );
    let unknown =
        WorktreeJobPollOutcome::status_with_changes_completed(b"x\n".to_vec(), vec![], None)
            .unwrap();
    let mut frame = conformance(result(WorktreeJobOutcome::Poll(unknown)));
    assert_eq!(frame.last(), Some(&0));
    *frame.last_mut().unwrap() = 2;
    assert!(decode_message(&frame).is_err());
    assert!(
        WorktreeJobPollOutcome::status_with_changes_completed(
            vec![0; MAXIMUM_WORKTREE_JOB_RESULT_FIELDS_BYTES],
            vec![1],
            None
        )
        .is_err()
    );
}

#[test]
fn removal_facts_have_their_own_tags_and_closed_optional_parts() {
    let start = conformance(request(
        WorktreeJobAction::start_removal_facts(b"C:/w".to_vec(), None, None).unwrap(),
    ));
    assert_eq!(&start[49..], b"\x07\x00\x04C:/w\x00\x00");
    let based = conformance(request(
        WorktreeJobAction::start_removal_facts(
            b"C:/w".to_vec(),
            Some(b"C:/r".to_vec()),
            Some(GitReference::new("origin/main").unwrap()),
        )
        .unwrap(),
    ));
    assert_eq!(
        &based[49..],
        b"\x07\x00\x04C:/w\x01\x00\x04C:/r\x01\x00\x0borigin/main"
    );
    for (directory, repository) in [("relative", None), ("C:/w", Some("relative"))] {
        let repository = repository.map(|path: &str| path.as_bytes().to_vec());
        assert!(
            WorktreeJobAction::start_removal_facts(directory.into(), repository, None).is_err()
        );
    }
    let tip = "0123456789abcdef0123456789abcdef01234567";
    let branch = WorktreeRemovalBranch {
        name: GitReference::new("topic/一").unwrap(),
        tip: GitObjectId::new(tip).unwrap(),
        target: Some(GitReference::new("main").unwrap()),
        merged: false,
        unique_commits: Some(0x0102_0304),
        deletable: true,
    };
    for uncommitted in [
        WorktreeUncommittedFiles::Counted {
            changed: 3,
            untracked: u32::MAX,
        },
        WorktreeUncommittedFiles::Many,
        WorktreeUncommittedFiles::Unknown,
    ] {
        for branch in [
            None,
            Some(branch.clone()),
            Some(WorktreeRemovalBranch {
                target: None,
                merged: true,
                unique_commits: None,
                deletable: false,
                ..branch.clone()
            }),
        ] {
            let frame = conformance(result(WorktreeJobOutcome::Poll(
                WorktreeJobPollOutcome::RemovalFactsCompleted(WorktreeRemovalFacts {
                    uncommitted,
                    branch,
                }),
            )));
            assert_eq!(frame[42], 16);
        }
    }
    let frame = conformance(result(WorktreeJobOutcome::Poll(
        WorktreeJobPollOutcome::RemovalFactsCompleted(WorktreeRemovalFacts {
            uncommitted: WorktreeUncommittedFiles::Counted {
                changed: 1,
                untracked: 2,
            },
            branch: Some(branch),
        }),
    )));
    assert_eq!(&frame[43..53], &[1, 0, 0, 0, 1, 0, 0, 0, 2, 1]);
    assert_eq!(&frame[frame.len() - 7..], &[0, 1, 1, 2, 3, 4, 1]);
    for (offset, value) in [(43, 4), (52, 2)] {
        let mut malformed = frame.clone();
        malformed[offset] = value;
        assert!(decode_message(&malformed).is_err());
    }
    for tip in ["0123", &"A".repeat(40), &"0".repeat(41)] {
        assert!(GitObjectId::new(tip).is_err());
    }
    assert!(GitObjectId::new(&"f".repeat(64)).is_ok());
}

fn folder(value: &str) -> AbsoluteCwd {
    AbsoluteCwd::new(value).unwrap()
}

fn branch(value: &str) -> GitReference {
    GitReference::new(value).unwrap()
}

#[test]
fn a_folder_of_worktrees_answers_each_of_them_by_name() {
    conformance(request(
        WorktreeJobAction::start_folder_status(b"C:/f".to_vec(), b"C:/f/web".to_vec(), true)
            .unwrap(),
    ));
    assert!(
        WorktreeJobAction::start_folder_status(b"f".to_vec(), b"C:/f/web".to_vec(), true).is_err()
    );
    let member = |folder: &str, changes| WorktreeMemberStatus {
        folder: folder.into(),
        status: b"# branch.head refunds\n".to_vec(),
        changes,
    };
    let members = vec![
        member(
            "mall-web",
            Some(WorktreeLineChanges {
                added: 3,
                removed: 0,
            }),
        ),
        member("目录", None),
    ];
    conformance(result(WorktreeJobOutcome::Poll(
        WorktreeJobPollOutcome::folder_status_completed(members).unwrap(),
    )));
    let large = WorktreeMemberStatus {
        status: vec![1; MAXIMUM_WORKTREE_JOB_RESULT_FIELDS_BYTES],
        ..member("a", None)
    };
    assert!(WorktreeJobPollOutcome::folder_status_completed(vec![large]).is_err());
}

#[test]
fn a_survey_crosses_in_parts_that_read_back_as_it_was_written() {
    let scope = WorktreeSurveyScope::new(
        vec![folder("C:/mall")],
        vec![folder("C:/目录")],
        Some(branch("refu")),
        Some(branch("develop")),
        true,
    )
    .unwrap();
    conformance(request(WorktreeJobAction::StartSurvey(scope)));
    conformance(request(WorktreeJobAction::PollPart {
        job_id: operation(),
        offset: 7936,
    }));
    // Folders beyond one request are left out, those one stands in are not.
    let wide: Vec<_> = (0..9)
        .map(|index| folder(&format!("C:/{index}{}", "a".repeat(1000))))
        .collect();
    let bounded = WorktreeSurveyScope::new(vec![], wide.clone(), None, None, false).unwrap();
    assert_eq!(bounded.others(), &wide[..7]);
    encode_message(&request(WorktreeJobAction::StartSurvey(bounded))).unwrap();
    assert!(WorktreeSurveyScope::new(wide, vec![], None, None, false).is_err());

    let repository = |branches: usize| WorktreeSurveyRepository {
        root: folder("C:/mall/mall-web"),
        common_directory: folder("C:/mall/mall-web/.git"),
        standing: Some(1),
        checkouts: vec![
            WorktreeSurveyCheckout {
                path: folder("C:/mall/mall-web"),
                branch: Some(branch("main")),
                linked: false,
                missing: false,
            },
            WorktreeSurveyCheckout {
                path: folder("C:/mall-worktrees/refunds/mall-web"),
                branch: None,
                linked: true,
                missing: true,
            },
        ],
        branches: (0..branches)
            .map(|index| WorktreeSurveyBranch {
                name: branch(&format!("topic/{index}")),
                local: index % 2 == 0,
                remote: (index % 2 == 1).then(|| branch("origin")),
                committed_at: index as u64,
            })
            .collect(),
        more_branches: true,
        has_base: true,
    };
    let survey = WorktreeSurvey {
        repositories: vec![repository(500), repository(1)],
    };
    let bytes = survey.encode().unwrap();
    let mut read = Vec::new();
    loop {
        let part = WorktreeJobPollOutcome::survey_part(&bytes, read.len() as u32);
        let message = result(WorktreeJobOutcome::Poll(part.clone()));
        assert_eq!(
            decode_message(&encode_message(&message).unwrap()).unwrap(),
            message
        );
        let WorktreeJobPollOutcome::SurveyPart { total, part } = part else {
            unreachable!()
        };
        assert_eq!(total as usize, bytes.len());
        if part.is_empty() {
            break;
        }
        read.extend(part);
    }
    assert_eq!(WorktreeSurvey::decode(&read).unwrap(), survey);
    for length in 0..600 {
        assert!(WorktreeSurvey::decode(&bytes[..length]).is_err());
    }
    let over = WorktreeSurvey {
        repositories: vec![repository(MAXIMUM_SURVEYED_BRANCHES), repository(1)],
    };
    assert!(over.encode().is_err());
    let mut outside = survey;
    outside.repositories[0].standing = Some(2);
    assert!(WorktreeSurvey::decode(&outside.encode().unwrap()).is_err());
}

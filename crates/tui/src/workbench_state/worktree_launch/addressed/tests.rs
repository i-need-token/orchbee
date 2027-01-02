use super::test_support::{captured, fixture, id, path, project, workspace};
use super::*;
use orchbee_workbench_protocol::{
    PanelNode, Presentation, PresentationBinding, TerminalId, TerminalPresentationId, WorkerId,
};

#[test]
fn workspace_uses_first_terminal_primary_instead_of_later_tab_or_child_agent() {
    let mut value = fixture();
    let PanelNode::Panel(found_panel) = &mut value.terminal_contexts[1].tabs[0].root else {
        unreachable!()
    };
    let Some(found_terminal) = found_panel.sole_terminal_mut() else {
        unreachable!()
    };
    let child_presentations = &mut found_terminal.child_presentations;
    child_presentations.push(Presentation {
        conversation_title: None,
        new_conversation: None,
        machine: None,
        custom_label: None,
        presentation_id: TerminalPresentationId::parse(&id(9001)).unwrap(),
        binding: Some(PresentationBinding {
            terminal_id: TerminalId::parse(&id(9002)).unwrap(),
            worker_id: WorkerId::parse(&id(1013)).unwrap(),
        }),
        label: "focused Agent".into(),
        launch_failure: None,
        agent_draft: None,
        agent_not_resumed: None,
        agent_start_failure: None,
        launch_program: None,
    });
    let source = captured(&value, 80);
    assert_eq!(source.member.as_ref().unwrap().tab.as_str(), id(1010));
    assert_eq!(
        source.member.as_ref().unwrap().presentation.as_str(),
        id(1012)
    );
    assert_eq!(
        source.primary.as_ref().unwrap().terminal_id().as_str(),
        id(1014)
    );
    assert_ne!(
        source.primary.as_ref().unwrap().terminal_id().as_str(),
        id(1024)
    );
    assert_ne!(
        source.primary.as_ref().unwrap().terminal_id().as_str(),
        id(9002)
    );
}

#[test]
fn an_answer_naming_the_workspace_directory_is_that_workspace_so_the_server_can_group_alongside_it()
{
    let mut value = fixture();
    // Ungrouped: the Server's Alongside placement then creates the Project at commit.
    for member in &mut value.navigation.workspaces {
        if member.workspace_id == workspace(80) {
            member.project_id = None;
        }
    }
    let source = captured(&value, 80);
    for answer in ["C:/first-repository", "c:\\First-Repository\\"] {
        assert_eq!(
            source.resolve(Some(&path(answer))),
            Some(WorktreeSource::Workspace {
                workspace_id: workspace(80)
            }),
            "{answer}"
        );
    }
    // Elsewhere Git runs where the Server says, and the Workspace stays the grouping owner.
    assert_eq!(
        source.resolve(Some(&path("C:/first-repository/nested"))),
        Some(WorktreeSource::WorkspaceDirectory {
            workspace_id: workspace(80),
            path: path("C:/first-repository/nested")
        })
    );
}

#[test]
fn source_scope_drift_retires_project_membership_directory_and_terminal_proof() {
    let value = fixture();
    let source = captured(&value, 80);
    for change in 0..4 {
        let mut next = value.clone();
        match change {
            0 => next.navigation.workspaces[1].project_id = Some(project(71)),
            1 => next.navigation.directories[0].path = path("C:/changed-source"),
            2 => {
                let PanelNode::Panel(found_panel) = &mut next.terminal_contexts[1].tabs[0].root
                else {
                    unreachable!()
                };
                let Some(found_terminal) = found_panel.sole_terminal_mut() else {
                    unreachable!()
                };
                let primary_presentation = &mut found_terminal.primary_presentation;
                primary_presentation.binding.as_mut().unwrap().terminal_id =
                    TerminalId::parse(&id(9900)).unwrap();
            }
            3 => next.terminal_contexts[1].tabs.reverse(),
            _ => unreachable!(),
        }
        assert!(
            !source.unchanged(&next),
            "source change {change} must retire old choices"
        );
    }
    let mut unrelated = value;
    unrelated.revision = orchbee_workbench_protocol::WorkbenchRevision::new(2);
    unrelated.navigation.projects[1].label = "unrelated group renamed".into();
    assert!(
        source.unchanged(&unrelated),
        "unrelated canonical change is not source drift"
    );
}

#[test]
fn a_workspace_reads_git_where_the_server_answers_and_survives_no_answer() {
    let mut value = fixture();
    let member = value
        .navigation
        .workspaces
        .iter_mut()
        .find(|member| member.workspace_id == workspace(80))
        .unwrap();
    member.automatic_label = true;
    member.terminal_directory = Some(path("C:/followed"));
    member.label = "followed".into();
    let source = captured(&value, 80);
    // The answer is newer than the directory the location line last followed.
    assert_eq!(
        source.resolve(Some(&path("C:/answered"))),
        Some(WorktreeSource::WorkspaceDirectory {
            workspace_id: workspace(80),
            path: path("C:/answered"),
        })
    );
    // Without an answer the Workspace's own directory is left, wherever the line says it stands.
    assert_eq!(
        source.resolve(None),
        Some(WorktreeSource::Workspace {
            workspace_id: workspace(80)
        })
    );

    let mut moved = value.clone();
    moved
        .navigation
        .workspaces
        .iter_mut()
        .find(|member| member.workspace_id == workspace(80))
        .unwrap()
        .terminal_directory = Some(path("C:/elsewhere"));
    assert!(!source.unchanged(&moved), "discovery asks again");
    assert!(source.current(&moved), "yet it is the same Workspace");
}

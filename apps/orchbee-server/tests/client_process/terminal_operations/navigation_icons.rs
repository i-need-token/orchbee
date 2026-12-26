//! The icons chosen for Projects and Workspaces, against this build's real Server process: what
//! one Client chooses is what another Client reads, and a choice the Server does not keep is
//! answered by name and changes nothing.

use super::tab_close::{current_command, snapshot, workbench_id};
use super::*;
use orchbee_workbench_protocol::{
    NavigationIconChoice, NavigationIconPicture, NavigationIconTarget, NavigationIconsAction,
    NavigationIconsFailure, NavigationIconsOutcome, NavigationIconsRequest, ProtocolVersion,
    SessionId, WorkbenchAction, WorkbenchCommandOutcome, WorkbenchLabel, WorkbenchNavigationIcons,
    WorkbenchRequest, WorkbenchResponse, WorkbenchWorkspaceId, read_workbench_response,
    write_workbench_request,
};

fn ask(
    client: &mut UnixStream,
    session: &SessionId,
    value: u128,
    action: NavigationIconsAction,
) -> TestResult<NavigationIconsOutcome> {
    write_workbench_request(
        client,
        &WorkbenchRequest::NavigationIcons(NavigationIconsRequest {
            protocol_version: ProtocolVersion,
            request_id: workbench_id(value)?,
            session_id: session.clone(),
            action,
        }),
    )?;
    let WorkbenchResponse::NavigationIcons(result) = read_workbench_response(client)? else {
        return Err("the answer belongs to another request".into());
    };
    Ok(result.outcome)
}

fn current(
    client: &mut UnixStream,
    session: &SessionId,
    value: u128,
) -> TestResult<WorkbenchNavigationIcons> {
    match ask(client, session, value, NavigationIconsAction::Current {})? {
        NavigationIconsOutcome::Current { icons } => Ok(icons),
        _ => Err("the Server did not answer the icons".into()),
    }
}

fn of_workspace(workspace_id: &WorkbenchWorkspaceId) -> NavigationIconTarget {
    NavigationIconTarget::Workspace {
        workspace_id: workspace_id.clone(),
    }
}

fn choose(target: NavigationIconTarget, choice: NavigationIconChoice) -> NavigationIconsAction {
    NavigationIconsAction::Choose {
        target,
        choice: Some(choice),
    }
}

#[test]
fn real_icon_choice_of_one_client_is_what_another_reads() -> TestResult {
    let server = RunningServer::start()?;
    let (mut first, _) = connect_bounded_client(server.client_endpoint())?;
    let (mut second, _) = connect_bounded_client(server.client_endpoint())?;
    // A Workspace needs no folder and no Worker to carry an icon.
    let (_, _, created) = current_command(&mut first, 0x100, |_| {
        Ok(WorkbenchAction::WorkspaceCreate {
            project_id: None,
            label: WorkbenchLabel::parse("Workspace")?,
        })
    })?;
    let WorkbenchCommandOutcome::WorkspaceCreated {
        workspace_id: workspace,
        ..
    } = created.outcome
    else {
        return Err("the Workspace was not created".into());
    };
    let session = snapshot(&mut first, 0x110)?.session_id.clone();
    assert!(current(&mut second, &session, 0x200)?.workspaces.is_empty());

    let choice = NavigationIconChoice {
        color: Some("#0f766e".to_owned()),
        picture: Some(NavigationIconPicture::Symbol {
            symbol: "rocket".to_owned(),
        }),
    };
    let NavigationIconsOutcome::Chosen { revision } = ask(
        &mut first,
        &session,
        0x201,
        choose(of_workspace(&workspace), choice.clone()),
    )?
    else {
        return Err("the Server did not take the choice".into());
    };
    let kept = current(&mut second, &session, 0x202)?;
    assert_eq!(kept.revision, revision);
    assert_eq!(
        kept.workspaces
            .iter()
            .map(|icon| (&icon.workspace_id, &icon.choice))
            .collect::<Vec<_>>(),
        [(&workspace, &choice)]
    );

    let unnamed = NavigationIconChoice {
        color: Some("teal".to_owned()),
        picture: None,
    };
    // Well-formed base64 of a picture larger than one icon may hold; no test prints it.
    let large = NavigationIconChoice {
        color: None,
        picture: Some(NavigationIconPicture::Image {
            source: format!("data:image/png;base64,{}", "A".repeat(240_000)),
        }),
    };
    let elsewhere = WorkbenchWorkspaceId::parse(&format!("{:032x}", 0x99))?;
    for (value, target, refused, reason) in [
        (
            0x210,
            of_workspace(&workspace),
            unnamed,
            NavigationIconsFailure::InvalidChoice,
        ),
        (
            0x211,
            of_workspace(&workspace),
            large,
            NavigationIconsFailure::ImageTooLarge,
        ),
        (
            0x212,
            of_workspace(&elsewhere),
            choice.clone(),
            NavigationIconsFailure::NotFound,
        ),
    ] {
        let outcome = ask(&mut second, &session, value, choose(target, refused))?;
        assert!(
            outcome == (NavigationIconsOutcome::Failed { reason }),
            "request {value:#x} was not refused by name"
        );
    }
    assert!(
        current(&mut first, &session, 0x220)? == kept,
        "a refused choice changed the icons"
    );
    Ok(())
}

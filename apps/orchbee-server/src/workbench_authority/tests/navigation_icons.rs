use super::*;
use orchbee_workbench_protocol::{
    MAXIMUM_NAVIGATION_ICON_IMAGE_BYTES, MAXIMUM_NAVIGATION_ICON_IMAGES_BYTES,
    NavigationIconChoice, NavigationIconPicture, NavigationIconTarget, NavigationIconsFailure,
    ProjectNavigationIcon, WorkbenchWorkspaceId, WorkspaceNavigationIcon,
};

fn apply(
    owner: &mut WorkbenchAuthority,
    grant: &WorkbenchGrant,
    id: u128,
    action: WorkbenchAction,
) -> WorkbenchCommandResult {
    let revision = owner.snapshot().revision.value();
    submit(owner, grant, command(id, revision, action))
}

fn workspace(
    owner: &mut WorkbenchAuthority,
    grant: &WorkbenchGrant,
    id: u128,
    project: Option<WorkbenchProjectId>,
) -> WorkbenchWorkspaceId {
    let result = apply(
        owner,
        grant,
        id,
        WorkbenchAction::WorkspaceCreate {
            project_id: project,
            label: WorkbenchLabel::parse("workspace").unwrap(),
        },
    );
    let WorkbenchCommandOutcome::WorkspaceCreated { workspace_id, .. } = result.outcome else {
        panic!("{result:?}")
    };
    workspace_id
}

fn of_workspace(workspace: &WorkbenchWorkspaceId) -> NavigationIconTarget {
    NavigationIconTarget::Workspace {
        workspace_id: workspace.clone(),
    }
}

fn of_project(project: &WorkbenchProjectId) -> NavigationIconTarget {
    NavigationIconTarget::Project {
        project_id: project.clone(),
    }
}

fn color(color: &str) -> NavigationIconChoice {
    NavigationIconChoice {
        color: Some(color.to_owned()),
        picture: None,
    }
}

/// A choice of a picture whose data decodes to `bytes` bytes.
fn picture(bytes: usize) -> NavigationIconChoice {
    let tail = match bytes % 3 {
        0 => "",
        1 => "AA==",
        _ => "AAA=",
    };
    NavigationIconChoice {
        color: None,
        picture: Some(NavigationIconPicture::Image {
            source: format!("data:image/png;base64,{}{tail}", "AAAA".repeat(bytes / 3)),
        }),
    }
}

/// The Workspaces that have a choice, and the Projects that have one.
fn chosen(owner: &WorkbenchAuthority) -> (Vec<WorkbenchWorkspaceId>, Vec<WorkbenchProjectId>) {
    let icons = owner.navigation_icons();
    (
        icons
            .workspaces
            .into_iter()
            .map(|row| row.workspace_id)
            .collect(),
        icons
            .projects
            .into_iter()
            .map(|row| row.project_id)
            .collect(),
    )
}

/// A choice belongs to the identity of its Project or Workspace: it stays with a Workspace that
/// moves between Projects, and goes when its Project or its Workspace does.
#[test]
fn a_choice_stays_with_a_moved_workspace_and_goes_with_its_project_or_workspace() {
    let (mut owner, grant) = empty_authority();
    let first = project_id(&apply(&mut owner, &grant, 1, create("first")));
    let second = project_id(&apply(&mut owner, &grant, 2, create("second")));
    let moved = workspace(&mut owner, &grant, 3, Some(first.clone()));
    let closed = workspace(&mut owner, &grant, 4, None);
    let workbench = owner.snapshot().revision.value();
    for (target, choice) in [
        (of_project(&first), color("#0f766e")),
        (of_workspace(&moved), color("#3b82f6")),
        (of_workspace(&closed), color("#b91c1c")),
    ] {
        owner.choose_navigation_icon(&target, Some(choice)).unwrap();
    }
    assert_eq!(
        owner.snapshot().revision.value(),
        workbench,
        "a choice never moves the Workbench revision"
    );

    let result = apply(
        &mut owner,
        &grant,
        5,
        WorkbenchAction::WorkspaceSetProject {
            workspace_id: moved.clone(),
            project_id: Some(second),
        },
    );
    assert!(matches!(
        result.outcome,
        WorkbenchCommandOutcome::WorkspaceProjectChanged { .. }
    ));
    assert!(!owner.settle_navigation_icons());
    let mut workspaces = vec![moved.clone(), closed.clone()];
    workspaces.sort();
    assert_eq!(chosen(&owner), (workspaces, vec![first.clone()]));

    let before = owner.navigation_icons_revision();
    let result = apply(
        &mut owner,
        &grant,
        6,
        WorkbenchAction::ProjectDissolve { project_id: first },
    );
    assert!(matches!(
        result.outcome,
        WorkbenchCommandOutcome::ProjectDissolved { .. }
    ));
    assert!(owner.settle_navigation_icons());
    assert!(
        !owner.settle_navigation_icons(),
        "one settle for a revision"
    );
    assert!(owner.navigation_icons_revision() > before);
    assert!(chosen(&owner).1.is_empty());

    // The Session as it stands once `closed` and its terminal context are gone.
    let mut without = owner.snapshot().clone();
    let context = without
        .navigation
        .workspace(&closed)
        .unwrap()
        .terminal_context_id
        .clone();
    without
        .navigation
        .workspaces
        .retain(|workspace| workspace.workspace_id != closed);
    without
        .navigation
        .workspace_order
        .retain(|workspace| *workspace != closed);
    without
        .terminal_contexts
        .retain(|kept| kept.terminal_context_id != context);
    without.revision = WorkbenchRevision::new(without.revision.value() + 1);
    owner.projection = WorkbenchProjectionStore::load(
        &serialize_document(&WorkbenchProtocolDocument::Snapshot(without)).unwrap(),
    )
    .unwrap();
    assert!(owner.settle_navigation_icons());
    assert_eq!(chosen(&owner), (vec![moved], Vec::new()));
}

/// A choice the Server does not keep is refused by name and changes nothing; only pictures count
/// against the Session's bound, and the picture a choice replaces does not.
#[test]
fn a_refused_choice_names_why_and_changes_nothing() {
    let (mut owner, grant) = empty_authority();
    let full = MAXIMUM_NAVIGATION_ICON_IMAGES_BYTES / MAXIMUM_NAVIGATION_ICON_IMAGE_BYTES;
    let workspaces: Vec<_> = (0..=u128::try_from(full).unwrap())
        .map(|index| workspace(&mut owner, &grant, 10 + index, None))
        .collect();
    let (last, filled) = workspaces.split_last().unwrap();
    for workspace in filled {
        owner
            .choose_navigation_icon(
                &of_workspace(workspace),
                Some(picture(MAXIMUM_NAVIGATION_ICON_IMAGE_BYTES)),
            )
            .unwrap();
    }
    let held = owner.navigation_icons();
    let unknown = WorkbenchWorkspaceId::parse(&identity(9_000)).unwrap();
    let refusals = [
        (
            of_workspace(&unknown),
            color("#3b82f6"),
            NavigationIconsFailure::NotFound,
        ),
        (
            of_workspace(last),
            color("#3B82F6"),
            NavigationIconsFailure::InvalidChoice,
        ),
        (
            of_workspace(last),
            NavigationIconChoice {
                color: None,
                picture: Some(NavigationIconPicture::Image {
                    source: "data:image/svg+xml;base64,PHN2Zy8+".to_owned(),
                }),
            },
            NavigationIconsFailure::InvalidChoice,
        ),
        (
            of_workspace(last),
            picture(MAXIMUM_NAVIGATION_ICON_IMAGE_BYTES + 1),
            NavigationIconsFailure::ImageTooLarge,
        ),
        (of_workspace(last), picture(1), NavigationIconsFailure::Full),
    ];
    for (target, choice, refusal) in refusals {
        assert_eq!(
            owner.choose_navigation_icon(&target, Some(choice)),
            Err(refusal)
        );
        assert_eq!(owner.navigation_icons(), held, "{refusal:?}");
    }

    // A full Session still takes a color, a picture in place of one it holds, and a removal.
    owner
        .choose_navigation_icon(&of_workspace(last), Some(color("#3b82f6")))
        .unwrap();
    let replaced = &filled[0];
    owner
        .choose_navigation_icon(&of_workspace(replaced), Some(picture(1)))
        .unwrap();
    let revision = owner.navigation_icons_revision();
    assert_eq!(
        owner.choose_navigation_icon(&of_workspace(replaced), Some(picture(1))),
        Ok(WorkbenchRevision::new(revision)),
        "the same choice again changes nothing"
    );
    for removal in [None, Some(NavigationIconChoice::default())] {
        owner
            .choose_navigation_icon(&of_workspace(replaced), Some(picture(1)))
            .unwrap();
        owner
            .choose_navigation_icon(&of_workspace(replaced), removal)
            .unwrap();
        assert!(!chosen(&owner).0.contains(replaced));
    }
    assert!(owner.navigation_icons().validate().is_ok());
}

/// What a record kept comes back only as far as the Server keeps it now.
#[test]
fn restored_choices_keep_only_what_the_server_keeps_now() {
    let (mut owner, grant) = empty_authority();
    let project = project_id(&apply(&mut owner, &grant, 1, create("project")));
    let kept = workspace(&mut owner, &grant, 2, Some(project.clone()));
    let refused = workspace(&mut owner, &grant, 3, None);
    let gone = WorkbenchWorkspaceId::parse(&identity(9_000)).unwrap();
    let row = |workspace: &WorkbenchWorkspaceId, choice| WorkspaceNavigationIcon {
        workspace_id: workspace.clone(),
        choice,
    };
    let projects = vec![ProjectNavigationIcon {
        project_id: project.clone(),
        choice: color("#0f766e"),
    }];
    assert!(owner.restore_navigation_icons(projects.clone(), vec![row(&kept, color("#3b82f6"))]));
    assert!(!owner.restore_navigation_icons(
        projects,
        vec![
            row(&kept, picture(3)),
            row(&refused, color("red")),
            row(&gone, color("#3b82f6")),
        ],
    ));
    assert_eq!(chosen(&owner), (vec![kept], vec![project]));
    assert!(owner.navigation_icons().validate().is_ok());
}

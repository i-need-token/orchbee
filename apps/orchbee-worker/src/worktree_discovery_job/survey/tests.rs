use super::super::{
    JobId, JobOutcome, PollOutcome, StartOutcome, WorktreeDiscoverySlot, tests::Scratch,
};
use super::*;
use std::{fs, thread};

fn survey(
    scratch: &Scratch,
    own: &[&str],
    others: &[&str],
    like: Option<&str>,
    base: Option<&str>,
) -> Vec<WorktreeSurveyRepository> {
    let folders = |names: &[&str]| {
        names
            .iter()
            .map(|name| AbsoluteCwd::new(scratch.path(name).to_str().unwrap()).unwrap())
            .collect()
    };
    let text = |value: &str| GitReference::new(value).unwrap();
    let scope = WorktreeSurveyScope::new(
        folders(own),
        folders(others),
        like.map(text),
        base.map(text),
        false,
    )
    .unwrap();
    let slot = WorktreeDiscoverySlot::new();
    let job = JobId([1; 16]);
    assert_eq!(slot.start_survey(job, scope), StartOutcome::Accepted);
    loop {
        match slot.poll(job) {
            PollOutcome::Pending => thread::sleep(Duration::from_millis(10)),
            PollOutcome::Completed(JobOutcome::SurveyCompleted(bytes)) => {
                return WorktreeSurvey::decode(&bytes).unwrap().repositories;
            }
            other => panic!("{other:?}"),
        }
    }
}

fn names(repositories: &[WorktreeSurveyRepository]) -> Vec<(&str, bool)> {
    repositories
        .iter()
        .map(|one| {
            let name = one.root.as_str().rsplit('/').next().unwrap();
            (name, one.standing.is_some())
        })
        .collect()
}

#[test]
fn the_folder_one_stands_in_names_its_repositories_first() {
    let scratch = Scratch::new();
    for name in ["mall/web", "mall/api", "notes"] {
        scratch.repository(name);
    }
    fs::create_dir(scratch.path("mall/docs")).unwrap();
    // The folder that holds both, and one of them while the Workspace's folder holds both.
    let both = survey(&scratch, &["mall"], &["notes", "mall/web"], None, None);
    assert_eq!(
        names(&both),
        [("api", true), ("web", true), ("notes", false)]
    );
    let one = survey(&scratch, &["mall/web", "mall"], &[], None, None);
    assert_eq!(names(&one), [("web", true), ("api", false)]);
    // A terminal that left for a folder outside Git stands in neither of them any more.
    let away = survey(&scratch, &["mall/docs", "mall"], &["notes"], None, None);
    assert_eq!(
        names(&away),
        [("api", false), ("web", false), ("notes", false)]
    );
    // A folder in no repository that holds none is none, and so is one that is gone.
    assert_eq!(
        survey(&scratch, &["mall/docs", "gone"], &[], None, None),
        []
    );

    // Of several checkouts of a repository the main one counts, and a folder that only collects its
    // worktrees is in none of them.
    for name in ["mall/a-fix", "kept/one", "kept/two"] {
        let path = format!("../../{name}");
        scratch.git("mall/web", &["worktree", "add", "--detach", &path]);
    }
    let beside = survey(&scratch, &["mall"], &[], None, None);
    assert_eq!(names(&beside), [("api", true), ("web", true)]);
    assert_eq!(beside[1].standing, Some(0));
    let kept = survey(&scratch, &["kept"], &[], None, None);
    assert_eq!(names(&kept), [("web", false)]);

    // The worktrees of one feature count before the one a terminal is in.
    scratch.git(
        "mall/web",
        &["worktree", "add", "-b", "refunds", "../../refunds/web"],
    );
    scratch.git(
        "mall/api",
        &["worktree", "add", "-b", "refunds", "../../refunds/api"],
    );
    let set = survey(&scratch, &["refunds/web", "refunds"], &[], None, None);
    assert_eq!(names(&set), [("api", true), ("web", true)]);
    for repository in &set {
        let standing = &repository.checkouts[usize::from(repository.standing.unwrap())];
        assert!(standing.linked && !standing.missing);
        assert_eq!(standing.branch.as_ref().unwrap().as_str(), "refunds");
    }
    fs::remove_dir_all(scratch.path("refunds/web")).unwrap();
    let left = survey(&scratch, &["mall/web"], &[], None, None);
    assert!(left[0].checkouts.iter().any(|checkout| checkout.missing));
}

#[test]
fn a_branch_and_the_remote_s_of_its_name_are_one_and_the_newest_come_first() {
    let scratch = Scratch::new();
    scratch.repository("web");
    scratch.git("web", &["branch", "both"]);
    scratch.git("web", &["switch", "--create", "Feature/Remote"]);
    scratch.commit("web", 4_000_000_000);
    scratch.git("web", &["clone", "--bare", ".", "../web.git"]);
    scratch.git("web", &["switch", "main"]);
    scratch.git("web", &["branch", "-D", "Feature/Remote"]);
    scratch.git("web", &["remote", "add", "origin", "../web.git"]);
    scratch.git("web", &["fetch", "origin"]);
    scratch.git("web", &["remote", "set-head", "origin", "main"]);
    let branches = |like| {
        let found = survey(&scratch, &["web"], &[], like, None).remove(0);
        assert!(!found.more_branches);
        found
            .branches
            .into_iter()
            .map(|branch| {
                (
                    branch.name.as_str().to_owned(),
                    branch.local,
                    branch.remote.map(|remote| remote.as_str().to_owned()),
                )
            })
            .collect::<Vec<_>>()
    };
    let origin = || Some("origin".to_owned());
    assert_eq!(
        branches(None),
        [
            ("Feature/Remote".to_owned(), false, origin()),
            ("both".to_owned(), true, origin()),
            ("main".to_owned(), true, origin()),
        ]
    );
    assert_eq!(branches(Some("re/rem"))[0].0, "Feature/Remote");
    assert_eq!(branches(Some("nothing")), []);
    let has_base = |base| survey(&scratch, &["web"], &[], None, Some(base))[0].has_base;
    assert!(has_base("both") && !has_base("develop"));
}

#[test]
fn a_repository_with_few_branches_keeps_them_all_beside_one_with_many() {
    let repository = |count: usize| WorktreeSurveyRepository {
        root: AbsoluteCwd::new("C:/r").unwrap(),
        common_directory: AbsoluteCwd::new("C:/r/.git").unwrap(),
        standing: None,
        checkouts: Vec::new(),
        branches: (0..count)
            .map(|index| WorktreeSurveyBranch {
                name: GitReference::new(&format!("{index}{}", "x".repeat(600))).unwrap(),
                local: true,
                remote: None,
                committed_at: 0,
            })
            .collect(),
        more_branches: false,
        has_base: false,
    };
    let bytes = encode(vec![repository(5000), repository(3)]).unwrap();
    let kept = WorktreeSurvey::decode(&bytes).unwrap().repositories;
    assert!(kept[0].more_branches && kept[0].branches.len() > 200);
    assert!(!kept[1].more_branches && kept[1].branches.len() == 3);
}

//! The words of `repository list`, and of what stops a command from reading the repositories in
//! reach or from taking one it was told.

use super::{
    CliText, HelpDetails,
    escape::{escape, quoted},
};
use crate::{
    cli_outcome::Failure, invocation::handles, localization::Locale, native_path::display,
};
use orchbee_workbench_protocol::{SurveyedCheckout, SurveyedRepository};
use serde_json::Value;

/// How many of a repository's newest branches the text names where no `--match` asked for some.
const NEWEST_BRANCHES: usize = 10;
/// How many repositories a refusal names.
const NAMED: usize = 8;

impl CliText {
    pub(super) const fn cli_repository_help(self) -> HelpDetails {
        match self.locale {
            Locale::EnUs => HelpDetails::new(
                "orchbee repository list [--workspace <target>|--cwd <path>] [--match <text>] [--trust-repository] [--client <id>] [--format text|json]",
                "List the Git repositories in reach: those the source's folder is in or holds one level below it, then those the other Workspaces of its Project stand in, at most 16. Each shows the base a new branch starts at, its checkouts with the Workspaces in them, and its newest branches. worktree create --repository takes a repository by the name shown here.\n--match lists only the branches whose name holds the text, whatever its case, also older ones. A branch that only a remote has is listed with that remote, as of the last fetch.\nThe source is the one worktree list takes: --workspace, --cwd or the Panel of --client, else the caller's Panel, the only current Client, or the current folder. --trust-repository trusts the repositories for this read only.\nThe read changes nothing, fetches nothing and does not start a Session. It takes at most 12 seconds. JSON emits orchbee.repository.list v1 with every branch the Session gave.",
            ),
            Locale::ZhCn => HelpDetails::new(
                "orchbee repository list [--workspace <target>|--cwd <路径>] [--match <文本>] [--trust-repository] [--client <id>] [--format text|json]",
                "列出当前能用到的 Git 仓库：先是来源文件夹所在的仓库或其下一级的仓库，再是同一项目中其他工作区所在的仓库，最多 16 个。每个仓库会写明新分支的起点、各个检出及其中的工作区，以及最新的分支。worktree create --repository 用这里显示的名字指定仓库。\n--match 只列出名字包含该文本的分支（不分大小写），包括较旧的。只有远端才有的分支会注明是哪个远端，以上次 fetch 为准。\n来源与 worktree list 相同：--workspace、--cwd 或 --client 的面板；都没有时，依次为调用者所在的面板、唯一的当前客户端、当前文件夹。--trust-repository 只在本次读取中信任这些仓库。\n此命令不改动任何内容，不会 fetch，也不会启动会话，最多用时 12 秒。JSON 输出 orchbee.repository.list v1，包含会话给出的所有分支。",
            ),
        }
    }

    /// The repositories in reach; `matched` is the text their branches were narrowed by.
    pub(crate) fn cli_repositories(
        self,
        repositories: &[SurveyedRepository],
        matched: Option<&str>,
    ) -> String {
        if repositories.is_empty() {
            return match self.locale {
                Locale::EnUs => "No Git repository in reach.\n",
                Locale::ZhCn => "这里没有能用到的 Git 仓库。\n",
            }
            .to_owned();
        }
        let blocks: Vec<_> = repositories
            .iter()
            .map(|repository| self.repository(repository, matched))
            .collect();
        blocks.join("\n")
    }

    fn repository(self, repository: &SurveyedRepository, matched: Option<&str>) -> String {
        let word = |en, zh| match self.locale {
            Locale::EnUs => en,
            Locale::ZhCn => zh,
        };
        let mut text = format!(
            "{}  {}\n  {}: {}\n  {}:\n",
            escape(&repository.name),
            display(repository.root.as_str()),
            word("Base of a new branch", "新分支的起点"),
            escape(repository.base.as_str()),
            word("Checkouts", "检出"),
        );
        for checkout in &repository.checkouts {
            text.push_str(&self.surveyed_checkout(checkout));
        }
        let shown = match matched {
            Some(_) => repository.branches.len(),
            None => NEWEST_BRANCHES.min(repository.branches.len()),
        };
        text.push_str(&match (matched, shown) {
            (Some(matched), 0) => match self.locale {
                Locale::EnUs => format!("  No branch holds {}\n", quoted(matched)),
                Locale::ZhCn => format!("  没有名字包含 {} 的分支\n", quoted(matched)),
            },
            (None, 0) => format!("  {}\n", word("No branches", "没有分支")),
            _ => format!("  {}:\n", word("Newest branches", "最新的分支")),
        });
        for branch in &repository.branches[..shown] {
            let only_remote = branch.remote.as_ref().filter(|_| !branch.local);
            text.push_str(&match only_remote {
                Some(remote) => format!(
                    "    {}  [{}]\n",
                    escape(branch.name.as_str()),
                    escape(remote.as_str())
                ),
                None => format!("    {}\n", escape(branch.name.as_str())),
            });
        }
        let more = repository.more_branches || shown < repository.branches.len();
        if more && shown > 0 {
            text.push_str(match (self.locale, matched) {
                (Locale::EnUs, None) => "    …  --match <text> finds the others\n",
                (Locale::ZhCn, None) => "    …  用 --match <文本> 查找其他分支\n",
                (Locale::EnUs, Some(_)) => "    …  a longer --match finds the others\n",
                (Locale::ZhCn, Some(_)) => "    …  用更长的 --match 查找其他分支\n",
            });
        }
        text
    }

    fn surveyed_checkout(self, checkout: &SurveyedCheckout) -> String {
        let word = |en, zh| match self.locale {
            Locale::EnUs => en,
            Locale::ZhCn => zh,
        };
        let kind = match (checkout.linked, checkout.missing) {
            (_, true) => word("folder gone", "文件夹已不在"),
            (true, _) => word("linked", "关联检出"),
            (false, _) => word("main", "主检出"),
        };
        let branch = checkout.branch.as_ref().map_or_else(
            || word("detached HEAD", "分离 HEAD").to_owned(),
            |branch| escape(branch.as_str()),
        );
        let mut text = format!(
            "    {}  [{kind}]  {branch}\n",
            display(checkout.path.as_str())
        );
        for workspace in &checkout.workspaces {
            text.push_str(&format!(
                "      {}: {} ({})\n",
                word("Workspace", "工作区"),
                escape(workspace.label.as_str()),
                handles::workspace(workspace.workspace_id.as_str()),
            ));
        }
        text
    }

    /// What stopped a command from reading the repositories in reach, or from taking one it names.
    pub(super) fn cli_repositories_failure(self, failure: &Failure) -> String {
        let detail = |name: &str| failure.details.as_ref().and_then(|all| all.get(name));
        let text = |name: &str| detail(name).and_then(Value::as_str).unwrap_or_default();
        let known = |member: &str| {
            let known: Vec<_> = detail("candidates")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
                .filter_map(|candidate| candidate[member].as_str())
                .collect();
            let more = if known.len() > NAMED { ", …" } else { "" };
            let named = known.iter().take(NAMED).map(|value| match member {
                "root" => display(value),
                _ => escape(value),
            });
            format!("{}{more}", named.collect::<Vec<_>>().join(", "))
        };
        let message = match (self.locale, text("reason")) {
            (Locale::EnUs, "repository-not-found") => {
                let (name, known) = (quoted(text("repository")), known("name"));
                let known = match known.as_str() {
                    "" => "There is none in reach.".to_owned(),
                    known => format!("In reach: {known}."),
                };
                return format!(
                    "No repository in reach is named {name}. {known} A folder in another repository can be given as a path, such as ./folder. Run 'orchbee repository list' to see them. Nothing was made.\n"
                );
            }
            (Locale::ZhCn, "repository-not-found") => {
                let (name, known) = (quoted(text("repository")), known("name"));
                let known = match known.as_str() {
                    "" => "这里没有能用到的仓库。".to_owned(),
                    known => format!("能用到的有：{known}。"),
                };
                return format!(
                    "没有名为 {name} 的仓库。{known}其他仓库可以用其中文件夹的路径指定，例如 ./folder。运行 'orchbee repository list' 查看。未创建任何内容。\n"
                );
            }
            (Locale::EnUs, "repository-ambiguous") => {
                let (name, known) = (quoted(text("repository")), known("root"));
                return format!(
                    "More than one repository in reach is named {name}: {known}. Give the folder of the one you mean instead. Nothing was made.\n"
                );
            }
            (Locale::ZhCn, "repository-ambiguous") => {
                let (name, known) = (quoted(text("repository")), known("root"));
                return format!(
                    "有多个仓库都名为 {name}：{known}。请改用其中一个的文件夹路径。未创建任何内容。\n"
                );
            }
            (Locale::EnUs, "no-worktree") => {
                "This Workspace has no worktree that another repository's could join. To start one piece of work in several repositories, run 'orchbee worktree create' with --branch and a --repository for each. Nothing was made.\n"
            }
            (Locale::ZhCn, "no-worktree") => {
                "此工作区没有 worktree，其他仓库的 worktree 无处加入。要在多个仓库中开始同一项工作，请运行 'orchbee worktree create'，加上 --branch，并为每个仓库加一个 --repository。未创建任何内容。\n"
            }
            (Locale::EnUs, "no-shared-folder") => {
                "This Workspace's worktree lies in a folder that other repositories' worktrees can't share. To start one piece of work in several repositories, run 'orchbee worktree create' with --branch and a --repository for each. Nothing was made.\n"
            }
            (Locale::ZhCn, "no-shared-folder") => {
                "此工作区的 worktree 所在的文件夹不能再放入其他仓库的 worktree。要在多个仓库中开始同一项工作，请运行 'orchbee worktree create'，加上 --branch，并为每个仓库加一个 --repository。未创建任何内容。\n"
            }
            (Locale::EnUs, "no-shared-branch") => {
                "The worktrees of this Workspace are not all on one branch, so there is none for another repository's to take. Nothing was made.\n"
            }
            (Locale::ZhCn, "no-shared-branch") => {
                "此工作区的 worktree 不在同一个分支上，无法确定新加入的 worktree 用哪个分支。未创建任何内容。\n"
            }
            (Locale::EnUs, "too-many-repositories") => {
                "A Workspace has worktrees of at most 16 repositories. Nothing was made.\n"
            }
            (Locale::ZhCn, "too-many-repositories") => {
                "一个工作区最多有 16 个仓库的 worktree。未创建任何内容。\n"
            }
            (Locale::EnUs, "source-not-found") => {
                "The Workspace or folder to start from is gone. Nothing was applied.\n"
            }
            (Locale::ZhCn, "source-not-found") => "来源工作区或文件夹已不在。未应用任何修改。\n",
            (Locale::EnUs, "source-changed") => {
                "The Workspace moved while its repositories were read. Nothing was applied; run the command again.\n"
            }
            (Locale::ZhCn, "source-changed") => {
                "读取仓库时工作区的位置发生了变化。未应用任何修改；请重新运行命令。\n"
            }
            (Locale::EnUs, "read-denied") => {
                "The Session refused to read the repositories. Nothing was applied.\n"
            }
            (Locale::ZhCn, "read-denied") => "会话拒绝读取仓库。未应用任何修改。\n",
            (Locale::EnUs, "read-unavailable") => {
                "The repositories can't be read: the folder is on another machine, or this one is busy. Nothing was applied.\n"
            }
            (Locale::ZhCn, "read-unavailable") => {
                "无法读取仓库：文件夹在另一台机器上，或者本机正忙。未应用任何修改。\n"
            }
            (Locale::EnUs, "read-timeout") => {
                "Reading the repositories took too long. Nothing was applied; run the command again.\n"
            }
            (Locale::ZhCn, "read-timeout") => {
                "读取仓库用时过长。未应用任何修改；请重新运行命令。\n"
            }
            (Locale::EnUs, "answer-invalid") => {
                "The Session's answer about the repositories could not be read. Nothing was applied.\n"
            }
            (Locale::ZhCn, "answer-invalid") => "无法读懂会话对仓库的答复。未应用任何修改。\n",
            (Locale::EnUs, _) => {
                "The connection to the Session was lost while the repositories were read. Nothing was applied.\n"
            }
            (Locale::ZhCn, _) => "读取仓库时与会话的连接中断。未应用任何修改。\n",
        };
        message.to_owned()
    }
}

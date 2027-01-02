//! Localized worktree operations, query failures, and command help; does not inspect or mutate checkouts.

use super::{failure_list_command, failure_target};
use crate::cli_outcome::Failure;
use crate::native_path;
use crate::{cli_text::escape::escape, invocation::CommandPath, localization::Locale};
use orchbee_workbench_protocol::{WorkbenchWorkspaceId, WorktreeReference};
use serde_json::Value;

mod members;
mod refused;

/// What an invocation is about, for a failure that does not repeat it.
pub(crate) enum WorktreeSubject {
    Create(WorktreeReference),
    /// The branch of the Workspace that takes more repositories, which also gives the folder.
    Join(WorktreeReference),
    Open(WorktreeReference),
    /// A removal by folder, with the Workspace that has the folder after all.
    Folder(Option<WorkbenchWorkspaceId>),
}

impl super::CliText {
    /// `subject` is what this invocation is about, where it knows that.
    pub(crate) fn cli_worktree_result(
        self,
        result: &Value,
        subject: Option<&WorktreeSubject>,
    ) -> String {
        let id = result["operationId"].as_str().expect("operation identity");
        let observation = &result["observation"];
        let reply = &observation["reply"];
        let outcome = &reply["outcome"];
        let status = &outcome["status"];
        let state = status["kind"]
            .as_str()
            .or_else(|| outcome["kind"].as_str())
            .unwrap_or_else(|| observation["kind"].as_str().expect("observation kind"));
        let members = status["members"].as_array().map_or(0, Vec::len);
        let label = match (self.locale, state) {
            (Locale::EnUs, "pending") => "In progress",
            (Locale::ZhCn, "pending") => "进行中",
            (Locale::EnUs, "opened") => "Workspace associated",
            (Locale::ZhCn, "opened") => "已关联工作区",
            (Locale::EnUs, "removed") if members > 1 => "Worktrees removed",
            (Locale::EnUs, "removed") => "Worktree removed",
            (Locale::ZhCn, "removed") => "已移除 worktree",
            (Locale::EnUs, "deleted") if members > 1 => "Worktrees deleted",
            (Locale::EnUs, "deleted") => "Worktree deleted",
            (Locale::ZhCn, "deleted") => "已删除 worktree",
            (Locale::EnUs, "failed") => "Operation failed",
            (Locale::ZhCn, "failed") => "操作失败",
            (Locale::EnUs, "not-found") => "Operation not recorded",
            (Locale::ZhCn, "not-found") => "未找到操作记录",
            (Locale::EnUs, "conflict") => "Operation identity or attempt conflict",
            (Locale::ZhCn, "conflict") => "操作标识或尝试序号冲突",
            (Locale::EnUs, "denied") => "Permission denied",
            (Locale::ZhCn, "denied") => "权限不足",
            (Locale::EnUs, "unknown") => "Submission outcome unknown",
            (Locale::ZhCn, "unknown") => "提交结果不确定",
            (Locale::EnUs, _) => "Unavailable",
            (Locale::ZhCn, _) => "不可用",
        };
        let orchbee = super::orchbee_here();
        let mut text = format!("{label}\n");
        if status["reason"]["kind"] == "launch-request-too-large"
            || status["progress"]["restoration"]["failure"]["kind"] == "launch-request-too-large"
        {
            text.push_str(self.locale.launch_request_too_large());
            text.push('\n');
        }
        let workspace = status["workspaceId"]
            .as_str()
            .or_else(|| status["progress"]["workspace"]["workspaceId"].as_str())
            .map(crate::invocation::handles::workspace);
        let count = &status["progress"]["files"];
        let files =
            count["done"]
                .as_u64()
                .zip(count["total"].as_u64())
                .map(|(done, total)| match (self.locale, &status["phase"]) {
                    (Locale::EnUs, phase) if phase == "removing" => {
                        format!("{done} of {total} deleted")
                    }
                    (Locale::ZhCn, phase) if phase == "removing" => {
                        format!("已删除 {done}/{total}")
                    }
                    (Locale::EnUs, _) => format!("{done} of {total} checked out"),
                    (Locale::ZhCn, _) => format!("已检出 {done}/{total}"),
                });
        // The checkout of several is only the first of them; each is listed below.
        let path = status["path"]
            .as_str()
            .or_else(|| status["checkout"]["path"].as_str().filter(|_| members == 0))
            .or_else(|| status["progress"]["path"].as_str());
        let token = |value: &Value| value.as_str().map(escape);
        let fields = [
            ("Operation", "操作", Some(escape(id))),
            ("Phase", "阶段", token(&status["phase"])),
            (
                "Repository",
                "仓库",
                token(&status["progress"]["repository"]),
            ),
            ("Files", "文件", files),
            ("Workspace", "Workspace", workspace.clone()),
            (
                "Workspace state",
                "工作区状态",
                token(&status["progress"]["workspace"]["kind"]),
            ),
            ("Path", "路径", path.map(native_path::display)),
            (
                "Branch",
                "分支",
                token(&status["checkout"]["branch"])
                    .or_else(|| token(&status["progress"]["checkout"]["branch"])),
            ),
            (
                "Git effect",
                "Git 影响",
                token(&status["progress"]["gitEffect"]),
            ),
            (
                "Branch deletion",
                "分支删除",
                token(&status["branch"]["kind"]),
            ),
            (
                "Terminal",
                "终端",
                token(&status["terminalOutcome"]["kind"]),
            ),
            (
                "Reason",
                "原因",
                token(&status["reason"]["error"])
                    .or_else(|| token(&status["reason"]["kind"]))
                    .or_else(|| token(&outcome["reason"]))
                    .or_else(|| token(&observation["reason"])),
            ),
        ];
        for (en, zh, value) in fields {
            if let Some(value) = value {
                text.push_str(&format!(
                    "{}: {value}\n",
                    if self.locale == Locale::EnUs { en } else { zh },
                ));
            }
        }
        text.push_str(&self.worktree_members(status, &result["keptBranches"]));
        let restoration = &status["progress"]["restoration"];
        if let Some(total) = restoration["total"].as_u64() {
            let attempted = restoration["attempted"].as_u64().expect("attempted shells");
            let started = restoration["started"].as_u64().expect("started shells");
            let failed = restoration["failed"].as_u64().expect("failed shells");
            let unknown = restoration["unknown"].as_u64().expect("unknown shells");
            let pending = attempted - started - failed - unknown;
            text.push_str(&match self.locale {
                Locale::EnUs => format!("Shell restoration: {started}/{total} started; {failed} failed; {unknown} unknown; {pending} pending; {} unattempted\n", total - attempted),
                Locale::ZhCn => format!("shell 恢复：已启动 {started}/{total}；失败 {failed}；未知 {unknown}；进行中 {pending}；未尝试 {}\n", total - attempted),
            });
            if let Some(reason) = restoration["failure"]["error"]
                .as_str()
                .or_else(|| restoration["failure"]["kind"].as_str())
            {
                text.push_str(&format!(
                    "{}: {}\n",
                    if self.locale == Locale::EnUs {
                        "Restoration failure"
                    } else {
                        "恢复失败"
                    },
                    escape(reason)
                ));
            }
        }
        for source in [&status["reason"], &status["branch"]] {
            if let Some(said) = git_diagnostics(source) {
                text.push_str(&format!("{said}\n"));
            }
        }
        if let Some(wait) = result["wait"].as_str() {
            text.push_str(match (self.locale, wait) {
                (Locale::EnUs, "detached") => "The Server continues in the background.\n",
                (Locale::ZhCn, "detached") => "Server 将继续在后台执行。\n",
                (Locale::EnUs, "cancelled") => {
                    "Waiting cancelled. An accepted operation continues on the Server.\n"
                }
                (Locale::ZhCn, "cancelled") => "已取消等待；Server 继续执行已接受的操作。\n",
                (Locale::EnUs, "timed-out") => {
                    "Waiting timed out. An accepted operation continues on the Server.\n"
                }
                (Locale::ZhCn, "timed-out") => "等待超时；Server 继续执行已接受的操作。\n",
                (Locale::EnUs, "observation-failed") => {
                    "Observation failed. The last known operation state is retained.\n"
                }
                (Locale::ZhCn, "observation-failed") => "观测失败；保留最近已知的操作状态。\n",
                (Locale::EnUs, _) => {
                    "Connection lost. The last observed state is retained below.\n"
                }
                (Locale::ZhCn, _) => "连接中断；保留最近观察到的状态。\n",
            });
        }
        if state == "pending" || state == "unknown" || result["wait"].is_string() {
            text.push_str(&format!("{orchbee} operation status {id}\n"));
        }
        let refused = self.worktree_refused(status, subject);
        text.push_str(&refused);
        let in_use = status["reason"]["kind"] == "file-in-use";
        if in_use {
            // A create or open that failed has no Workspace yet.
            let removing =
                workspace.is_some() || matches!(subject, Some(WorktreeSubject::Folder(_)));
            text.push_str(&self.worktree_file_in_use(&status["reason"], removing));
        }
        // What a refusal asks for is another command, or something to change first.
        if status["resumable"] == true
            && refused.is_empty()
            && let Some(attempt) = outcome["attempt"].as_u64()
        {
            text.push_str(&format!(
                "{orchbee} operation resume {id} --generation {attempt} --confirm\n"
            ));
        }
        if in_use && let Some(workspace) = &workspace {
            text.push_str(&match self.locale {
                Locale::EnUs => format!("To keep the folder, close only the Workspace:\n{orchbee} workspace close {workspace} --confirm\n"),
                Locale::ZhCn => format!("若要保留目录，只关闭工作区：\n{orchbee} workspace close {workspace} --confirm\n"),
            });
        }
        // Only a removal fails for changes. Resuming it would refuse them again, and a checkout that
        // lost its `.git` has no Git to commit them with.
        if status["reason"]["error"] == "dirty" {
            let removed = match (&workspace, path.map(native_path::display)) {
                (Some(workspace), _) => format!("--workspace {workspace}"),
                (None, Some(path)) => format!("--path \"{path}\""),
                (None, None) => "--path <path>".to_owned(),
            };
            text.push_str(match self.locale {
                Locale::EnUs => "To delete the uncommitted changes too:\n",
                Locale::ZhCn => "要连同未提交的改动一起删除：\n",
            });
            text.push_str(&format!(
                "{orchbee} worktree remove {removed} --confirm --force\n"
            ));
        }
        // Every further Remove would refuse the folder too.
        if status["reason"]["error"] == "checkout-not-found"
            && let Some(workspace) = &workspace
        {
            text.push_str(&match self.locale {
                Locale::EnUs => format!("Git does not recognize the folder at this path as the worktree, so it was kept. To close only the Workspace:\n{orchbee} workspace close {workspace} --confirm\n"),
                Locale::ZhCn => format!("Git 不认得这个路径上的目录是该 worktree，因此保留了它。只关闭工作区：\n{orchbee} workspace close {workspace} --confirm\n"),
            });
        }
        // `postOpen` is null unless the invocation asked to focus a Client.
        if let Some(post) = result.get("postOpen").filter(|post| post.is_object()) {
            text.push_str(match (self.locale, post["outcome"].as_str()) {
                (Locale::EnUs, Some("completed")) => "Client focus completed.\n",
                (Locale::ZhCn, Some("completed")) => "客户端聚焦已完成。\n",
                (Locale::EnUs, _) => {
                    "Client focus incomplete; the Worktree result above is retained.\n"
                }
                (Locale::ZhCn, _) => "客户端聚焦未完成；保留上方的 worktree 结果。\n",
            });
            if let Some(failure) = post["failure"].as_str() {
                text.push_str(&format!(
                    "{}: {}\n",
                    if self.locale == Locale::EnUs {
                        "Focus failure"
                    } else {
                        "聚焦失败"
                    },
                    escape(failure)
                ));
            }
            if post["focus"].is_object() {
                text.push_str(&self.cli_client_control(&post["focus"]));
            }
        }
        text
    }

    /// What keeps a checkout from being deleted, or an unfinished one from being finished, and what
    /// to do about it.
    fn worktree_file_in_use(self, reason: &Value, removing: bool) -> String {
        let path = reason["path"].as_str().map(native_path::display);
        let program = reason["program"].as_str().map(escape);
        let used = match (self.locale, path, program) {
            (Locale::EnUs, Some(path), Some(program)) => format!("{program} is using {path}."),
            (Locale::EnUs, None, Some(program)) => {
                format!("{program} is using the worktree's folder.")
            }
            (Locale::EnUs, Some(path), None) => format!("Another program is using {path}."),
            (Locale::EnUs, None, None) => "The worktree's folder is in use, for example by a terminal or an editor opened there.".to_owned(),
            (Locale::ZhCn, Some(path), Some(program)) => format!("{program} 正在使用 {path}。"),
            (Locale::ZhCn, None, Some(program)) => format!("{program} 正在使用 worktree 的目录。"),
            (Locale::ZhCn, Some(path), None) => format!("其他程序正在使用 {path}。"),
            (Locale::ZhCn, None, None) => "worktree 的目录正在被使用，例如有终端或编辑器在其中打开。".to_owned(),
        };
        let next = match (self.locale, removing) {
            (Locale::EnUs, true) => " Close it, then remove the worktree again.",
            (Locale::EnUs, false) => " Wait until it is done, then try again.",
            (Locale::ZhCn, true) => "请先关闭它，再重新移除 worktree。",
            (Locale::ZhCn, false) => "请等它结束后再试。",
        };
        format!("{used}{next}\n")
    }

    /// The one line for standard error once a wait for a checkout's files proves long;
    /// `repository` is the one of several whose files they are.
    pub(crate) fn cli_worktree_waiting(
        self,
        id: &str,
        removing: bool,
        files: u32,
        repository: Option<&str>,
    ) -> String {
        let of = repository.map_or_else(String::new, |repository| match self.locale {
            Locale::EnUs => format!(" of {}", escape(repository)),
            Locale::ZhCn => format!(" {} 的", escape(repository)),
        });
        let orchbee = super::orchbee_here();
        match (self.locale, removing) {
            (Locale::EnUs, false) => format!(
                "Checking out {files} files{of}. This goes on if you stop waiting; to see how far it is: {orchbee} operation status {id}\n"
            ),
            (Locale::EnUs, true) => format!(
                "Deleting {files} files{of}. This goes on if you stop waiting; to see how far it is: {orchbee} operation status {id}\n"
            ),
            (Locale::ZhCn, false) => format!(
                "正在检出{of} {files} 个文件。停止等待也会继续；查看进度：{orchbee} operation status {id}\n"
            ),
            (Locale::ZhCn, true) => format!(
                "正在删除{of} {files} 个文件。停止等待也会继续；查看进度：{orchbee} operation status {id}\n"
            ),
        }
    }

    pub(super) fn cli_worktree_help(self, path: CommandPath) -> crate::cli_text::HelpDetails {
        match (self.locale, path) {
            (Locale::EnUs, CommandPath::WorktreeCreate) => crate::cli_text::HelpDetails::new(
                "orchbee worktree create [--branch <name>] [--repository <name|path>[:<base>]]... [--base <ref>] [--path <path>] [--project <target>] [--workspace <target>|--cwd <path>|--into-workspace <target>] [--label <label>] [--trust-repository] [--request-id <id>] [--detach] [--timeout <ms>] [--format text|json] [--client <id>] [--focus|--no-focus]",
                "Create a Git worktree, associate a Workspace, and launch its terminal. Starts the Session first if it is not running.\n\nAn existing branch opens as it is and ignores --base. A name that only a remote has becomes a local branch that tracks it, unless --base names another start. An omitted --base uses the repository's own configured base, else worktrees.base where the repository has it, else HEAD.\nAn omitted --path uses the repository's own configured path, else worktrees.path, by default the sibling <repository>-worktrees/<branch-slug>. Configured after_create commands run in a separate Tab after creation, each repository's in its own.\n\nSeveral repositories: each --repository adds one, at most 16, by the name orchbee repository list shows for the same source or by a path to a folder in it, such as . or ./shop; a bare word is always a name. :<base> after the last : is where its new branch starts; the others use --base. A word that names an existing folder is not split.\nAll get the branch or none does: what a failed create made is taken back. The worktrees lie in one folder, each named as its repository, and one Workspace stands for it. --path names that folder; omitted, worktrees.path does, where {repo} is the name of the Project, or without one of the folder that holds the first repository.\n\n--into-workspace adds repositories to a Workspace that has worktrees: theirs lie beside them, on the same branch, and its terminals go on. That Workspace is the source and gives the branch and the folder, so --workspace, --cwd, --project, --branch and --path are refused. --label renames it.\n\nSource: explicit --client overrides caller; otherwise caller, unique current ready Client, then CLI cwd only with no caller/Clients. A Workspace source keeps its exact identity; the Server validates its primary directory.\nWorkspace sources may be ungrouped: the server atomically groups source and new Workspace, reusing an existing group. Only Directory sources accept --project; without it the new Workspace is ungrouped. JSON v1 has no Project setup stage.\nPaths: absolute, relative or ~ (Windows: USERPROFILE, HOMEDRIVE+HOMEPATH, HOME; macOS and Linux: HOME). The final executing CLI resolves its own cwd/home after routing; sender and relay preserve raw operands. No shell expansion.\n--trust-repository grants Git trust only to this operation. It does not change Git configuration.\n--focus switches an existing Client after opening; default --no-focus. Focus rejects --detach; a focus failure retains the Worktree result (JSON v1).\nTimeout: 1–3600000 ms, default 1800000. --detach returns the retained operation immediately.\nCtrl+C stops waiting; orchbee operation status reads the continuing operation. Do not replay an uncertain mutation.\nOptional terminal geometry: --cols <n> --rows <n> --cell-width <n> --cell-height <n> (all four).",
            ),
            (Locale::ZhCn, CommandPath::WorktreeCreate) => crate::cli_text::HelpDetails::new(
                "orchbee worktree create [--branch <名称>] [--repository <名字|路径>[:<起点>]]... [--base <引用>] [--path <路径>] [--project <target>] [--workspace <target>|--cwd <路径>|--into-workspace <target>] [--label <标签>] [--trust-repository] [--request-id <id>] [--detach] [--timeout <毫秒>] [--format text|json] [--client <id>] [--focus|--no-focus]",
                "创建 Git worktree，关联工作区并启动其终端。会话未运行时会先启动会话。\n\n已有分支会原样打开，并忽略 --base。只有远端才有的名字会成为跟踪它的本地分支，除非用 --base 另外指定起点。省略 --base 时先用该仓库自己配置的起点，再用 worktrees.base（仓库中存在时），否则使用 HEAD。\n省略 --path 时先用该仓库自己配置的位置，再用 worktrees.path，默认为同级 <仓库名>-worktrees/<分支路径名>。创建后在独立标签页中执行配置的 after_create 命令，每个仓库各用一个。\n\n多个仓库：每个 --repository 加一个仓库，最多 16 个，可以写 orchbee repository list 对同一来源显示的名字，也可以写其中某个文件夹的路径，例如 . 或 ./shop；普通的词总是名字。最后一个 : 之后是它的新分支的起点，没有写的仓库使用 --base。整个词就是一个已有文件夹时不拆分。\n这些仓库要么都得到这个分支，要么都没有：创建失败时，已经创建的内容会收回。它们的 worktree 放在同一个文件夹里，各用自己仓库的名字，由一个工作区代表这个文件夹。--path 指定这个文件夹；省略时由 worktrees.path 决定，其中 {repo} 为项目名，没有项目时为第一个仓库所在文件夹的名字。\n\n--into-workspace 给已有 worktree 的工作区加上仓库：新的 worktree 放在原有的旁边，使用同一分支，其中的终端继续运行。来源、分支和文件夹都由这个工作区决定，因此不能同时使用 --workspace、--cwd、--project、--branch 或 --path。--label 会重命名它。\n\n来源：显式 --client 优先于调用者；否则依次为调用者、唯一当前就绪客户端、无调用者和客户端时的 CLI cwd。工作区来源始终保留其稳定标识；主目录由服务端验证。\nWorkspace 来源可以未分组；服务端原子创建项目并将来源和新工作区分组，或复用已有分组。仅目录来源可用 --project 指定已有项目；默认创建未分组工作区。JSON v1 无项目准备阶段。\n路径支持绝对路径、相对路径或 ~（Windows：USERPROFILE、HOMEDRIVE+HOMEPATH、HOME；macOS 与 Linux：HOME）。路由后由最终执行的 CLI 使用自身 cwd／主目录解析，发送端与中继保留原始操作数。不做 shell 展开。\n--trust-repository 仅对此操作授予 Git 信任，不修改 Git 配置。\n--focus 在打开后切换已有客户端，默认 --no-focus。聚焦不可与 --detach 混用；聚焦失败时保留 worktree 结果（JSON v1）。\n超时：1–3600000 毫秒，默认 1800000。--detach 立即返回保留的操作。\nCtrl+C 停止等待；orchbee operation status 可查询继续执行的操作。不要重放结果不确定的变更。\n可选终端尺寸：--cols <n> --rows <n> --cell-width <n> --cell-height <n>（四项全填）。",
            ),
            (Locale::EnUs, CommandPath::WorktreeOpen) => crate::cli_text::HelpDetails::new(
                "orchbee worktree open (--path <path>|--branch <name>) [--project <target>] [--workspace <target>|--cwd <path>] [--label <label>] [--trust-repository] [--request-id <id>] [--detach] [--timeout <ms>] [--format text|json] [--client <id>] [--focus|--no-focus]",
                "Inspect an existing checkout and reuse or create its Workspace. No Git checkout is created: for a branch that no checkout has, use worktree create --branch. Starts the Session first if it is not running.\nMain and linked checkouts are supported; ambiguous branch selection requires --path.\nSource/project defaults, absolute/relative/~ paths, terminal geometry and waiting follow worktree create.\n--focus switches an existing Client after opening; default --no-focus. Focus cannot be detached.\n--label also renames a reused Workspace. Inspect partial launch outcomes in the result.",
            ),
            (Locale::ZhCn, CommandPath::WorktreeOpen) => crate::cli_text::HelpDetails::new(
                "orchbee worktree open (--path <路径>|--branch <名称>) [--project <target>] [--workspace <target>|--cwd <路径>] [--label <标签>] [--trust-repository] [--request-id <id>] [--detach] [--timeout <毫秒>] [--format text|json] [--client <id>] [--focus|--no-focus]",
                "检查已有检出目录，复用或创建其工作区；不会新建 Git 检出目录，没有检出目录的分支请用 worktree create --branch。会话未运行时会先启动会话。支持主检出及关联检出；分支选择有歧义时须使用 --path。来源、项目默认值、绝对／相对／~ 路径、终端尺寸和等待方式与 worktree create 一致。\n--focus 在打开后切换已有客户端；默认 --no-focus，聚焦不可与 --detach 混用。\n--label 同样会重命名复用的工作区；请检查结果中的终端启动状态。",
            ),
            (Locale::EnUs, _) => crate::cli_text::HelpDetails::new(
                "orchbee worktree remove (--workspace <target>|--path <path>) --confirm [--delete-branch] [--force] [--trust-repository] [--request-id <id>] [--detach] [--timeout <ms>] [--format text|json]",
                "Inspect the linked checkout, dispose its terminals, delete it, then close the Workspace.\nDirty worktrees are refused before closing unless --force explicitly permits discarding changes.\nMain/bare checkouts and checkouts used by another Workspace are refused.\nThe branch is kept unless --delete-branch asks to delete it. Orchbee reads the branch first and refuses before any effect when the checkout has none, when it is the base or default branch or another checkout has it, or when it has unmerged commits and --force is absent. Only the local branch is deleted, and only while it still names the commit that was read; the result reports what became of it.\n\nSeveral worktrees: a Workspace that stands for the folder with the worktrees of several repositories loses all of them, and the folder too unless something else is in it. Each branch is judged by itself: one with unmerged commits refuses the whole removal unless --force is given; one that Orchbee never deletes stays while the others go. The exit code is that of the worst outcome.\n\n--path deletes worktrees that no Workspace has, such as those a closed Workspace left: the folder of one, or the folder that holds those of several repositories. It touches no Workspace, and is refused while one stands in that folder. Absolute, relative and ~ paths as for worktree create.\n\nA removal that stopped partway finishes when it is resumed or repeated, also where the folder already lost its .git. A folder that is not this worktree's is never deleted.\nKnown failure verifies the checkout and restores default shells in the original panels. Unknown deletion starts no shells. JSON v1 retains separate restoration counts and failures; unknown launches cannot be replayed.\nTimeout defaults to 1800000 ms. Ctrl+C stops waiting; it does not undo accepted work.",
            ),
            (Locale::ZhCn, _) => crate::cli_text::HelpDetails::new(
                "orchbee worktree remove (--workspace <target>|--path <路径>) --confirm [--delete-branch] [--force] [--trust-repository] [--request-id <id>] [--detach] [--timeout <毫秒>] [--format text|json]",
                "检查关联检出目录，释放终端，删除目录，最后关闭工作区。脏目录会在关闭前拒绝；--force 明确允许丢弃改动。拒绝主检出、裸仓库及其他工作区占用的目录。默认保留分支；加 --delete-branch 时先读取分支，若检出目录没有分支、分支是基准或默认分支、另一个检出目录正在使用它，或有未合入的提交且未加 --force，则在任何操作之前拒绝。只删除本地分支，且仅当它仍指向读取时的提交；结果会说明分支删除的结果。\n\n多个 worktree：工作区代表的文件夹里有多个仓库的 worktree 时，会移除其中全部 worktree；文件夹里没有别的东西时也会删除它。每个分支单独判断：只要有一个分支含未合入的提交且未加 --force，就整体拒绝；Orchbee 从不删除的分支会保留，其余照常删除。退出码取最差的结果。\n\n--path 删除没有工作区的 worktree，例如工作区关闭后留下的：可以是单个 worktree 的文件夹，也可以是容纳多个仓库 worktree 的文件夹。它不改动任何工作区；有工作区在这个文件夹里时会拒绝。绝对、相对和 ~ 路径与 worktree create 一致。\n\n中途停止的移除在恢复或重新执行后会完成，目录已丢失 .git 时也一样；不属于该 worktree 的目录绝不删除。已知失败会验证 checkout，并在原面板恢复默认 shell。删除结果未知时不启动 shell。JSON v1 独立保留恢复计数和失败，未知启动不可重放。默认超时 1800000 毫秒。Ctrl+C 停止等待，不撤销已接受的操作。",
            ),
        }
    }
}

impl super::CliText {
    pub(crate) fn cli_worktree_query(
        self,
        outcome: &orchbee_workbench_protocol::WorkbenchWorktreeQueryOutcome,
    ) -> String {
        use orchbee_workbench_protocol::{
            WorkbenchWorktreeQueryOutcome as O, WorktreeEntryText, WorktreeQueryFailure as F,
        };
        let word = |en, zh| match self.locale {
            Locale::EnUs => en,
            Locale::ZhCn => zh,
        };
        match outcome {
            O::Found {
                source, entries, ..
            } => {
                let mut text = format!(
                    "{}: {}\n{}: {}\n",
                    word("Repository", "仓库"),
                    native_path::display(source.repository_root.as_str()),
                    word("Source checkout", "来源检出"),
                    native_path::display(source.checkout_path.as_str())
                );
                for entry in entries {
                    let checkout = &entry.checkout;
                    let WorktreeEntryText::Utf8(path) = &checkout.path else {
                        unreachable!("validated UTF-8 query")
                    };
                    let branch = match &checkout.branch {
                        Some(WorktreeEntryText::Utf8(branch)) => branch.as_str(),
                        _ if checkout.bare => word("bare", "裸仓库"),
                        // This operation needs UTF-8 text operands; opaque path bytes cannot supply them.
                        _ => word("detached HEAD", "分离 HEAD"),
                    };
                    let kind = if entry.linked {
                        word("linked", "关联检出")
                    } else {
                        word("main", "主检出")
                    };
                    text.push_str(&format!(
                        "\n{}  [{}]  {}\n",
                        native_path::display(path),
                        kind,
                        escape(branch)
                    ));
                    if checkout.locked {
                        text.push_str(word("  Locked\n", "  已锁定\n"));
                    }
                    if checkout.prunable {
                        text.push_str(word("  Prunable\n", "  可清理\n"));
                    }
                    if entry.workspaces.is_empty() {
                        text.push_str(word("  No associated Workspace\n", "  未关联工作区\n"));
                    }
                    for workspace in &entry.workspaces {
                        text.push_str(&format!(
                            "  {}: {} ({})  {}: {}\n",
                            word("Workspace", "Workspace"),
                            escape(workspace.label.as_str()),
                            crate::invocation::handles::workspace(workspace.workspace_id.as_str()),
                            word("Project", "项目"),
                            workspace.project_id.as_ref().map_or_else(
                                || self.cli_ungrouped().to_owned(),
                                |project| crate::invocation::handles::project(project.as_str())
                            )
                        ));
                    }
                }
                text
            }
            O::Failed { reason } => {
                let message = match reason {
                    F::NotFound {} => word("Source not found", "未找到来源"),
                    F::Denied {} => word("Permission denied", "权限不足"),
                    F::Unsupported {} => word("Unsupported platform", "当前平台不支持"),
                    F::SourceChanged {} => word(
                        "Source changed during the query; retry",
                        "查询期间来源发生变化，请重试",
                    ),
                    F::Unavailable { .. } => word(
                        "The directory's machine is busy or unavailable",
                        "该目录所在的机器繁忙或不可用",
                    ),
                    F::GitFailed {
                        stage: orchbee_workbench_protocol::WorktreeListStage::Probe,
                        ..
                    } => word(
                        "Not a Git repository, or Git does not trust its owner; run `git status` in that directory to see which",
                        "不是 Git 仓库，或 Git 不信任其所有者；在该目录运行 `git status` 查看原因",
                    ),
                    F::GitFailed { .. } => word(
                        "Git could not list the repository's worktrees",
                        "Git 无法列出该仓库的 worktree",
                    ),
                    F::SpawnUnavailable { .. } => {
                        word("Git process owner unavailable", "Git 进程所有者不可用")
                    }
                    F::SpawnFailed { .. } => word("Could not start Git", "无法启动 Git"),
                    F::TooLarge { .. } => word(
                        "Worktree listing exceeds its output limit",
                        "worktree 列表超出输出上限",
                    ),
                    F::Timeout {} => word("Worktree query timed out", "worktree 查询超时"),
                    F::OwnerIo { .. } => word("Git query I/O failed", "Git 查询 I/O 失败"),
                    F::TransportLoss {} => {
                        word("Connection lost during the query", "查询期间连接中断")
                    }
                    F::MalformedListing {} => word(
                        "Git returned an invalid worktree listing",
                        "Git 返回了无效的 worktree 列表",
                    ),
                };
                format!("{message}\n")
            }
        }
    }
}

/// What Git wrote about `source`, as one line.
fn git_diagnostics(source: &Value) -> Option<String> {
    let bytes: Vec<u8> = source["diagnostics"]
        .as_array()?
        .iter()
        .filter_map(|n| n.as_u64().and_then(|n| u8::try_from(n).ok()))
        .collect();
    let said = String::from_utf8_lossy(&bytes);
    let said = said.trim_end();
    (!said.is_empty()).then(|| format!("Git: {}", escape(said)))
}

pub(super) const HELP_WORKTREE_LIST_EN: crate::cli_text::HelpDetails =
    crate::cli_text::HelpDetails::new(
        "orchbee worktree list [--workspace <target>|--cwd <path>] [--trust-repository] [--client <id>] [--format text|json]\norchbee worktree list --directory <directory-id> [--format text|json]",
        "List Git checkouts and associated Workspaces. With no source selector,\n--client selects an exact ready Client; otherwise use the validated caller, then a unique\ncurrent ready Client, then CLI cwd only when neither exists. A Workspace source keeps its exact identity and must have a primary directory. No Project is required for a directory query. Invalid caller identity\nnever falls back. --trust-repository trusts this repository for this query only.\nThe query is read-only, does not activate a session, and has a 5-second total budget.\nJSON source queries emit orchbee.worktree.query; failed Server results keep typed reasons.\nThe globally stable --directory selector keeps orchbee.worktree.list and its failure schema;\nthese selectors cannot be combined with --workspace, --cwd, --client or --trust-repository.\nWorkspace targets accept exact IDs, workspace:0x<hex> or exact labels; ambiguity is rejected.\nBranches keep refs/heads/ prefixes; all-zero HEAD marks an unborn repository.\n--cwd accepts absolute, relative and ~ paths; the final executing CLI resolves its own cwd/home after routing. Home: USERPROFILE, HOMEDRIVE+HOMEPATH, HOME on Windows; HOME on macOS and Linux.",
    );

pub(super) const HELP_WORKTREE_LIST_ZH: crate::cli_text::HelpDetails =
    crate::cli_text::HelpDetails::new(
        "orchbee worktree list [--workspace <target>|--cwd <路径>] [--trust-repository] [--client <id>] [--format text|json]\norchbee worktree list --directory <directory-id> [--format text|json]",
        "列出 Git 检出目录及关联工作区。省略来源选择器时，已验证的调用者终端\n优先，其次为唯一当前就绪客户端，均无时才使用 CLI cwd。--client 选择精确就绪客户端，\n覆盖隐式调用者。工作区来源保留其精确标识且必须有主目录。目录查询无需项目。无效调用者身份\n绝不回退。--trust-repository 仅在本次查询中信任该仓库。\n查询只读、不激活会话，总预算 5 秒。来源查询 JSON 使用 orchbee.worktree.query，\nServer 失败结果保留类型化原因。全局稳定 --directory 选择器保留 orchbee.worktree.list\n及其失败 Schema；不可混用 --workspace、--cwd、--client 或 --trust-repository。\nWorkspace 目标支持精确 ID、workspace:0x<hex> 或精确标签；拒绝歧义。\n分支保留 refs/heads/ 前缀；全零 HEAD 表示未出生仓库。\n--cwd 接受绝对、相对和 ~ 路径；路由后由最终执行的 CLI 使用自身 cwd／主目录解析。主目录：Windows 依次为 USERPROFILE、HOMEDRIVE+HOMEPATH、HOME；macOS 与 Linux 为 HOME。",
    );

impl super::CliText {
    /// `worktree list` failure diagnostics, keyed by the details the typed
    /// outcome mapping produced. Every line states what the listing observed.
    pub(super) fn cli_worktree_failure(self, failure: &Failure) -> String {
        use crate::cli_outcome::FailureKind;
        let detail = |name: &str| {
            failure
                .details
                .as_ref()
                .and_then(|details| details.get(name))
                .and_then(|value| value.as_str())
                .unwrap_or("")
        };
        match failure.kind {
            FailureKind::NotFound => {
                let (_resource, target) = failure_target(failure);
                let refusal = match self.locale {
                    Locale::EnUs => {
                        format!("No directory with ID {target} is registered to the project.")
                    }
                    Locale::ZhCn => format!("该项目未注册 ID 为 {target} 的目录。"),
                };
                self.cli_with_list_hint(&refusal, failure_list_command(failure))
            }
            FailureKind::Denied => match self.locale {
                Locale::EnUs => "The local session denied the worktree listing.\n".to_owned(),
                Locale::ZhCn => "本地会话拒绝了该 worktree 列举。\n".to_owned(),
            },
            FailureKind::ServiceUnavailable => {
                let reason = detail("reason");
                match (self.locale, reason) {
                    (Locale::EnUs, "job-dead") => {
                        "The directory's worktree listing job is no longer alive.\n".to_owned()
                    }
                    (Locale::ZhCn, "job-dead") => {
                        "该目录的 worktree 列举作业已不存在。\n".to_owned()
                    }
                    (Locale::EnUs, "job-unknown") => {
                        "Orchbee no longer knows the directory's worktree listing job.\n"
                            .to_owned()
                    }
                    (Locale::ZhCn, "job-unknown") => {
                        "Orchbee 已不认识该目录的 worktree 列举作业。\n".to_owned()
                    }
                    (Locale::EnUs, "worker-unavailable") => {
                        "The machine that holds the directory is not available for the worktree listing right now.\n"
                            .to_owned()
                    }
                    (Locale::ZhCn, "worker-unavailable") => {
                        "该目录所在的机器当前无法进行 worktree 列举。\n".to_owned()
                    }
                    (Locale::EnUs, _) => {
                        "The local session could not run the worktree listing right now.\n".to_owned()
                    }
                    (Locale::ZhCn, _) => "本地会话当前无法执行 worktree 列举。\n".to_owned(),
                }
            }
            FailureKind::CheckFailed => {
                let stage = detail("stage");
                match (self.locale, stage) {
                    (Locale::EnUs, "parse") => {
                        "The directory's Git worktree listing was malformed.\n".to_owned()
                    }
                    (Locale::ZhCn, "parse") => {
                        "该目录的 Git worktree 列表输出格式无效。\n".to_owned()
                    }
                    (Locale::EnUs, stage) => {
                        format!("The directory's Git worktree {stage} stage failed.\n")
                    }
                    (Locale::ZhCn, stage) => {
                        format!("该目录的 Git worktree {stage} 阶段失败。\n")
                    }
                }
            }
            FailureKind::Timeout => match self.locale {
                Locale::EnUs => {
                    "The worktree listing did not complete within the time limit.\n".to_owned()
                }
                Locale::ZhCn => "worktree 列举未在时限内完成。\n".to_owned(),
            },
            FailureKind::OutputTooLarge => {
                let origin = detail("origin");
                match self.locale {
                    Locale::EnUs => {
                        format!("The worktree listing exceeded its output bound ({origin}).\n")
                    }
                    Locale::ZhCn => format!("worktree 列举超出其输出上限（{origin}）。\n"),
                }
            }
            FailureKind::TransportLoss => match self.locale {
                Locale::EnUs => {
                    "The connection to the local session was lost during the worktree listing.\n"
                        .to_owned()
                }
                Locale::ZhCn => "与本地会话的连接在 worktree 列举期间中断。\n".to_owned(),
            },
            FailureKind::ProtocolInvalid => match self.locale {
                Locale::EnUs => {
                    "The local session answered the worktree listing with an invalid protocol response.\n"
                        .to_owned()
                }
                Locale::ZhCn => "本地会话对 worktree 列举返回了无效的协议响应。\n".to_owned(),
            },
            _ => match self.locale {
                Locale::EnUs => "The CLI hit an internal failure; no data was written.\n".to_owned(),
                Locale::ZhCn => "CLI 发生内部错误；未写出任何数据。\n".to_owned(),
            },
        }
    }
}

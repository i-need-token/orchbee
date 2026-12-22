//! Formats layout command guidance, application receipts, including retained recovery identities, and their failures; it does not change layouts.
use super::Locale;
use crate::cli::FailureKind;
pub(super) const EXPORT_EN: crate::cli_text::HelpDetails = crate::cli_text::HelpDetails::new(
    "orchbee layout export [--tab <target>|--panel <target>|--current|--workspace <target>] [--client <id>] [--timeout <ms>] [--format text|json]",
    "Export a reusable layout as JSON, including shared split ratios, manual labels,\ndirectories and immutable launch argv. A file Panel keeps its path, machine and label; a page\nkeeps its address without query or fragment and its machine, and a Temporary page exports as a\nblank page. Explicit --tab/--panel without --client exports shared structure without a Client.\nAdd --client for the focus and maximized state its view reports for the Tab its focused Area shows; omitted targets require a Ready Client. An omitted target uses the validated\ncaller or selected Client Panel. --workspace exports a whole Workspace, its Areas of Tabs with\nevery Tab, floating window and File Bar, without a Client. Does not change focus or terminal control.\nDefault total timeout: 30000 ms. At most 24 Panels and depth 16 per Tab. Environment\nvalues are never exported. Primary/child order and empty terminal slots are\npreserved, with at most 16 children per Panel. Both formats produce JSON on success.",
);
pub(super) const EXPORT_ZH: crate::cli_text::HelpDetails = crate::cli_text::HelpDetails::new(
    "orchbee layout export [--tab <target>|--panel <target>|--current|--workspace <target>] [--client <id>] [--timeout <ms>] [--format text|json]",
    "导出可复用 JSON 布局，包含共享比例、手工标签、目录和不可变启动参数。文件面板保留路径、机器和标签；网页保留去掉查询和片段的地址及其机器，临时网页导出为空白页。显式 --tab／--panel 且省略 --client 时无头导出共享结构。添加 --client 可包含其视图为焦点区域所显示标签页报告的焦点及最大化状态；省略目标需要 Ready 客户端。省略目标使用已验证调用者或所选客户端面板。--workspace 无需客户端即可导出整个工作区，包括各标签页区域及其全部标签页、浮窗和文件栏。不改变焦点或终端控制权。总超时默认 30000 ms，每个标签页最多 24 个面板、深度 16。不导出环境变量值。保留主／子终端顺序和空终端位，每个面板最多 16 个子终端。两种格式成功时均输出 JSON。",
);

pub(super) const APPLY_EN: crate::cli_text::HelpDetails = crate::cli_text::HelpDetails::new(
    "orchbee layout apply (--file <path>|--stdin) [--tab <target> --confirm|--workspace <target> [--confirm]] [--label <label>] [--client <id>] [--focus|--no-focus] [--timeout <ms>] [--format text|json]",
    "Create a fresh Tab from a JSON layout, or replace a confirmed Tab after every new\nterminal has started and its layout is ready. A layout of a whole Workspace, from\nlayout export --workspace, takes --workspace with --confirm instead: in one step it\nreplaces everything that Workspace holds, its Areas, floating window and every Tab, and\nends the terminals in them. Nothing is taken back after that step, and --label, --client and\n--focus do not apply. Explicit destinations without\n--client or --focus run headlessly; other cases require one Ready Client.\nAccepts native exports of version 1 or 2, layout descriptions and Panel nodes. Files open by\ntheir paths and pages at their addresses in the Default profile, each on its machine. An\nunsaved file, or a page that asks before it is left, refuses the replacement of what holds\nit. Primary/child\norder and empty slots are preserved; only requested members start. Exported IDs\nnever select or reuse terminals. Default focus: false, except active replacement.\nInput: UTF-8 file or noninteractive stdin, optional BOM, at most 1 MiB, and in each Tab 24\nleaves and 16 levels including root; at most 16 children per Panel. Default total timeout:\n30000 ms, including recovery; raise it for a layout that starts many terminals.\nFailure receipts retain created IDs and acknowledged effects; uncertain or\nconcurrently edited resources are preserved. Use --format json for full receipts.",
);
pub(super) const APPLY_ZH: crate::cli_text::HelpDetails = crate::cli_text::HelpDetails::new(
    "orchbee layout apply (--file <path>|--stdin) [--tab <target> --confirm|--workspace <target> [--confirm]] [--label <label>] [--client <id>] [--focus|--no-focus] [--timeout <ms>] [--format text|json]",
    "从 JSON 布局新建标签页；替换需要 --confirm，并等待所有新终端启动及布局就绪。由 layout export --workspace 导出的整个工作区布局改用 --workspace 加 --confirm：一步替换该工作区的全部内容，包括各区域、浮窗和所有标签页，并结束其中的终端；这一步之后不会回退，也不适用 --label、--client 和 --focus。显式目的地且省略 --client 和 --focus 时可无头运行；其他情况需要一个 Ready 客户端。接受版本 1 或 2 的原生导出、布局描述和面板节点。文件按路径打开，网页以「默认」身份按地址打开，各在自己的机器上。被替换的内容中有未保存修改的文件，或有离开前要求确认的网页时，替换会被拒绝。导出标识不会选择目标或复用终端。默认不切换焦点，替换活动标签页除外。输入为 UTF-8 文件或非交互 stdin，允许 BOM，最多 1 MiB，每个标签页最多 24 个叶子、含根 16 层。总超时默认 30000 ms，包含恢复时间；布局要启动很多终端时请调大。失败回执保留已创建标识和已确认效果；结果不确定或被并发编辑的资源会保留。--format json 可查看完整回执。保留主／子终端顺序及空终端位，仅启动指定成员，每个面板最多 16 个子终端。",
);

impl super::CliText {
    /// The sentence for a layout application's own failure, below a receipt that already says what
    /// was created and what stays; none where the failure's kind says enough.
    pub(super) fn cli_layout_apply_failure(
        self,
        kind: FailureKind,
        reason: &str,
    ) -> Option<&'static str> {
        let (english, chinese) = match (reason, kind) {
            ("invalid-layout" | "layout-version-unsupported", _) => (
                "Invalid layout input; expected an orchbee.layout.export version 1 or 2 shape.\n",
                "布局输入无效；需要 orchbee.layout.export 版本 1 或 2 的结构。\n",
            ),
            ("layout-too-large", _) => (
                "This layout is too large. It holds at most 1 MiB, and each Tab 24 Panels, 16 levels and 16 child terminals per Panel. Nothing was changed.\n",
                "此布局过大。布局最多 1 MiB，每个标签页最多 24 个面板、16 层，每个面板最多 16 个子终端。未做任何更改。\n",
            ),
            ("layout-scope-mismatch", _) => (
                "A whole Workspace's layout replaces a Workspace, with --workspace <workspace> --confirm; a Tab's layout opens in a new Tab, or replaces one with --tab <tab> --confirm. Nothing was changed.\n",
                "整个工作区的布局用于替换工作区，请用 --workspace <workspace> --confirm；标签页布局会在新标签页中打开，或用 --tab <tab> --confirm 替换一个标签页。未做任何更改。\n",
            ),
            ("own-workspace", _) => (
                "This command runs in the Workspace it would replace, which would end it halfway. Run it from a terminal outside that Workspace. Nothing was changed.\n",
                "此命令就在它要替换的工作区中运行，替换会让它中途结束。请在该工作区之外的终端中运行。未做任何更改。\n",
            ),
            ("workspace-template-unsupported", _) => (
                "The running Session was started by an earlier Orchbee and cannot replace a Workspace's layout. Nothing was changed.\n",
                "正在运行的会话由较早的 Orchbee 启动，无法替换工作区的布局。未做任何更改。\n",
            ),
            ("content-unsupported", _) => (
                "The running Session was started by an earlier Orchbee and cannot open the files or pages this layout holds. Nothing was changed.\n",
                "正在运行的会话由较早的 Orchbee 启动，无法打开此布局中的文件或网页。未做任何更改。\n",
            ),
            ("url-invalid", _) => (
                "A page in this layout has an address no page can open. Nothing was changed.\n",
                "此布局中有网页的地址无法打开。未做任何更改。\n",
            ),
            ("agent-pages-disabled", _) => (
                "This Session does not allow Agents to use web pages, and this layout holds one. A person can turn on Settings › Agents › Allow Agents to use web pages. Nothing was changed.\n",
                "这个会话不允许 Agent 使用网页，而此布局中有网页。人可以在 设置 › Agent › 允许 Agent 使用网页 中打开。未做任何更改。\n",
            ),
            ("resource-limit", _) => (
                "This layout would pass one of the Session's limits, such as how many pages it holds. Nothing was changed.\n",
                "此布局会超出会话的某项上限，例如网页数量。未做任何更改。\n",
            ),
            ("content-unsaved", _) => (
                "A window holds unsaved changes to a file in this Workspace: save or discard them there first. Nothing was changed.\n",
                "有窗口中存在此工作区内某个文件未保存的修改：请先在那里保存或放弃修改。未做任何更改。\n",
            ),
            ("page-unsaved", _) => (
                "A page in this Workspace asks before it is left, as a page with unsent input does: only a person can close it, in Desktop. Nothing was changed.\n",
                "此工作区中有网页要求离开前确认，例如有没提交的输入：只有人能在桌面端关闭它。未做任何更改。\n",
            ),
            ("terminal-busy", _) => (
                "A terminal in this Workspace is still starting, or something else is closing or replacing the Workspace. Try again once that has finished. Nothing was changed.\n",
                "此工作区中有终端仍在启动，或者另一项操作正在关闭或替换此工作区。请等它完成后再试。未做任何更改。\n",
            ),
            ("close-incomplete", _) => (
                "Orchbee could not confirm that what this layout replaces has closed. Check it with orchbee operation status and the request above.\n",
                "无法确认此布局替换的内容是否已关闭。请用 orchbee operation status 和上方的请求查看。\n",
            ),
            // What an unanswered step did is the one thing to check first.
            (_, FailureKind::OutcomeUnknown) => return None,
            ("launch-failed" | "launch-unavailable", _) => (
                "A terminal in this layout did not start. --format json shows what each step answered.\n",
                "此布局中有终端未能启动。--format json 会给出每一步的回应。\n",
            ),
            ("layout-changed", _) => (
                "This layout, or what it replaces, changed while it was being applied, so the rest was left out.\n",
                "应用期间，此布局或它替换的内容发生了变化，其余步骤未执行。\n",
            ),
            ("destination-unavailable", FailureKind::NotFound) => (
                "There is no Area of Tabs to open this layout in. Name a Workspace with --workspace <workspace>. Nothing was changed.\n",
                "没有可以打开此布局的标签页区域。请用 --workspace <workspace> 指定工作区。未做任何更改。\n",
            ),
            (
                "destination-unavailable",
                FailureKind::Rejected | FailureKind::ServiceUnavailable,
            ) => (
                "The Session could not take the next step of this layout now.\n",
                "会话现在无法执行此布局的下一步。\n",
            ),
            _ => return None,
        };
        Some(match self.locale {
            Locale::EnUs => english,
            Locale::ZhCn => chinese,
        })
    }

    /// Render the application outcome and retained recovery identities in the selected locale.
    pub(crate) fn cli_layout_apply(self, document: &serde_json::Value) -> String {
        let result = &document["result"];
        // A receipt lists the new Tabs only where it replaced a Workspace's layout.
        let workspace = result["newTabIds"].is_array();
        let complete = result["outcome"] == "completed";
        let (title, new_label, old_label, stage_label, recovery_label, receipt_label) =
            match self.locale {
                Locale::EnUs => (
                    if complete {
                        "Layout applied"
                    } else {
                        "Layout application incomplete"
                    },
                    "New Tab",
                    "Replacement target",
                    "Stage",
                    "Recovery",
                    "Request",
                ),
                Locale::ZhCn => (
                    if complete {
                        "布局应用完成"
                    } else {
                        "布局应用未完成"
                    },
                    "新标签页",
                    "替换目标",
                    "阶段",
                    "恢复",
                    "请求",
                ),
            };
        let mut text = format!("{title}\n");
        if !complete {
            let stage = stage(
                self.locale,
                result["stage"].as_str().unwrap_or_default(),
                workspace,
            );
            let recovery = match (
                self.locale,
                result["recovery"]["outcome"].as_str().unwrap_or_default(),
            ) {
                (Locale::EnUs, "not-needed") => "not needed",
                (Locale::ZhCn, "not-needed") => "无需恢复",
                (Locale::EnUs, "closed") => "new Tab closed",
                (Locale::ZhCn, "closed") => "新标签页已关闭",
                (Locale::EnUs, "closing") => "close accepted",
                (Locale::ZhCn, "closing") => "已接受关闭请求",
                (Locale::EnUs, "incomplete") => "incomplete; inspect retained receipts",
                (Locale::ZhCn, "incomplete") => "未完成，请检查保留的回执",
                (Locale::EnUs, _) if workspace => "none; what was changed stays",
                (Locale::ZhCn, _) if workspace => "不回退，已做的更改保留",
                (Locale::EnUs, _) => "new Tab preserved",
                (Locale::ZhCn, _) => "新标签页已保留",
            };
            text.push_str(&format!(
                "{stage_label}: {stage}\n{recovery_label}: {recovery}\n"
            ));
        }
        if let Some(id) = result["workspaceId"].as_str() {
            let label = match self.locale {
                Locale::EnUs => "Workspace",
                Locale::ZhCn => "工作区",
            };
            text.push_str(&format!(
                "{label}: {}\n",
                crate::cli_text::escape::escape(&crate::invocation::handles::workspace(id))
            ));
        }
        let replaced = result["newTabIds"].as_array().into_iter().flatten();
        for (id, label) in replaced.map(|id| (id, new_label)).chain([
            (&result["newTabId"], new_label),
            (&result["oldTabId"], old_label),
        ]) {
            if let Some(id) = id.as_str() {
                text.push_str(&format!(
                    "{label}: {}\n",
                    crate::cli_text::escape::escape(&crate::invocation::handles::tab(id))
                ));
            }
        }
        if let Some(effects) = result["effects"].as_array() {
            for effect in effects {
                let receipt = &effect["document"];
                if let Some(id) = receipt["source"]["requestId"]
                    .as_str()
                    .or_else(|| receipt["requestId"].as_str())
                    .or_else(|| receipt["result"]["operationId"].as_str())
                    // A Close another command began keeps that command's request.
                    .or_else(|| receipt["closeRequestId"].as_str())
                {
                    text.push_str(&format!(
                        "{receipt_label}: {} {}\n",
                        stage(
                            self.locale,
                            effect["phase"].as_str().unwrap_or_default(),
                            workspace
                        ),
                        serde_json::json!(id)
                    ));
                }
            }
        }
        text
    }
}

fn stage(locale: Locale, value: &str, workspace: bool) -> &str {
    match (locale, value) {
        (Locale::ZhCn, "input") => "读取输入",
        (Locale::ZhCn, "discovery") => "连接运行环境",
        (Locale::ZhCn, "directory") => "确认工作目录",
        (Locale::ZhCn, "create") => "新建标签页",
        (Locale::ZhCn, "split") => "创建面板",
        (Locale::ZhCn, "launch") => "等待终端启动",
        (Locale::ZhCn, "label") => "设置标签",
        (Locale::ZhCn, "ratio") => "设置分屏比例",
        (Locale::ZhCn, "ready") => "检查新布局",
        (Locale::ZhCn, "focus") => "切换焦点",
        (Locale::ZhCn, "replace") if workspace => "替换工作区布局",
        (Locale::ZhCn, "replace") => "关闭原标签页",
        (Locale::ZhCn, "replace-status") => "确认关闭状态",
        (Locale::ZhCn, "observation") => "读取最终布局",
        (Locale::ZhCn, "rollback") => "回收新标签页",
        (Locale::ZhCn, "complete") => "完成",
        _ => value,
    }
}

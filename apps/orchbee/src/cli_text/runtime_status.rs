//! Runtime status copy; observed versions and build identifiers remain data.
use super::Locale;

pub(super) fn help(locale: Locale, server: bool) -> crate::cli_text::HelpDetails {
    match (locale, server) {
        (Locale::EnUs, false) => crate::cli_text::HelpDetails::new(
            "orchbee status client [--format text|json]",
            "Inspect this executable's version, platform, architecture,\npath and validated installation files without contacting a Server. Missing or\ninvalid installation files are reported explicitly; their I/O details appear in\nJSON. Installed release identity is bound to its installation files; configured\nchannel preference is independent. One five-second collection budget; creates\nand changes nothing.\nJSON schema: orchbee.status.client (v1).",
        ),
        (Locale::ZhCn, false) => crate::cli_text::HelpDetails::new(
            "orchbee status client [--format text|json]",
            "检查当前程序的版本、平台、架构、路径及已验证的安装文件，不联系 Server。明确报告缺失或无效的安装文件；JSON 会包含其 I/O 详情。已安装版本身份绑定对应安装文件，与配置的频道偏好相互独立。采集共用五秒时限，不创建或修改任何内容。\nJSON schema：orchbee.status.client（v1）。",
        ),
        (Locale::EnUs, true) => crate::cli_text::HelpDetails::new(
            "orchbee status server [--format text|json]",
            "List the selected local Session's processes (Server, its\nWorker, then the Terminal Hosts connected to it) with each version, PID, state\nand terminal count, and whether Restart Session keeps terminals. While managed\nmachines install the version this computer moves to, it says how many still do.\nA Host that does not answer in time is left out. Uses one read-only request,\nnever a Client Connection: does not start a session or restart anything. One\nfive-second collection budget. No Server at this scope exits 0; a Session too\nold to answer or from another environment is incompatible (exit 6), not absent.\nJSON schema: orchbee.status.server (v1).",
        ),
        (Locale::ZhCn, true) => crate::cli_text::HelpDetails::new(
            "orchbee status server [--format text|json]",
            "列出选中本地会话的进程（Server、其 Worker，以及连接到该 Worker 的 Terminal Host），包括各自的版本、PID、状态和终端数，以及重启会话是否保留终端。受管机器正在安装本机将切换到的版本时，会说明还有几台在安装。未及时应答的 Terminal Host 不会列出。只发送一次只读请求，不建立客户端连接，不启动会话，也不重启任何内容。采集共用五秒时限。该作用域没有 Server 时退出 0；会话版本过旧无法应答或属于另一环境时报告不兼容（退出 6），不误报为不存在。\nJSON schema：orchbee.status.server（v1）。",
        ),
    }
}

impl super::CliText {
    pub(crate) fn cli_runtime_status_failure(self, kind: &str) -> String {
        match self.locale {
            Locale::EnUs => format!("Runtime status query failed ({kind}).\n"),
            Locale::ZhCn => format!("运行时状态查询失败（{kind}）。\n"),
        }
    }

    /// The `status server` line saying how many of the listed managed machines still install the
    /// version this computer moves to.
    pub(crate) fn cli_runtime_status_machine_updates(
        self,
        pending: u64,
        machines: usize,
        version: &str,
    ) -> String {
        match self.locale {
            Locale::EnUs => {
                format!("{pending} of {machines} machines still installing {version}")
            }
            Locale::ZhCn => format!("{machines} 台机器中仍有 {pending} 台在安装 {version}"),
        }
    }

    pub(crate) fn cli_runtime_status_unknown(self) -> &'static str {
        match self.locale {
            Locale::EnUs => "Unknown / unavailable",
            Locale::ZhCn => "未知／不可用",
        }
    }

    pub(crate) fn cli_runtime_status_label(self, label: &str) -> &str {
        let (en, zh) = match label {
            "client" => ("Client version", "客户端版本"),
            "server" => ("Server", "Server 状态"),
            "version" => ("Version", "版本"),
            "processId" => ("Process ID", "进程 ID"),
            "terminals" => ("Terminals", "终端数"),
            "role-server" => ("Server process", "Server 进程"),
            "role-worker" => ("Worker process", "Worker 进程"),
            "role-terminal-host" => ("Terminal Host process", "Terminal Host 进程"),
            "role-unknown" => ("Unknown process", "未知进程"),
            "restartKeepsTerminals" => ("Restart keeps terminals", "重启保留终端"),
            "movedTo" => ("Moved to version", "已迁移到版本"),
            "restart" => ("Restart for the update", "为更新重启"),
            "restartStaying" => ("Terminals that can't move", "无法转移的终端"),
            "movesStopped" => ("Terminal moves stopped", "终端转移已停止"),
            "movesWaiting" => ("Terminal moves wait for", "终端转移正在等待"),
            "movesSettled" => ("Terminal moves finished", "终端转移已结束"),
            "machineUpdates" => ("Machine updates", "机器更新"),
            "step" => ("Failed step", "失败的步骤"),
            "left" => (
                "Terminals on older Terminal Hosts",
                "旧版本 Terminal Host 上的终端",
            ),
            "platform" => ("Platform", "平台"),
            "architecture" => ("Architecture", "架构"),
            "profile" => ("Build profile", "构建类型"),
            "delivery" => ("Delivery", "交付方式"),
            "channel" => ("Update channel", "更新渠道"),
            "installation" => ("Installed release", "已安装版本"),
            "executable" => ("Executable", "程序路径"),
            "protocols" => ("Protocols", "协议版本"),
            "local-cohort" => ("Installation files", "安装文件"),
            "scope" => ("Local scope", "本地作用域"),
            "endpoint" => ("Endpoint", "端点"),
            "admission" => ("Admission", "准入"),
            "terminal" => ("Terminal", "终端"),
            "state" => ("State", "状态"),
            "reason" => ("Reason", "原因"),
            "identity" => ("Identity", "标识"),
            _ => return label,
        };
        match self.locale {
            Locale::EnUs => en,
            Locale::ZhCn => zh,
        }
    }

    pub(crate) fn cli_runtime_status_value(self, token: &str) -> &str {
        let (en, zh) = match token {
            "true" => ("Yes", "是"),
            "false" => ("No", "否"),
            "running" => ("Running", "正在运行"),
            "not-running" => ("Not running at this scope", "该作用域未运行"),
            "available" => ("Available", "可用"),
            "unavailable" => ("Unavailable", "不可用"),
            "missing" => ("Missing", "缺失"),
            "invalid" => ("Invalid or unsupported manifest", "无效或不支持的清单"),
            "denied" => ("Permission denied", "无权限"),
            "timed-out" => ("Timed out", "超时"),
            "io-error" => ("I/O error", "读写错误"),
            "ready" => ("Ready", "就绪"),
            "draining" => ("Draining", "正在排空"),
            "stopping" => ("Stopping", "正在停止"),
            "development-cohort" => ("Development build", "开发构建"),
            "native-release" => ("Installed native release", "已安装原生版本"),
            "unknown" => ("Unknown", "未知"),
            "debug" => ("Debug", "调试"),
            "release" => ("Release", "发布"),
            "none" => ("Not needed", "不需要"),
            "recommended" => ("Recommended", "建议"),
            "required" => ("Required", "必需"),
            _ => return token,
        };
        match self.locale {
            Locale::EnUs => en,
            Locale::ZhCn => zh,
        }
    }
}

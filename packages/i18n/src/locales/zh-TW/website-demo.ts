import type { WebsiteDemoMessageId } from '../en-US';

export const zhTWWebsiteDemoMessages = {
	'website.demo.failure.title': '示範已停止',
	'website.demo.failure.description': '此頁面發生問題。重新載入即可重新開始示範。',
	'website.demo.failure.reload': '重新載入',
	'website.demo.cli.header.handle': '控制代碼',
	'website.demo.cli.header.agent': '代理程式',
	'website.demo.cli.header.name': '名稱',
	'website.demo.cli.header.state': '狀態',
	'website.demo.cli.header.directory': '目錄',
	'website.demo.cli.state.idle': '閒置',
	'website.demo.cli.state.working': '工作中',
	'website.demo.cli.state.blocked': '受阻',
	'website.demo.cli.state.done': '完成',
	'website.demo.cli.moreAgents': '還有更多工作階段；請使用 --cursor {cursor} 繼續',
	'website.demo.cli.started.here': '已在面板 {panel} 中啟動 {product}。',
	'website.demo.cli.started.child':
		'已在面板 {panel} 的新子終端機（終端機 {terminal}）中啟動 {product}。',
	'website.demo.cli.next': '下一步：orchbee agent wait {target} --until idle',
	'website.demo.cli.waitMatched':
		'{handle} 符合 {conditions}（狀態序號 {sequence}，耗時 {elapsed}ms）',
	'website.demo.cli.noAgentThere':
		'沒有與目標相符的代理程式。請執行 orchbee agent list 查看目前的目標。',
	'website.demo.cli.agentsAmbiguous': '有多個代理程式相符。請從下列目前的候選項目中選擇：',
	'website.demo.cli.noTarget':
		"沒有與 {target} 相符的 {resource}。請執行 'orchbee {resource} list' 查看有效的目標。",
	'website.demo.cli.readNoTarget':
		"'orchbee agent read' 需要 {requirement}。請執行 'orchbee agent read --help'。",
	'website.demo.cli.invalidLimit':
		"'--limit' 的值 {value} 無效（應為 1 到 100 的十進位整數）。請執行 'orchbee agent list --help'。",
	'website.demo.cli.invalidCursor':
		"'--cursor' 的值 {value} 無效（應為同一個命令和後端傳回、未經變更的游標）。請執行 'orchbee agent list --help'。",
	'website.demo.cli.cursorRestart':
		'代理程式清單已變更，或其游標已失效。請執行不帶 --cursor 的 orchbee agent list 重新開始。',
	'website.demo.cli.unknownCommand':
		'此示範不會執行「{command}」。請執行 orchbee --help 查看它能執行的命令。',
	'website.demo.cli.worktreeOpened':
		'已關聯工作區\n作業: {operation}\nWorkspace: {workspace}\n路徑: {path}\n分支: {branch}\n終端機: started',
	'website.demo.cli.tabCreated': '已建立分頁 "{label}"。',
	'website.demo.cli.tabRenamed': '已將分頁重新命名為 "{label}"。',
	'website.demo.cli.panelSplit': '已分割面板。',
	'website.demo.cli.receipt.tab': '分頁',
	'website.demo.cli.receipt.panel': '面板',
	'website.demo.cli.receipt.newPanel': '新面板',
	'website.demo.cli.receipt.label': '標籤',
	'website.demo.cli.receipt.direction': '方向',
	'website.demo.cli.receipt.terminal': '終端機',
	'website.demo.cli.receipt.started': '已啟動 ({columns}x{rows})',
	'website.demo.cli.receipt.next': '下一步：orchbee terminal list --panel {panel}',
	'website.demo.cli.terminalSent': '已傳送至終端機 {terminal}。',
	'website.demo.cli.promptSubmitted': '已將提示提交至 {handle}。',
	'website.demo.cli.commandCompleted': '終端機 {terminal} 中的命令已成功完成。',
	'website.demo.story.coordinator.prompt':
		'把執行階段從 Zig 移植到 Rust：將模組分成三組，分別由 OpenCode、Antigravity CLI 和 Codex 在各自的分頁中領頭，每個模組一個子代理程式，現有測試全部通過後開一個 PR',
	'website.demo.story.coordinator.task': '把執行階段移植到 Rust',
	'website.demo.story.coordinator.plan':
		'共 {modules} 個模組、{lines, number} 行 Zig 程式碼。我會把它們分成大小相近的三組，再為每組在獨立的分頁中啟動一個領頭的代理程式。',
	'website.demo.story.coordinator.tabs':
		'我再新增一個「{build}」分頁：每次變更都進行 release 建置，每個新組建都跑整套測試，旁邊再放上 Zig 基準。',
	'website.demo.story.coordinator.waiting':
		'三個領頭的代理程式正在各自的分頁中移植。每組完成後都會回到這裡回報。',
	'website.demo.story.coordinator.ack':
		'{part} 組已完成；還有 {left, plural, other {# 組}}正在移植。',
	'website.demo.story.coordinator.suite':
		'三組都完成了。我會等最後一個組建跑完整套測試，再執行一次效能基準測試。',
	'website.demo.story.coordinator.commit':
		'Rust 組建通過了全部 {tests, number} 個現有測試，速度也與 Zig 不相上下。我來提交這次移植、推送分支，並開一個 PR。',
	'website.demo.story.coordinator.commitDescription': '提交移植、推送分支並開啟 PR',
	'website.demo.story.tab.part': '{part} 組',
	'website.demo.story.tab.build': '建置與測試',
	'website.demo.story.coordinator.done':
		'已開啟 PR #{pr}：執行階段已改用 Rust，{tests, number} 個現有測試全部通過。',
	'website.demo.story.lead.prompt':
		'把 {file} 中的 {count} 個模組移植到 Rust，每個模組一個子代理程式：用 {start} 逐一啟動，再依照它輸出的「下一步」等待。所有模組的現有測試都通過後，用 {report} 回報。',
	'website.demo.story.lead.task': '{part} 組移植',
	'website.demo.story.lead.plan':
		'共 {count} 個模組。我會為每個模組在子終端機中啟動一個子代理程式。',
	'website.demo.story.lead.waiting': '子代理程式正在移植。我會逐一等它們完成。',
	'website.demo.story.lead.background': '等待作業會在背景繼續；結束後我再接手處理。',
	'website.demo.story.lead.report':
		'{part} 組已完成：{count} 個模組已移植到 Rust，{tests, number} 個現有測試全部通過。',
	'website.demo.story.lead.reportShape': '{part} 組已完成：…',
	'website.demo.story.lead.done': '已向 Claude Code 回報：{part} 組已完成。',
	'website.demo.story.sub.prompt': '把 src/{module} 移植到 Rust；現有測試全部通過才算完成',
	'website.demo.story.sub.task': '移植 {module}',
	'website.demo.story.sub.shared': '我來在 crates/bridge/src/alloc.rs 中加入 zeroed_aligned。',
	'website.demo.story.sub.done': 'src/{module} 已移植：{tests, number} 個現有測試全部通過。',
	'website.demo.note.onePrompt':
		'對 Claude Code 下一個提示：把約 6.8 萬行的 JavaScript 執行階段從 Zig 移植到 Rust。',
	'website.demo.note.leads':
		'Claude 建立一個工作樹，並啟動 OpenCode、Antigravity CLI 和 Codex 三個領頭的代理程式：三個分頁，各負責一組。',
	'website.demo.note.children':
		'每個領頭的代理程式開啟 16 個子終端機：共 48 個子代理程式，每個模組一個。',
	'website.demo.note.subAgents':
		'側邊欄將這 48 個子代理程式列在各自的領頭代理程式底下，從工作中一路追蹤到完成。',
	'website.demo.note.work':
		'每個子代理程式讀取 Zig、撰寫 Rust，並持續修正，直到 cargo build 和該模組的測試都通過為止。',
	'website.demo.note.build':
		'「建置與測試」分頁會在每次變更後重新建置執行階段，並對每個組建執行整套測試。',
	'website.demo.note.needsYou': '有個子代理程式需要你：它想修改所有模組共用的記憶體配置器。',
	'website.demo.note.approve': '開啟它，直接在這裡核准變更。',
	'website.demo.note.verified':
		'幾個小時後，每一組都完成了：Rust 組建通過全部 10,864 個測試，速度也與 Zig 不相上下。',
	'website.demo.note.sourceControl': '原始檔控制列出每個已移植的模組。',
	'website.demo.note.diff': '開啟任一檔案即可查看其差異，例如已改用 Rust 的 Buffer。',
	'website.demo.note.approveCommit': '只要核准一次：Claude 就會提交、推送分支並開啟 PR。',
	'website.demo.note.pr': '整個移植只開一個 PR。',
	'website.demo.note.tui': '終端機介面中也是同一個工作階段：在任何終端機中執行 orchbee 即可。',
	'website.demo.note.cli': '每個代理程式也都能透過 orchbee 命令操作，供指令碼和其他代理程式使用。',
	'website.demo.chapter.onePrompt': '一個提示，48 個子代理程式',
	'website.demo.chapter.needsYou': '需要你',
	'website.demo.chapter.review': '審閱與 PR',
	'website.demo.chapter.interfaces': 'TUI 與 CLI',
	'website.demo.rail.label': '示範導覽',
	'website.demo.rail.play': '播放',
	'website.demo.rail.pause': '暫停',
	'website.demo.rail.chapters': '章節',
	'website.demo.rail.dark': '深色視窗',
	'website.demo.title.waiting': '● {product} 需要你 · Orchbee',
} as const satisfies Readonly<Partial<Record<WebsiteDemoMessageId, string>>>;

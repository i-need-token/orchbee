import type { WebsiteHomeMessageId } from '../en-US';

export const zhTWWebsiteHomeMessages = {
	'website.home.metaTitle': 'Orchbee — 所有代理程式，一處編排。',
	'website.home.metaDescription':
		'讓 Claude Code、Codex、Antigravity CLI 等 30 多種代理程式同時開工，還能互相調度。免費且開放原始碼。',
	'website.home.title': '<lead>所有代理程式，</lead><rest>一處編排。</rest>',
	'website.home.lead':
		'讓 Claude Code、Codex、Antigravity CLI 等 30 多種代理程式同時開工，還能互相調度。',
	'website.home.starOnGitHub': '在 GitHub 上按 Star',
	'website.home.star': 'Star',
	'website.home.facts': '免費且<repo>開放原始碼</repo> · Windows · 無遙測',
	'website.home.factsMacos': '免費且<repo>開放原始碼</repo> · Windows 與 macOS · 無遙測',
	'website.home.factsLinux': '免費且<repo>開放原始碼</repo> · Windows 與 Linux · 無遙測',
	'website.home.factsAll': '免費且<repo>開放原始碼</repo> · Windows、macOS 與 Linux · 無遙測',
	'website.home.story.label': 'Orchbee 示範',
	'website.home.story.steps': '步驟',
	'website.home.story.step': '第 {number} 步',
	'website.home.story.dark': '深色視窗',
	'website.home.story.starLead': '喜歡嗎？',
	'website.home.story.onePrompt':
		'<b>對 Claude Code 下一個提示。</b>三個領頭的代理程式各占一個分頁，共啟動 48 個子代理程式。',
	'website.home.story.work':
		'<b>每個子代理程式都有自己的終端機。</b>各自把一個模組從 Zig 移植到 Rust。',
	'website.home.story.sidebar':
		'<b>兩個側邊欄都追蹤著這 48 個。</b>無論在應用程式還是終端機中，都列在各自的領頭代理程式底下。',
	'website.home.story.build': '<b>「建置與測試」分頁</b>會在每次變更後重新執行建置和整套測試。',
	'website.home.story.needsYou':
		'<b>有個子代理程式需要你。</b>它的分頁會提示你，你可以直接在原處核准。',
	'website.home.story.verified':
		'<b>關掉視窗，代理程式照常運作。</b>幾個小時後，10,864 個測試全數通過。',
	'website.home.story.review':
		'<b>再次開啟即可審閱。</b>原始檔控制列出每個模組，按一下就能查看差異。',
	'website.home.story.pullRequest':
		'<b>在任一個視窗核准都行。</b>Claude Code 會提交、推送，並開啟一個 pull request。',
	'website.home.story.terminalInterface':
		'<b>在終端機中也是同一個工作階段。</b>在你喜歡的任何終端機中執行 orchbee 即可。',
	'website.home.story.commandLine':
		'<b>命令列也一樣，</b>指令碼和其他代理程式都能觸及每一個代理程式。',
	'website.home.features.label': 'Orchbee 能做什麼',
	'website.home.features.orchestration':
		'<b>代理程式之間互相調度。</b>一個代理程式啟動其他代理程式，分派給每個一部分工作，再等它們完成。',
	'website.home.features.orchestration.window':
		'桌面應用程式中的 Claude Code 和它啟動的三個代理程式',
	'website.home.features.subAgents':
		'<b>每個子代理程式都在自己的終端機中。</b>代理程式會在其面板的子終端機中啟動每個子代理程式，側邊欄則將它們連同狀態列在它底下。',
	'website.home.features.subAgents.window':
		'桌面應用程式中的 Codex，以及它在子終端機中啟動的子代理程式',
	'website.home.features.session':
		'<b>一個工作階段，三種入口。</b>桌面應用程式、終端機介面和命令列，連到的都是同一批代理程式。',
	'website.home.features.session.window': '桌面應用程式、終端機介面和命令列中的同一個工作階段',
	'website.home.features.machines':
		'<b>你的其他電腦，也在同一個工作階段裡。</b>新增一台可透過 SSH 連線的電腦，工作區、分頁或單一終端機就能在那裡執行。',
	'website.home.features.machines.window':
		'桌面應用程式中，這台電腦和另外兩台電腦上的工作區和終端機',
	'website.home.features.review':
		'<b>在桌面應用程式中審閱每一處變更。</b>檔案列列出工作區的檔案，原始檔控制則列出每一處變更及其差異。',
	'website.home.features.review.window': '桌面應用程式檔案列中的差異和原始檔控制',
	'website.home.features.search':
		'<b>代理程式、工作區、動作或設定，一搜就到。</b>桌面應用程式和終端機介面的搜尋都會把等你處理的代理程式排在最前面，桌面應用程式還能搜尋檔案。',
	'website.home.features.search.window': '桌面應用程式中的搜尋，最佳結果是等你處理的代理程式',
	'website.home.features.states': '一眼看出哪個代理程式需要你。',
	'website.home.features.background': '關掉視窗，代理程式照常工作。',
	'website.home.features.agents': 'Claude Code、Codex 等 30 多種代理程式 CLI 都能照原樣執行。',
	'website.home.install.kicker': '測試版',
	'website.home.install.title': '安裝',
	'website.home.install.lead':
		'Orchbee 目前為測試版，現已支援 Windows（x86_64）；macOS 和 Linux 版本正在開發中。',
	'website.home.install.releaseNotes': '{version} · 版本資訊',
	'website.home.install.leadMacos':
		'Orchbee 目前為測試版，現已支援 Windows（x86_64）和 macOS 13 或更新版本；Linux 版本正在開發中。',
	'website.home.install.leadLinux':
		'Orchbee 目前為測試版，現已支援 Windows（x86_64）和 Linux（x86_64 與 ARM64）；macOS 版本正在開發中。',
	'website.home.install.leadAll':
		'Orchbee 目前為測試版，支援 Windows（x86_64）、macOS 13 或更新版本，以及 Linux（x86_64 與 ARM64）。',
	'website.home.install.source': '取得原始碼並安裝相依套件',
	'website.home.install.sourceRequirements':
		'Windows（x86_64）。需要 Git、Node.js 22+、Corepack、Rust 1.97.0 和 Zig 0.16.0。',
	'website.home.install.sourceStart': '啟動桌面應用程式',
	'website.home.install.sourceNote': '目前還沒有預先建置的應用程式；這裡是從原始碼建置。',
} as const satisfies Readonly<Partial<Record<WebsiteHomeMessageId, string>>>;

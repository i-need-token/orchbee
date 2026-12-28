import type { WebsiteHomeMessageId } from '../en-US';

export const zhTWWebsiteHomeMessages = {
	'website.home.metaTitle': 'Orchbee — 所有代理程式，一處編排。',
	'website.home.metaDescription':
		'讓 Claude Code、Codex、Antigravity CLI 等 30 多種代理程式同時開工，還能互相調度。免費且開放原始碼。',
	'website.home.title': '<lead>所有代理程式，</lead><rest>一處編排。</rest>',
	'website.home.lead':
		'讓\u00A0<claude>Claude Code</claude>、<codex>Codex</codex>、<agy>Antigravity CLI</agy> 等 <more>30 多種</more>代理程式同時開工，還能互相調度。',
	'website.home.starOnGitHub': '在 GitHub 上按 Star',
	'website.home.star': 'Star',
	'website.home.facts': '免費且<repo>開放原始碼</repo> · Windows',
	'website.home.factsMacos': '免費且<repo>開放原始碼</repo> · Windows 與 macOS',
	'website.home.factsLinux': '免費且<repo>開放原始碼</repo> · Windows 與 Linux',
	'website.home.factsAll': '免費且<repo>開放原始碼</repo> · Windows、macOS 與 Linux',
	'website.home.demo.label': 'Orchbee 示範',
	'website.home.demo.lead': '一個代理程式派工給其他代理程式',
	'website.home.demo.needsYou': '誰在等你回答，一眼就看到',
	'website.home.demo.point': '網頁上點哪裡，代理程式就改哪裡',
	'website.home.demo.leadPicture':
		'Orchbee 應用程式：Claude Code 啟動 Antigravity CLI 和 Codex，兩者在旁邊同時工作',
	'website.home.demo.needsYouPicture':
		'Orchbee 應用程式：清單中有五個代理程式，正在等你回答的那個以黃色標示',
	'website.home.demo.pointPicture':
		'Orchbee 應用程式：Claude Code 旁邊是它正在製作的網頁，網頁中有一部分已選取，準備傳送給它',
	'website.home.demo.pause': '暫停示範',
	'website.home.demo.play': '播放示範',
	'website.home.agents.title': '你慣用的代理程式，直接就能跑',
	'website.home.agents.lead': '沿用原有的安裝、登入和設定，總共支援 30 多種代理程式。',
	'website.home.agents.more': '更多',
	'website.home.agents.fewer': '顯示較少',
	'website.home.compare.label': '開一堆終端機，還是用 Orchbee',
	'website.home.compare.terminals': '開十個終端機，你得一個一個找。',
	'website.home.compare.terminals.lead': '其中一個正在等你回答。',
	'website.home.compare.terminals.picture': '層層疊疊的終端機視窗，其中一個被壓在下面，正在提問',
	'website.home.compare.orchbee': '在 Orchbee 裡，一眼就看到。',
	'website.home.compare.orchbee.lead': '黃色的那個正在等你。',
	'website.home.compare.orchbee.picture':
		'同樣的十個代理程式列在 Orchbee 的側邊欄中，等你回答的那個以黃色標示',
	'website.home.conversation.title': '把終端機變成對話',
	'website.home.conversation.lead':
		'代理程式的回答、改過的檔案一目了然，要執行的命令直接核准。終端機隨時按一下就能切回。',
	'website.home.conversation.agents':
		'目前只支援 Antigravity CLI。希望其他代理程式也能這樣用？<issue>到 GitHub 告訴我們</issue>。',
	'website.home.conversation.picture':
		'Orchbee 應用程式：以對話呈現的 Antigravity CLI，有它的回答、改過的檔案、逐行的變更，以及一個等待核准的命令',
	'website.home.plan.title': '先核准計畫再動手',
	'website.home.plan.lead': '它會先寫下打算怎麼做。你可以核准，也可以要求修改。',
	'website.home.plan.picture': 'Orchbee 應用程式中一份計畫的步驟，下方是核准和要求修改的按鈕',
	'website.home.question.title': '按一下就回答',
	'website.home.question.lead': '它需要你做決定時，選一個選項，或自己輸入答案。',
	'website.home.question.picture':
		'Orchbee 應用程式中代理程式提出的一個問題，有三個可選的答案，以及自行輸入的欄位',
	'website.home.model.title': '隨時切換模型',
	'website.home.model.lead': '思考強度也能調整。圓環顯示上下文用了多少。',
	'website.home.model.picture': 'Orchbee 應用程式中的模型清單，附有調整代理程式思考強度的滑桿',
	'website.home.crew.title': '一個提示，48\u00A0個子代理程式開工',
	'website.home.crew.lead':
		'碰到大工程，你的代理程式會自行拆分，再啟動子代理程式分頭進行。每個子代理程式都有自己的終端機，你隨時可以進去查看或介入。',
	'website.home.crew.picture':
		'Orchbee 應用程式中，一個代理程式分派出 48 個模組，清單中它的下方是每個子代理程式的狀態',
	'website.home.back.title': '關掉視窗，到哪都能接著做',
	'website.home.back.lead':
		'代理程式是在你電腦的背景執行，而不是在視窗裡。從應用程式或任何終端機都能重新開啟。',
	'website.home.back.app': '在應用程式中',
	'website.home.back.terminal': '在終端機中，透過 SSH 也行',
	'website.home.back.picture': '同一批代理程式，分別顯示在 Orchbee 應用程式和終端機中',
	'website.home.more.title': '其他大小事，也都在同一個視窗',
	'website.home.more.lead': '看分支、審閱變更、管理伺服器、使用其他電腦，都不必切換應用程式。',
	'website.home.worktrees.title': '每件工作都有自己的分支',
	'website.home.worktrees.lead':
		'從側邊欄開啟 Git 工作樹，代理程式就不會動到彼此的檔案。合併之後，連同分支一起移除。',
	'website.home.worktrees.picture':
		'Orchbee 應用程式中建立工作樹的表單，後方是工作區清單，每個工作區各在自己的分支上',
	'website.home.commands.title': '代理程式也能指揮代理程式',
	'website.home.commands.lead':
		'只要一個命令，代理程式就能啟動另一個代理程式，把工作交給它，再讀取它的回答。',
	'website.home.commands.picture':
		'Orchbee 應用程式的兩個終端機：Codex 各用一個命令啟動了 Claude Code 和 Antigravity CLI，Claude Code 正在處理分到的部分',
	'website.home.search.title': '什麼都找得到',
	'website.home.search.lead':
		'代理程式、工作區、檔案和設定都能搜尋，正在等你的代理程式排在最前面。',
	'website.home.search.picture':
		'Orchbee 應用程式中的搜尋：輸入一個字詞，列出相符的代理程式、工作區和檔案',
	'website.home.tabs.title': '什麼都能並排',
	'website.home.tabs.lead':
		'代理程式、檔案、網頁和終端機全都是分頁。拖到邊緣就能分割視窗，也可以讓它浮在最上層。',
	'website.home.tabs.picture':
		'在 Orchbee 應用程式中拖曳一個檔案分頁：代理程式旁那個網頁的下半部已標示為它的新位置',
	'website.home.review.title': '上線之前，看過每一處變更',
	'website.home.review.lead': '代理程式改了什麼，逐檔看清楚，當場就能提交。',
	'website.home.review.picture': 'Orchbee 應用程式中一個檔案的逐行變更，旁邊是所有已變更檔案的清單',
	'website.home.ports.title': '什麼在哪裡執行，一清二楚',
	'website.home.ports.lead': '代理程式啟動的每個伺服器，都依工作區列出。忘了關的，在這裡停止。',
	'website.home.ports.picture':
		'Orchbee 應用程式中各工作區正在執行的伺服器及其連接埠，以及停止伺服器的按鈕',
	'website.home.graph.title': '所有分支，一覽無遺',
	'website.home.graph.lead': '直接在圖形上比較、合併代理程式的分支，或重定基底。',
	'website.home.graph.picture':
		'Orchbee 應用程式中，所有分支的提交畫成一張圖形，並開著一個分支的選單',
	'website.home.machines.title': '其他電腦也能一起用',
	'website.home.machines.lead': '能用 SSH 連上的機器都可以新增，上面的代理程式都在同一份清單裡。',
	'website.home.machines.picture':
		'Orchbee 應用程式中一個工作區的選單：有三台電腦可選，並顯示各自可用的 CPU、記憶體和磁碟',
	'website.home.themes.title': '換成你的風格',
	'website.home.themes.lead': '淺色和深色佈景主題各十款，主題色彩隨你選。白天用一款，晚上換一款。',
	'website.home.themes.picture': 'Orchbee 應用程式的幾款淺色佈景主題',
	'website.home.install.title': '免費且開放原始碼。不需帳號，也沒有遙測。',
	'website.home.install.lead':
		'Orchbee 目前支援 Windows（x86_64）；macOS 和 Linux 版本正在開發中。',
	'website.home.install.releaseNotes': '{version} · 版本資訊',
	'website.home.install.leadMacos':
		'Orchbee 目前支援 Windows（x86_64）和 macOS 13 或更新版本；Linux 版本正在開發中。',
	'website.home.install.leadLinux':
		'Orchbee 目前支援 Windows（x86_64）和 Linux（x86_64 與 ARM64）；macOS 版本正在開發中。',
	'website.home.install.leadAll':
		'Orchbee 支援 Windows（x86_64）、macOS 13 或更新版本，以及 Linux（x86_64 與 ARM64）。',
	'website.home.install.source': '取得原始碼並安裝相依套件',
	'website.home.install.sourceRequirements':
		'Windows（x86_64）。需要 Git、Node.js 22+、Corepack、Rust 1.97.0 和 Zig 0.16.0。',
	'website.home.install.sourceStart': '啟動桌面應用程式',
	'website.home.install.sourceNote': '目前還沒有預先建置的應用程式；這裡是從原始碼建置。',
} as const satisfies Readonly<Partial<Record<WebsiteHomeMessageId, string>>>;

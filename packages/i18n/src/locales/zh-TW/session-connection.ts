import type { SessionConnectionMessageId } from '../en-US';

export const zhTWSessionConnectionMessages = {
	'session.connection.disconnected': '已中斷連線',
	'session.connection.editsHeldBack': '已中斷連線：未儲存的編輯內容太大，重新連線時無法保留',
	'session.connection.reconnect': '重新連線',
	'session.connection.reconnectDescription':
		'重新連線此視窗；如果 Orchbee 工作階段已停止，會先重新啟動它。',
	'session.connection.unavailable.description': '此視窗無法連線到 Orchbee 工作階段。',
	'session.connection.unavailable.desktopTooOld':
		'Orchbee Desktop {desktopVersion} 版本過舊，無法加入{hasSessionVersion, select, true {執行中的工作階段（{sessionVersion}）} other {執行中的工作階段}}。請使用 <command>orchbee update</command> 更新 Orchbee，然後再試一次。',
	'session.connection.unavailable.developmentBuildMismatch':
		'此開發組建無法加入執行中的工作階段。請執行 <command>orchbee server stop</command> 將它停止，然後再試一次。',
	'session.connection.unavailable.otherEnvironment':
		'此 Orchbee Desktop 屬於另一個環境，無法加入執行中的工作階段。',
	'session.connection.unavailable.olderSession.command':
		'Orchbee 無法開啟終端機視窗。請在終端機中執行以下命令，並在系統詢問時輸入工作階段的名稱；Orchbee {sessionVersion} 停止此工作階段後，此視窗會重新啟動它。',
	'session.connection.unavailable.olderSession.copied': '已複製',
	'session.connection.unavailable.olderSession.copy': '複製命令',
	'session.connection.unavailable.olderSession.offered':
		'此工作階段由 Orchbee {sessionVersion} 執行，Orchbee Desktop {desktopVersion} 無法加入它，也無法讓其中的終端機繼續執行。「重新啟動終端機」會開啟一個{system, select, windows {主控台視窗} macos {「終端機」視窗} other {終端機視窗}}，在其中輸入工作階段的名稱後，Orchbee {sessionVersion} 會停止此工作階段，接著由此視窗重新啟動它：每個終端機都會在原本的資料夾中重新啟動，其中執行的程式則會結束。',
	'session.connection.unavailable.olderSession.opened':
		'請在已開啟的{system, select, windows {主控台視窗} macos {「終端機」視窗} other {終端機視窗}}中輸入工作階段的名稱。Orchbee {sessionVersion} 停止此工作階段後，此視窗會重新啟動它。',
	'session.connection.unavailable.olderSession.restart': '重新啟動終端機…',
	'session.connection.unavailable.pathRefused.accessControlList':
		'{system, select, windows {Orchbee 無法使用 {path}：其權限中有 Orchbee 無法核對的項目。請在「內容 > 安全性 > 進階」中移除該項目，或將 ORCHBEE_HOME 設為只有你能開啟的資料夾。} other {Orchbee 無法使用 {path}：它的存取控制清單可能允許其他使用者存取。請執行 <command>chmod -RN {path}</command>，然後重新啟動 Orchbee。}}',
	'session.connection.unavailable.pathRefused.locksUnsupported':
		'Orchbee 無法將資料儲存在 {path}：此檔案系統不支援檔案鎖定。請將 ORCHBEE_HOME 設為這台電腦本機磁碟上的資料夾。',
	'session.connection.unavailable.pathRefused.otherOwner':
		'{system, select, windows {Orchbee 無法使用 {path}：其擁有者不是你、SYSTEM 或 Administrators。請在「內容 > 安全性 > 進階」中將你的帳號設為其擁有者，或將 ORCHBEE_HOME 設為你擁有的資料夾。} other {Orchbee 無法使用 {path}：它屬於其他使用者。如果你是用 sudo 啟動 Orchbee，請改以自己的身分執行，或將 ORCHBEE_HOME 設為你擁有的資料夾。}}',
	'session.connection.unavailable.pathRefused.othersCanChange':
		'{system, select, windows {Orchbee 無法使用 {path}：它沒有任何權限設定，因此每個帳號都能變更它。請將 ORCHBEE_HOME 設為這台電腦本機磁碟上的資料夾。} other {Orchbee 無法使用 {path}：其他使用者可以變更它。請執行 <command>chmod go-w {path}</command>，然後重新啟動 Orchbee。}}',
	'session.connection.unavailable.pathRefused.othersCanRead':
		'{system, select, windows {Orchbee 無法使用 {path}：其權限允許你、SYSTEM 和 Administrators 以外的帳號存取。請在「內容 > 安全性 > 進階」中移除該存取權，或將 ORCHBEE_HOME 設為只有你能開啟的資料夾。} other {Orchbee 無法使用 {path}：其他使用者可以讀取它。請執行 <command>chmod -R go-rwx {path}</command>，然後重新啟動 Orchbee。}}',
	'session.connection.unavailable.pathRefused.permissionsNotKept':
		'Orchbee 無法將資料儲存在 {path}：此檔案系統不會保留檔案權限。請將 ORCHBEE_HOME 設為這台電腦本機磁碟上的資料夾。',
	'session.connection.unavailable.pathRefused.symbolicLink':
		'{system, select, windows {Orchbee 無法使用 {path}：它是連結或連接點。Orchbee 只會將資料儲存在實際的資料夾中；請將 ORCHBEE_HOME 設為這樣的資料夾。} other {Orchbee 無法使用 {path}：它是符號連結。只有資料資料夾本身和 config.toml 可以是連結。}}',
	'session.connection.unavailable.pathRefused.unsafeSocketFolder':
		'Orchbee 無法使用 {path} 存放通訊端：它屬於其他使用者，或對其他使用者開放。請將它刪除，然後重新啟動 Orchbee。',
	'session.connection.unavailable.recoveryBlocked':
		'先前啟動的 {role, select, server {Server} worker {Worker} other {Terminal Host}} 仍在執行（{program}，處理程序 {processId}），因此 Orchbee 無法啟動此工作階段。{system, select, linux {請使用 <command>kill {processId}</command> 結束該處理程序} macos {請在「活動監視器」中結束該處理程序} other {請在「工作管理員」中結束該處理程序}}，或重新啟動電腦；下次啟動時便會自動復原工作階段。',
	'session.connection.unavailable.recoveryRequired':
		'此工作階段需要先復原才能啟動。若要檢查，請在終端機中執行 <command>orchbee doctor</command>。',
	'session.connection.unavailable.serverNotStarted':
		'{cause, select, missing {Orchbee 無法啟動此工作階段：系統找不到它的程式檔案。請重新安裝 Orchbee，或檢查該檔案是否已被安全性軟體移除。} denied {Orchbee 無法啟動此工作階段：系統拒絕存取它的程式檔案，可能是安全性軟體或系統原則封鎖了它。} code {Orchbee 無法啟動此工作階段：系統拒絕執行它的程式（錯誤 {code}）。} other {Orchbee 無法啟動此工作階段：系統拒絕執行它的程式。}}',
	'session.connection.unavailable.sessionTooOld':
		'{hasSessionVersion, select, true {執行中的工作階段（{sessionVersion}）版本過舊，Orchbee Desktop {desktopVersion} 無法更新它。請稍後再試；如果仍然失敗，請} other {執行中的工作階段是由早於版本檢查機制的 Orchbee 所啟動。請}}使用啟動它的那個 Orchbee 執行 <command>server stop</command>，然後再試一次；其中的終端機會在原本的資料夾中重新啟動。',
	'session.connection.unavailable.storeUnavailable':
		'無法在這台電腦上安裝 Orchbee，因此無法從此 AppImage 啟動。請檢查磁碟可用空間和 <command>ORCHBEE_INSTALL_DIR</command>，然後再試一次。',
	'session.connection.unavailable.title': '無法使用 Orchbee 工作階段',
	'session.connection.unavailable.tryAgain': '重試',
	'session.connection.workbenchFailed.description':
		'你的終端機仍在 Orchbee 工作階段中執行。重新載入視窗即可再次顯示它們。',
	'session.connection.workbenchFailed.reload': '重新載入',
	'session.connection.workbenchFailed.title': '此視窗發生問題',
} as const satisfies Readonly<Partial<Record<SessionConnectionMessageId, string>>>;

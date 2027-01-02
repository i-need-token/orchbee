# Product Language

## Authority and use

This reference owns approved product terminology and repeated interaction copy for every shipped locale. Runtime catalogs remain authoritative for complete messages; this reference constrains word choice and does not replace descriptors, translator context, or locale files.

Before adding or changing product copy:

1. Identify the product concept or user action, then use the approved term or action label below.
2. Search the affected catalog and neighboring interface for competing wording.
3. Add a term only when a concrete product concept recurs or could be translated inconsistently.
4. Add an interaction rule only when a repeated product scenario has multiple plausible labels.
5. Update this reference and every affected locale catalog in the same change when an approved decision changes.

Grammar may vary with a complete message, but the underlying product concept and action meaning remain stable. Matching visible text does not justify reusing an unrelated message ID.

## Product terminology

| Concept               | `en-US`               | `zh-CN`      | Use                                                                    | Avoid as synonyms                          |
| --------------------- | --------------------- | ------------ | ---------------------------------------------------------------------- | ------------------------------------------ |
| Orchbee               | Orchbee               | Orchbee      | Product name                                                           | Transliterated or translated product names |
| Browser access        | Browser access        | 浏览器访问   | Desktop surface for using a terminal from a browser                    | Web access、浏览器连接                     |
| Built-in colors       | Built-in colors       | 内置颜色     | Terminal colors option `host`; in the GUI it paints the theme's colors | Terminal default、Host、终端默认、主机     |
| Color theme name      | Gruvbox Dark          | Gruvbox Dark | Published name of a third-party color theme; never translated          | Translated names such as Gruvbox 深色      |
| Command output        | Command output        | 命令输出     | Shell-marked text produced by one command                              | Terminal output、log                       |
| Editor                | Editor                | 编辑器       | A file open in the file overlay, and its tab, in commands and messages | Tab、标签页                                |
| File Bar              | File Bar              | 文件栏       | Column of file views beside the terminal area; never the Sidebar       | Primary Side Bar、Sidebar、侧边栏、边栏    |
| File overlay          | File overlay          | 文件浮窗     | Place over the terminal area where a Workspace's files open            | Window、窗口、弹窗                         |
| Keyboard shortcut     | Keyboard shortcut     | 键盘快捷键   | Physical chord bound to one semantic product action                    | Hotkey、快捷方式                           |
| Personal Access Token | Personal Access Token | 个人访问令牌 | Installation-scoped secret used to sign in to Browser access           | Access token、API token、personal token    |
| Planned               | Planned               | 规划中       | Visible future setting that is explicitly unavailable and inert        | Coming soon、即将推出、未来                |
| Ports & Processes     | Ports & Processes     | 端口与进程   | Page of what the Session's terminals run, in titles and commands       | Task Manager、任务管理器                   |
| Project               | Project               | 项目         | Optional named organization of independent Workspaces                  | 工程                                       |
| Workspace             | Workspace             | 工作区       | Independent terminal context, optionally grouped in a Project          | Session、会话                              |
| Service               | Service               | 服务         | Port a program in a terminal serves for others, with that program      | Server、服务器                             |
| Settings              | Settings              | 设置         | Product configuration entry or surface                                 | 偏好设置、配置                             |
| Sidebar               | Sidebar               | 边栏         | Supporting navigation or tool surface at an edge                       | 侧边栏、侧栏                               |
| Tab                   | Tab                   | 标签页       | Selectable item and its associated content surface                     | 选项卡、页签                               |
| Tab group             | Tab group             | 标签页组     | Collection that owns one or more tabs                                  | 标签组、分组                               |
| Tab strip             | Tab strip             | 标签栏       | Container that presents and manages tabs                               | 标签页栏、选项卡栏                         |
| Terminal              | Terminal              | 终端         | Terminal session or terminal surface                                   | 控制台、命令行                             |
| Terminal session      | Terminal session      | 终端会话     | One running shell/process lifetime owned by a Terminal presentation    | 控制台会话、命令行会话                     |
| Usage                 | Usage                 | 用量         | Page of what the Agents used and may still use, in titles and commands | Quota、使用情况、配额                      |
| Window                | Window                | 窗口         | Native Desktop application window                                      | 页面、视图                                 |

Do not add general language merely to enlarge the table. Record only product terms whose stable translation prevents a real ambiguity.

## Interaction actions

Prefer a specific action verb over a generic confirmation label. A form inside a dialog does not make its primary action `Submit`; name the result of the action.

| Intent                        | `en-US` | `zh-CN` | Use                                                                | Do not substitute                                  |
| ----------------------------- | ------- | ------- | ------------------------------------------------------------------ | -------------------------------------------------- |
| Create a durable entity       | Create  | 创建    | A new named entity exists after success                            | Submit, OK, Confirm                                |
| Persist edits                 | Save    | 保存    | Current edits become durable                                       | Submit, Confirm                                    |
| Add to a collection           | Add     | 添加    | An item is attached or inserted without implying a new entity      | Create, Submit                                     |
| Send for processing           | Submit  | 提交    | A request, workflow, or approval enters downstream processing      | Save, OK; do not use for every dialog form         |
| Apply a choice                | Apply   | 应用    | A setting or selection takes effect                                | Submit                                             |
| Confirm a stated decision     | Confirm | 确认    | The interaction explicitly asks the user to confirm a prior choice | Generic form completion; use a specific verb first |
| Acknowledge information       | OK      | 确定    | The dialog has no domain action or data mutation                   | Submit, Save                                       |
| Abort an unfinished operation | Cancel  | 取消    | Dismiss without committing the pending operation                   | Close                                              |
| Dismiss a completed/read view | Close   | 关闭    | Leave an informational or completed surface                        | Cancel                                             |
| Destroy an owned entity       | Delete  | 删除    | The entity is destroyed                                            | Remove, Confirm                                    |
| Detach without destroying     | Remove  | 移除    | Membership or association ends while the entity remains            | Delete                                             |
| Repeat a failed operation     | Retry   | 重试    | Attempt the same failed operation again                            | Submit                                             |

- A destructive confirmation uses the specific destructive verb such as `Delete`, not `OK` or `Confirm`.
- Paired state actions use stable opposites, such as Show/Hide, Expand/Collapse, Pin/Unpin, and Add/Remove.
- Button labels are concise action phrases without terminal punctuation. Explanations, consequences, and recovery guidance belong in the surrounding message.
- Reuse a label consistently within one interaction, including its button, menu item, tooltip, notification, and accessibility text, while keeping separately owned message IDs when their semantics differ.

**Stop** (停止) ends a service or a port forward and keeps its terminal; **End Process** (结束进程) ends exactly the process it names. Neither is Close or Kill.

Use **Close Workspace** for closing one Workspace and its terminals, **Ungroup** for removing only a Project while retaining its Workspaces, and **Close All Workspaces** for the separate explicit group-wide close. The rows that start work are **New Workspace**, **New Project…**, **New Branch (Worktree)…**, **Open Existing Branch** and **Open Folder…**, each understood from its name alone, without an explanation under it. Work on its own files is a new **branch**, a word every Git user knows, with the worktree only in brackets, and never **New Worktree** beside **New Workspace**. Default names use an available localized base name with numeric suffixes; explicit user names stay unchanged.

## Names shared with the TUI

A person who uses Windows Terminal, iTerm2, Ghostty or the VS Code terminal every day must understand every name without knowing Orchbee's internals. These names are shared with the TUI; identifiers, action ids and wire names keep their own spelling.

| Concept                                           | `en-US`                            | `zh-CN`                  | Avoid                      |
| ------------------------------------------------- | ---------------------------------- | ------------------------ | -------------------------- |
| Make this window the one that types and sizes     | Type here                          | 在这里输入               | Take control、接管         |
| This window shows the terminal but does not type  | View only                          | 仅查看                   | Read-only                  |
| Another window is known to hold the terminal      | Another window is typing here.     | 另一个窗口正在这里输入。 | Client, controller、客户端 |
| What Type here does, when the holder is not known | Send your typing to this terminal. | 把键盘输入发到这个终端。 | Take control、接管         |
| A view smaller than the terminal                  | Only part is shown                 | 只显示了一部分           | Live crop、实时裁切        |
| A Panel's first terminal                          | Main terminal                      | 主终端                   | Primary terminal           |
| A Panel's further terminals                       | Child terminal                     | 子终端                   | Secondary terminal、副终端 |
| One child terminal                                | Its terminal's title               | 终端的标题               | Its creation number        |
| A child terminal's place, in a location           | Terminal N                         | 终端 N                   | Child terminal N、子终端 N |
| Fill the Tab with one Panel, and undo it          | Maximize / Restore                 | 最大化 / 还原            | Toggle maximization, zoom  |
| Remove a Project, keep its Workspaces             | Ungroup                            | 取消分组                 | Dissolve、解散             |
| Sidebar heading over Workspaces without a Project | Workspaces                         | 工作区                   | Recents、最近              |
| An Agent whose state Orchbee cannot read          | Status unknown                     | 状态未知                 | Limited status、状态受限   |
| Split the Panel downward                          | Split down                         | 向下拆分                 | Split below、向下分割      |

"Client" never appears in product copy; say window (窗口). In notices, Worker, Terminal Host and Server are Orchbee.

A grey row says why only when the fix is not obvious, in one form each: **Terminal disconnected** (终端已断开), **Not in a Git repository** (不在 Git 仓库里), **Select text first** (请先选中文本), and **Stop it first to delete it** (先停止才能删除) under a running Session's Delete Session…. Every other disabled row is simply grey, with no reason and no short form.

## File Bar copy

The File Bar, the file overlay and their dialogs say in English what VS Code says at the [pinned commit](../../../apps/web/docs/file-bar.md#what-specifies-the-behavior), with Orchbee's nouns for what is Orchbee's, so a message taken from VS Code keeps its sentence where [Status sentences](#status-sentences) would write another, and only a message VS Code lacks follows them. `zh-CN` is translated here rather than copied, with VS Code's Chinese language pack as the reference for terms: 资源管理器 for Explorer, 源代码管理 for Source Control, 更改 for changes. A word Orchbee's released copy already uses stays rather than the pack's: 撤销 for undo, 贮藏 for stash and 检出 for checkout, not 撤消, 储藏 and 签出. 边栏 stays the Sidebar, 标签页 a terminal Tab and 工作区 an Orchbee Workspace, so what VS Code calls by those words takes another, such as Compare with Main Checkout (与主检出比较) for Compare with Workspace.

A thrown error's text never shows. Git's own words may, as data inside a localized sentence: a failure Orchbee has no message for shows the line of Git's error that VS Code's extension would show, with Open Git Log beside it.

## Desktop menu bar

The menu bar's titles use the platform's own words, on macOS Apple's; its items use the product's term where one exists and the platform's word otherwise.

| Concept                              | `en-US` | `zh-CN` | Avoid in the menu bar |
| ------------------------------------ | ------- | ------- | --------------------- |
| Menu of reload, zoom and full screen | View    | 显示    | 视图、查看            |
| Item that copies the selection       | Copy    | 复制    | 拷贝                  |

The Action category **View** keeps 视图 outside the menu bar.

## Status sentences

A notice says one of three things, the same way in both clients:

- A failure is one plain sentence: **Couldn't {action} {object}.** (没能{动作}{对象}。), such as **Couldn't rename the Tab.** (没能重命名标签页。). A short reason or the place in the interface that fixes it may follow, never a reason code, an id, a revision or another internal noun.
- An unknown outcome is exactly **Not sure it finished. Check, then try again.** (不确定是否完成，请先看一下再重试。). A close that is already settled as not done keeps **Couldn't close {label}.** (没能关闭 {label}。).
- A success says nothing: its result shows on screen, or it has none to show.

No notice tells a person to run an `orchbee` command, except a configuration file syntax error, which keeps `orchbee config check`. Troubleshooting detail goes to the existing diagnostic log, never to a new surface.

## Other shipped locales

The tables above give each concept's meaning, its `en-US` source and its `zh-CN` term. The other shipped locales use the terms below; where a concept has no row, follow the established term of the VS Code language pack for that language. Names that are never translated in `zh-CN` (Orchbee, Workbench, Server, Worker, Terminal Host, Git, key names, color theme names) are never translated in these locales either.

### Register and style

| Locale  | Register and style                                                                                                                                                                                                                                                                                                                                                                  |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ja-JP` | です/ます in sentences; buttons and menu items are plain noun/verb forms (保存, 閉じる). Full-width 。、「」（）in Japanese text; a half-width space between katakana compounds as Microsoft style does (タブ グループ); no space between Japanese and Latin words or numbers.                                                                                                      |
| `ko-KR` | 합니다/하십시오체 for sentences (…할 수 없습니다, …하세요 is acceptable for instructions); buttons are noun forms (저장, 닫기). Microsoft Korean style.                                                                                                                                                                                                                             |
| `es-ES` | Spanish of Spain, informal "tú" (puedes, abre). Buttons are infinitives (Guardar, Cerrar). Use "archivo", "carpeta", "pestaña", "Añadir". Opening ¿ ¡.                                                                                                                                                                                                                              |
| `pt-BR` | Brazilian Portuguese, "você". Buttons are infinitives (Salvar, Fechar). arquivo, tela, aba, baixar, salvar, excluir, usuário, registro.                                                                                                                                                                                                                                             |
| `pt-PT` | European Portuguese (AO90 spelling), never Brazilian forms. Avoid "você"; use impersonal or third-person phrasing and infinitive imperatives. ficheiro, ecrã, separador, transferir, guardar, eliminar, utilizador, registo, ativar, definições.                                                                                                                                    |
| `zh-TW` | Traditional Chinese as used in Taiwan, Taiwan IT vocabulary (檔案, 資料夾, 視窗, 設定, 程式, 預設, 搜尋, 儲存, 伺服器, 連線, 剪貼簿, 介面, 資訊, 支援, 執行, 檢視, 選取, 游標, 字型, 網路, 帳號, 登入). Full-width punctuation as zh-CN does. Use 你, not 您. Never Simplified characters or mainland terms (文件→檔案, 文件夹→資料夾, 设置→設定, 程序→程式, 默认→預設, 信息→資訊). |
| `de-DE` | Formal "Sie". Buttons are infinitives (Speichern, Schließen). German quotation marks „…“. Compound nouns written as German does (Terminalsitzung).                                                                                                                                                                                                                                  |
| `fr-FR` | Formal "vous". Buttons are infinitives (Enregistrer, Fermer). Guillemets « … » with a no-break space inside (U+00A0). A regular space before : ; ? ! is acceptable. Write every apostrophe as ’ (U+2019), never ', because ' is an ICU escape.                                                                                                                                      |

### Product terms

| Concept               | `ja-JP`                   | `ko-KR`            | `es-ES`                     | `pt-BR`                  | `pt-PT`                   | `zh-TW`        | `de-DE`                       | `fr-FR`                   |
| --------------------- | ------------------------- | ------------------ | --------------------------- | ------------------------ | ------------------------- | -------------- | ----------------------------- | ------------------------- |
| Session               | セッション                | 세션               | sesión                      | sessão                   | sessão                    | 工作階段       | Sitzung                       | session                   |
| Project               | プロジェクト              | 프로젝트           | proyecto                    | projeto                  | projeto                   | 專案           | Projekt                       | projet                    |
| Workspace             | ワークスペース            | 작업 영역          | espacio de trabajo          | espaço de trabalho       | espaço de trabalho        | 工作區         | Arbeitsbereich                | espace de travail         |
| Directory             | ディレクトリ              | 디렉터리           | directorio                  | diretório                | diretório                 | 目錄           | Verzeichnis                   | répertoire                |
| Folder                | フォルダー                | 폴더               | carpeta                     | pasta                    | pasta                     | 資料夾         | Ordner                        | dossier                   |
| File                  | ファイル                  | 파일               | archivo                     | arquivo                  | ficheiro                  | 檔案           | Datei                         | fichier                   |
| Worktree              | ワークツリー              | 작업 트리          | árbol de trabajo            | árvore de trabalho       | árvore de trabalho        | 工作樹         | Worktree                      | arbre de travail          |
| Tab                   | タブ                      | 탭                 | pestaña                     | aba                      | separador                 | 分頁           | Tab                           | onglet                    |
| Tab group             | タブ グループ             | 탭 그룹            | grupo de pestañas           | grupo de abas            | grupo de separadores      | 分頁群組       | Tabgruppe                     | groupe d’onglets          |
| Tab strip             | タブ バー                 | 탭 표시줄          | barra de pestañas           | barra de abas            | barra de separadores      | 分頁列         | Tableiste                     | barre d’onglets           |
| Panel                 | パネル                    | 패널               | panel                       | painel                   | painel                    | 面板           | Panel                         | panneau                   |
| Window                | ウィンドウ                | 창                 | ventana                     | janela                   | janela                    | 視窗           | Fenster                       | fenêtre                   |
| Terminal              | ターミナル                | 터미널             | terminal                    | terminal                 | terminal                  | 終端機         | Terminal                      | terminal                  |
| Terminal session      | ターミナル セッション     | 터미널 세션        | sesión de terminal          | sessão de terminal       | sessão de terminal        | 終端機工作階段 | Terminalsitzung               | session de terminal       |
| Main terminal         | メイン ターミナル         | 기본 터미널        | terminal principal          | terminal principal       | terminal principal        | 主終端機       | Hauptterminal                 | terminal principal        |
| Child terminal        | 子ターミナル              | 하위 터미널        | terminal hijo               | terminal filho           | terminal filho            | 子終端機       | Unterterminal                 | terminal enfant           |
| Machine               | マシン                    | 머신               | máquina                     | máquina                  | máquina                   | 機器           | Maschine                      | machine                   |
| Agent                 | エージェント              | 에이전트           | agente                      | agente                   | agente                    | 代理程式       | Agent                         | agent                     |
| Settings              | 設定                      | 설정               | Configuración               | Configurações            | Definições                | 設定           | Einstellungen                 | Paramètres                |
| Sidebar               | サイドバー                | 사이드바           | barra lateral               | barra lateral            | barra lateral             | 側邊欄         | Seitenleiste                  | barre latérale            |
| File Bar              | ファイル バー             | 파일 표시줄        | barra de archivos           | barra de arquivos        | barra de ficheiros        | 檔案列         | Dateileiste                   | barre de fichiers         |
| File overlay          | ファイル オーバーレイ     | 파일 오버레이      | superposición de archivos   | sobreposição de arquivos | sobreposição de ficheiros | 檔案浮窗       | Dateiüberlagerung             | superposition de fichiers |
| Editor                | エディター                | 편집기             | editor                      | editor                   | editor                    | 編輯器         | Editor                        | éditeur                   |
| Explorer              | エクスプローラー          | 탐색기             | Explorador                  | Explorador               | Explorador                | 檔案總管       | Explorer                      | Explorateur               |
| Search (view)         | 検索                      | 검색               | Buscar                      | Pesquisar                | Pesquisar                 | 搜尋           | Suchen                        | Rechercher                |
| Source Control        | ソース管理                | 소스 제어          | Control de código fuente    | Controle do Código-Fonte | Controlo de Código-Fonte  | 原始檔控制     | Quellcodeverwaltung           | Contrôle de code source   |
| Changes (Git)         | 変更                      | 변경 내용          | cambios                     | alterações               | alterações                | 變更           | Änderungen                    | modifications             |
| Commit (noun/verb)    | コミット                  | 커밋               | confirmación / confirmar    | commit / fazer commit    | commit / fazer commit     | 提交           | Commit / committen            | commit / valider          |
| Keyboard shortcut     | キーボード ショートカット | 바로 가기 키       | método abreviado de teclado | atalho de teclado        | atalho de teclado         | 鍵盤快速鍵     | Tastenkombination             | raccourci clavier         |
| Personal Access Token | 個人用アクセス トークン   | 개인용 액세스 토큰 | token de acceso personal    | token de acesso pessoal  | token de acesso pessoal   | 個人存取權杖   | Persönliches Zugriffstoken    | jeton d’accès personnel   |
| Browser access        | ブラウザー アクセス       | 브라우저 액세스    | acceso desde el navegador   | acesso pelo navegador    | acesso pelo browser       | 瀏覽器存取     | Browserzugriff                | accès par navigateur      |
| Built-in colors       | 組み込みの色              | 기본 제공 색       | colores integrados          | cores integradas         | cores incorporadas        | 內建色彩       | Integrierte Farben            | couleurs intégrées        |
| Command output        | コマンド出力              | 명령 출력          | salida del comando          | saída do comando         | saída do comando          | 命令輸出       | Befehlsausgabe                | sortie de la commande     |
| Planned               | 予定                      | 예정               | Previsto                    | Planejado                | Planeado                  | 規劃中         | Geplant                       | Prévu                     |
| Type here             | ここに入力                | 여기에 입력        | Escribir aquí               | Digitar aqui             | Escrever aqui             | 在這裡輸入     | Hier tippen                   | Saisir ici                |
| View only             | 表示のみ                  | 보기 전용          | Solo ver                    | Somente visualizar       | Apenas ver                | 僅檢視         | Nur ansehen                   | Affichage seul            |
| Ungroup               | グループ解除              | 그룹 해제          | Desagrupar                  | Desagrupar               | Desagrupar                | 取消群組       | Gruppierung aufheben          | Dissocier                 |
| Maximize / Restore    | 最大化 / 元に戻す         | 최대화 / 복원      | Maximizar / Restaurar       | Maximizar / Restaurar    | Maximizar / Restaurar     | 最大化 / 還原  | Maximieren / Wiederherstellen | Agrandir / Restaurer      |
| Split down            | 下に分割                  | 아래로 분할        | Dividir hacia abajo         | Dividir para baixo       | Dividir para baixo        | 向下分割       | Nach unten teilen             | Diviser vers le bas       |
| Status unknown        | 状態不明                  | 상태 알 수 없음    | Estado desconocido          | Status desconhecido      | Estado desconhecido       | 狀態不明       | Status unbekannt              | État inconnu              |

### Interaction actions

| Intent  | `ja-JP`    | `ko-KR`   | `es-ES`    | `pt-BR`          | `pt-PT`          | `zh-TW` | `de-DE`     | `fr-FR`     |
| ------- | ---------- | --------- | ---------- | ---------------- | ---------------- | ------- | ----------- | ----------- |
| Create  | 作成       | 만들기    | Crear      | Criar            | Criar            | 建立    | Erstellen   | Créer       |
| Save    | 保存       | 저장      | Guardar    | Salvar           | Guardar          | 儲存    | Speichern   | Enregistrer |
| Add     | 追加       | 추가      | Añadir     | Adicionar        | Adicionar        | 新增    | Hinzufügen  | Ajouter     |
| Submit  | 送信       | 제출      | Enviar     | Enviar           | Submeter         | 提交    | Senden      | Envoyer     |
| Apply   | 適用       | 적용      | Aplicar    | Aplicar          | Aplicar          | 套用    | Übernehmen  | Appliquer   |
| Confirm | 確認       | 확인      | Confirmar  | Confirmar        | Confirmar        | 確認    | Bestätigen  | Confirmer   |
| OK      | OK         | 확인      | Aceptar    | OK               | OK               | 確定    | OK          | OK          |
| Cancel  | キャンセル | 취소      | Cancelar   | Cancelar         | Cancelar         | 取消    | Abbrechen   | Annuler     |
| Close   | 閉じる     | 닫기      | Cerrar     | Fechar           | Fechar           | 關閉    | Schließen   | Fermer      |
| Delete  | 削除       | 삭제      | Eliminar   | Excluir          | Eliminar         | 刪除    | Löschen     | Supprimer   |
| Remove  | 除外       | 제거      | Quitar     | Remover          | Remover          | 移除    | Entfernen   | Retirer     |
| Retry   | 再試行     | 다시 시도 | Reintentar | Tentar novamente | Tentar novamente | 重試    | Wiederholen | Réessayer   |

Status sentences: a failure is one plain sentence "Couldn't {action} {object}." in natural target
grammar (ja: {object}を{action}できませんでした。 ko: {object}을(를) {action}할 수 없습니다. es: No se pudo…
pt-BR: Não foi possível… pt-PT: Não foi possível… zh-TW: 無法…。 de: … konnte nicht … werden. fr: Impossible de…).
"Not sure it finished. Check, then try again." keeps one fixed translation per locale.

## Review

For every affected product message:

- Verify its terms and action meaning against this reference.
- Check sibling controls and the same workflow for competing synonyms.
- Supply translator context when placement, object, tone, or consequence is not obvious.
- Review `en-US` and every affected locale together for semantic equivalence rather than literal word substitution.
- Update this reference only for a recurring decision; one complete context-specific sentence remains in its owning catalog.

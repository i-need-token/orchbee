import type { WebsiteDemoMessageId } from '../en-US';

export const koKRWebsiteDemoMessages = {
	'website.demo.failure.title': '데모가 중지되었습니다',
	'website.demo.failure.description':
		'이 페이지에서 문제가 발생했습니다. 데모를 다시 시작하려면 페이지를 다시 로드하세요.',
	'website.demo.failure.reload': '다시 로드',
	'website.demo.cli.header.handle': '핸들',
	'website.demo.cli.header.agent': '에이전트',
	'website.demo.cli.header.name': '이름',
	'website.demo.cli.header.state': '상태',
	'website.demo.cli.header.directory': '디렉터리',
	'website.demo.cli.state.idle': '유휴',
	'website.demo.cli.state.working': '작업 중',
	'website.demo.cli.state.blocked': '차단됨',
	'website.demo.cli.state.done': '완료',
	'website.demo.cli.moreAgents': '세션이 더 있습니다. --cursor {cursor}로 계속하세요.',
	'website.demo.cli.started.here': '패널 {panel}에서 {product}을(를) 시작했습니다.',
	'website.demo.cli.started.child':
		'패널 {panel}의 새 하위 터미널(터미널 {terminal})에서 {product}을(를) 시작했습니다.',
	'website.demo.cli.next': '다음: orchbee agent wait {target} --until idle',
	'website.demo.cli.waitMatched':
		'{handle}이(가) 상태 순번 {sequence}에서 {conditions}과(와) 일치함({elapsed}ms 경과)',
	'website.demo.cli.noAgentThere':
		'대상과 일치하는 에이전트가 없습니다. 현재 대상을 확인하려면 orchbee agent list를 실행하세요.',
	'website.demo.cli.agentsAmbiguous':
		'둘 이상의 에이전트가 일치합니다. 아래의 현재 후보 중에서 선택하세요.',
	'website.demo.cli.noTarget':
		"{target}과(와) 일치하는 {resource}이(가) 없습니다. 유효한 대상을 보려면 'orchbee {resource} list'를 실행하세요.",
	'website.demo.cli.readNoTarget':
		"'orchbee agent read'에는 {requirement}이(가) 필요합니다. 'orchbee agent read --help'를 실행하세요.",
	'website.demo.cli.invalidLimit':
		"'--limit'의 값 {value}이(가) 잘못되었습니다(1–100 사이의 10진 정수여야 함). 'orchbee agent list --help'를 실행하세요.",
	'website.demo.cli.invalidCursor':
		"'--cursor'의 값 {value}이(가) 잘못되었습니다(같은 명령과 백엔드가 반환한 커서를 그대로 사용해야 함). 'orchbee agent list --help'를 실행하세요.",
	'website.demo.cli.cursorRestart':
		'에이전트 목록이 변경되었거나 커서가 만료되었습니다. --cursor 없이 orchbee agent list를 다시 실행하세요.',
	'website.demo.cli.unknownCommand':
		'이 데모는 "{command}"을(를) 실행하지 않습니다. 실행할 수 있는 명령을 보려면 orchbee --help를 실행하세요.',
	'website.demo.cli.worktreeOpened':
		'작업 영역 연결됨\n작업: {operation}\n작업 영역: {workspace}\n경로: {path}\n분기: {branch}\n터미널: started',
	'website.demo.cli.tabCreated': '탭 "{label}"을(를) 만들었습니다.',
	'website.demo.cli.tabRenamed': '탭 이름을 "{label}"(으)로 바꿨습니다.',
	'website.demo.cli.panelSplit': '패널을 분할했습니다.',
	'website.demo.cli.receipt.tab': '탭',
	'website.demo.cli.receipt.panel': '패널',
	'website.demo.cli.receipt.newPanel': '새 패널',
	'website.demo.cli.receipt.label': '레이블',
	'website.demo.cli.receipt.direction': '방향',
	'website.demo.cli.receipt.terminal': '터미널',
	'website.demo.cli.receipt.started': '시작됨({columns}x{rows})',
	'website.demo.cli.receipt.next': '다음: orchbee terminal list --panel {panel}',
	'website.demo.cli.terminalSent': '터미널 {terminal}(으)로 보냈습니다.',
	'website.demo.cli.promptSubmitted': '{handle}에 프롬프트를 제출했습니다.',
	'website.demo.cli.commandCompleted': '터미널 {terminal}에서 명령이 완료되었습니다.',
	'website.demo.story.coordinator.prompt':
		'런타임을 Zig에서 Rust로 포팅해 주세요. 모듈을 세 파트로 나눠 OpenCode, Antigravity CLI, Codex가 각자 탭 하나씩 맡아 이끌고, 모듈마다 하위 에이전트를 하나씩 두고, 기존 테스트가 통과하면 PR을 열어 주세요.',
	'website.demo.story.coordinator.task': '런타임을 Rust로 포팅',
	'website.demo.story.coordinator.plan':
		'모듈 {modules}개, Zig 코드 {lines, number}줄입니다. 비슷한 크기의 세 파트로 나누고, 파트마다 별도의 탭에서 리드 에이전트를 시작하겠습니다.',
	'website.demo.story.coordinator.tabs':
		'“{build}” 탭을 추가하겠습니다. 변경될 때마다 릴리스 빌드를, 새 빌드마다 전체 테스트 모음을 실행하고, 옆에 Zig 기준값을 둡니다.',
	'website.demo.story.coordinator.waiting':
		'리드 세 개가 각자의 탭에서 포팅하고 있습니다. 각 파트가 끝나면 여기로 보고합니다.',
	'website.demo.story.coordinator.ack':
		'파트 {part}이(가) 완료되었습니다. 아직 {left}개 파트를 포팅하고 있습니다.',
	'website.demo.story.coordinator.suite':
		'세 파트가 모두 완료되었습니다. 마지막 빌드의 전체 테스트 모음이 끝나기를 기다린 뒤 벤치마크를 한 번 실행하겠습니다.',
	'website.demo.story.coordinator.commit':
		'Rust 빌드에서 기존 테스트 {tests, number}개가 모두 통과했고, 속도도 Zig와 대등합니다. 포팅을 커밋하고 분기를 푸시한 뒤 PR 하나를 열겠습니다.',
	'website.demo.story.coordinator.commitDescription': '포팅을 커밋하고 분기를 푸시한 뒤 PR 열기',
	'website.demo.story.tab.part': '파트 {part}',
	'website.demo.story.tab.build': '빌드 및 테스트',
	'website.demo.story.coordinator.done':
		'PR #{pr}을(를) 열었습니다. 런타임이 Rust로 포팅되었고 기존 테스트 {tests, number}개가 모두 통과합니다.',
	'website.demo.story.lead.prompt':
		'{file}에 있는 모듈 {count}개를 모듈마다 하위 에이전트를 하나씩 두어 Rust로 포팅해 주세요. 각 하위 에이전트를 {start}(으)로 시작한 뒤, 출력된 “다음:” 줄대로 기다리세요. 모든 모듈이 기존 테스트를 통과하면 {report}(으)로 보고해 주세요.',
	'website.demo.story.lead.task': '포팅, 파트 {part}',
	'website.demo.story.lead.plan':
		'모듈 {count}개입니다. 모듈마다 하위 터미널에서 하위 에이전트를 하나씩 시작하겠습니다.',
	'website.demo.story.lead.waiting':
		'하위 에이전트가 포팅하고 있습니다. 하나씩 끝나기를 기다리겠습니다.',
	'website.demo.story.lead.background':
		'대기는 백그라운드에서 계속됩니다. 끝나면 이어서 처리하겠습니다.',
	'website.demo.story.lead.report':
		'파트 {part} 완료: 모듈 {count}개를 Rust로 포팅했고 기존 테스트 {tests, number}개가 모두 통과합니다.',
	'website.demo.story.lead.reportShape': '파트 {part} 완료: …',
	'website.demo.story.lead.done': 'Claude Code에 보고했습니다. 파트 {part} 완료.',
	'website.demo.story.sub.prompt':
		'src/{module}을(를) Rust로 포팅해 주세요. 기존 테스트가 통과하면 완료입니다.',
	'website.demo.story.sub.task': '{module} 포팅',
	'website.demo.story.sub.shared': 'crates/bridge/src/alloc.rs에 zeroed_aligned를 추가하겠습니다.',
	'website.demo.story.sub.done':
		'src/{module}을(를) 포팅했습니다. 기존 테스트 {tests, number}개가 모두 통과합니다.',
	'website.demo.note.onePrompt':
		'Claude Code에 프롬프트 하나: 약 68,000줄 규모의 JavaScript 런타임을 Zig에서 Rust로 포팅합니다.',
	'website.demo.note.leads':
		'Claude가 작업 트리를 만들고 리드 에이전트 OpenCode, Antigravity CLI, Codex를 시작합니다. 탭 세 개가 파트를 하나씩 맡습니다.',
	'website.demo.note.children':
		'리드마다 하위 터미널 16개를 엽니다. 모듈마다 하나씩, 하위 에이전트 48개입니다.',
	'website.demo.note.subAgents':
		'사이드바는 48개 모두를 각 리드 아래에서 작업 중부터 완료까지 추적합니다.',
	'website.demo.note.work':
		'각 하위 에이전트는 Zig 코드를 읽고 Rust 코드를 작성한 뒤, cargo build와 해당 모듈의 테스트가 통과할 때까지 수정합니다.',
	'website.demo.note.build':
		'“빌드 및 테스트” 탭은 변경될 때마다 런타임을 다시 빌드하고, 빌드마다 전체 테스트 모음을 실행합니다.',
	'website.demo.note.needsYou':
		'하위 에이전트 하나가 확인을 기다립니다. 모든 모듈이 공유하는 할당자를 변경하려고 합니다.',
	'website.demo.note.approve': '탭을 열고 그 자리에서 변경을 승인하세요.',
	'website.demo.note.verified':
		'몇 시간 뒤, 모든 파트가 완료됩니다. Rust 빌드에서 테스트 10,864개가 모두 통과하고, 속도도 Zig와 대등합니다.',
	'website.demo.note.sourceControl': '소스 제어에 포팅된 모든 모듈이 나열됩니다.',
	'website.demo.note.diff':
		'파일을 열어 diff를 확인하세요. 예를 들어 이제 Rust로 작성된 Buffer가 있습니다.',
	'website.demo.note.approveCommit':
		'한 번만 승인하면 Claude가 커밋하고 분기를 푸시한 뒤 PR을 엽니다.',
	'website.demo.note.pr': '포팅 전체를 PR 하나로.',
	'website.demo.note.tui':
		'터미널 인터페이스에서도 같은 세션입니다. 어떤 터미널에서든 orchbee를 실행하세요.',
	'website.demo.note.cli':
		'모든 에이전트는 orchbee 명령에도 응답하므로 스크립트와 다른 에이전트가 사용할 수 있습니다.',
	'website.demo.chapter.onePrompt': '프롬프트 하나, 하위 에이전트 48개',
	'website.demo.chapter.needsYou': '확인 필요',
	'website.demo.chapter.review': '검토 및 PR',
	'website.demo.chapter.interfaces': 'TUI 및 CLI',
	'website.demo.rail.label': '데모 둘러보기',
	'website.demo.rail.play': '재생',
	'website.demo.rail.pause': '일시 중지',
	'website.demo.rail.chapters': '챕터',
	'website.demo.rail.dark': '어두운 창',
	'website.demo.title.waiting': '● {product} 확인 필요 · Orchbee',
} as const satisfies Readonly<Partial<Record<WebsiteDemoMessageId, string>>>;

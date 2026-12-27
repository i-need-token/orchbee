import type { GitGraphOperationsMessageId } from '../en-US';

export const koKRGitGraphOperationsMessages = {
	'gitGraphOperations.abort.submit':
		'{operation, select, merge {병합 중단} rebase {리베이스 중단} pick {체리 픽 중단} other {되돌리기 중단}}',
	'gitGraphOperations.abort.summary':
		'모든 것이 시작하기 전 상태로 돌아갑니다. 이미 해결한 충돌은 사라집니다.',
	'gitGraphOperations.abort.title':
		'{operation, select, merge {이 병합 중단} rebase {이 리베이스 중단} pick {이 체리 픽 중단} other {이 되돌리기 중단}}',
	'gitGraphOperations.activity':
		'{act, select, delete {분기를 삭제하는 중…} fetch {페치하는 중…} merge {병합하는 중…} pick {커밋을 복사하는 중…} pull {풀하는 중…} push {푸시하는 중…} rebase {리베이스하는 중…} revert {변경 내용을 되돌리는 중…} rewrite {커밋을 다시 쓰는 중…} stash {스태시하는 중…} switch {전환하는 중…} other {작업하는 중…}}',
	'gitGraphOperations.aside.conflicts':
		'{done, select, none {} other {{done} }}커밋되지 않은 변경 내용을 다시 적용하는 중에 충돌이 발생했습니다. 무엇을 남길지 결정하세요. 변경 내용은 스태시에도 있으므로 아무것도 사라지지 않습니다.',
	'gitGraphOperations.autostash.hint': '작업이 끝나면 바로 다시 적용됩니다.',
	'gitGraphOperations.autostash.label': '작업하는 동안 커밋되지 않은 변경 내용 따로 보관',
	'gitGraphOperations.autostash.note':
		'커밋되지 않은 변경 내용은 작업하는 동안 따로 보관했다가 끝나면 바로 다시 적용합니다.',
	'gitGraphOperations.banner.abort': '중단…',
	'gitGraphOperations.banner.conflicts':
		'{count, plural, other {파일 #개}}에서 무엇을 남길지 결정해야 합니다.',
	'gitGraphOperations.banner.continue': '계속',
	'gitGraphOperations.banner.left':
		'{count, plural, =1 {{files}의 충돌이 아직 해결되지 않았습니다.} =2 {{files}의 충돌이 아직 해결되지 않았습니다.} other {{files} 등 파일 #개의 충돌이 아직 해결되지 않았습니다.}}',
	'gitGraphOperations.banner.open': '충돌 열기',
	'gitGraphOperations.banner.plain':
		'{operation, select, merge {병합이 진행 중입니다} rebase {리베이스가 진행 중입니다} pick {체리 픽이 진행 중입니다} other {되돌리기가 진행 중입니다}}',
	'gitGraphOperations.banner.ready': '더 결정할 것이 없습니다. 계속을 눌러 완료하세요.',
	'gitGraphOperations.banner.rewriting': '{branch}의 커밋을 다시 쓰는 중',
	'gitGraphOperations.banner.skip': '이 커밋 건너뛰기',
	'gitGraphOperations.banner.title':
		'{operation, select, merge {{branch}에 {name} 병합 중} rebase {{name} 위로 {branch} 리베이스 중} pick {{branch}에 {name} 복사 중} other {{name}의 변경 내용을 되돌리는 중}}',
	'gitGraphOperations.blocked.along': '함께 가져가기',
	'gitGraphOperations.blocked.alongDetail':
		'따로 보관했다가 전환한 후 다시 적용합니다. 양쪽이 서로 다른 부분은 직접 결정해야 할 수 있습니다.',
	'gitGraphOperations.blocked.leave': '스태시에 남겨 두기',
	'gitGraphOperations.blocked.leaveDetail': '적용하기 전까지 그래프에 남아 있습니다.',
	'gitGraphOperations.blocked.summary':
		'{count, plural, =0 {{name}(으)로 전환하면 그중 일부를 덮어쓰게 됩니다.} =1 {{name}(으)로 전환하면 이 파일의 변경 내용을 덮어쓰게 됩니다:} other {{name}(으)로 전환하면 다음 파일 #개의 변경 내용을 덮어쓰게 됩니다:}}',
	'gitGraphOperations.blocked.title': '커밋되지 않은 변경 내용 때문에 전환할 수 없습니다',
	'gitGraphOperations.branch.carries': '커밋되지 않은 변경 내용도 함께 옮겨집니다.',
	'gitGraphOperations.branch.submit': '분기 만들기',
	'gitGraphOperations.branch.switch': '만든 후 전환',
	'gitGraphOperations.branch.title': '{name}에서 분기 만들기',
	'gitGraphOperations.category': 'Git 그래프',
	'gitGraphOperations.clean.all': '분기 {count}개 모두',
	'gitGraphOperations.clean.content': '변경 내용이 {name}에 있습니다',
	'gitGraphOperations.clean.done':
		'{count, plural, =1 {{name} 분기를 삭제했습니다.} other {분기 #개를 삭제했습니다.}}',
	'gitGraphOperations.clean.fetch': '먼저 페치',
	'gitGraphOperations.clean.gone':
		'원격 분기가 없어졌고, {count, plural, other {커밋 #개}}가 여기에만 있습니다',
	'gitGraphOperations.clean.held': '다른 분기들에 전부 있습니다',
	'gitGraphOperations.clean.kept': '{main}에는 없지만 {name}에 모두 있습니다',
	'gitGraphOperations.clean.list': '삭제할 분기',
	'gitGraphOperations.clean.lost':
		'{count, plural, =1 {{name} 커밋이 사라집니다} other {최신 커밋 {name} 등 #개가 사라집니다}}',
	'gitGraphOperations.clean.merged': '전부 {name}에 있습니다',
	'gitGraphOperations.clean.only': '{count, plural, other {커밋 #개}}가 여기에만 있습니다',
	'gitGraphOperations.clean.reading': '{name}과(와) 비교하는 중…',
	'gitGraphOperations.clean.submit': '{count, plural, =0 {분기 삭제} other {분기 #개 삭제}}',
	'gitGraphOperations.clean.submitLost':
		'{count, plural, other {분기 #개}}와 {lost, plural, other {커밋 #개}} 삭제',
	'gitGraphOperations.clean.summary': '병합된 분기는 미리 선택되어 있습니다.',
	'gitGraphOperations.clean.title': '분기 정리',
	'gitGraphOperations.combine.done': '커밋 {count}개를 하나로 합쳤습니다.',
	'gitGraphOperations.combine.message': '새 커밋의 메시지',
	'gitGraphOperations.combine.submit': '합치기',
	'gitGraphOperations.combine.title': '커밋 {count}개를 하나로 합치기',
	'gitGraphOperations.commit.name': '“{subject}”',
	'gitGraphOperations.commit.several': '{count, plural, other {커밋 #개}}',
	'gitGraphOperations.commit.stagedHint': '변경 내용은 직접 커밋할 수 있도록 소스 제어에 남습니다.',
	'gitGraphOperations.commit.straightAway': '바로 커밋',
	'gitGraphOperations.delete.content':
		'스쿼시 병합 후처럼 변경 내용이 이미 {main}에 있으므로, 이 분기에서 한 작업은 아무것도 사라지지 않습니다.',
	'gitGraphOperations.delete.done': '{name}을(를) 삭제했습니다.',
	'gitGraphOperations.delete.held': '모든 커밋이 다른 분기들에 있습니다.',
	'gitGraphOperations.delete.lost':
		'{count, plural, =1 {이 커밋은 다른 분기에 없으므로 사라집니다:} other {다음 커밋 #개는 다른 분기에 없으므로 사라집니다:}}',
	'gitGraphOperations.delete.merged': '모든 커밋이 {other}에 있습니다.',
	'gitGraphOperations.delete.remote': '{upstream}도 삭제',
	'gitGraphOperations.delete.remoteHint': '다른 사용자도 더 이상 사용할 수 없게 됩니다.',
	'gitGraphOperations.delete.submit': '분기 삭제',
	'gitGraphOperations.delete.title': '{name} 삭제',
	'gitGraphOperations.dialog.cancel': '취소',
	'gitGraphOperations.dialog.changed':
		'지금은 {branch} 분기에 있으므로 더 이상 해당되지 않습니다. 닫고 다시 시작하세요.',
	'gitGraphOperations.dialog.changedDetached':
		'지금은 어느 분기에도 있지 않으므로 더 이상 해당되지 않습니다. 닫고 다시 시작하세요.',
	'gitGraphOperations.dialog.close': '닫기',
	'gitGraphOperations.dialog.command': 'Git 명령',
	'gitGraphOperations.dialog.commits': '커밋',
	'gitGraphOperations.dialog.copied': '복사됨',
	'gitGraphOperations.dialog.copyCommand': '명령 복사',
	'gitGraphOperations.dialog.gone': '대상이 더 이상 없습니다. 닫고 그래프를 다시 확인하세요.',
	'gitGraphOperations.dialog.how': '방식',
	'gitGraphOperations.dialog.label': '{label}(선택 사항)',
	'gitGraphOperations.dialog.message': '메시지',
	'gitGraphOperations.dialog.more': '{count, plural, other {외 #개}}',
	'gitGraphOperations.dialog.name': '이름',
	'gitGraphOperations.dialog.reading': '읽는 중…',
	'gitGraphOperations.discard.both':
		'{count, plural, other {파일 #개가 마지막 커밋 상태로 돌아가고}}{news, plural, other {, 새 파일 #개가 삭제됩니다:}}',
	'gitGraphOperations.discard.changed':
		'{count, plural, other {파일 #개가 마지막 커밋 상태로 돌아갑니다:}}',
	'gitGraphOperations.discard.done': '변경 내용을 취소했습니다.',
	'gitGraphOperations.discard.new': '{count, plural, other {새 파일 #개가 삭제됩니다:}}',
	'gitGraphOperations.discard.onlyNew': '새 파일만 있습니다. 함께 삭제하지 않으면 그대로 남습니다.',
	'gitGraphOperations.discard.submit': '변경 내용 취소',
	'gitGraphOperations.discard.title': '커밋되지 않은 모든 변경 내용 취소',
	'gitGraphOperations.discard.unread': '변경된 모든 파일이 마지막 커밋 상태로 돌아갑니다.',
	'gitGraphOperations.discard.untracked': '{count, plural, other {새 파일 #개도 삭제}}',
	'gitGraphOperations.drop.back': '{name} 분기를 {onto}까지 뒤로 이동…',
	'gitGraphOperations.drop.compare': '{name}과(와) {onto} 비교',
	'gitGraphOperations.drop.forward': '{name} 분기를 {onto}까지 앞으로 이동',
	'gitGraphOperations.drop.merge': '{onto}에 {name} 병합…',
	'gitGraphOperations.drop.move': '{name} 분기를 {onto}(으)로 이동…',
	'gitGraphOperations.drop.pick':
		'{count, plural, =1 {{onto}에 {name} 복사…} other {{onto}에 커밋 #개 복사…}}',
	'gitGraphOperations.drop.pull': '{onto}에 {name} 풀{asks, select, true {…} other {}}',
	'gitGraphOperations.drop.push': '{onto}에 {name} 푸시{asks, select, true {…} other {}}',
	'gitGraphOperations.drop.rebase': '{onto} 위에 {name} 올리기…',
	'gitGraphOperations.drop.update': '{name}에서 {onto} 업데이트',
	'gitGraphOperations.edit.action': '{name} 처리 방법',
	'gitGraphOperations.edit.done': '{branch}의 {count, plural, other {커밋 #개}}를 편집했습니다.',
	'gitGraphOperations.edit.drop': '제거',
	'gitGraphOperations.edit.fixup': '메시지 없이 합치기',
	'gitGraphOperations.edit.keep': '유지',
	'gitGraphOperations.edit.move': '{name} 이동 또는 끌기',
	'gitGraphOperations.edit.noneBelow': '아래에 합칠 커밋이 없습니다.',
	'gitGraphOperations.edit.noneLeft': '커밋이 하나 이상 남아야 합니다.',
	'gitGraphOperations.edit.reword': '메시지 변경',
	'gitGraphOperations.edit.squash': '아래 커밋과 합치기',
	'gitGraphOperations.edit.submit': '적용',
	'gitGraphOperations.edit.summary': '최신 커밋이 맨 위에 있습니다. 커밋을 끌어 순서를 바꾸세요.',
	'gitGraphOperations.edit.title':
		'{branch}의 {count, plural, =1 {마지막 커밋 편집} other {마지막 커밋 #개 편집}}',
	'gitGraphOperations.failure.behind': '{upstream}에 아직 받지 않은 커밋이 있습니다.',
	'gitGraphOperations.failure.copy': '복사할 수 없습니다.',
	'gitGraphOperations.failure.dirty':
		'{count, plural, =0 {커밋되지 않은 변경 내용 때문에 진행할 수 없습니다.} =1 {{files}의 커밋되지 않은 변경 내용 때문에 진행할 수 없습니다.} =2 {{files}의 커밋되지 않은 변경 내용 때문에 진행할 수 없습니다.} other {{files} 등 파일 #개의 커밋되지 않은 변경 내용 때문에 진행할 수 없습니다.}}',
	'gitGraphOperations.failure.long':
		'한 번에 처리하기에는 너무 많습니다. 텍스트를 줄이거나 커밋을 더 적게 선택한 후 다시 시도하세요.',
	'gitGraphOperations.failure.nothingToCopy':
		'{branch}에 이미 이 변경 내용이 있어 아무것도 추가하지 않았습니다.',
	'gitGraphOperations.failure.nothingToUndo':
		'{branch}에 이 변경 내용이 더 이상 없어 되돌릴 것이 없었습니다.',
	'gitGraphOperations.failure.noUpstream':
		'{gone, select, true {{branch} 분기가 추적하던 원격 분기가 없어졌습니다.} other {{branch} 분기는 아직 원격 분기를 추적하지 않습니다.}}',
	'gitGraphOperations.failure.operation':
		'병합 또는 리베이스가 아직 진행 중입니다. 먼저 완료하거나 중단하세요.',
	'gitGraphOperations.failure.own':
		'{branch}에 자체 커밋이 있어 그대로 앞으로 이동할 수 없습니다. 이 분기로 전환한 후 풀하세요.',
	'gitGraphOperations.failure.remoteMoved':
		'마지막으로 페치한 이후 원격이 변경되어 아무것도 푸시하지 않았습니다.',
	'gitGraphOperations.failure.stale':
		'그사이에 리포지토리에서 다른 항목이 바뀌어 아무것도 변경하지 않았습니다. 그래프를 확인한 후 다시 시도하세요.',
	'gitGraphOperations.kept.all': '{count, plural, other {{name}에는 계속 남아 있습니다.}}',
	'gitGraphOperations.kept.lost':
		'{count, plural, other {다른 분기에는 없습니다. 실행 취소로 되찾을 수 있으며, 나중에는 “{branch}의 이전 위치”에서도 되찾을 수 있습니다.}}',
	'gitGraphOperations.kept.others':
		'{count, plural, =1 {다른 분기에 계속 남아 있습니다.} other {다른 분기들에 계속 남아 있습니다.}}',
	'gitGraphOperations.kept.some':
		'{lost, plural, =1 {{name} 커밋은 다른 분기에 없습니다. 실행 취소로 되찾을 수 있으며, 나중에는 “{branch}의 이전 위치”에서도 되찾을 수 있습니다.} other {그중 #개는 다른 분기에 없습니다. 실행 취소로 되찾을 수 있으며, 나중에는 “{branch}의 이전 위치”에서도 되찾을 수 있습니다.}}',
	'gitGraphOperations.look.branch': '여기서 이어서 작업',
	'gitGraphOperations.look.branchDetail': '이 커밋에 분기를 만들고 해당 분기로 전환합니다.',
	'gitGraphOperations.look.only': '둘러보기만 하기',
	'gitGraphOperations.look.onlyDetail':
		'파일이 이 커밋 시점의 상태가 됩니다. 여기서 만든 커밋은 어느 분기에도 속하지 않아 잃어버리기 쉽습니다.',
	'gitGraphOperations.menu.clean': '분기 정리…',
	'gitGraphOperations.menu.copyHash': '{count, plural, =1 {해시 복사} other {해시 #개 복사}}',
	'gitGraphOperations.menu.copyLink': '링크 복사',
	'gitGraphOperations.menu.copyName': '이름 복사',
	'gitGraphOperations.menu.copyPath': '경로 복사',
	'gitGraphOperations.menu.delete': '삭제…',
	'gitGraphOperations.menu.discard': '모든 변경 내용 취소…',
	'gitGraphOperations.menu.fetch': '페치',
	'gitGraphOperations.menu.pickCurrent': '현재 분기에 복사',
	'gitGraphOperations.menu.publish': '게시…',
	'gitGraphOperations.menu.pull': '풀',
	'gitGraphOperations.menu.push': '푸시',
	'gitGraphOperations.menu.rename': '이름 바꾸기…',
	'gitGraphOperations.menu.showWorkspace': '{workspace}(으)로 이동',
	'gitGraphOperations.menu.takeBack': '마지막 커밋 실행 취소…',
	'gitGraphOperations.menu.web': '{site}에서 열기',
	'gitGraphOperations.merge.always': '항상 병합 커밋 만들기',
	'gitGraphOperations.merge.alwaysHint':
		'그러면 이 커밋들이 별도의 분기에서 왔다는 것이 기록에 표시됩니다.',
	'gitGraphOperations.merge.done': '{branch}에 {name}을(를) 병합했습니다.',
	'gitGraphOperations.merge.forward':
		'{branch}에는 그 이후의 자체 커밋이 없으므로 {name}까지 그대로 앞으로 이동합니다(빨리 감기).',
	'gitGraphOperations.merge.message': '새 커밋의 메시지',
	'gitGraphOperations.merge.submit': '병합',
	'gitGraphOperations.merge.summary': '{count, plural, other {커밋 #개가 {branch}에 들어옵니다.}}',
	'gitGraphOperations.merge.title': '{branch}에 {name} 병합',
	'gitGraphOperations.merge.wayMerge': '병합',
	'gitGraphOperations.merge.wayMergeDetail':
		'모든 커밋을 유지하고 기록에서 두 갈래를 하나로 잇습니다.',
	'gitGraphOperations.merge.waySquash': '커밋 하나로 합치기',
	'gitGraphOperations.merge.waySquashDetail':
		'{branch}에 모든 변경 내용이 새 커밋 하나로 들어갑니다. Git은 {name}이(가) 병합된 것을 알 수 없습니다.',
	'gitGraphOperations.merge.wayStage': '병합하되 커밋은 직접 하기',
	'gitGraphOperations.merge.wayStageDetail':
		'변경 내용은 확인한 후 커밋할 수 있도록 소스 제어에 남습니다.',
	'gitGraphOperations.message.empty': '메시지를 입력하세요.',
	'gitGraphOperations.message.long': '메시지가 너무 깁니다.',
	'gitGraphOperations.message.longTogether': '이 메시지들을 합치면 너무 깁니다.',
	'gitGraphOperations.move.branch': '분기',
	'gitGraphOperations.move.done': '{branch} 분기가 이제 {name}에 있습니다.',
	'gitGraphOperations.move.submit': '분기 이동',
	'gitGraphOperations.move.title': '{name}(으)로 분기 이동',
	'gitGraphOperations.name.becomes': '이름은 {name}(으)로 지정됩니다.',
	'gitGraphOperations.name.beside':
		'{other}이(가) 이미 있어 Git에서 두 이름을 함께 사용할 수 없습니다.',
	'gitGraphOperations.name.empty': '이름을 입력하세요.',
	'gitGraphOperations.name.exists': '{name}이(가) 이미 있습니다.',
	'gitGraphOperations.pick.done':
		'{count, plural, =1 {{branch}에 {name}을(를) 복사했습니다.} other {{branch}에 커밋 #개를 복사했습니다.}}',
	'gitGraphOperations.pick.origin': '메시지에 원본 커밋 기록',
	'gitGraphOperations.pick.pause':
		'그중 하나에서 충돌이 발생하면 복사가 거기서 멈추고 결정을 기다립니다.',
	'gitGraphOperations.pick.side': '병합 커밋입니다. 어느 쪽 변경 내용을 복사할까요?',
	'gitGraphOperations.pick.submit': '{count, plural, =1 {커밋 복사} other {커밋 #개 복사}}',
	'gitGraphOperations.pick.summary':
		'{count, plural, =1 {{branch}에 같은 변경 내용을 담은 새 커밋이 생깁니다. 원본은 그대로 남습니다.} other {{branch}에 같은 변경 내용을 담은 새 커밋 #개가 오래된 것부터 생깁니다. 원본은 그대로 남습니다.}}',
	'gitGraphOperations.pick.title':
		'{count, plural, =1 {{branch}에 {name} 복사} other {{branch}에 커밋 #개 복사}}',
	'gitGraphOperations.position.amend': '마지막 커밋 수정',
	'gitGraphOperations.position.commit': '커밋',
	'gitGraphOperations.position.create': '분기 생성',
	'gitGraphOperations.position.fetch': '원격 분기에서 업데이트',
	'gitGraphOperations.position.merge': '{name} 병합',
	'gitGraphOperations.position.now': '현재',
	'gitGraphOperations.position.pick': '커밋 복사',
	'gitGraphOperations.position.pull': '풀',
	'gitGraphOperations.position.rebase': '리베이스',
	'gitGraphOperations.position.rename': '분기 이름 변경',
	'gitGraphOperations.position.reset': '분기 이동',
	'gitGraphOperations.position.revert': '커밋 되돌리기',
	'gitGraphOperations.positions.back': '{branch} 분기를 뒤로 이동',
	'gitGraphOperations.positions.branchName': '새 분기 이름',
	'gitGraphOperations.positions.empty': 'Git에 {branch}의 이전 위치 기록이 없습니다.',
	'gitGraphOperations.positions.field': '위치(최신순)',
	'gitGraphOperations.positions.gone': '그사이에 Git이 이 커밋을 제거했습니다.',
	'gitGraphOperations.positions.submit': '그 위치에 분기 만들기',
	'gitGraphOperations.positions.summary':
		'{branch} 분기가 거쳐 간 모든 위치이며, 리셋이나 리베이스로 떨어져 나간 것도 포함됩니다. 되찾을 위치를 선택하세요.',
	'gitGraphOperations.positions.title': '{branch}의 이전 위치',
	'gitGraphOperations.preview.busy': '충돌을 확인하는 중…',
	'gitGraphOperations.preview.clean': '충돌이 없습니다.',
	'gitGraphOperations.preview.conflicts':
		'{count, plural, other {파일 #개에서 충돌이 발생합니다. 시작한 후 무엇을 남길지 결정합니다:}}',
	'gitGraphOperations.preview.failed': '충돌을 확인할 수 없습니다.',
	'gitGraphOperations.preview.probably':
		'{count, plural, other {파일 #개에서 충돌이 발생할 가능성이 높습니다:}}',
	'gitGraphOperations.preview.probablyClean': '충돌이 발생할 가능성은 낮습니다.',
	'gitGraphOperations.preview.unsupported':
		'이 머신의 Git 버전이 너무 오래되어 충돌을 미리 확인할 수 없습니다.',
	'gitGraphOperations.publish.adds': '{name}이(가) 이미 있습니다. 내 커밋이 여기에 추가됩니다.',
	'gitGraphOperations.publish.name': '{remote}에서 사용할 이름',
	'gitGraphOperations.publish.other': '{name}이(가) 이미 있으며 다른 커밋이 있습니다.',
	'gitGraphOperations.publish.remote': '원격',
	'gitGraphOperations.publish.submit': '게시',
	'gitGraphOperations.publish.summary':
		'원격에 분기를 만듭니다. 그 후에는 {branch} 분기가 이를 추적합니다.',
	'gitGraphOperations.publish.title': '{branch} 게시',
	'gitGraphOperations.pull.brought': '{upstream}에서 가져오는 커밋',
	'gitGraphOperations.pull.done': '{branch}에 {upstream}을(를) 풀했습니다.',
	'gitGraphOperations.pull.mergeDetail':
		'모든 커밋을 그대로 두고 병합 커밋으로 두 갈래를 하나로 잇습니다.',
	'gitGraphOperations.pull.rebase': '내 커밋을 위에 올리기',
	'gitGraphOperations.pull.rebaseDetail':
		'{count, plural, =0 {{branch}에는 자체 병합 커밋만 있어 {upstream}까지 그대로 앞으로 이동합니다.} =1 {내 커밋을 {upstream}의 커밋 뒤에 다시 만들어 기록이 한 줄로 유지됩니다.} other {내 커밋 #개를 {upstream}의 커밋 뒤에 다시 만들어 기록이 한 줄로 유지됩니다.}}',
	'gitGraphOperations.pull.submit': '풀',
	'gitGraphOperations.pull.summary':
		'{upstream}에서 {count, plural, other {커밋 #개}}가 들어오고, {own, plural, other {커밋 #개}}는 여기에만 있습니다.',
	'gitGraphOperations.pull.title': '{branch}에 {upstream} 풀',
	'gitGraphOperations.push.force': '강제 푸시',
	'gitGraphOperations.push.forced': '{upstream} 분기가 이제 {branch} 분기와 같습니다.',
	'gitGraphOperations.push.nothing': '모든 내용이 이미 {upstream}에 있습니다.',
	'gitGraphOperations.push.pull': '풀',
	'gitGraphOperations.push.pullAnyway': '그래도 풀',
	'gitGraphOperations.push.pullFirst': '먼저 풀',
	'gitGraphOperations.push.rewrittenSummary':
		'푸시한 후에 커밋을 변경했습니다. 풀하면 이전 커밋이 새 커밋과 함께 다시 나타나고, 강제 푸시하면 이전 커밋이 대체되어 {upstream}을(를) 사용하는 다른 사람에게 영향을 줍니다.',
	'gitGraphOperations.push.rewrittenTitle': '{upstream}에 아직 커밋의 이전 버전이 있습니다',
	'gitGraphOperations.push.summary':
		'{count, plural, =1 {유지하려면 먼저 풀하세요. 강제 푸시하면 {upstream}을(를) 사용하는 모든 사람에게서 이 커밋이 사라집니다.} other {유지하려면 먼저 풀하세요. 강제 푸시하면 {upstream}을(를) 사용하는 모든 사람에게서 이 커밋들이 사라집니다.}}',
	'gitGraphOperations.push.switchSummary':
		'{count, plural, =1 {유지하려면 {branch}(으)로 전환한 후 풀하세요. 강제 푸시하면 {upstream}을(를) 사용하는 모든 사람에게서 이 커밋이 사라집니다.} other {유지하려면 {branch}(으)로 전환한 후 풀하세요. 강제 푸시하면 {upstream}을(를) 사용하는 모든 사람에게서 이 커밋들이 사라집니다.}}',
	'gitGraphOperations.push.title':
		'{count, plural, =1 {{branch}에 없는 커밋이 {upstream}에 있습니다} other {{branch}에 없는 커밋 #개가 {upstream}에 있습니다}}',
	'gitGraphOperations.rebase.done': '{branch} 분기가 이제 {name} 위에 있습니다.',
	'gitGraphOperations.rebase.forward':
		'{branch}에는 자체 커밋이 없으므로 {name}까지 그대로 앞으로 이동합니다.',
	'gitGraphOperations.rebase.merges':
		'{count, plural, other {병합 커밋 #개가 사라집니다. 병합으로 가져온 내용은 일반 커밋으로 남습니다.}}',
	'gitGraphOperations.rebase.submit': '리베이스',
	'gitGraphOperations.rebase.summary':
		'{count, plural, =1 {{branch}에만 있는 커밋을 {name} 뒤에 다시 만들어 기록이 한 줄로 유지됩니다.} other {{branch}에만 있는 커밋 #개를 {name} 뒤에 다시 만들어 기록이 한 줄로 유지됩니다.}}',
	'gitGraphOperations.rebase.title': '{name} 위에 {branch} 올리기',
	'gitGraphOperations.reference.name': '{name}',
	'gitGraphOperations.refused.apart': '연속되지 않음',
	'gitGraphOperations.refused.away': '연결되지 않음',
	'gitGraphOperations.refused.busy': 'Git이 작업 중',
	'gitGraphOperations.refused.changes': '커밋되지 않은 변경 내용 없음',
	'gitGraphOperations.refused.closed': '리포지토리가 열려 있지 않음',
	'gitGraphOperations.refused.current': '먼저 다른 곳으로 전환',
	'gitGraphOperations.refused.detached': '분기에 있지 않음',
	'gitGraphOperations.refused.first': '첫 번째 커밋',
	'gitGraphOperations.refused.long': '커밋이 너무 많음',
	'gitGraphOperations.refused.main': '기본 분기',
	'gitGraphOperations.refused.merge': '중간에 병합이 있음',
	'gitGraphOperations.refused.mergeItself': '병합 커밋',
	'gitGraphOperations.refused.noBranch': '다른 분기 없음',
	'gitGraphOperations.refused.noRemote': '원격 없음',
	'gitGraphOperations.refused.nothing': '정리할 분기 없음',
	'gitGraphOperations.refused.operation':
		'{operation, select, merge {먼저 병합을 완료하세요} rebase {먼저 리베이스를 완료하세요} pick {먼저 체리 픽을 완료하세요} other {먼저 되돌리기를 완료하세요}}',
	'gitGraphOperations.refused.own': '자체 커밋이 있음',
	'gitGraphOperations.refused.pullFirst': '먼저 풀하세요',
	'gitGraphOperations.refused.sentence': '{reason}.',
	'gitGraphOperations.refused.switchFirst': '먼저 {branch}(으)로 전환하세요',
	'gitGraphOperations.refused.unpushed': '아직 푸시하지 않음',
	'gitGraphOperations.refused.unread': '아직 거기까지 읽지 않음',
	'gitGraphOperations.refused.upToDate': '최신 상태',
	'gitGraphOperations.refused.worktree': '{place}에 열려 있음',
	'gitGraphOperations.remove.done':
		'{count, plural, =1 {{branch}에서 {name}을(를) 제거했습니다.} other {{branch}에서 커밋 #개를 제거했습니다.}}',
	'gitGraphOperations.remove.submit': '{count, plural, =1 {커밋 제거} other {커밋 #개 제거}}',
	'gitGraphOperations.remove.summary':
		'{count, plural, =1 {이 커밋의 변경 내용이 파일에서도 사라집니다.} other {이 커밋들의 변경 내용이 파일에서도 사라집니다.}}',
	'gitGraphOperations.remove.title':
		'{count, plural, =1 {{branch}에서 {name} 제거} other {{branch}에서 커밋 #개 제거}}',
	'gitGraphOperations.rename.keeps': '{upstream}의 이름은 그대로 유지됩니다.',
	'gitGraphOperations.rename.submit': '이름 바꾸기',
	'gitGraphOperations.rename.title': '{branch} 이름 바꾸기',
	'gitGraphOperations.reset.back': '{branch} 분기를 {name}까지 뒤로 이동',
	'gitGraphOperations.reset.comes': '{count, plural, other {{branch}에 없던 커밋 #개가 생깁니다.}}',
	'gitGraphOperations.reset.files': '파일 처리 방법',
	'gitGraphOperations.reset.hard': '모든 변경 내용 취소',
	'gitGraphOperations.reset.hardDetail':
		'파일이 {name} 시점의 상태가 됩니다. 커밋되지 않은 변경 내용은 영구히 사라집니다.',
	'gitGraphOperations.reset.hardLoses':
		'{count, plural, other {파일 #개의 커밋되지 않은 변경 내용은 되살릴 수 없습니다:}}',
	'gitGraphOperations.reset.keep': '파일도 업데이트',
	'gitGraphOperations.reset.keepDetail': '파일이 {name} 시점의 상태가 됩니다.',
	'gitGraphOperations.reset.keepDetailStays':
		'파일이 {name} 시점의 상태가 됩니다. 아직 커밋하지 않은 변경 내용은 유지됩니다.',
	'gitGraphOperations.reset.leaves':
		'{count, plural, =1 {이 커밋이 {branch}에서 빠집니다:} other {다음 커밋 #개가 {branch}에서 빠집니다:}}',
	'gitGraphOperations.reset.mixed': '모든 변경 내용 유지',
	'gitGraphOperations.reset.mixedDetail':
		'파일은 지금 그대로 유지됩니다. 달라진 부분은 커밋되지 않은 변경 내용으로 표시됩니다.',
	'gitGraphOperations.reset.soft': '모든 변경 내용 유지, 커밋 준비',
	'gitGraphOperations.reset.softDetail':
		'위와 같지만 이미 스테이징되어 있어 바로 다시 커밋할 수 있습니다.',
	'gitGraphOperations.reset.takeBack': '{name} 커밋 실행 취소',
	'gitGraphOperations.reset.takeBackDone': '{name} 커밋을 실행 취소했습니다.',
	'gitGraphOperations.reset.takeBackSubmit': '실행 취소',
	'gitGraphOperations.reset.takeBackSubmitHard': '실행 취소하고 변경 내용 버리기',
	'gitGraphOperations.reset.to': '{branch} 분기를 {name}(으)로 이동',
	'gitGraphOperations.revert.done':
		'{count, plural, =1 {{name}의 변경 내용을 되돌렸습니다.} other {커밋 #개의 변경 내용을 되돌렸습니다.}}',
	'gitGraphOperations.revert.pause':
		'그중 하나에서 충돌이 발생하면 거기서 멈추고 결정을 기다립니다.',
	'gitGraphOperations.revert.side': '병합 커밋입니다. 어느 쪽 변경 내용을 되돌릴까요?',
	'gitGraphOperations.revert.submit': '변경 내용 되돌리기',
	'gitGraphOperations.revert.summary':
		'{count, plural, =1 {변경 내용을 되돌리는 커밋을 추가합니다. 원래 커밋은 기록에 남으므로 다른 사람이 이미 받았어도 안전합니다.} other {변경 내용을 되돌리는 커밋 #개를 최신 것부터 추가합니다. 원래 커밋들은 기록에 남으므로 다른 사람이 이미 받았어도 안전합니다.}}',
	'gitGraphOperations.revert.title':
		'{count, plural, =1 {{name}의 변경 내용 되돌리기} other {커밋 #개의 변경 내용 되돌리기}}',
	'gitGraphOperations.reword.done': '커밋 메시지를 변경했습니다.',
	'gitGraphOperations.reword.submit': '메시지 변경',
	'gitGraphOperations.reword.title': '{name}의 메시지 변경',
	'gitGraphOperations.save.hint': '저장하지 않은 텍스트는 스태시에 포함되지 않습니다.',
	'gitGraphOperations.save.label':
		'{count, plural, =1 {먼저 {name} 저장} other {먼저 열린 파일 #개 저장}}',
	'gitGraphOperations.shared.copies':
		'{kind, select, one {이 커밋은 이미 {remote}에 있습니다.} all {이 커밋들은 이미 {remote}에 있습니다.} other {{count, plural, other {그중 커밋 #개는}} 이미 {remote}에 있습니다.}} 변경하면 다른 사람이 가지고 있을 수 있는 버전과 별개로 두 번째 버전이 생깁니다.',
	'gitGraphOperations.shared.local':
		'{kind, select, one {이 커밋이} all {이 커밋들이} other {이 커밋 중 일부가}} {names}에도 있고 {branches, plural, other {해당 분기에는}} 이전 {kind, select, one {버전} other {버전}}이 남으므로 둘 다 표시됩니다.',
	'gitGraphOperations.shared.others': '{count, plural, other {다른 분기 #개}}',
	'gitGraphOperations.shared.rewrite':
		'{kind, select, one {이 커밋은 이미 {remote}에 있습니다.} all {이 커밋들은 이미 {remote}에 있습니다.} other {{count, plural, other {그중 커밋 #개는}} 이미 {remote}에 있습니다.}} {branch} 분기는 강제 푸시가 필요하며, 이 분기를 사용하는 다른 사람에게 영향을 줍니다.',
	'gitGraphOperations.side.detail': '{name} 대비',
	'gitGraphOperations.side.label': '{other}에서 {name}에 들어온 변경 내용',
	'gitGraphOperations.stash.done': '스태시 {name}을(를) 삭제했습니다.',
	'gitGraphOperations.stash.submit': '스태시',
	'gitGraphOperations.stash.summary':
		'파일이 마지막 커밋 상태로 돌아갑니다. 변경 내용은 적용하기 전까지 스태시에 보관되며, 스태시는 그래프에 표시됩니다.',
	'gitGraphOperations.stash.title': '변경 내용 스태시',
	'gitGraphOperations.stash.untracked': '{count, plural, other {새 파일 #개 포함}}',
	'gitGraphOperations.stashBranch.summary':
		'스태시를 만든 커밋에서 분기를 시작하고 스태시한 변경 내용을 파일에 적용합니다. 스태시는 삭제됩니다.',
	'gitGraphOperations.switch.behind':
		'{count, plural, other {{branch} 분기가 {upstream}보다 커밋 #개 뒤처져 있습니다.}}',
	'gitGraphOperations.switch.other':
		'이미 다른 분기 {name}이(가) 있으므로 이 분기에는 별도의 이름이 필요합니다.',
	'gitGraphOperations.switch.update': '업데이트',
	'gitGraphOperations.tag.messageHint': '메시지를 입력하면 태그에 만든 사람과 시간도 기록됩니다.',
	'gitGraphOperations.tag.push': '{remote}에도 푸시',
	'gitGraphOperations.tag.pushed': '{name}을(를) {remote}에 푸시했습니다.',
	'gitGraphOperations.tag.submit': '태그 만들기',
	'gitGraphOperations.tag.taken': '{remote}에 이름이 {name}인 다른 태그가 있습니다.',
	'gitGraphOperations.tag.title': '{name}에 태그 만들기',
	'gitGraphOperations.tagDelete.done': '{name} 태그를 삭제했습니다.',
	'gitGraphOperations.tagDelete.remote': '{remote}에서도 삭제',
	'gitGraphOperations.tagDelete.submit': '태그 삭제',
	'gitGraphOperations.tagDelete.title': '{name} 태그 삭제',
	'gitGraphOperations.undo.asideSummary':
		'{branch} 분기가 원래 위치로 돌아가고 커밋되지 않은 변경 내용도 이전 상태로 복원됩니다. 그 이후에 파일에서 작업한 내용은 사라집니다.',
	'gitGraphOperations.undo.asideTitle': '이 변경 전으로 돌아가기',
	'gitGraphOperations.undo.moved':
		'그 후 {branch} 분기가 이동하여 여기서는 더 이상 실행 취소할 수 없습니다. 이전 위치는 그대로 남아 있습니다.',
	'gitGraphOperations.undo.movedDetached':
		'그 후에 다른 곳으로 전환했거나 커밋했으므로 여기서는 더 이상 실행 취소할 수 없습니다.',
	'gitGraphOperations.undo.positions': '이전 위치…',
	'gitGraphOperations.undo.submit': '실행 취소',
	'gitGraphOperations.upstream.field': '원격 분기',
	'gitGraphOperations.upstream.none': '없음',
	'gitGraphOperations.upstream.submit': '저장',
	'gitGraphOperations.upstream.summary': '풀과 푸시에 이 분기를 사용합니다.',
	'gitGraphOperations.upstream.title': '{branch} 분기가 추적할 원격 분기 선택',
	'gitGraphOperations.web.title': '웹에서 열기',
	'gitGraphOperations.word.detached': '분리된 HEAD',
	'gitGraphOperations.word.rebase': '리베이스 rebase',
	'gitGraphOperations.word.squash': '스쿼시 squash',
	'gitGraphOperations.word.stash': 'stash',
} as const satisfies Readonly<Partial<Record<GitGraphOperationsMessageId, string>>>;

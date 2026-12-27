import type { FileExplorerMessageId } from '../en-US';

export const koKRFileExplorerMessages = {
	'fileExplorer.actions.addToConversation': '대화에 추가',
	'fileExplorer.actions.collapse': '탐색기에서 폴더 축소',
	'fileExplorer.actions.compareSelected': '선택 항목 비교',
	'fileExplorer.actions.compareWithSelected': '선택한 항목과 비교',
	'fileExplorer.actions.copy': '복사',
	'fileExplorer.actions.copyPath': '경로 복사',
	'fileExplorer.actions.copyRelativePath': '상대 경로 복사',
	'fileExplorer.actions.cut': '잘라내기',
	'fileExplorer.actions.delete': '삭제',
	'fileExplorer.actions.deletePermanently': '영구 삭제',
	'fileExplorer.actions.download': '다운로드…',
	'fileExplorer.actions.findInFolder': '폴더에서 찾기…',
	'fileExplorer.actions.insertPaths': '터미널에 경로 삽입',
	'fileExplorer.actions.newFile': '새 파일…',
	'fileExplorer.actions.newFolder': '새 폴더…',
	'fileExplorer.actions.openContainingFolder': '포함 폴더 열기',
	'fileExplorer.actions.openInTerminal': '통합 터미널에서 열기',
	'fileExplorer.actions.openTimeline': '타임라인 열기',
	'fileExplorer.actions.openToSide': '측면에서 열기',
	'fileExplorer.actions.openWith': '연결 프로그램…',
	'fileExplorer.actions.paste': '붙여넣기',
	'fileExplorer.actions.redo': '다시 실행',
	'fileExplorer.actions.refresh': '탐색기 새로 고침',
	'fileExplorer.actions.rename': '이름 바꾸기…',
	'fileExplorer.actions.revealInOS':
		'{system, select, windows {파일 탐색기에 표시} macos {Finder에 표시} other {포함 폴더 열기}}',
	'fileExplorer.actions.selectForCompare': '비교할 항목 선택',
	'fileExplorer.actions.undo': '실행 취소',
	'fileExplorer.copy.failed': '“{name}”을(를) 복사할 수 없습니다({reason}).',
	'fileExplorer.create.failed': '“{name}”을(를) 만들 수 없습니다({reason}).',
	'fileExplorer.create.retry': '다시 시도',
	'fileExplorer.decorations.containsEmphasizedItems': '강조된 항목 포함',
	'fileExplorer.decorations.symbolicLink': '심볼릭 링크',
	'fileExplorer.decorations.unknownType': '알 수 없는 파일 형식',
	'fileExplorer.delete.confirm': '삭제',
	'fileExplorer.delete.continue': '계속',
	'fileExplorer.delete.failed': '“{name}”을(를) 삭제할 수 없습니다({reason}).',
	'fileExplorer.delete.moveToTrash':
		'{os, select, windows {휴지통으로 이동} other {휴지통으로 이동}}',
	'fileExplorer.delete.permanentlyQuestion':
		'{shape, select, mixed {다음 파일/디렉터리 {count}개와 그 내용을 영구적으로 삭제하시겠습니까?} folders {다음 디렉터리 {count}개와 그 내용을 영구적으로 삭제하시겠습니까?} files {다음 파일 {count}개를 영구적으로 삭제하시겠습니까?} folder {“{name}”과(와) 그 내용을 영구적으로 삭제하시겠습니까?} other {“{name}”을(를) 영구적으로 삭제하시겠습니까?}}',
	'fileExplorer.delete.question':
		'{shape, select, mixed {다음 파일/디렉터리 {count}개와 그 내용을 삭제하시겠습니까?} folders {다음 디렉터리 {count}개와 그 내용을 삭제하시겠습니까?} files {다음 파일 {count}개를 삭제하시겠습니까?} folder {“{name}”과(와) 그 내용을 삭제하시겠습니까?} other {“{name}”을(를) 삭제하시겠습니까?}}',
	'fileExplorer.delete.readOnly':
		'{shape, select, several {읽기 전용으로 구성된 파일을 삭제하려고 합니다. 계속하시겠습니까?} folder {읽기 전용으로 구성된 폴더 {name}을(를) 삭제하려고 합니다. 계속하시겠습니까?} other {읽기 전용으로 구성된 파일 {name}을(를) 삭제하려고 합니다. 계속하시겠습니까?}}',
	'fileExplorer.delete.readOnlyDetail': '계속하면 읽기 전용 보호가 무시됩니다.',
	'fileExplorer.delete.restoreFromTrash':
		'{os, select, windows {{count, plural, =1 {휴지통에서 이 파일을 복원할 수 있습니다.} other {휴지통에서 이 파일들을 복원할 수 있습니다.}}} other {{count, plural, =1 {휴지통에서 이 파일을 복원할 수 있습니다.} other {휴지통에서 이 파일들을 복원할 수 있습니다.}}}}',
	'fileExplorer.delete.restoreWithUndo':
		'{count, plural, =1 {실행 취소 명령으로 이 파일을 복원할 수 있습니다.} other {실행 취소 명령으로 이 파일들을 복원할 수 있습니다.}}',
	'fileExplorer.delete.retry': '다시 시도',
	'fileExplorer.delete.trashFailed':
		'{os, select, windows {휴지통을 사용하여 삭제하지 못했습니다. 대신 영구적으로 삭제하시겠습니까?} other {휴지통을 사용하여 삭제하지 못했습니다. 대신 영구적으로 삭제하시겠습니까?}}',
	'fileExplorer.delete.trashFailedConfirm': '영구 삭제',
	'fileExplorer.delete.unsaved':
		'{shape, select, several {저장되지 않은 변경 내용이 있는 파일을 삭제하려고 합니다. 계속하시겠습니까?} folder {{count, plural, =1 {파일 1개에 저장되지 않은 변경 내용이 있는 폴더 {name}을(를) 삭제하려고 합니다. 계속하시겠습니까?} other {파일 #개에 저장되지 않은 변경 내용이 있는 폴더 {name}을(를) 삭제하려고 합니다. 계속하시겠습니까?}}} other {저장되지 않은 변경 내용이 있는 {name}을(를) 삭제하려고 합니다. 계속하시겠습니까?}}',
	'fileExplorer.delete.unsavedDetail': '저장하지 않으면 변경 내용이 손실됩니다.',
	'fileExplorer.empty.noDirectory': '구성된 디렉터리가 없습니다.',
	'fileExplorer.download.confirm': '다운로드',
	'fileExplorer.download.failed': '“{name}”을(를) 다운로드할 수 없습니다({reason}).',
	'fileExplorer.download.leftOut':
		'{count, plural, =1 {“{folder}”의 “{name}”을(를) 다운로드하지 못했습니다.} other {“{folder}”의 항목 #개를 다운로드하지 못했습니다(“{name}” 포함).}}',
	'fileExplorer.download.title': '다운로드할 위치 선택',
	'fileExplorer.find.folderMatches':
		'{count, plural, =1 {디렉터리에 일치 항목 1개 포함} other {디렉터리에 일치 항목 #개 포함}}',
	'fileExplorer.find.subset':
		'결과 집합에는 모든 일치 항목의 일부만 포함되어 있습니다. 결과 범위를 좁히려면 검색을 더 구체적으로 지정하세요.',
	'fileExplorer.folder.unreadable': '{name} 폴더를 읽을 수 없습니다({reason}).',
	'fileExplorer.import.foldersConfirm': '{count, plural, =1 {폴더 복사} other {폴더 복사}}',
	'fileExplorer.import.foldersQuestion':
		'{count, plural, =1 {“{name}”을(를) 복사하시겠습니까?} other {폴더를 복사하시겠습니까?}}',
	'fileExplorer.import.unreadable':
		'{count, plural, =1 {가져오기 위해 끌어 놓은 파일에 액세스할 수 없습니다.} other {가져오기 위해 끌어 놓은 파일 중 일부 또는 전체에 액세스할 수 없습니다.}}',
	'fileExplorer.leave.confirm': '나가기',
	'fileExplorer.leave.inProgress': '“{label}” 작업이 진행 중입니다.',
	'fileExplorer.leave.question': '나가시겠습니까?',
	'fileExplorer.merge.confirm': '병합',
	'fileExplorer.merge.detail':
		'병합하면 폴더의 내용이 합쳐지고 이름이 같은 파일은 바뀝니다. 이 작업은 되돌릴 수 없습니다!',
	'fileExplorer.merge.question':
		'{count, plural, =1 {이름이 “{name}”인 폴더가 대상 폴더에 이미 있습니다. 병합하거나 바꾸시겠습니까?} other {다음 파일 및/또는 폴더 #개가 대상 폴더에 이미 있습니다. 병합하거나 바꾸시겠습니까?}}',
	'fileExplorer.move.confirm': '이동',
	'fileExplorer.move.failed': '“{name}”을(를) 이동할 수 없습니다({reason}).',
	'fileExplorer.move.question':
		'{count, plural, =1 {“{name}”을(를) “{folder}”(으)로 이동하시겠습니까?} other {다음 파일 #개를 “{folder}”(으)로 이동하시겠습니까?}}',
	'fileExplorer.mutationFailure.busy': '다른 프로그램에서 사용 중임',
	'fileExplorer.mutationFailure.diskFull': '디스크가 가득 참',
	'fileExplorer.mutationFailure.exists': '같은 이름의 파일 또는 폴더가 이미 있음',
	'fileExplorer.mutationFailure.expired': '필요한 내용이 더 이상 보관되어 있지 않음',
	'fileExplorer.mutationFailure.intoItself': '자기 자신이나 자신의 내부로 복사하게 됨',
	'fileExplorer.mutationFailure.invalidName': '이름이 올바르지 않음',
	'fileExplorer.mutationFailure.outsideScope': 'Orchbee가 여기에서 변경할 수 있는 폴더 밖에 있음',
	'fileExplorer.mutationFailure.readOnly': '읽기 전용임',
	'fileExplorer.mutationFailure.replacesItsFolder': '자신이 들어 있는 폴더를 바꾸게 됨',
	'fileExplorer.mutationFailure.timeout': '머신의 응답 시간이 초과됨',
	'fileExplorer.mutationFailure.tooManyFiles': '파일이 너무 많음',
	'fileExplorer.mutationFailure.trash': '휴지통으로 이동하지 못함',
	'fileExplorer.name.empty': '파일 또는 폴더 이름을 입력해야 합니다.',
	'fileExplorer.name.exists':
		'파일 또는 폴더 <b>{name}</b>이(가) 이 위치에 이미 있습니다. 다른 이름을 선택하세요.',
	'fileExplorer.name.invalid':
		'<b>{name}</b>은(는) 파일 또는 폴더 이름으로 사용할 수 없습니다. 다른 이름을 선택하세요.',
	'fileExplorer.name.slash': '파일 또는 폴더 이름은 슬래시로 시작할 수 없습니다.',
	'fileExplorer.name.whitespace': '파일 또는 폴더 이름의 앞이나 뒤에 공백이 있습니다.',
	'fileExplorer.nameInput.label':
		'파일 이름을 입력하세요. 확인하려면 Enter 키를, 취소하려면 Esc 키를 누르세요.',
	'fileExplorer.paste.ancestor': '붙여넣을 파일이 대상 폴더의 상위 항목입니다.',
	'fileExplorer.paste.confirm': '붙여넣기',
	'fileExplorer.paste.failed': '“{name}”을(를) 붙여넣을 수 없습니다({reason}).',
	'fileExplorer.paste.question':
		'{count, plural, =1 {“{name}”을(를) 붙여넣으시겠습니까?} other {다음 항목 #개를 붙여넣으시겠습니까?}}',
	'fileExplorer.progress.copying':
		'{shape, select, folders {폴더 {count}개를 복사하는 중} files {파일 {count}개를 복사하는 중} other {파일 및 폴더 {count}개를 복사하는 중}}',
	'fileExplorer.progress.downloading': '{name}을(를) 다운로드하는 중',
	'fileExplorer.progress.importing':
		'{count, plural, =1 {{name}을(를) 복사하는 중} other {리소스 #개를 복사하는 중}}',
	'fileExplorer.progress.label': '폴더를 로드하는 중',
	'fileExplorer.progress.moving':
		'{shape, select, folders {폴더 {count}개를 이동하는 중} files {파일 {count}개를 이동하는 중} other {파일 및 폴더 {count}개를 이동하는 중}}',
	'fileExplorer.progress.pasting':
		'{count, plural, =1 {{name}을(를) 복사하는 중} other {파일 #개를 복사하는 중}}',
	'fileExplorer.question.cancel': '취소',
	'fileExplorer.question.doNotAskAgain': '다시 묻지 않음',
	'fileExplorer.question.irreversible': '이 작업은 되돌릴 수 없습니다!',
	'fileExplorer.question.moreFiles':
		'{count, plural, =1 {…표시되지 않은 파일 1개 더 있음} other {…표시되지 않은 파일 #개 더 있음}}',
	'fileExplorer.readFailure.disconnected': '머신 연결이 끊김',
	'fileExplorer.readFailure.failed': '예기치 않은 오류가 발생함',
	'fileExplorer.readFailure.notDirectory': '폴더가 아님',
	'fileExplorer.readFailure.notFound': '존재하지 않음',
	'fileExplorer.readFailure.permissionDenied': '권한이 거부됨',
	'fileExplorer.readFailure.timeout': '폴더의 응답 시간이 초과됨',
	'fileExplorer.readFailure.unavailable': '이 머신의 파일을 사용할 수 없음',
	'fileExplorer.readFailure.unsupportedLocation': '지원되지 않는 종류의 위치임',
	'fileExplorer.redo.failed': '“{label}”을(를) 다시 실행할 수 없습니다({reason}).',
	'fileExplorer.rename.failed': '“{name}”의 이름을 바꿀 수 없습니다({reason}).',
	'fileExplorer.replace.confirm': '바꾸기',
	'fileExplorer.replace.question':
		'{count, plural, =1 {이름이 “{name}”인 파일 또는 폴더가 대상 폴더에 이미 있습니다. 바꾸시겠습니까?} other {다음 파일 및/또는 폴더 #개가 대상 폴더에 이미 있습니다. 바꾸시겠습니까?}}',
	'fileExplorer.root.unresolved': '작업 영역 폴더를 확인할 수 없습니다({reason}).',
	'fileExplorer.running.download': '{name} 다운로드',
	'fileExplorer.section.folders': '폴더',
	'fileExplorer.section.label': '탐색기 섹션: {name}',
	'fileExplorer.tree.label': '파일 탐색기',
	'fileExplorer.undo.copy':
		'{shape, select, one {{name} 복사} folders {폴더 {count}개 복사} files {파일 {count}개 복사} other {파일 및 폴더 {count}개 복사}}',
	'fileExplorer.undo.create': '{name} 만들기',
	'fileExplorer.undo.delete': '{count, plural, =1 {{name} 삭제} other {파일 #개 삭제}}',
	'fileExplorer.undo.failed': '“{label}”을(를) 실행 취소할 수 없습니다({reason}).',
	'fileExplorer.undo.import': '{count, plural, =1 {{name} 가져오기} other {리소스 #개 가져오기}}',
	'fileExplorer.undo.move': '{count, plural, =1 {{name} 이동} other {파일 #개 이동}}',
	'fileExplorer.undo.moveItems':
		'{shape, select, one {{name} 이동} folders {폴더 {count}개 이동} files {파일 {count}개 이동} other {파일 및 폴더 {count}개 이동}}',
	'fileExplorer.undo.no': '아니요',
	'fileExplorer.undo.paste': '{count, plural, =1 {{name} 붙여넣기} other {파일 #개 붙여넣기}}',
	'fileExplorer.undo.question': '“{label}”을(를) 실행 취소하시겠습니까?',
	'fileExplorer.undo.rename': '{from}의 이름을 {to}(으)로 바꾸기',
	'fileExplorer.undo.yes': '예',
} as const satisfies Readonly<Partial<Record<FileExplorerMessageId, string>>>;

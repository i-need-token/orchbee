import type { FileExplorerMessageId } from '../en-US';

export const ptPTFileExplorerMessages = {
	'fileExplorer.actions.addToConversation': 'Adicionar à conversa',
	'fileExplorer.actions.collapse': 'Fechar pastas no Explorador',
	'fileExplorer.actions.compareSelected': 'Comparar selecionados',
	'fileExplorer.actions.compareWithSelected': 'Comparar com o selecionado',
	'fileExplorer.actions.copy': 'Copiar',
	'fileExplorer.actions.copyPath': 'Copiar caminho',
	'fileExplorer.actions.copyRelativePath': 'Copiar caminho relativo',
	'fileExplorer.actions.cut': 'Cortar',
	'fileExplorer.actions.delete': 'Eliminar',
	'fileExplorer.actions.deletePermanently': 'Eliminar permanentemente',
	'fileExplorer.actions.download': 'Transferir…',
	'fileExplorer.actions.findInFolder': 'Localizar na pasta…',
	'fileExplorer.actions.insertPaths': 'Inserir caminho no terminal',
	'fileExplorer.actions.newFile': 'Novo ficheiro…',
	'fileExplorer.actions.newFolder': 'Nova pasta…',
	'fileExplorer.actions.openContainingFolder': 'Abrir pasta que o contém',
	'fileExplorer.actions.openInTerminal': 'Abrir no terminal integrado',
	'fileExplorer.actions.openTimeline': 'Abrir linha cronológica',
	'fileExplorer.actions.openToSide': 'Abrir ao lado',
	'fileExplorer.actions.openWith': 'Abrir com…',
	'fileExplorer.actions.paste': 'Colar',
	'fileExplorer.actions.redo': 'Refazer',
	'fileExplorer.actions.refresh': 'Atualizar Explorador',
	'fileExplorer.actions.rename': 'Mudar o nome…',
	'fileExplorer.actions.revealInOS':
		'{system, select, windows {Mostrar no Explorador de Ficheiros} macos {Mostrar no Finder} other {Abrir pasta que o contém}}',
	'fileExplorer.actions.selectForCompare': 'Selecionar para comparar',
	'fileExplorer.actions.undo': 'Desfazer',
	'fileExplorer.copy.failed': 'Não é possível copiar “{name}” ({reason})',
	'fileExplorer.create.failed': 'Não é possível criar “{name}” ({reason})',
	'fileExplorer.create.retry': 'Tentar novamente',
	'fileExplorer.decorations.containsEmphasizedItems': 'Contém itens destacados',
	'fileExplorer.decorations.symbolicLink': 'Ligação simbólica',
	'fileExplorer.decorations.unknownType': 'Tipo de ficheiro desconhecido',
	'fileExplorer.delete.confirm': 'Eliminar',
	'fileExplorer.delete.continue': 'Continuar',
	'fileExplorer.delete.failed': 'Não é possível eliminar “{name}” ({reason})',
	'fileExplorer.delete.moveToTrash':
		'{os, select, windows {Mover para a Reciclagem} other {Mover para o Lixo}}',
	'fileExplorer.delete.permanentlyQuestion':
		'{shape, select, mixed {Tem a certeza de que pretende eliminar permanentemente os seguintes {count} ficheiros/diretórios e o respetivo conteúdo?} folders {Tem a certeza de que pretende eliminar permanentemente os seguintes {count} diretórios e o respetivo conteúdo?} files {Tem a certeza de que pretende eliminar permanentemente os seguintes {count} ficheiros?} folder {Tem a certeza de que pretende eliminar permanentemente “{name}” e o respetivo conteúdo?} other {Tem a certeza de que pretende eliminar permanentemente “{name}”?}}',
	'fileExplorer.delete.question':
		'{shape, select, mixed {Tem a certeza de que pretende eliminar os seguintes {count} ficheiros/diretórios e o respetivo conteúdo?} folders {Tem a certeza de que pretende eliminar os seguintes {count} diretórios e o respetivo conteúdo?} files {Tem a certeza de que pretende eliminar os seguintes {count} ficheiros?} folder {Tem a certeza de que pretende eliminar “{name}” e o respetivo conteúdo?} other {Tem a certeza de que pretende eliminar “{name}”?}}',
	'fileExplorer.delete.readOnly':
		'{shape, select, several {Os ficheiros a eliminar estão configurados como só de leitura. Pretende continuar?} folder {A pasta {name} a eliminar está configurada como só de leitura. Pretende continuar?} other {O ficheiro {name} a eliminar está configurado como só de leitura. Pretende continuar?}}',
	'fileExplorer.delete.readOnlyDetail': 'Ao continuar, a proteção só de leitura será ignorada.',
	'fileExplorer.delete.restoreFromTrash':
		'{os, select, windows {{count, plural, =1 {É possível restaurar este ficheiro a partir da Reciclagem.} other {É possível restaurar estes ficheiros a partir da Reciclagem.}}} other {{count, plural, =1 {É possível restaurar este ficheiro a partir do Lixo.} other {É possível restaurar estes ficheiros a partir do Lixo.}}}}',
	'fileExplorer.delete.restoreWithUndo':
		'{count, plural, =1 {É possível restaurar este ficheiro com o comando Desfazer.} other {É possível restaurar estes ficheiros com o comando Desfazer.}}',
	'fileExplorer.delete.retry': 'Tentar novamente',
	'fileExplorer.delete.trashFailed':
		'{os, select, windows {Não foi possível eliminar através da Reciclagem. Pretende eliminar permanentemente?} other {Não foi possível eliminar através do Lixo. Pretende eliminar permanentemente?}}',
	'fileExplorer.delete.trashFailedConfirm': 'Eliminar permanentemente',
	'fileExplorer.delete.unsaved':
		'{shape, select, several {Os ficheiros a eliminar têm alterações não guardadas. Pretende continuar?} folder {{count, plural, =1 {A pasta {name} a eliminar tem alterações não guardadas em 1 ficheiro. Pretende continuar?} other {A pasta {name} a eliminar tem alterações não guardadas em # ficheiros. Pretende continuar?}}} other {{name} tem alterações não guardadas e vai ser eliminado. Pretende continuar?}}',
	'fileExplorer.delete.unsavedDetail': 'As alterações perdem-se se não forem guardadas.',
	'fileExplorer.empty.noDirectory': 'Nenhum diretório configurado.',
	'fileExplorer.download.confirm': 'Transferir',
	'fileExplorer.download.failed': 'Não é possível transferir “{name}” ({reason})',
	'fileExplorer.download.leftOut':
		'{count, plural, =1 {“{name}” em “{folder}” não foi transferido.} other {# itens em “{folder}” não foram transferidos, entre eles “{name}”.}}',
	'fileExplorer.download.title': 'Escolher onde transferir',
	'fileExplorer.find.folderMatches':
		'{count, plural, =1 {O diretório contém 1 correspondência} other {O diretório contém # correspondências}}',
	'fileExplorer.find.subset':
		'O conjunto de resultados contém apenas uma parte de todas as correspondências. Uma pesquisa mais específica restringe os resultados.',
	'fileExplorer.folder.unreadable': 'Não é possível ler a pasta {name} ({reason})',
	'fileExplorer.import.foldersConfirm': '{count, plural, =1 {Copiar pasta} other {Copiar pastas}}',
	'fileExplorer.import.foldersQuestion':
		'{count, plural, =1 {Tem a certeza de que pretende copiar “{name}”?} other {Tem a certeza de que pretende copiar as pastas?}}',
	'fileExplorer.import.unreadable':
		'{count, plural, =1 {Não foi possível aceder ao ficheiro largado para o importar.} other {Não foi possível aceder a alguns ou a todos os ficheiros largados para os importar.}}',
	'fileExplorer.leave.confirm': 'Sair',
	'fileExplorer.leave.inProgress': '“{label}” está em curso.',
	'fileExplorer.leave.question': 'Tem a certeza de que pretende sair?',
	'fileExplorer.merge.confirm': 'Intercalar',
	'fileExplorer.merge.detail':
		'A intercalação combina o conteúdo das pastas e substitui os ficheiros com o mesmo nome. Esta ação é irreversível!',
	'fileExplorer.merge.question':
		'{count, plural, =1 {Já existe uma pasta com o nome “{name}” na pasta de destino. Pretende intercalá-la ou substituí-la?} other {Os seguintes # ficheiros e/ou pastas já existem na pasta de destino. Pretende intercalá-los ou substituí-los?}}',
	'fileExplorer.move.confirm': 'Mover',
	'fileExplorer.move.failed': 'Não é possível mover “{name}” ({reason})',
	'fileExplorer.move.question':
		'{count, plural, =1 {Tem a certeza de que pretende mover “{name}” para “{folder}”?} other {Tem a certeza de que pretende mover os seguintes # ficheiros para “{folder}”?}}',
	'fileExplorer.mutationFailure.busy': 'está a ser utilizado por outro programa',
	'fileExplorer.mutationFailure.diskFull': 'o disco está cheio',
	'fileExplorer.mutationFailure.exists': 'já existe um ficheiro ou pasta com esse nome',
	'fileExplorer.mutationFailure.expired': 'o que é necessário já não está guardado',
	'fileExplorer.mutationFailure.intoItself':
		'seria copiado para si próprio ou para dentro de si próprio',
	'fileExplorer.mutationFailure.invalidName': 'o nome não é válido',
	'fileExplorer.mutationFailure.outsideScope':
		'está fora das pastas que o Orchbee pode alterar aqui',
	'fileExplorer.mutationFailure.readOnly': 'é só de leitura',
	'fileExplorer.mutationFailure.replacesItsFolder': 'substituiria a pasta em que se encontra',
	'fileExplorer.mutationFailure.timeout': 'a máquina demorou demasiado tempo a responder',
	'fileExplorer.mutationFailure.tooManyFiles': 'há demasiados ficheiros',
	'fileExplorer.mutationFailure.trash': 'não foi possível movê-lo para o lixo',
	'fileExplorer.name.empty': 'Tem de ser indicado um nome de ficheiro ou pasta.',
	'fileExplorer.name.exists':
		'Já existe um ficheiro ou pasta <b>{name}</b> nesta localização. É necessário escolher um nome diferente.',
	'fileExplorer.name.invalid':
		'O nome <b>{name}</b> não é válido como nome de ficheiro ou pasta. É necessário escolher um nome diferente.',
	'fileExplorer.name.slash': 'Um nome de ficheiro ou pasta não pode começar com uma barra.',
	'fileExplorer.name.whitespace':
		'Foram detetados espaços em branco no início ou no fim do nome do ficheiro ou pasta.',
	'fileExplorer.nameInput.label':
		'Escrever o nome do ficheiro. Premir Enter para confirmar ou Escape para cancelar.',
	'fileExplorer.paste.ancestor': 'O ficheiro a colar é um antecessor da pasta de destino',
	'fileExplorer.paste.confirm': 'Colar',
	'fileExplorer.paste.failed': 'Não é possível colar “{name}” ({reason})',
	'fileExplorer.paste.question':
		'{count, plural, =1 {Tem a certeza de que pretende colar “{name}”?} other {Tem a certeza de que pretende colar os seguintes # itens?}}',
	'fileExplorer.progress.copying':
		'{shape, select, folders {A copiar {count} pastas} files {A copiar {count} ficheiros} other {A copiar {count} ficheiros e pastas}}',
	'fileExplorer.progress.downloading': 'A transferir {name}',
	'fileExplorer.progress.importing':
		'{count, plural, =1 {A copiar {name}} other {A copiar # recursos}}',
	'fileExplorer.progress.label': 'A carregar pastas',
	'fileExplorer.progress.moving':
		'{shape, select, folders {A mover {count} pastas} files {A mover {count} ficheiros} other {A mover {count} ficheiros e pastas}}',
	'fileExplorer.progress.pasting':
		'{count, plural, =1 {A copiar {name}} other {A copiar # ficheiros}}',
	'fileExplorer.question.cancel': 'Cancelar',
	'fileExplorer.question.doNotAskAgain': 'Não perguntar novamente',
	'fileExplorer.question.irreversible': 'Esta ação é irreversível!',
	'fileExplorer.question.moreFiles':
		'{count, plural, =1 {…1 ficheiro adicional não mostrado} other {…# ficheiros adicionais não mostrados}}',
	'fileExplorer.readFailure.disconnected': 'a máquina está desligada',
	'fileExplorer.readFailure.failed': 'ocorreu um erro inesperado',
	'fileExplorer.readFailure.notDirectory': 'não é uma pasta',
	'fileExplorer.readFailure.notFound': 'não existe',
	'fileExplorer.readFailure.permissionDenied': 'permissão negada',
	'fileExplorer.readFailure.timeout': 'a pasta demorou demasiado tempo a responder',
	'fileExplorer.readFailure.unavailable': 'os ficheiros desta máquina não estão disponíveis',
	'fileExplorer.readFailure.unsupportedLocation': 'este tipo de localização não é suportado',
	'fileExplorer.redo.failed': 'Não é possível refazer “{label}” ({reason})',
	'fileExplorer.rename.failed': 'Não é possível mudar o nome de “{name}” ({reason})',
	'fileExplorer.replace.confirm': 'Substituir',
	'fileExplorer.replace.question':
		'{count, plural, =1 {Já existe um ficheiro ou pasta com o nome “{name}” na pasta de destino. Pretende substituí-lo?} other {Os seguintes # ficheiros e/ou pastas já existem na pasta de destino. Pretende substituí-los?}}',
	'fileExplorer.root.unresolved':
		'Não é possível resolver a pasta do espaço de trabalho ({reason})',
	'fileExplorer.running.download': 'Transferir {name}',
	'fileExplorer.section.folders': 'Pastas',
	'fileExplorer.section.label': 'Secção do Explorador: {name}',
	'fileExplorer.tree.label': 'Explorador de ficheiros',
	'fileExplorer.undo.copy':
		'{shape, select, one {Copiar {name}} folders {Copiar {count} pastas} files {Copiar {count} ficheiros} other {Copiar {count} ficheiros e pastas}}',
	'fileExplorer.undo.create': 'Criar {name}',
	'fileExplorer.undo.delete': '{count, plural, =1 {Eliminar {name}} other {Eliminar # ficheiros}}',
	'fileExplorer.undo.failed': 'Não é possível desfazer “{label}” ({reason})',
	'fileExplorer.undo.import': '{count, plural, =1 {Importar {name}} other {Importar # recursos}}',
	'fileExplorer.undo.move': '{count, plural, =1 {Mover {name}} other {Mover # ficheiros}}',
	'fileExplorer.undo.moveItems':
		'{shape, select, one {Mover {name}} folders {Mover {count} pastas} files {Mover {count} ficheiros} other {Mover {count} ficheiros e pastas}}',
	'fileExplorer.undo.no': 'Não',
	'fileExplorer.undo.paste': '{count, plural, =1 {Colar {name}} other {Colar # ficheiros}}',
	'fileExplorer.undo.question': 'Pretende desfazer “{label}”?',
	'fileExplorer.undo.rename': 'Mudar o nome de {from} para {to}',
	'fileExplorer.undo.yes': 'Sim',
} as const satisfies Readonly<Partial<Record<FileExplorerMessageId, string>>>;

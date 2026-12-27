import type { FileExplorerMessageId } from '../en-US';

export const ptBRFileExplorerMessages = {
	'fileExplorer.actions.addToConversation': 'Adicionar à Conversa',
	'fileExplorer.actions.collapse': 'Recolher Pastas no Explorador',
	'fileExplorer.actions.compareSelected': 'Comparar Selecionados',
	'fileExplorer.actions.compareWithSelected': 'Comparar com Selecionado',
	'fileExplorer.actions.copy': 'Copiar',
	'fileExplorer.actions.copyPath': 'Copiar Caminho',
	'fileExplorer.actions.copyRelativePath': 'Copiar Caminho Relativo',
	'fileExplorer.actions.cut': 'Recortar',
	'fileExplorer.actions.delete': 'Excluir',
	'fileExplorer.actions.deletePermanently': 'Excluir Permanentemente',
	'fileExplorer.actions.download': 'Baixar…',
	'fileExplorer.actions.findInFolder': 'Localizar na Pasta…',
	'fileExplorer.actions.insertPaths': 'Inserir Caminho no Terminal',
	'fileExplorer.actions.newFile': 'Novo Arquivo…',
	'fileExplorer.actions.newFolder': 'Nova Pasta…',
	'fileExplorer.actions.openContainingFolder': 'Abrir Pasta que Contém',
	'fileExplorer.actions.openInTerminal': 'Abrir no Terminal Integrado',
	'fileExplorer.actions.openTimeline': 'Abrir Linha do Tempo',
	'fileExplorer.actions.openToSide': 'Abrir ao Lado',
	'fileExplorer.actions.openWith': 'Abrir com…',
	'fileExplorer.actions.paste': 'Colar',
	'fileExplorer.actions.redo': 'Refazer',
	'fileExplorer.actions.refresh': 'Atualizar Explorador',
	'fileExplorer.actions.rename': 'Renomear…',
	'fileExplorer.actions.revealInOS':
		'{system, select, windows {Revelar no Explorador de Arquivos} macos {Revelar no Finder} other {Abrir Pasta que Contém}}',
	'fileExplorer.actions.selectForCompare': 'Selecionar para Comparar',
	'fileExplorer.actions.undo': 'Desfazer',
	'fileExplorer.copy.failed': 'Não foi possível copiar “{name}” ({reason})',
	'fileExplorer.create.failed': 'Não foi possível criar “{name}” ({reason})',
	'fileExplorer.create.retry': 'Tentar novamente',
	'fileExplorer.decorations.containsEmphasizedItems': 'Contém itens destacados',
	'fileExplorer.decorations.symbolicLink': 'Link Simbólico',
	'fileExplorer.decorations.unknownType': 'Tipo de Arquivo Desconhecido',
	'fileExplorer.delete.confirm': 'Excluir',
	'fileExplorer.delete.continue': 'Continuar',
	'fileExplorer.delete.failed': 'Não foi possível excluir “{name}” ({reason})',
	'fileExplorer.delete.moveToTrash':
		'{os, select, windows {Mover para a Lixeira} other {Mover para a Lixeira}}',
	'fileExplorer.delete.permanentlyQuestion':
		'{shape, select, mixed {Tem certeza de que deseja excluir permanentemente os {count} arquivos/diretórios a seguir e o conteúdo deles?} folders {Tem certeza de que deseja excluir permanentemente os {count} diretórios a seguir e o conteúdo deles?} files {Tem certeza de que deseja excluir permanentemente os {count} arquivos a seguir?} folder {Tem certeza de que deseja excluir permanentemente “{name}” e o conteúdo?} other {Tem certeza de que deseja excluir permanentemente “{name}”?}}',
	'fileExplorer.delete.question':
		'{shape, select, mixed {Tem certeza de que deseja excluir os {count} arquivos/diretórios a seguir e o conteúdo deles?} folders {Tem certeza de que deseja excluir os {count} diretórios a seguir e o conteúdo deles?} files {Tem certeza de que deseja excluir os {count} arquivos a seguir?} folder {Tem certeza de que deseja excluir “{name}” e o conteúdo?} other {Tem certeza de que deseja excluir “{name}”?}}',
	'fileExplorer.delete.readOnly':
		'{shape, select, several {Você está excluindo arquivos configurados como somente leitura. Deseja continuar?} folder {Você está excluindo uma pasta {name} configurada como somente leitura. Deseja continuar?} other {Você está excluindo um arquivo {name} configurado como somente leitura. Deseja continuar?}}',
	'fileExplorer.delete.readOnlyDetail':
		'A proteção de somente leitura será substituída se você continuar.',
	'fileExplorer.delete.restoreFromTrash':
		'{os, select, windows {{count, plural, =1 {Você pode restaurar este arquivo da Lixeira.} other {Você pode restaurar estes arquivos da Lixeira.}}} other {{count, plural, =1 {Você pode restaurar este arquivo da Lixeira.} other {Você pode restaurar estes arquivos da Lixeira.}}}}',
	'fileExplorer.delete.restoreWithUndo':
		'{count, plural, =1 {Você pode restaurar este arquivo usando o comando Desfazer.} other {Você pode restaurar estes arquivos usando o comando Desfazer.}}',
	'fileExplorer.delete.retry': 'Tentar novamente',
	'fileExplorer.delete.trashFailed':
		'{os, select, windows {Falha ao excluir usando a Lixeira. Deseja excluir permanentemente?} other {Falha ao excluir usando a Lixeira. Deseja excluir permanentemente?}}',
	'fileExplorer.delete.trashFailedConfirm': 'Excluir Permanentemente',
	'fileExplorer.delete.unsaved':
		'{shape, select, several {Você está excluindo arquivos com alterações não salvas. Deseja continuar?} folder {{count, plural, =1 {Você está excluindo uma pasta {name} com alterações não salvas em 1 arquivo. Deseja continuar?} other {Você está excluindo uma pasta {name} com alterações não salvas em # arquivos. Deseja continuar?}}} other {Você está excluindo {name} com alterações não salvas. Deseja continuar?}}',
	'fileExplorer.delete.unsavedDetail': 'Suas alterações serão perdidas se você não as salvar.',
	'fileExplorer.empty.noDirectory': 'Nenhum diretório configurado.',
	'fileExplorer.download.confirm': 'Baixar',
	'fileExplorer.download.failed': 'Não foi possível baixar “{name}” ({reason})',
	'fileExplorer.download.leftOut':
		'{count, plural, =1 {“{name}” em “{folder}” não foi baixado.} other {# itens em “{folder}” não foram baixados, entre eles “{name}”.}}',
	'fileExplorer.download.title': 'Escolha Onde Baixar',
	'fileExplorer.find.folderMatches':
		'{count, plural, =1 {O diretório contém 1 correspondência} other {O diretório contém # correspondências}}',
	'fileExplorer.find.subset':
		'O conjunto de resultados contém apenas parte de todas as correspondências. Seja mais específico na pesquisa para restringir os resultados.',
	'fileExplorer.folder.unreadable': 'Não foi possível ler a pasta {name} ({reason})',
	'fileExplorer.import.foldersConfirm': '{count, plural, =1 {Copiar Pasta} other {Copiar Pastas}}',
	'fileExplorer.import.foldersQuestion':
		'{count, plural, =1 {Tem certeza de que deseja copiar “{name}”?} other {Tem certeza de que deseja copiar as pastas?}}',
	'fileExplorer.import.unreadable':
		'{count, plural, =1 {Não foi possível acessar o arquivo solto para importação.} other {Não foi possível acessar alguns ou todos os arquivos soltos para importação.}}',
	'fileExplorer.leave.confirm': 'Sair',
	'fileExplorer.leave.inProgress': '“{label}” está em andamento.',
	'fileExplorer.leave.question': 'Tem certeza de que deseja sair?',
	'fileExplorer.merge.confirm': 'Mesclar',
	'fileExplorer.merge.detail':
		'A mesclagem combina o conteúdo das pastas e substitui os arquivos com o mesmo nome. Esta ação é irreversível!',
	'fileExplorer.merge.question':
		'{count, plural, =1 {Já existe uma pasta com o nome “{name}” na pasta de destino. Deseja mesclá-la ou substituí-la?} other {Os # arquivos e/ou pastas a seguir já existem na pasta de destino. Deseja mesclá-los ou substituí-los?}}',
	'fileExplorer.move.confirm': 'Mover',
	'fileExplorer.move.failed': 'Não foi possível mover “{name}” ({reason})',
	'fileExplorer.move.question':
		'{count, plural, =1 {Tem certeza de que deseja mover “{name}” para “{folder}”?} other {Tem certeza de que deseja mover os # arquivos a seguir para “{folder}”?}}',
	'fileExplorer.mutationFailure.busy': 'está em uso por outro programa',
	'fileExplorer.mutationFailure.diskFull': 'o disco está cheio',
	'fileExplorer.mutationFailure.exists': 'já existe um arquivo ou pasta com esse nome',
	'fileExplorer.mutationFailure.expired': 'o conteúdo necessário não é mais mantido',
	'fileExplorer.mutationFailure.intoItself':
		'seria copiado sobre si mesmo ou para dentro de si mesmo',
	'fileExplorer.mutationFailure.invalidName': 'o nome não é válido',
	'fileExplorer.mutationFailure.outsideScope':
		'está fora das pastas que o Orchbee pode alterar aqui',
	'fileExplorer.mutationFailure.readOnly': 'é somente leitura',
	'fileExplorer.mutationFailure.replacesItsFolder': 'substituiria a pasta em que está',
	'fileExplorer.mutationFailure.timeout': 'a máquina demorou demais para responder',
	'fileExplorer.mutationFailure.tooManyFiles': 'há arquivos demais',
	'fileExplorer.mutationFailure.trash': 'a lixeira não o aceitou',
	'fileExplorer.name.empty': 'É necessário fornecer um nome de arquivo ou pasta.',
	'fileExplorer.name.exists':
		'Já existe um arquivo ou pasta <b>{name}</b> neste local. Escolha um nome diferente.',
	'fileExplorer.name.invalid':
		'O nome <b>{name}</b> não é válido como nome de arquivo ou pasta. Escolha um nome diferente.',
	'fileExplorer.name.slash': 'Um nome de arquivo ou pasta não pode começar com barra.',
	'fileExplorer.name.whitespace':
		'Espaço em branco no início ou no fim do nome do arquivo ou pasta.',
	'fileExplorer.nameInput.label':
		'Digite o nome do arquivo. Pressione Enter para confirmar ou Escape para cancelar.',
	'fileExplorer.paste.ancestor': 'O arquivo a ser colado é um ancestral da pasta de destino',
	'fileExplorer.paste.confirm': 'Colar',
	'fileExplorer.paste.failed': 'Não foi possível colar “{name}” ({reason})',
	'fileExplorer.paste.question':
		'{count, plural, =1 {Tem certeza de que deseja colar “{name}”?} other {Tem certeza de que deseja colar os # itens a seguir?}}',
	'fileExplorer.progress.copying':
		'{shape, select, folders {Copiando {count} pastas} files {Copiando {count} arquivos} other {Copiando {count} arquivos e pastas}}',
	'fileExplorer.progress.downloading': 'Baixando {name}',
	'fileExplorer.progress.importing':
		'{count, plural, =1 {Copiando {name}} other {Copiando # recursos}}',
	'fileExplorer.progress.label': 'Carregando pastas',
	'fileExplorer.progress.moving':
		'{shape, select, folders {Movendo {count} pastas} files {Movendo {count} arquivos} other {Movendo {count} arquivos e pastas}}',
	'fileExplorer.progress.pasting':
		'{count, plural, =1 {Copiando {name}} other {Copiando # arquivos}}',
	'fileExplorer.question.cancel': 'Cancelar',
	'fileExplorer.question.doNotAskAgain': 'Não perguntar novamente',
	'fileExplorer.question.irreversible': 'Esta ação é irreversível!',
	'fileExplorer.question.moreFiles':
		'{count, plural, =1 {…mais 1 arquivo não mostrado} other {…mais # arquivos não mostrados}}',
	'fileExplorer.readFailure.disconnected': 'a máquina está desconectada',
	'fileExplorer.readFailure.failed': 'ocorreu um erro inesperado',
	'fileExplorer.readFailure.notDirectory': 'não é uma pasta',
	'fileExplorer.readFailure.notFound': 'não existe',
	'fileExplorer.readFailure.permissionDenied': 'permissão negada',
	'fileExplorer.readFailure.timeout': 'a pasta demorou demais para responder',
	'fileExplorer.readFailure.unavailable': 'os arquivos desta máquina não estão disponíveis',
	'fileExplorer.readFailure.unsupportedLocation': 'este tipo de local não tem suporte',
	'fileExplorer.redo.failed': 'Não foi possível refazer “{label}” ({reason})',
	'fileExplorer.rename.failed': 'Não foi possível renomear “{name}” ({reason})',
	'fileExplorer.replace.confirm': 'Substituir',
	'fileExplorer.replace.question':
		'{count, plural, =1 {Já existe um arquivo ou pasta com o nome “{name}” na pasta de destino. Deseja substituí-lo?} other {Os # arquivos e/ou pastas a seguir já existem na pasta de destino. Deseja substituí-los?}}',
	'fileExplorer.root.unresolved':
		'Não foi possível resolver a pasta do espaço de trabalho ({reason})',
	'fileExplorer.running.download': 'Baixar {name}',
	'fileExplorer.section.folders': 'Pastas',
	'fileExplorer.section.label': 'Seção do Explorador: {name}',
	'fileExplorer.tree.label': 'Explorador de Arquivos',
	'fileExplorer.undo.copy':
		'{shape, select, one {Copiar {name}} folders {Copiar {count} pastas} files {Copiar {count} arquivos} other {Copiar {count} arquivos e pastas}}',
	'fileExplorer.undo.create': 'Criar {name}',
	'fileExplorer.undo.delete': '{count, plural, =1 {Excluir {name}} other {Excluir # arquivos}}',
	'fileExplorer.undo.failed': 'Não foi possível desfazer “{label}” ({reason})',
	'fileExplorer.undo.import': '{count, plural, =1 {Importar {name}} other {Importar # recursos}}',
	'fileExplorer.undo.move': '{count, plural, =1 {Mover {name}} other {Mover # arquivos}}',
	'fileExplorer.undo.moveItems':
		'{shape, select, one {Mover {name}} folders {Mover {count} pastas} files {Mover {count} arquivos} other {Mover {count} arquivos e pastas}}',
	'fileExplorer.undo.no': 'Não',
	'fileExplorer.undo.paste': '{count, plural, =1 {Colar {name}} other {Colar # arquivos}}',
	'fileExplorer.undo.question': 'Deseja desfazer “{label}”?',
	'fileExplorer.undo.rename': 'Renomear {from} para {to}',
	'fileExplorer.undo.yes': 'Sim',
} as const satisfies Readonly<Partial<Record<FileExplorerMessageId, string>>>;

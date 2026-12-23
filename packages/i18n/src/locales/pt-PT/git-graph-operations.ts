import type { GitGraphOperationsMessageId } from '../en-US';

export const ptPTGitGraphOperationsMessages = {
	'gitGraphOperations.abort.submit':
		'{operation, select, merge {Abortar integração} rebase {Abortar rebase} pick {Abortar cherry-pick} other {Abortar reversão}}',
	'gitGraphOperations.abort.summary':
		'Tudo volta ao estado anterior ao início. Os conflitos já resolvidos perdem-se.',
	'gitGraphOperations.abort.title':
		'{operation, select, merge {Abortar a integração} rebase {Abortar o rebase} pick {Abortar o cherry-pick} other {Abortar a reversão}}',
	'gitGraphOperations.activity':
		'{act, select, delete {A eliminar ramos…} fetch {A fazer fetch…} merge {A integrar…} pick {A copiar commits…} pull {A fazer pull…} push {A fazer push…} rebase {A fazer rebase…} revert {A reverter alterações…} rewrite {A reescrever commits…} stash {A fazer stash…} switch {A mudar…} other {A trabalhar…}}',
	'gitGraphOperations.aside.conflicts':
		'{done, select, none {} other {{done} }}Surgiram conflitos ao voltar a aplicar as alterações sem commit. Decida o que fica; também estão num stash, pelo que nada se perde.',
	'gitGraphOperations.autostash.hint': 'São repostas logo a seguir.',
	'gitGraphOperations.autostash.label': 'Entretanto, pôr de lado as alterações sem commit',
	'gitGraphOperations.autostash.note':
		'Entretanto, as alterações sem commit são postas de lado e repostas logo a seguir.',
	'gitGraphOperations.banner.abort': 'Abortar…',
	'gitGraphOperations.banner.conflicts':
		'{count, plural, one {Tem de decidir o que fica em # ficheiro.} other {Tem de decidir o que fica em # ficheiros.}}',
	'gitGraphOperations.banner.continue': 'Continuar',
	'gitGraphOperations.banner.left':
		'{count, plural, one {Os conflitos em {files} ainda não estão resolvidos.} =2 {Os conflitos em {files} ainda não estão resolvidos.} other {Há conflitos por resolver em # ficheiros, entre eles {files}.}}',
	'gitGraphOperations.banner.open': 'Abrir conflitos',
	'gitGraphOperations.banner.plain':
		'{operation, select, merge {Há uma integração em curso} rebase {Há um rebase em curso} pick {Há um cherry-pick em curso} other {Há uma reversão em curso}}',
	'gitGraphOperations.banner.ready': 'Não falta decidir nada. Continue para concluir.',
	'gitGraphOperations.banner.rewriting': 'A reescrever commits de {branch}',
	'gitGraphOperations.banner.skip': 'Saltar este commit',
	'gitGraphOperations.banner.title':
		'{operation, select, merge {A integrar {name} em {branch}} rebase {A fazer rebase de {branch} sobre {name}} pick {A copiar {name} para {branch}} other {A reverter as alterações de {name}}}',
	'gitGraphOperations.blocked.along': 'Levar as alterações',
	'gitGraphOperations.blocked.alongDetail':
		'São postas de lado e repostas depois da mudança. Onde os dois lados divergirem, poderá ter de decidir.',
	'gitGraphOperations.blocked.leave': 'Deixá-las num stash',
	'gitGraphOperations.blocked.leaveDetail': 'Ficam no gráfico até serem aplicadas.',
	'gitGraphOperations.blocked.summary':
		'{count, plural, =0 {Mudar para {name} substituiria algumas delas.} one {Mudar para {name} substituiria as alterações neste ficheiro:} other {Mudar para {name} substituiria as alterações nestes # ficheiros:}}',
	'gitGraphOperations.blocked.title': 'As alterações sem commit impedem a mudança',
	'gitGraphOperations.branch.carries': 'As alterações sem commit acompanham a mudança.',
	'gitGraphOperations.branch.submit': 'Criar ramo',
	'gitGraphOperations.branch.switch': 'Mudar para o novo ramo',
	'gitGraphOperations.branch.title': 'Criar um ramo a partir de {name}',
	'gitGraphOperations.category': 'Gráfico do Git',
	'gitGraphOperations.clean.all': 'Todos os {count} ramos',
	'gitGraphOperations.clean.content': 'As alterações estão em {name}',
	'gitGraphOperations.clean.done':
		'{count, plural, one {Ramo {name} eliminado.} other {# ramos eliminados.}}',
	'gitGraphOperations.clean.fetch': 'Fazer fetch primeiro',
	'gitGraphOperations.clean.gone':
		'O ramo remoto já não existe; {count, plural, one {# commit está só aqui} other {# commits estão só aqui}}',
	'gitGraphOperations.clean.held': 'Outros ramos têm tudo o que este tem',
	'gitGraphOperations.clean.kept': 'Não está em {main}, mas está tudo em {name}',
	'gitGraphOperations.clean.list': 'Ramos a eliminar',
	'gitGraphOperations.clean.lost':
		'{count, plural, one {Perde-se {name}} other {Perdem-se # commits, o mais recente é {name}}}',
	'gitGraphOperations.clean.merged': 'Está tudo em {name}',
	'gitGraphOperations.clean.only':
		'{count, plural, one {# commit está só aqui} other {# commits estão só aqui}}',
	'gitGraphOperations.clean.reading': 'A comparar com {name}…',
	'gitGraphOperations.clean.submit':
		'{count, plural, =0 {Eliminar ramos} one {Eliminar # ramo} other {Eliminar # ramos}}',
	'gitGraphOperations.clean.submitLost':
		'Eliminar {count, plural, one {# ramo} other {# ramos}} e {lost, plural, one {# commit} other {# commits}}',
	'gitGraphOperations.clean.summary': 'Os ramos já integrados ficam assinalados automaticamente.',
	'gitGraphOperations.clean.title': 'Limpar ramos',
	'gitGraphOperations.combine.done': '{count} commits combinados num só.',
	'gitGraphOperations.combine.message': 'Mensagem do novo commit',
	'gitGraphOperations.combine.submit': 'Combinar',
	'gitGraphOperations.combine.title': 'Combinar {count} commits num só',
	'gitGraphOperations.commit.name': '«{subject}»',
	'gitGraphOperations.commit.several': '{count, plural, one {# commit} other {# commits}}',
	'gitGraphOperations.commit.stagedHint':
		'As alterações ficam no Controlo de Código-Fonte para fazer commit.',
	'gitGraphOperations.commit.straightAway': 'Fazer commit de imediato',
	'gitGraphOperations.delete.content':
		'As alterações já estão em {main}, como depois de um squash merge, pelo que nada do que este ramo fez se perde.',
	'gitGraphOperations.delete.done': 'Eliminado: {name}.',
	'gitGraphOperations.delete.held': 'Todos os commits deste ramo estão noutros ramos.',
	'gitGraphOperations.delete.lost':
		'{count, plural, one {Este commit não está em nenhum outro ramo e perder-se-ia:} other {Estes # commits não estão em nenhum outro ramo e perder-se-iam:}}',
	'gitGraphOperations.delete.merged': 'Todos os commits deste ramo estão em {other}.',
	'gitGraphOperations.delete.remote': 'Eliminar também {upstream}',
	'gitGraphOperations.delete.remoteHint': 'Todas as outras pessoas que o usam também o perdem.',
	'gitGraphOperations.delete.submit': 'Eliminar ramo',
	'gitGraphOperations.delete.title': 'Eliminar {name}',
	'gitGraphOperations.dialog.cancel': 'Cancelar',
	'gitGraphOperations.dialog.changed':
		'Está agora no ramo {branch}, por isso isto já não se aplica. Feche e comece de novo.',
	'gitGraphOperations.dialog.changedDetached':
		'Agora não está em nenhum ramo, por isso isto já não se aplica. Feche e comece de novo.',
	'gitGraphOperations.dialog.close': 'Fechar',
	'gitGraphOperations.dialog.command': 'Comando do Git',
	'gitGraphOperations.dialog.commits': 'Commits',
	'gitGraphOperations.dialog.copied': 'Copiado',
	'gitGraphOperations.dialog.copyCommand': 'Copiar comando',
	'gitGraphOperations.dialog.gone':
		'Aquilo a que isto se refere já não existe. Feche e volte a ver o gráfico.',
	'gitGraphOperations.dialog.how': 'Modo',
	'gitGraphOperations.dialog.label': '{label} (opcional)',
	'gitGraphOperations.dialog.message': 'Mensagem',
	'gitGraphOperations.dialog.more': '{count, plural, one {e mais #} other {e mais #}}',
	'gitGraphOperations.dialog.name': 'Nome',
	'gitGraphOperations.dialog.reading': 'A ler…',
	'gitGraphOperations.discard.both':
		'{count, plural, one {# ficheiro volta ao estado do último commit} other {# ficheiros voltam ao estado do último commit}}{news, plural, one {, e # ficheiro novo é eliminado:} other {, e # ficheiros novos são eliminados:}}',
	'gitGraphOperations.discard.changed':
		'{count, plural, one {# ficheiro volta ao estado do último commit:} other {# ficheiros voltam ao estado do último commit:}}',
	'gitGraphOperations.discard.done': 'Alterações descartadas.',
	'gitGraphOperations.discard.new':
		'{count, plural, one {# ficheiro novo é eliminado:} other {# ficheiros novos são eliminados:}}',
	'gitGraphOperations.discard.onlyNew':
		'Existem apenas ficheiros novos. Permanecem, a menos que também os elimine.',
	'gitGraphOperations.discard.submit': 'Descartar alterações',
	'gitGraphOperations.discard.title': 'Descartar todas as alterações sem commit',
	'gitGraphOperations.discard.unread':
		'Todos os ficheiros alterados voltam ao estado do último commit.',
	'gitGraphOperations.discard.untracked':
		'{count, plural, one {Eliminar também # ficheiro novo} other {Eliminar também # ficheiros novos}}',
	'gitGraphOperations.drop.back': 'Mover {name} de volta para {onto}…',
	'gitGraphOperations.drop.compare': 'Comparar {name} com {onto}',
	'gitGraphOperations.drop.forward': 'Avançar {name} até {onto}',
	'gitGraphOperations.drop.merge': 'Integrar {name} em {onto}…',
	'gitGraphOperations.drop.move': 'Mover {name} para {onto}…',
	'gitGraphOperations.drop.pick':
		'{count, plural, one {Copiar {name} para {onto}…} other {Copiar # commits para {onto}…}}',
	'gitGraphOperations.drop.pull':
		'Fazer pull de {name} para {onto}{asks, select, true {…} other {}}',
	'gitGraphOperations.drop.push':
		'Fazer push de {name} para {onto}{asks, select, true {…} other {}}',
	'gitGraphOperations.drop.rebase': 'Colocar {name} em cima de {onto}…',
	'gitGraphOperations.drop.update': 'Atualizar {onto} a partir de {name}',
	'gitGraphOperations.edit.action': 'O que acontece a {name}',
	'gitGraphOperations.edit.done':
		'{count, plural, one {# commit de {branch} editado.} other {# commits de {branch} editados.}}',
	'gitGraphOperations.edit.drop': 'Remover',
	'gitGraphOperations.edit.fixup': 'Combinar, sem a mensagem',
	'gitGraphOperations.edit.keep': 'Manter',
	'gitGraphOperations.edit.move': 'Mover {name} ou arrastar',
	'gitGraphOperations.edit.noneBelow': 'Não há nada por baixo com que o combinar.',
	'gitGraphOperations.edit.noneLeft': 'Tem de ficar pelo menos um commit.',
	'gitGraphOperations.edit.reword': 'Alterar mensagem',
	'gitGraphOperations.edit.squash': 'Combinar com o de baixo',
	'gitGraphOperations.edit.submit': 'Aplicar',
	'gitGraphOperations.edit.summary':
		'O mais recente está no topo. Arraste os commits para mudar a ordem.',
	'gitGraphOperations.edit.title':
		'{count, plural, one {Editar o último commit} other {Editar os últimos # commits}} de {branch}',
	'gitGraphOperations.failure.behind': '{upstream} tem commits que ainda não estão aqui.',
	'gitGraphOperations.failure.copy': 'Não foi possível copiar.',
	'gitGraphOperations.failure.dirty':
		'{count, plural, =0 {As alterações sem commit impedem a operação.} one {As alterações sem commit em {files} impedem a operação.} =2 {As alterações sem commit em {files} impedem a operação.} other {As alterações sem commit em # ficheiros, entre eles {files}, impedem a operação.}}',
	'gitGraphOperations.failure.long':
		'É demasiado para uma só vez. Encurte o texto ou escolha menos commits e tente novamente.',
	'gitGraphOperations.failure.nothingToCopy':
		'{branch} já tem estas alterações, por isso nada foi adicionado.',
	'gitGraphOperations.failure.nothingToUndo':
		'{branch} já não tem estas alterações, por isso não havia nada a reverter.',
	'gitGraphOperations.failure.noUpstream':
		'{gone, select, true {O ramo remoto que {branch} seguia já não existe.} other {{branch} ainda não segue nenhum ramo remoto.}}',
	'gitGraphOperations.failure.operation':
		'Há uma integração ou um rebase ainda em curso. Conclua ou aborte primeiro.',
	'gitGraphOperations.failure.own':
		'{branch} tem commits próprios, por isso não pode simplesmente avançar. Em vez disso, mude para ele e faça pull.',
	'gitGraphOperations.failure.remoteMoved':
		'O remoto mudou desde o último fetch, por isso não foi feito o push.',
	'gitGraphOperations.failure.stale':
		'Entretanto, algo mudou no repositório, por isso nada foi alterado. Consulte o gráfico e tente novamente.',
	'gitGraphOperations.kept.all':
		'{count, plural, one {Continua em {name}.} other {Continuam em {name}.}}',
	'gitGraphOperations.kept.lost':
		'{count, plural, one {Não está em nenhum outro ramo. Pode recuperá-lo com «Desfazer» e, mais tarde, em «Posições anteriores de {branch}».} other {Não estão em nenhum outro ramo. Pode recuperá-los com «Desfazer» e, mais tarde, em «Posições anteriores de {branch}».}}',
	'gitGraphOperations.kept.others':
		'{count, plural, one {Continua noutro ramo.} other {Continuam noutros ramos.}}',
	'gitGraphOperations.kept.some':
		'{lost, plural, one {{name} não está em nenhum outro ramo. Pode recuperá-lo com «Desfazer» e, mais tarde, em «Posições anteriores de {branch}».} other {# deles não estão em nenhum outro ramo. Pode recuperá-los com «Desfazer» e, mais tarde, em «Posições anteriores de {branch}».}}',
	'gitGraphOperations.look.branch': 'Continuar a trabalhar a partir daqui',
	'gitGraphOperations.look.branchDetail': 'Cria um ramo neste commit e muda para ele.',
	'gitGraphOperations.look.branchSubmit': 'Criar e mudar',
	'gitGraphOperations.look.only': 'Apenas explorar',
	'gitGraphOperations.look.onlyDetail':
		'Os ficheiros ficam como estavam neste commit. Os commits feitos aqui não pertencem a nenhum ramo e perdem-se facilmente.',
	'gitGraphOperations.look.submit': 'Mudar',
	'gitGraphOperations.look.title': 'Mudar para {name}',
	'gitGraphOperations.menu.branchFrom': 'Criar ramo a partir de {name}…',
	'gitGraphOperations.menu.branchHere': 'Criar ramo aqui…',
	'gitGraphOperations.menu.change': 'Editar este commit',
	'gitGraphOperations.menu.clean': 'Limpar ramos…',
	'gitGraphOperations.menu.combine': 'Combinar com o commit abaixo…',
	'gitGraphOperations.menu.combineMany': 'Combinar {count} commits num só…',
	'gitGraphOperations.menu.commit': 'Fazer commit no Controlo de Código-Fonte',
	'gitGraphOperations.menu.compareFiles': 'Comparar com os ficheiros atuais',
	'gitGraphOperations.menu.compareTwo': 'Comparar estes dois',
	'gitGraphOperations.menu.compareWith': 'Comparar com {branch}',
	'gitGraphOperations.menu.copy': 'Copiar',
	'gitGraphOperations.menu.copyHash': '{count, plural, one {Copiar hash} other {Copiar # hashes}}',
	'gitGraphOperations.menu.copyLink': 'Copiar ligação',
	'gitGraphOperations.menu.copyMessage': 'Copiar mensagem',
	'gitGraphOperations.menu.copyName': 'Copiar nome',
	'gitGraphOperations.menu.copyPath': 'Copiar caminho',
	'gitGraphOperations.menu.delete': 'Eliminar…',
	'gitGraphOperations.menu.deleteRemote': 'Eliminar em {remote}…',
	'gitGraphOperations.menu.deleteStash': 'Eliminar stash',
	'gitGraphOperations.menu.discard': 'Descartar todas as alterações…',
	'gitGraphOperations.menu.edit': 'Editar commits até aqui…',
	'gitGraphOperations.menu.fetch': 'Fazer fetch',
	'gitGraphOperations.menu.look': 'Mudar para este commit…',
	'gitGraphOperations.menu.lookAt': 'Mudar para {name}…',
	'gitGraphOperations.menu.merge': 'Integrar em {branch}…',
	'gitGraphOperations.menu.moveBack': 'Mover {branch} de volta para aqui…',
	'gitGraphOperations.menu.moveHere': 'Mover {branch} para aqui…',
	'gitGraphOperations.menu.moveOther': 'Mover outro ramo para aqui…',
	'gitGraphOperations.menu.pick': 'Copiar para {branch}…',
	'gitGraphOperations.menu.pickCurrent': 'Copiar para o ramo atual',
	'gitGraphOperations.menu.pickMany': 'Copiar {count} commits para {branch}…',
	'gitGraphOperations.menu.positions': 'Posições anteriores de {branch}…',
	'gitGraphOperations.menu.prune': 'Remover ramos remotos extintos',
	'gitGraphOperations.menu.publish': 'Publicar…',
	'gitGraphOperations.menu.pull': 'Fazer pull',
	'gitGraphOperations.menu.push': 'Fazer push',
	'gitGraphOperations.menu.pushTag': 'Fazer push para {remote}',
	'gitGraphOperations.menu.pushUpTo':
		'{count, plural, =0 {Fazer push até aqui} one {Fazer push de # commit até aqui} other {Fazer push de # commits até aqui}}',
	'gitGraphOperations.menu.rebase': 'Colocar {branch} em cima deste…',
	'gitGraphOperations.menu.remove':
		'{count, plural, one {Remover de {branch}…} other {Remover # commits de {branch}…}}',
	'gitGraphOperations.menu.rename': 'Mudar o nome…',
	'gitGraphOperations.menu.revert':
		'{count, plural, one {Reverter as alterações…} other {Reverter as alterações de # commits…}}',
	'gitGraphOperations.menu.reword': 'Alterar a mensagem…',
	'gitGraphOperations.menu.showWorkspace': 'Ir para {workspace}',
	'gitGraphOperations.menu.stash': 'Fazer stash das alterações…',
	'gitGraphOperations.menu.stashApply': 'Aplicar e manter o stash',
	'gitGraphOperations.menu.stashBranch': 'Criar ramo a partir do stash…',
	'gitGraphOperations.menu.stashPop': 'Aplicar e eliminar o stash',
	'gitGraphOperations.menu.switch': 'Mudar para {name}',
	'gitGraphOperations.menu.tagHere': 'Criar etiqueta aqui…',
	'gitGraphOperations.menu.takeBack': 'Anular o último commit…',
	'gitGraphOperations.menu.update': 'Atualizar a partir de {upstream}',
	'gitGraphOperations.menu.upstream': 'Escolher o ramo a seguir…',
	'gitGraphOperations.menu.web': 'Abrir no {site}',
	'gitGraphOperations.merge.always': 'Criar sempre um commit de integração',
	'gitGraphOperations.merge.alwaysHint':
		'O histórico mostra assim que estes commits vieram de um ramo próprio.',
	'gitGraphOperations.merge.done': 'Integração de {name} em {branch} concluída.',
	'gitGraphOperations.merge.forward':
		'Desde então, {branch} não teve commits próprios, por isso limita-se a avançar até {name} (fast-forward).',
	'gitGraphOperations.merge.message': 'Mensagem do novo commit',
	'gitGraphOperations.merge.submit': 'Integrar',
	'gitGraphOperations.merge.summary':
		'{count, plural, one {Traz # commit para {branch}.} other {Traz # commits para {branch}.}}',
	'gitGraphOperations.merge.title': 'Integrar {name} em {branch}',
	'gitGraphOperations.merge.wayMerge': 'Integrar',
	'gitGraphOperations.merge.wayMergeDetail':
		'Mantém todos os commits e junta as duas linhas no histórico.',
	'gitGraphOperations.merge.waySquash': 'Como um único commit',
	'gitGraphOperations.merge.waySquashDetail':
		'{branch} recebe todas as alterações num único commit novo. O Git não vai registar a integração de {name}.',
	'gitGraphOperations.merge.wayStage': 'Integrar sem fazer o commit',
	'gitGraphOperations.merge.wayStageDetail':
		'As alterações ficam no Controlo de Código-Fonte para as verificar e fazer commit.',
	'gitGraphOperations.message.empty': 'Introduzir uma mensagem.',
	'gitGraphOperations.message.long': 'Esta mensagem é demasiado longa.',
	'gitGraphOperations.message.longTogether': 'Em conjunto, estas mensagens são demasiado longas.',
	'gitGraphOperations.move.branch': 'Ramo',
	'gitGraphOperations.move.done': '{branch} está agora em {name}.',
	'gitGraphOperations.move.submit': 'Mover ramo',
	'gitGraphOperations.move.title': 'Mover um ramo para {name}',
	'gitGraphOperations.name.becomes': 'O nome será {name}.',
	'gitGraphOperations.name.beside': '{other} já existe e o Git não pode manter os dois nomes.',
	'gitGraphOperations.name.empty': 'Introduzir um nome.',
	'gitGraphOperations.name.exists': '{name} já existe.',
	'gitGraphOperations.pick.done':
		'{count, plural, one {Commit {name} copiado para {branch}.} other {# commits copiados para {branch}.}}',
	'gitGraphOperations.pick.origin': 'Indicar o commit original na mensagem',
	'gitGraphOperations.pick.pause':
		'Se algum deles tiver conflitos, a cópia é interrompida aí e aguarda a sua decisão.',
	'gitGraphOperations.pick.side': 'Este é um commit de integração. Que alterações copiar?',
	'gitGraphOperations.pick.submit': '{count, plural, one {Copiar commit} other {Copiar # commits}}',
	'gitGraphOperations.pick.summary':
		'{count, plural, one {{branch} recebe um novo commit com as mesmas alterações. O original fica onde está.} other {{branch} recebe # novos commits com as mesmas alterações, começando pelo mais antigo. Os originais ficam onde estão.}}',
	'gitGraphOperations.pick.title':
		'{count, plural, one {Copiar {name} para {branch}} other {Copiar # commits para {branch}}}',
	'gitGraphOperations.position.amend': 'Último commit alterado',
	'gitGraphOperations.position.commit': 'Commit feito',
	'gitGraphOperations.position.create': 'Ramo criado',
	'gitGraphOperations.position.fetch': 'Atualizado a partir do ramo remoto',
	'gitGraphOperations.position.merge': 'Integração de {name}',
	'gitGraphOperations.position.now': 'Agora',
	'gitGraphOperations.position.pick': 'Commit copiado',
	'gitGraphOperations.position.pull': 'Pull feito',
	'gitGraphOperations.position.rebase': 'Rebase feito',
	'gitGraphOperations.position.rename': 'Nome do ramo alterado',
	'gitGraphOperations.position.reset': 'Ramo movido',
	'gitGraphOperations.position.revert': 'Commit revertido',
	'gitGraphOperations.positions.back': 'Mover {branch} de volta',
	'gitGraphOperations.positions.branchName': 'Nome do novo ramo',
	'gitGraphOperations.positions.empty': 'O Git não guardou registo das posições de {branch}.',
	'gitGraphOperations.positions.field': 'Posições, a mais recente primeiro',
	'gitGraphOperations.positions.gone': 'Entretanto, o Git removeu este commit.',
	'gitGraphOperations.positions.submit': 'Criar ramo aí',
	'gitGraphOperations.positions.summary':
		'Todos os sítios onde {branch} esteve, incluindo o que um reset ou um rebase retiraram. Escolha o que pretende recuperar.',
	'gitGraphOperations.positions.title': 'Posições anteriores de {branch}',
	'gitGraphOperations.preview.busy': 'A procurar conflitos…',
	'gitGraphOperations.preview.clean': 'Sem conflitos.',
	'gitGraphOperations.preview.conflicts':
		'{count, plural, one {# ficheiro tem conflitos. Depois de iniciar, terá de decidir o que fica:} other {# ficheiros têm conflitos. Depois de iniciar, terá de decidir o que fica:}}',
	'gitGraphOperations.preview.failed': 'Não foi possível procurar conflitos.',
	'gitGraphOperations.preview.probably':
		'{count, plural, one {# ficheiro deverá ter conflitos:} other {# ficheiros deverão ter conflitos:}}',
	'gitGraphOperations.preview.probablyClean': 'É improvável haver conflitos.',
	'gitGraphOperations.preview.unsupported':
		'O Git desta máquina é demasiado antigo para procurar conflitos antecipadamente.',
	'gitGraphOperations.publish.adds':
		'{name} já existe. Os seus commits são acrescentados a esse ramo.',
	'gitGraphOperations.publish.name': 'Nome em {remote}',
	'gitGraphOperations.publish.other': '{name} já existe e tem outros commits.',
	'gitGraphOperations.publish.remote': 'Remoto',
	'gitGraphOperations.publish.submit': 'Publicar',
	'gitGraphOperations.publish.summary':
		'Cria o ramo no remoto. A partir daí, {branch} passa a segui-lo.',
	'gitGraphOperations.publish.title': 'Publicar {branch}',
	'gitGraphOperations.pull.brought': 'De {upstream}',
	'gitGraphOperations.pull.done': 'Pull de {upstream} para {branch} concluído.',
	'gitGraphOperations.pull.mergeDetail':
		'Mantém todos os commits como estão e junta as duas linhas com um commit de integração.',
	'gitGraphOperations.pull.rebase': 'Colocar os meus commits em cima',
	'gitGraphOperations.pull.rebaseDetail':
		'{count, plural, =0 {{branch} só tem integrações próprias, por isso limita-se a avançar até {upstream}.} one {O seu commit é refeito depois dos de {upstream}, pelo que o histórico continua numa só linha.} other {Os seus # commits são refeitos depois dos de {upstream}, pelo que o histórico continua numa só linha.}}',
	'gitGraphOperations.pull.submit': 'Fazer pull',
	'gitGraphOperations.pull.summary':
		'{count, plural, one {# commit vem} other {# commits vêm}} de {upstream} e {own, plural, one {# está só aqui} other {# estão só aqui}}.',
	'gitGraphOperations.pull.title': 'Fazer pull de {upstream} para {branch}',
	'gitGraphOperations.push.force': 'Forçar push',
	'gitGraphOperations.push.forced': '{upstream} é agora igual a {branch}.',
	'gitGraphOperations.push.nothing': 'Já está tudo em {upstream}.',
	'gitGraphOperations.push.pull': 'Fazer pull',
	'gitGraphOperations.push.pullAnyway': 'Fazer pull mesmo assim',
	'gitGraphOperations.push.pullFirst': 'Fazer pull primeiro',
	'gitGraphOperations.push.rewrittenSummary':
		'Alterou commits depois de lhes fazer push. Um pull traz de volta os antigos a par dos novos; um push forçado substitui-os, o que afeta quem usa {upstream}.',
	'gitGraphOperations.push.rewrittenTitle': '{upstream} ainda tem a versão antiga dos seus commits',
	'gitGraphOperations.push.summary':
		'{count, plural, one {Faça pull primeiro para o manter. Um push forçado elimina-o para todos os que usam {upstream}.} other {Faça pull primeiro para os manter. Um push forçado elimina-os para todos os que usam {upstream}.}}',
	'gitGraphOperations.push.switchFirst': 'Mudar para {branch}',
	'gitGraphOperations.push.switchSummary':
		'{count, plural, one {Mude para {branch} e faça pull para o manter. Um push forçado elimina-o para todos os que usam {upstream}.} other {Mude para {branch} e faça pull para os manter. Um push forçado elimina-os para todos os que usam {upstream}.}}',
	'gitGraphOperations.push.title':
		'{count, plural, one {{upstream} tem um commit que {branch} não tem} other {{upstream} tem # commits que {branch} não tem}}',
	'gitGraphOperations.rebase.done': '{branch} está agora em cima de {name}.',
	'gitGraphOperations.rebase.forward':
		'{branch} não tem commits próprios, por isso limita-se a avançar até {name}.',
	'gitGraphOperations.rebase.merges':
		'{count, plural, one {# commit de integração desaparece. O que trouxe permanece, como commits normais.} other {# commits de integração desaparecem. O que trouxeram permanece, como commits normais.}}',
	'gitGraphOperations.rebase.submit': 'Fazer rebase',
	'gitGraphOperations.rebase.summary':
		'{count, plural, one {O commit que só {branch} tem é refeito depois de {name}, pelo que o histórico continua numa só linha.} other {Os # commits que só {branch} tem são refeitos depois de {name}, pelo que o histórico continua numa só linha.}}',
	'gitGraphOperations.rebase.title': 'Colocar {branch} em cima de {name}',
	'gitGraphOperations.reference.name': '{name}',
	'gitGraphOperations.refused.apart': 'Não são consecutivos',
	'gitGraphOperations.refused.away': 'Sem ligação',
	'gitGraphOperations.refused.busy': 'Git ocupado',
	'gitGraphOperations.refused.changes': 'Sem alterações pendentes',
	'gitGraphOperations.refused.closed': 'Repositório não aberto',
	'gitGraphOperations.refused.current': 'Mudar de ramo primeiro',
	'gitGraphOperations.refused.detached': 'Não está num ramo',
	'gitGraphOperations.refused.elsewhere': 'Não está em {branch}',
	'gitGraphOperations.refused.first': 'É o primeiro commit',
	'gitGraphOperations.refused.has': 'Já está em {branch}',
	'gitGraphOperations.refused.long': 'Demasiados commits',
	'gitGraphOperations.refused.main': 'É o ramo principal',
	'gitGraphOperations.refused.merge': 'Há uma integração pelo meio',
	'gitGraphOperations.refused.mergeItself': 'É um commit de integração',
	'gitGraphOperations.refused.noBranch': 'Sem outro ramo',
	'gitGraphOperations.refused.noRemote': 'Sem remoto',
	'gitGraphOperations.refused.nothing': 'Nada para limpar',
	'gitGraphOperations.refused.operation':
		'{operation, select, merge {Concluir primeiro a integração} rebase {Concluir primeiro o rebase} pick {Concluir primeiro o cherry-pick} other {Concluir primeiro a reversão}}',
	'gitGraphOperations.refused.own': 'Tem commits próprios',
	'gitGraphOperations.refused.pullFirst': 'Fazer pull primeiro',
	'gitGraphOperations.refused.sentence': '{reason}.',
	'gitGraphOperations.refused.switchFirst': 'Mudar primeiro para {branch}',
	'gitGraphOperations.refused.unpushed': 'Ainda sem push',
	'gitGraphOperations.refused.unread': 'Histórico não lido até aqui',
	'gitGraphOperations.refused.upToDate': 'Atualizado',
	'gitGraphOperations.refused.worktree': 'Aberto em {place}',
	'gitGraphOperations.remove.done':
		'{count, plural, one {Commit {name} removido de {branch}.} other {# commits removidos de {branch}.}}',
	'gitGraphOperations.remove.submit':
		'{count, plural, one {Remover commit} other {Remover # commits}}',
	'gitGraphOperations.remove.summary':
		'{count, plural, one {O que ele alterou também desaparece dos ficheiros.} other {O que eles alteraram também desaparece dos ficheiros.}}',
	'gitGraphOperations.remove.title':
		'{count, plural, one {Remover {name} de {branch}} other {Remover # commits de {branch}}}',
	'gitGraphOperations.rename.keeps': '{upstream} mantém o nome.',
	'gitGraphOperations.rename.submit': 'Mudar o nome',
	'gitGraphOperations.rename.title': 'Mudar o nome de {branch}',
	'gitGraphOperations.reset.back': 'Mover {branch} de volta para {name}',
	'gitGraphOperations.reset.backDone': '{branch} está de volta a {name}.',
	'gitGraphOperations.reset.comes':
		'{count, plural, one {{branch} recebe # commit que não tinha.} other {{branch} recebe # commits que não tinha.}}',
	'gitGraphOperations.reset.files': 'O que acontece aos ficheiros',
	'gitGraphOperations.reset.hard': 'Descartar todas as alterações',
	'gitGraphOperations.reset.hardDetail':
		'Os ficheiros ficam como estão em {name}. As alterações sem commit perdem-se definitivamente.',
	'gitGraphOperations.reset.hardLoses':
		'{count, plural, one {# ficheiro tem alterações sem commit que não podem ser recuperadas:} other {# ficheiros têm alterações sem commit que não podem ser recuperadas:}}',
	'gitGraphOperations.reset.keep': 'Atualizar também os ficheiros',
	'gitGraphOperations.reset.keepDetail': 'Ficam como estão em {name}.',
	'gitGraphOperations.reset.keepDetailStays':
		'Ficam como estão em {name}. As alterações sem commit mantêm-se.',
	'gitGraphOperations.reset.leaves':
		'{count, plural, one {Este commit sai de {branch}:} other {Estes # commits saem de {branch}:}}',
	'gitGraphOperations.reset.mixed': 'Manter todas as alterações',
	'gitGraphOperations.reset.mixedDetail':
		'Os ficheiros ficam exatamente como estão. O que for diferente passa a aparecer como alterações sem commit.',
	'gitGraphOperations.reset.soft': 'Manter todas as alterações, prontas para commit',
	'gitGraphOperations.reset.softDetail':
		'O mesmo, mas com as alterações já preparadas, para poder fazer logo um novo commit.',
	'gitGraphOperations.reset.submit': '{back, select, true {Mover de volta} other {Mover ramo}}',
	'gitGraphOperations.reset.submitHard':
		'{back, select, true {Mover de volta e descartar} other {Mover e descartar}}',
	'gitGraphOperations.reset.takeBack': 'Anular {name}',
	'gitGraphOperations.reset.takeBackDone': 'Commit anulado: {name}.',
	'gitGraphOperations.reset.takeBackSubmit': 'Anular commit',
	'gitGraphOperations.reset.takeBackSubmitHard': 'Anular e descartar',
	'gitGraphOperations.reset.to': 'Mover {branch} para {name}',
	'gitGraphOperations.revert.done':
		'{count, plural, one {Alterações de {name} revertidas.} other {Alterações de # commits revertidas.}}',
	'gitGraphOperations.revert.pause':
		'Se algum deles tiver conflitos, a operação é interrompida aí e aguarda a sua decisão.',
	'gitGraphOperations.revert.side': 'Este é um commit de integração. Que alterações reverter?',
	'gitGraphOperations.revert.submit': 'Reverter alterações',
	'gitGraphOperations.revert.summary':
		'{count, plural, one {Adiciona um commit que as reverte. O commit original permanece no histórico, por isso é seguro mesmo que outros já o tenham recebido.} other {Adiciona # commits que as revertem, começando pelo mais recente. Os commits originais permanecem no histórico, por isso é seguro mesmo que outros já os tenham recebido.}}',
	'gitGraphOperations.revert.title':
		'{count, plural, one {Reverter as alterações de {name}} other {Reverter as alterações de # commits}}',
	'gitGraphOperations.reword.done': 'Mensagem alterada.',
	'gitGraphOperations.reword.submit': 'Alterar mensagem',
	'gitGraphOperations.reword.title': 'Alterar a mensagem de {name}',
	'gitGraphOperations.save.hint': 'O texto não guardado fica fora do stash.',
	'gitGraphOperations.save.label':
		'{count, plural, one {Guardar {name} primeiro} other {Guardar primeiro # ficheiros abertos}}',
	'gitGraphOperations.shared.copies':
		'{kind, select, one {Este commit já está em {remote}. Alterá-lo cria uma segunda versão, a par da que outros possam ter.} all {Estes commits já estão em {remote}. Alterá-los cria uma segunda versão, a par da que outros possam ter.} other {{count, plural, one {# destes commits já está} other {# destes commits já estão}} em {remote}. Alterá-los cria uma segunda versão, a par da que outros possam ter.}}',
	'gitGraphOperations.shared.local':
		'{branches, plural, one {{names} também tem} other {{names} também têm}} {kind, select, one {este commit} all {estes commits} other {alguns destes commits}} e {branches, plural, one {mantém} other {mantêm}} {kind, select, one {a versão antiga} other {as versões antigas}}, por isso ambas vão aparecer.',
	'gitGraphOperations.shared.others': '{count, plural, one {# outro ramo} other {# outros ramos}}',
	'gitGraphOperations.shared.rewrite':
		'{kind, select, one {Este commit já está em {remote}.} all {Estes commits já estão em {remote}.} other {{count, plural, one {# destes commits já está} other {# destes commits já estão}} em {remote}.}} {branch} vai precisar de um push forçado, o que afeta quem mais usa o ramo.',
	'gitGraphOperations.side.detail': 'Em comparação com {name}',
	'gitGraphOperations.side.label': 'O que {other} trouxe para {name}',
	'gitGraphOperations.stash.done': 'Stash {name} eliminado.',
	'gitGraphOperations.stash.submit': 'Fazer stash',
	'gitGraphOperations.stash.summary':
		'Os ficheiros voltam ao último commit. As alterações ficam guardadas num stash, visível no gráfico, até ser aplicado.',
	'gitGraphOperations.stash.title': 'Fazer stash das alterações',
	'gitGraphOperations.stash.untracked':
		'{count, plural, one {Incluir # ficheiro novo} other {Incluir # ficheiros novos}}',
	'gitGraphOperations.stashBranch.summary':
		'Começa no commit onde o stash foi criado, com as alterações do stash nos ficheiros. O stash é eliminado.',
	'gitGraphOperations.switch.behind':
		'{count, plural, one {{branch} está # commit atrás de {upstream}.} other {{branch} está # commits atrás de {upstream}.}}',
	'gitGraphOperations.switch.other':
		'Já existe outro ramo {name}, por isso este precisa de um nome diferente.',
	'gitGraphOperations.switch.update': 'Atualizar',
	'gitGraphOperations.tag.messageHint':
		'Com uma mensagem, a etiqueta também regista quem a criou e quando.',
	'gitGraphOperations.tag.push': 'Fazer também push para {remote}',
	'gitGraphOperations.tag.pushed': 'Push de {name} para {remote} concluído.',
	'gitGraphOperations.tag.submit': 'Criar etiqueta',
	'gitGraphOperations.tag.taken': '{remote} tem outra etiqueta chamada {name}.',
	'gitGraphOperations.tag.title': 'Criar uma etiqueta em {name}',
	'gitGraphOperations.tagDelete.done': 'Etiqueta {name} eliminada.',
	'gitGraphOperations.tagDelete.remote': 'Eliminar também em {remote}',
	'gitGraphOperations.tagDelete.submit': 'Eliminar etiqueta',
	'gitGraphOperations.tagDelete.title': 'Eliminar a etiqueta {name}',
	'gitGraphOperations.undo.asideSummary':
		'{branch} volta à posição anterior e as alterações sem commit voltam a ficar como estavam. Perde-se o que foi feito nos ficheiros desde então.',
	'gitGraphOperations.undo.asideTitle': 'Voltar ao estado anterior a esta alteração',
	'gitGraphOperations.undo.moved':
		'{branch} avançou entretanto, por isso já não é possível desfazer isto aqui. As posições anteriores continuam disponíveis.',
	'gitGraphOperations.undo.movedDetached':
		'Entretanto, mudou de ramo ou fez outros commits, por isso já não é possível desfazer isto aqui.',
	'gitGraphOperations.undo.positions': 'Posições anteriores…',
	'gitGraphOperations.undo.submit': 'Desfazer',
	'gitGraphOperations.upstream.field': 'Ramo remoto',
	'gitGraphOperations.upstream.none': 'Nenhum',
	'gitGraphOperations.upstream.submit': 'Guardar',
	'gitGraphOperations.upstream.summary': 'O pull e o push usam este ramo.',
	'gitGraphOperations.upstream.title': 'Escolher o ramo remoto que {branch} segue',
	'gitGraphOperations.web.title': 'Abrir na Web',
	'gitGraphOperations.word.checkout': 'checkout',
	'gitGraphOperations.word.detached': 'HEAD desanexado',
	'gitGraphOperations.word.drop': 'drop',
	'gitGraphOperations.word.forward': 'avanço rápido fast-forward',
	'gitGraphOperations.word.interactive': 'rebase interativo',
	'gitGraphOperations.word.merge': 'merge',
	'gitGraphOperations.word.pick': 'cherry-pick',
	'gitGraphOperations.word.pop': 'pop',
	'gitGraphOperations.word.prune': 'prune',
	'gitGraphOperations.word.rebase': 'rebase',
	'gitGraphOperations.word.reflog': 'reflog',
	'gitGraphOperations.word.reset': 'reposição reset',
	'gitGraphOperations.word.revert': 'reversão revert',
	'gitGraphOperations.word.squash': 'squash',
	'gitGraphOperations.word.stash': 'stash',
	'gitGraphOperations.word.upstream': 'upstream',
} as const satisfies Readonly<Partial<Record<GitGraphOperationsMessageId, string>>>;

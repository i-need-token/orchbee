import type { GitGraphOperationsMessageId } from '../en-US';

export const ptBRGitGraphOperationsMessages = {
	'gitGraphOperations.abort.submit':
		'{operation, select, merge {Anular mesclagem} rebase {Anular rebase} pick {Anular cherry-pick} other {Anular reversão}}',
	'gitGraphOperations.abort.summary':
		'Tudo volta a como estava antes de começar. Os conflitos já resolvidos são perdidos.',
	'gitGraphOperations.abort.title':
		'{operation, select, merge {Anular a mesclagem} rebase {Anular o rebase} pick {Anular o cherry-pick} other {Anular a reversão}}',
	'gitGraphOperations.activity':
		'{act, select, delete {Excluindo branches…} fetch {Fazendo fetch…} merge {Mesclando…} pick {Copiando commits…} pull {Fazendo pull…} push {Fazendo push…} rebase {Fazendo rebase…} revert {Desfazendo alterações…} rewrite {Reescrevendo commits…} stash {Fazendo stash…} switch {Mudando de branch…} other {Trabalhando…}}',
	'gitGraphOperations.aside.conflicts':
		'{done, select, none {} other {{done} }}Houve conflitos ao reaplicar suas alterações sem commit. Decida o que fica; elas também estão em um stash, então nada se perde.',
	'gitGraphOperations.autostash.hint': 'Elas voltam logo depois.',
	'gitGraphOperations.autostash.label': 'Guardar minhas alterações sem commit enquanto isso',
	'gitGraphOperations.autostash.note':
		'Suas alterações sem commit são guardadas enquanto isso e restauradas logo depois.',
	'gitGraphOperations.banner.abort': 'Anular…',
	'gitGraphOperations.banner.conflicts':
		'{count, plural, one {# arquivo precisa} other {# arquivos precisam}} que você decida o que fica.',
	'gitGraphOperations.banner.continue': 'Continuar',
	'gitGraphOperations.banner.left':
		'{count, plural, one {Os conflitos em {files} ainda não foram resolvidos.} =2 {Os conflitos em {files} ainda não foram resolvidos.} other {Os conflitos em # arquivos ainda não foram resolvidos, entre eles {files}.}}',
	'gitGraphOperations.banner.open': 'Abrir conflitos',
	'gitGraphOperations.banner.plain':
		'{operation, select, merge {Há uma mesclagem em andamento} rebase {Há um rebase em andamento} pick {Há um cherry-pick em andamento} other {Há uma reversão em andamento}}',
	'gitGraphOperations.banner.ready': 'Não há mais nada a decidir. Continue para concluir.',
	'gitGraphOperations.banner.rewriting': 'Reescrevendo commits de {branch}',
	'gitGraphOperations.banner.skip': 'Pular este commit',
	'gitGraphOperations.banner.title':
		'{operation, select, merge {Mesclando {name} em {branch}} rebase {Fazendo rebase de {branch} sobre {name}} pick {Copiando {name} para {branch}} other {Desfazendo as alterações de {name}}}',
	'gitGraphOperations.blocked.along': 'Levá-las junto',
	'gitGraphOperations.blocked.alongDetail':
		'Elas são guardadas e restauradas depois da troca. Onde os dois lados divergirem, talvez você precise decidir.',
	'gitGraphOperations.blocked.leave': 'Deixá-las em um stash',
	'gitGraphOperations.blocked.leaveDetail': 'Elas esperam no gráfico até você aplicá-las.',
	'gitGraphOperations.blocked.summary':
		'{count, plural, =0 {Mudar para {name} sobrescreveria algumas delas.} one {Mudar para {name} sobrescreveria suas alterações neste arquivo:} other {Mudar para {name} sobrescreveria suas alterações nestes # arquivos:}}',
	'gitGraphOperations.blocked.title': 'Suas alterações sem commit impedem a troca',
	'gitGraphOperations.branch.carries': 'Suas alterações sem commit vão junto.',
	'gitGraphOperations.branch.submit': 'Criar branch',
	'gitGraphOperations.branch.switch': 'Mudar para ele',
	'gitGraphOperations.branch.title': 'Criar um branch a partir de {name}',
	'gitGraphOperations.category': 'Gráfico do Git',
	'gitGraphOperations.clean.all': 'Todos os {count} branches',
	'gitGraphOperations.clean.content': 'As alterações dele estão em {name}',
	'gitGraphOperations.clean.done':
		'{count, plural, one {Excluído: {name}.} other {# branches excluídos.}}',
	'gitGraphOperations.clean.fetch': 'Fazer fetch antes',
	'gitGraphOperations.clean.gone':
		'O branch remoto dele não existe mais; {count, plural, one {# commit está} other {# commits estão}} só aqui',
	'gitGraphOperations.clean.held': 'Outros branches têm tudo o que há nele',
	'gitGraphOperations.clean.kept': 'Não está em {main}, mas está todo em {name}',
	'gitGraphOperations.clean.list': 'Branches a excluir',
	'gitGraphOperations.clean.lost':
		'Você perde {count, plural, one {{name}} other {# commits, o mais recente é {name}}}',
	'gitGraphOperations.clean.merged': 'Está todo em {name}',
	'gitGraphOperations.clean.only':
		'{count, plural, one {# commit está} other {# commits estão}} só aqui',
	'gitGraphOperations.clean.reading': 'Comparando com {name}…',
	'gitGraphOperations.clean.submit':
		'{count, plural, =0 {Excluir branches} one {Excluir # branch} other {Excluir # branches}}',
	'gitGraphOperations.clean.submitLost':
		'Excluir {count, plural, one {# branch} other {# branches}} e {lost, plural, one {# commit} other {# commits}}',
	'gitGraphOperations.clean.summary': 'Os branches já mesclados vêm marcados.',
	'gitGraphOperations.clean.title': 'Limpar branches',
	'gitGraphOperations.combine.done': '{count} commits combinados em um só.',
	'gitGraphOperations.combine.message': 'Mensagem do novo commit',
	'gitGraphOperations.combine.submit': 'Combinar',
	'gitGraphOperations.combine.title': 'Combinar {count} commits em um só',
	'gitGraphOperations.commit.name': '“{subject}”',
	'gitGraphOperations.commit.several': '{count, plural, one {# commit} other {# commits}}',
	'gitGraphOperations.commit.stagedHint':
		'As alterações ficam no Controle do Código-Fonte para você fazer o commit.',
	'gitGraphOperations.commit.straightAway': 'Fazer commit imediatamente',
	'gitGraphOperations.delete.content':
		'As alterações dele já estão em {main}, como após uma mesclagem com squash, então nada do que ele fez se perde.',
	'gitGraphOperations.delete.done': 'Excluído: {name}.',
	'gitGraphOperations.delete.held': 'Outros branches têm todos os commits dele.',
	'gitGraphOperations.delete.lost':
		'{count, plural, one {Este commit não está em nenhum outro branch e seria perdido:} other {Estes # commits não estão em nenhum outro branch e seriam perdidos:}}',
	'gitGraphOperations.delete.merged': 'Todos os commits dele estão em {other}.',
	'gitGraphOperations.delete.remote': 'Excluir também {upstream}',
	'gitGraphOperations.delete.remoteHint': 'Quem mais usa isso também perde o acesso.',
	'gitGraphOperations.delete.submit': 'Excluir branch',
	'gitGraphOperations.delete.title': 'Excluir {name}',
	'gitGraphOperations.dialog.cancel': 'Cancelar',
	'gitGraphOperations.dialog.changed':
		'Agora você está em {branch}, então isto não se aplica mais. Feche e comece de novo.',
	'gitGraphOperations.dialog.changedDetached':
		'Agora você não está em nenhum branch, então isto não se aplica mais. Feche e comece de novo.',
	'gitGraphOperations.dialog.close': 'Fechar',
	'gitGraphOperations.dialog.command': 'Comando do Git',
	'gitGraphOperations.dialog.commits': 'Commits',
	'gitGraphOperations.dialog.copied': 'Copiado',
	'gitGraphOperations.dialog.copyCommand': 'Copiar comando',
	'gitGraphOperations.dialog.gone':
		'O item em questão não existe mais. Feche e confira o gráfico novamente.',
	'gitGraphOperations.dialog.how': 'Como',
	'gitGraphOperations.dialog.label': '{label} (opcional)',
	'gitGraphOperations.dialog.message': 'Mensagem',
	'gitGraphOperations.dialog.more': '{count, plural, one {e mais #} other {e mais #}}',
	'gitGraphOperations.dialog.name': 'Nome',
	'gitGraphOperations.dialog.reading': 'Lendo…',
	'gitGraphOperations.discard.both':
		'{count, plural, one {# arquivo volta a como estava no último commit} other {# arquivos voltam a como estavam no último commit}}{news, plural, one {, e # arquivo novo é excluído:} other {, e # arquivos novos são excluídos:}}',
	'gitGraphOperations.discard.changed':
		'{count, plural, one {# arquivo volta a como estava no último commit:} other {# arquivos voltam a como estavam no último commit:}}',
	'gitGraphOperations.discard.done': 'Suas alterações foram descartadas.',
	'gitGraphOperations.discard.new':
		'{count, plural, one {# arquivo novo é excluído:} other {# arquivos novos são excluídos:}}',
	'gitGraphOperations.discard.onlyNew':
		'Há somente arquivos novos. Eles ficam, a menos que você também os exclua.',
	'gitGraphOperations.discard.submit': 'Descartar alterações',
	'gitGraphOperations.discard.title': 'Descartar todas as alterações sem commit',
	'gitGraphOperations.discard.unread':
		'Todos os arquivos alterados voltam a como estavam no último commit.',
	'gitGraphOperations.discard.untracked':
		'{count, plural, one {Excluir também # arquivo novo} other {Excluir também # arquivos novos}}',
	'gitGraphOperations.drop.back': 'Mover {name} de volta para {onto}…',
	'gitGraphOperations.drop.compare': 'Comparar {name} com {onto}',
	'gitGraphOperations.drop.forward': 'Avançar {name} até {onto}',
	'gitGraphOperations.drop.merge': 'Mesclar {name} em {onto}…',
	'gitGraphOperations.drop.move': 'Mover {name} para {onto}…',
	'gitGraphOperations.drop.pick':
		'{count, plural, one {Copiar {name} para {onto}…} other {Copiar # commits para {onto}…}}',
	'gitGraphOperations.drop.pull': 'Fazer pull de {name} em {onto}{asks, select, true {…} other {}}',
	'gitGraphOperations.drop.push':
		'Fazer push de {name} para {onto}{asks, select, true {…} other {}}',
	'gitGraphOperations.drop.rebase': 'Colocar {name} sobre {onto}…',
	'gitGraphOperations.drop.update': 'Atualizar {onto} a partir de {name}',
	'gitGraphOperations.edit.action': 'O que acontece com {name}',
	'gitGraphOperations.edit.done':
		'{count, plural, one {# commit de {branch} editado.} other {# commits de {branch} editados.}}',
	'gitGraphOperations.edit.drop': 'Remover',
	'gitGraphOperations.edit.fixup': 'Combinar, sem a mensagem dele',
	'gitGraphOperations.edit.keep': 'Manter',
	'gitGraphOperations.edit.move': 'Mover {name} ou arrastar',
	'gitGraphOperations.edit.noneBelow': 'Não há nada abaixo com que combinar.',
	'gitGraphOperations.edit.noneLeft': 'Pelo menos um commit precisa ficar.',
	'gitGraphOperations.edit.reword': 'Mudar mensagem',
	'gitGraphOperations.edit.squash': 'Combinar com o de baixo',
	'gitGraphOperations.edit.submit': 'Aplicar',
	'gitGraphOperations.edit.summary':
		'O mais novo fica no topo. Arraste os commits para mudar a ordem.',
	'gitGraphOperations.edit.title':
		'{count, plural, one {Editar o último commit} other {Editar os últimos # commits}} de {branch}',
	'gitGraphOperations.failure.behind': '{upstream} tem commits que você ainda não tem.',
	'gitGraphOperations.failure.copy': 'Não foi possível copiar.',
	'gitGraphOperations.failure.dirty':
		'{count, plural, =0 {Suas alterações sem commit impedem a operação.} one {Suas alterações sem commit em {files} impedem a operação.} =2 {Suas alterações sem commit em {files} impedem a operação.} other {Suas alterações sem commit em # arquivos, entre eles {files}, impedem a operação.}}',
	'gitGraphOperations.failure.long':
		'É muita coisa de uma vez só. Encurte o texto ou escolha menos commits e tente novamente.',
	'gitGraphOperations.failure.nothingToCopy':
		'{branch} já tem essas alterações, então nada foi adicionado.',
	'gitGraphOperations.failure.nothingToUndo':
		'{branch} não tem mais essas alterações, então não havia nada para desfazer.',
	'gitGraphOperations.failure.noUpstream':
		'{gone, select, true {O branch remoto que {branch} acompanhava não existe mais.} other {{branch} ainda não acompanha um branch remoto.}}',
	'gitGraphOperations.failure.operation':
		'Uma mesclagem ou um rebase ainda está em andamento. Conclua ou anule primeiro.',
	'gitGraphOperations.failure.own':
		'{branch} tem commits próprios, então não pode apenas avançar. Mude para ele e faça pull.',
	'gitGraphOperations.failure.remoteMoved':
		'O remoto mudou desde o seu último fetch, então nada foi enviado.',
	'gitGraphOperations.failure.stale':
		'Algo mudou no repositório nesse meio-tempo, então nada foi alterado. Confira o gráfico e tente novamente.',
	'gitGraphOperations.kept.all':
		'{count, plural, one {Ele ainda está em {name}.} other {Eles ainda estão em {name}.}}',
	'gitGraphOperations.kept.lost':
		'{count, plural, one {Ele não está em nenhum outro branch. Você pode recuperá-lo com Desfazer e, mais tarde, em “Posições anteriores de {branch}”.} other {Eles não estão em nenhum outro branch. Você pode recuperá-los com Desfazer e, mais tarde, em “Posições anteriores de {branch}”.}}',
	'gitGraphOperations.kept.others':
		'{count, plural, one {Ele ainda está em outro branch.} other {Eles ainda estão em outros branches.}}',
	'gitGraphOperations.kept.some':
		'{lost, plural, one {{name} não está em nenhum outro branch. Você pode recuperá-lo com Desfazer e, mais tarde, em “Posições anteriores de {branch}”.} other {# deles não estão em nenhum outro branch. Você pode recuperá-los com Desfazer e, mais tarde, em “Posições anteriores de {branch}”.}}',
	'gitGraphOperations.look.branch': 'Continuar trabalhando daqui',
	'gitGraphOperations.look.branchDetail': 'Cria um branch neste commit e muda para ele.',
	'gitGraphOperations.look.branchSubmit': 'Criar e mudar',
	'gitGraphOperations.look.only': 'Só dar uma olhada',
	'gitGraphOperations.look.onlyDetail':
		'Seus arquivos ficam como estavam neste commit. Os commits feitos aqui não pertencem a nenhum branch e são fáceis de perder.',
	'gitGraphOperations.look.submit': 'Mudar',
	'gitGraphOperations.look.title': 'Mudar para {name}',
	'gitGraphOperations.menu.branchFrom': 'Criar branch a partir de {name}…',
	'gitGraphOperations.menu.branchHere': 'Criar branch aqui…',
	'gitGraphOperations.menu.change': 'Editar este commit',
	'gitGraphOperations.menu.clean': 'Limpar branches…',
	'gitGraphOperations.menu.combine': 'Combinar com o commit abaixo…',
	'gitGraphOperations.menu.combineMany': 'Combinar {count} commits em um…',
	'gitGraphOperations.menu.commit': 'Fazer commit no Controle do Código-Fonte',
	'gitGraphOperations.menu.compareFiles': 'Comparar com seus arquivos',
	'gitGraphOperations.menu.compareTwo': 'Comparar estes dois',
	'gitGraphOperations.menu.compareWith': 'Comparar com {branch}',
	'gitGraphOperations.menu.copy': 'Copiar',
	'gitGraphOperations.menu.copyHash': '{count, plural, one {Copiar hash} other {Copiar # hashes}}',
	'gitGraphOperations.menu.copyLink': 'Copiar link',
	'gitGraphOperations.menu.copyMessage': 'Copiar mensagem',
	'gitGraphOperations.menu.copyName': 'Copiar nome',
	'gitGraphOperations.menu.copyPath': 'Copiar caminho',
	'gitGraphOperations.menu.delete': 'Excluir…',
	'gitGraphOperations.menu.deleteRemote': 'Excluir em {remote}…',
	'gitGraphOperations.menu.deleteStash': 'Excluir stash',
	'gitGraphOperations.menu.discard': 'Descartar todas as alterações…',
	'gitGraphOperations.menu.edit': 'Editar commits até aqui…',
	'gitGraphOperations.menu.fetch': 'Fazer fetch',
	'gitGraphOperations.menu.look': 'Mudar para este commit…',
	'gitGraphOperations.menu.lookAt': 'Mudar para {name}…',
	'gitGraphOperations.menu.merge': 'Mesclar em {branch}…',
	'gitGraphOperations.menu.moveBack': 'Mover {branch} de volta para cá…',
	'gitGraphOperations.menu.moveHere': 'Mover {branch} para cá…',
	'gitGraphOperations.menu.moveOther': 'Mover outro branch para cá…',
	'gitGraphOperations.menu.pick': 'Copiar para {branch}…',
	'gitGraphOperations.menu.pickCurrent': 'Copiar para o branch atual',
	'gitGraphOperations.menu.pickMany': 'Copiar {count} commits para {branch}…',
	'gitGraphOperations.menu.positions': 'Posições anteriores de {branch}…',
	'gitGraphOperations.menu.prune': 'Esquecer branches excluídos',
	'gitGraphOperations.menu.publish': 'Publicar…',
	'gitGraphOperations.menu.pull': 'Fazer pull',
	'gitGraphOperations.menu.push': 'Fazer push',
	'gitGraphOperations.menu.pushTag': 'Fazer push para {remote}',
	'gitGraphOperations.menu.pushUpTo':
		'{count, plural, =0 {Fazer push até aqui} one {Fazer push de # commit até aqui} other {Fazer push de # commits até aqui}}',
	'gitGraphOperations.menu.rebase': 'Colocar {branch} sobre este…',
	'gitGraphOperations.menu.remove':
		'{count, plural, one {Remover de {branch}…} other {Remover # commits de {branch}…}}',
	'gitGraphOperations.menu.rename': 'Renomear…',
	'gitGraphOperations.menu.revert':
		'{count, plural, one {Desfazer as alterações dele…} other {Desfazer as alterações de # commits…}}',
	'gitGraphOperations.menu.reword': 'Mudar a mensagem dele…',
	'gitGraphOperations.menu.showWorkspace': 'Ir para {workspace}',
	'gitGraphOperations.menu.stash': 'Fazer stash das alterações…',
	'gitGraphOperations.menu.stashApply': 'Aplicar e manter o stash',
	'gitGraphOperations.menu.stashBranch': 'Criar branch a partir do stash…',
	'gitGraphOperations.menu.stashPop': 'Aplicar e excluir o stash',
	'gitGraphOperations.menu.switch': 'Mudar para {name}',
	'gitGraphOperations.menu.tagHere': 'Criar tag aqui…',
	'gitGraphOperations.menu.takeBack': 'Desfazer o último commit…',
	'gitGraphOperations.menu.update': 'Atualizar a partir de {upstream}',
	'gitGraphOperations.menu.upstream': 'Escolher o branch que ele acompanha…',
	'gitGraphOperations.menu.web': 'Abrir no {site}',
	'gitGraphOperations.merge.always': 'Sempre criar um commit de mesclagem',
	'gitGraphOperations.merge.alwaysHint':
		'Assim, o histórico mostra que esses commits vieram de um branch próprio.',
	'gitGraphOperations.merge.done': 'Mesclagem de {name} em {branch} concluída.',
	'gitGraphOperations.merge.forward':
		'{branch} não tem commits próprios desde então, por isso apenas avança até {name} (fast-forward).',
	'gitGraphOperations.merge.message': 'Mensagem do novo commit',
	'gitGraphOperations.merge.submit': 'Mesclar',
	'gitGraphOperations.merge.summary':
		'{count, plural, one {Traz # commit para {branch}.} other {Traz # commits para {branch}.}}',
	'gitGraphOperations.merge.title': 'Mesclar {name} em {branch}',
	'gitGraphOperations.merge.wayMerge': 'Mesclar',
	'gitGraphOperations.merge.wayMergeDetail':
		'Mantém todos os commits e une as duas linhas no histórico.',
	'gitGraphOperations.merge.waySquash': 'Como um único commit',
	'gitGraphOperations.merge.waySquashDetail':
		'{branch} recebe todas as alterações em um novo commit. O Git não vai saber que {name} foi mesclado.',
	'gitGraphOperations.merge.wayStage': 'Mesclar, mas deixar o commit comigo',
	'gitGraphOperations.merge.wayStageDetail':
		'As alterações ficam no Controle do Código-Fonte para você conferir e fazer commit.',
	'gitGraphOperations.message.empty': 'Digite uma mensagem.',
	'gitGraphOperations.message.long': 'Esta mensagem é longa demais.',
	'gitGraphOperations.message.longTogether': 'Juntas, estas mensagens são longas demais.',
	'gitGraphOperations.move.branch': 'Branch',
	'gitGraphOperations.move.done': '{branch} agora está em {name}.',
	'gitGraphOperations.move.submit': 'Mover branch',
	'gitGraphOperations.move.title': 'Mover um branch para {name}',
	'gitGraphOperations.name.becomes': 'O nome será {name}.',
	'gitGraphOperations.name.beside': '{other} existe, e o Git não consegue manter os dois nomes.',
	'gitGraphOperations.name.empty': 'Digite um nome.',
	'gitGraphOperations.name.exists': '{name} já existe.',
	'gitGraphOperations.pick.done':
		'{count, plural, one {Cópia de {name} para {branch} concluída.} other {# commits copiados para {branch}.}}',
	'gitGraphOperations.pick.origin': 'Anotar o commit original na mensagem',
	'gitGraphOperations.pick.pause':
		'Se algum deles tiver conflito, a cópia para ali e espera você decidir.',
	'gitGraphOperations.pick.side':
		'Este é um commit de mesclagem. Quais alterações devem ser copiadas?',
	'gitGraphOperations.pick.submit': '{count, plural, one {Copiar commit} other {Copiar # commits}}',
	'gitGraphOperations.pick.summary':
		'{count, plural, one {{branch} ganha um novo commit com as mesmas alterações. O original fica onde está.} other {{branch} ganha # novos commits com as mesmas alterações, do mais antigo para o mais novo. Os originais ficam onde estão.}}',
	'gitGraphOperations.pick.title':
		'{count, plural, one {Copiar {name} para {branch}} other {Copiar # commits para {branch}}}',
	'gitGraphOperations.position.amend': 'Último commit alterado',
	'gitGraphOperations.position.commit': 'Commit feito',
	'gitGraphOperations.position.create': 'Branch criado',
	'gitGraphOperations.position.fetch': 'Atualizado a partir do branch remoto',
	'gitGraphOperations.position.merge': 'Mesclagem de {name}',
	'gitGraphOperations.position.now': 'Agora',
	'gitGraphOperations.position.pick': 'Commit copiado',
	'gitGraphOperations.position.pull': 'Pull feito',
	'gitGraphOperations.position.rebase': 'Rebase feito',
	'gitGraphOperations.position.rename': 'Branch renomeado',
	'gitGraphOperations.position.reset': 'Branch movido',
	'gitGraphOperations.position.revert': 'Commit desfeito',
	'gitGraphOperations.positions.back': 'Mover {branch} de volta',
	'gitGraphOperations.positions.branchName': 'Nome do novo branch',
	'gitGraphOperations.positions.empty': 'O Git não guardou registro de onde {branch} esteve.',
	'gitGraphOperations.positions.field': 'Posições, da mais recente para a mais antiga',
	'gitGraphOperations.positions.gone': 'O Git já removeu este commit.',
	'gitGraphOperations.positions.submit': 'Criar branch ali',
	'gitGraphOperations.positions.summary':
		'Todos os lugares onde {branch} esteve, inclusive o que um reset ou um rebase deixou para trás. Escolha o que você quer recuperar.',
	'gitGraphOperations.positions.title': 'Posições anteriores de {branch}',
	'gitGraphOperations.preview.busy': 'Verificando conflitos…',
	'gitGraphOperations.preview.clean': 'Sem conflitos.',
	'gitGraphOperations.preview.conflicts':
		'{count, plural, one {# arquivo tem conflito. Depois de iniciar, você decide o que fica:} other {# arquivos têm conflito. Depois de iniciar, você decide o que fica:}}',
	'gitGraphOperations.preview.failed': 'Não foi possível verificar conflitos.',
	'gitGraphOperations.preview.probably':
		'{count, plural, one {# arquivo provavelmente terá conflito:} other {# arquivos provavelmente terão conflito:}}',
	'gitGraphOperations.preview.probablyClean': 'Conflitos são improváveis.',
	'gitGraphOperations.preview.unsupported':
		'O Git desta máquina é antigo demais para verificar conflitos com antecedência.',
	'gitGraphOperations.publish.adds': '{name} já existe. Seus commits são adicionados a ele.',
	'gitGraphOperations.publish.name': 'Nome em {remote}',
	'gitGraphOperations.publish.other': '{name} já existe e tem outros commits.',
	'gitGraphOperations.publish.remote': 'Remoto',
	'gitGraphOperations.publish.submit': 'Publicar',
	'gitGraphOperations.publish.summary':
		'Cria o branch no remoto. A partir daí, {branch} passa a acompanhá-lo.',
	'gitGraphOperations.publish.title': 'Publicar {branch}',
	'gitGraphOperations.pull.brought': 'De {upstream}',
	'gitGraphOperations.pull.done': 'Pull de {upstream} em {branch} concluído.',
	'gitGraphOperations.pull.mergeDetail':
		'Mantém todos os commits como estão e une as duas linhas com um commit de mesclagem.',
	'gitGraphOperations.pull.rebase': 'Colocar meus commits por cima',
	'gitGraphOperations.pull.rebaseDetail':
		'{count, plural, =0 {{branch} só tem mesclagens próprias, então apenas avança até {upstream}.} one {Seu commit é refeito depois dos de {upstream}, então o histórico continua em uma linha só.} other {Seus # commits são refeitos depois dos de {upstream}, então o histórico continua em uma linha só.}}',
	'gitGraphOperations.pull.submit': 'Fazer pull',
	'gitGraphOperations.pull.summary':
		'{count, plural, one {# commit vem} other {# commits vêm}} de {upstream}, e {own, plural, one {# está} other {# estão}} só aqui.',
	'gitGraphOperations.pull.title': 'Fazer pull de {upstream} em {branch}',
	'gitGraphOperations.push.force': 'Forçar push',
	'gitGraphOperations.push.forced': '{upstream} agora está igual a {branch}.',
	'gitGraphOperations.push.nothing': 'Tudo já está em {upstream}.',
	'gitGraphOperations.push.pull': 'Fazer pull',
	'gitGraphOperations.push.pullAnyway': 'Fazer pull mesmo assim',
	'gitGraphOperations.push.pullFirst': 'Fazer pull antes',
	'gitGraphOperations.push.rewrittenSummary':
		'Você alterou commits depois do push. Um pull traz os antigos de volta ao lado dos novos; um push forçado os substitui, o que outras pessoas que usam {upstream} vão perceber.',
	'gitGraphOperations.push.rewrittenTitle': '{upstream} ainda tem a versão antiga dos seus commits',
	'gitGraphOperations.push.summary':
		'{count, plural, one {Faça pull antes para mantê-lo. Um push forçado o descarta para todos que usam {upstream}.} other {Faça pull antes para mantê-los. Um push forçado os descarta para todos que usam {upstream}.}}',
	'gitGraphOperations.push.switchFirst': 'Mudar para {branch}',
	'gitGraphOperations.push.switchSummary':
		'{count, plural, one {Mude para {branch} e faça pull para mantê-lo. Um push forçado o descarta para todos que usam {upstream}.} other {Mude para {branch} e faça pull para mantê-los. Um push forçado os descarta para todos que usam {upstream}.}}',
	'gitGraphOperations.push.title':
		'{count, plural, one {{upstream} tem um commit que {branch} não tem} other {{upstream} tem # commits que {branch} não tem}}',
	'gitGraphOperations.rebase.done': '{branch} agora está sobre {name}.',
	'gitGraphOperations.rebase.forward':
		'{branch} não tem commits próprios, então apenas avança até {name}.',
	'gitGraphOperations.rebase.merges':
		'{count, plural, one {# commit de mesclagem desaparece. O que ele trouxe fica, como commits comuns.} other {# commits de mesclagem desaparecem. O que eles trouxeram fica, como commits comuns.}}',
	'gitGraphOperations.rebase.submit': 'Fazer rebase',
	'gitGraphOperations.rebase.summary':
		'{count, plural, one {O commit que só {branch} tem é refeito depois de {name}, então o histórico continua em uma linha só.} other {Os # commits que só {branch} tem são refeitos depois de {name}, então o histórico continua em uma linha só.}}',
	'gitGraphOperations.rebase.title': 'Colocar {branch} sobre {name}',
	'gitGraphOperations.reference.name': '{name}',
	'gitGraphOperations.refused.apart': 'Não são consecutivos',
	'gitGraphOperations.refused.away': 'Sem conexão',
	'gitGraphOperations.refused.busy': 'Git ocupado',
	'gitGraphOperations.refused.changes': 'Nenhuma alteração sem commit',
	'gitGraphOperations.refused.closed': 'Repositório não aberto',
	'gitGraphOperations.refused.current': 'Mude de branch antes',
	'gitGraphOperations.refused.detached': 'Fora de um branch',
	'gitGraphOperations.refused.elsewhere': 'Não está em {branch}',
	'gitGraphOperations.refused.first': 'É o primeiro commit',
	'gitGraphOperations.refused.has': 'Já está em {branch}',
	'gitGraphOperations.refused.long': 'Commits demais',
	'gitGraphOperations.refused.main': 'É o branch principal',
	'gitGraphOperations.refused.merge': 'Há uma mesclagem no meio',
	'gitGraphOperations.refused.mergeItself': 'É um commit de mesclagem',
	'gitGraphOperations.refused.noBranch': 'Nenhum outro branch',
	'gitGraphOperations.refused.noRemote': 'Nenhum remoto',
	'gitGraphOperations.refused.nothing': 'Nada para limpar',
	'gitGraphOperations.refused.operation':
		'{operation, select, merge {Conclua a mesclagem antes} rebase {Conclua o rebase antes} pick {Conclua o cherry-pick antes} other {Conclua a reversão antes}}',
	'gitGraphOperations.refused.own': 'Tem commits próprios',
	'gitGraphOperations.refused.pullFirst': 'Faça pull antes',
	'gitGraphOperations.refused.sentence': '{reason}.',
	'gitGraphOperations.refused.switchFirst': 'Mude para {branch} antes',
	'gitGraphOperations.refused.unpushed': 'Ainda sem push',
	'gitGraphOperations.refused.unread': 'Histórico não lido até aqui',
	'gitGraphOperations.refused.upToDate': 'Já atualizado',
	'gitGraphOperations.refused.worktree': 'Aberto em {place}',
	'gitGraphOperations.remove.done':
		'{count, plural, one {Remoção de {name} de {branch} concluída.} other {# commits removidos de {branch}.}}',
	'gitGraphOperations.remove.submit':
		'{count, plural, one {Remover commit} other {Remover # commits}}',
	'gitGraphOperations.remove.summary':
		'{count, plural, one {O que ele mudou também desaparece dos seus arquivos.} other {O que eles mudaram também desaparece dos seus arquivos.}}',
	'gitGraphOperations.remove.title':
		'{count, plural, one {Remover {name} de {branch}} other {Remover # commits de {branch}}}',
	'gitGraphOperations.rename.keeps': '{upstream} mantém o nome.',
	'gitGraphOperations.rename.submit': 'Renomear',
	'gitGraphOperations.rename.title': 'Renomear {branch}',
	'gitGraphOperations.reset.back': 'Mover {branch} de volta para {name}',
	'gitGraphOperations.reset.backDone': '{branch} voltou para {name}.',
	'gitGraphOperations.reset.comes':
		'{count, plural, one {{branch} recebe # commit que não tinha.} other {{branch} recebe # commits que não tinha.}}',
	'gitGraphOperations.reset.files': 'O que acontece com seus arquivos',
	'gitGraphOperations.reset.hard': 'Descartar todas as alterações',
	'gitGraphOperations.reset.hardDetail':
		'Seus arquivos ficam como estão em {name}. As alterações sem commit são perdidas de vez.',
	'gitGraphOperations.reset.hardLoses':
		'{count, plural, one {# arquivo tem alterações sem commit que não poderão ser recuperadas:} other {# arquivos têm alterações sem commit que não poderão ser recuperadas:}}',
	'gitGraphOperations.reset.keep': 'Atualizar os arquivos também',
	'gitGraphOperations.reset.keepDetail': 'Eles ficam como estão em {name}.',
	'gitGraphOperations.reset.keepDetailStays':
		'Eles ficam como estão em {name}. As alterações sem commit permanecem.',
	'gitGraphOperations.reset.leaves':
		'{count, plural, one {Este commit sai de {branch}:} other {Estes # commits saem de {branch}:}}',
	'gitGraphOperations.reset.mixed': 'Manter todas as alterações',
	'gitGraphOperations.reset.mixedDetail':
		'Seus arquivos ficam exatamente como estão. O que for diferente passa a aparecer como alterações sem commit.',
	'gitGraphOperations.reset.soft': 'Manter tudo, pronto para o commit',
	'gitGraphOperations.reset.softDetail':
		'O mesmo, mas com as alterações já preparadas, para você refazer o commit na hora.',
	'gitGraphOperations.reset.submit': '{back, select, true {Mover de volta} other {Mover branch}}',
	'gitGraphOperations.reset.submitHard':
		'{back, select, true {Mover de volta e descartar} other {Mover e descartar}}',
	'gitGraphOperations.reset.takeBack': 'Desfazer {name}',
	'gitGraphOperations.reset.takeBackDone': 'Commit {name} desfeito.',
	'gitGraphOperations.reset.takeBackSubmit': 'Desfazer commit',
	'gitGraphOperations.reset.takeBackSubmitHard': 'Desfazer e descartar',
	'gitGraphOperations.reset.to': 'Mover {branch} para {name}',
	'gitGraphOperations.revert.done':
		'{count, plural, one {Alterações de {name} desfeitas.} other {Alterações de # commits desfeitas.}}',
	'gitGraphOperations.revert.pause':
		'Se algum deles tiver conflito, a operação para ali e espera você decidir.',
	'gitGraphOperations.revert.side':
		'Este é um commit de mesclagem. Quais alterações devem ser desfeitas?',
	'gitGraphOperations.revert.submit': 'Desfazer alterações',
	'gitGraphOperations.revert.summary':
		'{count, plural, one {Adiciona um commit que as desfaz. O commit original fica no histórico, então isso é seguro mesmo depois que outras pessoas o receberam.} other {Adiciona # commits que as desfazem, do mais novo para o mais antigo. Os commits originais ficam no histórico, então isso é seguro mesmo depois que outras pessoas os receberam.}}',
	'gitGraphOperations.revert.title':
		'{count, plural, one {Desfazer as alterações de {name}} other {Desfazer as alterações de # commits}}',
	'gitGraphOperations.reword.done': 'Mensagem alterada.',
	'gitGraphOperations.reword.submit': 'Mudar mensagem',
	'gitGraphOperations.reword.title': 'Mudar a mensagem de {name}',
	'gitGraphOperations.save.hint': 'O texto não salvo fica fora do stash.',
	'gitGraphOperations.save.label':
		'{count, plural, one {Salvar {name} antes} other {Salvar # arquivos abertos antes}}',
	'gitGraphOperations.shared.copies':
		'{kind, select, one {Este commit já está em {remote}. Alterá-lo cria uma segunda versão, ao lado da que outras pessoas podem ter.} all {Estes commits já estão em {remote}. Alterá-los cria uma segunda versão, ao lado da que outras pessoas podem ter.} other {{count, plural, one {# desses commits já está} other {# desses commits já estão}} em {remote}. Alterá-los cria uma segunda versão, ao lado da que outras pessoas podem ter.}}',
	'gitGraphOperations.shared.local':
		'{branches, plural, one {{names} também tem} other {{names} também têm}} {kind, select, one {este commit} all {estes commits} other {alguns destes commits}} e {branches, plural, one {mantém} other {mantêm}} {kind, select, one {a versão antiga} other {as versões antigas}}, então a antiga e a nova vão aparecer.',
	'gitGraphOperations.shared.others':
		'{count, plural, one {# outro branch} other {# outros branches}}',
	'gitGraphOperations.shared.rewrite':
		'{kind, select, one {Este commit já está em {remote}.} all {Estes commits já estão em {remote}.} other {{count, plural, one {# desses commits já está} other {# desses commits já estão}} em {remote}.}} {branch} vai precisar de um push forçado, o que outras pessoas que usam esse branch vão perceber.',
	'gitGraphOperations.side.detail': 'Em comparação com {name}',
	'gitGraphOperations.side.label': 'O que {other} trouxe para {name}',
	'gitGraphOperations.stash.done': 'Stash {name} excluído.',
	'gitGraphOperations.stash.submit': 'Fazer stash',
	'gitGraphOperations.stash.summary':
		'Seus arquivos voltam ao último commit. As alterações ficam em um stash, que aparece no gráfico, até você aplicá-lo.',
	'gitGraphOperations.stash.title': 'Fazer stash das suas alterações',
	'gitGraphOperations.stash.untracked':
		'{count, plural, one {Incluir # arquivo novo} other {Incluir # arquivos novos}}',
	'gitGraphOperations.stashBranch.summary':
		'O branch começa no commit em que o stash foi criado, com as alterações do stash nos seus arquivos. O stash é excluído.',
	'gitGraphOperations.switch.behind':
		'{count, plural, one {{branch} está # commit atrás de {upstream}.} other {{branch} está # commits atrás de {upstream}.}}',
	'gitGraphOperations.switch.other':
		'Você já tem outro branch {name}, então este precisa de um nome diferente.',
	'gitGraphOperations.switch.update': 'Atualizar',
	'gitGraphOperations.tag.messageHint':
		'Com uma mensagem, a tag também registra quem a criou e quando.',
	'gitGraphOperations.tag.push': 'Fazer push para {remote} também',
	'gitGraphOperations.tag.pushed': 'Push de {name} para {remote} concluído.',
	'gitGraphOperations.tag.submit': 'Criar tag',
	'gitGraphOperations.tag.taken': '{remote} tem outra tag chamada {name}.',
	'gitGraphOperations.tag.title': 'Criar uma tag em {name}',
	'gitGraphOperations.tagDelete.done': 'Tag {name} excluída.',
	'gitGraphOperations.tagDelete.remote': 'Excluir também em {remote}',
	'gitGraphOperations.tagDelete.submit': 'Excluir tag',
	'gitGraphOperations.tagDelete.title': 'Excluir a tag {name}',
	'gitGraphOperations.undo.asideSummary':
		'{branch} volta para onde estava, e suas alterações sem commit voltam como eram. O que você fez nos arquivos desde então é perdido.',
	'gitGraphOperations.undo.asideTitle': 'Voltar a antes desta mudança',
	'gitGraphOperations.undo.moved':
		'{branch} mudou desde então, por isso não dá mais para desfazer aqui. As posições anteriores continuam disponíveis.',
	'gitGraphOperations.undo.movedDetached':
		'Você trocou de branch ou fez commit desde então, por isso não dá mais para desfazer aqui.',
	'gitGraphOperations.undo.positions': 'Posições anteriores…',
	'gitGraphOperations.undo.submit': 'Desfazer',
	'gitGraphOperations.upstream.field': 'Branch remoto',
	'gitGraphOperations.upstream.none': 'Nenhum',
	'gitGraphOperations.upstream.submit': 'Salvar',
	'gitGraphOperations.upstream.summary': 'Pull e push usam este branch.',
	'gitGraphOperations.upstream.title': 'Escolher o branch remoto que {branch} acompanha',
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
	'gitGraphOperations.word.reset': 'redefinir reset',
	'gitGraphOperations.word.revert': 'reverter revert',
	'gitGraphOperations.word.squash': 'squash',
	'gitGraphOperations.word.stash': 'stash',
	'gitGraphOperations.word.upstream': 'upstream',
} as const satisfies Readonly<Partial<Record<GitGraphOperationsMessageId, string>>>;

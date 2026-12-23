import type { GitGraphOperationsMessageId } from '../en-US';

export const esESGitGraphOperationsMessages = {
	'gitGraphOperations.abort.submit':
		'{operation, select, merge {Anular combinación} rebase {Anular la fusión mediante cambio de base} pick {Anular selección exclusiva} other {Anular reversión}}',
	'gitGraphOperations.abort.summary':
		'Todo vuelve a como estaba antes de empezar. Se pierden los conflictos que ya habías resuelto.',
	'gitGraphOperations.abort.title':
		'{operation, select, merge {Anular la combinación} rebase {Anular la fusión mediante cambio de base} pick {Anular la selección exclusiva} other {Anular la reversión}}',
	'gitGraphOperations.activity':
		'{act, select, delete {Eliminando ramas…} fetch {Capturando…} merge {Combinando…} pick {Copiando confirmaciones…} pull {Incorporando cambios…} push {Insertando…} rebase {Fusionando mediante cambio de base…} revert {Deshaciendo cambios…} rewrite {Reescribiendo confirmaciones…} stash {Guardando provisionalmente…} switch {Cambiando…} other {Trabajando…}}',
	'gitGraphOperations.aside.conflicts':
		'{done, select, none {} other {{done} }}Al restaurar tus cambios sin confirmar ha habido conflictos. Decide qué se queda; también están guardados provisionalmente, así que no se pierde nada.',
	'gitGraphOperations.autostash.hint': 'Se restauran justo después.',
	'gitGraphOperations.autostash.label': 'Apartar mis cambios sin confirmar mientras tanto',
	'gitGraphOperations.autostash.note':
		'Tus cambios sin confirmar se apartan mientras tanto y se restauran justo después.',
	'gitGraphOperations.banner.abort': 'Anular…',
	'gitGraphOperations.banner.conflicts':
		'{count, plural, one {# archivo necesita} other {# archivos necesitan}} que decidas qué se queda.',
	'gitGraphOperations.banner.continue': 'Continuar',
	'gitGraphOperations.banner.left':
		'{count, plural, one {Los conflictos de {files} aún no están resueltos.} =2 {Los conflictos de {files} aún no están resueltos.} other {Aún no están resueltos los conflictos de # archivos, entre ellos {files}.}}',
	'gitGraphOperations.banner.open': 'Abrir conflictos',
	'gitGraphOperations.banner.plain':
		'{operation, select, merge {Hay una combinación en curso} rebase {Hay una fusión mediante cambio de base en curso} pick {Hay una selección exclusiva en curso} other {Hay una reversión en curso}}',
	'gitGraphOperations.banner.ready': 'No queda nada por decidir. Continúa para terminar.',
	'gitGraphOperations.banner.rewriting': 'Reescribiendo confirmaciones de {branch}',
	'gitGraphOperations.banner.skip': 'Omitir esta confirmación',
	'gitGraphOperations.banner.title':
		'{operation, select, merge {Combinando {name} en {branch}} rebase {Fusionando {branch} mediante cambio de base sobre {name}} pick {Copiando {name} en {branch}} other {Deshaciendo los cambios de {name}}}',
	'gitGraphOperations.blocked.along': 'Llevármelos',
	'gitGraphOperations.blocked.alongDetail':
		'Se apartan y se restauran después del cambio. Si los dos lados difieren, puede que tengas que decidir.',
	'gitGraphOperations.blocked.leave': 'Dejarlos guardados provisionalmente',
	'gitGraphOperations.blocked.leaveDetail': 'Esperan en el gráfico hasta que los apliques.',
	'gitGraphOperations.blocked.summary':
		'{count, plural, =0 {Cambiar a {name} sobrescribiría algunos.} one {Cambiar a {name} sobrescribiría tus cambios en este archivo:} other {Cambiar a {name} sobrescribiría tus cambios en estos # archivos:}}',
	'gitGraphOperations.blocked.title': 'Tus cambios sin confirmar impiden el cambio',
	'gitGraphOperations.branch.carries': 'Tus cambios sin confirmar se vienen contigo.',
	'gitGraphOperations.branch.submit': 'Crear rama',
	'gitGraphOperations.branch.switch': 'Cambiar a ella',
	'gitGraphOperations.branch.title': 'Crear una rama desde {name}',
	'gitGraphOperations.category': 'Gráfico de Git',
	'gitGraphOperations.clean.all': 'Todas las ramas ({count})',
	'gitGraphOperations.clean.content': 'Sus cambios están en {name}',
	'gitGraphOperations.clean.done':
		'{count, plural, one {Eliminado: {name}.} other {Se han eliminado # ramas.}}',
	'gitGraphOperations.clean.fetch': 'Capturar primero',
	'gitGraphOperations.clean.gone':
		'Su rama remota ya no existe; {count, plural, one {# confirmación está} other {# confirmaciones están}} solo aquí',
	'gitGraphOperations.clean.held': 'Entre otras ramas está todo',
	'gitGraphOperations.clean.kept': 'No está en {main}, pero todo está en {name}',
	'gitGraphOperations.clean.list': 'Ramas para eliminar',
	'gitGraphOperations.clean.lost':
		'Se {count, plural, one {pierde {name}} other {pierden # confirmaciones, la última {name}}}',
	'gitGraphOperations.clean.merged': 'Todo está en {name}',
	'gitGraphOperations.clean.only':
		'{count, plural, one {# confirmación está} other {# confirmaciones están}} solo aquí',
	'gitGraphOperations.clean.reading': 'Comparando con {name}…',
	'gitGraphOperations.clean.submit':
		'{count, plural, =0 {Eliminar ramas} one {Eliminar # rama} other {Eliminar # ramas}}',
	'gitGraphOperations.clean.submitLost':
		'Eliminar {count, plural, one {# rama} other {# ramas}} y {lost, plural, one {# confirmación} other {# confirmaciones}}',
	'gitGraphOperations.clean.summary': 'Las ramas combinadas aparecen ya marcadas.',
	'gitGraphOperations.clean.title': 'Limpiar ramas',
	'gitGraphOperations.combine.done': 'Se han unido {count} confirmaciones en una.',
	'gitGraphOperations.combine.message': 'Mensaje de la nueva confirmación',
	'gitGraphOperations.combine.submit': 'Unir',
	'gitGraphOperations.combine.title': 'Unir {count} confirmaciones en una',
	'gitGraphOperations.commit.name': '«{subject}»',
	'gitGraphOperations.commit.several':
		'{count, plural, one {# confirmación} other {# confirmaciones}}',
	'gitGraphOperations.commit.stagedHint':
		'Los cambios quedan en Control de código fuente para que los confirmes.',
	'gitGraphOperations.commit.straightAway': 'Confirmar enseguida',
	'gitGraphOperations.delete.content':
		'Sus cambios ya están en {main}, como cuando se combina en una sola confirmación, así que no se pierde nada de lo que hacía.',
	'gitGraphOperations.delete.done': 'Eliminado: {name}.',
	'gitGraphOperations.delete.held': 'Otras ramas tienen todas sus confirmaciones.',
	'gitGraphOperations.delete.lost':
		'{count, plural, one {Esta confirmación no está en ninguna otra rama y se perdería:} other {Estas # confirmaciones no están en ninguna otra rama y se perderían:}}',
	'gitGraphOperations.delete.merged': 'Todas sus confirmaciones están en {other}.',
	'gitGraphOperations.delete.remote': 'Eliminar también {upstream}',
	'gitGraphOperations.delete.remoteHint': 'Todos los demás que la usen también la perderán.',
	'gitGraphOperations.delete.submit': 'Eliminar rama',
	'gitGraphOperations.delete.title': 'Eliminar {name}',
	'gitGraphOperations.dialog.cancel': 'Cancelar',
	'gitGraphOperations.dialog.changed':
		'Ahora estás en {branch}, así que esto ya no sirve. Ciérralo y empieza de nuevo.',
	'gitGraphOperations.dialog.changedDetached':
		'Ahora no estás en ninguna rama, así que esto ya no sirve. Ciérralo y empieza de nuevo.',
	'gitGraphOperations.dialog.close': 'Cerrar',
	'gitGraphOperations.dialog.command': 'Comando de Git',
	'gitGraphOperations.dialog.commits': 'Confirmaciones',
	'gitGraphOperations.dialog.copied': 'Copiado',
	'gitGraphOperations.dialog.copyCommand': 'Copiar comando',
	'gitGraphOperations.dialog.gone':
		'Aquello a lo que se refiere ya no existe. Ciérralo y vuelve a mirar el gráfico.',
	'gitGraphOperations.dialog.how': 'Cómo',
	'gitGraphOperations.dialog.label': '{label} (opcional)',
	'gitGraphOperations.dialog.message': 'Mensaje',
	'gitGraphOperations.dialog.more': '{count, plural, one {y # más} other {y # más}}',
	'gitGraphOperations.dialog.name': 'Nombre',
	'gitGraphOperations.dialog.reading': 'Leyendo…',
	'gitGraphOperations.discard.both':
		'{count, plural, one {# archivo vuelve a como estaba en la última confirmación} other {# archivos vuelven a como estaban en la última confirmación}}{news, plural, one {, y se elimina # archivo nuevo:} other {, y se eliminan # archivos nuevos:}}',
	'gitGraphOperations.discard.changed':
		'{count, plural, one {# archivo vuelve a como estaba en la última confirmación:} other {# archivos vuelven a como estaban en la última confirmación:}}',
	'gitGraphOperations.discard.done': 'Se han descartado tus cambios.',
	'gitGraphOperations.discard.new':
		'{count, plural, one {Se elimina # archivo nuevo:} other {Se eliminan # archivos nuevos:}}',
	'gitGraphOperations.discard.onlyNew':
		'Solo hay archivos nuevos. Se conservan a menos que los elimines también.',
	'gitGraphOperations.discard.submit': 'Descartar cambios',
	'gitGraphOperations.discard.title': 'Descartar todos los cambios sin confirmar',
	'gitGraphOperations.discard.unread':
		'Todos los archivos modificados vuelven a como estaban en la última confirmación.',
	'gitGraphOperations.discard.untracked':
		'{count, plural, one {Eliminar también # archivo nuevo} other {Eliminar también # archivos nuevos}}',
	'gitGraphOperations.drop.back': 'Mover {name} de vuelta a {onto}…',
	'gitGraphOperations.drop.compare': 'Comparar {name} con {onto}',
	'gitGraphOperations.drop.forward': 'Avanzar {name} hasta {onto}',
	'gitGraphOperations.drop.merge': 'Combinar {name} en {onto}…',
	'gitGraphOperations.drop.move': 'Mover {name} a {onto}…',
	'gitGraphOperations.drop.pick':
		'{count, plural, one {Copiar {name} en {onto}…} other {Copiar # confirmaciones en {onto}…}}',
	'gitGraphOperations.drop.pull':
		'Incorporar cambios de {name} en {onto}{asks, select, true {…} other {}}',
	'gitGraphOperations.drop.push': 'Insertar {name} en {onto}{asks, select, true {…} other {}}',
	'gitGraphOperations.drop.rebase': 'Poner {name} encima de {onto}…',
	'gitGraphOperations.drop.update': 'Actualizar {onto} desde {name}',
	'gitGraphOperations.edit.action': 'Qué hacer con {name}',
	'gitGraphOperations.edit.done':
		'{count, plural, one {Se ha editado # confirmación} other {Se han editado # confirmaciones}} de {branch}.',
	'gitGraphOperations.edit.drop': 'Quitar',
	'gitGraphOperations.edit.fixup': 'Unir, sin su mensaje',
	'gitGraphOperations.edit.keep': 'Conservar',
	'gitGraphOperations.edit.move': 'Mover {name}; también se puede arrastrar',
	'gitGraphOperations.edit.noneBelow': 'Debajo no hay nada con lo que unirla.',
	'gitGraphOperations.edit.noneLeft': 'Tiene que quedar al menos una confirmación.',
	'gitGraphOperations.edit.reword': 'Cambiar mensaje',
	'gitGraphOperations.edit.squash': 'Unir con la de debajo',
	'gitGraphOperations.edit.submit': 'Aplicar',
	'gitGraphOperations.edit.summary':
		'La más reciente está arriba. Arrastra las confirmaciones para cambiar su orden.',
	'gitGraphOperations.edit.title':
		'{count, plural, one {Editar la última confirmación} other {Editar las últimas # confirmaciones}} de {branch}',
	'gitGraphOperations.failure.behind': '{upstream} tiene confirmaciones que todavía no tienes.',
	'gitGraphOperations.failure.copy': 'No se pudo copiar.',
	'gitGraphOperations.failure.dirty':
		'{count, plural, =0 {Tus cambios sin confirmar lo impiden.} one {Tus cambios sin confirmar en {files} lo impiden.} =2 {Tus cambios sin confirmar en {files} lo impiden.} other {Lo impiden tus cambios sin confirmar en # archivos, entre ellos {files}.}}',
	'gitGraphOperations.failure.long':
		'Es demasiado para una sola vez. Acorta el texto o elige menos confirmaciones y vuelve a intentarlo.',
	'gitGraphOperations.failure.nothingToCopy':
		'{branch} ya tiene estos cambios, así que no se ha añadido nada.',
	'gitGraphOperations.failure.nothingToUndo':
		'{branch} ya no tiene estos cambios, así que no había nada que deshacer.',
	'gitGraphOperations.failure.noUpstream':
		'{gone, select, true {La rama remota que seguía {branch} ya no existe.} other {{branch} todavía no sigue ninguna rama remota.}}',
	'gitGraphOperations.failure.operation':
		'Todavía hay una combinación o una fusión mediante cambio de base en curso. Termínala o anúlala antes.',
	'gitGraphOperations.failure.own':
		'{branch} tiene confirmaciones propias, así que no puede avanzar sin más. Cambia a ella e incorpora los cambios.',
	'gitGraphOperations.failure.remoteMoved':
		'El remoto ha cambiado desde tu última captura, así que no se ha insertado nada.',
	'gitGraphOperations.failure.stale':
		'Mientras tanto ha cambiado algo en el repositorio, así que no se ha modificado nada. Mira el gráfico y vuelve a intentarlo.',
	'gitGraphOperations.kept.all':
		'{count, plural, one {Sigue estando en {name}.} other {Siguen estando en {name}.}}',
	'gitGraphOperations.kept.lost':
		'{count, plural, one {No está en ninguna otra rama. Puedes recuperarla con Deshacer y, más adelante, desde «Posiciones anteriores de {branch}».} other {No están en ninguna otra rama. Puedes recuperarlas con Deshacer y, más adelante, desde «Posiciones anteriores de {branch}».}}',
	'gitGraphOperations.kept.others':
		'{count, plural, one {Sigue estando en otra rama.} other {Siguen estando en otras ramas.}}',
	'gitGraphOperations.kept.some':
		'{lost, plural, one {{name} no está en ninguna otra rama. Puedes recuperarla con Deshacer y, más adelante, desde «Posiciones anteriores de {branch}».} other {# de ellas no están en ninguna otra rama. Puedes recuperarlas con Deshacer y, más adelante, desde «Posiciones anteriores de {branch}».}}',
	'gitGraphOperations.look.branch': 'Seguir trabajando desde aquí',
	'gitGraphOperations.look.branchDetail': 'Crea una rama en esta confirmación y cambia a ella.',
	'gitGraphOperations.look.branchSubmit': 'Crear y cambiar',
	'gitGraphOperations.look.only': 'Solo echar un vistazo',
	'gitGraphOperations.look.onlyDetail':
		'Tus archivos quedan como estaban en esta confirmación. Las confirmaciones que hagas aquí no pertenecen a ninguna rama y es fácil perderlas.',
	'gitGraphOperations.look.submit': 'Cambiar',
	'gitGraphOperations.look.title': 'Cambiar a {name}',
	'gitGraphOperations.menu.branchFrom': 'Crear rama desde {name}…',
	'gitGraphOperations.menu.branchHere': 'Crear rama aquí…',
	'gitGraphOperations.menu.change': 'Editar esta confirmación',
	'gitGraphOperations.menu.clean': 'Limpiar ramas…',
	'gitGraphOperations.menu.combine': 'Unir con la confirmación de debajo…',
	'gitGraphOperations.menu.combineMany': 'Unir {count} confirmaciones en una…',
	'gitGraphOperations.menu.commit': 'Confirmar en Control de código fuente',
	'gitGraphOperations.menu.compareFiles': 'Comparar con tus archivos',
	'gitGraphOperations.menu.compareTwo': 'Comparar estas dos',
	'gitGraphOperations.menu.compareWith': 'Comparar con {branch}',
	'gitGraphOperations.menu.copy': 'Copiar',
	'gitGraphOperations.menu.copyHash': '{count, plural, one {Copiar hash} other {Copiar # hashes}}',
	'gitGraphOperations.menu.copyLink': 'Copiar vínculo',
	'gitGraphOperations.menu.copyMessage': 'Copiar mensaje',
	'gitGraphOperations.menu.copyName': 'Copiar nombre',
	'gitGraphOperations.menu.copyPath': 'Copiar ruta de acceso',
	'gitGraphOperations.menu.delete': 'Eliminar…',
	'gitGraphOperations.menu.deleteRemote': 'Eliminar en {remote}…',
	'gitGraphOperations.menu.deleteStash': 'Eliminar cambios guardados provisionalmente',
	'gitGraphOperations.menu.discard': 'Descartar todos los cambios…',
	'gitGraphOperations.menu.edit': 'Editar confirmaciones hasta aquí…',
	'gitGraphOperations.menu.fetch': 'Capturar',
	'gitGraphOperations.menu.look': 'Cambiar a esta confirmación…',
	'gitGraphOperations.menu.lookAt': 'Cambiar a {name}…',
	'gitGraphOperations.menu.merge': 'Combinar en {branch}…',
	'gitGraphOperations.menu.moveBack': 'Mover {branch} de vuelta aquí…',
	'gitGraphOperations.menu.moveHere': 'Mover {branch} aquí…',
	'gitGraphOperations.menu.moveOther': 'Mover otra rama aquí…',
	'gitGraphOperations.menu.pick': 'Copiar en {branch}…',
	'gitGraphOperations.menu.pickCurrent': 'Copiar en la rama actual',
	'gitGraphOperations.menu.pickMany': 'Copiar {count} confirmaciones en {branch}…',
	'gitGraphOperations.menu.positions': 'Posiciones anteriores de {branch}…',
	'gitGraphOperations.menu.prune': 'Olvidar ramas remotas borradas',
	'gitGraphOperations.menu.publish': 'Publicar…',
	'gitGraphOperations.menu.pull': 'Incorporar cambios',
	'gitGraphOperations.menu.push': 'Insertar',
	'gitGraphOperations.menu.pushTag': 'Insertar en {remote}',
	'gitGraphOperations.menu.pushUpTo':
		'{count, plural, =0 {Insertar hasta aquí} one {Insertar # confirmación hasta aquí} other {Insertar # confirmaciones hasta aquí}}',
	'gitGraphOperations.menu.rebase': 'Poner {branch} encima de esta…',
	'gitGraphOperations.menu.remove':
		'{count, plural, one {Quitar de {branch}…} other {Quitar # confirmaciones de {branch}…}}',
	'gitGraphOperations.menu.rename': 'Cambiar nombre…',
	'gitGraphOperations.menu.revert':
		'{count, plural, one {Deshacer sus cambios…} other {Deshacer los cambios de # confirmaciones…}}',
	'gitGraphOperations.menu.reword': 'Cambiar su mensaje…',
	'gitGraphOperations.menu.showWorkspace': 'Ir a {workspace}',
	'gitGraphOperations.menu.stash': 'Guardar cambios provisionalmente…',
	'gitGraphOperations.menu.stashApply': 'Aplicar y conservar',
	'gitGraphOperations.menu.stashBranch': 'Crear rama desde estos cambios…',
	'gitGraphOperations.menu.stashPop': 'Aplicar y eliminar',
	'gitGraphOperations.menu.switch': 'Cambiar a {name}',
	'gitGraphOperations.menu.tagHere': 'Crear etiqueta aquí…',
	'gitGraphOperations.menu.takeBack': 'Deshacer la última confirmación…',
	'gitGraphOperations.menu.update': 'Actualizar desde {upstream}',
	'gitGraphOperations.menu.upstream': 'Elegir la rama que sigue…',
	'gitGraphOperations.menu.web': 'Abrir en {site}',
	'gitGraphOperations.merge.always': 'Crear siempre una confirmación de combinación',
	'gitGraphOperations.merge.alwaysHint':
		'Así el historial muestra que estas confirmaciones venían de una rama propia.',
	'gitGraphOperations.merge.done': 'Se ha combinado {name} en {branch}.',
	'gitGraphOperations.merge.forward':
		'{branch} no tiene confirmaciones propias desde entonces, así que solo avanza hasta {name} (avance rápido).',
	'gitGraphOperations.merge.message': 'Mensaje de la nueva confirmación',
	'gitGraphOperations.merge.submit': 'Combinar',
	'gitGraphOperations.merge.summary':
		'{count, plural, one {Trae # confirmación a {branch}.} other {Trae # confirmaciones a {branch}.}}',
	'gitGraphOperations.merge.title': 'Combinar {name} en {branch}',
	'gitGraphOperations.merge.wayMerge': 'Combinar',
	'gitGraphOperations.merge.wayMergeDetail':
		'Conserva todas las confirmaciones y une las dos líneas en el historial.',
	'gitGraphOperations.merge.waySquash': 'En una sola confirmación',
	'gitGraphOperations.merge.waySquashDetail':
		'{branch} recibe todos los cambios en una confirmación nueva. Git no sabrá que {name} se ha combinado.',
	'gitGraphOperations.merge.wayStage': 'Combinar, pero confirmo yo',
	'gitGraphOperations.merge.wayStageDetail':
		'Los cambios quedan en Control de código fuente para que los revises y confirmes.',
	'gitGraphOperations.message.empty': 'Escribe un mensaje.',
	'gitGraphOperations.message.long': 'Este mensaje es demasiado largo.',
	'gitGraphOperations.message.longTogether': 'Entre todos, estos mensajes son demasiado largos.',
	'gitGraphOperations.move.branch': 'Rama',
	'gitGraphOperations.move.done': '{branch} está ahora en {name}.',
	'gitGraphOperations.move.submit': 'Mover rama',
	'gitGraphOperations.move.title': 'Mover una rama a {name}',
	'gitGraphOperations.name.becomes': 'Se llamará {name}.',
	'gitGraphOperations.name.beside': '{other} ya existe y Git no puede conservar los dos nombres.',
	'gitGraphOperations.name.empty': 'Escribe un nombre.',
	'gitGraphOperations.name.exists': '{name} ya existe.',
	'gitGraphOperations.pick.done':
		'{count, plural, one {Se ha copiado {name} en {branch}.} other {Se han copiado # confirmaciones en {branch}.}}',
	'gitGraphOperations.pick.origin': 'Anotar la confirmación original en el mensaje',
	'gitGraphOperations.pick.pause':
		'Si alguna tiene conflictos, la copia se detiene ahí y espera a que decidas.',
	'gitGraphOperations.pick.side':
		'Esta confirmación es una combinación. ¿Qué cambios hay que copiar?',
	'gitGraphOperations.pick.submit':
		'{count, plural, one {Copiar confirmación} other {Copiar # confirmaciones}}',
	'gitGraphOperations.pick.summary':
		'{count, plural, one {{branch} recibe una confirmación nueva con los mismos cambios. La original se queda donde está.} other {{branch} recibe # confirmaciones nuevas con los mismos cambios, de la más antigua a la más reciente. Las originales se quedan donde están.}}',
	'gitGraphOperations.pick.title':
		'{count, plural, one {Copiar {name} en {branch}} other {Copiar # confirmaciones en {branch}}}',
	'gitGraphOperations.position.amend': 'Última confirmación modificada',
	'gitGraphOperations.position.commit': 'Confirmación nueva',
	'gitGraphOperations.position.create': 'Rama creada',
	'gitGraphOperations.position.fetch': 'Actualizada desde la rama remota',
	'gitGraphOperations.position.merge': 'Combinación de {name}',
	'gitGraphOperations.position.now': 'Ahora',
	'gitGraphOperations.position.pick': 'Confirmación copiada',
	'gitGraphOperations.position.pull': 'Cambios incorporados',
	'gitGraphOperations.position.rebase': 'Cambio de base',
	'gitGraphOperations.position.rename': 'Nombre de la rama cambiado',
	'gitGraphOperations.position.reset': 'Rama movida',
	'gitGraphOperations.position.revert': 'Confirmación deshecha',
	'gitGraphOperations.positions.back': 'Mover {branch} de vuelta',
	'gitGraphOperations.positions.branchName': 'Nombre de la nueva rama',
	'gitGraphOperations.positions.empty': 'Git no guardó ningún registro de dónde estaba {branch}.',
	'gitGraphOperations.positions.field': 'Posiciones, la más reciente primero',
	'gitGraphOperations.positions.gone': 'Git ya ha eliminado esta confirmación.',
	'gitGraphOperations.positions.submit': 'Crear rama allí',
	'gitGraphOperations.positions.summary':
		'Todos los sitios donde ha estado {branch}, también lo que se quitó con un restablecimiento o un cambio de base. Elige lo que quieras recuperar.',
	'gitGraphOperations.positions.title': 'Posiciones anteriores de {branch}',
	'gitGraphOperations.preview.busy': 'Comprobando conflictos…',
	'gitGraphOperations.preview.clean': 'Sin conflictos.',
	'gitGraphOperations.preview.conflicts':
		'{count, plural, one {# archivo tiene conflictos. Una vez iniciada la operación, tú decides qué se queda:} other {# archivos tienen conflictos. Una vez iniciada la operación, tú decides qué se queda:}}',
	'gitGraphOperations.preview.failed': 'No se pudieron comprobar los conflictos.',
	'gitGraphOperations.preview.probably':
		'{count, plural, one {# archivo probablemente tendrá conflictos:} other {# archivos probablemente tendrán conflictos:}}',
	'gitGraphOperations.preview.probablyClean': 'Es poco probable que haya conflictos.',
	'gitGraphOperations.preview.unsupported':
		'El Git de esta máquina es demasiado antiguo para comprobar los conflictos de antemano.',
	'gitGraphOperations.publish.adds': '{name} ya existe. Tus confirmaciones se añaden a ella.',
	'gitGraphOperations.publish.name': 'Nombre en {remote}',
	'gitGraphOperations.publish.other': '{name} ya existe y tiene otras confirmaciones.',
	'gitGraphOperations.publish.remote': 'Remoto',
	'gitGraphOperations.publish.submit': 'Publicar',
	'gitGraphOperations.publish.summary':
		'Crea la rama en el remoto. A partir de entonces, {branch} la sigue.',
	'gitGraphOperations.publish.title': 'Publicar {branch}',
	'gitGraphOperations.pull.brought': 'De {upstream}',
	'gitGraphOperations.pull.done': 'Se han incorporado los cambios de {upstream} en {branch}.',
	'gitGraphOperations.pull.mergeDetail':
		'Conserva todas las confirmaciones como están y une las dos líneas con una confirmación de combinación.',
	'gitGraphOperations.pull.rebase': 'Poner mis confirmaciones encima',
	'gitGraphOperations.pull.rebaseDetail':
		'{count, plural, =0 {{branch} solo tiene combinaciones propias, así que solo avanza hasta {upstream}.} one {Tu confirmación se vuelve a crear después de las de {upstream}, así que el historial queda en una sola línea.} other {Tus # confirmaciones se vuelven a crear después de las de {upstream}, así que el historial queda en una sola línea.}}',
	'gitGraphOperations.pull.submit': 'Incorporar cambios',
	'gitGraphOperations.pull.summary':
		'{count, plural, one {# confirmación viene} other {# confirmaciones vienen}} de {upstream} y {own, plural, one {# está} other {# están}} solo aquí.',
	'gitGraphOperations.pull.title': 'Incorporar cambios de {upstream} en {branch}',
	'gitGraphOperations.push.force': 'Forzar inserción',
	'gitGraphOperations.push.forced': '{upstream} ahora es igual que {branch}.',
	'gitGraphOperations.push.nothing': 'Todo está ya en {upstream}.',
	'gitGraphOperations.push.pull': 'Incorporar cambios',
	'gitGraphOperations.push.pullAnyway': 'Incorporar de todos modos',
	'gitGraphOperations.push.pullFirst': 'Incorporar primero',
	'gitGraphOperations.push.rewrittenSummary':
		'Has cambiado confirmaciones después de insertarlas. Incorporar cambios trae de vuelta las antiguas junto a las nuevas; forzar la inserción las reemplaza, y quienes usen {upstream} lo notarán.',
	'gitGraphOperations.push.rewrittenTitle':
		'{upstream} todavía tiene la versión anterior de tus confirmaciones',
	'gitGraphOperations.push.summary':
		'{count, plural, one {Incorpora primero los cambios para conservarla. Al forzar la inserción, se descarta para todos los que usan {upstream}.} other {Incorpora primero los cambios para conservarlas. Al forzar la inserción, se descartan para todos los que usan {upstream}.}}',
	'gitGraphOperations.push.switchFirst': 'Cambiar a {branch}',
	'gitGraphOperations.push.switchSummary':
		'{count, plural, one {Cambia a {branch} e incorpora los cambios para conservarla. Al forzar la inserción, se descarta para todos los que usan {upstream}.} other {Cambia a {branch} e incorpora los cambios para conservarlas. Al forzar la inserción, se descartan para todos los que usan {upstream}.}}',
	'gitGraphOperations.push.title':
		'{count, plural, one {{upstream} tiene una confirmación que {branch} no tiene} other {{upstream} tiene # confirmaciones que {branch} no tiene}}',
	'gitGraphOperations.rebase.done': '{branch} ahora está encima de {name}.',
	'gitGraphOperations.rebase.forward':
		'{branch} no tiene confirmaciones propias, así que solo avanza hasta {name}.',
	'gitGraphOperations.rebase.merges':
		'{count, plural, one {Desaparece # confirmación de combinación. Lo que trajo se conserva como confirmaciones normales.} other {Desaparecen # confirmaciones de combinación. Lo que trajeron se conserva como confirmaciones normales.}}',
	'gitGraphOperations.rebase.submit': 'Fusionar mediante cambio de base',
	'gitGraphOperations.rebase.summary':
		'{count, plural, one {La confirmación que solo tiene {branch} se vuelve a crear después de {name}, así que el historial queda en una sola línea.} other {Las # confirmaciones que solo tiene {branch} se vuelven a crear después de {name}, así que el historial queda en una sola línea.}}',
	'gitGraphOperations.rebase.title': 'Poner {branch} encima de {name}',
	'gitGraphOperations.reference.name': '{name}',
	'gitGraphOperations.refused.apart': 'No son contiguas',
	'gitGraphOperations.refused.away': 'Sin conexión',
	'gitGraphOperations.refused.busy': 'Git está ocupado',
	'gitGraphOperations.refused.changes': 'No hay cambios sin confirmar',
	'gitGraphOperations.refused.closed': 'Repositorio no abierto',
	'gitGraphOperations.refused.current': 'Cambia antes a otra rama',
	'gitGraphOperations.refused.detached': 'No estás en una rama',
	'gitGraphOperations.refused.elsewhere': 'Fuera de {branch}',
	'gitGraphOperations.refused.first': 'Es la primera confirmación',
	'gitGraphOperations.refused.has': 'Ya está en {branch}',
	'gitGraphOperations.refused.long': 'Demasiadas confirmaciones',
	'gitGraphOperations.refused.main': 'Es la rama principal',
	'gitGraphOperations.refused.merge': 'Hay una combinación en medio',
	'gitGraphOperations.refused.mergeItself': 'Es una confirmación de combinación',
	'gitGraphOperations.refused.noBranch': 'No hay otra rama',
	'gitGraphOperations.refused.noRemote': 'No hay remotos',
	'gitGraphOperations.refused.nothing': 'Nada que limpiar',
	'gitGraphOperations.refused.operation':
		'{operation, select, merge {Termina antes la combinación} rebase {Termina antes el cambio de base} pick {Termina antes la selección exclusiva} other {Termina antes la reversión}}',
	'gitGraphOperations.refused.own': 'Tiene confirmaciones propias',
	'gitGraphOperations.refused.pullFirst': 'Incorpora primero los cambios',
	'gitGraphOperations.refused.sentence': '{reason}.',
	'gitGraphOperations.refused.switchFirst': 'Cambia antes a {branch}',
	'gitGraphOperations.refused.unpushed': 'Aún sin insertar',
	'gitGraphOperations.refused.unread': 'No se ha leído tan atrás',
	'gitGraphOperations.refused.upToDate': 'Al día',
	'gitGraphOperations.refused.worktree': 'Abierta en {place}',
	'gitGraphOperations.remove.done':
		'{count, plural, one {Se ha quitado {name} de {branch}.} other {Se han quitado # confirmaciones de {branch}.}}',
	'gitGraphOperations.remove.submit':
		'{count, plural, one {Quitar confirmación} other {Quitar # confirmaciones}}',
	'gitGraphOperations.remove.summary':
		'{count, plural, one {Lo que cambió también desaparece de tus archivos.} other {Lo que cambiaron también desaparece de tus archivos.}}',
	'gitGraphOperations.remove.title':
		'{count, plural, one {Quitar {name} de {branch}} other {Quitar # confirmaciones de {branch}}}',
	'gitGraphOperations.rename.keeps': '{upstream} conserva su nombre.',
	'gitGraphOperations.rename.submit': 'Cambiar nombre',
	'gitGraphOperations.rename.title': 'Cambiar el nombre de {branch}',
	'gitGraphOperations.reset.back': 'Mover {branch} de vuelta a {name}',
	'gitGraphOperations.reset.backDone': '{branch} vuelve a estar en {name}.',
	'gitGraphOperations.reset.comes':
		'{count, plural, one {{branch} recibe # confirmación que no tenía.} other {{branch} recibe # confirmaciones que no tenía.}}',
	'gitGraphOperations.reset.files': 'Qué pasa con tus archivos',
	'gitGraphOperations.reset.hard': 'Descartar todos los cambios',
	'gitGraphOperations.reset.hardDetail':
		'Tus archivos quedan como están en {name}. Los cambios sin confirmar se pierden para siempre.',
	'gitGraphOperations.reset.hardLoses':
		'{count, plural, one {# archivo tiene cambios sin confirmar que no se podrán recuperar:} other {# archivos tienen cambios sin confirmar que no se podrán recuperar:}}',
	'gitGraphOperations.reset.keep': 'Actualizar también los archivos',
	'gitGraphOperations.reset.keepDetail': 'Quedan como están en {name}.',
	'gitGraphOperations.reset.keepDetailStays':
		'Quedan como están en {name}. Los cambios que no has confirmado se conservan.',
	'gitGraphOperations.reset.leaves':
		'{count, plural, one {Esta confirmación sale de {branch}:} other {Estas # confirmaciones salen de {branch}:}}',
	'gitGraphOperations.reset.mixed': 'Conservar todos los cambios',
	'gitGraphOperations.reset.mixedDetail':
		'Tus archivos quedan exactamente como están. Lo que sea distinto aparece como cambios sin confirmar.',
	'gitGraphOperations.reset.soft': 'Conservar todos los cambios, listos para confirmar',
	'gitGraphOperations.reset.softDetail':
		'Lo mismo, pero ya almacenados provisionalmente, para que puedas volver a confirmarlos enseguida.',
	'gitGraphOperations.reset.submit': '{back, select, true {Mover de vuelta} other {Mover rama}}',
	'gitGraphOperations.reset.submitHard':
		'{back, select, true {Mover de vuelta y descartar} other {Mover y descartar}}',
	'gitGraphOperations.reset.takeBack': 'Deshacer {name}',
	'gitGraphOperations.reset.takeBackDone': 'Se ha deshecho {name}.',
	'gitGraphOperations.reset.takeBackSubmit': 'Deshacer',
	'gitGraphOperations.reset.takeBackSubmitHard': 'Deshacer y descartar',
	'gitGraphOperations.reset.to': 'Mover {branch} a {name}',
	'gitGraphOperations.revert.done':
		'{count, plural, one {Se han deshecho los cambios de {name}.} other {Se han deshecho los cambios de # confirmaciones.}}',
	'gitGraphOperations.revert.pause':
		'Si alguna tiene conflictos, se detiene ahí y espera a que decidas.',
	'gitGraphOperations.revert.side':
		'Esta confirmación es una combinación. ¿Qué cambios hay que deshacer?',
	'gitGraphOperations.revert.submit': 'Deshacer cambios',
	'gitGraphOperations.revert.summary':
		'{count, plural, one {Añade una confirmación que los revierte. La confirmación original permanece en el historial, así que es seguro incluso si otros ya la tienen.} other {Añade # confirmaciones que los revierten, de la más reciente a la más antigua. Las originales permanecen en el historial, así que es seguro incluso si otros ya las tienen.}}',
	'gitGraphOperations.revert.title':
		'{count, plural, one {Deshacer los cambios de {name}} other {Deshacer los cambios de # confirmaciones}}',
	'gitGraphOperations.reword.done': 'Se ha cambiado el mensaje.',
	'gitGraphOperations.reword.submit': 'Cambiar mensaje',
	'gitGraphOperations.reword.title': 'Cambiar el mensaje de {name}',
	'gitGraphOperations.save.hint':
		'El texto sin guardar se queda fuera de los cambios guardados provisionalmente.',
	'gitGraphOperations.save.label':
		'{count, plural, one {Guardar {name} antes} other {Guardar # archivos abiertos antes}}',
	'gitGraphOperations.shared.copies':
		'{kind, select, one {Esta confirmación ya está en {remote}. Al cambiarla se crea una segunda versión, junto a la que pueden tener otros.} all {Estas confirmaciones ya están en {remote}. Al cambiarlas se crea una segunda versión, junto a la que pueden tener otros.} other {{count, plural, one {# de estas confirmaciones ya está} other {# de estas confirmaciones ya están}} en {remote}. Al cambiarlas se crea una segunda versión, junto a la que pueden tener otros.}}',
	'gitGraphOperations.shared.local':
		'{branches, plural, one {{names} también tiene} other {{names} también tienen}} {kind, select, one {esta confirmación} all {estas confirmaciones} other {algunas de estas confirmaciones}} y {branches, plural, one {conserva} other {conservan}} {kind, select, one {la versión antigua} other {las versiones antiguas}}, así que se verán las dos.',
	'gitGraphOperations.shared.others': '{count, plural, one {# rama más} other {# ramas más}}',
	'gitGraphOperations.shared.rewrite':
		'{kind, select, one {Esta confirmación ya está en {remote}.} all {Estas confirmaciones ya están en {remote}.} other {{count, plural, one {# de estas confirmaciones ya está} other {# de estas confirmaciones ya están}} en {remote}.}} {branch} necesitará una inserción forzada, que notarán quienes usen esa rama.',
	'gitGraphOperations.side.detail': 'Comparado con {name}',
	'gitGraphOperations.side.label': 'Lo que {other} aportó a {name}',
	'gitGraphOperations.stash.done':
		'Se han eliminado los cambios guardados provisionalmente {name}.',
	'gitGraphOperations.stash.submit': 'Guardar provisionalmente',
	'gitGraphOperations.stash.summary':
		'Tus archivos vuelven a la última confirmación. Los cambios quedan guardados provisionalmente, visibles en el gráfico, hasta que los apliques.',
	'gitGraphOperations.stash.title': 'Guardar provisionalmente tus cambios',
	'gitGraphOperations.stash.untracked':
		'{count, plural, one {Incluir # archivo nuevo} other {Incluir # archivos nuevos}}',
	'gitGraphOperations.stashBranch.summary':
		'La rama empieza en la confirmación sobre la que se guardaron los cambios, con esos cambios en tus archivos. Después se eliminan los cambios guardados provisionalmente.',
	'gitGraphOperations.switch.behind':
		'{count, plural, one {{branch} está # confirmación por detrás de {upstream}.} other {{branch} está # confirmaciones por detrás de {upstream}.}}',
	'gitGraphOperations.switch.other':
		'Ya tienes otra rama {name}, así que esta necesita un nombre distinto.',
	'gitGraphOperations.switch.update': 'Actualizar',
	'gitGraphOperations.tag.messageHint':
		'Con un mensaje, la etiqueta también indica quién la creó y cuándo.',
	'gitGraphOperations.tag.push': 'Insertarla también en {remote}',
	'gitGraphOperations.tag.pushed': 'Se ha insertado {name} en {remote}.',
	'gitGraphOperations.tag.submit': 'Crear etiqueta',
	'gitGraphOperations.tag.taken': '{remote} tiene otra etiqueta llamada {name}.',
	'gitGraphOperations.tag.title': 'Crear una etiqueta en {name}',
	'gitGraphOperations.tagDelete.done': 'Se ha eliminado la etiqueta {name}.',
	'gitGraphOperations.tagDelete.remote': 'Eliminarla también en {remote}',
	'gitGraphOperations.tagDelete.submit': 'Eliminar etiqueta',
	'gitGraphOperations.tagDelete.title': 'Eliminar la etiqueta {name}',
	'gitGraphOperations.undo.asideSummary':
		'{branch} vuelve a donde estaba y tus cambios sin confirmar vuelven como estaban. Se pierde lo que hayas hecho en tus archivos desde entonces.',
	'gitGraphOperations.undo.asideTitle': 'Volver a antes de este cambio',
	'gitGraphOperations.undo.moved':
		'{branch} ha cambiado desde entonces, así que esto ya no se puede deshacer aquí. Sus posiciones anteriores siguen ahí.',
	'gitGraphOperations.undo.movedDetached':
		'Desde entonces has cambiado de posición, así que esto ya no se puede deshacer aquí.',
	'gitGraphOperations.undo.positions': 'Posiciones anteriores…',
	'gitGraphOperations.undo.submit': 'Deshacer',
	'gitGraphOperations.upstream.field': 'Rama remota',
	'gitGraphOperations.upstream.none': 'Ninguna',
	'gitGraphOperations.upstream.submit': 'Guardar',
	'gitGraphOperations.upstream.summary': 'Incorporar cambios e insertar usan esta rama.',
	'gitGraphOperations.upstream.title': 'Elegir la rama remota que sigue {branch}',
	'gitGraphOperations.web.title': 'Abrir en la web',
	'gitGraphOperations.word.checkout': 'desproteger checkout',
	'gitGraphOperations.word.detached': 'HEAD desasociado',
	'gitGraphOperations.word.drop': 'drop',
	'gitGraphOperations.word.forward': 'avance rápido fast-forward',
	'gitGraphOperations.word.interactive': 'rebase interactivo',
	'gitGraphOperations.word.merge': 'merge',
	'gitGraphOperations.word.pick': 'selección exclusiva cherry-pick',
	'gitGraphOperations.word.pop': 'pop',
	'gitGraphOperations.word.prune': 'prune',
	'gitGraphOperations.word.rebase': 'cambio de base rebase',
	'gitGraphOperations.word.reflog': 'reflog',
	'gitGraphOperations.word.reset': 'restablecer reset',
	'gitGraphOperations.word.revert': 'revertir revert',
	'gitGraphOperations.word.squash': 'unir squash',
	'gitGraphOperations.word.stash': 'stash',
	'gitGraphOperations.word.upstream': 'ascendente upstream',
} as const satisfies Readonly<Partial<Record<GitGraphOperationsMessageId, string>>>;

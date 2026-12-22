import type { FileSearchMessageId } from '../en-US';

export const ptBRFileSearchMessages = {
	'fileSearch.actions.addCursors': 'Adicionar Cursores aos Resultados da Pesquisa',
	'fileSearch.actions.copy': 'Copiar',
	'fileSearch.actions.copyAll': 'Copiar Tudo',
	'fileSearch.actions.copyPath': 'Copiar Caminho',
	'fileSearch.actions.dismiss': 'Ignorar',
	'fileSearch.actions.excludeFileType': 'Excluir Tipo de Arquivo da Pesquisa',
	'fileSearch.actions.excludeFolder': 'Excluir Pasta da Pesquisa',
	'fileSearch.actions.expandRecursively': 'Expandir Recursivamente',
	'fileSearch.actions.findInFiles': 'Localizar nos Arquivos',
	'fileSearch.actions.focusNextResult': 'Focar no Próximo Resultado da Pesquisa',
	'fileSearch.actions.focusPreviousResult': 'Focar no Resultado Anterior da Pesquisa',
	'fileSearch.actions.goToFile': 'Ir para o Arquivo…',
	'fileSearch.actions.includeFileType': 'Incluir Tipo de Arquivo na Pesquisa',
	'fileSearch.actions.replaceInFiles': 'Substituir nos Arquivos',
	'fileSearch.actions.restrictToFolder': 'Restringir Pesquisa à Pasta',
	'fileSearch.actions.revealInExplorer': 'Revelar na Exibição do Explorador',
	'fileSearch.editor.category': 'Editor de Pesquisa',
	'fileSearch.editor.contextLines': 'Linhas de Contexto',
	'fileSearch.editor.copyToEditor': 'Copiar os resultados da pesquisa atual para um editor',
	'fileSearch.editor.decreaseContextLines': 'Diminuir Linhas de Contexto',
	'fileSearch.editor.deleteFileResults': 'Excluir Resultados do Arquivo',
	'fileSearch.editor.focusExcludes': 'Focar nos Arquivos a Excluir do Editor de Pesquisa',
	'fileSearch.editor.focusIncludes': 'Focar nos Arquivos a Incluir do Editor de Pesquisa',
	'fileSearch.editor.focusInput': 'Focar na Entrada do Editor de Pesquisa',
	'fileSearch.editor.increaseContextLines': 'Aumentar Linhas de Contexto',
	'fileSearch.editor.match': '{match} correspondido em {line} no arquivo {file}',
	'fileSearch.editor.new': 'Novo Editor de Pesquisa',
	'fileSearch.editor.noResults': 'Nenhum Resultado',
	'fileSearch.editor.open': 'Abrir Editor de Pesquisa',
	'fileSearch.editor.openInEditor': 'Abrir no editor',
	'fileSearch.editor.openNew': 'Abrir Novo Editor de Pesquisa',
	'fileSearch.editor.openResults': 'Abrir Resultados no Editor',
	'fileSearch.editor.openToSide': 'Abrir Novo Editor de Pesquisa ao Lado',
	'fileSearch.editor.run': 'Executar Pesquisa',
	'fileSearch.editor.searchAgain': 'Pesquisar Novamente',
	'fileSearch.editor.selectAllMatches': 'Selecionar Todas as Correspondências',
	'fileSearch.editor.summary':
		'{results, plural, one {# resultado} other {# resultados}} - {files, plural, one {# arquivo} other {# arquivos}}',
	'fileSearch.editor.title': 'Pesquisa: {name}',
	'fileSearch.editor.toggleCaseSensitive': 'Alternar Diferenciação de Maiúsculas e Minúsculas',
	'fileSearch.editor.toggleContextLines': 'Alternar Linhas de Contexto',
	'fileSearch.editor.toggleRegex': 'Alternar Uso de Expressão Regular',
	'fileSearch.editor.toggleWholeWord': 'Alternar Coincidir Palavra Inteira',
	'fileSearch.editor.untitled': 'Pesquisa',
	'fileSearch.quickOpen.fileResults': 'resultados de arquivos',
	'fileSearch.quickOpen.fileResultsTruncated':
		'resultados de arquivos (alguns arquivos não foram pesquisados)',
	'fileSearch.quickOpen.goToFile': 'Ir para o Arquivo',
	'fileSearch.quickOpen.goToLine': 'Ir para Linha/Coluna',
	'fileSearch.quickOpen.goToLineWithoutEditor':
		'Abra um editor de texto primeiro para ir para uma linha.',
	'fileSearch.quickOpen.goToOffset': 'Ir para Deslocamento',
	'fileSearch.quickOpen.helpPlaceholder':
		'Digite ? para obter ajuda sobre as ações que você pode executar aqui.',
	'fileSearch.quickOpen.helpRow': '{prefix}, {description}',
	'fileSearch.quickOpen.invalidLink': 'Link Inválido',
	'fileSearch.quickOpen.invalidLinkDescription':
		'Insira um link válido para abri-lo pela Abertura Rápida.',
	'fileSearch.quickOpen.linkNotOpened':
		'Não foi possível abrir o link. Talvez ele não tenha suporte ou a abertura tenha sido cancelada.',
	'fileSearch.quickOpen.noResults': 'Nenhum resultado correspondente',
	'fileSearch.quickOpen.noResultsTruncated':
		'Nenhum resultado correspondente (alguns arquivos não foram pesquisados)',
	'fileSearch.quickOpen.openLink': 'Abrir Link',
	'fileSearch.quickOpen.placeholder':
		'Pesquisar arquivos por nome (acrescente : para ir para a linha)',
	'fileSearch.quickOpen.recentlyOpened': 'abertos recentemente',
	'fileSearch.quickOpen.removeFromHistory': 'Remover de Abertos Recentemente',
	'fileSearch.quickOpen.searchActions': 'Pesquisar Ações',
	'fileSearch.quickOpen.searchFailed': 'Não foi possível pesquisar os arquivos',
	'fileSearch.quickOpen.searchText': 'Pesquisar Texto',
	'fileSearch.quickSearch.enterTerm': 'Insira um termo para pesquisar em todos os seus arquivos.',
	'fileSearch.quickSearch.match': 'Correspondência na posição {line}:{column} - {text}',
	'fileSearch.quickSearch.more': 'Mais',
	'fileSearch.quickSearch.moreFiles': 'Ver Mais Arquivos',
	'fileSearch.quickSearch.openFile': 'Abrir Arquivo',
	'fileSearch.quickSearch.openInSearchView': 'Abrir na Exibição de Pesquisa',
	'fileSearch.quickSearch.placeholder': 'Pesquisar texto nos arquivos do seu espaço de trabalho.',
	'fileSearch.undo.allFiles': 'Desfazer em {count} Arquivos',
	'fileSearch.undo.changed':
		'Não foi possível desfazer “{label}” em todos os arquivos porque foram feitas alterações em {names}',
	'fileSearch.undo.failed': 'Não foi possível desfazer “{label}”.',
	'fileSearch.undo.label': 'Edição do Espaço de Trabalho',
	'fileSearch.undo.question': 'Deseja desfazer “{label}” em todos os arquivos?',
	'fileSearch.undo.shortcut': 'Desfazer',
	'fileSearch.undo.thisFile': 'Desfazer neste Arquivo',
	'fileSearch.unsavedEntry': '{name} alterações não salvas',
	'fileSearch.view.asList': 'Exibir como Lista',
	'fileSearch.view.asTree': 'Exibir como Árvore',
	'fileSearch.view.cancel': 'Cancelar Pesquisa',
	'fileSearch.view.cancelled':
		'A pesquisa foi cancelada antes que algum resultado fosse encontrado - <again>Pesquisar novamente</again>',
	'fileSearch.view.clear': 'Limpar Resultados da Pesquisa',
	'fileSearch.view.clearedInput': 'Entrada Limpa',
	'fileSearch.view.collapseAll': 'Recolher Tudo',
	'fileSearch.view.emptySearch': 'Pesquisa Vazia',
	'fileSearch.view.excludes': 'arquivos a serem excluídos',
	'fileSearch.view.excludesPlaceholder': 'por exemplo, *.ts, src/**/exclude',
	'fileSearch.view.expandAll': 'Expandir Tudo',
	'fileSearch.view.fileMatches':
		'{count, plural, one {# correspondência encontrada} other {# correspondências encontradas}}',
	'fileSearch.view.fileRow':
		'{count} correspondências no arquivo {name} da pasta {folder}, resultado da pesquisa',
	'fileSearch.view.folderNotFound': 'Caminho de pesquisa não encontrado: {path}',
	'fileSearch.view.folderRow':
		'{count} correspondências na raiz da pasta {name}, resultado da pesquisa',
	'fileSearch.view.historyHint': '{placeholder} (⇅ para o histórico)',
	'fileSearch.view.includes': 'arquivos a serem incluídos',
	'fileSearch.view.includesPlaceholder': 'por exemplo, *.ts, src/**/include',
	'fileSearch.view.limitHit':
		'O conjunto de resultados contém apenas parte de todas as correspondências. Seja mais específico na pesquisa para restringir os resultados.',
	'fileSearch.view.matchCase': 'Diferenciar Maiúsculas de Minúsculas',
	'fileSearch.view.matchRow': '“{text}” na coluna {column} encontrou {match}',
	'fileSearch.view.matchWholeWord': 'Coincidir Palavra Inteira',
	'fileSearch.view.moreLines': '+ {count} linhas a mais',
	'fileSearch.view.noOpenEditorResults':
		'Nenhum resultado encontrado nos editores abertos. Revise as exclusões configuradas e verifique seus arquivos gitignore',
	'fileSearch.view.noOpenEditorResultsExcludes':
		'Nenhum resultado encontrado nos editores abertos excluindo “{excludes}” - <again>Pesquisar novamente em todos os arquivos</again>',
	'fileSearch.view.noOpenEditorResultsIncludes':
		'Nenhum resultado encontrado nos editores abertos correspondentes a “{includes}” - <again>Pesquisar novamente em todos os arquivos</again>',
	'fileSearch.view.noOpenEditorResultsIncludesExcludes':
		'Nenhum resultado encontrado nos editores abertos correspondentes a “{includes}” excluindo “{excludes}” - <again>Pesquisar novamente em todos os arquivos</again>',
	'fileSearch.view.noResults':
		'Nenhum resultado encontrado. Revise as exclusões configuradas e verifique seus arquivos gitignore',
	'fileSearch.view.noResultsExcludes':
		'Nenhum resultado encontrado excluindo “{excludes}” - <again>Pesquisar novamente em todos os arquivos</again>',
	'fileSearch.view.noResultsIncludes':
		'Nenhum resultado encontrado em “{includes}” - <again>Pesquisar novamente em todos os arquivos</again>',
	'fileSearch.view.noResultsIncludesExcludes':
		'Nenhum resultado encontrado em “{includes}” excluindo “{excludes}” - <again>Pesquisar novamente em todos os arquivos</again>',
	'fileSearch.view.omittedLongLines':
		'{count, plural, one {# linha correspondente era longa demais para ser mostrada e foi omitida} other {# linhas correspondentes eram longas demais para serem mostradas e foram omitidas}}.',
	'fileSearch.view.onlyChangedFiles':
		'Pesquisar apenas nos Arquivos Alterados (Controle do Código-Fonte)',
	'fileSearch.view.onlyOpenEditors': 'Pesquisar apenas nos Editores Abertos',
	'fileSearch.view.otherFiles': 'Outros arquivos',
	'fileSearch.view.otherFilesRow':
		'{count} correspondências fora das pastas pesquisadas, resultado da pesquisa',
	'fileSearch.view.preserveCase': 'Preservar Maiúsculas e Minúsculas',
	'fileSearch.view.progress': 'Pesquisando',
	'fileSearch.view.questionCancel': 'Cancelar',
	'fileSearch.view.refresh': 'Atualizar',
	'fileSearch.view.regexParseError': 'Erro ao analisar a expressão regular',
	'fileSearch.view.regexParseErrorDetail': 'Erro ao analisar a expressão regular: {detail}',
	'fileSearch.view.replace': 'Substituir',
	'fileSearch.view.replaceAll': 'Substituir Tudo',
	'fileSearch.view.replaceAllDisabled': 'Substituir Tudo (Envie a Pesquisa para Habilitar)',
	'fileSearch.view.replaceAllQuestion':
		'Substituir {occurrences, plural, one {# ocorrência} other {# ocorrências}} em {files, plural, one {# arquivo} other {# arquivos}}?',
	'fileSearch.view.replaceAllQuestionWith':
		'Substituir {occurrences, plural, one {# ocorrência} other {# ocorrências}} em {files, plural, one {# arquivo} other {# arquivos}} por “{replacement}”?',
	'fileSearch.view.replaceChanged':
		'Alguns arquivos foram alterados após a pesquisa e não foram substituídos: {names}',
	'fileSearch.view.replaceFailed': 'Não foi possível substituir em {names}.',
	'fileSearch.view.replacePreviewTitle': '{name} ↔ {name} (Visualização da Substituição)',
	'fileSearch.view.replaceRow': '“{text}” na coluna {column} substituir {match} por {replacement}',
	'fileSearch.view.replaced':
		'{occurrences, plural, one {# ocorrência substituída} other {# ocorrências substituídas}} em {files, plural, one {# arquivo} other {# arquivos}}.',
	'fileSearch.view.replacedWith':
		'{occurrences, plural, one {# ocorrência substituída} other {# ocorrências substituídas}} em {files, plural, one {# arquivo} other {# arquivos}} por “{replacement}”.',
	'fileSearch.view.resultCount':
		'{results, plural, one {# resultado} other {# resultados}} em {files, plural, one {# arquivo} other {# arquivos}}',
	'fileSearch.view.resultCountExcludesDisabled':
		'{count} - as configurações de exclusão e os arquivos de ignorar estão desabilitados (<enable>habilitar</enable>)',
	'fileSearch.view.resultCountOnlyOpenEditors':
		'{count} - pesquisando apenas nos arquivos abertos (<disable>desabilitar</disable>)',
	'fileSearch.view.searchFailed': 'Não foi possível pesquisar os arquivos.',
	'fileSearch.view.searchInWorkspace': 'Pesquisar em todo o espaço de trabalho',
	'fileSearch.view.searchInput': 'Pesquisar',
	'fileSearch.view.searchReturned': 'A pesquisa retornou {results} resultados em {files} arquivos',
	'fileSearch.view.searchUnavailable':
		'A pesquisa não está disponível: a ferramenta de pesquisa que acompanha o Orchbee está ausente ou danificada nesta máquina.',
	'fileSearch.view.symlinkLoops':
		'Os links simbólicos em “{folder}” não foram seguidos porque formam loops demais, então os resultados podem estar incompletos. Exclua as pastas que contêm os loops para evitar isso.',
	'fileSearch.view.title': 'Pesquisar',
	'fileSearch.view.toggleDetails': 'Alternar Detalhes da Pesquisa',
	'fileSearch.view.toggleReplace': 'Alternar Substituição',
	'fileSearch.view.treeLabel': '{count} - Pesquisa: {pattern}',
	'fileSearch.view.useExcludeSettings': 'Usar Configurações de Exclusão e Arquivos de Ignorar',
	'fileSearch.view.useRegex': 'Usar Expressão Regular',
} as const satisfies Readonly<Partial<Record<FileSearchMessageId, string>>>;

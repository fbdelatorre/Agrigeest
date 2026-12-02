# Consulta real do proprietário antes da ativação

Preview: https://6b0feba6a281b1d2158b54fb--agrigeest.netlify.app

O teste manual da cortesia foi confirmado no servidor: concessão e retirada registradas, organização fictícia cancelada e histórico preservado. Nenhum registro público mudou em relação ao backup conferido. O Grupo Delatorre continua com licença pendente e os controles comerciais desligados.

## Etapa preparada

Tela exclusiva de consulta do proprietário: licença, quatro usuários incluídos, equipe atual, aparelhos usados/limite, identidade dos usuários dos aparelhos e solicitações existentes. O proprietário é a conta já confirmada `fbdelatorre@gmail.com`, distinta da conta administrativa do gestor. O email não foi embutido no frontend público. Três vínculos administrativos existentes foram conferidos e preservados.

A propriedade está associada à organização operacional; `licenses.institution_id` ainda está vazio nessa licença inicial pendente. A consulta usa o vínculo operacional existente, sem preencher ou alterar esse campo. Não se deve tratar a ausência desse campo como motivo para reatribuir propriedade ou modificar perfis.

O build usa somente chave pública e identificadores públicos, sem segredo de instalação, chave de serviço ou credenciais de provedor. A conferência de titularidade ocorre também no servidor: `owner_devices` exige proprietário, sessão válida e ambiente correto; `workspace_team` exige proprietário da organização. A interface recusa outra conta antes de tentar esses RPCs, e o banco permanece como fronteira de segurança.

Não são oferecidos botões de registrar/autorizar/revogar aparelhos, mudar equipe, ativar licença, contratar ou efetuar cobranças. Não foram criados dispositivos ou solicitações. Esta tela não substitui o aplicativo agrícola, não transfere filas offline e não ocupa vaga de aparelho por apenas fazer login.

## Verificações

`prepare-hosted-owner-review.mjs --read-only` confirmou titularidade, três administradores, licença pendente, controles desligados e preservação dos dados públicos. Os RPCs reais de aparelhos/equipe foram executados como `authenticated` com identidade do proprietário em **BEGIN READ ONLY**, usando uma sessão existente, sem criar sessão ou mudar dados. A transação confirmou `transaction_read_only=on`, quatro usuários e seis aparelhos.

TypeScript e teste de navegador com respostas simuladas passaram: outra conta recusada, proprietário visualiza equipe/vagas, somente botões Entrar/Sair/Atualizar e layout em desktop/celular. O preview separado preservou o deploy principal; a verificação publicada abre a tela de login sem erros e não envia formulários. O teste manual de login/consulta pelo titular ainda precisa ser confirmado.

## Por que a autorização não foi ativada agora

As rotinas canônicas de autorização exigem licença operacional ativa. Ativá-las implicaria ligar controles comerciais e aprovar produção; não foi criada exceção para contornar esses requisitos. Ainda são necessárias a homologação do cliente agrícola completo e de suas filas, retorno operacional e demais evidências comerciais. Esta etapa prepara e valida a consulta real antes dessa ativação; não declara concluída a autorização de aparelhos.

Código anterior na tag `agrigest-antes-consulta-proprietario-2026-12-02`. Backup restaurado anterior e relatórios privados permanecem sob `checks.local`; não houve nova mutação remota nesta etapa. Main e site principal foram preservados.

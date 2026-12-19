<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="src/web/brand/pulsewatch-symbol-dark.svg">
    <img src="src/web/brand/pulsewatch-symbol-light.svg" width="76" height="76" alt="PulseWatch — guardião de três faces">
  </picture>
</p>

<h1 align="center">PulseWatch</h1>
<p align="center"><strong>Cada verificação importa.</strong></p>
<p align="center"><strong>Português (Brasil)</strong> · <a href="README.en.md" lang="en">English</a></p>
<p align="center">
  <a href="https://pulsewatch-six.vercel.app/" style="display:inline-flex;align-items:center;gap:.45rem;padding:.65rem 1.1rem;border:1px solid #c9c2b4;border-radius:999px;background:#f4f0e8;color:#252525;text-decoration:none;font-weight:600;">
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M3 8h9M8.5 4.5 12 8l-3.5 3.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
    Experimentar demo
  </a><br>
  <sub>A demonstração pública é somente leitura e usa dados simulados; a aplicação completa self-hosted roda localmente com autenticação, API e SQLite.</sub>
</p>

O PulseWatch 2.0 monitora a disponibilidade e o tempo de resposta de sites e APIs. O painel destaca indisponibilidades e reúne as verificações HTTP, os incidentes e as notificações internas de cada serviço.

![Visão geral com alerta de indisponibilidade, indicadores, curva de latência e lista de monitores](docs/screenshots/v2/visao-geral-desktop.png)

[Alertas](docs/screenshots/v2/alertas-desktop.png) · [Configurações no celular](docs/screenshots/v2/configuracoes-celular.png) · [Visão geral no celular](docs/screenshots/v2/visao-geral-celular.png)

Capturas da demonstração local da v2.0.0 com dados simulados. O link público abre a versão atualmente publicada.

## Explorar a demonstração

- Em **Visão geral**, abra o monitor indisponível e alterne entre 24 horas e 7 dias.
- Em **Monitores**, busque pelo nome ou endereço e abra o histórico de verificações.
- Em **Incidentes**, selecione um monitor para ver início, duração e recuperação das falhas.
- Em **Alertas**, filtre o histórico por monitor ou estado de leitura.
- Em **Configurações**, consulte as preferências simuladas da conta e dos monitores. A aplicação autenticada permite editá-las.

Para rodar a demonstração estática em loopback:

```sh
npm ci
npm run build:demo
npm run preview:demo
```

Abra `http://127.0.0.1:4173/`. As URLs `.test`, as verificações, os incidentes e os alertas são simulados. O build estático usa dados embutidos e funciona sem autenticação, API ou SQLite. A configuração de publicação serve apenas `dist/demo/`. [Configuração da demo](vercel.json)

## Executar a aplicação completa

Instale Node.js 24 e npm. O SQLite vem com o Node.js.

```sh
git clone https://github.com/oliverzxr/pulsewatch.git
cd pulsewatch
npm ci
npm run dev
```

Abra `http://127.0.0.1:5173/`, crie uma conta e entre. O Vite encaminha `/api` à porta `3001`. Para abrir a versão compilada, encerre o desenvolvimento, rode `npm run build` e `npm start`, e abra `http://127.0.0.1:3001/`. A rota `/api/health` confirma que o processo responde.

| Variável | Padrão local | Uso |
| --- | --- | --- |
| `PORT` | `3001` | Porta da API e do painel compilado |
| `DATABASE_PATH` | `data/pulsewatch.sqlite` | Arquivo SQLite |
| `CHECK_INTERVAL_MS` | `300000` | Intervalo entre verificações do mesmo monitor |
| `CHECK_TIMEOUT_MS` | `8000` | Prazo total para DNS, conexão, TLS e HTTP |
| `MONITORS_PER_ACCOUNT` | `10` | Limite de novos monitores por conta |
| `PULSEWATCH_DISABLE_SIGNUP` | Desativado | Defina `1` para desabilitar cadastro via navegador |
| `PUBLIC_ORIGIN` | Ausente | Origem HTTPS exata no modo externo compilado |
| `AUTH_SECRET` | Gerado localmente | Segredo da sessão, obrigatório em modo externo |

Defina as variáveis no processo que inicia a aplicação. Em loopback, o segredo gerado fica em `<DATABASE_PATH>.auth-key`. Preserve o banco e a chave para manter sessões entre reinícios. Cadastre endereços públicos que você tem autorização para consultar e use URLs sem segredos. O endereço completo fica no banco e aparece no painel da conta.

## Alertas e preferências

A primeira falha e a primeira recuperação de uma sequência geram alertas independentes. Verificações seguidas com o mesmo estado mantêm um único alerta por ocorrência. Os dois tipos começam habilitados. Em **Configurações**, cada monitor tem preferências próprias para indisponibilidade e recuperação. Mudanças nas preferências valem para os próximos eventos.

O contador em **Alertas** mostra os itens não lidos da conta. Cada item pode ser marcado como lido ou não lido. O histórico tem filtros por monitor e leitura. Ao remover um monitor, a aplicação conserva seus alertas com o nome da época e indica que ele foi removido. A conta também permite editar o nome de exibição e o período inicial do painel.

| Rota autenticada | Uso |
| --- | --- |
| `GET /api/alerts` | Histórico paginado por `before`, com filtros opcionais `monitorId` e `state` |
| `PATCH /api/alerts/:id` | Salva o estado de leitura com `{ "read": true }` ou `false` |
| `GET /api/settings` | Carrega a conta, o período e as preferências dos monitores |
| `PUT /api/settings/account` | Salva `name` e `period` |
| `PUT /api/settings/monitors/:id` | Salva os booleanos `outage` e `recovery` |

## Arquitetura e medições

- **Interface e API.** React, TypeScript e Vite no cliente. Um processo Node.js serve o build, a API HTTP e o agendador. O agendador mantém quatro vagas de execução e oito de fila globalmente e continua após o logout.
- **Sessão e dados.** Better Auth mantém sessões revogáveis em SQLite. A API aplica o escopo da conta a monitores, métricas, históricos e mutações. Excluir um monitor também exclui suas verificações.
- **Verificações.** O verificador envia `GET`, segue até quatro redirecionamentos e considera disponível uma resposta final `2xx`. A latência mede o tempo até os cabeçalhos finais. A disponibilidade usa verificações registradas nas janelas de 24 horas e 7 dias. Faixas vazias aparecem como “Sem dados”. O histórico mostra até 100 verificações recentes.
- **Incidentes.** Uma falha abre um incidente. A próxima verificação disponível encerra a sequência. A duração de um incidente aberto vai até o horário da consulta. O histórico preserva falhas que começaram antes do período selecionado.
- **Links diretos.** O fragmento `/#/monitores/1` abre o monitor. A aplicação completa exige sessão e propriedade do monitor. A demo estática usa o mesmo formato de link.

<details>
<summary>Operação, segurança e migração</summary>

O servidor escuta em loopback. Para modo externo, use o build compilado atrás de proxy HTTPS e configure a origem exata em `PUBLIC_ORIGIN` e um segredo aleatório de pelo menos 32 caracteres em `AUTH_SECRET`. O cadastro HTTP fica desabilitado nesse modo. A instalação atual usa um processo por banco.

As sessões usam cookies `HttpOnly`, `SameSite=Lax` e `Secure` em HTTPS. As senhas usam Argon2id. A API verifica a origem em mutações, aplica cotas e evita cache de dados privados. O verificador valida os resultados DNS, bloqueia endereços internos e reservados, fixa a conexão ao IP aprovado e repete a validação em cada redirecionamento.

Para provisionar uma conta, envie a senha por entrada padrão, a partir de um prompt oculto, para `npm run account -- create "Operador" operador@example.com`. Use o mesmo `DATABASE_PATH` da aplicação.

A migração da versão 3 do esquema SQLite para a 4 adiciona as preferências e o histórico de alertas em uma transação. As sessões, os monitores e as verificações existentes permanecem no banco. O histórico de alertas começa nas transições observadas após a atualização.

Na migração do MVP, monitores e verificações permanecem com seus IDs sob o titular reservado `pulsewatch-legacy`. Crie a conta de destino, faça backup do banco e execute `npm run account -- claim-legacy operador@example.com`. A transferência é atômica e para se houver uma URL duplicada.

</details>

## Testes

```sh
npm run typecheck
npm test
npm run build
npm run build:demo
npx playwright install chromium
npm run test:browser
```

A suíte Node cobre autenticação, isolamento, persistência, migrações, agendamento, verificações e alertas. O Playwright roda os dois builds em loopback e testa as transições de indisponibilidade e recuperação com verificações sintéticas e SQLite em memória. A verificação opcional de um destino público só roda quando `PULSEWATCH_TEST_URL` está definida. No Windows, `PLAYWRIGHT_CHANNEL=msedge` seleciona o Edge instalado. [Fluxo de CI](.github/workflows/ci.yml)

## Licença

[MIT](LICENSE). [Auditoria histórica do MVP](docs/auditoria-tecnica.md)

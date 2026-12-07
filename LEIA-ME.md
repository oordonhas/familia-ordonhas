# Família Ordonhas

App de tarefas da casa (Tatiane, Bruno, Melissa e Phelipi).

## O que tem aqui

| Arquivo | Pra que serve |
|---|---|
| `index.html` | O app |
| `manifest.json`, `icon-*.png`, `apple-touch-icon.png` | Ícone e nome quando instala na Tela de Início |
| `sw.js` | Guarda uma cópia do app no celular (abre sem internet) e recebe as notificações |
| `audio/` | Som das notificações e de tarefa concluída |
| `firestore.rules` | Regras de segurança do Firebase (colar no Firebase, passo 2) |
| `scripts/notificar.mjs` + `package.json` | Envia as notificações |
| `.github/workflows/notificacoes.yml` | Agenda os envios (8h, 20h e a cada 5 min) |
| `.github/workflows/manter-ativo.yml` | Uma vez por mês mantém os envios ligados (o GitHub desliga se o repositório ficar 60 dias parado) |

As **fotos da família não ficam aqui** (o repositório é público). Cada foto é colocada uma vez no app,
em **Ajustes → Fotos da família**, e fica guardada só no Firebase da família.

## Colocar no ar (uma vez só)

1. **Firebase → Firestore Database → Criar banco** (local `southamerica-east1`).
2. **Firestore → Regras:** apague o que estiver lá, cole o conteúdo de `firestore.rules` e toque em **Publicar**.
   Assim, só quem tem o código da casa consegue ver ou mudar alguma coisa, e o banco não expira em 30 dias.
3. **GitHub:** suba todos os arquivos desta pasta (inclusive a pasta escondida `.github`) e ligue
   **Settings → Pages → Deploy from a branch → main / (root)**.
4. **GitHub → Settings → Secrets and variables → Actions → New repository secret** (os 6 abaixo).
5. **GitHub → Settings → Actions → General → Workflow permissions → Read and write permissions → Save**
   (precisa disso pro "manter ativo" funcionar).
6. Abra o link do app **com o código no final**, assim: `https://SEU-USUARIO.github.io/familia-ordonhas/#CODIGO-DA-CASA`
   e mande esse link pra família. Depois de aberto uma vez, o celular lembra o código.
7. Em cada iPhone: Safari → Compartilhar → **Adicionar à Tela de Início**, abrir pelo ícone e tocar em
   **Ajustes → Ativar notificações**.
8. Coloque as fotos de todo mundo (e a dos cachorros) em **Ajustes → Fotos da família**.

## Secrets do repositório

| Nome | Valor |
|---|---|
| `FIREBASE_API_KEY` | o `apiKey` do firebaseConfig |
| `FIREBASE_PROJECT_ID` | o `projectId` do firebaseConfig |
| `CASA_CODIGO` | o código da casa (o mesmo do link) |
| `VAPID_PUBLIC` | chave pública das notificações |
| `VAPID_PRIVATE` | chave privada das notificações — nunca colocar em arquivo |
| `VAPID_SUBJECT` | `mailto:` + seu e-mail |

O código da casa precisa ter **pelo menos 16 caracteres** e ser aleatório (ninguém consegue adivinhar).
Não poste o link com o código em lugar público.

## Notificações

- **8h:** cada um recebe o que tem pro dia, e quem deixou algo de ontem sem marcar recebe um lembrete.
- **20h:** quem ainda tem tarefa pendente recebe um lembrete.
- **A cada 5 min:** obrigação nova na Agenda (só pra quem vai fazer), lembrete perto do horário,
  "Vou ao mercado", e pedidos de troca do dia de lavar roupa.

O GitHub às vezes atrasa os envios agendados em alguns minutos (até uns 15–30 nos horários cheios).
Por isso os lembretes têm uma margem de tempo.

Pra testar na hora: aba **Actions** → *Notificações da casa* → **Run workflow** → escolha `manha`, `noite` ou `novas`.

No iPhone, as notificações só funcionam com o app aberto pelo ícone da Tela de Início e o iOS 16.4 ou mais novo.

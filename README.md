# Bem-me-quer

Um jardim para administrar pretendentes. Cada um é uma flor: quanto mais pontos, mais alto o caule. Os prós dão cor às pétalas e os contras murcham.

No ar em https://bem-me-quer.bmjtech.com.br

## Pontuação

De 0 a 100. A base é a média de cinco notas de 0 a 5 (química, bom humor, carinho, conversa e responsabilidade). Cada pró soma e cada contra tira 3, 6 ou 9 pontos, conforme o peso.

## Como funciona

- `site/`: a página, sem dependências nem etapa de build.
- `server/`: Node com SQLite embutido (`node:sqlite`), também sem dependências. Serve a página e a API.
- `site/model.js`: a validação de um pretendente, usada pelos dois lados.

O acesso exige sessão no login central. O servidor repassa só o cookie de sessão ao login, recebe o `id` do usuário e filtra tudo por ele: cada pessoa só vê o próprio jardim. Escritas só são aceitas quando a origem é `PUBLIC_URL`.

Conselheiros entram sem conta, por um link individual (`/conselho#<código>`). O código fica depois do `#`, então não vai para os logs, e o banco guarda só o hash dele. Cada conselheiro vê nomes, notas, prós e contras de quem está no jardim, e só os próprios pitacos. Remover o conselheiro invalida o link e apaga os pitacos dele. Pitacos não mudam a pontuação.

Os dados ficam em um arquivo SQLite no volume `/data`. "Baixar cópia" e "Abrir cópia" exportam e importam um JSON.

**Este repositório é público: não versione cópias exportadas nem o banco.**

## Variáveis de ambiente

| Variável     | Para quê                                                      |
| ------------ | ------------------------------------------------------------- |
| `PUBLIC_URL` | Endereço público do site, para conferir a origem das escritas |
| `LOGIN_URL`  | Endereço público do login central                             |
| `DB_PATH`    | Arquivo do banco. Na imagem, `/data/bem-me-quer.db`           |
| `PORT`       | Porta. Padrão `3000`                                          |

## Rodar e testar

Precisa do Node 24.

```bash
mkdir -p data
PUBLIC_URL=http://localhost:3000 LOGIN_URL=https://login.bmjtech.com.br npm start
npm test
```

Em `localhost` a página abre, mas o cookie do login central não chega: ele só vale em `*.bmjtech.com.br`.

## Publicar

No Coolify, build pack **Dockerfile**, porta 3000, `PUBLIC_URL` e `LOGIN_URL` definidas e um volume persistente em `/data`. Sem o volume, os dados somem a cada publicação. A verificação de saúde é `/health`.

## Fontes

Bagel Fat One e Figtree, sob a SIL Open Font License. As licenças estão em `site/fonts/`.

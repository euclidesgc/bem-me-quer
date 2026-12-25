# Bem-me-quer

Um jardim para administrar pretendentes. Cada um é uma flor: quanto mais pontos, mais alto o caule. Os prós dão cor às pétalas e os contras murcham.

No ar em https://bem-me-quer.bmjtech.com.br

## Pontuação

De 0 a 100. A base é a média de cinco notas de 0 a 5 (química, bom humor, carinho, conversa e responsabilidade). Cada pró soma e cada contra tira 3, 6 ou 9 pontos, conforme o peso.

## Dados

Não há servidor de dados nem login. Tudo fica no `localStorage` do navegador. "Baixar cópia" e "Abrir cópia" exportam e importam um JSON.

**Este repositório é público: não versione cópias exportadas.**

## Rodar

```bash
python3 -m http.server 4173 --directory site
```

É um único `site/index.html`, sem dependências nem etapa de build.

## Publicar

O `Dockerfile` serve a pasta `site/` com nginx na porta 80. No Coolify, use o build pack **Dockerfile**.

## Fontes

Bagel Fat One e Figtree, sob a SIL Open Font License. As licenças estão em `site/fonts/`.

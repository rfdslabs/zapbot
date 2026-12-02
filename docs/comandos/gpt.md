# `/gpt` (`/ai`) · admin

Pergunta ao ChatGPT pela API da OpenAI e responde no chat. Respondendo uma mensagem, o texto dela
entra antes da pergunta. Enquanto espera, o bot aparece como "digitando..." e mostra um
`⏳ Processando o /gpt`, que vira a resposta. Sem pergunta, mostra a ajuda.

```text
/gpt explique o que é SSRF em 3 linhas
/ai qual a capital da Mongólia?
/gpt resuma              (respondendo uma mensagem)
/gpt qual a raça?        (respondendo uma foto; sem pergunta, descreve a foto)
/gpt                     (respondendo um áudio: a transcrição)
/gpt resuma esse áudio   (respondendo um áudio: o chat em cima da transcrição)
/gpt quais as datas?     (respondendo um documento de texto ou PDF)
/gpt -voz bom dia        → nota de voz
/gpt -voz fale animado   (respondendo uma mensagem: fala o texto dela, nesse estilo)
/gpt -usage 3            → consumo dos últimos 3 dias e os limites de agora
/gpt -prices             → atualiza a tabela de preços
/gpt -m                  → modelo atual e os aceitos
/gpt -m gpt-6-luna       → troca o modelo
/gpt -h                  → ajuda do comando
```

| Opção | Valor | Descrição |
|---|---|---|
| `-voz`, `-v` | | Responde com uma nota de voz. Respondendo uma mensagem, fala o texto dela (ou a transcrição, se for áudio), e o que você digitou vira o estilo da fala |
| `-status`, `-s` | | Acrescenta no rodapé o consumo da chamada. Com o setting `openai.status` ligado, ele aparece sempre |
| `-usage`, `-u` | `[dias]` | O consumo da OpenAI por dia e por modelo (de 1 a 31 dias; padrão 7) e os limites de agora. Veja [Consumo e saldo](#consumo-e-saldo) |
| `-prices` | | Atualiza o setting `openai.pricing` pela tabela de preços do site da OpenAI |
| `-model`, `-m` | `[modelo]` | Sem modelo, mostra o atual e a lista dos aceitos; com modelo, troca (setting `openai.api.model`) |

## Foto, áudio e documento

Respondendo uma mensagem com mídia, o `/gpt` usa o conteúdo dela:

- **Foto ou figurinha**: vai junto da pergunta (a legenda também). Sem pergunta, o `/gpt` descreve a
  imagem. A OpenAI lê JPEG, PNG, WebP e GIF de até 15 MB, e o modelo precisa ler imagem.
- **Áudio ou nota de voz**: é transcrito (setting `openai.transcribe.model`, padrão
  `gpt-transcribe`). Sem pergunta, ou só com "transcreva", a resposta é a transcrição; com outra
  pergunta, ela vai junto para o chat. Até 25 MB, em ogg, mp3, m4a, wav, webm ou flac.
- **Documento**: texto puro (txt, md, csv, json, código...) e PDF (pelo `pdftotext`, que já vem na
  imagem Docker). Até 10 MB; os primeiros 60 mil caracteres vão para o chat. PDF escaneado (só
  imagem) não tem texto para ler.

## Resposta em voz

O `-voz` usa o endpoint `v1/audio/speech` e manda a resposta como nota de voz. Os settings:

- `openai.tts.model` (padrão `gpt-4o-mini-tts`): só os `gpt-4o-*` seguem o estilo;
- `openai.tts.voice` (padrão `onyx`): `alloy`, `ash`, `ballad`, `coral`, `echo`, `fable`, `nova`,
  `onyx`, `sage`, `shimmer` ou `verse`;
- `openai.tts.instructions`: o estilo padrão, uma voz de robô. O texto digitado ao responder uma
  mensagem vale no lugar dele só naquela vez.

O texto falado tem no máximo 4096 caracteres.

## Formatação

O ChatGPT escreve em Markdown, que o WhatsApp não entende. O bot pede a ele a formatação do
WhatsApp e ainda converte o que vier: títulos viram negrito, `**negrito**` vira `*negrito*`, links
viram `texto (endereço)` e tabelas viram um bloco de código alinhado. Toda resposta começa com
`🤖`, o que também impede que ela seja lida como comando.

## Busca na web

O modelo só conhece o mundo até a data em que foi treinado (o `gpt-4o-mini`, até outubro de 2023).
Por isso o `/gpt` manda junto a data de hoje e, com o setting `openai.web` ligado (o padrão), deixa o
modelo buscar na web quando a pergunta pede: um número recente, uma notícia, um preço. A resposta
termina com os endereços consultados:

```text
🤖 A taxa de desemprego foi de 5,2% no terceiro trimestre de 2026, segundo o IBGE.

🔗 https://agenciabrasil.ebc.com.br/...
```

- A pergunta vai pela Responses API (`v1/responses`) com a ferramenta `web_search`; quem decide se
  busca é o modelo. O modelo que não aceita a ferramenta responde pelo chat simples, sem busca.
- A OpenAI cobra cada busca à parte, além dos tokens (as páginas lidas entram como tokens de
  entrada). O custo do rodapé conta só os tokens.
- `/set openai.web false` desliga: o `/gpt` volta a responder só com o que o modelo sabe.

## Consumo e saldo

Com o `-s` (ou o setting `openai.status` ligado), a resposta do `/gpt` e do `/ocr` termina com um
rodapé como este:

```text
📡 ⬆️ 471 B TX · ⬇️ 51 B RX · 🪙 25 tokens (📥 20 · 📤 5)
💵 ~$0.000006 · 🏦 saldo ~$8.49 de $10.00
```

- O custo é uma estimativa: os tokens vezes o preço do modelo no setting `openai.pricing`. Os
  preços são lidos do site da OpenAI pelo `/gpt -prices` e, sozinhos, a cada 15 dias
  (`openai.pricing.auto`). Modelo sem preço mostra `custo n/d`.
- O saldo só aparece com a chave de admin e o `openai.credit.total`, descritos abaixo.
- O rodapé vem desligado: `/set openai.status true` liga em toda resposta; o `-s` liga só naquela vez.

O `/gpt -usage` mostra o consumo por dia e por modelo, o gasto em dólares, os outros usos
(imagens, voz, transcrição) e os limites de agora da sua chave. O consumo vem da Usage API da
OpenAI, que só aceita uma **chave de admin** (`sk-admin-...`, criada em platform.openai.com ›
Organization › Admin keys): defina `OPENAI_ADMIN_KEY` no `config/.env` ou
`/set openai.admin.key <chave>`. Sem ela, o `-usage` mostra só os limites.

A API não informa o saldo da conta. Para ver `$usado/$total`, diga quanto comprou e desde quando:

```text
/set openai.credit.total 10
/set openai.credit.since 2026-11-01
```

## Escolhendo o modelo

O modelo vem do `OPENAI_MODEL` no `config/.env` ou, se ele estiver vazio, do setting
`openai.api.model` (padrão `gpt-4o-mini`). O `/gpt -m <modelo>` e o `/set openai.api.model <modelo>`
trocam o setting na hora; com o `OPENAI_MODEL` preenchido, ele continua tendo prioridade (o bot
avisa).

O bot usa o endpoint `v1/chat/completions`. A lista de IDs aceitos fica em `src/openai.js`;
`/gpt -m` mostra essa lista e o modelo selecionado.

| Família | IDs aceitos |
|---|---|
| GPT-6 | `gpt-6-astra`, `gpt-6.1-sol`, `gpt-6-sol`, `gpt-6-luna` |
| GPT-5.6 | `gpt-5.6-sol`, `gpt-5.6-terra`, `gpt-5.6-luna` |
| GPT-5 | `gpt-5.5`, `gpt-5.4`, `gpt-5.4-mini`, `gpt-5.4-nano`, `gpt-5.2`, `gpt-5.1` |
| GPT-4 | `gpt-4.1`, `gpt-4.1-mini`, `gpt-4o`, `gpt-4o-mini` |

A disponibilidade depende da conta usada pela API. Consulte os
[modelos](https://developers.openai.com/api/docs/models/all) e os
[preços da OpenAI](https://developers.openai.com/api/docs/pricing) para escolher.

## Configurando a chave

O `/gpt` precisa de uma API key da OpenAI (paga por uso: crie em
[platform.openai.com/api-keys](https://platform.openai.com/api-keys)). Ela é procurada nesta ordem:

1. `OPENAI_API_KEY` no `config/.env` (vale no próximo start);
2. o setting `openai.api.key`, que dá para trocar pelo WhatsApp sem reiniciar:
   `/set openai.api.key sk-proj-...` (exibido mascarado; `/set -reset openai.api.key` apaga).

Sem nenhuma das duas, perguntas respondem `API key da OpenAI não encontrada`. A consulta e a
configuração do modelo continuam disponíveis. O tempo máximo de espera segue a mesma ordem:
`OPENAI_TIMEOUT_MS` no `.env` ou o setting `openai.timeout.ms` (padrão 60000, de 5000 a 300000). Um
valor inválido no `.env` é ignorado (com aviso no log) e vale o setting. Para o modelo, veja
[Escolhendo o modelo](#escolhendo-o-modelo).

Detalhes:

- É restrito ao dono e aos admins extras (`+o`).
- Erros comuns têm resposta própria: chave inválida (`🔑`), limite ou créditos esgotados (`💸`) e
  demora maior que o timeout (`⏱️`). Os outros mostram a mensagem da API.
- As chaves (a normal e a de admin) nunca vão para o chat nem para o log.

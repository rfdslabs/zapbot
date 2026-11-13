# `/ocr` · admin

Lê o texto de uma foto pelo ChatGPT (visão) e responde só com ele, mantendo as quebras de linha e o
idioma original. Responda a foto com `/ocr` ou mande a foto com `/ocr` na legenda. Figurinhas
também valem.

```text
/ocr        (respondendo uma foto)
/ocr -s     → com o consumo no rodapé
```

| Opção | Valor | Descrição |
|---|---|---|
| `-status`, `-s` | | Acrescenta no rodapé o consumo da chamada (bytes, tokens, custo estimado e saldo). Com o setting `openai.status` ligado (o padrão), ele já aparece sempre |

Detalhes:

- Usa a chave e o modelo do [`/gpt`](gpt.md#configurando-a-chave) (`openai.api.model`): o modelo
  precisa ler imagem (os `gpt-4o*`, `gpt-4.1*` e mais novos leem).
- Imagem sem texto legível responde `🔎 Nenhum texto encontrado na imagem.`
- A OpenAI lê JPEG, PNG, WebP e GIF de até 15 MB.

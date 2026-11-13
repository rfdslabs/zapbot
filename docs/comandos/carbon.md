# `/carbon` · admin

Desenha o código numa imagem que parece uma janela de editor, com cores para comentários, textos,
números e palavras-chave. A imagem é feita no próprio bot (SVG convertido em PNG), sem serviço
externo. Várias linhas valem, e a cerca do Markdown (```` ``` ````) sai. Sem código, usa o texto da
mensagem respondida.

```text
/carbon console.log("oi")
/carbon -t light print(42)
/carbon              (respondendo uma mensagem com o código)
```

| Opção | Valor | Descrição |
|---|---|---|
| `-theme`, `-t` | `<dark\|light>` | O tema de cores: `dark` (padrão) ou `light`. Só vale no começo do comando |

Detalhes:

- Tudo depois de `/carbon` (e do `-t`, se houver) é código: um `-h` ou `-t` no meio do código não é
  opção. Só o `/carbon -h` sozinho mostra a ajuda.
- Até 60 linhas de 120 colunas; o resto é cortado. Tabs viram 4 espaços.

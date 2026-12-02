# `/say` (`/fale`) · admin

Fala um texto numa nota de voz, por uma voz da sua conta da [ElevenLabs](https://elevenlabs.io/),
as clonadas inclusive. A primeira palavra é a voz; o resto é o que ela fala.

```text
/say lula bom dia, companheiros
/fale bozo tá ok?
/say bozo bom dia en     → traduz e fala em inglês
/say lula bom dia japones
/say dilma               (respondendo uma mensagem: fala o texto dela)
/say dilma chines        (respondendo: o texto dela, em chinês)
/say -l                  → as vozes liberadas
```

| Opção | Valor | Descrição |
|---|---|---|
| *(nenhuma)* | `<voz> <texto> [idioma]` | A voz, o texto e, no fim, o idioma (padrão: português). Sem texto, fala o da mensagem respondida |
| `-list`, `-l` | | Lista as vozes liberadas; a que a conta não tem vem com ⚠️ |
| `-criar` | `<nome>` | Respondendo um áudio: cria uma voz a partir dele. Veja [Criar uma voz](#criar-uma-voz) |

## Idioma

A fala sai em português. Para outro idioma, ponha-o no fim do comando, pelo nome ou pelo código:

| Idioma | No fim do comando |
|---|---|
| Português (padrão) | `pt`, `pt_br`, `portugues` |
| Inglês | `en`, `ingles`, `english` |
| Japonês | `jp`, `japones`, `japanese` |
| Chinês (mandarim) | `zh`, `cn`, `chines`, `mandarim` |
| Espanhol | `esp`, `espanhol` |
| Francês | `fr`, `frances` |
| Alemão | `ger`, `alemao` |
| Italiano | `ita`, `italiano` |
| Coreano | `ko`, `kr`, `coreano` |
| Russo | `ru`, `russo` |

- Com um idioma que não é o português, o texto é **traduzido** antes de ser falado, pela OpenAI (a
  mesma chave do [`/gpt`](gpt.md)): você escreve em português e a voz fala em japonês. Sem a chave
  da OpenAI não há tradução: o texto vai como foi digitado, lido no idioma pedido.
- Acento e maiúsculas não importam (`Japonês`, `japones`). Os códigos `ja`, `de`, `es` e `it` não
  valem, porque são palavras do português: `/say bozo vem ja` fala "vem ja".
- Para terminar a fala com uma dessas palavras sem trocar de idioma, ponha o `pt` depois:
  `/say bozo eu falo ingles pt`.
- O idioma sozinho só vale respondendo uma mensagem: `/say bozo en`, sem resposta, fala "en".

## Vozes e limites

- **A voz** é a primeira palavra do nome dela na conta, sem diferenciar maiúsculas: a voz
  `Bella - Professional, Bright, Warm` é `bella`. Com nomes repetidos, vale a primeira.
- **As vozes liberadas** ficam no setting `elevenlabs.voices` (padrão: `lula`, `bozo`, `eneas`,
  `brown` e `dilma`). `/set elevenlabs.voices lula bozo fulano` troca a lista; vazia, valem todas
  as da conta. O bot relê a lista de vozes da conta a cada 10 minutos: uma voz nova aparece sem
  reiniciar.
- **O tamanho do texto** vai até o `elevenlabs.maxChars` (padrão: 500). A ElevenLabs cobra por
  caractere falado, da cota do seu plano.
- **O modelo** é o do setting `elevenlabs.model` (padrão: `eleven_v4`, o mais expressivo da
  ElevenLabs). `/set elevenlabs.model eleven_multilingual_v2` volta ao anterior.
- O áudio já vem em Ogg/Opus, o formato da nota de voz do WhatsApp. O bot não manda aviso de
  "Processando": a única mensagem é a nota de voz, quando fica pronta (ou o erro).

## Criar uma voz

Respondendo um áudio com `/say -criar <nome>` (ou `--criar`), o bot cria na sua conta da
ElevenLabs uma voz a partir dela, libera o nome no `elevenlabs.voices` e ela já vale no `/say`:

```text
/say -criar rafa         (respondendo um áudio seu)
/say rafa bom dia        → a voz nova
```

- **Enviado por você, vale qualquer áudio**: nota de voz, arquivo de áudio (um mp3, por exemplo) ou
  áudio encaminhado, mandado pelo número do bot.
- **Os seus outros números.** Se você usa mais de um WhatsApp, ponha os outros números no setting
  `elevenlabs.myNumbers` (`/set elevenlabs.myNumbers +5521999999999 +5511988888888`): o áudio
  enviado por eles vale como seu, sem pergunta. Só o dono altera essa lista.
- **De outra pessoa, só a nota de voz gravada por ela**, e com a autorização dela: o bot pergunta
  em cima do áudio, marcando a pessoa, e espera o *sim* dela no mesmo chat por 2 minutos. Com
  *não*, ou sem resposta, nada é criado; o *sim* de outra pessoa (o seu inclusive) não vale.
  Arquivo de áudio e áudio encaminhado por outra pessoa são recusados: podem ser a gravação de
  qualquer um.
- **O áudio** precisa de pelo menos 10 s de fala; perto de 1 minuto, sem ruído nem música de fundo,
  dá uma voz melhor.
- **O nome** tem de 2 a 20 letras, números, `_` ou `-`, e não pode repetir o de uma voz da conta.
- Cada voz ocupa uma vaga do seu plano da ElevenLabs. Para apagar uma, use o painel da ElevenLabs
  e tire o nome do `elevenlabs.voices`.

## Ajustes da fala

Valem para todas as vozes, em %, e mudam na hora com o `/set`, sem reiniciar:

| Setting | Padrão | O que faz |
|---|---|---|
| `elevenlabs.stability` | `40` | Mais baixo: mais emoção e variação de uma fala para outra. Mais alto: uniforme, monótona |
| `elevenlabs.similarity` | `85` | Mais alto: mais parecido com a gravação original, inclusive nos ruídos dela |
| `elevenlabs.style` | `30` | Realça o jeito de falar do original. Alto demais deixa a fala instável |
| `elevenlabs.speed` | `100` | Velocidade: de `70` (devagar) a `120` (rápido) |

```text
/set elevenlabs.stability 25   → mais solto, mais emoção
/set elevenlabs.speed 110      → um pouco mais rápido
```

Precisa de `ELEVENLABS_API_KEY` no `config/.env` ou do setting `elevenlabs.api.key`
(veja a [Configuração](../configuracao.md#elevenlabs-opcional)).

!!! warning "Voz clonada de gente de verdade"
    O áudio sai como uma nota de voz comum, sem marca de que é sintético, e pode ser encaminhado.
    Use para brincar com quem sabe que é o bot.

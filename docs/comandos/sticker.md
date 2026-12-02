# `/sticker`

O `/sticker` é o [`/get -sticker`](get.md): aceita uma URL, ou o reply numa mensagem com link, num
vídeo/GIF ou numa imagem, e devolve a figurinha. Nome e autor da figurinha vêm dos settings
`sticker.name` e `sticker.author`.

- **URL ou link respondido**: baixa o vídeo com o yt-dlp e faz a figurinha animada. Se o link não
  tiver vídeo (uma matéria, um post de foto), usa a miniatura da prévia do link.
- **Vídeo ou GIF respondido**: figurinha animada pelo ffmpeg.
- **Imagem respondida**: um quadrado 512x512 **enquadrado no meio da imagem**: numa foto deitada as
  laterais são cortadas, numa em pé o topo e a base. GIFs (imagem) mantêm a animação. Figurinhas
  (WebP) vão como estão.

O vídeo vira um quadrado 512x512 enquadrado no meio, com no máximo seis segundos: sem `-es`, os seis
segundos a partir do `-ss` (ou do início). Enquanto baixa e converte, o bot mostra
"⏳ Processando seu sticker, aguarde.", que vira "✅ Sticker criado com sucesso!" (ou o erro).

```text
(reply numa foto)                /sticker
(reply num link)                 /sticker
(reply num vídeo)                /sticker -ss 12            → de 0:12 a 0:18
(reply num link)                 /sticker -ss 10 -es 13     → de 0:10 a 0:13
(reply num vídeo)                /sticker -ss 01:10 -es 01:13 → de 1:10 a 1:13
(reply num vídeo)                /sticker -ss -10           → começa 10 s antes do fim (6 s)
/sticker https://www.instagram.com/p/XXXXXXXX/
```

| Opção | Valor | Descrição |
|---|---|---|
| `-txt` | `<texto>` | Figurinha animada com o texto, sem precisar responder nada. Veja [Figurinha de texto](#figurinha-de-texto) |
| `-say` | `<voz> <texto> [idioma]` | Figurinha com som, na voz da ElevenLabs. Veja [Figurinha com som](#figurinha-com-som) |
| `-audio`, `-a` | | Figurinha com o som de um áudio, em dois passos. Veja [Som de um áudio](#som-de-um-áudio) |
| `-bg` | `<cor>` | Com `-txt`: a cor de fundo, em `#RRGGBB` (padrão `#FFFFFF`, branco) |
| `-fg` | `<cor>` | Com `-txt`: a cor da letra, em `#RRGGBB` (padrão `#000000`, preto) |
| `-startSec`, `-ss` | `<tempo>` | Vídeo: começa neste ponto (padrão 0) e pega os 6 s seguintes. Em segundos (`12`, `1.5`) ou em `min:seg` (`01:12`). Com `-` na frente, conta do final (`-10`) |
| `-endSec`, `-es` | `<tempo>` | Vídeo: termina neste ponto, no mesmo formato do `-ss` (também com `-` na frente) e maior que o início; no máximo 6 s depois do `-ss` |
| `-verbose`, `-v` | | Mostra os parâmetros usados no yt-dlp/ffmpeg |
| `[url]` | | Link do vídeo; vale mais que a mensagem respondida |

Os limites e a proteção contra URLs da rede interna são os do [`/get`](get.md). A miniatura da
prévia, quando vem de outro endereço, passa pela mesma proteção.

## Figurinha de texto

O `-txt` cria uma figurinha animada com o texto, que **pisca** trocando as cores a cada meio
segundo: letra `-fg` no fundo `-bg`, depois o contrário. O texto quebra em linhas sozinho, e a letra
fica do maior tamanho que cabe.

```text
/sticker -txt "Bom dia!"                                → letra preta no fundo branco
/sticker -txt "Partiu praia?" -bg "#2980B9" -fg "#FFFFFF"
/sticker -txt Feliz aniversário, vó! -bg #C0392B -fg #fff
```

- O texto vai com ou sem aspas (até 200 caracteres); as cores, em `#RRGGBB` ou `#RGB`, com ou sem o
  `#`. A mesma cor no `-bg` e no `-fg` dá erro: o texto não apareceria.
- Tudo depois do `-txt` é texto. Antes dele, `-ss`, `-es`, `-v` ou uma URL dão erro: são do vídeo, e
  o `-txt` faz a figurinha só do texto (e ignora a mensagem respondida).
- Como é feita: o bot desenha os dois quadros em PNG (512x512) e o `ffmpeg` junta num WebP animado,
  que o WhatsApp aceita como figurinha sem conversão. Nome e autor vêm dos mesmos settings
  `sticker.name` e `sticker.author`.

## Figurinha com som

O `-say` põe som na figurinha: o texto falado por uma voz da sua conta da ElevenLabs (as mesmas do
[`/say`](say.md)) toca quando alguém toca na figurinha. Só para admins: cada fala gasta a cota da
ElevenLabs.

```text
(reply numa figurinha)           /sticker -say lula bom dia, companheiros   → a mesma figurinha, com som
(reply numa foto ou vídeo)       /sticker -say bozo tá ok?
(reply num vídeo)                /sticker -ss 5 -say dilma olha isso
/sticker -txt Fodase! -say bozo                → a figurinha de texto, falando "Fodase!"
/sticker -txt Bom dia! -say lula bom dia en    → falando em inglês
/sticker -say lula bom dia                     → sem imagem: "bom dia" vira a figurinha de texto
(reply num texto)                /sticker -say dilma                        → o texto respondido
```

- **Respondendo uma figurinha**, ela volta igual (animada continua animada), agora com o som.
- O `-say` vai até o fim da linha, como o `-txt`: o resto é a voz, o texto e, no fim, o idioma
  (como no `/say`: traduz e fala em outro idioma). Com `-txt` e `-say`, cada um termina onde o outro
  começa; sem texto no `-say`, ele fala o do `-txt`.
- O som tem no máximo 30 s (o WhatsApp toca três vezes seguidas). O texto vai até o
  `elevenlabs.maxChars`.
- **Onde o WhatsApp ainda não aceita** figurinha com som (o recurso é liberado aos poucos, por conta,
  e não vale em canal nem no Status), vai a figurinha e, logo abaixo, o som como nota de voz
  respondendo a ela; o bot avisa o porquê uma vez.

## Som de um áudio

O `-a` põe na figurinha o som de um áudio: uma nota de voz sua, um arquivo de áudio, um
encaminhado. Como uma mensagem só responde uma outra, são dois passos:

```text
(reply no áudio)                 /sticker -a
🔊 Som guardado por 10 min. Agora responda uma figurinha, foto, vídeo ou link com /sticker -a.
(reply na figurinha)             /sticker -a      → a mesma figurinha, com o som do áudio
(reply num vídeo)                /sticker -a -ss 3

(reply no áudio)                 /sticker -a -txt kkkk         → na hora: a figurinha de texto com o som
(reply no áudio)                 /sticker -a https://youtu.be/... → na hora: a figurinha do link com o som
```

- O som fica guardado **por 10 minutos, neste chat e só para quem o guardou**: num grupo, o áudio de
  um não vai parar na figurinha de outro. Nesse tempo vale para quantas figurinhas quiser; outro
  áudio troca o guardado.
- O áudio é cortado em 30 s e convertido para o formato do som de figurinha (Ogg/Opus).
- `-a` e `-say` juntos dão erro: a figurinha tem um som só.
- Onde o WhatsApp ainda não aceita figurinha com som, vale o mesmo do `-say`: o som vai logo abaixo,
  como nota de voz.

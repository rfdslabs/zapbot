/*
 * Comando /sticker.
 */

const { MessageMedia } = require('whatsapp-web.js');
const { baixarMidia } = require('./get');
const { gerarFala } = require('./say');

const { SEM_CHAVE, chaveElevenLabs, erroElevenLabs } = require('../elevenlabs');
const { paraSomDeFigurinha, responderFigurinhaComSom } = require('../figurinhaComSom');
const { printError, printInfo } = require('../log');
const { GetOptFromCommand } = require('../opcoes');
const { stickerMeta } = require('../settings');
const { MAX_CARACTERES, lerCor, stickerDeTexto } = require('../stickerTexto');
const { extractFirstUrl } = require('../util/url');

const definicao = () => require('./comandos.json').commands.find(c => c.cmd === '/sticker');

/*
 * O -say <voz> <texto> [idioma] vai até o fim da linha, como o -txt; com os dois, cada um termina
 * onde o outro começa ("/sticker -txt Fodase! -say bozo tá ok?").
 * @returns {{ say: string | null, resto: string }}  say null: não veio; resto: o comando sem ele
 */
function separarSay(args) {
    const s = String(args ?? '');
    const m = s.match(/(^|\s)-say(?=\s|$)/i);
    if (!m) return { say: null, resto: s };
    const inicio = m.index + m[1].length;
    const depois = s.slice(inicio + '-say'.length);
    const txt = depois.match(/(^|\s)-txt(?=\s|$)/i);
    const fim = txt ? txt.index : depois.length;
    return { say: depois.slice(0, fim).trim(), resto: `${s.slice(0, inicio)} ${depois.slice(fim)}`.trim() };
}

/*
 * /sticker -txt <texto> [-bg <cor>] [-fg <cor>]: o -bg e o -fg levam um valor
 * cada; o -txt, o resto (com ou sem aspas). Cores em #RRGGBB (ou #RGB).
 */
function lerTexto(args) {
    let resto = String(args ?? '');
    const tirar = (nome) => {
        const m = resto.match(new RegExp(`(^|\\s)-${nome}\\s+("[^"]*"|'[^']*'|\\S+)`, 'i'));
        if (!m) return undefined;
        resto = resto.replace(m[0], ' ');
        return m[2].replace(/^(["'])(.*)\1$/s, '$2');
    };
    const bg = tirar('bg');
    const fg = tirar('fg');
    const m = resto.match(/(^|\s)-txt(?:\s+([\s\S]*))?$/i);

    // Antes do -txt (depois dele é o texto): opções e URL do vídeo não combinam com ele
    const antes = m ? resto.slice(0, m.index) : '';

    return {
        comTexto: Boolean(m),
        comVideo: /(^|\s)(-(ss|es|startSec|endSec|v|verbose)(\s|$)|https?:\/\/)/i.test(antes),
        texto: (m?.[2] ?? '').trim().replace(/^(["'])(.*)\1$/s, '$2').trim(),
        bg: bg ?? '#FFFFFF',
        fg: fg ?? '#000000',
        semTxt: !m && (bg !== undefined || fg !== undefined)
    };
}

// O -bg/-fg sem -txt e o -txt com opções de vídeo: responde o erro e devolve false
async function textoValido(msg, t) {
    if (t.semTxt) {
        await msg.reply('❌ O -bg e o -fg são do -txt: /sticker -txt "Bom dia!" -bg "#FFFFFF" -fg "#000000"');
        return false;
    }
    if (t.comVideo) {
        await msg.reply('❌ O -txt não combina com -ss, -es, -v nem com uma URL: ele faz a figurinha só do texto.');
        return false;
    }
    return true;
}

async function stickerComTexto(msg, { texto, bg: bgDigitado, fg: fgDigitado }, som = null) {
    const [bg, fg] = [lerCor(bgDigitado), lerCor(fgDigitado)];
    const erro = !texto ? '❌ Informe o texto: /sticker -txt "Bom dia!"'
        : texto.length > MAX_CARACTERES ? `❌ Texto longo demais: até ${MAX_CARACTERES} caracteres.`
            : !bg ? `❌ -bg: "${bgDigitado}" não é uma cor. Use #RRGGBB (ex.: #FFFFFF).`
                : !fg ? `❌ -fg: "${fgDigitado}" não é uma cor. Use #RRGGBB (ex.: #000000).`
                    : bg === fg ? '❌ O -bg e o -fg são a mesma cor: o texto não apareceria.'
                        : null;
    if (erro) {
        await msg.reply(erro);
        return;
    }

    try {
        const webp = await stickerDeTexto(texto, { fg, bg });
        const figurinha = new MessageMedia('image/webp', webp, 'sticker.webp');
        const opcoes = { sendMediaAsSticker: true, ...stickerMeta() };
        await (som ? responderFigurinhaComSom(msg, figurinha, opcoes, som) : msg.reply(figurinha, null, opcoes));
    } catch (err) {
        printError('/sticker -txt:', err.message);
        await msg.reply(`❌ Não consegui gerar a figurinha: ${err.message}`);
    }
}

/*
 * /sticker é o /get -sticker: a URL, o link respondido ou a mídia respondida
 * (com -ss, -es e -v). Só o -txt é dele.
 */
/*
 * O -a (-audio) antes do -txt (depois dele é texto).
 * @returns {{ comA: boolean, resto: string }}  resto: o comando sem ele
 */
function separarA(args) {
    const s = String(args ?? '');
    const txt = s.match(/(^|\s)-txt(?=\s|$)/i);
    const antes = txt ? s.slice(0, txt.index) : s;
    const semA = antes.replace(/(^|\s)-(?:a|audio)(?=\s|$)/gi, ' ');
    if (semA === antes) return { comA: false, resto: s };
    return { comA: true, resto: `${semA} ${txt ? s.slice(txt.index) : ''}`.replace(/\s+/g, ' ').trim() };
}

async function cmdSticker(ctx) {
    const { say, resto: semSay } = separarSay(ctx.args);
    const { comA, resto } = separarA(semSay);
    const comOpcoes = () => ({ ...ctx, args: resto, opts: GetOptFromCommand(resto, definicao()) });
    if (say !== null && comA) {
        await ctx.msg.reply('❌ Escolha um som: o -say (a voz da ElevenLabs) ou o -a (um áudio).');
        return;
    }
    if (say !== null) {
        await stickerComSay(comOpcoes(), say);
        return;
    }
    if (comA) {
        await stickerComAudio(comOpcoes());
        return;
    }
    await stickerSemSom(ctx);
}

/*
 * O som guardado pelo /sticker -a (respondendo um áudio), por chat e por pessoa: num grupo, o som
 * de um não vai parar na figurinha de outro. Vale por SOM_GUARDADO_MS, para quantas figurinhas
 * quiser; um áudio novo troca o anterior.
 */
const SOM_GUARDADO_MS = 10 * 60_000;
const sonsGuardados = new Map();
const chaveDoSom = (msg) => `${msg.id?.remote ?? msg.from}|${msg.author ?? msg.from}`;

function somGuardado(msg) {
    const agora = Date.now();
    for (const [chave, { ate }] of sonsGuardados) if (ate < agora) sonsGuardados.delete(chave);
    return sonsGuardados.get(chaveDoSom(msg))?.som ?? null;
}

const ehAudio = (m) => Boolean(m?.hasMedia) && (['audio', 'ptt'].includes(m.type) || /^audio\//i.test(String(m?._data?.mimetype ?? '')));

const DICA_DO_A = 'Agora responda uma figurinha, foto, vídeo ou link com /sticker -a';

/*
 * /sticker -a: a figurinha com o som de um áudio, em dois passos. Respondendo um áudio, guarda o
 * som; depois, respondendo uma figurinha (volta igual, com o som), foto, vídeo ou link, usa ele.
 * Respondendo o áudio com -txt ou com uma URL, a imagem vem deles e a figurinha sai na hora.
 */
async function stickerComAudio(ctx) {
    const { msg, args, opts, quotedMsg } = ctx;
    const t = lerTexto(args);
    if (!(await textoValido(msg, t))) return;
    const comUrl = opts.argv.some(a => /^https?:\/\//i.test(a));

    let som;
    if (ehAudio(quotedMsg)) {
        try {
            const media = await quotedMsg.downloadMedia();
            if (!media?.data) throw new Error('ele pode não estar mais disponível no WhatsApp');
            som = await paraSomDeFigurinha(Buffer.from(media.data, 'base64'));
        } catch (err) {
            printError('/sticker -a:', err.message);
            await msg.reply(`❌ Não consegui usar o áudio: ${err.message}`);
            return;
        }
        if (!t.comTexto && !comUrl) {
            sonsGuardados.set(chaveDoSom(msg), { som, ate: Date.now() + SOM_GUARDADO_MS });
            await msg.reply(`🔊 Som guardado por ${SOM_GUARDADO_MS / 60_000} min. ${DICA_DO_A}.`);
            return;
        }
    } else {
        som = somGuardado(msg);
        if (!som) {
            await msg.reply('❌ Nenhum som guardado: responda primeiro um áudio com /sticker -a. ' +
                `Ele fica guardado por ${SOM_GUARDADO_MS / 60_000} min.`);
            return;
        }
    }

    if (t.comTexto) {
        await stickerComTexto(msg, t, som);
        return;
    }
    if (!comUrl && !(temImagem(opts, quotedMsg) && !ehAudio(quotedMsg))) {
        await msg.reply(`❌ Falta a imagem. ${DICA_DO_A} (ou use -txt).`);
        return;
    }
    await baixarMidia({ ...ctx, opts: { ...opts, opt: { ...opts.opt, sticker: true, audio: false } } }, { cmd: '/sticker', som });
}

// Para os testes
const limparSonsGuardados = () => sonsGuardados.clear();

const USO_DO_SAY = '❌ Use: /sticker -say <voz> <texto> [idioma], respondendo uma figurinha, foto, vídeo ou link ' +
    '(ou com -txt, ou sozinho: o texto falado vira a figurinha)';

// Tem de onde tirar a imagem: uma URL digitada, a mídia respondida ou o link da respondida
const temImagem = (opts, quotedMsg) => Boolean(opts.argv.some(a => /^https?:\/\//i.test(a)) || quotedMsg?.hasMedia ||
    quotedMsg?.links?.length || extractFirstUrl(quotedMsg?.body ?? ''));

/*
 * /sticker ... -say <voz> <texto> [idioma]: a figurinha com o som da fala, por uma voz da ElevenLabs
 * (as do /say). A imagem é a de sempre (a figurinha, foto, vídeo ou link respondido, ou a URL); com
 * -txt, a figurinha de texto. Sem imagem nem -txt, o texto falado vira a figurinha de texto. Sem
 * texto, fala o do -txt ou, sem imagem, o da mensagem respondida.
 */
async function stickerComSay(ctx, say) {
    const { msg, args, opts, quotedMsg } = ctx;
    // A fala gasta a cota da ElevenLabs: só para admins, como o /say
    if (!ctx.admin) {
        await msg.reply('❌ O -say do /sticker é só para admins.');
        return;
    }
    if (!chaveElevenLabs()) {
        await msg.reply(SEM_CHAVE('/sticker -say'));
        return;
    }
    const t = lerTexto(args);
    if (!(await textoValido(msg, t))) return;
    const comImagem = !t.comTexto && temImagem(opts, quotedMsg);
    const respondido = t.comTexto ? t.texto : comImagem ? '' : String(quotedMsg?.body ?? '').trim();

    let som;
    let falado;
    try {
        const fala = await gerarFala({ msg, pedido: say, respondido, cmd: '/sticker -say', uso: USO_DO_SAY });
        if (!fala) return;
        falado = fala.texto;
        som = await paraSomDeFigurinha(fala.audio);
    } catch (err) {
        printError('/sticker -say:', err.message);
        await msg.reply(err.response ? erroElevenLabs(err) : `❌ Não consegui preparar o som da figurinha: ${err.message}`);
        return;
    }
    printInfo(`> /sticker -say: ${som.length} bytes de som`);

    if (t.comTexto || !comImagem) {
        await stickerComTexto(msg, { ...t, texto: t.texto || falado }, som);
        return;
    }
    await baixarMidia({ ...ctx, opts: { ...opts, opt: { ...opts.opt, sticker: true } } }, { cmd: '/sticker', som });
}

async function stickerSemSom(ctx) {
    const { msg, args, opts } = ctx;
    const t = lerTexto(args);
    if (!(await textoValido(msg, t))) return;
    if (t.comTexto) {
        await stickerComTexto(msg, t);
        return;
    }

    await baixarMidia({ ...ctx, opts: { ...opts, opt: { ...opts.opt, sticker: true } } }, { cmd: '/sticker' });
}

module.exports = {
    cmdSticker,
    limparSonsGuardados
};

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
async function cmdSticker(ctx) {
    const { say, resto } = separarSay(ctx.args);
    if (say !== null) {
        await stickerComSay({ ...ctx, args: resto, opts: GetOptFromCommand(resto, definicao()) }, say);
        return;
    }
    await stickerSemSom(ctx);
}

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
    if (t.semTxt) {
        await msg.reply('❌ O -bg e o -fg são do -txt: /sticker -txt "Bom dia!" -bg "#FFFFFF" -fg "#000000"');
        return;
    }
    if (t.comVideo) {
        await msg.reply('❌ O -txt não combina com -ss, -es, -v nem com uma URL: ele faz a figurinha só do texto.');
        return;
    }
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
    if (t.semTxt) {
        await msg.reply('❌ O -bg e o -fg são do -txt: /sticker -txt "Bom dia!" -bg "#FFFFFF" -fg "#000000"');
        return;
    }
    if (t.comVideo) {
        await msg.reply('❌ O -txt não combina com -ss, -es, -v nem com uma URL: ele faz a figurinha só do texto.');
        return;
    }
    if (t.comTexto) {
        await stickerComTexto(msg, t);
        return;
    }

    await baixarMidia({ ...ctx, opts: { ...opts, opt: { ...opts.opt, sticker: true } } }, { cmd: '/sticker' });
}

module.exports = {
    cmdSticker
};

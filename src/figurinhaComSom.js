/*
 * Figurinha com som (WhatsApp, nov/2026): uma figurinha, animada ou não, que toca um áudio quando
 * tocada. A figurinha continua um WebP; o áudio sobe à parte (criptografado, como uma nota de voz)
 * e vai na mensagem da figurinha como stickerAudio (o StickerMessage.audioMessage do protocolo). O
 * WhatsApp Web já conhece o recurso (WAWebSoundStickerUtils), mas ele é liberado por conta
 * (sound_stickers_consumption_enabled): onde está desligado, ou num chat que não aceita (canal,
 * Status), vai a figurinha e, logo depois, o áudio como nota de voz respondendo a ela.
 *
 * Portado do upstream (src/soundSticker.js), sem a parte da interface web.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { MessageMedia } = require('whatsapp-web.js');

const { BIN_FFMPEG } = require('./constantes');
const { printError, printInfo } = require('./log');
const { capturarSaida } = require('./util/processos');

// O WhatsApp toca o som 3 vezes seguidas: um áudio longo é cortado
const SOM_MAX_SEGUNDOS = 30;
const OGG_OPUS = 'audio/ogg; codecs=opus';

/**
 * Qualquer áudio como Ogg/Opus mono, com no máximo SOM_MAX_SEGUNDOS: o formato do som da figurinha.
 * @param {Buffer} entrada
 * @returns {Promise<Buffer>}
 */
async function paraSomDeFigurinha(entrada) {
    const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'zapbot-som-'));
    try {
        const origem = path.join(pasta, 'entrada');
        const saida = path.join(pasta, 'som.ogg');
        fs.writeFileSync(origem, entrada);
        await capturarSaida(BIN_FFMPEG, ['-y', '-i', origem, '-t', String(SOM_MAX_SEGUNDOS),
            '-vn', '-ac', '1', '-ar', '48000', '-c:a', 'libopus', '-b:a', '48k', saida], 120_000);
        const som = fs.readFileSync(saida);
        if (!som.length) throw new Error('o áudio saiu vazio');
        return som;
    } finally {
        fs.rmSync(pasta, { recursive: true, force: true });
    }
}

/*
 * Sobe o áudio pelo WhatsApp Web (criptografado, como qualquer mídia) e devolve o stickerAudio da
 * mensagem, ou o motivo de não dar: { erro: 'gating' | 'chat' | <mensagem> }.
 */
async function subirSom(chatId, som) {
    const { client } = require('./cliente');
    if (!client?.pupPage) return { erro: 'sem a página do WhatsApp Web' };
    return client.pupPage.evaluate(async (chatIdAlt, data, mimetype) => {
        try {
            const gating = window.require('WAWebSoundStickerGating');
            if (!gating.isSoundStickerConsumptionEnabled()) return { erro: 'gating' };
            const wid = window.require('WAWebWidFactory').createWid(chatIdAlt);
            if (wid.isNewsletter?.() || wid.isStatus?.() || wid.isBot?.()) return { erro: 'chat' };
            const media = await window.WWebJS.processMediaData({ data, mimetype, filename: 'sticker.ogg' }, {});
            const j = media.toJSON ? media.toJSON() : media;
            // Números inteiros: o processMediaData dá a duração como texto ("1"), e os segundos do
            // protocolo (uint32) como texto ou fração travam o envio (a mensagem fica no ack 0)
            const int = (v) => (v == null || v === '' || Number.isNaN(Number(v)) ? undefined : Math.round(Number(v)));
            const stickerAudio = {
                directPath: j.directPath, deprecatedMms3Url: j.deprecatedMms3Url, mediaKey: j.mediaKey,
                mediaKeyTimestamp: int(j.mediaKeyTimestamp), filehash: j.filehash, encFilehash: j.encFilehash,
                size: int(j.size), mimetype: String(j.mimetype || mimetype).toLowerCase(), duration: Math.max(1, int(j.duration) ?? 1)
            };
            // A mesma conferência que o WhatsApp Web faz antes de enviar
            if (!window.require('WAWebSoundStickerUtils').isCompleteStickerAudio(stickerAudio)) {
                return { erro: `incompleto (${stickerAudio.mimetype})` };
            }
            return { stickerAudio };
        } catch (err) {
            return { erro: err.message };
        }
    }, chatId, som.toString('base64'), OGG_OPUS).catch(err => ({ erro: err.message }));
}

// Quanto o envio pode demorar (o waitUntilMsgSent responde quando o servidor do WhatsApp recebeu)
const ESPERA_DO_ENVIO_MS = 15_000;
let avisouAlternativa = false;

const AVISOS = {
    chat: 'ℹ️ Este chat não aceita figurinha com som: o som foi logo abaixo, como nota de voz.',
    recusada: 'ℹ️ O WhatsApp não aceitou a figurinha com som: o som foi logo abaixo, como nota de voz.'
};
const AVISO_PADRAO = 'ℹ️ A figurinha com som ainda não foi liberada para esta conta do WhatsApp: ' +
    'o som foi logo abaixo, como nota de voz. (Só aviso uma vez.)';

// A figurinha, depois o som como nota de voz respondendo a ela, e (uma vez) o porquê
async function alternativa(msg, figurinha, opcoes, som, motivo) {
    const enviada = await msg.reply(figurinha, null, opcoes);
    const voz = new MessageMedia(OGG_OPUS, som.toString('base64'), 'sticker.ogg');
    await (enviada?.reply ? enviada.reply(voz, null, { sendAudioAsVoice: true }) : msg.reply(voz, null, { sendAudioAsVoice: true }));
    if (avisouAlternativa) return;
    avisouAlternativa = true;
    await msg.reply(AVISOS[motivo] ?? AVISO_PADRAO, null, { linkPreview: false })
        .catch(err => printError('figurinha com som (aviso):', err.message));
}

/**
 * Responde com a figurinha com som; onde o WhatsApp não aceita, a figurinha e depois o som como
 * nota de voz respondendo a ela (e, uma vez, o porquê).
 * @param {object} msg       a mensagem a responder
 * @param {MessageMedia} figurinha  o WebP
 * @param {object} opcoes    as do envio da figurinha (sendMediaAsSticker, nome e autor)
 * @param {Buffer} som       Ogg/Opus, do paraSomDeFigurinha()
 * @returns {Promise<{ comSom: boolean, motivo?: string }>}
 */
async function responderFigurinhaComSom(msg, figurinha, opcoes, som) {
    const chatId = msg.id?.remote ?? msg.from;
    const subido = await subirSom(chatId, som);
    if (!subido.stickerAudio) {
        printInfo(`> Figurinha com som indisponível (${subido.erro}): a figurinha e o som como nota de voz`);
        await alternativa(msg, figurinha, opcoes, som, subido.erro);
        return { comSom: false, motivo: subido.erro };
    }
    // Um envio que o WhatsApp Web recusa fica no ack 0 ou lança: aí vai a alternativa, com o motivo no log
    const enviada = await Promise.race([
        msg.reply(figurinha, null, { ...opcoes, waitUntilMsgSent: true, extra: { stickerAudio: subido.stickerAudio } }),
        new Promise(r => setTimeout(() => r({ erro: `sem resposta em ${ESPERA_DO_ENVIO_MS / 1000} s` }), ESPERA_DO_ENVIO_MS).unref?.())
    ]).catch(err => ({ erro: err.message }));
    if (enviada?.ack >= 1) {
        printInfo(`> Figurinha com som enviada (${subido.stickerAudio.duration} s de áudio)`);
        return { comSom: true };
    }
    const motivo = enviada?.erro ?? `ack ${enviada?.ack ?? '?'}`;
    printError(`> Figurinha com som não entregue (${motivo}): a figurinha e o som como nota de voz`);
    await alternativa(msg, figurinha, opcoes, som, 'recusada');
    return { comSom: false, motivo };
}

// Para os testes: o aviso da alternativa volta a aparecer
const reiniciarAviso = () => { avisouAlternativa = false; };

module.exports = { SOM_MAX_SEGUNDOS, paraSomDeFigurinha, reiniciarAviso, responderFigurinhaComSom };

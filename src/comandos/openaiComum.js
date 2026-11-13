/*
 * O que os comandos da OpenAI (/gpt, /ocr) repartem: o aviso "Processando", o rodapé de status das
 * mídias, o erro de modelo que a conta não tem e a foto da mensagem. As chamadas e os erros da API
 * ficam no openaiChat.js.
 */

const { listarModelos, rodapeDeConsumo } = require('../openaiChat');
const { getSetting } = require('../settings');

/*
 * Como no /get: o "⏳ Processando…" sai antes da chamada e vira a resposta (o WhatsApp edita a mensagem).
 * Mídia não dá para editar: nela o aviso é apagado quando a mídia sai.
 */
const avisarProcessando = (msg, cmd) => msg.reply(`⏳ Processando o ${cmd}, aguarde.`, null, { linkPreview: false });

async function apagarAviso(aviso) {
    try {
        await aviso?.delete?.(true);
    } catch { /* fica o aviso: não atrapalha a resposta */ }
}

// Mídia (voz) não tem rodapé: com o status ligado, o consumo vai numa mensagem à parte
async function responderConsumo(msg) {
    const rodape = (await rodapeDeConsumo()).trim();
    if (rodape) await msg.reply(rodape);
}

// Para o erro de modelo: o setting do modelo, o filtro da lista de modelos da conta e o nome do recurso
const MODELO_DE_AUDIO = { setting: 'openai.transcribe.model', tipo: /whisper|transcribe|audio/i, nome: 'transcrição' };
const MODELO_DE_VOZ = { setting: 'openai.tts.model', tipo: /tts|speech|audio/i, nome: 'voz' };

/*
 * "The model 'x' does not exist": o setting aponta para um modelo que a conta não tem. Em vez do erro cru,
 * lista os que a chave vê (GET /v1/models) parecidos com o tipo pedido e diz como trocar.
 * @param {object} err
 * @param {{ setting: string, tipo: RegExp, nome: string }} o  o setting do modelo, o filtro da lista e o nome do recurso
 * @param {string} cmd  o comando que chamou (para o log)
 * @returns {Promise<string | null>}  null: o erro não é de modelo
 */
async function erroDoModelo(err, { setting, tipo, nome }, cmd) {
    const mensagem = err.response?.data?.error?.message ?? '';
    if (!/does not exist|model_not_found|not found/i.test(`${mensagem} ${err.response?.data?.error?.code ?? ''}`)
        || !/model/i.test(mensagem)) {
        return null;
    }

    const modelo = getSetting(setting);
    let candidatos = [];
    try {
        candidatos = (await listarModelos({ cmd })).filter(id => tipo.test(id));
    } catch { /* sem a lista, só o aviso */ }

    return `❌ O modelo ${modelo} não existe na sua conta da OpenAI (${nome}).\n` +
        (candidatos.length
            ? `💡 _A sua chave vê: ${candidatos.join(', ')}_\n`
            : '💡 _Não achei na lista da sua chave nenhum modelo parecido._\n') +
        `💡 _Troque com /set ${setting} <modelo>_`;
}

// A foto: só as que a OpenAI lê, e até um tamanho que não estoure a requisição
const TIPOS_DE_FOTO = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const FOTO_MAX_BYTES = 15 * 1024 * 1024;

const ehFoto = (m) => Boolean(m?.hasMedia) && ['image', 'sticker'].includes(m.type);

/**
 * A imagem de uma mensagem (foto ou figurinha), baixada em base64.
 * @param {object} m    a mensagem respondida ou a própria (a foto com a legenda "/ocr")
 * @param {string} cmd  o comando, para o aviso de tamanho
 * @returns {Promise<null | { imagem: { mimetype: string, data: string } } | { erro: string }>}
 *   null: a mensagem não é imagem
 */
async function imagemDaMensagem(m, cmd) {
    if (!ehFoto(m)) return null;

    const midia = await m.downloadMedia().catch(() => null);
    if (!midia?.data) return { erro: '❌ Não consegui baixar a imagem (ela pode ter expirado no WhatsApp).' };
    if (!TIPOS_DE_FOTO.includes(midia.mimetype)) {
        return { erro: `❌ A OpenAI não lê imagem ${midia.mimetype}: só ${TIPOS_DE_FOTO.map(x => x.split('/')[1]).join(', ')}.` };
    }
    if (midia.data.length * 0.75 > FOTO_MAX_BYTES) {
        return { erro: `❌ A imagem tem mais de ${FOTO_MAX_BYTES / 1024 / 1024} MB: é grande demais para o ${cmd}.` };
    }
    return { imagem: { mimetype: midia.mimetype, data: midia.data } };
}

module.exports = {
    MODELO_DE_AUDIO,
    MODELO_DE_VOZ,
    apagarAviso,
    avisarProcessando,
    ehFoto,
    erroDoModelo,
    imagemDaMensagem,
    responderConsumo
};

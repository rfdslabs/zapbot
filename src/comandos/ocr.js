/*
 * Comando /ocr: o texto de uma imagem, lido pelo ChatGPT (visão).
 *   /ocr, respondendo uma foto      → o texto da foto
 *   foto com a legenda "/ocr"       → o texto dela
 */

const { concluirAviso } = require('../cliente');
const { avisarProcessando, ehFoto, imagemDaMensagem } = require('./openaiComum');
const { SEM_CHAVE, chaveOpenAi, erroOpenAi, medirConsumo, perguntarAoChat, rodapeDeConsumo } = require('../openaiChat');

// O que o modelo responde quando a imagem não tem texto (para o bot trocar pelo aviso)
const SEM_TEXTO = 'NO_TEXT';

const OCR_INSTRUCOES = 'Você é um OCR. Responda só com o texto que aparece na imagem, mantendo as quebras de linha e o ' +
    'idioma original. Não descreva a imagem nem acrescente comentários. Se não houver texto legível, responda ' +
    `exatamente ${SEM_TEXTO}.`;

async function extrair({ msg, quotedMsg }) {
    if (!chaveOpenAi()) {
        await msg.reply(SEM_CHAVE('/ocr'));
        return;
    }

    const origem = [quotedMsg, msg].find(ehFoto);
    if (!origem) {
        await msg.reply('❌ Responda uma foto com /ocr (ou envie a foto com /ocr na legenda).');
        return;
    }

    const foto = await imagemDaMensagem(origem, '/ocr');
    if (foto.erro) {
        await msg.reply(foto.erro);
        return;
    }

    const aviso = await avisarProcessando(msg, '/ocr');
    try {
        const texto = await perguntarAoChat({
            cmd: '/ocr', sistema: OCR_INSTRUCOES, texto: 'Extraia o texto desta imagem.', imagem: foto.imagem
        });
        // O 📝 na frente também garante que a resposta nunca começa com "/" (ver marcarEnviadaPeloBot)
        const resposta = texto.trim() === SEM_TEXTO ? '🔎 Nenhum texto encontrado na imagem.' : `📝 ${texto}`;
        await concluirAviso(msg, aviso, `${resposta}${await rodapeDeConsumo()}`);
    } catch (err) {
        await concluirAviso(msg, aviso, erroOpenAi(err, '/ocr'));
    }
}

const cmdOcr = (ctx) => medirConsumo(ctx.opts?.given.has('status'), () => extrair(ctx));

module.exports = { cmdOcr };

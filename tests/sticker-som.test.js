/*
 * /sticker -say: a figurinha com som, na voz da ElevenLabs.
 */
const bot = require('./helpers/bot');

const { test, describe, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');

const { MessageMedia, client, criarMensagem, rede } = bot;
const sharp = require('sharp');

const VOZES = { voices: [{ voice_id: 'id-lula', name: 'Lula' }, { voice_id: 'id-bozo', name: 'bozo' }] };
const FIGURINHA = { mimetype: 'image/webp', data: Buffer.from('webp-animado').toString('base64') };

beforeEach(async () => {
    await bot.reiniciar();
    bot.src('elevenlabs').limparCacheDeVozes();
    bot.src('figurinhaComSom').reiniciarAviso();
    bot.src('comandos/sticker').limparSonsGuardados();
    await bot.setSetting('elevenlabs.api.key', 'sk_teste');
    rede.responder('get', 'api.elevenlabs.io/v2/voices', VOZES);
    rede.responder('post', 'api.elevenlabs.io/v1/text-to-speech', Buffer.from('OGGDATA'));
});

afterEach(() => { delete client.pupPage; });

const falas = () => rede.chamadas.filter(c => c.metodo === 'post' && c.url.includes('text-to-speech'));

// Responde `citada` com a linha, como o dono
function responder(linha, citada) {
    return bot.entregar(criarMensagem({ texto: linha, citada }));
}

const ehFigurinha = (e) => e.content?.mimetype === 'image/webp' && e.options.sendMediaAsSticker === true;
const ehNotaDeVoz = (e) => e.content instanceof MessageMedia && e.options.sendAudioAsVoice;

describe('/sticker -say', () => {
    test('respondendo uma figurinha: a mesma figurinha e, sem o recurso no WhatsApp, o som como nota de voz', async () => {
        const citada = criarMensagem({ tipo: 'sticker', midia: FIGURINHA });
        const enviadas = await responder('/sticker -say lula bom dia, companheiros', citada);

        const { url, cfg } = falas().at(-1);
        assert.equal(url, 'https://api.elevenlabs.io/v1/text-to-speech/id-lula');
        assert.equal(cfg.body.text, 'bom dia, companheiros');

        // O som passa pelo ffmpeg: Ogg/Opus mono, no máximo 30 s
        const ffmpeg = bot.processos.chamadas.find(c => c.bin.endsWith('ffmpeg'));
        assert.ok(ffmpeg.args.includes('libopus') && ffmpeg.args.join(' ').includes('-t 30'));

        assert.equal(enviadas.length, 3);
        assert.ok(ehFigurinha(enviadas[0]));
        assert.equal(enviadas[0].content.data, FIGURINHA.data, 'a figurinha volta igual');
        assert.ok(ehNotaDeVoz(enviadas[1]));
        assert.match(enviadas[2].texto, /ainda não foi liberada/);

        // O aviso só vem uma vez
        const depois = await responder('/sticker -say bozo tá ok?', citada);
        assert.equal(depois.length, 2);
    });

    test('com o recurso no WhatsApp: uma figurinha só, com o stickerAudio', async () => {
        const stickerAudio = { directPath: '/x', mediaKey: 'k', mimetype: 'audio/ogg; codecs=opus', duration: 2 };
        client.pupPage = { evaluate: async () => ({ stickerAudio }) };
        const enviar = client.sendMessage;
        client.sendMessage = async (...a) => Object.assign(await enviar.apply(client, a), { ack: 1 });
        try {
            const citada = criarMensagem({ tipo: 'sticker', midia: FIGURINHA });
            const enviadas = await responder('/sticker -say lula oi', citada);
            assert.equal(enviadas.length, 1);
            assert.ok(ehFigurinha(enviadas[0]));
            assert.equal(enviadas[0].options.waitUntilMsgSent, true);
            assert.deepEqual(enviadas[0].options.extra, { stickerAudio });
        } finally {
            client.sendMessage = enviar;
        }
    });

    test('-txt com -say: a figurinha de texto; sem texto no -say, fala o do -txt', async () => {
        const enviadas = await bot.executar('/sticker -txt Fodase! -say bozo');
        assert.equal(falas().at(-1).cfg.body.text, 'Fodase!');
        assert.ok(ehFigurinha(enviadas[0]));
        assert.ok(ehNotaDeVoz(enviadas[1]));

        // Com o -say antes: cada um termina onde o outro começa
        await bot.executar('/sticker -say lula bom dia -txt Partiu?');
        assert.equal(falas().at(-1).cfg.body.text, 'bom dia');
    });

    test('sem imagem: o texto falado vira a figurinha de texto (o original, não a tradução)', async () => {
        const enviadas = await bot.executar('/sticker -say lula bom dia');
        assert.equal(falas().at(-1).cfg.body.text, 'bom dia');
        assert.ok(ehFigurinha(enviadas[0]));
        assert.ok(sharp.entradas.some(e => JSON.stringify(e).includes('bom dia')), 'o texto desenhado é o falado');
    });

    test('respondendo um texto, sem texto no -say: fala o respondido', async () => {
        await responder('/sticker -say lula', criarMensagem({ texto: 'companheiros e companheiras' }));
        assert.equal(falas().at(-1).cfg.body.text, 'companheiros e companheiras');
    });

    test('respondendo uma figurinha sem texto no -say: o uso, sem gastar a ElevenLabs', async () => {
        const [r] = await responder('/sticker -say lula', criarMensagem({ tipo: 'sticker', midia: FIGURINHA }));
        assert.match(r.texto, /Use: \/sticker -say <voz> <texto>/);
        assert.equal(falas().length, 0);
    });

    test('voz que não existe: avisa e não envia nada', async () => {
        const [r] = await responder('/sticker -say fulano oi', criarMensagem({ tipo: 'sticker', midia: FIGURINHA }));
        assert.match(r.texto, /Não tenho a voz "fulano"/);
        assert.equal(falas().length, 0);
    });

    test('sem a chave da ElevenLabs: desativado', async () => {
        await bot.setSetting('elevenlabs.api.key', '');
        const [r] = await bot.responder('/sticker -say lula oi');
        assert.match(r, /API key da ElevenLabs não encontrada: o \/sticker -say está desativado/);
    });

    test('respondendo um vídeo: converte e manda a figurinha com o som', async () => {
        const citada = criarMensagem({ tipo: 'video', midia: { mimetype: 'video/mp4', data: Buffer.from('mp4').toString('base64') } });
        const enviadas = await responder('/sticker -say bozo olha isso', citada);
        assert.equal(falas().at(-1).cfg.body.text, 'olha isso');
        assert.match(enviadas[0].texto, /Sticker criado com sucesso/, 'o aviso de Processando vira a confirmação');
        assert.ok(enviadas.some(ehFigurinha));
        assert.ok(enviadas.some(ehNotaDeVoz));
    });

    test('quem usa o /sticker sem ser admin não usa o -say (gasta a ElevenLabs)', async () => {
        await bot.setSetting('bot.users', []);
        await bot.responder('/bot +v /Fulano/', { chat: bot.DONO.jid });
        const [r] = await bot.responder('/sticker -say lula oi', { de: bot.OUTRO.jid });
        assert.equal(r, '❌ O -say do /sticker é só para admins.');
        assert.equal(falas().length, 0);
    });

    test('sem o -say, o /sticker continua igual (a figurinha respondida, sem som)', async () => {
        const enviadas = await responder('/sticker', criarMensagem({ tipo: 'sticker', midia: FIGURINHA }));
        assert.equal(enviadas.length, 1);
        assert.ok(ehFigurinha(enviadas[0]));
        assert.equal(falas().length, 0);
    });
});

describe('/sticker -a', () => {
    const AUDIO = { mimetype: 'audio/ogg; codecs=opus', data: Buffer.from('minha-voz').toString('base64') };
    const audio = (opcoes = {}) => criarMensagem({ tipo: 'ptt', midia: AUDIO, ...opcoes });
    const figurinha = (opcoes = {}) => criarMensagem({ tipo: 'sticker', midia: FIGURINHA, ...opcoes });
    const entradasDoFfmpeg = () => bot.processos.chamadas.filter(c => c.bin.endsWith('ffmpeg'));

    test('em dois passos: guarda o som do áudio e põe na figurinha respondida (vale para várias)', async () => {
        const [guardado] = await responder('/sticker -a', audio());
        assert.match(guardado.texto, /^🔊 Som guardado por 10 min\. Agora responda uma figurinha/);
        assert.equal(entradasDoFfmpeg().length, 1, 'o áudio já foi convertido');

        const enviadas = await responder('/sticker -a', figurinha());
        assert.ok(ehFigurinha(enviadas[0]));
        assert.equal(enviadas[0].content.data, FIGURINHA.data, 'a figurinha volta igual');
        assert.ok(ehNotaDeVoz(enviadas[1]));

        // O som continua guardado
        assert.ok(ehFigurinha((await responder('/sticker -a', figurinha()))[0]));
        assert.equal(falas().length, 0, 'não usa a ElevenLabs');
    });

    test('sem som guardado: explica os dois passos', async () => {
        const [r] = await responder('/sticker -a', figurinha());
        assert.match(r.texto, /Nenhum som guardado: responda primeiro um áudio com \/sticker -a/);
    });

    test('o som guardado vence em 10 min', async () => {
        await responder('/sticker -a', audio());
        const agora = Date.now;
        Date.now = () => agora() + 10 * 60_000 + 1;
        try {
            assert.match((await responder('/sticker -a', figurinha()))[0].texto, /Nenhum som guardado/);
        } finally {
            Date.now = agora;
        }
    });

    test('o som é de quem guardou: num grupo, o de um não vai para a figurinha de outro', async () => {
        await bot.setSetting('bot.users', []);
        await bot.responder('/bot +v /Fulano/', { chat: bot.DONO.jid });
        await responder('/sticker -a', audio());
        const [r] = await bot.entregar(criarMensagem({ texto: '/sticker -a', de: bot.OUTRO.jid, citada: figurinha() }));
        assert.match(r.texto, /Nenhum som guardado/);
    });

    test('respondendo o áudio com -txt: a figurinha de texto com o som, na hora', async () => {
        const enviadas = await responder('/sticker -a -txt kkkk', audio());
        assert.ok(ehFigurinha(enviadas[0]));
        assert.ok(ehNotaDeVoz(enviadas[1]));
        assert.ok(sharp.entradas.some(e => JSON.stringify(e).includes('kkkk')));
        // Não guardou: o próximo -a numa figurinha não tem som
        assert.match((await responder('/sticker -a', figurinha()))[0].texto, /Nenhum som guardado/);
    });

    test('-a só, sem imagem: pede a imagem', async () => {
        await responder('/sticker -a', audio());
        const [r] = await bot.executar('/sticker -a');
        assert.match(r.texto, /Falta a imagem/);
    });

    test('-a com -say: um som só', async () => {
        const [r] = await responder('/sticker -a -say lula oi', figurinha());
        assert.match(r.texto, /Escolha um som/);
        assert.equal(falas().length, 0);
    });

    test('depois do -txt, "-a" é texto', async () => {
        await bot.executar('/sticker -txt eu e -a');
        assert.ok(sharp.entradas.some(e => JSON.stringify(e).includes('eu e -a')));
    });
});


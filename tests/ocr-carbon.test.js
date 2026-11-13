/*
 * /ocr e /carbon.
 */
const bot = require('./helpers/bot');

const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const { MessageMedia, OUTRO, rede } = bot;
const sharp = require('sharp');

const FOTO = { mimetype: 'image/jpeg', data: 'QUJD' };
const foto = (extras = {}) => bot.criarMensagem({ de: OUTRO.jid, tipo: 'image', midia: FOTO, ...extras });

beforeEach(bot.reiniciar);

describe('/ocr', () => {
    beforeEach(() => bot.setSetting('openai.status', false)); // sem o rodapé de consumo (o padrão é ligado)

    const chat = (texto) => rede.responder('post', 'api.openai.com/v1/chat/completions', { choices: [{ message: { content: texto } }] });

    test('sem a chave da OpenAI', async () => {
        assert.match((await bot.responder('/ocr', { citada: foto() }))[0], /⚠️ API key da OpenAI não encontrada: o \/ocr está desativado/);
    });

    test('sem foto: o uso', async () => {
        await bot.setSetting('openai.api.key', 'sk-teste');
        assert.deepEqual(await bot.responder('/ocr'), ['❌ Responda uma foto com /ocr (ou envie a foto com /ocr na legenda).']);
        assert.equal(rede.chamadas.length, 0);
    });

    test('respondendo uma foto: o texto dela, com a imagem indo para o ChatGPT', async () => {
        await bot.setSetting('openai.api.key', 'sk-teste');
        chat('NOTA FISCAL\nTotal: 10,00');

        const r = await bot.responder('/ocr', { citada: foto() });
        assert.equal(r.at(-1), '📝 NOTA FISCAL\nTotal: 10,00');

        const { messages } = rede.chamadas.at(-1).cfg.body;
        assert.match(messages[0].content, /Você é um OCR/);
        assert.deepEqual(messages[1].content[1], { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,QUJD' } });
    });

    test('a foto com a legenda /ocr também vale; imagem sem texto recebe o aviso', async () => {
        await bot.setSetting('openai.api.key', 'sk-teste');
        chat('NO_TEXT');
        const msg = bot.criarMensagem({ texto: '/ocr', tipo: 'image', midia: FOTO });
        const r = await bot.entregar(msg);
        assert.equal(r.at(-1).texto, '🔎 Nenhum texto encontrado na imagem.');
    });

    test('-s mostra o consumo no rodapé', async () => {
        await bot.setSetting('openai.api.key', 'sk-teste');
        chat('Oi');
        assert.match((await bot.responder('/ocr -s', { citada: foto() })).at(-1), /^📝 Oi\n\n_📡 ⬆️ \d+ B TX/);
    });

    test('o erro da OpenAI vira aviso', async () => {
        await bot.setSetting('openai.api.key', 'sk-teste');
        rede.responder('post', 'api.openai.com/v1/chat/completions', bot.erroHttp(401));
        const r = await bot.executar('/ocr', { citada: foto(), erroEsperado: true });
        assert.match(r.at(-1).texto, /Invalid|inválida|🔑/);
    });
});

describe('/carbon', () => {
    const { montarSvg, linhasDoCodigo } = bot.src('carbon');

    test('o código vira uma imagem PNG (SVG desenhado pelo sharp)', async () => {
        sharp.entradas.length = 0;
        const r = (await bot.executar('/carbon const x = 42; // oi')).at(-1);
        assert.ok(r.content instanceof MessageMedia);
        assert.equal(r.content.mimetype, 'image/png');
        assert.equal(r.content.filename, 'carbon.png');

        const svg = sharp.entradas.at(-1).toString();
        assert.match(svg, /^<svg /);
        assert.match(svg, /fill="#cba6f7">const<\/tspan>/);     // palavra-chave
        assert.match(svg, /fill="#fab387">42<\/tspan>/);        // número
        assert.match(svg, /fill="#6c7086">\/\/ oi<\/tspan>/);   // comentário
    });

    test('-theme|-t só vale no começo; tema desconhecido', async () => {
        sharp.entradas.length = 0;
        await bot.executar('/carbon -t light print(1)');
        assert.match(sharp.entradas.at(-1).toString(), /fill="#fafafa"/);

        // um "-t" no meio é código
        await bot.executar('/carbon ls -t x');
        assert.match(sharp.entradas.at(-1).toString(), /fill="#1e1e2e"/);
        assert.match(sharp.entradas.at(-1).toString(), /ls -t x/);

        assert.deepEqual(await bot.responder('/carbon -t neon x'), ['❌ Tema "neon" desconhecido. Disponíveis: dark, light.']);
    });

    test('sem código: o da mensagem respondida; sem nada, o uso', async () => {
        sharp.entradas.length = 0;
        const citada = bot.criarMensagem({ texto: 'let a = 1;', de: OUTRO.jid });
        await bot.executar('/carbon', { citada });
        assert.match(sharp.entradas.at(-1).toString(), /let<\/tspan> a = <tspan fill="#fab387">1/);
        assert.match((await bot.responder('/carbon'))[0], /^❌ Use: \/carbon /);
    });

    test('a cerca do Markdown sai, o texto é escapado e os limites valem', () => {
        assert.deepEqual(linhasDoCodigo('```js\na < b\n\tb\n```'), ['a < b', '    b']);
        assert.match(montarSvg('if (a < b && "x") {}'), /a &lt; b &amp;&amp; <tspan fill="#a6e3a1">&quot;x&quot;<\/tspan>/);
        assert.equal(linhasDoCodigo(Array(100).fill('x').join('\n')).length, 60);
        assert.equal(linhasDoCodigo('y'.repeat(500))[0].length, 120);
    });

    test('um -h no meio do código é código; o /carbon -h sozinho é a ajuda', async () => {
        sharp.entradas.length = 0;
        const r = (await bot.executar('/carbon ls -h /tmp')).at(-1);
        assert.ok(r.content instanceof MessageMedia);
        assert.match(sharp.entradas.at(-1).toString(), /ls -h \/tmp/);
        assert.match((await bot.responder('/carbon -h'))[0], /Uso: \/carbon/);
    });
});

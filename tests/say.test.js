/*
 * /say: a voz de um texto pelas vozes da conta da ElevenLabs.
 */
const bot = require('./helpers/bot');

const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const { MessageMedia, OUTRO, erroHttp, rede } = bot;

const VOZES = {
    voices: [
        { voice_id: 'id-bella', name: 'Bella - Professional, Bright, Warm', category: 'premade' },
        { voice_id: 'id-bozo', name: 'bozo', category: 'cloned' },
        { voice_id: 'id-lula', name: 'Lula', category: 'cloned' },
        { voice_id: 'id-bordini-1', name: 'bordini', category: 'cloned' },
        { voice_id: 'id-bordini-2', name: 'bordini', category: 'cloned' }
    ]
};

// Os ajustes de fala padrão (settings elevenlabs.stability, .similarity, .style e .speed, em %)
const AJUSTES = { stability: 0.4, similarity_boost: 0.85, style: 0.3, speed: 1, use_speaker_boost: true };

beforeEach(async () => {
    await bot.reiniciar();
    bot.src('elevenlabs').limparCacheDeVozes();
});

describe('/say', () => {
    const comChave = async () => {
        await bot.setSetting('elevenlabs.api.key', 'sk_teste');
        rede.responder('get', 'api.elevenlabs.io/v2/voices', VOZES);
        rede.responder('post', 'api.elevenlabs.io/v1/text-to-speech', Buffer.from('OGGDATA'));
    };
    const chamadas = (metodo) => rede.chamadas.filter(c => c.metodo === metodo && c.url.includes('elevenlabs'));

    test('sem a chave da ElevenLabs: desativado', async () => {
        assert.match((await bot.responder('/say bozo oi'))[0], /⚠️ API key da ElevenLabs não encontrada: o \/say está desativado/);
        assert.equal(chamadas('get').length + chamadas('post').length, 0);
    });

    test('/say <voz> <texto>: a nota de voz sai na voz pedida (maiúsculas não importam)', async () => {
        await comChave();

        // Só a nota de voz: sem aviso de "Processando" (apagá-lo deixa um "mensagem apagada" no chat)
        const enviadas = await bot.executar('/say BOZO  tá ok?\nsegunda linha');
        assert.equal(enviadas.length, 1);
        const r = enviadas[0];
        assert.ok(r.content instanceof MessageMedia);
        assert.equal(r.content.mimetype, 'audio/ogg; codecs=opus');
        assert.equal(r.content.data, Buffer.from('OGGDATA').toString('base64'));
        assert.equal(r.options.sendAudioAsVoice, true);

        const { url, cfg } = chamadas('post').at(-1);
        assert.equal(url, 'https://api.elevenlabs.io/v1/text-to-speech/id-bozo');
        assert.deepEqual(cfg.params, { output_format: 'opus_48000_64' });
        assert.equal(cfg.headers['xi-api-key'], 'sk_teste');
        assert.equal(cfg.responseType, 'arraybuffer');
        assert.deepEqual(cfg.body, { text: 'tá ok?\nsegunda linha', model_id: 'eleven_v4', language_code: 'pt', voice_settings: AJUSTES });

        // A lista de vozes da conta fica em cache: a segunda fala não pede de novo
        await bot.executar('/say lula companheiros');
        assert.equal(chamadas('get').length, 1);
        assert.equal(chamadas('post').at(-1).url, 'https://api.elevenlabs.io/v1/text-to-speech/id-lula');
    });

    test('o modelo e os ajustes de fala vêm dos settings (os ajustes, em %)', async () => {
        await comChave();
        await bot.setSetting('elevenlabs.model', 'eleven_multilingual_v2');
        await bot.setSetting('elevenlabs.stability', 70);
        await bot.setSetting('elevenlabs.similarity', 100);
        await bot.setSetting('elevenlabs.style', 0);
        await bot.setSetting('elevenlabs.speed', 115);

        await bot.executar('/say bozo oi');
        assert.deepEqual(chamadas('post').at(-1).cfg.body, {
            text: 'oi', model_id: 'eleven_multilingual_v2', language_code: 'pt',
            voice_settings: { stability: 0.7, similarity_boost: 1, style: 0, speed: 1.15, use_speaker_boost: true }
        });

        await assert.rejects(bot.setSetting('elevenlabs.speed', 200), /entre 70 e 120/);
    });

    test('sem texto, fala o da mensagem respondida', async () => {
        await comChave();
        const citada = bot.criarMensagem({ texto: 'texto citado', de: OUTRO.jid });
        await bot.executar('/say lula', { citada });
        assert.equal(chamadas('post').at(-1).cfg.body.text, 'texto citado');
    });

    describe('idioma no fim do comando (o padrão é português)', () => {
        const fala = () => chamadas('post').at(-1).cfg.body;
        const traducao = (texto) => rede.responder('post', 'api.openai.com/v1/chat/completions', { choices: [{ message: { content: texto } }] });
        const pedidosDeTraducao = () => rede.chamadas.filter(c => c.url.includes('api.openai.com'));

        test('com a chave da OpenAI, o texto é traduzido e falado no idioma pedido', async () => {
            await comChave();
            await bot.setSetting('openai.api.key', 'sk-teste');
            traducao('Good morning, comrades');

            await bot.executar('/say lula bom dia, companheiros en');
            assert.deepEqual(fala(), { text: 'Good morning, comrades', model_id: 'eleven_v4', language_code: 'en', voice_settings: AJUSTES });

            const { cfg } = pedidosDeTraducao().at(-1);
            assert.match(cfg.body.messages[0].content, /inglês/);
            assert.equal(cfg.body.messages[1].content, 'bom dia, companheiros');
            assert.equal(cfg.body.tools, undefined, 'a tradução não busca na web');

            // Pelo nome (com ou sem acento, em maiúsculas) e pelos outros códigos
            traducao('おはよう');
            await bot.executar('/say bozo bom dia Japonês');
            assert.deepEqual([fala().text, fala().language_code], ['おはよう', 'ja']);
            await bot.executar('/say bozo bom dia chines');
            assert.equal(fala().language_code, 'zh');
            await bot.executar('/say bozo bom dia jp');
            assert.equal(fala().language_code, 'ja');
        });

        test('sem a chave da OpenAI não há tradução: o texto digitado é lido no idioma pedido', async () => {
            await comChave();
            await bot.executar('/say bozo good morning en');
            assert.deepEqual(fala(), { text: 'good morning', model_id: 'eleven_v4', language_code: 'en', voice_settings: AJUSTES });
            assert.equal(pedidosDeTraducao().length, 0);
        });

        test('sem idioma (ou com pt_br) não traduz; palavra comum do português no fim não é idioma', async () => {
            await comChave();
            await bot.setSetting('openai.api.key', 'sk-teste');

            for (const [linha, texto] of [
                ['/say bozo vem ja', 'vem ja'], ['/say bozo eu gosto de', 'eu gosto de'], ['/say bozo tu es', 'tu es'],
                ['/say bozo hello pt_br', 'hello'], ['/say bozo hello pt', 'hello']
            ]) {
                await bot.executar(linha);
                assert.deepEqual([fala().text, fala().language_code], [texto, 'pt'], linha);
            }
            assert.equal(pedidosDeTraducao().length, 0);

            // Só o idioma, sem texto: é o texto ("/say bozo en" fala "en")
            await bot.executar('/say bozo en');
            assert.deepEqual([fala().text, fala().language_code], ['en', 'pt']);
        });

        test('respondendo uma mensagem, o idioma vem sozinho depois da voz', async () => {
            await comChave();
            await bot.setSetting('openai.api.key', 'sk-teste');
            traducao('Quoted text');
            const citada = bot.criarMensagem({ texto: 'texto citado', de: OUTRO.jid });
            await bot.executar('/say lula ingles', { citada });
            assert.deepEqual([fala().text, fala().language_code], ['Quoted text', 'en']);
            assert.equal(pedidosDeTraducao().at(-1).cfg.body.messages[1].content, 'texto citado');
        });

        test('a tradução falhou: avisa e não gasta a fala', async () => {
            await comChave();
            await bot.setSetting('openai.api.key', 'sk-teste');
            rede.responder('post', 'api.openai.com/v1/chat/completions', erroHttp(429));
            assert.deepEqual(await bot.responder('/say bozo bom dia en', { erroEsperado: true }), ['💸 Limite ou créditos da OpenAI esgotados. Tente mais tarde.']);
            assert.equal(chamadas('post').length, 0);
        });
    });

    describe('-criar <nome>: cria uma voz a partir de uma nota de voz respondida', () => {
        const AUDIO = { mimetype: 'audio/ogg; codecs=opus', data: Buffer.from('VOZ-GRAVADA').toString('base64') };
        const nota = (o = {}) => bot.criarMensagem({ tipo: 'ptt', midia: AUDIO, extras: { duration: '45' }, ...o });
        const criacoes = () => rede.chamadas.filter(c => c.url === 'https://api.elevenlabs.io/v1/voices/add');
        const comCriacao = async () => {
            await comChave();
            rede.responder('post', 'api.elevenlabs.io/v1/voices/add', { voice_id: 'id-nova', requires_verification: false });
        };
        const PERGUNTA = /autoriza criar uma voz sintética/;
        const esperarPergunta = async (desde) => {
            const saiu = () => bot.client.enviadas.slice(desde).some(e => PERGUNTA.test(String(e.content)));
            for (let i = 0; i < 1000 && !saiu(); i++) await new Promise(setImmediate);
            assert.ok(saiu(), 'a pergunta saiu');
        };

        test('a sua própria nota de voz: cria na hora, libera no elevenlabs.voices e já fala', async () => {
            await comCriacao();
            assert.deepEqual(await bot.responder('/say -criar Rafa', { citada: nota() }), [
                '✅ Voz *rafa* criada na ElevenLabs.\n💡 _/say rafa <texto>_'
            ]);

            const { cfg } = criacoes().at(-1);
            assert.equal(cfg.headers['xi-api-key'], 'sk_teste');
            assert.equal(cfg.body.get('name'), 'rafa');
            const arquivo = cfg.body.get('files');
            assert.equal(arquivo.type, 'audio/ogg');
            assert.equal(Buffer.from(await arquivo.arrayBuffer()).toString(), 'VOZ-GRAVADA');
            assert.deepEqual(bot.getSetting('elevenlabs.voices'), ['lula', 'bozo', 'eneas', 'brown', 'dilma', 'rafa']);

            // A lista em cache é descartada: a voz nova vale na fala seguinte
            rede.responder('get', 'api.elevenlabs.io/v2/voices', { voices: [...VOZES.voices, { voice_id: 'id-nova', name: 'rafa' }] });
            await bot.executar('/say rafa oi');
            assert.equal(chamadas('post').at(-1).url, 'https://api.elevenlabs.io/v1/text-to-speech/id-nova');

            // --criar também vale
            await bot.responder('/say --criar outra', { citada: nota() });
            assert.equal(criacoes().at(-1).cfg.body.get('name'), 'outra');
        });

        test('a nota de voz de outra pessoa: só com o "sim" dela, no mesmo chat', async () => {
            await comCriacao();
            const citada = nota({ de: OUTRO.jid });

            // O "sim" do dono não vale: a voz não é dele
            let desde = bot.client.enviadas.length;
            let pedido = bot.executar('/say -criar amigo', { citada });
            await esperarPergunta(desde);
            await bot.executar('sim');
            assert.equal(criacoes().length, 0, 'o sim de outra pessoa não autoriza');

            await bot.executar('sim', { de: OUTRO.jid });
            assert.equal((await pedido).at(-1).texto, '✅ Voz *amigo* criada na ElevenLabs.\n💡 _/say amigo <texto>_');
            assert.equal(criacoes().length, 1);

            // A pergunta vai em cima do áudio, marcando a pessoa
            const pergunta = bot.client.enviadas.slice(desde).find(e => PERGUNTA.test(String(e.content)));
            assert.equal(pergunta.options.quotedMessageId, citada.id._serialized);
            assert.deepEqual(pergunta.options.mentions, [OUTRO.jid]);

            // "não": nada é criado
            desde = bot.client.enviadas.length;
            pedido = bot.executar('/say -criar amigo2', { citada });
            await esperarPergunta(desde);
            await bot.executar('não', { de: OUTRO.jid });
            assert.equal((await pedido).at(-1).texto, '👍 Sem autorização: nenhuma voz foi criada.');
            assert.equal(criacoes().length, 1);
        });

        test('nota de voz de um dos seus outros números (setting elevenlabs.myNumbers): cria na hora, sem pergunta', async () => {
            await comCriacao();
            await bot.setSetting('elevenlabs.myNumbers', ['+55 (21) 91111-1111']);
            assert.deepEqual(bot.getSetting('elevenlabs.myNumbers'), [OUTRO.user]);

            assert.deepEqual(await bot.responder('/say -criar sirene', { citada: nota({ de: OUTRO.jid }) }), [
                '✅ Voz *sirene* criada na ElevenLabs.\n💡 _/say sirene <texto>_'
            ]);
            assert.equal(criacoes().length, 1);

            // No privado (sem author), o número vem do from
            await bot.responder('/say -criar buzina', { citada: nota({ de: OUTRO.jid, chat: OUTRO.jid }), chat: OUTRO.jid });
            assert.equal(criacoes().length, 2);
        });

        test('arquivo de áudio e áudio encaminhado: valem enviados por você ou por um dos seus números', async () => {
            await comCriacao();
            const MP3 = { mimetype: 'audio/mpeg', data: Buffer.from('MP3').toString('base64') };
            const OK = (nome) => [`✅ Voz *${nome}* criada na ElevenLabs.\n💡 _/say ${nome} <texto>_`];

            assert.deepEqual(await bot.responder('/say -criar som', { citada: bot.criarMensagem({ tipo: 'audio', midia: MP3 }) }), OK('som'));
            const arquivo = criacoes().at(-1).cfg.body.get('files');
            assert.equal(arquivo.type, 'audio/mpeg');
            assert.equal(arquivo.name, 'voz.mp3');
            assert.deepEqual(await bot.responder('/say -criar som2', { citada: nota({ extras: { duration: '45', isForwarded: true } }) }), OK('som2'));

            await bot.setSetting('elevenlabs.myNumbers', [OUTRO.user]);
            assert.deepEqual(await bot.responder('/say -criar som3', {
                citada: bot.criarMensagem({ tipo: 'audio', midia: MP3, de: OUTRO.jid, extras: { isForwarded: true } })
            }), OK('som3'));
            assert.equal(criacoes().length, 3);
        });

        test('o que não vira voz: sem resposta, arquivo ou encaminhado de outra pessoa, curto, nome inválido ou repetido', async () => {
            await comCriacao();
            const USO = '❌ Use: /say -criar <nome>, respondendo um áudio.';
            assert.deepEqual(await bot.responder('/say -criar rafa'), [USO]);
            assert.deepEqual(await bot.responder('/say -criar rafa', { citada: bot.criarMensagem({ texto: 'oi' }) }), [USO]);
            assert.deepEqual(await bot.responder('/say -criar', { citada: nota() }), [USO]);

            // De outra pessoa, arquivo de áudio e áudio encaminhado podem ser a gravação de qualquer um
            const arquivo = bot.criarMensagem({ tipo: 'audio', midia: { mimetype: 'audio/mpeg', data: 'QUJD' }, de: OUTRO.jid });
            const RECUSA = '❌ De outra pessoa, só crio voz a partir de uma nota de voz gravada por ela no WhatsApp. ' +
                'Arquivo de áudio e áudio encaminhado só valem enviados por você ou por um número do elevenlabs.myNumbers.';
            assert.deepEqual(await bot.responder('/say -criar rafa', { citada: arquivo }), [RECUSA]);
            assert.deepEqual(await bot.responder('/say -criar rafa', { citada: nota({ de: OUTRO.jid, extras: { duration: '45', isForwarded: true } }) }), [RECUSA]);

            assert.deepEqual(await bot.responder('/say -criar rafa', { citada: nota({ extras: { duration: '4' } }) }),
                ['❌ O áudio tem 4 s: preciso de pelo menos 10 s de fala (quanto mais, melhor: 1 minuto é o ideal).']);
            assert.deepEqual(await bot.responder('/say -criar "meu nome"', { citada: nota() }),
                ['❌ Nome inválido: use de 2 a 20 letras, números, _ ou -, sem espaço. Ex: /say -criar rafa']);
            assert.deepEqual(await bot.responder('/say -criar BOZO', { citada: nota() }), ['❌ Já existe uma voz "bozo" na conta: escolha outro nome.']);
            assert.deepEqual(await bot.responder('/say -criar list', { citada: nota() }), ['❌ Nome inválido: "list" é reservado.']);
            assert.equal(criacoes().length, 0);
        });

        test('o erro da ElevenLabs na criação vira aviso', async () => {
            await comChave();
            rede.responder('post', 'api.elevenlabs.io/v1/voices/add', erroHttp(400, 'HTTP 400', { data: { detail: { status: 'voice_limit_reached', message: 'You have reached your voice limit.' } } }));
            assert.deepEqual(await bot.responder('/say -criar rafa', { citada: nota(), erroEsperado: true }), ['❌ ElevenLabs: You have reached your voice limit.']);
        });
    });

    test('-list|-l: as vozes liberadas (setting elevenlabs.voices) que a conta tem', async () => {
        await comChave();
        assert.deepEqual(await bot.responder('/say -l'), [
            '🗣️ *Vozes do /say:*\n▫️ lula\n▫️ bozo\n⚠️ eneas (não achei na conta)\n⚠️ brown (não achei na conta)\n⚠️ dilma (não achei na conta)' +
            '\n\n💡 _/say <voz> <texto>_'
        ]);

        // Lista vazia: valem todas as da conta, pela primeira palavra do nome, sem repetir
        await bot.setSetting('elevenlabs.voices', []);
        assert.match((await bot.responder('/say -list'))[0], /^🗣️ \*Vozes do \/say:\*\n▫️ bella\n▫️ bozo\n▫️ lula\n▫️ bordini\n\n/);
        await bot.executar('/say bella hello');
        assert.equal(chamadas('post').at(-1).url, 'https://api.elevenlabs.io/v1/text-to-speech/id-bella');
    });

    test('voz que não existe ou não está liberada, falta de texto e texto grande demais: nada vai para a fala', async () => {
        await comChave();
        assert.deepEqual(await bot.responder('/say'), ['❌ Use: /say <voz> <texto> [idioma] (ou responda uma mensagem de texto com /say <voz> [idioma])\n🗣️ Vozes: lula, bozo']);
        assert.deepEqual(await bot.responder('/say bozo'), ['❌ Use: /say <voz> <texto> [idioma] (ou responda uma mensagem de texto com /say <voz> [idioma])\n🗣️ Vozes: lula, bozo']);
        assert.deepEqual(await bot.responder('/say fulano oi'), ['❌ Não tenho a voz "fulano".\n🗣️ Vozes: lula, bozo']);
        // Existe na conta, mas não está no elevenlabs.voices
        assert.deepEqual(await bot.responder('/say bella oi'), ['❌ Não tenho a voz "bella".\n🗣️ Vozes: lula, bozo']);

        await bot.setSetting('elevenlabs.maxChars', 10);
        assert.deepEqual(await bot.responder('/say bozo 12345678901'), ['❌ O texto tem 11 caracteres: o /say aceita até 10 (setting elevenlabs.maxChars).']);
        assert.equal(chamadas('post').length, 0);
    });

    test('o erro da ElevenLabs vira aviso, sem a chave', async () => {
        await comChave();
        const corpo = Buffer.from(JSON.stringify({ detail: { status: 'quota_exceeded', message: 'You have 3 credits remaining.' } }));
        rede.responder('post', 'api.elevenlabs.io/v1/text-to-speech', erroHttp(401, 'HTTP 401', { data: corpo }));
        assert.deepEqual(await bot.responder('/say bozo oi', { erroEsperado: true }), ['❌ ElevenLabs: You have 3 credits remaining.']);

        bot.src('elevenlabs').limparCacheDeVozes();
        rede.responder('get', 'api.elevenlabs.io/v2/voices', erroHttp(401, 'HTTP 401', { data: { detail: { status: 'invalid_api_key', message: 'Invalid API key' } } }));
        assert.deepEqual(await bot.responder('/say bozo oi', { erroEsperado: true }), ['❌ ElevenLabs: Invalid API key']);
    });
});

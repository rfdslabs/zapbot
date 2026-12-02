/*
 * ElevenLabs: a voz de um texto (text-to-speech) pelas vozes da conta, inclusive as clonadas.
 * A chave vem do config/.env (ELEVENLABS_API_KEY) ou do setting 'elevenlabs.api.key'; nunca é
 * logada nem devolvida ao chat.
 */
const axios = require('axios');

const { printError } = require('./log');
const { envOuSetting, getSetting } = require('./settings');

const ELEVENLABS_BASE = 'https://api.elevenlabs.io';
const TIMEOUT_MS = 60000;

// Ogg/Opus, o formato da nota de voz do WhatsApp: sai pronto, sem converter
const FORMATO = 'opus_48000_64';

const VOZES_VALIDADE_MS = 10 * 60 * 1000;
const VOZES_POR_PAGINA = 100;

const chaveElevenLabs = () => envOuSetting('ELEVENLABS_API_KEY', 'elevenlabs.api.key');

const SEM_CHAVE = (cmd) => `⚠️ API key da ElevenLabs não encontrada: o ${cmd} está desativado.\n` +
    '💡 _Defina ELEVENLABS_API_KEY no config/.env ou use /set elevenlabs.api.key <chave>_';

// A mensagem de erro da ElevenLabs ({ detail: { status, message } } ou { detail: "..." })
function mensagemDoErro(err) {
    let corpo = err.response?.data;
    // Com responseType arraybuffer, o corpo do erro (JSON) também vem em bytes
    if (Buffer.isBuffer(corpo) || corpo instanceof ArrayBuffer) {
        try {
            corpo = JSON.parse(Buffer.from(corpo).toString('utf8'));
        } catch {
            corpo = null;
        }
    }
    const detalhe = corpo?.detail;
    return (typeof detalhe === 'string' ? detalhe : detalhe?.message) || err.message;
}

function logarErro(cmd, err) {
    printError(`${cmd}:`, err.response?.status ?? '', mensagemDoErro(err));
}

/** O texto do erro para o chat */
const erroElevenLabs = (err) => `❌ ElevenLabs: ${mensagemDoErro(err)}`;

// O nome pelo qual a voz é chamada no /say: a primeira palavra do nome dela, em minúsculas
// ("Bella - Professional, Bright, Warm" → "bella")
const apelidoDaVoz = (nome) => String(nome ?? '').trim().split(/\s+/)[0].toLowerCase();

let cacheDeVozes = null;

const limparCacheDeVozes = () => { cacheDeVozes = null; };

/**
 * As vozes da conta (GET /v2/voices), por apelido. Com nomes repetidos, vale a primeira. A lista
 * fica em cache por alguns minutos: uma voz nova na conta aparece sem reiniciar o bot.
 * Em erro, registra no log (sem a chave) e lança o erro do axios.
 * @param {object} o
 * @param {string} o.cmd  comando que chamou (para o log)
 * @returns {Promise<Map<string, { id: string, nome: string }>>}  apelido → voz, na ordem da conta
 */
async function listarVozes({ cmd }) {
    if (cacheDeVozes && Date.now() - cacheDeVozes.quando < VOZES_VALIDADE_MS) return cacheDeVozes.vozes;

    const vozes = new Map();
    try {
        let pagina = null;
        do {
            const { data } = await axios.get(`${ELEVENLABS_BASE}/v2/voices`, {
                headers: { 'xi-api-key': chaveElevenLabs() },
                params: { page_size: VOZES_POR_PAGINA, ...(pagina ? { next_page_token: pagina } : {}) },
                timeout: TIMEOUT_MS
            });
            for (const voz of data?.voices ?? []) {
                const apelido = apelidoDaVoz(voz.name);
                if (apelido && voz.voice_id && !vozes.has(apelido)) vozes.set(apelido, { id: voz.voice_id, nome: voz.name });
            }
            pagina = data?.has_more ? data.next_page_token : null;
        } while (pagina);
    } catch (err) {
        logarErro(cmd, err);
        throw err;
    }

    cacheDeVozes = { vozes, quando: Date.now() };
    return vozes;
}

// Os ajustes de fala, dos settings (em %) para a escala da ElevenLabs (0 a 1; a velocidade, 0.7 a 1.2)
const ajustesDeFala = () => ({
    stability: getSetting('elevenlabs.stability') / 100,
    similarity_boost: getSetting('elevenlabs.similarity') / 100,
    style: getSetting('elevenlabs.style') / 100,
    speed: getSetting('elevenlabs.speed') / 100,
    use_speaker_boost: true
});

/**
 * Gera a fala de um texto (POST /v1/text-to-speech/<voz>) em Ogg/Opus.
 * Em erro, registra no log (sem a chave) e lança o erro do axios.
 * @param {object} o
 * @param {string} o.cmd    comando que chamou (para o log)
 * @param {string} o.vozId  o voice_id
 * @param {string} o.texto
 * @param {string} o.idioma  o código do idioma da fala (ISO 639-1: pt, en, ja...)
 * @returns {Promise<Buffer>}
 */
async function sintetizarFala({ cmd, vozId, texto, idioma }) {
    try {
        const { data } = await axios.post(`${ELEVENLABS_BASE}/v1/text-to-speech/${encodeURIComponent(vozId)}`, {
            text: texto,
            model_id: getSetting('elevenlabs.model'),
            // Sem ele o modelo adivinha o idioma pelo texto, e uma frase curta pode sair com outro sotaque
            language_code: idioma,
            voice_settings: ajustesDeFala()
        }, {
            headers: { 'xi-api-key': chaveElevenLabs() },
            params: { output_format: FORMATO },
            timeout: TIMEOUT_MS,
            responseType: 'arraybuffer'
        });
        return Buffer.from(data);
    } catch (err) {
        logarErro(cmd, err);
        throw err;
    }
}

/**
 * Cria uma voz na conta (POST /v1/voices/add, multipart) a partir de uma gravação.
 * Em erro, registra no log (sem a chave) e lança o erro do axios.
 * @param {object} o
 * @param {string} o.cmd    comando que chamou (para o log)
 * @param {string} o.nome   o nome da voz na conta
 * @param {{ arquivo: string, mimetype: string, data: string }} o.audio  a gravação em base64
 * @returns {Promise<string>}  o voice_id
 */
async function criarVoz({ cmd, nome, audio }) {
    const form = new FormData();
    form.append('name', nome);
    form.append('description', 'Criada pelo /say -criar do zapbot');
    form.append('files', new Blob([Buffer.from(audio.data, 'base64')], { type: audio.mimetype }), audio.arquivo);

    try {
        const { data } = await axios.post(`${ELEVENLABS_BASE}/v1/voices/add`, form, {
            headers: { 'xi-api-key': chaveElevenLabs() },
            timeout: TIMEOUT_MS,
            maxBodyLength: Infinity
        });
        // A voz nova tem que aparecer na próxima listagem
        limparCacheDeVozes();
        return data?.voice_id;
    } catch (err) {
        logarErro(cmd, err);
        throw err;
    }
}

module.exports = {
    SEM_CHAVE,
    chaveElevenLabs,
    criarVoz,
    erroElevenLabs,
    limparCacheDeVozes,
    listarVozes,
    sintetizarFala
};

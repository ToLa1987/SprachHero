
import { getGlobal } from "./storage.js";
import latinClips from "./latin-audio.js";

let audioContext;
let mediaPlayer;
let mediaReady;
let audioRun = 0;
const activeSpeech = new Set();
// A short silent PCM clip unlocks the same media element used for Latin.
const SILENT_AUDIO = "data:audio/wav;base64,UklGRjQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YRAAAAAAAAAAAAAAAAAAAAAAAAAA";

export function prepareSpeech() {
    if (getPlatform() === "ios") {
        try {
            if (navigator.audioSession && navigator.audioSession.type !== "playback") {
                navigator.audioSession.type = "playback";
            }
        } catch (error) {
            console.debug("AudioSession konnte nicht konfiguriert werden:", error);
        }
        if (!mediaReady) {
            mediaPlayer ??= new Audio();
            mediaPlayer.src = SILENT_AUDIO;
            mediaReady = mediaPlayer.play().catch(() => { mediaReady = null; });
        }
        return mediaReady;
    }
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    try {
        audioContext ??= new AudioContextClass();
        if (audioContext.state !== "running") return audioContext.resume().catch(() => {});
    } catch (error) {
        console.warn("Audio konnte nicht vorbereitet werden:", error);
    }
}

export function getAudioRun() {
    return audioRun;
}

function boostLatinWav(buffer) {
    const wav = new DataView(buffer);
    const littleEndian = true;
    if (wav.byteLength < 12 || wav.getUint32(0) !== 0x52494646 ||
        wav.getUint32(8) !== 0x57415645) return;

    let pcm16 = false;
    for (let offset = 12; offset + 8 <= wav.byteLength;) {
        const chunk = wav.getUint32(offset);
        const size = wav.getUint32(offset + 4, littleEndian);
        const start = offset + 8;
        const end = start + size;
        if (end > wav.byteLength) return;

        if (chunk === 0x666d7420 && size >= 16) { // fmt
            pcm16 = wav.getUint16(start, littleEndian) === 1 &&
                wav.getUint16(start + 14, littleEndian) === 16;
        } else if (chunk === 0x64617461 && pcm16) { // data
            let peak = 0;
            for (let pos = start; pos + 1 < end; pos += 2) {
                peak = Math.max(peak, Math.abs(wav.getInt16(pos, littleEndian)));
            }
            if (!peak) return;
            // Up to 4.5 dB louder, with 1 dB of peak headroom.
            const gain = Math.min(1.68, 29200 / peak);
            if (gain <= 1) return;
            for (let pos = start; pos + 1 < end; pos += 2) {
                const sample = wav.getInt16(pos, littleEndian);
                wav.setInt16(pos, Math.round(sample * gain), littleEndian);
            }
            return;
        }
        offset = end + (size % 2);
    }
}

async function playLatinMedia(url, options) {
    if (!mediaPlayer) return false;
    const controller = new AbortController();
    let finish;
    let objectUrl;
    const cancel = () => {
        controller.abort();
        finish?.(true);
    };
    activeSpeech.add(cancel);

    try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) return false;
        const clip = await response.arrayBuffer();
        if (controller.signal.aborted) return true;

        boostLatinWav(clip);
        objectUrl = URL.createObjectURL(new Blob([clip], { type: "audio/wav" }));
        return await new Promise(resolve => {
            let startTimeout;
            finish = played => {
                clearTimeout(startTimeout);
                mediaPlayer.onended = null;
                mediaPlayer.onerror = null;
                mediaPlayer.pause();
                mediaPlayer.removeAttribute("src");
                resolve(played);
            };
            mediaPlayer.onended = () => finish(true);
            mediaPlayer.onerror = () => finish(false);
            mediaPlayer.src = objectUrl;
            mediaPlayer.playbackRate = options.rate ?? 1;
            mediaPlayer.volume = options.volume ?? 1;
            startTimeout = setTimeout(() => finish(false), 4000);
            mediaPlayer.play().then(() => {
                if (controller.signal.aborted || mediaPlayer.src !== objectUrl) return;
                clearTimeout(startTimeout);
                options.onBoundary?.({ name: "clip" });
            }, () => {
                if (mediaPlayer.src !== objectUrl) return;
                mediaReady = null;
                finish(false);
            });
        });
    } catch (error) {
        if (controller.signal.aborted) return true;
        console.warn("Latein-Audio konnte nicht abgespielt werden:", error);
        return false;
    } finally {
        activeSpeech.delete(cancel);
        if (objectUrl) URL.revokeObjectURL(objectUrl);
    }
}

async function playLatinClip(filename, options) {
    const url = new URL("../../assets/audio/latin/" + filename, import.meta.url);
    if (getPlatform() === "ios") return playLatinMedia(url, options);
    if (!audioContext || audioContext.state !== "running") return false;

    const controller = new AbortController();
    let source;
    let gain;
    let finishPlayback;
    const cancel = () => {
        controller.abort();
        if (finishPlayback) {
            source.stop();
            finishPlayback();
        }
    };
    activeSpeech.add(cancel);

    try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) return false;
        const buffer = await audioContext.decodeAudioData(await response.arrayBuffer());
        if (controller.signal.aborted) return true;

        source = audioContext.createBufferSource();
        gain = audioContext.createGain();
        source.buffer = buffer;
        source.playbackRate.value = options.rate ?? 1;
        gain.gain.value = options.volume ?? 1;
        source.connect(gain).connect(audioContext.destination);

        await new Promise(resolve => {
            source.onended = resolve;
            source.start();
            finishPlayback = resolve;
            options.onBoundary?.({ name: "clip" });
        });
        return true;
    } catch (error) {
        if (controller.signal.aborted) return true;
        console.warn("Latein-Audio konnte nicht abgespielt werden:", error);
        return false;
    } finally {
        activeSpeech.delete(cancel);
        source?.disconnect();
        gain?.disconnect();
    }
}

export async function speakSequence(parts) {
    stopSpeaking();
    if (parts.some(([, lang]) => lang === "la")) prepareSpeech();
    const run = getAudioRun();
    for (const [text, lang] of parts) {
        if (run !== getAudioRun()) return;
        await speakAsync(text, lang);
    }
}

let voices = [];
let voicesInitialized = false;

export function getLangCodeForLanguage(lang) {
    const languageCodes = {
        en: "en-GB",
        pt: "pt-PT",
        fr: "fr-FR",
        la: "la",
        es: "es-ES",
        it: "it-IT",
        ru: "ru-RU",
        de: "de-DE",
        tr: "tr-TR",
        pl: "pl-PL"
    };

    return languageCodes[lang] || "en-GB";
}

export function getLangCodeForGlobalLanguage() {
    const settings = getGlobal();

    return getLangCodeForLanguage(settings?.language || "en");
}

// =========================================================
// PLATTFORM ERKENNEN
// =========================================================

function getPlatform() {
    const ua = navigator.userAgent || "";
    const platform = navigator.platform || "";

    if (
        /iPhone|iPad|iPod/i.test(ua) ||
        (platform === "MacIntel" && navigator.maxTouchPoints > 1)
    ) {
        return "ios";
    }

    if (/Android/i.test(ua)) return "android";
    if (/Windows/i.test(ua)) return "windows";

    return "other";
}

// =========================================================
// STIMMEN LADEN
// =========================================================

function loadVoices() {
    if (!("speechSynthesis" in window)) {
        voices = [];
        return voices;
    }

    voices = window.speechSynthesis.getVoices() || [];
    return voices;
}

export function initVoices() {
    if (!("speechSynthesis" in window)) return;

    loadVoices();

    if (voicesInitialized) return;

    voicesInitialized = true;

    if (typeof window.speechSynthesis.addEventListener === "function") {
        window.speechSynthesis.addEventListener(
            "voiceschanged",
            loadVoices
        );
    } else {
        window.speechSynthesis.onvoiceschanged = loadVoices;
    }
}

// =========================================================
// STIMMENPRIORITÄTEN
// =========================================================

const PLATFORM_PREFERENCES = {
    windows: {
        "en-GB": [
            "Microsoft George",
            "George",
            "Microsoft Hazel",
            "Hazel",
            "Microsoft Susan",
            "Susan"
        ],
        "de-DE": [
            "Microsoft Katja",
            "Microsoft Hedda",
            "Microsoft Stefan"
        ],
        "fr-FR": [
            "Microsoft Hortense",
            "Microsoft Julie",
            "Microsoft Paul",
            "Microsoft Denise"
        ],
        "es-ES": [
            "Microsoft Helena",
            "Microsoft Laura",
            "Microsoft Pablo"
        ],
        "it-IT": [
            "Microsoft Elsa",
            "Microsoft Cosimo"
        ],
        "pt-PT": [
            "Microsoft Raquel"
        ],
        "ru-RU": [
            "Microsoft Svetlana"
        ]
    },

    ios: {
        // iOS-Stimmen werden anhand der tatsächlich verfügbaren
        // Sprachkennungen ausgewählt. Siri kann nicht erzwungen werden.
        "en-GB": [],
        "de-DE": [],
        "fr-FR": [],
        "es-ES": [],
        "it-IT": [],
        "pt-PT": [],
        "ru-RU": []
    },

    android: {
        "en-GB": [
            "Google UK English",
            "Google English (United Kingdom)",
            "English (United Kingdom)"
        ],
        "de-DE": [
            "Google Deutsch",
            "German (Germany)"
        ],
        "fr-FR": [
            "Google français",
            "French (France)"
        ],
        "es-ES": [
            "Google español",
            "Spanish (Spain)"
        ],
        "it-IT": [
            "Google italiano",
            "Italian (Italy)"
        ],
        "pt-PT": [
            "Google português",
            "Portuguese (Portugal)"
        ],
        "ru-RU": [
            "Google русский",
            "Russian"
        ]
    },

    other: {
        "en-GB": [
            "Microsoft George",
            "Microsoft Hazel",
            "Google UK English"
        ]
    }
};

const GENERAL_PREFERENCES = {
    "en-GB": [
        "Microsoft George",
        "Microsoft Hazel",
        "Microsoft Susan",
        "Google UK English"
    ],
    "de-DE": [
        "Microsoft Katja",
        "Microsoft Hedda",
        "Microsoft Stefan"
    ],
    "fr-FR": [
        "Microsoft Hortense",
        "Microsoft Julie",
        "Microsoft Denise"
    ],
    "es-ES": [
        "Microsoft Helena",
        "Microsoft Laura",
        "Microsoft Pablo"
    ],
    "it-IT": [
        "Microsoft Elsa",
        "Microsoft Cosimo"
    ],
    "pt-PT": [
        "Microsoft Raquel",
        "Google Portuguese"
    ],
    "ru-RU": [
        "Microsoft Svetlana",
        "Google русский"
    ],
    "tr-TR": [],
    "pl-PL": []
};

// =========================================================
// HILFSFUNKTIONEN
// =========================================================

function normalizeLanguage(lang) {
    return String(lang || "")
        .replace("_", "-")
        .toLowerCase();
}

function sameLanguage(voice, langCode) {
    return normalizeLanguage(voice.lang) ===
        normalizeLanguage(langCode);
}

function sameBaseLanguage(voice, langCode) {
    const voiceBase = normalizeLanguage(voice.lang).split("-")[0];
    const targetBase = normalizeLanguage(langCode).split("-")[0];

    return voiceBase === targetBase;
}

function findPreferredVoice(available, names, langCode) {
    for (const preferredName of names) {
        const needle = preferredName.toLowerCase();

        const match = available.find(voice =>
            voice.name.toLowerCase().includes(needle) &&
            sameLanguage(voice, langCode)
        );

        if (match) return match;
    }

    return null;
}

// =========================================================
// BESTE STIMME AUSWÄHLEN
// =========================================================

export function getBestVoice(langCode) {
    if (!("speechSynthesis" in window)) return null;

    const targetLang = langCode || getLangCodeForGlobalLanguage();

    loadVoices();

    if (!voices.length) return null;

    const platform = getPlatform();

    // Zuerst Stimmen mit exakt passender Sprache verwenden.
    const exactMatches = voices.filter(voice =>
        sameLanguage(voice, targetLang)
    );

    // 1. Plattformbezogene Wunschstimme
    const platformNames =
        PLATFORM_PREFERENCES[platform]?.[targetLang] || [];

    const platformVoice = findPreferredVoice(
        exactMatches,
        platformNames,
        targetLang
    );

    if (platformVoice) return platformVoice;

    // 2. Allgemeine Wunschstimme
    const generalVoice = findPreferredVoice(
        exactMatches,
        GENERAL_PREFERENCES[targetLang] || [],
        targetLang
    );

    if (generalVoice) return generalVoice;

    // 3. Standardstimme für die exakt passende Sprache
    const defaultExact = exactMatches.find(voice => voice.default);

    if (defaultExact) return defaultExact;

    // 4. Andere Stimme derselben exakten Sprache
    if (exactMatches.length > 0) return exactMatches[0];

    // 5. Regionale Alternative derselben Sprache
    const languageMatches = voices.filter(voice =>
        sameBaseLanguage(voice, targetLang)
    );

    if (languageMatches.length > 0) {
        return languageMatches.find(voice => voice.default) ||
            languageMatches[0];
    }

    // 6. Keine passende Stimme gefunden.
    // null lässt den Browser seine Standardstimme verwenden.
    return null;
}

// =========================================================
// SPRECHEN
// =========================================================

const ENGLISH_SPEECH_EXPANSIONS = {
    sth: "something",
    sb: "somebody",
    smth: "something",
    smb: "somebody",
    pl: "plural",
    "e.g": "for example",
    "i.e": "that is",
    etc: "and so on",
    mr: "Mister",
    mrs: "Missus",
    ms: "Miz",
    dr: "Doctor"
};

const ENGLISH_SPEECH_ABBREVIATIONS =
    /\b(?:sth|sb|smth|smb)\b\.?|\b(?:pl|etc|e\.g|i\.e)\.(?!\w)|\b(?:Mr|Mrs|Ms|Dr)\b\.?|\b[ap]\.m\.(?!\w)|\b(?:AM|PM|TV|DVD|PE|RE|ICT|UK|USA|AD|BC|VAR|DLR|TTS)\b/gi;

const FRENCH_SPEECH_ABBREVIATIONS =
    /\(\s*(?:fam\.|adj\.\s*inv\.)\s*\)|\b(?:qn|qc)\b(?:\s*\/\s*(?:qn|qc)\b)*(?:\s*\/\s*\+\s*inf\.)?|\+\s*inf\.|\b(?:M|Mme|Mlle)\.(?=\s+\p{Lu})/gu;
const PORTUGUESE_SPEECH_ABBREVIATIONS = /\bsra?\.(?!\p{L})|\s+[mf]\s+(?:Pl|Sg)\.?\s*$/giu;

function expandEnglish(match) {
    const abbreviation = match.replace(/\.$/, "");
    const fullWord = ENGLISH_SPEECH_EXPANSIONS[abbreviation.toLowerCase()];
    if (!fullWord && !abbreviation.includes(".") && match !== match.toUpperCase()) {
        return match;
    }
    return fullWord ?? abbreviation.replace(/\./g, "").toUpperCase().split("").join(" ");
}

function expandFrench(match) {
    if (match.startsWith("(")) return "";
    if (match.startsWith("+")) return "un infinitif";
    const titles = { "M.": "Monsieur", "Mme.": "Madame", "Mlle.": "Mademoiselle" };
    return titles[match] ?? match.split(/\s*\/\s*/).map(part => {
        if (part === "qn") return "quelqu’un";
        if (part === "qc") return "quelque chose";
        return "un infinitif";
    }).join(" ou ");
}

function expandPortuguese(match) {
    const abbreviation = match.toLowerCase();
    if (abbreviation === "sr.") return "senhor";
    if (abbreviation === "sra.") return "senhora";
    return "";
}

const SPEECH_ABBREVIATIONS = new Map([
    ["en", [ENGLISH_SPEECH_ABBREVIATIONS, expandEnglish]],
    ["fr", [FRENCH_SPEECH_ABBREVIATIONS, expandFrench]],
    ["pt", [PORTUGUESE_SPEECH_ABBREVIATIONS, expandPortuguese]]
]);

function prepareSpeechText(text, language, onBoundary) {
    const rules = SPEECH_ABBREVIATIONS.get(language);
    if (!rules) return { spoken: text, onBoundary };
    const [abbreviations, expand] = rules;
    const replacements = [];
    let offset = 0;
    const spoken = text.replace(abbreviations, (match, index) => {
        const expanded = expand(match);
        if (expanded === match) return match;

        const start = index + offset;
        offset += expanded.length - match.length;
        replacements.push({ start, end: start + expanded.length, index, offset });
        return expanded;
    });

    if (!replacements.length || typeof onBoundary !== "function") {
        return { spoken, onBoundary };
    }

    let lastReplacement;
    return {
        spoken,
        onBoundary(event) {
            if (event.name !== "word") {
                onBoundary(event);
                return;
            }

            let charIndex = event.charIndex;
            for (const replacement of replacements) {
                if (event.charIndex < replacement.start) break;
                if (event.charIndex < replacement.end) {
                    if (lastReplacement === replacement) return;
                    lastReplacement = replacement;
                    charIndex = replacement.index;
                    break;
                }
                charIndex = event.charIndex - replacement.offset;
            }
            onBoundary({ name: event.name, charIndex, originalText: true });
        }
    };
}

export async function speakAsync(text, lang, options = {}) {
    if (typeof text !== "string" || !text.trim()) return;
    const language = lang || getLangCodeForGlobalLanguage();
    const isLatin = normalizeLanguage(language).split("-")[0] === "la";
    if (isLatin) {
        const ready = prepareSpeech();
        const run = getAudioRun();
        const filename = latinClips.get(text.trim().normalize("NFC"));
        if (filename && ready && getPlatform() !== "ios") {
            // Safari can leave resume() pending while waiting for a user gesture.
            let timeout;
            await Promise.race([
                ready,
                new Promise(resolve => { timeout = setTimeout(resolve, 350); })
            ]);
            clearTimeout(timeout);
        }
        if (run !== getAudioRun()) return;
        if (filename && await playLatinClip(filename, options)) return;
        if (run !== getAudioRun()) return;
    }

    return new Promise(resolve => {
        if (!("speechSynthesis" in window)) {
            resolve();
            return;
        }

        initVoices();

        const voice = getBestVoice(language);
        // Latin must not fall through to an unrelated browser voice.
        if (isLatin && !voice) {
            resolve();
            return;
        }

        const speech = prepareSpeechText(
            text, normalizeLanguage(language).split("-")[0], options.onBoundary
        );
        const utter = new SpeechSynthesisUtterance(speech.spoken);
        utter.lang = language;
        utter.rate = options.rate ?? 1.0;
        utter.pitch = options.pitch ?? 1.0;
        utter.volume = options.volume ?? 1.0;

        if (voice) {
            utter.voice = voice;
        }

        if (typeof speech.onBoundary === "function") {
            utter.onboundary = speech.onBoundary;
        }

        let finished = false;
        let speechStartTimeout;

        const finish = () => {
            if (finished) return;

            finished = true;
            clearTimeout(speechStartTimeout);
            activeSpeech.delete(finish);
            utter.onend = null;
            utter.onerror = null;
            utter.onboundary = null;
            utter.onstart = null;

            resolve();
        };

        activeSpeech.add(finish);
        utter.onend = finish;
        utter.onerror = finish;
        if (getPlatform() === "ios") {
            // Continue the sequence if Safari drops an utterance without an event.
            utter.onstart = () => clearTimeout(speechStartTimeout);
            speechStartTimeout = setTimeout(finish, 3500);
        }

        console.info("[SprachHero Audio]", {
            platform: getPlatform(),
            language: utter.lang,
            voice: voice?.name || "Browser-Standardstimme",
            voiceLanguage: voice?.lang || "unbekannt",
            rate: utter.rate,
            latin: isLatin
        });

        try {
            window.speechSynthesis.speak(utter);
        } catch (error) {
            console.warn(
                "[SprachHero Audio] Wiedergabe fehlgeschlagen:",
                error
            );

            finish();
        }
    });
}

// =========================================================
// KOMPATIBILITÄT MIT BISHERIGEN AUFRUFEN
// =========================================================

export function speak(text, lang, options = {}) {
    return speakAsync(text, lang, options);
}

// =========================================================
// WIEDERGABE STOPPEN
// =========================================================

export function stopSpeaking() {
    audioRun += 1;
    for (const cancel of activeSpeech) cancel();
    if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
    }
}

// =========================================================
// SOUND-EFFEKTE
// =========================================================

export function playSfx(name) {
    try {
        const audio = new Audio(
            new URL(`./assets/sfx/${name}.wav`, document.baseURI).href
        );

        audio.volume = 0.7;

        const playback = audio.play();

        if (playback && typeof playback.catch === "function") {
            playback.catch(error => {
                console.warn(
                    "SFX konnte nicht abgespielt werden:",
                    name,
                    error
                );
            });
        }
    } catch (error) {
        console.warn(
            "SFX konnte nicht abgespielt werden:",
            name,
            error
        );
    }
}

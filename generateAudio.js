import fs from 'fs';
import path from 'path';
import { EdgeTTS } from 'node-edge-tts';
import { translations } from './translations.js';

const voiceMap = {
  "en-GB": "en-GB-SoniaNeural",
  "tr-TR": "tr-TR-EmelNeural",
  "pl-PL": "pl-PL-ZofiaNeural",
  "uk-UA": "uk-UA-OstapNeural",
  "ru-RU": "ru-RU-SvetlanaNeural",
  "ro-RO": "ro-RO-EmilNeural",
  "pt-PT": "pt-PT-RaquelNeural",
  "hi-IN": "hi-IN-SwaraNeural",
  "ar-SA": "ar-EG-SalmaNeural"
};

const outputDir = path.join(process.cwd(), 'public', 'audio');

if (!fs.existsSync(outputDir)) {
  fs.mkdirSync(outputDir, { recursive: true });
}

async function generateAll() {
  for (const [langCode, voiceName] of Object.entries(voiceMap)) {
    const text = translations[langCode]?.boilerGuide?.text;
    if (!text) continue;

    const filePath = path.join(outputDir, `boiler-guide-${langCode}.mp3`);
    console.log(`Oluşturuluyor: ${langCode} (${voiceName})...`);

    let selectedVoice = voiceName;
    let tts = new EdgeTTS({
      voice: selectedVoice,
      lang: langCode,
      outputFormat: 'audio-24khz-48kbitrate-mono-mp3'
    });

    await tts.ttsPromise(text, filePath);
    let fileSize = fs.statSync(filePath).size;
    if (langCode === "ar-SA" && fileSize < 1000) {
      fs.unlinkSync(filePath);
      selectedVoice = "ar-AE-FatimaNeural";
      console.warn(`Uyarı: ${langCode} dosyası 1 KB altında; ${selectedVoice} ile yeniden deneniyor.`);
      tts = new EdgeTTS({
        voice: selectedVoice,
        lang: langCode,
        outputFormat: 'audio-24khz-48kbitrate-mono-mp3'
      });
      await tts.ttsPromise(text, filePath);
      fileSize = fs.statSync(filePath).size;
    }

    if (fileSize < 1000) {
      fs.unlinkSync(filePath);
      console.warn(`Uyarı: ${langCode} dosyası 1 KB altında (${fileSize} byte); dosya silindi.`);
      continue;
    }

    console.log(`Tamamlandı: ${filePath}`);
  }
  console.log('\nTüm 9 dil için MP3 ses dosyaları başarıyla oluşturuldu!');
}

generateAll().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

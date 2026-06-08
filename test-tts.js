const fetch = require('node-fetch');
const dotenv = require('dotenv');
dotenv.config({ path: '.env.local' });

async function testTTS(text) {
  const url = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-tts:generateContent?key=' + process.env.GOOGLE_AI_API_KEY;
  const body = {
    contents: [{ parts: [{ text }] }],
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Charon' } } }
    }
  };
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const json = await res.json();
  if (json.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data) {
    console.log('SUCCESS for: ' + text);
  } else {
    console.log('FAILED for: ' + text);
    console.log(JSON.stringify(json));
  }
}
async function run() {
  await testTTS('ಇದು exclusive ಆದ 2400 square feet layout');
  await testTTS('ಇದು ಎಕ್ಸ್ಕ್ಲೂಸಿವ್ 2400 ಸ್ಕ್ವೇರ್ ಫೀಟ್ ಲೇಔಟ್');
  await testTTS('ಇದು exclusive 2400 sq feet layout');
  await testTTS('ಇದು premium 2400 square feet layout');
  await testTTS('ಇದು 2400 square feet layout');
}
run();

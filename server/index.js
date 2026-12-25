'use strict';
const { loadConfig } = require('./config');
const { createServer } = require('./create');
const { INTRO } = require('./lib/speech');

const config = loadConfig();
createServer(config).then(({ server, db, speech, io }) => {
    server.listen(config.port, () => {
        console.log(`MedAssist is running at http://localhost:${config.port}`);
        console.log(`AI: ${config.geminiKey ? config.geminiModel : 'off, so the intake chat is unavailable. Set GEMINI_API_KEY.'}`);
        speech.say(INTRO.en); // ready before the first visitor, who would otherwise wait several seconds
        if (config.demo) console.log('Demo mode: fictional data, demo logins shown on the sign-in page.');
        else if (!db.get('SELECT id FROM doctors LIMIT 1')) console.log('No doctors yet. Add one with: npm run add-doctor');
    });
    const stop = () => { io.close(); setTimeout(() => process.exit(0), 3000).unref(); };
    process.on('SIGTERM', stop);
    process.on('SIGINT', stop);
}).catch((err) => { console.error('Could not start:', err); process.exit(1); });

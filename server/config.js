'use strict';
const path = require('path');

const on = (v) => /^(1|true|yes|on)$/i.test(v || '');

function loadConfig(env = process.env) {
    const production = env.NODE_ENV === 'production';
    return {
        port: Number(env.PORT) || 3000,
        dataFile: env.DATA_FILE || path.join(__dirname, '..', 'data', 'medassist.db'),
        // Demo mode seeds fictional people and shows their logins. Off by default in production.
        demo: env.DEMO_MODE === undefined ? !production : on(env.DEMO_MODE),
        demoResetHours: Number(env.DEMO_RESET_HOURS) || 0,
        cookieSecure: env.COOKIE_SECURE === undefined ? production : on(env.COOKIE_SECURE),
        trustProxy: on(env.TRUST_PROXY),
        sessionHours: 12,
        timeZone: env.CLINIC_TZ || 'Asia/Karachi',
        geminiKey: (env.GEMINI_API_KEY || '').trim(),
        geminiModel: env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
        geminiBackupModel: env.GEMINI_BACKUP_MODEL || 'gemini-3.1-flash-lite',
        aiDailyLimit: Number(env.AI_DAILY_LIMIT) || 500,
        speechRegion: env.SPEECH_REGION || '',
        speechResourceId: env.SPEECH_RESOURCE_ID || '',
        turn: env.TURN_URL
            ? { urls: env.TURN_URL, username: env.TURN_USERNAME, credential: env.TURN_CREDENTIAL }
            : null,
    };
}

module.exports = { loadConfig };

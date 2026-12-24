'use strict';
/** Emergency phrases are fixed rules, so the warning never depends on an AI service. */

const SPECIALTIES = ['General Physician', 'Cardiologist', 'Dermatologist', 'Pediatrician', 'Neurologist'];

// English, Roman Urdu and Urdu. Written to over-warn: a false alarm is better than a missed emergency.
const RED_FLAGS = [
    /chest (pain|pressure|tightness|discomfort)|pain in (my |the )?chest|seen[ea] (me|mein|main) (dard|dabao)|سینے میں (درد|دباؤ|شدید درد)/i,
    /(can'?t|cannot|can not|unable to|hard to|struggling to|difficulty|trouble) breath|short(ness)? of breath|saans (nahi|lene)|سانس (نہیں|لینے میں|پھول)/i,
    /(face|mouth) (is )?(droop|numb)|slurred speech|can'?t (speak|move my)|sudden(ly)? (weak|numb|blind)|worst headache|falij|فالج|چہرہ ٹیڑھا/i,
    /unconscious|passed out|faint(ed|ing)|not waking|seizure|convulsion|behosh|بے ہوش|بیہوش|دورہ پڑ/i,
    /(heavy|severe|won'?t stop|can'?t stop|a lot of) bleed|bleeding (heavily|a lot|won'?t stop)|vomit(ing)? blood|cough(ing)? (up )?blood|khoon ki ulti|خون کی الٹی|خون بند نہیں/i,
    /kill myself|suicid|end my life|want to die|hurt myself|self.?harm|khudkushi|خودکشی|مرنا چاہت|جان لے لوں/i,
    /overdose|swallowed (poison|bleach)|poison(ed|ing)|zehar|زہر/i,
    /(throat|tongue) (is )?(swelling|swollen|closing)|anaphyla|گلا سوج/i,
];
// Only an immediate "no ..." counts as a denial, so "no, I have chest pain" still warns.
const DENIAL = /(?:\b(?:no|without|don'?t have|do not have|never had)(?: any)?) $/i;

function isEmergency(text) {
    return RED_FLAGS.some((rule) => {
        const re = new RegExp(rule.source, 'gi');
        for (let m; (m = re.exec(text));) {
            if (!DENIAL.test(text.slice(0, m.index))) return true;
        }
        return false;
    });
}

const isUrdu = (text) => /[\u0600-\u06FF]/.test(text);

const EMERGENCY = {
    en: 'This could be an emergency. Please call 1122 now or go to the nearest emergency department, and do not wait for an online appointment. If you can, ask someone to stay with you.',
    ur: 'یہ ہنگامی صورتحال ہو سکتی ہے۔ براہ کرم ابھی 1122 پر کال کریں یا قریبی ایمرجنسی جائیں، اور آن لائن اپائنٹمنٹ کا انتظار نہ کریں۔ ہو سکے تو کسی کو اپنے ساتھ رکھیں۔',
};
const emergencyReply = (text) => EMERGENCY[isUrdu(text) ? 'ur' : 'en'];

module.exports = { SPECIALTIES, isEmergency, emergencyReply };

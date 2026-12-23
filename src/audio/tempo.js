// Every record in the DJ booth shares one tempo and one length, so any two can be mixed.

export const BPM = 112;
export const BARS = 4;
export const LOOP_BEATS = BARS * 4;
export const BEAT = 60 / BPM; // seconds
export const STEP = BEAT / 4; // a sixteenth note
export const LOOP_SECONDS = BEAT * LOOP_BEATS;

export const loopLength = (sampleRate) => Math.round(LOOP_SECONDS * sampleRate);

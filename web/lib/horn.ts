// A pressure horn: a short tune of our own on two detuned reeds. Made on the spot, so there is no sound file, and only when someone presses it.
const TUNE: [semitones: number, beats: number][] = [[0, 1], [4, 1], [7, 1], [12, 2], [7, 1], [12, 1], [9, 1], [7, 3]];
const BEAT = 0.105, LOW = 311;
export const HORN_MS = TUNE.reduce((sum, [, beats]) => sum + beats, 0) * BEAT * 1000;
let sound: AudioContext | null = null, until = 0;

/** Plays the tune, unless it is still playing. Says whether it does. */
export function soundHorn(): boolean {
  if (Date.now() < until || typeof AudioContext === "undefined") return false;
  until = Date.now() + HORN_MS + 100;
  sound ??= new AudioContext();
  void sound.resume();
  const out = sound.createGain(), brass = sound.createBiquadFilter();
  out.gain.value = 0.11; // Loud enough to smile at, quiet enough for an office.
  brass.type = "lowpass"; brass.frequency.value = 2300; brass.Q.value = 1.4;
  brass.connect(out).connect(sound.destination);
  let at = sound.currentTime + 0.03;
  for (const [semitones, beats] of TUNE) {
    const long = beats * BEAT, pitch = LOW * 2 ** (semitones / 12);
    for (const [ratio, level] of [[1, 0.6], [1.008, 0.5], [1.5, 0.22]] as const) {
      const reed = sound.createOscillator(), level_ = sound.createGain();
      reed.type = "sawtooth"; reed.frequency.setValueAtTime(pitch * ratio * 0.96, at); reed.frequency.exponentialRampToValueAtTime(pitch * ratio, at + 0.03);
      level_.gain.setValueAtTime(0, at); level_.gain.linearRampToValueAtTime(level, at + 0.015); level_.gain.setValueAtTime(level, at + long * 0.78); level_.gain.linearRampToValueAtTime(0, at + long * 0.96);
      reed.connect(level_).connect(brass); reed.start(at); reed.stop(at + long);
    }
    at += long;
  }
  return true;
}

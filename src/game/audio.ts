type Cue = "pencil" | "confirm" | "alert" | "battle" | "radio" | "rail";

let context: AudioContext | null = null;

const getContext = () => {
  if (typeof window === "undefined" || !(window.AudioContext || window.webkitAudioContext)) return null;
  context ??= new (window.AudioContext || window.webkitAudioContext)();
  return context;
};

declare global {
  interface Window {
    webkitAudioContext?: typeof AudioContext;
  }
}

export function playCue(cue: Cue, volume: number) {
  if (volume <= 0) return;
  const audio = getContext();
  if (!audio) return;
  if (audio.state === "suspended") void audio.resume();

  const now = audio.currentTime;
  const output = audio.createGain();
  output.gain.setValueAtTime(Math.min(0.14, volume * 0.12), now);
  output.connect(audio.destination);

  const tone = (frequency: number, duration: number, type: OscillatorType = "sine", offset = 0, endFrequency?: number) => {
    const oscillator = audio.createOscillator();
    const envelope = audio.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, now + offset);
    if (endFrequency) oscillator.frequency.exponentialRampToValueAtTime(endFrequency, now + offset + duration);
    envelope.gain.setValueAtTime(0.001, now + offset);
    envelope.gain.exponentialRampToValueAtTime(0.8, now + offset + 0.012);
    envelope.gain.exponentialRampToValueAtTime(0.001, now + offset + duration);
    oscillator.connect(envelope);
    envelope.connect(output);
    oscillator.start(now + offset);
    oscillator.stop(now + offset + duration + 0.02);
  };

  if (cue === "pencil") {
    tone(150, 0.08, "sawtooth", 0, 95);
  } else if (cue === "confirm") {
    tone(440, 0.09, "sine");
    tone(660, 0.13, "sine", 0.07);
  } else if (cue === "alert") {
    tone(520, 0.12, "square");
    tone(420, 0.18, "square", 0.13);
  } else if (cue === "battle") {
    tone(74, 0.28, "sawtooth", 0, 42);
    tone(51, 0.22, "triangle", 0.12, 33);
  } else if (cue === "radio") {
    tone(910, 0.05, "square");
    tone(690, 0.04, "square", 0.07);
    tone(1050, 0.06, "square", 0.13);
  } else {
    tone(180, 0.09, "triangle");
    tone(120, 0.12, "triangle", 0.08);
  }

  window.setTimeout(() => output.disconnect(), 800);
}

export function unlockAudio() {
  const audio = getContext();
  if (audio?.state === "suspended") void audio.resume();
}

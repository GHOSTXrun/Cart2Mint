const cues = {
  power: [[148, 0, 0.045]], latch: [[174, 0, 0.035], [119, 0.035, 0.045]],
  boot: [[262, 0, 0.075], [392, 0.09, 0.085], [523, 0.19, 0.12]],
  start: [[312, 0, 0.065], [525, 0.065, 0.07]],
  jump: [[388, 0, 0.052], [559, 0.037, 0.065]],
  boost: [[227, 0, 0.12]], cell: [[698, 0, 0.09]], impact: [[134, 0, 0.075]],
  fire: [[710, 0, 0.042]], pulse: [[218, 0, 0.13], [465, 0.09, 0.12]],
  clear: [[392, 0, 0.08], [523, 0.08, 0.08], [659, 0.16, 0.14]],
  failed: [[246, 0, 0.085], [185, 0.09, 0.11], [124, 0.20, 0.16]],
};

export function createSound() {
  let context;
  let master;
  let level = 0.35;
  return {
    unlock() {
      if (!window.AudioContext || !level) return;
      try {
        if (!context) {
          context = new AudioContext();
          master = context.createGain();
          master.gain.value = level * 0.22;
          master.connect(context.destination);
        }
        if (context.state === 'suspended') context.resume().catch(() => {});
      } catch {
        return;
      }
    },
    level(value) {
      level = value;
      if (master) master.gain.setTargetAtTime(level * 0.22, context.currentTime, 0.012);
    },
    play(name) {
      if (!context || !master || !level || context.state === 'closed') return;
      for (const [frequency, offset, duration] of cues[name] ?? []) {
        const time = context.currentTime + offset;
        const voice = context.createOscillator();
        const envelope = context.createGain();
        voice.type = name === 'impact' || name === 'boost' ? 'triangle' : 'square';
        voice.frequency.setValueAtTime(frequency, time);
        envelope.gain.setValueAtTime(0.001, time);
        envelope.gain.exponentialRampToValueAtTime(0.22, time + 0.009);
        envelope.gain.exponentialRampToValueAtTime(0.001, time + duration);
        voice.connect(envelope);
        envelope.connect(master);
        voice.start(time);
        voice.stop(time + duration + 0.005);
        voice.onended = () => { voice.disconnect(); envelope.disconnect(); };
      }
    },
    dispose() { if (context && context.state !== 'closed') context.close().catch(() => {}); },
  };
}

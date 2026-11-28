// A short, quiet synthesized caw. No downloads, microphone, or autoplay.
export class CrowAudio {
  constructor(Context = globalThis.AudioContext || globalThis.webkitAudioContext) {
    this.Context = Context;
    this.context = null;
    this.enabled = false;
    this.wanted = false;
    this.sources = new Set();
    this.lastCaw = -Infinity;
    this.generation = 0;
  }

  async enable() {
    const generation = ++this.generation;
    this.wanted = true;
    if (!this.Context) return false;
    try {
      this.context ||= new this.Context();
      await this.context.resume();
      if (generation !== this.generation) {
        if (!this.wanted) await this.context.suspend().catch(() => {});
        return false;
      }
      this.enabled = this.context.state === 'running';
      return this.enabled;
    } catch {
      this.enabled = false;
      return false;
    }
  }

  disable() {
    ++this.generation;
    this.wanted = false;
    this.enabled = false;
    for (const source of this.sources) {
      try { source.stop(); } catch { /* Already ended. */ }
    }
    this.sources.clear();
    if (this.context?.state === 'running') this.context.suspend().catch(() => {});
  }

  caw() {
    const ctx = this.context;
    if (!this.enabled || ctx?.state !== 'running' || this.sources.size ||
        ctx.currentTime - this.lastCaw < 9) return false;
    this.lastCaw = ctx.currentTime;
    const duration = .62;
    const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * duration), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // Pulsed harmonics and filtered breath make a small, dry "caw", rather than a beep.
    let phase = 0;
    for (let i = 0; i < data.length; i++) {
      const t = i / ctx.sampleRate;
      const pitch = 560 - 230 * t / duration + 18 * Math.sin(t * 73);
      phase += 2 * Math.PI * pitch / ctx.sampleRate;
      const envelope = Math.min(1, t / .035) * Math.max(0, 1 - t / duration) ** .6;
      const rasp = Math.sin(phase) + .45 * Math.sin(phase * 2.04) +
        .2 * (Math.random() * 2 - 1);
      data[i] = rasp * envelope * (.7 + .3 * Math.sin(t * 90));
    }
    const source = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    source.buffer = buffer;
    filter.type = 'bandpass';
    filter.frequency.value = 1100;
    filter.Q.value = .8;
    gain.gain.setValueAtTime(0, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(.055, ctx.currentTime + .025);
    gain.gain.setValueAtTime(.055, ctx.currentTime + duration - .06);
    gain.gain.linearRampToValueAtTime(0, ctx.currentTime + duration);
    source.connect(filter).connect(gain).connect(ctx.destination);
    this.sources.add(source);
    source.onended = () => {
      this.sources.delete(source);
      source.disconnect(); filter.disconnect(); gain.disconnect();
    };
    source.start();
    return true;
  }
}

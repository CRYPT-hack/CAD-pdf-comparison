export class SoundEngine {
  private ctx?: AudioContext;
  private wind?: GainNode;
  private noise?: AudioBuffer;
  enable(on: boolean) {
    if (!on) {
      this.ctx?.suspend();
      return;
    }
    if (!this.ctx) {
      const a = (this.ctx = new AudioContext()),
        buffer = (this.noise = a.createBuffer(
          1,
          a.sampleRate * 3,
          a.sampleRate,
        )),
        data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      const source = a.createBufferSource(),
        filter = a.createBiquadFilter();
      source.buffer = buffer;
      source.loop = true;
      filter.frequency.value = 470;
      this.wind = a.createGain();
      this.wind.gain.value = 0.075;
      source.connect(filter).connect(this.wind).connect(a.destination);
      source.start();
    }
    this.ctx.resume();
  }
  ambience(mode: string) {
    if (this.wind && this.ctx)
      this.wind.gain.setTargetAtTime(
        mode === "pbr" ? 0.075 : 0.012,
        this.ctx.currentTime,
        0.22,
      );
  }
  play(kind: "click" | "paper" | "stamp") {
    const a = this.ctx;
    if (!a || a.state !== "running") return;
    const n = a.createBufferSource(),
      filter = a.createBiquadFilter(),
      gain = a.createGain(),
      t = a.currentTime;
    n.buffer = this.noise!;
    filter.frequency.value =
      kind === "stamp" ? 180 : kind === "paper" ? 1700 : 3200;
    gain.gain.setValueAtTime(kind === "stamp" ? 0.85 : 0.095, t);
    gain.gain.exponentialRampToValueAtTime(
      0.0001,
      t + (kind === "paper" ? 0.47 : kind === "stamp" ? 0.22 : 0.075),
    );
    n.connect(filter).connect(gain).connect(a.destination);
    n.start();
    n.stop(t + 0.5);
  }
  dispose() {
    this.ctx?.close();
  }
}

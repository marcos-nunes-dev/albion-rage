// A short warning sound, made on the spot (no audio file): two beeps, for what the player must fix in
// the game itself and would not read (the app opened inside a map: it does not know which).

let audio: AudioContext | null = null

export function beep(): void {
  try {
    audio ??= new AudioContext()
    // a context created without a click may start suspended
    if (audio.state === 'suspended') void audio.resume()
    const start = audio.currentTime + 0.02
    for (const [at, freq] of [
      [0, 880],
      [0.22, 660],
    ] as const) {
      const osc = audio.createOscillator()
      const gain = audio.createGain()
      osc.type = 'sine'
      osc.frequency.value = freq
      // soft attack and release: a chime, not a click
      gain.gain.setValueAtTime(0, start + at)
      gain.gain.linearRampToValueAtTime(0.25, start + at + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.001, start + at + 0.18)
      osc.connect(gain).connect(audio.destination)
      osc.start(start + at)
      osc.stop(start + at + 0.2)
    }
  } catch {
    // no audio device: the warning on screen stays
  }
}

/**
 * Rings when `on` turns true, and again every `everyMs` while it stays true; quiet once it is false.
 * Returns the function to call with each new state.
 */
export function alarm(everyMs: number, sound: () => void = beep, now: () => number = Date.now): (on: boolean) => void {
  let ringing = false
  let rang = 0
  return (on) => {
    if (!on) {
      ringing = false
      return
    }
    const at = now()
    if (!ringing || at - rang >= everyMs) {
      ringing = true
      rang = at
      sound()
    }
  }
}

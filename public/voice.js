// Reads texts aloud: with Amazon Polly, or with the voice of the phone when Polly is out of reach.
const SILENCE = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA='

export const createVoice = (fetchMp3) => {
  const player = new Audio()
  const saved = new Map() // text and language to sound, so a turn is said at once the second time
  let latest = 0

  const soundOf = async (text, lang) => {
    const key = `${lang} ${text}`
    if (!saved.has(key)) saved.set(key, `data:audio/mpeg;base64,${await fetchMp3(text, lang)}`)
    return saved.get(key)
  }

  const sayOnPhone = (text, lang) => {
    if (!globalThis.speechSynthesis) return // some browsers inside other apps have no voice
    const speech = new SpeechSynthesisUtterance(text)
    speech.lang = lang === 'hi' ? 'hi-IN' : 'en-IN'
    speechSynthesis.cancel()
    speechSynthesis.speak(speech)
  }

  return {
    /** Phones only play sound after a tap, so call this from one. */
    unlock: () => {
      player.src = SILENCE
      player.play().catch((error) => console.warn('Sound is locked:', error.message))
      globalThis.speechSynthesis?.speak(Object.assign(new SpeechSynthesisUtterance(' '), { volume: 0 }))
    },
    /** A newer text takes the place of an older one. */
    say: async (text, lang) => {
      latest += 1
      const mine = latest
      try {
        const sound = await soundOf(text, lang)
        if (mine !== latest) return
        player.src = sound
        await player.play()
      } catch (error) {
        if (error.name === 'AbortError' || mine !== latest) return
        console.warn('Polly not reachable, using the voice on this phone:', error.message)
        sayOnPhone(text, lang)
      }
    },
    hush: () => {
      latest += 1
      player.pause()
      globalThis.speechSynthesis?.cancel()
    },
    prepare: async (texts, lang) => {
      try {
        for (const text of texts) await soundOf(text, lang)
      } catch (error) {
        console.warn('Voice not prepared:', error.message)
      }
    },
  }
}

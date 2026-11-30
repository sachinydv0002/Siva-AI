import { useEffect, useRef, useState } from 'react'

const SPEECH_END_GRACE_MS = 900
const MAX_RECOGNITION_RESTARTS = 5

function getSpeechRecognition() {
  return window.SpeechRecognition || window.webkitSpeechRecognition || null
}

function normalizeWords(value) {
  return value
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
}

function isTtsEcho(transcript, spokenText) {
  const candidateWords = normalizeWords(transcript)
  const spokenWords = normalizeWords(spokenText)
  if (!candidateWords.length || !spokenWords.length || candidateWords.length > spokenWords.length) return false

  for (let start = 0; start <= spokenWords.length - candidateWords.length; start += 1) {
    if (candidateWords.every((word, index) => word === spokenWords[start + index])) return true
  }
  return false
}

function getSpeechLanguage(text) {
  if (/[\u0900-\u097f]/u.test(text)) return 'hi-IN'
  const hindiMarkers = new Set([
    'aap', 'aapka', 'aapki', 'aapke', 'hai', 'hain', 'hoon', 'hu', 'kya',
    'kaise', 'kyon', 'mera', 'meri', 'mere', 'mujhe', 'main', 'mein',
    'nahi', 'nahin', 'karna', 'karen', 'karo', 'ke', 'ki', 'ko', 'se',
    'tha', 'thi', 'the', 'tum', 'aur', 'accha', 'achha', 'bahut',
  ])
  const markerCount = normalizeWords(text).filter((word) => hindiMarkers.has(word)).length
  return markerCount >= 2 ? 'hi-IN' : 'en-IN'
}

function selectSpeechVoice(locale) {
  const voices = window.speechSynthesis?.getVoices?.() ?? []
  const normalizedLocale = locale.toLowerCase()
  return voices.find((voice) => (voice.lang ?? '').toLowerCase() === normalizedLocale)
    ?? voices.find((voice) => (voice.lang ?? '').toLowerCase().startsWith(normalizedLocale.slice(0, 2)))
    ?? null
}

function isExpectedRecognitionError(error) {
  return error?.name === 'InvalidStateError'
}

export default function useInterviewVoice({ messages, isStreaming, onSendMessage }) {
  const [microphoneEnabled, setMicrophoneEnabled] = useState(false)
  const [speakerEnabled, setSpeakerEnabled] = useState(true)
  const [voiceState, setVoiceState] = useState('idle')
  const [partialTranscript, setPartialTranscript] = useState('')
  const [notice, setNotice] = useState('')
  const recognitionRef = useRef(null)
  const recognitionRunningRef = useRef(false)
  const currentUtteranceRef = useRef(null)
  const intentionalStopRef = useRef(null)
  const restartTimerRef = useRef(null)
  const speechEndTimerRef = useRef(null)
  const microphoneEnabledRef = useRef(false)
  const speakerEnabledRef = useRef(true)
  const shouldListenRef = useRef(false)
  const sessionActiveRef = useRef(false)
  const endedRef = useRef(false)
  const mountedRef = useRef(false)
  const sivaSpeakingRef = useRef(false)
  const processingRef = useRef(isStreaming)
  const isStreamingRef = useRef(isStreaming)
  const wasStreamingRef = useRef(isStreaming)
  const awaitingResponseRef = useRef(false)
  const candidateSpeakingRef = useRef(false)
  const speechEndedRef = useRef(false)
  const turnSubmittedRef = useRef(false)
  const finalTranscriptRef = useRef('')
  const interimTranscriptRef = useRef('')
  const ttsTextRef = useRef('')
  const ttsEchoGuardUntilRef = useRef(0)
  const recognitionGenerationRef = useRef(0)
  const recognitionStartedAtRef = useRef(0)
  const restartAttemptsRef = useRef(0)
  const onSendMessageRef = useRef(onSendMessage)
  const startRecognitionRef = useRef(() => {})
  const speakResponseRef = useRef(() => {})

  function setMicrophoneState(enabled) {
    microphoneEnabledRef.current = enabled
    setMicrophoneEnabled(enabled)
  }

  function clearSpeechTimers() {
    window.clearTimeout(restartTimerRef.current)
    window.clearTimeout(speechEndTimerRef.current)
    restartTimerRef.current = null
    speechEndTimerRef.current = null
  }

  function isCurrentSession(generation) {
    return mountedRef.current
      && sessionActiveRef.current
      && !endedRef.current
      && generation === recognitionGenerationRef.current
  }

  function stopRecognition(reason, abort = false) {
    const recognition = recognitionRef.current
    if (!recognition) return

    intentionalStopRef.current = { instance: recognition, reason }
    try {
      recognition.stop()
    } catch (error) {
      if (!isExpectedRecognitionError(error)) {
        console.error('Unable to stop Interview Mode speech recognition:', error)
      }
    }

    if (abort) {
      try {
        recognition.abort()
      } catch (error) {
        if (!isExpectedRecognitionError(error)) {
          console.error('Unable to abort Interview Mode speech recognition:', error)
        }
      }
    }
  }

  function cancelSpeech() {
    currentUtteranceRef.current = null
    sivaSpeakingRef.current = false
    ttsEchoGuardUntilRef.current = 0
    window.speechSynthesis?.cancel()
  }

  function interruptSpeech() {
    if (!sivaSpeakingRef.current) return
    cancelSpeech()
    candidateSpeakingRef.current = true
    speechEndedRef.current = false
    setVoiceState('candidate-speaking')
  }

  function appendFinalTranscript(text) {
    const segment = text.trim()
    if (!segment) return
    const current = finalTranscriptRef.current.trim()
    const normalizedCurrent = normalizeWords(current).join(' ')
    const normalizedSegment = normalizeWords(segment).join(' ')
    if (!normalizedSegment || normalizedCurrent.endsWith(normalizedSegment)) return
    finalTranscriptRef.current = `${current}${current ? ' ' : ''}${segment}`
  }

  function submitAnswer() {
    const answer = finalTranscriptRef.current.trim()
    if (
      !answer
      || turnSubmittedRef.current
      || processingRef.current
      || isStreamingRef.current
      || sivaSpeakingRef.current
      || endedRef.current
      || !sessionActiveRef.current
    ) return

    turnSubmittedRef.current = true
    awaitingResponseRef.current = true
    processingRef.current = true
    shouldListenRef.current = false
    candidateSpeakingRef.current = false
    speechEndedRef.current = false
    finalTranscriptRef.current = ''
    interimTranscriptRef.current = ''
    setPartialTranscript('')
    setVoiceState('processing')
    stopRecognition('processing')
    onSendMessageRef.current(answer, 'interview', [], { focusComposer: false })
  }

  function scheduleSpeechEnd() {
    window.clearTimeout(speechEndTimerRef.current)
    if (
      !candidateSpeakingRef.current
      || sivaSpeakingRef.current
      || processingRef.current
      || endedRef.current
    ) return

    speechEndedRef.current = true
    speechEndTimerRef.current = window.setTimeout(() => {
      speechEndTimerRef.current = null
      if (sivaSpeakingRef.current || processingRef.current || endedRef.current) return
      if (finalTranscriptRef.current.trim()) {
        stopRecognition('speech-end')
      } else {
        candidateSpeakingRef.current = false
        speechEndedRef.current = false
        interimTranscriptRef.current = ''
        setPartialTranscript('')
        setVoiceState('listening')
      }
    }, SPEECH_END_GRACE_MS)
  }

  function scheduleRecognitionRestart(generation) {
    if (
      !isCurrentSession(generation)
      || !shouldListenRef.current
      || !microphoneEnabledRef.current
      || processingRef.current
      || recognitionRef.current
      || restartTimerRef.current
    ) return

    if (restartAttemptsRef.current >= MAX_RECOGNITION_RESTARTS) {
      shouldListenRef.current = false
      setMicrophoneState(false)
      setVoiceState('idle')
      setNotice('Speech recognition stopped unexpectedly. You can continue with the text composer or turn the microphone on again.')
      return
    }

    const delay = Math.min(250 * (2 ** restartAttemptsRef.current), 2000)
    restartAttemptsRef.current += 1
    restartTimerRef.current = window.setTimeout(() => {
      restartTimerRef.current = null
      if (isCurrentSession(generation)) startRecognitionRef.current()
    }, delay)
  }

  function startRecognition() {
    const Recognition = getSpeechRecognition()
    if (
      !Recognition
      || !mountedRef.current
      || !sessionActiveRef.current
      || endedRef.current
      || !shouldListenRef.current
      || !microphoneEnabledRef.current
      || processingRef.current
      || recognitionRef.current
    ) return false

    window.clearTimeout(restartTimerRef.current)
    restartTimerRef.current = null
    const generation = recognitionGenerationRef.current
    let recognition
    try {
      recognition = new Recognition()
    } catch (error) {
      if (!isExpectedRecognitionError(error)) {
        console.error('Unable to create Interview Mode speech recognition:', error)
      }
      shouldListenRef.current = false
      setMicrophoneState(false)
      setVoiceState('idle')
      setNotice('Speech recognition could not start. You can continue with the text composer.')
      return false
    }
    let stopReason = null
    recognition.continuous = true
    recognition.interimResults = true
    recognition.lang = 'en-IN'
    recognitionRef.current = recognition
    recognitionRunningRef.current = false

    recognition.onstart = () => {
      if (!isCurrentSession(generation) || recognitionRef.current !== recognition) return
      recognitionRunningRef.current = true
      recognitionStartedAtRef.current = Date.now()
      if (!sivaSpeakingRef.current) {
        setVoiceState(candidateSpeakingRef.current ? 'candidate-speaking' : 'listening')
      }
    }

    recognition.onresult = (event) => {
      if (!isCurrentSession(generation) || recognitionRef.current !== recognition) return
      const filterEcho = sivaSpeakingRef.current || Date.now() < ttsEchoGuardUntilRef.current
      const spokenText = ttsTextRef.current
      const speechHadEnded = speechEndedRef.current
      let interim = ''
      let receivedCandidateSpeech = false
      let receivedFinalTranscript = false

      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index]
        const transcript = result[0]?.transcript?.trim() ?? ''
        if (!transcript || (filterEcho && isTtsEcho(transcript, spokenText))) continue

        if (sivaSpeakingRef.current) interruptSpeech()
        receivedCandidateSpeech = true
        candidateSpeakingRef.current = true
        speechEndedRef.current = false
        window.clearTimeout(speechEndTimerRef.current)
        speechEndTimerRef.current = null
        if (result.isFinal) {
          appendFinalTranscript(transcript)
          receivedFinalTranscript = true
        }
        else interim += `${transcript} `
      }

      if (receivedCandidateSpeech) {
        interimTranscriptRef.current = interim.trim()
        setPartialTranscript(`${finalTranscriptRef.current} ${interimTranscriptRef.current}`.trim())
        setVoiceState('candidate-speaking')
        if (receivedFinalTranscript && speechHadEnded) scheduleSpeechEnd()
      }
    }

    recognition.onspeechstart = () => {
      if (!isCurrentSession(generation) || recognitionRef.current !== recognition || sivaSpeakingRef.current) return
      speechEndedRef.current = false
      window.clearTimeout(speechEndTimerRef.current)
      speechEndTimerRef.current = null
    }

    recognition.onspeechend = () => {
      if (
        !isCurrentSession(generation)
        || recognitionRef.current !== recognition
        || sivaSpeakingRef.current
        || processingRef.current
      ) return
      if (candidateSpeakingRef.current && (finalTranscriptRef.current.trim() || interimTranscriptRef.current.trim())) {
        scheduleSpeechEnd()
      }
    }

    recognition.onerror = (event) => {
      if (!isCurrentSession(generation) || recognitionRef.current !== recognition) return
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        shouldListenRef.current = false
        setMicrophoneState(false)
        setVoiceState('idle')
        setNotice('Microphone permission was denied. Continue with the text composer or enable the microphone in browser settings.')
      } else if (event.error === 'audio-capture' || event.error === 'network') {
        shouldListenRef.current = false
        setMicrophoneState(false)
        setVoiceState('idle')
        setNotice('Speech recognition is unavailable. You can continue with the text composer.')
      }
    }

    recognition.onend = () => {
      const intentionalStop = intentionalStopRef.current?.instance === recognition
        ? intentionalStopRef.current.reason
        : stopReason
      if (recognitionRef.current === recognition) {
        recognitionRef.current = null
        recognitionRunningRef.current = false
      }
      if (intentionalStopRef.current?.instance === recognition) intentionalStopRef.current = null
      if (!isCurrentSession(generation)) return

      const ranFor = Date.now() - recognitionStartedAtRef.current
      if (ranFor > 5000) restartAttemptsRef.current = 0
      if (intentionalStop === 'end' || intentionalStop === 'unmount' || intentionalStop === 'mute') return
      if (intentionalStop === 'processing' || processingRef.current || isStreamingRef.current) return
      if (sivaSpeakingRef.current) {
        scheduleRecognitionRestart(generation)
        return
      }
      if (finalTranscriptRef.current.trim() && candidateSpeakingRef.current) {
        submitAnswer()
        return
      }

      if (!candidateSpeakingRef.current) {
        interimTranscriptRef.current = ''
        setPartialTranscript('')
      }
      if (speechEndedRef.current && !finalTranscriptRef.current.trim()) {
        candidateSpeakingRef.current = false
        speechEndedRef.current = false
        setVoiceState('listening')
      }
      scheduleRecognitionRestart(generation)
    }

    try {
      recognition.start()
      return true
    } catch (error) {
      recognitionRef.current = null
      recognitionRunningRef.current = false
      if (!isExpectedRecognitionError(error)) {
        console.error('Interview speech recognition failed to start:', error)
      }
      shouldListenRef.current = false
      setMicrophoneState(false)
      setVoiceState('idle')
      setNotice('Speech recognition could not start. You can continue with the text composer.')
      return false
    }
  }

  function speakResponse(text) {
    const cleanText = text
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/[`*_>#]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
    if (!cleanText || !window.speechSynthesis || !window.SpeechSynthesisUtterance) {
      setNotice('Text-to-speech is not supported in this browser. You can continue with text or enable speech recognition.')
      if (microphoneEnabledRef.current && sessionActiveRef.current) startRecognitionRef.current()
      else setVoiceState('idle')
      return
    }

    cancelSpeech()
    const language = getSpeechLanguage(cleanText)
    const utterance = new window.SpeechSynthesisUtterance(cleanText)
    const voice = selectSpeechVoice(language)
    utterance.lang = language
    if (voice) utterance.voice = voice
    ttsTextRef.current = cleanText
    sivaSpeakingRef.current = true
    currentUtteranceRef.current = utterance
    setVoiceState('speaking')

    if (microphoneEnabledRef.current && sessionActiveRef.current) {
      shouldListenRef.current = true
      startRecognitionRef.current()
    }

    utterance.onstart = () => {
      if (currentUtteranceRef.current !== utterance || endedRef.current) return
      sivaSpeakingRef.current = true
      setVoiceState('speaking')
    }
    utterance.onend = () => {
      if (currentUtteranceRef.current !== utterance) return
      currentUtteranceRef.current = null
      sivaSpeakingRef.current = false
      ttsEchoGuardUntilRef.current = Date.now() + 1200
      if (!sessionActiveRef.current || endedRef.current) return
      if (microphoneEnabledRef.current && shouldListenRef.current) {
        setVoiceState('listening')
        startRecognitionRef.current()
      } else {
        setVoiceState('idle')
      }
    }
    utterance.onerror = (event) => {
      if (currentUtteranceRef.current !== utterance) return
      currentUtteranceRef.current = null
      sivaSpeakingRef.current = false
      ttsEchoGuardUntilRef.current = Date.now() + 1200
      if (event.error !== 'canceled' && event.error !== 'interrupted') {
        setNotice('Siva could not play the spoken response. The text transcript is still available.')
      }
      if (sessionActiveRef.current && !endedRef.current && microphoneEnabledRef.current) {
        setVoiceState('listening')
        startRecognitionRef.current()
      } else {
        setVoiceState('idle')
      }
    }

    try {
      window.speechSynthesis.speak(utterance)
    } catch (error) {
      currentUtteranceRef.current = null
      sivaSpeakingRef.current = false
      if (!isExpectedRecognitionError(error)) {
        console.error('Unable to speak Interview Mode response:', error)
      }
      setNotice('Siva could not play the spoken response. The text transcript is still available.')
      if (microphoneEnabledRef.current && sessionActiveRef.current) startRecognitionRef.current()
      else setVoiceState('idle')
    }
  }

  function beginVoiceSession() {
    recognitionGenerationRef.current += 1
    endedRef.current = false
    sessionActiveRef.current = true
    shouldListenRef.current = false
    processingRef.current = false
    awaitingResponseRef.current = false
    turnSubmittedRef.current = false
    candidateSpeakingRef.current = false
    speechEndedRef.current = false
    finalTranscriptRef.current = ''
    interimTranscriptRef.current = ''
    restartAttemptsRef.current = 0
    clearSpeechTimers()
    setPartialTranscript('')
    setNotice('')
  }

  async function enableMicrophone() {
    if (!mountedRef.current || !sessionActiveRef.current || endedRef.current) return false
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicrophoneState(false)
      setNotice('Microphone access is not available. You can continue with the text composer.')
      return false
    }

    try {
      const permissionStream = await navigator.mediaDevices.getUserMedia({ audio: true })
      permissionStream.getTracks().forEach((track) => track.stop())
    } catch (error) {
      if (!mountedRef.current || !sessionActiveRef.current || endedRef.current) return false
      setMicrophoneState(false)
      setNotice(error.name === 'NotAllowedError'
        ? 'Microphone permission was denied. You can continue with the text composer.'
        : 'Microphone is unavailable. You can continue with the text composer.')
      return false
    }

    if (!mountedRef.current || !sessionActiveRef.current || endedRef.current) return false
    if (!getSpeechRecognition()) {
      setMicrophoneState(false)
      setNotice('Speech recognition is not supported in this browser. You can continue with the text composer.')
      return false
    }

    setMicrophoneState(true)
    shouldListenRef.current = true
    restartAttemptsRef.current = 0
    setNotice('')
    return true
  }

  async function toggleMicrophone() {
    if (microphoneEnabledRef.current) {
      setMicrophoneState(false)
      shouldListenRef.current = false
      candidateSpeakingRef.current = false
      speechEndedRef.current = false
      finalTranscriptRef.current = ''
      interimTranscriptRef.current = ''
      clearSpeechTimers()
      setPartialTranscript('')
      if (!sivaSpeakingRef.current) setVoiceState('idle')
      stopRecognition('mute')
      return
    }

    const enabled = await enableMicrophone()
    if (!enabled || !sessionActiveRef.current || endedRef.current) return
    if (sivaSpeakingRef.current) setVoiceState('speaking')
    startRecognitionRef.current()
  }

  function toggleSpeaker() {
    const nextEnabled = !speakerEnabledRef.current
    speakerEnabledRef.current = nextEnabled
    setSpeakerEnabled(nextEnabled)
    if (!nextEnabled && sivaSpeakingRef.current) {
      cancelSpeech()
      ttsEchoGuardUntilRef.current = 0
      if (microphoneEnabledRef.current && sessionActiveRef.current) {
        setVoiceState('listening')
        startRecognitionRef.current()
      } else {
        setVoiceState('idle')
      }
    }
  }

  function endVoiceSession() {
    endedRef.current = true
    sessionActiveRef.current = false
    shouldListenRef.current = false
    processingRef.current = false
    awaitingResponseRef.current = false
    turnSubmittedRef.current = true
    recognitionGenerationRef.current += 1
    clearSpeechTimers()
    stopRecognition('end', true)
    recognitionRef.current = null
    recognitionRunningRef.current = false
    intentionalStopRef.current = null
    cancelSpeech()
    finalTranscriptRef.current = ''
    interimTranscriptRef.current = ''
    setMicrophoneState(false)
    setPartialTranscript('')
    setVoiceState('idle')
  }

  useEffect(() => {
    startRecognitionRef.current = startRecognition
    speakResponseRef.current = speakResponse
    onSendMessageRef.current = onSendMessage
  })

  useEffect(() => {
    mountedRef.current = true
    endedRef.current = false
    return () => {
      mountedRef.current = false
      endedRef.current = true
      sessionActiveRef.current = false
      shouldListenRef.current = false
      processingRef.current = false
      recognitionGenerationRef.current += 1
      clearSpeechTimers()
      stopRecognition('unmount', true)
      recognitionRef.current = null
      recognitionRunningRef.current = false
      intentionalStopRef.current = null
      cancelSpeech()
    }
  }, [])

  useEffect(() => {
    isStreamingRef.current = isStreaming
    if (isStreaming) {
      wasStreamingRef.current = true
      awaitingResponseRef.current = true
      processingRef.current = true
      if (sivaSpeakingRef.current) cancelSpeech()
      window.clearTimeout(speechEndTimerRef.current)
      speechEndTimerRef.current = null
      stopRecognition('processing')
      return
    }

    if (!wasStreamingRef.current || !awaitingResponseRef.current) return
    wasStreamingRef.current = false
    awaitingResponseRef.current = false
    processingRef.current = false
    turnSubmittedRef.current = false
    candidateSpeakingRef.current = false
    speechEndedRef.current = false
    finalTranscriptRef.current = ''
    interimTranscriptRef.current = ''
    setPartialTranscript('')
    if (!sessionActiveRef.current || endedRef.current) return

    const response = [...messages].reverse().find((item) => item.sender === 'ai' && item.text?.trim())?.text
    if (!response || response.startsWith('**Unable to get a response.**')) {
      if (microphoneEnabledRef.current && shouldListenRef.current) startRecognitionRef.current()
      else setVoiceState('idle')
      return
    }
    if (speakerEnabledRef.current) speakResponseRef.current(response)
    else if (microphoneEnabledRef.current && shouldListenRef.current) startRecognitionRef.current()
    else setVoiceState('idle')
  }, [isStreaming, messages])

  return {
    microphoneEnabled,
    speakerEnabled,
    voiceState,
    partialTranscript,
    notice,
    setNotice,
    beginVoiceSession,
    enableMicrophone,
    toggleMicrophone,
    toggleSpeaker,
    speakResponse,
    startListening: startRecognition,
    endVoiceSession,
  }
}

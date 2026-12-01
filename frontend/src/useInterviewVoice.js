import { useEffect, useRef, useState } from 'react'

const SPEECH_END_GRACE_MS = 900
const SIVA_TTS_SETTLE_MS = 800
const BARGE_IN_RECOGNITION_DELAY_MS = 120
const MAX_RECOGNITION_RESTARTS = 5
const BARGE_IN_RMS_THRESHOLD = 0.025
const BARGE_IN_CONFIRMATION_MS = 140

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

function getSpeechLanguage(text) {
  if (/[\u0900-\u097f]/u.test(text)) return 'hi-IN'

  const hindiMarkers = new Set([
    'aap',
    'aapka',
    'aapki',
    'aapke',
    'hai',
    'hain',
    'hoon',
    'hu',
    'kya',
    'kaise',
    'kyon',
    'mera',
    'meri',
    'mere',
    'mujhe',
    'main',
    'mein',
    'nahi',
    'nahin',
    'karna',
    'karen',
    'karo',
    'ke',
    'ki',
    'ko',
    'se',
    'tha',
    'thi',
    'the',
    'tum',
    'aur',
    'accha',
    'achha',
    'bahut',
  ])

  const markerCount = normalizeWords(text).filter((word) =>
    hindiMarkers.has(word)
  ).length

  return markerCount >= 2 ? 'hi-IN' : 'en-IN'
}

function selectSpeechVoice(locale) {
  const voices = window.speechSynthesis?.getVoices?.() ?? []
  const normalizedLocale = locale.toLowerCase()

  return (
    voices.find(
      (voice) => (voice.lang ?? '').toLowerCase() === normalizedLocale
    ) ??
    voices.find((voice) =>
      (voice.lang ?? '')
        .toLowerCase()
        .startsWith(normalizedLocale.slice(0, 2))
    ) ??
    null
  )
}

function isExpectedRecognitionError(error) {
  return error?.name === 'InvalidStateError'
}

export function toSpokenText(text) {
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\bO\s*\(\s*n\s+log\s+n\s*\)/gi, 'O of n log n')
    .replace(/\bO\s*\(\s*log\s+n\s*\)/gi, 'O of log n')
    .replace(/\bO\s*\(\s*n\s*(?:\^\s*2|²)\s*\)/gi, 'O of n squared')
    .replace(/\bO\s*\(\s*n\s*\)/gi, 'O of n')
    .replace(/\bO\s*\(\s*1\s*\)/gi, 'O of one')
    .replace(/^\s{0,3}#{1,6}\s*/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+[.)]\s+/gm, '')
    .replace(/^\s*>+\s?/gm, '')
    .replace(/=>/g, ' leads to ')
    .replace(/->/g, ' to ')
    .replace(/[`*_~#$]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

export default function useInterviewVoice({
  messages,
  isStreaming,
  onSendMessage,
}) {
  const [microphoneEnabled, setMicrophoneEnabled] = useState(false)
  const [speakerEnabled, setSpeakerEnabled] = useState(true)
  const [voiceState, setVoiceState] = useState('idle')
  const [partialTranscript, setPartialTranscript] = useState('')
  const [visibleSpokenText, setVisibleSpokenText] = useState('')
  const [speechRevealActive, setSpeechRevealActive] = useState(false)
  const [speechResponseText, setSpeechResponseText] = useState('')
  const [notice, setNotice] = useState('')

  const recognitionRef = useRef(null)
  const recognitionRunningRef = useRef(false)
  const recognitionStartRequestedRef = useRef(false)

  const microphoneStreamRef = useRef(null)
  const audioContextRef = useRef(null)
  const microphoneSourceRef = useRef(null)
  const microphoneAnalyserRef = useRef(null)
  const microphoneSamplesRef = useRef(null)

  const bargeInFrameRef = useRef(null)
  const bargeInSpeechStartedAtRef = useRef(null)
  const bargeInMonitorStartingRef = useRef(false)

  const currentUtteranceRef = useRef(null)
  const intentionalStopRef = useRef(null)
  const pendingSpeechRef = useRef(null)

  const restartTimerRef = useRef(null)
  const speechEndTimerRef = useRef(null)
  const ttsSettleTimerRef = useRef(null)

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
  const processedFinalResultIdsRef = useRef(new Set())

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
    window.clearTimeout(ttsSettleTimerRef.current)

    restartTimerRef.current = null
    speechEndTimerRef.current = null
    ttsSettleTimerRef.current = null
  }

  function stopBargeInMonitor() {
    if (bargeInFrameRef.current !== null) {
      window.cancelAnimationFrame(bargeInFrameRef.current)
      bargeInFrameRef.current = null
    }

    bargeInSpeechStartedAtRef.current = null
  }

  function releaseMicrophoneCapture() {
    stopBargeInMonitor()

    microphoneSourceRef.current?.disconnect()
    microphoneSourceRef.current = null

    microphoneAnalyserRef.current = null
    microphoneSamplesRef.current = null

    const audioContext = audioContextRef.current
    audioContextRef.current = null

    if (audioContext && audioContext.state !== 'closed') {
      audioContext.close().catch((error) => {
        console.error(
          'Unable to close Interview Mode audio context:',
          error
        )
      })
    }

    microphoneStreamRef.current
      ?.getTracks()
      .forEach((track) => track.stop())

    microphoneStreamRef.current = null
  }

  function inspectMicrophoneForBargeIn(timestamp) {
    bargeInFrameRef.current = null

    const analyser = microphoneAnalyserRef.current
    const samples = microphoneSamplesRef.current

    if (
      !analyser ||
      !samples ||
      !sivaSpeakingRef.current ||
      !microphoneEnabledRef.current ||
      !sessionActiveRef.current ||
      endedRef.current
    ) {
      return
    }

    analyser.getByteTimeDomainData(samples)

    let squaredTotal = 0

    for (let index = 0; index < samples.length; index += 1) {
      const amplitude = (samples[index] - 128) / 128
      squaredTotal += amplitude * amplitude
    }

    const rms = Math.sqrt(squaredTotal / samples.length)

    if (rms >= BARGE_IN_RMS_THRESHOLD) {
      if (bargeInSpeechStartedAtRef.current === null) {
        bargeInSpeechStartedAtRef.current = timestamp
      }

      if (
        timestamp - bargeInSpeechStartedAtRef.current >=
        BARGE_IN_CONFIRMATION_MS
      ) {
        interruptSpeech()
        return
      }
    } else {
      bargeInSpeechStartedAtRef.current = null
    }

    bargeInFrameRef.current = window.requestAnimationFrame(
      inspectMicrophoneForBargeIn
    )
  }

  async function startBargeInMonitor() {
    stopBargeInMonitor()

    if (
      bargeInMonitorStartingRef.current ||
      microphoneAnalyserRef.current
    ) {
      return
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setNotice(
        'Voice interruption detection is unavailable. You can speak after Siva finishes.'
      )
      return
    }

    bargeInMonitorStartingRef.current = true
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      })

      if (
        !sivaSpeakingRef.current ||
        !microphoneEnabledRef.current ||
        !sessionActiveRef.current ||
        endedRef.current
      ) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }

      const AudioContext = window.AudioContext || window.webkitAudioContext
      if (!AudioContext) {
        stream.getTracks().forEach((track) => track.stop())
        setNotice(
          'Voice interruption detection is unavailable. You can speak after Siva finishes.'
        )
        return
      }

      const context = new AudioContext()
      const source = context.createMediaStreamSource(stream)
      const analyser = context.createAnalyser()
      analyser.fftSize = 512
      source.connect(analyser)

      microphoneStreamRef.current = stream
      audioContextRef.current = context
      microphoneSourceRef.current = source
      microphoneAnalyserRef.current = analyser
      microphoneSamplesRef.current = new Uint8Array(analyser.fftSize)
    } catch (error) {
      console.error('Unable to monitor Interview Mode barge-in:', error)
      setNotice(
        'Voice interruption detection is unavailable. You can speak after Siva finishes.'
      )
      return
    } finally {
      bargeInMonitorStartingRef.current = false
    }

    if (!microphoneAnalyserRef.current || !microphoneSamplesRef.current) return

    const context = audioContextRef.current

    const beginMonitoring = () => {
      if (
        sivaSpeakingRef.current &&
        microphoneEnabledRef.current &&
        sessionActiveRef.current &&
        !endedRef.current &&
        bargeInFrameRef.current === null
      ) {
        bargeInFrameRef.current = window.requestAnimationFrame(
          inspectMicrophoneForBargeIn
        )
      }
    }

    if (context?.state === 'suspended') {
      context
        .resume()
        .then(beginMonitoring)
        .catch((error) => {
          console.error(
            'Unable to resume Interview Mode audio monitoring:',
            error
          )

          setNotice(
            'Voice interruption detection is unavailable. You can speak after Siva finishes.'
          )
        })

      return
    }

    beginMonitoring()
  }

  function isCurrentSession(generation) {
    return (
      mountedRef.current &&
      sessionActiveRef.current &&
      !endedRef.current &&
      generation === recognitionGenerationRef.current
    )
  }

  function stopRecognition(reason, abort = false) {
    const recognition = recognitionRef.current

    if (!recognition) return

    intentionalStopRef.current = {
      instance: recognition,
      reason,
    }

    try {
      if (abort) {
        recognition.abort()
      } else {
        recognition.stop()
      }
    } catch (error) {
      if (!isExpectedRecognitionError(error)) {
        console.error(
          `Unable to ${abort ? 'abort' : 'stop'} Interview Mode speech recognition:`,
          error
        )
      }
    }
  }

  function discardRecognition(reason = 'discard') {
    const recognition = recognitionRef.current

    if (!recognition) return false

    recognitionGenerationRef.current += 1
    recognitionRunningRef.current = false
    recognitionStartRequestedRef.current = false
    intentionalStopRef.current = {
      instance: recognition,
      reason,
    }

    window.clearTimeout(restartTimerRef.current)
    restartTimerRef.current = null

    try {
      recognition.abort()
    } catch (error) {
      if (!isExpectedRecognitionError(error)) {
        console.error(
          'Unable to abort Interview Mode speech recognition:',
          error
        )
      }
    }

    return true
  }

  function cancelSpeech() {
    pendingSpeechRef.current = null
    window.clearTimeout(ttsSettleTimerRef.current)
    ttsSettleTimerRef.current = null
    currentUtteranceRef.current = null
    sivaSpeakingRef.current = false

    stopBargeInMonitor()
    releaseMicrophoneCapture()

    window.speechSynthesis?.cancel()
  }

  function startListeningAfterTtsCancellation() {
    window.clearTimeout(ttsSettleTimerRef.current)
    ttsSettleTimerRef.current = window.setTimeout(() => {
      ttsSettleTimerRef.current = null
      if (
        microphoneEnabledRef.current &&
        shouldListenRef.current &&
        sessionActiveRef.current &&
        !endedRef.current &&
        !processingRef.current &&
        !sivaSpeakingRef.current
      ) {
        startRecognitionRef.current()
      }
    }, BARGE_IN_RECOGNITION_DELAY_MS)
  }

  function interruptSpeech() {
    if (!sivaSpeakingRef.current) return

    cancelSpeech()
    candidateSpeakingRef.current = true
    speechEndedRef.current = false
    setVoiceState('candidate-speaking')

    if (
      microphoneEnabledRef.current &&
      shouldListenRef.current
    ) {
      startListeningAfterTtsCancellation()
    }
  }

  function startRecognitionWhenStopped() {
    if (
      microphoneEnabledRef.current &&
      shouldListenRef.current &&
      sessionActiveRef.current &&
      !endedRef.current &&
      !sivaSpeakingRef.current &&
      !processingRef.current
    ) {
      startRecognitionRef.current()
    }
  }

  function discardRecognitionAndThen(callback) {
    pendingSpeechRef.current = callback
    if (!discardRecognition('tts')) {
      const pendingSpeech = pendingSpeechRef.current
      pendingSpeechRef.current = null
      pendingSpeech?.()
    }
  }

  function appendFinalTranscript(text) {
    const segment = text.trim()

    if (!segment) return

    const current = finalTranscriptRef.current.trim()

    const normalizedCurrent = normalizeWords(current).join(' ')
    const normalizedSegment = normalizeWords(segment).join(' ')

    if (
      !normalizedSegment ||
      normalizedCurrent.endsWith(normalizedSegment)
    ) {
      return
    }

    finalTranscriptRef.current = `${current}${
      current ? ' ' : ''
    }${segment}`
  }

  function submitAnswer() {
    const answer = finalTranscriptRef.current.trim()

    if (
      !answer ||
      turnSubmittedRef.current ||
      processingRef.current ||
      isStreamingRef.current ||
      sivaSpeakingRef.current ||
      endedRef.current ||
      !sessionActiveRef.current
    ) {
      return
    }

    turnSubmittedRef.current = true
    awaitingResponseRef.current = true
    processingRef.current = true
    shouldListenRef.current = false

    candidateSpeakingRef.current = false
    speechEndedRef.current = false

    finalTranscriptRef.current = ''
    interimTranscriptRef.current = ''
    processedFinalResultIdsRef.current.clear()

    setPartialTranscript('')
    setVoiceState('processing')

    stopRecognition('processing')

    onSendMessageRef.current(
      answer,
      'interview',
      [],
      { focusComposer: false }
    )
  }

  function scheduleSpeechEnd() {
    window.clearTimeout(speechEndTimerRef.current)

    if (
      !candidateSpeakingRef.current ||
      sivaSpeakingRef.current ||
      processingRef.current ||
      endedRef.current
    ) {
      return
    }

    speechEndedRef.current = true

    speechEndTimerRef.current = window.setTimeout(() => {
      speechEndTimerRef.current = null

      if (
        sivaSpeakingRef.current ||
        processingRef.current ||
        endedRef.current
      ) {
        return
      }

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
      !isCurrentSession(generation) ||
      !shouldListenRef.current ||
      !microphoneEnabledRef.current ||
      sivaSpeakingRef.current ||
      processingRef.current ||
      recognitionRef.current ||
      restartTimerRef.current
    ) {
      return
    }

    if (
      restartAttemptsRef.current >=
      MAX_RECOGNITION_RESTARTS
    ) {
      shouldListenRef.current = false

      setMicrophoneState(false)
      setVoiceState('idle')

      setNotice(
        'Speech recognition stopped unexpectedly. You can continue with the text composer or turn the microphone on again.'
      )

      return
    }

    const delay = Math.min(
      250 * 2 ** restartAttemptsRef.current,
      2000
    )

    restartAttemptsRef.current += 1

    restartTimerRef.current = window.setTimeout(() => {
      restartTimerRef.current = null

      if (isCurrentSession(generation) && !sivaSpeakingRef.current) {
        startRecognitionRef.current()
      }
    }, delay)
  }

  function startListeningAfterTtsSettles() {
    window.clearTimeout(ttsSettleTimerRef.current)
    ttsSettleTimerRef.current = null

    if (
      !microphoneEnabledRef.current ||
      !shouldListenRef.current ||
      !sessionActiveRef.current ||
      endedRef.current ||
      processingRef.current ||
      sivaSpeakingRef.current
    ) {
      return
    }

    ttsSettleTimerRef.current = window.setTimeout(() => {
      ttsSettleTimerRef.current = null

      if (
        !microphoneEnabledRef.current ||
        !shouldListenRef.current ||
        !sessionActiveRef.current ||
        endedRef.current ||
        processingRef.current ||
        sivaSpeakingRef.current
      ) {
        return
      }

      finalTranscriptRef.current = ''
      interimTranscriptRef.current = ''
      candidateSpeakingRef.current = false
      speechEndedRef.current = false
      setPartialTranscript('')
      setVoiceState('listening')
      startRecognitionRef.current()
    }, SIVA_TTS_SETTLE_MS)
  }

  function startRecognition() {
    const Recognition = getSpeechRecognition()

    if (
      !Recognition ||
      !mountedRef.current ||
      !sessionActiveRef.current ||
      endedRef.current ||
      sivaSpeakingRef.current ||
      !shouldListenRef.current ||
      !microphoneEnabledRef.current ||
      processingRef.current
    ) {
      return false
    }

    if (recognitionRef.current) {
      if (
        intentionalStopRef.current?.instance === recognitionRef.current
      ) {
        recognitionStartRequestedRef.current = true
      }
      return false
    }

    window.clearTimeout(restartTimerRef.current)
    restartTimerRef.current = null

    const generation = recognitionGenerationRef.current

    let recognition

    try {
      recognition = new Recognition()
    } catch (error) {
      if (!isExpectedRecognitionError(error)) {
        console.error(
          'Unable to create Interview Mode speech recognition:',
          error
        )
      }

      shouldListenRef.current = false

      setMicrophoneState(false)
      setVoiceState('idle')

      setNotice(
        'Speech recognition could not start. You can continue with the text composer.'
      )

      return false
    }

    let stopReason = null
    const processedFinalIndexes = new Set()

    recognition.continuous = true
    recognition.interimResults = true
    recognition.lang = 'en-IN'

    recognitionRef.current = recognition
    recognitionRunningRef.current = false

    recognition.onstart = () => {
      if (
        !isCurrentSession(generation) ||
        recognitionRef.current !== recognition
      ) {
        return
      }

      recognitionRunningRef.current = true
      recognitionStartedAtRef.current = Date.now()

      if (!sivaSpeakingRef.current) {
        setVoiceState(
          candidateSpeakingRef.current
            ? 'candidate-speaking'
            : 'listening'
        )
      } else {
        setVoiceState('speaking')
      }
    }

    recognition.onresult = (event) => {
      if (
        !isCurrentSession(generation) ||
        recognitionRef.current !== recognition ||
        sivaSpeakingRef.current ||
        processingRef.current ||
        isStreamingRef.current
      ) {
        return
      }

      const speechHadEnded = speechEndedRef.current

      let interim = ''
      let receivedCandidateSpeech = false
      let receivedFinalTranscript = false

      for (let index = 0; index < event.results.length; index += 1) {
        const result = event.results[index]
        const transcript = result[0]?.transcript?.trim() ?? ''

        if (!transcript) continue

        if (result.isFinal) {
          const resultId = `${index}:${normalizeWords(transcript).join(' ')}`
          if (
            processedFinalIndexes.has(index) ||
            processedFinalResultIdsRef.current.has(resultId)
          ) continue

          processedFinalIndexes.add(index)
          processedFinalResultIdsRef.current.add(resultId)
          appendFinalTranscript(transcript)
          receivedFinalTranscript = true
        } else {
          interim += `${transcript} `
        }

        receivedCandidateSpeech = true
        candidateSpeakingRef.current = true
        speechEndedRef.current = false
        window.clearTimeout(speechEndTimerRef.current)
        speechEndTimerRef.current = null
      }

      if (receivedCandidateSpeech) {
        interimTranscriptRef.current = interim.trim()

        setPartialTranscript(
          `${finalTranscriptRef.current} ${interimTranscriptRef.current}`.trim()
        )

        setVoiceState('candidate-speaking')

        if (
          receivedFinalTranscript &&
          speechHadEnded
        ) {
          scheduleSpeechEnd()
        }
      }
    }

    recognition.onspeechstart = () => {
      if (
        !isCurrentSession(generation) ||
        recognitionRef.current !== recognition ||
        sivaSpeakingRef.current ||
        processingRef.current
      ) {
        return
      }

      speechEndedRef.current = false
      candidateSpeakingRef.current = true
      setPartialTranscript(finalTranscriptRef.current.trim())
      setVoiceState('candidate-speaking')

      window.clearTimeout(
        speechEndTimerRef.current
      )

      speechEndTimerRef.current = null
    }

    recognition.onspeechend = () => {
      if (
        !isCurrentSession(generation) ||
        recognitionRef.current !== recognition ||
        sivaSpeakingRef.current ||
        processingRef.current
      ) {
        return
      }

      if (
        candidateSpeakingRef.current &&
        (
          finalTranscriptRef.current.trim() ||
          interimTranscriptRef.current.trim()
        )
      ) {
        scheduleSpeechEnd()
      } else if (candidateSpeakingRef.current) {
        candidateSpeakingRef.current = false
        speechEndedRef.current = false
        setVoiceState('listening')
      }
    }

    recognition.onerror = (event) => {
      if (
        !isCurrentSession(generation) ||
        recognitionRef.current !== recognition
      ) {
        return
      }

      if (
        event.error === 'not-allowed' ||
        event.error === 'service-not-allowed'
      ) {
        shouldListenRef.current = false

        setMicrophoneState(false)
        setVoiceState('idle')

        setNotice(
          'Microphone permission was denied. Continue with the text composer or enable the microphone in browser settings.'
        )
      } else if (
        event.error === 'audio-capture' ||
        event.error === 'network'
      ) {
        shouldListenRef.current = false

        setMicrophoneState(false)
        setVoiceState('idle')

        setNotice(
          'Speech recognition is unavailable. You can continue with the text composer.'
        )
      }
    }

    recognition.onend = () => {
      const intentionalStop =
        intentionalStopRef.current?.instance === recognition
          ? intentionalStopRef.current.reason
          : stopReason
      const shouldRestart = recognitionStartRequestedRef.current

      if (recognitionRef.current === recognition) {
        recognitionRef.current = null
        recognitionRunningRef.current = false
      }

      recognitionStartRequestedRef.current = false

      if (
        intentionalStopRef.current?.instance === recognition
      ) {
        intentionalStopRef.current = null
      }

      const pendingSpeech = pendingSpeechRef.current
      if (pendingSpeech) {
        pendingSpeechRef.current = null
        pendingSpeech()
        return
      }

      if (shouldRestart) {
        startRecognitionWhenStopped()
        return
      }

      if (!isCurrentSession(generation)) return

      const ranFor =
        Date.now() - recognitionStartedAtRef.current

      if (ranFor > 5000) {
        restartAttemptsRef.current = 0
      }

      if (
        intentionalStop === 'end' ||
        intentionalStop === 'unmount' ||
        intentionalStop === 'mute' ||
        intentionalStop === 'discard' ||
        intentionalStop === 'tts'
      ) {
        return
      }

      if (
        intentionalStop === 'processing' ||
        processingRef.current ||
        isStreamingRef.current
      ) {
        return
      }

      if (sivaSpeakingRef.current) return

      if (
        finalTranscriptRef.current.trim() &&
        candidateSpeakingRef.current
      ) {
        submitAnswer()
        return
      }

      if (!candidateSpeakingRef.current) {
        interimTranscriptRef.current = ''
        setPartialTranscript('')
      }

      if (
        speechEndedRef.current &&
        !finalTranscriptRef.current.trim()
      ) {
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
        console.error(
          'Interview speech recognition failed to start:',
          error
        )
      }

      shouldListenRef.current = false

      setMicrophoneState(false)
      setVoiceState('idle')

      setNotice(
        'Speech recognition could not start. You can continue with the text composer.'
      )

      return false
    }
  }

  function speakResponse(text) {
    const fullResponse = typeof text === 'string' ? text : ''
    const cleanText = toSpokenText(text)

    if (
      !cleanText ||
      !window.speechSynthesis ||
      !window.SpeechSynthesisUtterance
    ) {
      setVisibleSpokenText(fullResponse)
      setSpeechRevealActive(false)
      setSpeechResponseText(fullResponse.trim())
      setNotice(
        'Text-to-speech is not supported in this browser. You can continue with text or enable speech recognition.'
      )

      if (
        microphoneEnabledRef.current &&
        sessionActiveRef.current
      ) {
        startRecognitionRef.current()
      } else {
        setVoiceState('idle')
      }

      return
    }

    setVisibleSpokenText('')
    setSpeechRevealActive(true)
    setSpeechResponseText(fullResponse.trim())

    function startSpeech() {
      if (
        !sessionActiveRef.current ||
        endedRef.current ||
        !speakerEnabledRef.current
      ) {
        sivaSpeakingRef.current = false
        if (speakerEnabledRef.current === false && sessionActiveRef.current && !endedRef.current) {
          setVisibleSpokenText(fullResponse)
          setSpeechRevealActive(false)
        }
        startListeningAfterTtsSettles()
        return
      }

      cancelSpeech()

      sivaSpeakingRef.current = true

      if (
        microphoneEnabledRef.current &&
        sessionActiveRef.current
      ) {
        shouldListenRef.current = true
      }
      window.clearTimeout(restartTimerRef.current)
      restartTimerRef.current = null

      const language = getSpeechLanguage(cleanText)
      const voice = selectSpeechVoice(language)
      setVoiceState('speaking')

      const chunks = cleanText
        .match(/[^.!?]+[.!?]+|[^.!?]+$/g)
        ?.flatMap((sentence) => {
          const words = sentence.trim().split(/\s+/)
          const parts = []
          for (let index = 0; index < words.length; index += 10) {
            parts.push(words.slice(index, index + 10).join(' '))
          }
          return parts
        })
        .filter(Boolean) || [cleanText]
      const completedChunks = []

      function finishSpeech() {
        currentUtteranceRef.current = null
        sivaSpeakingRef.current = false
        stopBargeInMonitor()
        releaseMicrophoneCapture()

        if (!sessionActiveRef.current || endedRef.current) return
        setVisibleSpokenText(fullResponse)
        setSpeechRevealActive(false)

        if (microphoneEnabledRef.current && shouldListenRef.current) {
          setVoiceState('settling')
          startListeningAfterTtsSettles()
        } else {
          setVoiceState('idle')
        }
      }

      function handleSpeechError(event) {
        currentUtteranceRef.current = null
        sivaSpeakingRef.current = false
        stopBargeInMonitor()
        releaseMicrophoneCapture()
        if (mountedRef.current && sessionActiveRef.current && !endedRef.current) {
          setVisibleSpokenText(fullResponse)
          setSpeechRevealActive(false)
        }

        if (event.error !== 'canceled' && event.error !== 'interrupted') {
          setNotice(
            'Siva could not play the spoken response. The text transcript is still available.'
          )
        }

        if (sessionActiveRef.current && !endedRef.current && microphoneEnabledRef.current) {
          setVoiceState('settling')
          startListeningAfterTtsSettles()
        } else {
          setVoiceState('idle')
        }
      }

      function speakChunk(index) {
        if (index >= chunks.length) {
          finishSpeech()
          return
        }

        const chunk = chunks[index]
        const prefix = completedChunks.join(' ')
        const utterance = new window.SpeechSynthesisUtterance(chunk)
        utterance.lang = language
        if (voice) utterance.voice = voice
        currentUtteranceRef.current = utterance
        let lastVisibleCharIndex = 0

        utterance.onstart = () => {
          if (currentUtteranceRef.current !== utterance || endedRef.current) return
          sivaSpeakingRef.current = true
          setVoiceState('speaking')
          const initialWords = chunk.split(/\s+/).slice(0, 4).join(' ')
          lastVisibleCharIndex = initialWords.length
          setVisibleSpokenText([prefix, initialWords].filter(Boolean).join(' '))
        }

        utterance.onboundary = (event) => {
          if (
            currentUtteranceRef.current !== utterance ||
            endedRef.current ||
            !Number.isFinite(event.charIndex)
          ) return

          const nextSpace = chunk.indexOf(' ', event.charIndex)
          const boundaryEnd = event.charLength > 0
            ? event.charIndex + event.charLength
            : nextSpace < 0 ? chunk.length : nextSpace
          if (boundaryEnd <= lastVisibleCharIndex) return
          lastVisibleCharIndex = boundaryEnd
          const spokenPart = chunk.slice(0, boundaryEnd).trim()
          if (!spokenPart) return
          setVisibleSpokenText([prefix, spokenPart].filter(Boolean).join(' '))
        }

        utterance.onend = () => {
          if (currentUtteranceRef.current !== utterance) return
          completedChunks.push(chunk)
          setVisibleSpokenText(completedChunks.join(' '))
          currentUtteranceRef.current = null
          speakChunk(index + 1)
        }

        utterance.onerror = (event) => {
          if (currentUtteranceRef.current !== utterance) return
          handleSpeechError(event)
        }

        try {
          window.speechSynthesis.speak(utterance)
        } catch (error) {
          if (!isExpectedRecognitionError(error)) {
            console.error('Unable to speak Interview Mode response:', error)
          }
          handleSpeechError({ error: 'synthesis-failed' })
        }
      }

      if (microphoneEnabledRef.current) {
        startBargeInMonitor()
      }

      speakChunk(0)
    }

    sivaSpeakingRef.current = true
    setVoiceState('speaking')
    discardRecognitionAndThen(startSpeech)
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
    processedFinalResultIdsRef.current.clear()

    restartAttemptsRef.current = 0

    clearSpeechTimers()

    setVisibleSpokenText('')
    setSpeechRevealActive(false)
    setSpeechResponseText('')
    setPartialTranscript('')
    setVoiceState('processing')
    setNotice('')
  }

  // The audio monitor is opened only during TTS, after recognition has ended.
  async function enableMicrophone() {
    if (
      !mountedRef.current ||
      !sessionActiveRef.current ||
      endedRef.current
    ) {
      return false
    }

    if (!getSpeechRecognition()) {
      setMicrophoneState(false)

      setNotice(
        'Speech recognition is not supported in this browser. You can continue with the text composer.'
      )

      return false
    }

    // Make absolutely sure no previous getUserMedia capture remains.
    releaseMicrophoneCapture()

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
      processedFinalResultIdsRef.current.clear()

      clearSpeechTimers()

      setPartialTranscript('')

      if (!sivaSpeakingRef.current) {
        setVoiceState('idle')
      }

      discardRecognition()
      releaseMicrophoneCapture()

      return
    }

    const enabled = await enableMicrophone()

    if (
      !enabled ||
      !sessionActiveRef.current ||
      endedRef.current
    ) {
      return
    }

    if (sivaSpeakingRef.current) {
      setVoiceState('speaking')
      startBargeInMonitor()
      return
    }

    startRecognitionRef.current()
  }

  function pauseMicrophoneForTextInput() {
    if (!microphoneEnabledRef.current) return false

    setMicrophoneState(false)
    shouldListenRef.current = false
    candidateSpeakingRef.current = false
    speechEndedRef.current = false
    finalTranscriptRef.current = ''
    interimTranscriptRef.current = ''
    processedFinalResultIdsRef.current.clear()
    clearSpeechTimers()
    setPartialTranscript('')

    if (!sivaSpeakingRef.current) setVoiceState('idle')

    discardRecognition()
    releaseMicrophoneCapture()
    return true
  }

  function toggleSpeaker() {
    const nextEnabled = !speakerEnabledRef.current

    speakerEnabledRef.current = nextEnabled
    setSpeakerEnabled(nextEnabled)

    if (
      !nextEnabled &&
      sivaSpeakingRef.current
    ) {
      cancelSpeech()

      if (
        microphoneEnabledRef.current &&
        sessionActiveRef.current
      ) {
        setVoiceState('listening')
        startListeningAfterTtsCancellation()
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

    cancelSpeech()
    releaseMicrophoneCapture()

    finalTranscriptRef.current = ''
    interimTranscriptRef.current = ''
    processedFinalResultIdsRef.current.clear()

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

      cancelSpeech()
      releaseMicrophoneCapture()
    }
  }, [])

    useEffect(() => {
    isStreamingRef.current = isStreaming

    if (isStreaming) {
      wasStreamingRef.current = true
      awaitingResponseRef.current = true
      processingRef.current = true

      if (sivaSpeakingRef.current) {
        cancelSpeech()
      }

      window.clearTimeout(
        speechEndTimerRef.current
      )

      speechEndTimerRef.current = null

      stopRecognition('processing')

      return
    }

    if (
      !wasStreamingRef.current ||
      !awaitingResponseRef.current
    ) {
      return
    }

    wasStreamingRef.current = false
    awaitingResponseRef.current = false
    processingRef.current = false
    turnSubmittedRef.current = false

    candidateSpeakingRef.current = false
    speechEndedRef.current = false

    finalTranscriptRef.current = ''
    interimTranscriptRef.current = ''
    processedFinalResultIdsRef.current.clear()

    setPartialTranscript('')

    if (
      !sessionActiveRef.current ||
      endedRef.current
    ) {
      return
    }

    const response = [...messages]
      .reverse()
      .find(
        (item) =>
          item.sender === 'ai' &&
          item.text?.trim()
      )?.text

    if (
      !response ||
      response.startsWith('**Unable to get a response.**')
    ) {
      if (
        microphoneEnabledRef.current &&
        shouldListenRef.current
      ) {
        startRecognitionRef.current()
      } else {
        setVoiceState('idle')
      }

      return
    }

    if (speakerEnabledRef.current) {
      speakResponseRef.current(response)
    } else if (
      microphoneEnabledRef.current &&
      shouldListenRef.current
    ) {
      startRecognitionRef.current()
    } else {
      setVoiceState('idle')
    }
  }, [isStreaming, messages])

  return {
    microphoneEnabled,
    speakerEnabled,
    voiceState,
    partialTranscript,
    visibleSpokenText,
    speechRevealActive,
    speechResponseText,
    setVoiceState,
    notice,
    setNotice,
    beginVoiceSession,
    enableMicrophone,
    toggleMicrophone,
    pauseMicrophoneForTextInput,
    toggleSpeaker,
    speakResponse,
    startListening: startRecognition,
    endVoiceSession,
  }
}
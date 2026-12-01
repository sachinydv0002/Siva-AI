import { useCallback, useEffect, useRef, useState } from 'react'

function getSpeechRecognition() {
  if (typeof window === 'undefined') return null
  return window.SpeechRecognition || window.webkitSpeechRecognition || null
}

function describeRecognitionError(error) {
  const messages = {
    'not-allowed': 'Microphone permission was denied. Allow microphone access and try again.',
    'service-not-allowed': 'Microphone permission was denied. Allow microphone access and try again.',
    'audio-capture': 'No microphone is available. Check your microphone and try again.',
    'no-speech': 'No speech was heard. Tap the microphone to try again.',
    network: 'Speech recognition is temporarily unavailable. Try again.',
  }
  return messages[error] || 'Speech recognition stopped. You can try again.'
}

function normalizeTranscript(text) {
  return text.toLocaleLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').trim()
}

export default function useSpeechInput({ value, onChange, language = 'en-IN' }) {
  const [listening, setListening] = useState(false)
  const [notice, setNotice] = useState('')
  const recognitionRef = useRef(null)
  const baseTextRef = useRef('')
  const recognizedTextRef = useRef('')
  const lastFinalTranscriptRef = useRef('')
  const processedFinalResultIdsRef = useRef(new Set())
  const onChangeRef = useRef(onChange)
  const startListeningRef = useRef(() => {})
  const intentionalStopRef = useRef(null)
  const startRequestedRef = useRef(false)
  const preserveLastFinalRef = useRef(false)
  const mountedRef = useRef(false)

  useEffect(() => {
    onChangeRef.current = onChange
  }, [onChange])

  function stopListening() {
    const recognition = recognitionRef.current
    startRequestedRef.current = false
    if (!recognition) {
      preserveLastFinalRef.current = false
      recognizedTextRef.current = ''
      lastFinalTranscriptRef.current = ''
      processedFinalResultIdsRef.current.clear()
      setListening(false)
      return
    }

    intentionalStopRef.current = recognition
    setListening(false)
    preserveLastFinalRef.current = false
    recognizedTextRef.current = ''
    lastFinalTranscriptRef.current = ''
    processedFinalResultIdsRef.current.clear()
    try {
      recognition.abort()
    } catch (error) {
      if (error.name !== 'InvalidStateError') {
        console.error('Unable to abort speech recognition:', error)
      }
    }
  }

  const cancelListening = useCallback(() => {
    const recognition = recognitionRef.current
    startRequestedRef.current = false
    preserveLastFinalRef.current = false
    lastFinalTranscriptRef.current = ''
    processedFinalResultIdsRef.current.clear()
    setListening(false)
    if (!recognition) return

    intentionalStopRef.current = recognition
    try {
      recognition.abort()
    } catch (error) {
      if (error.name !== 'InvalidStateError') {
        console.error('Unable to abort speech recognition:', error)
      }
    }
  }, [])

  function startListening() {
    const Recognition = getSpeechRecognition()
    if (!Recognition) {
      setNotice('Speech recognition is not supported in this browser.')
      return
    }

    if (recognitionRef.current) {
      if (intentionalStopRef.current === recognitionRef.current) {
        startRequestedRef.current = true
      }
      return
    }

    let recognition
    try {
      recognition = new Recognition()
      recognition.continuous = true
      recognition.interimResults = true
      recognition.lang = language
      const isRestartingCapture = preserveLastFinalRef.current
      if (!isRestartingCapture) {
        baseTextRef.current = value.trimEnd()
        recognizedTextRef.current = ''
        lastFinalTranscriptRef.current = ''
        processedFinalResultIdsRef.current.clear()
      }
      preserveLastFinalRef.current = false
      intentionalStopRef.current = null
      startRequestedRef.current = false
      recognitionRef.current = recognition

      const processedFinalIndexes = new Set()
      recognition.onstart = () => {
        if (!mountedRef.current || recognitionRef.current !== recognition) return
        setNotice('')
        setListening(true)
      }
      recognition.onresult = (event) => {
        if (
          !mountedRef.current ||
          recognitionRef.current !== recognition ||
          intentionalStopRef.current === recognition
        ) return

        for (let index = 0; index < event.results.length; index += 1) {
          const result = event.results[index]
          if (!result.isFinal || processedFinalIndexes.has(index)) continue

          processedFinalIndexes.add(index)
          const transcript = result[0]?.transcript?.trim()
          if (!transcript) continue

          const normalized = normalizeTranscript(transcript)
          const resultId = `${index}:${normalized}`
          if (processedFinalResultIdsRef.current.has(resultId)) continue
          processedFinalResultIdsRef.current.add(resultId)

          const current = recognizedTextRef.current.trim()
          const previousFinal = normalizeTranscript(lastFinalTranscriptRef.current)
          if (
            !normalized ||
            normalizeTranscript(current).endsWith(normalized) ||
            (previousFinal && previousFinal === normalized)
          ) {
            continue
          }

          recognizedTextRef.current = [current, transcript].filter(Boolean).join(' ')
          lastFinalTranscriptRef.current = transcript
        }

        const base = baseTextRef.current
        onChangeRef.current(
          [base, recognizedTextRef.current].filter(Boolean).join(base ? ' ' : ''),
        )
      }
      recognition.onerror = (event) => {
        if (
          !mountedRef.current ||
          recognitionRef.current !== recognition ||
          intentionalStopRef.current === recognition
        ) return
        intentionalStopRef.current = recognition
        startRequestedRef.current = false
        setNotice(describeRecognitionError(event.error))
        setListening(false)
        try {
          recognition.abort()
        } catch (error) {
          if (error.name !== 'InvalidStateError') {
            console.error('Unable to abort speech recognition:', error)
          }
        }
      }
      recognition.onend = () => {
        if (recognitionRef.current !== recognition) return
        const wasIntentionallyStopped =
          intentionalStopRef.current === recognition
        const shouldRestart =
          startRequestedRef.current ||
          (!wasIntentionallyStopped && mountedRef.current)
        recognitionRef.current = null
        intentionalStopRef.current = null
        startRequestedRef.current = false
        if (!mountedRef.current) return
        setListening(false)
        if (!shouldRestart && !wasIntentionallyStopped) {
          setNotice('Voice input stopped. Tap the microphone to start again.')
        }
        if (shouldRestart && mountedRef.current) {
          preserveLastFinalRef.current = !wasIntentionallyStopped
          startListeningRef.current()
        }
      }
      recognition.start()
    } catch (error) {
      if (recognitionRef.current === recognition) recognitionRef.current = null
      setListening(false)
      setNotice('Speech recognition could not start. Check microphone access and try again.')
      console.error('Unable to start speech recognition:', error)
    }
  }

  function toggleListening() {
    if (recognitionRef.current && intentionalStopRef.current !== recognitionRef.current) {
      stopListening()
    } else {
      startListening()
    }
  }

  useEffect(() => {
    startListeningRef.current = startListening
  })

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      startRequestedRef.current = false
      const recognition = recognitionRef.current
      if (!recognition) return
      intentionalStopRef.current = recognition
      try {
        recognition.abort()
      } catch (error) {
        if (error.name !== 'InvalidStateError') {
          console.error('Unable to abort speech recognition:', error)
        }
      }
    }
  }, [])

  return { listening, notice, setNotice, startListening, stopListening, cancelListening, toggleListening }
}

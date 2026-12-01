import { useEffect, useRef, useState } from 'react'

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

export default function useSpeechInput({ value, onChange, language = 'en-IN' }) {
  const [listening, setListening] = useState(false)
  const [notice, setNotice] = useState('')
  const recognitionRef = useRef(null)
  const baseTextRef = useRef('')
  const recognizedTextRef = useRef('')
  const onChangeRef = useRef(onChange)
  const intentionalStopRef = useRef(false)

  useEffect(() => {
    onChangeRef.current = onChange
  }, [onChange])

  function stopListening() {
    intentionalStopRef.current = true
    try {
      recognitionRef.current?.stop()
    } catch (error) {
      if (error.name !== 'InvalidStateError') {
        console.error('Unable to stop speech recognition:', error)
      }
    }
    setListening(false)
  }

  function startListening() {
    const Recognition = getSpeechRecognition()
    if (!Recognition) {
      setNotice('Speech recognition is not supported in this browser.')
      return
    }

    let recognition
    try {
      recognition = new Recognition()
      recognition.continuous = true
      recognition.interimResults = true
      recognition.lang = language
      baseTextRef.current = value.trimEnd()
      recognizedTextRef.current = ''
      intentionalStopRef.current = false
      recognitionRef.current = recognition

      recognition.onstart = () => {
        setNotice('')
        setListening(true)
      }
      recognition.onresult = (event) => {
        const parts = []
        for (let index = 0; index < event.results.length; index += 1) {
          const transcript = event.results[index][0]?.transcript?.trim()
          if (transcript) parts.push(transcript)
        }

        recognizedTextRef.current = parts.join(' ')
        const base = baseTextRef.current
        onChangeRef.current(
          [base, recognizedTextRef.current].filter(Boolean).join(base ? ' ' : ''),
        )
      }
      recognition.onerror = (event) => {
        intentionalStopRef.current = true
        setNotice(describeRecognitionError(event.error))
        stopListening()
      }
      recognition.onend = () => {
        if (recognitionRef.current !== recognition) return
        recognitionRef.current = null
        setListening(false)
        if (!intentionalStopRef.current) {
          setNotice('Voice input stopped. Tap the microphone to start again.')
        }
      }
      recognition.start()
    } catch (error) {
      recognitionRef.current = null
      setListening(false)
      setNotice('Speech recognition could not start. Check microphone access and try again.')
      console.error('Unable to start speech recognition:', error)
    }
  }

  function toggleListening() {
    if (recognitionRef.current) stopListening()
    else startListening()
  }

  useEffect(() => () => {
    intentionalStopRef.current = true
    try {
      recognitionRef.current?.stop()
    } catch (error) {
      if (error.name !== 'InvalidStateError') {
        console.error('Unable to stop speech recognition:', error)
      }
    }
    recognitionRef.current = null
  }, [])

  return { listening, notice, setNotice, startListening, stopListening, toggleListening }
}

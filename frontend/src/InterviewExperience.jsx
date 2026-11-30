import { useEffect, useRef, useState } from 'react'
import {
  Camera,
  CameraOff,
  Mic,
  MicOff,
  PhoneOff,
  Volume2,
  VolumeX,
} from 'lucide-react'
import useInterviewVoice from './useInterviewVoice.js'
import './InterviewExperience.css'

const INTRODUCTION_PROMPT = 'Start a realistic mock interview. Briefly welcome me, then ask for my target role, experience level, preferred interview type (technical or HR), and difficulty one question at a time. Once the setup is clear, begin the interview and wait for my answer after each question.'

function InterviewAvatar({ state, size = 'large' }) {
  return (
    <div
      className={`interview-avatar interview-avatar-${size} interview-avatar-${state}`}
      role="img"
      aria-label={`Siva AI ${state === 'speaking' ? 'speaking' : state === 'listening' || state === 'candidate-speaking' ? 'listening' : 'ready'}`}
    >
      <span className="interview-avatar-orbit interview-avatar-orbit-one" />
      <span className="interview-avatar-orbit interview-avatar-orbit-two" />
      <span className="interview-avatar-core" aria-hidden="true">🔱</span>
    </div>
  )
}

export default function InterviewExperience({ messages, isStreaming, onSendMessage }) {
  const [started, setStarted] = useState(false)
  const [ended, setEnded] = useState(false)
  const [cameraEnabled, setCameraEnabled] = useState(false)
  const [starting, setStarting] = useState(false)
  const videoRef = useRef(null)
  const cameraStreamRef = useRef(null)
  const startingRef = useRef(false)
  const startGenerationRef = useRef(0)
  const mountedRef = useRef(false)
  const {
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
    startListening,
    endVoiceSession,
  } = useInterviewVoice({ messages, isStreaming, onSendMessage })

  useEffect(() => {
    if (cameraEnabled && videoRef.current && cameraStreamRef.current) {
      videoRef.current.srcObject = cameraStreamRef.current
      videoRef.current.play().catch(() => {})
    }
  }, [cameraEnabled, messages.length])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      startGenerationRef.current += 1
      cameraStreamRef.current?.getTracks().forEach((track) => track.stop())
      cameraStreamRef.current = null
    }
  }, [])

  async function requestCamera(startGeneration) {
    const isCurrentStart = () => startGeneration === undefined || startGeneration === startGenerationRef.current
    if (!navigator.mediaDevices?.getUserMedia) {
      if (isCurrentStart() && mountedRef.current) {
        setNotice((current) => [current, 'Camera access is not available in this browser.'].filter(Boolean).join(' '))
      }
      return false
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true })
      if (!mountedRef.current || !isCurrentStart()) {
        stream.getTracks().forEach((track) => track.stop())
        return false
      }
      cameraStreamRef.current?.getTracks().forEach((track) => track.stop())
      cameraStreamRef.current = stream
      setCameraEnabled(true)
      return true
    } catch (error) {
      if (!mountedRef.current || !isCurrentStart()) return false
      setCameraEnabled(false)
      setNotice((current) => [current, error.name === 'NotAllowedError'
        ? 'Camera permission was denied; the interview can continue without video.'
        : 'Camera is unavailable; the interview can continue without video.'].filter(Boolean).join(' '))
      return false
    }
  }

  async function startInterview() {
    if (startingRef.current || isStreaming) return
    const startGeneration = ++startGenerationRef.current
    startingRef.current = true
    setStarting(true)
    beginVoiceSession()
    setEnded(false)
    setStarted(true)

    let microphoneGranted = false
    try {
      const [, granted] = await Promise.all([requestCamera(startGeneration), enableMicrophone()])
      microphoneGranted = granted
    } finally {
      if (mountedRef.current && startGeneration === startGenerationRef.current) {
        startingRef.current = false
        setStarting(false)
      }
    }

    if (!mountedRef.current || startGeneration !== startGenerationRef.current) return
    const existingResponse = [...messages].reverse().find((item) => item.sender === 'ai' && item.text?.trim())?.text
    if (!messages.some((item) => item.sender === 'user' || item.sender === 'ai')) {
      onSendMessage(INTRODUCTION_PROMPT, 'interview', [], { focusComposer: false })
      return
    }
    if (existingResponse && speakerEnabled) speakResponse(existingResponse)
    else if (microphoneGranted) startListening()
  }

  async function toggleCamera() {
    if (cameraEnabled) {
      cameraStreamRef.current?.getTracks().forEach((track) => track.stop())
      cameraStreamRef.current = null
      if (videoRef.current) videoRef.current.srcObject = null
      setCameraEnabled(false)
      return
    }
    await requestCamera()
  }

  function endInterview() {
    startGenerationRef.current += 1
    startingRef.current = false
    setStarting(false)
    endVoiceSession()
    cameraStreamRef.current?.getTracks().forEach((track) => track.stop())
    cameraStreamRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
    setCameraEnabled(false)
    setStarted(false)
    setEnded(true)
    setNotice('Interview ended. Your transcript is still available below.')
  }

  const effectiveVoiceState = ended
    ? 'idle'
    : isStreaming
      ? 'processing'
      : voiceState === 'processing'
        ? microphoneEnabled ? 'listening' : 'idle'
        : voiceState
  const statusText = ended
    ? 'Interview ended'
    : effectiveVoiceState === 'speaking'
      ? 'Siva is speaking...'
      : effectiveVoiceState === 'candidate-speaking'
        ? 'Listening to you...'
        : effectiveVoiceState === 'processing'
          ? 'Preparing your next question...'
          : effectiveVoiceState === 'listening'
            ? 'Listening...'
            : microphoneEnabled
              ? 'Ready when you are'
              : 'Voice is off — answer using the text composer'

  if (!messages.some((item) => item.sender === 'user' || item.sender === 'ai')) {
    return (
      <section className="interview-experience interview-welcome-screen" aria-label="Interview setup">
        <InterviewAvatar state={effectiveVoiceState === 'idle' ? 'listening' : effectiveVoiceState} />
        <span className="interview-eyebrow">YOUR PERSONAL AI INTERVIEWER</span>
        <h1>Ready for your interview?</h1>
        <p>Siva is ready to listen, ask thoughtful questions, and help you practice with confidence.</p>
        <button type="button" className="interview-start-button" onClick={startInterview} disabled={isStreaming || starting}>
          Start Interview
        </button>
        {notice && <p className="interview-notice" role="status">{notice}</p>}
      </section>
    )
  }

  return (
    <section className="interview-experience interview-live-experience" aria-label="Live interview">
      <div className="interview-live-stage">
        <div className="interview-participants">
          <article className={`interview-participant interview-siva-participant interview-state-${effectiveVoiceState}`}>
            <div className="interview-participant-heading"><span>SIVA AI</span><span className="interview-live-indicator" /></div>
            <div className="interview-participant-visual">
              <InterviewAvatar state={effectiveVoiceState} size="medium" />
            </div>
            <div className="interview-participant-footer">
              <span className="interview-participant-name">Siva AI</span>
              <span className="interview-participant-caption">{effectiveVoiceState === 'speaking' ? 'Speaking' : effectiveVoiceState === 'processing' ? 'Thinking' : 'Interviewer'}</span>
            </div>
          </article>

          <article className={`interview-participant interview-candidate-participant ${effectiveVoiceState === 'candidate-speaking' ? 'interview-candidate-active' : ''}`}>
            <div className="interview-participant-heading"><span>CANDIDATE</span><span className={`interview-live-indicator ${cameraEnabled ? 'is-live' : ''}`} /></div>
            <div className="interview-candidate-video">
              {cameraEnabled ? (
                <video ref={videoRef} autoPlay muted playsInline aria-label="Your camera preview" />
              ) : (
                <div className="interview-camera-placeholder">
                  <span className="interview-candidate-avatar">Y</span>
                  <span>{ended ? 'Camera off' : 'Camera preview unavailable'}</span>
                </div>
              )}
              {partialTranscript && <span className="interview-live-transcript">{partialTranscript}</span>}
            </div>
            <div className="interview-participant-footer">
              <span className="interview-participant-name">You</span>
              <span className="interview-participant-caption">{effectiveVoiceState === 'candidate-speaking' ? 'Speaking' : microphoneEnabled ? 'Mic ready' : 'Text mode'}</span>
            </div>
          </article>
        </div>

        <div className={`interview-live-status interview-status-${effectiveVoiceState}`} role="status" aria-live="polite">
          <InterviewAvatar state={effectiveVoiceState} size="status" />
          <span>{statusText}</span>
        </div>
        {notice && <p className="interview-notice" role="status">{notice}</p>}

        {started && !ended ? (
          <div className="interview-controls" aria-label="Interview controls">
            <button type="button" className={microphoneEnabled ? 'is-enabled' : ''} onClick={toggleMicrophone} aria-label={microphoneEnabled ? 'Turn microphone off' : 'Turn microphone on'} aria-pressed={microphoneEnabled}>
              {microphoneEnabled ? <Mic size={18} /> : <MicOff size={18} />}
            </button>
            <button type="button" className={cameraEnabled ? 'is-enabled' : ''} onClick={toggleCamera} aria-label={cameraEnabled ? 'Turn camera off' : 'Turn camera on'} aria-pressed={cameraEnabled}>
              {cameraEnabled ? <Camera size={18} /> : <CameraOff size={18} />}
            </button>
            <button type="button" className={speakerEnabled ? 'is-enabled' : ''} onClick={toggleSpeaker} aria-label={speakerEnabled ? 'Turn speaker off' : 'Turn speaker on'} aria-pressed={speakerEnabled}>
              {speakerEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}
            </button>
            <button type="button" className="interview-end-button" onClick={endInterview} aria-label="End interview">
              <PhoneOff size={17} /><span>End</span>
            </button>
          </div>
        ) : !ended ? (
          <button type="button" className="interview-start-button interview-resume-button" onClick={startInterview} disabled={isStreaming || starting}>
            Start Interview
          </button>
        ) : (
          <button type="button" className="interview-start-button interview-resume-button" onClick={startInterview} disabled={isStreaming || starting}>
            Resume Interview
          </button>
        )}
      </div>
    </section>
  )
}

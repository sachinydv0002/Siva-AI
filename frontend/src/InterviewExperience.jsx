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

function InterviewAvatar({ state, size = 'large' }) {
  return (
    <div
      className={`interview-avatar interview-avatar-${size} interview-avatar-${state}`}
      role="img"
      aria-label={`Siva AI ${state === 'speaking' ? 'speaking' : state === 'listening' || state === 'candidate-speaking' ? 'listening' : state === 'processing' ? 'thinking' : 'ready'}`}
    >
      <span className="interview-avatar-orbit interview-avatar-orbit-one" />
      <span className="interview-avatar-orbit interview-avatar-orbit-two" />
      <span className="interview-avatar-core" aria-hidden="true">🔱</span>
      {state === 'speaking' && (
        <span className="interview-avatar-waveform" aria-hidden="true">
          <i /><i /><i /><i /><i />
        </span>
      )}
    </div>
  )
}

export default function InterviewExperience({ messages, isStreaming, onSendMessage, onVoiceStateChange, interviewVoiceState }) {
  const [started, setStarted] = useState(false)
  const [ended, setEnded] = useState(false)
  const [screen, setScreen] = useState('welcome')
  const [cameraEnabled, setCameraEnabled] = useState(false)
  const [starting, setStarting] = useState(false)
  const [setup, setSetup] = useState({
    targetRole: '',
    experienceLevel: '',
    interviewType: '',
    difficulty: '',
  })
  const videoRef = useRef(null)
  const cameraStreamRef = useRef(null)
  const startingRef = useRef(false)
  const startGenerationRef = useRef(0)
  const mountedRef = useRef(false)
  function sendInterviewMessage(...args) {
    setVoiceState('processing')
    return onSendMessage(...args)
  }

  const {
    microphoneEnabled,
    speakerEnabled,
    voiceState,
    partialTranscript,
    spokenTranscript,
    setVoiceState,
    notice,
    setNotice,
    beginVoiceSession,
    enableMicrophone,
    toggleMicrophone,
    toggleSpeaker,
    speakResponse,
    startListening,
    endVoiceSession,
  } = useInterviewVoice({ messages, isStreaming, onSendMessage: sendInterviewMessage })

  useEffect(() => {
    if (!isStreaming) onVoiceStateChange?.(voiceState)
  }, [isStreaming, onVoiceStateChange, voiceState])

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

  async function startInterview(isNewInterview = false) {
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
    const hasConversation = messages.some((item) => item.sender === 'user' || item.sender === 'ai')
    if (!hasConversation && isNewInterview) {
      const { targetRole, experienceLevel, interviewType, difficulty } = setup
      const openingPrompt = `Conduct a realistic mock ${interviewType.toLowerCase()} interview for a ${experienceLevel} candidate applying for ${targetRole.trim()}. Use ${difficulty.toLowerCase()} difficulty. Briefly introduce yourself, ask one relevant first question, then wait for the candidate's answer. Ask one question at a time and keep spoken turns concise.`
      sendInterviewMessage(openingPrompt, 'interview', [], { focusComposer: false, hideUserMessage: true })
      return
    }

    const existingResponse = [...messages].reverse().find((item) => item.sender === 'ai' && item.text?.trim())?.text
    if (existingResponse && speakerEnabled) speakResponse(existingResponse)
    else if (microphoneGranted) startListening()
    else {
      setVoiceState('idle')
      setNotice('Microphone is unavailable. You can continue with the text composer.')
    }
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
    setNotice('')
  }

  const effectiveVoiceState = ended
    ? 'idle'
    : isStreaming
      ? 'processing'
      : interviewVoiceState === 'processing' && !['speaking', 'candidate-speaking'].includes(voiceState)
        ? 'processing'
      : voiceState === 'processing'
        ? 'processing'
        : voiceState
  const hasInterviewMessages = messages.some((item) => item.sender === 'user' || item.sender === 'ai')
  const latestAiMessage = [...messages].reverse().find((item) => item.sender === 'ai')
  const latestCandidateMessage = [...messages].reverse().find((item) => item.sender === 'user')
  const latestAiText = latestAiMessage?.text?.trim() || ''
  const displayedAiText = isStreaming
    ? latestAiText
    : interviewVoiceState === 'processing' || voiceState === 'processing'
      ? 'Siva is preparing a question…'
      : voiceState === 'speaking' || voiceState === 'candidate-speaking'
        ? spokenTranscript || 'Siva is speaking…'
        : latestAiText
  const displayedCandidateText = voiceState === 'candidate-speaking'
    ? partialTranscript
    : partialTranscript || latestCandidateMessage?.text?.trim() || ''

  if (!started && !ended && !hasInterviewMessages) {
    if (screen === 'welcome') {
      return (
        <section className="interview-experience interview-welcome-screen" aria-label="Interview Mode welcome">
          <div className="interview-welcome-visual">
            <InterviewAvatar state="idle" />
            <span className="interview-welcome-live"><span /> SIVA AI • READY</span>
          </div>
          <div className="interview-welcome-copy">
            <span className="interview-eyebrow">YOUR PERSONAL AI INTERVIEWER</span>
            <h1>Interview Mode</h1>
            <p>Practice with a realistic mock interview. Siva will guide you through one question at a time and give you space to answer naturally.</p>
            <ul className="interview-preparation-list">
              <li>Find a quiet place</li>
              <li>Allow microphone and camera permissions</li>
              <li>Speak clearly and let Siva finish before answering</li>
              <li>Answer naturally — there’s no need to memorize a script</li>
              <li>The interview will ask one question at a time</li>
            </ul>
            <button type="button" className="interview-start-button" onClick={() => setScreen('setup')}>
              Start Interview
            </button>
          </div>
        </section>
      )
    }

    return (
      <section className="interview-experience interview-setup-screen" aria-label="Interview setup">
        <div className="interview-welcome-copy">
          <span className="interview-eyebrow">PERSONALIZE YOUR PRACTICE</span>
          <h1>Prepare your interview</h1>
          <p>Choose the role and format you’d like to practice. Siva will take it from there.</p>
          <form
            className="interview-setup-form"
            onSubmit={(event) => {
              event.preventDefault()
              if (setup.targetRole.trim() && setup.experienceLevel && setup.interviewType && setup.difficulty) {
                startInterview(true)
              }
            }}
          >
            <label>
              <span>Target role</span>
              <input
                type="text"
                value={setup.targetRole}
                onChange={(event) => setSetup((current) => ({ ...current, targetRole: event.target.value }))}
                placeholder="e.g. Frontend Developer"
                autoComplete="organization-title"
                required
              />
            </label>
            <div className="interview-setup-options">
              <label>
                <span>Experience level</span>
                <select
                  value={setup.experienceLevel}
                  onChange={(event) => setSetup((current) => ({ ...current, experienceLevel: event.target.value }))}
                  required
                >
                  <option value="" disabled>Select level</option>
                  <option value="Entry-level">Entry-level</option>
                  <option value="Mid-level">Mid-level</option>
                  <option value="Senior">Senior</option>
                </select>
              </label>
              <label>
                <span>Interview type</span>
                <select
                  value={setup.interviewType}
                  onChange={(event) => setSetup((current) => ({ ...current, interviewType: event.target.value }))}
                  required
                >
                  <option value="" disabled>Select type</option>
                  <option value="Technical">Technical</option>
                  <option value="HR">HR</option>
                  <option value="Mixed">Mixed</option>
                </select>
              </label>
              <label>
                <span>Difficulty</span>
                <select
                  value={setup.difficulty}
                  onChange={(event) => setSetup((current) => ({ ...current, difficulty: event.target.value }))}
                  required
                >
                  <option value="" disabled>Select difficulty</option>
                  <option value="Easy">Easy</option>
                  <option value="Medium">Medium</option>
                  <option value="Hard">Hard</option>
                </select>
              </label>
            </div>
            <div className="interview-setup-actions">
              <button type="button" className="interview-back-button" onClick={() => setScreen('welcome')}>Back</button>
              <button type="submit" className="interview-start-button" disabled={isStreaming || starting || !setup.targetRole.trim() || !setup.experienceLevel || !setup.interviewType || !setup.difficulty}>
                {starting ? 'Preparing interview…' : 'Begin interview'}
              </button>
            </div>
          </form>
        </div>
      </section>
    )
  }

  const sivaCaption = effectiveVoiceState === 'speaking'
    ? 'Interviewer • Speaking'
    : effectiveVoiceState === 'processing'
      ? 'Interviewer • Thinking'
      : effectiveVoiceState === 'listening'
        ? 'Interviewer • Listening'
        : 'Interviewer'
  const candidateCaption = effectiveVoiceState === 'candidate-speaking'
    ? 'Candidate • Speaking'
    : effectiveVoiceState === 'listening'
      ? 'Candidate • Listening'
      : effectiveVoiceState === 'settling'
        ? 'Candidate • Getting ready'
        : microphoneEnabled
          ? 'Candidate • Mic ready'
          : 'Candidate • Text mode'

  return (
    <section className={`interview-experience interview-live-experience${ended ? ' interview-ended' : ''}`} aria-label="Live interview">
      <div className="interview-live-stage">
        <div className="interview-participants">
          <article className={`interview-participant interview-siva-participant interview-state-${effectiveVoiceState}`}>
            <div className="interview-participant-heading"><span>SIVA AI</span><span className={`interview-live-indicator ${effectiveVoiceState === 'speaking' ? 'is-live' : ''}`} /></div>
            <div className="interview-participant-visual">
              <InterviewAvatar state={effectiveVoiceState} size="medium" />
              <div className="interview-latest-message" aria-live="polite">
                <p>{displayedAiText || (isStreaming ? 'Siva is preparing a question…' : 'Siva’s latest question will appear here.')}</p>
              </div>
            </div>
            <div className="interview-participant-footer">
              <span className="interview-participant-name">Siva AI</span>
              <span className="interview-participant-caption">{sivaCaption}</span>
            </div>
          </article>

          <article className={`interview-participant interview-candidate-participant ${effectiveVoiceState === 'candidate-speaking' ? 'interview-candidate-active' : ''}`}>
            <div className="interview-participant-heading"><span>CANDIDATE</span><span className={`interview-live-indicator ${effectiveVoiceState === 'candidate-speaking' ? 'is-live' : ''}`} /></div>
            <div className="interview-candidate-video">
              {cameraEnabled ? (
                <video ref={videoRef} autoPlay muted playsInline aria-label="Your camera preview" />
              ) : (
                <div className="interview-camera-placeholder">
                  <span className="interview-candidate-avatar">Y</span>
                  <span>{ended ? 'Camera off' : 'Camera is off'}</span>
                </div>
              )}
              <div className="interview-latest-message interview-candidate-message" aria-live="polite">
                <p>{displayedCandidateText || 'Your latest answer will appear here.'}</p>
              </div>
            </div>
            <div className="interview-participant-footer">
              <span className="interview-participant-name">You</span>
              <span className="interview-participant-caption">{candidateCaption}</span>
            </div>
          </article>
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
        ) : ended ? (
          <div className="interview-end-state" role="status">
            <h2>Interview ended</h2>
            <p>Your transcript is saved with this interview.</p>
            <button type="button" className="interview-start-button interview-resume-button" onClick={() => startInterview()} disabled={isStreaming || starting}>
              {starting ? 'Preparing interview…' : 'Resume Interview'}
            </button>
          </div>
        ) : (
          <div className="interview-resume-panel">
            <p>Ready to continue? Your interview can be resumed at any time.</p>
            <button type="button" className="interview-start-button interview-resume-button" onClick={() => startInterview()} disabled={isStreaming || starting}>
              {starting ? 'Preparing interview…' : 'Resume Interview'}
            </button>
          </div>
        )}
      </div>
    </section>
  )
}

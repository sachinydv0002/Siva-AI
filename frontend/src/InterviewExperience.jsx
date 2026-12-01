import { useAuth } from '@clerk/react'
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
import InterviewDashboard from './InterviewDashboard.jsx'
import './InterviewExperience.css'

const API_BASE = `${import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000'}/api`
const INTERVIEW_STORAGE_KEY = 'siva-ai-interview-reports-v1'
const INTERVIEW_CONTEXT_PREFIX = 'siva-ai-interview-context-v1:'
const GUEST_CLAIM_TOKEN_PREFIX = 'siva-ai-interview-claim-v1:'

function saveGuestClaimToken(interviewId, token) {
  try {
    window.sessionStorage.setItem(`${GUEST_CLAIM_TOKEN_PREFIX}${interviewId}`, token)
    return true
  } catch (error) {
    console.error('Unable to retain the secure interview claim token for this browser session:', error)
    return false
  }
}

function clearGuestReports() {
  try {
    window.localStorage.removeItem(INTERVIEW_STORAGE_KEY)
  } catch (error) {
    console.error('Unable to clear locally saved guest interview reports:', error)
  }
}

function getInterviewContext(chatId, messages) {
  try {
    const stored = chatId
      ? JSON.parse(window.localStorage.getItem(`${INTERVIEW_CONTEXT_PREFIX}${chatId}`) || 'null')
      : null
    const setupPrompt = messages.find((item) =>
      item.sender === 'user' && /^Start a .+ interview for a .+ candidate applying for .+\.$/i.test(item.text || ''),
    )?.text
    const roleFromPrompt = setupPrompt?.match(/candidate applying for (.+)\.$/i)?.[1]?.trim()
    return {
      role: stored?.role || roleFromPrompt || '',
      startedAt: Number(stored?.startedAt) || 0,
    }
  } catch (error) {
    console.error('Unable to read interview setup details:', error)
    return { role: '', startedAt: 0 }
  }
}

function saveInterviewContext(chatId, role, startedAt) {
  if (!chatId) return
  try {
    window.localStorage.setItem(
      `${INTERVIEW_CONTEXT_PREFIX}${chatId}`,
      JSON.stringify({ role, startedAt }),
    )
  } catch (error) {
    console.error('Unable to save interview setup details:', error)
  }
}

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

export default function InterviewExperience({ chatId, messages, isStreaming, onSendMessage, onVoiceStateChange, onTextInputMicControl, onOpenInterviewResult, interviewVoiceState }) {
  const { getToken, isSignedIn } = useAuth()
  const [started, setStarted] = useState(false)
  const [ended, setEnded] = useState(false)
  const [screen, setScreen] = useState('welcome')
  const [cameraEnabled, setCameraEnabled] = useState(false)
  const [starting, setStarting] = useState(false)
  const [interviewReport, setInterviewReport] = useState(null)
  const [interviewHistory, setInterviewHistory] = useState([])
  const [showHistory, setShowHistory] = useState(false)
  const [analysisLoading, setAnalysisLoading] = useState(false)
  const [historyLoading, setHistoryLoading] = useState(false)
  const [analysisError, setAnalysisError] = useState('')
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
  const analysisInProgressRef = useRef(false)
  const interviewRoleRef = useRef('')
  const interviewStartedAtRef = useRef(0)
  function sendInterviewMessage(...args) {
    setVoiceState('processing')
    return onSendMessage(...args)
  }

  const {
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
    startListening,
    endVoiceSession,
  } = useInterviewVoice({ messages, isStreaming, onSendMessage: sendInterviewMessage })

  useEffect(() => {
    onTextInputMicControl?.(pauseMicrophoneForTextInput)
    return () => onTextInputMicControl?.(null)
  }, [onTextInputMicControl, pauseMicrophoneForTextInput])

  useEffect(() => {
    if (!isStreaming) onVoiceStateChange?.(voiceState)
  }, [isStreaming, onVoiceStateChange, voiceState])

  useEffect(() => {
    if (isSignedIn) return
    clearGuestReports()
  }, [isSignedIn])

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

  useEffect(() => {
    const context = getInterviewContext(chatId, messages)
    if (context.role) interviewRoleRef.current = context.role
    if (context.startedAt) interviewStartedAtRef.current = context.startedAt
  }, [chatId, messages])

  useEffect(() => {
    let active = true
    async function loadInterviewHistory() {
      setHistoryLoading(true)
      try {
        let history
        if (isSignedIn) {
          const token = await getToken()
          const response = await fetch(`${API_BASE}/interviews`, {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
          })
          if (!response.ok) {
            const details = await response.text()
            throw new Error(`Interview history request failed (${response.status}): ${details}`)
          }
          const result = await response.json()
          history = Array.isArray(result.interviews) ? result.interviews : []
        } else history = []
        if (!active) return
        setInterviewHistory(history)
        const currentReport = history.find((item) => item.chat_id === chatId)
        if (currentReport) setInterviewReport(currentReport)
        else if (isSignedIn) setInterviewReport(null)
      } catch (error) {
        console.error('Unable to load interview history:', error)
        if (active) setAnalysisError('Saved interview history could not be loaded.')
      } finally {
        if (active) setHistoryLoading(false)
      }
    }

    loadInterviewHistory()
    return () => { active = false }
  }, [chatId, getToken, isSignedIn])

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
    setInterviewReport(null)
    setShowHistory(false)
    setAnalysisError('')
    if (isNewInterview) {
      interviewRoleRef.current = setup.targetRole.trim()
      interviewStartedAtRef.current = Date.now()
      saveInterviewContext(chatId, interviewRoleRef.current, interviewStartedAtRef.current)
    } else if (!interviewStartedAtRef.current) {
      interviewStartedAtRef.current = Date.now()
      saveInterviewContext(chatId, interviewRoleRef.current || setup.targetRole.trim(), interviewStartedAtRef.current)
    }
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
      const openingPrompt = `Start a ${difficulty.toLowerCase()} ${interviewType.toLowerCase()} interview for a ${experienceLevel} candidate applying for ${targetRole.trim()}.`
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

  async function generateInterviewReport() {
    if (analysisInProgressRef.current) return
    analysisInProgressRef.current = true
    setAnalysisLoading(true)
    setAnalysisError('')
    try {
      const token = isSignedIn ? await getToken() : null
      const transcript = messages
        .filter((item) => (item.sender === 'user' || item.sender === 'ai') && typeof item.text === 'string')
        .filter((item) => !/^Start a .+ interview for a .+ candidate applying for .+\.$/i.test(item.text.trim()))
        .map(({ sender, text }) => ({ sender, text: text.slice(0, 100000) }))
      const startedAt = interviewStartedAtRef.current || Date.now()
      const response = await fetch(`${API_BASE}/interviews/analyze`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          chat_id: chatId,
          role: interviewRoleRef.current || 'General interview',
          duration_seconds: Math.max(0, Math.floor((Date.now() - startedAt) / 1000)),
          messages: transcript,
        }),
      })
      if (!response.ok) {
        let detail = ''
        try {
          const result = await response.json()
          detail = typeof result.detail === 'string' ? result.detail : ''
        } catch {
          detail = ''
        }
        throw new Error(detail || `Interview analysis failed (${response.status}).`)
      }

      const result = await response.json()
      if (!mountedRef.current) return
      const { claim_token: claimToken, ...report } = result
      if (!isSignedIn && report.id && claimToken) {
        const stored = saveGuestClaimToken(report.id, claimToken)
        console.debug('Guest interview claim handoff created', {
          reportId: report.id,
          credentialPresent: true,
          sessionStorageAvailable: stored,
        })
      }
      setInterviewReport(report)
      if (report.id) onOpenInterviewResult?.(report.id, claimToken)
      if (isSignedIn) {
        setInterviewHistory((current) => [
          report,
          ...current.filter((item) => item.chat_id !== chatId),
        ])
      }
    } catch (error) {
      console.error('Unable to generate interview performance report:', error)
      if (mountedRef.current) {
        setAnalysisError(error.message || 'Interview analysis failed. Please try again.')
      }
    } finally {
      analysisInProgressRef.current = false
      if (mountedRef.current) setAnalysisLoading(false)
    }
  }

  async function endInterview() {
    if (isStreaming || analysisInProgressRef.current) return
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
    await generateInterviewReport()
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
  const isRevealingLatestResponse = !isStreaming
    && speechRevealActive
    && speechResponseText === latestAiText
  const isGeneratingOrSpeaking = (
    isStreaming
    || interviewVoiceState === 'processing'
    || voiceState === 'processing'
    || voiceState === 'speaking'
    || isRevealingLatestResponse
  )
  const displayedAiText = isGeneratingOrSpeaking
    ? isRevealingLatestResponse && visibleSpokenText
      ? visibleSpokenText
      : 'Siva is preparing a question.'
    : latestAiText || 'Siva’s latest question will appear here.'
  const displayedCandidateText = voiceState === 'candidate-speaking'
    ? partialTranscript
    : partialTranscript || latestCandidateMessage?.text?.trim() || ''

  if (interviewReport && !started && !showHistory) {
    return (
      <InterviewDashboard
        report={interviewReport}
        notice={analysisError}
        onBack={() => {
          setInterviewReport(null)
          setEnded(false)
          setShowHistory(false)
        }}
        onOpenHistory={() => {
          setInterviewReport(null)
          setShowHistory(true)
        }}
      />
    )
  }

  if (showHistory) {
    return (
      <InterviewDashboard
        history={interviewHistory}
        historyLoading={historyLoading}
        notice={analysisError}
        onBack={() => {
          setShowHistory(false)
          setScreen('welcome')
        }}
        onSelectReport={(report) => {
          setInterviewReport(report)
          setShowHistory(false)
        }}
      />
    )
  }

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
            <button type="button" className="interview-back-button interview-history-link" onClick={() => setShowHistory(true)}>
              Interview history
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
            <button type="button" className="interview-end-button" onClick={endInterview} disabled={isStreaming || analysisLoading} aria-label="End interview">
              <PhoneOff size={17} /><span>{analysisLoading ? 'Analyzing…' : 'End'}</span>
            </button>
          </div>
        ) : ended ? (
          <div className="interview-end-state" role="status">
            <h2>Interview ended</h2>
            <p>{analysisLoading ? 'Generating your performance dashboard…' : analysisError || 'Your transcript is saved with this interview.'}</p>
            {analysisError && !interviewReport && (
              <button type="button" className="interview-back-button" onClick={generateInterviewReport} disabled={analysisLoading}>
                Try analysis again
              </button>
            )}
            <button type="button" className="interview-back-button interview-history-link" onClick={() => setShowHistory(true)}>
              Interview history
            </button>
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

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  AudioLines,
  Brain,
  BriefcaseBusiness,
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Database,
  Layers3,
  LockKeyhole,
  Menu,
  Mic,
  MicOff,
  MessageSquareText,
  ShieldCheck,
  Sparkles,
  UserRound,
  X,
  Zap,
} from 'lucide-react'
import './LandingPage.css'
import AccountMenu from './AccountMenu.jsx'
import AttachmentPicker from './AttachmentPicker.jsx'

const highlights = [
  { Icon: Sparkles, title: 'AI powered', detail: 'Google Gemini integration' },
  { Icon: Brain, title: 'Personal memory', detail: 'Context-aware conversations' },
  { Icon: LockKeyhole, title: 'Private', detail: 'Personal user accounts' },
  { Icon: Zap, title: 'Responsive', detail: 'Desktop + mobile experience' },
]

const features = [
  { Icon: MessageSquareText, title: 'Smart conversations', detail: 'Natural AI-powered conversations for the questions, ideas, and problems on your mind.' },
  { Icon: Brain, title: 'Personal memory', detail: 'Useful context can be retained to make signed-in conversations more personal.' },
  { Icon: Layers3, title: 'Chat history', detail: 'Return to previous conversations and keep your ideas organized in one place.' },
  { Icon: UserRound, title: 'Private accounts', detail: 'Sign in to keep your conversations and saved memory connected to your account.' },
  { Icon: AudioLines, title: 'Responsive experience', detail: 'A considered experience that adapts from desktop to mobile.' },
  { Icon: Zap, title: 'Fast AI assistance', detail: 'A FastAPI backend connects your conversations to Google Gemini.' },
]

const composerSuggestions = [
  'Ask Siva anything...',
  'Explain recursion in simple words',
  'Help me debug my Python code',
  'Prepare me for a technical interview',
  'Build a study plan for me',
]
const LANDING_API_BASE = `${import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000'}/api`
const VISITOR_COUNT_FALLBACK = 5670

function createVisitorSessionId() {
  return window.crypto?.randomUUID?.()
    || `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

const productValues = [
  { Icon: Brain, title: 'Personalized', detail: 'Saved memory can retain useful context for signed-in conversations.' },
  { Icon: BriefcaseBusiness, title: 'Focused', detail: 'Choose between general assistance and dedicated interview practice.' },
  { Icon: LockKeyhole, title: 'Private', detail: 'Account histories are kept separate; guest chats stay in your current tab.' },
  { Icon: Sparkles, title: 'Simple', detail: 'Questions, chat history, memory, and interview prep in one workspace.' },
  { Icon: Zap, title: 'Evolving', detail: 'Built to keep improving for learning, coding, and preparation.' },
  { Icon: Code2, title: 'Developer', detail: 'Built for coding, problem-solving, projects, and technical learning.' },
]

function BrandMark({ compact = false }) {
  return (
    <a className="landing-brand" href="#home" aria-label="Siva-AI home">
      <span className="landing-brand-mark" aria-hidden="true">🔱</span>
      {!compact && <span>Siva-AI</span>}
    </a>
  )
}

function Composer({ onSend, attachments, onAttachmentsChange, textareaRef }) {
  const [draft, setDraft] = useState('')
  const [suggestionIndex, setSuggestionIndex] = useState(0)
  const [listening, setListening] = useState(false)
  const [voiceNotice, setVoiceNotice] = useState('')
  const composerRef = useRef(null)
  const scheduleVisibilityCheckRef = useRef(() => {})
  const recognitionRef = useRef(null)
  const recognitionBaseRef = useRef('')
  const recognitionTextRef = useRef('')
  const intentionalStopRef = useRef(false)

  useEffect(() => {
    if (draft) return undefined
    const interval = window.setInterval(() => {
      setSuggestionIndex((index) => (index + 1) % composerSuggestions.length)
    }, 2000)
    return () => window.clearInterval(interval)
  }, [draft])

  useEffect(() => {
    let frame = 0
    const keepComposerVisible = () => {
      if (document.activeElement !== textareaRef.current) return
      if (frame) window.cancelAnimationFrame(frame)
      frame = window.requestAnimationFrame(() => {
        const viewport = window.visualViewport
        const composer = composerRef.current
        if (!composer) return
        const landingPage = composer.closest('.siva-landing')
        if (!landingPage) return

        const rect = composer.getBoundingClientRect()
        const viewportTop = viewport?.offsetTop ?? 0
        const viewportBottom = viewportTop + (viewport?.height ?? window.innerHeight)
        const devicePixel = 1 / Math.max(window.devicePixelRatio || 1, 1)
        const scrollDelta = rect.bottom > viewportBottom
          ? rect.bottom - viewportBottom + devicePixel
          : rect.top < viewportTop
            ? rect.top - viewportTop - devicePixel
            : 0
        if (scrollDelta) {
          landingPage.scrollBy({
            top: scrollDelta > 0 ? Math.ceil(scrollDelta) : Math.floor(scrollDelta),
            behavior: 'auto',
          })
        }
      })
    }

    scheduleVisibilityCheckRef.current = keepComposerVisible
    const viewport = window.visualViewport
    viewport?.addEventListener('resize', keepComposerVisible)
    viewport?.addEventListener('scroll', keepComposerVisible)
    window.addEventListener('resize', keepComposerVisible)
    return () => {
      if (frame) window.cancelAnimationFrame(frame)
      viewport?.removeEventListener('resize', keepComposerVisible)
      viewport?.removeEventListener('scroll', keepComposerVisible)
      window.removeEventListener('resize', keepComposerVisible)
    }
  }, [textareaRef])

  function submit(event) {
    event.preventDefault()
    const text = draft.trim()
    if (!text && !attachments.length) return
    stopVoiceInput()
    onSend(text, attachments)
    setDraft('')
    if (textareaRef.current) textareaRef.current.style.height = 'auto'
    scheduleVisibilityCheckRef.current()
  }

  function stopVoiceInput() {
    intentionalStopRef.current = true
    setListening(false)
    try {
      recognitionRef.current?.stop()
    } catch (error) {
      if (error.name !== 'InvalidStateError') {
        console.error('Unable to stop landing-page speech recognition:', error)
      }
    }
  }

  function toggleVoiceInput() {
    if (recognitionRef.current) {
      stopVoiceInput()
      return
    }

    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!Recognition) {
      setVoiceNotice('Speech recognition is not supported in this browser.')
      return
    }

    let recognition
    try {
      recognition = new Recognition()
      recognition.continuous = true
      recognition.interimResults = true
      recognition.lang = 'en-IN'
      recognitionBaseRef.current = draft.trimEnd()
      recognitionTextRef.current = ''
      intentionalStopRef.current = false
      recognitionRef.current = recognition

      recognition.onstart = () => {
        setVoiceNotice('')
        setListening(true)
      }
      recognition.onresult = (event) => {
        const finalParts = []
        const interimParts = []
        for (let index = 0; index < event.results.length; index += 1) {
          const result = event.results[index]
          const transcript = result[0]?.transcript?.trim()
          if (!transcript) continue
          if (result.isFinal) finalParts.push(transcript)
          else interimParts.push(transcript)
        }

        recognitionTextRef.current = [...finalParts, ...interimParts].join(' ')
        const base = recognitionBaseRef.current
        const nextDraft = [base, recognitionTextRef.current].filter(Boolean).join(base ? ' ' : '')
        setDraft(nextDraft)
        if (textareaRef.current) {
          textareaRef.current.style.height = 'auto'
          textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 144)}px`
          scheduleVisibilityCheckRef.current()
        }
      }
      recognition.onerror = (event) => {
        const messages = {
          'not-allowed': 'Microphone permission was denied. Allow microphone access and try again.',
          'service-not-allowed': 'Microphone permission was denied. Allow microphone access and try again.',
          'audio-capture': 'No microphone is available. Check your microphone and try again.',
          'no-speech': 'No speech was heard. Tap the microphone to try again.',
          network: 'Speech recognition is temporarily unavailable. Try again.',
        }
        intentionalStopRef.current = true
        setListening(false)
        setVoiceNotice(messages[event.error] || 'Speech recognition stopped. You can try again.')
        stopVoiceInput()
      }
      recognition.onend = () => {
        if (recognitionRef.current !== recognition) return
        recognitionRef.current = null
        setListening(false)
        if (!intentionalStopRef.current) {
          setVoiceNotice('Voice input stopped. Tap the microphone to start again.')
        }
      }
      recognition.start()
    } catch (error) {
      recognitionRef.current = null
      setListening(false)
      setVoiceNotice('Speech recognition could not start. Check microphone access and try again.')
      console.error('Unable to start landing-page speech recognition:', error)
    }
  }

  useEffect(() => () => {
    intentionalStopRef.current = true
    try {
      recognitionRef.current?.stop()
    } catch (error) {
      if (error.name !== 'InvalidStateError') {
        console.error('Unable to stop landing-page speech recognition:', error)
      }
    }
    recognitionRef.current = null
  }, [])

  return (
    <div className="landing-composer-slot">
      <form
        ref={composerRef}
        className="landing-composer"
        onSubmit={submit}
      >
        <AttachmentPicker attachments={attachments} onChange={onAttachmentsChange} />
        <div className="landing-composer-input">
          <textarea
            ref={textareaRef}
            value={draft}
            onFocus={() => scheduleVisibilityCheckRef.current()}
            onChange={(event) => {
              setDraft(event.target.value)
              event.target.style.height = 'auto'
              event.target.style.height = `${Math.min(event.target.scrollHeight, 144)}px`
              scheduleVisibilityCheckRef.current()
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault()
                submit(event)
              }
            }}
            placeholder=""
            aria-label="Message Siva-AI"
            rows={1}
          />
          {!draft && (
            <span key={suggestionIndex} className="landing-composer-suggestion" aria-hidden="true">
              {composerSuggestions[suggestionIndex]}
            </span>
          )}
        </div>
        <button
          className={`landing-composer-icon landing-composer-mic${listening ? ' is-listening' : ''}`}
          type="button"
          aria-label={listening ? 'Stop voice input' : 'Start voice input'}
          aria-pressed={listening}
          onClick={toggleVoiceInput}
        >
          {listening ? <MicOff size={19} /> : <Mic size={19} />}
        </button>
        <button className="landing-composer-send" type="submit" disabled={!draft.trim() && !attachments.length} aria-label="Send message">
          <ArrowUp size={21} />
        </button>
      </form>
      {(listening || voiceNotice) && (
        <p className={`landing-composer-status${listening ? ' is-listening' : ''}`} role="status">
          {listening ? 'Listening…' : voiceNotice}
        </p>
      )}
    </div>
  )
}

function SectionHeading({ eyebrow, title, detail, align = 'left' }) {
  return (
    <div className={`landing-section-heading ${align === 'center' ? 'centered' : ''}`}>
      {eyebrow && <span className="landing-eyebrow">{eyebrow}</span>}
      <h2>{title}</h2>
      {detail && <p>{detail}</p>}
    </div>
  )
}

function LandingAccountControl({
  isSignedIn,
  user,
  accountDisplayName,
  accountMenuOpen,
  onToggleAccountMenu,
  triggerRef,
}) {
  return (
    <div className="landing-account-control">
      <button
        ref={triggerRef}
        type="button"
        className={`landing-account-trigger ${accountMenuOpen ? 'active' : ''}`}
        onClick={onToggleAccountMenu}
        aria-label="Open account menu"
        aria-haspopup="menu"
        aria-expanded={accountMenuOpen}
      >
        {isSignedIn && user?.imageUrl ? (
          <img className="account-avatar account-avatar-image" src={user.imageUrl} alt="" />
        ) : (
          <span className="account-avatar">{accountDisplayName?.charAt(0)?.toUpperCase() || <UserRound size={17} />}</span>
        )}
        <span className="landing-account-name">{accountDisplayName || 'Your account'}</span>
        {accountMenuOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
      </button>
    </div>
  )
}

function LandingNavbar({
  onStart,
  isLoaded,
  isSignedIn,
  user,
  accountDisplayName,
  accountMenuOpen,
  onToggleAccountMenu,
  onCloseAccountMenu,
  onOpenAccount,
  onOpenSavedMemory,
  onOpenSettings,
  onSignOut,
  onRecentChats,
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const desktopAccountTriggerRef = useRef(null)
  const mobileAccountTriggerRef = useRef(null)
  const accountPopoverRef = useRef(null)
  const signedIn = isLoaded && isSignedIn

  useLayoutEffect(() => {
    if (!accountMenuOpen) return undefined

    const positionPopover = () => {
      const popover = accountPopoverRef.current
      if (!popover) return
      const desktopTrigger = desktopAccountTriggerRef.current
      const mobileTrigger = mobileAccountTriggerRef.current
      const trigger = mobileTrigger?.getClientRects().length
        ? mobileTrigger
        : desktopTrigger?.getClientRects().length
          ? desktopTrigger
          : null
      const viewport = window.visualViewport
      const viewportLeft = viewport?.offsetLeft ?? 0
      const viewportTop = viewport?.offsetTop ?? 0
      const viewportWidth = viewport?.width ?? window.innerWidth
      const viewportHeight = viewport?.height ?? window.innerHeight
      const viewportRight = viewportLeft + viewportWidth
      const viewportBottom = viewportTop + viewportHeight
      const margin = 12
      const gap = 8
      const width = Math.max(0, Math.min(280, viewportWidth - margin * 2))

      if (!trigger) {
        popover.style.setProperty('--landing-account-top', `${viewportTop + margin}px`)
        popover.style.setProperty('--landing-account-left', `${viewportLeft + margin}px`)
        popover.style.setProperty('--landing-account-width', `${width}px`)
        popover.style.setProperty('--landing-account-max-height', `${Math.max(0, viewportHeight - margin * 2)}px`)
        return
      }

      const desiredHeight = Math.max(0, Math.min(popover.scrollHeight, viewportHeight - margin * 2))
      const triggerRect = trigger.getBoundingClientRect()
      const spaceAbove = Math.max(0, triggerRect.top - viewportTop - gap - margin)
      const spaceBelow = Math.max(0, viewportBottom - margin - triggerRect.bottom - gap)
      const opensDown = spaceBelow >= desiredHeight || spaceAbove === 0
      const availableHeight = opensDown ? spaceBelow : spaceAbove
      const maxHeight = Math.max(0, Math.min(viewportHeight - margin * 2, availableHeight))
      const visibleHeight = Math.min(desiredHeight, maxHeight)
      const top = opensDown
        ? Math.max(viewportTop + margin, Math.min(triggerRect.bottom + gap, viewportBottom - margin - visibleHeight))
        : Math.max(viewportTop + margin, triggerRect.top - gap - visibleHeight)
      const left = Math.max(
        viewportLeft + margin,
        Math.min(triggerRect.right - width, viewportRight - margin - width),
      )

      popover.style.setProperty('--landing-account-top', `${top}px`)
      popover.style.setProperty('--landing-account-left', `${left}px`)
      popover.style.setProperty('--landing-account-width', `${width}px`)
      popover.style.setProperty('--landing-account-max-height', `${maxHeight}px`)
    }

    positionPopover()
    window.addEventListener('resize', positionPopover)
    window.addEventListener('scroll', positionPopover, true)
    window.visualViewport?.addEventListener('resize', positionPopover)
    window.visualViewport?.addEventListener('scroll', positionPopover)

    const observer = typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(positionPopover)
    if (observer) {
      observer.observe(accountPopoverRef.current)
      if (desktopAccountTriggerRef.current) observer.observe(desktopAccountTriggerRef.current)
      if (mobileAccountTriggerRef.current) observer.observe(mobileAccountTriggerRef.current)
    }

    return () => {
      window.removeEventListener('resize', positionPopover)
      window.removeEventListener('scroll', positionPopover, true)
      window.visualViewport?.removeEventListener('resize', positionPopover)
      window.visualViewport?.removeEventListener('scroll', positionPopover)
      observer?.disconnect()
    }
  }, [accountMenuOpen])

  return (
    <header className="landing-nav-wrap">
      <nav className="landing-nav" aria-label="Main navigation">
        <BrandMark />
        <div className={`landing-nav-links ${menuOpen ? 'open' : ''}`}>
          <a className="active" href="#home" onClick={() => setMenuOpen(false)}>Home</a>
          <a href="#features" onClick={() => setMenuOpen(false)}>Features</a>
          <a href="#interview" onClick={() => setMenuOpen(false)}>Interview Mode</a>
          <a href="#how-it-works" onClick={() => setMenuOpen(false)}>How it works</a>
          <div className="landing-mobile-actions">
            {signedIn ? (
              <LandingAccountControl
                isSignedIn={signedIn}
                user={user}
                accountDisplayName={accountDisplayName}
                accountMenuOpen={accountMenuOpen}
                onToggleAccountMenu={onToggleAccountMenu}
                triggerRef={mobileAccountTriggerRef}
              />
            ) : <a className="landing-nav-login" href="/sign-in">Log in</a>}
            <button className="landing-button primary" type="button" onClick={() => { setMenuOpen(false); onStart('interview') }}>
              Start Interview <ArrowRight size={16} />
            </button>
          </div>
        </div>
        <div className="landing-nav-actions">
          {signedIn ? (
            <LandingAccountControl
              isSignedIn={signedIn}
              user={user}
              accountDisplayName={accountDisplayName}
              accountMenuOpen={accountMenuOpen}
              onToggleAccountMenu={onToggleAccountMenu}
              triggerRef={desktopAccountTriggerRef}
            />
          ) : <a className="landing-nav-login" href="/sign-in">Log in</a>}
          <button className="landing-button primary" type="button" onClick={() => onStart('interview')}>
            Start Interview <ArrowRight size={16} />
          </button>
        </div>
        <button
          type="button"
          className="landing-menu-toggle"
          aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
        >
          {menuOpen ? <X size={21} /> : <Menu size={21} />}
        </button>
      </nav>
      {accountMenuOpen && signedIn && createPortal(
        <AccountMenu
          isLoaded={isLoaded}
          isSignedIn={signedIn}
          user={user}
          accountDisplayName={accountDisplayName}
          onOpenAccount={onOpenAccount}
          onOpenSavedMemory={onOpenSavedMemory}
          onOpenSettings={onOpenSettings}
          onSignOut={onSignOut}
          onClose={onCloseAccountMenu}
          onRecentChats={onRecentChats}
          className="landing-account-popover"
          landingLabels
          popoverRef={accountPopoverRef}
        />,
        document.body,
      )}
    </header>
  )
}

function HeroSection({ onStart, onSend, attachments, onAttachmentsChange, textareaRef }) {
  return (
    <section className="landing-hero landing-container" aria-labelledby="hero-title">
      <div className="landing-hero-copy">
        <div className="landing-badge"><span className="landing-badge-dot" /> AI-powered assistance</div>
        <h1 id="hero-title">Your AI assistant for <em>learning, coding</em> &amp; interviews.</h1>
        <p className="landing-hero-description">Ask questions, learn faster, solve problems, and prepare for your next interview with Siva-AI.</p>
        <Composer
          onSend={onSend}
          attachments={attachments}
          onAttachmentsChange={onAttachmentsChange}
          textareaRef={textareaRef}
        />
        <button className="landing-button secondary landing-hero-interview-cta" type="button" onClick={() => onStart('interview')}>
          Start Interview <ArrowRight size={16} />
        </button>
        <p className="landing-composer-note"><LockKeyhole size={13} /> Chat as a guest, or sign in to save history</p>
        <a className="landing-scroll-hint" href="#experiences">Discover Siva-AI <ArrowDown size={14} /></a>
      </div>
      <div className="landing-hero-art" aria-label="Abstract Siva-AI conversation illustration">
        <div className="hero-art-orbit orbit-one" />
        <div className="hero-art-orbit orbit-two" />
        <div className="hero-art-core"><span>🔱</span><i /></div>
        <div className="hero-float-card hero-float-top">
          <span className="hero-float-icon"><Sparkles size={16} /></span>
          <span><strong>Ideas, meet clarity.</strong><small>Explore something new</small></span>
        </div>
        <div className="hero-float-card hero-float-bottom">
          <span className="hero-float-icon pink"><MessageSquareText size={16} /></span>
          <span><strong>One thoughtful answer</strong><small>Ready when you are</small></span>
          <span className="hero-card-check"><Check size={13} /></span>
        </div>
        <div className="hero-art-caption"><span /> A little more focus, every day</div>
      </div>
    </section>
  )
}

function HighlightsSection() {
  return (
    <section className="landing-highlights landing-container" aria-label="Siva-AI highlights">
      {highlights.map(({ Icon, title, detail }) => (
        <article className="landing-highlight" key={title}>
          <span className="landing-highlight-icon"><Icon size={17} /></span>
          <span><strong>{title}</strong><small>{detail}</small></span>
        </article>
      ))}
    </section>
  )
}

function ExperienceCards({ onStart }) {
  return (
    <section className="landing-section landing-experiences" id="experiences">
      <div className="landing-container">
        <SectionHeading
          eyebrow="One platform, two experiences"
          title={<>One platform.<br /><span>Two experiences.</span></>}
          detail="From the first curious question to your next big interview, find the right kind of help."
        />
        <div className="landing-experience-grid">
          <article className="landing-experience-card general-card">
            <div className="experience-card-top"><span className="experience-icon"><Sparkles size={21} /></span><span className="experience-index">01 / GENERAL</span></div>
            <div className="experience-card-art general-art" aria-hidden="true">
              <span className="experience-art-orbit" /><span className="experience-art-dot dot-a" /><span className="experience-art-dot dot-b" /><span className="experience-art-dot dot-c" />
              <span className="experience-art-glyph">✳</span>
            </div>
            <h3>Siva-AI</h3>
            <h4>Your general AI assistant</h4>
            <p>Ask questions, explore ideas, learn concepts, write, code, and get AI-powered assistance in one place.</p>
            <button className="landing-text-link" type="button" onClick={() => onStart('chat')}>Try Siva-AI <ArrowRight size={16} /></button>
          </article>
          <article className="landing-experience-card interview-card">
            <div className="experience-card-top"><span className="experience-icon pink"><BriefcaseBusiness size={20} /></span><span className="experience-index">02 / INTERVIEW</span></div>
            <div className="experience-card-art interview-art" aria-hidden="true">
              <span className="interview-art-line" /><span className="interview-art-circle"><MessageSquareText size={26} /></span><span className="interview-art-stars">✳</span>
              <span className="interview-art-chip chip-one">Practice</span><span className="interview-art-chip chip-two">Improve</span>
            </div>
            <h3>Interview Mode</h3>
            <h4>Prepare for your next interview</h4>
            <p>Practice interview questions, improve your answers, and prepare for real-world interviews with AI.</p>
            <button className="landing-text-link pink-link" type="button" onClick={() => onStart('interview')}>Start Interview <ArrowRight size={16} /></button>
          </article>
        </div>
      </div>
    </section>
  )
}

function FeaturesSection() {
  return (
    <section className="landing-section landing-features" id="features">
      <div className="landing-container">
        <SectionHeading eyebrow="Thoughtfully equipped" title="Everything You Need in One AI" detail="A helpful set of tools for the way you think, learn, and prepare." align="center" />
        <div className="landing-feature-grid">
          {features.map(({ Icon, title, detail }, index) => (
            <article className="landing-feature-card" key={title}>
              <span className={`landing-feature-icon feature-tone-${index % 3}`}><Icon size={19} /></span>
              <h3>{title}</h3>
              <p>{detail}</p>
              <span className="feature-card-index">0{index + 1}</span>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}

function BeforeAfterSection() {
  return (
    <section className="landing-section landing-before-after" id="how-it-works">
      <div className="landing-container">
        <SectionHeading eyebrow="A clearer way forward" title="From Preparation to Confidence" detail="Bring your questions together, find a starting point, and keep moving forward." />
        <div className="landing-journey">
          <article className="journey-card journey-before">
            <span className="journey-label">Before</span>
            <h3>Scattered thoughts.<br />Unclear next steps.</h3>
            <ul><li>Searching everywhere</li><li>Unstructured preparation</li><li>Interview uncertainty</li></ul>
          </article>
          <div className="journey-connector" aria-hidden="true"><ArrowRight size={19} /></div>
          <article className="journey-card journey-with">
            <span className="journey-label">With Siva-AI</span>
            <h3>A thoughtful partner<br />for the work ahead.</h3>
            <ul><li>AI assistance</li><li>Structured preparation</li><li>Personal conversations</li></ul>
          </article>
          <div className="journey-connector" aria-hidden="true"><ArrowRight size={19} /></div>
          <article className="journey-card journey-after">
            <span className="journey-label">After</span>
            <h3>Small steps.<br />Real momentum.</h3>
            <ul><li>Learn</li><li>Practice</li><li>Prepare &amp; improve</li></ul>
          </article>
        </div>
      </div>
    </section>
  )
}

function InterviewPreview() {
  return (
    <div className="interview-preview" aria-label="Preview of a live Siva AI interview">
      <div className="interview-preview-heading">
        <span><i /> LIVE INTERVIEW PREVIEW</span>
        <span>VOICE + VIDEO</span>
      </div>
      <div className="interview-preview-stage">
        <article className="interview-preview-person preview-siva">
          <div className="interview-preview-avatar">🔱<i /></div>
          <span className="interview-preview-name">Siva AI</span>
          <span className="interview-preview-caption"><i /> Speaking</span>
        </article>
        <span className="interview-preview-connection" aria-hidden="true"><AudioLines size={17} /></span>
        <article className="interview-preview-person preview-candidate">
          <div className="interview-preview-avatar"><UserRound size={28} /><i /></div>
          <span className="interview-preview-name">You</span>
          <span className="interview-preview-caption"><i /> Listening</span>
        </article>
      </div>
      <div className="interview-preview-message">
        <span>“Tell me about a project you’re proud of.”</span>
        <div className="interview-preview-wave" aria-hidden="true">
          {Array.from({ length: 19 }, (_, index) => <i key={index} />)}
        </div>
      </div>
      <div className="interview-preview-footer"><span><i /> Siva is speaking</span><span>Question 01</span></div>
    </div>
  )
}

function InterviewSection({ onStart }) {
  return (
    <section className="landing-section landing-interview" id="interview">
      <div className="landing-container interview-showcase">
        <div className="interview-showcase-copy">
          <span className="landing-eyebrow">Meet your AI interviewer</span>
          <h2>Practice interviews<br /><em>with Siva AI</em></h2>
          <p>Talk naturally with an AI interviewer and practise real interview conversations. Get comfortable answering questions, one turn at a time.</p>
          <button className="landing-button primary" type="button" onClick={() => onStart('interview')}>Start Interview <ArrowRight size={16} /></button>
          <div className="interview-showcase-benefits"><span><i /> Voice-led practice</span><span><i /> Resume any time</span></div>
        </div>
        <InterviewPreview />
      </div>
    </section>
  )
}

function DemoSection() {
  return (
    <section className="landing-section landing-demo">
      <div className="landing-container">
        <SectionHeading eyebrow="A glimpse of what's possible" title="See Siva-AI in Action" detail="A sample conversation, shaped around a question you might ask." align="center" />
        <div className="demo-window">
          <div className="demo-window-bar"><div className="demo-dots"><i /><i /><i /></div><span>Conversation preview</span><span className="demo-window-mark">🔱</span></div>
          <div className="demo-conversation">
            <div className="demo-user"><span className="demo-avatar user-avatar"><UserRound size={15} /></span><div><small>You</small><p>Explain binary search in a simple way for an interview.</p></div></div>
            <div className="demo-assistant">
              <span className="demo-avatar assistant-avatar">🔱</span>
              <div className="demo-answer"><small>Siva-AI <span>· Sample response</span></small>
                <p>Binary search is a way to find an item in a <strong>sorted</strong> list by repeatedly cutting the search area in half.</p>
                <ol><li>Look at the middle item.</li><li>If it matches, you’re done.</li><li>If your target is smaller or larger, keep only that half and repeat.</li></ol>
                <div className="demo-code"><span>Time complexity</span><code>O(log n)</code><span>Space complexity</span><code>O(1)</code></div>
                <p className="demo-summary"><Sparkles size={14} /> In an interview, mention that the input must be sorted.</p>
              </div>
            </div>
          </div>
          <div className="demo-window-footer"><span><span className="demo-online-dot" /> A preview only — ask your own question above</span><ArrowDown size={15} /></div>
        </div>
      </div>
    </section>
  )
}

function PrivacySection() {
  return (
    <section className="landing-section landing-privacy">
      <div className="landing-container privacy-panel">
        <div className="privacy-copy">
          <span className="landing-eyebrow">Your space, your conversations</span>
          <h2>Your AI. Your Conversations.<br /><em>Your Data.</em></h2>
          <p>Account-based features help keep saved conversations and memory connected to your Siva-AI account.</p>
          <a className="landing-text-link" href="/sign-up">Create your account <ArrowRight size={16} /></a>
        </div>
        <div className="privacy-items">
          <div><span><LockKeyhole size={17} /></span><strong>Account-based access</strong><Check size={16} /></div>
          <div><span><Database size={17} /></span><strong>Personal chat history</strong><Check size={16} /></div>
          <div><span><Brain size={17} /></span><strong>Personal memory</strong><Check size={16} /></div>
          <div><span><UserRound size={17} /></span><strong>User-specific data</strong><Check size={16} /></div>
          <div><span><ShieldCheck size={17} /></span><strong>Separate conversations</strong><Check size={16} /></div>
        </div>
      </div>
    </section>
  )
}

function WhySivaSection() {
  return (
    <section className="landing-section landing-why">
      <div className="landing-container">
        <SectionHeading eyebrow="The experience, by design" title="Why Siva-AI?" detail="A thoughtful space for everyday questions and interview preparation." align="center" />
        <div className="why-siva-grid">
          {productValues.map(({ Icon, title, detail }) => (
            <article className="why-siva-card" key={title}>
              <span className="why-siva-icon"><Icon size={18} /></span>
              <h3>{title}</h3>
              <p>{detail}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}

function FreeSection({ onStart }) {
  const features = [
    'AI conversations',
    'Chat history',
    'Personal memory',
    'Interview preparation',
    'AI assistance',
    'Core features',
  ]

  return (
    <section className="landing-section landing-pricing" id="pricing">
      <div className="landing-container">
        <SectionHeading eyebrow="Straightforward pricing" title="More room to focus." detail="Compare a generic monthly reference with the Siva-AI experience." align="center" />
        <div className="pricing-cards">
          <article className="pricing-card pricing-reference">
            <span className="pricing-plan-label">OTHER AI ASSISTANTS</span>
            <p className="pricing-price">
  <strong>
    <span className="currency">₹</span>
    <span className="old-price">399</span>
  </strong>
  <span>/ month</span>
</p>
            <p className="pricing-plan-note">Generic reference price. Plans and features vary by provider.</p>
          </article>
          <article className="pricing-card pricing-siva">
            <span className="pricing-plan-label">SIVA-AI</span>
            <p className="pricing-price"><strong>₹0</strong><span>/ month</span></p>
            <p className="pricing-plan-note"><strong>Everything Free</strong></p>
            <button className="landing-button primary" type="button" onClick={() => onStart('chat')}>Start using Siva-AI <ArrowRight size={16} /></button>
          </article>
        </div>
        <div className="pricing-feature-table" role="table" aria-label="Feature comparison">
          <div className="pricing-feature-row pricing-feature-head" role="row">
            <span role="columnheader">Included features</span>
            <span role="columnheader">Other AI assistants</span>
            <span role="columnheader">Siva-AI</span>
          </div>
          {features.map((feature) => (
            <div className="pricing-feature-row" role="row" key={feature}>
              <span role="cell">{feature}</span>
              <span className="pricing-varies" role="cell">Varies by plan</span>
              <span className="pricing-included" role="cell"><Check size={15} /> Included</span>
            </div>
          ))}
        </div>
        <p className="pricing-disclaimer">₹399 is an illustrative reference only, not a quoted price from any specific competitor. Chat history and personal memory require an account.</p>
      </div>
    </section>
  )
}

function FinalCTA({ onStart }) {
  return (
    <section className="landing-container landing-final-cta">
      <div className="final-cta-panel">
        <span className="landing-eyebrow">Your next step starts here</span>
        <h2>Ready to meet<br />your AI assistant?</h2>
        <p>Learn. Practice. Build. Prepare.</p>
        <div className="final-cta-actions">
          <button className="landing-button primary" type="button" onClick={() => onStart('chat')}>Start with Siva-AI <ArrowRight size={16} /></button>
          <button className="landing-button secondary" type="button" onClick={() => onStart('interview')}>Start Interview <ArrowRight size={16} /></button>
        </div>
        <span className="final-cta-orbit cta-orbit-one" /><span className="final-cta-orbit cta-orbit-two" />
      </div>
    </section>
  )
}

function LandingFooter() {
  const [visitorCount, setVisitorCount] = useState(null)
  const visitorSessionIdRef = useRef(null)
  const visitorCountLabel = visitorCount === null
    ? `${VISITOR_COUNT_FALLBACK.toLocaleString()}+`
    : visitorCount.toLocaleString()

  useEffect(() => {
    let cancelled = false
    if (visitorSessionIdRef.current === null) {
      visitorSessionIdRef.current = createVisitorSessionId()
    }

    fetch(`${LANDING_API_BASE}/visitors/visit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ session_id: visitorSessionIdRef.current }),
    })
      .then((response) => {
        if (!response.ok) throw new Error(`Visitor count request failed (${response.status}).`)
        return response.json()
      })
      .then(({ count }) => {
        if (!Number.isSafeInteger(count) || count < 0) {
          throw new Error('Visitor count response was invalid.')
        }
        if (!cancelled) setVisitorCount(count)
      })
      .catch((error) => {
        console.warn('Unable to load landing-page visitor count:', error)
      })

    return () => {
      cancelled = true
    }
  }, [])

  return (
    <footer className="landing-footer">
      <div className="landing-container landing-footer-main">
        <div className="landing-footer-brand"><BrandMark /><p>AI assistance for learning, coding<br />and interview preparation.</p></div>
        <div className="landing-footer-links"><strong>Explore</strong><a href="#home">Home</a><a href="#features">Features</a><a href="#interview">Interview Mode</a><a href="#how-it-works">How it works</a></div>
        <div className="landing-footer-links"><strong>Your account</strong><a href="/sign-in">Log in</a><a href="/sign-up">Sign up</a><a href="https://github.com/sachinydv0002" target="_blank" rel="noreferrer"><Code2 size={14} /> GitHub <ArrowRight size={12} /></a></div>
        <a className="landing-back-top" href="#home" aria-label="Back to top"><ChevronDown size={17} /></a>
      </div>
      <div className="landing-container landing-footer-bottom"><span>© {new Date().getFullYear()} Siva-AI</span><span className="landing-visitor-count" role="status" title={visitorCount === null ? 'Live visitor count is unavailable; showing the starting baseline.' : 'Unique landing-page sessions counted by Siva AI.'}>👥 {visitorCountLabel} visitors</span><span>Made for curious minds.</span><span>Built with care <span className="footer-heart">♥</span></span></div>
    </footer>
  )
}

export default function LandingPage({
  onStart,
  onSend,
  attachments,
  onAttachmentsChange,
  isLoaded,
  isSignedIn,
  user,
  accountDisplayName,
  accountMenuOpen,
  onToggleAccountMenu,
  onCloseAccountMenu,
  onOpenAccount,
  onOpenSavedMemory,
  onOpenSettings,
  onSignOut,
  onRecentChats,
}) {
  const composerTextareaRef = useRef(null)
  const focusComposerFromPage = (event) => {
    if (window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0) return
    if (event.target.closest?.('button, a, input, textarea, select, summary, [role], [tabindex], article, header, nav, .landing-account-popover')) {
      return
    }
    composerTextareaRef.current?.focus({ preventScroll: true })
  }

  return (
    <div className="siva-landing" id="home" onClick={focusComposerFromPage}>
      <div className="landing-ambient landing-ambient-one" aria-hidden="true" />
      <div className="landing-ambient landing-ambient-two" aria-hidden="true" />
      <LandingNavbar
        onStart={onStart}
        isLoaded={isLoaded}
        isSignedIn={isSignedIn}
        user={user}
        accountDisplayName={accountDisplayName}
        accountMenuOpen={accountMenuOpen}
        onToggleAccountMenu={onToggleAccountMenu}
        onCloseAccountMenu={onCloseAccountMenu}
        onOpenAccount={onOpenAccount}
        onOpenSavedMemory={onOpenSavedMemory}
        onOpenSettings={onOpenSettings}
        onSignOut={onSignOut}
        onRecentChats={onRecentChats}
      />
      <main>
        <HeroSection
          onStart={onStart}
          onSend={onSend}
          attachments={attachments}
          onAttachmentsChange={onAttachmentsChange}
          textareaRef={composerTextareaRef}
        />
        <HighlightsSection />
        <ExperienceCards onStart={onStart} />
        <FeaturesSection />
        <BeforeAfterSection />
        <InterviewSection onStart={onStart} />
        <DemoSection />
        <PrivacySection />
        <WhySivaSection />
        <FreeSection onStart={onStart} />
        <FinalCTA onStart={onStart} />
      </main>
      <LandingFooter />
    </div>
  )
}

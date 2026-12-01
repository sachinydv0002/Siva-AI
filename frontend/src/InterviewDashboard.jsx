import './InterviewDashboard.css'
import { ArrowRight, Award, CheckCircle2, Clock3, LockKeyhole, MessageSquareText, SkipForward, Target, TrendingUp } from 'lucide-react'

const GUEST_CLAIM_TOKEN_PREFIX = 'siva-ai-interview-claim-v1:'

function formatDuration(seconds = 0) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0))
  const minutes = Math.floor(total / 60)
  const remainingSeconds = total % 60
  return minutes ? `${minutes}m ${remainingSeconds}s` : `${remainingSeconds}s`
}

function formatDate(value) {
  if (!value) return 'Date unavailable'
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? 'Date unavailable'
    : date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

function ScoreRing({ score }) {
  const normalizedScore = Math.max(0, Math.min(100, Number(score) || 0))
  const circumference = 2 * Math.PI * 42
  return (
    <div className="interview-score-ring" role="img" aria-label={`Overall score: ${normalizedScore} out of 100`}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle className="interview-score-track" cx="50" cy="50" r="42" />
        <circle
          className="interview-score-progress"
          cx="50"
          cy="50"
          r="42"
          strokeDasharray={`${circumference * normalizedScore / 100} ${circumference}`}
        />
      </svg>
      <strong>{normalizedScore}<small>/100</small></strong>
    </div>
  )
}

function ScoreList({ title, items, className = '' }) {
  if (!items?.length) return null
  return (
    <section className={`interview-dashboard-card ${className}`}>
      <h3>{title}</h3>
      <ul>{items.map((item, index) => <li key={`${title}-${index}`}>{item}</li>)}</ul>
    </section>
  )
}

export default function InterviewDashboard({
  report,
  history = [],
  historyLoading = false,
  notice = '',
  claimToken = '',
  onSelectReport,
  onBack,
  onOpenHistory,
}) {
  if (!report) {
    return (
      <section className="interview-dashboard interview-history" aria-label="Interview history">
        <div className="interview-dashboard-heading">
          <div><span className="interview-eyebrow">YOUR PROGRESS</span><h2>Interview history</h2></div>
          <button type="button" className="interview-back-button" onClick={onBack}>Back to interview</button>
        </div>
        {notice && <p className="interview-dashboard-notice" role="status">{notice}</p>}
        {historyLoading ? <p role="status">Loading your saved interviews…</p> : history.length ? (
          <div className="interview-history-list">
            {history.map((item) => (
              <button type="button" className="interview-history-item" key={item.id} onClick={() => onSelectReport?.(item)}>
                <span><strong>{item.role || 'Interview'}</strong><small>{formatDate(item.created_at)}</small></span>
                <span><strong>{item.overall_score ?? 0}%</strong><small>{formatDuration(item.duration_seconds)}</small></span>
              </button>
            ))}
          </div>
        ) : <p>No completed interviews yet. Your reports will appear here.</p>}
      </section>
    )
  }

  if (report.locked) {
    function beginSignIn(event) {
      event.preventDefault()
      let returnPath = report.id ? `/interview/${encodeURIComponent(report.id)}` : '/interview'
      if (report.id) {
        try {
          const storedToken = window.sessionStorage.getItem(`${GUEST_CLAIM_TOKEN_PREFIX}${report.id}`)
          const handoffToken = claimToken || storedToken
          if (handoffToken) returnPath += `?claim_state=${encodeURIComponent(handoffToken)}`
        } catch (error) {
          console.error('Unable to prepare the secure interview sign-in handoff:', error)
        }
      }
      window.location.assign(`/sign-in?redirect_url=${encodeURIComponent(returnPath)}`)
    }

    const lockedSections = [
      ['Technical performance', 'interview-locked-technical'],
      ['Communication performance', 'interview-locked-communication'],
      ['Strengths', 'interview-locked-strengths'],
      ['Areas to improve', 'interview-locked-improvements'],
      ['Question-by-question analysis', 'interview-locked-questions'],
      ['Better answers & missed concepts', 'interview-locked-answers'],
      ['Hiring readiness', 'interview-locked-readiness'],
      ['Improvement plan & next steps', 'interview-locked-plan'],
      ['Final summary', 'interview-locked-summary'],
    ]
    return (
      <section className="interview-dashboard interview-locked" aria-label="Locked interview performance dashboard">
        <div className="interview-dashboard-heading">
          <div>
            <span className="interview-eyebrow">INTERVIEW COMPLETE</span>
            <h2>Interview Performance</h2>
            <p className="interview-dashboard-meta">{report.role || 'Interview'} · {formatDate(report.created_at)} · {formatDuration(report.duration_seconds)}</p>
          </div>
          <button type="button" className="interview-back-button" onClick={onBack}>Back to interview</button>
        </div>

        <div className="interview-dashboard-overview interview-locked-overview">
          <article className="interview-dashboard-card interview-overall-card interview-locked-score">
            <div className="interview-locked-ring" aria-hidden="true"><i /></div>
            <div className="interview-overall-copy">
              <span className="interview-eyebrow">OVERALL SCORE</span>
              <div className="interview-locked-skeleton" aria-hidden="true"><i /></div>
            </div>
          </article>
          <div className="interview-dashboard-stat-grid">
            <article className="interview-dashboard-card"><span><Award size={14} /> Rating</span><div className="interview-locked-skeleton" aria-hidden="true"><i /></div></article>
            <article className="interview-dashboard-card"><span><Clock3 size={14} /> Duration</span><strong>{formatDuration(report.duration_seconds)}</strong></article>
            <article className="interview-dashboard-card"><span><MessageSquareText size={14} /> Questions</span><div className="interview-locked-skeleton" aria-hidden="true"><i /></div></article>
            <article className="interview-dashboard-card"><span><CheckCircle2 size={14} /> Answered</span><div className="interview-locked-skeleton" aria-hidden="true"><i /></div></article>
            <article className="interview-dashboard-card"><span><SkipForward size={14} /> Skipped</span><div className="interview-locked-skeleton" aria-hidden="true"><i /></div></article>
          </div>
        </div>

        <div className="interview-lock-overlay">
            <span className="interview-lock-icon"><LockKeyhole size={21} /></span>
            <h3>Sign in to view your complete interview results</h3>
            <p>Your personalized scores, feedback, and question analysis are ready when you sign in.</p>
            <a className="interview-sign-in-button" href="/sign-in" onClick={beginSignIn}>
              Sign In to View Results <ArrowRight size={16} />
            </a>
        </div>

        <div className="interview-locked-grid">
          {lockedSections.map(([title, variant]) => (
            <article className={`interview-dashboard-card ${variant}`} key={title}>
              <h3>{title}</h3>
              <div className="interview-locked-skeleton" aria-hidden="true">
                <i /><i /><i />
              </div>
            </article>
          ))}
        </div>
      </section>
    )
  }

  const communication = report.communication || {}
  const questionAnalysis = report.question_analysis || []
  const answeredCount = questionAnalysis.filter((item) => item.answer?.trim()).length
  const skippedCount = Math.max(0, questionAnalysis.length - answeredCount)
  const communicationScores = [
    ['Clarity', communication.clarity],
    ['Conciseness', communication.conciseness],
    ['Confidence', communication.confidence],
    ['Explanation quality', communication.explanation_quality],
    ['Professional communication', communication.professional_communication],
  ]

  return (
    <section className="interview-dashboard" aria-label="Interview performance dashboard">
      <div className="interview-dashboard-heading">
        <div>
          <span className="interview-eyebrow">INTERVIEW COMPLETE</span>
          <h2>Interview Performance</h2>
          <p className="interview-dashboard-meta">{report.role || 'Interview'} · {formatDate(report.created_at)}</p>
        </div>
        <div className="interview-dashboard-actions">
          {onOpenHistory && <button type="button" className="interview-back-button" onClick={onOpenHistory}>Interview history</button>}
          <button type="button" className="interview-back-button" onClick={onBack}>Back to interview</button>
        </div>
        {notice && <p className="interview-dashboard-notice" role="status">{notice}</p>}
      </div>

      <div className="interview-dashboard-overview">
        <article className="interview-dashboard-card interview-overall-card">
          <ScoreRing score={report.overall_score} />
          <div className="interview-overall-copy">
            <span className="interview-eyebrow">OVERALL SCORE</span>
            <h3><Award size={19} /> {report.rating}</h3>
            <p><Target size={14} /> {report.hiring_readiness}</p>
          </div>
        </article>
        <div className="interview-dashboard-stat-grid">
          <article className="interview-dashboard-card"><span><Clock3 size={14} /> Duration</span><strong>{formatDuration(report.duration_seconds)}</strong></article>
          <article className="interview-dashboard-card"><span><MessageSquareText size={14} /> Questions</span><strong>{questionAnalysis.length}</strong></article>
          <article className="interview-dashboard-card"><span><CheckCircle2 size={14} /> Answered</span><strong>{answeredCount}</strong></article>
          <article className="interview-dashboard-card"><span><SkipForward size={14} /> Skipped</span><strong>{skippedCount}</strong></article>
        </div>
      </div>

      <div className="interview-dashboard-grid">
        <ScoreList title="Strengths" items={report.strengths} className="interview-strengths-card" />
        <ScoreList title="Areas to improve" items={report.areas_to_improve} className="interview-improvements-card" />

        <section className="interview-dashboard-card">
          <h3><TrendingUp size={17} /> Technical performance</h3>
          {report.technical_scores?.length ? (
            <div className="interview-skill-list">
              {report.technical_scores.map((skill) => (
                <div className="interview-skill-row" key={skill.category}>
                  <div><span>{skill.category}</span><strong>{skill.score}%</strong></div>
                  <progress value={skill.score} max="100" aria-label={`${skill.category}: ${skill.score} percent`} />
                  {skill.evidence && <small>{skill.evidence}</small>}
                </div>
              ))}
            </div>
          ) : <p>No technical categories were available for this interview.</p>}
        </section>

        <section className="interview-dashboard-card">
          <h3><MessageSquareText size={17} /> Communication</h3>
          <div className="interview-skill-list">
            {communicationScores.map(([label, score]) => (
              <div className="interview-skill-row" key={label}>
                <div><span>{label}</span><strong>{Number(score) || 0}%</strong></div>
                <progress value={Number(score) || 0} max="100" aria-label={`${label}: ${Number(score) || 0} percent`} />
              </div>
            ))}
          </div>
        </section>

        <section className="interview-dashboard-card interview-summary-card">
          <h3>Interview summary</h3>
          <p>{report.summary}</p>
        </section>

        <ScoreList title="Your improvement plan" items={report.next_steps} className="interview-next-steps-card" />
      </div>

      <section className="interview-dashboard-card interview-answer-analysis">
        <h3>Question-by-question analysis</h3>
        {questionAnalysis.length ? questionAnalysis.map((item, index) => (
          <article className="interview-answer-card" key={`${index}-${item.question}`}>
            <div className="interview-answer-heading"><h4>{index + 1}. {item.question}</h4><strong>{item.score}/100</strong></div>
            <h5>Candidate answer</h5><p>{item.answer || 'No answer recorded.'}</p>
            <div className="interview-answer-feedback">
              {item.strengths?.length > 0 && <div><h5>What went well</h5><ul>{item.strengths.map((text, i) => <li key={i}>{text}</li>)}</ul></div>}
              {item.improvements?.length > 0 && <div><h5>What to improve</h5><ul>{item.improvements.map((text, i) => <li key={i}>{text}</li>)}</ul></div>}
              {item.missed_concepts?.length > 0 && <div><h5>Key concepts to revisit</h5><ul>{item.missed_concepts.map((text, i) => <li key={i}>{text}</li>)}</ul></div>}
            </div>
            {item.suggested_answer && <details><summary>Better answer</summary><p>{item.suggested_answer}</p></details>}
          </article>
        )) : <p>No interview questions were available to analyze.</p>}
      </section>
    </section>
  )
}

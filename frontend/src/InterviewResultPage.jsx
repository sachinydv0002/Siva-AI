import { useEffect, useState } from 'react'
import { useAuth } from '@clerk/react'
import InterviewDashboard from './InterviewDashboard.jsx'

const API_BASE = `${import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000'}/api`
const GUEST_CLAIM_TOKEN_PREFIX = 'siva-ai-interview-claim-v1:'

function readGuestClaimToken(interviewId) {
  try {
    return window.sessionStorage.getItem(`${GUEST_CLAIM_TOKEN_PREFIX}${interviewId}`)
  } catch (error) {
    console.error('Unable to read the secure interview claim token from this browser session:', error)
    return null
  }
}

function clearGuestClaimToken(interviewId) {
  try {
    window.sessionStorage.removeItem(`${GUEST_CLAIM_TOKEN_PREFIX}${interviewId}`)
  } catch (error) {
    console.error('Unable to clear the secure interview claim token from this browser session:', error)
  }
}

export default function InterviewResultPage({ interviewId, onBack }) {
  const { getToken, isLoaded, isSignedIn } = useAuth()
  const [report, setReport] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!isLoaded) return undefined

    let active = true
    async function loadReport() {
      setLoading(true)
      setError('')
      setReport(null)
      try {
        const headers = {}
        const claimToken = readGuestClaimToken(interviewId)
        if (claimToken) headers['X-Interview-Claim-Token'] = claimToken
        if (isSignedIn) {
          const token = await getToken()
          if (!token) throw new Error('Your sign-in session could not be verified. Please sign in again.')
          headers.Authorization = `Bearer ${token}`

          const claimResponse = await fetch(`${API_BASE}/interviews/${encodeURIComponent(interviewId)}/claim`, {
            method: 'POST',
            credentials: 'include',
            headers,
          })
          if (!claimResponse.ok) {
            throw new Error('This interview result could not be claimed. Its secure guest access may have expired.')
          }
          clearGuestClaimToken(interviewId)
        }

        const resultResponse = await fetch(
          `${API_BASE}/interviews/${encodeURIComponent(interviewId)}${isSignedIn ? '' : '/preview'}`,
          { credentials: 'include', headers },
        )
        if (!resultResponse.ok) {
          throw new Error(isSignedIn
            ? 'This interview result is unavailable or does not belong to your account.'
            : 'This locked interview preview is no longer available in this browser.')
        }
        const result = await resultResponse.json()
        if (active) setReport(result)
      } catch (loadError) {
        console.error('Unable to load interview result:', loadError)
        if (active) setError(loadError.message || 'Interview results could not be loaded.')
      } finally {
        if (active) setLoading(false)
      }
    }

    loadReport()
    return () => { active = false }
  }, [getToken, interviewId, isLoaded, isSignedIn])

  if (loading) {
    return (
      <section className="interview-dashboard interview-result-status" aria-label="Interview result">
        <h2>Interview Performance</h2>
        <p role="status">Loading your interview results…</p>
      </section>
    )
  }

  if (error || !report) {
    return (
      <section className="interview-dashboard interview-result-status" aria-label="Interview result">
        <h2>Interview Performance</h2>
        <p role="alert">{error || 'Interview results could not be loaded.'}</p>
        <button type="button" className="interview-back-button" onClick={onBack}>Back to interview</button>
      </section>
    )
  }

  return <InterviewDashboard report={report} onBack={onBack} />
}

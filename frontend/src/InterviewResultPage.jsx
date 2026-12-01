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

function takeClaimHandoff(interviewId) {
  const key = `${GUEST_CLAIM_TOKEN_PREFIX}${interviewId}`
  const currentUrl = new URL(window.location.href)
  const urlToken = currentUrl.searchParams.get('claim_state')
  const stateToken = window.history.state?.interviewClaimToken
  const handoffToken = urlToken || stateToken
  if (urlToken) {
    currentUrl.searchParams.delete('claim_state')
    window.history.replaceState(
      {
        ...(window.history.state || {}),
        ...(handoffToken ? { interviewClaimToken: handoffToken } : {}),
      },
      '',
      `${currentUrl.pathname}${currentUrl.search}${currentUrl.hash}`,
    )
  }
  if (typeof handoffToken === 'string' && /^[A-Za-z0-9_-]{43}$/.test(handoffToken)) {
    try {
      window.sessionStorage.setItem(key, handoffToken)
    } catch (error) {
      console.error('Unable to retain the secure interview handoff in this browser session:', error)
    }
    return handoffToken
  }
  if (urlToken || stateToken) return null
  return readGuestClaimToken(interviewId)
}

function clearHistoryClaimToken() {
  const state = window.history.state
  if (state && typeof state === 'object' && 'interviewClaimToken' in state) {
    const nextState = { ...state }
    delete nextState.interviewClaimToken
    window.history.replaceState(
      Object.keys(nextState).length ? nextState : null,
      '',
      window.location.href,
    )
  }
}

async function getSafeResponseMessage(response) {
  try {
    const body = await response.json()
    if (typeof body.detail === 'string') return body.detail
    if (body.detail && typeof body.detail.message === 'string') return body.detail.message
  } catch {
    return ''
  }
  return ''
}

export default function InterviewResultPage({ interviewId, onBack }) {
  const { getToken, isLoaded, isSignedIn } = useAuth()
  const [report, setReport] = useState(null)
  const [claimToken, setClaimToken] = useState(null)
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
        const handoffToken = takeClaimHandoff(interviewId)
        if (handoffToken) {
          setClaimToken(handoffToken)
          headers['X-Interview-Claim-Token'] = handoffToken
        }
        console.debug('Interview claim handoff state', {
          reportId: interviewId,
          credentialPresent: Boolean(handoffToken),
          authenticated: Boolean(isSignedIn),
        })
        if (isSignedIn) {
          const token = await getToken()
          if (!token) throw new Error('Your sign-in session could not be verified. Please sign in again.')
          headers.Authorization = `Bearer ${token}`

          const claimResponse = await fetch(`${API_BASE}/interviews/${encodeURIComponent(interviewId)}/claim`, {
            method: 'POST',
            credentials: 'include',
            headers,
          })
          console.info('Interview claim response', {
            reportId: interviewId,
            status: claimResponse.status,
          })
          if (!claimResponse.ok) {
            const message = await getSafeResponseMessage(claimResponse)
            if ([404, 409, 410].includes(claimResponse.status)) {
              clearGuestClaimToken(interviewId)
              clearHistoryClaimToken()
              setClaimToken(null)
            }
            throw new Error(message || `Interview claim failed (HTTP ${claimResponse.status}).`)
          }
          clearGuestClaimToken(interviewId)
          clearHistoryClaimToken()
          setClaimToken(null)
          delete headers['X-Interview-Claim-Token']
        }

        const resultResponse = await fetch(
          `${API_BASE}/interviews/${encodeURIComponent(interviewId)}${isSignedIn ? '' : '/preview'}`,
          { credentials: 'include', headers },
        )
        if (isSignedIn) {
          console.info('Authenticated interview result response', {
            reportId: interviewId,
            status: resultResponse.status,
          })
        }
        if (!resultResponse.ok) {
          const message = await getSafeResponseMessage(resultResponse)
          throw new Error(message || (isSignedIn
            ? `This interview result is unavailable or access was denied (HTTP ${resultResponse.status}).`
            : `This locked interview preview is unavailable (HTTP ${resultResponse.status}).`))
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

  return <InterviewDashboard report={report} claimToken={claimToken} onBack={onBack} />
}

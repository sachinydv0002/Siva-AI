import { useRef, useState } from 'react'
import { Bug, Lightbulb, MessageCircle, Sparkles } from 'lucide-react'
import './FeedbackForm.css'

const API_BASE = `${import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000'}/api`

const feedbackTypes = [
  { value: 'general', label: 'General' },
  { value: 'bug', label: 'Bug' },
  { value: 'feature', label: 'Feature' },
  { value: 'interview', label: 'Interview' },
  { value: 'other', label: 'Other' },
]

const initialForm = {
  name: '',
  email: '',
  type: 'general',
  rating: '',
  message: '',
}

export default function FeedbackForm({ apiBase = API_BASE }) {
  const [form, setForm] = useState(initialForm)
  const [status, setStatus] = useState('idle')
  const [errorMessage, setErrorMessage] = useState('')
  const submittingRef = useRef(false)

  function updateField(event) {
    const { name, value } = event.target
    setForm((current) => ({ ...current, [name]: value }))
    if (status === 'error') setStatus('idle')
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (submittingRef.current) return
    if (!form.message.trim()) {
      setErrorMessage('Please enter feedback before submitting.')
      setStatus('error')
      return
    }
    if (!form.rating) {
      setErrorMessage('Please choose a rating before submitting.')
      setStatus('error')
      return
    }

    submittingRef.current = true
    setStatus('submitting')
    setErrorMessage('')

    try {
      const response = await fetch(`${apiBase.replace(/\/$/, '')}/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, message: form.message.trim(), rating: Number(form.rating) }),
      })

      if (!response.ok) throw new Error('Feedback could not be sent. Please try again.')

      setForm(initialForm)
      setStatus('success')
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Something went wrong. Please try again.')
      setStatus('error')
    } finally {
      submittingRef.current = false
    }
  }

  return (
    <section className="feedback-contact" aria-labelledby="feedback-contact-title">
      <div className="feedback-intro">
        <span className="feedback-brand-mark" aria-hidden="true">🔱</span>
        <span className="feedback-form-eyebrow">Your voice matters</span>
        <h2 id="feedback-contact-title">We’d love to hear from you.</h2>
        <p>Your feedback helps us improve Siva AI and make learning and interview preparation better.</p>
        <ul className="feedback-feature-list">
          <li><Bug size={16} aria-hidden="true" /> Report a bug</li>
          <li><Lightbulb size={16} aria-hidden="true" /> Suggest a feature</li>
          <li><MessageCircle size={16} aria-hidden="true" /> Share your experience</li>
          <li><Sparkles size={16} aria-hidden="true" /> Tell us what we can improve</li>
        </ul>
        <span className="feedback-supporting-note">Built for students, by learners.</span>
      </div>

      <div className="feedback-form">
        <div className="feedback-form-heading">
          <span className="feedback-form-eyebrow">Send a note</span>
          <h3>Share your feedback</h3>
          <p>We read every message. Please don’t include sensitive information.</p>
        </div>

        {status === 'success' ? (
          <div className="feedback-form-notice feedback-form-success" role="status">
            <strong>Thank you for your feedback!</strong>
            <span>Your response has been received.</span>
            <button type="button" onClick={() => setStatus('idle')}>Send another response</button>
          </div>
        ) : (
          <form className="feedback-form-fields" onSubmit={handleSubmit}>
          <div className="feedback-form-row">
            <label>
              Name <span className="feedback-form-optional">(optional)</span>
              <input
                autoComplete="name"
                maxLength={100}
                name="name"
                onChange={updateField}
                value={form.name}
              />
            </label>
            <label>
              Email <span className="feedback-form-optional">(optional)</span>
              <input
                autoComplete="email"
                maxLength={254}
                name="email"
                onChange={updateField}
                type="email"
                value={form.email}
              />
            </label>
          </div>

          <div className="feedback-form-row">
            <label>
              Feedback type
              <select name="type" onChange={updateField} value={form.type}>
                {feedbackTypes.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </label>

            <fieldset className="feedback-rating">
              <legend>Your rating</legend>
              <div className="feedback-rating-options">
                {[1, 2, 3, 4, 5].map((rating) => (
                  <label key={rating} title={`${rating} out of 5`}>
                    <input
                      checked={Number(form.rating) === rating}
                      name="rating"
                      onChange={updateField}
                      required
                      type="radio"
                      value={rating}
                    />
                    <span aria-hidden="true" className={Number(form.rating) >= rating ? 'is-selected' : ''}>★</span>
                    <span className="feedback-form-sr-only">{rating} out of 5</span>
                  </label>
                ))}
              </div>
            </fieldset>
          </div>

          <label>
            Message
            <textarea
              maxLength={5000}
              minLength={1}
              name="message"
              onChange={updateField}
              required
              rows={5}
              value={form.message}
            />
          </label>

          {status === 'error' && (
            <p className="feedback-form-notice feedback-form-error" role="alert">{errorMessage}</p>
          )}

          <div className="feedback-form-submit-row">
            <span className="feedback-form-privacy">Your feedback is stored privately.</span>
            <button disabled={status === 'submitting'} type="submit">
              {status === 'submitting' ? 'Sending…' : 'Send feedback'}
            </button>
          </div>
          <p aria-live="polite" className="feedback-form-sr-only">
            {status === 'submitting' ? 'Sending feedback.' : ''}
          </p>
          </form>
        )}
      </div>
    </section>
  )
}

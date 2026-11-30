import { useEffect, useRef, useState } from 'react'
import { Camera, FileText, Image as ImageIcon, Paperclip, X } from 'lucide-react'
import { createAttachmentPreview, formatAttachmentSize } from './attachmentUtils.js'
import './AttachmentPicker.css'

const MAX_FILES = 4
const MAX_FILE_SIZE = 10 * 1024 * 1024
const MAX_TOTAL_SIZE = 20 * 1024 * 1024
const ACCEPTED_EXTENSIONS = /\.(png|jpe?g|webp|bmp|pdf|docx?|txt|csv|xlsx?)$/i

function isSupportedFile(file) {
  return ACCEPTED_EXTENSIONS.test(file.name)
}

export default function AttachmentPicker({ attachments, onChange, disabled = false }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [error, setError] = useState('')
  const rootRef = useRef(null)
  const cameraInputRef = useRef(null)
  const photosInputRef = useRef(null)
  const filesInputRef = useRef(null)
  const previousAttachmentsRef = useRef(attachments)

  useEffect(() => {
    const activeIds = new Set(attachments.map((item) => item.id))
    for (const item of previousAttachmentsRef.current) {
      if (!activeIds.has(item.id) && item.previewUrl) {
        URL.revokeObjectURL(item.previewUrl)
      }
    }
    previousAttachmentsRef.current = attachments
  }, [attachments])

  useEffect(() => {
    if (!menuOpen) return undefined

    function dismissMenu(event) {
      if (event.type === 'keydown' && event.key === 'Escape') {
        setMenuOpen(false)
        return
      }
      if (event.type === 'pointerdown' && !rootRef.current?.contains(event.target)) {
        setMenuOpen(false)
      }
    }

    document.addEventListener('pointerdown', dismissMenu)
    document.addEventListener('keydown', dismissMenu)
    return () => {
      document.removeEventListener('pointerdown', dismissMenu)
      document.removeEventListener('keydown', dismissMenu)
    }
  }, [menuOpen])

  function selectFiles(event) {
    const selectedFiles = Array.from(event.target.files ?? [])
    event.target.value = ''
    setError('')
    if (!selectedFiles.length) return

    if (attachments.length + selectedFiles.length > MAX_FILES) {
      setError(`Choose up to ${MAX_FILES} attachments.`)
      setMenuOpen(true)
      return
    }

    if (selectedFiles.some((file) => !file.size)) {
      setError('That file is empty or could not be read.')
      setMenuOpen(true)
      return
    }

    if (selectedFiles.some((file) => !isSupportedFile(file))) {
      setError('Choose an image, PDF, DOC/DOCX, TXT, CSV, XLS, or XLSX file.')
      setMenuOpen(true)
      return
    }

    if (selectedFiles.some((file) => file.size > MAX_FILE_SIZE)) {
      setError('Each file must be 10 MB or smaller.')
      setMenuOpen(true)
      return
    }

    const combinedSize = attachments.reduce((total, item) => total + item.file.size, 0)
      + selectedFiles.reduce((total, file) => total + file.size, 0)
    if (combinedSize > MAX_TOTAL_SIZE) {
      setError('Attachments must total 20 MB or less.')
      setMenuOpen(true)
      return
    }

    const added = selectedFiles.map((file) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`
      return { id, file, previewUrl: createAttachmentPreview(file) }
    })
    onChange([...attachments, ...added])
    setMenuOpen(false)
  }

  function removeAttachment(id) {
    onChange(attachments.filter((item) => item.id !== id))
    setError('')
  }

  function openPicker(inputRef) {
    if (disabled) return
    setError('')
    setMenuOpen(false)
    inputRef.current?.click()
  }

  return (
    <div
      ref={rootRef}
      className={`attachment-picker ${attachments.length ? 'has-attachments' : ''}`}
    >
      <input
        ref={cameraInputRef}
        className="attachment-picker-input"
        type="file"
        accept="image/*"
        capture="environment"
        aria-label="Take a photo"
        onChange={selectFiles}
        onCancel={() => {
          setError('No photo was captured. Check camera permissions and try again.')
          setMenuOpen(true)
        }}
      />
      <input
        ref={photosInputRef}
        className="attachment-picker-input"
        type="file"
        accept="image/*"
        multiple
        aria-label="Choose photos"
        onChange={selectFiles}
      />
      <input
        ref={filesInputRef}
        className="attachment-picker-input"
        type="file"
        accept=".pdf,.doc,.docx,.txt,.csv,.xls,.xlsx,.png,.jpg,.jpeg,.webp,.bmp"
        multiple
        aria-label="Choose files"
        onChange={selectFiles}
      />

      <button
        type="button"
        className="attachment-picker-trigger"
        aria-label="Add attachments"
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        disabled={disabled}
        onClick={() => {
          setError('')
          setMenuOpen((open) => !open)
        }}
      >
        <Paperclip size={19} />
      </button>

      {attachments.length > 0 && (
        <div className="attachment-picker-previews" aria-label="Selected attachments">
          {attachments.map(({ id, file, previewUrl }) => (
            <div className="attachment-preview" key={id}>
              {previewUrl ? (
                <img src={previewUrl} alt={`Preview of ${file.name}`} />
              ) : (
                <FileText size={17} aria-hidden="true" />
              )}
              <span className="attachment-preview-copy">
                <strong title={file.name}>{file.name}</strong>
                <small>{formatAttachmentSize(file.size)}</small>
              </span>
              <button
                type="button"
                className="attachment-preview-remove"
                aria-label={`Remove ${file.name}`}
                title={`Remove ${file.name}`}
                disabled={disabled}
                onClick={() => removeAttachment(id)}
              >
                <X size={14} />
              </button>
            </div>
          ))}
          {disabled && (
            <span className="attachment-processing" role="status">
              Uploading and analyzing…
            </span>
          )}
        </div>
      )}

      {menuOpen && (
        <div className="attachment-picker-menu" role="menu" aria-label="Add attachment">
          <button type="button" role="menuitem" onClick={() => openPicker(cameraInputRef)}>
            <Camera size={17} />
            <span>Camera</span>
          </button>
          <button type="button" role="menuitem" onClick={() => openPicker(photosInputRef)}>
            <ImageIcon size={17} />
            <span>Photos / Gallery</span>
          </button>
          <button type="button" role="menuitem" onClick={() => openPicker(filesInputRef)}>
            <FileText size={17} />
            <span>Files</span>
          </button>
          {error && <p className="attachment-picker-error" role="alert">{error}</p>}
        </div>
      )}
    </div>
  )
}

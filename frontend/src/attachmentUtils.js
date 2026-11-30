export function formatAttachmentSize(bytes) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function createAttachmentPreview(file) {
  const isImage = file.type.startsWith('image/')
    || /\.(png|jpe?g|webp|bmp)$/i.test(file.name)
  return isImage ? URL.createObjectURL(file) : ''
}

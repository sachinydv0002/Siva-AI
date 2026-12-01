import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import ReactMarkdown from 'react-markdown'
import { useAuth, useClerk, useUser, SignIn, SignUp } from '@clerk/react'
import {
  MessageSquare,
  Sparkles,
  Bot,
  Brain,
  GraduationCap,
  BriefcaseBusiness,
  Folder,
  Users,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  X,
  ArrowUp,
  Square,
  Code2,
  Home,
  UserRound,
  Settings,
  ChevronUp,
  ChevronDown,
  ExternalLink,
  Check,
  Copy,
  FileText,
  Pencil,
  Pin,
  Trash2,
  MoreHorizontal,
  RotateCcw,
  Mic,
  MicOff,
} from 'lucide-react'
import './App.css'
import './AccountMenu.css'
import LandingPage from './LandingPage.jsx'
import AccountMenu from './AccountMenu.jsx'
import AttachmentPicker from './AttachmentPicker.jsx'
import InterviewExperience from './InterviewExperience.jsx'
import InterviewResultPage from './InterviewResultPage.jsx'
import { createAttachmentPreview, formatAttachmentSize } from './attachmentUtils.js'
import useSpeechInput from './useSpeechInput.js'


function TrishulMark({ size = 23 }) {
  return (
    <span
      className="siva-trishul-emoji"
      style={{ fontSize: size, lineHeight: 1 }}
      aria-hidden="true"
    >
      🔱
    </span>
  )
}

const API_BASE = `${import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000'}/api`
const API_URL = `${API_BASE}/chat/stream`
const SIDEBAR_STORAGE_KEY = 'siva-ai-nav-expanded-v2'
const INTERVIEW_RESULT_PATH = /^\/interview\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i

function getSafeInterviewReturnPath(value) {
  if (typeof value !== 'string') return '/'
  let target
  try {
    target = new URL(value, window.location.origin)
  } catch {
    return '/'
  }
  if (target.origin !== window.location.origin) return '/'
  const match = target.pathname.match(INTERVIEW_RESULT_PATH)
  if (!match) return '/'
  const claimState = target.searchParams.get('claim_state')
  if (!claimState || !/^[A-Za-z0-9_-]{43}$/.test(claimState)) {
    return `/interview/${match[1]}`
  }
  return `/interview/${match[1]}?claim_state=${encodeURIComponent(claimState)}`
}


async function historyRequest(path, options = {}, getToken = null) {
  const token = getToken ? await getToken() : null
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
  })
  if (!response.ok) {
    const details = await response.text().catch(() => '')
    throw new Error(`History API failed (${response.status}): ${details}`)
  }
  if (response.status === 204) return null
  return response.json()
}

function getSavedSidebarState() {
  try {
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true'
  } catch {
    return false
  }
}
const APP_STATE_STORAGE_KEY = 'siva-ai-workspace-state-v1'
const WORKSPACE_OWNER_STORAGE_KEY = 'siva-ai-workspace-owner-v1'

const createChat = (mode = 'chat', { temporary = false } = {}) => ({
  id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  title: 'New chat',
  mode: mode === 'interview' ? 'interview' : 'chat',
  messages: [],
  updatedAt: Date.now(),
  temporary,
})

function getWorkspaceRoute(pathname) {
  const path = pathname.replace(/\/+$/, '') || '/'
  if (path === '/') return { page: 'landing' }
  if (path === '/settings') return { page: 'settings' }
  if (path === '/account') return { page: 'account' }
  if (path === '/account/profile') return { page: 'account-profile' }

  const chatMatch = path.match(/^\/(chat|interview)(?:\/([^/]+))?$/)
  if (chatMatch) {
    return {
      page: chatMatch[1],
      chatId: chatMatch[2] || null,
    }
  }

  return { page: 'landing' }
}

function getChatPath(chat) {
  const mode = chat.mode === 'interview' ? 'interview' : 'chat'
  return `/${mode}/${encodeURIComponent(chat.id)}`
}

const NAV_ITEMS = [
  { label: 'Home', Icon: Home },
  { label: 'Interview Mode', Icon: BriefcaseBusiness },
]

function loadSavedAppState() {
  try {
    const raw = window.sessionStorage.getItem(APP_STATE_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || !Array.isArray(parsed.chats)) return null
    const chats = parsed.chats
      .filter((chat) => chat && typeof chat.id === 'string' && !chat.temporary)
      .map((chat) => ({
        ...chat,
        mode: chat.mode === 'interview' ? 'interview' : 'chat',
        messages: Array.isArray(chat.messages) ? chat.messages : [],
        title: typeof chat.title === 'string' ? chat.title : 'New chat',
        updatedAt: Number(chat.updatedAt) || Date.now(),
      }))
    if (!chats.length) chats.push(createChat('chat'))
    const activeChatId = chats.some((chat) => chat.id === parsed.activeChatId)
      ? parsed.activeChatId
      : chats[0].id
    const scrollTop = Number(parsed.scrollTop)
    return {
      chats,
      activeChatId,
      scrollTop: Number.isFinite(scrollTop) && scrollTop >= 0 ? scrollTop : 0,
    }
  } catch {
    return null
  }
}

function WorkspaceApp({ pathname, navigate, replaceRoute }) {
  const { isLoaded, isSignedIn, getToken } = useAuth()
  const { signOut, openUserProfile } = useClerk()
  const { user } = useUser()
  const initialRoute = getWorkspaceRoute(pathname)
  const authenticatedHistoryRequest = useCallback(
    (path, options = {}) => historyRequest(path, options, isSignedIn ? getToken : null),
    [getToken, isSignedIn],
  )
  const [initialAppState] = useState(loadSavedAppState)
  const initialActiveSavedChat = initialAppState?.chats?.find(
    (chat) => chat.id === initialAppState?.activeChatId && !chat.temporary
  )
  const initialRouteSavedChat = initialRoute.page === 'chat' || initialRoute.page === 'interview'
    ? initialAppState?.chats?.find((chat) =>
      !chat.temporary
      && chat.mode === initialRoute.page
      && initialRoute.chatId
      && encodeURIComponent(chat.id) === initialRoute.chatId
    )
    : null
  const [routeStartupChat] = useState(() => {
    if ((initialRoute.page === 'chat' || initialRoute.page === 'interview') && !initialRouteSavedChat) {
      return createChat(initialRoute.page)
    }
    return null
  })
  const [initialChats] = useState(() => {
    const savedChats = initialAppState?.chats ?? []
    return routeStartupChat ? [routeStartupChat, ...savedChats] : (savedChats.length ? savedChats : [createChat()])
  })
  const initialActiveChatId = routeStartupChat?.id
    ?? initialRouteSavedChat?.id
    ?? initialActiveSavedChat?.id
    ?? initialChats[0]?.id
  const [chats, setChats] = useState(() => initialChats)
  const [activeChatId, setActiveChatId] = useState(() => initialActiveChatId)
  const [message, setMessage] = useState('')
  const [composerAttachments, setComposerAttachments] = useState([])
  const composerAttachmentsRef = useRef(composerAttachments)
  const updateComposerAttachments = useCallback((nextAttachments) => {
    composerAttachmentsRef.current = nextAttachments
    setComposerAttachments(nextAttachments)
  }, [])
  const clearComposerAttachments = useCallback(() => {
    composerAttachmentsRef.current.forEach(({ previewUrl }) => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    })
    updateComposerAttachments([])
  }, [updateComposerAttachments])
  const [editingMessage, setEditingMessage] = useState(null)
  const [isStreaming, setIsStreaming] = useState(false)
  const [interviewVoiceState, setInterviewVoiceState] = useState('idle')
  const [activeMessageAction, setActiveMessageAction] = useState(null)
  const [isActiveChatMenuOpen, setIsActiveChatMenuOpen] = useState(false)
  const [showScrollLatest, setShowScrollLatest] = useState(false)
  const [isNavExpanded, setIsNavExpanded] = useState(getSavedSidebarState)
  const [isSidebarHovered, setIsSidebarHovered] = useState(false)
  const sidebarExpanded = isNavExpanded || isSidebarHovered
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [pullDistance, setPullDistance] = useState(0)
  const touchGestureRef = useRef(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [socialOpen, setSocialOpen] = useState(false)
  const [accountOpen, setAccountOpen] = useState(() => initialRoute.page === 'account')
  const [memoriesOpen, setMemoriesOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(() => initialRoute.page === 'settings')
  const [displayNameDraft, setDisplayNameDraft] = useState('')
  const [savingDisplayName, setSavingDisplayName] = useState(false)
  const [savedMemories, setSavedMemories] = useState([])
  const [memoriesLoading, setMemoriesLoading] = useState(false)
  const [toast, setToast] = useState('')
  const [activeView, setActiveView] = useState(() => {
    if (initialRoute.page === 'chat' || initialRoute.page === 'interview') return initialRoute.page
    return 'chat'
  })
  const [routeReadyPath, setRouteReadyPath] = useState(pathname)
  const [mobileKeyboardOpen, setMobileKeyboardOpen] = useState(false)
  const [renameOpen, setRenameOpen] = useState(false)
  const [renameDraft, setRenameDraft] = useState('')
  const [renameChatId, setRenameChatId] = useState(null)
  const [deleteChatId, setDeleteChatId] = useState(null)
  const [openChatMenuId, setOpenChatMenuId] = useState(null)
  const [chatMenuPosition, setChatMenuPosition] = useState({ top: 0, right: 12 })

  const textareaRef = useRef(null)
  const interviewTextInputMicControlRef = useRef(null)
  const registerInterviewTextInputMicControl = useCallback((control) => {
    interviewTextInputMicControlRef.current = control
  }, [])
  const speechInput = useSpeechInput({
    value: message,
    onChange: (text) => {
      setMessage(text)
      if (textareaRef.current) {
        textareaRef.current.style.height = '26px'
        textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 150)}px`
      }
    },
  })
  const cancelComposerSpeechInput = speechInput.cancelListening
  const interviewMicHandoffTimerRef = useRef(null)
  const mobileKeyboardOpenRef = useRef(false)
  const keyboardBaselineHeightRef = useRef(0)
  const viewportUpdateHandlerRef = useRef(null)
  const messagesContainerRef = useRef(null)
  const abortControllerRef = useRef(null)
  const requestInProgressRef = useRef(false)
  const shouldAutoScrollRef = useRef(true)
  const activeChatIdRef = useRef(initialActiveChatId)
  const chatsRef = useRef(initialChats)
  const handleSelectChatRef = useRef(null)
  const pathnameRef = useRef(pathname)
  const routePathRef = useRef(pathname)
  const previousRouteRef = useRef(initialRoute)
  const noIdChatRef = useRef(
    (initialRoute.page === 'chat' || initialRoute.page === 'interview')
      && !initialRoute.chatId
      ? routeStartupChat
      : null
  )

  useEffect(() => {
    chatsRef.current = chats
  }, [chats])
  useEffect(() => {
    pathnameRef.current = pathname
  }, [pathname])
  useEffect(() => () => {
    window.clearTimeout(interviewMicHandoffTimerRef.current)
    interviewMicHandoffTimerRef.current = null
  }, [])
  const toastTimerRef = useRef(null)
  const sidebarRef = useRef(null)
  const socialPopoverRef = useRef(null)
  const accountPopoverRef = useRef(null)
  const scrollTopRef = useRef(
    initialRouteSavedChat?.id === initialAppState?.activeChatId
      ? initialAppState?.scrollTop ?? 0
      : 0
  )
  const hasRestoredScrollRef = useRef(false)

  const currentRoute = getWorkspaceRoute(pathname)
  const currentView = currentRoute.page === 'chat' || currentRoute.page === 'interview'
    ? currentRoute.page
    : activeView
  const routeChat = currentRoute.page === 'chat' || currentRoute.page === 'interview'
    ? currentRoute.chatId
      ? chats.find((chat) =>
        !chat.temporary
        && chat.mode === currentRoute.page
        && encodeURIComponent(chat.id) === currentRoute.chatId
      )
      : routeReadyPath === pathname
        ? chats.find((chat) =>
          !chat.temporary
          && chat.id === activeChatId
          && chat.mode === currentRoute.page
        )
        : null
    : null
  const routePending = (currentRoute.page === 'chat' || currentRoute.page === 'interview')
    && !routeChat
  const activeChat = currentRoute.page === 'chat' || currentRoute.page === 'interview'
    ? routeChat ?? null
    : chats.find((chat) => chat.id === activeChatId) ?? chats[0]
  const accountDisplayName = (() => {
    const first = user?.firstName?.trim() || ''
    const last = user?.lastName?.trim() || ''
    const full = [first, last].filter(Boolean).join(' ')
    const metadataName = user?.publicMetadata?.name || user?.unsafeMetadata?.name
    const emailPrefix = user?.primaryEmailAddress?.emailAddress?.split('@')?.[0]?.replace(/[._-]+/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
    return full || user?.fullName?.trim() || user?.username?.trim() || (typeof metadataName === 'string' ? metadataName.trim() : '') || emailPrefix || 'Siva AI User'
  })()
  const messages = activeChat?.messages ?? []
  const lastUserMessageIndex = messages.map((item) => item.sender).lastIndexOf('user')

  const accountProfileOpenedRef = useRef(false)
  const getActiveWorkspacePath = useCallback(() => {
    const selectedChat = chatsRef.current.find((chat) => chat.id === activeChatIdRef.current)
    return selectedChat ? getChatPath(selectedChat) : `/${activeView}`
  }, [activeView])
  const closeAccountMenu = useCallback(() => {
    setAccountOpen(false)
    if (getWorkspaceRoute(pathname).page === 'account') {
      replaceRoute(getActiveWorkspacePath())
    }
  }, [pathname, replaceRoute, getActiveWorkspacePath])
  const closeSettings = useCallback(() => {
    setSettingsOpen(false)
    replaceRoute(getActiveWorkspacePath())
  }, [replaceRoute, getActiveWorkspacePath])
  const openAccountProfile = useCallback(() => {
    setAccountOpen(false)
    setSettingsOpen(false)
    navigate('/account/profile')
    if (isLoaded && isSignedIn) {
      accountProfileOpenedRef.current = true
      openUserProfile()
    }
  }, [isLoaded, isSignedIn, navigate, openUserProfile])

  useEffect(() => {
    function closeMenusOnOutsideClick(event) {
      if (sidebarRef.current && !sidebarRef.current.contains(event.target)) {
        setSocialOpen(false)
        closeAccountMenu()
      }
      if (!event.target.closest?.('.chat-options-menu, .chat-more-button')) {
        setOpenChatMenuId(null)
      }
      if (!event.target.closest?.('.active-chat-actions-wrap')) {
        setIsActiveChatMenuOpen(false)
      }
      if (!event.target.closest?.('.message-row')) {
        setActiveMessageAction(null)
      }
    }
    document.addEventListener('pointerdown', closeMenusOnOutsideClick)
    return () => {
      document.removeEventListener('pointerdown', closeMenusOnOutsideClick)
    }
  }, [closeAccountMenu])

  useEffect(() => {
    if (!activeChat) return
    if (activeChatId !== activeChat.id) {
      setActiveChatId(activeChat.id)
      activeChatIdRef.current = activeChat.id
    }
  }, [activeChat, activeChatId])

  useEffect(() => {
    try {
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(isNavExpanded))
    } catch {
      // Keep the UI usable if localStorage is unavailable.
    }
  }, [isNavExpanded])

  // Close the small menus when the user clicks elsewhere.
  useEffect(() => {
    function closePopovers(event) {
      if (!event.target.closest('.sidebar-bottom, .landing-account-control, .landing-account-popover')) {
        setSocialOpen(false)
        closeAccountMenu()
      }
    }
    document.addEventListener('pointerdown', closePopovers)
    return () => document.removeEventListener('pointerdown', closePopovers)
  }, [closeAccountMenu])

  useEffect(() => {
    const route = getWorkspaceRoute(pathname)
    setRouteReadyPath(pathname)
    if (routePathRef.current !== pathname) {
      routePathRef.current = pathname
      noIdChatRef.current = null
    }

    setSettingsOpen(route.page === 'settings')
    setAccountOpen(route.page === 'account')

    if (route.page === 'account-profile') return
    if (route.page !== 'chat' && route.page !== 'interview') return

    setActiveView(route.page)
    const matchingChat = route.chatId
      ? chatsRef.current.find((chat) =>
        !chat.temporary
        && chat.mode === route.page
        && encodeURIComponent(chat.id) === route.chatId
      )
      : null
    if (route.chatId && !matchingChat && (!isLoaded || isSignedIn)) return

    let selectedChat = matchingChat
    if (!route.chatId) {
      selectedChat = noIdChatRef.current
      if (!selectedChat) {
        selectedChat = createChat(route.page)
        noIdChatRef.current = selectedChat
        setChats((previous) => [selectedChat, ...previous])
      }
    }

    if (selectedChat) {
      if (activeChatIdRef.current !== selectedChat.id) {
        handleSelectChatRef.current?.(selectedChat.id, false)
      }
      if (!route.chatId || encodeURIComponent(selectedChat.id) !== route.chatId) {
        replaceRoute(getChatPath(selectedChat))
      }
      return
    }

    const freshChat = createChat(route.page)
    setChats((previous) => [freshChat, ...previous])
    setActiveChatId(freshChat.id)
    activeChatIdRef.current = freshChat.id
    setMessage('')
    clearComposerAttachments()
    setEditingMessage(null)
    setIsStreaming(false)
    scrollTopRef.current = 0
    hasRestoredScrollRef.current = true
    shouldAutoScrollRef.current = true
    setShowScrollLatest(false)
    replaceRoute(getChatPath(freshChat))
  }, [pathname, replaceRoute, isLoaded, isSignedIn, clearComposerAttachments])

  useEffect(() => {
    const route = getWorkspaceRoute(pathname)
    const selectedChat = chatsRef.current.find((chat) => chat.id === activeChatIdRef.current)
    const remainsInInterview = route.page === 'interview'
      && route.chatId === encodeURIComponent(selectedChat?.id ?? '')
    if (selectedChat?.mode !== 'interview' || remainsInInterview) return

    abortControllerRef.current?.abort()
    abortControllerRef.current = null
    requestInProgressRef.current = false
    setIsStreaming(false)
    setInterviewVoiceState('idle')
  }, [pathname])

  useEffect(() => {
    const previousRoute = previousRouteRef.current
    const route = getWorkspaceRoute(pathname)
    if (
      previousRoute.page === 'interview'
      && (route.page !== 'interview' || route.chatId !== previousRoute.chatId)
    ) {
      window.clearTimeout(interviewMicHandoffTimerRef.current)
      interviewMicHandoffTimerRef.current = null
      cancelComposerSpeechInput()
    }
    previousRouteRef.current = route
  }, [pathname, cancelComposerSpeechInput])

  useEffect(() => {
    if (getWorkspaceRoute(pathname).page !== 'account-profile') {
      accountProfileOpenedRef.current = false
      return
    }
    if (!isLoaded) return
    if (!isSignedIn) {
      replaceRoute('/sign-in')
      return
    }
    if (!accountProfileOpenedRef.current) {
      accountProfileOpenedRef.current = true
      openUserProfile()
    }
  }, [pathname, isLoaded, isSignedIn, replaceRoute, openUserProfile])

  // Load server history only for a verified, signed-in Clerk user.
  // Guest conversations remain temporary and are never migrated to an account.
  useEffect(() => {
    let cancelled = false

    if (!isLoaded) return () => { cancelled = true }
    const route = getWorkspaceRoute(pathnameRef.current)
    const routeMode = route.page === 'interview' ? 'interview' : 'chat'

    if (!isSignedIn) {
      // A sessionStorage workspace is tab-scoped. Reset it whenever the prior
      // workspace belonged to an account (or has no trusted owner marker), so
      // signing out can never expose that account's chats to guest mode.
      let storedOwner = null
      try {
        storedOwner = window.sessionStorage.getItem(WORKSPACE_OWNER_STORAGE_KEY)
      } catch { /* continue with a fresh guest workspace */ }

      if (storedOwner !== 'guest') {
        const freshChat = createChat(routeMode)
        setChats([freshChat])
        setActiveChatId(freshChat.id)
        activeChatIdRef.current = freshChat.id
        setActiveView(routeMode)
        if ((route.page === 'chat' || route.page === 'interview') && !route.chatId) {
          replaceRoute(getChatPath(freshChat))
        }
        try {
          window.sessionStorage.setItem(WORKSPACE_OWNER_STORAGE_KEY, 'guest')
        } catch { /* guest chat remains usable in memory */ }
      } else if (!activeChatIdRef.current || !chatsRef.current.some((chat) => chat.id === activeChatIdRef.current)) {
        const freshChat = createChat(routeMode)
        setChats([freshChat])
        setActiveChatId(freshChat.id)
        activeChatIdRef.current = freshChat.id
        setActiveView(routeMode)
        if ((route.page === 'chat' || route.page === 'interview') && !route.chatId) {
          replaceRoute(getChatPath(freshChat))
        }
      }
      return () => { cancelled = true }
    }

    // Never merge guest/local chats into a signed-in account. A workspace is
    // scoped to the verified Clerk user ID and only that user's server history.
    const accountOwner = `user:${user?.id ?? 'unknown'}`
    let storedOwner = null
    try {
      storedOwner = window.sessionStorage.getItem(WORKSPACE_OWNER_STORAGE_KEY)
      if (storedOwner !== accountOwner) {
        const freshChat = createChat(routeMode)
        setChats([freshChat])
        setActiveChatId(freshChat.id)
        activeChatIdRef.current = freshChat.id
        setActiveView(routeMode)
        if ((route.page === 'chat' || route.page === 'interview') && !route.chatId) {
          replaceRoute(getChatPath(freshChat))
        }
      }
      window.sessionStorage.setItem(WORKSPACE_OWNER_STORAGE_KEY, accountOwner)
    } catch { /* account history will still load from the server */ }

    async function loadServerHistory() {
      try {
        const result = await authenticatedHistoryRequest('/chats')
        const serverChats = Array.isArray(result?.chats) ? result.chats : []

        const completeChats = await Promise.all(
          serverChats.map(async (chat) => {
            const messageResult = await authenticatedHistoryRequest(
              `/chats/${encodeURIComponent(chat.id)}/messages`
            )
            return {
              ...chat,
              messages: Array.isArray(messageResult?.messages) ? messageResult.messages : [],
              mode: chat.mode === 'interview' ? 'interview' : 'chat',
              updatedAt: Number(chat.updatedAt) || Date.now(),
              title: chat.title || 'New chat',
              pinned: Boolean(chat.pinned),
            }
          })
        )

        if (cancelled) return

        const currentRoute = getWorkspaceRoute(pathnameRef.current)
        const currentRouteMode = currentRoute.page === 'interview' ? 'interview' : 'chat'
        const requestedChat = currentRoute.chatId
          ? completeChats.find((chat) =>
            chat.mode === currentRouteMode && encodeURIComponent(chat.id) === currentRoute.chatId
          )
          : null
        const localRequestedChat = currentRoute.chatId
          ? chatsRef.current.find((chat) =>
            !chat.temporary
            && chat.mode === currentRouteMode
            && encodeURIComponent(chat.id) === currentRoute.chatId
          )
          : null
        const welcomeChat = requestedChat ?? localRequestedChat ?? createChat(currentRouteMode)
        setChats([welcomeChat, ...completeChats.filter((chat) => chat.id !== welcomeChat.id)])
        setActiveChatId(welcomeChat.id)
        activeChatIdRef.current = welcomeChat.id
        setMessage('')
        clearComposerAttachments()
        setEditingMessage(null)
        setActiveView(currentRouteMode)
        scrollTopRef.current = 0
        hasRestoredScrollRef.current = true
        if (currentRoute.page === 'chat' || currentRoute.page === 'interview') {
          replaceRoute(getChatPath(welcomeChat))
        }
      } catch (error) {
        console.error('Could not load MongoDB chat history:', error)
      }
    }

    loadServerHistory()
    return () => { cancelled = true }
  }, [
    isLoaded,
    isSignedIn,
    user?.id,
    authenticatedHistoryRequest,
    replaceRoute,
    clearComposerAttachments,
  ])

  useEffect(() => {
    const viewport = window.visualViewport
    if (!viewport) return undefined

    let scrollFrame = 0
    const updateViewportSize = (preserveLatest = false) => {
      document.documentElement.style.setProperty('--app-visual-viewport-height', `${Math.round(viewport.height)}px`)
      document.documentElement.style.setProperty('--app-visual-viewport-top', `${Math.round(viewport.offsetTop)}px`)

      const supportsTouchInput = window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0
      const baselineHeight = keyboardBaselineHeightRef.current
      const keyboardOpen = supportsTouchInput && baselineHeight > 0 && viewport.height < baselineHeight - 80
      if (!supportsTouchInput || (!keyboardOpen && document.activeElement !== textareaRef.current)) {
        keyboardBaselineHeightRef.current = 0
      }
      if (mobileKeyboardOpenRef.current !== keyboardOpen) {
        mobileKeyboardOpenRef.current = keyboardOpen
        setMobileKeyboardOpen(keyboardOpen)
      }

      if (preserveLatest) {
        if (scrollFrame) window.cancelAnimationFrame(scrollFrame)
        scrollFrame = window.requestAnimationFrame(() => {
          scrollFrame = 0
          const messagesContainer = messagesContainerRef.current
          if (shouldAutoScrollRef.current && messagesContainer) {
            messagesContainer.scrollTop = messagesContainer.scrollHeight
          }
        })
      }
    }

    updateViewportSize()
    viewportUpdateHandlerRef.current = updateViewportSize
    const handleViewportChange = () => updateViewportSize(true)
    viewport.addEventListener('resize', handleViewportChange)
    viewport.addEventListener('scroll', handleViewportChange)
    window.addEventListener('resize', handleViewportChange)
    return () => {
      viewport.removeEventListener('resize', handleViewportChange)
      viewport.removeEventListener('scroll', handleViewportChange)
      window.removeEventListener('resize', handleViewportChange)
      if (scrollFrame) window.cancelAnimationFrame(scrollFrame)
      viewportUpdateHandlerRef.current = null
      document.documentElement.style.removeProperty('--app-visual-viewport-height')
      document.documentElement.style.removeProperty('--app-visual-viewport-top')
    }
  }, [])

  useEffect(() => {
    // Do not open the mobile keyboard automatically on page load or refresh.
    return () => {
      abortControllerRef.current?.abort()
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    }
  }, [])

  // Route ordinary typing to the composer even when focus is elsewhere on the page.
  useEffect(() => {
    function focusComposerForTyping(event) {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return
      const target = event.target
      const editable = target?.closest?.('input, textarea, select, [contenteditable="true"], [role="textbox"]')
      if (editable || target?.closest?.('button, a, [role="menu"], [role="dialog"]')) return
      if (event.key === 'Tab' || event.key === 'Escape' || event.key.startsWith('Arrow') || event.key === 'Shift') return
      if (event.key === 'Backspace') {
        event.preventDefault()
        textareaRef.current?.focus()
        setMessage((current) => current.slice(0, -1))
      } else if (event.key.length === 1) {
        event.preventDefault()
        textareaRef.current?.focus()
        setMessage((current) => current + event.key)
      }
    }
    document.addEventListener('keydown', focusComposerForTyping)
    return () => document.removeEventListener('keydown', focusComposerForTyping)
  }, [])

  const showComingSoon = useCallback((section) => {
    setToast(`${section} — Coming Soon`)
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    toastTimerRef.current = window.setTimeout(() => setToast(''), 2500)
    setSocialOpen(false)
    setAccountOpen(false)
  }, [])

  const updateChatMessages = useCallback((chatId, updater) => {
    setChats((previousChats) =>
      previousChats.map((chat) => {
        if (chat.id !== chatId) return chat
        const nextMessages =
          typeof updater === 'function' ? updater(chat.messages) : updater
        return { ...chat, messages: nextMessages, updatedAt: Date.now() }
      }),
    )
  }, [])

  const scrollToBottom = useCallback((behavior = 'auto') => {
    const container = messagesContainerRef.current
    if (!container) return
    container.scrollTo({ top: container.scrollHeight, behavior })
  }, [])

  useEffect(() => {
    if (!shouldAutoScrollRef.current) return
    const frame = window.requestAnimationFrame(() => {
      const container = messagesContainerRef.current
      if (!container) return
      if (!hasRestoredScrollRef.current) {
        if (initialAppState) {
          container.scrollTop = Math.min(scrollTopRef.current, Math.max(0, container.scrollHeight - container.clientHeight))
        } else {
          scrollToBottom('auto')
        }
        hasRestoredScrollRef.current = true
      } else {
        scrollToBottom('auto')
      }
    })
    return () => window.cancelAnimationFrame(frame)
  }, [messages, scrollToBottom, initialAppState])

  useEffect(() => {
    const saveWorkspace = () => {
      if (!isLoaded) return
      try {
        const savedChats = chats.filter((chat) => !chat.temporary)
        const savedActiveChat = savedChats.find((chat) => chat.id === activeChatId) ?? savedChats[0]
        const route = getWorkspaceRoute(pathname)
        const activeChatIsCurrentRoute = savedActiveChat?.id === activeChatId
          && (route.page === 'chat' || route.page === 'interview')
          && route.chatId === encodeURIComponent(activeChatId)
        window.sessionStorage.setItem(APP_STATE_STORAGE_KEY, JSON.stringify({
          chats: savedChats,
          activeChatId: savedActiveChat?.id ?? null,
          scrollTop: activeChatIsCurrentRoute ? scrollTopRef.current : 0,
        }))
      } catch {
        // Keep the app usable if browser storage is unavailable or full.
      }
    }
    saveWorkspace()
    window.addEventListener('pagehide', saveWorkspace)
    return () => window.removeEventListener('pagehide', saveWorkspace)
  }, [chats, activeChatId, isLoaded, isSignedIn, pathname])

  function handleMessagesScroll() {
    const container = messagesContainerRef.current
    if (!container) return
    scrollTopRef.current = container.scrollTop
    const distance = container.scrollHeight - container.scrollTop - container.clientHeight
    shouldAutoScrollRef.current = distance < 100
    setShowScrollLatest(distance >= 100)
  }

  async function openSavedMemories() {
    setAccountOpen(false)
    if (!isSignedIn) {
      setToast('Log in to access saved memories')
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
      toastTimerRef.current = window.setTimeout(() => setToast(''), 2500)
      return
    }
    setMemoriesOpen(true)
    setMemoriesLoading(true)
    try {
      const result = await authenticatedHistoryRequest('/memories')
      setSavedMemories(Array.isArray(result?.memories) ? result.memories : [])
    } catch (error) {
      console.error('Could not load saved memories:', error)
      setToast('Could not load saved memories')
    } finally {
      setMemoriesLoading(false)
    }
  }

  async function deleteSavedMemory(memoryId) {
    try {
      await authenticatedHistoryRequest(`/memories/${encodeURIComponent(memoryId)}`, {
        method: 'DELETE',
      })
      setSavedMemories((previous) => previous.filter((memory) => memory.id !== memoryId))
      setToast('Memory deleted')
    } catch (error) {
      console.error('Could not delete saved memory:', error)
      setToast('Could not delete memory')
    }
  }

  async function copyText(text, successMessage = 'Copied to clipboard') {
    try {
      await navigator.clipboard.writeText(text)
      setToast(successMessage)
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
      toastTimerRef.current = window.setTimeout(() => setToast(''), 1800)
    } catch (error) {
      console.error('Clipboard copy failed:', error)
      showComingSoon('Copy unavailable — allow clipboard access')
    }
  }

  function openRenameDialog(chat = activeChat) {
    if (!chat) return
    setRenameChatId(chat.id)
    setRenameDraft(chat.title)
    setRenameOpen(true)
  }

  function saveChatRename(event) {
    event?.preventDefault()
    if (!renameChatId || !renameDraft.trim()) return
    setChats((previous) => previous.map((chat) =>
      chat.id === renameChatId
        ? { ...chat, title: renameDraft.trim(), updatedAt: Date.now() }
        : chat,
    ))
    setRenameOpen(false)
    setRenameChatId(null)
    if (isSignedIn) {
      authenticatedHistoryRequest(`/chats/${encodeURIComponent(renameChatId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ title: renameDraft.trim() }),
      }).catch((error) => console.error('Could not save chat title:', error))
    }
  }

  function togglePinnedChat(chatId) {
    if (!isSignedIn) return
    const nextPinned = !Boolean(chats.find((chat) => chat.id === chatId)?.pinned)
    setChats((previous) => previous.map((chat) =>
      chat.id === chatId ? { ...chat, pinned: nextPinned, updatedAt: Date.now() } : chat,
    ))
    authenticatedHistoryRequest(`/chats/${encodeURIComponent(chatId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ pinned: nextPinned }),
    }).catch((error) => console.error('Could not save pinned state:', error))
    setToast(nextPinned ? 'Chat pinned' : 'Chat unpinned')
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    toastTimerRef.current = window.setTimeout(() => setToast(''), 1800)
  }

  function deleteChat(chatId) {
    if (!chatId) return
    if (isSignedIn) {
      authenticatedHistoryRequest(`/chats/${encodeURIComponent(chatId)}`, {
        method: 'DELETE',
      }).catch((error) => console.error('Could not delete server chat:', error))
    }
    const remaining = chats.filter((chat) => chat.id !== chatId)
    const deletingActiveChat = activeChatIdRef.current === chatId
    const nextChat = deletingActiveChat
      ? createChat(chats.find((chat) => chat.id === chatId)?.mode ?? 'chat')
      : null
    const nextChats = nextChat
      ? [nextChat, ...remaining]
      : remaining.length ? remaining : [createChat()]
    setChats(nextChats)
    if (deletingActiveChat) {
      setActiveChatId(nextChat.id)
      activeChatIdRef.current = nextChat.id
      setMessage('')
      clearComposerAttachments()
      setEditingMessage(null)
      setActiveView(nextChat.mode)
      navigate(getChatPath(nextChat), { replace: true })
      abortControllerRef.current?.abort()
      abortControllerRef.current = null
      requestInProgressRef.current = false
      setIsStreaming(false)
    }
    setDeleteChatId(null)
    setToast('Chat deleted')
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    toastTimerRef.current = window.setTimeout(() => setToast(''), 1800)
  }

  const handleSignOut = useCallback(async () => {
    closeAccountMenu()
    try {
      await signOut({ redirectUrl: '/' })
    } catch (error) {
      console.error('Unable to sign out:', error)
      setToast('Could not sign out. Please try again.')
    }
  }, [closeAccountMenu, signOut])

  function openSettings() {
    setDisplayNameDraft(accountDisplayName === 'Siva AI User' ? '' : accountDisplayName)
    setAccountOpen(false)
    setSettingsOpen(true)
    navigate('/settings')
  }

  async function saveDisplayName(event) {
    event.preventDefault()
    const cleanName = displayNameDraft.trim().replace(/\s+/g, ' ')
    if (!cleanName) {
      setToast('Please enter a display name')
      return
    }
    if (!user?.update) {
      setToast('Name editing is unavailable. Use Manage account instead.')
      return
    }
    setSavingDisplayName(true)
    try {
      const parts = cleanName.split(' ')
      await user.update({ firstName: parts[0], lastName: parts.slice(1).join('') ? parts.slice(1).join(' ') : '' })
      setToast('Display name updated')
    } catch (error) {
      console.error('Could not update display name:', error)
      setToast('Could not update name. Try Manage account.')
    } finally {
      setSavingDisplayName(false)
    }
  }

  function toggleNav() {
    if (isNavExpanded) setOpenChatMenuId(null)
    setIsNavExpanded((previous) => !previous)
    setSocialOpen(false)
    setAccountOpen(false)
  }

  function closeMobileNav() {
    setMobileNavOpen(false)
    setOpenChatMenuId(null)
  }

  function handleMobileTouchStart(event) {
    if (event.touches.length !== 1) return
    const touch = event.touches[0]
    const atTop = !messagesContainerRef.current || messagesContainerRef.current.scrollTop <= 0
    touchGestureRef.current = {
      startX: touch.clientX, startY: touch.clientY, lastX: touch.clientX, lastY: touch.clientY,
      // Allow a right-swipe from anywhere on the chat surface to open navigation,
      // not only from the narrow left screen edge.
      edgeSwipe: !mobileNavOpen && !event.target.closest?.('.app-sidebar'), atTop,
      eligiblePull: atTop && !mobileNavOpen && !event.target.closest?.('.input-area, .app-sidebar, button, input, textarea, select'),
    }
  }

  function handleMobileTouchMove(event) {
    const gesture = touchGestureRef.current
    if (!gesture || event.touches.length !== 1) return
    const touch = event.touches[0]
    gesture.lastX = touch.clientX
    gesture.lastY = touch.clientY
    const dx = touch.clientX - gesture.startX
    const dy = touch.clientY - gesture.startY
    if (mobileNavOpen && dx < -55 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      closeMobileNav()
      setSocialOpen(false)
      setAccountOpen(false)
      touchGestureRef.current = null
      return
    }
    if (gesture.edgeSwipe && dx > 65 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      setMobileNavOpen(true)
      setSocialOpen(false)
      setAccountOpen(false)
      touchGestureRef.current = null
      return
    }
    if (gesture.eligiblePull && dy > 0 && Math.abs(dy) > Math.abs(dx) * 1.25) {
      const container = messagesContainerRef.current
      if (container && container.scrollTop > 0) return
      setPullDistance(Math.min(100, dy * 0.55))
      if (event.cancelable) event.preventDefault()
    }
  }

  function handleMobileTouchEnd() {
    const shouldRefresh = pullDistance >= 58
    touchGestureRef.current = null
    setPullDistance(0)
    if (shouldRefresh) window.location.reload()
  }

  function handleNewChat(nextView = 'chat', options = {}) {
    const nextMode = nextView === 'interview' ? 'interview' : 'chat'
    setActiveView(nextMode)
    setRenameOpen(false)
    setActiveMessageAction(null)
    setIsActiveChatMenuOpen(false)
    abortControllerRef.current?.abort()
    abortControllerRef.current = null
    requestInProgressRef.current = false
    setIsStreaming(false)
    setMessage('')
    clearComposerAttachments()
    setEditingMessage(null)

    const chat = createChat(nextMode, options)
    setChats((previous) => [chat, ...previous])
    setActiveChatId(chat.id)
    activeChatIdRef.current = chat.id
    navigate(getChatPath(chat))
    scrollTopRef.current = 0
    hasRestoredScrollRef.current = true
    shouldAutoScrollRef.current = true
    setShowScrollLatest(false)
  }

  function toggleTemporaryChat() {
    const currentChat = chatsRef.current.find((chat) => chat.id === activeChatIdRef.current)
    handleNewChat('chat', { temporary: currentChat?.temporary !== true })
  }

  const handleSelectChat = useCallback((chatId, updateRoute = true) => {
    const selectedChat = chatsRef.current.find((chat) => chat.id === chatId)
    const nextMode = selectedChat?.mode === 'interview' ? 'interview' : 'chat'
    setActiveView(nextMode)
    setRenameOpen(false)
    setActiveMessageAction(null)
    setIsActiveChatMenuOpen(false)
    if (activeChatIdRef.current !== chatId) {
      abortControllerRef.current?.abort()
      abortControllerRef.current = null
      requestInProgressRef.current = false
      setIsStreaming(false)
    }

    setMessage('')
    clearComposerAttachments()
    setEditingMessage(null)
    setActiveChatId(chatId)
    activeChatIdRef.current = chatId
    scrollTopRef.current = 0
    hasRestoredScrollRef.current = true
    shouldAutoScrollRef.current = true
    setShowScrollLatest(false)

    if (updateRoute) {
      navigate(selectedChat ? getChatPath(selectedChat) : `/${nextMode}`)
    }

    window.requestAnimationFrame(() => {
      scrollToBottom('auto')
    })
  }, [navigate, scrollToBottom, clearComposerAttachments])
  useEffect(() => {
    handleSelectChatRef.current = handleSelectChat
  }, [handleSelectChat])

  async function sendMessage(textOverride, modeOverride, attachmentOverride, { focusComposer = true, hideUserMessage = false } = {}) {
    speechInput.stopListening()
    const userMessage = (
      typeof textOverride === 'string' ? textOverride : message
    ).trim()
    const selectedAttachments = Array.isArray(attachmentOverride)
      ? attachmentOverride
      : composerAttachments
    const chatId = activeChatIdRef.current ?? activeChat?.id
    const selectedChat = chatsRef.current.find((chat) => chat.id === chatId)

    if (
      (!userMessage && !selectedAttachments.length) ||
      requestInProgressRef.current ||
      routePending ||
      !chatId ||
      (selectedChat?.mode === 'interview' && (isStreaming || ['speaking', 'settling'].includes(interviewVoiceState)))
    ) return
    setActiveMessageAction(null)
    const requestMessage = userMessage
      || 'Please analyze the attached file(s) and provide a helpful response.'
    const attachmentMetadata = selectedAttachments.map(({ file }) => ({
      name: file.name,
      type: file.type || 'application/octet-stream',
      size: file.size,
    }))

    const isTemporaryChat = selectedChat?.temporary === true
    const guestHistory = !isSignedIn || isTemporaryChat
      ? (chatsRef.current.find((chat) => chat.id === chatId)?.messages ?? [])
        .filter((item) => (item.sender === 'user' || item.sender === 'ai') && typeof item.text === 'string' && item.text.trim())
        .slice(-20)
        .map((item) => ({ sender: item.sender, text: item.text.slice(0, 100000) }))
      : undefined

    requestInProgressRef.current = true
    const controller = new AbortController()
    abortControllerRef.current = controller

    setMessage('')
    if (selectedChat?.mode === 'interview') setInterviewVoiceState('processing')
setIsStreaming(true)

const currentChatMode = selectedChat?.mode

// Normal Chat = existing auto-scroll.
// Interview Mode = response stream ke time page ko
// automatically bottom par mat kheecho.
shouldAutoScrollRef.current =
  currentChatMode !== 'interview'
    ? true
    : false
    setShowScrollLatest(false)

    if (textareaRef.current) textareaRef.current.style.height = '26px'

    updateChatMessages(chatId, (previous) => [
      ...previous,
      ...(!hideUserMessage
        ? [{ sender: 'user', text: userMessage, attachments: attachmentMetadata }]
        : []),
      { sender: 'ai', text: '' },
    ])

    if (!hideUserMessage) {
      setChats((previous) =>
        previous.map((chat) =>
          chat.id === chatId && chat.title === 'New chat'
            ? {
              ...chat,
              title:
                (userMessage || attachmentMetadata[0]?.name || 'Attachment').length > 36
                  ? `${(userMessage || attachmentMetadata[0]?.name || 'Attachment').slice(0, 36)}…`
                  : userMessage || attachmentMetadata[0]?.name || 'Attachment',
              updatedAt: Date.now(),
            }
            : chat,
        ),
      )
    }

    let responseCompleted = false
    try {
      const token = isSignedIn && !isTemporaryChat ? await getToken() : null
      const requestMode = modeOverride
        ?? chatsRef.current.find((chat) => chat.id === chatId)?.mode
        ?? 'chat'
      const headers = token ? { Authorization: `Bearer ${token}` } : {}
      let body

      if (selectedAttachments.length) {
        body = new FormData()
        body.append('message', requestMessage)
        body.append('chat_id', chatId)
        body.append('mode', requestMode)
        if (!isSignedIn || isTemporaryChat) {
          body.append('guest_history', JSON.stringify(guestHistory ?? []))
        }
        selectedAttachments.forEach(({ file }) => {
          body.append('attachments', file, file.name)
        })
      } else {
        headers['Content-Type'] = 'application/json'
        body = JSON.stringify({
          message: requestMessage,
          chat_id: chatId,
          mode: requestMode,
          ...(!isSignedIn || isTemporaryChat ? { guest_history: guestHistory ?? [] } : {}),
        })
      }

      const response = await fetch(API_URL, {
        method: 'POST',
        headers,
        body,
        signal: controller.signal,
      })

      if (!response.ok) {
        let details = await response.text().catch(() => '')
        try {
          const parsed = JSON.parse(details)
          if (typeof parsed.detail === 'string') details = parsed.detail
        } catch { /* use the response text when it is not JSON */ }
        if (response.status === 429) {
          throw new Error(
            'API quota or rate limit reached. Check your provider quota and try again later.',
          )
        }
        throw new Error(
          `Request failed (${response.status}): ${details || response.statusText}`,
        )
      }

      if (!response.body) {
        throw new Error('The server did not return a streaming response.')
      }

      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let currentText = ''

      while (true) {
        const { value, done } = await reader.read()
        if (done) break
        currentText += decoder.decode(value, { stream: true })

        updateChatMessages(chatId, (previous) => {
          const next = [...previous]
          const lastIndex = next.length - 1
          if (lastIndex >= 0 && next[lastIndex].sender === 'ai') {
            next[lastIndex] = { ...next[lastIndex], text: currentText }
          }
          return next
        })
      }

      currentText += decoder.decode()
      updateChatMessages(chatId, (previous) => {
        const next = [...previous]
        const lastIndex = next.length - 1
        if (lastIndex >= 0 && next[lastIndex].sender === 'ai') {
          next[lastIndex] = { ...next[lastIndex], text: currentText }
        }
        return next
      })
      responseCompleted = !currentText.includes(
        '**Unable to get a response. Please try again.**',
      )
    } catch (error) {
      if (error.name !== 'AbortError') {
        console.error('Chat request failed:', error)
        updateChatMessages(chatId, (previous) => {
          const next = [...previous]
          const lastIndex = next.length - 1
          if (lastIndex >= 0 && next[lastIndex].sender === 'ai') {
            next[lastIndex] = {
              ...next[lastIndex],
              text: `**Unable to get a response.**\n\n${error.message}`,
            }
          }
          return next
        })
      }
    } finally {
      if (responseCompleted) updateComposerAttachments([])
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null
        requestInProgressRef.current = false
        setIsStreaming(false)
      }
      if (focusComposer) window.requestAnimationFrame(() => textareaRef.current?.focus())
    }
  }

  function toggleComposerMicrophone() {
    if (currentView === 'interview' && !speechInput.listening) {
      const pausedInterviewMic = interviewTextInputMicControlRef.current?.()
      if (pausedInterviewMic) {
        window.clearTimeout(interviewMicHandoffTimerRef.current)
        const interviewPath = window.location.pathname
        interviewMicHandoffTimerRef.current = window.setTimeout(() => {
          interviewMicHandoffTimerRef.current = null
          if (window.location.pathname === interviewPath) speechInput.startListening()
        }, 250)
        return
      }
    }
    speechInput.toggleListening()
  }

  function cancelMessageEdit() {
    setEditingMessage(null)
  }

  function submitEditedMessage(event) {
    event?.preventDefault()
    if (!editingMessage || isStreaming) return
    const text = editingMessage.draft?.trim()
    if (!text) return
    const { chatId, index } = editingMessage
    updateChatMessages(chatId, (previous) => previous.slice(0, index))
    setEditingMessage(null)
    setMessage('')
    sendMessage(text)
  }

  function submitComposer(event) {
    event?.preventDefault()
    const text = message.trim()
    if ((!text && !composerAttachments.length) || isStreaming || routePending || (currentView === 'interview' && ['speaking', 'settling'].includes(interviewVoiceState))) return
    sendMessage(text, undefined, composerAttachments)
  }

  function stopGeneration() {
    abortControllerRef.current?.abort()
  }

  function handleChange(event) {
    const textarea = event.target
    setMessage(textarea.value)
    textarea.style.height = '26px'
    textarea.style.height = `${Math.min(textarea.scrollHeight, 150)}px`
  }

  function handleKeyDown(event) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
    if (!isStreaming && !routePending && !(currentView === 'interview' && ['speaking', 'settling'].includes(interviewVoiceState))) {
      sendMessage(message, undefined, composerAttachments)
    }
    }
  }

  const filteredChats = chats
    .filter((chat) => !chat.temporary)
    .filter((chat) => chat.messages.length > 0)
    .filter((chat) => chat.title.toLowerCase().includes(searchQuery.toLowerCase()))
    .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.updatedAt - a.updatedAt)

  if (getWorkspaceRoute(pathname).page === 'landing') {
    return (
      <LandingPage
        onStart={handleNewChat}
        attachments={composerAttachments}
        onAttachmentsChange={updateComposerAttachments}
        isLoaded={isLoaded}
        isSignedIn={isSignedIn}
        user={user}
        accountDisplayName={accountDisplayName}
        accountMenuOpen={accountOpen}
        onToggleAccountMenu={() => {
          if (accountOpen) closeAccountMenu()
          else setAccountOpen(true)
        }}
        onCloseAccountMenu={closeAccountMenu}
        onOpenAccount={openAccountProfile}
        onOpenSavedMemory={() => {
          navigate(getActiveWorkspacePath())
          openSavedMemories()
        }}
        onOpenSettings={openSettings}
        onSignOut={handleSignOut}
        onRecentChats={() => {
          closeAccountMenu()
          navigate(getActiveWorkspacePath())
        }}
        onSend={(text, attachments) => {
          handleNewChat('chat')
          const nextAttachments = attachments.map((attachment) => ({
            ...attachment,
            previewUrl: createAttachmentPreview(attachment.file),
          }))
          updateComposerAttachments(nextAttachments)
          sendMessage(text, 'chat', nextAttachments)
        }}
      />
    )
  }

  return (
    <div
      className={`app ${sidebarExpanded ? 'sidebar-open' : 'sidebar-closed'} ${mobileNavOpen ? 'mobile-nav-visible' : ''} ${socialOpen ? 'social-popover-open' : ''} ${accountOpen ? 'account-popover-open' : ''} ${mobileKeyboardOpen ? 'mobile-keyboard-open' : ''}`}
      onTouchStart={handleMobileTouchStart}
      onTouchMove={handleMobileTouchMove}
      onTouchEnd={handleMobileTouchEnd}
      onTouchCancel={handleMobileTouchEnd}
    >
      {pullDistance > 0 && !mobileNavOpen && (
        <div className="mobile-pull-indicator" style={{ transform: `translate(-50%, ${pullDistance}px)` }} aria-live="polite">
          <RotateCcw size={19} className={pullDistance >= 58 ? 'ready' : ''} />
        </div>
      )}
      <aside
        className="app-sidebar glass"
        aria-label="Siva AI sidebar"
        ref={sidebarRef}
        onMouseEnter={() => {
          if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) setIsSidebarHovered(true)
        }}
        onMouseLeave={(event) => {
          if (event.relatedTarget?.closest?.('.chat-options-menu')) return
          setIsSidebarHovered(false)
          if (!isNavExpanded && !mobileNavOpen) setOpenChatMenuId(null)
        }}
      >
        <button
          type="button"
          className={`brand-header brand-toggle ${sidebarExpanded ? 'expanded' : 'collapsed'}`}
          onClick={() => {
            if (mobileNavOpen) {
              closeMobileNav()
              setSocialOpen(false)
              setAccountOpen(false)
              return
            }
            toggleNav()
          }}
          aria-label={mobileNavOpen ? 'Close navigation' : sidebarExpanded ? 'Collapse sidebar' : 'Expand sidebar'}
          aria-expanded={sidebarExpanded || mobileNavOpen}
        >
          {(sidebarExpanded || mobileNavOpen) ? (
            <>
              <span className="brand-logo" aria-label="Siva AI trishul logo">
                <TrishulMark size={25} strokeWidth={2} />
              </span>
              <span className="brand-copy">
                <span className="brand-name">Siva AI</span>
                <span className="brand-caption">Your AI workspace</span>
              </span>
              <PanelLeftClose className="brand-collapse-icon" size={17} />
            </>
          ) : (
            <PanelLeftOpen className="brand-expand-icon" size={20} aria-hidden="true" />
          )}
        </button>

        <div className="sidebar-scroll-area">
          <div className="sidebar-top">
            <button type="button" className={`sidebar-new-chat ${currentView === 'chat' ? 'active' : ''}`} onClick={() => { handleNewChat('chat'); closeMobileNav() }}>
              <Plus size={18} />
              {(sidebarExpanded || mobileNavOpen) && <span>New chat</span>}
            </button>

            <div className="nav-menu" aria-label="Workspace">
              {NAV_ITEMS.map(({ label, Icon }) => (
                <button
                  type="button"
                  key={label}
                  className={`nav-rail-item ${label === 'Interview Mode' && currentView === 'interview' ? 'active' : ''}`}
                  aria-label={label}
                  onClick={() => {
                    if (label === 'Home') {
                      navigate('/')
                      closeMobileNav()
                      setSocialOpen(false)
                      setAccountOpen(false)
                    } else if (label === 'Interview Mode') {
                      handleNewChat('interview')
                      closeMobileNav()
                      setSocialOpen(false)
                      setAccountOpen(false)
                    }
                  }}
                >
                  <Icon size={19} strokeWidth={1.8} />
                  {(sidebarExpanded || mobileNavOpen) && <span className="nav-label">{label}</span>}
                </button>
              ))}
            </div>
          </div>

          <section className="history-section" aria-label="Recent chats">
            {(sidebarExpanded || mobileNavOpen) && (
              <>
                <div className="history-heading">
                  <span>Recent chats</span>
                  <MessageSquare size={15} />
                </div>
                <div className="history-search">
                  <Search size={15} />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                    placeholder="Search chats"
                    aria-label="Search recent chats"
                  />
                  {searchQuery && (
                    <button type="button" onClick={() => setSearchQuery('')} aria-label="Clear search">
                      <X size={13} />
                    </button>
                  )}
                </div>
              </>
            )}

            <div className="history-list">
              {(sidebarExpanded || mobileNavOpen) && (!isLoaded || !isSignedIn) ? (
                <div className="history-auth-prompt">
                  <p>{isLoaded
                    ? 'Sign in to save and revisit your chats.'
                    : 'Sign in to save and revisit your chats.'}</p>
                  <a href="/sign-in" className="history-auth-button">Log in</a>
                  <a href="/sign-up" className="history-auth-button secondary">Sign up</a>
                </div>
              ) : (sidebarExpanded || mobileNavOpen) && (
                filteredChats.length === 0 ? (
                  <p className="empty-history">No matching conversations</p>
                ) : (
                  filteredChats.map((chat) => (
                    <div key={chat.id} className={`chat-history-wrap ${chat.id === activeChat?.id ? 'active' : ''} ${chat.pinned ? 'pinned' : ''}`}>
                      <button
                        type="button"
                        className={`chat-history ${chat.id === activeChat?.id ? 'active' : ''}`}
                        onClick={() => { handleSelectChat(chat.id); closeMobileNav() }}
                      >
                        {chat.pinned ? <Pin size={14} strokeWidth={1.8} /> : <MessageSquare size={15} strokeWidth={1.7} />}
                        <span>{chat.title}</span>
                      </button>
                      <div className="chat-history-actions">
                        <button
                          type="button"
                          className={`chat-more-button ${openChatMenuId === chat.id ? 'open' : ''}`}
                          onClick={(event) => {
                            event.stopPropagation()
                            if (openChatMenuId === chat.id) {
                              setOpenChatMenuId(null)
                            } else {
                              const rect = event.currentTarget.getBoundingClientRect()
                              const menuHeight = 132
                              const top = rect.bottom + menuHeight + 8 > window.innerHeight
                                ? Math.max(8, rect.top - menuHeight - 6)
                                : rect.bottom + 6
                              setChatMenuPosition({ top, right: Math.max(8, window.innerWidth - rect.right) })
                              setOpenChatMenuId(chat.id)
                            }
                          }}
                          aria-label={`More options for ${chat.title}`}
                          aria-haspopup="menu"
                          aria-expanded={openChatMenuId === chat.id}
                        >
                          <MoreHorizontal size={17} />
                        </button>
                        {openChatMenuId === chat.id && createPortal(
                          <div
                            className="chat-options-menu"
                            role="menu"
                            aria-label={`Options for ${chat.title}`}
                            style={{ top: chatMenuPosition.top, right: chatMenuPosition.right }}
                            onMouseLeave={(event) => {
                              if (sidebarRef.current?.contains(event.relatedTarget)) return
                              if (!isNavExpanded && !mobileNavOpen) {
                                setIsSidebarHovered(false)
                                setOpenChatMenuId(null)
                              }
                            }}
                          >
                            <button type="button" role="menuitem" onClick={() => { togglePinnedChat(chat.id); setOpenChatMenuId(null) }}>
                              <Pin size={14} /> {chat.pinned ? 'Unpin chat' : 'Pin chat'}
                            </button>
                            <button type="button" role="menuitem" onClick={() => { openRenameDialog(chat); setOpenChatMenuId(null) }}>
                              <Pencil size={14} /> Rename chat
                            </button>
                            <button type="button" role="menuitem" className="delete-option" onClick={() => { setDeleteChatId(chat.id); setOpenChatMenuId(null) }}>
                              <Trash2 size={14} /> Delete chat
                            </button>
                          </div>,
                          document.body,
                        )}
                      </div>
                    </div>
                  ))
                ))}
            </div>
          </section>
        </div>

        <div className="sidebar-bottom">
          <button
            type="button"
            className={`nav-rail-item social-trigger ${socialOpen ? 'active' : ''}`}
            onClick={() => {
              setSocialOpen((value) => !value)
              setAccountOpen(false)
            }}
            aria-expanded={socialOpen}
          >
            <ExternalLink size={18} />
            {(sidebarExpanded || mobileNavOpen) && <span className="nav-label">Connect with me</span>}
          </button>

          {socialOpen && (
            <div className="nav-popover social-popover" ref={socialPopoverRef}>
              <div className="popover-heading">Find me online</div>
              <a href="https://github.com/sachinydv0002" target="_blank" rel="noreferrer">
                <Code2 size={16} /><span>GitHub</span><ExternalLink size={12} />
              </a>
              <a href="https://www.linkedin.com/in/sachinydv0002/" target="_blank" rel="noreferrer">
                <Users size={16} /><span>LinkedIn</span><ExternalLink size={12} />
              </a>
              <a href="https://leetcode.com/sachinydv0002" target="_blank" rel="noreferrer">
                <Code2 size={16} /><span>LeetCode</span><ExternalLink size={12} />
              </a>
              <a href="https://www.youtube.com/@sachinydv0002-sde" target="_blank" rel="noreferrer">
                <Square size={16} /><span>YouTube</span><ExternalLink size={12} />
              </a>
            </div>
          )}

          <button
            type="button"
            className={`account-trigger ${accountOpen ? 'active' : ''}`}
            onClick={() => {
              if (accountOpen) {
                closeAccountMenu()
              } else {
                setAccountOpen(true)
                navigate('/account')
              }
              setSocialOpen(false)
            }}
            aria-expanded={accountOpen}
            aria-label={isSignedIn ? 'Open account menu' : 'Open sign in menu'}
          >
            {isSignedIn && user?.imageUrl ? (
              <img className="account-avatar account-avatar-image" src={user.imageUrl} alt="" />
            ) : (
              <span className="account-avatar">{isSignedIn ? (accountDisplayName?.charAt(0)?.toUpperCase() || 'S') : <UserRound size={17} />}</span>
            )}
            {(sidebarExpanded || mobileNavOpen) && (
              <>
                <span className="account-copy">
                  <strong>{isLoaded && isSignedIn ? accountDisplayName : 'Your account'}</strong>
                  <small>{!isLoaded ? 'Checking account…' : isSignedIn ? (user?.primaryEmailAddress?.emailAddress || 'Signed in') : 'Guest · Not signed in'}</small>
                </span>
                {accountOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
              </>
            )}
          </button>

          {accountOpen && (
            <AccountMenu
              isLoaded={isLoaded}
              isSignedIn={isSignedIn}
              user={user}
              accountDisplayName={accountDisplayName}
              onOpenAccount={openAccountProfile}
              onOpenSavedMemory={openSavedMemories}
              onOpenSettings={openSettings}
              onSignOut={handleSignOut}
              onClose={() => setAccountOpen(false)}
              popoverRef={accountPopoverRef}
            />
          )}
        </div>
      </aside>

      <main className={`main-workspace ${activeChat?.temporary ? 'temporary-chat-active' : ''}`}>
        <header className="workspace-topbar">
          <button
            type="button"
            className="mobile-nav-toggle"
            onClick={() => setMobileNavOpen(true)}
            aria-label="Open navigation"
          >
            <PanelLeftOpen size={20} />
          </button>
          <div className="workspace-heading">
            <span className="workspace-heading-icon"><TrishulMark size={17} /></span>
            <span>
              <strong>{currentView === 'interview' ? 'Interview Mode' : (activeChat?.title === 'New chat' ? 'Siva-AI' : activeChat?.title)}</strong>
              <small>{currentView === 'interview' ? 'Your AI Interview Partner' : 'Your AI workspace'}</small>
            </span>
          </div>
          {messages.length === 0 ? (
            <button
              type="button"
              className={`temporary-chat-toggle ${activeChat?.temporary ? 'active' : ''}`}
              onClick={toggleTemporaryChat}
              disabled={!activeChat || routePending}
              aria-label={activeChat?.temporary ? 'Turn temporary chat off' : 'Turn temporary chat on'}
              aria-pressed={activeChat?.temporary === true}
              title={activeChat?.temporary ? 'Turn temporary chat off' : 'Turn temporary chat on'}
            >
              <MessageSquare size={18} />
              <span>Temporary chat</span>
            </button>
          ) : (
            <div className="active-chat-actions-wrap">
              <button
                type="button"
                className="active-chat-actions-trigger"
                onClick={() => setIsActiveChatMenuOpen((open) => !open)}
                aria-label="Chat options"
                aria-haspopup="menu"
                aria-expanded={isActiveChatMenuOpen}
              >
                <MoreHorizontal size={20} />
              </button>
              {isActiveChatMenuOpen && (
                <div className="active-chat-options-menu" role="menu" aria-label="Chat options">
                  <button
                    type="button"
                    role="menuitem"
                    disabled={
                      lastUserMessageIndex < 0
                      || messages[lastUserMessageIndex]?.attachments?.length > 0
                    }
                    onClick={() => {
                      const lastUserMessage = messages[lastUserMessageIndex]
                      if (!lastUserMessage || lastUserMessage.attachments?.length || !activeChat?.id) return
                      setEditingMessage({
                        chatId: activeChat.id,
                        index: lastUserMessageIndex,
                        originalText: lastUserMessage.text,
                        draft: lastUserMessage.text,
                      })
                      setIsActiveChatMenuOpen(false)
                    }}
                  >
                    <Pencil size={15} /> Edit last message
                  </button>
                  <button type="button" role="menuitem" onClick={() => { openRenameDialog(activeChat); setIsActiveChatMenuOpen(false) }}>
                    <Pencil size={15} /> Rename chat
                  </button>
                  <button type="button" role="menuitem" className="delete-option" onClick={() => { if (activeChat?.id) setDeleteChatId(activeChat.id); setIsActiveChatMenuOpen(false) }}>
                    <Trash2 size={15} /> Delete chat
                  </button>
                </div>
              )}
            </div>
          )}
        </header>
        {mobileNavOpen && (
          <button
            type="button"
            className="mobile-nav-backdrop"
            aria-label="Close navigation"
            onClick={closeMobileNav}
          />
        )}
        {activeChat?.temporary && (
          <div className="temporary-chat-notice" role="status">
            <MessageSquare size={15} aria-hidden="true" />
            <strong>Temporary chat</strong>
            <span>This chat isn't saved anywhere.</span>
          </div>
        )}
        <section className={`chat-box ${currentView === 'interview' ? 'interview-chat-box' : ''} ${currentView === 'interview' && messages.some((item) => item.sender === 'user' || item.sender === 'ai') ? 'interview-chat-box-active' : ''}`}>
          <div
            className="messages-container"
            ref={messagesContainerRef}
            onScroll={handleMessagesScroll}
          >
            <div className={`messages-content ${messages.length === 0 ? 'welcome-content' : ''} ${currentView === 'interview' ? 'interview-content' : ''}`}>
              {currentView === 'interview' && !routePending && (
                <InterviewExperience
                  key={`${activeChat?.id}-${isSignedIn ? user?.id || 'signed-in' : 'guest'}`}
                  chatId={activeChat?.id}
                  messages={messages}
                  isStreaming={isStreaming}
                  onSendMessage={sendMessage}
                  onOpenInterviewResult={(reportId, claimToken) => navigate(
                    `/interview/${encodeURIComponent(reportId)}`,
                    {
                      replace: true,
                      state: claimToken ? { interviewClaimToken: claimToken } : null,
                    },
                  )}
                  onVoiceStateChange={setInterviewVoiceState}
                  onTextInputMicControl={registerInterviewTextInputMicControl}
                  interviewVoiceState={interviewVoiceState}
                />
              )}
              {messages.length === 0 && currentView !== 'interview' ? (
                <div className="welcome">
                  <div className="welcome-brand-mark" aria-hidden="true">
                    <TrishulMark size={25} strokeWidth={1.7} />
                  </div>
                  <h1>Welcome to Siva AI</h1>
                  <p>Your ideas, questions, and code — let’s work on them together.</p>
                  <div className="prompt-cards">
                    <button type="button" className="prompt-card" onClick={() => sendMessage("Tell me today's date and important historical events associated with this day.")}>
                      <Sparkles size={18} /><span><strong>Today in focus</strong><small>Learn about this day</small></span>
                    </button>
                    <button type="button" className="prompt-card" onClick={() => sendMessage('Help me debug my code. First ask me to share the code and error message, then troubleshoot it step by step.')}>
                      <Code2 size={18} /><span><strong>Debug code</strong><small>Find and fix an issue</small></span>
                    </button>
                    <button type="button" className="prompt-card" onClick={() => sendMessage('Teach me React step by step as a beginner, using simple examples.')}>
                      <Bot size={18} /><span><strong>Learn something</strong><small>Build a new skill step by step</small></span>
                    </button>
                    <button type="button" className="prompt-card" onClick={() => sendMessage('Create a practical study and coding plan for today, including breaks.')}>
                      <MessageSquare size={18} /><span><strong>Plan my day</strong><small>Make a focused study plan</small></span>
                    </button>
                    <button type="button" className="prompt-card" onClick={() => sendMessage('Explain a difficult topic in simple English with a small example, then ask me one question to check my understanding.')}>
                      <GraduationCap size={18} /><span><strong>Explain a topic</strong><small>Simple explanation with example</small></span>
                    </button>
                    <button type="button" className="prompt-card" onClick={() => sendMessage('Help me write, improve, or debug a Python program. First ask what I want the program to do, then explain the solution step by step.')}>
                      <Code2 size={18} /><span><strong>Python help</strong><small>Write, understand or debug code</small></span>
                    </button>
                  </div>
                </div>
              ) : messages.length > 0 && currentView !== 'interview' ? (
                <div className="message-list">
                  {messages.map((msg, index) => (
                    <div
                      className={`message-row ${msg.sender} ${activeMessageAction?.chatId === activeChat?.id && activeMessageAction?.index === index ? 'actions-visible' : ''}`}
                      key={`${activeChat?.id}-${index}`}
                      onClick={(event) => {
                        if (!window.matchMedia('(hover: none) and (pointer: coarse)').matches) return
                        if (event.target.closest('button, a, input, textarea, select')) return
                        setActiveMessageAction((current) =>
                          current?.chatId === activeChat?.id && current?.index === index
                            ? null
                            : { chatId: activeChat.id, index },
                        )
                      }}
                    >
                      {msg.sender === 'user' ? (
                        <div className="message-author">
                          <span className="message-author-avatar user"><UserRound size={16} /></span>
                          <strong>You</strong>
                        </div>
                      ) : (
                        <div className="message-author">
                          <span className="message-author-avatar"><TrishulMark size={19} /></span>
                          <strong>Siva</strong>
                        </div>
                      )}
                      <article className={`message ${msg.sender}`}>
                        {msg.sender === 'user' && msg.attachments?.length > 0 && (
                          <div className="message-attachments" aria-label="Sent attachments">
                            {msg.attachments.map((attachment, attachmentIndex) => (
                              <span
                                className="message-attachment"
                                key={`${attachment.name}-${attachmentIndex}`}
                              >
                                <FileText size={14} aria-hidden="true" />
                                <span>
                                  <strong>{attachment.name}</strong>
                                  <small>{formatAttachmentSize(attachment.size)}</small>
                                </span>
                              </span>
                            ))}
                          </div>
                        )}
                        <div className="message-body">
                          {editingMessage?.chatId === activeChat?.id && editingMessage?.index === index ? (
                            <form className="inline-message-editor" onSubmit={submitEditedMessage}>
                              <textarea
                                autoFocus
                                value={editingMessage.draft ?? editingMessage.originalText}
                                onChange={(event) => setEditingMessage((current) => current ? { ...current, draft: event.target.value } : current)}
                                aria-label="Edit original message"
                                rows={Math.min(8, Math.max(1, (editingMessage.draft ?? editingMessage.originalText).split('\n').length))}
                                onFocus={(event) => {
                                  const end = event.currentTarget.value.length
                                  event.currentTarget.setSelectionRange(end, end)
                                }}
                              />
                              <div className="inline-message-edit-actions">
                                <button type="button" className="inline-edit-cancel" onClick={cancelMessageEdit}>Cancel</button>
                                <button type="submit" className="inline-edit-save" disabled={!(editingMessage.draft ?? editingMessage.originalText).trim()}>send</button>
                              </div>
                            </form>
                          ) : msg.sender === 'ai' ? (
                            msg.text ? (
                              <ReactMarkdown
                                components={{
                                  pre({ children, ...props }) {
                                    const codeText = String(children?.props?.children ?? children ?? '')
                                    return (
                                      <div className="code-block-wrap">
                                        <pre {...props}>{children}</pre>
                                        <button
                                          type="button"
                                          className="code-copy-btn"
                                          onClick={() => copyText(codeText, 'Code copied')}
                                          aria-label="Copy code"
                                        >
                                          <Copy size={15} />
                                        </button>
                                      </div>
                                    )
                                  },
                                }}
                              >
                                {msg.text}
                              </ReactMarkdown>
                            ) : isStreaming && index === messages.length - 1 && currentView !== 'interview' ? (
                              <span className="typing-indicator" role="status" aria-label="Siva-AI is thinking" aria-live="polite">
                                <span /><span /><span />
                              </span>
                            ) : null
                          ) : (
                            msg.text
                          )}
                        </div>
                      </article>
                      {msg.text && !(editingMessage?.chatId === activeChat?.id && editingMessage?.index === index) && (
                        <div className="message-actions">
                          <button
                            type="button"
                            onClick={() => copyText(msg.text, 'Message copied')}
                            aria-label="Copy message"
                          >
                            <Copy size={15} />
                          </button>
                          {msg.sender === 'user' && !msg.attachments?.length && !isStreaming && (
                            <button
                              type="button"
                              onClick={() => {
                                if (!activeChat?.id) return
                                setEditingMessage({ chatId: activeChat.id, index, originalText: msg.text, draft: msg.text })
                              }}
                              aria-label="Edit message"
                            >
                              <Pencil size={15} />
                            </button>
                          )}
                          {msg.sender === 'ai'
                            && index === messages.length - 1
                            && !isStreaming
                            && !messages[lastUserMessageIndex]?.attachments?.length && (
                            <button
                              type="button"
                              onClick={() => {
                                const lastUserIndex = messages
                                  .slice(0, index)
                                  .map((item) => item.sender)
                                  .lastIndexOf('user')
                                if (lastUserIndex < 0 || !activeChat?.id) return
                                const retryText = messages[lastUserIndex].text
                                updateChatMessages(activeChat.id, (previous) => previous.slice(0, lastUserIndex))
                                sendMessage(retryText)
                              }}
                              aria-label="Try again"
                            >
                              <RotateCcw size={15} />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          </div>

          {showScrollLatest && messages.length > 0 && currentView !== 'interview' && (
            <button
              type="button"
              className="scroll-latest-button"
              onClick={() => {
                shouldAutoScrollRef.current = true
                scrollToBottom('smooth')
                setShowScrollLatest(false)
              }}
              aria-label="Scroll to latest message"
            >
              <ChevronDown size={18} />
            </button>
          )}

          <form
            className="input-area"
            onSubmit={submitComposer}
          >
            <AttachmentPicker
              attachments={composerAttachments}
              onChange={updateComposerAttachments}
              disabled={isStreaming}
            />
            <textarea
              ref={textareaRef}
              placeholder={currentView === 'interview'
                ? isStreaming
                  ? 'Siva is preparing a question…'
                  : ['speaking', 'settling'].includes(interviewVoiceState)
                    ? 'Wait for Siva to finish speaking…'
                    : 'Type an answer or use your microphone…'
                : 'Ask Siva anything...'}
              value={message}
              onChange={handleChange}
              onKeyDown={handleKeyDown}
              disabled={routePending || (currentView === 'interview' && (isStreaming || ['speaking', 'settling'].includes(interviewVoiceState)))}
              onFocus={() => {
                if (!mobileKeyboardOpenRef.current) {
                  keyboardBaselineHeightRef.current = window.visualViewport?.height ?? window.innerHeight
                }
                window.requestAnimationFrame(() => viewportUpdateHandlerRef.current?.())
              }}
              onBlur={() => window.requestAnimationFrame(() => viewportUpdateHandlerRef.current?.())}
              rows={1}
              aria-label="Message Siva AI"
            />
            <button
            type="button"
            className={`composer-mic-button${speechInput.listening ? ' is-listening' : ''}`}
            aria-label={speechInput.listening ? 'Stop voice input' : 'Start voice input'}
            aria-pressed={speechInput.listening}
            disabled={routePending || isStreaming || (currentView === 'interview' && ['speaking', 'settling'].includes(interviewVoiceState))}
            onClick={toggleComposerMicrophone}
            >
            {speechInput.listening ? <MicOff size={18} /> : <Mic size={18} />}
            </button>
            {isStreaming ? (
              <button
                type="button"
                className="stop-btn composer-send-button"
                onClick={stopGeneration}
                aria-label="Stop generating"
              >
                <Square size={15} fill="currentColor" />
                <span>Stop</span>
              </button>
            ) : (
              <button
                type="submit"
                className="composer-send-button"
                disabled={routePending || (!message.trim() && !composerAttachments.length) || (currentView === 'interview' && ['speaking', 'settling'].includes(interviewVoiceState))}
                aria-label="Send message"
              >
                <ArrowUp size={19} />
                <span>Send</span>
              </button>
            )}
          </form>
          {(speechInput.listening || speechInput.notice) && (
            <p className={`composer-voice-status${speechInput.listening ? ' is-listening' : ''}`} role="status">
              {speechInput.listening ? 'Listening…' : speechInput.notice}
            </p>
          )}
        </section>
      </main>

      {renameOpen && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setRenameOpen(false) }}>
          <form className="rename-dialog" onSubmit={saveChatRename} role="dialog" aria-modal="true" aria-labelledby="rename-title">
            <div className="rename-dialog-heading">
              <div className="rename-dialog-icon"><Pencil size={18} /></div>
              <div><h2 id="rename-title">Rename conversation</h2><p>Choose a clear name for this chat.</p></div>
              <button type="button" className="rename-close" onClick={() => setRenameOpen(false)} aria-label="Close rename dialog"><X size={17} /></button>
            </div>
            <label className="rename-label" htmlFor="chat-rename-input">Chat name</label>
            <input id="chat-rename-input" autoFocus maxLength={80} value={renameDraft} onChange={(event) => setRenameDraft(event.target.value)} placeholder="Enter chat name" />
            <div className="rename-dialog-actions"><button type="button" className="rename-cancel" onClick={() => setRenameOpen(false)}>Cancel</button><button type="submit" className="rename-save" disabled={!renameDraft.trim()}>Save changes</button></div>
          </form>
        </div>
      )}

      {settingsOpen && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) closeSettings() }}>
          <div className="rename-dialog account-settings-dialog" role="dialog" aria-modal="true" aria-labelledby="account-settings-title">
            <div className="rename-dialog-heading">
              <div className="rename-dialog-icon"><Settings size={18} /></div>
              <div><h2 id="account-settings-title">Account settings</h2><p>Manage your Siva AI profile.</p></div>
              <button type="button" className="rename-close" onClick={closeSettings} aria-label="Close settings"><X size={17} /></button>
            </div>
            {isSignedIn ? (
              <form onSubmit={saveDisplayName} className="account-settings-form">
                <label htmlFor="account-display-name">Display name</label>
                <input id="account-display-name" value={displayNameDraft} onChange={(event) => setDisplayNameDraft(event.target.value)} maxLength={80} placeholder="Enter your name" />
                <p className="account-settings-help">This name appears in the account section. You can edit other profile details using Manage account.</p>
                <div className="rename-dialog-actions"><button type="button" className="rename-cancel" onClick={openAccountProfile}>Manage account</button><button type="submit" className="rename-save" disabled={savingDisplayName || !displayNameDraft.trim()}>{savingDisplayName ? 'Saving…' : 'Save name'}</button></div>
              </form>
            ) : (
              <p>Sign in to manage your profile.</p>
            )}
            <div className="rename-dialog-actions"><button type="button" className="rename-cancel" onClick={closeSettings}>Done</button></div>
          </div>
        </div>
      )}

      {memoriesOpen && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setMemoriesOpen(false)
          }}
        >
          <div className="rename-dialog saved-memory-dialog" role="dialog" aria-modal="true" aria-labelledby="saved-memory-title">
            <div className="rename-dialog-heading">
              <div className="rename-dialog-icon"><Brain size={18} /></div>
              <div>
                <h2 id="saved-memory-title">Saved memory</h2>
                <p>Facts Siva may use in future conversations.</p>
              </div>
              <button type="button" className="rename-close" onClick={() => setMemoriesOpen(false)} aria-label="Close saved memory">×</button>
            </div>
            {memoriesLoading ? (
              <p>Loading saved memories…</p>
            ) : savedMemories.length === 0 ? (
              <p>No saved memories yet.</p>
            ) : (
              <div className="saved-memory-list">
                {savedMemories.map((memory) => (
                  <div className="saved-memory-item" key={memory.id}>
                    <div>
                      <p>{memory.fact}</p>
                      <small>{memory.category || 'profile'}</small>
                    </div>
                    <button
                      type="button"
                      className="delete-confirm"
                      onClick={() => deleteSavedMemory(memory.id)}
                      aria-label={`Delete memory: ${memory.fact}`}
                    >
                      <Trash2 size={15} /> Delete
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className="rename-dialog-actions">
              <button type="button" className="rename-cancel" onClick={() => setMemoriesOpen(false)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {deleteChatId && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setDeleteChatId(null) }}>
          <div className="rename-dialog delete-dialog" role="alertdialog" aria-modal="true" aria-labelledby="delete-title">
            <div className="rename-dialog-heading">
              <div className="rename-dialog-icon delete-dialog-icon"><Trash2 size={18} /></div>
              <div><h2 id="delete-title">Delete this chat?</h2><p>This conversation will be removed from Recent Chats.</p></div>
              <button type="button" className="rename-close" onClick={() => setDeleteChatId(null)} aria-label="Close delete dialog"><X size={17} /></button>
            </div>
            <div className="rename-dialog-actions">
              <button type="button" className="rename-cancel" onClick={() => setDeleteChatId(null)}>Cancel</button>
              <button type="button" className="delete-confirm" onClick={() => deleteChat(deleteChatId)}>Delete chat</button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="toast-notification" role="status">
          <Check size={17} />
          <span>{toast}</span>
          <button
            type="button"
            onClick={() => {
              if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
              setToast('')
            }}
            aria-label="Dismiss notification"
          >
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  )
}

function App() {
  const [path, setPath] = useState(() => window.location.pathname)
  const [authReturnPath, setAuthReturnPath] = useState(() => (
    window.location.pathname.startsWith('/sign-in') || window.location.pathname.startsWith('/sign-up')
      ? getSafeInterviewReturnPath(new URLSearchParams(window.location.search).get('redirect_url'))
      : '/'
  ))
  const navigate = useCallback((nextPath, { replace = false, state = null } = {}) => {
    const currentPath = `${window.location.pathname}${window.location.search}`
    if (currentPath !== nextPath || state !== null) {
      if (replace) {
        window.history.replaceState(state, '', nextPath)
      } else {
        window.history.pushState(state, '', nextPath)
      }
    }
    setPath(window.location.pathname)
  }, [])
  const replaceRoute = useCallback((nextPath) => {
    const currentPath = `${window.location.pathname}${window.location.search}`
    if (currentPath !== nextPath) {
      window.history.replaceState(null, '', nextPath)
    }
    setPath(window.location.pathname)
  }, [])

  useEffect(() => {
    const handlePopState = () => {
      setPath(window.location.pathname)
      if (window.location.pathname.startsWith('/sign-in') || window.location.pathname.startsWith('/sign-up')) {
        setAuthReturnPath(getSafeInterviewReturnPath(
          window.history.state?.authReturnPath
            || new URLSearchParams(window.location.search).get('redirect_url'),
        ))
      }
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  useEffect(() => {
    if (
      (path.startsWith('/sign-in') || path.startsWith('/sign-up'))
      && window.location.search
    ) {
      window.history.replaceState(
        { ...(window.history.state || {}), authReturnPath },
        '',
        `${window.location.pathname}${window.location.hash}`,
      )
    }
  }, [authReturnPath, path])

  const reportMatch = path.match(INTERVIEW_RESULT_PATH)
  if (reportMatch) {
    return (
      <InterviewResultPage
        interviewId={reportMatch[1]}
        onBack={() => navigate('/interview')}
      />
    )
  }

  if (path.startsWith('/sign-in')) {
    const returnPath = authReturnPath
    const signUpUrl = returnPath === '/'
      ? '/sign-up'
      : `/sign-up?redirect_url=${encodeURIComponent(returnPath)}`
    return (
      <div className="siva-auth-page">
        <div className="siva-auth-stack">
          <SignIn
            routing="hash"
            oauthFlow="redirect"
            forceRedirectUrl={returnPath}
            fallbackRedirectUrl={returnPath}
            signUpUrl={signUpUrl}
            signUpFallbackRedirectUrl={returnPath}
            appearance={{
              variables: {
                colorPrimary: '#f58f7c',
                colorBackground: 'var(--siva-auth-card, #ffffff)',
                colorText: 'var(--siva-auth-text, #172033)',
                colorTextSecondary: 'var(--siva-auth-muted, #64748b)',
                colorInputBackground: 'var(--siva-auth-card, #ffffff)',
                colorInputText: 'var(--siva-auth-text, #172033)',
                borderRadius: '12px',
                fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif',
              },
              elements: {
                card: 'siva-clerk-card',
                headerTitle: 'siva-clerk-title',
                formButtonPrimary: 'siva-clerk-primary-button',
                footerAction: 'siva-clerk-footer-action',
                footerActionLink: 'siva-clerk-footer-action-link',
                footerPages: 'siva-clerk-footer-pages',
              },
            }}
          />
          <p className="siva-auth-switch">
            Don’t have an account? <a href={signUpUrl}>Sign up</a>
          </p>
        </div>
      </div>
    )
  }

  if (path.startsWith('/sign-up')) {
    const returnPath = authReturnPath
    const signInUrl = returnPath === '/'
      ? '/sign-in'
      : `/sign-in?redirect_url=${encodeURIComponent(returnPath)}`
    return (
      <div className="siva-auth-page">
        <div className="siva-auth-stack">
          <SignUp
            routing="hash"
            oauthFlow="redirect"
            forceRedirectUrl={returnPath}
            fallbackRedirectUrl={returnPath}
            signInUrl={signInUrl}
            signInFallbackRedirectUrl={returnPath}
            appearance={{
              variables: {
                colorPrimary: '#f58f7c',
                colorBackground: 'var(--siva-auth-card, #ffffff)',
                colorText: 'var(--siva-auth-text, #172033)',
                colorTextSecondary: 'var(--siva-auth-muted, #64748b)',
                colorInputBackground: 'var(--siva-auth-card, #ffffff)',
                colorInputText: 'var(--siva-auth-text, #172033)',
                borderRadius: '12px',
                fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif',
              },
              elements: {
                card: 'siva-clerk-card',
                headerTitle: 'siva-clerk-title',
                formButtonPrimary: 'siva-clerk-primary-button',
                footerAction: 'siva-clerk-footer-action',
                footerActionLink: 'siva-clerk-footer-action-link',
                footerPages: 'siva-clerk-footer-pages',
              },
            }}
          />
          <p className="siva-auth-switch">
            Already have an account? <a href={signInUrl}>Sign in</a>
          </p>
        </div>
      </div>
    )
  }

  return <WorkspaceApp pathname={path} navigate={navigate} replaceRoute={replaceRoute} />
}

export default App

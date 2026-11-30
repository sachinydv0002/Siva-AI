import {
  Brain,
  LockKeyhole,
  LogIn,
  LogOut,
  MessageSquare,
  Settings,
  UserRound,
} from 'lucide-react'

export default function AccountMenu({
  isLoaded,
  isSignedIn,
  user,
  accountDisplayName,
  onOpenAccount,
  onOpenSavedMemory,
  onOpenSettings,
  onSignOut,
  onClose,
  onRecentChats,
  popoverRef,
  className = '',
  landingLabels = false,
}) {
  const accountLabel = landingLabels ? 'Account' : 'Manage account'
  const memoryLabel = landingLabels ? 'Saved Memory' : 'Saved memory'
  const signOutLabel = landingLabels ? 'Logout' : 'Sign out'

  return (
    <div className={`nav-popover account-popover ${className}`} ref={popoverRef}>
      <div className="account-popup-header">
        {isSignedIn && user?.imageUrl ? (
          <img className="account-avatar large account-avatar-image" src={user.imageUrl} alt="" />
        ) : (
          <span className="account-avatar large">{isSignedIn ? (accountDisplayName?.charAt(0)?.toUpperCase() || 'S') : <UserRound size={20} />}</span>
        )}
        <div className="account-popup-identity">
          <strong>{!isLoaded ? 'Loading account…' : isSignedIn ? accountDisplayName : 'You’re using Siva AI'}</strong>
          <small>{isSignedIn ? (user?.primaryEmailAddress?.emailAddress || 'Signed in with Clerk') : 'Sign in to sync your chats'}</small>
        </div>
      </div>

      {!isLoaded ? (
        <div className="account-menu-status">Checking your session…</div>
      ) : isSignedIn ? (
        <>
          <button type="button" onClick={onOpenAccount}>
            <UserRound size={16} /> {accountLabel}
          </button>
          <button type="button" onClick={onOpenSavedMemory}>
            <Brain size={16} /> {memoryLabel}
          </button>
          <button type="button" onClick={onOpenSettings}>
            <Settings size={16} /> Settings
          </button>
          {onRecentChats && (
            <button type="button" onClick={onRecentChats}>
              <MessageSquare size={16} /> Recent Chats
            </button>
          )}
          <button
            type="button"
            className="account-signout-option"
            onClick={onSignOut}
          >
            <LogOut size={16} /> {signOutLabel}
          </button>
        </>
      ) : (
        <>
          <button type="button" className="account-feature-locked" disabled>
            <UserRound size={16} /> {accountLabel} <LockKeyhole size={14} />
          </button>
          <button type="button" className="account-feature-locked" disabled>
            <Brain size={16} /> {memoryLabel} <LockKeyhole size={14} />
          </button>
          <button type="button" className="account-feature-locked" disabled>
            <Settings size={16} /> Settings <LockKeyhole size={14} />
          </button>
          <div className="account-guest-auth-actions">
            <a href="/sign-in" className="account-auth-option" onClick={onClose}>
              <LogIn size={16} /> Sign in
            </a>
            <a href="/sign-up" className="account-auth-option secondary" onClick={onClose}>
              <UserRound size={16} /> Create account
            </a>
          </div>
        </>
      )}
    </div>
  )
}
